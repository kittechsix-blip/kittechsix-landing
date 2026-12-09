// Forum pages for an admitted caller: the new-thread form and the challenge form (the board, thread and front pages are in circle-shell-*). Anyone else sees one plain line.
import { SVT_STEP } from '../data/svt-step.js';
import { forumBoards, forumState, type ForumBoard, type ForumState } from '../utils/circle-forum.js';
import { mountThreadForm } from './circle-forum-form.js';
import { FORUM_WAIT_MS, alive, closedPage, el, focusNode, liveRegion, withTimeout } from './circle-forum-ui.js';
import { shellPage } from './circle-shell.js';

const CLOSED: ForumState = { open: false, can_post: false, is_moderator: false };

/** Page shell: asks the database whether this caller is admitted; if not (or if anything fails) shows the one closed line. */
function forumPage(parent: HTMLElement, title: string, build: (holder: HTMLElement, st: ForumState) => Promise<void> | void): void {
  document.title = title;
  const holder = el('section', 'hub circle circle-flow cf-page');
  const wait = liveRegion(); wait.textContent = 'Loading.';
  holder.append(wait);
  parent.appendChild(holder);
  void (async () => {
    const st = await withTimeout(forumState(), FORUM_WAIT_MS, CLOSED);
    if (!alive(holder)) return;
    if (!st.open) { closedPage(holder, title); return; }
    wait.remove();
    try { await build(holder, st); } catch { if (alive(holder)) closedPage(holder, title); }
  })();
}

const head = (kicker: string, h1: string, intro?: string): HTMLElement => {
  const h = el('header', 'hub-page-head');
  const t = el('h1', undefined, h1); t.tabIndex = -1;
  h.append(el('p', 'hub-kicker', kicker), t);
  if (intro) h.append(el('p', 'hub-intro', intro));
  return h;
};
const back = (href: string, text: string): HTMLElement => { const p = el('p'); const a = el('a', 'circle-link', text); a.href = href; p.append(a); return p; };

async function boardTitles(): Promise<{ boards: ForumBoard[]; titles: Record<string, string> } | null> {
  const p = await withTimeout(forumBoards(), FORUM_WAIT_MS, null);
  if (!p || !p.open) return null;
  return { boards: p.items, titles: Object.fromEntries(p.items.map(b => [b.slug, b.title])) };
}

// ---- new thread ----------------------------------------------------------------------------------------------
export function renderCircleNewThread(parent: HTMLElement, board?: string): void {
  shellPage(parent, {
    docTitle: 'Start a thread — The Circle — Kittech-Six',
    shell: me => ({ title: 'Start a thread', me, current: 'new', back: { label: 'Circle', href: '#/circle' } }),
    build: async (shell, st) => {
      if (!st.can_post) { shell.main.append(el('p', 'circle-stage', 'Posting is for approved members.'), back('#/circle', 'Back to the Circle')); return; }
      const bt = await boardTitles();
      if (!alive(shell.root)) return;
      if (!bt) throw new Error('no boards');
      const slug = bt.boards.find(b => b.slug === board)?.slug ?? null;
      mountThreadForm(shell.main, { boards: bt.boards, board: slug });
      shell.main.append(back(slug ? '#/circle/b/' + slug : '#/circle', 'Cancel'));
      focusNode(shell.heading);
    },
  });
}

/** Challenge a step: the SVT step is the only one, and its text comes from the build, never from this file. */
export function renderCircleChallenge(parent: HTMLElement): void {
  forumPage(parent, 'Challenge a step — The Circle — Kittech-Six', async (holder, st) => {
    holder.append(head('The Circle', 'Challenge this step'));
    if (!st.can_post) { holder.append(el('p', 'circle-stage', 'Posting is for approved members.'), back('#/circle', 'Back to the Circle')); return; }
    const bt = await boardTitles();
    if (!alive(holder)) return;
    if (!bt) throw new Error('no boards');
    holder.append(el('p', 'cf-context', `${SVT_STEP.consultTitle}: ${SVT_STEP.nodeTitle}. Every challenge needs a source.`));
    mountThreadForm(holder, { boards: bt.boards, preset: { kind: 'challenge', board: 'cases-and-medicine', appTag: 'mymedkitt', consultRef: SVT_STEP.consultRef, stepTitle: SVT_STEP.nodeTitle } });
    holder.append(back('#/projects/mymedkitt', 'Cancel'));
    focusNode(holder.querySelector('h1'));
  });
}
