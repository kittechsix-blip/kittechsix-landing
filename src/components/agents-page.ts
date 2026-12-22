// #/agents, "How the apps are checked": the four machines, the four replayed corrections, how one check feeds
// the next, then the six pieces that show the record.
import { agentRoles } from './home-sections.js';
import { mountMachines } from './agent-machines.js';
import { mountAgentLoop } from './agent-loop.js';
import { cycleSection } from './agents-cycle.js';
import { stories } from './agents-stories.js';
import { button, el, link, reducedMotion, section } from './agents-shared.js';

let stops: Array<() => void> = [];

/** Stops every clock and observer the page started. Safe to call when the page was never shown. */
export function leaveAgentsPage(): void {
  stops.forEach((stop) => stop());
  stops = [];
  if (typeof document !== 'undefined') document.body.classList.remove('ag-body');
}

export function renderAgentsPage(parent: HTMLElement): void {
  document.body.classList.add('ag-body');
  const root = el('div', 'kx ag-page');

  const jumps = el('nav', 'ag-jumps', ...[
    ['ag-agents', 'The four agents'], ['ag-learns', 'How it learns'], ['ag-finding', 'Findings'], ['ag-sources', 'Sources'],
    ['ag-report', 'Morning report'], ['ag-corrections', 'Corrections'],
  ].map(([id, label]) => button('kx-ctl', label, () => {
    const target = root.querySelector<HTMLElement>(`#${id}`);
    target?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
    if (target) { target.tabIndex = -1; target.focus({ preventScroll: true }); }
  })));
  jumps.setAttribute('aria-label', 'On this page');
  const head = el('header', 'kx-section ag-head', el('div', 'kx-wrap',
    el('span', 'kx-label', 'Behind the apps'),
    el('h1', '', 'How the apps are checked'),
    el('p', 'ag-lede', 'Four AI agents check selected content each night. A change goes in overnight, and I review the next day what was done. Coverage is partial, and the agents can miss things.'),
    jumps));

  const roles = el('div', '');
  roles.innerHTML = agentRoles; // static markup from home-sections
  const host = el('div', '');
  const agents = section('ag-agents', 'The four jobs', 'Four agents, each with one question',
    'Each machine is a computer rendering that stands for one of them.', roles, host);
  agents.classList.add('kx-agents');

  const cycle = cycleSection();
  const rest = stories();
  root.append(head, agents, cycle.el, ...rest.map((s) => s.el),
    el('div', 'kx-section ag-end', el('div', 'kx-wrap', link('kx-btn kx-btn-cu', 'Bring a better source to the Circle →', '#/circle'))));
  parent.append(root);
  stops = [mountMachines(root), mountAgentLoop(host), cycle.stop, ...rest.flatMap((s) => (s.stop ? [s.stop] : []))];
}
