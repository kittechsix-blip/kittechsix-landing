import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {compileSrc} from './helpers/compile-src.mjs';

const dir = compileSrc();
const forum = await import(pathToFileURL(`${dir}/utils/circle-forum.js`).href);
const {CIRCLE_SUPABASE_URL, CIRCLE_SUPABASE_ANON_KEY} = await import(pathToFileURL(`${dir}/utils/circle-config.js`).href);

const store = new Map();
globalThis.localStorage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k)};
const signIn = () => store.set('circle.session.v1', JSON.stringify({accessToken: 'member-token', refreshToken: 'r', expiresAt: Math.floor(Date.now() / 1000) + 3600, userId: 'u', email: 'u@example.invalid'}));
const signOutLocal = () => store.clear();
const ID = '11111111-1111-4111-8111-111111111111';

function stub(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({url: String(url), headers: init.headers, body, name: String(url).split('/rpc/')[1]});
    const r = handler(calls.at(-1));
    return {ok: r.status === undefined || r.status < 300, status: r.status ?? 200, text: async () => (r.raw !== undefined ? r.raw : JSON.stringify(r.json ?? null))};
  };
  return calls;
}
const page = (items = [], over = {}) => ({open: true, items, next: null, ...over});

test('public reads use the anon key when signed out; the session token when signed in', async () => {
  signOutLocal();
  let calls = stub(() => ({json: page()}));
  await forum.forumBoards();
  assert.equal(calls[0].url, `${CIRCLE_SUPABASE_URL}/rest/v1/rpc/forum_boards`);
  assert.equal(calls[0].headers.Authorization, `Bearer ${CIRCLE_SUPABASE_ANON_KEY}`);
  assert.equal(calls[0].headers.apikey, CIRCLE_SUPABASE_ANON_KEY);
  signIn(); calls = stub(() => ({json: page()}));
  await forum.forumBoards();
  assert.equal(calls[0].headers.Authorization, 'Bearer member-token');
});
test('every read sends the documented parameter names', async () => {
  signOutLocal();
  const calls = stub(() => ({json: page()}));
  await forum.forumThreads({board: 'ideas', kind: 'challenge', consultRef: 'svt#svt-valsalva', limit: 10, before: {at: '2026-12-08T00:00:00Z', id: ID}});
  await forum.forumThread(ID, {limit: 5, after: {at: 'x', id: ID}});
  await forum.forumWaiting({limit: 3});
  await forum.forumState();
  assert.deepEqual(calls[0].body, {p_board: 'ideas', p_before_at: '2026-12-08T00:00:00Z', p_before_id: ID, p_limit: 10, p_kind: 'challenge', p_consult_ref: 'svt#svt-valsalva'});
  assert.deepEqual(calls[1].body, {p_id: ID, p_after_at: 'x', p_after_id: ID, p_limit: 5});
  assert.deepEqual(calls[2].body, {p_limit: 3, p_after_at: null, p_after_id: null});
  assert.deepEqual(calls.map(c => c.name), ['forum_threads', 'forum_thread', 'forum_waiting', 'forum_state']);
  assert.deepEqual(calls[3].body, {});
});
test('a closed forum reads as open:false with no items', async () => {
  signOutLocal(); stub(() => ({json: {open: false, items: [], next: null}}));
  assert.deepEqual(await forum.forumThreads(), {open: false, items: [], next: null});
  stub(() => ({json: {open: false, can_post: false, is_moderator: false}}));
  assert.deepEqual(await forum.forumState(), {open: false, can_post: false, is_moderator: false});
});
test('a failed or malformed read is null (fail closed), never an empty open forum', async () => {
  signOutLocal();
  for (const h of [() => ({status: 404, json: {message: 'Could not find the function'}}), () => ({status: 500, raw: 'oops'}), () => ({json: {nope: 1}}), () => ({raw: ''})]) {
    stub(h);
    assert.equal(await forum.forumBoards(), null);
    assert.equal(await forum.forumWaiting(), null);
  }
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.equal(await forum.forumThread(ID), null);
});
test('forumState fails closed on any error', async () => {
  signOutLocal();
  stub(() => ({status: 404, json: {}}));
  assert.deepEqual(await forum.forumState(), {open: false, can_post: false, is_moderator: false});
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.deepEqual(await forum.forumState(), {open: false, can_post: false, is_moderator: false});
});
test('writes need a session and never call the network without one', async () => {
  signOutLocal();
  const calls = stub(() => ({json: {}}));
  const results = [await forum.postThread({board: 'ideas', appTag: 'mymedkitt', title: 'abc', body: 'x'}), await forum.postReply(ID, 'x'), await forum.vote(ID, true),
    await forum.report('thread', ID, ''), await forum.deleteOwn('thread', ID), await forum.modDecide('thread', ID, 'approve'), await forum.modSetStatus(ID, 'planned'), await forum.modSetReview(ID, 'received')];
  for (const r of results) assert.deepEqual(r, {ok: false, error: 'signed_out'});
  assert.equal(await forum.modQueue(), null);
  assert.equal(calls.length, 0);
});
test('postThread sends p_ parameters with the session bearer and shapes the reply', async () => {
  signIn();
  const calls = stub(() => ({json: {id: ID, state: 'pending', hold_reason_plain: 'Your first post waits for the owner to read it.'}}));
  const r = await forum.postThread({board: 'cases-and-medicine', kind: 'challenge', appTag: 'mymedkitt', consultRef: 'svt#svt-valsalva', sourceRef: 'https://example.invalid/x', title: 'Challenge this step', body: 'Why?'});
  assert.deepEqual(calls[0].body, {p_board: 'cases-and-medicine', p_kind: 'challenge', p_app_tag: 'mymedkitt', p_consult_ref: 'svt#svt-valsalva', p_source_ref: 'https://example.invalid/x', p_title: 'Challenge this step', p_body: 'Why?'});
  assert.equal(calls[0].headers.Authorization, 'Bearer member-token');
  assert.deepEqual(r, {ok: true, id: ID, state: 'pending', holdReasonPlain: 'Your first post waits for the owner to read it.'});
  stub(() => ({json: {id: ID, state: 'live', hold_reason_plain: null}}));
  assert.deepEqual(await forum.postReply(ID, 'hi'), {ok: true, id: ID, state: 'live', holdReasonPlain: null});
  const c2 = stub(() => ({json: {id: ID, state: 'live', hold_reason_plain: null}}));
  await forum.postThread({board: 'ideas', appTag: 'my-vertigo-app', title: 'abc', body: 'x'});
  assert.deepEqual([c2[0].body.p_kind, c2[0].body.p_consult_ref, c2[0].body.p_source_ref], ['discussion', null, null]);
});
test('database errors map to typed codes', async () => {
  signIn();
  for (const code of ['forum_closed', 'unauthorized', 'not_a_member', 'not_found', 'not_allowed', 'bad_state', 'invalid_fields', 'rate_limited', 'already_reported']) {
    stub(() => ({status: 400, json: {code: 'P0001', message: code, details: null}}));
    assert.deepEqual(await forum.postReply(ID, 'x'), {ok: false, error: code}, code);
  }
  stub(() => ({status: 400, json: {code: '22023', message: 'screen_flagged', details: 'This post was held for a moderator because it may contain a phone number.'}}));
  assert.deepEqual(await forum.report('thread', ID, 'call'), {ok: false, error: 'screen_flagged', detail: 'This post was held for a moderator because it may contain a phone number.'});
  stub(() => ({status: 401, json: {message: 'JWT expired'}}));
  assert.deepEqual(await forum.vote(ID, true), {ok: false, error: 'unauthorized'});
  stub(() => ({status: 500, raw: '<html>'}));
  assert.deepEqual(await forum.vote(ID, true), {ok: false, error: 'unknown'});
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.deepEqual(await forum.deleteOwn('reply', ID), {ok: false, error: 'network'});
});
test('a malformed success body is an error, not a success', async () => {
  signIn();
  stub(() => ({json: {state: 'live'}}));
  assert.deepEqual(await forum.postThread({board: 'ideas', appTag: 'mymedkitt', title: 'abc', body: 'x'}), {ok: false, error: 'unknown'});
  stub(() => ({json: null}));
  assert.deepEqual(await forum.vote(ID, true), {ok: false, error: 'unknown'});
});
test('vote, report, delete and the moderator calls send the documented parameters', async () => {
  signIn();
  let calls = stub(() => ({json: {state: 'live', hold_reason_plain: null, voted: true, vote_count: 3}}));
  assert.deepEqual(await forum.vote(ID, true), {ok: true, voted: true, voteCount: 3});
  assert.deepEqual(calls[0].body, {p_thread_id: ID, p_on: true});
  calls = stub(() => ({json: {state: 'received', hold_reason_plain: null}}));
  assert.deepEqual(await forum.report('reply', ID, 'rude'), {ok: true});
  assert.deepEqual(calls[0].body, {p_target_kind: 'reply', p_target_id: ID, p_reason: 'rude'});
  calls = stub(() => ({json: {state: 'removed', hold_reason_plain: null}}));
  assert.deepEqual(await forum.deleteOwn('thread', ID), {ok: true});
  assert.deepEqual(calls[0].body, {p_target_kind: 'thread', p_target_id: ID});
  calls = stub(() => ({json: {state: 'live'}}));
  assert.deepEqual(await forum.modDecide('thread', ID, 'approve'), {ok: true, state: 'live'});
  assert.deepEqual(calls[0].body, {p_target_kind: 'thread', p_target_id: ID, p_action: 'approve'});
  calls = stub(() => ({json: {state: 'live', status: 'planned'}}));
  await forum.modSetStatus(ID, 'planned'); assert.deepEqual(calls[0].body, {p_thread_id: ID, p_status: 'planned'});
  await forum.modSetReview(ID, 'under_review'); assert.deepEqual(calls[1].body, {p_thread_id: ID, p_review_status: 'under_review'});
  calls = stub(() => ({json: page([{id: ID}], {next: {at: 'a', id: ID}})}));
  assert.deepEqual(await forum.modQueue({at: 'b', id: ID}, 10), {open: true, items: [{id: ID}], next: {at: 'a', id: ID}});
  assert.deepEqual(calls[0].body, {p_limit: 10, p_after_at: 'b', p_after_id: ID});
});
test('no call ever carries a service key, and every URL stays on the Circle project', async () => {
  signIn();
  const calls = stub(() => ({json: page()}));
  await forum.forumBoards(); await forum.postReply(ID, 'x'); await forum.modQueue();
  for (const c of calls) {
    assert.ok(c.url.startsWith(CIRCLE_SUPABASE_URL + '/rest/v1/rpc/'));
    assert.ok(Object.keys(c.headers).every(h => ['Content-Type', 'apikey', 'Authorization'].includes(h)));
    assert.ok(!('x-circle-key' in c.headers));
  }
});
test('safeSourceUrl accepts only parseable http(s) links', () => {
  assert.equal(forum.safeSourceUrl('https://example.invalid/a?b=1'), 'https://example.invalid/a?b=1');
  assert.equal(forum.safeSourceUrl('http://example.invalid'), 'http://example.invalid/');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'ftp://example.invalid', 'example.invalid', 'https://', '', null, undefined, 'https://x.invalid/' + 'a'.repeat(300)]) assert.equal(forum.safeSourceUrl(bad), null, String(bad));
  assert.equal(forum.FORUM_LINK_REL, 'nofollow ugc noopener');
});
test('isConsultRef matches the database check', () => {
  for (const ok of ['svt', 'svt#svt-valsalva', 'a-b#c-d']) assert.ok(forum.isConsultRef(ok), ok);
  for (const bad of ['SVT', 'svt#', '#x', 'svt#a#b', 'svt valsalva', '', 'a'.repeat(81)]) assert.ok(!forum.isConsultRef(bad), bad);
});

test('a read with a stale token is retried once as a visitor; a write with a stale token is not retried', async () => {
  signIn();
  const calls = stub(c => (c.headers.Authorization === 'Bearer member-token' ? {status: 401, json: {message: 'JWT expired'}} : {json: page([{id: 'x'}])}));
  const r = await forum.forumBoards();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].headers.Authorization, 'Bearer member-token');
  assert.equal(calls[1].headers.Authorization, `Bearer ${CIRCLE_SUPABASE_ANON_KEY}`);
  assert.deepEqual(r, {open: true, items: [{id: 'x'}], next: null});
  const w = stub(() => ({status: 401, json: {message: 'JWT expired'}}));
  const res = await forum.postReply(ID, 'hi');
  assert.equal(w.length, 1);
  assert.deepEqual(res, {ok: false, error: 'unauthorized'});
  // a read with no session never retries
  signOutLocal();
  const n = stub(() => ({status: 401, json: {}}));
  assert.equal(await forum.forumBoards(), null);
  assert.equal(n.length, 1);
});
