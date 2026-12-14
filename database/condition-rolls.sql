begin;

CREATE OR REPLACE FUNCTION public.fenix_combat_initiative(requested_agent_id uuid, share_token text, requested_encounter_id uuid, initiative_value integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  room public.fenix_combat_rooms%rowtype;
  sheet jsonb;
  face jsonb;
  mine jsonb;
  current_id text;
  participants jsonb;
  new_turn integer;
  entry jsonb;
  item_type text;
  worn integer := 0;
  attribute_value integer;
  bonus_value integer;
  result jsonb;
  token_hash text;
  player_hash text;
  master_hash text;
begin
  token_hash := encode(extensions.digest(coalesce(share_token, ''), 'sha256'), 'hex');
  select data, player_token_hash, master_token_hash into sheet, player_hash, master_hash from public.fenix_shared_agents where id = requested_agent_id;
  if sheet is null or (token_hash <> player_hash and token_hash <> master_hash) then raise exception 'Sem acesso à ficha'; end if;
  select r.* into room from public.fenix_combat_rooms r join public.fenix_combat_members m on m.campaign_id = r.campaign_id
    where m.agent_id = requested_agent_id and sheet ->> 'campaign_id' = r.campaign_id::text for update of r;
  if room.encounter is null or room.encounter ->> 'id' is distinct from requested_encounter_id::text
    or not coalesce((room.encounter ->> 'started')::boolean, false) then raise exception 'O combate já foi encerrado'; end if;
  select p into mine from jsonb_array_elements(room.encounter -> 'participants') p where p ->> 'agentId' = requested_agent_id::text;
  if mine is null then raise exception 'O mestre ainda não adicionou sua ficha ao combate'; end if;
  if not coalesce((mine->>'playerAccess')::boolean,true) then raise exception 'Esta ficha não foi liberada para o combate'; end if;
       if coalesce((room.encounter->>'active')::boolean,false) and jsonb_array_length(coalesce(room.encounter#>'{combat,events}','[]'))>0 then raise exception 'Iniciativa bloqueada durante as ações. Peça ao mestre para pausar'; end if;
       if initiative_value is not null and initiative_value not between -1000 and 10000 then raise exception 'Iniciativa inválida'; end if;
  if initiative_value is null then
    face := sheet;
    if mine ->> 'face' = 'alternate' then
      if sheet #>> '{alternate,approvedCampaignId}' is distinct from room.campaign_id::text then raise exception 'Face NEX 35 não autorizada'; end if;
      face := sheet #> '{alternate,face}';
    end if;
    attribute_value := coalesce((face #>> '{attributes,AGI}')::integer, 0);
    bonus_value := coalesce((face #>> '{skills,Iniciativa}')::integer, 0) + coalesce((face #>> '{skillAdjustments,Iniciativa}')::integer, 0);
    -- Mesmas regras de acessórios ativos da ficha: até duas vestimentas, utensílios equipados.
    for entry in select value from jsonb_array_elements(face -> 'inventory') loop
      if entry ->> 'kind' <> 'Item' or entry ->> 'equipped' = 'false' then continue; end if;
      item_type := coalesce(entry ->> 'accessoryType', case when entry ->> 'name' ~* '^vestimenta$' then 'Vestimenta' when entry ->> 'name' ~* '^utens[ií]lio$' then 'Utensílio' end);
      if item_type is null then continue; end if;
      if item_type = 'Vestimenta' then worn := worn + 1; if worn > 2 then continue; end if; end if;
      if entry ->> 'accessorySkill' = 'Iniciativa' then bonus_value := bonus_value + coalesce(nullif((entry ->> 'accessoryBonus')::integer, 0), 2); end if;
      if entry ->> 'extraSkill' = 'Iniciativa' then bonus_value := bonus_value + coalesce(nullif((entry ->> 'extraBonus')::integer, 0), 2); end if;
      attribute_value := attribute_value + (select count(*) from jsonb_array_elements(coalesce(entry -> 'enhancements', '[]'::jsonb)) e where e ->> 'bookId' = '01' and e ->> 'name' = 'Destreza');
    end loop;
    select greatest(0, attribute_value - coalesce(max((effect#>>'{fear,loss}')::integer), 0))
      into attribute_value from jsonb_array_elements(room.encounter#>'{combat,effects}') effect
      where effect->>'targetId' = mine->>'id';
    select attribute_value - coalesce(max(case
      when condition_name in ('Surdo','Cego','Debilitado','Exausto','Apavorado') then 2
      when condition_name in ('Fraco','Fatigado','Abalado') then 1 else 0 end),0)
    into attribute_value from (
      select trim(value) condition_name from jsonb_array_elements_text(coalesce(face->'conditions','[]'))
      union select trim(unnest(string_to_array(mine->>'conditions',',')))
    ) conditions;
    result := public.fenix_roll_shared(requested_agent_id, share_token, face ->> 'name', 'Iniciativa · combate', attribute_value, bonus_value, '');
    initiative_value := (result ->> 'total')::integer;
    result := result || jsonb_build_object('campaign_id', room.campaign_id);
    update public.fenix_shared_rolls set data = result where id = (result ->> 'id')::uuid;
  end if;
  current_id := room.encounter -> 'participants' -> (room.encounter ->> 'turn')::integer ->> 'id';
  select jsonb_agg(case when p ->> 'id' = mine ->> 'id' then p || jsonb_build_object('initiative', initiative_value, 'initiativeRolled', true) else p end
    order by case when p ->> 'id' = mine ->> 'id' then initiative_value else (p ->> 'initiative')::integer end desc, ord)
    into participants from jsonb_array_elements(room.encounter -> 'participants') with ordinality entries(p, ord);
  select (ord - 1)::integer into new_turn from jsonb_array_elements(participants) with ordinality entries(p, ord) where p ->> 'id' = current_id;
  if room.encounter ->> 'round' = '1' and room.encounter ->> 'turn' = '0' then new_turn := 0; end if;
  update public.fenix_combat_rooms set encounter = encounter || jsonb_build_object('participants', participants, 'turn', coalesce(new_turn, 0)),
    revision = revision + 1, updated_at = now() where campaign_id = room.campaign_id;
  return jsonb_build_object('combat', public.fenix_load_player_combat(requested_agent_id, share_token), 'roll', result);
end;
$function$;

CREATE OR REPLACE FUNCTION public.fenix_load_player_combat(requested_agent_id uuid, share_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  sheet jsonb; room public.fenix_combat_rooms%rowtype; token_hash text;
  mine jsonb; current_entry jsonb; visible jsonb; events jsonb; effects jsonb; public_ids jsonb;
begin
  token_hash := encode(extensions.digest(coalesce(share_token,''),'sha256'),'hex');
  select data into sheet from public.fenix_shared_agents where id=requested_agent_id and token_hash in(player_token_hash,master_token_hash);
  if sheet is null then raise exception 'Sem acesso à ficha'; end if;
  select r.* into room from public.fenix_combat_rooms r join public.fenix_combat_members m on m.campaign_id=r.campaign_id
    where m.agent_id=requested_agent_id and sheet->>'campaign_id'=r.campaign_id::text;
  if room.encounter is null or not coalesce((room.encounter->>'started')::boolean,false) then return null; end if;
  select p into mine from jsonb_array_elements(room.encounter->'participants') p
    where p->>'agentId'=requested_agent_id::text and coalesce((p->>'playerAccess')::boolean,true);
  if mine is null then return null; end if;
  current_entry := room.encounter->'participants'->(room.encounter->>'turn')::integer;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p->'id','name',p->'name','initiative',p->'initiative',
    'conditions',case when p->>'id'=mine->>'id' then p->>'conditions' else '' end,
    'initiativeRolled',coalesce((p->>'initiativeRolled')::boolean,false),
    'mine',p->>'id'=mine->>'id','face',p->'face','isAgent',p->>'agentId' is not null,
    'threatId',p->'threatId',
    'portraitVersion',md5(coalesce(case when p->>'face'='alternate' then a.data#>>'{alternate,face,portrait}' else a.data->>'portrait' end,'')),
    'pv',case when p->>'id'=mine->>'id' then case when p->>'face'='alternate' then sheet#>'{alternate,face,resources,pv}' else sheet#>'{resources,pv}' end else null end,
    'maxPv',case when p->>'id'=mine->>'id' then p->'maxPv' else null end
  ) order by ord),'[]') into visible
  from jsonb_array_elements(room.encounter->'participants') with ordinality entries(p,ord)
  left join public.fenix_shared_agents a on a.id::text=p->>'agentId' and a.data->>'campaign_id'=room.campaign_id::text
  where not coalesce((p->>'hidden')::boolean,false) or p->>'id'=mine->>'id';
  select jsonb_agg(x->'id') into public_ids from jsonb_array_elements(visible) x;
  select coalesce(jsonb_agg(x order by ord),'[]') into events
    from jsonb_array_elements(coalesce(room.encounter#>'{combat,events}','[]')) with ordinality entries(x,ord)
    where not coalesce((x->>'secret')::boolean,false) and public_ids ? (x->>'actorId')
      and not exists(select 1 from jsonb_array_elements_text(coalesce(x->'targetIds','[]')) t where not public_ids ? t);
  select coalesce(jsonb_agg(x),'[]') into effects
    from jsonb_array_elements(coalesce(room.encounter#>'{combat,effects}','[]')) x
    where public_ids ? (x->>'sourceId') and public_ids ? (x->>'targetId')
      and (x#>>'{power,enemyId}' is null or public_ids ? (x#>>'{power,enemyId}'));
  return jsonb_build_object('id',room.encounter->'id','name',room.encounter->'name',
    'revision',room.revision,'round',room.encounter->'round','active',room.encounter->'active',
    'turnSerial',coalesce(room.encounter->'turnSerial','0'),
    'currentParticipantId',case when public_ids ? (current_entry->>'id') then current_entry->'id' else null end,
    'currentName',case when public_ids ? (current_entry->>'id') then current_entry->>'name' else 'Participante oculto' end,
    'participants',visible,'budget',room.encounter#>array['combat','budgets',mine->>'id'],
    'events',events,'effects',effects,
    'rules',coalesce((select jsonb_object_agg(key,value) from jsonb_each(coalesce(room.encounter->'combatRules','{}'))
      where key in(select i->>'id' from jsonb_array_elements(case when mine->>'face'='alternate' then sheet#>'{alternate,face,inventory}' else sheet->'inventory' end) i)),'{}'));
end;
$function$;

CREATE OR REPLACE FUNCTION public.fenix_roll_shared(requested_agent_id uuid, share_token text, agent_name text, roll_label text, attribute_value integer, bonus integer, damage_expression text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  token_hash text;
  allowed boolean;
  dice integer[] := '{}';
  dice_count integer;
  sides integer;
  modifier integer := coalesce(bonus, 0);
  total integer := 0;
  expression text;
  term text[];
  term_sign integer;
  rolled_count integer := 0;
  result jsonb;
  roll_id uuid := gen_random_uuid();
  rolled_at timestamptz := now();
  relation_sides integer;
  relation_extra integer;
begin
  token_hash := encode(extensions.digest(coalesce(share_token, ''), 'sha256'), 'hex');
  select master_token_hash = token_hash or player_token_hash = token_hash
    into allowed
  from public.fenix_shared_agents
  where id = requested_agent_id;
  if not coalesce(allowed, false) then
    raise exception 'Sem acesso para rolar nesta ficha';
  end if;

  if (select count(*) from public.fenix_shared_rolls
      where agent_id = requested_agent_id and created_at > now() - interval '1 minute') >= 120 then
    raise exception 'Muitas rolagens em pouco tempo. Aguarde um minuto';
  end if;

  if coalesce(damage_expression, '') <> '' then
    expression := lower(regexp_replace(damage_expression,'\s','','g'));
    if length(expression)>80 or expression !~ '^(\d+d\d+|\d+)([+-](\d+d\d+|\d+))*$' then
      raise exception 'Expressão de dados inválida';
    end if;
    modifier := 0;
    for term in select regexp_matches(expression,'([+-]?)([0-9]+)(d([0-9]+))?','g') loop
      term_sign := case when term[1]='-' then -1 else 1 end;
      if term[4] is null then
        if term[2]::numeric>100000 then raise exception 'Bônus de dano excedido'; end if;
        modifier := modifier + term_sign * term[2]::integer;
      else
        if term[2]::numeric not between 1 and 100 or term[4]::numeric not between 2 and 1000000 then raise exception 'Dados inválidos'; end if;
        dice_count := term[2]::integer;
        sides := term[4]::integer;
        rolled_count := rolled_count+dice_count;
        if rolled_count>100 then raise exception 'Use até 100 dados'; end if;
        for die_index in 1..dice_count loop
          dice := array_append(dice,term_sign * (1+floor(random()*sides)::integer));
        end loop;
      end if;
    end loop;
    select coalesce(sum(value),0) into total from unnest(dice) value;
  else
    if attribute_value is null or attribute_value < -998 or attribute_value > 1000
      or bonus is null or abs(bonus) > 100000 then
      raise exception 'Atributo ou bônus inválido';
    end if;
    dice_count := case when attribute_value <= 0 then 2 - attribute_value else attribute_value end;
    sides := 20;
    expression := dice_count || 'd20 (' ||
      case when attribute_value <= 0 then 'menor' else 'maior' end || ') ' ||
      case when bonus >= 0 then '+' else '' end || bonus;
    for die_index in 1..dice_count loop
      dice := array_append(dice, 1 + floor(random() * sides)::integer);
    end loop;
    select case when attribute_value<=0 then min(value) else max(value) end into total from unnest(dice) value;
  end if;

  -- A relação adds to tests, not independent damage/healing dice.
  if coalesce(damage_expression, '') = '' then
    select b.active_die into relation_sides from fenix_private.campaign_bonds b join public.fenix_shared_agents a on a.id=b.agent_id and a.data->>'campaign_id'=b.campaign_id join public.fenix_combat_members m on m.agent_id=a.id and m.campaign_id::text=b.campaign_id join public.fenix_combat_members ally on ally.agent_id=b.active_ally and ally.campaign_id::text=b.campaign_id join public.fenix_shared_agents ally_sheet on ally_sheet.id=ally.agent_id and ally_sheet.data->>'campaign_id'=b.campaign_id where b.agent_id=requested_agent_id and not b.dead;
    if relation_sides is not null then
      relation_extra := 1+floor(random()*relation_sides)::integer;
      total := total + relation_extra;
      dice := array_append(dice, relation_extra);
      expression := expression||' +'||relation_extra||' (Relação: 1d'||relation_sides||')';
    end if;
  end if;

  result := jsonb_build_object(
    'id', roll_id,
    'campaign_id', null,
    'agentName', left(agent_name, 100),
    'label', left(roll_label, 100),
    'expression', expression,
    'dice', to_jsonb(dice),
    'total', total + modifier,
    'secret', false,
    'created_at', rolled_at
  );
  insert into public.fenix_shared_rolls(id, agent_id, data, created_at)
    values (roll_id, requested_agent_id, result, rolled_at);
  return result;
end;
$function$;

commit;
