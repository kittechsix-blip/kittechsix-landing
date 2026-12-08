// Moderator view, Posts tab: the review queue (approve, restore, remove), and the controls for idea status and challenge review.
import { modDecide, modQueue, modSetReview, modSetStatus, forumThreads, type ForumCursor, type ForumHeldBecause, type ForumQueueItem, type ForumReviewStatus, type ForumStatus, type ForumThread } from '../utils/circle-forum.js';
import { BOARD_TITLES, STATUS_LABELS } from '../utils/circle-copy.js';
import { alive, authorText, chip, consultNode, dateText, el, errorText, flagWords, focusNode, liveRegion, REVIEW_LABELS, sourceNode } from './circle-forum-ui.js';

const WHY: Record<ForumHeldBecause, string> = {
  first_post: "A new member's first post.",
  screen: 'The identifier screen flagged it.',
  report: 'Reports hid it.',
  reported_live: 'Reported by members. It is still visible.',
};

export function mountModPosts(panel: HTMLElement): void {
  const status = liveRegion();
  const say = (m: string): void => { status.textContent = m; };

  // ---- queue
  const qh = el('h2', undefined, 'Waiting for review'); qh.id = 'cf-queue-h';
  const qlist = el('ul', 'cf-queue'); qlist.setAttribute('aria-labelledby', 'cf-queue-h');
  const qempty = el('p', 'cf-empty', 'Nothing is waiting for review.'); qempty.hidden = true;
  const qmore = el('button', 'circle-btn', 'Show more'); qmore.type = 'button'; qmore.hidden = true;
  let qcursor: ForumCursor | null = null;

  const row = (it: ForumQueueItem): HTMLLIElement => {
    const li = el('li', 'circle-req cf-queue-item');
    const meta = el('p', 'cf-meta');
    meta.append(chip(it.kind === 'thread' ? 'Post' : 'Reply'), chip(BOARD_TITLES[it.board] ?? it.board));
    const why = el('p', 'cf-why', WHY[it.held_because] ?? '');
    li.append(meta, why);
    if (it.flags.length) li.append(el('p', 'cf-flags', `The screen found: ${flagWords(it.flags as never)}.`));
    if (it.report_count) {
      li.append(el('p', 'cf-flags', it.report_count === 1 ? '1 report.' : `${it.report_count} reports.`));
      for (const n of it.report_notes) li.append(el('p', 'cf-report-note', `Reporter wrote: ${n}`));
    }
    li.append(el('h3', 'cf-queue-title', it.kind === 'thread' ? it.title ?? '' : `Reply in: ${it.thread_title ?? ''}`));
    li.append(el('p', 'cf-text', it.body));
    if (it.source_ref) { const p = el('p', 'cf-refline'); p.append('Source: ', sourceNode(it.source_ref)); li.append(p); }
    li.append(el('p', 'cf-who', `${authorText(it.author)}${it.author_is_new ? ', new member' : ''}. ${dateText(it.created_at)}.`));
    const bar = el('div', 'circle-actions');
    const act = (label: string): HTMLButtonElement => {
      const b = el('button', 'circle-btn', label); b.type = 'button';
      return b;
    };
    let busy = false; // one decision at a time per row
    const run = async (action: 'approve' | 'restore' | 'remove', buttons: HTMLButtonElement[]): Promise<void> => {
      if (busy) return;
      busy = true;
      buttons.forEach(b => { b.disabled = true; });
      const r = await modDecide(it.kind, it.id, action);
      if (!alive(panel)) return;
      busy = false;
      if (!r.ok) { buttons.forEach(b => { b.disabled = false; }); say(errorText(r.error)); return; }
      const next = li.nextElementSibling ?? li.previousElementSibling;
      li.remove();
      qempty.hidden = qlist.children.length > 0;
      say(action === 'remove' ? 'Removed.' : action === 'approve' ? 'Approved.' : 'Restored.');
      focusNode((next as HTMLElement | null) ?? qh);
    };
    const first = act(it.state === 'pending' ? 'Approve' : 'Restore');
    const rm = act('Remove');
    first.addEventListener('click', () => { void run(it.state === 'pending' ? 'approve' : 'restore', [first, rm]); });
    rm.addEventListener('click', () => {
      if (busy || li.querySelector('.cf-confirm')) return;
      const box = el('div', 'cf-confirm'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Confirm removal');
      const yes = act('Remove it'); const no = act('Keep it');
      box.append(el('p', undefined, 'Remove this for good? Its text is erased and cannot be brought back.'), yes, no);
      bar.hidden = true; li.append(box); focusNode(no);
      no.addEventListener('click', () => { box.remove(); bar.hidden = false; focusNode(rm); });
      yes.addEventListener('click', () => { void run('remove', [yes, no]); });
    });
    bar.append(first, rm);
    li.append(bar);
    return li;
  };

  const loadQueue = async (): Promise<void> => {
    qmore.disabled = true;
    const page = await modQueue(qcursor);
    if (!alive(panel)) return;
    qmore.disabled = false;
    if (!page) { say('The queue could not be loaded. Please try again.'); return; }
    for (const it of page.items) qlist.append(row(it));
    qcursor = page.next; qmore.hidden = !qcursor;
    qempty.hidden = qlist.children.length > 0;
  };
  qmore.addEventListener('click', () => { void loadQueue(); });

  // ---- status and review controls
  const control = (t: ForumThread, labels: Record<string, string>, current: string | null, id: string, save: (v: string) => Promise<{ ok: boolean }>, say2: (v: string) => string): HTMLElement => {
    const li = el('li', 'cf-control');
    const a = el('a', 'cf-title-link', t.title); a.href = '#/circle/t/' + t.id;
    const lab = el('label', undefined, 'Set to'); lab.htmlFor = id;
    const sel = el('select'); sel.id = id;
    for (const [v, l] of Object.entries(labels)) { const o = el('option', undefined, l); o.value = v; sel.append(o); }
    if (current) sel.value = current;
    let prev = sel.value;
    sel.addEventListener('change', async () => {
      sel.disabled = true;
      const r = await save(sel.value);
      if (!alive(panel)) return;
      sel.disabled = false;
      if (!r.ok) { sel.value = prev; say('That did not go through. Please try again.'); return; }
      prev = sel.value; say(say2(sel.value));
    });
    const h = el('h4'); h.append(a);
    li.append(h, lab, sel);
    return li;
  };

  const listSection = (heading: string, id: string, empty: string, fetch: (c: ForumCursor | null) => ReturnType<typeof forumThreads>, build: (t: ForumThread) => HTMLElement): HTMLElement => {
    const sec = el('section', 'cf-band'); sec.setAttribute('aria-labelledby', id);
    const h = el('h2', undefined, heading); h.id = id;
    const ul = el('ul', 'cf-controls');
    const e = el('p', 'cf-empty', empty); e.hidden = true;
    const more = el('button', 'circle-btn', 'Show more'); more.type = 'button'; more.hidden = true;
    let cur: ForumCursor | null = null;
    const load = async (): Promise<void> => {
      const p = await fetch(cur);
      if (!alive(panel)) return;
      if (!p) { say('That list could not be loaded. Please try again.'); return; }
      p.items.forEach(t => ul.append(build(t)));
      cur = p.next; more.hidden = !cur; e.hidden = ul.children.length > 0;
    };
    more.addEventListener('click', () => { void load(); });
    sec.append(h, e, ul, more);
    void load();
    return sec;
  };

  const statusLabels = STATUS_LABELS as Record<string, string>;
  const reviewLabels = REVIEW_LABELS as Record<string, string>;
  const setStatus = (t: ForumThread): HTMLElement => control(t, statusLabels, t.status, 'cf-st-' + t.id, v => modSetStatus(t.id, v as ForumStatus), v => `Status set to ${statusLabels[v]}.`);
  const ideas = listSection('Status of ideas', 'cf-status-h', 'No ideas yet.', c => forumThreads({ board: 'ideas', before: c, limit: 50 }), setStatus);
  const requests = listSection('Status of content requests', 'cf-status2-h', 'No content requests yet.', c => forumThreads({ board: 'content-requests', before: c, limit: 50 }), setStatus);
  const reviews = listSection('Review of challenges', 'cf-review-h', 'No challenges yet.', c => forumThreads({ kind: 'challenge', before: c, limit: 50 }), t => {
    const li = control(t, reviewLabels, t.review_status, 'cf-rv-' + t.id, v => modSetReview(t.id, v as ForumReviewStatus), v => `Review set to ${reviewLabels[v]}.`);
    if (t.consult_ref) { const p = el('p', 'cf-refline'); p.append('Consult: ', consultNode(t.consult_ref)); li.append(p); }
    return li;
  });

  panel.append(qh, qempty, qlist, qmore, ideas, requests, reviews, status);
  void loadQueue();
}
