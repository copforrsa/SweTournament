alter table public.community_venues
 add column surface text check(surface in ('synthetic','asphalt','grass')),
 add column has_goals boolean, add column night_lights boolean,
 add column grass_kept boolean, add column photos text[] not null default '{}'
 check(cardinality(photos)<=5);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('swe-grounds','swe-grounds',false,5242880,array['image/jpeg']);
create function private.ground_photo_visible(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.community_venues v where path=any(v.photos) and (v.owner_user_id=auth.uid() or (v.status='active' and v.share_on_swe) or private.is_platform_super_admin()))
$$;
revoke all on function private.ground_photo_visible from public,anon;
grant execute on function private.ground_photo_visible to authenticated;
create policy grounds_upload on storage.objects for insert to authenticated with check
 (bucket_id='swe-grounds' and public.can_create_community_venue() and name ~ ('^'||auth.uid()::text||'/[a-f0-9-]{36}[.]jpg$'));
create policy grounds_read on storage.objects for select to authenticated using
 (bucket_id='swe-grounds' and (split_part(name,'/',1)=auth.uid()::text or private.ground_photo_visible(name)));
create policy grounds_cleanup on storage.objects for delete to authenticated using
 (bucket_id='swe-grounds' and split_part(name,'/',1)=auth.uid()::text and not private.ground_photo_visible(name));
alter function public.create_community_venue(text,text,numeric,numeric,text,boolean) set schema private;
revoke all on function private.create_community_venue(text,text,numeric,numeric,text,boolean) from public,anon,authenticated;
create function public.create_community_venue(p_name text,p_address text,p_latitude numeric,p_longitude numeric,p_photo_url text,p_share_on_swe boolean default true,
 p_surface text default null,p_goals boolean default null,p_lights boolean default null,p_kept boolean default null,p_photos text[] default '{}')
 returns uuid language plpgsql security definer set search_path='' as $$
declare vid uuid;
begin
 if not public.can_create_community_venue() then raise exception 'Abonnement requis'; end if;
 if not coalesce(private.is_platform_super_admin(),false) or p_surface is not null then
 if p_surface is null or p_surface not in ('synthetic','asphalt','grass') or p_goals is null or p_lights is null or (p_surface='grass' and p_kept is null) then raise exception 'Complète la fiche terrain.';end if;
 end if;
 if p_photos is null or cardinality(p_photos)>5 or cardinality(p_photos)<>(select count(*) from storage.objects where bucket_id='swe-grounds' and name=any(p_photos) and split_part(name,'/',1)=auth.uid()::text) then raise exception 'Photos invalides ou trop nombreuses.';end if;
 vid:=private.create_community_venue(p_name,p_address,p_latitude,p_longitude,p_photo_url,p_share_on_swe);
 update public.community_venues set surface=p_surface,has_goals=p_goals,night_lights=p_lights,grass_kept=case when p_surface='grass' then p_kept end,photos=p_photos where id=vid;
 return vid;
end $$;
revoke all on function public.create_community_venue from public,anon;
grant execute on function public.create_community_venue to authenticated;
do $$
declare src text;fn regprocedure;
begin
 for fn in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in ('manage_simple_venues_v1','get_community_swe_venues') loop
 src:=pg_get_functiondef(fn);
 if position('''address'',v.address' in src)=0 then raise exception 'Unexpected venue function';end if;
 execute replace(src,'''address'',v.address','''address'',v.address,''surface'',v.surface,''goals'',v.has_goals,''lights'',v.night_lights,''kept'',v.grass_kept,''photos'',v.photos');
 end loop;
end $$;
