// Two doors, always in reach: a fixed dock (phones, and a pill on home at 768px+),
// the same three controls in the header, and the launch-list sheet they open.
// The dock and sheet are singletons on <body>; syncDock() is called after every route render.

import { releaseUrl, previewHref } from '../data/release.js';
import { renderEmailSignup } from './email-signup.js';

interface DockApp { id: string; name: string; icon: string; }

const APPS: DockApp[] = [
  { id: 'mymedkitt', name: 'myMedKitt', icon: 'assets/icons/mymedkitt-current.png' },
  { id: 'myvertigoapp', name: 'my-vertigo-app', icon: 'assets/icons/myvertigoapp.png' },
];

const KEY_LABEL = 'Launch list';
const ENVELOPE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3.5h12v9H2z M2.5 4l5.5 4.5L13.5 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
const CLOSE = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const EDITABLE = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select, [contenteditable=""], [contenteditable="true"]';

let dock: HTMLElement | null = null;
let sheet: HTMLElement | null = null;
let scrim: HTMLElement | null = null;
let chosen: string | null = null; // app picked in the sheet this page session (memory only)
let opener: HTMLElement | null = null;
let sheetOpen = false;
let queued = false;
let listenersAttached = false;
let wide: MediaQueryList | null = null;

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const isHome = (): boolean => document.body.classList.contains('kx-body');
const isWide = (): boolean => !!wide?.matches;
const verb = (id: string): string => (releaseUrl(id) ? 'Open' : 'Preview');

function currentAppId(): string | null {
  const m = /^#\/(?:projects|work)\/([^/?]+)/.exec(location.hash || '');
  return m && APPS.some((a) => a.id === m[1]) ? (m[1] as string) : null;
}

function doorHtml(a: DockApp): string {
  const live = releaseUrl(a.id);
  const href = live ?? previewHref(a.id);
  const ext = live ? ' target="_blank" rel="noopener"' : '';
  const cur = currentAppId() === a.id ? ' aria-current="page"' : '';
  return `<a class="k6-door" data-k6-app="${a.id}" href="${esc(href)}"${ext}${cur} aria-label="${verb(a.id)} ${esc(a.name)}"><img src="${a.icon}" alt="" width="30" height="30"><span>${esc(a.name)}</span></a>`;
}

function keyHtml(): string {
  return `<button class="k6-key" type="button" data-k6-key aria-haspopup="dialog">${ENVELOPE}<span>${KEY_LABEL}</span></button>`;
}

/** Header group: two doors and the launch-list key. */
export function doorGroupHtml(): string {
  return doorHtml(APPS[0] as DockApp) + doorHtml(APPS[1] as DockApp) + keyHtml();
}

function refreshDoors(root: ParentNode): void {
  const cur = currentAppId();
  root.querySelectorAll<HTMLAnchorElement>('[data-k6-app]').forEach((el) => {
    const id = el.dataset['k6App'] as string;
    const app = APPS.find((x) => x.id === id) as DockApp;
    const live = releaseUrl(id);
    el.setAttribute('href', live ?? previewHref(id));
    if (live) { el.target = '_blank'; el.rel = 'noopener'; } else { el.removeAttribute('target'); el.removeAttribute('rel'); }
    el.setAttribute('aria-label', `${verb(id)} ${app.name}`);
    if (id === cur) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  });
}

// ---------------------------------------------------------------- dock

function buildDock(): void {
  dock = document.createElement('div');
  dock.className = 'k6-dock';
  dock.setAttribute('role', 'navigation');
  dock.setAttribute('aria-label', 'myMedKitt, my-vertigo-app and the launch list');
  dock.dataset['show'] = '0';
  dock.innerHTML = doorHtml(APPS[0] as DockApp) + keyHtml() + doorHtml(APPS[1] as DockApp);
  document.body.appendChild(dock);
}

function pastHero(): boolean {
  const a = document.querySelector('.kx-actions');
  return !a || a.getBoundingClientRect().bottom < 0;
}

function typingElsewhere(): boolean {
  const el = document.activeElement;
  if (!el || el === document.body || !el.matches(EDITABLE)) return false;
  return !sheet?.contains(el);
}

function updateDock(): void {
  if (!dock) return;
  let show: boolean;
  if (isWide()) show = isHome() && pastHero();
  else show = !isHome() || pastHero();
  if (show && !isWide() && typingElsewhere()) show = false;
  dock.dataset['show'] = show ? '1' : '0';
  if (show) dock.removeAttribute('aria-hidden'); else dock.setAttribute('aria-hidden', 'true');
}

function schedule(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; updateDock(); });
}

// ---------------------------------------------------------------- sheet

function buildSheet(): void {
  scrim = document.createElement('div');
  scrim.className = 'k6-scrim';
  scrim.hidden = true;
  sheet = document.createElement('div');
  sheet.className = 'k6-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'k6-sheet-title');
  sheet.hidden = true;
  sheet.innerHTML = `
    <div class="k6-sheet-top"><h2 id="k6-sheet-title">${KEY_LABEL}</h2><button class="k6-x" type="button" data-k6-close aria-label="Close launch list">${CLOSE}</button></div>
    <p class="k6-sheet-sub" data-k6-sub></p>
    <div class="k6-switch" role="radiogroup" aria-label="Which app">
      ${APPS.map((a) => `<button class="k6-opt" type="button" role="radio" aria-checked="false" data-k6-opt="${a.id}"><img src="${a.icon}" alt="" width="28" height="28"><span>${esc(a.name)}</span></button>`).join('')}
    </div>
    <div class="k6-form" data-k6-form></div>`;
  document.body.append(scrim, sheet);

  const s = sheet;
  scrim.addEventListener('click', closeSheet);
  s.querySelector('[data-k6-close]')?.addEventListener('click', closeSheet);
  s.querySelectorAll<HTMLElement>('[data-k6-opt]').forEach((b) =>
    b.addEventListener('click', () => pick(b.dataset['k6Opt'] as string, false)));
  s.querySelector('.k6-switch')?.addEventListener('keydown', (ev) => {
    const e = ev as KeyboardEvent;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const i = APPS.findIndex((a) => a.id === chosen);
    const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
    const n = APPS[(i + step + APPS.length) % APPS.length] as DockApp;
    pick(n.id, true);
    s.querySelector<HTMLElement>(`[data-k6-opt="${n.id}"]`)?.focus();
  });
}

function pick(id: string, keepFocus: boolean): void {
  if (!sheet) return;
  const app = APPS.find((a) => a.id === id) ?? (APPS[0] as DockApp);
  const prev = sheet.querySelector<HTMLInputElement>('.email-signup-input');
  const carry = prev ? prev.value : '';
  chosen = app.id;
  sheet.querySelectorAll<HTMLElement>('[data-k6-opt]').forEach((b) => {
    const on = b.dataset['k6Opt'] === chosen;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  const sub = sheet.querySelector('[data-k6-sub]');
  if (sub) sub.textContent = `One email when ${app.name} is released. Nothing else.`;
  const host = sheet.querySelector<HTMLElement>('[data-k6-form]');
  if (!host) return;
  host.innerHTML = '';
  renderEmailSignup(host, 'launch-' + app.id);
  host.querySelector('.email-signup')?.removeAttribute('id'); // the preview page's own form already carries this id
  const input = host.querySelector<HTMLInputElement>('.email-signup-input');
  if (input) {
    if (carry) input.value = carry;
    if (!keepFocus) input.focus();
  }
}

function focusables(): HTMLElement[] {
  if (!sheet) return [];
  return [...sheet.querySelectorAll<HTMLElement>('button, input, a[href]')]
    .filter((el) => !(el as HTMLButtonElement).disabled && el.tabIndex >= 0 && el.offsetParent !== null);
}

function updateKeyboardInset(): void {
  const vv = window.visualViewport;
  const kb = sheetOpen && !isWide() && vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
  document.documentElement.style.setProperty('--k6-kb', Math.round(kb) + 'px');
}

function openSheet(from: HTMLElement | null): void {
  if (sheetOpen || !sheet || !scrim || !dock) return;
  opener = from;
  const start = currentAppId() ?? chosen ?? (APPS[0] as DockApp).id;
  sheet.removeAttribute('style');
  const inHeader = from?.closest('.nav-doors');
  if (from && inHeader) {
    const r = from.getBoundingClientRect();
    sheet.dataset['anchor'] = 'header';
    sheet.style.top = Math.round(r.bottom + 8) + 'px';
    sheet.style.right = Math.max(12, Math.round(window.innerWidth - r.right)) + 'px';
  } else {
    sheet.dataset['anchor'] = isWide() ? 'pill' : 'dock';
  }
  scrim.hidden = false;
  sheet.hidden = false;
  sheetOpen = true;
  document.getElementById('app')?.setAttribute('inert', '');
  dock.setAttribute('inert', '');
  history.pushState({ k6Sheet: true }, '', location.href); // same URL: Back closes the sheet
  updateKeyboardInset();
  pick(start, false);
}

function closeUI(): void {
  if (!sheetOpen || !sheet || !scrim || !dock) return;
  sheetOpen = false;
  scrim.hidden = true;
  sheet.hidden = true;
  document.getElementById('app')?.removeAttribute('inert');
  dock.removeAttribute('inert');
  updateKeyboardInset();
  const back = opener && opener.isConnected ? opener : dock.querySelector<HTMLElement>('[data-k6-key]');
  back?.focus({ preventScroll: true });
  opener = null;
  updateDock();
}

function closeSheet(): void {
  if (!sheetOpen) return;
  if ((history.state as { k6Sheet?: boolean } | null)?.k6Sheet) history.back(); // popstate closes the UI
  else closeUI();
}

// ---------------------------------------------------------------- wiring

function attachListenersOnce(): void {
  if (listenersAttached) return;
  listenersAttached = true;
  wide = window.matchMedia('(min-width: 768px)');

  document.addEventListener('click', (e) => {
    const key = (e.target as Element | null)?.closest?.<HTMLElement>('[data-k6-key]');
    if (key) { e.preventDefault(); openSheet(key); }
  });

  document.addEventListener('keydown', (e) => {
    if (!sheetOpen) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSheet(); return; }
    if (e.key !== 'Tab') return;
    const f = focusables();
    if (!f.length) return;
    const i = f.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); (f[f.length - 1] as HTMLElement).focus(); }
    else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); (f[0] as HTMLElement).focus(); }
  }, true);

  document.addEventListener('focusin', (e) => {
    if (sheetOpen && sheet && !sheet.contains(e.target as Node)) focusables()[0]?.focus();
    schedule();
  });
  document.addEventListener('focusout', schedule);
  window.addEventListener('popstate', () => { if (sheetOpen) closeUI(); });
  window.addEventListener('hashchange', () => { if (sheetOpen) closeUI(); schedule(); });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  wide.addEventListener('change', schedule);
  const vvp = window.visualViewport;
  vvp?.addEventListener('resize', updateKeyboardInset);
  vvp?.addEventListener('scroll', updateKeyboardInset);
}

/** Called at the end of every route render. */
export function syncDock(): void {
  if (!dock) {
    buildDock();
    buildSheet();
    attachListenersOnce();
  }
  if (!dock) return;
  refreshDoors(dock);
  if (sheetOpen) closeUI();
  updateDock();
}
