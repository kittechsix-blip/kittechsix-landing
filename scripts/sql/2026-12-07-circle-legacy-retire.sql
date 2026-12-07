-- Circle Release 1: retire the old email-only Circle RPCs on the SHARED project.
-- STATUS: NOT APPLIED. Run ONLY on the owner's explicit go, and ONLY on the SHARED project (the one that applied
-- 2026-12-06-circle-notifications.sql), after the new Circle project is live and the Vercel env vars are set.
-- Running this earlier breaks the current production request flow (api/circle-request.mjs legacy path).
-- AFTER APPLYING: remove CIRCLE_QUEUE_SECRET from Vercel (the legacy queue capability is dead once these grants are revoked).
begin;
revoke execute on function public.circle_enroll(text) from public, anon, authenticated;
revoke execute on function public.circle_claim(uuid) from public, anon, authenticated;
revoke execute on function public.circle_finish(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.circle_status() from public, anon, authenticated;
commit;
