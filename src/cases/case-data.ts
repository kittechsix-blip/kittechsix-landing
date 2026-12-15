// Fictional, fixed teaching cases. Cards summarize burns.ts (myMedKitt c8f4f2c6)
// and timing-triggers.ts / hints-interpretation.ts (myVertigo 31a663b).
export const sources = {
  airway: ['MSD · Smoke inhalation', 'https://www.msdmanuals.com/professional/injuries-poisoning/burns/smoke-inhalation'],
  smoke: ['ATSDR · Hydrogen cyanide', 'https://wwwn.cdc.gov/TSP/MMG/MMGDetails.aspx?mmgid=1141&toxid=249'],
  cyanide: ['DailyMed · CYANOKIT label', 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4368656c-6c2b-474c-6144-4f532d424646'],
  burns: ['MSD · Burn assessment and fluids', 'https://www.msdmanuals.com/professional/injuries-poisoning/burns/burns'],
  classic: ['Classic Parkland · NCBI Bookshelf', 'https://www.ncbi.nlm.nih.gov/sites/books/NBK537190/'],
  parkland: ['National Model EMS Clinical Guidelines · p. 401', 'https://hhs.iowa.gov/media/198/download?inline%3Finline=#page=401'],
  aba: ['ABA · Burn shock resuscitation', 'https://pubmed.ncbi.nlm.nih.gov/38051821/'],
  mapCredit: ['Map by MillaAndriana08 · Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Escharatomy_and_fasciotomy_milla_andriana.svg'],
  mapLicense: ['CC BY-SA 4.0 · Unmodified map', 'https://creativecommons.org/licenses/by-sa/4.0/'],
  perfusion: ['Ambulance Victoria · Neurovascular assessment', 'https://www.ambulance.vic.gov.au/sites/default/files/2025-12/ALS-MICA-CPG-December-2025.pdf#page=55'],
  pressure: ['Saffle et al. · Burned arm pressure', 'https://pubmed.ncbi.nlm.nih.gov/7457708/'],
  incision: ['NSW Health · Escharotomy', 'https://aci.health.nsw.gov.au/__data/assets/pdf_file/0003/162633/ACI-Escharotomy-for-Burn-Patients.pdf#page=7'],
  arm: ['MSD · Burn escharotomy', 'https://www.msdmanuals.com/professional/injuries-poisoning/how-to-do-skin-soft-tissue-and-minor-surgical-procedures/how-to-do-burn-escharotomy'],
  grace: ['SAEM · GRACE-3', 'https://www.saem.org/publications/grace/grace-3'],
  avs: ['Bárány Society · Diagnostic criteria', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9661346/'],
} as const;

export type Step = {
  title: string;
  voice: string;
  findings: string[];
  result: string;
  tool?: 'eyes' | 'hit' | 'hints' | 'note';
  refs: (keyof typeof sources)[];
};

export const dizzy: Step[] = [
  {
    title:'Screen for urgent imaging',
    voice:'She’s been spinning since yesterday. Before I look at eye movements, what findings would send us straight down a stroke pathway?',
    findings:['No diplopia, dysarthria, focal weakness or limb ataxia','No new severe headache or neck pain','Unsteady but walking independently'],
    result:'No red flag identified in this screen. Stroke remains possible. Focal deficits or severe truncal instability would prompt urgent stroke evaluation. The syndrome and targeted exam guide the imaging decision.',
    refs:['grace'],
  },
  {
    title:'GRACE-3 · timing and triggers',
    voice:'Motion makes her feel worse, but the spinning never goes away, even when she lies perfectly still.',
    findings:['Continuous vertigo for 26 hours','Symptoms present at rest','Spontaneous nystagmus now'],
    result:'Acute vestibular syndrome (AVS) with spontaneous nystagmus. A HINTS-trained clinician performs the examination. If expertise is unavailable, seek an appropriate stroke evaluation rather than relying on an untrained exam.',
    refs:['grace'],
  },
  {
    title:'Find the fast phase',
    voice:'Facing her, I see a slow drift to her left and a quick reset to her right. Does the beat reverse when she looks the other way?',
    findings:[],
    result:'Horizontal, direction-fixed right-beating nystagmus. In a typical unilateral peripheral pattern, that points to the left ear. The fast phase alone cannot establish the diagnosis.',
    tool:'eyes',refs:['avs','grace'],
  },
  {
    title:'Test the left ear',
    voice:'She keeps looking at the examiner’s nose. Watch her eyes as the trained examiner turns her head toward her left ear.',
    findings:[],
    result:'With the neck safe to test, the examiner uses small, rapid, unpredictable turns to both sides. On the leftward impulse the eyes slip off target, then make a corrective saccade back to the right. The rightward impulse is normal.',
    tool:'hit',refs:['avs','grace'],
  },
  {
    title:'HINTS+ calculator',
    voice:'The left impulse was abnormal. I still need the skew test, hearing check and the examiner’s confidence before I can interpret the pattern.',
    findings:['Head impulse · corrective saccade with left turn','Nystagmus · horizontal, right-beating, direction-fixed','Alternate cover · no vertical skew','Hearing · symmetric and normal on bedside testing','Trained examiner · all findings clear'],
    result:'Peripheral HINTS+ pattern, consistent with left vestibular neuritis in this case. Central or equivocal HINTS warrants MRI/MRA. New unilateral hearing loss or other concerning findings should prompt urgent stroke evaluation.',
    tool:'hints',refs:['grace','avs'],
  },
  {
    title:'What to dictate',
    voice:'I’ll include the actual findings and who performed the exam so the next clinician can follow the reasoning.',
    findings:[],
    result:'Continuous vertigo for 26 h with spontaneous right-beating, direction-fixed horizontal nystagmus. Trained examiner found a corrective saccade on left head impulse only, no skew and normal bilateral bedside hearing. No focal deficits. Findings clearly peripheral, most consistent with left vestibular neuritis. No routine initial MRI planned on this exam. Reassess for new or discordant findings.',
    tool:'note',refs:['grace','avs'],
  },
];

// Captured from GitHub Pages release 82c937fe (myMedKitt v1419).
// Each action ends on a captured screen. Only the reader changes steps.
type CaseShot = {
  pose: string; action: string; label: string; line: string;
  extraRefs?: (keyof typeof sources)[]; note?: string; ref?: keyof typeof sources; portrait?: 'attending' | 'closing'; zoom?: boolean;
  screen?: string; motion?: boolean; alt?: string;
};
const searching = { pose: '100% 0', action: 'Kale taps the tablet', motion: true };
export const airway: CaseShot[] = [
  { pose: '0 0', action: 'Kale looks down at his tablet', label: 'KALE · MS4 · THINKING',
    line: '“How do I know if he needs to be intubated?”' },
  { ...searching, screen: 'home', motion: false, label: 'MYMEDKITT · HOME',
    line: '“I’ll start with the burns consult.”', alt: 'myMedKitt Home with the search field at the top' },
  { ...searching, screen: 'search', label: 'HOME · SEARCH',
    line: '“Burns Management. There it is.”', alt: 'Kale types burns management. The matching consult appears first.' },
  { ...searching, screen: 'consult', label: 'BURNS MANAGEMENT',
    line: '“Airway comes first. Can I jump straight to that assessment?”', alt: 'Burns initial assessment with the consult toolbar along the bottom' },
  { ...searching, screen: 'scroll', label: 'BOTTOM TOOLBAR',
    line: 'Kale swipes along the bottom bar to find Tools.', alt: 'The bottom toolbar scrolls to reveal Tools.' },
  { ...searching, screen: 'tools', label: 'TOOLS',
    line: '“There’s Airway.”', alt: 'The Tools menu lists Airway fourth.' },
  { ...searching, screen: 'airway', label: 'AIRWAY ASSESSMENT',
    line: '“Hard signs or soft signs only? Let me check More Details.”', alt: 'Airway Assessment offers Hard signs present or Soft signs only, with More Details below both choices.' },
  { ...searching, screen: 'details', ref: 'airway', label: 'MORE DETAILS · HARD SIGNS',
    line: '“Altered mental status with facial burns. Copious secretions with soot. He has both.”', alt: 'The expanded hard signs list includes altered mental status with facial burns and copious secretions with soot.' },
  { pose: '0 100%', action: 'Kale sets down the tablet and looks up at Dr. Kit', label: 'KALE · MS4',
    line: 'Kale puts down the tablet and looks up.' },
  { pose: '100% 100%', action: 'Kale speaks directly to Dr. Kit', label: 'KALE · MS4',
    line: '“Dr. Kit, we need to intubate this patient now.”' },
];

const attending = { portrait: 'attending', pose: '0 0', action: 'Dr. Kit turns to Kale', label: 'DR. KIT' } as const;
const answering = { pose: '100% 100%', action: 'Kale answers Dr. Kit', label: 'KALE · MS4' };
export const cyanide: CaseShot[] = [
  { ...attending, line: '“I agree. Get ready to intubate. He was trapped indoors, he’s confused, and his pressure is low. I’m worried about cyanide poisoning.”' },
  { ...attending, line: '“What can release cyanide when it burns? Do we need a test to confirm it before we treat him? And what would you give?”' },
  { ...searching, screen: 'cnsearch', label: 'HOME · SEARCH', line: '“CN poisoning. That first result is in the carbon monoxide consult.”', alt: 'Kale types CN poisoning. The first match is a smoke inhalation co-exposure card.' },
  { ...searching, screen: 'cnfull', label: 'HOME · SEARCH', line: '“I’ll spell it out. There’s the assessment in Burns Management.”', alt: 'Searching cyanide poisoning brings up Cyanide Poisoning Assessment first.' },
  { ...searching, screen: 'cnassessment', label: 'CYANIDE POISONING ASSESSMENT', line: '“What in that house could have released cyanide?”', alt: 'Burns Management shows the assessment and two choices, Suspected and Low suspicion.' },
  { ...searching, screen: 'cnopen', label: 'MORE DETAILS · MATERIALS', line: '“Nylon and polyurethane make sense. Wool and silk can release cyanide, too.”', alt: 'Highlighted materials include plastics, wool, silk, nylon and polyurethane.', ref: 'smoke' },
  { ...searching, screen: 'cndiagnosis', label: 'MORE DETAILS · DIAGNOSIS', line: '“This is a clinical diagnosis. We can’t wait for a cyanide level.”', alt: 'Kale scrolls to the highlighted sentence, This is a clinical diagnosis.', ref: 'cyanide' },
  { ...searching, screen: 'cnsuspect', label: 'BACK TO THE ASSESSMENT', line: '“His lactate just came back at 12 mmol/L. That adds to my concern. Shock can raise it, too.”', alt: 'Kale scrolls back up to the Suspected option.' },
  { ...searching, screen: 'cndose', label: 'SUSPECTED · TREATMENT', line: '“I’ll check the adult dose and the infusion time.”', alt: 'Kale taps Suspected to open Cyanide Poisoning Treatment.', ref: 'cyanide' },
  { ...searching, screen: 'cndose', motion: false, zoom: true, label: 'INITIAL ADULT DOSE', line: 'Hydroxocobalamin · 5 g IV over 15 minutes', alt: 'Close-up of the treatment card showing hydroxocobalamin 5 g IV over 15 minutes.', ref: 'cyanide' },
  { ...searching, screen: 'cndose', motion: false, label: 'BACK TO THE TREATMENT CARD',
    line: '“I know the dose. What should I tell the nurse and the lab before we give it?”',
    alt: 'The full Cyanide Poisoning Treatment card with More Details beneath Continue.' },
  { ...searching, screen: 'rxdetails', label: 'MORE DETAILS · TREATMENT',
    line: '“I’ll alert the lab. If we can draw blood first without delaying treatment, let’s do it.”',
    alt: 'Kale opens More Details. Scroll down for dosing, mechanism, side effects, lab interference, alternatives and the warning about concurrent carbon monoxide poisoning.', ref: 'cyanide' },
  { pose: '0 100%', action: 'Kale sets down his tablet', label: 'KALE · MS4', line: 'Kale puts the tablet down and looks up at Dr. Kit.' },
  { ...answering, line: '“It’s the nitrogen in the material, Dr. Kit. Burning some plastics, like nylon and polyurethane, can release cyanide. So can natural fibers like wool and silk.”', ref: 'smoke' },
  { ...answering, extraRefs: ['smoke'], line: '“No, we don’t wait for confirmation. With the enclosed fire, confusion and shock, I’d give hydroxocobalamin now, 5 g IV over 15 minutes, while we support his airway and circulation and continue 100% oxygen.”', ref: 'cyanide' },
];

// Recorded in one v1419 session. These are the painted fractions, without a manual override.
export const fluids: CaseShot[] = [
  { ...attending, line: '“I agree, Kale. Now use classic Parkland for this case. How much of him is burned? Which fluid would you choose, and what rate does the formula give us in the ED?”' },
  { ...searching, screen: 'fluidhome', label: 'MYMEDKITT · HOME',
    line: '“First I need the burn size.”', alt: 'Kale taps Home from the cyanide treatment card.' },
  { ...searching, screen: 'tbsasearch', label: 'HOME · SEARCH',
    line: '“TBSA. There’s the adult calculator.”', alt: 'Searching TBSA shows TBSA Calculator above the pediatric option.' },
  { ...searching, screen: 'tbsamap', label: 'TBSA CALCULATOR · ADULT',
    line: '“I’ll paint the partial- and full-thickness burns and leave out superficial redness.”', alt: 'The adult body map opens on Front with the Paint tool selected.', ref: 'burns' },
  { ...searching, screen: 'tbsaface', label: 'FRONT · FACE AND NECK',
    line: '“The front of his face and neck are burned.”', alt: 'Kale paints the front of the head and neck.' },
  { ...searching, screen: 'tbsachest', label: 'FRONT · CHEST',
    line: '“The burn extends across his chest and stops above the abdomen.”', alt: 'Kale paints the anterior chest, leaving the abdomen clear.' },
  { ...searching, screen: 'tbsafront', label: 'FRONT · RIGHT ARM',
    line: '“His right arm is burned all the way around. I’ll start on the front and include the hand.”', alt: 'The patient’s right arm and hand are on the viewer’s left in front view. The front estimate is 17.7%.' },
  { ...searching, screen: 'tbsarear', label: 'BACK · RIGHT ARM',
    line: '“Now I’ll flip the map and finish the back of that same arm.”', alt: 'Kale taps Back on the body map and paints the posterior right arm and hand on the viewer’s right.' },
  { ...searching, screen: 'tbsatotal', label: 'BACK · RIGHT LEG',
    line: '“The back of his right leg and foot, too. The two views add up to an estimated 31% TBSA.”', alt: 'After painting the posterior right leg and foot, the highlighted total reads 31% TBSA. Front 17.7% plus back 13.3%.' },
  { ...searching, screen: 'burnhome', label: 'MYMEDKITT · HOME',
    line: '“Now I need the fluid calculation.”', alt: 'Kale returns to Home in the same session.' },
  { ...searching, screen: 'burnsearch', label: 'HOME · SEARCH',
    line: '“Back to Burns Management.”', alt: 'Kale types Burns Management and the consult appears first.' },
  { ...searching, screen: 'burnstart', label: 'BURNS MANAGEMENT',
    line: '“I can jump to fluids from the outline.”', alt: 'Kale opens Burns Management. The Outline tab is beside Cards.' },
  { ...searching, screen: 'burnoutline', label: 'OUTLINE',
    line: '“Let’s find the fluid resuscitation section.”', alt: 'Kale taps Outline to see the consult sections.' },
  { ...searching, screen: 'burnfind', label: 'OUTLINE · FLUID RESUSCITATION',
    line: '“There’s Parkland Formula.”', alt: 'Kale scrolls to the highlighted Parkland Formula entry.' },
  { ...searching, screen: 'parkcard', label: 'PARKLAND FORMULA',
    line: '“Half in the first eight hours. The clock starts when he was burned.”', alt: 'The Parkland Formula card opens with a Parkland Calculator button.', ref: 'parkland' },
  { ...searching, screen: 'parkcarry', label: 'TBSA · FILLED IN AUTOMATICALLY',
    line: '“Look, the 31% is already here from my drawing. I haven’t typed a number.”', alt: 'The highlighted TBSA field already contains 31%. The weight field is still empty.' },
  { ...searching, screen: 'parkweight', label: 'CLASSIC PARKLAND · WEIGHT',
    line: '“He weighs 80 kg. Dr. Kit asked for the classic 4 mL calculation.”', alt: 'Kale types 80 kg. The 31% TBSA stays in place. Classic Parkland is selected.', ref: 'parkland' },
  { ...searching, screen: 'parktime', label: 'TIME AND FLUID ALREADY GIVEN',
    line: '“EMS says the fire was two hours ago. They’ve already given 1,000 mL. Both numbers change the rate.”', alt: 'Kale enters 2 hours since the burn and 1,000 mL already given.' },
  { ...searching, screen: 'parkrate', label: 'CLASSIC PARKLAND · FIRST 8 HOURS',
    line: '“That’s 4,960 mL in the first eight hours. Subtract the EMS liter and we have 3,960 mL left over six hours.”', alt: 'The app shows 9,920 mL over 24 hours. The remaining rate of 660 mL/hr is highlighted and LR is circled.', ref: 'classic' },
  { ...answering, line: '“Dr. Kit, I estimate 31% TBSA. Classic Parkland gives us 660 cc/hr of lactated Ringer’s for the next six hours. I’d reassess perfusion and urine output with the burn team as we go.”',
    note: 'Teaching comparison · For adults with burns of at least 20% TBSA, the American Burn Association recommends starting at 2 mL/kg/% TBSA. Treat shock immediately and titrate fluids to the patient’s response.', ref: 'aba' },
];

// Recorded from the v1420 release (fc3b3f8f). The top section strip scrolls horizontally.
export const escharotomy: CaseShot[] = [
  { ...attending, line: '“Kale, the burn goes all the way around his right arm. How do you know if he needs an escharotomy? And do you know where to cut?”' },
  { ...searching, screen: 'eschome', label: 'MYMEDKITT · HOME',
    line: '“The burn team’s been checking his hand while we work. I want to compare the last two exams.”',
    alt: 'Kale leaves the fluid calculator and taps Home.' },
  { ...searching, screen: 'escsearch', label: 'HOME · SEARCH',
    line: '“Escharotomy. There it is, under Burns.”',
    alt: 'Kale types Escharotomy into Home search. The Burns consult is the first result.' },
  { ...searching, screen: 'escburn', label: 'BURNS MANAGEMENT',
    line: '“I can open the Eschar tool right from the bottom bar.”',
    alt: 'The first search result opens Burns Management. Eschar is in the bottom toolbar.' },
  { ...searching, screen: 'esctool', extraRefs: ['mapCredit','mapLicense'], label: 'ESCHAR · ESCHAROTOMY TECHNIQUE',
    line: '“There’s the map. First, what would tell me his hand is losing blood flow?”',
    alt: 'Kale taps Eschar. The Escharotomy Technique sheet opens with the incision map and a row of section links.' },
  { ...searching, screen: 'escnav', extraRefs: ['mapCredit','mapLicense'], label: 'ON THIS PAGE',
    line: 'Kale swipes across the top row to find Indications.',
    alt: 'The section row scrolls sideways to reveal Indications.' },
  { ...searching, screen: 'escind', label: 'INDICATIONS · SERIAL EXAMS',
    line: '“His hand was cool with a weak pulse when he arrived. What’s changed?”',
    alt: 'Kale taps Indications. The tool lists pain, pressure, paresthesias, paralysis, pulselessness and pallor or poikilothermia.', ref: 'arm' },
  { ...searching, screen: 'escsigns', extraRefs: ['perfusion','pressure'], label: 'INDICATIONS · DISTAL PERFUSION',
    line: '“His blood pressure has recovered, but his right fingers still refill slowly. Now we’ve lost the Doppler signal in those fingers.”',
    alt: 'Kale scrolls to objective measures of perfusion and the warning against waiting for all six signs.', ref: 'arm' },
  { ...searching, screen: 'escsetup', extraRefs: ['incision'], label: 'ED SETUP',
    line: '“The burn surgeon is here. We need to act now.”',
    alt: 'Kale scrolls through ED Setup to the start of Extremity Technique.', ref: 'arm' },
  { ...searching, screen: 'esctech', extraRefs: ['incision'], label: 'EXTREMITY TECHNIQUE',
    line: '“Here are the landmarks for the arm.”',
    alt: 'The first line of Extremity Technique highlights medial and lateral mid-axial lines. Upper extremity precautions appear below.', ref: 'arm' },
  { ...answering, line: '“Dr. Kit, his right hand is losing blood flow despite his pressure coming back up. The tight eschar is restricting circulation. He needs an urgent escharotomy.”', ref: 'arm' },
  { ...answering, line: '“On the arm, I’d mark the medial and lateral mid-axial lines. Then we’d recheck blood flow to his fingers after the release.”', ref: 'arm' },
  { ...attending, line: '“Well done, Kale. You caught the airway threat, considered cyanide, accounted for the fluids EMS gave, and kept checking that hand. That’s excellent care.”' },
  { ...answering, portrait: 'closing', action: 'Dr. Kit rests a hand on Kale’s shoulder as they smile at each other.',
    line: '“Thanks, Dr. Kit. With this app, it felt like you were right there with me the whole time.”' },
];
export const houseFire = [...airway, ...cyanide, ...fluids, ...escharotomy];
