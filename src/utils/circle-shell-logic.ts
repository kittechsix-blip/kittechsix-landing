// Pure parts of the Circle shell: no DOM, no network. Search, relative dates, the requests ledger and which toolbar a viewer gets.
import type { ForumAppTag, ForumStatus, ForumThread } from './circle-forum.js';

export const STAGES: readonly ForumStatus[] = ['open', 'planned', 'building', 'shipped'];
export const APP_NAMES: Readonly<Record<ForumAppTag, string>> = { mymedkitt: 'myMedKitt', 'my-vertigo-app': 'my-vertigo-app' };
export const appName = (tag: string): string => (APP_NAMES as Record<string, string>)[tag] ?? tag;

const dayNumber = (d: Date): number => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
/** "today", "yesterday", "N days ago" for the first month, then a short date. Empty when the date does not parse. */
export function relativeDate(iso: string, now: number = Date.now()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const n = dayNumber(new Date(now)) - dayNumber(d);
  if (n <= 0) return 'today';
  if (n === 1) return 'yesterday';
  if (n < 30) return `${n} days ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ---- search ---------------------------------------------------------------------------------------------------------
export interface SearchContext { boardTitle: (slug: string) => string; consultTitle: (ref: string) => string | null }
/** Every word typed must appear somewhere in the title, body, board title, app name or consult title. */
export function matchesQuery(t: ForumThread, query: string, ctx: SearchContext): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = [t.title, t.body, ctx.boardTitle(t.board), appName(t.app_tag), t.app_tag, t.consult_ref ? ctx.consultTitle(t.consult_ref) ?? '' : ''].join('\n').toLowerCase();
  return words.every(w => hay.includes(w));
}

// ---- toolbar ----------------------------------------------------------------------------------------------------------
export type ToolId = 'circle' | 'new' | 'requests' | 'you' | 'join' | 'sign-in';
export interface ToolItem { id: ToolId; label: string; href: string }
/** Members get Circle, Start a thread, Requests, You. Visitors get Circle, Requests, Ask to join, Sign in. */
export function toolbarFor(signedIn: boolean, canPost = true): ToolItem[] {
  return signedIn
    ? [{ id: 'circle', label: 'Circle', href: '#/circle' }, { id: 'new', label: 'Start a thread', href: '#/circle/new' }, { id: 'requests', label: 'Requests', href: '#/circle/requests' }, { id: 'you', label: 'You', href: '#/circle/you' }].filter(t => canPost || t.id !== 'new') as ToolItem[]
    : [{ id: 'circle', label: 'Circle', href: '#/circle' }, { id: 'requests', label: 'Requests', href: '#/circle/requests' }, { id: 'join', label: 'Ask to join', href: '#/circle/request' }, { id: 'sign-in', label: 'Sign in', href: '#/circle/sign-in' }];
}

// ---- requests ledger -------------------------------------------------------------------------------------------------
export type StageFilter = 'all' | ForumStatus;
const stageOf = (t: ForumThread): ForumStatus => t.status ?? 'open';
const consultKey = (t: ForumThread): string => (t.consult_ref ? t.consult_ref.split('#')[0] ?? '' : '');

export function stageCounts(items: readonly ForumThread[]): Record<StageFilter, number> {
  const c: Record<StageFilter, number> = { all: items.length, open: 0, planned: 0, building: 0, shipped: 0 };
  for (const t of items) c[stageOf(t)]++;
  return c;
}
export const filterStage = (items: readonly ForumThread[], f: StageFilter): ForumThread[] => (f === 'all' ? [...items] : items.filter(t => stageOf(t) === f));

/** True totals of what is loaded: requests, votes, and how many different consults they name (a consult counts only when its title is known). */
export function ledgerTotals(items: readonly ForumThread[], consultTitle: (id: string) => string | null): { requests: number; votes: number; consults: number } {
  const named = new Set<string>();
  let votes = 0;
  for (const t of items) { votes += t.vote_count; const k = consultKey(t); if (k && consultTitle(k)) named.add(k); }
  return { requests: items.length, votes, consults: named.size };
}

export interface ConsultGroup { key: string; title: string | null; items: ForumThread[]; votes: number }
export interface AppGroup { app: string; name: string; requests: number; votes: number; consults: ConsultGroup[] }
const byDemand = (a: ForumThread, b: ForumThread): number => b.vote_count - a.vote_count || b.created_at.localeCompare(a.created_at);

/** Requests grouped by app, then by consult. "Not about one consult" (title null) is always last. */
export function groupRequests(items: readonly ForumThread[], consultTitle: (id: string) => string | null): AppGroup[] {
  const apps = new Map<string, Map<string, ForumThread[]>>();
  for (const t of items) {
    const id = consultKey(t);
    const key = id && consultTitle(id) ? id : '';
    const byConsult = apps.get(t.app_tag) ?? new Map<string, ForumThread[]>();
    byConsult.set(key, [...(byConsult.get(key) ?? []), t]);
    apps.set(t.app_tag, byConsult);
  }
  const order = Object.keys(APP_NAMES);
  return [...apps.entries()]
    .sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
    .map(([app, byConsult]) => {
      const consults: ConsultGroup[] = [...byConsult.entries()].map(([key, list]) => {
        const sorted = [...list].sort(byDemand);
        return { key, title: key ? consultTitle(key) : null, items: sorted, votes: sorted.reduce((n, t) => n + t.vote_count, 0) };
      }).sort((a, b) => (a.key === '' ? 1 : 0) - (b.key === '' ? 1 : 0) || b.votes - a.votes || (a.title ?? '').localeCompare(b.title ?? ''));
      return { app, name: appName(app), requests: consults.reduce((n, c) => n + c.items.length, 0), votes: consults.reduce((n, c) => n + c.votes, 0), consults };
    });
}
