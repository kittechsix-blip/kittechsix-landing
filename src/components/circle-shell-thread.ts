// #/circle/t/<id>: the reading page. The post in the reading face, the consult beside it, every reply its own card.
import { CONSULT_CATEGORIES, CONSULT_LISTINGS } from '../data/consult-list.js';
import { previewHref } from '../data/release.js';
import { STATUS_LABELS } from '../utils/circle-copy.js';
import { deleteOwn, forumBoards, forumThread, report, vote, type ForumCursor, type ForumReply, type ForumThread } from '../utils/circle-forum.js';
import { appName } from '../utils/circle-shell-logic.js';
import { mountReplyForm } from './circle-forum-form.js';
import { FORUM_WAIT_MS, HELD_TEXT, REVIEW_LABELS, REVIEW_TEXT, alive, authorText, consultIdOf, consultNode, el, errorText, focusNode, sourceNode, withTimeout } from './circle-forum-ui.js';
import { icon, keyButton, keyLink, link, mono, plural, shellPage, statusTag, whenTime, type Shell } from './circle-shell.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LISTINGS = new Map(CONSULT_LISTINGS.map(c => [c.id, c] as const));
const CATEGORIES = new Map(CONSULT_CATEGORIES.map(c => [c.id, c.name] as const));

function authorLine(a: ForumThread['author']): HTMLElement {
  const p = el('p', 'cs-author');
  if (!a) { p.append(authorText(a)); return p; }
  p.append(el('strong', undefined, a.display_name), `, ${a.role_label} (self-declared)`);
  return p;
}

function consultBox(ref: string, appTag: string): HTMLElement | null {
  const c = LISTINGS.get(consultIdOf(ref));
  if (!c) return null;
  const box = el('aside', 'frame-box cs-consult'); box.setAttribute('aria-label', 'The consult this is about');
  box.append(el('h2', 'cs-consult-title', c.title));
  if (c.subtitle) box.append(el('p', 'cs-consult-sub', c.subtitle));
  const cat = CATEGORIES.get(c.categoryId); if (cat) box.append(el('p', 'cs-consult-cat', cat));
  box.append(link('cs-row cs-row-all', '', previewHref(appTag === 'my-vertigo-app' ? 'myvertigoapp' : 'mymedkitt')));
  box.lastElementChild!.append(el('span', 'cs-rtitle', 'See the preview'), icon('chevron', 'cs-i cs-i-s'));
  return box;
}

export function renderCircleThread(parent: HTMLElement, id: string): void {
  let openReply = (): void => { /* set once the thread has loaded */ };
  let replyKey: HTMLButtonElement | undefined;
  shellPage(parent, {
    docTitle: 'Circle thread — Kittech-Six',
    shell: (me, st) => {
      const reply = me && st.can_post ? keyButton('Reply', 'paper', 'cs-key-compact cs-key-on-plate') : undefined;
      if (reply) { reply.hidden = true; replyKey = reply; } // shown only once the thread has loaded and there is a form to open
      reply?.addEventListener('click', () => openReply());
      return { title: 'The Circle', me, current: 'circle', side: 'none', compact: true, back: { label: 'Threads', href: '#/circle' }, ...(reply ? { extraKey: reply } : {}) };
    },
    build: (shell, st) => buildThread(shell, st, id, fn => { openReply = fn; if (replyKey) replyKey.hidden = false; }),
  });
}

async function buildThread(shell: Shell, st: { can_post: boolean }, id: string, setOpen: (fn: () => void) => void): Promise<void> {
  const unavailable = (text: string): void => { shell.heading.textContent = text; shell.main.append(keyLink('Back to the Circle', '#/circle', 'paper', 'cs-key-fit')); };
  if (!UUID.test(id)) { unavailable('That thread is not available'); return; }
  const boards = await withTimeout(forumBoards(), FORUM_WAIT_MS, null);
  if (!alive(shell.root)) return;
  if (!boards?.open) throw new Error('no boards');
  const titles: Record<string, string> = Object.fromEntries(boards.items.map(b => [b.slug, b.title]));
  const first = await forumThread(id);
  if (!alive(shell.root)) return;
  if (!first) { unavailable('The thread could not be loaded'); return; }
  const thread = first.items[0];
  if (!thread) { unavailable('That thread is not available'); return; }

  let current = thread;
  let replies: ForumReply[] = thread.replies ?? [];
  let cursor: ForumCursor | null = first.next;
  const say = (msg: string): void => { shell.status.textContent = msg; };
  const view = el('div', 'cs-read');
  const replyBox = el('section', 'cs-card cs-replybox'); replyBox.hidden = true;
  replyBox.append(el('h2', undefined, 'Write a reply'));
  shell.main.append(view);
  const showReply = (): void => { replyBox.hidden = false; replyBox.scrollIntoView({ block: 'center' }); focusNode(replyBox.querySelector('textarea')); };
  setOpen(showReply);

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
      if (!alive(shell.root)) return;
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
      if (!alive(shell.root)) return;
      if (!r.ok) { say(errorText(r.error)); return; }
      if (kind === 'thread') { window.location.hash = '#/circle/b/' + current.board; return; }
      await reload('Your reply was deleted.');
    }, host, open));
    host.append(open);
  };

  const voteUi = (t: ForumThread, host: HTMLElement): void => {
    const count = el('span', 'cs-count cs-votecount');
    const paint = (): void => { count.replaceChildren(icon('vote', 'cs-i cs-i-s'), mono(t.vote_count), ' ' + plural(t.vote_count, 'vote', 'votes')); };
    paint(); host.append(count);
    if (!st.can_post || t.mine) return;
    const b = keyButton(t.voted ? 'Remove your vote' : 'Vote for this', 'paper'); b.setAttribute('aria-pressed', String(t.voted));
    let busy = false;
    b.addEventListener('click', async () => {
      if (busy) return;
      busy = true; b.disabled = true;
      const r = await vote(t.id, !t.voted);
      if (!alive(shell.root)) return;
      busy = false; b.disabled = false;
      if (!r.ok) { say(errorText(r.error)); return; }
      t.voted = r.voted; t.vote_count = r.voteCount;
      b.textContent = r.voted ? 'Remove your vote' : 'Vote for this'; b.setAttribute('aria-pressed', String(r.voted));
      paint(); say(r.voted ? 'Your vote is counted.' : 'Your vote was removed.');
    });
    host.append(b);
  };

  const head = (a: ForumThread['author'], iso: string): HTMLElement => { const h = el('div', 'cs-head'); h.append(authorLine(a), whenTime(iso)); return h; };
  const replyCard = (r: ForumReply): HTMLElement => {
    const li = el('li', 'cs-card cs-reply'); li.id = 'cf-r-' + r.id; li.tabIndex = -1;
    li.append(head(r.author, r.created_at), el('p', 'cs-prose', r.body));
    if (r.held) li.append(el('p', 'cf-held-note', HELD_TEXT[r.held]));
    if (st.can_post) { const bar = el('div', 'cs-actions'); if (r.mine) deleteUi('reply', r.id, bar); else reportUi('reply', r.id, bar); li.append(bar); }
    return li;
  };

  const jump = (target: HTMLElement | null): void => { if (!target) return; target.scrollIntoView({ block: 'start' }); focusNode(target); };

  const draw = (): void => {
    const t = current;
    shell.heading.textContent = t.title;
    shell.plate.querySelector('.cs-plate-meta')?.remove();
    const pm = el('p', 'cs-plate-meta');
    pm.append(`${titles[t.board] ?? t.board} · ${appName(t.app_tag)} · `, mono(t.reply_count), ' ' + plural(t.reply_count, 'reply', 'replies'));
    if (t.status) pm.append(' · ' + (STATUS_LABELS[t.status] ?? t.status));
    shell.plate.append(pm);

    const post = el('article', 'cs-card cs-post'); post.id = 'cs-post'; post.tabIndex = -1;
    post.append(head(t.author, t.created_at), el('p', 'cs-prose', t.body));
    if (t.consult_ref && !LISTINGS.has(consultIdOf(t.consult_ref))) { const p = el('p', 'cs-refline'); p.append('Consult: ', consultNode(t.consult_ref)); post.append(p); }
    if (t.source_ref) { const p = el('p', 'cs-refline'); p.append('Source: ', sourceNode(t.source_ref)); post.append(p); }
    if (t.kind === 'challenge' && t.review_status) post.append(el('p', 'cf-review', `${REVIEW_LABELS[t.review_status]}. ${REVIEW_TEXT[t.review_status]}`));
    if (t.held) post.append(el('p', 'cf-held-note', HELD_TEXT[t.held]));
    const bar = el('div', 'cs-actions');
    if (t.status !== null) { bar.append(statusTag(t.status)); voteUi(t, bar); }
    if (st.can_post) { if (t.mine) deleteUi('thread', t.id, bar); else reportUi('thread', t.id, bar); }
    if (bar.childElementCount) post.append(bar);

    const aside = el('div', 'cs-aside');
    const box = t.consult_ref ? consultBox(t.consult_ref, t.app_tag) : null; if (box) aside.append(box);
    if (replies.length >= 3) {
      const out = el('nav', 'cs-card cs-outline'); out.setAttribute('aria-labelledby', 'cs-outline-h');
      const oh = el('h2', undefined, 'In this thread'); oh.id = 'cs-outline-h';
      const ol = el('ol');
      const item = (label: string, a: ForumThread['author'], target: () => HTMLElement | null): void => {
        const li = el('li'); const b = el('button', 'cs-jump'); b.type = 'button';
        const nm = el('span', 'cs-jn'); nm.append(el('strong', undefined, a ? a.display_name : 'Name not shown'));
        if (a) nm.append(el('small', undefined, `${a.role_label} (self-declared)`));
        b.append(el('span', 'cs-ord cs-mono', label), nm);
        b.addEventListener('click', () => jump(target()));
        li.append(b); ol.append(li);
      };
      item('Post', t.author, () => view.querySelector<HTMLElement>('#cs-post'));
      replies.forEach((r, i) => item(String(i + 1), r.author, () => view.querySelector<HTMLElement>('#cf-r-' + r.id)));
      out.append(oh, ol); aside.append(out);
    }

    const sec = el('section', 'cs-replies'); sec.setAttribute('aria-labelledby', 'cf-replies-h');
    const rh = el('h2', undefined, replies.length === 0 ? 'No replies yet' : 'Replies'); rh.id = 'cf-replies-h';
    sec.append(rh);
    if (replies.length) { const list = el('ol', 'cs-replylist'); list.setAttribute('aria-label', 'Replies'); for (const r of replies) list.append(replyCard(r)); sec.append(list); }
    if (cursor) {
      const more = keyButton('Show more replies', 'paper');
      more.addEventListener('click', async () => {
        more.disabled = true;
        const page = await forumThread(id, { after: cursor });
        if (!alive(shell.root)) return;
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
    if (st.can_post) { const rk = keyButton('Reply', 'primary', 'cs-key-main cs-key-fit'); rk.addEventListener('click', showReply); sec.append(rk, replyBox); }
    view.replaceChildren(post, aside, sec);
  };

  const reload = async (msg: string, focusId?: string): Promise<void> => {
    const page = await forumThread(id);
    if (!alive(shell.root)) return;
    const nt = page?.items[0];
    if (!page || !nt) { say(msg); return; }
    current = nt; replies = nt.replies ?? []; cursor = page.next;
    draw(); say(msg);
    focusNode(focusId ? view.querySelector<HTMLElement>('#cf-r-' + focusId) : shell.heading);
  };

  draw();
  if (st.can_post) mountReplyForm(replyBox, thread.id, r => { replyBox.hidden = true; void reload(r.state === 'live' ? 'Your reply is posted.' : 'Your reply is waiting for review.', r.id); });
}
