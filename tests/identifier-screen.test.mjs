import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {compileSrc} from './helpers/compile-src.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/identifier-screen.json', import.meta.url), 'utf8'));
const dir = compileSrc();
const screen = await import(pathToFileURL(`${dir}/utils/identifier-screen.js`).href);

test('every should_flag line returns exactly the fixture flags', () => {
  for (const c of fixture.should_flag) assert.deepEqual(screen.screenText(c.text), c.flags, c.text);
});
test('every should_pass line and every documented miss returns no flags', () => {
  for (const c of [...fixture.should_pass, ...fixture.known_misses]) assert.deepEqual(screen.screenText(c.text), [], c.text);
});
test('screenMany unions fields in a fixed order and ignores empty ones', () => {
  assert.deepEqual(screen.screenMany(['Mr Example', null, 'DOB unknown', '', 'March 14, 2019']), ['date', 'label', 'name']);
});
test('describeFlags is null for no flags and names each kind in plain words', () => {
  assert.equal(screen.describeFlags([]), null);
  const s = screen.describeFlags(['date', 'phone']);
  assert.match(s, /a full date, a phone number/);
  assert.match(s, /must not identify a patient/);
});
test('normalisation strips zero-width characters and folds full-width digits', () => {
  assert.equal(screen.normalizeForScreen(' 9​２yo  F '), '92yo F');
});
