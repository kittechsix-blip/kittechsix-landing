// Circle forum RPC wrappers (Release 2). Types for the jsonb shapes the database returns, and one function per RPC.
// Reads take the signed-in session when there is one (so a member sees their own held post) and fall back to the public anon key
// (Release 1's rpc() returns nothing without a session). Writes and moderator calls need a session. Every failure is a typed result;
// a failed read is never mistaken for an empty forum. Member text is data: render it with textContent only, never innerHTML.
import { CIRCLE_SUPABASE_URL, CIRCLE_SUPABASE_ANON_KEY } from './circle-config.js';
import { getSession } from './circle-auth.js';

export type ForumBoardSlug = 'cases-and-medicine' | 'using-the-apps' | 'ideas' | 'content-requests';
export type ForumAppTag = 'mymedkitt' | 'my-vertigo-app';
export type ForumKind = 'discussion' | 'challenge';
export type ForumStatus = 'open' | 'planned' | 'building' | 'shipped';
export type ForumReviewStatus = 'received' | 'under_review' | 'changed' | 'kept';
export type ForumHeld = 'awaiting_first_post_review' | 'awaiting_review';

/** Self-declared role; the UI always shows it as "<role> (self-declared)". Null for a deleted or suspended author. */
export interface ForumAuthor { display_name: string; role_label: string }
export interface ForumCursor { at: string; id: string }
export interface ForumPage<T> { open: boolean; items: T[]; next: ForumCursor | null }

export interface ForumState { open: boolean; can_post: boolean; is_moderator: boolean }
export interface ForumBoard { slug: ForumBoardSlug; title: string; position: number; has_status: boolean; thread_count: number; waiting_count: number }
export interface ForumReply { id: string; body: string; created_at: string; author: ForumAuthor | null; mine: boolean; held: ForumHeld | null }
export interface ForumThread {
  id: string; board: ForumBoardSlug; kind: ForumKind; app_tag: ForumAppTag; consult_ref: string | null; source_ref: string | null;
  title: string; body: string; status: ForumStatus | null; review_status: ForumReviewStatus | null;
  reply_count: number; vote_count: number; created_at: string; first_reply_at: string | null; last_activity_at: string;
  author: ForumAuthor | null; mine: boolean; voted: boolean; held: ForumHeld | null;
  /** Present on forum_thread only. */
  replies?: ForumReply[];
}
export type ForumHeldBecause = 'first_post' | 'screen' | 'report' | 'reported_live';
export interface ForumQueueItem {
  kind: 'thread' | 'reply'; id: string; thread_id: string; board: ForumBoardSlug; title: string | null; thread_title: string | null; body: string; source_ref: string | null;
  state: 'pending' | 'hidden' | 'live'; held_because: ForumHeldBecause; flags: string[]; report_count: number; report_notes: string[];
  created_at: string; author: ForumAuthor | null; author_is_new: boolean;
}

export type ForumErrorCode =
  | 'forum_closed' | 'unauthorized' | 'not_a_member' | 'not_found' | 'not_allowed' | 'bad_state' | 'invalid_fields' | 'rate_limited'
  | 'screen_flagged' | 'already_reported' | 'signed_out' | 'network' | 'unknown';
export type ForumWrite<T = object> = ({ ok: true } & T) | { ok: false; error: ForumErrorCode; detail?: string };
/** What a post or reply came back as. `holdReasonPlain` is the sentence to show the author when it was held. */
export interface PostedResult { id: string; state: 'live' | 'pending'; holdReasonPlain: string | null }

const ERROR_CODES: readonly ForumErrorCode[] = ['forum_closed', 'unauthorized', 'not_a_member', 'not_found', 'not_allowed', 'bad_state', 'invalid_fields', 'rate_limited', 'screen_flagged', 'already_reported'];
const CLOSED_STATE: ForumState = { open: false, can_post: false, is_moderator: false };

type Raw = { ok: true; data: unknown } | { ok: false; error: ForumErrorCode; detail?: string };

async function call(name: string, args: Record<string, unknown>, mode: 'read' | 'session'): Promise<Raw> {
  const s = await getSession();
  if (mode === 'session' && !s) return { ok: false, error: 'signed_out' };
  const attempt = async (token: string | undefined): Promise<Raw & { status?: number }> => {
    try {
      const r = await fetch(`${CIRCLE_SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CIRCLE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token ?? CIRCLE_SUPABASE_ANON_KEY}` },
        body: JSON.stringify(args),
      });
      const text = await r.text();
      let body: unknown = null;
      try { body = text ? JSON.parse(text) : null; } catch { body = null; }
      if (!r.ok) {
        const e = (body ?? {}) as { message?: string; details?: string };
        const code = ERROR_CODES.find(c => c === e.message);
        if (code) return e.details ? { ok: false, error: code, detail: e.details, status: r.status } : { ok: false, error: code, status: r.status };
        return { ok: false, error: r.status === 401 || r.status === 403 ? 'unauthorized' : 'unknown', status: r.status };
      }
      return { ok: true, data: body };
    } catch { return { ok: false, error: 'network' }; }
  };
  const first = await attempt(s?.accessToken);
  // A read made with a stale or revoked token is retried once as a visitor, so it is not mistaken for a closed forum. Writes never retry.
  const again = mode === 'read' && s && !first.ok && (first.status === 401 || first.status === 403);
  const { status: _status, ...result } = again ? await attempt(undefined) : first;
  return result as Raw;
}

function isPage<T>(d: unknown): d is ForumPage<T> {
  const p = d as ForumPage<T> | null;
  return !!p && typeof p.open === 'boolean' && Array.isArray(p.items);
}
/** A failed or malformed read is null, so the caller can fall back to "Discussion opens shortly." instead of showing an empty forum. */
async function readPage<T>(name: string, args: Record<string, unknown>): Promise<ForumPage<T> | null> {
  const r = await call(name, args, 'read');
  return r.ok && isPage<T>(r.data) ? { open: r.data.open, items: r.data.items, next: r.data.next ?? null } : null;
}

// Reads (public once the gate is open; closed for everyone but moderators and listed testers) ------------------------
export async function forumState(): Promise<ForumState> {
  const r = await call('forum_state', {}, 'read');
  const d = r.ok ? r.data as Partial<ForumState> | null : null;
  return d && typeof d.open === 'boolean' ? { open: d.open, can_post: d.can_post === true, is_moderator: d.is_moderator === true } : CLOSED_STATE;
}
export const forumBoards = (): Promise<ForumPage<ForumBoard> | null> => readPage<ForumBoard>('forum_boards', {});
export function forumThreads(o: { board?: ForumBoardSlug | null; kind?: ForumKind | null; consultRef?: string | null; limit?: number; before?: ForumCursor | null } = {}): Promise<ForumPage<ForumThread> | null> {
  return readPage<ForumThread>('forum_threads', { p_board: o.board ?? null, p_before_at: o.before?.at ?? null, p_before_id: o.before?.id ?? null, p_limit: o.limit ?? 20, p_kind: o.kind ?? null, p_consult_ref: o.consultRef ?? null });
}
/** One thread with a page of replies. An empty items list means missing, hidden, removed or not yours to see; the database does not say which. */
export function forumThread(id: string, o: { limit?: number; after?: ForumCursor | null } = {}): Promise<ForumPage<ForumThread> | null> {
  return readPage<ForumThread>('forum_thread', { p_id: id, p_after_at: o.after?.at ?? null, p_after_id: o.after?.id ?? null, p_limit: o.limit ?? 50 });
}
export function forumWaiting(o: { limit?: number; after?: ForumCursor | null } = {}): Promise<ForumPage<ForumThread> | null> {
  return readPage<ForumThread>('forum_waiting', { p_limit: o.limit ?? 20, p_after_at: o.after?.at ?? null, p_after_id: o.after?.id ?? null });
}

// Writes (signed in) -----------------------------------------------------------------------------------------------
async function write<T extends object>(name: string, args: Record<string, unknown>, shape: (d: Record<string, unknown>) => T | null): Promise<ForumWrite<T>> {
  const r = await call(name, args, 'session');
  if (!r.ok) return r;
  const d = r.data as Record<string, unknown> | null;
  const out = d && typeof d === 'object' ? shape(d) : null;
  return out ? { ok: true, ...out } : { ok: false, error: 'unknown' };
}
const posted = (d: Record<string, unknown>): PostedResult | null =>
  typeof d.id === 'string' && (d.state === 'live' || d.state === 'pending')
    ? { id: d.id, state: d.state, holdReasonPlain: typeof d.hold_reason_plain === 'string' ? d.hold_reason_plain : null } : null;

export interface NewThread { board: ForumBoardSlug; kind?: ForumKind; appTag: ForumAppTag; consultRef?: string | null; sourceRef?: string | null; title: string; body: string }
export const postThread = (t: NewThread): Promise<ForumWrite<PostedResult>> =>
  write('forum_post_thread', { p_board: t.board, p_kind: t.kind ?? 'discussion', p_app_tag: t.appTag, p_consult_ref: t.consultRef ?? null, p_source_ref: t.sourceRef ?? null, p_title: t.title, p_body: t.body }, posted);
export const postReply = (threadId: string, body: string): Promise<ForumWrite<PostedResult>> => write('forum_post_reply', { p_thread_id: threadId, p_body: body }, posted);
export const vote = (threadId: string, on: boolean): Promise<ForumWrite<{ voted: boolean; voteCount: number }>> =>
  write('forum_vote', { p_thread_id: threadId, p_on: on }, d => typeof d.voted === 'boolean' && typeof d.vote_count === 'number' ? { voted: d.voted, voteCount: d.vote_count } : null);
/** The reply is always "received": the database does not tell a reporter whether the report hid the post. */
export const report = (kind: 'thread' | 'reply', id: string, reason: string): Promise<ForumWrite> => write('forum_report', { p_target_kind: kind, p_target_id: id, p_reason: reason }, () => ({}));
export const deleteOwn = (kind: 'thread' | 'reply', id: string): Promise<ForumWrite> => write('forum_delete_own', { p_target_kind: kind, p_target_id: id }, () => ({}));

// Moderator ----------------------------------------------------------------------------------------------------------
export async function modQueue(after?: ForumCursor | null, limit = 50): Promise<ForumPage<ForumQueueItem> | null> {
  const r = await call('forum_mod_queue', { p_limit: limit, p_after_at: after?.at ?? null, p_after_id: after?.id ?? null }, 'session');
  return r.ok && isPage<ForumQueueItem>(r.data) ? { open: r.data.open, items: r.data.items, next: r.data.next ?? null } : null;
}
export const modDecide = (kind: 'thread' | 'reply', id: string, action: 'approve' | 'restore' | 'remove'): Promise<ForumWrite<{ state: 'live' | 'removed' }>> =>
  write('forum_mod_decide', { p_target_kind: kind, p_target_id: id, p_action: action }, d => d.state === 'live' || d.state === 'removed' ? { state: d.state } : null);
export const modSetStatus = (threadId: string, status: ForumStatus): Promise<ForumWrite> => write('forum_mod_set_status', { p_thread_id: threadId, p_status: status }, () => ({}));
export const modSetReview = (threadId: string, review: ForumReviewStatus): Promise<ForumWrite> => write('forum_mod_set_review', { p_thread_id: threadId, p_review_status: review }, () => ({}));

// Display helpers (pure) -----------------------------------------------------------------------------------------------
export const FORUM_LINK_REL = 'nofollow ugc noopener';
const CONSULT_REF = /^[a-z0-9-]{1,80}(#[a-z0-9-]{1,80})?$/;
export const isConsultRef = (s: string): boolean => CONSULT_REF.test(s);
/** The href for a member-supplied source link: only http(s), and only if it parses. Anything else is null and is shown as plain text. */
export function safeSourceUrl(s: string | null | undefined): string | null {
  if (!s || s.length > 300 || !/^https?:\/\//i.test(s)) return null;
  try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null; } catch { return null; }
}
