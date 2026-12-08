// Forum pages for an admitted caller: a board, a thread, the new-thread form, the challenge form. Anyone else sees one plain line.
import { SVT_STEP } from '../data/svt-step.js';
import { ROOMS } from '../utils/circle-copy.js';
import { STATUS_LABELS } from '../utils/circle-copy.js';
import {
  deleteOwn, forumBoards, forumState, forumThread, forumThreads, report, vote,
  type ForumBoard, type ForumCursor, type ForumReply, type ForumState, type ForumThread,
} from '../utils/circle-forum.js';
import { mountReplyForm, mountThreadForm } from './circle-forum-form.js';
import {
  FORUM_WAIT_MS, HELD_TEXT, REVIEW_LABELS, REVIEW_TEXT, alive, authorText, chip, closedPage, consultNode, dateText, el, errorText, focusNode, liveRegion, sourceNode, withTimeout,
} from './circle-forum-ui.js';

const CLOSED: ForumState = { open: false, can_post: false, is_moderator: false };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const boardBlurb = (title: string): string => ROOMS.find(r => r[0] === title)?.[1] ?? '';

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

/** One thread in a list: room, app, state chips, title link, who and when, counts. Member text goes in with textContent. */
export function threadRow(t: ForumThread, titles: Record<string, string>): HTMLLIElement {
  const li = el('li', 'cf-thread');
  li.dataset['thread'] = t.id;
  const meta = el('p', 'cf-meta');
  meta.append(el('span', 'cf-room', titles[t.board] ?? t.board), chip(t.app_tag));
  if (t.kind === 'challenge') meta.append(chip('Challenge'));
  if (t.status) meta.append(chip(STATUS_LABELS[t.status] ?? t.status));
  if (t.kind === 'challenge' && t.review_status) meta.append(chip(REVIEW_LABELS[t.review_status]));
  const h = el('h3', 'cf-thread-title'); const a = el('a', 'cf-title-link', t.title); a.href = '#/circle/t/' + t.id; h.append(a);
  const who = el('p', 'cf-who', `${authorText(t.author)}. ${dateText(t.created_at)}.`);
  const counts = el('p', 'cf-counts', t.reply_count === 0 ? 'No replies yet.' : t.reply_count === 1 ? '1 reply.' : `${t.reply_count} replies.`);
  if (t.status !== null) counts.textContent += t.vote_count === 1 ? ' 1 vote.' : ` ${t.vote_count} votes.`;
  li.append(meta, h, who, counts);
  if (t.held) li.append(el('p', 'cf-held-note', HELD_TEXT[t.held]));
  return li;
}

async function boardTitles(): Promise<{ boards: ForumBoard[]; titles: Record<string, string> } | null> {
  const p = await withTimeout(forumBoards(), FORUM_WAIT_MS, null);
  if (!p || !p.open) return null;
  return { boards: p.items, titles: Object.fromEntries(p.items.map(b => [b.slug, b.title])) };
}

// ---- board page ----------------------------------------------------------------------------------------------
export function renderCircleBoard(parent: HTMLElement, slug: string): void {
  forumPage(parent, 'Circle board — Kittech-Six', async (holder, st) => {
    const bt = await boardTitles();
    if (!alive(holder)) return;
    if (!bt) throw new Error('no boards');
    const board = bt.boards.find(b => b.slug === slug);
    if (!board) {
      holder.append(head('The Circle', 'That board is not here'), back('#/circle', 'Back to the Circle'));
      return;
    }
    document.title = `${board.title} — The Circle — Kittech-Six`;
    const h = head('The Circle', board.title, boardBlurb(board.title));
    holder.append(h);
    const actions = el('p', 'cf-actions');
    if (st.can_post) { const a = el('a', 'hub-primary circle-cta', 'Start a thread'); a.href = '#/circle/new/' + board.slug; actions.append(a); }
    const list = el('ul', 'cf-threads');
    const status = liveRegion();
    const more = el('button', 'circle-btn', 'Show more threads'); more.type = 'button'; more.hidden = true;
    const empty = el('p', 'cf-empty', 'No threads yet.'); empty.hidden = true;
    holder.append(actions, empty, list, more, status, back('#/circle', 'Back to the Circle'));
    let cursor: ForumCursor | null = null;
    const load = async (): Promise<void> => {
      more.disabled = true;
      const page = await forumThreads({ board: board.slug, before: cursor });
      if (!alive(holder)) return;
      more.disabled = false;
      if (!page) { status.textContent = 'The threads could not be loaded. Please try again.'; return; }
      status.textContent = '';
      for (const t of page.items) list.append(threadRow(t, bt.titles));
      cursor = page.next; more.hidden = !cursor;
      empty.hidden = list.children.length > 0;
    };
    more.addEventListener('click', () => { void load().then(() => { const rows = list.querySelectorAll('.cf-thread'); focusNode(rows[Math.max(0, rows.length - 20)] as HTMLElement); }); });
    await load();
  });
}

// ---- thread page ---------------------------------------------------------------------------------------------
export function renderCircleThread(parent: HTMLElement, id: string): void {
  forumPage(parent, 'Circle thread — Kittech-Six', async (holder, st) => {
    const unavailable = (): void => { holder.replaceChildren(head('The Circle', 'That thread is not available'), back('#/circle', 'Back to the Circle')); };
    if (!UUID.test(id)) { unavailable(); return; }
    const bt = await boardTitles();
    if (!alive(holder)) return;
    if (!bt) throw new Error('no boards');
    const first = await forumThread(id);
    if (!alive(holder)) return;
    if (!first) { holder.replaceChildren(head('The Circle', 'The thread could not be loaded'), back('#/circle', 'Back to the Circle')); return; }
    const thread = first.items[0];
    if (!thread) { unavailable(); return; }
    document.title = 'Circle thread — Kittech-Six';

    const status = liveRegion();
    const view = el('div', 'cf-thread-view');
    const replyBox = el('div', 'cf-reply-box');
    let replies: ForumReply[] = thread.replies ?? [];
    let cursor: ForumCursor | null = first.next;
    let current = thread;

    const say = (msg: string): void => { status.textContent = msg; };
    const confirmRow = (ask: string, yes: string, no: string, run: () => Promise<void>, host: HTMLElement, opener: HTMLButtonElement): void => {
      const box = el('div', 'cf-confirm'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', ask);
      const yesB = el('button', 'circle-btn', yes); yesB.type = 'button';
      const noB = el('button', 'circle-btn', no); noB.type = 'button';
      box.append(el('p', undefined, ask), yesB, noB);
      host.append(box); opener.hidden = true;
      focusNode(noB);
      noB.addEventListener('click', () => { box.remove(); opener.hidden = false; focusNode(opener); });
      let busy = false;
      yesB.addEventListener('click', () => { if (busy) return; busy = true; yesB.disabled = noB.disabled = true; void run().then(() => { busy = false; if (box.isConnected) yesB.disabled = noB.disabled = false; }); });
    };

    const reportUi = (kind: 'thread' | 'reply', targetId: string, host: HTMLElement): void => {
      const open = el('button', 'cf-quiet', 'Report'); open.type = 'button'; open.setAttribute('aria-expanded', 'false');
      const panel = el('form', 'cf-inline-form'); panel.hidden = true; panel.noValidate = true;
      const why = el('textarea'); why.rows = 2; why.maxLength = 200; why.id = 'cf-why-' + targetId;
      const lab = el('label', undefined, 'Why are you reporting this? (optional)'); lab.htmlFor = why.id;
      const err = el('p', 'cf-error'); err.setAttribute('role', 'alert'); err.tabIndex = -1;
      const send = el('button', 'circle-btn', 'Send report'); send.type = 'submit';
      const cancel = el('button', 'circle-btn', 'Cancel'); cancel.type = 'button';
      panel.append(lab, why, err, send, cancel);
      open.addEventListener('click', () => { panel.hidden = false; open.setAttribute('aria-expanded', 'true'); open.hidden = true; focusNode(why); });
      cancel.addEventListener('click', () => { panel.hidden = true; open.hidden = false; open.setAttribute('aria-expanded', 'false'); focusNode(open); });
      let busy = false;
      panel.addEventListener('submit', async e => {
        e.preventDefault();
        if (busy) return;
        busy = true; err.textContent = ''; send.disabled = true;
        const r = await report(kind, targetId, why.value.trim());
        if (!alive(holder)) return;
        busy = false; send.disabled = false;
        if (!r.ok) { err.textContent = r.error === 'screen_flagged' && r.detail ? r.detail : errorText(r.error); focusNode(err); return; }
        const done = el('p', 'cf-done', 'Report received. A moderator will look at it.');
        panel.replaceWith(done); open.remove(); say('Report received.'); focusNode(done);
      });
      host.append(open, panel);
    };

    const deleteUi = (kind: 'thread' | 'reply', targetId: string, host: HTMLElement): void => {
      const open = el('button', 'cf-quiet', 'Delete'); open.type = 'button';
      open.addEventListener('click', () => confirmRow('Delete this? It cannot be undone.', 'Delete', 'Keep it', async () => {
        const r = await deleteOwn(kind, targetId);
        if (!alive(holder)) return;
        if (!r.ok) { say(errorText(r.error)); return; }
        if (kind === 'thread') { window.location.hash = '#/circle/b/' + current.board; return; }
        say('Your reply was deleted.');
        await reload('Your reply was deleted.');
      }, host, open));
      host.append(open);
    };

    const voteUi = (t: ForumThread, host: HTMLElement): void => {
      const count = el('span', 'cf-votecount', t.vote_count === 1 ? '1 vote' : `${t.vote_count} votes`);
      host.append(count);
      if (!st.can_post || t.mine) return;
      const b = el('button', 'circle-btn cf-vote', t.voted ? 'Remove your vote' : 'Vote for this'); b.type = 'button'; b.setAttribute('aria-pressed', String(t.voted));
      let busy = false;
      b.addEventListener('click', async () => {
        if (busy) return;
        busy = true; b.disabled = true;
        const r = await vote(t.id, !t.voted);
        if (!alive(holder)) return;
        busy = false; b.disabled = false;
        if (!r.ok) { say(errorText(r.error)); return; }
        t.voted = r.voted; t.vote_count = r.voteCount;
        b.textContent = r.voted ? 'Remove your vote' : 'Vote for this'; b.setAttribute('aria-pressed', String(r.voted));
        count.textContent = r.voteCount === 1 ? '1 vote' : `${r.voteCount} votes`;
        say(r.voted ? 'Your vote is counted.' : 'Your vote was removed.');
      });
      host.append(b);
    };

    const replyItem = (r: ForumReply): HTMLLIElement => {
      const li = el('li', 'cf-reply'); li.id = 'cf-r-' + r.id; li.tabIndex = -1;
      li.append(el('p', 'cf-who', `${authorText(r.author)}. ${dateText(r.created_at)}.`), el('p', 'cf-text', r.body));
      if (r.held) li.append(el('p', 'cf-held-note', HELD_TEXT[r.held]));
      if (st.can_post) {
        const bar = el('div', 'cf-actions-row');
        if (r.mine) deleteUi('reply', r.id, bar); else reportUi('reply', r.id, bar);
        li.append(bar);
      }
      return li;
    };

    const draw = (): void => {
      const t = current;
      view.replaceChildren();
      const h = head('The Circle', t.title);
      const meta = el('p', 'cf-meta');
      meta.append(el('span', 'cf-room', bt.titles[t.board] ?? t.board), chip(t.app_tag));
      if (t.kind === 'challenge') meta.append(chip('Challenge'));
      if (t.status) meta.append(chip(STATUS_LABELS[t.status] ?? t.status));
      h.insertBefore(meta, h.querySelector('h1'));
      const card = el('article', 'cf-card');
      card.append(el('p', 'cf-who', `${authorText(t.author)}. ${dateText(t.created_at)}.`), el('p', 'cf-text', t.body));
      if (t.consult_ref) { const p = el('p', 'cf-refline'); p.append('Consult: ', consultNode(t.consult_ref)); card.append(p); }
      if (t.source_ref) { const p = el('p', 'cf-refline'); p.append('Source: ', sourceNode(t.source_ref)); card.append(p); }
      if (t.kind === 'challenge' && t.review_status) card.append(el('p', 'cf-review', `${REVIEW_LABELS[t.review_status]}. ${REVIEW_TEXT[t.review_status]}`));
      if (t.held) card.append(el('p', 'cf-held-note', HELD_TEXT[t.held]));
      const bar = el('div', 'cf-actions-row');
      if (t.status !== null) voteUi(t, bar);
      if (st.can_post) { if (t.mine) deleteUi('thread', t.id, bar); else reportUi('thread', t.id, bar); }
      card.append(bar);
      const list = el('ol', 'cf-replies');
      list.setAttribute('aria-label', 'Replies');
      for (const r of replies) list.append(replyItem(r));
      const sec = el('section', 'cf-band'); sec.setAttribute('aria-labelledby', 'cf-replies-h');
      const rh = el('h2', undefined, replies.length === 0 ? 'No replies yet' : 'Replies'); rh.id = 'cf-replies-h';
      sec.append(rh, list);
      if (cursor) {
        const more = el('button', 'circle-btn', 'Show more replies'); more.type = 'button';
        more.addEventListener('click', async () => {
          more.disabled = true;
          const page = await forumThread(id, { after: cursor });
          if (!alive(holder)) return;
          more.disabled = false;
          const nt = page?.items[0];
          if (!page || !nt) { say('More replies could not be loaded. Please try again.'); return; }
          const added = nt.replies ?? [];
          replies = replies.concat(added); cursor = page.next;
          draw();
          if (added[0]) focusNode(view.querySelector<HTMLElement>('#cf-r-' + added[0].id));
        });
        sec.append(more);
      }
      view.append(back('#/circle/b/' + t.board, `Back to ${bt.titles[t.board] ?? 'the board'}`), h, card, sec);
    };

    const reload = async (msg: string, focusId?: string): Promise<void> => {
      const page = await forumThread(id);
      if (!alive(holder)) return;
      const nt = page?.items[0];
      if (!page || !nt) { say(msg); return; }
      current = nt; replies = nt.replies ?? []; cursor = page.next;
      draw(); say(msg);
      focusNode(focusId ? view.querySelector<HTMLElement>('#cf-r-' + focusId) : view.querySelector<HTMLElement>('h1'));
    };

    draw();
    holder.append(view, status);
    if (st.can_post) {
      const h = el('h2', undefined, 'Write a reply'); h.id = 'cf-write-h';
      replyBox.append(h);
      holder.append(replyBox);
      mountReplyForm(replyBox, thread.id, r => {
        void reload(r.state === 'live' ? 'Your reply is posted.' : 'Your reply is waiting for review.', r.id);
      });
    }
  });
}

// ---- new thread ----------------------------------------------------------------------------------------------
export function renderCircleNewThread(parent: HTMLElement, board?: string): void {
  forumPage(parent, 'Start a thread — The Circle — Kittech-Six', async (holder, st) => {
    holder.append(head('The Circle', 'Start a thread'));
    if (!st.can_post) { holder.append(el('p', 'circle-stage', 'Posting is for approved members.'), back('#/circle', 'Back to the Circle')); return; }
    const bt = await boardTitles();
    if (!alive(holder)) return;
    if (!bt) throw new Error('no boards');
    const slug = bt.boards.find(b => b.slug === board)?.slug ?? null;
    mountThreadForm(holder, { boards: bt.boards, board: slug });
    holder.append(back(slug ? '#/circle/b/' + slug : '#/circle', 'Cancel'));
    focusNode(holder.querySelector('h1'));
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
