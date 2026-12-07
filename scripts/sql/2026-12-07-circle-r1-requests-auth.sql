-- Circle Release 1: membership requests, approved list, member profiles, auth hook.
-- STATUS: APPLIED 2026-12-07 to kittech-circle (ocpcxnayfxszzwiwvmqr), the Circle-only Supabase project (not the shared kittech-six project).
-- Apply only after the owner creates the project. Never run on the shared project.
-- Provision separately: circle_private.config.secret_hash = sha256 of the CIRCLE_DB_KEY capability
-- (raw key only in Vercel env). Then in the dashboard: Auth > Hooks > "Before User Created" -> public.circle_before_user_created,
-- Auth > Hooks > "Send Email" -> HTTPS https://kittech-six.org/api/circle-auth-email. Seed moderators by hand.
--
-- Conventions: every function is SECURITY DEFINER with a fixed search_path of pg_catalog, extensions (so citext
-- operators resolve) and schema-qualifies every relation. Supabase grants EXECUTE on new functions to anon and
-- authenticated by default, so every function revokes first and then grants exactly what it needs.
begin;
create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists circle_private;
revoke all on schema circle_private from public, anon, authenticated;

create table circle_private.config (singleton boolean primary key default true check (singleton), secret_hash bytea not null);

create table circle_private.requests (
 id uuid primary key default gen_random_uuid(),
 email extensions.citext not null unique check (length(email::text) <= 254),
 -- free-text fields are nullable because purge nulls them after the retention window
 display_name text check (display_name is null or length(display_name) between 1 and 60),
 role_label text not null check (role_label in ('Physician','PA or NP','Nurse','Pharmacist','Paramedic or EMT','Resident or fellow','Student','Developer or engineer','Educator','Administrator','Industry','Other')),
 workplace text check (workplace is null or length(workplace) <= 120),
 reason text check (reason is null or length(reason) <= 500),
 state text not null default 'unconfirmed' check (state in ('unconfirmed','pending','approved','declined')),
 created_at timestamptz not null default now(),
 submitted_at timestamptz not null default now(),  -- latest submission; retention of unconfirmed rows runs from here
 confirmed_at timestamptz,
 decided_at timestamptz,
 ip_hash text
);
create index requests_state_idx on circle_private.requests(state, created_at);

create table circle_private.tokens (
 digest bytea primary key,
 request_id uuid not null references circle_private.requests(id) on delete cascade,
 purpose text not null check (purpose in ('confirm','decide')),
 expires_at timestamptz not null,
 used_at timestamptz
);
create index tokens_request_idx on circle_private.tokens(request_id);

create table circle_private.mail (
 id uuid primary key default gen_random_uuid(),
 kind text not null check (kind in ('confirm','owner_request','invite','owner_digest')),
 request_id uuid references circle_private.requests(id) on delete set null,
 recipient text not null,                 -- requester address, or the literal 'owner' (the address lives only in server code)
 state text not null default 'pending' check (state in ('pending','sending','accepted','review','bounced','suppressed','held','digested','cancelled')),
 created_at timestamptz not null default now(),
 lease_token uuid, started_at timestamptz, finished_at timestamptz, provider_receipt text
);
create index mail_state_idx on circle_private.mail(state, kind, created_at);

create table circle_private.rate_buckets (
 key text not null, window_start timestamptz not null, count integer not null default 0,
 primary key (key, window_start)
);
create table circle_private.approved_emails (
 email extensions.citext primary key,
 request_id uuid references circle_private.requests(id) on delete set null,
 approved_at timestamptz not null default now()
);

alter table circle_private.config enable row level security;
alter table circle_private.requests enable row level security;
alter table circle_private.tokens enable row level security;
alter table circle_private.mail enable row level security;
alter table circle_private.rate_buckets enable row level security;
alter table circle_private.approved_emails enable row level security;
revoke all on all tables in schema circle_private from public, anon, authenticated;

-- Public schema tables ---------------------------------------------------------
create table public.members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check (length(display_name) between 1 and 60),
 role_label text not null check (role_label in ('Physician','PA or NP','Nurse','Pharmacist','Paramedic or EMT','Resident or fellow','Student','Developer or engineer','Educator','Administrator','Industry','Other')),
 status text not null default 'active' check (status in ('active','suspended')),
 first_post_approved boolean not null default false,
 created_at timestamptz not null default now()
);
create unique index members_display_name_key on public.members (lower(display_name));
create table public.moderators (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.members enable row level security;
alter table public.moderators enable row level security;
revoke all on public.members, public.moderators from public, anon, authenticated;
grant select on public.members to authenticated;
create policy members_select_own on public.members for select to authenticated using (user_id = (select auth.uid()));

create view public.public_profiles as
 select m.user_id, m.display_name, m.role_label from public.members m where m.status = 'active';
revoke all on public.public_profiles from public, anon, authenticated;
grant select on public.public_profiles to anon, authenticated;

-- Helpers ----------------------------------------------------------------------
create function circle_private.authorize() returns void language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare supplied text; expected bytea;
begin
 supplied := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-circle-key';
 select c.secret_hash into expected from circle_private.config c where c.singleton;
 if supplied is null or length(supplied) < 43 or expected is null or sha256(convert_to(supplied, 'UTF8')) <> expected then
   raise exception 'unauthorized' using errcode = '42501';
 end if;
end $$;
revoke all on function circle_private.authorize() from public, anon, authenticated;

create function circle_private.valid_role(r text) returns boolean language sql immutable set search_path = pg_catalog as $$
 select r in ('Physician','PA or NP','Nurse','Pharmacist','Paramedic or EMT','Resident or fellow','Student','Developer or engineer','Educator','Administrator','Industry','Other') $$;
revoke all on function circle_private.valid_role(text) from public, anon, authenticated;

-- Raw token is returned once to the caller; only its sha256 digest is stored.
create function circle_private.mint_token(req uuid, purpose text, ttl interval) returns text
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare raw text := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
begin
 insert into circle_private.tokens(digest, request_id, purpose, expires_at) values (sha256(convert_to(raw, 'UTF8')), req, purpose, now() + ttl);
 return raw;
end $$;
revoke all on function circle_private.mint_token(uuid, text, interval) from public, anon, authenticated;

-- Caller must hold the request row lock and have checked state = 'pending'.
create function circle_private.apply_decision(req uuid, act text) returns void
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare addr extensions.citext;
begin
 if act = 'approve' then
   update circle_private.requests r set state = 'approved', decided_at = now() where r.id = req returning r.email into addr;
   insert into circle_private.approved_emails(email, request_id) values (addr, req) on conflict (email) do nothing;
   insert into circle_private.mail(kind, request_id, recipient) values ('invite', req, addr::text);
 elsif act = 'decline' then
   update circle_private.requests r set state = 'declined', decided_at = now() where r.id = req;
 else
   raise exception 'invalid_action';
 end if;
end $$;
revoke all on function circle_private.apply_decision(uuid, text) from public, anon, authenticated;

-- Auth: before-user-created hook ---------------------------------------------------
create function public.circle_before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare addr text := lower(btrim(coalesce(event -> 'user' ->> 'email', '')));
begin
 if addr <> '' and exists (select 1 from circle_private.approved_emails a where lower(a.email::text) = addr) then
   return '{}'::jsonb;
 end if;
 return jsonb_build_object('error', jsonb_build_object('message', 'Sign-in is not available for this address.', 'http_code', 403));
exception when others then
 -- fail closed
 return jsonb_build_object('error', jsonb_build_object('message', 'Sign-in is not available for this address.', 'http_code', 403));
end $$;
revoke all on function public.circle_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.circle_before_user_created(jsonb) to supabase_auth_admin;

-- Member RPCs (authenticated) -------------------------------------------------------
create function public.is_member() returns boolean language sql stable security definer set search_path = pg_catalog, extensions as $$
 select exists (select 1 from public.members m where m.user_id = auth.uid() and m.status = 'active') $$;
create function public.is_moderator() returns boolean language sql stable security definer set search_path = pg_catalog, extensions as $$
 select exists (select 1 from public.moderators d where d.user_id = auth.uid()) $$;
revoke all on function public.is_member(), public.is_moderator() from public, anon, authenticated;
grant execute on function public.is_member(), public.is_moderator() to authenticated;

-- Creates the member row on first call from the verified auth email and its approved request. Returns null if none.
create function public.circle_me() returns jsonb language plpgsql security definer set search_path = pg_catalog, extensions as $$
#variable_conflict use_variable
declare uid uuid := auth.uid(); addr text; nm text; rl text; attempt int := 0;
begin
 if uid is null then raise exception 'unauthorized' using errcode = '42501'; end if;
 if not exists (select 1 from public.members m where m.user_id = uid) then
   select lower(u.email) into addr from auth.users u where u.id = uid and u.email_confirmed_at is not null;
   if addr is null then return null; end if;
   select r.display_name, r.role_label into nm, rl
     from circle_private.approved_emails a join circle_private.requests r on r.id = a.request_id
     where lower(a.email::text) = addr and r.state = 'approved' and r.display_name is not null;
   if nm is null then return null; end if;
   loop
     begin
       insert into public.members(user_id, display_name, role_label)
         values (uid, case when attempt = 0 then nm else left(nm, 54) || ' ' || substr(md5(random()::text), 1, 5) end, rl);
       exit;
     exception when unique_violation then
       if exists (select 1 from public.members m where m.user_id = uid) then exit; end if;
       attempt := attempt + 1;
       if attempt > 5 then raise; end if;
     end;
   end loop;
 end if;
 return (select jsonb_build_object('user_id', m.user_id, 'display_name', m.display_name, 'role_label', m.role_label,
          'status', m.status, 'first_post_approved', m.first_post_approved, 'created_at', m.created_at)
         from public.members m where m.user_id = uid);
end $$;
revoke all on function public.circle_me() from public, anon, authenticated;
grant execute on function public.circle_me() to authenticated;

create function public.circle_update_profile(display_name text, role_label text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
#variable_conflict use_variable
declare uid uuid := auth.uid(); nm text := btrim(display_name);
begin
 if uid is null then raise exception 'unauthorized' using errcode = '42501'; end if;
 if not exists (select 1 from public.members m where m.user_id = uid and m.status = 'active') then
   raise exception 'unauthorized' using errcode = '42501';
 end if;
 if nm is null or length(nm) not between 1 and 60 or nm ~ '[[:cntrl:]]' or not circle_private.valid_role(role_label) then
   raise exception 'invalid_fields' using errcode = '22023';
 end if;
 update public.members m set display_name = nm, role_label = role_label where m.user_id = uid;
 return (select jsonb_build_object('display_name', m.display_name, 'role_label', m.role_label) from public.members m where m.user_id = uid);
end $$;
revoke all on function public.circle_update_profile(text, text) from public, anon, authenticated;
grant execute on function public.circle_update_profile(text, text) to authenticated;

-- Moderator RPCs ---------------------------------------------------------------------
create function public.circle_mod_requests() returns table(id uuid, display_name text, role_label text, workplace text, reason text, created_at timestamptz, state text)
language plpgsql security definer set search_path = pg_catalog, extensions as $$
begin
 if not public.is_moderator() then raise exception 'unauthorized' using errcode = '42501'; end if;
 return query select r.id, r.display_name, r.role_label, r.workplace, r.reason, r.created_at, r.state
   from circle_private.requests r where r.state = 'pending' order by r.created_at;
end $$;
revoke all on function public.circle_mod_requests() from public, anon, authenticated;
grant execute on function public.circle_mod_requests() to authenticated;

create function public.circle_mod_decide_request(request_id uuid, action text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
#variable_conflict use_variable
declare cur text;
begin
 if not public.is_moderator() then raise exception 'unauthorized' using errcode = '42501'; end if;
 if action not in ('approve', 'decline') then raise exception 'invalid_action'; end if;
 select r.state into cur from circle_private.requests r where r.id = request_id for update;
 if cur is null then raise exception 'not_found'; end if;
 if cur <> 'pending' then return jsonb_build_object('status', 'already', 'state', cur); end if;
 perform circle_private.apply_decision(request_id, action);
 return jsonb_build_object('status', 'ok', 'state', case action when 'approve' then 'approved' else 'declined' end);
end $$;
revoke all on function public.circle_mod_decide_request(uuid, text) from public, anon, authenticated;
grant execute on function public.circle_mod_decide_request(uuid, text) to authenticated;

-- Server RPCs (anon role + x-circle-key header) ------------------------------------------
create function public.circle_submit_request(p_email text, p_display_name text, p_role_label text, p_workplace text, p_reason text, p_ip_hash text)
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

create function public.circle_confirm(p_token text) returns text language plpgsql security definer set search_path = pg_catalog, extensions as $$
#variable_conflict use_variable
declare t circle_private.tokens%rowtype; st text;
begin
 perform circle_private.authorize();
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then return 'not_found'; end if;
 select * into t from circle_private.tokens k where k.digest = sha256(convert_to(p_token, 'UTF8')) and k.purpose = 'confirm' for update;
 if not found then return 'not_found'; end if;
 if t.used_at is not null then return 'already_confirmed'; end if;
 if t.expires_at < now() then return 'expired'; end if;
 select r.state into st from circle_private.requests r where r.id = t.request_id for update;
 update circle_private.tokens k set used_at = now() where k.digest = t.digest;
 if st <> 'unconfirmed' then return 'already_confirmed'; end if;
 update circle_private.requests r set state = 'pending', confirmed_at = now() where r.id = t.request_id;
 insert into circle_private.mail(kind, request_id, recipient) values ('owner_request', t.request_id, 'owner');
 return 'confirmed';
end $$;
revoke all on function public.circle_confirm(text) from public, anon, authenticated;
grant execute on function public.circle_confirm(text) to anon;

-- Non-consuming preview for the confirm page: shows the self-declared name and role, never marks the token used.
create function public.circle_confirm_preview(p_token text) returns jsonb language plpgsql security definer set search_path = pg_catalog, extensions as $$
#variable_conflict use_variable
declare t circle_private.tokens%rowtype; r circle_private.requests%rowtype;
begin
 perform circle_private.authorize();
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then return jsonb_build_object('status', 'not_found'); end if;
 select * into t from circle_private.tokens k where k.digest = sha256(convert_to(p_token, 'UTF8')) and k.purpose = 'confirm';
 if not found then return jsonb_build_object('status', 'not_found'); end if;
 select * into r from circle_private.requests q where q.id = t.request_id;
 if t.used_at is not null or r.state <> 'unconfirmed' then return jsonb_build_object('status', 'already_confirmed'); end if;
 if t.expires_at < now() then return jsonb_build_object('status', 'expired'); end if;
 return jsonb_build_object('status', 'ok', 'display_name', r.display_name, 'role_label', r.role_label);
end $$;
revoke all on function public.circle_confirm_preview(text) from public, anon, authenticated;
grant execute on function public.circle_confirm_preview(text) to anon;

create function public.circle_decision(p_token text, p_action text) returns jsonb language plpgsql security definer set search_path = pg_catalog, extensions as $$
#variable_conflict use_variable
declare t circle_private.tokens%rowtype; r circle_private.requests%rowtype;
begin
 perform circle_private.authorize();
 if p_action is null or p_action not in ('preview', 'approve', 'decline') then raise exception 'invalid_action'; end if;
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then return jsonb_build_object('status', 'not_found'); end if;
 select * into t from circle_private.tokens k where k.digest = sha256(convert_to(p_token, 'UTF8')) and k.purpose = 'decide' for update;
 if not found then return jsonb_build_object('status', 'not_found'); end if;
 select * into r from circle_private.requests q where q.id = t.request_id for update;
 if r.state in ('approved', 'declined') or t.used_at is not null then
   return jsonb_build_object('status', 'already', 'state', r.state, 'decided_at', r.decided_at);
 end if;
 if t.expires_at < now() then return jsonb_build_object('status', 'expired'); end if;
 if r.state <> 'pending' then return jsonb_build_object('status', 'not_found'); end if;
 if p_action = 'preview' then
   return jsonb_build_object('status', 'ok', 'state', r.state, 'request', jsonb_build_object(
     'display_name', r.display_name, 'role_label', r.role_label, 'workplace', r.workplace, 'reason', r.reason, 'created_at', r.created_at));
 end if;
 update circle_private.tokens k set used_at = now() where k.digest = t.digest;
 perform circle_private.apply_decision(r.id, p_action);
 return jsonb_build_object('status', 'ok', 'state', case p_action when 'approve' then 'approved' else 'declined' end, 'decided_at', now());
end $$;
revoke all on function public.circle_decision(text, text) from public, anon, authenticated;
grant execute on function public.circle_decision(text, text) to anon;

-- Outbox: claim mints tokens (raw token returned once with the job), never auto-resends.
create function public.circle_claim_mail(p_max_jobs integer default 1, p_kind text default null)
returns table(id uuid, kind text, recipient text, lease_token uuid, token text, detail jsonb)
language plpgsql security definer set search_path = pg_catalog, extensions as $$
#variable_conflict use_variable
declare m circle_private.mail%rowtype; r circle_private.requests%rowtype; n int := 0; lim int := least(greatest(coalesce(p_max_jobs, 1), 1), 30);
        sent_today int; items jsonb; total int; h record; tok text;
begin
 perform circle_private.authorize();
 update circle_private.mail q set state = 'review', finished_at = now() where q.state = 'sending' and q.started_at < now() - interval '10 minutes';
 -- held owner mails whose request was decided elsewhere (moderator RPC) are no longer wanted
 update circle_private.mail q set state = 'cancelled', finished_at = now()
   where q.kind = 'owner_request' and q.state = 'held' and not exists (select 1 from circle_private.requests x where x.id = q.request_id and x.state = 'pending');
 while n < lim loop
   select * into m from circle_private.mail q where q.state = 'pending' and (p_kind is null or q.kind = p_kind)
     order by q.created_at for update skip locked limit 1;
   exit when not found;
   token := null; detail := '{}'::jsonb;
   if m.kind = 'owner_digest' then
     select count(*) into total from circle_private.mail q join circle_private.requests x on x.id = q.request_id
       where q.kind = 'owner_request' and q.state = 'held' and x.state = 'pending';
     if total = 0 then
       update circle_private.mail q set state = 'cancelled', finished_at = now() where q.id = m.id;
       continue;
     end if;
     items := '[]'::jsonb;
     for h in select q.id as mail_id, x.id as req_id, x.display_name, x.role_label, x.created_at
              from circle_private.mail q join circle_private.requests x on x.id = q.request_id
              where q.kind = 'owner_request' and q.state = 'held' and x.state = 'pending'
              order by q.created_at limit 25 for update of q skip locked loop
       tok := circle_private.mint_token(h.req_id, 'decide', interval '14 days');
       items := items || jsonb_build_array(jsonb_build_object('display_name', h.display_name, 'role_label', h.role_label, 'created_at', h.created_at, 'token', tok));
       update circle_private.mail q set state = 'digested', finished_at = now() where q.id = h.mail_id;
     end loop;
     detail := jsonb_build_object('total', total, 'items', items, 'remaining', greatest(total - jsonb_array_length(items), 0));
   else
     select * into r from circle_private.requests x where x.id = m.request_id;
     if not found or (m.kind = 'confirm' and r.state <> 'unconfirmed') or (m.kind = 'owner_request' and r.state <> 'pending')
        or (m.kind = 'invite' and r.state <> 'approved') then
       update circle_private.mail q set state = 'cancelled', finished_at = now() where q.id = m.id;
       continue;
     end if;
     if m.kind = 'owner_request' then
       select count(*) into sent_today from circle_private.mail q
         where q.kind = 'owner_request' and q.state in ('sending', 'accepted', 'review', 'bounced', 'suppressed')
           and q.started_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
       if sent_today >= 10 then
         update circle_private.mail q set state = 'held' where q.id = m.id;
         continue;
       end if;
       token := circle_private.mint_token(r.id, 'decide', interval '14 days');
       detail := jsonb_build_object('email', r.email::text, 'display_name', r.display_name, 'role_label', r.role_label,
                  'workplace', r.workplace, 'reason', r.reason, 'created_at', r.created_at);
     elsif m.kind = 'confirm' then
       token := circle_private.mint_token(r.id, 'confirm', interval '7 days');
     end if;
   end if;
   update circle_private.mail q set state = 'sending', started_at = now(), lease_token = gen_random_uuid() where q.id = m.id returning q.lease_token into lease_token;
   id := m.id; kind := m.kind; recipient := m.recipient;
   n := n + 1;
   return next;
 end loop;
end $$;
revoke all on function public.circle_claim_mail(integer, text) from public, anon, authenticated;
grant execute on function public.circle_claim_mail(integer, text) to anon;

create function public.circle_finish_mail(p_job_id uuid, p_claim_token uuid, p_outcome text, p_receipt text default null) returns void
language plpgsql security definer set search_path = pg_catalog, extensions as $$
begin
 perform circle_private.authorize();
 if p_outcome is null or p_outcome not in ('accepted', 'review', 'bounced', 'suppressed') then raise exception 'invalid_outcome'; end if;
 if p_outcome = 'accepted' and (p_receipt is null or length(p_receipt) = 0) then raise exception 'missing_receipt'; end if;
 update circle_private.mail q set state = p_outcome, provider_receipt = left(p_receipt, 512), finished_at = now()
   where q.id = p_job_id and q.lease_token = p_claim_token and q.state = 'sending';
 if not found then raise exception 'claim_not_current'; end if;
end $$;
revoke all on function public.circle_finish_mail(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.circle_finish_mail(uuid, uuid, text, text) to anon;

create function public.circle_status() returns jsonb language plpgsql security definer set search_path = pg_catalog, extensions as $$
begin
 perform circle_private.authorize();
 return (select jsonb_build_object('pending', count(*) filter (where q.state = 'pending'),
   'review', count(*) filter (where q.state in ('review', 'bounced', 'suppressed')),
   'sending', count(*) filter (where q.state = 'sending'), 'held', count(*) filter (where q.state = 'held'))
   from circle_private.mail q);
end $$;
revoke all on function public.circle_status() from public, anon, authenticated;
grant execute on function public.circle_status() to anon;

-- Daily maintenance (called by the cron endpoint). Queue work only; sending goes through circle_claim_mail.
create function public.circle_queue_maintenance() returns jsonb language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare reissued int := 0; digest int := 0;
begin
 perform circle_private.authorize();
 -- pending > 14 days with no live decide token and no owner mail in flight: ask the owner again
 with stale as (
   select r.id from circle_private.requests r
   where r.state = 'pending' and r.confirmed_at < now() - interval '14 days'
     and not exists (select 1 from circle_private.tokens k where k.request_id = r.id and k.purpose = 'decide' and k.used_at is null and k.expires_at > now())
     and not exists (select 1 from circle_private.mail q where q.request_id = r.id and q.kind = 'owner_request' and q.state in ('pending', 'sending', 'held'))
 ), ins as (
   insert into circle_private.mail(kind, request_id, recipient) select 'owner_request', s.id, 'owner' from stale s returning 1
 ) select count(*) into reissued from ins;
 if exists (select 1 from circle_private.mail q where q.kind = 'owner_request' and q.state = 'held')
    and not exists (select 1 from circle_private.mail q where q.kind = 'owner_digest' and q.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') then
   insert into circle_private.mail(kind, recipient) values ('owner_digest', 'owner');
   digest := 1;
 end if;
 return jsonb_build_object('reissued', reissued, 'digest', digest);
end $$;
revoke all on function public.circle_queue_maintenance() from public, anon, authenticated;
grant execute on function public.circle_queue_maintenance() to anon;

create function public.circle_purge() returns jsonb language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare a int; b int; c int; d int; e int; f int; g int;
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
 return jsonb_build_object('unconfirmed_deleted', a, 'declined_deleted', b, 'declined_nulled', c, 'approved_nulled', d, 'tokens_deleted', e, 'buckets_deleted', f, 'mail_deleted', g);
end $$;
revoke all on function public.circle_purge() from public, anon, authenticated;
grant execute on function public.circle_purge() to anon;
commit;
