import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {compileSrc} from './helpers/compile-src.mjs';

const dir = compileSrc();
const L = await import(pathToFileURL(`${dir}/utils/circle-shell-logic.js`).href);
const th = (id, o = {}) => ({id, board: 'ideas', kind: 'discussion', app_tag: 'mymedkitt', consult_ref: null, source_ref: null, title: 'Test thread', body: 'Test body.', status: 'open', review_status: null, reply_count: 0, vote_count: 0, created_at: '2026-12-01T12:00:00Z', first_reply_at: null, last_activity_at: '2026-12-01T12:00:00Z', author: null, mine: false, voted: false, held: null, ...o});
const titles = {'consult-a': 'Consult A', 'consult-b': 'Consult B'};
const ctx = {boardTitle: s => ({ideas: 'Ideas', 'content-requests': 'Content Requests'})[s] ?? s, consultTitle: ref => titles[ref.split('#')[0]] ?? null};

test('relativeDate: today, yesterday, N days ago, then a date; bad input is empty', () => {
  const now = new Date(2026, 11, 8, 15, 0).getTime();
  assert.equal(L.relativeDate(new Date(2026, 11, 8, 1, 0).toISOString(), now), 'today');
  assert.equal(L.relativeDate(new Date(2026, 11, 7, 23, 0).toISOString(), now), 'yesterday');
  assert.equal(L.relativeDate(new Date(2026, 11, 5, 9, 0).toISOString(), now), '3 days ago');
  assert.match(L.relativeDate(new Date(2026, 9, 1, 9, 0).toISOString(), now), /2026/);
  assert.equal(L.relativeDate('not a date', now), '');
});

test('matchesQuery: every word must match title, body, board, app or consult title', () => {
  const t = th('1', {title: 'Alpha idea', body: 'About beta.', consult_ref: 'consult-a#step', app_tag: 'my-vertigo-app'});
  for (const q of ['alpha', 'BETA', 'ideas', 'vertigo', 'consult a', 'alpha beta ideas consult']) assert.ok(L.matchesQuery(t, q, ctx), q);
  for (const q of ['gamma', 'alpha gamma', 'consult zeta']) assert.ok(!L.matchesQuery(t, q, ctx), q);
  assert.ok(L.matchesQuery(t, '   ', ctx));
});

test('toolbarFor: members and visitors get different keys', () => {
  assert.deepEqual(L.toolbarFor(true).map(t => t.label), ['Circle', 'Start a thread', 'Requests', 'You']);
  assert.deepEqual(L.toolbarFor(false).map(t => t.label), ['Circle', 'Requests', 'Ask to join', 'Sign in']);
  assert.deepEqual(L.toolbarFor(true, false).map(t => t.label), ['Circle', 'Requests', 'You']);
  assert.deepEqual(L.toolbarFor(false).map(t => t.href), ['#/circle', '#/circle/requests', '#/circle/request', '#/circle/sign-in']);
});

test('ledger: totals, stage counts and filter use only what is loaded', () => {
  const items = [th('1', {vote_count: 3, consult_ref: 'consult-a'}), th('2', {status: 'planned', vote_count: 2, consult_ref: 'consult-a#x'}), th('3', {status: 'shipped', consult_ref: 'unknown-id'}), th('4', {status: 'building', vote_count: 1, consult_ref: 'consult-b'})];
  assert.deepEqual(L.ledgerTotals(items, id => titles[id] ?? null), {requests: 4, votes: 6, consults: 2});
  assert.deepEqual(L.stageCounts(items), {all: 4, open: 1, planned: 1, building: 1, shipped: 1});
  assert.deepEqual(L.filterStage(items, 'planned').map(t => t.id), ['2']);
  assert.equal(L.filterStage(items, 'all').length, 4);
});

test('ledger: grouped by app, then consult; "not about one consult" last; votes and counts add up', () => {
  const items = [
    th('1', {consult_ref: 'consult-a', vote_count: 1}), th('2', {consult_ref: 'consult-b', vote_count: 5}), th('3', {vote_count: 9}),
    th('4', {app_tag: 'my-vertigo-app', consult_ref: 'consult-a', vote_count: 2}), th('5', {consult_ref: 'consult-b', vote_count: 2}),
  ];
  const g = L.groupRequests(items, id => titles[id] ?? null);
  assert.deepEqual(g.map(a => a.name), ['myMedKitt', 'my-vertigo-app']);
  const med = g[0];
  assert.equal(med.requests, 4); assert.equal(med.votes, 17);
  assert.deepEqual(med.consults.map(c => c.title), ['Consult B', 'Consult A', null]);
  assert.deepEqual(med.consults[0].items.map(t => t.id), ['2', '5']);
  assert.equal(med.consults.at(-1).votes, 9);
});
