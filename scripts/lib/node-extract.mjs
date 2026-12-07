// Reads one node (title, body, citation numbers) and its citation list out of a myMedKitt consult source file given as text.
// Same reading rules as scripts/build-medicine-changes.mjs; kept here so the SVT step script does not touch that script.
import { fail } from './consult-source.mjs';

export function readString(src, i) {
  const q = src[i];
  if (q !== "'" && q !== '"') fail('expected a quoted string in myMedKitt source');
  let j = i + 1;
  while (src[j] !== q) { if (src[j] === '\\') j++; j++; }
  return [Function('return ' + src.slice(i, j + 1))(), j + 1];
}
export function nodeBlock(src, id) {
  const at = src.indexOf(`id: '${id}'`);
  if (at < 0) return null;
  const next = src.indexOf("\n    id: '", at + 10);
  const start = src.lastIndexOf('\n  {', at);
  return src.slice(start, next < 0 ? src.length : next);
}
export function nodeField(block, name) {
  const m = new RegExp(`\\n    ${name}: `).exec(block);
  if (!m) return null;
  return readString(block, m.index + m[0].length)[0];
}
export const nodeCitation = (block) => { const m = /\n    citation: \[([^\]]*)\]/.exec(block); return m ? m[1].split(',').map((s) => Number(s.trim())).filter(Boolean) : []; };
export function citationList(src) {
  const m = /_CITATIONS[^=]*=\s*\[/.exec(src);
  const out = {};
  if (!m) return out;
  let i = m.index + m[0].length;
  for (;;) {
    while (/[\s,]/.test(src[i])) i++;
    if (src[i] === ']') break;
    const nm = /^\{ num: (\d+), text: /.exec(src.slice(i, i + 40));
    if (!nm) break;
    const [text, after] = readString(src, i + nm[0].length);
    out[Number(nm[1])] = text; i = after; while (src[i] !== '}') i++; i++;
  }
  return out;
}
