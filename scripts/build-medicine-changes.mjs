// Writes src/data/medicine-changes.ts for "What changed in the medicine" from myMedKitt's git history, using scripts/medicine-changes.allowlist.json.
// Fails the build when: the consult is hidden in myMedKitt; the before or after text cannot be found; or the After line is not,
// character for character, in that node on myMedKitt origin/main today.
// myMedKitt not on this machine (Vercel's builder): it does not regenerate. It checks the committed generated file against the
// committed checksums in scripts/consult-data.lock.json, says so, and does not fail for that reason.
import { readFileSync, existsSync } from 'node:fs';
import { available, originSha, REPO, hiddenIds, categoriesSrc, CATEGORIES, LOCK, lock, git, sha256, fail, writeIfChanged, saveLock } from './lib/consult-source.mjs';

const ALLOW = 'scripts/medicine-changes.allowlist.json';
const OUT_CHANGES = 'src/data/medicine-changes.ts';
const allowText = readFileSync(ALLOW, 'utf8');
const allow = JSON.parse(allowText).entries;
const treeIdOf = (file) => file.replace(/^.*\//, '').replace(/\.ts$/, '');
for (const e of allow) if (hiddenIds.includes(treeIdOf(e.file))) fail(`${e.file}: the consult is hidden in myMedKitt (${treeIdOf(e.file)}); it cannot be shown`);

function readString(src, i) {
  const q = src[i];
  if (q !== "'" && q !== '"') fail('expected a quoted string in myMedKitt source');
  let j = i + 1;
  while (src[j] !== q) { if (src[j] === '\\') j++; j++; }
  return [Function('return ' + src.slice(i, j + 1))(), j + 1];
}
function nodeBlock(src, id) {
  const at = src.indexOf(`id: '${id}'`);
  if (at < 0) return null;
  const next = src.indexOf("\n    id: '", at + 10);
  const start = src.lastIndexOf('\n  {', at);
  return src.slice(start, next < 0 ? src.length : next);
}
function nodeField(block, name) {
  const m = new RegExp(`\\n    ${name}: `).exec(block);
  if (!m) return null;
  return readString(block, m.index + m[0].length)[0];
}
const nodeCitation = (block) => { const m = /\n    citation: \[([^\]]*)\]/.exec(block); return m ? m[1].split(',').map((s) => Number(s.trim())).filter(Boolean) : []; };
function citationList(src) {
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
const TOKEN = /\*\*|\[[^\]]*\]\([^)]*\)|\s+|[^\s*\[]+|[*\[]/g;
function wordDiff(a, b) {
  const A = a.match(TOKEN), B = b.match(TOKEN);
  const L = Array.from({ length: A.length + 1 }, () => new Int32Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const raw = []; const push = (t, s) => { const l = raw[raw.length - 1]; if (l && l.t === t) l.s += s; else raw.push({ t, s }); };
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { push('same', A[i]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { push('del', A[i]); i++; }
    else { push('ins', B[j]); j++; }
  }
  while (i < A.length) push('del', A[i++]); while (j < B.length) push('ins', B[j++]);
  const segs = []; let k = 0;
  while (k < raw.length) {
    if (raw[k].t === 'same') { segs.push(raw[k]); k++; continue; }
    let d = '', n = '';
    for (;;) {
      if (k < raw.length && raw[k].t === 'del') d += raw[k++].s;
      else if (k < raw.length && raw[k].t === 'ins') n += raw[k++].s;
      else if (k + 1 < raw.length && raw[k].t === 'same' && !raw[k].s.trim() && raw[k + 1].t !== 'same') { d += raw[k].s; n += raw[k].s; k++; }
      else break;
    }
    if (d) segs.push({ t: 'del', s: d }); if (n) segs.push({ t: 'ins', s: n });
  }
  return segs;
}
const titleOf = (id) => { const m = new RegExp(`id: '${id}',\\s+title: '((?:[^'\\\\]|\\\\.)*)'`).exec(categoriesSrc); if (!m) fail(`consult ${id} is not in ${CATEGORIES}`); return Function(`return '${m[1]}'`)(); };

function extract() {
  const out = [], prov = [];
  for (const e of allow) {
    const where = `${e.commit} ${e.file} ${e.node}`;
    let full;
    try { full = git('rev-parse', '--verify', e.commit + '^{commit}').trim(); } catch { fail(`commit not found in myMedKitt: ${where}`); }
    const date = git('show', '-s', '--format=%ad', '--date=format:%Y-%m-%d', full).trim();
    let beforeSrc, afterSrc;
    try { beforeSrc = git('show', `${full}^:${e.file}`); afterSrc = git('show', `${full}:${e.file}`); } catch { fail(`file not found at that commit: ${where}`); }
    const bb = nodeBlock(beforeSrc, e.node), ab = nodeBlock(afterSrc, e.node);
    if (!bb || !ab) fail(`node not found before or after the commit: ${where}`);
    const bf = nodeField(bb, e.field), af = nodeField(ab, e.field);
    if (bf == null || af == null) fail(`field ${e.field} not found: ${where}`);
    const bl = bf.split('\n'), al = af.split('\n');
    const bi = bl.findIndex((l) => l.startsWith(e.lineStart)), ai = al.findIndex((l) => l.startsWith(e.lineStart));
    if (bi < 0 || ai < 0) fail(`before or after line starting "${e.lineStart}" not found: ${where}`);
    if (bl[bi] === al[ai]) fail(`the line did not change in that commit: ${where}`);
    const nowSrc = git('show', `origin/main:${e.file}`);
    const nowBlock = nodeBlock(nowSrc, e.node);
    const nowField = nowBlock && nodeField(nowBlock, e.field);
    if (nowField == null || !nowField.split('\n').includes(al[ai])) fail(`the After line of ${where} is not, character for character, in that node on myMedKitt origin/main today: refused`);
    const cites = citationList(afterSrc), beforeCites = citationList(beforeSrc);
    const refsIn = (s) => [...s.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)].flatMap((m) => m[1].split(',').map((n) => Number(n.trim())));
    const lineRefs = { before: refsIn(bl[bi]), after: refsIn(al[ai]) };
    const stepRefs = nodeCitation(ab);
    const onLine = [...new Set([...lineRefs.before, ...lineRefs.after])].sort((a, b) => a - b);
    const citations = {};
    for (const n of stepRefs.concat(onLine)) { const t = cites[n] ?? beforeCites[n]; if (!t) fail(`citation [${n}] text not found: ${where}`); citations[n] = t; }
    const consultId = treeIdOf(e.file);
    out.push({
      date, consultId, consultTitle: titleOf(consultId), nodeTitle: nodeField(ab, 'title'),
      segments: wordDiff(bl[bi], al[ai]), lineRefs, stepRefs,
      shown: onLine.length ? onLine : stepRefs, shownKind: onLine.length ? 'line' : 'step', citations,
    });
    prov.push({ commit: full, file: e.file, node: e.node, afterLineSha256: sha256(al[ai]) });
  }
  const order = out.map((_, i) => i).sort((a, b) => (out[a].date < out[b].date ? 1 : -1));
  return { data: order.map((i) => out[i]), prov: order.map((i) => prov[i]) };
}
const changesText = (data) => `// GENERATED by scripts/build-medicine-changes.mjs from myMedKitt's git history, using scripts/medicine-changes.allowlist.json. Do not edit.
export interface ChangeSegment { t: 'same' | 'del' | 'ins'; s: string }
export interface MedicineChange {
  date: string; consultId: string; consultTitle: string; nodeTitle: string;
  segments: ChangeSegment[];
  lineRefs: { before: number[]; after: number[] };
  stepRefs: number[]; shown: number[]; shownKind: 'line' | 'step';
  citations: Record<number, string>;
}
export const MEDICINE_CHANGES: MedicineChange[] = ${JSON.stringify(data, null, 1)};
`;

let mode;
if (available) {
  const { data, prov } = extract();
  const text = changesText(data);
  const changed = writeIfChanged(OUT_CHANGES, text);
  lock.generated = { ...lock.generated, [OUT_CHANGES]: sha256(text) };
  lock.allowlistSha256 = sha256(allowText);
  lock.entries = prov;
  mode = `read from myMedKitt origin/main ${originSha.slice(0, 8)}; ${changed ? 'REGENERATED ' + OUT_CHANGES : OUT_CHANGES + ' unchanged'}`;
  console.log(`consult-data: every After line is still in its node on myMedKitt origin/main (${data.length} entries)`);
} else {
  if (!existsSync(OUT_CHANGES)) fail(`myMedKitt is not available here and ${OUT_CHANGES} is not committed`);
  if (sha256(readFileSync(OUT_CHANGES, 'utf8')) !== lock.generated?.[OUT_CHANGES]) fail(`${OUT_CHANGES} does not match the committed checksum in ${LOCK}; regenerate it where myMedKitt is available`);
  if (sha256(allowText) !== lock.allowlistSha256) fail(`${ALLOW} changed since ${OUT_CHANGES} was generated; regenerate it where myMedKitt is available`);
  mode = `myMedKitt NOT available at ${REPO}: using the committed ${OUT_CHANGES}, checksum matches the lock, After lines NOT re-checked against origin/main`;
}
saveLock(available ? { generated: lock.generated, allowlistSha256: lock.allowlistSha256, entries: lock.entries } : {});
console.log('consult-data: medicine changes: ' + mode);
