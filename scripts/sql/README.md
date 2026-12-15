# Database scripts

The landing site shares the Supabase project `kzzqloklnxlqbccxbxgr` with myMedKitt.
This repo has no `supabase/` directory; scripts here are applied by hand.

| File | Purpose | Status |
|---|---|---|
| `2026-09-08-landing-hardening.sql` | Moderation gate, RLS rebuild, CHECK constraints, one-vote-per-client RPC | **Applied 2026-09-08** and verified externally with the anon key. Safe to re-run any time (idempotent). |

Apply (from repo root):

```bash
supabase link --project-ref kzzqloklnxlqbccxbxgr --skip-pull
supabase db query --linked -f scripts/sql/2026-09-08-landing-hardening.sql
```

The client (`src/components/feedback-board.ts`, `src/utils/supabase.ts`) already assumes
this migration: inserts use `return=minimal`, new suggestions are described as "held for
review," and the board reads only what the public SELECT policy returns.

After it runs, approve suggestions in **Dashboard → Table Editor → landing_suggestions →
approved**. Pre-existing rows are grandfathered as approved.

## Circle owner notifications (activated December 6, 2026)

Both Circle forms POST `/api/circle-request`. Enrollment atomically preserves any
existing mailing-list membership and creates one private Circle notification per
normalized email. No historical subscriber reads or backfill occur.

Production release `042ca4f` is live. The migration and capability digest were
applied, server secrets provisioned, and a synthetic Circle-page request reached
the owner inbox. Repeating the same request on the home form produced success
without a second email. No historical requests were read or backfilled.

### Installation reference

1. Run `node scripts/sql/test-circle-notifications.mjs` and execute the generated
   SQL in the signed-in SQL editor. This uses isolated synthetic tables and rolls
   back the entire transaction, including its test role. It checks state transitions,
   restricted permissions and rate limits, not actual concurrent sessions.
2. Apply the reviewed `2026-12-06-circle-notifications.sql` once. Its dedicated
   NOLOGIN/NOBYPASSRLS role can insert only Circle memberships, never read the
   subscriber table. The private queue is protected from public table access.
3. Generate a random 256-bit `CIRCLE_QUEUE_SECRET`. Store only its SHA-256 digest
   in `circle_private.config`; save the raw secret only in Vercel Production Secret
   environment settings. Also configure a random `CRON_SECRET` and the site's
   public `SUPABASE_ANON_KEY`. Never use the shared service-role or JWT signing key.
4. Cloudflare Email Sending domain `kittech-six.org` and destination are verified.
   The email-only API token is already saved as `CLOUDFLARE_EMAIL_API_TOKEN` in
   Vercel production. Sender is `circle@kittech-six.org`.
5. Deploy and verify synthetic submissions through both forms and actual owner
   delivery before declaring activation complete. No historical backfill is authorized.

### Reliability

Each new request sends immediately when mail credentials are available. If mail
is unconfigured, persistence still succeeds and the job remains pending.
Authenticated recovery runs daily at 12:00 UTC, within the Hobby daily-cron limit.
A crash before dispatch can therefore delay email until the next daily run.
The worker claims ONE job immediately before each provider request, processes up
 to 30 within a 30-second claim window, and has a 60-second function limit.

Cloudflare has no documented idempotency guarantee for this endpoint. Never blindly
retry after a timeout: the provider may have accepted the message. Stale sending
jobs become `review` after ten minutes. Provider bounces/suppression also require
manual review. The recovery endpoint reports counts only and returns 503 if any
pending, sending or review work remains. Inspect Vercel cron execution status and
Cloudflare delivery receipts; an independent outbound monitoring alert is not yet
configured. `accepted` is provider acceptance, not proof of inbox delivery.

To resolve a review job, check its provider receipt and the owner's inbox before
any explicitly approved manual resend. Do not reset uncertain jobs automatically.
The signup cap is 30 new Circle requests/hour, with an identical 429/Retry-After
response for all addresses when full. Repeated requests otherwise return the same
202 response as new ones. Browser Origin checking is not an anti-bot guarantee.

Rotate the queue capability by replacing the Vercel secret and matching digest
in a coordinated maintenance window. Never log either credential or applicant data.

Tests: `node --test tests/circle-notifications.test.mjs`, `bunx tsc --noEmit`,
`bun run build`, and the separate rollback-only database fixture.

## Circle Release 1 (new Circle-only Supabase project) — APPLIED 2026-12-07 to kittech-circle (ocpcxnayfxszzwiwvmqr); legacy-retire file NOT applied

Files: `2026-12-07-circle-r1-requests-auth.sql` (apply to the NEW project only),
`2026-12-07-circle-legacy-retire.sql` (SHARED project, only on the owner's go),
`test-circle-r1.mjs` (generates `circle-r1-test.generated.sql`, not committed).

Order: create the Circle project; apply the r1 migration; insert the SHA-256 of a random `CIRCLE_DB_KEY`
into `circle_private.config`; add moderators by hand (`insert into public.moderators`); dashboard > Auth > Hooks:
"Before User Created" -> `public.circle_before_user_created`, "Send Email" -> HTTPS
`https://kittech-six.org/api/circle-auth-email` (generate the secret there, store it as `CIRCLE_AUTH_HOOK_SECRET`);
Auth > Email: OTP length 6, expiry 900 seconds; Auth > Rate limits: keep email limits low.
Vercel env names: `CIRCLE_SUPABASE_URL`, `CIRCLE_SUPABASE_ANON_KEY`, `CIRCLE_DB_KEY`, `TURNSTILE_SECRET_KEY`,
`CIRCLE_IP_PEPPER`, `CIRCLE_AUTH_HOOK_SECRET` (plus existing `CLOUDFLARE_EMAIL_API_TOKEN`, `CRON_SECRET`).
Until `CIRCLE_SUPABASE_URL`, `CIRCLE_SUPABASE_ANON_KEY` and `CIRCLE_DB_KEY` are set, the API keeps serving the
legacy email-only request flow on the shared project; request bodies with the new fields get 503.
Run the legacy-retire file only after the new flow is live (it breaks the legacy path).

Test: generate with `node scripts/sql/test-circle-r1.mjs`, then run the generated file on an EMPTY scratch
Supabase project or branch (it applies the migration inside one transaction and rolls back). Never on the shared project.
API tests: `node --test tests/`.

## Circle Release 1b (no confirmation email), 2026-12-08

Files: `2026-12-08-circle-r1b-no-confirm.sql` (Circle project only, after Release 1), `2026-12-08-circle-r1b-no-confirm-rollback.sql`,
`test-circle-r1b-pglite.mjs`.

Why: a real request sat at `unconfirmed` because the requester never pressed the link in the confirm mail, and the owner
hears nothing until that press. Now a request goes straight to `pending` and the owner's Approve / Decline mail is sent
at once. The requester gets no mail until approved. The address is proven at sign-in by the emailed code, and only an
approved address can ask for one. The migration also moves any request still waiting on a confirm press into review.

Order: apply the SQL, then deploy the matching API and page straight away. Between the two, a new request's owner mail
waits for the next send (any later request, a `flush`, or the daily run). `POST /api/circle-decision {"action":"flush"}`
sends up to three queued mails; the moderator page calls it after an approval.

Test: `node scripts/sql/test-circle-r1b-pglite.mjs <pglite package dir>` (32 assertions; `SKIP_R1B=1` shows them red).
The Release 1 generated SQL test and the Release 2 PGlite test still describe the confirm step, because they run the
Release 1 file alone.

## Circle Release 2a (forum backend) — NOT APPLIED; gate closed by design

Files: `2026-12-08-circle-r2-forum.sql` (apply to the Circle project only, after Release 1), `2026-12-08-circle-r2-forum-rollback.sql`
(drops only what R2 created; DESTROYS all forum content; does NOT give anon/authenticated their `public_profiles` select back, see Rollback),
`test-circle-r2.mjs` (generates `circle-r2-test.generated.sql`, not committed), `test-circle-r2-pglite.mjs` (fast local loop, see below).

What the migration does: adds `forum_open` (default false) and `forum_testers` (default empty) to `circle_private.config`; creates six tables in
`circle_private` (boards seeded with the four boards, threads, replies, votes, reports, an append-only mod_log), all with RLS on, no policies and
every grant revoked; creates the identifier screen and 14 `public.forum_*` functions (every one `security definer`, revoked from everyone then
granted exactly: five reads to anon + authenticated, nine writes and moderator functions to authenticated); and revokes anon/authenticated select on
`public.public_profiles` (nothing in the site reads it). Counts are computed from live rows, never stored. While `forum_open` is false only moderators and
listed testers pass the gate: every read returns `{open:false, items:[]}` to everyone else and every write raises `forum_closed`.

Order (the owner runs each step in the Supabase SQL editor of the Circle project unless it says scratch):
1. **Rollback-only test, scratch project first.** `node scripts/sql/test-circle-r2.mjs`, then run `scripts/sql/circle-r2-test.generated.sql` on an EMPTY
   scratch Supabase project or branch (it applies R1 then R2 inside one transaction, runs the checks as the real `anon` / `authenticated` roles, and rolls back).
   It must end with `PASS: circle r2 ...`. Never on the live Circle project or the shared project. This run is the authority for grants.
2. **Apply** `2026-12-08-circle-r2-forum.sql` to the Circle project (one transaction; safe to run twice).
3. **Verify** (read-only):
   ```sql
   select slug, title, position, has_status from circle_private.boards order by position;            -- four rows
   select forum_open, cardinality(forum_testers) from circle_private.config;                          -- false, 0
   select proname, has_function_privilege('anon', oid, 'EXECUTE') as anon_can, has_function_privilege('authenticated', oid, 'EXECUTE') as member_can
     from pg_proc where pronamespace = 'public'::regnamespace and proname like 'forum\_%' order by 1; -- anon true only on the five reads
   select has_table_privilege('anon', 'public.public_profiles', 'SELECT');                            -- false
   ```
4. **Test alone as moderator.** You must have signed in to the site once (that creates your `public.members` row; moderators post as members). Then,
   as the moderator, every forum page works while everyone else still sees "Discussion opens shortly." Moderator posts skip the first-post hold but not the screen.
5. **Add a tester** (a second address of your own, to run every member path). Approve that address through the normal Release 1 request flow, sign in
   with it once, then run (the id is that user's `auth.users.id`; look it up, never paste a real one into the repo):
   ```sql
   update circle_private.config set forum_testers = forum_testers || '00000000-0000-0000-0000-000000000000'::uuid;   -- placeholder id
   -- to add yourself the same way, use your own auth.users id. To remove: array_remove(forum_testers, '<id>'::uuid)
   ```
   Run every member path (first post held, approve, reply, vote, report, delete), then clean up and remove the tester before opening. `mod_log` is
   append-only (a row delete is refused) and deleting threads would leave reports behind, so clear the forum tables together as the owner in the SQL editor:
   ```sql
   truncate circle_private.mod_log, circle_private.reports, circle_private.votes, circle_private.replies, circle_private.threads;
   delete from circle_private.rate_buckets where key like 'forum-vote:%';
   ```
   Boards, config and members are untouched. The tester's `first_post_approved` stays true unless you reset it (their next post would skip the first-post hold):
   ```sql
   update public.members set first_post_approved = false where user_id = '00000000-0000-0000-0000-000000000000';   -- placeholder id
   ```
6. **Open the gate. Do not run until the community rules, forum terms and privacy text exist.** One reviewed statement, run by you, never by the app:
   ```sql
   -- DO NOT RUN until the community rules, forum terms and privacy text exist.
   update circle_private.config set forum_open = true;
   ```
   To close again: `update circle_private.config set forum_open = false;`.

Notes for the privacy and terms text: a deleted account's posts stay, without the name; removal erases title, body, source and consult reference and
removes every reply beneath; resolved report reasons are erased; the moderation log keeps ids and actions only. The screen flags full dates, ages over 89,
long numbers, phone numbers, emails and handles, record/birth-date labels, titled names and more than two links; it does not edit. Links and citation ids (PubMed, DOI, PMC) are not read by the number and date rules, and a long number followed by a unit ("2400000 units") passes.
Accepted false positives: a bare 6-digit number ("platelets 150000"), a short numeric date ("take 1/2/25 split"), any phone number (poison control), and a title plus
capitalised word (such as an eponym like "Dr Epley"; owner decision pending), all held for a moderator.
Known misses (the screen does not catch these; SQL and browser agree on them except the last):
- "92F"/"92M" shorthand, "92 years of age", "age=92", "in her 90's"
- dates without a year ("seen 3/14", "seen on March 14")
- "MR# 12345", "chart 12345"
- 7-digit phone numbers ("call 555-0142")
- "Doctor Smith", "DR. SMITH", "Nurse Jones" and any name without a title
- text next to non-ASCII letters (SQL and browser differ there)

Rollback: run `2026-12-08-circle-r2-forum-rollback.sql`. Release 1 objects and grants are untouched, with one deliberate exception: `public.public_profiles` stays
revoked from anon and authenticated (that revoke is already on production as its own fix and nothing reads the view), so rolled-back state differs from the
Release 1 snapshot in that one ACL. The rollback also leaves behind the `members.first_post_approved` flags and any `forum-vote:*` rate buckets.

Local tests (no database needed): `node --test tests/` (browser screen and wrappers), and the PGlite loop, which really executes R1 + R2 on a stubbed
Supabase (superuser session, one connection, no concurrency, no real Auth or PostgREST):
`npm i @electric-sql/pglite` anywhere, then `node scripts/sql/test-circle-r2-pglite.mjs <path to node_modules/@electric-sql/pglite>`.

## Circle hardening, 2026-12-15 — NOT APPLIED (awaiting security review)

File: `2026-12-15-circle-hardening.sql` (Circle project only, after R1, R1b and R2a; idempotent), test `test-circle-hardening-pglite.mjs`.
Changes: `forum_report` hides a live post only when 3 distinct eligible members have open reports (`circle_private.config.report_hide_threshold`, default 3,
range 1 to 10; a moderator's report still hides at once); `circle_submit_request` adds a global 30/hour bucket (key `global:submit`) on top of the 20/hour per network;
`circle_purge` deletes requests still pending 30 days after their latest submission and cancels their unsent owner mail.
Apply in the Circle project's Supabase SQL editor (paste the file), or `supabase link --project-ref ocpcxnayfxszzwiwvmqr --skip-pull` then
`supabase db query --linked -f scripts/sql/2026-12-15-circle-hardening.sql`. Test first: `node scripts/sql/test-circle-hardening-pglite.mjs <pglite dir>`.
