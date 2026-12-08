-- Rollback for Circle Release 1b (no confirmation email): restores circle_submit_request exactly as Release 1 defined it,
-- so a new request is 'unconfirmed' again and gets a confirm mail. Circle project ONLY.
-- It does not move requests back: anything already in review stays in review. Redeploy the matching API and page
-- (the commit before Release 1b), or new requests get a confirm mail that the server no longer sends at once.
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
   insert into circle_private.requests(email, display_name, role_label, workplace, reason, ip_hash)
     values (addr, nm, p_role_label, wp, why, p_ip_hash) returning * into cur;
   insert into circle_private.mail(kind, request_id, recipient) values ('confirm', cur.id, addr);
   return 'new';
 end if;
 if cur.state = 'unconfirmed' then
   if exists (select 1 from circle_private.mail q where q.request_id = cur.id and q.kind = 'confirm' and q.created_at > now() - interval '24 hours') then
     return 'cooldown';
   end if;
   -- the stored fields change, so any confirm link already sent must stop working
   delete from circle_private.tokens k where k.request_id = cur.id and k.purpose = 'confirm' and k.used_at is null;
   update circle_private.requests r set display_name = nm, role_label = p_role_label, workplace = wp, reason = why, ip_hash = p_ip_hash, submitted_at = now() where r.id = cur.id;
   insert into circle_private.mail(kind, request_id, recipient) values ('confirm', cur.id, addr);
   return 'new';
 elsif cur.state = 'declined' then
   if cur.decided_at > now() - interval '90 days' then return 'cooldown'; end if;
   -- retention elapsed but purge has not run yet: treat as a fresh request
   delete from circle_private.tokens k where k.request_id = cur.id and k.purpose = 'confirm' and k.used_at is null;
   update circle_private.requests r set display_name = nm, role_label = p_role_label, workplace = wp, reason = why, ip_hash = p_ip_hash,
     state = 'unconfirmed', created_at = now(), submitted_at = now(), confirmed_at = null, decided_at = null where r.id = cur.id;
   insert into circle_private.mail(kind, request_id, recipient) values ('confirm', cur.id, addr);
   return 'new';
 end if;
 return 'duplicate';  -- pending or approved
end $$;
revoke all on function public.circle_submit_request(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.circle_submit_request(text, text, text, text, text, text) to anon;
commit;
