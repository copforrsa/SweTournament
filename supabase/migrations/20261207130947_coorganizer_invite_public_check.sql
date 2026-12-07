-- The invite landing page runs before login. This read-only check requires
-- both the invitation ID and matching email. Acceptance still requires login.
grant execute on function public.get_coorganizer_invite_auth_state(text,text) to anon;
notify pgrst, 'reload schema';
