-- Read first/last name with the existing, owner-scoped settings request.
-- No grant on workspace_admin_profiles; the caller cannot request another user.
do $migration$
declare src text; updated text; patch record;
begin
  for patch in select * from (values
    ('public.get_my_organizer_settings(uuid)', $a$'legal_status',coalesce(v_status,'individual'),$a$,
      $b$'legal_status',coalesce(v_status,'individual'),
          'admin_profile',(select jsonb_build_object('first_name',ap.first_name,'last_name',ap.last_name)
             from public.workspace_admin_profiles ap where ap.workspace_id=p_workspace_id and ap.user_id=v_uid),$b$),
    ('public.get_tournament_rating_evaluators_v1(uuid)','select wm.user_id,u.email,','select wm.user_id,u.email::text,'),
    ('public.get_public_previous_tournament_teaser(uuid,uuid)','coalesce(finished_at,created_at) desc','created_at desc,id desc'),
    ('public.get_latest_tournament_experience_rating(uuid)','coalesce(finished_at,created_at) desc','created_at desc,id desc'),
    ('public.swe_discovery_details_v1()', $a$left(coalesce(t.registration_briefing,''),1200)$a$,
      $b$left(coalesce(t.registration_briefing->>'general',case when jsonb_typeof(t.registration_briefing)='string' then t.registration_briefing#>>'{}' end,''),1200)$b$),
    ('public.record_swe_page_view(text,uuid,uuid)',$a$'app:permissions','app:tournaments'$a$,
      $b$'app:permissions','app:coorganizers','app:notifications','app:tournaments'$b$)
  ) as changes(sig,old_text,new_text) loop
    src:=pg_get_functiondef(patch.sig::regprocedure);
    updated:=replace(src,patch.old_text,patch.new_text);
    if src=updated then raise exception 'Unexpected definition for %',patch.sig; end if;
    execute updated;
  end loop;
end $migration$;

-- The private function checks auth.uid(), active membership, role and tournament.
-- Keep it private and expose only the existing authenticated entry point.
alter function public.get_my_tournament_presentation_v1(uuid) security definer;
revoke all on function public.get_my_tournament_presentation_v1(uuid) from public,anon;
grant execute on function public.get_my_tournament_presentation_v1(uuid) to authenticated;

-- One HTTP round trip. Reuse the original permissions of each authenticated RPC.
create or replace function public.get_manager_overview_v1(p_workspace_id uuid)
returns jsonb language plpgsql security invoker set search_path=''
as $fn$
declare admin boolean; result jsonb;
begin
  select wm.role='admin' into admin from public.workspace_members wm
    where wm.workspace_id=p_workspace_id and wm.user_id=(select auth.uid())
      and wm.active and wm.role in ('admin','coorganizer');
  if admin is null then raise exception 'Accès refusé' using errcode='42501'; end if;
  result:=jsonb_build_object(
    'count',public.get_workspace_coorganizer_count(p_workspace_id),
    'access',public.get_workspace_organizer_access(p_workspace_id),
    'features',(select to_jsonb(x) from public.get_workspace_features_v2(p_workspace_id) x limit 1),
    'commercial',(select to_jsonb(x) from public.get_workspace_commercial_access(p_workspace_id) x limit 1));
  if admin then
    result:=result||jsonb_build_object(
      'billing',(select to_jsonb(x) from public.get_workspace_billing_status(p_workspace_id) x limit 1),
      'settings',public.get_my_organizer_settings(p_workspace_id),
      'requests',coalesce((select jsonb_agg(x) from public.list_workspace_player_requests(p_workspace_id) x),'[]'::jsonb),
      'links',coalesce((select jsonb_agg(x) from public.admin_get_identity_link_requests(p_workspace_id) x),'[]'::jsonb),
      'coorganizers',coalesce((select jsonb_agg(x) from public.admin_get_coorganizer_permissions(p_workspace_id) x),'[]'::jsonb),
      'quota',public.get_my_coorganizer_quota_request(p_workspace_id));
  end if;
  return result;
end $fn$;
revoke all on function public.get_manager_overview_v1(uuid) from public,anon;
grant execute on function public.get_manager_overview_v1(uuid) to authenticated;

-- Load at most the eight most recent reports, and only when requested.
create or replace function public.get_admin_rating_reports_v1(p_workspace_id uuid)
returns jsonb language sql security invoker set search_path=''
as $fn$
 select coalesce(jsonb_agg(public.admin_get_tournament_rating_report_v2(r.id) order by r.tournament_date desc,r.id),'[]'::jsonb)
 from (select t.id,t.tournament_date from public.tournaments t
       where t.workspace_id=p_workspace_id and t.status='finished' and exists(
         select from public.workspace_members wm where wm.workspace_id=t.workspace_id
          and wm.user_id=(select auth.uid()) and wm.active and wm.role='admin')
       order by t.tournament_date desc,t.id limit 8) r;
$fn$;
revoke all on function public.get_admin_rating_reports_v1(uuid) from public,anon;
grant execute on function public.get_admin_rating_reports_v1(uuid) to authenticated;
