// The six pieces under the cycle on #/agents, in order: where a finding goes, the sources on a screen, the
// morning test, the morning report, the nights, and the corrections. Clinical text comes from the data files.
import { REPLAYS, type Replay } from '../data/agent-replays.js';
import { MEDICINE_CHANGES, type MedicineChange } from '../data/medicine-changes.js';
import { SVT_COPIED, SVT_NODES, SVT_REFS } from '../data/svt-consult.js';
import { SEARCHES } from '../data/review-searches.js';
import { CHANGES, MORNING_TEST, NIGHTS, SHOW_REVIEW_FIGURES } from '../data/review-figures.js';
import { make, passage } from './agent-text.js';
import { appText, button, change, el, link, longDate, reducedMotion, section, whileVisible } from './agents-shared.js';

export type Story = { el: HTMLElement; stop?: () => void };

const LIMITS = 'Coverage is partial, and the agents can miss things.';
const replay = (key: Replay['key']): Replay => REPLAYS.find((r) => r.key === key) ?? REPLAYS[0];

/* ---------- where a finding goes ---------- */
function findingStory(): Story {
  const miss = SEARCHES.find((s) => !s.found);
  const routes: Array<{ label: string; stops: Array<[string, string]>; detail: () => Node[] }> = [
    { label: 'The source disagrees', stops: [['It gets a second look', 'a proposed change is reviewed again'], ['The correction goes in', 'overnight'], ['I review it', 'the next day, and can reverse it']],
      detail: () => [el('p', 'ag-say', `An example from the ${replay('nmosd').consult} consult.`), change(replay('nmosd')), el('p', 'ag-fine', 'For some earlier changes the second look and source were not recorded.')] },
    { label: 'No source is found', stops: [['The text is left alone', 'nothing in the app changes'], ['It is listed', 'as no source found'], ['It stays on that list', 'and is not counted as checked']],
      detail: () => [el('p', 'ag-say', 'The review does not rewrite a line it cannot tie to a source. It is listed as no source found. It stays on that list and is not counted as checked.')] },
    { label: 'The line is in myVertigo', stops: [['The change is written', 'overnight'], ['It waits', 'it is not in the app yet'], ['It is released', 'with the next myVertigo version']],
      detail: () => [el('p', 'ag-say', 'myVertigo goes out as a whole version, so an overnight change waits for the next one. Until then you see the earlier wording.')] },
    { label: 'The app has nothing on it', stops: [['A search finds nothing', 'in the morning test'], ['It goes on the list', 'of gaps'], ['I decide', 'what to write']],
      detail: () => [el('p', 'ag-say', 'A search that found nothing at the 5 AM test on December 22. A consult was added later that day:'), el('p', 'ag-query', miss?.query ?? '')] },
  ];
  const detail = el('div', 'ag-paper ag-finding-detail');
  detail.setAttribute('aria-live', 'polite');
  const rows = routes.map((r, i) => {
    const b = button('ag-switch', '', () => pick(i, true));
    b.append(make('i', 'ag-knob'), make('span', undefined, r.label));
    return { b, row: el('div', 'ag-route', b, el('ol', 'ag-track', ...r.stops.map(([t, s]) => el('li', '', el('b', '', t), el('span', '', s))))) };
  });
  function pick(i: number, moved: boolean): void {
    rows.forEach((x, k) => { x.row.classList.toggle('on', k === i); x.row.classList.remove('run'); x.b.setAttribute('aria-pressed', String(k === i)); });
    if (moved && !reducedMotion()) { void rows[i].row.offsetWidth; rows[i].row.classList.add('run'); }
    detail.replaceChildren(...routes[i].detail());
  }
  pick(0, false);
  return { el: section('ag-finding', 'What happens to a finding', 'Every finding has a next step', 'Choose what the review found. The lit track is what happens next.',
    el('div', 'ag-map', ...rows.map((x) => x.row)), detail, el('p', 'ag-fine', LIMITS)) };
}

/* ---------- tap a number, see its source ---------- */
const NODES = new Map(SVT_NODES.map((n) => [n.id, n]));
const REFS = new Map(SVT_REFS.map((r) => [r.num, r.text]));
/** Links inside the app's text are shown as their words; the screens are reached with the buttons below. */
const plain = (s: string): string => s.replace(/\[([^\]]+)\]\(#[^)]*\)/g, '$1');

function sourceStory(): Story {
  let id = 'svt-adenosine';
  let sel = NODES.get(id)?.citation[0] ?? 1;
  const trail: string[] = [];
  const NS = 'http://www.w3.org/2000/svg';
  const rule = document.createElementNS(NS, 'svg');
  rule.setAttribute('class', 'ag-rule');
  rule.setAttribute('aria-hidden', 'true');
  const card = el('article', 'ag-paper ag-card');
  const side = el('aside', 'ag-reflist');
  side.setAttribute('aria-live', 'polite');
  const grid = el('div', 'ag-source-grid', card, side);
  grid.append(rule);

  function connect(): void {
    rule.replaceChildren();
    const chip = card.querySelector('.ag-chip[aria-pressed="true"]');
    const ref = side.querySelector('.on');
    if (!chip || !ref || !matchMedia('(min-width: 900px)').matches) return;
    const g = grid.getBoundingClientRect(), a = chip.getBoundingClientRect(), b = ref.getBoundingClientRect();
    const x1 = a.left + a.width / 2 - g.left, y1 = a.bottom - g.top, x2 = b.left - g.left, y2 = b.top + 24 - g.top;
    const edge = card.getBoundingClientRect().right - g.left, mid = edge + (x2 - edge) / 2;
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', `M${x1} ${y1}V${y1 + 8}H${mid}V${y2}H${x2}`);
    const dot = document.createElementNS(NS, 'circle');
    for (const [k, v] of [['cx', x2], ['cy', y2], ['r', 4]] as const) dot.setAttribute(k, String(v));
    rule.append(path, dot);
  }
  function go(next: string, back = false): void {
    const node = NODES.get(next);
    if (!node) return;
    if (!back) trail.push(id);
    id = next;
    sel = node.citation[0] ?? sel;
    draw();
    if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' });
  }
  function draw(): void {
    const n = NODES.get(id);
    if (!n) return;
    const chips = el('div', 'ag-chips', el('span', 'ag-chiplabel', 'References for this screen'), ...n.citation.map((num) => {
      const b = button('ag-chip', `[${num}]`, () => { sel = num; draw(); card.querySelector<HTMLElement>(`[data-num="${num}"]`)?.focus({ preventScroll: true }); });
      b.dataset.num = String(num);
      b.setAttribute('aria-pressed', String(num === sel));
      b.setAttribute('aria-label', `Reference ${num}`);
      return b;
    }));
    const body = el('div', 'kx-app-text');
    body.append(passage(plain(n.body)));
    if (n.recommendation) body.append(el('p', '', n.recommendation));
    const moves = el('div', 'ag-moves', ...n.options.map((o) => button('ag-move', o.label, () => o.next && go(o.next))),
      n.next ? button('ag-move', 'Next screen', () => go(n.next as string)) : null);
    const nav = el('div', 'ag-nav',
      trail.length ? button('ag-back', '← Back', () => go(trail.pop() as string, true)) : null,
      id !== 'svt-start' ? button('ag-back', 'Start of the consult', () => { trail.length = 0; go('svt-start', true); }) : null);
    card.replaceChildren(
      el('p', 'ag-appname', 'myMedKitt · Supraventricular Tachycardia'), el('h3', '', n.title), body, chips,
      el('p', 'ag-picked', el('b', '', `[${sel}] `), REFS.get(sel) ?? ''), moves, nav,
      el('p', 'ag-legal', 'NOT FDA CLEARED — for licensed clinician use only. Decision support, not a substitute for clinical judgment.'));
    side.replaceChildren(el('p', 'kx-lbl', 'Reference list for this consult'), el('ol', '', ...SVT_REFS.map((r) =>
      el('li', `${n.citation.includes(r.num) ? 'here' : ''}${r.num === sel ? ' on' : ''}`, el('b', '', `[${r.num}]`), el('span', '', r.text)))));
    requestAnimationFrame(connect);
  }
  draw();
  const resize = new ResizeObserver(() => requestAnimationFrame(connect));
  resize.observe(grid);
  return {
    el: section('ag-sources', 'Check it yourself', 'Tap a number, see its source',
      `This is the SVT consult as it read in myMedKitt on ${SVT_COPIED}. Each screen carries reference numbers. Tap one to read the full reference. The numbers belong to the screen, not to a single line on it.`, grid),
    stop: () => resize.disconnect(),
  };
}

/* ---------- the morning test ---------- */
function testStory(): Story {
  const t = MORNING_TEST;
  const field = el('span', 'ag-typed');
  const result = el('div', 'ag-result');
  const phone = el('div', 'ag-phone', el('div', 'ag-paper ag-screen',
    el('p', 'ag-appname', 'myMedKitt'), el('div', 'ag-field', el('span', 'ag-glass', '⌕'), field), result));
  let at = 0, timer = 0, typed = false;

  function paint(): void {
    const f = SEARCHES[at].found;
    if (!f) {
      result.replaceChildren(el('p', 'ag-none', 'Nothing found'), el('p', 'ag-screen-name', 'At the 5 AM test on December 22 the app had nothing on a dislodged feeding tube.'), el('p', 'ag-from', 'A consult was added later that day.'));
      return;
    }
    result.replaceChildren(el('p', 'kx-lbl', SEARCHES[at].missed ? 'The answer is in the app, this search missed it' : 'First result'), el('p', 'kx-lbl', f.consult), el('p', 'ag-screen-name', f.screen), appText(f.line),
      el('p', 'kx-lbl', 'References on this screen'), el('ul', 'ag-refs', ...f.references.map(([num, text]) => el('li', '', `[${num}] ${text}`))));
  }
  function show(i: number): void {
    window.clearInterval(timer);
    typed = true;
    at = i;
    field.textContent = SEARCHES[i].query;
    picks.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    paint();
  }
  /** The first search is typed out once, when the phone first comes into view. */
  function type(): void {
    if (typed || reducedMotion()) return;
    typed = true;
    const q = SEARCHES[0].query;
    let n = 0;
    result.replaceChildren(el('p', 'ag-from', 'Searching…'));
    timer = window.setInterval(() => {
      field.textContent = q.slice(0, ++n);
      if (n >= q.length) { window.clearInterval(timer); paint(); }
    }, Math.max(10, Math.floor(900 / q.length)));
  }
  const picks = SEARCHES.map((s, i) => {
    const hit = s.found && !s.missed;
    const b = button(`ag-pick ${hit ? '' : 'miss'}`, '', () => show(i));
    b.append(make('i', undefined, hit ? '✓' : '✕'), make('span', undefined, s.query));
    return b;
  });
  show(0);
  typed = false;
  const typedLine = `The same morning, ${t.typed} searches typed the way they are at the bedside: ${t.typedPassed || 'none'} passed (${t.typedSlow} slow, ${t.typedMissed} missed).`;
  const score = SHOW_REVIEW_FIGURES
    ? el('div', 'ag-score',
      el('p', 'ag-score-head', `${longDate(t.asOf)}: ${t.boardStyle} board-style questions. ${t.answered} answered · ${t.notFound} not found · ${t.notTestable} not testable by search.`),
      el('ol', 'ag-strip', ...Array.from({ length: t.boardStyle }, (_, i) => {
        const kind = i < t.answered ? 'yes' : i < t.answered + t.notFound ? 'no' : 'na';
        const li = el('li', kind, kind === 'yes' ? '✓' : kind === 'no' ? '✕' : '–');
        li.setAttribute('aria-hidden', 'true');
        return li;
      })),
      el('p', 'ag-say', typedLine))
    : null;
  const unwatch = whileVisible(phone, (v) => { if (v) type(); else if (timer) show(at); });
  return {
    el: section('ag-test', 'The morning test', SHOW_REVIEW_FIGURES ? 'Ten questions before breakfast' : 'Questions before breakfast',
      'Each morning the report searches the app with bedside questions and records whether the answer comes up.',
      el('div', 'ag-test-grid',
        el('div', 'ag-test-side', ...[score].filter((x): x is HTMLElement => x !== null),
          el('p', 'ag-say', 'Tap a search. Two show the screen that came up first. One missed an answer the app has, and one found nothing.'),
          el('div', 'ag-picks', ...picks),
          el('p', 'ag-fine', `This tests whether the app answers, not whether every line on the screen is right. ${LIMITS}`)),
        phone)),
    stop: () => { unwatch(); window.clearInterval(timer); },
  };
}

/* ---------- the morning report ---------- */
function reportStory(): Story {
  const night = NIGHTS[NIGHTS.length - 1];
  const count = night.mymedkitt + night.myvertigo;
  const stories = REPLAYS.filter((r) => r.night === night.night);
  const story = (r: Replay): HTMLElement => {
    const said = el('p', 'ag-from', 'Try one. Nothing is sent from this page.');
    said.setAttribute('aria-live', 'polite');
    const set = make('fieldset', 'ag-choice');
    set.append(make('legend', undefined, 'My two choices in the report'));
    const buttons = (['Read', 'Change it back'] as const).map((label, k) => button('ag-choose', label, () => {
      buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === k)));
      said.textContent = k === 0 ? 'Tried here: marked as read. The change stays.' : 'Tried here: the original text would be restored.';
    }));
    buttons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    set.append(...buttons, said);
    return el('article', 'ag-news-story', el('p', 'kx-lbl', r.consult), el('h3', '', r.screen), change(r), set);
  };
  const t = MORNING_TEST;
  const inside = el('div', 'ag-inside', el('div', 'ag-columns', ...stories.map(story)));
  inside.hidden = true;
  const open = button('ag-open', 'Open the report', () => {
    inside.hidden = !inside.hidden;
    open.setAttribute('aria-expanded', String(!inside.hidden));
    open.textContent = inside.hidden ? 'Open the report' : 'Fold the report';
  });
  open.setAttribute('aria-expanded', 'false');
  const paper = el('div', 'ag-paper ag-news-page',
    el('p', 'ag-private', 'A picture of a private report. The report itself is not public.'),
    el('p', 'ag-masthead', 'Kittech Daily News'),
    el('p', 'ag-dateline', el('span', '', 'Private morning report'), el('span', '', `${longDate(t.asOf)}, 2026`), el('span', '', '5 AM Central')),
    el('h3', 'ag-headline', SHOW_REVIEW_FIGURES ? `${count} changes written overnight` : 'What changed overnight'),
    el('p', 'ag-standfirst', 'Two of the changes are printed here with the text before and after. I read them the next day and can reverse any of them.'),
    SHOW_REVIEW_FIGURES ? el('p', 'ag-from', `Morning questions: ${t.answered} of ${t.boardStyle} answered by the app, ${t.notFound} not found, ${t.notTestable} not testable by search. Bedside-typed searches: ${t.typedPassed} of ${t.typed} passed, ${t.typedSlow} slow, ${t.typedMissed} missed. ${t.vertigoCases} vertigo cases: ${t.vertigoAgrees} agrees, ${t.vertigoPartly} agrees partly.`) : null,
    open, inside);
  return { el: section('ag-report', 'What is on my desk at 5 AM', 'I read what changed the next morning',
    'The AI review starts at 9 PM Central. Kittech Daily News is ready at 5 AM and lists what changed.', paper) };
}

/* ---------- twenty nights ---------- */
function nightsStory(): Story {
  const max = Math.max(...NIGHTS.map((n) => n.mymedkitt + n.myvertigo));
  const out = el('div', 'ag-night');
  out.setAttribute('aria-live', 'polite');
  const RUN = { ran: 'The review ran.', 'finished part of its list': 'The review finished part of its list.', 'finished nothing': 'The review finished nothing.' };
  let sel = 0;
  const cols = NIGHTS.map((n) => {
    const med = el('i', 'ag-med'), ver = el('i', 'ag-ver');
    med.style.height = `${n.mymedkitt / max * 100}%`;
    ver.style.height = `${n.myvertigo / max * 100}%`;
    return el('span', `ag-col ${n.run === 'ran' ? '' : n.run === 'finished nothing' ? 'fail' : 'part'}`,
      el('span', 'ag-bar', ver, med), el('span', 'ag-day', String(Number(n.night.slice(8)))));
  });
  // A night is too narrow to be its own button on a phone, so the whole chart is one control; the two buttons under it step through.
  const plot = el('div', 'ag-plot', ...cols);
  plot.tabIndex = 0;
  plot.setAttribute('role', 'slider');
  plot.setAttribute('aria-label', 'Night');
  plot.setAttribute('aria-valuemin', '1');
  plot.setAttribute('aria-valuemax', String(NIGHTS.length));
  plot.addEventListener('click', (e) => {
    const i = cols.findIndex((c) => e.clientX < c.getBoundingClientRect().right);
    show(i < 0 ? NIGHTS.length - 1 : i);
  });
  plot.addEventListener('keydown', (e) => {
    const to = ({ ArrowLeft: sel - 1, ArrowRight: sel + 1, Home: 0, End: NIGHTS.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show(to);
  });
  const prev = button('kx-ctl', '← Night before', () => show(sel - 1));
  const next = button('kx-ctl', 'Night after →', () => show(sel + 1));
  function show(i: number): void {
    sel = Math.max(0, Math.min(NIGHTS.length - 1, i));
    const n = NIGHTS[sel];
    cols.forEach((c, j) => c.classList.toggle('on', j === sel));
    plot.setAttribute('aria-valuenow', String(sel + 1));
    plot.setAttribute('aria-valuetext', `${longDate(n.night)}: ${n.mymedkitt + n.myvertigo} changes`);
    prev.disabled = sel === 0;
    next.disabled = sel === NIGHTS.length - 1;
    const ex = REPLAYS.filter((r) => r.night === n.night);
    out.replaceChildren(
      el('div', 'ag-night-head', el('h3', '', longDate(n.night)), el('p', 'ag-night-count', `myMedKitt ${n.mymedkitt} · myVertigo ${n.myvertigo}`),
        el('p', '', n.mymedkitt + n.myvertigo === 0 && n.run === 'ran' ? 'The review ran and wrote no change.' : RUN[n.run])),
      ...(ex.length ? ex.map((r) => el('div', 'ag-paper', el('p', 'kx-lbl', `${r.consult} · ${r.screen}`), change(r))) : [el('p', 'ag-fine', 'No correction from this night is printed here.')]));
  }
  show(2);
  const key = el('ul', 'ag-key',
    el('li', '', el('i', 'ag-med'), `myMedKitt, ${CHANGES.myMedKitt}, in the released app’s history`),
    el('li', '', el('i', 'ag-ver'), `myVertigo, ${CHANGES.myVertigo}, waiting for its next release`),
    el('li', '', el('i', 'ag-partkey'), 'Finished part of its list'),
    el('li', '', el('i', 'ag-failkey', '✕'), 'Finished nothing'));
  return { el: section('ag-nights', `December 2 to ${longDate(CHANGES.asOf).replace('December ', '')}, 2026`, 'What the review did, night by night',
    `The review wrote ${CHANGES.written} changes on ${CHANGES.nights} of 20 nights. Tap a night to see it.`,
    key, plot, el('div', 'ag-night-ctl', prev, next), out, el('p', 'ag-fine', `A count of changes is not a count of what has been checked. ${LIMITS}`)) };
}

/* ---------- corrections ---------- */
const clean = (s: string): string => s.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
function listed(m: MedicineChange): Node[] {
  const side = (keep: 'del' | 'ins') => el('p', 'ag-line', ...m.segments.filter((s) => s.t === 'same' || s.t === keep)
    .map((s) => (s.t === 'same' ? clean(s.s) : el(keep, '', clean(s.s)))));
  return [el('p', 'ag-from', `${m.consultTitle} · ${m.nodeTitle}`), el('p', 'kx-lbl', 'Before, no longer in the app'), side('del'), el('p', 'kx-lbl', 'Now in the app'), side('ins'),
    el('p', 'ag-from', m.shownKind === 'line' ? 'Cited on this line:' : 'Cited on this screen:'),
    el('ul', 'ag-refs', ...m.shown.map((n) => el('li', '', `[${n}] ${m.citations[n]}`)))];
}

function correctionsStory(): Story & { print: () => void } {
  const all = [
    ...REPLAYS.map((r) => ({ date: r.night, consult: r.consult, body: (): Node[] => [change(r), el('blockquote', 'ag-quote', `“${r.quote}”`)] })),
    ...MEDICINE_CHANGES.map((m) => ({ date: m.date, consult: m.consultTitle, body: (): Node[] => listed(m) })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const done = () => document.body.classList.remove('ag-print');
  const print = () => { document.body.classList.add('ag-print'); window.print(); };
  window.addEventListener('afterprint', done);
  const sheet = el('article', 'ag-paper ag-sheet',
    el('p', 'ag-run', `${all.length} entries · ${longDate(all[all.length - 1].date)} to ${longDate(all[0].date)}, 2026`),
    el('p', 'ag-masthead', 'Corrections'),
    el('p', 'ag-standfirst', 'Changes to the wording in myMedKitt, with the words before and after.'),
    el('p', 'ag-from', `Changes from the overnight review go in overnight, and I review the next day what was done. This page does not list every change. ${LIMITS}`),
    button('ag-print-btn', 'Print this page', print),
    ...all.map((e, i) => el('section', 'ag-item',
      el('div', 'ag-margin', el('b', '', String(all.length - i)), el('time', '', longDate(e.date))),
      el('div', 'ag-entry', el('h3', '', e.consult), ...e.body()))),
    el('p', 'ag-standfirst', 'Found something wrong, or have a better source? Tell me in the Circle and name the consult.'),
    link('ag-source', 'Report an error in the Circle →', '#/circle'));
  return {
    el: section('ag-corrections', 'The record', 'Corrections are listed, with the old words kept', 'The newest first. Each one shows what it said before.', sheet),
    print,
    stop: () => { window.removeEventListener('afterprint', done); done(); },
  };
}

export function stories(): Story[] {
  return [findingStory(), sourceStory(), testStory(), reportStory(), ...(SHOW_REVIEW_FIGURES ? [nightsStory()] : []), correctionsStory()];
}
