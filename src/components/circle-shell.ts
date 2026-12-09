// The Circle shell: the umber header plate, the one column, the bottom toolbar, the thread card and the pieces every Circle screen shares.
// Member-written text is only ever set with textContent. No HTML is built from a string in this file.
import { forumState, type ForumState, type ForumThread } from '../utils/circle-forum.js';
import { circleMe, type CircleMember } from '../utils/circle-api.js';
import { getSession } from '../utils/circle-auth.js';
import { ROOMS, STATUS_LABELS } from '../utils/circle-copy.js';
import { appName, relativeDate, toolbarFor, type ToolId } from '../utils/circle-shell-logic.js';
import { FORUM_WAIT_MS, HELD_TEXT, REVIEW_LABELS, alive, closedPage, consultIdOf, consultTitle, el, liveRegion, withTimeout } from './circle-forum-ui.js';

const CLOSED: ForumState = { open: false, can_post: false, is_moderator: false };
export const CIRCLE_INTRO = 'The Circle is a forum for clinicians who use myMedKitt and my-vertigo-app. Talk about cases and medicine, how you use the apps, ideas, and the content you want added.';

// ---- icons: 1.5px line drawings, built node by node ------------------------------------------------------------------
type Shape = readonly [string, Record<string, string>];
const P = (d: string): Shape => ['path', { d }];
const ICONS: Record<string, Shape[]> = {
  circle: [P('M4 5h16v11H10l-5 4v-4H4z')],
  new: [['rect', { x: '4', y: '4', width: '16', height: '16', rx: '3' }], P('M12 8v8M8 12h8')],
  requests: [P('M12 17V6M7 11l5-5 5 5M5 20h14')],
  you: [['circle', { cx: '12', cy: '8', r: '3.5' }], P('M5 20c0-4 3-6 7-6s7 2 7 6')],
  join: [['circle', { cx: '10', cy: '8', r: '3.5' }], P('M3 20c0-4 3-6 7-6 1.5 0 2.8.3 3.8.9M18 13v6M15 16h6')],
  'sign-in': [P('M10 5h9v14h-9M4 12h10M10 8l4 4-4 4')],
  back: [P('M15 5l-7 7 7 7')],
  search: [['circle', { cx: '11', cy: '11', r: '6' }], P('M20 20l-4.2-4.2')],
  x: [P('M6 6l12 12M18 6L6 18')],
  consult: [P('M7 4h8l3 3v13H7z'), P('M15 4v3h3M10 12h5M10 16h5')],
  vote: [P('M6 14l6-6 6 6')],
  reply: [P('M4 6h16v10H11l-5 4v-4H4z')],
  open: [['circle', { cx: '12', cy: '12', r: '7' }]],
  planned: [['circle', { cx: '12', cy: '12', r: '7' }], P('M12 8v4l3 2')],
  building: [['circle', { cx: '12', cy: '12', r: '7' }], P('M12 5v14M12 12h7')],
  shipped: [['circle', { cx: '12', cy: '12', r: '7' }], P('M8.5 12.5l2.5 2.5 4.5-5')],
  chevron: [P('M9 5l7 7-7 7')],
};
export function icon(name: string, cls = 'cs-i'): SVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: cls })) s.setAttribute(k, v);
  for (const [tag, attrs] of ICONS[name] ?? []) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); s.append(n); }
  return s;
}

// ---- small helpers ----------------------------------------------------------------------------------------------------
export function mono(text: string | number, cls = ''): HTMLElement { return el('b', 'cs-mono' + (cls ? ' ' + cls : ''), String(text)); }
export function plural(n: number, one: string, many: string): string { return n === 1 ? one : many; }
export function link(cls: string, text: string, href: string): HTMLAnchorElement { const a = el('a', cls, text); a.href = href; return a; }
export const roleLine = (m: { role_label: string }): string => `${m.role_label} (self-declared)`;
/** A raised key as a link ("primary" is the umber key, otherwise the paper key). */
export function keyLink(text: string, href: string, kind: 'primary' | 'paper' = 'primary', extra = ''): HTMLAnchorElement { return link(`cs-key cs-key-${kind}${extra ? ' ' + extra : ''}`, text, href); }
export function keyButton(text: string, kind: 'primary' | 'paper' = 'primary', extra = ''): HTMLButtonElement { const b = el('button', `cs-key cs-key-${kind}${extra ? ' ' + extra : ''}`, text); b.type = 'button'; return b; }
/** The first four rooms and what each is for, in the forum's own words. */
export const BOARD_ROOMS = ROOMS.slice(0, 4);
export const boardBlurb = (title: string): string => ROOMS.find(r => r[0] === title)?.[1] ?? '';

// ---- where the reader came from (for the Back key) ------------------------------------------------------------------
let previous = '';
window.addEventListener('hashchange', e => { try { previous = new URL(e.oldURL).hash; } catch { previous = ''; } });
const BODY_CLASS = 'cs-on';
/** Called by the router for every page, so the site's dock is back on any route that is not a Circle forum route. */
export function leaveCircleShell(): void { document.body.classList.remove(BODY_CLASS); }

// ---- the viewer -------------------------------------------------------------------------------------------------------
export async function loadViewer(): Promise<CircleMember | null> {
  const s = await withTimeout(getSession(), FORUM_WAIT_MS, null);
  return s ? withTimeout(circleMe(), FORUM_WAIT_MS, null) : null;
}

// ---- the shell ----------------------------------------------------------------------------------------------------------
export interface ShellOpts {
  title: string; me: CircleMember | null; current: ToolId | null; toolbar?: boolean;
  /** False hides the Start a thread key from a member who may not post. */
  canPost?: boolean;
  /** A back key at the left of the plate. It goes back one step when the reader came from inside the Circle. */
  back?: { label: string; href: string };
  /** The plate's right side: the name chip or the join keys (default), nothing, or a Reply key. */
  side?: 'who' | 'none'; extraKey?: HTMLElement;
  /** On a thread page the title is smaller and the plate carries a meta line. */
  compact?: boolean;
}
export interface Shell { root: HTMLElement; plate: HTMLElement; top: HTMLElement; heading: HTMLElement; main: HTMLElement; status: HTMLElement }

export function mountShell(o: ShellOpts): Shell {
  const root = el('section', 'circle-shell');
  const inner = el('div', 'cs-in');
  const plate = el('header', 'umber-plate cs-plate' + (o.compact ? ' cs-plate-compact' : ''));
  const top = el('div', 'cs-top');
  if (o.back) {
    const b = link('cs-back', o.back.label, o.back.href);
    b.prepend(icon('back'));
    b.addEventListener('click', e => { if (previous.startsWith('#/circle')) { e.preventDefault(); history.back(); } });
    top.append(b);
  }
  const heading = el('h1', 'cs-h1', o.title); heading.tabIndex = -1;
  top.append(heading);
  const side = el('div', 'cs-side');
  if (o.extraKey) side.append(o.extraKey);
  if (o.side !== 'none') {
    if (o.me) { const who = link('cs-who', o.me.display_name, '#/circle/you'); who.setAttribute('aria-label', `Your profile, ${o.me.display_name}`); side.append(who); }
    else side.append(keyLink('Ask to join', '#/circle/request', 'paper', 'cs-key-on-plate'), keyLink('Sign in', '#/circle/sign-in', 'paper', 'cs-key-on-plate'));
  }
  if (side.childElementCount) top.append(side);
  plate.append(top);
  const main = el('div', 'cs-main');
  const status = liveRegion(); status.classList.add('cs-sr');
  inner.append(plate, main, status);
  root.append(inner);
  if (o.toolbar !== false) { root.append(toolbar(!!o.me, o.canPost !== false, o.current)); document.body.classList.add(BODY_CLASS); }
  return { root, plate, top, heading, main, status };
}

function toolbar(signedIn: boolean, canPost: boolean, current: ToolId | null): HTMLElement {
  const nav = el('nav', 'cs-bar'); nav.setAttribute('aria-label', 'The Circle');
  const row = el('div', 'cs-bar-in');
  for (const t of toolbarFor(signedIn, canPost)) {
    const a = link('cs-tool', '', t.href);
    a.append(icon(t.id), el('span', undefined, t.label));
    if (t.id === current) a.setAttribute('aria-current', 'page');
    row.append(a);
  }
  nav.append(row);
  return nav;
}

/** A Circle screen: waits for the database to say whether this caller is admitted. Anyone else gets the one closed line, as before. */
export interface PageOpts { docTitle: string; shell: (me: CircleMember | null, st: ForumState) => ShellOpts; allowClosed?: boolean; build: (shell: Shell, st: ForumState, me: CircleMember | null) => Promise<void> | void }
export function shellPage(parent: HTMLElement, o: PageOpts): void {
  document.title = o.docTitle;
  const holder = el('section', 'hub circle circle-flow cf-page');
  const wait = liveRegion(); wait.textContent = 'Loading.';
  holder.append(wait);
  parent.appendChild(holder);
  void (async () => {
    const [st, me] = await Promise.all([withTimeout(forumState(), FORUM_WAIT_MS, CLOSED), loadViewer()]);
    if (!alive(holder)) return;
    if (!st.open && !o.allowClosed) { closedPage(holder, o.docTitle); return; }
    const so = o.shell(me, st);
    const shell = mountShell({ ...so, canPost: st.can_post, toolbar: st.open && so.toolbar !== false });
    holder.replaceWith(shell.root);
    try { await o.build(shell, st, me); } catch {
      if (!alive(shell.root)) return;
      leaveCircleShell();
      const again = el('section', 'hub circle circle-flow cf-page');
      shell.root.replaceWith(again);
      closedPage(again, o.docTitle);
    }
  })();
}

// ---- cards ------------------------------------------------------------------------------------------------------------
export function statusTag(status: string): HTMLElement {
  const t = el('span', 'cs-tag cs-status');
  t.append(icon(status in STATUS_LABELS ? status : 'open', 'cs-i cs-i-s'), STATUS_LABELS[status] ?? status);
  return t;
}
export function countBit(kind: 'reply' | 'vote', n: number): HTMLElement {
  const s = el('span', 'cs-count');
  s.append(icon(kind, 'cs-i cs-i-s'), mono(n), ' ' + (kind === 'reply' ? plural(n, 'reply', 'replies') : plural(n, 'vote', 'votes')));
  return s;
}
export function whenTime(iso: string): HTMLElement {
  const t = el('time', 'cs-when cs-mono', relativeDate(iso));
  t.dateTime = iso;
  return t;
}
export function consultLine(ref: string | null): HTMLElement | null {
  const title = ref ? consultTitle(consultIdOf(ref)) : null;
  if (!title) return null;
  const p = el('p', 'cs-about');
  p.append(icon('consult', 'cs-i cs-i-s'), el('span', undefined, title));
  return p;
}

/** One thread as a separate paper card. The whole card is one link to the thread. */
export function threadCard(t: ForumThread, titles: Record<string, string>): HTMLElement {
  const card = el('article', 'cs-card cs-thread'); card.dataset['thread'] = t.id;
  const meta = el('p', 'cs-meta');
  meta.append(el('span', 'cs-board', titles[t.board] ?? t.board), el('span', 'cs-sep', '/'), el('span', undefined, appName(t.app_tag)), whenTime(t.created_at));
  const h = el('h3', 'cs-ctitle'); h.append(link('cs-open', t.title, '#/circle/t/' + t.id));
  card.append(meta, h, el('p', 'cs-excerpt', t.body));
  const about = consultLine(t.consult_ref); if (about) card.append(about);
  const foot = el('p', 'cs-foot');
  if (t.kind === 'challenge') foot.append(el('span', 'cs-tag', 'Challenge'));
  if (t.kind === 'challenge' && t.review_status) foot.append(el('span', 'cs-tag', REVIEW_LABELS[t.review_status]));
  if (t.status) foot.append(statusTag(t.status));
  if (t.reply_count > 0) foot.append(countBit('reply', t.reply_count));
  if (t.vote_count > 0) foot.append(countBit('vote', t.vote_count));
  if (foot.childElementCount) card.append(foot);
  if (t.held) card.append(el('p', 'cf-held-note cs-held', HELD_TEXT[t.held]));
  return card;
}

/** What the Circle is for, in the forum's own words, then the keys that fit who is looking. */
export function purposeCard(o: { lead: string; note: string; rooms: ReadonlyArray<readonly [string, string]> | null; signedIn: boolean; canPost: boolean; startHref: string; startLabel: string }): HTMLElement {
  const card = el('section', 'cs-card cs-empty');
  card.append(el('p', 'cs-lead-read', o.lead));
  if (o.rooms) {
    const dl = el('dl', 'cs-rooms');
    for (const [name, desc] of o.rooms) { const d = el('div'); d.append(el('dt', undefined, name), el('dd', undefined, desc)); dl.append(d); }
    card.append(dl);
  }
  card.append(el('p', 'cs-note', o.note));
  const keys = el('div', 'cs-keys');
  if (o.canPost) keys.append(keyLink(o.startLabel, o.startHref, 'primary', 'cs-key-main'));
  else if (!o.signedIn) keys.append(keyLink('Ask to join', '#/circle/request', 'primary'), keyLink('Sign in', '#/circle/sign-in', 'paper'));
  if (keys.childElementCount) card.append(keys);
  return card;
}

/** A failed read, told apart from an empty forum, with a way to try again. */
export function failureCard(message: string, retry: () => void): HTMLElement {
  const card = el('section', 'cs-card cs-empty');
  card.append(el('p', 'cs-lead-read', message));
  const b = keyButton('Try again', 'paper'); b.addEventListener('click', retry);
  card.append(b);
  return card;
}
