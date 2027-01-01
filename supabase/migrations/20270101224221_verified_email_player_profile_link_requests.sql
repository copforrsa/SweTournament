-- Email matching proposes a link; it never grants ownership from an unverified registration declaration.
create index if not exists registration_contact_declarations_email_v1 on private.registration_contact_declarations_v1(email,workspace_id,player_id);

create or replace function private.my_registration_email_profiles_v1(p_tournament_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare uid uuid:=auth.uid(); verified_email text; gid uuid; wid uuid; result jsonb;
begin
 if uid is null then raise exception 'Connexion requise' using errcode='42501';end if;
 select lower(btrim(u.email)) into verified_email from auth.users u where u.id=uid and u.email_confirmed_at is not null;
 if verified_email is null then raise exception 'Confirme ton adresse email avant de rechercher ton profil.' using errcode='42501';end if;
 perform private.require_player_account_access_v4469();
 if p_tournament_id is not null then
   select t.workspace_id into wid from public.tournaments t where t.id=p_tournament_id;
   if wid is null then return '[]'::jsonb;end if;
 end if;
 select g.id into gid from public.global_player_profiles g where g.user_id=uid;
 with matched as (
  select distinct on(d.player_id) d.player_id,d.workspace_id,d.declared_at,t.name tournament_name
  from private.registration_contact_declarations_v1 d
  join public.tournaments t on t.id=d.tournament_id and t.workspace_id=d.workspace_id
  join public.tournament_players tp on tp.tournament_id=d.tournament_id and tp.player_id=d.player_id and tp.present and tp.registration_status in ('confirmed','waitlist')
  where d.email=verified_email and (wid is null or d.workspace_id=wid)
  order by d.player_id,d.declared_at desc
 ), candidates as (
  select p.id player_id,p.name player_name,w.name workspace_name,m.tournament_name,
   case when p.global_player_id=gid then 'linked'
        when p.global_player_id is not null or exists(select 1 from public.players other where other.workspace_id=p.workspace_id and other.global_player_id=gid and other.id<>p.id) then 'conflict'
        when exists(select 1 from public.player_identity_link_requests r where r.player_id=p.id and r.requested_by_user_id=uid and r.status='pending') then 'pending'
        else 'available' end status
  from matched m join public.players p on p.id=m.player_id and p.workspace_id=m.workspace_id
  join public.workspaces w on w.id=m.workspace_id where p.active
 )
 select coalesce(jsonb_agg(to_jsonb(c) order by c.workspace_name,c.player_name,c.player_id),'[]'::jsonb) into result from candidates c;
 return result;
end $$;
revoke all on function private.my_registration_email_profiles_v1(uuid) from public,anon,authenticated;
grant execute on function private.my_registration_email_profiles_v1(uuid) to authenticated;
create or replace function public.my_registration_email_profiles_v1(p_tournament_id uuid default null)
returns jsonb language sql stable set search_path to '' as $$ select private.my_registration_email_profiles_v1(p_tournament_id) $$;
revoke all on function public.my_registration_email_profiles_v1(uuid) from public,anon,authenticated;
grant execute on function public.my_registration_email_profiles_v1(uuid) to authenticated;

create or replace function private.request_my_registration_email_link_v1(p_player_id uuid,p_tournament_id uuid default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare uid uuid:=auth.uid(); verified_email text; candidate jsonb; player_code text; result jsonb;
begin
 if uid is null then raise exception 'Connexion requise' using errcode='42501';end if;
 select lower(btrim(u.email)) into verified_email from auth.users u where u.id=uid and u.email_confirmed_at is not null;
 if verified_email is null then raise exception 'Confirme ton adresse email avant de demander le rattachement.' using errcode='42501';end if;
 -- Guard against taking ownership of a different existing global profile via an old email.
 if exists(select 1 from public.global_player_profiles g where g.normalized_email=verified_email and g.user_id is not null and g.user_id<>uid) then
  raise exception 'Cet email doit être vérifié par l’équipe SWÉ avant de rattacher un profil.';
 end if;
 select x into candidate from jsonb_array_elements(private.my_registration_email_profiles_v1(p_tournament_id)) x where x->>'player_id'=p_player_id::text;
 if candidate is null then raise exception 'Aucun profil correspondant à ton adresse email vérifiée.' using errcode='42501';end if;
 if candidate->>'status'='linked' then return jsonb_build_object('status','already_linked');end if;
 if candidate->>'status'='pending' then return jsonb_build_object('status','pending');end if;
 if candidate->>'status'<>'available' then raise exception 'Ce profil nécessite une vérification par l’organisateur.';end if;
 select p.group_player_code into player_code from public.players p where p.id=p_player_id and p.active;
 if player_code is null then raise exception 'Profil introuvable';end if;
 result:=public.request_my_group_player_link(player_code);
 return jsonb_build_object('status',result->>'status','player_name',result->>'player_name');
end $$;
revoke all on function private.request_my_registration_email_link_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function private.request_my_registration_email_link_v1(uuid,uuid) to authenticated;
create or replace function public.request_my_registration_email_link_v1(p_player_id uuid,p_tournament_id uuid default null)
returns jsonb language sql set search_path to '' as $$ select private.request_my_registration_email_link_v1(p_player_id,p_tournament_id) $$;
revoke all on function public.request_my_registration_email_link_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.request_my_registration_email_link_v1(uuid,uuid) to authenticated;
