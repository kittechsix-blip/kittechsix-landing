// Executes Circle Release 1 + 2 + 1b (no confirmation email) for real in PGlite and asserts the request flow.
//   node scripts/sql/test-circle-r1b-pglite.mjs <path-to-@electric-sql/pglite-package-dir>      (or env PGLITE_PATH)
// SKIP_R1B=1 leaves the 1b migration out, to watch the assertions go red against the old flow.
// Same limits as test-circle-r2-pglite.mjs: one connection, stubbed auth and roles, no PostgREST.
import {readFileSync} from 'node:fs';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {join, dirname} from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const pgDir = process.env.PGLITE_PATH || process.argv[2];
if (!pgDir) { console.error('usage: node test-circle-r1b-pglite.mjs <pglite package dir>'); process.exit(2); }
const imp = p => import(pathToFileURL(join(pgDir, 'dist', p)).href);
const {PGlite} = await imp('index.js');
const {citext} = await imp('contrib/citext.js');
const {pgcrypto} = await imp('contrib/pgcrypto.js');
const sql = f => readFileSync(join(here, f), 'utf8');
const R1 = sql('2026-12-07-circle-r1-requests-auth.sql'), R2 = sql('2026-12-08-circle-r2-forum.sql');
const R1B = process.env.SKIP_R1B ? 'select 1;' : sql('2026-12-08-circle-r1b-no-confirm.sql');
const ROLLBACK = sql('2026-12-08-circle-r1b-no-confirm-rollback.sql');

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
  await db.exec(BOOT); await db.exec(R1); await db.exec(R2);
  await db.exec(`insert into circle_private.config(secret_hash) values (sha256(convert_to('${KEY}','UTF8')));
    select set_config('request.headers', '{"x-circle-key":"${KEY}"}', false);`);
  return db;
}
const q = async (db, text, params = []) => (await db.query(text, params)).rows;
const one = async (db, text, params = []) => Object.values((await q(db, text, params))[0])[0];
const submit = (db, email, name = 'Test Person', reason = 'Because.') =>
  one(db, `select public.circle_submit_request($1,$2,'Nurse','Test Hospital',$3,'iphash-0000000000000000')`, [email, name, reason]);
const mailCount = (db, kind, state) => one(db, `select count(*)::int from circle_private.mail where kind=$1 and ($2::text is null or state=$2)`, [kind, state ?? null]);
const stateOf = (db, email) => one(db, `select state from circle_private.requests where email=$1`, [email]);

// A. new request goes straight to review ------------------------------------------------------------------
{
  const db = await fresh(); await db.exec(R1B);
  ok('A new request answers new', await submit(db, 'New@Example.invalid') === 'new');
  ok('A request is pending at once', await stateOf(db, 'new@example.invalid') === 'pending');
  ok('A entered-review time is set', await one(db, `select confirmed_at is not null from circle_private.requests where email='new@example.invalid'`) === true);
  ok('A exactly one owner mail queued', await mailCount(db, 'owner_request', 'pending') === 1);
  ok('A no confirm mail at all', await mailCount(db, 'confirm') === 0);
  ok('A no mail addressed to the requester', await one(db, `select count(*)::int from circle_private.mail where recipient <> 'owner'`) === 0);
  ok('A repeat answers duplicate', await submit(db, 'new@example.invalid') === 'duplicate');
  ok('A repeat queues nothing', await one(db, `select count(*)::int from circle_private.mail`) === 1);
  const job = (await q(db, `select * from public.circle_claim_mail(1,'owner_request')`))[0];
  ok('A owner mail claim carries a decide token and the request', Boolean(job?.token) && job.detail.email === 'new@example.invalid' && job.detail.display_name === 'Test Person');
  ok('A before approval the address cannot sign in', (await one(db, `select public.circle_before_user_created('{"user":{"email":"new@example.invalid"}}'::jsonb)`)).error?.http_code === 403);
  const d = await one(db, `select public.circle_decision($1,'approve')`, [job.token]);
  ok('A approve link works', d.status === 'ok' && d.state === 'approved', JSON.stringify(d));
  ok('A approval queues one invite to the requester', await one(db, `select count(*)::int from circle_private.mail where kind='invite' and recipient='new@example.invalid' and state='pending'`) === 1);
  ok('A approved address may sign in', JSON.stringify(await one(db, `select public.circle_before_user_created('{"user":{"email":"NEW@example.invalid"}}'::jsonb)`)) === '{}');
  ok('A another address still may not', (await one(db, `select public.circle_before_user_created('{"user":{"email":"other@example.invalid"}}'::jsonb)`)).error?.http_code === 403);
  ok('A anon may call submit; authenticated may not', await one(db, `select has_function_privilege('anon','public.circle_submit_request(text,text,text,text,text,text)','execute')`) === true
    && await one(db, `select has_function_privilege('authenticated','public.circle_submit_request(text,text,text,text,text,text)','execute')`) === false);
  ok('A wrong key is refused', await db.exec(`select set_config('request.headers', '{"x-circle-key":"${'x'.repeat(48)}"}', false)`).then(() => submit(db, 'nokey@example.invalid')).then(() => false, () => true));
}

// B. requests stuck on the confirm step when 1b is applied ------------------------------------------------------
{
  const db = await fresh();
  await submit(db, 'claimed@example.invalid'); await submit(db, 'unclaimed@example.invalid');
  const before = await stateOf(db, 'claimed@example.invalid');
  const conf = (await q(db, `select * from public.circle_claim_mail(1,'confirm')`))[0];   // the confirm mail that was sent
  await db.exec(R1B);
  if (process.env.SKIP_R1B) ok('B (old flow) request is unconfirmed', before === 'unconfirmed');
  ok('B both stuck requests are in review', await stateOf(db, 'claimed@example.invalid') === 'pending' && await stateOf(db, 'unclaimed@example.invalid') === 'pending');
  ok('B one owner mail each', await mailCount(db, 'owner_request', 'pending') === 2);
  ok('B unsent confirm mail is cancelled', await mailCount(db, 'confirm', 'pending') === 0 && await mailCount(db, 'confirm', 'cancelled') === 1);
  ok('B old confirm link answers already confirmed', await one(db, `select public.circle_confirm($1)`, [conf.token]) === 'already_confirmed');
  ok('B old link adds no second owner mail', await mailCount(db, 'owner_request') === 2);
  await db.exec(R1B);
  ok('B applying twice changes nothing', await mailCount(db, 'owner_request') === 2 && await one(db, `select count(*)::int from circle_private.requests`) === 2);
}

// C. declined, leftover unconfirmed row, rate limit ------------------------------------------------------------
{
  const db = await fresh(); await db.exec(R1B);
  await db.exec(`insert into circle_private.requests(email,display_name,role_label,state,decided_at) values
    ('recent@example.invalid','D','Other','declined',now()-interval '10 days'), ('old@example.invalid','D','Other','declined',now()-interval '91 days');
    insert into circle_private.requests(email,display_name,role_label,reason,state) values ('left@example.invalid','Old Name','Other','old','unconfirmed');`);
  ok('C declined within 90 days answers cooldown and queues nothing', await submit(db, 'recent@example.invalid') === 'cooldown' && await stateOf(db, 'recent@example.invalid') === 'declined' && await mailCount(db, 'owner_request') === 0);
  ok('C declined over 90 days ago is a fresh request in review', await submit(db, 'old@example.invalid') === 'new' && await stateOf(db, 'old@example.invalid') === 'pending'
    && await one(db, `select decided_at is null from circle_private.requests where email='old@example.invalid'`) === true);
  ok('C leftover unconfirmed row takes the new answers and goes to review', await submit(db, 'left@example.invalid', 'New Name', 'new reason') === 'new'
    && await stateOf(db, 'left@example.invalid') === 'pending' && await one(db, `select display_name || '/' || reason from circle_private.requests where email='left@example.invalid'`) === 'New Name/new reason');
  ok('C two owner mails so far', await mailCount(db, 'owner_request', 'pending') === 2);
  await db.exec(`insert into circle_private.requests(id,email,display_name,role_label,state,decided_at) values ('00000000-0000-4000-8000-000000000001','again@example.invalid','D','Other','declined',now()-interval '91 days')`);
  const stale = await one(db, `select circle_private.mint_token('00000000-0000-4000-8000-000000000001','decide',interval '14 days')`);
  await submit(db, 'again@example.invalid');
  ok('C a link from the earlier, declined request cannot decide the new one', (await one(db, `select public.circle_decision($1,'approve')`, [stale])).status === 'not_found' && await stateOf(db, 'again@example.invalid') === 'pending');
}
{
  const db = await fresh(); await db.exec(R1B);
  const answers = []; for (let i = 0; i < 21; i++) answers.push(await submit(db, `burst${i}@example.invalid`));
  ok('C twenty submissions an hour from one network pass and the 21st is limited', answers.slice(0, 20).every(a => a === 'new') && answers[20] === 'ip_limited', answers.join(','));
  ok('C the limited one stores nothing', await one(db, `select count(*)::int from circle_private.requests`) === 20);
  ok('C bad fields are refused', await submit(db, 'not-an-address').then(() => false, () => true));
}

// D. rollback restores the confirm step -------------------------------------------------------------------------
{
  const db = await fresh(); await db.exec(R1B); await db.exec(ROLLBACK);
  ok('D after rollback a new request is unconfirmed with a confirm mail', await submit(db, 'rb@example.invalid') === 'new' && await stateOf(db, 'rb@example.invalid') === 'unconfirmed' && await mailCount(db, 'confirm', 'pending') === 1);
  ok('D rollback keeps the grants', await one(db, `select has_function_privilege('anon','public.circle_submit_request(text,text,text,text,text,text)','execute')`) === true
    && await one(db, `select has_function_privilege('authenticated','public.circle_submit_request(text,text,text,text,text,text)','execute')`) === false);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
