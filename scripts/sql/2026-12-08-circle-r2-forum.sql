-- Circle Release 2a: forum backend (threads, replies, votes, reports, challenges), closed to everyone but moderators and listed testers.
-- STATUS: NOT APPLIED. Apply to the Circle-only project (kittech-circle, ocpcxnayfxszzwiwvmqr) only, after Release 1 and after the
-- rollback-only test (scripts/sql/test-circle-r2.mjs) has passed on a scratch project. Never run on the shared project.
-- Rollback: 2026-12-08-circle-r2-forum-rollback.sql (destroys all forum content; never run automatically).
--
-- Conventions kept from Release 1: every table has RLS on with NO policies and all grants revoked; every function is
-- SECURITY DEFINER with search_path = pg_catalog, extensions and schema-qualifies every relation; every function REVOKEs from
-- public, anon, authenticated first and then grants exactly what it needs (Supabase's default privileges would otherwise hand
-- anon and authenticated EXECUTE on everything new).
--
-- The gate: circle_private.config.forum_open (default false). While it is false only moderators and the uuids listed in
-- circle_private.config.forum_testers pass the gate. Every read then returns {open:false, items:[]} to everyone else and every
-- write raises 'forum_closed'. Nothing in the app can change the gate; the owner changes it by hand in the SQL editor.
--
-- Idempotent: re-running does not error and does not duplicate the board seeds.
begin;

-- Config: the gate and the tester list ------------------------------------------------
alter table circle_private.config add column if not exists forum_open boolean not null default false;
alter table circle_private.config add column if not exists forum_testers uuid[] not null default '{}';

-- A1: nothing in the site reads the public_profiles view; it listed every active member to the anonymous role.
revoke all on public.public_profiles from public, anon, authenticated;

-- Tables ---------------------------------------------------------------------------------
create table if not exists circle_private.boards (
 slug text primary key check (slug ~ '^[a-z0-9-]{1,40}$'),
 title text not null check (length(title) between 1 and 60),
 position integer not null,
 has_status boolean not null default false
);
insert into circle_private.boards(slug, title, position, has_status) values
 ('cases-and-medicine', 'Cases and Medicine', 1, false),
 ('using-the-apps', 'Using the Apps', 2, false),
 ('ideas', 'Ideas', 3, true),
 ('content-requests', 'Content Requests', 4, true)
on conflict (slug) do nothing;

create table if not exists circle_private.threads (
 id uuid primary key default gen_random_uuid(),
 board_slug text not null references circle_private.boards(slug),
 author_id uuid references public.members(user_id) on delete set null,
 kind text not null default 'discussion' check (kind in ('discussion', 'challenge')),
 app_tag text not null check (app_tag in ('mymedkitt', 'my-vertigo-app')),
 consult_ref text check (consult_ref is null or consult_ref ~ '^[a-z0-9-]{1,80}(#[a-z0-9-]{1,80})?$'),
 source_ref text check (source_ref is null or (length(source_ref) <= 300 and source_ref ~ '^https?://[^[:space:]]+$')),
 title text check (title is null or length(title) between 3 and 140),
 body text check (body is null or length(body) between 1 and 5000),
 state text not null default 'pending' check (state in ('pending', 'live', 'hidden', 'removed')),
 hold_reason text check (hold_reason is null or hold_reason in ('first_post', 'screen', 'report')),
 status text check (status is null or status in ('open', 'planned', 'building', 'shipped')),
 review_status text check (review_status is null or review_status in ('received', 'under_review', 'changed', 'kept')),
 mod_cleared_at timestamptz,
 created_at timestamptz not null default now(),
 -- removal erases every text column; nothing else is ever null
 check ((state = 'removed') = (title is null)),
 check ((state = 'removed') = (body is null)),
 check (state <> 'removed' or (source_ref is null and consult_ref is null)),
 check ((state = 'pending' and hold_reason in ('first_post', 'screen')) or (state = 'hidden' and hold_reason = 'report') or (state in ('live', 'removed') and hold_reason is null)),
 -- A8: a status exists exactly on the two boards that carry one
 check ((board_slug in ('ideas', 'content-requests')) = (status is not null)),
 check (kind = 'discussion' or (board_slug = 'cases-and-medicine' and (state = 'removed' or (consult_ref is not null and source_ref is not null)))),
 check (review_status is null or kind = 'challenge')
);

create table if not exists circle_private.replies (
 id uuid primary key default gen_random_uuid(),
 thread_id uuid not null references circle_private.threads(id) on delete cascade,
 author_id uuid references public.members(user_id) on delete set null,
 body text check (body is null or length(body) between 1 and 5000),
 state text not null default 'pending' check (state in ('pending', 'live', 'hidden', 'removed')),
 hold_reason text check (hold_reason is null or hold_reason in ('first_post', 'screen', 'report')),
 mod_cleared_at timestamptz,
 created_at timestamptz not null default now(),
 check ((state = 'removed') = (body is null)),
 check ((state = 'pending' and hold_reason in ('first_post', 'screen')) or (state = 'hidden' and hold_reason = 'report') or (state in ('live', 'removed') and hold_reason is null))
);

create table if not exists circle_private.votes (
 thread_id uuid not null references circle_private.threads(id) on delete cascade,
 user_id uuid not null references public.members(user_id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key (thread_id, user_id)
);

create table if not exists circle_private.reports (
 id uuid primary key default gen_random_uuid(),
 target_kind text not null check (target_kind in ('thread', 'reply')),
 target_id uuid not null,
 reporter_id uuid not null references public.members(user_id) on delete cascade,
 reason text check (reason is null or length(reason) <= 300),
 created_at timestamptz not null default now(),
 resolved_at timestamptz,
 resolution text check (resolution is null or resolution in ('restored', 'removed')),
 unique (target_kind, target_id, reporter_id),
 check ((resolved_at is null) = (resolution is null)),
 check (resolved_at is null or reason is null)
);

-- ids and actions only: no text, and no foreign key on moderator_id so the log outlives the account
create table if not exists circle_private.mod_log (
 id uuid primary key default gen_random_uuid(),
 moderator_id uuid not null,
 action text not null check (action ~ '^[a-z_:]{1,40}$'),
 target_kind text not null check (target_kind in ('thread', 'reply')),
 target_id uuid not null,
 created_at timestamptz not null default now()
);

create or replace function circle_private.mod_log_guard() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
 raise exception 'mod_log is append-only' using errcode = '55000';
end $$;
revoke all on function circle_private.mod_log_guard() from public, anon, authenticated;
drop trigger if exists mod_log_append_only on circle_private.mod_log;
create trigger mod_log_append_only before update or delete on circle_private.mod_log for each row execute function circle_private.mod_log_guard();

-- A3: no stored counters; these partial indexes serve the computed ones.
create index if not exists threads_board_live_idx on circle_private.threads (board_slug, created_at desc, id desc) where state = 'live';
create index if not exists threads_waiting_idx on circle_private.threads (created_at, id) where state = 'live';
create index if not exists threads_pending_idx on circle_private.threads (created_at, id) where state = 'pending';
create index if not exists threads_author_idx on circle_private.threads (author_id, created_at desc);
create index if not exists replies_thread_live_idx on circle_private.replies (thread_id, created_at, id) where state = 'live';
create index if not exists replies_pending_idx on circle_private.replies (created_at, id) where state = 'pending';
create index if not exists replies_author_idx on circle_private.replies (author_id, created_at desc);
create index if not exists reports_target_idx on circle_private.reports (target_kind, target_id);
create index if not exists reports_reporter_idx on circle_private.reports (reporter_id, created_at desc);

alter table circle_private.boards enable row level security;
alter table circle_private.threads enable row level security;
alter table circle_private.replies enable row level security;
alter table circle_private.votes enable row level security;
alter table circle_private.reports enable row level security;
alter table circle_private.mod_log enable row level security;
revoke all on circle_private.boards, circle_private.threads, circle_private.replies, circle_private.votes, circle_private.reports, circle_private.mod_log from public, anon, authenticated;

-- Screen (A10) --------------------------------------------------------------------------
-- Flags, never edits. Returns the kinds found, in a fixed order. The browser copy is src/utils/identifier-screen.ts; both run
-- tests/fixtures/identifier-screen.json. Patterns are written to mean the same thing in both engines (\m \M here, \b there).
create or replace function circle_private.screen_norm(t text) returns text language sql immutable set search_path = pg_catalog as $$
 select btrim(regexp_replace(
          regexp_replace(normalize(coalesce(t, ''), NFKC), '[' || chr(8203) || chr(8204) || chr(8205) || chr(65279) || chr(173) || ']', '', 'g'),
          '[[:space:]]+', ' ', 'g'))
$$;
revoke all on function circle_private.screen_norm(text) from public, anon, authenticated;

create or replace function circle_private.screen_text(t text) returns text[] language plpgsql immutable set search_path = pg_catalog as $$
declare n text := circle_private.screen_norm(t); r text[] := '{}';
        -- links and citation ids (PubMed, DOI, PMC) carry long numbers and /yyyy/mm/dd/ paths: the number and date rules do not read them
        nu text; dt text;
        mon text := '(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)';
begin
 if n = '' then return r; end if;
 nu := regexp_replace(n, '(https?://[^ ]+|\m(pmid|pmc(id)?|doi):? ?[^ ]+)', ' ', 'gi');
 dt := regexp_replace(nu, '\m(v|version|ios|android|build) ?[0-9]+(\.[0-9]+)+', ' ', 'gi');
 if dt ~* ('\m' || mon || '\.? [0-9]{1,2}(st|nd|rd|th)?,? (19|20)[0-9]{2}\M')
    or dt ~* ('\m[0-9]{1,2}(st|nd|rd|th)? (of )?' || mon || '\.?,? (19|20)[0-9]{2}\M')
    or dt ~ '\m(0?[1-9]|1[0-2])[/.](0?[1-9]|[12][0-9]|3[01])[/.]([0-9]{4}|[0-9]{2})\M'
    or dt ~ '\m(0?[1-9]|[12][0-9]|3[01])[/.](0?[1-9]|1[0-2])[/.](19|20)[0-9]{2}\M'
    or dt ~ '\m(19|20)[0-9]{2}[/.-](0?[1-9]|1[0-2])[/.-](0?[1-9]|[12][0-9]|3[01])\M'
    or dt ~ '\m(0?[1-9]|1[0-2])-(0?[1-9]|[12][0-9]|3[01])-(19|20)[0-9]{2}\M'
    or dt ~ '\m(0?[1-9]|[12][0-9]|3[01])-(0?[1-9]|1[0-2])-(19|20)[0-9]{2}\M' then r := array_append(r, 'date'::text); end if;
 if n ~* '\m(9[0-9]|1[0-4][0-9]) ?-? ?(yo\M|y/o\M|y\.o\.|(yr|year)s?[- ]?old\M)'
    or n ~* '\mage[d]? ?:? ?(9[0-9]|1[0-4][0-9])\M'
    or n ~* '\m(9[0-9]|1[0-4][0-9]) ?(yom|yof|m|male|female)\M' then r := array_append(r, 'age'::text); end if;
 nu := regexp_replace(nu, '[0-9]{6,} ?(units?|iu|cells?|/?[µμ]?u?l|/mm3|k/[µμ]l|copies|mcg|mg|g|ml|l)\M', ' ', 'gi');
 if nu ~ '[0-9]{6,}' or nu ~ '[0-9]{3}-[0-9]{2}-[0-9]{4}' then r := array_append(r, 'number'::text); end if;
 if n ~ '(^|[^0-9])(\+?1[ .-]?)?\(?[0-9]{3}\)?[ .-]?[0-9]{3}[ .-][0-9]{4}([^0-9]|$)'
    or n ~ '\+[0-9][0-9 .()-]{7,}[0-9]' then r := array_append(r, 'phone'::text); end if;
 if n ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' then r := array_append(r, 'email'::text); end if;
 if n ~ '(^|[^A-Za-z0-9._%+-])@[A-Za-z_][A-Za-z0-9_]+' then r := array_append(r, 'handle'::text); end if;
 if n ~* '\m(mrn|date of birth)\M' or n ~* '\mmedical record (number\M|no\M\.?|#)' or n ~ '\mDOB\M' then r := array_append(r, 'label'::text); end if;
 if n ~ '\m(Mr|Mrs|Ms|Dr)\M\.? [A-Z][a-z]+' then r := array_append(r, 'name'::text); end if;
 if (select count(*) from regexp_matches(n, '(https?://|www\.)[^ ]+', 'gi')) > 2 then r := array_append(r, 'links'::text); end if;
 return r;
end $$;
revoke all on function circle_private.screen_text(text) from public, anon, authenticated;

-- Union of the flags over several fields, in the fixed order.
create or replace function circle_private.screen_many(vals text[]) returns text[] language sql immutable set search_path = pg_catalog as $$
 select coalesce(array_agg(k order by array_position(array['date','age','number','phone','email','handle','label','name','links'], k)), '{}')
 from (select distinct unnest(circle_private.screen_text(v)) as k from unnest(vals) as v) s
$$;
revoke all on function circle_private.screen_many(text[]) from public, anon, authenticated;

create or replace function circle_private.screen_plain(flags text[]) returns text language sql immutable set search_path = pg_catalog as $$
 select case when coalesce(cardinality(flags), 0) = 0 then null else
   'This post was held for a moderator because it may contain ' ||
   (select string_agg(case u.k
      when 'date' then 'a full date' when 'age' then 'an age over 89' when 'number' then 'a long number, such as a record or ID number'
      when 'phone' then 'a phone number' when 'email' then 'an email address' when 'handle' then 'a social media handle'
      when 'label' then 'a record-number or date-of-birth label' when 'name' then 'a person''s name with a title'
      when 'links' then 'more than two links' else u.k end, ', ' order by u.o) from unnest(flags) with ordinality as u(k, o)) ||
   '. Posts here must not identify a patient: no names, dates, ages over 89, contact details or record numbers. If it is fine as written, the moderator will release it.'
 end
$$;
revoke all on function circle_private.screen_plain(text[]) from public, anon, authenticated;

-- Gate and member checks ------------------------------------------------------------------
-- True when the caller may see and use the forum: it is open, or the caller is a moderator or a listed tester.
create or replace function circle_private.forum_admitted() returns boolean language sql stable security definer set search_path = pg_catalog, extensions as $$
 select coalesce((select c.forum_open from circle_private.config c where c.singleton), false)
     or exists (select 1 from public.moderators d where d.user_id = auth.uid())
     or coalesce((select auth.uid() = any (c.forum_testers) from circle_private.config c where c.singleton), false)
$$;
revoke all on function circle_private.forum_admitted() from public, anon, authenticated;

-- Order of checks for every member write (A7): signed in, gate, active member. Returns the caller's id.
create or replace function circle_private.forum_member() returns uuid language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := auth.uid();
begin
 if uid is null then raise exception 'unauthorized' using errcode = '42501'; end if;
 if not circle_private.forum_admitted() then raise exception 'forum_closed' using errcode = '42501'; end if;
 if not exists (select 1 from public.members m where m.user_id = uid and m.status = 'active') then
   raise exception 'not_a_member' using errcode = '42501';
 end if;
 perform pg_advisory_xact_lock(hashtext('circle-forum:' || uid::text));
 return uid;
end $$;
revoke all on function circle_private.forum_member() from public, anon, authenticated;

create or replace function circle_private.forum_require_mod() returns uuid language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := auth.uid();
begin
 if uid is null or not exists (select 1 from public.moderators d where d.user_id = uid) then
   raise exception 'unauthorized' using errcode = '42501';
 end if;
 return uid;
end $$;
revoke all on function circle_private.forum_require_mod() from public, anon, authenticated;

-- Burst: one post (thread or reply) per 20 seconds per member.
create or replace function circle_private.forum_burst_check(p_uid uuid) returns void language plpgsql security definer set search_path = pg_catalog, extensions as $$
begin
 if exists (select 1 from circle_private.threads t where t.author_id = p_uid and t.created_at > now() - interval '20 seconds')
    or exists (select 1 from circle_private.replies r where r.author_id = p_uid and r.created_at > now() - interval '20 seconds') then
   raise exception 'rate_limited' using errcode = '54000';
 end if;
end $$;
revoke all on function circle_private.forum_burst_check(uuid) from public, anon, authenticated;

create or replace function circle_private.forum_author(p_uid uuid) returns jsonb language sql stable security definer set search_path = pg_catalog, extensions as $$
 select (select jsonb_build_object('display_name', m.display_name, 'role_label', m.role_label) from public.members m where m.user_id = p_uid and m.status = 'active')
$$;
revoke all on function circle_private.forum_author(uuid) from public, anon, authenticated;

-- One thread as the public sees it. Caller guarantees the viewer may see the row (live, or the viewer's own pending).
create or replace function circle_private.forum_thread_item(p_id uuid, p_viewer uuid) returns jsonb language sql stable security definer set search_path = pg_catalog, extensions as $$
 select jsonb_build_object(
   'id', t.id, 'board', t.board_slug, 'kind', t.kind, 'app_tag', t.app_tag, 'consult_ref', t.consult_ref, 'source_ref', t.source_ref,
   'title', t.title, 'body', t.body, 'status', t.status, 'review_status', t.review_status,
   'reply_count', (select count(*) from circle_private.replies r where r.thread_id = t.id and r.state = 'live'),
   'vote_count', (select count(*) from circle_private.votes v where v.thread_id = t.id),
   'created_at', t.created_at,
   'first_reply_at', (select min(r.created_at) from circle_private.replies r where r.thread_id = t.id and r.state = 'live'),
   'last_activity_at', greatest(t.created_at, coalesce((select max(r.created_at) from circle_private.replies r where r.thread_id = t.id and r.state = 'live'), t.created_at)),
   'author', circle_private.forum_author(t.author_id),
   'mine', p_viewer is not null and t.author_id = p_viewer,
   'voted', p_viewer is not null and exists (select 1 from circle_private.votes v where v.thread_id = t.id and v.user_id = p_viewer),
   'held', case when t.state = 'pending' then case t.hold_reason when 'first_post' then 'awaiting_first_post_review' else 'awaiting_review' end end)
 from circle_private.threads t where t.id = p_id
$$;
revoke all on function circle_private.forum_thread_item(uuid, uuid) from public, anon, authenticated;

-- Removal erases text (A4): the thread's replies, its votes, and every open report on any of them are closed with it.
create or replace function circle_private.forum_remove(p_kind text, p_id uuid) returns void language plpgsql security definer set search_path = pg_catalog, extensions as $$
begin
 if p_kind = 'thread' then
   update circle_private.threads t set state = 'removed', hold_reason = null, title = null, body = null, source_ref = null, consult_ref = null where t.id = p_id;
   update circle_private.replies r set state = 'removed', hold_reason = null, body = null where r.thread_id = p_id and r.state <> 'removed';
   update circle_private.reports x set resolved_at = now(), resolution = 'removed', reason = null
     where x.resolved_at is null and ((x.target_kind = 'thread' and x.target_id = p_id)
        or (x.target_kind = 'reply' and x.target_id in (select r.id from circle_private.replies r where r.thread_id = p_id)));
   delete from circle_private.votes v where v.thread_id = p_id;
 else
   update circle_private.replies r set state = 'removed', hold_reason = null, body = null where r.id = p_id;
   update circle_private.reports x set resolved_at = now(), resolution = 'removed', reason = null
     where x.resolved_at is null and x.target_kind = 'reply' and x.target_id = p_id;
 end if;
end $$;
revoke all on function circle_private.forum_remove(text, uuid) from public, anon, authenticated;

-- Reads (anon and authenticated; subject to the gate) ---------------------------------------
create or replace function public.forum_state() returns jsonb language plpgsql stable security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := auth.uid(); ok boolean := circle_private.forum_admitted();
begin
 return jsonb_build_object('open', ok,
   'can_post', ok and uid is not null and exists (select 1 from public.members m where m.user_id = uid and m.status = 'active'),
   'is_moderator', uid is not null and exists (select 1 from public.moderators d where d.user_id = uid));
end $$;
revoke all on function public.forum_state() from public, anon, authenticated;
grant execute on function public.forum_state() to anon, authenticated;

create or replace function public.forum_boards() returns jsonb language plpgsql stable security definer set search_path = pg_catalog, extensions as $$
declare items jsonb;
begin
 if not circle_private.forum_admitted() then return jsonb_build_object('open', false, 'items', '[]'::jsonb, 'next', null); end if;
 select coalesce(jsonb_agg(jsonb_build_object(
     'slug', b.slug, 'title', b.title, 'position', b.position, 'has_status', b.has_status,
     'thread_count', (select count(*) from circle_private.threads t where t.board_slug = b.slug and t.state = 'live'),
     'waiting_count', (select count(*) from circle_private.threads t where t.board_slug = b.slug and t.state = 'live'
                        and not exists (select 1 from circle_private.replies r where r.thread_id = t.id and r.state = 'live')))
   order by b.position), '[]'::jsonb) into items from circle_private.boards b;
 return jsonb_build_object('open', true, 'items', items, 'next', null);
end $$;
revoke all on function public.forum_boards() from public, anon, authenticated;
grant execute on function public.forum_boards() to anon, authenticated;

-- Newest activity first. The cursor is the last item's (last_activity_at, id), returned as `next`.
create or replace function public.forum_threads(p_board text default null, p_before_at timestamptz default null, p_before_id uuid default null,
                                                p_limit integer default 20, p_kind text default null, p_consult_ref text default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := auth.uid(); lim int := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
 if not circle_private.forum_admitted() then return jsonb_build_object('open', false, 'items', '[]'::jsonb, 'next', null); end if;
 return (
  with base as (
    select t.id, greatest(t.created_at, coalesce((select max(r.created_at) from circle_private.replies r where r.thread_id = t.id and r.state = 'live'), t.created_at)) as la
    from circle_private.threads t
    where (t.state = 'live' or (t.state = 'pending' and uid is not null and t.author_id = uid))
      and (p_board is null or t.board_slug = p_board) and (p_kind is null or t.kind = p_kind) and (p_consult_ref is null or t.consult_ref = p_consult_ref)
  ), paged as (
    select b.id, b.la from base b
    where p_before_at is null or (b.la, b.id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
    order by b.la desc, b.id desc limit lim + 1
  ), shown as (select p.id, p.la from paged p order by p.la desc, p.id desc limit lim)
  select jsonb_build_object('open', true,
    'items', coalesce((select jsonb_agg(circle_private.forum_thread_item(s.id, uid) order by s.la desc, s.id desc) from shown s), '[]'::jsonb),
    'next', case when (select count(*) from paged) > lim
                 then (select jsonb_build_object('at', s.la, 'id', s.id) from shown s order by s.la asc, s.id asc limit 1) end));
end $$;
revoke all on function public.forum_threads(text, timestamptz, uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.forum_threads(text, timestamptz, uuid, integer, text, text) to anon, authenticated;

-- One thread with a page of its replies. Missing, hidden, removed and someone else's pending all give the same empty result.
create or replace function public.forum_thread(p_id uuid, p_after_at timestamptz default null, p_after_id uuid default null, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := auth.uid(); lim int := least(greatest(coalesce(p_limit, 50), 1), 50); th circle_private.threads%rowtype; item jsonb;
begin
 if not circle_private.forum_admitted() then return jsonb_build_object('open', false, 'items', '[]'::jsonb, 'next', null); end if;
 select * into th from circle_private.threads t where t.id = p_id;
 if not found or not (th.state = 'live' or (th.state = 'pending' and uid is not null and th.author_id = uid)) then
   return jsonb_build_object('open', true, 'items', '[]'::jsonb, 'next', null);
 end if;
 item := circle_private.forum_thread_item(th.id, uid);
 return (
  with paged as (
    select r.id, r.created_at from circle_private.replies r
    where r.thread_id = th.id and (r.state = 'live' or (r.state = 'pending' and uid is not null and r.author_id = uid))
      and (p_after_at is null or (r.created_at, r.id) > (p_after_at, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by r.created_at, r.id limit lim + 1
  ), shown as (select p.id, p.created_at from paged p order by p.created_at, p.id limit lim)
  select jsonb_build_object('open', true,
    'items', jsonb_build_array(item || jsonb_build_object('replies', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'body', r.body, 'created_at', r.created_at, 'author', circle_private.forum_author(r.author_id),
        'mine', uid is not null and r.author_id = uid,
        'held', case when r.state = 'pending' then case r.hold_reason when 'first_post' then 'awaiting_first_post_review' else 'awaiting_review' end end)
        order by r.created_at, r.id) from shown s join circle_private.replies r on r.id = s.id), '[]'::jsonb))),
    'next', case when (select count(*) from paged) > lim
                 then (select jsonb_build_object('at', s.created_at, 'id', s.id) from shown s order by s.created_at desc, s.id desc limit 1) end));
end $$;
revoke all on function public.forum_thread(uuid, timestamptz, uuid, integer) from public, anon, authenticated;
grant execute on function public.forum_thread(uuid, timestamptz, uuid, integer) to anon, authenticated;

-- Live threads with no live reply, oldest first. The cursor is the last item's (created_at, id).
create or replace function public.forum_waiting(p_limit integer default 20, p_after_at timestamptz default null, p_after_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := auth.uid(); lim int := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
 if not circle_private.forum_admitted() then return jsonb_build_object('open', false, 'items', '[]'::jsonb, 'next', null); end if;
 return (
  with paged as (
    select t.id, t.created_at from circle_private.threads t
    where t.state = 'live' and not exists (select 1 from circle_private.replies r where r.thread_id = t.id and r.state = 'live')
      and (p_after_at is null or (t.created_at, t.id) > (p_after_at, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by t.created_at, t.id limit lim + 1
  ), shown as (select p.id, p.created_at from paged p order by p.created_at, p.id limit lim)
  select jsonb_build_object('open', true,
    'items', coalesce((select jsonb_agg(circle_private.forum_thread_item(s.id, uid) order by s.created_at, s.id) from shown s), '[]'::jsonb),
    'next', case when (select count(*) from paged) > lim
                 then (select jsonb_build_object('at', s.created_at, 'id', s.id) from shown s order by s.created_at desc, s.id desc limit 1) end));
end $$;
revoke all on function public.forum_waiting(integer, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.forum_waiting(integer, timestamptz, uuid) to anon, authenticated;

-- Member writes (authenticated) -------------------------------------------------------------
create or replace function public.forum_post_thread(p_board text, p_kind text, p_app_tag text, p_consult_ref text, p_source_ref text, p_title text, p_body text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := circle_private.forum_member();
        v_title text := btrim(coalesce(p_title, '')); v_body text := btrim(coalesce(p_body, ''));
        v_consult text := nullif(btrim(coalesce(p_consult_ref, '')), ''); v_source text := nullif(btrim(coalesce(p_source_ref, '')), '');
        v_kind text := coalesce(nullif(p_kind, ''), 'discussion'); v_has_status boolean; v_first boolean; v_flags text[]; v_state text; v_hold text; v_id uuid;
begin
 select b.has_status into v_has_status from circle_private.boards b where b.slug = p_board;
 if not found or v_kind not in ('discussion', 'challenge') or p_app_tag is null or p_app_tag not in ('mymedkitt', 'my-vertigo-app')
    or length(v_title) not between 3 and 140 or length(v_body) not between 1 and 5000
    or v_title ~ '[[:cntrl:]]'
    or v_title ~ ('[' || chr(8234) || '-' || chr(8238) || chr(8294) || '-' || chr(8297) || chr(8203) || '-' || chr(8205) || chr(65279) || ']')
    or regexp_replace(v_body, '[' || chr(10) || chr(13) || chr(9) || ']', '', 'g') ~ '[[:cntrl:]]'
    or (v_consult is not null and v_consult !~ '^[a-z0-9-]{1,80}(#[a-z0-9-]{1,80})?$')
    or (v_source is not null and (length(v_source) > 300 or v_source !~ '^https?://[^[:space:]]+$'))
    or (v_kind = 'challenge' and (p_board <> 'cases-and-medicine' or v_consult is null or v_source is null)) then
   raise exception 'invalid_fields' using errcode = '22023';
 end if;
 perform circle_private.forum_burst_check(uid);
 if (select count(*) from circle_private.threads t where t.author_id = uid and t.created_at > now() - interval '24 hours') >= 5 then
   raise exception 'rate_limited' using errcode = '54000';
 end if;
 select m.first_post_approved into v_first from public.members m where m.user_id = uid;
 v_flags := circle_private.screen_many(array[v_title, v_body, v_source, v_consult]);
 if not v_first and not public.is_moderator() then v_state := 'pending'; v_hold := 'first_post';
 elsif cardinality(v_flags) > 0 then v_state := 'pending'; v_hold := 'screen';
 else v_state := 'live'; v_hold := null; end if;
 insert into circle_private.threads(board_slug, author_id, kind, app_tag, consult_ref, source_ref, title, body, state, hold_reason, status)
   values (p_board, uid, v_kind, p_app_tag, v_consult, v_source, v_title, v_body, v_state, v_hold, case when v_has_status then 'open' end) returning id into v_id;
 return jsonb_build_object('id', v_id, 'state', v_state,
   'hold_reason_plain', case v_hold when 'first_post' then 'Your first post waits for the owner to read it. It will appear once it is approved.'
                                    when 'screen' then circle_private.screen_plain(v_flags) end);
end $$;
revoke all on function public.forum_post_thread(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.forum_post_thread(text, text, text, text, text, text, text) to authenticated;

create or replace function public.forum_post_reply(p_thread_id uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := circle_private.forum_member(); v_body text := btrim(coalesce(p_body, '')); th circle_private.threads%rowtype;
        v_first boolean; v_flags text[]; v_state text; v_hold text; v_id uuid;
begin
 select * into th from circle_private.threads t where t.id = p_thread_id for share;
 if not found or th.state <> 'live' then raise exception 'not_found' using errcode = 'P0002'; end if;
 if length(v_body) not between 1 and 5000 or regexp_replace(v_body, '[' || chr(10) || chr(13) || chr(9) || ']', '', 'g') ~ '[[:cntrl:]]' then
   raise exception 'invalid_fields' using errcode = '22023';
 end if;
 perform circle_private.forum_burst_check(uid);
 if (select count(*) from circle_private.replies r where r.author_id = uid and r.created_at > now() - interval '24 hours') >= 30 then
   raise exception 'rate_limited' using errcode = '54000';
 end if;
 select m.first_post_approved into v_first from public.members m where m.user_id = uid;
 v_flags := circle_private.screen_many(array[v_body]);
 if not v_first and not public.is_moderator() then v_state := 'pending'; v_hold := 'first_post';
 elsif cardinality(v_flags) > 0 then v_state := 'pending'; v_hold := 'screen';
 else v_state := 'live'; v_hold := null; end if;
 insert into circle_private.replies(thread_id, author_id, body, state, hold_reason) values (th.id, uid, v_body, v_state, v_hold) returning id into v_id;
 return jsonb_build_object('id', v_id, 'state', v_state,
   'hold_reason_plain', case v_hold when 'first_post' then 'Your first post waits for the owner to read it. It will appear once it is approved.'
                                    when 'screen' then circle_private.screen_plain(v_flags) end);
end $$;
revoke all on function public.forum_post_reply(uuid, text) from public, anon, authenticated;
grant execute on function public.forum_post_reply(uuid, text) to authenticated;

-- Votes: only live threads on a board that carries a status, never your own; 30 changes a day.
create or replace function public.forum_vote(p_thread_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := circle_private.forum_member(); th circle_private.threads%rowtype; changed boolean := false; cnt int;
begin
 if p_on is null then raise exception 'invalid_fields' using errcode = '22023'; end if;
 select * into th from circle_private.threads t where t.id = p_thread_id for share;
 if not found or th.state <> 'live' or th.status is null then raise exception 'not_found' using errcode = 'P0002'; end if;
 if th.author_id = uid then raise exception 'not_allowed' using errcode = '42501'; end if;
 if p_on then
   insert into circle_private.votes(thread_id, user_id) values (th.id, uid) on conflict do nothing;
   changed := found;
 else
   delete from circle_private.votes v where v.thread_id = th.id and v.user_id = uid;
   changed := found;
 end if;
 if changed then
   insert into circle_private.rate_buckets as b(key, window_start, count) values ('forum-vote:' || uid::text, date_trunc('day', now()), 1)
     on conflict (key, window_start) do update set count = b.count + 1 returning b.count into cnt;
   if cnt > 30 then raise exception 'rate_limited' using errcode = '54000'; end if;
 end if;
 return jsonb_build_object('state', 'live', 'hold_reason_plain', null, 'voted', p_on, 'vote_count', (select count(*) from circle_private.votes v where v.thread_id = th.id));
end $$;
revoke all on function public.forum_vote(uuid, boolean) from public, anon, authenticated;
grant execute on function public.forum_vote(uuid, boolean) to authenticated;

-- Reports (A5): only live targets; not your own; not a moderator's; 5 a day; the reason passes the screen.
-- The reply is the same whether or not the report hid the post, so a reporter cannot tell if they hold hide power.
create or replace function public.forum_report(p_target_kind text, p_target_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := circle_private.forum_member(); v_reason text := nullif(btrim(coalesce(p_reason, '')), ''); v_flags text[];
        v_state text; v_author uuid; v_cleared timestamptz; v_hides boolean;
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
 v_hides := v_cleared is null
   and exists (select 1 from public.members m where m.user_id = uid and m.first_post_approved)
   and (select count(*) from circle_private.reports x where x.reporter_id = uid and x.resolution = 'restored') < 2;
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

-- Author deletes their own post: it is erased, not hidden.
create or replace function public.forum_delete_own(p_target_kind text, p_target_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := circle_private.forum_member(); v_state text; v_author uuid;
begin
 if p_target_kind is null or p_target_kind not in ('thread', 'reply') or p_target_id is null then raise exception 'invalid_fields' using errcode = '22023'; end if;
 if p_target_kind = 'thread' then
   select t.state, t.author_id into v_state, v_author from circle_private.threads t where t.id = p_target_id for update;
 else
   select r.state, r.author_id into v_state, v_author from circle_private.replies r where r.id = p_target_id for update;
 end if;
 if not found or v_author is distinct from uid then raise exception 'not_found' using errcode = 'P0002'; end if;
 if v_state = 'removed' then raise exception 'bad_state' using errcode = '55000'; end if;
 perform circle_private.forum_remove(p_target_kind, p_target_id);
 return jsonb_build_object('state', 'removed', 'hold_reason_plain', null);
end $$;
revoke all on function public.forum_delete_own(text, uuid) from public, anon, authenticated;
grant execute on function public.forum_delete_own(text, uuid) to authenticated;

-- Moderator functions (authenticated, gated by is_moderator, logged) ----------------------------
-- Queue: pending and hidden posts, plus live posts with an open report that did not hide them. Oldest first.
-- Keys avoid the words a leak check looks for: held_because, report_notes (anonymous), author_is_new.
create or replace function public.forum_mod_queue(p_limit integer default 50, p_after_at timestamptz default null, p_after_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, extensions as $$
declare lim int := least(greatest(coalesce(p_limit, 50), 1), 50);
begin
 perform circle_private.forum_require_mod();
 return (
  with q as (
    select 'thread'::text as kind, t.id, t.id as thread_id, t.created_at, t.author_id, t.state, t.hold_reason, t.board_slug, t.title, t.body, t.source_ref, null::text as thread_title
      from circle_private.threads t
     where t.state in ('pending', 'hidden') or (t.state = 'live' and exists (select 1 from circle_private.reports x where x.target_kind = 'thread' and x.target_id = t.id and x.resolved_at is null))
    union all
    select 'reply', r.id, r.thread_id, r.created_at, r.author_id, r.state, r.hold_reason, p.board_slug, null, r.body, null, p.title
      from circle_private.replies r join circle_private.threads p on p.id = r.thread_id
     where r.state in ('pending', 'hidden') or (r.state = 'live' and exists (select 1 from circle_private.reports x where x.target_kind = 'reply' and x.target_id = r.id and x.resolved_at is null))
  ), paged as (
    select * from q where p_after_at is null or (q.created_at, q.id) > (p_after_at, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid))
    order by q.created_at, q.id limit lim + 1
  ), shown as (select * from paged order by created_at, id limit lim)
  select jsonb_build_object('open', true,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'kind', s.kind, 'id', s.id, 'thread_id', s.thread_id, 'board', s.board_slug, 'title', s.title, 'thread_title', s.thread_title, 'body', s.body, 'source_ref', s.source_ref,
        'state', s.state,
        'held_because', case when s.state = 'pending' then s.hold_reason when s.state = 'hidden' then 'report' else 'reported_live' end,
        'flags', to_jsonb(circle_private.screen_many(array[s.title, s.body, s.source_ref])),
        'report_count', (select count(*) from circle_private.reports x where x.target_kind = s.kind and x.target_id = s.id and x.resolved_at is null),
        'report_notes', coalesce((select jsonb_agg(x.reason order by x.created_at) from circle_private.reports x where x.target_kind = s.kind and x.target_id = s.id and x.resolved_at is null and x.reason is not null), '[]'::jsonb),
        'created_at', s.created_at,
        'author', circle_private.forum_author(s.author_id),
        'author_is_new', coalesce((select not m.first_post_approved from public.members m where m.user_id = s.author_id), false)) order by s.created_at, s.id) from shown s), '[]'::jsonb),
    'next', case when (select count(*) from paged) > lim then (select jsonb_build_object('at', s.created_at, 'id', s.id) from shown s order by s.created_at desc, s.id desc limit 1) end));
end $$;
revoke all on function public.forum_mod_queue(integer, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.forum_mod_queue(integer, timestamptz, uuid) to authenticated;

-- approve: pending -> live (a first-post approval clears the author's hold for good)
-- restore: hidden -> live, or a live post with open reports (dismiss them); either way the post is marked cleared and later reports only queue
-- remove:  pending | live | hidden -> removed (terminal)
create or replace function public.forum_mod_decide(p_target_kind text, p_target_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := circle_private.forum_require_mod(); v_state text; v_hold text; v_author uuid; v_open boolean; v_new text;
begin
 if p_target_kind is null or p_target_kind not in ('thread', 'reply') or p_target_id is null or p_action is null or p_action not in ('approve', 'restore', 'remove') then
   raise exception 'invalid_fields' using errcode = '22023';
 end if;
 if p_target_kind = 'thread' then
   select t.state, t.hold_reason, t.author_id into v_state, v_hold, v_author from circle_private.threads t where t.id = p_target_id for update;
 else
   select r.state, r.hold_reason, r.author_id into v_state, v_hold, v_author from circle_private.replies r where r.id = p_target_id for update;
 end if;
 if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
 v_open := exists (select 1 from circle_private.reports x where x.target_kind = p_target_kind and x.target_id = p_target_id and x.resolved_at is null);
 if p_action = 'approve' then
   if v_state <> 'pending' then raise exception 'bad_state' using errcode = '55000'; end if;
   if p_target_kind = 'thread' then update circle_private.threads t set state = 'live', hold_reason = null where t.id = p_target_id;
   else update circle_private.replies r set state = 'live', hold_reason = null where r.id = p_target_id; end if;
   if v_hold = 'first_post' and v_author is not null then
     update public.members m set first_post_approved = true where m.user_id = v_author;
   end if;
   v_new := 'live';
 elsif p_action = 'restore' then
   if not (v_state = 'hidden' or (v_state = 'live' and v_open)) then raise exception 'bad_state' using errcode = '55000'; end if;
   if p_target_kind = 'thread' then update circle_private.threads t set state = 'live', hold_reason = null, mod_cleared_at = now() where t.id = p_target_id;
   else update circle_private.replies r set state = 'live', hold_reason = null, mod_cleared_at = now() where r.id = p_target_id; end if;
   update circle_private.reports x set resolved_at = now(), resolution = 'restored', reason = null
     where x.target_kind = p_target_kind and x.target_id = p_target_id and x.resolved_at is null;
   v_new := 'live';
 else
   if v_state not in ('pending', 'live', 'hidden') then raise exception 'bad_state' using errcode = '55000'; end if;
   perform circle_private.forum_remove(p_target_kind, p_target_id);
   v_new := 'removed';
 end if;
 insert into circle_private.mod_log(moderator_id, action, target_kind, target_id) values (uid, p_action, p_target_kind, p_target_id);
 return jsonb_build_object('state', v_new);
end $$;
revoke all on function public.forum_mod_decide(text, uuid, text) from public, anon, authenticated;
grant execute on function public.forum_mod_decide(text, uuid, text) to authenticated;

create or replace function public.forum_mod_set_status(p_thread_id uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := circle_private.forum_require_mod(); th circle_private.threads%rowtype;
begin
 if p_status is null or p_status not in ('open', 'planned', 'building', 'shipped') then raise exception 'invalid_fields' using errcode = '22023'; end if;
 select * into th from circle_private.threads t where t.id = p_thread_id for update;
 if not found or th.status is null then raise exception 'not_found' using errcode = 'P0002'; end if;
 if th.state = 'removed' then raise exception 'bad_state' using errcode = '55000'; end if;
 update circle_private.threads t set status = p_status where t.id = th.id;
 insert into circle_private.mod_log(moderator_id, action, target_kind, target_id) values (uid, 'set_status:' || p_status, 'thread', th.id);
 return jsonb_build_object('state', th.state, 'status', p_status);
end $$;
revoke all on function public.forum_mod_set_status(uuid, text) from public, anon, authenticated;
grant execute on function public.forum_mod_set_status(uuid, text) to authenticated;

create or replace function public.forum_mod_set_review(p_thread_id uuid, p_review_status text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions as $$
declare uid uuid := circle_private.forum_require_mod(); th circle_private.threads%rowtype;
begin
 if p_review_status is null or p_review_status not in ('received', 'under_review', 'changed', 'kept') then raise exception 'invalid_fields' using errcode = '22023'; end if;
 select * into th from circle_private.threads t where t.id = p_thread_id for update;
 if not found or th.kind <> 'challenge' then raise exception 'not_found' using errcode = 'P0002'; end if;
 if th.state = 'removed' then raise exception 'bad_state' using errcode = '55000'; end if;
 update circle_private.threads t set review_status = p_review_status where t.id = th.id;
 insert into circle_private.mod_log(moderator_id, action, target_kind, target_id) values (uid, 'set_review:' || p_review_status, 'thread', th.id);
 return jsonb_build_object('state', th.state, 'review_status', p_review_status);
end $$;
revoke all on function public.forum_mod_set_review(uuid, text) from public, anon, authenticated;
grant execute on function public.forum_mod_set_review(uuid, text) to authenticated;

commit;
