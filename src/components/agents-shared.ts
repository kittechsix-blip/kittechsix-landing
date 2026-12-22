// Small pieces shared by the sections of #/agents. DOM only.
import { make, passage } from './agent-text.js';
import type { Replay } from '../data/agent-replays.js';

export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function el(tag: keyof HTMLElementTagNameMap, cls: string, ...kids: Array<Node | string | null>): HTMLElement {
  const e = make(tag, cls || undefined);
  e.append(...kids.filter((k): k is Node | string => k !== null));
  return e;
}

export function button(cls: string, text: string, onClick?: () => void): HTMLButtonElement {
  const b = make('button', cls, text);
  b.type = 'button';
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

export function link(cls: string, text: string, href: string): HTMLAnchorElement {
  const a = make('a', cls, text);
  a.href = href;
  if (href.startsWith('http')) { a.target = '_blank'; a.rel = 'noopener'; }
  return a;
}

export const longDate = (iso: string): string =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

export function appText(text: string, other?: string, mark?: 'del' | 'ins'): HTMLElement {
  const d = el('div', 'kx-app-text');
  d.append(passage(text, other, mark));
  return d;
}

/** One correction: the old line, the new line, and the source with what it does not cover. */
export function change(r: Replay): HTMLElement {
  return el('div', 'ag-change',
    el('p', 'kx-lbl', 'Before, no longer in the app'), appText(r.before, r.after, 'del'),
    el('p', 'kx-lbl', 'Now in the app'), appText(r.after, r.before, 'ins'),
    el('p', 'ag-from', `Changed ${longDate(r.night)}. Source the review used:`),
    link('ag-source', `${r.from} ↗`, r.url),
    el('p', 'ag-limit', r.limit));
}

/** A story section with its one-line heading saying what it shows. */
export function section(id: string, label: string, heading: string, lede: string, ...kids: Node[]): HTMLElement {
  const wrap = el('div', 'kx-wrap', el('span', 'kx-label', label), el('h2', '', heading), el('p', 'ag-lede', lede), ...kids);
  const s = el('section', 'kx-section ag-section', wrap);
  s.id = id;
  return s;
}

/** Calls `on(true)` while `target` is on screen in a visible tab, `on(false)` otherwise. Returns the teardown. */
export function whileVisible(target: Element, on: (visible: boolean) => void): () => void {
  let seen = false;
  const tell = () => on(seen && !document.hidden);
  const observer = new IntersectionObserver(([e]) => { seen = e.isIntersecting; tell(); }, { threshold: 0.2 });
  observer.observe(target);
  document.addEventListener('visibilitychange', tell);
  return () => { observer.disconnect(); document.removeEventListener('visibilitychange', tell); on(false); };
}
