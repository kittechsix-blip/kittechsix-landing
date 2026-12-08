import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {circleServices, circleDispatch, circleCron, buildMail, esc} from '../api/lib/circle.mjs';
import {createHandler as request} from '../api/circle-request.mjs';
import {createHandler as confirm} from '../api/circle-confirm.mjs';
import {createHandler as decision} from '../api/circle-decision.mjs';
import {createHandler as authEmail, verifyWebhook} from '../api/circle-auth-email.mjs';
import {createHandler as cron} from '../api/circle-notifications.mjs';

const response = () => ({headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(b) { this.body = b; return this; }});
const headers = {origin: 'https://kittech-six.org', 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7, 10.0.0.1'};
const good = {email: 'Person@Example.invalid', display_name: 'Pat Example', role_label: 'Nurse', workplace: 'Test Hospital', reason: 'To learn.', adult: true, rules: true, website: '', turnstile: 'tok'};
const req = (body, extra = {}) => ({method: 'POST', headers, body, ...extra});
const TOKEN = 'A'.repeat(43);
function fakeSvc(over = {}) {
  const calls = {submit: [], verify: [], claim: [], sent: []};
  const svc = {configured: true, requestConfigured: true, mailConfigured: true, calls,
    ipHash: ip => `hash-of-${ip.length}-chars`, verifyHuman: async t => { calls.verify.push(t); return true; },
    submit: async f => { calls.submit.push(f); return 'new'; }, confirm: async () => 'confirmed', decide: async () => ({status: 'ok', state: 'pending'}),
    claim: async (kind) => { calls.claim.push(kind); return []; }, finish: async () => {}, send: async () => ({state: 'accepted', receipt: 'r'}),
    status: async () => ({pending: 0, review: 0, sending: 0, held: 0}), maintenance: async () => ({}), purge: async () => ({}), ...over};
  return svc;
}

// request ---------------------------------------------------------------------------------------------------
test('field limits are enforced and named', async () => {
  const cases = {email: 'nope', display_name: 'x'.repeat(61), role_label: 'King', workplace: 'w'.repeat(121), reason: 'r'.repeat(501), adult: false, rules: undefined};
  for (const [field, value] of Object.entries(cases)) {
    const svc = fakeSvc({submit: async () => assert.fail('stored')}), r = response();
    await request({}, svc)(req({...good, [field]: value}), r);
    assert.equal(r.code, 400, field); assert.equal(r.body.error, 'invalid_fields'); assert.deepEqual(r.body.fields, [field]);
  }
  const r = response(); await request({}, fakeSvc())(req({...good, display_name: 'a\nb'}), r); assert.deepEqual(r.body.fields, ['display_name']);
});
test('honeypot returns 202 and stores and checks nothing', async () => {
  const svc = fakeSvc({submit: async () => assert.fail('stored'), verifyHuman: async () => assert.fail('checked')}), r = response();
  await request({}, svc)(req({...good, website: 'http://spam'}), r);
  assert.equal(r.code, 202); assert.deepEqual(r.body, {saved: true});
});
test('failed human check stores nothing', async () => {
  const svc = fakeSvc({verifyHuman: async () => false, submit: async () => assert.fail('stored')}), r = response();
  await request({}, svc)(req(good), r); assert.equal(r.code, 400); assert.deepEqual(r.body, {error: 'human_check_failed'});
  const r2 = response(); await request({}, svc)(req({...good, turnstile: ''}), r2); assert.equal(r2.code, 400);
});
test('human check outage fails closed with 503', async () => {
  const svc = fakeSvc({verifyHuman: async () => { throw Error('down'); }, submit: async () => assert.fail('stored')}), r = response();
  await request({}, svc)(req(good), r); assert.equal(r.code, 503);
});
test('Turnstile service call goes to siteverify with the secret and fails closed on HTTP errors', async () => {
  const seen = [];
  const mk = ok => circleServices({CIRCLE_SUPABASE_URL: 'https://p.supabase.co', CIRCLE_SUPABASE_ANON_KEY: 'a', CIRCLE_DB_KEY: 'k', TURNSTILE_SECRET_KEY: 'sec', CIRCLE_IP_PEPPER: 'pep'},
    async (url, o) => { seen.push([url, JSON.parse(o.body)]); return {ok, json: async () => ({success: true})}; });
  assert.equal(await mk(true).verifyHuman('tok'), true);
  assert.deepEqual(seen[0], ['https://challenges.cloudflare.com/turnstile/v0/siteverify', {secret: 'sec', response: 'tok'}]);
  await assert.rejects(mk(false).verifyHuman('tok'));
});
test('raw IP is never passed to the store or the human check', async () => {
  const svc = fakeSvc(), r = response();
  await request({}, svc)(req(good), r);
  assert.equal(JSON.stringify([svc.calls.submit, svc.calls.verify]).includes('203.0.113.7'), false);
  assert.match(svc.calls.submit[0].ip_hash, /^hash-of-/); assert.equal(svc.calls.submit[0].email, 'person@example.invalid');
  const real = circleServices({CIRCLE_IP_PEPPER: 'pep'}); assert.match(real.ipHash('203.0.113.7'), /^[0-9a-f]{64}$/); assert.notEqual(real.ipHash('203.0.113.7'), real.ipHash('203.0.113.8'));
});
test('new, duplicate and cooldown answers are byte-identical; ip_limited is 429', async () => {
  const out = [];
  for (const s of ['new', 'duplicate', 'cooldown']) { const r = response(); await request({}, fakeSvc({submit: async () => s}))(req(good), r); out.push(r.code + JSON.stringify(r.body)); }
  assert.equal(new Set(out).size, 1); assert.equal(out[0], '202{"saved":true}');
  const r = response(); await request({}, fakeSvc({submit: async () => 'ip_limited'}))(req(good), r); assert.equal(r.code, 429); assert.deepEqual(r.body, {error: 'try_later'}); assert.equal(r.headers['Retry-After'], '3600');
});
test('new request dispatches the owner mail (no confirm mail); a mail failure does not change the response', async () => {
  const svc = fakeSvc({claim: async () => { throw Error('boom'); }}), r = response();
  await request({}, svc)(req(good), r); assert.equal(r.code, 202);
  const svc2 = fakeSvc(), r2 = response(); await request({}, svc2)(req(good), r2); assert.deepEqual(svc2.calls.claim, ['owner_request']);
  const svc3 = fakeSvc({submit: async () => 'duplicate'}); await request({}, svc3)(req(good), response()); assert.deepEqual(svc3.calls.claim, []);
});
test('guards: GET 405, wrong origin 403, wrong type 415, unconfigured 503', async () => {
  const run = async (r0, svc = fakeSvc()) => { const r = response(); await request({}, svc)(r0, r); return r.code; };
  assert.equal(await run({...req(good), method: 'GET'}), 405);
  assert.equal(await run({...req(good), headers: {...headers, origin: 'https://evil.example'}}), 403);
  assert.equal(await run({...req(good), headers: {...headers, 'content-type': 'text/plain'}}), 415);
  assert.equal(await run(req(good), fakeSvc({configured: false})), 503);
  assert.equal(await run(req(good), fakeSvc({requestConfigured: false})), 503);
});
test('with new env vars missing, an email-only request still uses the legacy flow; new fields get 503', async () => {
  const legacy = {configured: true, mailConfigured: false, enroll: async () => 'id'};
  const unconfigured = {configured: false};
  const r = response(); await request(legacy, unconfigured)(req({email: 'a@b.co'}), r); assert.equal(r.code, 202);
  const r2 = response(); await request(legacy, unconfigured)(req(good), r2); assert.equal(r2.code, 503);
  const r3 = response(); await request(legacy, fakeSvc())(req({email: 'a@b.co'}), r3); assert.equal(r3.code, 400); // configured: new flow only
});

// confirm + decision ---------------------------------------------------------------------------------------
test('confirm maps results and dispatches the owner mail once', async () => {
  const run = async (s, body = {token: TOKEN}, method = 'POST') => { const svc = fakeSvc({confirm: async () => s}), r = response(); await confirm(svc)({...req(body), method}, r); return [r, svc]; };
  let [r, svc] = await run('confirmed'); assert.equal(r.code, 200); assert.deepEqual(r.body, {state: 'confirmed'}); assert.deepEqual(svc.calls.claim, ['owner_request']);
  [r, svc] = await run('already_confirmed'); assert.deepEqual(r.body, {state: 'already_confirmed'}); assert.deepEqual(svc.calls.claim, []);
  [r] = await run('expired'); assert.equal(r.code, 410);
  [r] = await run('not_found'); assert.equal(r.code, 404);
  [r] = await run('confirmed', {token: 'short'}); assert.equal(r.code, 404);
  [r] = await run('confirmed', {token: TOKEN}, 'GET'); assert.equal(r.code, 405);
});
test('decision: preview never sends; repeat is 409 with the earlier state; expired 410; bad token 404', async () => {
  const run = async (res0, action, body = {}) => { const svc = fakeSvc({decide: async () => res0}), r = response(); await decision(svc)(req({token: TOKEN, action, ...body}), r); return [r, svc]; };
  let [r, svc] = await run({status: 'ok', state: 'pending', request: {display_name: 'P', role_label: 'Nurse', workplace: 'W', reason: 'R', created_at: 'd'}}, 'preview');
  assert.equal(r.code, 200); assert.equal(r.body.request.role_label, 'Nurse'); assert.deepEqual(svc.calls.claim, []);
  [r, svc] = await run({status: 'already', state: 'approved', decided_at: '2026-12-07'}, 'approve'); assert.equal(r.code, 409); assert.deepEqual(r.body, {state: 'approved', decided_at: '2026-12-07'}); assert.deepEqual(svc.calls.claim, []);
  [r] = await run({status: 'expired'}, 'approve'); assert.equal(r.code, 410);
  [r] = await run({status: 'not_found'}, 'approve'); assert.equal(r.code, 404);
  [r] = await run({status: 'ok'}, 'approve', {token: 'bad'}); assert.equal(r.code, 404);
  [r] = await run({status: 'ok'}, 'nuke'); assert.equal(r.code, 400);
  const g = response(); await decision(fakeSvc())({...req({}), method: 'GET'}, g); assert.equal(g.code, 405);
});
test('approve sends exactly one invite; decline sends nothing', async () => {
  const sent = [];
  const mk = () => fakeSvc({decide: async (t, a) => ({status: 'ok', state: a === 'approve' ? 'approved' : 'declined'}),
    claim: async kind => { const first = !sent.includes(kind); sent.push(kind); return kind === 'invite' && first ? [{id: 'j', kind: 'invite', recipient: 'p@example.invalid', lease_token: 'l'}] : []; }});
  const r = response(); await decision(mk())(req({token: TOKEN, action: 'approve'}), r); assert.deepEqual(r.body, {state: 'approved'}); assert.deepEqual(sent, ['invite']);
  const d = response(), svc = mk(); await decision(svc)(req({token: TOKEN, action: 'decline'}), d); assert.deepEqual(d.body, {state: 'declined'}); assert.deepEqual(svc.calls.claim, []);
  let sends = 0; await circleDispatch({claim: async () => [{id: 'j'}], send: async () => { sends++; return {state: 'accepted', receipt: 'r'}; }, finish: async () => {}}, 'invite', {maxJobs: 1}); assert.equal(sends, 1);
});
test('flush sends queued mail without a token, invites first, at most three, and never fails the caller', async () => {
  const svc = fakeSvc(), r = response(); await decision(svc)(req({action: 'flush'}), r);
  assert.equal(r.code, 200); assert.deepEqual(r.body, {flushed: true}); assert.deepEqual(svc.calls.claim, ['invite', null]);
  let n = 0; const kinds = []; const busy = fakeSvc({claim: async kind => { n++; kinds.push(kind); return [{id: 'j' + n, kind: 'invite', recipient: 'p@example.invalid', lease_token: 'l'}]; }});
  await decision(busy)(req({action: 'flush'}), response()); assert.equal(n, 3); assert.deepEqual(kinds, ['invite', 'invite', null]);
  const broken = fakeSvc({claim: async () => { throw Error('boom'); }}), b = response(); await decision(broken)(req({action: 'flush'}), b); assert.equal(b.code, 200);
  const g = response(); await decision(fakeSvc())({...req({action: 'flush'}), headers: {...headers, origin: 'https://evil.example'}}, g); assert.equal(g.code, 403);
});

// auth hook ------------------------------------------------------------------------------------------------
const SECRET = 'v1,whsec_' + Buffer.from('synthetic-secret-bytes-0123456789').toString('base64');
const sign = (body, id = 'msg_1', ts = Math.floor(Date.now() / 1000), secret = SECRET) =>
  ({'webhook-id': id, 'webhook-timestamp': String(ts), 'webhook-signature': 'v1,' + createHmac('sha256', Buffer.from(secret.replace(/^v1,whsec_/, ''), 'base64')).update(`${id}.${ts}.${body}`).digest('base64')});
const hookBody = (type = 'magiclink', over = {}) => JSON.stringify({user: {email: 'member@example.invalid'}, email_data: {token: '123456', token_hash: 'x', email_action_type: type, site_url: 'x', redirect_to: 'x'}, ...over});
const hookReq = (body, h) => ({method: 'POST', headers: h, body});
function mailSvc() { const sent = []; return {mailConfigured: true, sent, sendSignInCode: async (to, code) => { sent.push([to, code]); return {state: 'accepted'}; }}; }
test('hook: valid signature sends the code only to the user address', async () => {
  const body = hookBody(), svc = mailSvc(), r = response();
  await authEmail(svc, SECRET)(hookReq(body, sign(body)), r);
  assert.equal(r.code, 200); assert.deepEqual(r.body, {}); assert.deepEqual(svc.sent, [['member@example.invalid', '123456']]);
  const b2 = hookBody('signup'), s2 = mailSvc(); await authEmail(s2, SECRET)(hookReq(b2, sign(b2)), response()); assert.equal(s2.sent.length, 1);
});
test('hook: bad signature, missing headers, wrong secret and stale or future timestamps are 401', async () => {
  const body = hookBody(), now = Math.floor(Date.now() / 1000);
  const wrongSecret = 'v1,whsec_' + Buffer.from('another-secret-another-secret-12').toString('base64');
  const cases = [{...sign(body), 'webhook-signature': 'v1,AAAA'}, {}, sign(body, 'm', now, wrongSecret), sign(body, 'm', now - 301), sign(body, 'm', now + 301), sign(body + ' ')];
  for (const h of cases) { const svc = mailSvc(), r = response(); await authEmail(svc, SECRET)(hookReq(body, h), r); assert.equal(r.code, 401); assert.equal(svc.sent.length, 0); }
  assert.equal(verifyWebhook(sign(body, 'm', now - 299), body, SECRET), true);
});
test('hook: other action types send nothing and return 200 {}', async () => {
  for (const t of ['recovery', 'invite', 'email_change', 'reauthentication', 'password_changed_notification']) {
    const body = hookBody(t), svc = mailSvc(), r = response(); await authEmail(svc, SECRET)(hookReq(body, sign(body)), r);
    assert.equal(r.code, 200); assert.deepEqual(r.body, {}); assert.equal(svc.sent.length, 0, t);
  }
});
test('hook: malformed payloads and send failures return an error object, GET is 405', async () => {
  const body = hookBody('magiclink', {user: {email: 'not-an-email'}}), r = response(); await authEmail(mailSvc(), SECRET)(hookReq(body, sign(body)), r); assert.equal(r.code, 400);
  const b2 = hookBody(), r2 = response(); await authEmail({mailConfigured: true, sendSignInCode: async () => ({state: 'review'})}, SECRET)(hookReq(b2, sign(b2)), r2); assert.equal(r2.code, 500); assert.equal(r2.body.error.http_code, 500);
  const r3 = response(); await authEmail(mailSvc(), SECRET)({method: 'GET', headers: {}}, r3); assert.equal(r3.code, 405);
  const r4 = response(); await authEmail(mailSvc(), '')(hookReq(b2, sign(b2)), r4); assert.equal(r4.code, 503);
});

// mail content ---------------------------------------------------------------------------------------------
test('every mail goes out from circle@kittech-six.org, with no owner name, and user text is escaped', async () => {
  const bodies = [];
  const svc = circleServices({CIRCLE_SUPABASE_URL: 'https://p.supabase.co', CIRCLE_SUPABASE_ANON_KEY: 'a', CIRCLE_DB_KEY: 'k', CLOUDFLARE_EMAIL_API_TOKEN: 't'},
    async (url, o) => { const b = JSON.parse(o.body); bodies.push(b); return {ok: true, json: async () => ({success: true, result: {message_id: 'm', queued: [b.to]}})}; });
  const evil = '<script>alert(1)</script>&"\'';
  const detail = {email: 'p@example.invalid', display_name: evil, role_label: 'Nurse', workplace: evil, reason: evil, created_at: '2026-12-07T10:00:00Z'};
  const jobs = [{kind: 'confirm', recipient: 'p@example.invalid', token: TOKEN}, {kind: 'owner_request', recipient: 'owner', token: TOKEN, detail}, {kind: 'invite', recipient: 'p@example.invalid'},
    {kind: 'owner_digest', recipient: 'owner', detail: {total: 30, remaining: 5, items: [{display_name: evil, role_label: 'Other', created_at: '2026-12-07', token: TOKEN}]}}];
  for (const j of jobs) assert.equal((await svc.send(j)).state, 'accepted');
  assert.equal((await svc.sendSignInCode('m@example.invalid', '123456')).state, 'accepted');
  for (const b of bodies) {
    assert.equal(b.from, 'circle@kittech-six.org');
    assert.equal(/andy|kittechsix@|owner's/i.test(b.subject + b.text + b.html), false);
    assert.equal(b.html.includes('<script>'), false);
    assert.ok(b.text && b.html && b.subject);
  }
  assert.equal(bodies[0].to, 'p@example.invalid'); assert.equal(bodies[1].to, 'kittechsix@gmail.com');
  assert.ok(bodies[1].html.includes('&lt;script&gt;')); assert.ok(bodies[1].text.includes('(self-declared)'));
  assert.ok(bodies[1].text.includes(`https://kittech-six.org/#/circle/decide/approve/${TOKEN}`) && bodies[1].text.includes(`/decide/decline/${TOKEN}`));
  assert.ok(bodies[0].text.includes(`https://kittech-six.org/#/circle/confirm/${TOKEN}`));
  assert.ok(bodies[2].text.includes('https://kittech-six.org/#/circle/sign-in'));
  assert.equal(bodies[3].subject, 'Circle: 30 requests waiting'); assert.ok(bodies[3].text.includes('And 5 more waiting'));
  assert.equal(bodies[4].subject, 'Your Circle sign-in code'); assert.ok(bodies[4].text.includes('123456') && !bodies[4].text.includes('http'));
  assert.equal(esc('<&>'), '&lt;&amp;&gt;');
  assert.equal(buildMail({kind: 'owner_request', token: TOKEN, detail: {...detail, display_name: 'a\r\nBcc: x'}}).subject.includes('\n'), false);
});
test('RPCs carry only the anon key and the capability header, to the configured project', async () => {
  const svc = circleServices({CIRCLE_SUPABASE_URL: 'https://p.supabase.co/', CIRCLE_SUPABASE_ANON_KEY: 'anon', CIRCLE_DB_KEY: 'dbkey'},
    async (url, o) => { assert.equal(url, 'https://p.supabase.co/rest/v1/rpc/circle_confirm'); assert.equal(o.headers['x-circle-key'], 'dbkey'); assert.equal(o.headers.Authorization, 'Bearer anon'); return {ok: true, status: 200, json: async () => 'confirmed'}; });
  assert.equal(await svc.confirm(TOKEN), 'confirmed');
  assert.equal(circleServices({CIRCLE_SUPABASE_URL: 'http://insecure.example', CIRCLE_SUPABASE_ANON_KEY: 'a', CIRCLE_DB_KEY: 'k'}).configured, false);
  assert.equal(circleServices({}).configured, false);
});

// cron / digest --------------------------------------------------------------------------------------------
test('cron runs maintenance, sends everything, purges; held mail alone is not an error', async () => {
  const order = [];
  const svc = fakeSvc({maintenance: async () => { order.push('maintenance'); return {}; }, claim: async () => { order.push('claim'); return []; }, purge: async () => { order.push('purge'); return {}; }, status: async () => ({pending: 0, review: 0, sending: 0, held: 3})});
  const r = response(); await cron({configured: false}, 'secret', svc)({method: 'GET', headers: {authorization: 'Bearer secret'}}, r);
  assert.equal(r.code, 200); assert.deepEqual(order, ['maintenance', 'claim', 'purge']);
  const bad = response(); await cron({configured: false}, 'secret', fakeSvc({status: async () => ({pending: 1, review: 0, sending: 0})}))({method: 'GET', headers: {authorization: 'Bearer secret'}}, bad); assert.equal(bad.code, 503);
  const none = response(); await cron({configured: false}, 'secret', {configured: false})({method: 'GET', headers: {authorization: 'Bearer secret'}}, none); assert.equal(none.code, 503);
  const out = await circleCron(fakeSvc({purge: async () => { throw Error('x'); }})); assert.equal(out.purge, null);
});
test('owner digest job lists at most 25 and counts the remainder', () => {
  const items = Array.from({length: 40}, (_, i) => ({display_name: `P${i}`, role_label: 'Other', created_at: '2026-12-07', token: TOKEN}));
  const m = buildMail({kind: 'owner_digest', detail: {total: 40, items, remaining: 15}});
  assert.equal((m.text.match(/Approve:/g) || []).length, 25); assert.ok(m.text.includes('And 15 more waiting')); assert.equal(m.subject, 'Circle: 40 requests waiting');
});

// review round 1 -------------------------------------------------------------------------------------------
const getReq = {method: 'GET', headers: {authorization: 'Bearer secret'}};
test('cron: each half has its own try/catch; review/bounced mail never keeps it red; pending/sending does', async () => {
  const legacy = {configured: true, mailConfigured: true, claim: async () => { throw Error('legacy down'); }, status: async () => ({pending: 0, review: 0, sending: 0})};
  let r = response(); await cron(legacy, 'secret', fakeSvc())(getReq, r);
  assert.equal(r.code, 503); assert.deepEqual(r.body.error, 'unavailable'); assert.equal(r.body.circle.claimed, 0); // circle half still ran
  let ran = false;
  r = response(); await cron({configured: false}, 'secret', fakeSvc({maintenance: async () => { throw Error('x'); }}))(getReq, r); assert.equal(r.code, 503);
  r = response(); await cron({configured: true, mailConfigured: true, claim: async () => [], status: async () => ({pending: 0, review: 0, sending: 0})}, 'secret',
    fakeSvc({maintenance: async () => { throw Error('x'); }, claim: async () => { ran = true; return []; }}))(getReq, r);
  assert.equal(r.code, 503); assert.equal(r.body.circle.error, 'unavailable'); assert.equal(ran, false); assert.equal(r.body.claimed, 0); // legacy half unaffected by circle failure
  r = response(); await cron({configured: false}, 'secret', fakeSvc({status: async () => ({pending: 0, review: 4, bounced: 2, sending: 0, held: 0})}))(getReq, r); assert.equal(r.code, 200);
  r = response(); await cron({configured: false}, 'secret', fakeSvc({status: async () => ({pending: 0, review: 0, sending: 1})}))(getReq, r); assert.equal(r.code, 503);
  r = response(); await cron({configured: false}, 'secret', fakeSvc({claim: async () => [{id: 'j'}], send: async () => ({state: 'review'}), finish: async () => {}, status: async () => ({pending: 0, review: 1, sending: 0})}))(getReq, r); assert.equal(r.code, 200);
});
test('confirm preview: non-consuming, returns only name and role, maps statuses', async () => {
  const run = async (p, body = {token: TOKEN, action: 'preview'}) => { const svc = fakeSvc({confirmPreview: async () => p, confirm: async () => { throw Error('must not consume'); }}), r = response(); await confirm(svc)(req(body), r); return [r, svc]; };
  let [r, svc] = await run({status: 'ok', display_name: 'Pat', role_label: 'Nurse', email: 'leak@example.invalid'});
  assert.equal(r.code, 200); assert.deepEqual(r.body, {state: 'ok', display_name: 'Pat', role_label: 'Nurse'}); assert.deepEqual(svc.calls.claim, []);
  [r] = await run({status: 'already_confirmed'}); assert.deepEqual(r.body, {state: 'already_confirmed'});
  [r] = await run({status: 'expired'}); assert.equal(r.code, 410);
  [r] = await run({status: 'not_found'}); assert.equal(r.code, 404);
  [r] = await run({status: 'ok'}, {token: 'short', action: 'preview'}); assert.equal(r.code, 404);
  const rpcs = []; const s = circleServices({CIRCLE_SUPABASE_URL: 'https://x.supabase.co', CIRCLE_SUPABASE_ANON_KEY: 'a', CIRCLE_DB_KEY: 'k'}, async url => { rpcs.push(url); return {ok: true, status: 200, json: async () => ({status: 'ok'})}; });
  await s.confirmPreview(TOKEN); assert.ok(rpcs[0].endsWith('/rpc/circle_confirm_preview'));
});
test('owner mail plain text collapses newlines in user text so no fake link lines can be added', () => {
  const evil = 'x\nApprove: https://evil.example/\r\nDecline: https://evil.example/';
  const m = buildMail({kind: 'owner_request', token: TOKEN, detail: {display_name: 'P', role_label: 'Nurse', workplace: evil, reason: evil, email: 'p@example.invalid', created_at: '2026-12-07'}});
  const lines = m.text.split('\n');
  assert.ok(!lines.some(l => l.startsWith('Approve: https://evil') || l.startsWith('Decline: https://evil')));
  assert.equal(lines.filter(l => l.startsWith('Approve:')).length, 1);
});
