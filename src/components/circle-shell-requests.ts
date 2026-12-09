// #/circle/requests: the ideas and content-requests boards as a ledger. Grouped by app, then by consult, each request with its four-stage track.
import { ROOMS, STATUS_LABELS } from '../utils/circle-copy.js';
import { forumThread, forumThreads, modSetStatus, vote, type ForumBoardSlug, type ForumStatus, type ForumThread } from '../utils/circle-forum.js';
import { STAGES, filterStage, groupRequests, ledgerTotals, stageCounts, type StageFilter } from '../utils/circle-shell-logic.js';
import { FORUM_WAIT_MS, alive, authorText, consultTitle, el, errorText, focusNode, withTimeout } from './circle-forum-ui.js';
import { failureCard, icon, link, mono, plural, purposeCard, shellPage, type Shell } from './circle-shell.js';

const BOARDS: ForumBoardSlug[] = ['ideas', 'content-requests'];
const PAGE = 50, MAX_PAGES = 20;
const FILTERS: ReadonlyArray<{ id: StageFilter; label: string }> = [{ id: 'all', label: 'All' }, ...STAGES.map(s => ({ id: s as StageFilter, label: STATUS_LABELS[s] ?? s }))];

/** Every request on both boards, paged. Null when any read fails (a failed read is never shown as an empty ledger). */
async function loadAll(): Promise<{ items: ForumThread[]; open: boolean } | null> {
  const per = await Promise.all(BOARDS.map(async board => {
    const out: ForumThread[] = []; let before = null as { at: string; id: string } | null;
    for (let i = 0; i < MAX_PAGES; i++) {
      const p = await withTimeout(forumThreads({ board, limit: PAGE, before }), FORUM_WAIT_MS, null);
      if (!p) return null;
      if (!p.open) return { open: false, out };
      out.push(...p.items);
      if (!p.next) break;
      before = p.next;
    }
    return { open: true, out };
  }));
  if (per.some(r => r === null)) return null;
  const ok = per as Array<{ open: boolean; out: ForumThread[] }>;
  return { open: ok.every(r => r.open), items: ok.flatMap(r => r.out) };
}

export function renderCircleRequests(parent: HTMLElement): void {
  shellPage(parent, {
    docTitle: 'Requests — The Circle — Kittech-Six',
    shell: me => ({ title: 'Ideas and Content Requests', me, current: 'requests', compact: true }),
    build: async (shell, st, me) => {
      const run = async (): Promise<void> => {
        shell.main.replaceChildren(); shell.plate.querySelector('.cs-stats')?.remove();
        const all = await loadAll();
        if (!alive(shell.root)) return;
        if (!all) { shell.main.append(failureCard('The requests could not be loaded. Please try again.', () => { void run().catch(() => { window.location.hash = '#/circle'; }); })); return; }
        if (!all.open) throw new Error('closed');
        draw(shell, all.items, { canVote: !!me && st.can_post, isMod: st.is_moderator, canPost: st.can_post, signedIn: !!me });
      };
      await run();
    },
  });
}

interface Who { canVote: boolean; isMod: boolean; canPost: boolean; signedIn: boolean }

function draw(shell: Shell, items: ForumThread[], who: Who): void {
  let filter: StageFilter = 'all';
  const title = (id: string): string | null => consultTitle(id);
  const stats = el('dl', 'cs-stats');
  const fillStats = (): void => {
   const totals = ledgerTotals(items, title);
   stats.replaceChildren();
   for (const [n, label] of [[totals.requests, plural(totals.requests, 'request', 'requests')], [totals.votes, plural(totals.votes, 'vote', 'votes')], [totals.consults, plural(totals.consults, 'consult named', 'consults named')]] as const) {
    const d = el('div'); const dd = el('dd'); dd.append(mono(n)); d.append(dd, el('dt', undefined, label)); stats.append(d);
   }
  };
  fillStats();
  shell.plate.append(stats);

  if (items.length === 0) {
    shell.main.append(purposeCard({ lead: [ROOMS[2]![0], ROOMS[2]![1]].join('. ') + ' ' + [ROOMS[3]![0], ROOMS[3]![1]].join('. '), note: 'No requests have been posted yet.', rooms: null, signedIn: who.signedIn, canPost: who.canPost, startHref: '#/circle/new/content-requests', startLabel: 'Start a request' }));
    return;
  }

  const strip = el('section', 'cs-card cs-strip'); strip.setAttribute('aria-labelledby', 'cs-strip-h');
  const sh = el('h2', undefined, 'Where requests stand'); sh.id = 'cs-strip-h';
  const keys = el('div', 'cs-stagekeys'); keys.setAttribute('role', 'group'); keys.setAttribute('aria-labelledby', 'cs-strip-h');
  strip.append(sh, keys);
  const ledger = el('div', 'cs-ledger');
  const say = el('p', 'cs-notice'); say.setAttribute('role', 'status'); say.setAttribute('aria-live', 'polite');
  shell.main.append(strip, say, ledger);

  const track = (t: ForumThread): HTMLElement => {
    const cur = t.status ?? 'open';
    const ol = el('ol', 'cs-track'); ol.setAttribute('aria-label', 'Status');
    STAGES.forEach((s, i) => {
      const at = STAGES.indexOf(cur), li = el('li');
      const cls = 'cs-st' + (i === at ? ' is-cur' : i < at ? ' is-past' : '');
      const label = STATUS_LABELS[s] ?? s;
      if (who.isMod) {
        const b = el('button', cls); b.type = 'button'; b.setAttribute('aria-pressed', String(i === at)); b.setAttribute('aria-label', `Move to ${label}: ${t.title}`);
        b.append(icon(s, 'cs-i cs-i-s'), label);
        b.addEventListener('click', () => { void move(t, s, b); });
        li.append(b);
      } else {
        const sp = el('span', cls); if (i === at) sp.setAttribute('aria-current', 'step');
        sp.append(icon(s, 'cs-i cs-i-s'), label); li.append(sp);
      }
      ol.append(li);
    });
    return ol;
  };

  async function move(t: ForumThread, s: ForumStatus, b: HTMLButtonElement): Promise<void> {
    if ((t.status ?? 'open') === s) return;
    b.disabled = true; say.textContent = '';
    const r = await modSetStatus(t.id, s);
    let seen: ForumStatus | null = null;
    if (r.ok) { const p = await forumThread(t.id); seen = p?.items[0]?.status ?? null; }
    if (!alive(shell.root)) return;
    if (!r.ok || seen !== s) { b.disabled = false; say.textContent = r.ok ? errorText('unknown') : errorText(r.error); return; }
    t.status = seen; paint(); say.textContent = `Moved to ${STATUS_LABELS[s] ?? s}.`;
    focusNode(ledger.querySelector<HTMLElement>(`[data-id="${t.id}"] .is-cur`));
  }

  const voteBox = (t: ForumThread): HTMLElement => {
    const inner = (): Node[] => [icon('vote', 'cs-i'), mono(t.vote_count), el('span', 'cs-vl', plural(t.vote_count, 'vote', 'votes'))];
    if (!who.canVote || t.mine) { const d = el('div', 'cs-vote cs-vote-ro'); d.append(...inner()); return d; }
    const b = el('button', 'cs-vote cs-vote-key'); b.type = 'button'; b.setAttribute('aria-pressed', String(t.voted));
    b.setAttribute('aria-label', (t.voted ? 'Remove your vote from ' : 'Vote for ') + t.title); b.append(...inner());
    let busy = false;
    b.addEventListener('click', async () => {
      if (busy) return; busy = true; b.disabled = true;
      const r = await vote(t.id, !t.voted);
      if (!alive(shell.root)) return;
      if (!r.ok) { busy = false; b.disabled = false; say.textContent = errorText(r.error); return; }
      t.voted = r.voted; t.vote_count = r.voteCount; paint(); fillStats();
      say.textContent = r.voted ? 'Your vote is counted.' : 'Your vote was removed.';
      focusNode(ledger.querySelector<HTMLElement>(`[data-id="${t.id}"] .cs-vote-key`));
    });
    return b;
  };

  const row = (t: ForumThread): HTMLElement => {
    const li = el('li', 'cs-req'); li.dataset['id'] = t.id;
    const body = el('div', 'cs-reqbody');
    const h = el('p', 'cs-reqh'); h.append(link('cs-reqtitle', t.title, '#/circle/t/' + t.id));
    const by = el('p', 'cs-reqby', authorText(t.author));
    if (t.reply_count > 0) { const r = el('span', 'cs-mono cs-rep', `${t.reply_count} ${plural(t.reply_count, 'reply', 'replies')}`); by.append(' ', r); }
    body.append(h, by);
    li.append(voteBox(t), body, track(t));
    return li;
  };

  function paint(): void {
    const counts = stageCounts(items);
    keys.replaceChildren();
    for (const f of FILTERS) {
      const b = el('button', 'cs-stagekey'); b.type = 'button'; b.setAttribute('aria-pressed', String(f.id === filter));
      b.append(el('span', undefined, f.label), mono(counts[f.id]));
      b.addEventListener('click', () => { filter = f.id; paint(); });
      keys.append(b);
    }
    ledger.replaceChildren();
    const shown = filterStage(items, filter);
    if (shown.length === 0) { const c = el('section', 'cs-card cs-empty'); c.append(el('p', 'cs-lead-read', 'No requests are at this stage among those loaded.')); ledger.append(c); return; }
    for (const app of groupRequests(shown, title)) {
      const box = el('section', 'frame-box cs-app'); box.setAttribute('aria-label', app.name);
      const head = el('div', 'cs-apphead'); head.append(el('h3', undefined, app.name));
      const n = el('span', 'cs-bcount'); n.append(mono(app.requests), ` ${plural(app.requests, 'request', 'requests')}, `, mono(app.votes), ` ${plural(app.votes, 'vote', 'votes')}`);
      head.append(n); box.append(head);
      for (const c of app.consults) {
        const g = el('div', 'cs-group');
        const gh = el('div', 'cs-grouphead');
        gh.append(el('h4', 'cs-consult-name', c.title ?? 'Not about one consult'));
        const gn = el('span', 'cs-gcount'); gn.append(mono(c.items.length), ` ${plural(c.items.length, 'request', 'requests')}, `, mono(c.votes), ` ${plural(c.votes, 'vote', 'votes')}`);
        gh.append(gn);
        const ul = el('ul', 'cs-reqs'); for (const t of c.items) ul.append(row(t));
        g.append(gh, ul); box.append(g);
      }
      ledger.append(box);
    }
  }
  paint();
}
