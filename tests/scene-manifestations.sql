-- Synthetic campaign. Roll back fixture rows even on a successful check.
do $test$
declare
 c uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); eid uuid:=gen_random_uuid();
 token text:=repeat('a',64); master text:=repeat('b',64); board jsonb; rejected boolean;
begin
 begin
  insert into public.fenix_combat_rooms(campaign_id,master_token_hash) values(c,encode(extensions.digest(master,'sha256'),'hex'));
  insert into public.fenix_shared_agents(id,data,master_token_hash,player_token_hash)
   select aid,jsonb_build_object('id',aid,'name','Teste','campaign_id',c,'className','Ocultista','resources',jsonb_build_object('pe',5),
    'inventory','[{"id":"ritual","name":"Dama de Ossos","element":"Morte","kind":"Ritual","cost":3,"quantity":1,"notes":"sigilo-privado"},{"id":"gift","catalogId":"jianghu-contador-eternidade"}]'::jsonb),
    encode(extensions.digest(master,'sha256'),'hex'),encode(extensions.digest(token,'sha256'),'hex') from unnest(array[a,b]) aid;
  insert into fenix_private.act_two(campaign_id,title,enabled) values(c,'Teste',true);
  insert into fenix_private.act_cast(campaign_id,agent_id,position) values(c,a,1),(c,b,2);
  rejected:=false;
  begin perform public.fenix_scene_cast(a,'inválido','ritual',eid); exception when raise_exception then rejected:=true;end;
  if not rejected then raise exception 'Credencial inválida aceita';end if;
  perform public.fenix_scene_cast(a,token,'ritual',eid);
  perform public.fenix_scene_cast(a,token,'ritual',eid);
  for board in select public.fenix_act_member(a,token) union all select public.fenix_act_member(b,token) union all select public.fenix_act_master(c,master) loop
    if jsonb_array_length(board->'sceneCasts') is distinct from 1 or board#>>'{sceneCasts,0,manifestation,trap}' is distinct from 'true' or (board->'sceneCasts')::text like '%sigilo-privado%' then raise exception 'Falha na entrega';end if;
  end loop;
  if (select data#>>'{resources,pe}' from public.fenix_shared_agents where id=a) is distinct from '2' then raise exception 'Gasto duplicado';end if;
  rejected:=false;
  begin perform public.fenix_act_use_gift(a,token,'gift',gen_random_uuid()); exception when raise_exception then rejected:=true;end;
  if not rejected then raise exception 'Presente de turno aceito';end if;
  update public.fenix_combat_rooms set encounter=jsonb_build_object('id',gen_random_uuid(),
    'started',true,'active',true,'participants','[{"id":"a"},{"id":"b","hidden":true}]'::jsonb,
    'combat',jsonb_build_object('events',(
      select jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'createdAt',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'actor','Teste','actorId',actor,'targetIds',target,'secret',hidden,'label',label,'manifestation',jsonb_build_object('element','Morte')))
      from (values ('a','[]'::jsonb,false,'Visível'),('b','[]',false,'Ator secreto'),('a','["b"]',false,'Alvo secreto'),('a','[]',true,'Rolagem secreta')) v(actor,target,hidden,label)
    ))) where campaign_id=c;
  board:=public.fenix_act_member(b,token);
  if jsonb_array_length(board->'sceneCasts') is distinct from 2 or board#>>'{sceneCasts,1,label}' is distinct from 'Visível' then raise exception 'Visibilidade das manifestações';end if;
  raise exception using errcode='ZX001',message='Ensaio concluído';
 exception when sqlstate 'ZX001' then null;
 end;
 if exists(select 1 from public.fenix_combat_rooms where campaign_id=c) then raise exception 'Ensaio deixou dados';end if;
end $test$;
