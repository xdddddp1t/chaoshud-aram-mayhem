-- Least-privilege execution bridge between `party_broker` (owner of private.party_*)
-- and `public.rank_of` / `private.session_discord_id` (both SECURITY DEFINER, owned by postgres).
-- `anon` and `authenticated` remain 100% denied on all rank tables and rank helper functions.

alter function public.rank_of(text) security definer;
alter function private.session_discord_id(text) security definer;

revoke all on function public.rank_of(text) from public, anon, authenticated;
grant execute on function public.rank_of(text) to service_role, party_broker;

revoke all on function private.session_discord_id(text) from public, anon, authenticated;
grant execute on function private.session_discord_id(text) to party_broker;

alter function private.party_create(text, integer, boolean, text, text, integer, text, text) owner to party_broker;
alter function private.party_join(text, text, text, text, integer, text, text) owner to party_broker;
alter function private.party_poll(text, text, boolean, text, text, text, integer, text, text) owner to party_broker;
alter function private.party_sync_lobby(text, text, integer, boolean, text, text, text, integer, text, text) owner to party_broker;

notify pgrst, 'reload schema';
