// Writes src/data/svt-consult.ts: every screen of myMedKitt's SVT consult with its reference list, for the
// "tap a number" piece on #/agents. Read from myMedKitt origin/main with `git show`, never its working tree.
// Run by hand after `git -C <myMedKitt> fetch`; not part of the build, so the page prints the date it was copied.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';

const repo = process.env.MYMEDKITT || `${homedir()}/Desktop/myMedKitt`;
const src = execFileSync('git', ['-C', repo, 'show', 'origin/main:src/data/trees/svt.ts'], { encoding: 'utf8' });
const js = src.replace(/^import .*$/gm, '').replace(/^(export const \w+)\s*:\s*[\w[\]]+\s*=/gm, '$1 =');
const app = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const nodes = app.SVT_NODES.map((n) => ({
  id: n.id, title: n.title, body: n.body ?? '', citation: n.citation ?? [],
  options: (n.options ?? []).map((o) => ({ label: o.label, next: o.next })), next: n.next ?? null,
  recommendation: n.recommendation ?? null, treatment: n.treatment ?? null,
}));
const refs = app.SVT_CITATIONS.map((c) => ({ num: c.num, text: c.text }));
const copied = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
writeFileSync('src/data/svt-consult.ts', `export interface SvtNode { id: string; title: string; body: string; citation: number[]; options: Array<{ label: string; next?: string }>; next: string | null; recommendation: string | null; treatment: unknown }
export const SVT_COPIED = ${JSON.stringify(copied)};
export const SVT_NODES: SvtNode[] = ${JSON.stringify(nodes, null, 1)};
export const SVT_REFS: Array<{ num: number; text: string }> = ${JSON.stringify(refs, null, 1)};
`);
console.log(nodes.length, 'screens,', refs.length, 'references');
