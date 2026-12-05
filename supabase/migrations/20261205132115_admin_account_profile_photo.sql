alter table public.user_onboarding_profiles add column if not exists avatar_url text;

-- The admin home already reads this account record once during sign-in.
create or replace function public.get_my_onboarding_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account public.user_onboarding_profiles%rowtype;
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Authentification requise'; end if;
  select * into account from public.user_onboarding_profiles where user_id=uid;
  return jsonb_build_object(
    'primary_intent', account.primary_intent,
    'completed', account.onboarding_completed_at is not null,
    'owned_workspaces', (select count(*) from public.workspaces where owner_user_id=uid),
    'coorganizer_spaces', (select count(*) from public.workspace_members where user_id=uid and role='coorganizer' and coalesce(active,true)),
    'avatar_url', coalesce((select nullif(avatar_url,'') from public.global_player_profiles where user_id=uid),account.avatar_url)
  );
end;
$$;

create or replace function private.save_my_admin_profile_photo(p_workspace_id uuid, p_filename text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  object_name text := uid::text || '/' || p_filename;
  photo text;
begin
  if uid is null or not private.is_workspace_admin(p_workspace_id) then
    raise exception 'Accès administrateur requis';
  end if;
  if p_filename is null or p_filename !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(jpg|png|webp)$' then
    raise exception 'Nom de photo invalide';
  end if;
  if not exists(select 1 from storage.objects where bucket_id='player-avatars' and name=object_name) then
    raise exception 'Photo importée introuvable';
  end if;
  photo := 'https://fbppesfxkvledwjemwsn.supabase.co/storage/v1/object/public/player-avatars/' || object_name;

  insert into public.user_onboarding_profiles (user_id,avatar_url) values(uid,photo)
  on conflict(user_id) do update set avatar_url=excluded.avatar_url,updated_at=now();

  update public.global_player_profiles set avatar_url=photo,updated_at=now()
   where user_id=uid and avatar_url is distinct from photo;
  update public.players p set avatar_url=photo
   where p.avatar_url is distinct from photo and (
     exists(select 1 from public.global_player_profiles g where g.id=p.global_player_id and g.user_id=uid)
     or (p.global_player_id is null and exists(
       select 1 from public.workspace_members wm where wm.user_id=uid and wm.active
       and wm.workspace_id=p.workspace_id and wm.linked_player_id=p.id
     ))
   );
  return photo;
end;
$$;

create or replace function public.save_my_admin_profile_photo(p_workspace_id uuid, p_filename text)
returns text language sql security invoker set search_path = '' as $$
  select private.save_my_admin_profile_photo(p_workspace_id,p_filename);
$$;

revoke all on function private.save_my_admin_profile_photo(uuid,text) from public,anon;
revoke all on function public.save_my_admin_profile_photo(uuid,text) from public,anon;
grant execute on function private.save_my_admin_profile_photo(uuid,text) to authenticated;
grant execute on function public.save_my_admin_profile_photo(uuid,text) to authenticated;
