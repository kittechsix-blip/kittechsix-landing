-- Circle hardening, 2026-12-15 (security audit 2026-12-14 findings 2 and 3). Apply to the Circle project ONLY
-- (kittech-circle, ocpcxnayfxszzwiwvmqr), after Release 1, 1b and 2a. NOT APPLIED until the security reviewer signs off.
-- 1. forum_report: a live post is auto-hidden only when reports from at least `report_hide_threshold` (default 3) DISTINCT
--    eligible members are open on it. Eligible = the same test as before, per reporter: an active member with an approved first
--    post, with fewer than 2 of their earlier reports restored by a moderator. Unchanged: 5 reports a day per member, duplicate
--    report refusal (already_reported), no reports on your own or a moderator's post, the identical reply whether or not the
--    report hid the post, the mod_cleared_at rule (a moderator-restored post is not re-hidden by member reports).
--    Moderator override: a report from a moderator hides the post at once, whatever the threshold or mod_cleared_at. (Before
--    this file a moderator's report hid only if their first_post_approved flag was true, which moderators skip; the moderator
--    functions have no hide action, only remove, so this is the only immediate-hide path.) Flagged for the reviewer.
-- 2. circle_submit_request: adds a global hourly bucket of 30 (the legacy enroll cap) on top of the per-network cap of 20.
--    A full global bucket returns 'ip_limited' so the API answers the same 429 / Retry-After as today; no API change.
--    Trade-off: a flood can fill the global bucket and make honest requesters wait up to an hour (same as legacy enroll).
-- 3. circle_purge: also deletes requests still 'pending' 30 days after their latest submission (submitted_at), and cancels
--    their unsent owner mail first. Their decision tokens go with them (on delete cascade); mail and approved_emails keep
--    their rows with request_id set null. Declined/approved handling is unchanged.
-- Idempotent (create or replace, add column if not exists). Rollback: re-run the r1b file for circle_submit_request, the
-- r1 file's circle_purge body, and the r2 file's forum_report body; the config column may stay.
begin;

alter table circle_private.config add column if not exists report_hide_threshold integer not null default 3 check (report_hide_threshold between 1 and 10);

-- forum_report: identical to 2026-12-08-circle-r2-forum.sql except the final hide decision.
create or replace function public.forum_report(p_target_kind text, p_target_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := circle_private.forum_member(); v_reason text := nullif(btrim(coalesce(p_reason, '')), ''); v_flags text[];
        v_state text; v_author uuid; v_cleared timestamptz; v_hides boolean; v_need integer; v_eligible integer;
begin
 if p_target_kind is null or p_target_kind not in ('thread', 'reply') or p_target_id is null or (v_reason is not null and length(v_reason) > 300) then
   raise exception 'invalid_fields' using errcode = '22023';
 end if;
 v_flags := circle_private.screen_many(array[v_reason]);
 if cardinality(v_flags) > 0 then
   raise exception 'screen_flagged' using errcode = '22023', detail = circle_private.screen_plain(v_flags);
 end if;
 if p_target_kind = 'thread' then
   select t.state, t.author_id, t.mod_cleared_at into v_state, v_author, v_cleared from circle_private.threads t where t.id = p_target_id for update;
 else
   select r.state, r.author_id, r.mod_cleared_at into v_state, v_author, v_cleared
     from circle_private.replies r join circle_private.threads t on t.id = r.thread_id
     where r.id = p_target_id and t.state = 'live' for update of r;
 end if;
 if not found or v_state <> 'live' then raise exception 'not_found' using errcode = 'P0002'; end if;
 if v_author = uid or (v_author is not null and exists (select 1 from public.moderators d where d.user_id = v_author)) then
   raise exception 'not_allowed' using errcode = '42501';
 end if;
 if (select count(*) from circle_private.reports x where x.reporter_id = uid and x.created_at > now() - interval '24 hours') >= 5 then
   raise exception 'rate_limited' using errcode = '54000';
 end if;
 begin
   insert into circle_private.reports(target_kind, target_id, reporter_id, reason) values (p_target_kind, p_target_id, uid, v_reason);
 exception when unique_violation then
   raise exception 'already_reported' using errcode = '23505';
 end;
 -- The target row is locked above, so two simultaneous reports are counted one after the other.
 v_need := greatest(1, coalesce((select c.report_hide_threshold from circle_private.config c), 3));
 select count(distinct x.reporter_id) into v_eligible
   from circle_private.reports x
   join public.members m on m.user_id = x.reporter_id and m.status = 'active' and m.first_post_approved
   where x.target_kind = p_target_kind and x.target_id = p_target_id and x.resolved_at is null
     and (select count(*) from circle_private.reports y where y.reporter_id = x.reporter_id and y.resolution = 'restored') < 2;
 -- A moderator's own report hides at once (the moderators' immediate-hide path: forum_mod_decide has no hide action, only remove).
 -- Members need v_need distinct eligible reporters, and never re-hide what a moderator restored.
 v_hides := exists (select 1 from public.moderators d where d.user_id = uid) or (v_cleared is null and v_eligible >= v_need);
 if v_hides then
   if p_target_kind = 'thread' then
     update circle_private.threads t set state = 'hidden', hold_reason = 'report' where t.id = p_target_id;
   else
     update circle_private.replies r set state = 'hidden', hold_reason = 'report' where r.id = p_target_id;
   end if;
 end if;
 return jsonb_build_object('state', 'received', 'hold_reason_plain', null);
end $$;
revoke all on function public.forum_report(text, uuid, text) from public, anon, authenticated;
grant execute on function public.forum_report(text, uuid, text) to authenticated;

-- circle_submit_request: identical to 2026-12-08-circle-r1b-no-confirm.sql except the global bucket after the per-network one.
create or replace function public.circle_submit_request(p_email text, p_display_name text, p_role_label text, p_workplace text, p_reason text, p_ip_hash text)
returns text language plpgsql security definer set search_path = pg_catalog, extensions as $$
#variable_conflict use_variable
declare addr text := lower(btrim(p_email)); nm text := btrim(p_display_name); wp text := nullif(btrim(coalesce(p_workplace, '')), '');
        why text := btrim(coalesce(p_reason, '')); bucket int; cur circle_private.requests%rowtype;
begin
 perform circle_private.authorize();
 if addr is null or length(addr) > 254 or addr !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or nm is null or length(nm) not between 1 and 60
    or not circle_private.valid_role(p_role_label)
    or length(coalesce(wp, '')) > 120 or length(why) not between 1 and 500
    or p_ip_hash is null or length(p_ip_hash) < 16 then
   raise exception 'invalid_fields' using errcode = '22023';
 end if;
 -- 20 per hour per ip_hash (hospital networks share one address); the bucket key is per hash, so one address cannot exhaust another's allowance.
 insert into circle_private.rate_buckets as b(key, window_start, count) values ('ip:' || p_ip_hash, date_trunc('hour', now()), 1)
   on conflict (key, window_start) do update set count = b.count + 1 returning b.count into bucket;
 if bucket > 20 then return 'ip_limited'; end if;
 -- 30 per hour in total, whatever the network (legacy enroll's cap). Only requests that passed the per-network cap count here.
 insert into circle_private.rate_buckets as b(key, window_start, count) values ('global:submit', date_trunc('hour', now()), 1)
   on conflict (key, window_start) do update set count = b.count + 1 returning b.count into bucket;
 if bucket > 30 then return 'ip_limited'; end if;
 perform pg_advisory_xact_lock(hashtext(addr));
 select * into cur from circle_private.requests r where r.email = addr::extensions.citext for update;
 if not found then
   insert into circle_private.requests(email, display_name, role_label, workplace, reason, ip_hash, state, confirmed_at)
     values (addr, nm, p_role_label, wp, why, p_ip_hash, 'pending', now()) returning * into cur;
   insert into circle_private.mail(kind, request_id, recipient) values ('owner_request', cur.id, 'owner');
   return 'new';
 end if;
 if cur.state = 'unconfirmed' then
   -- a row left over from the confirm-email flow: take the new answers and send it to review
   delete from circle_private.tokens k where k.request_id = cur.id and k.purpose = 'confirm' and k.used_at is null;
   update circle_private.mail q set state = 'cancelled', finished_at = now() where q.request_id = cur.id and q.kind = 'confirm' and q.state = 'pending';
   update circle_private.requests r set display_name = nm, role_label = p_role_label, workplace = wp, reason = why, ip_hash = p_ip_hash,
     state = 'pending', submitted_at = now(), confirmed_at = now() where r.id = cur.id;
   insert into circle_private.mail(kind, request_id, recipient) values ('owner_request', cur.id, 'owner');
   return 'new';
 elsif cur.state = 'declined' then
   if cur.decided_at > now() - interval '90 days' then return 'cooldown'; end if;
   -- retention elapsed but purge has not run yet: treat as a fresh request. Unused links from the earlier request
   -- must stop working, so the owner can only decide on mail that shows these answers.
   delete from circle_private.tokens k where k.request_id = cur.id and k.used_at is null;
   update circle_private.requests r set display_name = nm, role_label = p_role_label, workplace = wp, reason = why, ip_hash = p_ip_hash,
     state = 'pending', created_at = now(), submitted_at = now(), confirmed_at = now(), decided_at = null where r.id = cur.id;
   insert into circle_private.mail(kind, request_id, recipient) values ('owner_request', cur.id, 'owner');
   return 'new';
 end if;
 return 'duplicate';  -- pending or approved
end $$;
revoke all on function public.circle_submit_request(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.circle_submit_request(text, text, text, text, text, text) to anon;

-- circle_purge: identical to 2026-12-07-circle-r1-requests-auth.sql plus the stale-pending sweep (new key 'pending_deleted').
create or replace function public.circle_purge() returns jsonb language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare a int; b int; c int; d int; e int; f int; g int; h int;
begin
 perform circle_private.authorize();
 delete from circle_private.requests r where r.state = 'unconfirmed' and r.submitted_at < now() - interval '7 days'; get diagnostics a = row_count;
 delete from circle_private.requests r where r.state = 'declined' and r.decided_at < now() - interval '90 days'; get diagnostics b = row_count;
 update circle_private.requests r set display_name = null, workplace = null, reason = null, ip_hash = null
   where r.state = 'declined' and r.decided_at < now() - interval '30 days' and (r.display_name is not null or r.workplace is not null or r.reason is not null or r.ip_hash is not null);
 get diagnostics c = row_count;
 update circle_private.requests r set workplace = null, reason = null
   where r.state = 'approved' and r.decided_at < now() - interval '30 days' and (r.workplace is not null or r.reason is not null);
 get diagnostics d = row_count;
 -- the hashed network address lives 48 hours on every row, whatever its state
 update circle_private.requests r set ip_hash = null where r.ip_hash is not null and r.submitted_at < now() - interval '48 hours';
 delete from circle_private.tokens k where k.expires_at < now() - interval '7 days'; get diagnostics e = row_count;
 delete from circle_private.rate_buckets x where x.window_start < now() - interval '48 hours'; get diagnostics f = row_count;
 delete from circle_private.mail q where q.created_at < now() - interval '90 days'; get diagnostics g = row_count;
 -- requests nobody decided within 30 days of the latest submission: stop their unsent owner mail, then delete (tokens cascade)
 update circle_private.mail q set state = 'cancelled', finished_at = now()
   where q.state = 'pending' and q.request_id in (select r.id from circle_private.requests r where r.state = 'pending' and r.submitted_at < now() - interval '30 days');
 delete from circle_private.requests r where r.state = 'pending' and r.submitted_at < now() - interval '30 days'; get diagnostics h = row_count;
 return jsonb_build_object('unconfirmed_deleted', a, 'declined_deleted', b, 'declined_nulled', c, 'approved_nulled', d, 'tokens_deleted', e, 'buckets_deleted', f, 'mail_deleted', g, 'pending_deleted', h);
end $$;
revoke all on function public.circle_purge() from public, anon, authenticated;
grant execute on function public.circle_purge() to anon;

commit;
