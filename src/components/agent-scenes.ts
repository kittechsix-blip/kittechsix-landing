// The four ways a correction is shown: cursors on a screen, a page through a fixed ring, one arm with four
// tools, and four work screens. Each scene draws a complete picture for every step; the player only says
// which step it is and how far into it we are. All clinical text comes from data/agent-replays.ts.
import type { Replay } from '../data/agent-replays.js';
import { make, passage } from './agent-text.js';

export type Scene = {
  el: HTMLElement;
  /** Move to a step. */
  show(step: number): void;
  /** `ms` into the step. A step that is not playing is drawn finished. */
  progress(ms: number, step: number): void;
  /** Re-measure after a size or font change. */
  layout?(): void;
  /** Fetch pictures ahead of being shown. */
  load?(): void;
  destroy?(): void;
};

const AGENTS = ['Researcher', 'Skeptic', 'Tester', 'Librarian'];
const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));

function box(cls: string, ...kids: (Node | null)[]): HTMLDivElement {
  const d = make('div', cls);
  d.append(...kids.filter((k): k is Node => k !== null));
  return d;
}
const label = (text: string): HTMLElement => make('p', 'kx-lbl', text);

function oldLine(r: Replay): HTMLDivElement {
  const d = box('kx-app-text kx-old');
  d.append(passage(r.before, r.after, 'del'));
  return d;
}
function newLine(r: Replay): HTMLDivElement {
  const d = box('kx-app-text kx-new');
  d.append(passage(r.after, r.before, 'ins'));
  return d;
}
function sourceCard(r: Replay): HTMLDivElement {
  const link = make('a', 'kx-src-link', 'Read the source ↗');
  link.href = r.url;
  link.target = '_blank';
  link.rel = 'noopener';
  return box('kx-source', label('The source'), make('blockquote', undefined, `“${r.quote}”`),
    make('p', 'kx-from', r.from), make('p', 'kx-limit', r.limit), link);
}
function searchCard(r: Replay): HTMLDivElement {
  if (!r.search) {
    return box('kx-nosearch', label('Tester'), make('p', 'kx-big', 'No recorded search for this consult'),
      make('p', 'kx-from', 'The new wording is on this screen:'), make('p', 'kx-screen-name', r.screen), make('p', 'kx-from', r.consult));
  }
  return box('kx-found', label('Searched in myMedKitt'), make('p', 'kx-query', r.search.query), label('First result'),
    make('p', 'kx-screen-name', r.search.opened), make('p', 'kx-from', `${r.consult}. The corrected line is on ${r.screen}.`));
}
function recordCard(r: Replay): HTMLDivElement {
  const list = make('dl');
  const rows: [string, string][] = [['Consult', r.consult], ['Screen', r.screen], ['Old wording', 'Saved'], ['New wording', 'Saved'], ['Source', r.from]];
  rows.forEach(([k, v], i) => {
    const row = box('kx-row', make('dt', undefined, k), make('dd', undefined, v));
    row.style.animationDelay = `${0.3 + i * 0.55}s`;
    list.append(row);
  });
  return box('kx-record-card', label('The record'), list);
}
const at = <T extends HTMLElement>(el: T, ...steps: number[]): T => { el.dataset.only = steps.join(' '); return el; };
const from = <T extends HTMLElement>(el: T, step: number): T => { el.dataset.from = String(step); return el; };

/* ---------- 1. Four cursors on one screen ---------- */
export function cursorScene(r: Replay): Scene {
  const typed = make('span', 'kx-typed');
  const hint = make('span', 'kx-hint', 'Search');
  const caret = make('i', 'kx-caret');
  const search = box('kx-search', hint, typed, caret);
  const bar = box('kx-appbar', make('span', undefined, `myMedKitt · ${r.consult}`), search);
  const next = from(box('kx-next', label('Now in the app'), newLine(r)), 2);
  const line = box('kx-linecol', make('h4', undefined, r.screen), label('Before'), oldLine(r), next);
  const source = at(sourceCard(r), 1, 2);
  const found = at(searchCard(r), 3);
  const record = at(recordCard(r), 4);
  const waiting = at(box('kx-waiting', make('p', undefined, 'The four agents start here.')), 0);
  const slot = box('kx-slot', waiting, source, found, record);
  const dock = box('kx-dockrow');
  const cursors = AGENTS.map((name, i) => {
    const c = box(`kx-cursor kx-cursor-${i}`);
    c.setAttribute('aria-hidden', 'true');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 20 24');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '29');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M2 2 L2 19 L7 14.6 L10.4 22 L13.8 20.4 L10.4 13.4 L17 13 Z');
    svg.append(path);
    c.append(svg, make('span', undefined, name));
    return c;
  });
  const board = box('kx-board', bar, box('kx-sheet', line, slot), dock, ...cursors);
  const el = box('kx-scene kx-scene-cursors', board);
  let step = 0;

  function layout(): void {
    const b = board.getBoundingClientRect();
    if (!b.width) return;
    const rect = (e: Element) => e.getBoundingClientRect();
    const d = rect(dock);
    const targets = [
      () => rect(source.querySelector('blockquote') as Element),
      () => rect(next),
      () => rect(search),
      () => rect(record),
    ];
    cursors.forEach((c, i) => {
      const active = step === i + 1;
      // Four name tags need about 460px side by side; narrower boards wait in two rows.
      const across = d.width < 460 ? 2 : 4;
      let x = d.left - b.left + (d.width / across) * (i % across) + 6;
      let y = d.top - b.top + 4 + Math.floor(i / across) * 42;
      if (active) {
        const t = targets[i]();
        x = t.left - b.left + t.width * 0.62;
        y = t.bottom - b.top - 6;
      }
      const tag = (c.lastElementChild as HTMLElement).offsetWidth;
      c.classList.toggle('flip', x + tag + 18 > b.width);
      c.classList.toggle('on', active);
      c.style.transform = `translate(${clamp(x, 4, b.width - 28)}px, ${clamp(y, 4, b.height - 56)}px)`;
    });
  }

  return {
    el,
    layout,
    show(s) {
      step = s;
      board.classList.toggle('kx-struck', s >= 2);
      layout();
    },
    progress(ms, s) {
      const q = r.search?.query ?? '';
      const k = s < 3 ? 0 : s > 3 ? 1 : clamp((ms - 900) / 3400);
      typed.textContent = q.slice(0, Math.round(k * q.length));
      hint.hidden = k > 0;
      caret.hidden = !(s === 3 && k < 1);
      found.classList.toggle('kx-wait', s === 3 && k < 1);
    },
  };
}

/* ---------- 2. One page through a fixed ring ---------- */
const NS = 'http://www.w3.org/2000/svg';
const RING = { cy: 58, ry: 40, depth: 40, height: 152 };

function svgEl(tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.append(e);
  return e;
}

/** Half of a gantry ring seen from a little above: front (over the page) or back (under it). */
function ringHalf(front: boolean, width: number): { svg: SVGElement; lamps: SVGElement[] } {
  const cx = width / 2, { cy, ry, depth: d } = RING, rx = width / 2 - 4, irx = rx - 26, iry = ry - 18;
  const id = front ? 'kxrf' : 'kxrb';
  const svg = svgEl('svg', { class: front ? 'kx-ring kx-ring-front' : 'kx-ring kx-ring-back', viewBox: `0 0 ${width} ${RING.height}`, width, height: RING.height, 'aria-hidden': 'true' });
  const defs = svgEl('defs', {}, svg);
  const gradient = (name: string, stops: number[]): string => {
    const g = svgEl('linearGradient', { id: id + name, x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
    stops.forEach((offset, i) => svgEl('stop', { offset, class: `kx-${name}-${i}` }, g));
    return `url(#${id}${name})`;
  };
  const wall = gradient('wall', [0, 0.14, 0.3, 0.5, 0.74, 0.9, 1]);
  const top = gradient('top', [0, 0.18, 0.36, 0.66, 0.85, 1]);
  const trim = gradient('trim', [0, 0.2, 0.4, 0.62, 0.82, 1]);
  const sweep = front ? 0 : 1;
  const arc = (a: number, b: number, y: number) => `A${a} ${b} 0 0 ${sweep} ${cx + a} ${y}`;
  if (front) {
    svgEl('path', { d: `M${cx - rx} ${cy}${arc(rx, ry, cy)}L${cx + rx} ${cy + d}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy + d}Z`, fill: wall }, svg);
    svgEl('path', { d: `M${cx - rx} ${cy + d}A${rx} ${ry} 0 0 0 ${cx + rx} ${cy + d}`, fill: 'none', stroke: trim, 'stroke-width': 3 }, svg);
  } else {
    svgEl('path', { d: `M${cx - irx} ${cy}${arc(irx, iry, cy)}L${cx + irx} ${cy + d}A${irx} ${iry} 0 0 0 ${cx - irx} ${cy + d}Z`, fill: wall }, svg);
  }
  svgEl('path', { d: `M${cx - rx} ${cy}${arc(rx, ry, cy)}L${cx + irx} ${cy}A${irx} ${iry} 0 0 ${1 - sweep} ${cx - irx} ${cy}Z`, fill: top }, svg);
  svgEl('path', { d: `M${cx - rx} ${cy}${arc(rx, ry, cy)}`, fill: 'none', stroke: trim, 'stroke-width': 2.4 }, svg);
  svgEl('path', { d: `M${cx - irx} ${cy}A${irx} ${iry} 0 0 ${sweep} ${cx + irx} ${cy}`, fill: 'none', stroke: trim, 'stroke-width': 2 }, svg);
  const lamps: SVGElement[] = [];
  if (front) {
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * (0.8 - i * 0.2), x = cx + rx * Math.cos(a), y = cy + ry * Math.sin(a) + 9;
      svgEl('rect', { x: x - 17, y, width: 34, height: 23, rx: 4, class: 'kx-lamp-case' }, svg);
      lamps.push(svgEl('rect', { x: x - 11, y: y + 7, width: 22, height: 9, rx: 2, class: 'kx-lamp' }, svg));
    }
  }
  return { svg, lamps };
}

export function ringScene(r: Replay): Scene {
  const section = (who: string | null, ...kids: (Node | null)[]) => box('kx-sec', who ? make('p', 'kx-who', who) : null, ...kids);
  const sections = [
    section(null, make('p', 'kx-where', `myMedKitt · ${r.consult}`), make('h4', undefined, r.screen), label('Before'), oldLine(r)),
    section('1 · Researcher reads the source', sourceCard(r)),
    section('2 · Skeptic checks the claim', label('Now in the app'), newLine(r)),
    section(r.search ? '3 · Tester tries the search' : '3 · Tester', searchCard(r)),
    section('4 · Librarian files the record', recordCard(r)),
  ];
  const page = box('kx-page', ...sections);
  const cover = box('kx-cover');
  const beam = box('kx-beam');
  cover.setAttribute('aria-hidden', 'true');
  beam.setAttribute('aria-hidden', 'true');
  const rings = box('kx-rings');
  const win = box('kx-ringwin', page, cover, beam, rings);
  const el = box('kx-scene kx-scene-ring', win);
  let step = 0, width = 0, lamps: SVGElement[] = [];

  function layout(): void {
    const w = win.clientWidth;
    if (!w) return;
    const tallest = Math.max(...sections.map((s) => s.offsetHeight));
    const line = Math.max(420, tallest + 36);                    // where the page meets the ring
    const height = line - RING.cy + 4 + RING.height;
    win.style.height = `${height}px`;
    if (w !== width) {
      width = w;
      const back = ringHalf(false, w), front = ringHalf(true, w);
      lamps = front.lamps;
      rings.replaceChildren(back.svg, front.svg);
    }
    for (const ring of rings.children) (ring as SVGElement).style.top = `${line - RING.cy + 4}px`;
    cover.style.top = `${line}px`;
    beam.style.top = `${line}px`;
    const s = sections[step];
    page.style.transform = `translateY(${line - s.offsetTop - s.offsetHeight}px)`;
    lamps.forEach((lamp, i) => lamp.classList.toggle('on', step > i));
    sections.forEach((sec, i) => sec.classList.toggle('kx-current', i === step));
  }

  return {
    el,
    layout,
    show(s) {
      step = s;
      page.classList.toggle('kx-struck', s >= 2);
      layout();
    },
    progress() { /* the page moves by CSS */ },
  };
}

/* ---------- 3. One arm, four tools ---------- */
const TOOLS = ['Lens', 'Caliper', 'Stylus', 'Clamp'];
const POSE = [0, 0, 8, 16, 24];
const frame = (i: number): string => `assets/agents/arm/arm-${String(i).padStart(2, '0')}.webp`;

export function armScene(r: Replay): Scene {
  const img = make('img');
  img.width = 800;
  img.height = 550;
  img.decoding = 'async';
  img.alt = 'A machined arm with four tools working over the corrected glucagon line on a steel bench.';
  const chips = box('kx-tools', ...TOOLS.map((tool, i) => box('kx-tool', make('strong', undefined, AGENTS[i]), make('span', undefined, tool))));
  const view = box('kx-arm-view', img, chips);
  const panels = [
    at(box('kx-panel', label('Before'), oldLine(r), make('p', 'kx-from', `${r.consult}. ${r.screen}.`)), 0),
    at(box('kx-panel', sourceCard(r)), 1),
    at(box('kx-panel kx-struck', label('Before'), oldLine(r), label('Now in the app'), newLine(r)), 2),
    at(box('kx-panel', searchCard(r)), 3),
    at(box('kx-panel', recordCard(r)), 4),
  ];
  const el = box('kx-scene kx-scene-arm', box('kx-arm', view, box('kx-arm-read', ...panels)));
  let shown = -1, frames: HTMLImageElement[] | null = null;
  const draw = (n: number) => {
    if (n === shown) return;
    // Hold the last picture until the next one has arrived.
    if (frames && !frames[n].complete) return;
    shown = n;
    img.src = frame(n);
  };
  return {
    el,
    load() {
      frames ??= Array.from({ length: 25 }, (_, i) => { const f = new Image(); f.src = frame(i); return f; });
      if (shown < 0) { shown = 0; img.src = frame(0); }
    },
    show(s) {
      Array.from(chips.children).forEach((c, i) => c.classList.toggle('on', s === i + 1));
    },
    progress(ms, s) {
      if (!frames) return;
      const a = POSE[Math.max(0, s - 1)], b = POSE[s];
      const k = clamp(ms / 2000);
      draw(Math.round(a + (b - a) * k * k * (3 - 2 * k)));
    },
  };
}

/* ---------- 4. Four work screens ---------- */
export function screenScene(r: Replay): Scene {
  const screen = (name: string, ...kids: Node[]) =>
    box('kx-screen', box('kx-screen-bar', make('i'), make('span', undefined, `${name}’s screen`)), box('kx-screen-body', ...kids));
  const idle = (step: number) => { const p = make('p', 'kx-idle', 'Waiting'); p.dataset.only = [0, 1, 2, 3, 4].filter((i) => i < step).join(' '); return p; };
  const tested = from(searchCard(r), 3);
  const screens = [
    screen('Researcher', idle(1), from(sourceCard(r), 1)),
    screen('Skeptic', make('p', 'kx-screen-name', r.screen), label('Before'), oldLine(r), from(box('kx-next', label('Now in the app'), newLine(r)), 2)),
    screen('Tester', idle(3), tested),
    screen('Librarian', idle(4), from(recordCard(r), 4)),
  ];
  const grid = box('kx-screens', ...screens);
  const el = box('kx-scene kx-scene-screens', grid);
  return {
    el,
    show(s) {
      grid.classList.toggle('kx-struck', s >= 2);
      const on = [1, 0, 1, 2, 3][s];                             // step 0 opens on the line itself
      screens.forEach((x, i) => x.classList.toggle('on', i === on));
    },
    progress() { /* rows appear by CSS */ },
  };
}

/** In playing order, matching REPLAYS: cursors, ring, arm, screens. */
export const SCENES: ((r: Replay) => Scene)[] = [cursorScene, ringScene, armScene, screenScene];
