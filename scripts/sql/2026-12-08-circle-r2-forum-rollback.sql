-- Rollback for 2026-12-08-circle-r2-forum.sql. Drops only what that file created and restores what it changed. Never run automatically.
-- WARNING: this DESTROYS every forum thread, reply, vote, report and moderation-log row. Release 1 objects are not touched.
begin;

-- public functions (the API)
drop function if exists public.forum_state();
drop function if exists public.forum_boards();
drop function if exists public.forum_threads(text, timestamptz, uuid, integer, text, text);
drop function if exists public.forum_thread(uuid, timestamptz, uuid, integer);
drop function if exists public.forum_waiting(integer, timestamptz, uuid);
drop function if exists public.forum_post_thread(text, text, text, text, text, text, text);
drop function if exists public.forum_post_reply(uuid, text);
drop function if exists public.forum_vote(uuid, boolean);
drop function if exists public.forum_report(text, uuid, text);
drop function if exists public.forum_delete_own(text, uuid);
drop function if exists public.forum_mod_queue(integer, timestamptz, uuid);
drop function if exists public.forum_mod_decide(text, uuid, text);
drop function if exists public.forum_mod_set_status(uuid, text);
drop function if exists public.forum_mod_set_review(uuid, text);

-- tables (children first; the append-only trigger goes with mod_log)
drop table if exists circle_private.mod_log;
drop table if exists circle_private.reports;
drop table if exists circle_private.votes;
drop table if exists circle_private.replies;
drop table if exists circle_private.threads;
drop table if exists circle_private.boards;

-- helpers
drop function if exists circle_private.mod_log_guard();
drop function if exists circle_private.forum_remove(text, uuid);
drop function if exists circle_private.forum_thread_item(uuid, uuid);
drop function if exists circle_private.forum_author(uuid);
drop function if exists circle_private.forum_burst_check(uuid);
drop function if exists circle_private.forum_require_mod();
drop function if exists circle_private.forum_member();
drop function if exists circle_private.forum_admitted();
drop function if exists circle_private.screen_plain(text[]);
drop function if exists circle_private.screen_many(text[]);
drop function if exists circle_private.screen_text(text);
drop function if exists circle_private.screen_norm(text);

-- config: the gate and the tester list
alter table circle_private.config drop column if exists forum_testers;
alter table circle_private.config drop column if exists forum_open;

-- restore Release 1's grant on the profile view (R1: revoke all, then select to anon and authenticated)
revoke all on public.public_profiles from public, anon, authenticated;
grant select on public.public_profiles to anon, authenticated;

commit;
