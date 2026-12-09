// The Circle front page and the board pages: search, the Latest / Boards / Waiting / Yours switch, and one column of thread cards.
import { forumBoards, forumState, forumThreads, forumWaiting, type ForumBoard, type ForumCursor, type ForumPage, type ForumThread } from '../utils/circle-forum.js';
import type { CircleMember } from '../utils/circle-api.js';
import { HOUSE_RULES } from '../utils/circle-copy.js';
import { matchesQuery, relativeDate } from '../utils/circle-shell-logic.js';
import { takeArrival } from '../utils/circle-arrival.js';
import { FORUM_WAIT_MS, alive, consultIdOf, consultTitle, el, focusNode, withTimeout } from './circle-forum-ui.js';
import {
  BOARD_ROOMS, CIRCLE_INTRO, boardBlurb, failureCard, icon, keyButton, keyLink, link, loadViewer, mono, mountShell, plural, purposeCard, roleLine, shellPage, threadCard, type Shell,
} from './circle-shell.js';

type Tab = 'latest' | 'boards' | 'waiting' | 'yours';
interface ListOpts { st: { can_post: boolean }; me: CircleMember | null; boards: ForumBoard[]; threads: ForumPage<ForumThread>; waiting: ForumPage<ForumThread> | null; board: ForumBoard | null; arrival: boolean }

function searchBox(onInput: (q: string) => void): { wrap: HTMLElement; input: HTMLInputElement } {
  const wrap = el('div', 'cs-searchwrap');
  const label = el('label', 'cs-sr', 'Search threads'); label.htmlFor = 'cs-q';
  const input = el('input', 'cs-search'); input.id = 'cs-q'; input.type = 'search'; input.placeholder = 'Search threads'; input.autocomplete = 'off'; input.setAttribute('enterkeyhint', 'search');
  const mag = icon('search', 'cs-i cs-mag');
  const clear = el('button', 'cs-clear'); clear.type = 'button'; clear.hidden = true; clear.setAttribute('aria-label', 'Clear search'); clear.append(icon('x', 'cs-i'));
  const sync = (): void => { clear.hidden = input.value === ''; onInput(input.value.trim()); };
  input.addEventListener('input', sync);
  clear.addEventListener('click', () => { input.value = ''; sync(); input.focus(); });
  wrap.append(label, mag, input, clear);
  return { wrap, input };
}

function arrivalCard(me: CircleMember, canPost: boolean, dismiss: () => void): HTMLElement {
  const card = el('section', 'cs-card cs-arrival'); card.setAttribute('aria-labelledby', 'cs-arrival-h');
  const h = el('h2', undefined, 'You are in.'); h.id = 'cs-arrival-h';
  const x = el('button', 'cs-dismiss'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss this card'); x.append(icon('x', 'cs-i'));
  x.addEventListener('click', dismiss);
  const who = el('p', 'cs-who-line'); who.append(el('strong', undefined, me.display_name), ', ' + roleLine(me));
  const rules = el('ol', 'cs-rules'); for (const r of HOUSE_RULES) rules.append(el('li', undefined, r));
  card.append(x, h, who, rules);
  if (canPost) card.append(keyLink('Start a thread', '#/circle/new', 'primary', 'cs-key-main'));
  return card;
}

export function mountThreadList(shell: Shell, o: ListOpts): void {
  const { me } = o;
  const titles: Record<string, string> = Object.fromEntries(o.boards.map(b => [b.slug, b.title]));
  const ctx = { boardTitle: (s: string): string => titles[s] ?? s, consultTitle: (ref: string): string | null => consultTitle(consultIdOf(ref)) };
  let tab: Tab = 'latest', q = '';
  let threads = [...o.threads.items], next: ForumCursor | null = o.threads.next;
  let waiting = [...(o.waiting?.items ?? [])], waitNext: ForumCursor | null = o.waiting?.next ?? null;
  const waitingCount = o.boards.reduce((n, b) => n + b.waiting_count, 0);

  // plate: search, then the switch (front page only)
  const search = searchBox(v => { q = v; draw(); });
  shell.plate.append(search.wrap);
  const tabs: Array<{ id: Tab; label: string; count?: number }> = [{ id: 'latest', label: 'Latest' }, { id: 'boards', label: 'Boards' }];
  if (o.waiting) tabs.push({ id: 'waiting', label: 'Waiting', count: waitingCount > 0 ? waitingCount : undefined });
  if (me) tabs.push({ id: 'yours', label: 'Yours' });
  const buttons = new Map<Tab, HTMLButtonElement>();
  if (!o.board) {
    const seg = el('div', 'cs-seg'); seg.setAttribute('role', 'tablist'); seg.setAttribute('aria-label', 'Show');
    for (const t of tabs) {
      const b = el('button', 'cs-seg-b'); b.type = 'button'; b.id = 'cs-tab-' + t.id; b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'cs-panel');
      b.append(el('span', undefined, t.label)); if (t.count) b.append(mono(t.count));
      b.addEventListener('click', () => pick(t.id));
      buttons.set(t.id, b); seg.append(b);
    }
    seg.addEventListener('keydown', e => {
      const i = tabs.findIndex(t => t.id === tab);
      const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i + tabs.length - 1) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
      if (to < 0) return;
      e.preventDefault(); pick(tabs[to]!.id); buttons.get(tab)?.focus();
    });
    shell.plate.append(seg);
  }

  // column
  const arrivalSlot = el('div', 'cs-slot');
  const notice = el('p', 'cs-notice'); notice.setAttribute('role', 'status'); notice.setAttribute('aria-live', 'polite');
  const panel = el('div', 'cs-panel'); panel.id = 'cs-panel'; panel.setAttribute('role', 'tabpanel');
  if (o.board) { shell.main.append(el('p', 'cs-lead-read', boardBlurb(o.board.title))); if (o.st.can_post) shell.main.append(keyLink('Start a thread', '#/circle/new/' + o.board.slug, 'primary', 'cs-key-main cs-key-fit')); }
  shell.main.append(arrivalSlot, notice, panel);
  if (o.arrival && me) arrivalSlot.append(arrivalCard(me, o.st.can_post, () => { arrivalSlot.replaceChildren(); focusNode(shell.heading); }));

  const base = (): ForumThread[] => (tab === 'waiting' ? waiting : tab === 'yours' ? threads.filter(t => t.mine) : threads);
  const cursor = (): ForumCursor | null => (tab === 'waiting' ? waitNext : next);
  function pick(t: Tab): void { tab = t; draw(); }

  function emptyFor(): HTMLElement {
    if (q) {
      const c = el('section', 'cs-card cs-empty');
      c.append(el('p', 'cs-lead-read', 'No loaded threads match your search.'));
      const keys = el('div', 'cs-keys');
      const clear = keyButton('Clear search', 'paper'); clear.addEventListener('click', () => { search.input.value = ''; q = ''; search.input.dispatchEvent(new Event('input')); search.input.focus(); });
      keys.append(clear); c.append(keys);
      return c;
    }
    if (tab === 'waiting') return plainCard('Nothing is waiting.');
    if (tab === 'yours') return plainCard('You have not started a thread among those loaded.', o.st.can_post ? keyLink('Start a thread', '#/circle/new', 'primary', 'cs-key-main') : null);
    if (o.board) return purposeCard({ lead: boardBlurb(o.board.title), note: 'No threads have been posted here yet.', rooms: null, signedIn: !!me, canPost: o.st.can_post, startHref: '#/circle/new/' + o.board.slug, startLabel: 'Start the first thread' });
    return purposeCard({ lead: CIRCLE_INTRO, note: 'No threads have been posted yet.', rooms: BOARD_ROOMS, signedIn: !!me, canPost: o.st.can_post, startHref: '#/circle/new', startLabel: 'Start the first thread' });
  }

  function boardsView(): HTMLElement {
    const wrap = el('div', 'cs-boards');
    for (const b of [...o.boards].sort((x, y) => x.position - y.position)) {
      const box = el('section', 'frame-box cs-box'); box.setAttribute('aria-label', b.title);
      const head = el('div', 'cs-bhead');
      const h = el('h3'); h.append(link('cs-btitle', b.title, '#/circle/b/' + b.slug));
      const n = el('span', 'cs-bcount'); n.append(mono(b.thread_count), ' ' + plural(b.thread_count, 'thread', 'threads'));
      head.append(h, n);
      const desc = boardBlurb(b.title); if (desc) head.append(el('p', 'cs-bdesc', desc));
      const rows = el('ul', 'cs-rows');
      for (const t of threads.filter(x => x.board === b.slug).slice(0, 3)) {
        const li = el('li'); const a = link('cs-row', '', '#/circle/t/' + t.id);
        const text = el('span', 'cs-rt'); text.append(el('span', 'cs-rtitle', t.title), el('span', 'cs-rsub', relativeDate(t.created_at) + (t.reply_count > 0 ? `, ${t.reply_count} ${plural(t.reply_count, 'reply', 'replies')}` : '')));
        a.append(text, icon('chevron', 'cs-i cs-i-s')); li.append(a); rows.append(li);
      }
      const all = el('li'); const a = link('cs-row cs-row-all', '', '#/circle/b/' + b.slug);
      a.append(el('span', 'cs-rtitle', 'All ' + b.title), icon('chevron', 'cs-i cs-i-s')); all.append(a); rows.append(all);
      box.append(head, rows); wrap.append(box);
    }
    return wrap;
  }

  function draw(): void {
    buttons.forEach((b, id) => { const on = id === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    if (!o.board) panel.setAttribute('aria-labelledby', 'cs-tab-' + tab);
    const all = base();
    const hits = q ? all.filter(t => matchesQuery(t, q, ctx)) : all;
    notice.replaceChildren();
    if (q) {
      notice.append(mono(hits.length), ' of ', mono(all.length), ' loaded threads.' + (cursor() ? ' Search covers loaded threads only.' : ''));
    } else if (tab === 'waiting') notice.textContent = 'Waiting for a first reply. Oldest first.';
    else if (tab === 'yours') notice.textContent = 'This lists your threads among those loaded.';
    panel.replaceChildren();
    if (tab === 'boards' && !q) panel.append(boardsView());
    else if (hits.length === 0) panel.append(emptyFor());
    else {
      const ul = el('ul', 'cs-cards');
      for (const t of hits) { const li = el('li'); li.append(threadCard(t, titles)); ul.append(li); }
      panel.append(ul);
    }
    if (cursor() && !(tab === 'boards' && !q)) panel.append(moreKey());
  }

  function moreKey(): HTMLElement {
    const foot = el('div', 'cs-more');
    const err = el('p', 'cs-error'); err.setAttribute('role', 'alert');
    const b = keyButton('Load more', 'paper');
    b.addEventListener('click', async () => {
      b.disabled = true; err.textContent = '';
      const was = tab === 'waiting' ? waiting.length : threads.length;
      const p = tab === 'waiting' ? await forumWaiting({ after: waitNext }) : await forumThreads({ board: o.board?.slug ?? null, before: next });
      if (!alive(shell.root)) return;
      if (!p) { b.disabled = false; err.textContent = 'More threads could not be loaded. Please try again.'; return; }
      if (tab === 'waiting') { waiting = waiting.concat(p.items); waitNext = p.next; } else { const seen = new Set(threads.map(t => t.id)); threads = threads.concat(p.items.filter(t => !seen.has(t.id))); next = p.next; }
      draw();
      shell.status.textContent = 'More threads loaded.';
      const cards = panel.querySelectorAll<HTMLElement>('.cs-open');
      focusNode(cards[Math.min(was, cards.length - 1)] ?? null);
    });
    foot.append(b, err);
    return foot;
  }
  draw();
}

function plainCard(text: string, key?: HTMLElement | null): HTMLElement {
  const c = el('section', 'cs-card cs-empty'); c.append(el('p', 'cs-lead-read', text));
  if (key) c.append(key);
  return c;
}

/** #/circle for an admitted caller. The brochure page is already on screen; it is replaced only when every read answers and the forum is open. */
export async function openCircleHome(page: HTMLElement): Promise<void> {
  const [st, me] = await Promise.all([withTimeout(forumState(), FORUM_WAIT_MS, { open: false, can_post: false, is_moderator: false }), loadViewer()]);
  if (!alive(page) || !st.open) return;
  const [boards, threads, waiting] = await Promise.all([withTimeout(forumBoards(), FORUM_WAIT_MS, null), withTimeout(forumThreads({ limit: 20 }), FORUM_WAIT_MS, null), withTimeout(forumWaiting(), FORUM_WAIT_MS, null)]);
  if (!alive(page) || !boards?.open || !threads?.open || !waiting?.open) return;
  const shell = mountShell({ title: 'The Circle', me, current: 'circle', canPost: st.can_post });
  page.replaceWith(shell.root);
  mountThreadList(shell, { st, me, boards: boards.items, threads, waiting, board: null, arrival: !!me && takeArrival() });
}

/** #/circle/b/<slug>: the same card list under the same plate. */
export function renderCircleBoard(parent: HTMLElement, slug: string): void {
  shellPage(parent, {
    docTitle: 'Circle board — Kittech-Six',
    shell: me => ({ title: 'The Circle', me, current: 'circle', back: { label: 'Circle', href: '#/circle' } }),
    build: async (shell, st, me) => {
      const boards = await withTimeout(forumBoards(), FORUM_WAIT_MS, null);
      if (!alive(shell.root)) return;
      if (!boards?.open) throw new Error('no boards');
      const board = boards.items.find(b => b.slug === slug);
      if (!board) {
        shell.heading.textContent = 'That board is not here';
        shell.main.append(keyLink('Back to the Circle', '#/circle', 'paper', 'cs-key-fit'));
        return;
      }
      document.title = `${board.title} — The Circle — Kittech-Six`;
      shell.heading.textContent = board.title;
      const load = async (): Promise<void> => {
        const page = await withTimeout(forumThreads({ board: board.slug }), FORUM_WAIT_MS, null);
        if (!alive(shell.root)) return;
        shell.main.replaceChildren();
        shell.plate.querySelector('.cs-searchwrap')?.remove();
        if (!page || !page.open) { shell.main.append(failureCard('The threads could not be loaded. Please try again.', () => { void load(); })); return; }
        mountThreadList(shell, { st, me, boards: boards.items, threads: page, waiting: null, board, arrival: false });
      };
      await load();
    },
  });
}
