// App text as DOM nodes: **bold**, line breaks and "→" lines kept, changed words marked. No HTML strings.

type Char = { c: string; b: boolean; m: boolean };

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

const tokens = (s: string): string[] => s.match(/\*\*|\s+|[^\s*]+|\*/g) ?? [];

/** One flag per character of `text`: true where the words differ from `other`. */
export function changedChars(text: string, other: string): boolean[] {
  const a = tokens(text), b = tokens(other), n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  }
  const changed: boolean[] = [];
  for (let i = 0, j = 0; i < n;) {
    if (j < m && a[i] === b[j]) { changed.push(false); i++; j++; }
    else if (j >= m || L[i + 1][j] >= L[i][j + 1]) { changed.push(true); i++; }
    else j++;
  }
  // A space or a short word left standing between two changes reads better as part of one change.
  for (let i = 1; i < changed.length - 1; i++) if (!changed[i] && /^\s+$/.test(a[i]) && changed[i - 1] && changed[i + 1]) changed[i] = true;
  return a.flatMap((tok, i) => Array.from({ length: tok.length }, () => changed[i]));
}

function lines(text: string, mask: boolean[]): Char[][] {
  const out: Char[][] = [[]];
  let bold = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') { out.push([]); continue; }
    if (c === '*' && text[i + 1] === '*') { bold = !bold; i++; continue; }
    out[out.length - 1].push({ c, b: bold, m: !!mask[i] });
  }
  return out;
}

/** The passage as paragraphs. Pass `other` to mark the words that differ from it with <del> or <ins>. */
export function passage(text: string, other?: string, mark: 'del' | 'ins' = 'ins'): DocumentFragment {
  const frag = document.createDocumentFragment();
  for (const line of lines(text, other === undefined ? [] : changedChars(text, other))) {
    if (!line.length) continue;
    const p = make('p');
    for (let i = 0; i < line.length;) {
      const { b, m } = line[i];
      let s = '';
      while (i < line.length && line[i].b === b && line[i].m === m) s += line[i++].c;
      let node: Node = document.createTextNode(s);
      if (b) { const e = make('strong'); e.append(node); node = e; }
      if (m) { const e = make(mark); e.append(node); node = e; }
      p.append(node);
    }
    frag.append(p);
  }
  return frag;
}
