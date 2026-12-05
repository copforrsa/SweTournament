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
      coalesce(t.team_review_deadline<=now(),false))::text from public.tournaments t where t.id=p_tournament_id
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
$function$;

create or replace function public.public_tournament_registration_state(p_token uuid,p_tournament_id uuid)
returns table(tournament_id uuid,registration_open boolean,registration_deadline timestamptz,status text)
language sql security definer set search_path='' as $$
 select t.id,t.registration_open,t.registration_deadline,t.status from public.tournaments t
 join public.workspaces w on w.id=t.workspace_id and w.public_enabled
 where t.id=p_tournament_id and w.public_token=p_token;
$$;
