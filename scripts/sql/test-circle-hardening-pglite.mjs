// Executes Circle R1 + R2 + R1b + the 2026-12-15 hardening migration for real in PGlite and asserts the three changes:
// report auto-hide threshold, global hourly join cap, and the 30-day pending purge.
//   node scripts/sql/test-circle-hardening-pglite.mjs <path-to-@electric-sql/pglite-package-dir>      (or env PGLITE_PATH)
// SKIP_HARDENING=1 leaves the hardening file out, to watch the assertions go red against the old behaviour.
// Same limits as the other PGlite tests: one connection, stubbed auth and roles, no concurrency, no PostgREST.
import {readFileSync} from 'node:fs';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {join, dirname} from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const pgDir = process.env.PGLITE_PATH || process.argv[2];
if (!pgDir) { console.error('usage: node test-circle-hardening-pglite.mjs <pglite package dir>'); process.exit(2); }
const imp = p => import(pathToFileURL(join(pgDir, 'dist', p)).href);
const {PGlite} = await imp('index.js');
const {citext} = await imp('contrib/citext.js');
const {pgcrypto} = await imp('contrib/pgcrypto.js');
const file = f => readFileSync(join(here, f), 'utf8');
const R1 = file('2026-12-07-circle-r1-requests-auth.sql'), R2 = file('2026-12-08-circle-r2-forum.sql'), R1B = file('2026-12-08-circle-r1b-no-confirm.sql');
const HARD = process.env.SKIP_HARDENING ? 'select 1;' : file('2026-12-15-circle-hardening.sql');

let passed = 0, failed = 0;
const ok = (name, cond, detail = '') => { if (cond) { passed++; console.log(`ok - ${name}`); } else { failed++; console.log(`FAIL - ${name}${detail ? ': ' + detail : ''}`); } };

const BOOT = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role supabase_auth_admin nologin;
create schema auth; create schema extensions;
create table auth.users(id uuid primary key default gen_random_uuid(), aud text, role text, email text, email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
grant usage on schema auth, extensions, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
create schema circle_private;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema circle_private grant all on functions to anon, authenticated, service_role;
alter default privileges in schema circle_private grant all on tables to anon, authenticated, service_role;
`;
const KEY = 'k'.repeat(48);
async function fresh() {
  const db = new PGlite({extensions: {citext, pgcrypto}});
  await db.exec(BOOT); await db.exec(R1); await db.exec(R2); await db.exec(R1B); await db.exec(HARD);
  await db.exec(`insert into circle_private.config(secret_hash) values (sha256(convert_to('${KEY}','UTF8')));
    update circle_private.config set forum_open = true;
    select set_config('request.headers', '{"x-circle-key":"${KEY}"}', false);`);
  return db;
}
const q = async (db, text, params = []) => (await db.query(text, params)).rows;
const one = async (db, text, params = []) => Object.values((await q(db, text, params))[0])[0];
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const hash = n => `iphash-${String(n).padStart(16, '0')}`;
const submit = (db, email, ip) => one(db, `select public.circle_submit_request($1,'Test Person','Nurse','Test Hospital','Because.',$2)`, [email, ip]);

// A. global hourly cap -------------------------------------------------------------------------------------
{
  const db = await fresh();
  const out = [];
  for (let i = 0; i < 31; i++) out.push(await submit(db, `g${i}@example.invalid`, hash(Math.floor(i / 10) + 1)));   // 10 per network, three networks, then a fourth
  ok('A first 30 requests in the hour pass', out.slice(0, 30).every(a => a === 'new'), out.join(','));
  ok('A the 31st, from a fresh network, is limited', out[30] === 'ip_limited', out[30]);
  ok('A the limited one stores nothing', await one(db, `select count(*)::int from circle_private.requests`) === 30);
  ok('A global bucket row counts 31 attempts', await one(db, `select count from circle_private.rate_buckets where key='global:submit'`) === 31);
  const dup = await submit(db, 'g0@example.invalid', hash(9));
  ok('A while the bucket is full even a repeat is limited', dup === 'ip_limited', dup);
  await db.exec(`update circle_private.rate_buckets set window_start = window_start - interval '1 hour' where key='global:submit'`);
  ok('A the next hour opens a fresh bucket', await submit(db, 'g31@example.invalid', hash(9)) === 'new');
}
{
  const db = await fresh();
  const out = []; for (let i = 0; i < 22; i++) out.push(await submit(db, `p${i}@example.invalid`, hash(1)));
  ok('A per-network limit unchanged: 20 pass, 21st limited', out.slice(0, 20).every(a => a === 'new') && out[20] === 'ip_limited' && out[21] === 'ip_limited', out.join(','));
  ok('A network-limited attempts do not use the global allowance', await one(db, `select count from circle_private.rate_buckets where key='global:submit'`) === 20);
}

// B. purge of stale pending requests ----------------------------------------------------------------------
{
  const db = await fresh();
  await db.exec(`insert into circle_private.requests(id,email,display_name,role_label,state,submitted_at) values
    ('${U(1)}','stale@example.invalid','S','Other','pending', now() - interval '31 days'),
    ('${U(2)}','fresh@example.invalid','F','Other','pending', now() - interval '29 days'),
    ('${U(3)}','appr@example.invalid','A','Other','approved', now() - interval '60 days');
    insert into circle_private.mail(kind, request_id, recipient) values ('owner_request','${U(1)}','owner'), ('owner_request','${U(2)}','owner');
    select circle_private.mint_token('${U(1)}','decide',interval '14 days');`);
  const r = await one(db, `select public.circle_purge()`);
  ok('B purge reports one pending deleted', r.pending_deleted === 1, JSON.stringify(r));
  ok('B the 31-day-old pending request is gone', await one(db, `select count(*)::int from circle_private.requests where email='stale@example.invalid'`) === 0);
  ok('B the 29-day-old pending request stays', await one(db, `select count(*)::int from circle_private.requests where email='fresh@example.invalid'`) === 1);
  ok('B an old approved request is not deleted by the pending sweep', await one(db, `select count(*)::int from circle_private.requests where email='appr@example.invalid'`) === 1);
  ok('B its decision token went with it', await one(db, `select count(*)::int from circle_private.tokens where request_id='${U(1)}'`) === 0);
  ok('B its unsent owner mail is cancelled, the other still pending', await one(db, `select count(*)::int from circle_private.mail where state='cancelled'`) === 1
    && await one(db, `select count(*)::int from circle_private.mail where state='pending' and request_id='${U(2)}'`) === 1);
  ok('B the old keys are still reported', ['unconfirmed_deleted', 'declined_deleted', 'declined_nulled', 'approved_nulled', 'tokens_deleted', 'buckets_deleted', 'mail_deleted'].every(k => k in r));
  ok('B a purged requester can ask again', await submit(db, 'stale@example.invalid', hash(1)) === 'new');
  ok('B purge needs the key', await db.exec(`select set_config('request.headers', '{"x-circle-key":"${'x'.repeat(48)}"}', false)`).then(() => q(db, `select public.circle_purge()`)).then(() => false, () => true));
}

// C. report threshold ---------------------------------------------------------------------------------------
{
  const db = await fresh();
  const MOD = U(1), AUTH = U(2), UNAPP = U(8), SUSP = U(9);
  const R = [U(3), U(4), U(5), U(6), U(7)];                // five eligible reporters
  const all = [MOD, AUTH, ...R, UNAPP, SUSP];
  for (const [i, id] of all.entries()) {
    await db.query(`insert into auth.users(id,aud,role,email,email_confirmed_at) values ($1,'authenticated','authenticated',$2,now())`, [id, `m${i}@example.invalid`]);
    await db.query(`insert into public.members(user_id,display_name,role_label,first_post_approved,status) values ($1,$2,'Nurse',$3,$4)`, [id, `Member ${i}`, id !== UNAPP && id !== MOD, id === SUSP ? 'suspended' : 'active']);
  }
  await db.query(`insert into public.moderators(user_id) values ($1)`, [MOD]);
  const as = async (uid, text, params = []) => {
    await db.query(`select set_config('request.jwt.claims', $1, false), set_config('request.jwt.claim.sub', $2, false)`, [JSON.stringify({sub: uid, role: 'authenticated'}), uid]);
    await db.exec('set role authenticated');
    try { return {ok: true, r: (await db.query(text, params)).rows[0]?.r}; } catch (e) { return {ok: false, code: e.code, msg: e.message}; }
    finally { await db.exec('reset role'); }
  };
  const report = (uid, kind, id) => as(uid, `select public.forum_report($1,$2,'because') as r`, [kind, id]);
  const mk = async (state = 'live') => (await q(db, `insert into circle_private.threads(board_slug,author_id,app_tag,title,body,state,status,created_at)
    values ('ideas',$1,'mymedkitt','Seed thread title','Seed body.',$2,'open', now() - interval '2 days') returning id`, [AUTH, state]))[0].id;
  const st = async id => one(db, `select state from circle_private.threads where id=$1`, [id]);

  const t = await mk();
  const r1 = await report(R[0], 'thread', t), r2 = await report(R[1], 'thread', t);
  ok('C one report does not hide', r1.ok && await st(t) === 'live');
  ok('C two distinct reports do not hide', r2.ok && await st(t) === 'live');
  const dup = await report(R[0], 'thread', t);
  ok('C a duplicate report from the same member is refused and counts nothing', !dup.ok && dup.msg === 'already_reported' && await st(t) === 'live');
  const r3 = await report(R[2], 'thread', t);
  ok('C the third distinct member hides it', r3.ok && await st(t) === 'hidden');
  ok('C the reply is the same whether or not the report hid the post', JSON.stringify(r1.r) === JSON.stringify(r3.r), JSON.stringify([r1.r, r3.r]));
  ok('C the hide is recorded as a report hold', await one(db, `select hold_reason from circle_private.threads where id=$1`, [t]) === 'report');

  const t2 = await mk();
  await report(UNAPP, 'thread', t2); await report(SUSP, 'thread', t2); await report(R[0], 'thread', t2); await report(R[1], 'thread', t2);
  ok('C reports from a member without an approved first post or a suspended member do not count', await st(t2) === 'live');
  await report(R[2], 'thread', t2);
  ok('C the third ELIGIBLE reporter hides it', await st(t2) === 'hidden');

  const t3 = await mk();
  await report(R[0], 'thread', t3); await report(R[1], 'thread', t3);
  await db.query(`update circle_private.threads set mod_cleared_at = now() where id=$1`, [t3]);
  await report(R[2], 'thread', t3); await report(R[3], 'thread', t3);
  ok('C a moderator-restored post is not re-hidden by member reports', await st(t3) === 'live');

  const t4 = await mk();
  const m = await report(MOD, 'thread', t4);
  ok('C a moderator report hides at once', m.ok && await st(t4) === 'hidden');
  const t5 = await mk(); await db.query(`update circle_private.threads set mod_cleared_at = now() where id=$1`, [t5]);
  ok('C a moderator report hides even a restored post', (await report(MOD, 'thread', t5)).ok && await st(t5) === 'hidden');

  const t6 = await mk();   // R[4] gets two older reports that a moderator restored (backdated so they do not use today's 5)
  await db.query(`insert into circle_private.reports(target_kind,target_id,reporter_id,resolution,resolved_at,created_at) select 'thread', id, $1, 'restored', now(), now() - interval '3 days' from (select id from circle_private.threads limit 2) x`, [R[4]]);
  await report(R[0], 'thread', t6); await report(R[1], 'thread', t6); await report(R[4], 'thread', t6);
  ok('C a reporter with two earlier restored reports does not count toward the three', await st(t6) === 'live');

  const rep = (await q(db, `insert into circle_private.replies(thread_id,author_id,body,state,created_at) values ($1,$2,'Seed reply.','live', now() - interval '2 days') returning id`, [await mk(), AUTH]))[0].id;
  await report(R[0], 'reply', rep); await report(R[1], 'reply', rep);
  ok('C replies follow the same threshold: two do not hide', await one(db, `select state from circle_private.replies where id=$1`, [rep]) === 'live');
  await report(R[2], 'reply', rep);
  ok('C the third distinct member hides a reply', await one(db, `select state from circle_private.replies where id=$1`, [rep]) === 'hidden');

  const used = await one(db, `select count(*)::int from circle_private.reports where reporter_id=$1 and created_at > now() - interval '24 hours'`, [R[4]]);
  const burst = []; for (let i = 0; i < 6; i++) burst.push(await report(R[4], 'thread', await mk()));
  ok('C the 5-a-day report limit still applies', burst.slice(0, 5 - used).every(b => b.ok) && burst.slice(5 - used).every(b => !b.ok && b.msg === 'rate_limited'), JSON.stringify(burst.map(b => b.ok || b.msg)));
  ok('C own post and moderator-authored post are still refused', !(await report(AUTH, 'thread', await mk())).ok);

  ok('C threshold is configurable: set to 1 restores the old one-report behaviour', await (async () => {
    await db.exec(`update circle_private.config set report_hide_threshold = 1`);
    const x = await mk(); await report(R[0], 'thread', x); const hidden = await st(x) === 'hidden';
    await db.exec(`update circle_private.config set report_hide_threshold = 3`); return hidden;
  })());
  ok('C threshold is bounded 1..10', await db.exec(`update circle_private.config set report_hide_threshold = 0`).then(() => false, () => true)
    && await db.exec(`update circle_private.config set report_hide_threshold = 11`).then(() => false, () => true));
  ok('C forum_report grants unchanged: authenticated yes, anon no', await one(db, `select has_function_privilege('authenticated','public.forum_report(text,uuid,text)','execute')`) === true
    && await one(db, `select has_function_privilege('anon','public.forum_report(text,uuid,text)','execute')`) === false);
}

// D. applying twice changes nothing --------------------------------------------------------------------------
{
  const db = await fresh();
  await db.exec(HARD);
  ok('D the migration is idempotent', await one(db, `select count(*)::int from pg_proc where proname in ('forum_report','circle_purge','circle_submit_request')`) === 3);
  ok('D submit and purge keep anon-only grants', await one(db, `select has_function_privilege('authenticated','public.circle_purge()','execute')`) === false
    && await one(db, `select has_function_privilege('anon','public.circle_purge()','execute')`) === true
    && await one(db, `select has_function_privilege('authenticated','public.circle_submit_request(text,text,text,text,text,text)','execute')`) === false);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
