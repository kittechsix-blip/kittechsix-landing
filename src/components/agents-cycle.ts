// "Each check builds on the last": five steps in a closed circle. A copper arc travels from step to step and
// one real correction is walked round with it. Under 1000px the circle becomes a list that returns to step 1.
import { REPLAYS, readingMs } from '../data/agent-replays.js';
import { make } from './agent-text.js';
import { appText, button, el, link, reducedMotion, section, whileVisible } from './agents-shared.js';


const STEPS: Array<[string, string]> = [
  ['Check', 'An agent compares what a consult says with its source.'],
  ['Second look', 'A proposed change gets a second look. For some earlier changes the second look and source were not recorded.'],
  ['Change', 'Corrections go in overnight. I review the next day what was done and can reverse any of it.'],
  ['Record', 'What was checked is written down with its source and date. When the nightly audit visits a myMedKitt consult, a summary is also written to that consult’s page in my Obsidian notes.'],
  ['Next time', 'When that consult comes up again, the audit reads the check record first: what was already checked, what to check again, and what still has no source.'],
];

function examples(): HTMLElement[][] {
  const r = REPLAYS.find((x) => x.key === 'clevidipine') ?? REPLAYS[0];
  const p = (text: string) => el('p', '', text);
  return [
    [p(`The ${r.consult} line read:`), appText(r.before)],
    [p('The source for the second look:'), el('blockquote', '', `“${r.quote}”`), link('ag-source', `${r.from} ↗`, r.url), el('p', 'ag-limit', r.limit)],
    [p('The line now reads:'), appText(r.after, r.before, 'ins')],
    [p('On the record:'), p(`${r.consult}, ${r.screen}.`), p(`Source: ${r.from}.`)],
    [p(`The next ${r.consult} audit reads the check record first: this line, the change and the source.`)],
  ];
}

export function cycleSection(): { el: HTMLElement; stop: () => void } {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'ag-ring');
  svg.setAttribute('viewBox', '0 0 1000 780');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  // Clockwise from the top, through the five step positions.
  const d = 'M500 82A370 312 0 0 1 500 706A370 312 0 0 1 500 82';
  const track = document.createElementNS(NS, 'path');
  const lit = document.createElementNS(NS, 'path');
  for (const [path, cls] of [[track, 'ag-ring-track'], [lit, 'ag-ring-lit']] as const) {
    path.setAttribute('d', d);
    path.setAttribute('class', cls);
    path.setAttribute('pathLength', '50');
    svg.append(path);
  }
  // An arrow head between each pair of steps shows which way the circle runs.
  for (let i = 0; i < 5; i++) {
    const a = (-90 + 36 + 72 * i) * Math.PI / 180;
    const x = 500 + 370 * Math.cos(a), y = 394 + 312 * Math.sin(a);
    const turn = Math.atan2(312 * Math.cos(a), -370 * Math.sin(a)) * 180 / Math.PI;
    const head = document.createElementNS(NS, 'path');
    head.setAttribute('d', 'M-11 -12L13 0L-11 12Z');
    head.setAttribute('class', 'ag-ring-head');
    head.setAttribute('transform', `translate(${x} ${y}) rotate(${turn})`);
    svg.append(head);
  }

  const shown = examples();
  const inline = examples();
  const centre = el('div', 'ag-centre');
  const panels = shown.map((kids, i) => el('div', 'ag-walk', el('p', 'kx-lbl', `One real line, step ${i + 1}`), ...kids));
  centre.append(...panels);

  let at = 0, turns = 0, timer = 0, visible = false, held = false;
  const items = STEPS.map(([name, text], i) => {
    const pick = button('ag-step-btn', '', () => { held = true; show(i); sync(); });
    pick.append(make('span', 'ag-num', String(i + 1)), make('strong', undefined, name));
    return el('li', `ag-step ag-step-${i}`, pick, el('p', 'ag-step-text', text),
      i === 2 ? el('p', 'ag-news', 'Kittech Daily News lists what changed the next morning.') : null,
      el('div', 'ag-walk-inline', ...inline[i]),
      i === 4 ? el('p', 'ag-again', '↺ Then back to step 1.') : null);
  });
  const list = el('ol', 'ag-steps', ...items);
  const pause = button('kx-ctl', 'Pause', () => { held = !held; sync(); });

  function show(next: number): void {
    turns += (next - at + 5) % 5;
    at = next;
    lit.style.strokeDashoffset = String(5 - turns * 10);
    items.forEach((li, i) => li.classList.toggle('on', i === at));
    panels.forEach((p, i) => p.classList.toggle('on', i === at));
  }
  function sync(): void {
    window.clearTimeout(timer);
    const run = visible && !held && !reducedMotion();
    if (run) timer = window.setTimeout(() => { show((at + 1) % 5); sync(); }, readingMs(STEPS[at][1]));
    pause.hidden = reducedMotion();
    pause.textContent = held ? 'Play' : 'Pause';
  }

  const circle = el('div', 'ag-cycle');
  circle.append(svg, list, centre);
  const release = el('div', 'ag-release',
    el('p', 'kx-lbl', 'Release standard'),
    el('p', '', 'My standard for release: every statement checked against its source, and every error found corrected. We are not there yet, and myMedKitt stays in preview until we are.'));
  const s = section('ag-learns', 'How it learns', 'Each check builds on the last',
    'Five steps in a circle. The record from one night is where the next check starts.',
    circle, el('div', 'ag-cycle-ctl', pause), release);
  show(0);
  const unwatch = whileVisible(circle, (v) => { visible = v; sync(); });
  return { el: s, stop: () => { unwatch(); window.clearTimeout(timer); } };
}
