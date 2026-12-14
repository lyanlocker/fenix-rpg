-- Temporary players, items, rooms and rolls are rolled back even on success.
do $test$
declare
  aid uuid := gen_random_uuid(); cid uuid := gen_random_uuid(); eid uuid := gen_random_uuid(); pid uuid := gen_random_uuid();
  sheet jsonb; keys jsonb; room jsonb; result jsonb; player_key text; dice_sum integer;
begin
  begin
    sheet := jsonb_build_object('id',aid,'campaign_id',cid,'name','Ensaio','attributes',jsonb_build_object('AGI',2),
      'skills','{}'::jsonb,'conditions','["Surdo","Abalado"]'::jsonb,'resources','{"pv":10}'::jsonb,'inventory','[]'::jsonb);
    keys := public.fenix_publish_agent(sheet,null,null);
    player_key := keys->>'player_token';
    room := jsonb_build_object('id',eid,'round',1,'turn',0,'started',true,'active',true,'participants',jsonb_build_array(
      jsonb_build_object('id',pid,'agentId',aid,'name','Ensaio','initiative',0,'initiativeRolled',false,'conditions','Fraco')));
    insert into public.fenix_combat_rooms(campaign_id,master_token_hash,encounter) values(cid,repeat('a',64),room);
    insert into public.fenix_combat_members(agent_id,campaign_id) values(aid,cid);
    result := public.fenix_load_player_combat(aid,player_key);
    if result#>>'{participants,0,conditions}' is distinct from 'Fraco' then raise exception 'Condição ausente na sala'; end if;
    result := public.fenix_combat_initiative(aid,player_key,eid,null);
    if result#>>'{roll,expression}' not like '2d20 (menor)%' or result->'roll' is null then raise exception 'Penalidade incorreta na iniciativa'; end if;
    result := public.fenix_roll_shared(aid,player_key,'Ensaio','Perícia',-1,5,'');
    if jsonb_array_length(result->'dice')<>3 or (result->>'total')::int<>(select min(value::int)+5 from jsonb_array_elements_text(result->'dice')) then raise exception 'Falha em desvantagem'; end if;
    result := public.fenix_roll_shared(aid,player_key,'Ensaio','Dano',1,0,'2d6+1d4-2');
    select sum(value::int) into dice_sum from jsonb_array_elements_text(result->'dice');
    if jsonb_array_length(result->'dice')<>3 or (result->>'total')::int<>dice_sum-2 then raise exception 'Dano composto incorreto'; end if;
    raise exception using errcode='Z9001',message='Rollback dos dados de teste';
  exception when sqlstate 'Z9001' then null;
  end;
end
$test$;
