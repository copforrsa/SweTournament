-- Prevent a tournament from serving a poster stored for a different tournament.
create or replace function private.swe_composition_image_valid(p_url text, p_workspace_id uuid, p_tournament_id uuid)
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce((
    select exists (
      select 1
      from storage.objects o
      where o.bucket_id='team-composition-images'
        and o.name = substring(p_url from char_length('https://fbppesfxkvledwjemwsn.supabase.co/storage/v1/object/public/team-composition-images/')+1)
        and o.name like p_workspace_id::text || '/' || p_tournament_id::text || '/%'
        and split_part(o.name,'/',4)=''
        and o.name ~* '[.](png|jpe?g)$'
        and p_url = 'https://fbppesfxkvledwjemwsn.supabase.co/storage/v1/object/public/team-composition-images/' || o.name
    )
  ),false)
$$;
revoke all on function private.swe_composition_image_valid(text,uuid,uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_tournament_composition_visual_v1(p_tournament_id uuid, p_mode text, p_image_url text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'auth', 'pg_temp'
AS $function$
declare v_t public.tournaments%rowtype; v_mode text:=lower(coalesce(p_mode,''));
begin
  select * into v_t from public.tournaments where id=p_tournament_id for update;
  if not found or auth.uid() is null or not private.is_workspace_admin(v_t.workspace_id) then
    raise exception 'Accès administrateur requis';
  end if;
  if v_mode not in ('site','image','upload') then raise exception 'Mode de composition invalide'; end if;
  if v_mode in ('image','upload') and v_mode='upload' and coalesce(trim(p_image_url),'')='' then raise exception 'Image requise'; end if;
  if v_mode='image' and coalesce(trim(p_image_url),trim(v_t.composition_image_url),'')='' then
    raise exception 'Importe d’abord ton image JPG ou PNG';
  end if;

  if v_mode in ('image','upload') and not private.swe_composition_image_valid(
    case when v_mode='upload' then trim(p_image_url) else coalesce(nullif(trim(p_image_url),''),v_t.composition_image_url) end,
    v_t.workspace_id,v_t.id
  ) then
    raise exception 'Cette affiche est introuvable ou appartient à un autre tournoi. Importe une image pour ce tournoi.';
  end if;

  update public.tournaments
  set composition_display_mode=case when v_mode='upload' then composition_display_mode else v_mode end,
      composition_image_url=case when v_mode='upload' then trim(p_image_url)
                                 when v_mode='image' and coalesce(trim(p_image_url),'')<>'' then trim(p_image_url)
                                 else composition_image_url end
  where id=p_tournament_id
  returning * into v_t;

  return jsonb_build_object('ok',true,'mode',v_t.composition_display_mode,'image_url',v_t.composition_image_url);
end $function$
;

CREATE OR REPLACE FUNCTION public.get_public_workspace_snapshot(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare w public.workspaces%rowtype;
begin
  select * into w from public.workspaces where public_token=p_token and public_enabled=true;
  if not found then return null; end if;
  return jsonb_build_object(
    'workspace',jsonb_build_object('id',w.id,'name',w.name),
    'features',coalesce((select jsonb_build_object('rankings_enabled',coalesce(e.rankings_enabled,true),'player_ratings_enabled',coalesce(e.player_ratings_enabled,false)) from public.workspace_entitlements e where e.workspace_id=w.id),jsonb_build_object('rankings_enabled',true,'player_ratings_enabled',false)),
    'players',coalesce((select jsonb_agg(to_jsonb(p)-'workspace_id'-'skill_level') from public.players p where p.workspace_id=w.id),'[]'::jsonb),
    'tournament_group_levels',coalesce((select jsonb_agg(jsonb_build_object('tournament_id',g.tournament_id,'avg_rating',g.avg_rating)) from (select q.tournament_id,round(avg(q.player_avg)::numeric,1) avg_rating from (select distinct tp.tournament_id,tp.player_id,pr.player_avg from public.tournament_players tp join public.tournaments t on t.id=tp.tournament_id and t.workspace_id=w.id join (select r.player_id,avg(r.rating)::numeric player_avg from public.player_skill_ratings r where r.workspace_id=w.id and r.rating is not null group by r.player_id) pr on pr.player_id=tp.player_id where coalesce(tp.present,false)=true and coalesce(tp.registration_status,'')<>'waitlist') q group by q.tournament_id) g),'[]'::jsonb),
    'seasons',coalesce((select jsonb_agg(to_jsonb(s)-'workspace_id') from public.seasons s where s.workspace_id=w.id),'[]'::jsonb),
    'leagues',coalesce((select jsonb_agg(to_jsonb(l)-'workspace_id'-'created_by') from public.leagues l where l.workspace_id=w.id),'[]'::jsonb),
    'league_players',coalesce((select jsonb_agg(to_jsonb(lp)) from public.league_players lp join public.leagues l on l.id=lp.league_id where l.workspace_id=w.id),'[]'::jsonb),
    'tournaments',coalesce((select jsonb_agg((to_jsonb(t)-'workspace_id'-'created_by'-'venue_address'-'venue_latitude'-'venue_longitude') || case when coalesce(t.share_location,false) then jsonb_build_object('venue_address',t.venue_address,'venue_latitude',t.venue_latitude,'venue_longitude',t.venue_longitude,'share_location',true) else jsonb_build_object('share_location',false) end || case when t.teams_published_at is null then jsonb_build_object('composition_display_mode','site','composition_image_url',null,'rotation_state',null) when t.composition_display_mode is distinct from 'image' or not private.swe_composition_image_valid(t.composition_image_url,t.workspace_id,t.id) then jsonb_build_object('composition_display_mode','site','composition_image_url',null) else '{}'::jsonb end) from public.tournaments t where t.workspace_id=w.id),'[]'::jsonb),
    'tournament_players',coalesce((select jsonb_agg(to_jsonb(tp)) from public.tournament_players tp join public.tournaments t on t.id=tp.tournament_id where t.workspace_id=w.id),'[]'::jsonb),
    'teams',coalesce((select jsonb_agg(to_jsonb(tm)) from public.teams tm join public.tournaments t on t.id=tm.tournament_id where t.workspace_id=w.id and (t.teams_published_at is not null or (coalesce(tm.is_preformed,false) and t.registration_open and coalesce(t.generated_team_count,0)=0 and not exists(select 1 from public.teams generated where generated.tournament_id=t.id and not coalesce(generated.is_preformed,false))))),'[]'::jsonb),
    'team_players',coalesce((select jsonb_agg(to_jsonb(tp)-'rating_at_join') from public.team_players tp join public.teams tm on tm.id=tp.team_id join public.tournaments t on t.id=tm.tournament_id where t.workspace_id=w.id and (t.teams_published_at is not null or (coalesce(tm.is_preformed,false) and t.registration_open and coalesce(t.generated_team_count,0)=0 and not exists(select 1 from public.teams generated where generated.tournament_id=t.id and not coalesce(generated.is_preformed,false))))),'[]'::jsonb),
    'team_player_invitations',coalesce((select jsonb_agg(to_jsonb(i)) from public.team_player_invitations i join public.tournaments t on t.id=i.tournament_id where t.workspace_id=w.id),'[]'::jsonb),
    'matches',coalesce((select jsonb_agg(to_jsonb(m)) from public.matches m join public.tournaments t on t.id=m.tournament_id where t.workspace_id=w.id and t.teams_published_at is not null),'[]'::jsonb),
    'goals',coalesce((select jsonb_agg(to_jsonb(g)-'created_by') from public.goals g join public.matches m on m.id=g.match_id join public.tournaments t on t.id=m.tournament_id where t.workspace_id=w.id and t.teams_published_at is not null),'[]'::jsonb),
    'match_player_assignments',coalesce((select jsonb_agg(to_jsonb(a)-'updated_by') from public.match_player_assignments a join public.matches m on m.id=a.match_id join public.tournaments t on t.id=m.tournament_id where t.workspace_id=w.id and t.teams_published_at is not null),'[]'::jsonb),
    'sports_complexes',coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order,c.name) from public.sports_complexes c where c.active=true),'[]'::jsonb),
    'sports_pitches',coalesce((select jsonb_agg(to_jsonb(p) order by p.sort_order,p.name) from public.sports_pitches p where p.active=true),'[]'::jsonb)
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.get_public_registration_update_v1(p_token uuid, p_tournament_id uuid, p_revision text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  space uuid;
  revision text;
  snapshot jsonb;
  paid_players jsonb;
begin
  select w.id into space from public.workspaces w join public.tournaments t on t.workspace_id=w.id
  where w.public_enabled and w.public_token=p_token and t.id=p_tournament_id;
  if not found then return null; end if;

  -- Only payment confirmation is public. Keep receipt and charge details private.
  select coalesce(jsonb_object_agg(s.player_id::text,true),'{}'::jsonb) into paid_players
  from public.stripe_payments s join public.tournament_players r
    on r.tournament_id=s.tournament_id and r.player_id=s.player_id and r.present
  where s.workspace_id=space and s.tournament_id=p_tournament_id and s.kind='tournament_entry' and s.status='paid';

  -- Include row identities and versions so edits, additions and removals count,
  -- even when the number of players or the score stays the same.
  with versions(kind,id,version) as (
    select 'paid_entries','',paid_players::text
    union all select 'tour',t.id::text,t.xmin::text || ':' || (t.team_review_status='pending' and
      coalesce(t.team_review_deadline<=now(),false))::text || ':' || private.swe_composition_image_valid(t.composition_image_url,t.workspace_id,t.id)::text from public.tournaments t where t.id=p_tournament_id
    union all select 'workspace',w.id::text,w.xmin::text from public.workspaces w where w.id=space
    union all select 'entitlement','',e.xmin::text from public.workspace_entitlements e where e.workspace_id=space
    union all select 'plan','',c.xmin::text from public.workspace_commercial_access c where c.workspace_id=space
    union all select 'player',p.id::text,p.xmin::text from public.players p where p.workspace_id=space
    union all select 'registration',r.player_id::text,r.xmin::text from public.tournament_players r where r.tournament_id=p_tournament_id
    union all select 'team',t.id::text,t.xmin::text from public.teams t where t.tournament_id=p_tournament_id
    union all select 'member',p.team_id::text || p.player_id::text,p.xmin::text from public.team_players p join public.teams t on t.id=p.team_id where t.tournament_id=p_tournament_id
    union all select 'invitation',i.id::text,i.xmin::text from public.team_player_invitations i where i.tournament_id=p_tournament_id
    union all select 'match',m.id::text,m.xmin::text from public.matches m where m.tournament_id=p_tournament_id
    union all select 'goal',g.id::text,g.xmin::text from public.goals g join public.matches m on m.id=g.match_id where m.tournament_id=p_tournament_id
    union all select 'assignment',a.match_id::text || a.player_id::text,a.xmin::text from public.match_player_assignments a join public.matches m on m.id=a.match_id where m.tournament_id=p_tournament_id
    union all select 'rating',r.player_id::text,r.xmin::text from public.player_skill_ratings r where r.workspace_id=space
    union all select 'review',r.user_id::text,r.xmin::text from public.tournament_team_reviews r where r.tournament_id=p_tournament_id
    union all select 'role',wm.user_id::text,wm.xmin::text from public.workspace_members wm where wm.workspace_id=space and wm.role='coorganizer'
  )
  select md5(string_agg(kind || ':' || id || ':' || coalesce(version,''),'|' order by kind,id,version)) into revision from versions;
  if p_revision=revision then return jsonb_build_object('revision',revision); end if;
  snapshot:=public.get_public_workspace_snapshot_v2(p_token);
  if paid_players<>'{}'::jsonb then
    snapshot:=jsonb_set(snapshot,'{tournament_players}',(
      select jsonb_agg(case when row->>'tournament_id'=p_tournament_id::text and paid_players ? (row->>'player_id')
        then row||jsonb_build_object('online_paid',true) else row end order by ord)
      from jsonb_array_elements(snapshot->'tournament_players') with ordinality as rows(row,ord)
    ));
  end if;
  return jsonb_build_object('revision',revision,'snapshot',snapshot);
end;
$function$
;
