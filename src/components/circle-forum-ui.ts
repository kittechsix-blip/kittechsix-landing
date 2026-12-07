// Shared pieces of the Circle forum pages. Member-written text is only ever set with textContent / createTextNode.
import { CONSULT_LISTINGS } from '../data/consult-list.js';
import { roleText } from '../utils/circle-config.js';
import { HOUSE_RULES } from '../utils/circle-copy.js';
import { describeFlags, type ScreenFlag } from '../utils/identifier-screen.js';
import { FORUM_LINK_REL, safeSourceUrl, type ForumAuthor, type ForumErrorCode, type ForumHeld, type ForumReviewStatus } from '../utils/circle-forum.js';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/** A forum call that does not answer in time counts as "not available" (the caller falls back to the closed page). */
export function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>(resolve => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(fallback); });
  });
}
export const FORUM_WAIT_MS = 6000;

export function focusNode(n: HTMLElement | null): void {
  if (!n || !n.isConnected) return;
  if (!n.matches('a[href], button, input, select, textarea, [tabindex]')) n.tabIndex = -1;
  n.focus({ preventScroll: false });
}

export const NOT_OPEN = 'Discussion opens shortly.';
/** The one thing a caller who is not admitted sees on a forum page. */
export function closedPage(parent: HTMLElement, title: string): HTMLElement {
  document.title = title;
  const s = el('section', 'hub circle circle-flow');
  s.append(el('p', 'circle-stage', NOT_OPEN));
  const p = el('p');
  const a = el('a', 'circle-link', 'Back to the Circle'); a.href = '#/circle';
  p.append(a); s.append(p);
  parent.appendChild(s);
  return s;
}

/** Standing notice above every form: two house rules the Circle page already carries. */
export function standingNotice(): HTMLElement {
  const n = el('div', 'cf-notice');
  n.append(el('p', 'cf-rule', HOUSE_RULES[0]), el('p', 'cf-rule', HOUSE_RULES[1]));
  return n;
}

/** A polite live region that stays in the page for status messages. */
export function liveRegion(): HTMLElement {
  const p = el('p', 'circle-status cf-live');
  p.setAttribute('role', 'status'); p.setAttribute('aria-live', 'polite');
  return p;
}

export const authorText = (a: ForumAuthor | null): string => (a ? `${a.display_name}, ${roleText(a.role_label)}` : 'Name not shown');
export const dateText = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(); };

export const HELD_TEXT: Record<ForumHeld, string> = {
  awaiting_first_post_review: 'Waiting for review. Your first post is read before it appears.',
  awaiting_review: 'Waiting for review. A moderator will read it before it appears.',
};

export const REVIEW_LABELS: Record<ForumReviewStatus, string> = { received: 'Open', under_review: 'Under review', changed: 'Changed', kept: 'Kept as is' };
export const REVIEW_TEXT: Record<ForumReviewStatus, string> = {
  received: 'Waiting for me to read it.',
  under_review: 'I am checking your source against this line.',
  changed: 'The line was changed.',
  kept: 'The line stays as it is.',
};

export function errorText(code: ForumErrorCode): string {
  switch (code) {
    case 'forum_closed': return NOT_OPEN;
    case 'signed_out': case 'unauthorized': return 'Please sign in first.';
    case 'not_a_member': return 'Posting is for approved members.';
    case 'rate_limited': return 'You are posting faster than the limit allows. Please wait a little and try again.';
    case 'invalid_fields': return 'Please check what you wrote and try again.';
    case 'not_found': return 'That post is no longer there.';
    case 'already_reported': return 'You have already reported this.';
    default: return 'That did not go through. Please try again.';
  }
}

/** "a full date", "a phone number" ... for each flag, taken from the shared screen's own sentence so the words never drift. */
export function flagWords(flags: readonly ScreenFlag[]): string {
  return flags.map(f => (/may contain (.*)\. Posts here/.exec(describeFlags([f]) ?? '') ?? [])[1] ?? f).join(', ');
}

const CONSULT_IDS = new Map(CONSULT_LISTINGS.map(c => [c.id, c.title] as const));
export const consultTitle = (id: string): string | null => CONSULT_IDS.get(id) ?? null;
export const consultIdOf = (ref: string): string => ref.split('#')[0] ?? '';

/** A consult reference: a link only when its consult is in the build-time list; otherwise plain text. */
export function consultNode(ref: string): Node {
  const title = consultTitle(consultIdOf(ref));
  if (!title) return document.createTextNode(ref);
  const a = el('a', 'cf-ref', title + (ref.includes('#') ? ' (one step)' : ''));
  a.href = '#/projects/mymedkitt';
  return a;
}

/** A member's source: a link only when it parses as http(s); always rel="nofollow ugc noopener". */
export function sourceNode(raw: string): Node {
  const href = safeSourceUrl(raw);
  if (!href) return document.createTextNode(raw);
  const a = el('a', 'cf-ref', raw);
  a.href = href; a.rel = FORUM_LINK_REL; a.target = '_blank';
  return a;
}

export function chip(text: string, cls = ''): HTMLElement { return el('span', 'cf-chip' + (cls ? ' ' + cls : ''), text); }

/** True while this element is still on the page; a slow answer for an old route is dropped. */
export const alive = (root: HTMLElement): boolean => root.isConnected;
