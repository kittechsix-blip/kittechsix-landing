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
