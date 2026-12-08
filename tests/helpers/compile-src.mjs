// Compiles src/ with the repo's own tsconfig into a temp directory and returns its path, so tests exercise the compiled output.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

export function compileSrc() {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const out = mkdtempSync(join(tmpdir(), 'circle-src-'));
  // Test files run in parallel and each compiles; under that load bunx now and then fails on its shared install, or the OS kills a tsc, so a failed compile is tried again (three attempts).
  for (let attempt = 1; ; attempt++) {
    try { execFileSync('bunx', ['tsc', '-p', 'tsconfig.json', '--outDir', out], {cwd: root, stdio: 'pipe'}); break; }
    catch (e) { if (attempt >= 3) throw e; }
  }
  writeFileSync(join(out, 'package.json'), '{"type":"module"}');
  return out;
}
