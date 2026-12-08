-- Circle Release 1b: no confirmation email. Apply to the Circle project ONLY (kittech-circle, ocpcxnayfxszzwiwvmqr), after Release 1.
-- Why: on 2026-12-08 a real request sat at 'unconfirmed' because the requester never pressed the link in the confirm
-- email, and the owner hears nothing until that press. The owner chose to drop the step. A request now goes straight
-- to 'pending' and queues the owner's Approve / Decline mail. The address is still proven before anyone gets in: sign-in
-- needs the six digit code sent to it, and only approved addresses can ask for a code.
-- The requester gets no mail at all until the owner approves (one invite). Abuse limits are unchanged: Turnstile and the
-- honeypot in the API, 20 submissions an hour per network hash here, 10 owner mails a day then one digest.
-- `confirmed_at` now means "entered review"; the stale-request reminder in circle_queue_maintenance still reads it.
-- circle_confirm / circle_confirm_preview stay so a link from an old confirm mail answers "already confirmed".
-- Idempotent. Rollback: 2026-12-08-circle-r1b-no-confirm-rollback.sql.
begin;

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

-- Requests already waiting on a confirm press go to review now, each with one owner mail. Their confirm tokens are
-- left alone on purpose: pressing an old link then answers "already confirmed" instead of "not valid".
with moved as (
  update circle_private.requests r set state = 'pending', confirmed_at = now() where r.state = 'unconfirmed' returning r.id
)
insert into circle_private.mail(kind, request_id, recipient) select 'owner_request', m.id, 'owner' from moved m;
update circle_private.mail q set state = 'cancelled', finished_at = now() where q.kind = 'confirm' and q.state = 'pending';

commit;
