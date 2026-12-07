// The Circle front page for an admitted caller: threads waiting for a first reply, then the four boards with their real counts.
// For anyone else nothing here runs to completion and the page stays exactly as it is when the forum is closed.
import { ROOMS } from '../utils/circle-copy.js';
import { forumBoards, forumState, forumWaiting, type ForumBoard, type ForumCursor } from '../utils/circle-forum.js';
import { mountReplyForm } from './circle-forum-form.js';
import { FORUM_WAIT_MS, alive, el, focusNode, liveRegion, withTimeout } from './circle-forum-ui.js';
import { threadRow } from './circle-forum-pages.js';

const SOON = "You're in. Discussion opens shortly.";

/** When the forum is open the "opens shortly" line is no longer true; this is the only line it changes. */
export function refreshOpenLine(page: HTMLElement): void {
  if (!page.hasAttribute('data-forum-open')) return;
  const line = page.querySelector<HTMLElement>('.circle-member > .circle-stage');
  if (line && line.textContent === SOON) line.textContent = "You're in.";
  const mod = page.querySelector<HTMLElement>('.circle-member > a.circle-link');
  if (mod && mod.getAttribute('href') === '#/circle/moderate') mod.textContent = 'Moderate requests and posts';
}

export async function mountForumHome(page: HTMLElement): Promise<void> {
  const st = await withTimeout(forumState(), FORUM_WAIT_MS, { open: false, can_post: false, is_moderator: false });
  if (!alive(page) || !st.open) return;
  const [boards, waiting] = await Promise.all([withTimeout(forumBoards(), FORUM_WAIT_MS, null), withTimeout(forumWaiting(), FORUM_WAIT_MS, null)]);
  if (!alive(page) || !boards || !boards.open || !waiting || !waiting.open) return;

  page.setAttribute('data-forum-open', '');
  page.classList.add('circle-live');
  if (st.can_post) page.classList.add('circle-live-member');
  refreshOpenLine(page);
  const h1 = page.querySelector<HTMLElement>('.hub-page-head h1');
  if (h1) h1.textContent = 'A place to talk shop.';

  const titles: Record<string, string> = Object.fromEntries(boards.items.map(b => [b.slug, b.title]));
  const sec = el('section', 'cf-home'); sec.setAttribute('data-forum-home', '');
  const status = liveRegion();

  // --- waiting for a first reply
  const total = boards.items.reduce((n, b) => n + b.waiting_count, 0);
  const wh = el('h2', undefined, 'Waiting for a first reply'); wh.id = 'cf-waiting-h';
  const wsec = el('section', 'cf-band'); wsec.setAttribute('aria-labelledby', 'cf-waiting-h');
  const count = el('p', 'cf-count');
  const note = el('p', 'cf-hint', 'Oldest first.');
  const empty = el('p', 'cf-empty', 'Nothing is waiting.');
  const list = el('ul', 'cf-threads');
  const more = el('button', 'circle-btn', 'Show more'); more.type = 'button'; more.hidden = true;
  wsec.append(wh, count, note, empty, list, more);
  let left = total;
  const showCount = (): void => { count.textContent = left === 1 ? '1 thread is waiting.' : `${left} threads are waiting.`; empty.hidden = list.children.length > 0 || left > 0; count.hidden = left === 0; note.hidden = left === 0; };

  const addRows = (items: typeof waiting.items): void => {
    for (const t of items) {
      const li = threadRow(t, titles);
      if (st.can_post && !t.mine) {
        const open = el('button', 'circle-btn', 'Reply'); open.type = 'button'; open.setAttribute('aria-expanded', 'false');
        open.setAttribute('aria-label', 'Reply to ' + t.title);
        const slot = el('div', 'cf-inline-reply'); slot.hidden = true;
        open.addEventListener('click', () => {
          if (!slot.hidden) { slot.hidden = true; slot.replaceChildren(); open.setAttribute('aria-expanded', 'false'); return; }
          slot.hidden = false; open.setAttribute('aria-expanded', 'true');
          mountReplyForm(slot, t.id, r => {
            if (r.state === 'live') {
              status.textContent = 'Your reply is posted. That thread is no longer waiting.';
              const next = li.nextElementSibling ?? li.previousElementSibling;
              li.remove(); left = Math.max(0, left - 1); showCount();
              focusNode((next as HTMLElement | null) ?? wh);
            } else {
              slot.replaceChildren(el('p', 'cf-held-note', r.holdReasonPlain ?? 'Your reply is waiting for review.'));
              status.textContent = 'Your reply is waiting for review.';
            }
          });
          focusNode(slot.querySelector('textarea'));
        });
        li.append(open, slot);
      }
      list.append(li);
    }
  };
  addRows(waiting.items);
  let cursor: ForumCursor | null = waiting.next; more.hidden = !cursor;
  more.addEventListener('click', async () => {
    more.disabled = true;
    const p = await forumWaiting({ after: cursor });
    if (!alive(page)) return;
    more.disabled = false;
    if (!p) { status.textContent = 'More threads could not be loaded. Please try again.'; return; }
    addRows(p.items); cursor = p.next; more.hidden = !cursor;
  });
  showCount();

  // --- boards
  const bh = el('h2', undefined, 'Boards'); bh.id = 'cf-boards-h';
  const bsec = el('section', 'cf-band'); bsec.setAttribute('aria-labelledby', 'cf-boards-h');
  const rows = el('ul', 'cf-boards');
  const boardRow = (b: ForumBoard): HTMLLIElement => {
    const li = el('li', 'cf-board');
    const h = el('h3'); const a = el('a', 'cf-title-link', b.title); a.href = '#/circle/b/' + b.slug; h.append(a);
    const blurb = ROOMS.find(r => r[0] === b.title)?.[1];
    const counts = b.thread_count === 0 ? 'No threads yet.' : `${b.thread_count} ${b.thread_count === 1 ? 'thread' : 'threads'}, ${b.waiting_count} waiting.`;
    li.append(h);
    if (blurb) li.append(el('p', 'cf-blurb', blurb));
    li.append(el('p', 'cf-counts', counts));
    return li;
  };
  boards.items.forEach(b => rows.append(boardRow(b)));
  bsec.append(bh, rows);
  if (st.can_post) { const p = el('p', 'cf-actions'); const a = el('a', 'hub-primary circle-cta', 'Start a thread'); a.href = '#/circle/new'; p.append(a); bsec.append(p); }

  sec.append(wsec, bsec, status);
  page.querySelector('.hub-page-head')!.after(sec);
}
