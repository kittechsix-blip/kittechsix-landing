// Build gate: no file in dist/ may name a consult that myMedKitt hides (its id or its title).
// The hidden list is scripts/consult-data.lock.json, refreshed from myMedKitt origin/main whenever myMedKitt is on the build machine.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

if (!existsSync('scripts/consult-data.lock.json')) { console.error('check-hidden-consults: FAIL: scripts/consult-data.lock.json is missing'); process.exit(1); }
const hidden = JSON.parse(readFileSync('scripts/consult-data.lock.json', 'utf8')).hidden ?? {};
const needles = Object.entries(hidden).flatMap(([id, title]) => [id, title].filter(Boolean).map((n) => [id, n.toLowerCase()]));
const bad = [];
let files = 0;
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (/\.(png|jpe?g|webp|woff2?|ico|gif|mp4|pdf)$/i.test(name)) continue;
    files++;
    const text = readFileSync(p, 'utf8').toLowerCase();
    for (const [id, n] of needles) if (text.includes(n)) bad.push(`${p} names hidden consult ${id} ("${n}")`);
  }
})('dist');
if (!files) { console.error('check-hidden-consults: FAIL: dist/ has no files to check'); process.exit(1); }
if (bad.length) { console.error('check-hidden-consults: FAIL:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`no hidden consults in dist (${Object.keys(hidden).length} hidden id(s), ${files} text files checked) ✓`);
