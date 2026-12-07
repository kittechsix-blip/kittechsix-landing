// Fails the build when a Circle forum file writes HTML from a string. Member-written text must reach the page through textContent
// or createTextNode only. Comments are ignored; code is checked. Usage: node scripts/check-no-inner-html.mjs [root]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? '.';
const DIRS = ['src/components', 'src/utils'];
const FORUM = /^circle-forum.*\.ts$|^forum-.*\.ts$/;
const BAD = /\b(innerHTML|outerHTML|insertAdjacentHTML|insertAdjacentText|document\.write|createContextualFragment)\b|\.srcdoc\b/;
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const files = [];
for (const d of DIRS) { let names = []; try { names = readdirSync(join(root, d)); } catch { /* directory missing */ } for (const n of names) if (FORUM.test(n)) files.push(join(d, n)); }
const hits = [];
for (const f of files) {
  strip(readFileSync(join(root, f), 'utf8')).split('\n').forEach((line, i) => { if (BAD.test(line)) hits.push(`${f}: ${line.trim()}`); });
}
if (files.length === 0) { console.error('check-no-inner-html: FAIL: found no forum files to check'); process.exit(1); }
if (hits.length) { console.error('check-no-inner-html: FAIL: HTML is written from a string in a forum file:\n  ' + hits.join('\n  ')); process.exit(1); }
console.log(`no innerHTML in ${files.length} forum files ✓`);
