// "What changed in the medicine" on the myMedKitt preview page: corrections to myMedKitt's clinical content, the line before and
// the line after with the changed words marked, and the sources the consult cites. All text comes from src/data/medicine-changes.ts,
// which scripts/build-medicine-changes.mjs reads out of myMedKitt's git history. Nothing here is typed clinical text.
import { MEDICINE_CHANGES, type MedicineChange } from '../data/medicine-changes.js';

const TOKEN = /\*\*|\[[^\]]*\]\([^)]*\)|\s+|[^\s*[]+|[*[]/g;
const el = (tag: string, cls?: string, text?: string): HTMLElement => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

// The Circle page link sets this; the project page reads it once after it renders.
let pendingScroll = false;
export function requestChangesScroll(): void { pendingScroll = true; }
export function takeChangesScroll(): boolean { const p = pendingScroll; pendingScroll = false; return p; }

// One side of an entry. Bold markers toggle bold; a link shows its label only (no app address).
function renderLine(entry: MedicineChange, side: 'before' | 'after'): HTMLElement {
  const p = el('p', 'mc-line');
  let bold = false;
  for (const seg of entry.segments) {
    if (seg.t === (side === 'before' ? 'ins' : 'del')) continue;
    for (const tok of seg.s.match(TOKEN) ?? []) {
      if (tok === '**') { bold = !bold; continue; }
      const link = /^\[([^\]]*)\]\([^)]*\)$/.exec(tok);
      let node: Node = document.createTextNode(link ? link[1]! : tok);
      if (bold) { const b = el('strong'); b.append(node); node = b; }
      if (seg.t !== 'same') { const m = el(seg.t === 'del' ? 'del' : 'ins'); m.append(node); node = m; }
      p.append(node);
    }
  }
  return p;
}

function sourceItem(n: number, text: string): HTMLElement {
  const li = el('li');
  li.append(el('span', 'mc-ref', '[' + n + '] '), document.createTextNode(text));
  return li;
}

function renderEntry(e: MedicineChange): HTMLElement {
  const li = el('li', 'mc-entry');
  li.dataset.consult = e.consultId;
  const head = el('div', 'mc-entry-head');
  const time = el('time', 'mc-date', e.date) as HTMLTimeElement; time.dateTime = e.date;
  head.append(time, el('h3', undefined, e.consultTitle));
  li.append(head, el('p', 'mc-step', 'Step: ' + e.nodeTitle));

  const panes = el('div', 'mc-panes');
  for (const side of ['before', 'after'] as const) {
    const pane = el('div', 'mc-pane' + (side === 'after' ? ' mc-pane-after' : ''));
    pane.append(el('p', 'mc-pane-h', side === 'before' ? 'Before' : 'After'), renderLine(e, side));
    panes.append(pane);
  }
  li.append(panes);

  const src = el('div', 'mc-sources');
  const only = e.lineRefs.before.length && !e.lineRefs.after.length ? 'Cited on the line before' : 'Cited on this line';
  src.append(el('h4', undefined, e.shownKind === 'line' ? only : 'Cited for this step'));
  const ol = el('ol');
  for (const n of e.shown) ol.append(sourceItem(n, e.citations[n]!));
  src.append(ol);
  const rest = e.stepRefs.filter(n => !e.shown.includes(n));
  if (rest.length) {
    const d = el('details', 'mc-sources-more');
    d.append(el('summary', undefined, 'All ' + e.stepRefs.length + ' sources the consult cites for this step'));
    const ol2 = el('ol');
    for (const n of e.stepRefs) ol2.append(sourceItem(n, e.citations[n]!));
    d.append(ol2);
    src.append(d);
  }
  li.append(src);

  const a = el('a', 'mc-discuss', 'Discuss this change') as HTMLAnchorElement;
  a.href = '#/circle/request';
  li.append(a);
  return li;
}

export function medicineChanges(): HTMLElement {
  const sec = el('section', 'mc');
  sec.id = 'changes';
  sec.tabIndex = -1;
  sec.setAttribute('aria-labelledby', 'changes-h');
  const h2 = el('h2', undefined, 'What changed in the medicine'); h2.id = 'changes-h';
  sec.append(h2, el('p', 'mc-lede', "Corrections to myMedKitt's clinical content, newest first. Removed words are struck through. Added words are bold and underlined."));
  const fs = el('div', 'mc-filter');
  const sel = el('select') as HTMLSelectElement;
  sel.setAttribute('aria-label', 'Show corrections for');
  const options: [string, string][] = [['all', 'All consults'], ...[...new Map(MEDICINE_CHANGES.map(e => [e.consultId, e.consultTitle] as [string, string]))]];
  for (const [v, label] of options) { const o = el('option', undefined, label) as HTMLOptionElement; o.value = v; sel.append(o); }
  fs.append(sel);
  const log = el('ol', 'mc-log');
  for (const e of MEDICINE_CHANGES) log.append(renderEntry(e));
  sel.addEventListener('change', () => { for (const li of Array.from(log.children) as HTMLElement[]) li.hidden = !(sel.value === 'all' || li.dataset.consult === sel.value); });
  sec.append(fs, log, el('p', 'mc-note', 'Discussion happens in the Circle, which is for members the owner has approved. The button opens the request to join.'));
  return sec;
}
