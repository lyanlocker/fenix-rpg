begin;
create schema if not exists fenix_masters;
revoke all on schema fenix_masters from public;
create table if not exists fenix_masters.settings (
 id boolean primary key default true check(id), guest_hash text, sharing boolean not null default true
);
insert into fenix_masters.settings(id) values(true) on conflict do nothing;
create table if not exists fenix_masters.entries (
 kind text not null, id text not null, data jsonb not null, removed boolean not null default false,
 updated_at timestamptz not null default now(), primary key(kind,id)
);
create table if not exists fenix_masters.activity (
 id bigint generated always as identity primary key, at timestamptz not null default now(),
 action text not null, kind text not null, object_id text, label text not null
);
create table if not exists fenix_masters.attempts (
 bucket text primary key, since timestamptz not null, tries int not null
);
-- Only return the entitlement, never the stored access keys.
create or replace function fenix_masters.sheet_access(aid uuid, token text) returns text
language sql stable security definer set search_path='' as $$
 select case encode(extensions.digest(token,'sha256'),'hex') when player_token_hash then 'player' when master_token_hash then 'master' end
 from public.fenix_shared_agents where id=aid;
$$;
create or replace function fenix_masters.in_use(kind text, object_id text) returns boolean
language sql stable security definer set search_path='' as $$
 select case kind when 'agents' then exists(select from public.fenix_shared_agents where id::text=object_id)
 when 'campaigns' then exists(select from public.fenix_combat_rooms where campaign_id::text=object_id)
 else false end;
$$;
-- Rotate only the player key. The master keeps control of the existing sheet.
create or replace function fenix_masters.revoke_player_link(aid uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from fenix_masters.entries where kind='agents' and id=aid::text) then return false; end if;
 update public.fenix_shared_agents set player_token_hash=encode(extensions.digest(extensions.gen_random_bytes(32),'sha256'),'hex') where id=aid;
 return found;
end $$;
revoke all on all functions in schema fenix_masters from public;
grant usage on schema fenix_masters to fenix_production_runtime;
grant select,insert,update,delete on all tables in schema fenix_masters to fenix_production_runtime;
revoke update,delete on fenix_masters.activity from fenix_production_runtime;
grant usage on all sequences in schema fenix_masters to fenix_production_runtime;
grant execute on all functions in schema fenix_masters to fenix_production_runtime;
commit;

begin;
create table if not exists fenix_masters.link_keys (
 agent_id uuid primary key, keys jsonb not null, revoked boolean not null default false
);
create table if not exists fenix_masters.room_keys (
 campaign_id uuid primary key, token text not null
);
grant select,insert,update on fenix_masters.link_keys,fenix_masters.room_keys to fenix_production_runtime;
create or replace function fenix_masters.guest_link(aid uuid, copy_link boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sheet jsonb; k jsonb; invalidated boolean; allowed boolean;
begin
 select sharing into allowed from fenix_masters.settings where id for share;
 if copy_link and not allowed then raise exception 'Compartilhamento desativado'; end if;
 select data into strict sheet from fenix_masters.entries where kind='agents' and id=aid::text and not removed for update;
 select keys,revoked into k,invalidated from fenix_masters.link_keys where agent_id=aid for update;
 if k is null or (invalidated and copy_link) then
  if not allowed and copy_link then raise exception 'Compartilhamento desativado'; end if;
  if k is null then
   k:=public.fenix_publish_agent(sheet,null,null);
  else
   -- Rotation must preserve the current shared sheet, including recent player changes.
   select data into strict sheet from public.fenix_shared_agents where id=aid;
   k:=public.fenix_publish_agent(sheet,k->>'master_token',null);
  end if;
  insert into fenix_masters.link_keys values(aid,k,false)
  on conflict(agent_id) do update set keys=excluded.keys,revoked=false;
 end if;
 if copy_link then
  insert into fenix_masters.activity(action,kind,object_id,label) values('Solicitou link de jogador','agents',aid::text,sheet->>'name');
  return k->'player_token';
 end if;
 return jsonb_build_object('agent_id',aid,'master_token',k->>'master_token','player_token',repeat('0',64));
end $$;
revoke all on function fenix_masters.guest_link(uuid,boolean) from public;
grant execute on function fenix_masters.guest_link(uuid,boolean) to fenix_production_runtime;
commit;

begin;
create table if not exists fenix_masters.art (
 digest text primary key, image text not null
);
grant select,insert on fenix_masters.art to fenix_production_runtime;

-- Only sheets created by the guest appear here. Use player and combat changes
-- saved on the shared sheet when reopening a table or approving its backup.
create or replace view fenix_masters.workspace_entries as
 select e.kind,e.id,coalesce(a.data,e.data) data,e.updated_at
 from fenix_masters.entries e left join public.fenix_shared_agents a
 on e.kind='agents' and e.id=a.id::text
 where not e.removed;
grant select on fenix_masters.workspace_entries to fenix_production_runtime;
commit;

begin;
-- Guest tables use the existing ritual broadcaster. The public response contains
-- only visible reputation scores and ritual cues. No private GM data is returned.
create or replace function fenix_masters.guest_board(aid uuid, known text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cid uuid; table_data jsonb; room_token text; scores jsonb; average numeric; version text; cues jsonb;
begin
 select c.id::uuid,c.data,r.token into cid,table_data,room_token
 from fenix_masters.entries a join public.fenix_shared_agents s on s.id=aid
 join fenix_masters.entries c on c.kind='campaigns' and not c.removed and c.id=s.data->>'campaign_id'
 join fenix_masters.room_keys r on r.campaign_id=c.id::uuid
 where a.kind='agents' and a.id=aid::text and not a.removed;
 if cid is null then return null; end if;
 if not exists(select from fenix_private.act_members where campaign_id=cid and agent_id=aid) then
  insert into public.fenix_combat_rooms(campaign_id,master_token_hash) values(cid,encode(extensions.digest(room_token,'sha256'),'hex')) on conflict do nothing;
  insert into fenix_private.act_two(campaign_id,title,enabled,automatic) values(cid,table_data->>'name',true,false) on conflict do nothing;
  insert into fenix_private.act_cast(campaign_id,agent_id,position) values(cid,aid,0) on conflict do nothing;
 end if;
 cues:=fenix_private.act_board(cid,known)->'sceneCasts';
 if table_data->'reputation'='true'::jsonb then
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.data->>'name','value',b.reputation,'portrait',null) order by s.id),'[]'),avg(b.reputation)
  into scores,average from fenix_private.campaign_bonds b join public.fenix_shared_agents s on s.id=b.agent_id
  join fenix_masters.entries a on a.kind='agents' and not a.removed and a.id=s.id::text
  where b.campaign_id=cid::text and s.data->>'campaign_id'=cid::text and b.reputation_visible;
 end if;
 version:=md5(coalesce(scores::text,'')||coalesce(table_data->>'name',''));
 return jsonb_build_object('title',table_data->>'name','sceneCasts',cues,'members',case when version is distinct from known then scores end,'version',version,'average',average,'effect',null,'theme',false,'intensity',0);
end $$;
revoke all on function fenix_masters.guest_board(uuid,text) from public;
grant execute on function fenix_masters.guest_board(uuid,text) to fenix_production_runtime;
commit;
