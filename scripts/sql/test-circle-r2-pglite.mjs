// Executes Circle Release 1 + Release 2 SQL for real in PGlite (Postgres in WASM) and asserts the forum's contracts.
//   node scripts/sql/test-circle-r2-pglite.mjs <path-to-@electric-sql/pglite-package-dir>      (or env PGLITE_PATH)
// The repo gains no dependency: install PGlite anywhere (npm i @electric-sql/pglite) and pass the package directory.
// Env R2_SQL overrides the R2 migration file (used to break the SQL on purpose and watch assertions go red).
// One line per assertion; exit code 1 on any failure.
//
// What this is NOT: a single superuser-capable connection, no concurrency, no real Supabase Auth or PostgREST. It stubs auth.users, auth.uid(),
// the four roles, and Supabase's default privileges. Grants are proven for real only by scripts/sql/test-circle-r2.mjs on a scratch project.
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {join, dirname} from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const pgDir = process.env.PGLITE_PATH || process.argv[2];
if (!pgDir) { console.error('usage: node test-circle-r2-pglite.mjs <pglite package dir>'); process.exit(2); }
const imp = p => import(pathToFileURL(join(pgDir, 'dist', p)).href);
const {PGlite} = await imp('index.js');
const {citext} = await imp('contrib/citext.js');
const {pgcrypto} = await imp('contrib/pgcrypto.js');
const R1_FILE = join(here, '2026-12-07-circle-r1-requests-auth.sql');
const R2_FILE = process.env.R2_SQL || join(here, '2026-12-08-circle-r2-forum.sql');
const RB_FILE = process.env.R2_ROLLBACK_SQL || join(here, '2026-12-08-circle-r2-forum-rollback.sql');
const fixture = JSON.parse(readFileSync(join(here, '..', '..', 'tests', 'fixtures', 'identifier-screen.json'), 'utf8'));

let passed = 0, failed = 0;
function ok(name, cond, detail = '') {
  if (cond) { passed++; console.log(`ok - ${name}`); } else { failed++; console.log(`FAIL - ${name}${detail ? ': ' + detail : ''}`); }
}
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const sh = v => JSON.stringify(v);

// Supabase's bootstrap, as far as this test needs it (amendment A2: default privileges BEFORE R1 and R2).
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
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema circle_private grant all on functions to anon, authenticated, service_role;
alter default privileges in schema circle_private grant all on tables to anon, authenticated, service_role;
alter default privileges in schema circle_private grant all on sequences to anon, authenticated, service_role;
`;

async function fresh({r2 = true, r1 = true} = {}) {
  const db = new PGlite({extensions: {citext, pgcrypto}});
  await db.exec(BOOT);
  if (r1) await db.exec(readFileSync(R1_FILE, 'utf8'));
  if (r1 && r2) await db.exec(readFileSync(R2_FILE, 'utf8'));
  return db;
}

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MOD = U(1), A = U(2), B = U(3), C = U(4), D = U(5), E = U(6), T = U(7), NM = U(8), SUS = U(9), F = U(10);
const anon = {role: 'anon', uid: null};
const user = uid => ({role: 'authenticated', uid});

const db = await fresh();
const sql = async (text, params) => (await db.query(text, params)).rows;
async function withWho(who, f) {
  await db.query(`select set_config('request.jwt.claims', $1, false), set_config('request.jwt.claim.sub', $2, false)`,
    [who.uid ? JSON.stringify({sub: who.uid, role: who.role}) : '', who.uid || '']);
  await db.exec(`set role ${who.role}`);
  try { return await f(); } finally { await db.exec('reset role'); await db.exec(`select set_config('request.jwt.claims','',false), set_config('request.jwt.claim.sub','',false)`); }
}
async function rpc(who, fn, ...args) {
  return withWho(who, async () => (await db.query(`select public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as r`, args)).rows[0].r);
}
async function tryRpc(who, fn, ...args) {
  try { return {ok: true, r: await rpc(who, fn, ...args)}; } catch (e) { return {ok: false, code: e.code, msg: e.message, detail: e.detail}; }
}
async function tryAs(who, text, params) {
  try { return {ok: true, rows: await withWho(who, async () => (await db.query(text, params)).rows)}; } catch (e) { return {ok: false, code: e.code, msg: e.message}; }
}
function raises(name, res, code, msg) {
  ok(name, !res.ok && (code === undefined || res.code === code) && (msg === undefined || res.msg === msg), res.ok ? 'did not raise' : `code=${res.code} msg=${res.msg}`);
}
const age = async uid => { await sql(`update circle_private.threads set created_at = created_at - interval '1 minute' where author_id = $1`, [uid]);
                           await sql(`update circle_private.replies set created_at = created_at - interval '1 minute' where author_id = $1`, [uid]); };
async function postThread(who, o = {}, noAge = false) {
  if (!noAge && who.uid) await age(who.uid);
  const v = {board: 'ideas', kind: 'discussion', tag: 'mymedkitt', consult: null, source: null, title: 'A fine title', body: 'A fine body.', ...o};
  return tryRpc(who, 'forum_post_thread', v.board, v.kind, v.tag, v.consult, v.source, v.title, v.body);
}
async function postReply(who, threadId, body = 'A fine reply.', noAge = false) {
  if (!noAge && who.uid) await age(who.uid);
  return tryRpc(who, 'forum_post_reply', threadId, body);
}
const count = async (t, where = 'true') => Number((await sql(`select count(*)::int n from circle_private.${t} where ${where}`))[0].n);
const gate = async (open, testers = []) => sql(`update circle_private.config set forum_open = $1, forum_testers = $2::uuid[]`, [open, `{${testers.join(',')}}`]);

// Fixtures written as the superuser (synthetic).
async function seed() {
  await sql(`insert into circle_private.config(secret_hash) values (sha256(convert_to(repeat('a',64),'UTF8')))`);
  const roles = ['Physician', 'Nurse', 'Pharmacist', 'Student', 'Educator', 'Other', 'Physician', 'Other', 'Nurse', 'Student'];
  for (let i = 1; i <= 10; i++) {
    await sql(`insert into auth.users(id,aud,role,email,email_confirmed_at) values ($1,'authenticated','authenticated',$2,now())`, [U(i), `u${i}@example.invalid`]);
    if (i === 8) continue; // NM: signed in, never approved, no member row
    await sql(`insert into public.members(user_id,display_name,role_label,first_post_approved) values ($1,$2,$3,$4)`,
      [U(i), `Member ${i}`, roles[i - 1], ![1, 2].includes(i)]);
  }
  await sql(`insert into public.moderators(user_id) values ($1)`, [MOD]);
}
async function mkThread(o = {}) {
  const v = {state: 'live', author: B, board: 'ideas', ...o};
  const removed = v.state === 'removed';
  const hold = v.state === 'pending' ? 'screen' : v.state === 'hidden' ? 'report' : null;
  const status = ['ideas', 'content-requests'].includes(v.board) ? 'open' : null;
  return (await sql(`insert into circle_private.threads(board_slug,author_id,app_tag,title,body,state,hold_reason,status,created_at)
    values ($1,$2,'mymedkitt',$3,$4,$5,$6,$7,coalesce($8::timestamptz, now() - interval '2 days')) returning id`,
    [v.board, v.author, removed ? null : (v.title || 'Seed thread title'), removed ? null : 'Seed body.', v.state, hold, status, v.at || null]))[0].id;
}
async function mkReply(threadId, o = {}) {
  const v = {state: 'live', author: C, ...o};
  const hold = v.state === 'pending' ? 'screen' : v.state === 'hidden' ? 'report' : null;
  return (await sql(`insert into circle_private.replies(thread_id,author_id,body,state,hold_reason,created_at) values ($1,$2,$3,$4,$5,coalesce($6::timestamptz, now() - interval '2 days')) returning id`,
    [threadId, v.author, v.state === 'removed' ? null : 'Seed reply.', v.state, hold, v.at || null]))[0].id;
}
const rowState = async (kind, id) => (await sql(`select state from circle_private.${kind === 'thread' ? 'threads' : 'replies'} where id = $1`, [id]))[0]?.state;
const CLOSED = {open: false, items: [], next: null};
const EMPTY_OPEN = {open: true, items: [], next: null};
const LEAK = /user_id|author_id|email|hold_reason|reporter/i;
function leakKeys(v, path = '', out = []) {
  if (Array.isArray(v)) v.forEach((x, i) => leakKeys(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (LEAK.test(k)) out.push(`${path}.${k}`); leakKeys(x, `${path}.${k}`, out); }
  return out;
}

await seed();
console.log('# bootstrap: roles, auth stubs, default privileges, R1, R2 applied');
ok('R2 objects exist after R1 then R2', (await sql(`select count(*)::int n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname like 'forum\\_%'`))[0].n === 14);
ok('four boards seeded', same((await sql(`select slug from circle_private.boards order by position`)).map(r => r.slug), ['cases-and-medicine', 'using-the-apps', 'ideas', 'content-requests']));

// ---------------------------------------------------------------- screen fixture (amendment A10)
console.log('# screen fixture through the SQL screen');
for (const c of fixture.should_flag) {
  const got = (await sql(`select circle_private.screen_text($1) as f`, [c.text]))[0].f;
  ok(`sql screen flags ${sh(c.text)} as ${sh(c.flags)}`, same(got, c.flags), `got ${sh(got)}`);
}
for (const c of [...fixture.should_pass, ...fixture.known_misses]) {
  const got = (await sql(`select circle_private.screen_text($1) as f`, [c.text]))[0].f;
  ok(`sql screen passes ${sh(c.text)}`, same(got, []), `got ${sh(got)}`);
}
ok('screen_text(null) is empty', same((await sql(`select circle_private.screen_text(null) as f`))[0].f, []));
ok('screen_many unions fields in fixed order', same((await sql(`select circle_private.screen_many(array['Mr Example', null, 'DOB unknown', '', 'March 14, 2019']) as f`))[0].f, ['date', 'label', 'name']));

// ---------------------------------------------------------------- 1. closed gate with rows in every table
console.log('# closed gate');
await gate(false);
const seedThread = await mkThread({board: 'ideas', author: B, title: 'Seed idea thread'});
const seedCase = await mkThread({board: 'cases-and-medicine', author: C, title: 'Seed case thread'});
const seedPending = await mkThread({state: 'pending', author: D, title: 'Seed pending thread'});
const seedReply = await mkReply(seedThread, {author: C});
await sql(`insert into circle_private.votes(thread_id,user_id) values ($1,$2)`, [seedThread, C]);
await sql(`insert into circle_private.reports(target_kind,target_id,reporter_id,reason) values ('thread',$1,$2,'seed reason')`, [seedCase, D]);
await sql(`insert into circle_private.mod_log(moderator_id,action,target_kind,target_id) values ($1,'approve','thread',$2)`, [MOD, seedThread]);
for (const t of ['boards', 'threads', 'replies', 'votes', 'reports', 'mod_log']) ok(`closed-gate fixture has rows in ${t}`, (await count(t)) > 0);

for (const [label, who] of [['anon', anon], ['approved non-tester member', user(B)], ['signed-in non-member', user(NM)]]) {
  const st = await rpc(who, 'forum_state');
  ok(`closed: forum_state for ${label} is {open:false,can_post:false,is_moderator:false}`, same(st, {open: false, can_post: false, is_moderator: false}), sh(st));
  ok(`closed: forum_boards for ${label}`, same(await rpc(who, 'forum_boards'), CLOSED));
  ok(`closed: forum_threads for ${label}`, same(await rpc(who, 'forum_threads', null, null, null, 20, null, null), CLOSED));
  ok(`closed: forum_thread (existing id) for ${label}`, same(await rpc(who, 'forum_thread', seedThread, null, null, 50), CLOSED));
  ok(`closed: forum_thread (random id) for ${label} is identical`, same(await rpc(who, 'forum_thread', U(999), null, null, 50), CLOSED));
  ok(`closed: forum_waiting for ${label}`, same(await rpc(who, 'forum_waiting', 20, null, null), CLOSED));
}
const writes = [
  ['forum_post_thread', id => ['ideas', 'discussion', 'mymedkitt', null, null, 'A fine title', 'A fine body.']],
  ['forum_post_reply', id => [id, 'A fine reply.']],
  ['forum_vote', id => [id, true]],
  ['forum_report', id => ['thread', id, 'because']],
  ['forum_delete_own', id => ['thread', id]],
];
for (const [fn, mk] of writes) {
  const real = await tryRpc(user(B), fn, ...mk(seedThread)), ghost = await tryRpc(user(B), fn, ...mk(U(998)));
  raises(`closed: ${fn} by approved non-tester member raises forum_closed`, real, '42501', 'forum_closed');
  ok(`closed: ${fn} error text identical for an existing and a missing target`, !real.ok && !ghost.ok && real.msg === ghost.msg && real.code === ghost.code, `${real.msg} / ${ghost.msg}`);
  raises(`closed: ${fn} by anon is refused (no execute grant)`, await tryRpc(anon, fn, ...mk(seedThread)), '42501');
}
raises('closed: forum_mod_queue by member raises unauthorized', await tryRpc(user(B), 'forum_mod_queue', 50, null, null), '42501', 'unauthorized');
raises('closed: forum_mod_decide by member raises unauthorized', await tryRpc(user(B), 'forum_mod_decide', 'thread', seedPending, 'approve'), '42501', 'unauthorized');
raises('closed: forum_mod_set_status by member raises', await tryRpc(user(B), 'forum_mod_set_status', seedThread, 'planned'), '42501', 'unauthorized');
raises('closed: forum_mod_set_review by member raises', await tryRpc(user(B), 'forum_mod_set_review', seedThread, 'received'), '42501', 'unauthorized');
ok('closed: writes left no new rows', (await count('threads')) === 3 && (await count('replies')) === 1 && (await count('votes')) === 1 && (await count('reports')) === 1);
const modRead = await rpc(user(MOD), 'forum_threads', null, null, null, 20, null, null);
ok('closed: a moderator reads the live threads', modRead.open === true && modRead.items.length === 2, sh(modRead).slice(0, 200));
ok('closed: forum_state for a moderator', same(await rpc(user(MOD), 'forum_state'), {open: true, can_post: true, is_moderator: true}));
ok('closed: moderator forum_boards shows real counts', (await rpc(user(MOD), 'forum_boards')).items.find(b => b.slug === 'ideas').thread_count === 1);
await gate(false, [T]);
ok('closed: a listed tester passes the gate', same(await rpc(user(T), 'forum_state'), {open: true, can_post: true, is_moderator: false}));
ok('closed: a tester reads the threads', (await rpc(user(T), 'forum_threads', null, null, null, 20, null, null)).items.length === 2);
const tp = await postThread(user(T), {title: 'Tester thread title'});
ok('closed: a tester can post', tp.ok && tp.r.state === 'live', sh(tp));
await sql(`delete from circle_private.threads where id = $1`, [tp.r.id]);
ok('closed: a non-listed member still cannot', same(await rpc(user(B), 'forum_state'), {open: false, can_post: false, is_moderator: false}));
await gate(false);
ok('closed: no config row leaves moderators admitted', await (async () => {
  const saved = await sql(`select secret_hash from circle_private.config`); await sql(`delete from circle_private.config`);
  const r = await rpc(user(MOD), 'forum_state'), r2 = await rpc(user(B), 'forum_state');
  await sql(`insert into circle_private.config(secret_hash) values ($1)`, [saved[0].secret_hash]);
  return r.open === true && r2.open === false;
})());

// ---------------------------------------------------------------- 2. direct table access
console.log('# direct table access');
const NEW_TABLES = ['boards', 'threads', 'replies', 'votes', 'reports', 'mod_log'];
for (const [label, who] of [['anon', anon], ['authenticated', user(B)]]) {
  for (const t of NEW_TABLES) {
    for (const [verb, q] of [['select', `select 1 from circle_private.${t}`], ['insert', `insert into circle_private.${t} default values`],
                              ['update', `update circle_private.${t} set position = position`], ['delete', `delete from circle_private.${t}`]]) {
      const r = await tryAs(who, q);
      ok(`${label} ${verb} on circle_private.${t} fails`, !r.ok && r.code === '42501', r.ok ? 'succeeded' : `${r.code} ${r.msg}`);
    }
  }
  const pp = await tryAs(who, `select * from public.public_profiles`);
  ok(`${label} select on public.public_profiles fails (A1)`, !pp.ok && pp.code === '42501', pp.ok ? 'succeeded' : pp.msg);
  const cfg = await tryAs(who, `select forum_open from circle_private.config`);
  ok(`${label} cannot read the gate column directly`, !cfg.ok && cfg.code === '42501');
}
const anonMembers = await tryAs(anon, `select 1 from public.members`);
ok('anon select on public.members fails (R1 behaviour unchanged)', !anonMembers.ok && anonMembers.code === '42501');
const ownMember = await tryAs(user(B), `select count(*)::int n from public.members`);
ok('authenticated still reads only its own members row (R1 behaviour unchanged)', ownMember.ok && ownMember.rows[0].n === 1);

// ---------------------------------------------------------------- 3. grant allowlist (A2)
console.log('# grant allowlist over pg_proc and pg_class');
const FN = {
  anon: ['public.circle_submit_request(text,text,text,text,text,text)', 'public.circle_confirm(text)', 'public.circle_confirm_preview(text)', 'public.circle_decision(text,text)',
    'public.circle_claim_mail(integer,text)', 'public.circle_finish_mail(uuid,uuid,text,text)', 'public.circle_status()', 'public.circle_queue_maintenance()', 'public.circle_purge()',
    'public.forum_state()', 'public.forum_boards()', 'public.forum_threads(text,timestamp with time zone,uuid,integer,text,text)',
    'public.forum_thread(uuid,timestamp with time zone,uuid,integer)', 'public.forum_waiting(integer,timestamp with time zone,uuid)'],
  authenticated: ['public.is_member()', 'public.is_moderator()', 'public.circle_me()', 'public.circle_update_profile(text,text)', 'public.circle_mod_requests()',
    'public.circle_mod_decide_request(uuid,text)', 'public.forum_state()', 'public.forum_boards()', 'public.forum_threads(text,timestamp with time zone,uuid,integer,text,text)',
    'public.forum_thread(uuid,timestamp with time zone,uuid,integer)', 'public.forum_waiting(integer,timestamp with time zone,uuid)',
    'public.forum_post_thread(text,text,text,text,text,text,text)', 'public.forum_post_reply(uuid,text)', 'public.forum_vote(uuid,boolean)', 'public.forum_report(text,uuid,text)',
    'public.forum_delete_own(text,uuid)', 'public.forum_mod_queue(integer,timestamp with time zone,uuid)', 'public.forum_mod_decide(text,uuid,text)',
    'public.forum_mod_set_status(uuid,text)', 'public.forum_mod_set_review(uuid,text)'],
  supabase_auth_admin: ['public.circle_before_user_created(jsonb)'],
};
// every function that exists must be named in one of these lists or in NONE (no grant to anyone); an unlisted function fails the test
const NONE = ['circle_private.authorize()', 'circle_private.valid_role(text)', 'circle_private.mint_token(uuid,text,interval)', 'circle_private.apply_decision(uuid,text)',
  'circle_private.mod_log_guard()', 'circle_private.screen_norm(text)', 'circle_private.screen_text(text)', 'circle_private.screen_many(text[])', 'circle_private.screen_plain(text[])',
  'circle_private.forum_admitted()', 'circle_private.forum_member()', 'circle_private.forum_require_mod()', 'circle_private.forum_burst_check(uuid)', 'circle_private.forum_author(uuid)',
  'circle_private.forum_thread_item(uuid,uuid)', 'circle_private.forum_remove(text,uuid)'];
async function grantAudit(label, db0, {expectR2 = true} = {}) {
  const q = async t => (await db0.query(t)).rows;
  await db0.exec('set search_path = pg_catalog');
  const fns = (await q(`select p.oid::regprocedure::text sig,
      has_function_privilege('anon', p.oid, 'EXECUTE') a, has_function_privilege('authenticated', p.oid, 'EXECUTE') u, has_function_privilege('supabase_auth_admin', p.oid, 'EXECUTE') s,
      has_function_privilege('service_role', p.oid, 'EXECUTE') sr
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'circle_private') and p.prokind = 'f' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`));
  const known = new Set([...FN.anon, ...FN.authenticated, ...FN.supabase_auth_admin, ...NONE]);
  const r2only = s => /forum|screen_|mod_log_guard/.test(s);
  const unlisted = fns.filter(f => !known.has(f.sig)).map(f => f.sig);
  ok(`${label}: every function in public and circle_private is listed in the allowlist`, unlisted.length === 0, `unlisted: ${unlisted.join(', ')}`);
  const exists = new Set(fns.map(f => f.sig));
  const missing = [...known].filter(s => !exists.has(s) && (expectR2 || !r2only(s)));
  ok(`${label}: every allowlisted function exists`, missing.length === 0, `missing: ${missing.join(', ')}`);
  const wrong = [];
  for (const f of fns) {
    if (!known.has(f.sig)) continue;
    const wantA = FN.anon.includes(f.sig), wantU = FN.authenticated.includes(f.sig), wantS = FN.supabase_auth_admin.includes(f.sig);
    if (f.a !== wantA) wrong.push(`${f.sig} anon=${f.a}`);
    if (f.u !== wantU) wrong.push(`${f.sig} authenticated=${f.u}`);
    if (f.s !== wantS) wrong.push(`${f.sig} supabase_auth_admin=${f.s}`);
  }
  ok(`${label}: anon, authenticated, supabase_auth_admin and service_role EXECUTE equals the allowlist exactly (service_role is not asserted: it is trusted and bypasses RLS, as in R1)`, wrong.length === 0, wrong.join('; '));
  await db0.exec('reset search_path');
  const rels = await q(`select c.oid::regclass::text rel, c.relkind k,
      has_any_column_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES') a_col, has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') a,
      has_table_privilege('authenticated', c.oid, 'SELECT') u_sel, has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') u_other
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'circle_private') and c.relkind in ('r', 'v', 'm', 'p', 'f')`);
  const allowedSel = r => r.rel === 'members' || (!expectR2 && r.rel === 'public_profiles'); // R1 itself grants select on the view
  const bad = rels.filter(r => (r.a && !(allowedSel(r) && r.rel === 'public_profiles')) || r.u_other || (r.u_sel && !allowedSel(r))).map(r => r.rel);
  ok(`${label}: no table or view in public or circle_private is reachable by anon or authenticated except authenticated SELECT on public.members (and, only in the R1 state, select on public_profiles)`, bad.length === 0, bad.join(', '));
  const seqs = await q(`select c.oid::regclass::text rel from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','circle_private') and c.relkind='S'
     and (has_sequence_privilege('anon', c.oid, 'USAGE,SELECT,UPDATE') or has_sequence_privilege('authenticated', c.oid, 'USAGE,SELECT,UPDATE'))`);
  ok(`${label}: no sequence is reachable by anon or authenticated`, seqs.length === 0, seqs.map(s => s.rel).join(','));
  const sch = (await q(`select has_schema_privilege('anon','circle_private','USAGE') a, has_schema_privilege('authenticated','circle_private','USAGE') u`))[0];
  ok(`${label}: circle_private schema is not usable by anon or authenticated`, !sch.a && !sch.u);
  if (expectR2) {
    const tabs = await q(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='circle_private' and c.relkind='r' and c.relname = any($1::text[])`.replace('$1', `array[${NEW_TABLES.map(t => `'${t}'`).join(',')}]`));
    ok(`${label}: all six new tables exist with RLS on and no policies`, tabs.length === 6 && (await q(`select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='circle_private' and c.relname in (${NEW_TABLES.map(t => `'${t}'`).join(',')}) and c.relrowsecurity`))[0].n === 6
      && (await q(`select count(*)::int n from pg_policies where schemaname='circle_private'`))[0].n === 0);
  }
}
await grantAudit('after R1+R2', db);

// ---------------------------------------------------------------- 4. holds, screen, first post
console.log('# first post, screen, moderator skip');
await gate(true);
ok('open: forum_state for a member', same(await rpc(user(B), 'forum_state'), {open: true, can_post: true, is_moderator: false}));
ok('open: forum_state for anon can read, cannot post', same(await rpc(anon, 'forum_state'), {open: true, can_post: false, is_moderator: false}));
ok('open: forum_state for a signed-in non-member cannot post', same(await rpc(user(NM), 'forum_state'), {open: true, can_post: false, is_moderator: false}));
raises('open: a signed-in non-member cannot write', await postThread(user(NM)), '42501', 'not_a_member');
raises('open: anon cannot write', await postThread(anon), '42501');
const first = await postThread(user(A), {title: 'First idea from a new member'});
ok('first post is held pending/first_post with a plain message', first.ok && first.r.state === 'pending' && /waits for the owner/.test(first.r.hold_reason_plain), sh(first));
ok('held row stores hold_reason first_post', (await sql(`select hold_reason from circle_private.threads where id=$1`, [first.r.id]))[0].hold_reason === 'first_post');
const aSees = await rpc(user(A), 'forum_threads', 'ideas', null, null, 20, null, null);
ok('the author sees their own pending thread marked held', aSees.items.some(i => i.id === first.r.id && i.held === 'awaiting_first_post_review' && i.mine === true));
ok('anon does not see the pending thread', !(await rpc(anon, 'forum_threads', 'ideas', null, null, 20, null, null)).items.some(i => i.id === first.r.id));
ok('another member does not see it', !(await rpc(user(B), 'forum_threads', 'ideas', null, null, 20, null, null)).items.some(i => i.id === first.r.id));
ok('forum_thread: author sees own pending, anyone else gets the empty result',
  (await rpc(user(A), 'forum_thread', first.r.id, null, null, 50)).items.length === 1 && same(await rpc(user(B), 'forum_thread', first.r.id, null, null, 50), EMPTY_OPEN) && same(await rpc(anon, 'forum_thread', first.r.id, null, null, 50), EMPTY_OPEN));
const q1 = await rpc(user(MOD), 'forum_mod_queue', 50, null, null);
const qi = q1.items.find(i => i.id === first.r.id);
ok('queue shows the first post with held_because first_post and author_is_new', qi && qi.held_because === 'first_post' && qi.author_is_new === true && qi.kind === 'thread');
const secondHeld = await postThread(user(A), {title: 'Second idea while first waits'});
ok('a second post while the first still waits is also held first_post', secondHeld.ok && secondHeld.r.state === 'pending');
const ap = await tryRpc(user(MOD), 'forum_mod_decide', 'thread', first.r.id, 'approve');
ok('approving the first post makes it live', ap.ok && ap.r.state === 'live' && (await rowState('thread', first.r.id)) === 'live');
ok('approving a first_post-held post flips members.first_post_approved', (await sql(`select first_post_approved from public.members where user_id=$1`, [A]))[0].first_post_approved === true);
const afterApprove = await postThread(user(A), {title: 'Third idea after approval'});
ok('later posts go live', afterApprove.ok && afterApprove.r.state === 'live' && afterApprove.r.hold_reason_plain === null);
const modPost = await postThread(user(MOD), {title: 'Moderator thread, first post flag false'});
ok('moderator post skips the first-post hold', modPost.ok && modPost.r.state === 'live');
const modFlag = await postThread(user(MOD), {title: 'Moderator thread with an id', body: 'MRN 1234567 was written down.'});
ok('moderator post still goes through the screen', modFlag.ok && modFlag.r.state === 'pending' && (await sql(`select hold_reason from circle_private.threads where id=$1`, [modFlag.r.id]))[0].hold_reason === 'screen');
ok('moderator first_post_approved flag is untouched by skipping', (await sql(`select first_post_approved from public.members where user_id=$1`, [MOD]))[0].first_post_approved === false);
const approveScreenAuthor = await tryRpc(user(MOD), 'forum_mod_decide', 'thread', modFlag.r.id, 'approve');
ok('approving a screen-held post does not touch first_post_approved', approveScreenAuthor.ok && (await sql(`select first_post_approved from public.members where user_id=$1`, [MOD]))[0].first_post_approved === false);

// a live thread to hold reply screens against
const host = await mkThread({board: 'using-the-apps', author: B, title: 'Host thread for replies'});
const classes = [['date', 'Seen on March 14, 2019 here'], ['age', 'a 92yo F came in'], ['number', 'ID 1234567 noted'], ['phone', 'call (512) 555-0142'], ['email', 'mail me@example.invalid'],
  ['handle', 'ping @someone_example'], ['label', 'DOB unknown'], ['name', 'Mr Example said so'], ['links', 'http://a.invalid http://b.invalid http://c.invalid']];
for (const [kind, text] of classes) {
  const r = await postReply(user(C), host, text);
  const row = r.ok ? (await sql(`select state, hold_reason from circle_private.replies where id=$1`, [r.r.id]))[0] : null;
  ok(`screen holds a reply containing a ${kind}`, r.ok && r.r.state === 'pending' && row.hold_reason === 'screen' && r.r.hold_reason_plain.includes('held for a moderator'), sh(r));
}
const plain = await postReply(user(C), host, 'Call 512-555-0142 or write to me@example.invalid');
ok('the held message names each kind in plain words', plain.ok && /a phone number, an email address/.test(plain.r.hold_reason_plain) && /must not identify a patient/.test(plain.r.hold_reason_plain), sh(plain));
const titleFlag = await postThread(user(D), {board: 'using-the-apps', title: 'About Mr Example today'});
ok('the screen covers the title', titleFlag.ok && titleFlag.r.state === 'pending');
const srcFlag = await postThread(user(D), {board: 'using-the-apps', source: 'https://example.invalid/page/me@example.invalid'});
ok('the screen covers source_ref', srcFlag.ok && srcFlag.r.state === 'pending');
const cleanReply = await postReply(user(C), host, 'Smith et al. (2019) used 250-500 mg; the Epley maneuver helped.');
ok('citation years, dose ranges and the Epley maneuver pass', cleanReply.ok && cleanReply.r.state === 'live', sh(cleanReply));
const q2 = await rpc(user(MOD), 'forum_mod_queue', 50, null, null);
ok('the queue recomputes screen flags for held posts', q2.items.find(i => i.id === titleFlag.r.id)?.flags.includes('name') && q2.items.find(i => i.id === srcFlag.r.id)?.flags.includes('email'));
ok('the queue reports a held reply with its parent thread title', q2.items.some(i => i.kind === 'reply' && i.thread_title === 'Host thread for replies'));

// ---------------------------------------------------------------- 5. validation and challenge rules
console.log('# validation, challenge and status rules');
const before = await count('threads');
const bad = [
  ['unknown board', {board: 'nope'}], ['unknown kind', {kind: 'poll'}], ['unknown tag', {tag: 'other-app'}], ['short title', {title: 'ab'}], ['long title', {title: 'x'.repeat(141)}],
  ['empty body', {body: '   '}], ['long body', {body: 'x'.repeat(5001)}], ['control character in title', {title: 'bad\u0001title'}], ['control character in body', {body: 'bad\u0007body'}],
  ['bad consult_ref', {consult: 'Bad Ref!'}], ['source_ref not http', {source: 'javascript:alert(1)'}], ['source_ref too long', {source: 'https://x.invalid/' + 'a'.repeat(300)}],
  ['challenge on the wrong board', {kind: 'challenge', board: 'ideas', consult: 'svt#svt-valsalva', source: 'https://example.invalid/x'}],
  ['challenge without a source', {kind: 'challenge', board: 'cases-and-medicine', consult: 'svt#svt-valsalva'}],
  ['challenge without a consult_ref', {kind: 'challenge', board: 'cases-and-medicine', source: 'https://example.invalid/x'}],
];
for (const [name, o] of bad) raises(`invalid: ${name}`, await postThread(user(B), o), '22023', 'invalid_fields');
ok('invalid posts stored nothing', (await count('threads')) === before);
const okMultiline = await postThread(user(B), {board: 'using-the-apps', body: 'line one\nline two\ttabbed'});
ok('newlines and tabs are allowed in a body', okMultiline.ok && okMultiline.r.state === 'live');
const ch = await postThread(user(B), {board: 'cases-and-medicine', kind: 'challenge', consult: 'svt#svt-valsalva', source: 'https://example.invalid/x', title: 'Challenge this step', body: 'Why this order?'});
ok('a valid challenge thread is accepted', ch.ok && ch.r.state === 'live');
const chRow = (await sql(`select kind, review_status, status from circle_private.threads where id=$1`, [ch.r.id]))[0];
ok('a new challenge has no review status and no status', chRow.kind === 'challenge' && chRow.review_status === null && chRow.status === null);
ok('forum_threads filters by kind and consult_ref', (await rpc(anon, 'forum_threads', 'cases-and-medicine', null, null, 20, 'challenge', 'svt#svt-valsalva')).items.map(i => i.id).join() === ch.r.id);
ok('mod sets a review status on a challenge', (await tryRpc(user(MOD), 'forum_mod_set_review', ch.r.id, 'under_review')).ok && (await rpc(anon, 'forum_thread', ch.r.id, null, null, 50)).items[0].review_status === 'under_review');
raises('review status on a discussion thread is refused', await tryRpc(user(MOD), 'forum_mod_set_review', seedThread, 'received'), 'P0002');
raises('an unknown review status is refused', await tryRpc(user(MOD), 'forum_mod_set_review', ch.r.id, 'approved'), '22023');
raises('a status on a board without one is refused', await tryRpc(user(MOD), 'forum_mod_set_status', ch.r.id, 'planned'), 'P0002');
raises('votes are refused on a board without status', await tryRpc(user(D), 'forum_vote', ch.r.id, true), 'P0002');
ok('mod sets a status on an ideas thread', (await tryRpc(user(MOD), 'forum_mod_set_status', seedThread, 'planned')).ok && (await rpc(anon, 'forum_thread', seedThread, null, null, 50)).items[0].status === 'planned');
raises('an unknown status is refused', await tryRpc(user(MOD), 'forum_mod_set_status', seedThread, 'done'), '22023');
raises('a member cannot set a status', await tryRpc(user(B), 'forum_mod_set_status', seedThread, 'shipped'), '42501', 'unauthorized');
const ideaThread = await postThread(user(F), {board: 'ideas', title: 'Idea with a vote'});
ok('a new ideas thread starts open', (await rpc(anon, 'forum_thread', ideaThread.r.id, null, null, 50)).items[0].status === 'open');
raises('you cannot vote on your own thread', await tryRpc(user(F), 'forum_vote', ideaThread.r.id, true), '42501', 'not_allowed');
raises('a vote on a missing thread is refused', await tryRpc(user(B), 'forum_vote', U(997), true), 'P0002');
raises('a null vote value is refused', await tryRpc(user(B), 'forum_vote', ideaThread.r.id, null), '22023');

// ---------------------------------------------------------------- 6. transitions (A4)
console.log('# transitions');
const MATRIX = {
  pending: {approve: 'live', restore: 'bad', remove: 'removed'},
  live: {approve: 'bad', restore: 'bad', remove: 'removed'},
  hidden: {approve: 'bad', restore: 'live', remove: 'removed'},
  removed: {approve: 'bad', restore: 'bad', remove: 'bad'},
};
const parentForReplies = await mkThread({board: 'using-the-apps', author: B, title: 'Parent for transition replies'});
for (const kind of ['thread', 'reply']) for (const [state, acts] of Object.entries(MATRIX)) for (const [act, want] of Object.entries(acts)) {
  const id = kind === 'thread' ? await mkThread({state, author: D, board: 'using-the-apps'}) : await mkReply(parentForReplies, {state, author: D});
  const r = await tryRpc(user(MOD), 'forum_mod_decide', kind, id, act);
  const nowState = await rowState(kind, id);
  if (want === 'bad') ok(`${kind}: ${state} + ${act} raises bad_state and changes nothing`, !r.ok && r.code === '55000' && r.msg === 'bad_state' && nowState === state, r.ok ? 'succeeded' : `${r.code} ${r.msg}`);
  else ok(`${kind}: ${state} + ${act} -> ${want}`, r.ok && r.r.state === want && nowState === want, sh(r));
}
raises('decide on a missing target raises not_found', await tryRpc(user(MOD), 'forum_mod_decide', 'thread', U(996), 'approve'), 'P0002');
raises('an unknown action raises invalid_fields', await tryRpc(user(MOD), 'forum_mod_decide', 'thread', seedThread, 'ban'), '22023');
raises('an unknown target kind raises invalid_fields', await tryRpc(user(MOD), 'forum_mod_decide', 'board', seedThread, 'approve'), '22023');
// author deletes a pending post, then a moderator approves
const pendDel = await postThread(user(A), {title: 'Pending then deleted'}, false);
await sql(`update circle_private.threads set state='pending', hold_reason='screen' where id=$1`, [pendDel.r.id]);
const del1 = await tryRpc(user(A), 'forum_delete_own', 'thread', pendDel.r.id);
ok('an author can delete their own pending post', del1.ok && del1.r.state === 'removed' && (await rowState('thread', pendDel.r.id)) === 'removed');
raises('moderator approve after the author deleted a pending post raises', await tryRpc(user(MOD), 'forum_mod_decide', 'thread', pendDel.r.id, 'approve'), '55000', 'bad_state');
raises('the author cannot delete a removed post again', await tryRpc(user(A), 'forum_delete_own', 'thread', pendDel.r.id), '55000', 'bad_state');
raises('deleting someone else\'s post raises not_found', await tryRpc(user(C), 'forum_delete_own', 'thread', seedThread), 'P0002');
raises('forum_delete_own on a missing id raises not_found', await tryRpc(user(C), 'forum_delete_own', 'thread', U(995)), 'P0002');
// removal erases everything
const rm = await mkThread({board: 'ideas', author: D, title: 'To be removed with replies'});
await sql(`update circle_private.threads set consult_ref='svt', source_ref='https://example.invalid/s' where id=$1`, [rm]);
const rmR1 = await mkReply(rm, {author: C}), rmR2 = await mkReply(rm, {author: E, state: 'pending'}), rmR3 = await mkReply(rm, {author: E, state: 'hidden'});
await sql(`insert into circle_private.votes(thread_id,user_id) values ($1,$2)`, [rm, C]);
await sql(`insert into circle_private.reports(target_kind,target_id,reporter_id,reason) values ('thread',$1,$2,'thread reason'),('reply',$3,$2,'reply reason')`, [rm, F, rmR1]);
const rmr = await tryRpc(user(MOD), 'forum_mod_decide', 'thread', rm, 'remove');
ok('moderator removes a thread', rmr.ok && rmr.r.state === 'removed');
const rmRow = (await sql(`select title, body, source_ref, consult_ref, state, hold_reason from circle_private.threads where id=$1`, [rm]))[0];
ok('removal nulls title, body, source_ref and consult_ref', rmRow.title === null && rmRow.body === null && rmRow.source_ref === null && rmRow.consult_ref === null && rmRow.hold_reason === null);
const rmReplies = await sql(`select body, state from circle_private.replies where thread_id=$1`, [rm]);
ok('removal removes every reply beneath, whatever its state, and nulls their bodies', rmReplies.length === 3 && rmReplies.every(r => r.state === 'removed' && r.body === null));
ok('removal deletes the thread\'s votes', (await count('votes', `thread_id='${rm}'`)) === 0);
ok('removal resolves open reports on the thread and its replies as removed with the reason erased',
  (await sql(`select resolution, reason, resolved_at is not null r from circle_private.reports where target_id in ($1,$2)`, [rm, rmR1])).every(r => r.resolution === 'removed' && r.reason === null && r.r));
ok('a removed thread reads as the empty result', same(await rpc(anon, 'forum_thread', rm, null, null, 50), EMPTY_OPEN));
ok('every text column check holds in the schema (removed row cannot keep text)', !(await tryAs({role: 'postgres', uid: null}, `update circle_private.threads set body='x' where id='${rm}'`)).ok);
const logCols = (await sql(`select column_name from information_schema.columns where table_schema='circle_private' and table_name='mod_log' order by ordinal_position`)).map(r => r.column_name);
ok('mod_log holds ids and actions only', same(logCols, ['id', 'moderator_id', 'action', 'target_kind', 'target_id', 'created_at']));
ok('mod_log recorded the removal', (await count('mod_log', `action='remove' and target_id='${rm}'`)) === 1);
ok('mod_log has no foreign key on moderator_id', (await sql(`select count(*)::int n from pg_constraint where conrelid='circle_private.mod_log'::regclass and contype='f'`))[0].n === 0);
const upd = await tryAs({role: 'postgres', uid: null}, `update circle_private.mod_log set action='x'`).catch(() => null);
ok('mod_log rejects update', upd && !upd.ok && upd.code === '55000');
const dl = await tryAs({role: 'postgres', uid: null}, `delete from circle_private.mod_log`);
ok('mod_log rejects delete', !dl.ok && dl.code === '55000');
// replying to non-live threads and reading them
for (const st of ['pending', 'hidden', 'removed']) {
  const t = await mkThread({state: st, author: A});
  raises(`replying to a ${st} thread raises not_found (even for its own author)`, await postReply(user(A), t), 'P0002', 'not_found');
  ok(`forum_thread on a ${st} thread (someone else's) is the identical empty result`, same(await rpc(user(B), 'forum_thread', t, null, null, 50), EMPTY_OPEN));
}
raises('replying to a missing thread raises the same not_found', await postReply(user(B), U(994)), 'P0002', 'not_found');
ok('a hidden thread is empty even for its own author', same(await rpc(user(A), 'forum_thread', await mkThread({state: 'hidden', author: A}), null, null, 50), EMPTY_OPEN));
ok('a missing thread is the identical empty result', same(await rpc(anon, 'forum_thread', U(993), null, null, 50), EMPTY_OPEN));
const mqState = (await rpc(user(MOD), 'forum_mod_queue', 50, null, null)).items;
ok('the queue has no removed rows', !mqState.some(i => i.state === 'removed'));

// ---------------------------------------------------------------- 7. counts and the waiting queue (A3)
console.log('# computed counts and the waiting queue');
async function recount(id) {
  const raw = (await sql(`select (select count(*)::int from circle_private.replies where thread_id=$1 and state='live') rc, (select count(*)::int from circle_private.votes where thread_id=$1) vc,
    (select min(created_at) from circle_private.replies where thread_id=$1 and state='live') fr`, [id]))[0];
  const item = (await rpc(anon, 'forum_thread', id, null, null, 50)).items[0];
  return item && item.reply_count === raw.rc && item.vote_count === raw.vc && (item.first_reply_at === null) === (raw.fr === null) ? {item, raw} : null;
}
const wq = await mkThread({board: 'ideas', author: A, title: 'Counting thread', at: new Date(Date.now() - 3600e3).toISOString()});
const waitIds = async () => (await rpc(anon, 'forum_waiting', 50, null, null)).items.map(i => i.id);
ok('a fresh live thread with no reply is waiting', (await waitIds()).includes(wq));
const rr = await postReply(user(B), wq, 'First live reply.');
ok('a reply goes live: reply_count 1 and the thread leaves the waiting queue', rr.ok && rr.r.state === 'live' && (await recount(wq))?.item.reply_count === 1 && !(await waitIds()).includes(wq));
const rrItem = (await recount(wq)).item;
ok('first_reply_at and last_activity_at follow the live reply', rrItem.first_reply_at !== null && new Date(rrItem.last_activity_at) > new Date(rrItem.created_at));
const rep1 = await tryRpc(user(C), 'forum_report', 'reply', rr.r.id, 'off topic');
ok('a report hides the reply', rep1.ok && (await rowState('reply', rr.r.id)) === 'hidden');
ok('hidden reply: reply_count 0 and the thread is waiting again', (await recount(wq))?.item.reply_count === 0 && (await waitIds()).includes(wq));
ok('hidden reply is not shown in the thread', (await rpc(anon, 'forum_thread', wq, null, null, 50)).items[0].replies.length === 0);
ok('mod restores the reply', (await tryRpc(user(MOD), 'forum_mod_decide', 'reply', rr.r.id, 'restore')).ok && (await recount(wq))?.item.reply_count === 1 && !(await waitIds()).includes(wq));
ok('mod removes the reply: count 0, waiting again', (await tryRpc(user(MOD), 'forum_mod_decide', 'reply', rr.r.id, 'remove')).ok && (await recount(wq))?.item.reply_count === 0 && (await waitIds()).includes(wq));
const rr2 = await postReply(user(D), wq, 'A reply from a member who will be deleted.');
ok('a second reply goes live', rr2.ok && (await recount(wq))?.item.reply_count === 1);
const v1 = await tryRpc(user(D), 'forum_vote', wq, true), v1b = await tryRpc(user(D), 'forum_vote', wq, true);
ok('vote: counted once, repeating it is a no-op', v1.ok && v1.r.vote_count === 1 && v1b.ok && v1b.r.vote_count === 1 && (await recount(wq))?.item.vote_count === 1);
const v2 = await tryRpc(user(E), 'forum_vote', wq, true);
ok('a second voter makes it 2 and the item says who voted', v2.ok && v2.r.vote_count === 2 && (await rpc(user(E), 'forum_thread', wq, null, null, 50)).items[0].voted === true && (await rpc(user(C), 'forum_thread', wq, null, null, 50)).items[0].voted === false);
const v3 = await tryRpc(user(E), 'forum_vote', wq, false);
ok('unvote: count back to 1', v3.ok && v3.r.vote_count === 1 && (await recount(wq))?.item.vote_count === 1);
await sql(`delete from auth.users where id = $1`, [D]);
const afterDel = await recount(wq);
ok('a member deleted from auth.users (cascade): their vote is gone and the count equals a recount', afterDel && afterDel.item.vote_count === 0);
ok('their reply stays and shows no author name', afterDel.item.reply_count === 1 && (await rpc(anon, 'forum_thread', wq, null, null, 50)).items[0].replies.every(r => r.author === null));
ok('their threads stay with a null author', (await rpc(anon, 'forum_thread', rm, null, null, 50)).items.length === 0 && (await sql(`select author_id from circle_private.threads where id=$1`, [seedPending]))[0].author_id === null);
ok('the members row, votes and reports of the deleted member are gone', (await count('votes', `user_id='${D}'`)) === 0 && (await sql(`select count(*)::int n from public.members where user_id=$1`, [D]))[0].n === 0);
ok('waiting queue is oldest first', await (async () => {
  const items = (await rpc(anon, 'forum_waiting', 50, null, null)).items; const ts = items.map(i => i.created_at);
  return ts.length > 1 && same(ts, [...ts].sort()) ;
})());
// paging and the hard cap
for (let i = 0; i < 60; i++) await mkThread({board: 'content-requests', author: B, title: `Paging thread ${i}`, at: new Date(Date.now() - (i + 1) * 1000).toISOString()});
const big = await rpc(anon, 'forum_threads', 'content-requests', null, null, 1000, null, null);
ok('a limit of 1000 returns at most 50 items and a cursor', big.items.length === 50 && big.next && big.next.id);
let seen = [], cur = null, pages = 0;
do { const p = await rpc(anon, 'forum_threads', 'content-requests', cur?.at ?? null, cur?.id ?? null, 20, null, null); seen.push(...p.items.map(i => i.id)); cur = p.next; pages++; } while (cur && pages < 10);
ok('keyset paging walks every thread exactly once', seen.length === 60 && new Set(seen).size === 60 && pages === 3, `${seen.length} items in ${pages} pages`);
const wpage = await rpc(anon, 'forum_waiting', 1000, null, null);
ok('forum_waiting is capped at 50 and pages', wpage.items.length === 50 && wpage.next !== null);
const w2 = await rpc(anon, 'forum_waiting', 50, wpage.next.at, wpage.next.id);
ok('forum_waiting second page has no overlap', w2.items.length > 0 && !w2.items.some(i => wpage.items.some(j => j.id === i.id)));
const order = big.items.map(i => i.last_activity_at);
ok('forum_threads is newest activity first', same(order, [...order].sort().reverse()));
const boards = await rpc(anon, 'forum_boards');
ok('forum_boards returns four boards with real counts', boards.items.length === 4 && boards.items.find(b => b.slug === 'content-requests').thread_count === 60 && boards.items.every(b => b.waiting_count <= b.thread_count));
await sql(`delete from circle_private.threads where board_slug='content-requests'`);

// ---------------------------------------------------------------- 8. reports (A5)
console.log('# reports');
const modThread = await mkThread({board: 'using-the-apps', author: MOD, title: 'A moderator thread'});
raises('reporting a moderator\'s post is refused', await tryRpc(user(C), 'forum_report', 'thread', modThread, 'x'), '42501', 'not_allowed');
const rp = await mkThread({board: 'using-the-apps', author: B, title: 'A reportable thread'});
raises('reporting your own post is refused', await tryRpc(user(B), 'forum_report', 'thread', rp, 'x'), '42501', 'not_allowed');
for (const st of ['pending', 'hidden', 'removed']) {
  const t = await mkThread({state: st, author: B, board: 'using-the-apps'});
  raises(`reporting a ${st} post is refused as not_found`, await tryRpc(user(C), 'forum_report', 'thread', t, 'x'), 'P0002', 'not_found');
}
raises('reporting a missing target is refused as not_found', await tryRpc(user(C), 'forum_report', 'thread', U(992), 'x'), 'P0002', 'not_found');
raises('an unknown target kind is refused', await tryRpc(user(C), 'forum_report', 'board', rp, 'x'), '22023');
raises('a reason over 300 characters is refused', await tryRpc(user(C), 'forum_report', 'thread', rp, 'x'.repeat(301)), '22023');
const flagged = await tryRpc(user(C), 'forum_report', 'thread', rp, 'call 512-555-0142 about it');
ok('a report reason that trips the screen is rejected with plain words and nothing stored', !flagged.ok && flagged.msg === 'screen_flagged' && /phone number/.test(flagged.detail || '') && (await count('reports', `target_id='${rp}'`)) === 0, sh(flagged));
const r1 = await tryRpc(user(C), 'forum_report', 'thread', rp, 'looks like spam');
ok('a first report hides the thread (hidden/report)', r1.ok && (await sql(`select state, hold_reason from circle_private.threads where id=$1`, [rp]))[0].state === 'hidden');
ok('the reply says "received" and nothing more', same(r1.r, {state: 'received', hold_reason_plain: null}));
ok('the queue shows the hidden post with report notes and no reporter identity', await (async () => {
  const it = (await rpc(user(MOD), 'forum_mod_queue', 50, null, null)).items.find(i => i.id === rp);
  return it && it.held_because === 'report' && it.report_count === 1 && same(it.report_notes, ['looks like spam']) && !JSON.stringify(it).includes(C);
})());
const dup = await tryRpc(user(C), 'forum_report', 'thread', rp, 'again');
raises('a repeat report on the same target is refused (already_reported or not_found once hidden)', dup, undefined);
ok('hidden is not visible to anyone', same(await rpc(anon, 'forum_thread', rp, null, null, 50), EMPTY_OPEN));
const rs = await tryRpc(user(MOD), 'forum_mod_decide', 'thread', rp, 'restore');
ok('restore sets mod_cleared_at, resolves reports as restored and erases their reason', rs.ok && (await sql(`select mod_cleared_at is not null c, state from circle_private.threads where id=$1`, [rp]))[0].c
  && (await sql(`select resolution, reason from circle_private.reports where target_id=$1`, [rp])).every(r => r.resolution === 'restored' && r.reason === null));
const dup2 = await tryRpc(user(C), 'forum_report', 'thread', rp, 'again');
raises('the same reporter cannot report the restored post again (already_reported)', dup2, '23505', 'already_reported');
const r2 = await tryRpc(user(E), 'forum_report', 'thread', rp, 'second opinion');
ok('a cleared post does not hide again: the report only queues', r2.ok && (await rowState('thread', rp)) === 'live' && same(r2.r, {state: 'received', hold_reason_plain: null}));
const qr = (await rpc(user(MOD), 'forum_mod_queue', 50, null, null)).items.find(i => i.id === rp);
ok('the queued report shows as reported_live with its note', qr && qr.held_because === 'reported_live' && qr.report_count === 1 && same(qr.report_notes, ['second opinion']));
const dismiss = await tryRpc(user(MOD), 'forum_mod_decide', 'thread', rp, 'restore');
ok('restore on a live post dismisses its open reports', dismiss.ok && (await rowState('thread', rp)) === 'live' && (await count('reports', `target_id='${rp}' and resolved_at is null`)) === 0);
// reporter who keeps being overruled loses hide power
const reporter = F;
for (let i = 0; i < 2; i++) {
  const t = await mkThread({board: 'using-the-apps', author: B, title: `Overruled report target ${i}`});
  const x = await tryRpc(user(reporter), 'forum_report', 'thread', t, 'dubious');
  ok(`overruled report ${i + 1} still hides while the reporter has fewer than 2 restored`, x.ok && (await rowState('thread', t)) === 'hidden');
  await tryRpc(user(MOD), 'forum_mod_decide', 'thread', t, 'restore');
}
const t3 = await mkThread({board: 'using-the-apps', author: B, title: 'Third report target'});
const x3 = await tryRpc(user(reporter), 'forum_report', 'thread', t3, 'dubious again');
ok('a reporter with 2 reports restored loses hide power: the report queues only', x3.ok && (await rowState('thread', t3)) === 'live' && (await count('reports', `target_id='${t3}' and resolved_at is null`)) === 1);
ok('and the reply gives no sign of it', same(x3.r, {state: 'received', hold_reason_plain: null}));
ok('another reporter can still hide it', (await tryRpc(user(T), 'forum_report', 'thread', t3, 'real problem')).ok && (await rowState('thread', t3)) === 'hidden');
// report of a reply and report cap
const repTarget = await mkReply(await mkThread({board: 'using-the-apps', author: B, title: 'Reply report host'}), {author: B});
ok('a reply can be reported and is hidden', (await tryRpc(user(E), 'forum_report', 'reply', repTarget, 'rude')).ok && (await rowState('reply', repTarget)) === 'hidden');
await sql(`delete from circle_private.reports where reporter_id = $1`, [A]);
let capErr = null, made = 0;
for (let i = 0; i < 6; i++) {
  const t = await mkThread({board: 'using-the-apps', author: B, title: `Cap target ${i}`});
  const r = await tryRpc(user(A), 'forum_report', 'thread', t, 'x');
  if (r.ok) made++; else capErr = r;
}
ok('reports are capped at 5 a day', made === 5 && capErr && capErr.msg === 'rate_limited' && capErr.code === '54000', `${made} ok; ${sh(capErr)}`);

// ---------------------------------------------------------------- 9. rate limits (A9) and suspension
console.log('# rate limits and suspension');
const bu = user(B);
await age(B);
const rl1 = await postThread(bu, {board: 'using-the-apps', title: 'Burst one'}, true), rl2 = await postThread(bu, {board: 'using-the-apps', title: 'Burst two'}, true);
ok('burst: the first post goes through and a second within 20 seconds raises rate_limited', rl1.ok && !rl2.ok && rl2.msg === 'rate_limited' && rl2.code === '54000', sh(rl2));
raises('burst counts replies and threads together', await postReply(bu, rl1.r.id, 'right after a thread', true), '54000', 'rate_limited');
ok('after waiting, a reply is accepted again', (await postReply(bu, rl1.r.id, 'later reply')).ok);
// daily thread cap: 5 including pending and removed
await sql(`delete from circle_private.threads where author_id = $1`, [C]);
const caps = [];
for (let i = 0; i < 6; i++) caps.push(await postThread(user(C), {board: 'using-the-apps', title: `Daily cap ${i}`}));
ok('daily thread cap: five go through, the sixth raises', caps.slice(0, 5).every(r => r.ok) && !caps[5].ok && caps[5].msg === 'rate_limited', sh(caps.map(c => c.ok)));
await tryRpc(user(C), 'forum_delete_own', 'thread', caps[0].r.id);
raises('removed threads still count toward the daily cap', await postThread(user(C), {board: 'using-the-apps', title: 'After a delete'}), '54000', 'rate_limited');
// pending rows count
await sql(`delete from circle_private.threads where author_id = $1`, [A]);
await sql(`update public.members set first_post_approved=false where user_id=$1`, [A]);
const pend = [];
for (let i = 0; i < 6; i++) pend.push(await postThread(user(A), {board: 'using-the-apps', title: `Held cap ${i}`}));
ok('daily caps count pending and held rows', pend.slice(0, 5).every(r => r.ok && r.r.state === 'pending') && !pend[5].ok && pend[5].msg === 'rate_limited');
await sql(`update public.members set first_post_approved=true where user_id=$1`, [A]);
// reply cap 30
const capHost = await mkThread({board: 'using-the-apps', author: B, title: 'Reply cap host'});
await sql(`delete from circle_private.replies where author_id = $1`, [E]);
const reps = [];
for (let i = 0; i < 31; i++) reps.push(await postReply(user(E), capHost, `Cap reply ${i}`));
ok('daily reply cap: thirty go through, the thirty-first raises', reps.slice(0, 30).every(r => r.ok) && !reps[30].ok && reps[30].msg === 'rate_limited');
// vote cap 30 changes a day
const voteHost = await mkThread({board: 'ideas', author: B, title: 'Vote cap host'});
await sql(`delete from circle_private.rate_buckets where key like 'forum-vote:%'`);
let vErr = null, changes = 0;
for (let i = 0; i < 31; i++) { const r = await tryRpc(user(F), 'forum_vote', voteHost, i % 2 === 0); if (r.ok) changes++; else { vErr = r; break; } }
ok('votes are capped at 30 changes a day', changes === 30 && vErr && vErr.msg === 'rate_limited', `${changes} ${sh(vErr)}`);
const voteState = (await count('votes', `thread_id='${voteHost}' and user_id='${F}'`));
ok('after 30 alternating changes the vote is off, and the refused 31st (on) left it off', voteState === 0, `votes=${voteState}`);
// suspended member
await sql(`update public.members set status='suspended' where user_id=$1`, [SUS]);
const su = user(SUS);
for (const [fn, args] of [['forum_post_thread', ['ideas', 'discussion', 'mymedkitt', null, null, 'Suspended title', 'Suspended body']], ['forum_post_reply', [host, 'suspended reply']],
                           ['forum_vote', [voteHost, true]], ['forum_report', ['thread', host, 'x']], ['forum_delete_own', ['thread', host]]]) {
  raises(`a suspended member cannot call ${fn}`, await tryRpc(su, fn, ...args), '42501', 'not_a_member');
}
ok('a suspended member\'s posts show no author name', await (async () => {
  const t = await mkThread({board: 'using-the-apps', author: SUS, title: 'Suspended author thread'});
  return (await rpc(anon, 'forum_thread', t, null, null, 50)).items[0].author === null;
})());
ok('a suspended member can still read', (await rpc(su, 'forum_boards')).open === true);

// ---------------------------------------------------------------- 10. recursive leak walk (A7)
console.log('# leak walk over every read function');
const lw = await mkThread({board: 'ideas', author: B, title: 'Leak walk idea'});
await mkReply(lw, {author: C});
const visibleOwn = await postThread(user(U(10)), {board: 'using-the-apps', title: 'Leak walk thread'});
const walk = [
  ['anon forum_state', () => rpc(anon, 'forum_state')], ['anon forum_boards', () => rpc(anon, 'forum_boards')],
  ['anon forum_threads', () => rpc(anon, 'forum_threads', null, null, null, 50, null, null)], ['anon forum_thread', () => rpc(anon, 'forum_thread', lw, null, null, 50)],
  ['anon forum_waiting', () => rpc(anon, 'forum_waiting', 50, null, null)], ['member forum_state', () => rpc(user(B), 'forum_state')],
  ['member forum_boards', () => rpc(user(B), 'forum_boards')], ['member forum_threads', () => rpc(user(B), 'forum_threads', null, null, null, 50, null, null)],
  ['member forum_thread', () => rpc(user(C), 'forum_thread', host, null, null, 50)], ['member forum_waiting', () => rpc(user(B), 'forum_waiting', 50, null, null)],
  ['author forum_thread own pending', () => rpc(user(A), 'forum_thread', first.r.id, null, null, 50)],
  ['moderator forum_threads', () => rpc(user(MOD), 'forum_threads', null, null, null, 50, null, null)], ['moderator forum_mod_queue', () => rpc(user(MOD), 'forum_mod_queue', 50, null, null)],
  ['closed-gate anon forum_threads', async () => { await gate(false); try { return await rpc(anon, 'forum_threads', null, null, null, 50, null, null); } finally { await gate(true); } }],
];
const knownIds = [MOD, A, B, C, D, E, T, NM, SUS, F];
for (const [name, f] of walk) {
  const out = await f();
  const keys = leakKeys(out), text = JSON.stringify(out);
  ok(`leak walk: ${name} has no key matching user_id|author_id|email|hold_reason|reporter`, keys.length === 0, keys.join(','));
  ok(`leak walk: ${name} contains no user id and no email address`, !knownIds.some(id => text.includes(id)) && !/u\d+@example\.invalid/.test(text), '');
}
ok('every read function returns the {open, items, next} shape', await (async () => {
  const outs = [await rpc(anon, 'forum_boards'), await rpc(anon, 'forum_threads', null, null, null, 5, null, null), await rpc(anon, 'forum_thread', lw, null, null, 5), await rpc(anon, 'forum_waiting', 5, null, null), await rpc(user(MOD), 'forum_mod_queue', 5, null, null)];
  return outs.every(o => same(Object.keys(o).sort(), ['items', 'next', 'open']) && Array.isArray(o.items));
})());
ok('the thread item shape carries no columns beyond the contract', await (async () => {
  const it = (await rpc(anon, 'forum_thread', lw, null, null, 50)).items[0];
  return same(Object.keys(it).sort(), ['app_tag', 'author', 'board', 'body', 'consult_ref', 'created_at', 'first_reply_at', 'held', 'id', 'kind', 'last_activity_at', 'mine', 'reply_count', 'replies', 'review_status', 'source_ref', 'status', 'title', 'vote_count', 'voted'].sort());
})());
ok('forum_thread pages its replies and returns a cursor', await (async () => {
  const t = await mkThread({board: 'using-the-apps', author: B, title: 'Many replies'});
  for (let i = 0; i < 5; i++) await mkReply(t, {author: C, at: new Date(Date.now() - (10 - i) * 1000).toISOString()});
  const p1 = await rpc(anon, 'forum_thread', t, null, null, 2), p2 = await rpc(anon, 'forum_thread', t, p1.next.at, p1.next.id, 2), p3 = await rpc(anon, 'forum_thread', t, p2.next.at, p2.next.id, 2);
  return p1.items[0].replies.length === 2 && p2.items[0].replies.length === 2 && p3.items[0].replies.length === 1 && p3.next === null && new Set([...p1.items[0].replies, ...p2.items[0].replies, ...p3.items[0].replies].map(r => r.id)).size === 5;
})());
ok('author text is shown with role_label only (the client adds "(self-declared)")', await (async () => {
  const a = (await rpc(anon, 'forum_thread', host, null, null, 50)).items[0].author; return same(Object.keys(a).sort(), ['display_name', 'role_label']);
})());

// ---------------------------------------------------------------- 10b. security review fixes
console.log('# review fixes');
await gate(true);
const newMember = async (n, approved) => {
  await sql(`insert into auth.users(id,aud,role,email,email_confirmed_at) values ($1,'authenticated','authenticated',$2,now())`, [U(n), `u${n}@example.invalid`]);
  await sql(`insert into public.members(user_id,display_name,role_label,first_post_approved) values ($1,$2,'Other',$3)`, [U(n), `Member ${n}`, approved]);
  return user(U(n));
};
const V1 = await newMember(201, true), V2 = await newMember(202, false), V3 = await newMember(203, true);
// fix 1: a citation does not hold a challenge
const chal = await postThread(V1, {board: 'cases-and-medicine', kind: 'challenge', consult: 'sepsis-bundle', source: 'https://pubmed.ncbi.nlm.nih.gov/26314489/', title: 'Is the 30 mL/kg still right?', body: 'See the trial linked as the source (PMID 31475795, doi:10.1056/NEJMoa1507574).'});
ok('fix 1: a challenge with a PubMed source from an approved member goes live', chal.ok && chal.r.state === 'live', sh(chal));
// fix 3: a member with no approved post cannot hide a post, but the report is stored and queued
const tgt3 = await mkThread({board: 'using-the-apps', author: B, title: 'Fix three target'});
const rep3 = await tryRpc(V2, 'forum_report', 'thread', tgt3, 'spam');
ok('fix 3: a report from a member with no approved post answers received', rep3.ok && same(rep3.r, {state: 'received', hold_reason_plain: null}), sh(rep3));
ok('fix 3: that report did not hide the thread', (await rowState('thread', tgt3)) === 'live');
ok('fix 3: that report is stored and queued', (await count('reports', `target_id='${tgt3}' and reporter_id='${U(202)}' and resolved_at is null`)) === 1);
const tgt3b = await mkThread({board: 'using-the-apps', author: B, title: 'Fix three control'});
ok('fix 3: an approved member\'s report still hides', (await tryRpc(V3, 'forum_report', 'thread', tgt3b, 'spam')).ok && (await rowState('thread', tgt3b)) === 'hidden');
// fix 4: replies under a non-live thread cannot be reported
const rrIds = {};
for (const st of ['hidden', 'pending', 'removed']) {
  const th = await mkThread({board: 'using-the-apps', author: B, title: `Fix four ${st}`, state: st});
  rrIds[st] = await mkReply(th, {author: B});
}
for (const st of ['hidden', 'pending', 'removed']) {
  const real = await tryRpc(V3, 'forum_report', 'reply', rrIds[st], 'x'), missing = await tryRpc(V3, 'forum_report', 'reply', U(9000 + st.length), 'x');
  ok(`fix 4: a reply under a ${st} thread is not_found, identical to a missing reply, and stays live`, !real.ok && real.code === 'P0002' && real.msg === 'not_found' && real.code === missing.code && real.msg === missing.msg && (await rowState('reply', rrIds[st])) === 'live', sh(real));
}
const liveTh = await mkThread({board: 'using-the-apps', author: B, title: 'Fix four live thread'});
const liveRep = await mkReply(liveTh, {author: B});
ok('fix 4: a reply under a live thread can still be reported', (await tryRpc(V3, 'forum_report', 'reply', liveRep, 'rude')).ok);
// fix 8: consult_ref is screened
const cr = await postThread(V1, {board: 'using-the-apps', consult: 'john-smith-512-555-0142', title: 'Consult ref held'});
ok('fix 8: a consult ref carrying a phone number is held for screen', cr.ok && cr.r.state === 'pending' && /phone number/.test(cr.r.hold_reason_plain || ''), sh(cr));
// fix 9: titles refuse bidi-override and zero-width characters, like control characters
for (const [name, ch2] of [['U+202E', '‮'], ['U+202A', '‪'], ['U+2066', '⁦'], ['U+2069', '⁩'], ['U+200B', '​'], ['U+200D', '‍'], ['U+FEFF', '﻿']]) {
  await sql(`delete from circle_private.threads where author_id = $1`, [U(201)]);
  raises(`fix 9: a title with ${name} is refused`, await postThread(V1, {board: 'using-the-apps', title: `Title${ch2}here`}), '22023', 'invalid_fields');
}
await sql(`delete from circle_private.threads where author_id = $1`, [U(201)]);
raises('fix 9: a title with a control character is still refused', await postThread(V1, {board: 'using-the-apps', title: 'Title\u0007here'}), '22023', 'invalid_fields');
await sql(`delete from circle_private.threads where author_id = $1`, [U(201)]);
ok('fix 9: an ordinary title with accents and an emoji is accepted', (await postThread(V1, {board: 'using-the-apps', title: 'Café résumé 🙂 question'})).ok);
// fix 5: the tester cleanup statements work as the migration owner and leave boards, config and members alone
{
  const d5 = await fresh();
  await d5.exec(`insert into circle_private.config(secret_hash) values (sha256(convert_to(repeat('a',64),'UTF8')))`);
  await d5.exec(`insert into auth.users(id,email,email_confirmed_at) values ('${U(1)}','m@example.invalid',now()),('${U(2)}','t@example.invalid',now())`);
  await d5.exec(`insert into public.members(user_id,display_name,role_label,first_post_approved) values ('${U(1)}','Mod','Physician',false),('${U(2)}','Tester','Nurse',true)`);
  await d5.exec(`insert into circle_private.threads(id,board_slug,author_id,app_tag,title,body,state,status) values ('${U(101)}','ideas','${U(2)}','mymedkitt','Tester thread','Body','live','open')`);
  await d5.exec(`insert into circle_private.replies(thread_id,author_id,body,state) values ('${U(101)}','${U(2)}','R','live')`);
  await d5.exec(`insert into circle_private.votes(thread_id,user_id) values ('${U(101)}','${U(1)}')`);
  await d5.exec(`insert into circle_private.reports(target_kind,target_id,reporter_id,reason) values ('thread','${U(101)}','${U(1)}','x')`);
  await d5.exec(`insert into circle_private.mod_log(moderator_id,action,target_kind,target_id) values ('${U(1)}','approve','thread','${U(101)}')`);
  await d5.exec(`insert into circle_private.rate_buckets(key,window_start,count) values ('forum-vote:${U(2)}', date_trunc('day', now()), 3), ('submit:keep', date_trunc('day', now()), 1)`);
  let err = null;
  try {
    await d5.exec(`truncate circle_private.mod_log, circle_private.reports, circle_private.votes, circle_private.replies, circle_private.threads;
                   delete from circle_private.rate_buckets where key like 'forum-vote:%';`);
  } catch (e) { err = e; }
  const n = async t => (await d5.query(`select count(*)::int n from ${t}`)).rows[0].n;
  ok('fix 5: the README cleanup statements run as the owner', err === null, err && err.message);
  ok('fix 5: they empty threads, replies, votes, reports and mod_log and the forum-vote buckets only',
    (await n('circle_private.threads')) + (await n('circle_private.replies')) + (await n('circle_private.votes')) + (await n('circle_private.reports')) + (await n('circle_private.mod_log')) === 0
    && (await n(`circle_private.rate_buckets where key like 'forum-vote:%'`)) === 0 && (await n(`circle_private.rate_buckets where key = 'submit:keep'`)) === 1);
  ok('fix 5: boards, config and members are intact', (await n('circle_private.boards')) === 4 && (await n('circle_private.config')) === 1 && (await n('public.members')) === 2);
  await d5.exec(`update public.members set first_post_approved = false where user_id = '${U(2)}'`);
  ok('fix 5: the tester\'s flag is reset by the statement in the README', (await d5.query(`select first_post_approved f from public.members where user_id='${U(2)}'`)).rows[0].f === false);
}

// ---------------------------------------------------------------- 11. closing again
await gate(false);
ok('closing the gate again hides everything from a member', same(await rpc(user(B), 'forum_threads', null, null, null, 20, null, null), CLOSED) && same(await rpc(anon, 'forum_waiting', 20, null, null), CLOSED));
raises('and blocks a member write again', await postThread(user(B), {}), '42501', 'forum_closed');
await gate(true);

// ---------------------------------------------------------------- 12. migration life cycle
console.log('# rollback, re-apply, idempotency');
const snapshot = async d => {
  const q = async t => (await d.query(t)).rows;
  return {
    fns: (await q(`select p.oid::regprocedure::text s, md5(pg_get_functiondef(p.oid)) h, p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','circle_private') and p.prokind='f' and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') order by 1`)),
    rels: (await q(`select c.oid::regclass::text r, c.relacl::text acl, c.relrowsecurity rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','circle_private') and c.relkind in ('r','v') order by 1`)),
    cols: (await q(`select table_schema||'.'||table_name||'.'||column_name c from information_schema.columns where table_schema in ('public','circle_private') order by 1`)),
    cons: (await q(`select conrelid::regclass::text||'.'||conname c from pg_constraint where connamespace in ('public'::regnamespace,'circle_private'::regnamespace) order by 1`)),
  };
};
{
  const d1 = await fresh({r2: false});
  const snapR1 = await snapshot(d1);
  await d1.exec(readFileSync(R2_FILE, 'utf8'));
  ok('R2 changes the schema (sanity: snapshot differs from R1-only)', !same(snapR1, await snapshot(d1)));
  await d1.exec(`insert into circle_private.config(secret_hash) values (sha256(convert_to(repeat('a',64),'UTF8')))`);
  await d1.exec(`insert into auth.users(id,email,email_confirmed_at) values ('${U(1)}','u1@example.invalid',now())`);
  await d1.exec(readFileSync(RB_FILE, 'utf8'));
  const snapAfter = await snapshot(d1);
  ok('rollback restores the exact R1 function set, definitions and grants', same(snapR1.fns, snapAfter.fns), sh(snapAfter.fns.filter((f, i) => !same(f, snapR1.fns[i])).slice(0, 2)));
  const noPP = rs => rs.filter(r => r.r !== 'public_profiles');
  ok('rollback restores table grants, RLS flags, columns and constraints (public_profiles aside)', same(noPP(snapR1.rels), noPP(snapAfter.rels)) && same(snapR1.cols, snapAfter.cols) && same(snapR1.cons, snapAfter.cons));
  const ppR1 = snapR1.rels.find(r => r.r === 'public_profiles'), ppAfter = snapAfter.rels.find(r => r.r === 'public_profiles');
  ok('the one ACL that differs from R1 after rollback is public_profiles, and R1 had it granted', ppR1 && ppAfter && ppR1.acl !== ppAfter.acl && /anon=r/.test(ppR1.acl || ''), sh([ppR1, ppAfter]));
  const pp = (await d1.query(`select has_table_privilege('anon','public.public_profiles','SELECT') a, has_table_privilege('authenticated','public.public_profiles','SELECT') u`)).rows[0];
  ok('rollback does NOT give anon or authenticated select on public_profiles back (fix 2)', !pp.a && !pp.u, sh(pp));
  for (const role of ['anon', 'authenticated']) {
    let e2 = null; await d1.exec(`set role ${role}`);
    try { await d1.query(`select * from public.public_profiles`); } catch (e) { e2 = e; } finally { await d1.exec('reset role'); }
    ok(`after rollback ${role} cannot select public.public_profiles`, e2 && e2.code === '42501', e2 ? e2.code : 'succeeded');
  }
  ok('rollback leaves no forum table, function, or config column', (await d1.query(`select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname like 'forum\\_%' or p.proname like 'screen\\_%'`)).rows[0].n === 0
    && (await d1.query(`select count(*)::int n from information_schema.columns where table_schema='circle_private' and column_name in ('forum_open','forum_testers')`)).rows[0].n === 0
    && (await d1.query(`select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='circle_private' and c.relname in ('boards','threads','replies','votes','reports','mod_log')`)).rows[0].n === 0);
  await grantAudit('after R1, R2, rollback', d1, {expectR2: false});
  // R1's own behaviours still work (a slice of test-circle-r1.mjs: submit, claim, confirm, decide, hook, member rows)
  const x = async (t, p) => (await d1.query(t, p)).rows;
  await d1.exec(`select set_config('request.headers', json_build_object('x-circle-key', repeat('a',64))::text, false)`);
  const sub = (await x(`select public.circle_submit_request('r2roll@example.invalid','Roll Back','Nurse','Test Hospital','Because.','iphash-rollback-0000') s`))[0].s;
  const claim = (await x(`select * from public.circle_claim_mail(1,'confirm')`))[0];
  const conf = (await x(`select public.circle_confirm($1) s`, [claim.token]))[0].s;
  ok('R1 still works after rollback: submit, claim, confirm', sub === 'new' && claim && conf === 'confirmed', `${sub} ${conf}`);
  ok('R1 still works after rollback: the auth hook refuses an unknown address and the grants hold', (await x(`select public.circle_before_user_created('{"user":{"email":"nobody@example.invalid"}}'::jsonb) h`))[0].h.error.http_code === 403);
  await d1.exec(readFileSync(R2_FILE, 'utf8'));
  ok('R2 can be applied again after a rollback', (await d1.query(`select count(*)::int n from circle_private.boards`)).rows[0].n === 4);
  await grantAudit('after R1, R2, rollback, R2 again', d1);
}
{
  const d2 = await fresh();
  await d2.exec(`insert into circle_private.config(secret_hash) values (sha256(convert_to(repeat('a',64),'UTF8')))`);
  await d2.exec(`update circle_private.config set forum_open=true, forum_testers=array['${U(7)}']::uuid[]`);
  const s1 = await snapshot(d2);
  await d2.exec(`insert into auth.users(id,email,email_confirmed_at) values ('${U(2)}','u2@example.invalid',now())`);
  await d2.exec(`insert into public.members(user_id,display_name,role_label) values ('${U(2)}','Member 2','Nurse')`);
  await d2.exec(`insert into circle_private.threads(board_slug,author_id,app_tag,title,body,state,status) values ('ideas','${U(2)}','mymedkitt','Keep me','Body','live','open')`);
  let err = null; try { await d2.exec(readFileSync(R2_FILE, 'utf8')); } catch (e) { err = e; }
  ok('R2 applied a second time does not error', err === null, err && err.message);
  ok('R2 applied twice does not duplicate seeds', (await d2.query(`select count(*)::int n from circle_private.boards`)).rows[0].n === 4);
  ok('R2 applied twice keeps data and does not reset the gate or testers', (await d2.query(`select (select count(*)::int from circle_private.threads) t, (select forum_open from circle_private.config) o, (select cardinality(forum_testers) from circle_private.config) n`)).rows[0] .t === 1
    && (await d2.query(`select forum_open o from circle_private.config`)).rows[0].o === true);
  ok('R2 applied twice leaves functions, grants, constraints and columns identical', same(s1, await snapshot(d2)));
  await grantAudit('after R2 applied twice', d2);
}
{
  const gen = join(here, 'test-circle-r2.mjs'), out = join(here, 'circle-r2-test.generated.sql');
  if (existsSync(gen)) {
    execFileSync('node', [gen], {stdio: 'pipe', env: {...process.env, R2_SQL: R2_FILE}});
    const d3 = await fresh({r1: false});
    let res = null, err = null;
    try { const r = await d3.exec(readFileSync(out, 'utf8')); res = r.flatMap(x => x.rows).map(x => x.result).filter(Boolean); } catch (e) { err = e; }
    ok('the owner\'s rollback-only SQL test runs to its PASS line in PGlite', err === null && res.some(s => /^PASS: circle r2/.test(s)), err ? err.message : sh(res));
    ok('the owner\'s rollback-only SQL test rolls everything back', (await d3.query(`select count(*)::int n from pg_namespace where nspname='circle_private'`)).rows[0].n === 1 && (await d3.query(`select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='circle_private'`)).rows[0].n === 0);
  } else ok('the owner\'s rollback-only SQL test exists', false, 'scripts/sql/test-circle-r2.mjs missing');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
