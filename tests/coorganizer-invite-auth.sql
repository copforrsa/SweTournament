begin;
do $test$
declare
  admin_id uuid:=gen_random_uuid();
  invitee uuid:=gen_random_uuid();
  addr text:=invitee::text||'@example.invalid';
  ws uuid; invitation uuid; state jsonb;
begin
  insert into auth.users(id,email) values(admin_id,admin_id::text||'@example.invalid');
  insert into public.workspaces(name,owner_user_id,public_token)
  values('Test invitation',admin_id,gen_random_uuid()) returning id into ws;
  insert into public.workspace_invites(workspace_id,email,role,invited_by,payment_responsibility,payment_status)
  values(ws,addr,'coorganizer',admin_id,'admin','paid') returning id into invitation;
  execute 'set local role anon';
  state:=public.get_coorganizer_invite_auth_state(invitation::text,addr);
  if state is distinct from '{"valid":true,"account_exists":false}'::jsonb then raise exception 'new account check';end if;
  if has_function_privilege('anon','public.accept_workspace_invite(uuid)','EXECUTE') then raise exception 'anonymous acceptance';end if;
  execute 'reset role';
  insert into auth.users(id,email) values(invitee,addr);
  execute 'set local role anon';
  if public.get_coorganizer_invite_auth_state(invitation::text,addr) is distinct from '{"valid":true,"account_exists":true}'::jsonb then raise exception 'existing account check';end if;
  if public.get_coorganizer_invite_auth_state(invitation::text,'x'||addr) is distinct from '{"valid":false,"account_exists":false}'::jsonb then raise exception 'wrong recipient';end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub',invitee::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',invitee,'email',addr,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  if not exists(select 1 from public.workspace_invites where id=invitation and accepted_at is null) then raise exception 'recipient access missing';end if;
  perform public.accept_workspace_invite(invitation);
  execute 'reset role';
  if not exists(select 1 from public.workspace_members where workspace_id=ws and user_id=invitee and role='coorganizer' and active) then raise exception 'membership missing';end if;
  execute 'set local role anon';
  if public.get_coorganizer_invite_auth_state(invitation::text,addr) is distinct from '{"valid":false,"account_exists":false}'::jsonb then raise exception 'used invitation';end if;
end $test$;
select 'Vérification anonyme, destinataire, acceptation et activation validés' as resultat;
rollback;
