import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileSrc} from './helpers/compile-src.mjs';

const dir = compileSrc();
const {PROJECTS} = await import(dir + '/data/studio-catalog.js');
const {getWorkApp} = await import(dir + '/data/app-registry.js');
const {shuffleFinale, renderHome} = await import(dir + '/components/home.js');
const pair = ['mymedkitt', 'myvertigoapp'];

test('public directory and legacy detail routes restrict promotion to the pair', () => {
  assert.deepEqual(PROJECTS.map(p => p.id), pair);
  const html = readFileSync('index.html', 'utf8');
  const graph = JSON.parse(html.split('<script type="application/ld+json">')[1].split('</script>')[0])['@graph'];
  assert.deepEqual(graph.filter(item => item['@type'] === 'SoftwareApplication').map(item => item.name),
    ['myMedKitt', 'myVertigoApp']);
  assert.equal(getWorkApp('echokitt'), null);
  const footer = readFileSync('src/components/footer.ts','utf8');
  assert.deepEqual([...footer.matchAll(/href="#\/(?:work|projects)\/([^"]+)"/g)].map(m => m[1]), pair);
});

test('four opening launches precede eight staggered finales and the original lettering', () => {
  let html;
  globalThis.document = {body:{classList:{add(){}}},createElement:()=>({})};
  // Stop at the first append, before the interactive pickers need a browser.
  const stop = new Error('markup captured');
  try {
    assert.throws(() => renderHome({appendChild(root){html=root.innerHTML; throw stop;}}), e => e === stop);
  } finally { delete globalThis.document; }
  assert.deepEqual([...html.matchAll(/class="kx-firework-name">([^<]+)/g)].map(m=>m[1]),
    ['myMedKitt','myVertigo','myMedKitt','myVertigo']);
  assert.deepEqual([...html.matchAll(/--stagger:(\d+)ms/g)].map(m=>Number(m[1])), [0,180,360,540,720,900,1080,1260]);
  assert.ok(html.lastIndexOf('kx-finale-icon') < html.indexOf('kx-finale-wordmark'));
  assert.equal(html.match(/--twinkle-delay:/g).length,960);
});

test('different shuffles retain four of each app', () => {
  const sequences = [0, .3, .75, .999].map(n => shuffleFinale(() => n).map(a => a.id));
  for (const ids of sequences) assert.deepEqual([...ids].sort(), Array(4).fill(pair).flat().sort());
  assert.notDeepEqual(sequences[0], sequences[3]);
});

test('both case previews offer a recording, screens and the correct app route', async () => {
  const {pickerMarkup} = await import(dir + '/components/app-picker.js');
  pair.forEach((id,i) => {
    const html = pickerMarkup(id,i);
    assert.ok(html.includes('href="#/projects/'+id+'"'));
    assert.ok(html.includes('data-watch') && html.includes('data-explore') && html.includes('data-notify'));
    assert.ok(html.includes('data-kx-scroll="case-'+pair[1-i]+'"'));
    assert.doesNotMatch(html, /iframe|SVT/);
    assert.match(html, /preload="none"/);
  });
});

test('public rounds distinguish verified changes from pending revisions', async () => {
  const {auditSections} = await import(dir + '/components/home-sections.js');
  assert.equal(auditSections.match(/class="kx-record"/g).length,2);
  assert.match(auditSections,/>Live</);
  assert.match(auditSections,/>Awaiting release</);
  assert.equal(auditSections.match(/https:\/\/pubmed.ncbi.nlm.nih.gov\//g).length,2);
  assert.doesNotMatch(auditSections,/localhost|file:\/\/|\/Users\/|cardId|canRevert/);
});
