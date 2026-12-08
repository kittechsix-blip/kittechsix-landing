// A reading card for one step of the myMedKitt SVT consult, with its citation. The text comes from src/data/svt-step.ts, which
// scripts/build-svt-step.mjs reads out of myMedKitt origin/main; nothing clinical is typed here. The card is public.
// Under it, a caller the forum admits sees "Challenge this step" and the real review log of challenges on this step.
import { SVT_STEP } from '../data/svt-step.js';
import { forumState, forumThreads, type ForumCursor } from '../utils/circle-forum.js';
import { FORUM_WAIT_MS, REVIEW_LABELS, REVIEW_TEXT, alive, authorText, chip, dateText, el, liveRegion, sourceNode, withTimeout } from './circle-forum-ui.js';

const TOKEN = /\*\*|\[[^\]]*\]\([^)]*\)|[^*[]+|[*[]/g;

/** One line of the step: **bold** markers are honoured, a [label](target) link shows its label only; everything else is plain text. */
function line(raw: string): HTMLElement {
  const p = el('p', 'svt-line');
  let bold = false;
  for (const tok of raw.match(TOKEN) ?? []) {
    if (tok === '**') { bold = !bold; continue; }
    const link = /^\[([^\]]*)\]\([^)]*\)$/.exec(tok);
    const text = document.createTextNode(link ? link[1]! : tok);
    if (bold) { const b = el('strong'); b.append(text); p.append(b); } else p.append(text);
  }
  return p;
}

export function svtStepCard(): HTMLElement {
  const sec = el('section', 'svt');
  sec.id = 'svt-step'; sec.tabIndex = -1; sec.setAttribute('aria-labelledby', 'svt-step-h');
  const h2 = el('h2', undefined, 'A step in the SVT consult'); h2.id = 'svt-step-h';
  const card = el('div', 'svt-card frame-box');
  card.append(el('p', 'svt-from', `myMedKitt, ${SVT_STEP.consultTitle}`), el('h3', 'svt-title', SVT_STEP.nodeTitle));
  const body = el('div', 'svt-body');
  for (const raw of SVT_STEP.body.split('\n')) if (raw.trim()) body.append(line(raw));
  card.append(body);
  const cites = el('div', 'svt-cites');
  cites.append(el('h4', undefined, 'Source the consult cites for this step'));
  const ul = el('ul', 'svt-citelist');
  for (const c of SVT_STEP.citations) ul.append(el('li', undefined, `[${c.num}] ${c.text}`));
  cites.append(ul); card.append(cites);

  const slot = el('div', 'svt-slot');
  const join = el('p', 'svt-note');
  const a = el('a', 'circle-link', 'The Circle'); a.href = '#/circle';
  join.append('Members of the Circle will be able to challenge this step with a source. ', a);
  slot.append(join);
  sec.append(h2, card, slot);

  void (async () => {
    const st = await withTimeout(forumState(), FORUM_WAIT_MS, { open: false, can_post: false, is_moderator: false });
    if (!alive(sec) || !st.open) return;
    const first = await withTimeout(forumThreads({ kind: 'challenge', consultRef: SVT_STEP.consultRef }), FORUM_WAIT_MS, null);
    if (!alive(sec) || !first || !first.open) return;
    slot.replaceChildren();
    if (st.can_post) {
      const go = el('a', 'hub-primary circle-cta', 'Challenge this step'); go.href = '#/circle/challenge';
      slot.append(go);
    } else slot.append(join);
    const head = el('h3', 'svt-loghead', 'Review log'); head.id = 'svt-log-h';
    const list = el('ol', 'svt-log'); list.setAttribute('aria-labelledby', 'svt-log-h');
    const empty = el('p', 'svt-note', 'No challenges yet.');
    const more = el('button', 'circle-btn', 'Show more'); more.type = 'button'; more.hidden = true;
    const status = liveRegion();
    slot.append(head, empty, list, more, status);
    const add = (items: typeof first.items): void => {
      for (const t of items) {
        const li = el('li', 'svt-entry');
        const row = el('p', 'cf-meta');
        if (t.review_status) row.append(chip(REVIEW_LABELS[t.review_status]));
        const h = el('h4'); const link = el('a', 'cf-title-link', t.title); link.href = '#/circle/t/' + t.id; h.append(link);
        li.append(row, h);
        if (t.review_status) li.append(el('p', 'cf-review', REVIEW_TEXT[t.review_status]));
        if (t.source_ref) { const p = el('p', 'cf-refline'); p.append('Source: ', sourceNode(t.source_ref)); li.append(p); }
        li.append(el('p', 'cf-who', `${authorText(t.author)}. ${dateText(t.created_at)}.`));
        list.append(li);
      }
      empty.hidden = list.children.length > 0;
    };
    let cursor: ForumCursor | null = first.next;
    add(first.items); more.hidden = !cursor;
    more.addEventListener('click', async () => {
      more.disabled = true;
      const p = await forumThreads({ kind: 'challenge', consultRef: SVT_STEP.consultRef, before: cursor });
      if (!alive(sec)) return;
      more.disabled = false;
      if (!p) { status.textContent = 'More challenges could not be loaded. Please try again.'; return; }
      add(p.items); cursor = p.next; more.hidden = !cursor;
    });
  })().catch(() => { /* card stays as it is */ });
  return sec;
}
