// Compiles src/ with the repo's own tsconfig into a temp directory and returns its path, so tests exercise the compiled output.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

export function compileSrc() {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const out = mkdtempSync(join(tmpdir(), 'circle-src-'));
  execFileSync('bunx', ['tsc', '-p', 'tsconfig.json', '--outDir', out], {cwd: root, stdio: 'pipe'});
  writeFileSync(join(out, 'package.json'), '{"type":"module"}');
  return out;
}
