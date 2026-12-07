// A stand-in for the Circle project's REST and auth endpoints, used by the browser checks. It answers with the jsonb shapes that
// scripts/sql/2026-12-08-circle-r2-forum.sql returns, and follows its rules (gate, first-post hold, screen, reports, transitions).
// It is a test double: it proves the pages cope with those shapes, not that the SQL behaves.
import { randomUUID } from 'node:crypto';

export const SUPABASE = 'https://ocpcxnayfxszzwiwvmqr.supabase.co';
export const USERS = {
  'tok-mod': { id: 'u-mod', display_name: 'Owner', role_label: 'Physician', mod: true, approved: true },
  'tok-sam': { id: 'u-sam', display_name: 'Sam', role_label: 'Resident or fellow', mod: false, approved: true },
  'tok-newt': { id: 'u-newt', display_name: 'Newt', role_label: 'Nurse', mod: false, approved: false },
  'tok-xss': { id: 'u-xss', display_name: '<img src=x onerror=window.__xss=1>', role_label: 'Student', mod: false, approved: true },
  'tok-out': { id: 'u-out', display_name: 'Outsider', role_label: 'Nurse', mod: false, approved: true, tester: false },
};
const BOARDS = [['cases-and-medicine', 'Cases and Medicine', 1, false], ['using-the-apps', 'Using the Apps', 2, false], ['ideas', 'Ideas', 3, true], ['content-requests', 'Content Requests', 4, true]];
const PHONE = /(^|[^0-9])\(?[0-9]{3}\)?[ .-]?[0-9]{3}[ .-][0-9]{4}([^0-9]|$)/;
const screen = (t) => (PHONE.test(t ?? '') ? ['phone'] : []);
const PLAIN = 'This post was held for a moderator because it may contain a phone number. Posts here must not identify a patient: no names, dates, ages over 89, contact details or record numbers. If it is fine as written, the moderator will release it.';

export function makeBackend({ gate = 'open', mode = 'live', delay = {} } = {}) {
  // gate: 'open' (everyone listed is admitted) | 'closed'; mode: live | notfound | 401 | network | closedjson
  const s = { gate, mode, threads: [], replies: [], votes: new Set(), reports: [], clock: Date.parse('2026-12-08T10:00:00Z'), calls: [], delay, tick() { return new Date((this.clock += 60000)).toISOString(); } };
  const user = (auth) => USERS[(auth ?? '').replace('Bearer ', '')] ?? null;
  const admitted = (u) => s.gate === 'open' && (!!u && (u.mod || u.tester !== false));
  const err = (status, message, details) => ({ status, body: { code: 'X', message, details: details ?? null, hint: null } });
  const author = (id) => { const u = Object.values(USERS).find((x) => x.id === id); return u ? { display_name: u.display_name, role_label: u.role_label } : null; };
  const liveReplies = (t) => s.replies.filter((r) => r.thread_id === t.id && r.state === 'live');
  const held = (x) => (x.state === 'pending' ? (x.hold === 'first_post' ? 'awaiting_first_post_review' : 'awaiting_review') : null);
  const item = (t, v) => ({
    id: t.id, board: t.board, kind: t.kind, app_tag: t.app_tag, consult_ref: t.consult_ref, source_ref: t.source_ref, title: t.title, body: t.body,
    status: t.status, review_status: t.review_status, reply_count: liveReplies(t).length, vote_count: [...s.votes].filter((k) => k.startsWith(t.id + '|')).length,
    created_at: t.created_at, first_reply_at: liveReplies(t)[0]?.created_at ?? null,
    last_activity_at: [t.created_at, ...liveReplies(t).map((r) => r.created_at)].sort().at(-1),
    author: author(t.author_id), mine: !!v && t.author_id === v.id, voted: !!v && s.votes.has(t.id + '|' + v.id), held: held(t),
  });
  const visible = (t, v) => t.state === 'live' || (t.state === 'pending' && v && t.author_id === v.id);
  const page = (items, next = null) => ({ open: true, items, next });
  const closedPage = { open: false, items: [], next: null };
  const need = (u) => { if (!u) return err(401, 'unauthorized'); if (!admitted(u)) return err(403, 'forum_closed'); return null; };

  function rpc(name, a, v) {
    const find = (id) => s.threads.find((t) => t.id === id);
    switch (name) {
      case 'circle_me': return v ? { ok: { display_name: v.display_name, role_label: v.role_label, status: 'active' } } : err(401, 'unauthorized');
      case 'is_moderator': return { ok: !!v?.mod };
      case 'circle_mod_requests': return { ok: [] };
      case 'forum_state': return { ok: { open: admitted(v), can_post: admitted(v) && !!v, is_moderator: !!v?.mod } };
      case 'forum_boards': if (!admitted(v)) return { ok: closedPage };
        return { ok: page(BOARDS.map(([slug, title, position, has]) => { const ts = s.threads.filter((t) => t.board === slug && t.state === 'live'); return { slug, title, position, has_status: has, thread_count: ts.length, waiting_count: ts.filter((t) => liveReplies(t).length === 0).length }; })) };
      case 'forum_threads': { if (!admitted(v)) return { ok: closedPage };
        let ts = s.threads.filter((t) => visible(t, v) && (!a.p_board || t.board === a.p_board) && (!a.p_kind || t.kind === a.p_kind) && (!a.p_consult_ref || t.consult_ref === a.p_consult_ref));
        ts = ts.map((t) => item(t, v)).sort((x, y) => (x.last_activity_at < y.last_activity_at ? 1 : -1));
        const lim = Math.min(a.p_limit ?? 20, 50); const cut = a.p_before_at ? ts.filter((t) => t.last_activity_at < a.p_before_at) : ts;
        const shown = cut.slice(0, lim); return { ok: page(shown, cut.length > lim ? { at: shown.at(-1).last_activity_at, id: shown.at(-1).id } : null) }; }
      case 'forum_thread': { if (!admitted(v)) return { ok: closedPage };
        const t = find(a.p_id); if (!t || !visible(t, v)) return { ok: page([]) };
        const rs = s.replies.filter((r) => r.thread_id === t.id && (r.state === 'live' || (r.state === 'pending' && v && r.author_id === v.id))).sort((x, y) => (x.created_at < y.created_at ? -1 : 1));
        return { ok: page([{ ...item(t, v), replies: rs.map((r) => ({ id: r.id, body: r.body, created_at: r.created_at, author: author(r.author_id), mine: !!v && r.author_id === v.id, held: held(r) })) }]) }; }
      case 'forum_waiting': { if (!admitted(v)) return { ok: closedPage };
        const ts = s.threads.filter((t) => t.state === 'live' && liveReplies(t).length === 0).sort((x, y) => (x.created_at < y.created_at ? -1 : 1));
        const lim = Math.min(a.p_limit ?? 20, 50); const shown = ts.slice(0, lim); return { ok: page(shown.map((t) => item(t, v)), ts.length > lim ? { at: shown.at(-1).created_at, id: shown.at(-1).id } : null) }; }
      case 'forum_post_thread': { const e = need(v); if (e) return e;
        const title = (a.p_title ?? '').trim(), body = (a.p_body ?? '').trim(), board = BOARDS.find((b) => b[0] === a.p_board);
        const kind = a.p_kind || 'discussion';
        if (!board || title.length < 3 || title.length > 140 || !body || body.length > 5000 || !['mymedkitt', 'my-vertigo-app'].includes(a.p_app_tag)
          || (a.p_source_ref && !/^https?:\/\/\S+$/.test(a.p_source_ref)) || (a.p_consult_ref && !/^[a-z0-9-]{1,80}(#[a-z0-9-]{1,80})?$/.test(a.p_consult_ref))
          || (kind === 'challenge' && (a.p_board !== 'cases-and-medicine' || !a.p_consult_ref || !a.p_source_ref))) return err(400, 'invalid_fields');
        const flags = [...screen(title), ...screen(body), ...screen(a.p_source_ref)];
        let state = 'live', hold = null;
        if (!v.approved && !v.mod) { state = 'pending'; hold = 'first_post'; } else if (flags.length) { state = 'pending'; hold = 'screen'; }
        const t = { id: randomUUID(), board: a.p_board, author_id: v.id, kind, app_tag: a.p_app_tag, consult_ref: a.p_consult_ref || null, source_ref: a.p_source_ref || null, title, body, state, hold, status: board[3] ? 'open' : null, review_status: kind === 'challenge' ? 'received' : null, created_at: s.tick() };
        s.threads.push(t);
        return { ok: { id: t.id, state, hold_reason_plain: hold === 'first_post' ? 'Your first post waits for the owner to read it. It will appear once it is approved.' : hold === 'screen' ? PLAIN : null } }; }
      case 'forum_post_reply': { const e = need(v); if (e) return e;
        const t = find(a.p_thread_id); if (!t || t.state !== 'live') return err(404, 'not_found');
        const body = (a.p_body ?? '').trim(); if (!body) return err(400, 'invalid_fields');
        let state = 'live', hold = null; if (!v.approved && !v.mod) { state = 'pending'; hold = 'first_post'; } else if (screen(body).length) { state = 'pending'; hold = 'screen'; }
        const r = { id: randomUUID(), thread_id: t.id, author_id: v.id, body, state, hold, created_at: s.tick() }; s.replies.push(r);
        return { ok: { id: r.id, state, hold_reason_plain: hold === 'first_post' ? 'Your first post waits for the owner to read it. It will appear once it is approved.' : hold === 'screen' ? PLAIN : null } }; }
      case 'forum_vote': { const e = need(v); if (e) return e; const t = find(a.p_thread_id);
        if (!t || t.state !== 'live' || t.status === null) return err(404, 'not_found'); if (t.author_id === v.id) return err(403, 'not_allowed');
        const k = t.id + '|' + v.id; if (a.p_on) s.votes.add(k); else s.votes.delete(k);
        return { ok: { state: 'live', hold_reason_plain: null, voted: a.p_on, vote_count: [...s.votes].filter((x) => x.startsWith(t.id + '|')).length } }; }
      case 'forum_report': { const e = need(v); if (e) return e;
        if (screen(a.p_reason).length) return err(400, 'screen_flagged', PLAIN);
        const pool = a.p_target_kind === 'thread' ? s.threads : s.replies; const x = pool.find((y) => y.id === a.p_target_id);
        if (!x || x.state !== 'live') return err(404, 'not_found'); if (x.author_id === v.id) return err(403, 'not_allowed');
        if (s.reports.some((r) => r.id === x.id && r.by === v.id && !r.resolved)) return err(409, 'already_reported');
        s.reports.push({ id: x.id, kind: a.p_target_kind, by: v.id, reason: a.p_reason || null, resolved: false }); if (!x.cleared) x.state = 'hidden';
        return { ok: { state: 'received', hold_reason_plain: null } }; }
      case 'forum_delete_own': { const e = need(v); if (e) return e; const pool = a.p_target_kind === 'thread' ? s.threads : s.replies; const x = pool.find((y) => y.id === a.p_target_id);
        if (!x || x.author_id !== v.id) return err(404, 'not_found'); x.state = 'removed'; x.title = x.body = null; return { ok: { state: 'removed', hold_reason_plain: null } }; }
      case 'forum_mod_queue': { if (!v?.mod) return err(403, 'unauthorized');
        const mk = (kind, x, th) => ({ kind, id: x.id, thread_id: kind === 'thread' ? x.id : x.thread_id, board: th.board, title: kind === 'thread' ? x.title : null, thread_title: kind === 'reply' ? th.title : null, body: x.body, source_ref: x.source_ref ?? null,
          state: x.state, held_because: x.state === 'pending' ? x.hold : x.state === 'hidden' ? 'report' : 'reported_live', flags: screen(x.title).concat(screen(x.body)), report_count: s.reports.filter((r) => r.id === x.id && !r.resolved).length,
          report_notes: s.reports.filter((r) => r.id === x.id && !r.resolved && r.reason).map((r) => r.reason), created_at: x.created_at, author: author(x.author_id), author_is_new: !(Object.values(USERS).find((u) => u.id === x.author_id)?.approved) });
        const q = [...s.threads.filter((t) => ['pending', 'hidden'].includes(t.state) || (t.state === 'live' && s.reports.some((r) => r.id === t.id && !r.resolved))).map((t) => mk('thread', t, t)),
          ...s.replies.filter((r) => ['pending', 'hidden'].includes(r.state) || (r.state === 'live' && s.reports.some((x) => x.id === r.id && !x.resolved))).map((r) => mk('reply', r, find(r.thread_id)))].sort((x, y) => (x.created_at < y.created_at ? -1 : 1));
        return { ok: page(q) }; }
      case 'forum_mod_decide': { if (!v?.mod) return err(403, 'unauthorized'); const pool = a.p_target_kind === 'thread' ? s.threads : s.replies; const x = pool.find((y) => y.id === a.p_target_id);
        if (!x) return err(404, 'not_found'); if (x.state === 'removed') return err(400, 'bad_state');
        if (a.p_action === 'approve') { if (x.state !== 'pending') return err(400, 'bad_state'); x.state = 'live'; const u = Object.values(USERS).find((y) => y.id === x.author_id); if (u) u.approved = true; }
        else if (a.p_action === 'restore') { x.state = 'live'; x.cleared = true; s.reports.filter((r) => r.id === x.id).forEach((r) => { r.resolved = true; }); }
        else if (a.p_action === 'remove') { x.state = 'removed'; x.title = x.body = null; s.reports.filter((r) => r.id === x.id).forEach((r) => { r.resolved = true; r.reason = null; }); if (a.p_target_kind === 'thread') s.replies.filter((r) => r.thread_id === x.id).forEach((r) => { r.state = 'removed'; r.body = null; }); }
        else return err(400, 'invalid_fields');
        return { ok: { state: x.state } }; }
      case 'forum_mod_set_status': { if (!v?.mod) return err(403, 'unauthorized'); const t = find(a.p_thread_id); if (!t || t.status === null) return err(404, 'not_found'); t.status = a.p_status; return { ok: { state: t.state, status: t.status } }; }
      case 'forum_mod_set_review': { if (!v?.mod) return err(403, 'unauthorized'); const t = find(a.p_thread_id); if (!t || t.kind !== 'challenge') return err(404, 'not_found'); t.review_status = a.p_review_status; return { ok: { state: t.state, review_status: t.review_status } }; }
      default: return err(404, 'PGRST202');
    }
  }

  // Playwright route handler for https://<project>.supabase.co/**
  s.handler = async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const m = /\/rest\/v1\/rpc\/(.+)$/.exec(url.pathname);
    if (!m) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{}' });
    const name = m[1]; s.calls.push(name);
    if (name.startsWith('forum_') && s.mode !== 'live') {
      if (s.mode === 'network') return route.abort('failed');
      if (s.mode === 'notfound') return route.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{"code":"PGRST202","message":"Could not find the function"}' });
      if (s.mode === '401') return route.fulfill({ status: 401, headers: cors, contentType: 'application/json', body: '{"message":"JWT expired"}' });
      if (s.mode === 'closedjson') {
        const closed = name === 'forum_state' ? { open: false, can_post: false, is_moderator: false } : { open: false, items: [], next: null };
        return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(closed) });
      }
    }
    if (s.delay[name]) await new Promise((r) => setTimeout(r, s.delay[name]));
    let args = {}; try { args = JSON.parse(req.postData() || '{}'); } catch { /* no body */ }
    const auth = req.headers()['authorization'];
    const out = rpc(name, args, user(auth));
    if (out.ok !== undefined) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(out.ok) });
    return route.fulfill({ status: out.status, headers: cors, contentType: 'application/json', body: JSON.stringify(out.body) });
  };
  return s;
}
