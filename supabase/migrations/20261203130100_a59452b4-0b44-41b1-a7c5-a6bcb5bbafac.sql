-- Audit H07: a session revocation must also kill the session binding.
--
-- Deleting auth.sessions stops refresh, but an access JWT stays valid until it
-- expires. requireBoundSession rejects any token whose fingerprint is
-- 'revoked', so marking the user's fingerprints revoked closes that window.
-- Same signature, return value (auth sessions removed) and grants as before.

create or replace function public.revoke_user_sessions(_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  -- Removing sessions cascades to their refresh tokens, so no device can renew.
  delete from auth.sessions where user_id = _user_id;
  get diagnostics n = row_count;

  update public.session_fingerprints
     set status = 'revoked'
   where user_id = _user_id
     and status <> 'revoked';

  return n;
end;
$$;

revoke all on function public.revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;
comment on function public.revoke_user_sessions(uuid) is
  'Service-role only: signs a user out on every device and revokes their session bindings. Called after a staff password reset.';
