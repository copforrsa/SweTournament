begin;
do $test$
declare
 a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 w uuid; t uuid; token uuid:=gen_random_uuid(); result jsonb;
begin
 insert into auth.users(id) values(a),(c),(outsider);
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.workspaces(name,owner_user_id,public_token,public_enabled) values('QA',a,token,true) returning id into w;
 insert into public.workspace_members(workspace_id,user_id,role,active) values(w,a,'admin',true),(w,c,'coorganizer',true) on conflict do nothing;
 insert into public.workspace_admin_profiles(workspace_id,user_id,first_name,last_name) values(w,a,'Test','Admin')
 on conflict do nothing; update public.workspace_admin_profiles set first_name='Test' where workspace_id=w and user_id=a;
 insert into public.tournaments(workspace_id,name,format,tournament_date,registration_deadline,short_code,status)
 values(w,'Terminé','conquest',current_date-1,now(),substr(gen_random_uuid()::text,1,6),'finished'),
       (w,'Test','conquest',current_date+1,now(),substr(gen_random_uuid()::text,1,6),'draft');
 select id into t from public.tournaments where workspace_id=w and status='draft';
 set local role authenticated;
 result:=public.get_manager_overview_v1(w);
 if result#>>'{settings,admin_profile,first_name}' is distinct from 'Test' or not (result ? 'requests') then raise exception 'Profil absent'; end if;
 if (select count(*) from public.get_tournament_rating_evaluators_v1(t))<>1 then raise exception 'Evaluators'; end if;
 perform public.get_admin_rating_reports_v1(w);
 perform public.get_latest_tournament_experience_rating(w);
 perform public.get_public_previous_tournament_teaser(token,t);
 perform public.swe_discovery_details_v1();
 perform public.record_swe_page_view('app:notifications');
 perform public.record_swe_page_view('app:coorganizers');
 perform set_config('request.jwt.claim.sub',c::text,true);
 if public.get_manager_overview_v1(w) ? 'settings' or public.get_admin_rating_reports_v1(w)<>'[]'::jsonb then raise exception 'Admin data exposed'; end if;
 if public.get_my_tournament_presentation_v1(t)->>'is_coorganizer' is distinct from 'true' then raise exception 'Missing presentation'; end if;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 if public.get_my_tournament_presentation_v1(t) is not null then raise exception 'Presentation visible'; end if;
 begin
   perform public.get_manager_overview_v1(w);
   raise exception 'Non-member allowed';
 exception when insufficient_privilege then null;
 end;
 reset role;
end $test$;
rollback;
