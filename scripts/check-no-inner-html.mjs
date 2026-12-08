// Fails the build when a Circle forum file writes HTML from a string. Member-written text must reach the page through textContent
// or createTextNode only. Comments are ignored; code is checked. Checked: forum files by name, and ANY src/ file that imports utils/circle-forum. Usage: node scripts/check-no-inner-html.mjs [root]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? '.';
const DIRS = ['src/components', 'src/utils'];
const FORUM = /^circle-forum.*\.ts$|^forum-.*\.ts$/;
const BAD = /\b(innerHTML|outerHTML|insertAdjacentHTML|insertAdjacentText|document\.write|createContextualFragment)\b|\.srcdoc\b/;
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const IMPORTS_FORUM = /\bfrom\s+['"][^'"]*\/circle-forum(?:\.js|\.ts)?['"]|\bimport\s*\(\s*['"][^'"]*\/circle-forum(?:\.js|\.ts)?['"]/;
const files = new Set();
for (const d of DIRS) { let names = []; try { names = readdirSync(join(root, d)); } catch { /* directory missing */ } for (const n of names) if (FORUM.test(n)) files.add(join(d, n)); }
const walk = (rel) => { let names = []; try { names = readdirSync(join(root, rel)); } catch { return; } for (const n of names) { const r = join(rel, n); if (statSync(join(root, r)).isDirectory()) walk(r); else if (/\.(ts|mjs|js)$/.test(n) && IMPORTS_FORUM.test(strip(readFileSync(join(root, r), 'utf8')))) files.add(r); } };
walk('src');
const hits = [];
for (const f of files) {
  strip(readFileSync(join(root, f), 'utf8')).split('\n').forEach((line, i) => { if (BAD.test(line)) hits.push(`${f}: ${line.trim()}`); });
}
if (files.size === 0) { console.error('check-no-inner-html: FAIL: found no forum files to check'); process.exit(1); }
if (hits.length) { console.error('check-no-inner-html: FAIL: HTML is written from a string in a forum file:\n  ' + hits.join('\n  ')); process.exit(1); }
console.log(`no innerHTML in ${files.size} forum files ✓`);
