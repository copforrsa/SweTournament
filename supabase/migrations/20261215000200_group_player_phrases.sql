create table private.swe_group_player_phrases (
 id uuid primary key default gen_random_uuid(),
 player_id uuid not null references public.players(id) on delete cascade,
 phrase text not null check(char_length(trim(phrase)) between 1 and 240),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index swe_group_player_phrases_player_idx on private.swe_group_player_phrases(player_id,created_at desc);
alter table private.swe_group_player_phrases enable row level security;
revoke all on private.swe_group_player_phrases from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.manage_group_player_phrases_v1(p_player_id uuid, p_action text DEFAULT 'list'::text, p_phrase_id uuid DEFAULT NULL::uuid, p_phrase text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare wid uuid; clean text:=trim(coalesce(p_phrase,'')); affected integer;
begin
 if auth.uid() is null then raise exception 'Connexion requise' using errcode='42501';end if;
 select p.workspace_id into wid from public.players p where p.id=p_player_id and p.is_group_member is distinct from false;
 if wid is null or not (
 private.is_workspace_admin(wid) or exists(select from public.workspace_members wm join public.coorganizer_permissions cp on cp.workspace_id=wm.workspace_id and cp.user_id=wm.user_id where wm.workspace_id=wid and wm.user_id=auth.uid() and wm.role='coorganizer' and wm.active=true and cp.can_edit_player_personal_info=true)
 ) then raise exception 'Accès refusé' using errcode='42501';end if;
 if p_action not in ('list','add','edit','delete') or p_action is null then raise exception 'Action inconnue';end if;
 if p_action<>'list' then
 perform 1 from public.players where id=p_player_id for update;
 if p_action in ('add','edit') and char_length(clean) not between 1 and 240 then raise exception 'La phrase doit contenir entre 1 et 240 caractères.';end if;
 if p_action='add' then
 if (select count(*) from private.swe_group_player_phrases where player_id=p_player_id)>=30 then raise exception '30 phrases maximum par joueur';end if;
 insert into private.swe_group_player_phrases(player_id,phrase,created_by) values(p_player_id,clean,auth.uid());
 elsif p_action='edit' then
 update private.swe_group_player_phrases set phrase=clean,updated_at=now() where id=p_phrase_id and player_id=p_player_id;
 get diagnostics affected=row_count;if affected=0 then raise exception 'Phrase introuvable';end if;
 elsif p_action='delete' then
 delete from private.swe_group_player_phrases where id=p_phrase_id and player_id=p_player_id;
 get diagnostics affected=row_count;if affected=0 then raise exception 'Phrase introuvable';end if;
 end if;
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'phrase',phrase,'created_at',created_at,'updated_at',updated_at) order by created_at desc,id),'[]'::jsonb) from private.swe_group_player_phrases where player_id=p_player_id);
end $function$;
revoke all on function public.manage_group_player_phrases_v1(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.manage_group_player_phrases_v1(uuid,text,uuid,text) to authenticated;
