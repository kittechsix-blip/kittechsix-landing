// Browser checks for the Circle forum pages, on the built dist/ (run `bun run build` first).
// Usage: node e2e/forum-ui.e2e.mjs <prod-dist> [shots-dir]     (prod-dist = a build of origin/main, for the closed-state equality)
// Playwright comes from myMedKitt's install; service workers are blocked; the servers use free ports and are closed at the end.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { makeBackend, SUPABASE, USERS } from './forum-backend-stub.mjs';

const { chromium } = createRequire('/Users/kittechsix/Developer/myMedKitt/package.json')('playwright');
const DIST = resolve('dist');
const PROD = resolve(process.argv[2] ?? '');
const SHOTS = resolve(process.argv[3] ?? '/private/tmp/claude-501/s/731667792343/scratchpad/forum/ui/shots');
const BANNED = new Set([8740, 8750, 8760, 8761, 8770, 8771]);
mkdirSync(SHOTS, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.xml': 'text/xml', '.txt': 'text/plain' };
function serve(root) {
  return new Promise((ok) => {
    const srv = createServer((req, res) => {
      const p = new URL(req.url, 'http://x').pathname;
      if (p.startsWith('/api/')) { res.writeHead(204); return res.end(); }
      if (p.startsWith('/_vercel/')) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(''); }
      let f = join(root, p === '/' ? 'index.html' : p);
      if (!existsSync(f)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f));
    });
    const tryPort = () => { const port = 9100 + Math.floor(Math.random() * 800); if (BANNED.has(port)) return tryPort(); srv.once('error', tryPort); srv.listen(port, '127.0.0.1', () => { srv.removeListener('error', tryPort); ok({ srv, port }); }); };
    tryPort();
  });
}

let fails = 0, passes = 0;
const check = (name, cond, extra = '') => { if (cond) { passes++; console.log('  ok   ' + name); } else { fails++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

const browser = await chromium.launch();
const sess = (tok) => ({ accessToken: tok, refreshToken: 'r', expiresAt: Math.floor(Date.now() / 1000) + 7200, userId: USERS[tok]?.id ?? 'u', email: 'x@example.invalid' });

/** A page with its own session, console watch and the stubbed Circle project. `noisy` allows browser "Failed to load resource" lines (a 404 or a dropped request logs one by itself). */
async function open(base, backend, { tok = null, mobile = false, noisy = false, w = null } = {}) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: w ?? 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' } : { viewport: { width: w ?? 1280, height: 900 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !(noisy && /Failed to load resource/.test(m.text()))) errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() === 404 && !/supabase/.test(r.url())) errors.push('404: ' + r.url()); });
  page.on('dialog', async (d) => { errors.push('dialog: ' + d.message()); await d.dismiss(); });
  if (backend) {
    await page.route(SUPABASE + '/**', backend.handler);
    await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  }
  if (tok) await ctx.addInitScript(([k, v]) => { localStorage.setItem(k, JSON.stringify(v)); }, ['circle.session.v1', sess(tok)]);
  return { ctx, page, errors, go: async (hash) => { if (page.url() === base + '/#' + hash) await page.reload(); else await page.goto(base + '/#' + hash); await page.waitForTimeout(120); await page.waitForSelector('#app *'); }, close: () => ctx.close() };
}
const norm = (t) => t.replace(/\s+/g, ' ').trim();
const settle = (page, ms = 900) => page.waitForTimeout(ms);
const text = (page, sel) => page.locator(sel).first().evaluate((n) => n.textContent).then(norm);
const click = async (loc) => { await loc.scrollIntoViewIfNeeded(); await loc.evaluate((n) => n.scrollIntoView({ block: 'center' })); await loc.click(); };
const shot = (page, name) => page.screenshot({ path: join(SHOTS, name + '.png'), fullPage: false });

const dist = await serve(DIST), prod = await serve(PROD);
const D = `http://127.0.0.1:${dist.port}`, P = `http://127.0.0.1:${prod.port}`;
const BREAK = process.env.BREAK ?? '';
console.log(`dist on ${dist.port}, production build on ${prod.port}`);

try {
  // ---------------------------------------------------------------------------------------------------------------
  console.log('closed state: #/circle equals production (visitor and member)');
  for (const [mode, noisy] of [['notfound', true], ['401', true], ['network', true], ['closedjson', false], ['live-closed', false]]) {
    for (const [who, tok] of [['visitor', null], ['member', 'tok-sam']]) {
      const b = makeBackend(mode === 'live-closed' ? { gate: 'closed' } : { mode });
      const a = await open(D, b, { tok, noisy }), p = await open(P, makeBackend({ mode }), { tok, noisy });
      await a.go('/circle'); await p.go('/circle'); await settle(a.page, 1200); await settle(p.page, 1200);
      const ta = await text(a.page, '[data-circle]'), tp = await text(p.page, '[data-circle]');
      check(`${mode} / ${who}: text equals production`, BREAK === 'equality' ? ta + 'x' === tp : ta === tp, ta === tp ? '' : `\n  mine: ${ta.slice(0, 160)}\n  prod: ${tp.slice(0, 160)}`);
      check(`${mode} / ${who}: no forum section, no open flag`, (await a.page.locator('.cf-home, [data-forum-open]').count()) === 0);
      if (who === 'member') check(`${mode} / member: says "You're in. Discussion opens shortly."`, ta.includes("You're in. Discussion opens shortly."));
      check(`${mode} / ${who}: no error text, no console error`, a.errors.length === 0 && !/could not|did not go through/i.test(ta), a.errors.join(' | '));
      await a.close(); await p.close();
    }
  }
  // new routes while closed: one plain line, a link back, no form
  {
    const b = makeBackend({ gate: 'closed' }); const a = await open(D, b, { tok: 'tok-sam' });
    for (const r of ['/circle/b/ideas', '/circle/t/11111111-1111-4111-8111-111111111111', '/circle/new', '/circle/new/ideas', '/circle/challenge']) {
      await a.go(r); await a.page.waitForSelector('.circle-stage'); await settle(a.page, 300);
      const t = await text(a.page, '#app');
      const pos = await a.page.evaluate(() => { const l = document.querySelector('#app .circle-stage'); const f = document.querySelector('#app footer'); return l && f ? [l.getBoundingClientRect().top + scrollY, f.getBoundingClientRect().top + scrollY] : null; });
      check(`closed ${r}: the closed line sits above the footer`, !!pos && pos[0] < pos[1], JSON.stringify(pos));
      check(`closed ${r}: "Discussion opens shortly." and a link back, no form`, t.includes('Discussion opens shortly.') && (await a.page.locator('#app form, #app textarea, #app input:not([type=hidden])').count()) === 0 && (await a.page.locator('#app a[href="#/circle"]').count()) > 0);
    }
    check('closed routes: no errors', a.errors.length === 0, a.errors.join(' | ')); await a.close();
  }

  // ---------------------------------------------------------------------------------------------------------------
  console.log('moderator and member walk (390 touch)');
  const be = makeBackend({ gate: 'open' });
  const mod = await open(D, be, { tok: 'tok-mod', mobile: true });
  const sam = await open(D, be, { tok: 'tok-sam', mobile: true });
  const newt = await open(D, be, { tok: 'tok-newt', mobile: true });
  const guest = await open(D, be, { mobile: true });

  await mod.go('/circle'); await mod.page.waitForSelector('.cf-home');
  let t = await text(mod.page, '.cf-home');
  check('empty forum: "Nothing is waiting."', t.includes('Nothing is waiting.'));
  check('empty forum: four boards, "No threads yet." on each', (await mod.page.locator('.cf-board').count()) === 4 && (t.match(/No threads yet\./g) ?? []).length === 4);
  check('no sample content on the live page', !/Sample/i.test(await mod.page.locator('[data-circle]').innerText()));
  check('moderator: "You\'re in." line replaced', (await text(mod.page, '.circle-member')).includes("You're in.") && !(await text(mod.page, '.circle-member')).includes('opens shortly'));
  await shot(mod.page, '01-home-empty-390');

  // post thread T1 (moderator: no first-post hold)
  await click(mod.page.locator('.cf-home a:has-text("Start a thread")'));
  await mod.page.waitForSelector('form.cf-form');
  check('new-thread form: notice above it', (await mod.page.locator('.cf-notice').evaluate((n) => n.nextElementSibling?.tagName)) === 'FORM' && (await text(mod.page, '.cf-notice')).includes('No patient-identifying information, ever.') && (await text(mod.page, '.cf-notice')).includes('not medical advice'));
  await mod.page.locator('#cf-title').fill('Vagal maneuver steps in the ED');
  await mod.page.locator('#cf-body').fill('Do you teach the modified Valsalva to nurses or do it yourself?');
  await mod.page.locator('#cf-consult').fill('svt');
  await mod.page.locator('#cf-board').selectOption('cases-and-medicine');
  await click(mod.page.locator('button[type=submit]'));
  await mod.page.waitForURL(/#\/circle\/t\//); await mod.page.waitForSelector('.cf-card');
  check('thread page shows the post', (await text(mod.page, 'h1')) === 'Vagal maneuver steps in the ED' && (await text(mod.page, '.cf-refline')).includes('Supraventricular Tachycardia'));
  check('consult_ref in the list is a link', (await mod.page.locator('.cf-refline a').count()) === 1);
  const T1 = mod.page.url().split('/t/')[1];
  // an idea (status board) by the moderator
  await mod.go('/circle/new/ideas'); await mod.page.waitForSelector('form.cf-form');
  check('board preset from the route', (await mod.page.locator('#cf-board').inputValue()) === 'ideas');
  await mod.page.locator('#cf-title').fill('Add a pediatric dose calculator'); await mod.page.locator('#cf-body').fill('Weight based doses for the common resuscitation drugs.');
  await click(mod.page.locator('button[type=submit]')); await mod.page.waitForURL(/#\/circle\/t\//); await mod.page.waitForSelector('.cf-card');
  const T2 = mod.page.url().split('/t/')[1];
  check('idea starts "Open"', (await text(mod.page, '.cf-meta')).includes('Open'));

  // Sam sees both waiting, oldest first; own-thread has no inline reply for the mod, Sam can reply
  await sam.go('/circle'); await sam.page.waitForSelector('.cf-home .cf-thread');
  const titles = await sam.page.locator('.cf-home .cf-threads .cf-thread-title').allTextContents();
  check('waiting list oldest first', titles[0] === 'Vagal maneuver steps in the ED' && titles[1] === 'Add a pediatric dose calculator', titles.join(' | '));
  check('boards show real counts', (await text(sam.page, '.cf-boards')).includes('1 thread, 1 waiting.'));
  check('count line', (await text(sam.page, '.cf-count')) === '2 threads are waiting.');
  await shot(sam.page, '02-home-threads-390');
  await click(sam.page.locator('.cf-thread').first().locator('button:has-text("Reply")'));
  check('inline reply: notice then form', (await sam.page.locator('.cf-inline-reply .cf-notice').count()) === 1);
  await sam.page.locator('.cf-inline-reply textarea').fill('I teach it to the nurses and run it myself. Works well.');
  await click(sam.page.locator('.cf-inline-reply button[type=submit]'));
  await sam.page.waitForFunction(() => document.querySelectorAll('.cf-home .cf-thread').length === 1);
  check('reply leaves the waiting list', (await text(sam.page, '.cf-count')) === '1 thread is waiting.' && (await text(sam.page, '.cf-live')).includes('no longer waiting'));

  // vote on the idea (Sam), toggle
  await sam.go('/circle/t/' + T2); await sam.page.waitForSelector('.cf-vote');
  await click(sam.page.locator('.cf-vote')); await sam.page.waitForFunction(() => document.querySelector('.cf-vote')?.getAttribute('aria-pressed') === 'true');
  check('vote counted', (await text(sam.page, '.cf-votecount')) === '1 vote');
  await click(sam.page.locator('.cf-vote')); await sam.page.waitForFunction(() => document.querySelector('.cf-vote')?.getAttribute('aria-pressed') === 'false');
  check('vote removed', (await text(sam.page, '.cf-votecount')) === '0 votes');
  await click(sam.page.locator('.cf-vote')); await sam.page.waitForFunction(() => document.querySelector('.cf-vote')?.getAttribute('aria-pressed') === 'true');
  await sam.go('/circle/t/' + T1); await sam.page.waitForSelector('.cf-card');
  check('no vote button on a discussion thread', (await sam.page.locator('.cf-vote').count()) === 0);
  check('thread page shows the reply', (await text(sam.page, '.cf-replies')).includes('I teach it to the nurses'));

  // report -> queue -> restore ; report -> queue -> remove (in-page confirm)
  check('report form is not visible under any post until Report is pressed', (await sam.page.locator('.cf-inline-form:visible').count()) === 0);
  await click(sam.page.locator('.cf-card .cf-quiet:has-text("Report")'));
  check('report form opens on Report', (await sam.page.locator('.cf-card .cf-inline-form:visible').count()) === 1);
  await sam.page.locator('.cf-card textarea').fill('Off topic');
  await click(sam.page.locator('.cf-card button:has-text("Send report")'));
  await sam.page.waitForSelector('.cf-done');
  check('report received message', (await text(sam.page, '.cf-done')).includes('Report received'));
  await mod.go('/circle/moderate'); await mod.page.waitForSelector('#mod-tab-posts:not([hidden])');
  await click(mod.page.locator('#mod-tab-posts')); await mod.page.waitForSelector('.cf-queue-item');
  t = await text(mod.page, '#mod-panel-posts');
  check('queue: why it is held and the reporter note', t.includes('Reports hid it.') && t.includes('Reporter wrote: Off topic') && t.includes('Vagal maneuver steps in the ED'));
  await shot(mod.page, '03-posts-queue-390');
  await click(mod.page.locator('.cf-queue-item button:has-text("Restore")'));
  await mod.page.waitForFunction(() => document.querySelectorAll('.cf-queue-item').length === 0);
  check('restore empties the queue', (await text(mod.page, '#mod-panel-posts')).includes('Nothing is waiting for review.'));
  await sam.go('/circle/t/' + T1); await sam.page.waitForSelector('.cf-card');
  check('restored thread is visible again', (await text(sam.page, 'h1')) === 'Vagal maneuver steps in the ED');
  // remove path: Sam reports the idea; moderator removes after a confirm
  await sam.go('/circle/t/' + T2); await sam.page.waitForSelector('.cf-card');
  await click(sam.page.locator('.cf-card .cf-quiet:has-text("Report")')); await click(sam.page.locator('.cf-card button:has-text("Send report")')); await sam.page.waitForSelector('.cf-done');
  if (process.env.DEBUG) console.log(be.threads.map((x) => [x.title, x.state]), be.reports);
  await mod.go('/circle/moderate'); await mod.page.waitForSelector('#mod-tab-posts:not([hidden])'); await click(mod.page.locator('#mod-tab-posts')); await mod.page.waitForSelector('.cf-queue-item');
  await click(mod.page.locator('.cf-queue-item button:has-text("Remove")'));
  check('remove asks once, in the page', (await mod.page.locator('.cf-confirm').count()) === 1 && (await text(mod.page, '.cf-confirm')).includes('Remove this for good?'));
  check('with the confirm open the Approve/Remove bar is not visible', (await mod.page.locator('.cf-queue-item .circle-actions').isVisible()) === false);
  await click(mod.page.locator('.cf-confirm button:has-text("Keep it")'));
  check('keep it closes the question', (await mod.page.locator('.cf-confirm').count()) === 0);
  await click(mod.page.locator('.cf-queue-item button:has-text("Remove")')); await click(mod.page.locator('.cf-confirm button:has-text("Remove it")'));
  await mod.page.waitForFunction(() => document.querySelectorAll('.cf-queue-item').length === 0);
  check('removed', be.threads.find((x) => x.id === T2).state === 'removed' && be.threads.find((x) => x.id === T2).body === null);
  // idea status + review controls
  await sam.go('/circle/new/ideas'); await sam.page.waitForSelector('form.cf-form');
  await sam.page.locator('#cf-title').fill('Dark mode for night shifts'); await sam.page.locator('#cf-body').fill('A dark theme in the apps.');
  await click(sam.page.locator('button[type=submit]')); await sam.page.waitForURL(/#\/circle\/t\//); const T3 = sam.page.url().split('/t/')[1];
  await mod.go('/circle/moderate'); await mod.page.waitForSelector('#mod-tab-posts:not([hidden])'); await click(mod.page.locator('#mod-tab-posts')); await mod.page.waitForSelector('.cf-control');
  await mod.page.locator('.cf-control select').first().selectOption('planned');
  await mod.page.waitForFunction(() => document.querySelector('.cf-live')?.textContent?.includes('Status set to Planned'));
  check('moderator sets idea status', be.threads.find((x) => x.id === T3).status === 'planned');
  await sam.go('/circle/t/' + T3); await sam.page.waitForSelector('.cf-card');
  check('status shows on the thread', (await text(sam.page, '.cf-meta')).includes('Planned'));
  await shot(sam.page, '04-thread-390');

  // delete own reply and thread (in-page confirm)
  await sam.go('/circle/t/' + T1); await sam.page.waitForSelector('.cf-replies .cf-reply');
  await click(sam.page.locator('.cf-reply .cf-quiet:has-text("Delete")')); await click(sam.page.locator('.cf-confirm button:has-text("Delete")'));
  await sam.page.waitForFunction(() => document.querySelectorAll('.cf-reply').length === 0);
  check('delete own reply', (await text(sam.page, '.cf-live')).includes('deleted'));

  // held first post (Newt) and the mod approves
  await newt.go('/circle/new/using-the-apps'); await newt.page.waitForSelector('form.cf-form');
  await newt.page.locator('#cf-title').fill('Search is slow on hospital wifi'); await newt.page.locator('#cf-body').fill('It takes a while to load on the unit.');
  await click(newt.page.locator('button[type=submit]')); await newt.page.waitForSelector('.cf-held');
  check('held first post shows the server\'s sentence', (await text(newt.page, '.cf-held')).includes('Your first post waits for the owner to read it.') && (await text(newt.page, '.cf-held')).includes('waiting for review'));
  await mod.go('/circle/moderate'); await mod.page.waitForSelector('#mod-tab-posts:not([hidden])'); await click(mod.page.locator('#mod-tab-posts')); await mod.page.waitForSelector('.cf-queue-item');
  check('queue says new member first post', (await text(mod.page, '.cf-queue-item')).includes("A new member's first post.") && (await text(mod.page, '.cf-queue-item')).includes('new member'));
  await click(mod.page.locator('.cf-queue-item button:has-text("Approve")')); await mod.page.waitForFunction(() => document.querySelectorAll('.cf-queue-item').length === 0);

  // screened post: warning first, then the server holds it
  await sam.go('/circle/new/cases-and-medicine'); await sam.page.waitForSelector('form.cf-form');
  await sam.page.locator('#cf-title').fill('Rhythm question'); await sam.page.locator('#cf-body').fill('Called the family at 512-555-0142 about it.');
  await click(sam.page.locator('button[type=submit]')); await sam.page.waitForSelector('.cf-screen:not([hidden])');
  const warn = await text(sam.page, '.cf-screen');
  check('screen warning names the kind of thing', warn.includes('a phone number') && (await sam.page.locator('button[type=submit]').textContent()) === 'Send for review');
  await shot(sam.page, '05-form-screen-390');
  await click(sam.page.locator('button[type=submit]')); await sam.page.waitForSelector('.cf-held');
  check('screened post is held with the server sentence', (await text(sam.page, '.cf-held')).includes('held for a moderator because it may contain a phone number'));

  // challenge: card for a visitor, then admitted, source rules
  await guest.go('/projects/mymedkitt'); await guest.page.waitForSelector('#svt-step');
  await settle(guest.page, 500);
  const card = await text(guest.page, '#svt-step');
  check('SVT card for a visitor: title, body and citation', card.includes('Modified Valsalva Technique (REVERT)') && card.includes('Patient sitting upright at 45°') && card.includes('Appelboam A') && card.includes('Lancet'));
  check('visitor: no button, no log, one line linking to the Circle', (await guest.page.locator('#svt-step a[href="#/circle/challenge"], #svt-step .svt-log').count()) === 0 && card.includes('Members of the Circle will be able to challenge this step with a source.'));
  await click(guest.page.locator('#svt-step a[href="#/circle"]'));
  check('the line links to the Circle', guest.page.url().endsWith('#/circle'));
  await guest.page.goto(D + '/#/projects/mymedkitt'); await guest.page.waitForSelector('#svt-step'); await settle(guest.page, 400); await guest.page.locator('#svt-step').evaluate((n) => n.scrollIntoView({ block: 'end', behavior: 'instant' })); await settle(guest.page, 400); await shot(guest.page, '06-svt-visitor-390');
  await sam.go('/projects/mymedkitt'); await sam.page.waitForSelector('#svt-step a[href="#/circle/challenge"]');
  check('admitted: Challenge button and an empty review log', (await text(sam.page, '#svt-step')).includes('Review log') && (await text(sam.page, '#svt-step')).includes('No challenges yet.'));
  await sam.page.locator('#svt-step').evaluate((n) => n.scrollIntoView({ block: 'end', behavior: 'instant' })); await settle(sam.page, 400); await shot(sam.page, '07-svt-admitted-390');
  await click(sam.page.locator('#svt-step a[href="#/circle/challenge"]')); await sam.page.waitForSelector('form.cf-form');
  check('challenge form: preset step, no board picker, source required', (await sam.page.locator('#cf-board').count()) === 0 && (await text(sam.page, '.cf-context')).includes('Modified Valsalva'));
  await sam.page.locator('#cf-title').fill('Cite the 2015 guideline for the 43% figure'); await sam.page.locator('#cf-body').fill('The success rate should come with the trial it is from.');
  await click(sam.page.locator('button[type=submit]'));
  check('no source: refused in the page', (await text(sam.page, '.cf-error')).includes('Add a source') && !sam.page.url().includes('/t/'));
  await sam.page.locator('#cf-source').fill('ftp://example.com/paper'); await click(sam.page.locator('button[type=submit]'));
  check('non-http source refused', (await text(sam.page, '.cf-error')).includes('http://'));
  await sam.page.locator('#cf-source').fill('javascript:alert(1)'); await click(sam.page.locator('button[type=submit]'));
  check('javascript: source refused', (await text(sam.page, '.cf-error')).includes('http://'));
  // a body with a real flagged form (a full date and a record number) shows the warning, and a PubMed source alone does not
  await sam.page.locator('#cf-source').fill('https://pubmed.ncbi.nlm.nih.gov/26898852/');
  await sam.page.locator('#cf-body').fill('Born 03/14/1957, MRN 1234567. The success rate should come with the trial it is from.');
  await click(sam.page.locator('button[type=submit]'));
  await sam.page.waitForSelector('.cf-screen:not([hidden])');
  check('a flagged date and record number show the warning', (await text(sam.page, '.cf-screen')).includes('a full date') && !sam.page.url().includes('/t/'));
  await sam.page.locator('#cf-body').fill('The success rate should come with the trial it is from.');
  check('editing the text clears the warning', (await sam.page.locator('.cf-screen:visible').count()) === 0);
  await click(sam.page.locator('button[type=submit]'));
  await sam.page.waitForURL(/#\/circle\/t\//); await sam.page.waitForSelector('.cf-card');
  check('a PubMed source passes the screen and the challenge goes through', (await sam.page.locator('.cf-screen:visible').count()) === 0 && sam.page.url().includes('/t/'));
  const sl = sam.page.locator('.cf-card .cf-refline a[href^="https://pubmed"]');
  check('challenge posted; source is a link with rel="nofollow ugc noopener"', (await sl.count()) === 1 && (await sl.getAttribute('rel')) === 'nofollow ugc noopener');
  check('review status in plain words', (await text(sam.page, '.cf-review')).includes('Open. Received.'));
  await sam.go('/projects/mymedkitt'); await sam.page.waitForSelector('#svt-step .svt-entry');
  check('review log lists the challenge', (await text(sam.page, '#svt-step .svt-log')).includes('Cite the 2015 guideline') && (await text(sam.page, '#svt-step .svt-log')).includes('Received.'));
  await sam.page.locator('#svt-step').evaluate((n) => n.scrollIntoView({ block: 'end', behavior: 'instant' })); await settle(sam.page, 400); await shot(sam.page, '08-svt-log-390');
  await mod.go('/circle/moderate'); await mod.page.waitForSelector('#mod-tab-posts:not([hidden])'); await click(mod.page.locator('#mod-tab-posts')); await mod.page.waitForSelector('#cf-review-h');
  await mod.page.waitForSelector('section[aria-labelledby=cf-review-h] select');
  await mod.page.locator('section[aria-labelledby=cf-review-h] select').selectOption('under_review');
  await mod.page.waitForFunction(() => document.querySelector('.cf-live')?.textContent?.includes('Review set to Under review'));
  await sam.go('/projects/mymedkitt'); await sam.page.waitForSelector('#svt-step .svt-entry');
  check('review status change shows on the card', (await text(sam.page, '#svt-step .svt-log')).includes('The source is being checked against this line.'));
  // an outsider (not admitted) on the card
  { const out = await open(D, be, { tok: 'tok-out', mobile: true }); await out.go('/projects/mymedkitt'); await out.page.waitForSelector('#svt-step'); await settle(out.page, 700);
    check('not admitted: card only, no button and no log', (await out.page.locator('#svt-step a[href="#/circle/challenge"], #svt-step .svt-log').count()) === 0 && (await out.page.locator('#svt-step .svt-card').count()) === 1);
    await out.go('/circle/new'); await out.page.waitForSelector('.circle-stage'); check('not admitted: new thread is the closed line', (await text(out.page, '#app')).includes('Discussion opens shortly.') && (await out.page.locator('#app textarea').count()) === 0);
    check('outsider: no errors', out.errors.length === 0, out.errors.join(' | ')); await out.close(); }

  // the Posts tab is not in the page at all for a visitor or a plain member
  for (const [who, tok] of [['visitor', null], ['member', 'tok-sam']]) {
    const x = await open(D, be, { tok, mobile: true }); await x.go('/circle/moderate'); await settle(x.page, 700);
    check(`${who}: #/circle/moderate has no element with the Posts tab text`, (await x.page.locator('#app :text-is("Posts")').count()) === 0 && (await x.page.locator('#mod-tab-posts').count()) === 0, await text(x.page, '#app'));
    await x.close();
  }
  // one decision per row: with the confirm open, a Restore click and a "Remove it" click in the same tick make exactly one forum_mod_decide
  {
    const dbl = makeBackend({ gate: 'open', delay: { forum_mod_decide: 500 } });
    const n = await open(D, dbl, { tok: 'tok-sam', mobile: true }), m2 = await open(D, dbl, { tok: 'tok-mod', mobile: true });
    await n.go('/circle/new/using-the-apps'); await n.page.waitForSelector('form.cf-form');
    await n.page.locator('#cf-title').fill('Second held post'); await n.page.locator('#cf-body').fill('Call 512-555-0142 about it.');
    await click(n.page.locator('button[type=submit]')); await n.page.waitForSelector('.cf-screen:not([hidden])'); await click(n.page.locator('button[type=submit]')); await n.page.waitForSelector('.cf-held');
    await m2.go('/circle/moderate'); await m2.page.waitForSelector('#mod-tab-posts'); await click(m2.page.locator('#mod-tab-posts')); await m2.page.waitForSelector('.cf-queue-item');
    await click(m2.page.locator('.cf-queue-item button:has-text("Remove")'));
    await m2.page.locator('.cf-confirm').waitFor();
    await m2.page.evaluate(() => { const li = document.querySelector('.cf-queue-item'); const yes = [...li.querySelectorAll('.cf-confirm button')].find((b) => b.textContent === 'Remove it'); const first = [...li.querySelectorAll('.circle-actions button')].find((b) => b.textContent === 'Approve'); yes.click(); first.click(); });
    await m2.page.waitForFunction(() => document.querySelectorAll('.cf-queue-item').length === 0); await settle(m2.page, 800);
    check('two decisions on one row in one tick send exactly one forum_mod_decide', dbl.calls.filter((c) => c === 'forum_mod_decide').length === 1, String(dbl.calls.filter((c) => c === 'forum_mod_decide').length));
    await n.close(); await m2.close();
  }
  // signing out on #/circle removes the fetched forum content at once
  {
    const so = await open(D, be, { tok: 'tok-sam', mobile: true }); await so.go('/circle'); await so.page.waitForSelector('.cf-home .cf-thread, .cf-home .cf-board');
    check('signed in: forum content is on #/circle', (await so.page.locator('.cf-home').count()) === 1);
    await click(so.page.locator('button:has-text("Sign out")'));
    await so.page.waitForFunction(() => document.querySelectorAll('.cf-home').length === 0, null, { timeout: 4000 }).catch(() => {});
    check('signing out re-renders #/circle: no forum content left', (await so.page.locator('.cf-home, [data-forum-open]').count()) === 0 && (await so.page.locator('[data-circle-entry] .circle-member').count()) === 0);
    await so.close();
  }

  // XSS: display name, title and body are all markup
  const xss = await open(D, be, { tok: 'tok-xss', mobile: true }); const EVIL = '<img src=x onerror=window.__xss=1>';
  await xss.go('/circle/new/ideas'); await xss.page.waitForSelector('form.cf-form');
  await xss.page.locator('#cf-title').fill(EVIL); await xss.page.locator('#cf-body').fill(EVIL + '<script>window.__xss=2</script>');
  await click(xss.page.locator('button[type=submit]')); await xss.page.waitForURL(/#\/circle\/t\//); await xss.page.waitForSelector('.cf-card');
  const XT = xss.page.url().split('/t/')[1];
  const probe = async (pg) => ({ imgs: await pg.locator('#app img[src="x"]').count(), flag: await pg.evaluate(() => window.__xss ?? null), scripts: await pg.locator('#app script').count() });
  let pr = await probe(xss.page);
  check('XSS: thread page shows the markup as text', pr.imgs === 0 && pr.flag === null && pr.scripts === 0 && (await text(xss.page, 'h1')) === EVIL && (await text(xss.page, '.cf-who')).includes(EVIL));
  await sam.go('/circle'); await sam.page.waitForSelector('.cf-home .cf-thread'); await settle(sam.page, 300); pr = await probe(sam.page);
  check('XSS: waiting list and boards', pr.imgs === 0 && pr.flag === null && (await text(sam.page, '.cf-threads')).includes(EVIL));
  await sam.go('/circle/b/ideas'); await sam.page.waitForSelector('.cf-thread'); pr = await probe(sam.page);
  check('XSS: board page', pr.imgs === 0 && pr.flag === null && (await text(sam.page, '.cf-threads')).includes(EVIL));
  if (BREAK === 'xss') check('XSS (broken on purpose): a probe element exists', (await sam.page.locator('#app img').count()) > 0);
  await mod.go('/circle/moderate'); await mod.page.waitForSelector('#mod-tab-posts:not([hidden])'); await click(mod.page.locator('#mod-tab-posts')); await mod.page.waitForSelector('.cf-control'); pr = await probe(mod.page);
  check('XSS: moderator lists', pr.imgs === 0 && pr.flag === null);
  await xss.close();

  // re-render safety
  await sam.go('/circle'); await sam.page.waitForSelector('.cf-home .cf-thread');
  await sam.go('/legal'); await sam.go('/circle'); await sam.page.waitForSelector('.cf-home'); await settle(sam.page, 500);
  check('navigating away and back does not duplicate sections', (await sam.page.locator('.cf-home').count()) === 1 && (await sam.page.locator('.cf-board').count()) === 4 && (await sam.page.locator('[data-circle-entry] .circle-member').count()) === 1);
  const slow = makeBackend({ gate: 'open', delay: { forum_boards: 1500 } }); const sl2 = await open(D, slow, { tok: 'tok-sam', mobile: true });
  await sl2.go('/circle'); await sl2.page.waitForTimeout(200); await sl2.go('/legal'); await settle(sl2.page, 2200);
  check('a slow answer for an old route is ignored', (await sl2.page.locator('.cf-home').count()) === 0 && sl2.errors.length === 0, sl2.errors.join(' | '));
  await sl2.go('/circle/t/' + T1); await sl2.go('/legal'); await settle(sl2.page, 800);
  check('slow thread route also ignored', (await sl2.page.locator('.cf-card').count()) === 0 && sl2.errors.length === 0); await sl2.close();

  // no horizontal scroll at 375, and desktop screenshots
  for (const r of ['/circle', '/circle/b/cases-and-medicine', '/circle/t/' + T1, '/circle/new', '/circle/challenge', '/projects/mymedkitt']) {
    const s375 = await open(D, be, { tok: 'tok-sam', mobile: true, w: 375 }); await s375.go(r); await settle(s375.page, 900);
    const wdt = await s375.page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    check(`no horizontal scroll at 375: ${r.slice(0, 28)}`, wdt[0] <= wdt[1], wdt.join('/')); await s375.close();
  }
  const mod2 = await open(D, be, { tok: 'tok-sam' });
  for (const [r, n] of [['/circle', '10-home-1280'], ['/circle/t/' + T1, '11-thread-1280'], ['/circle/new', '12-form-1280']]) { await mod2.go(r); await settle(mod2.page, 900); await shot(mod2.page, n); }
  await mod2.go('/circle/new/cases-and-medicine'); await mod2.page.waitForSelector('form.cf-form');
  await mod2.page.locator('#cf-title').fill('Test'); await mod2.page.locator('#cf-body').fill('Phone 512-555-0142'); await click(mod2.page.locator('button[type=submit]')); await mod2.page.waitForSelector('.cf-screen:not([hidden])'); await shot(mod2.page, '13-form-screen-1280');
  await mod2.go('/projects/mymedkitt'); await mod2.page.waitForSelector('#svt-step .svt-entry'); await mod2.page.locator('#svt-step').evaluate((n) => n.scrollIntoView({ block: 'end', behavior: 'instant' })); await settle(sam.page, 400); await shot(mod2.page, '14-svt-admitted-1280');
  const g2 = await open(D, be, {}); await g2.go('/projects/mymedkitt'); await g2.page.waitForSelector('#svt-step'); await settle(g2.page, 500); await g2.page.locator('#svt-step').evaluate((n) => n.scrollIntoView({ block: 'end', behavior: 'instant' })); await settle(sam.page, 400); await shot(g2.page, '15-svt-visitor-1280');
  await mod.go('/circle/moderate'); await mod.page.waitForSelector('#mod-tab-posts:not([hidden])'); await click(mod.page.locator('#mod-tab-posts')); await settle(mod.page, 600);
  await mod.page.setViewportSize({ width: 1280, height: 900 }); await shot(mod.page, '16-posts-1280');
  await sam.go('/circle'); await sam.page.waitForSelector('.cf-home'); await sam.page.setViewportSize({ width: 1280, height: 900 });
  check('browser errors across the walk (stubbed project)', [mod, sam, newt, guest, mod2, g2].every((x) => x.errors.length === 0), [mod, sam, newt, guest, mod2, g2].flatMap((x) => x.errors).join(' | '));
  await Promise.all([mod, sam, newt, guest, mod2, g2].map((x) => x.close()));

  // ---------------------------------------------------------------------------------------------------------------
  console.log('home hero and the other routes');
  const h1 = await open(D, makeBackend()), h2 = await open(P, makeBackend());
  const live = await open('https://kittech-six.org', null);
  const heroOf = async (pg) => pg.evaluate(() => { const n = document.querySelector('#app'); const html = []; for (const c of n.children) { html.push(c.outerHTML); if (c.matches('.hero, [class*=hero]') ) break; } return html.join('').replace(/\s+/g, ' ').slice(0, 20000); });
  await h1.go('/'); await h2.go('/'); await settle(h1.page, 1500); await settle(h2.page, 1500);
  const hd = await heroOf(h1.page), hp = await heroOf(h2.page);
  check('home hero equals the origin/main build', hd.length > 500 && hd === hp, `${hd.length} vs ${hp.length}`);
  try { await live.page.goto('https://kittech-six.org/#/', { timeout: 20000 }); await live.page.waitForSelector('#app *', { timeout: 15000 }); await settle(live.page, 1500); const hl = await heroOf(live.page);
    check('home hero equals https://kittech-six.org (read only)', hl === hd, `${hl.length} vs ${hd.length}`); } catch (e) { check('home hero equals https://kittech-six.org (read only)', false, 'could not load: ' + e.message.slice(0, 80)); }
  for (const r of ['/', '/collection', '/projects', '/learn', '/how-i-build', '/about', '/work', '/legal', '/projects/mymedkitt', '/circle', '/circle/request', '/circle/sign-in']) {
    await h1.go(r); await settle(h1.page, 250);
    check(`route ${r} renders`, (await h1.page.evaluate(() => document.querySelector('#app').innerText.length)) > 80);
  }
  check('route errors', h1.errors.length === 0, h1.errors.join(' | '));
  await h1.close(); await h2.close(); await live.close();
} finally {
  await browser.close(); dist.srv.close(); prod.srv.close();
}
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
