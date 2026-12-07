// Shared by scripts/build-consult-data.mjs and scripts/build-medicine-changes.mjs.
// Finds out whether myMedKitt is on this machine, reads the hidden-consult list (from myMedKitt origin/main when it is here,
// from the committed scripts/consult-data.lock.json when it is not), and scrubs hidden consults out of the vendored preview files.
// myMedKitt is read only through `git show` against origin/main, never its working tree.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export const REPO = process.env.MYMEDKITT_REPO || '/Users/kittechsix/Developer/myMedKitt';
export const CATEGORIES = 'assets/consult-preview/data/categories.js';
const FLAGS = 'assets/consult-preview/data/feature-flags.js';
export const LOCK = 'scripts/consult-data.lock.json';

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const fail = (msg) => { console.error('consult-data: FAIL: ' + msg); process.exit(1); };
export const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
export const writeIfChanged = (p, text) => { if (!existsSync(p) || readFileSync(p, 'utf8') !== text) { writeFileSync(p, text); return true; } return false; };
export const git = (...a) => execFileSync('git', ['-C', REPO, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

// ---- is myMedKitt here? A missing folder means "not available"; a folder that is there but has no origin/main is a failure.
export const available = existsSync(REPO + '/.git');
export let originSha = '';
if (available) {
  try { originSha = git('rev-parse', '--verify', 'origin/main').trim(); }
  catch { fail(`${REPO} is a git repo but has no origin/main (run git fetch origin there)`); }
}
export const lock = existsSync(LOCK) ? readJson(LOCK) : { hidden: {}, allowlistSha256: '', generated: {}, entries: [] };

// ---- hidden consults
const idsIn = (src, key) => { const m = new RegExp(key + ':\\s*\\[([^\\]]*)\\]').exec(src); return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : []; };
export let hiddenIds;
if (available) {
  const flags = git('show', 'origin/main:src/data/feature-flags.ts');
  if (!/hiddenTreeIds:/.test(flags)) fail('hiddenTreeIds not found in myMedKitt src/data/feature-flags.ts');
  hiddenIds = [...new Set([...idsIn(flags, 'hiddenTreeIds'), ...idsIn(flags, 'hiddenHubs')])];
  for (const id of Object.keys(lock.hidden)) if (!hiddenIds.includes(id)) console.warn(`consult-data: WARN: ${id} is no longer hidden in myMedKitt; the vendored list no longer carries it, so re-vendor ${CATEGORIES} to show it again`);
} else {
  const vendored = readFileSync(FLAGS, 'utf8');
  hiddenIds = [...new Set([...Object.keys(lock.hidden), ...idsIn(vendored, 'hiddenTreeIds'), ...idsIn(vendored, 'hiddenHubs')])];
}
const hiddenTitles = { ...lock.hidden };
for (const id of hiddenIds) hiddenTitles[id] ??= '';

// ---- scrub the vendored copies so no shipped file names a hidden consult
// (the app hides them at run time with feature-flags.js; the preview does not need that, it just must not carry them)
function removeEntries(src, id) {
  let removed = 0; const titles = [];
  for (;;) {
    const at = src.indexOf(`id: '${id}'`);
    if (at < 0) break;
    const open = src.lastIndexOf('{', at);
    let depth = 0, end = -1;
    for (let i = open; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) { end = i; break; } }
    if (open < 0 || end < 0) fail(`cannot find the object around ${id} in ${CATEGORIES}`);
    const body = src.slice(open, end + 1);
    titles.push((/title:\s*'((?:[^'\\]|\\.)*)'/.exec(body) || [])[1] || '');
    let from = open, to = end + 1;
    if (src[to] === ',') to++;
    while (from > 0 && (src[from - 1] === ' ' || src[from - 1] === '\t')) from--;
    if (src[from - 1] === '\n') from--;
    src = src.slice(0, from) + src.slice(to);
    removed++;
  }
  return { src, removed, titles };
}
export let categoriesSrc = readFileSync(CATEGORIES, 'utf8');
for (const id of hiddenIds) {
  const r = removeEntries(categoriesSrc, id);
  if (r.removed) {
    categoriesSrc = r.src;
    if (!hiddenTitles[id]) hiddenTitles[id] = r.titles[0].replace(/\\'/g, "'");
    console.log(`consult-data: removed ${r.removed} listing(s) of a hidden consult from ${CATEGORIES}`);
  }
}
if (writeIfChanged(CATEGORIES, categoriesSrc)) console.log(`consult-data: rewrote ${CATEGORIES}`);
let flagsSrc = readFileSync(FLAGS, 'utf8');
const flagsClean = flagsSrc
  .replace(/^[ \t]*\/\/ Held offline .*\n/gm, '')
  .replace(/(hiddenTreeIds|hiddenHubs):\s*\[([^\]]*)\]/g, (m, key, list) => `${key}: [${[...list.matchAll(/'([^']+)'/g)].map((x) => x[1]).filter((id) => !hiddenIds.includes(id)).map((id) => `'${id}'`).join(', ')}]`);
if (writeIfChanged(FLAGS, flagsClean)) console.log(`consult-data: rewrote ${FLAGS} without the hidden list`);

export function saveLock(patch) {
  Object.assign(lock, patch, { hidden: Object.fromEntries(hiddenIds.map((id) => [id, hiddenTitles[id] || ''])) });
  const text = JSON.stringify({ note: 'Written by the consult-data build scripts when myMedKitt is present. hidden: consults myMedKitt hides (ids and titles), used to keep them out of every shipped file when myMedKitt is not on the build machine. generated and entries: checksums and provenance for the committed medicine-changes data.', hidden: lock.hidden, allowlistSha256: lock.allowlistSha256, generated: lock.generated, entries: lock.entries, svtAllowlistSha256: lock.svtAllowlistSha256, svt: lock.svt }, null, 2) + '\n';
  if (available) writeIfChanged(LOCK, text);
}
