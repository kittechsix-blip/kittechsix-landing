import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {execFileSync, spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {compileSrc} from './helpers/compile-src.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const run = (cwd, script, args = [], env = {}) => spawnSync('node', [join(ROOT, script), ...args], {cwd, encoding: 'utf8', env: {...process.env, ...env}});

// ---- the innerHTML build check -------------------------------------------------------------------------------------
test('check-no-inner-html passes on the real tree', () => {
  const r = run(ROOT, 'scripts/check-no-inner-html.mjs');
  assert.equal(r.status, 0, r.stderr);
});

test('check-no-inner-html goes red on innerHTML, insertAdjacentHTML and outerHTML in a forum file, and ignores comments', () => {
  const dir = mkdtempSync(join(tmpdir(), 'inner-'));
  mkdirSync(join(dir, 'src/components'), {recursive: true}); mkdirSync(join(dir, 'src/utils'), {recursive: true});
  const f = join(dir, 'src/components/circle-forum-x.ts');
  writeFileSync(f, '// never innerHTML here\n/* insertAdjacentHTML is banned */\nconst a = 1;\n');
  assert.equal(run(dir, 'scripts/check-no-inner-html.mjs', [dir]).status, 0);
  for (const bad of ['n.innerHTML = x;', "n.insertAdjacentHTML('beforeend', x);", 'n.outerHTML = x;', 'n.srcdoc = x;']) {
    writeFileSync(f, 'const n = document.body;\n' + bad + '\n');
    const r = run(dir, 'scripts/check-no-inner-html.mjs', [dir]);
    assert.equal(r.status, 1, bad);
    assert.match(r.stderr, /circle-forum-x\.ts/);
  }
  // a non-forum file may use it (production code does today)
  writeFileSync(f, 'const a = 1;\n'); writeFileSync(join(dir, 'src/components/other.ts'), 'document.body.innerHTML = "";\n');
  assert.equal(run(dir, 'scripts/check-no-inner-html.mjs', [dir]).status, 0);
  // ...but a file of ANY name that imports utils/circle-forum may not (red before the importer rule, green once the import is gone)
  writeFileSync(join(dir, 'src/components/other.ts'), "import { forumState } from '../utils/circle-forum.js';\ndocument.body.innerHTML = '';\n");
  let r2 = run(dir, 'scripts/check-no-inner-html.mjs', [dir]);
  assert.equal(r2.status, 1); assert.match(r2.stderr, /other\.ts/);
  writeFileSync(join(dir, 'src/components/other.ts'), "import { forumState } from '../utils/circle-forum-ui.js';\ndocument.body.innerHTML = '';\n");
  assert.equal(run(dir, 'scripts/check-no-inner-html.mjs', [dir]).status, 0);
});

// ---- the service worker ------------------------------------------------------------------------------------------------
const swDir = compileSrc();
function loadSw() {
  const listeners = {};
  const ctx = {location: {origin: 'https://kittech-six.org'}, addEventListener: (t, f) => { listeners[t] = f; }, skipWaiting() {}, clients: {claim() {}}, caches: {match: async () => undefined, open: async () => ({put() {}, addAll() {}}), keys: async () => []}, fetch: async () => ({clone: () => ({})}), URL, console};
  ctx.self = ctx;
  vm.runInNewContext(readFileSync(join(swDir, 'sw.js'), 'utf8'), ctx);
  return {listeners, ctx};
}
const fetchEvent = (url, method = 'GET') => { const e = {request: {url, method}, responded: false, respondWith() { this.responded = true; }}; return e; };

test('the service worker ignores cross-origin requests (Supabase, analytics) and API calls, and still handles its own pages', () => {
  const {listeners} = loadSw();
  for (const [url, method] of [
    ['https://ocpcxnayfxszzwiwvmqr.supabase.co/rest/v1/rpc/forum_state', 'POST'],
    ['https://ocpcxnayfxszzwiwvmqr.supabase.co/rest/v1/rpc/forum_boards', 'GET'],
    ['https://ocpcxnayfxszzwiwvmqr.supabase.co/auth/v1/token?grant_type=refresh_token', 'POST'],
    ['https://example.com/assets/x.png', 'GET'],
    ['https://kittech-six.org/api/circle-request', 'POST'],
    ['https://kittech-six.org/api/anything', 'GET'],
  ]) { const e = fetchEvent(url, method); listeners.fetch(e); assert.equal(e.responded, false, `${method} ${url}`); }
  for (const url of ['https://kittech-six.org/', 'https://kittech-six.org/main.js', 'https://kittech-six.org/assets/kittech-logo.webp']) { const e = fetchEvent(url); listeners.fetch(e); assert.equal(e.responded, true, url); }
});

test('cache name was bumped and every cached path exists in the source tree', () => {
  const sw = readFileSync(join(ROOT, 'src/sw.ts'), 'utf8');
  const name = /CACHE_NAME = '([^']+)'/.exec(sw)[1];
  assert.notEqual(name, 'kittechsix-v90-medicine-changes');
  const paths = [...sw.matchAll(/^\s+'(\/[^']*)',?$/gm)].map(m => m[1]);
  const src = p => p === '/' || p === '/index.html' ? 'index.html' : p === '/manifest.json' ? 'manifest.json' : p.startsWith('/assets/') ? p.slice(1) : p.endsWith('.js') ? 'src' + p.replace(/\.js$/, '.ts') : 'src' + p;
  for (const p of paths) assert.ok(existsSync(join(ROOT, src(p))), p + ' is cached but has no source file');
  for (const m of ['circle-forum-ui', 'circle-forum-form', 'circle-forum-pages', 'circle-shell', 'circle-shell-list', 'circle-shell-thread', 'circle-shell-requests', 'circle-shell-you', 'circle-forum-mod', 'circle-forum-svt']) assert.ok(paths.includes(`/components/${m}.js`), m);
  for (const m of ['/utils/circle-forum.js', '/utils/identifier-screen.js', '/utils/circle-copy.js', '/data/svt-step.js']) assert.ok(paths.includes(m), m);
});

// ---- the SVT step script -------------------------------------------------------------------------------------------
function workdir(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'svt-'));
  for (const f of ['scripts/build-svt-step.mjs', 'scripts/lib/consult-source.mjs', 'scripts/lib/node-extract.mjs', 'scripts/svt-step.allowlist.json', 'scripts/consult-data.lock.json', 'src/data/svt-step.ts', 'src/data/consult-list.ts', 'assets/consult-preview/data/categories.js', 'assets/consult-preview/data/feature-flags.js']) {
    mkdirSync(join(dir, f.replace(/\/[^/]+$/, '')), {recursive: true}); cpSync(join(ROOT, f), join(dir, f));
  }
  return dir;
}
const bld = (dir, env, args = []) => spawnSync('node', ['scripts/build-svt-step.mjs', ...args], {cwd: dir, encoding: 'utf8', env: {...process.env, ...env}});

test('without myMedKitt it uses the committed file and refuses a changed file, changed allowlist or a hidden consult', () => {
  let dir = workdir();
  let r = bld(dir, {MYMEDKITT_REPO: '/nonexistent/none'});
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /NOT available/);
  dir = workdir(); writeFileSync(join(dir, 'src/data/svt-step.ts'), readFileSync(join(dir, 'src/data/svt-step.ts'), 'utf8').replace('43% conversion', '44% conversion'));
  r = bld(dir, {MYMEDKITT_REPO: '/nonexistent/none'}); assert.equal(r.status, 1); assert.match(r.stderr, /does not match the committed checksum/);
  dir = workdir(); writeFileSync(join(dir, 'scripts/svt-step.allowlist.json'), readFileSync(join(dir, 'scripts/svt-step.allowlist.json'), 'utf8').replace('svt-valsalva', 'svt-csm'));
  r = bld(dir, {MYMEDKITT_REPO: '/nonexistent/none'}); assert.equal(r.status, 1); assert.match(r.stderr, /allowlist.*changed/);
  dir = workdir(); const lock = JSON.parse(readFileSync(join(dir, 'scripts/consult-data.lock.json'), 'utf8')); lock.hidden.svt = 'Supraventricular Tachycardia (SVT)';
  writeFileSync(join(dir, 'scripts/consult-data.lock.json'), JSON.stringify(lock));
  r = bld(dir, {MYMEDKITT_REPO: '/nonexistent/none'}); assert.equal(r.status, 1); assert.match(r.stderr, /hidden in myMedKitt/);
});

function fakeApp(opts = {}) {
  const repo = mkdtempSync(join(tmpdir(), 'mm-'));
  mkdirSync(join(repo, 'src/data/trees'), {recursive: true});
  writeFileSync(join(repo, 'src/data/feature-flags.ts'), `export const FLAGS = {\n  hiddenTreeIds: [${opts.hidden ? "'svt'" : ''}],\n  hiddenHubs: [],\n};\n`);
  const node = opts.noNode ? '' : `\n  {\n    id: 'svt-valsalva',\n    type: 'question',\n    title: 'Test Step',\n    body: '**Do this:**\\nThen that',\n    ${opts.noCite ? '' : 'citation: [1],\\n    '}options: [],\n  },\n`;
  writeFileSync(join(repo, 'src/data/trees/svt.ts'), `export const SVT_NODES = [${node}];\n\nexport const SVT_CITATIONS: Citation[] = [\n  { num: 1, text: 'Author A. A trial. Lancet. 2015.' },\n];\n`);
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], {stdio: 'pipe'});
  g('init', '-q'); g('add', '-A'); g('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-m', 'x'); g('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return repo;
}
test('with myMedKitt it regenerates from origin/main, and fails when the text is gone, uncited or the consult is hidden', () => {
  // drifted app text: the plain build fails, names the node, and leaves the committed file alone; only --update rewrites it
  let dir = workdir(), r = bld(dir, {MYMEDKITT_REPO: fakeApp()});
  const before = readFileSync(join(dir, 'src/data/svt-step.ts'), 'utf8');
  assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, /svt-valsalva/); assert.match(r.stderr, /app text changed/); assert.match(r.stderr, /--update/);
  assert.equal(readFileSync(join(dir, 'src/data/svt-step.ts'), 'utf8'), before);
  r = bld(dir, {MYMEDKITT_REPO: fakeApp()}, ['--update']);
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /REGENERATED/);
  assert.match(readFileSync(join(dir, 'src/data/svt-step.ts'), 'utf8'), /"nodeTitle": "Test Step"/);
  assert.match(readFileSync(join(dir, 'src/data/svt-step.ts'), 'utf8'), /Author A\. A trial\. Lancet\. 2015\./);
  dir = workdir(); r = bld(dir, {MYMEDKITT_REPO: fakeApp({noNode: true})}, ['--update']);
  assert.equal(r.status, 1); assert.match(r.stderr, /no longer in the app/);
  dir = workdir(); r = bld(dir, {MYMEDKITT_REPO: fakeApp({noCite: true})});
  assert.equal(r.status, 1); assert.match(r.stderr, /cites no sources/);
  dir = workdir(); r = bld(dir, {MYMEDKITT_REPO: fakeApp({hidden: true})});
  assert.equal(r.status, 1); assert.match(r.stderr, /hidden in myMedKitt/);
});

test('the committed step text is what origin/main of myMedKitt has today (skipped when myMedKitt is not here)', {skip: !existsSync('/Users/kittechsix/Developer/myMedKitt/.git')}, () => {
  const out = spawnSync('node', ['scripts/build-svt-step.mjs'], {cwd: ROOT, encoding: 'utf8'});
  assert.equal(out.status, 0, out.stderr);
  assert.equal(spawnSync('git', ['diff', '--quiet', '--', 'src/data/svt-step.ts', 'scripts/consult-data.lock.json'], {cwd: ROOT}).status, 0, 'regenerating changed the committed files; commit them');
});

test('the build script does not pass --update', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.ok(/build-svt-step\.mjs(?! --update)/.test(pkg.scripts.build)); assert.ok(!/--update/.test(pkg.scripts.build));
});
