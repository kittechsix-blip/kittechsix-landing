import test from 'node:test';
import assert from 'node:assert/strict';
import {compileSrc} from './helpers/compile-src.mjs';
const dir = compileSrc();
const {dizzy,sources} = await import(dir+'/cases/case-data.js');
const {impulseModel} = await import(dir+'/cases/lateralization-model.js');
const {pickerMarkup} = await import(dir+'/components/app-picker.js');

test('the published burn case uses the recorded map and rate only',async()=>{
  const {houseFire}=await import(dir+'/cases/case-data.js');
  assert.equal(houseFire.length,59);
  assert.match(houseFire.find(s=>s.screen==='tbsatotal').alt,/31% TBSA/);
  assert.ok(!houseFire.some(s=>s.line.includes('793 mL')));
  for(const shot of houseFire) for(const key of [shot.ref,...(shot.extraRefs??[])].filter(Boolean)){
    assert.ok(sources[key][1].startsWith('https://'));
  }
});
test('patient-left HIT slips then refixates in a right-beating example',()=>{
  const left=impulseModel('right','affected',1400);
  assert.equal(left.affected,'left');
  assert.equal(left.headSide,'left');
  assert.ok(left.eyes.every(e=>Math.abs(e.error)>0));
  assert.ok(impulseModel('right','affected',2400).eyes.every(e=>e.error===0));
  assert.ok(impulseModel('right','unaffected',1400).eyes.every(e=>e.error===0));
});
test('both cases have manual navigation, sources and a consistent clinical order',()=>{
  for (const [i,id] of ['mymedkitt','myvertigoapp'].entries()) {
    const html=pickerMarkup(id,i);
    assert.match(html,/data-open-case/);
    assert.doesNotMatch(html,/data-control|Watch the Case/);
  }
  for(const s of dizzy) assert.ok(s.refs.length && s.refs.every(k=>sources[k][1].startsWith('https://')));
  assert.deepEqual(dizzy.map(s=>s.tool).filter(Boolean),['eyes','hit','hints','note']);
  assert.equal(dizzy[4].findings.length,5);
  assert.match(dizzy[5].result,/left vestibular neuritis/);
});

test('the airway walkthrough holds on the decision and has a still for each action', async()=>{
  const {airway}=await import(dir+'/cases/case-data.js');
  const {existsSync,readFileSync}=await import('node:fs');
  assert.deepEqual(airway.map(s=>s.screen).filter(Boolean),['home','search','consult','scroll','tools','airway','details']);
  assert.equal(airway.at(-1).line,'“Dr. Kit, we need to intubate this patient now.”');
  for(const shot of airway.filter(s=>s.screen)) {
    const path='assets/cases/house-fire/'+shot.screen;
    assert.ok(existsSync(path+'.webp'));
    if(shot.motion) assert.ok(existsSync(path+'.mp4'));
  }
  const player=readFileSync('src/cases/case-player.ts','utf8');
  assert.doesNotMatch(player,/setTimeout|setInterval|data-pause|data-mode|\.scrollTo\(/);
});

test('the cyanide chapter follows the airway handoff and keeps the dose available without motion', async()=>{
  const {houseFire, airway, cyanide, fluids, escharotomy}=await import(dir+'/cases/case-data.js');
  const {existsSync}=await import('node:fs');
  assert.deepEqual(houseFire,[...airway,...cyanide,...fluids,...escharotomy]);
  assert.deepEqual(cyanide.filter(s=>s.motion).map(s=>s.screen),
    ['cnsearch','cnfull','cnassessment','cnopen','cndiagnosis','cnsuspect','cndose','rxdetails']);
  for(const shot of cyanide){
    if(shot.screen) assert.ok(existsSync('assets/cases/house-fire/'+shot.screen+'.webp'));
    if(shot.motion) assert.ok(existsSync('assets/cases/house-fire/'+shot.screen+'.mp4'));
    if(shot.ref) assert.ok(sources[shot.ref][1].startsWith('https://'));
  }
  const dose=cyanide.find(s=>s.zoom);
  assert.equal(dose.screen,'cndose');
  assert.equal(dose.motion,false);
  assert.match(dose.line,/5 g IV over 15 minutes/);
  assert.match(cyanide.at(-1).line,/don’t wait for confirmation/);
});

test('House Fire preserves full-resolution, lossless app frames before the dose close-up', async()=>{
  const {houseFire}=await import(dir+'/cases/case-data.js');
  const {readFileSync}=await import('node:fs');
  for(const screen of new Set(houseFire.map(s=>s.screen).filter(Boolean))){
    const bytes=readFileSync('assets/cases/house-fire/'+screen+'.webp');
    assert.equal(bytes.toString('ascii',12,16),'VP8L',screen);
    const size=bytes.readUInt32LE(21);
    assert.deepEqual([(size&0x3fff)+1,((size>>>14)&0x3fff)+1],[780,screen==='rxdetails'?3646:1688],screen);
  }
  assert.deepEqual(houseFire.filter(s=>s.screen==='cndose').map(s=>!!s.zoom),[false,true,false]);
  const zoom=houseFire.findIndex(s=>s.zoom);
  assert.deepEqual(houseFire.slice(zoom,zoom+4).map(s=>s.screen),['cndose','cndose','rxdetails',undefined]);
  assert.equal(houseFire[zoom+2].motion,true);
});

test('painted TBSA carries through to the time-adjusted classic Parkland result', async()=>{
  const {fluids}=await import(dir+'/cases/case-data.js');
  const {existsSync}=await import('node:fs');
  const sequence=fluids.filter(s=>s.screen);
  assert.deepEqual(sequence.map(s=>s.screen),'fluidhome tbsasearch tbsamap tbsaface tbsachest tbsafront tbsarear tbsatotal burnhome burnsearch burnstart burnoutline burnfind parkcard parkcarry parkweight parktime parkrate'.split(' '));
  for(const shot of sequence){
    assert.ok(shot.motion && existsSync('assets/cases/house-fire/'+shot.screen+'.mp4'));
    assert.ok(shot.alt);
  }
  const tbsa=17.7+13.3;
  const rate=(4*80*tbsa/2-1000)/(8-2);
  const carry=sequence.find(s=>s.screen==='parkcarry');
  assert.ok(carry.line.includes(tbsa+'%') && carry.alt.includes('empty'));
  assert.ok(sequence.at(-1).alt.includes(rate+' mL/hr'));
  assert.ok(fluids.at(-1).line.includes(rate+' cc/hr of lactated Ringer'));
  assert.match(fluids.at(-1).note,/2 mL\/kg/);
});

test('the final chapter shows indications before technique and closes on the student’s reply', async()=>{
  const {houseFire,escharotomy}=await import(dir+'/cases/case-data.js');
  const {existsSync}=await import('node:fs');
  assert.deepEqual(escharotomy.filter(s=>s.screen).map(s=>s.screen),'eschome escsearch escburn esctool escnav escind escsigns escsetup esctech'.split(' '));
  for (const shot of escharotomy.filter(s=>s.screen)) {
    assert.ok(shot.alt && shot.motion && existsSync('assets/cases/house-fire/'+shot.screen+'.mp4'));
  }
  for(const name of ['esctool','escnav']) assert.deepEqual(escharotomy.find(s=>s.screen===name).extraRefs,['mapCredit','mapLicense']);
  assert.match(escharotomy.find(s=>s.screen==='escsigns').line,/Doppler/);
  assert.match(escharotomy.find(s=>s.screen==='esctech').alt,/medial and lateral mid-axial lines/);
  assert.match(houseFire.at(-3).line,/medial and lateral mid-axial lines/);
  assert.equal(houseFire.at(-2).label,'DR. KIT');
  assert.equal(houseFire.at(-1).portrait,'closing');
  assert.match(houseFire.at(-1).line,/right there with me the whole time/);
  assert.ok(existsSync('assets/cases/house-fire/closing.webp'));
});

test('vertigo opening follows One screen through Definitions and stops after the gate',async()=>{
  const {vertigoOpening: shots}=await import(dir+'/cases/case-data.js');
  const {existsSync,readFileSync}=await import('node:fs');
  const sw=readFileSync('src/sw.ts','utf8');
  const screens=shots.filter(s=>s.screen);
  assert.deepEqual(screens.map(s=>s.screen), 'start gate checklist compact double vertical speech voice swallow pause return definitions dysmetria weakness trunk walk head neck clear timing'.split(' '));
  for (const s of screens) {
    const base='assets/cases/vertigo/'+s.screen;
    assert.ok(existsSync(base+'.webp') && s.alt && sw.includes(base+'.webp'));
    if(s.motion) assert.ok(existsSync(base+'.mp4'));
  }
  assert.equal(shots.at(-2).pose,'0 100%');
  assert.equal(shots.at(-1).label,'DR. KIT');
  assert.match(shots.at(-1).line,/haven’t ruled out stroke/);
  assert.equal(shots.at(-1).ref,'grace');
});

test('HINTS+ compares all three gaze positions before localizing the presumed peripheral side',async()=>{
  const {vertigoHints: shots}=await import(dir+'/cases/case-data.js');
  const {existsSync,readFileSync}=await import('node:fs');
  const sw=readFileSync('src/sw.ts','utf8');
  assert.deepEqual(shots.filter(s=>s.screen).map(s=>s.screen),
    'topbar hints step pattern straight gazeright gazeleft lateralize rightbeat affected localize'.split(' '));
  assert.deepEqual(shots.filter(s=>s.gaze).map(s=>s.gaze),['Straight ahead','Patient looks right','Patient looks left']);
  for(const s of shots.filter(s=>s.screen || s.portrait==='insight')){
    const base='assets/cases/vertigo/'+(s.screen ?? s.portrait);
    assert.ok(existsSync(base+'.webp') && sw.includes(base+'.webp'));
    if(s.motion) assert.ok(existsSync(base+'.mp4') && s.alt);
  }
  assert.match(shots.at(-2).line,/If this is vestibular neuritis.*left ear.*head impulse/);
  assert.equal(shots.at(-1).label,'DR. KIT');
  assert.match(shots.at(-1).line,/Keep going with HINTS\+/);
});

test('vertigo compares both impulses before the attending verifies the exam and Kale documents it', async()=>{
  const {vertigoFinal:shots}=await import(dir+'/cases/case-data.js');
  const {existsSync,readFileSync}=await import('node:fs');
  const sw=readFileSync('src/sw.ts','utf8');
  const media=shots.filter(s=>s.screen);
  assert.deepEqual(media.map(s=>s.screen), 'hitstart hitbar findhit hitcard hitdemo hitleft hitview hitmotion hitlat hitfocus hitaffected hitcompare hitright charttop chartbar findcalc calculator calcnyst calcskew calchit calchear calcclear calcgreen dictate'.split(' '));
  for (const s of media) {
    const path='assets/cases/vertigo/'+s.screen;
    assert.ok(s.alt && existsSync(path+'.webp') && sw.includes(path+'.webp'),path);
    if(s.motion)assert.ok(existsSync(path+'.mp4'),path);
  }
  assert.match(media.find(s=>s.screen==='hitaffected').alt,/left impulse.*corrective/);
  assert.match(media.find(s=>s.screen==='hitright').alt,/Rightward.*preserved fixation/);
  assert.ok(shots.findIndex(s=>s.label==='DR. KIT' && s.line.includes('I repeated the exam'))>0);
  assert.match(shots.at(-2).note,/leftward impulse only/);
  assert.equal(shots.at(-1).label,'KALE · MS4');
});
