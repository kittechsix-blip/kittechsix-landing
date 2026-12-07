// Search on the myMedKitt preview page: every consult listing the app shows (src/data/consult-list.ts, generated at build
// time with hidden consults left out), typo-tolerant, with category counts. Nothing typed is stored or sent.
import { CONSULT_CATEGORIES, CONSULT_LISTINGS } from '../data/consult-list.js';

interface Group { id: string; title: string; subtitle: string; cats: string[]; catIds: string[]; tw: string[]; sw: string[]; cw: string[]; tn: string }
type Weights = readonly [number, number, number, number];

const STOP = new Set(['a', 'an', 'the', 'of', 'for', 'in', 'and', 'to', 'with', 'on', 'vs']);
const norm = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const words = (s: string): string[] => (s ? norm(s).split(' ').filter(Boolean) : []);

// Optimal string alignment distance (insert, delete, substitute, swap neighbours).
function dist(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) d[i] = [i];
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
  }
  return d[a.length]![b.length]!;
}
const allowed = (len: number): number => (len >= 8 ? 2 : len >= 4 ? 1 : 0);

// Score one query word against a list of words; 0 means no match.
function wordScore(t: string, ws: string[], w: Weights, fuzzy = true): number {
  let best = 0;
  for (const x of ws) {
    let s = 0;
    if (x === t) s = w[0];
    else if (x.startsWith(t)) s = w[1];
    else if (t.length >= 3 && x.includes(t)) s = w[2];
    else if (fuzzy && allowed(t.length) && dist(t, x) <= allowed(t.length)) s = w[3];
    else if (fuzzy && t.length >= 5 && x.length > t.length && dist(t, x.slice(0, t.length)) <= 1) s = w[3];
    if (s > best) best = s;
  }
  return best;
}
const W_TITLE: Weights = [10, 8, 5, 6], W_SUB: Weights = [3, 2, 1.5, 2], W_CAT: Weights = [2, 1.5, 1, 1];

function queryTokens(q: string): string[] {
  const all = words(q);
  const kept = all.filter(t => !STOP.has(t));
  return kept.length ? kept : all;
}
function score(g: Group, tokens: string[], needAll: boolean, fuzzy = true): number {
  let total = 0, hits = 0;
  for (const t of tokens) {
    const s = Math.max(wordScore(t, g.tw, W_TITLE, fuzzy), wordScore(t, g.sw, W_SUB, fuzzy), wordScore(t, g.cw, W_CAT, fuzzy));
    if (s > 0) { total += s; hits++; } else if (needAll) return 0;
  }
  if (!hits) return 0;
  const nq = tokens.join(' ');
  if (g.tn.startsWith(nq)) total += 5; else if (g.tn.includes(nq)) total += 4;
  return total;
}

// Built once. The same consult listed under two categories is one hit.
let built: { cats: { id: string; name: string; count: number }[]; groups: Group[]; total: number } | null = null;
function data(): NonNullable<typeof built> {
  if (built) return built;
  const names = new Map(CONSULT_CATEGORIES.map(c => [c.id, c.name]));
  const count = new Map<string, number>();
  const map = new Map<string, Group>();
  for (const t of CONSULT_LISTINGS) {
    count.set(t.categoryId, (count.get(t.categoryId) ?? 0) + 1);
    const key = t.id + '|' + t.title + '|' + t.subtitle;
    let g = map.get(key);
    if (!g) { g = { id: t.id, title: t.title, subtitle: t.subtitle, cats: [], catIds: [], tw: words(t.title), sw: words(t.subtitle), cw: [], tn: norm(t.title) }; map.set(key, g); }
    const name = names.get(t.categoryId) ?? '';
    g.cats.push(name); g.catIds.push(t.categoryId); g.cw.push(...words(name));
  }
  const cats = CONSULT_CATEGORIES.map(c => ({ id: c.id, name: c.name, count: count.get(c.id) ?? 0 })).filter(c => c.count).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return (built = { cats, groups: [...map.values()], total: CONSULT_LISTINGS.length });
}

const el = (tag: string, cls?: string, text?: string): HTMLElement => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
// Text with the matched stretch in <mark>; textContent stays equal to the source string.
function marked(text: string, tokens: string[]): DocumentFragment {
  const out = document.createDocumentFragment();
  const lower = text.toLowerCase();
  const spans: [number, number][] = [];
  for (const t of tokens) { if (t.length < 2) continue; const i = lower.indexOf(t); if (i >= 0) spans.push([i, i + t.length]); }
  spans.sort((a, b) => a[0] - b[0]);
  let pos = 0;
  for (const [s, e] of spans) { if (s < pos) continue; if (s > pos) out.append(text.slice(pos, s)); out.append(el('mark', '', text.slice(s, e))); pos = e; }
  if (pos < text.length) out.append(text.slice(pos));
  return out;
}

function card(g: Group, tokens: string[]): HTMLElement {
  const a = el('article', 'cs-hit');
  const h = el('h3'); h.append(marked(g.title, tokens)); a.append(h);
  a.append(el('p', 'cs-sub', g.subtitle), el('p', 'cs-cat', g.cats.join(' / ')));
  return a;
}

export function consultPreviewSearch(): HTMLElement {
  const d = data();
  const state = { q: '', cat: '', shown: 20 }; // this page only; never stored or sent
  const box = el('section', 'preview-consult-search cs frame-box');
  box.setAttribute('aria-labelledby', 'cs-h');
  const head = el('div', 'cs-head umber-plate');
  const h2 = el('h2', '', 'Search myMedKitt'); h2.id = 'cs-h';
  head.append(h2, el('p', 'cs-headsub', `${d.total} listings in ${d.cats.length} categories`));
  const form = el('form', 'cs-form'); form.setAttribute('role', 'search');
  const lab = el('label', 'cs-lab', 'Consult title, condition or drug'); lab.setAttribute('for', 'cs-q');
  const input = el('input', 'cs-q') as HTMLInputElement;
  input.id = 'cs-q'; input.type = 'search'; input.maxLength = 80; input.autocomplete = 'off'; input.spellcheck = false;
  input.setAttribute('enterkeyhint', 'search'); input.placeholder = `Search ${d.total} listings`;
  form.append(lab, input);
  const scope = el('div', 'cs-scope');
  const status = el('p', 'cs-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const out = el('div', 'cs-out');
  box.append(head, form, scope, status, out);
  form.addEventListener('submit', e => e.preventDefault());
  input.addEventListener('input', () => { state.q = input.value; state.shown = 20; paint(); });

  function run(): { tokens: string[]; hits: Group[]; near: Group[] } {
    const tokens = queryTokens(state.q);
    let pool = d.groups;
    if (state.cat) pool = pool.filter(g => g.catIds.includes(state.cat));
    if (!tokens.length) return { tokens, hits: state.cat ? [...pool].sort((a, b) => a.title.localeCompare(b.title)) : [], near: [] };
    const hits: [number, Group][] = [], near: [number, Group][] = [];
    for (const g of pool) { const s = score(g, tokens, true); if (s) hits.push([s, g]); }
    hits.sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title));
    if (!hits.length && tokens.length > 1) {
      for (const g of pool) { const s = score(g, tokens.filter(t => t.length >= 4), false, false); if (s) near.push([s, g]); }
      near.sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title));
    }
    return { tokens, hits: hits.map(h => h[1]), near: near.slice(0, 5).map(h => h[1]) };
  }

  function paint(): void {
    scope.replaceChildren(); out.replaceChildren();
    const { tokens, hits, near } = run();
    const catName = state.cat ? d.cats.find(c => c.id === state.cat)!.name : '';
    if (state.cat) {
      const b = el('button', 'cs-btn cs-btn-flat', 'Category: ' + catName + '. Show all categories') as HTMLButtonElement; b.type = 'button';
      b.addEventListener('click', () => { state.cat = ''; state.shown = 20; paint(); });
      scope.append(b);
    }
    if (!tokens.length && !state.cat) {
      status.textContent = '';
      const grid = el('ul', 'cs-cats'); grid.setAttribute('aria-label', 'Categories, with the number of listings in each');
      const max = Math.max(...d.cats.map(c => c.count));
      for (const c of d.cats) {
        const li = el('li'); const b = el('button', 'cs-cat-btn') as HTMLButtonElement; b.type = 'button';
        const nm = el('span', 'cs-cat-name');
        c.name.split('/').forEach((part, k) => { if (k) nm.append('/', document.createElement('wbr')); nm.append(part); });
        b.append(el('span', 'cs-cat-n', String(c.count)), nm);
        const bar = el('span', 'cs-bar'); bar.setAttribute('aria-hidden', 'true'); bar.style.setProperty('--w', (c.count / max).toFixed(3)); b.append(bar);
        b.addEventListener('click', () => { state.cat = c.id; state.shown = 20; paint(); scope.querySelector('button')?.focus({ preventScroll: true }); });
        li.append(b); grid.append(li);
      }
      out.append(grid);
    } else if (hits.length) {
      status.textContent = hits.length + (hits.length === 1 ? ' consult' : ' consults') + (state.cat ? ' in ' + catName : '') + (tokens.length ? ' match' + (hits.length === 1 ? 'es' : '') : '');
      for (const g of hits.slice(0, state.shown)) out.append(card(g, tokens));
      if (hits.length > state.shown) {
        const more = el('button', 'cs-btn cs-btn-flat', 'Show ' + Math.min(20, hits.length - state.shown) + ' more') as HTMLButtonElement; more.type = 'button';
        more.addEventListener('click', () => { state.shown += 20; paint(); });
        out.append(more);
      }
    } else if (state.cat) {
      status.textContent = 'Nothing in ' + catName + ' matches.';
      const all = el('button', 'cs-btn', 'Search all categories') as HTMLButtonElement; all.type = 'button';
      all.addEventListener('click', () => { state.cat = ''; paint(); });
      out.append(all);
    } else {
      status.textContent = '';
      const miss = el('div', 'cs-miss'); miss.setAttribute('role', 'status');
      miss.append(el('p', 'cs-miss-big', 'No consult title matches.'));
      miss.append(el('p', 'cs-miss-note', 'This search reads consult titles, subtitles and category names only. A consult may be here under another name.'));
      if (near.length) {
        miss.append(el('p', 'cs-near-h', 'These match part of what you typed.'));
        for (const g of near) miss.append(card(g, tokens.filter(t => t.length >= 4)));
      }
      // The only action is a link. Nothing typed is passed on: the request form opens empty.
      const ask = el('a', 'cs-btn cs-btn-key', 'Ask to join the Circle to post in Content Requests') as HTMLAnchorElement; ask.href = '#/circle/request';
      miss.append(ask, el('p', 'cs-fine', 'Nothing you type here is saved or sent. No patient-identifying information, ever.'));
      out.append(miss);
    }
  }
  paint();
  return box;
}
