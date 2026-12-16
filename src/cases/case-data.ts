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
  extraRefs?: (keyof typeof sources)[]; note?: string; ref?: keyof typeof sources; portrait?: 'attending' | 'closing' | 'insight'; gaze?: string; zoom?: boolean;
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

const reading = { pose: '0 0', action: 'Kale studies the tablet', label: 'KALE · MS4' };
function gateShot(screen: string, line: string, alt: string): CaseShot {
  return { ...reading, screen, line, alt, motion: screen !== 'start' };
}

export const vertigoOpening: CaseShot[] = [
  { ...answering, line: '“Dr. Kit, these are my least favorite patients. This could be anything. I don’t even know where to start.”' },
  { ...attending, line: '“I hear that a lot, Kale. That’s why I built myVertigo. It gives you a place to start and tells you when to stop. Open it up and read the first gate.”' },
  gateShot('start', '“Okay, let’s begin the workup.”', 'myVertigoApp home with Begin workup.'),
  gateShot('gate', '“Screen for central features. What would make me stop here and get help right away?”', 'Screen for Central Features explains when to stop before positional or HINTS testing.'),
  gateShot('checklist', '“Check everything that applies. I’ll take these one at a time.”', 'The Deadly D’s and Red Flags checklist opens in Head to toe view.'),
  gateShot('compact', '“I’ll use One screen so I can see the groups together.”', 'One screen view with Definitions off.'),
  gateShot('double', '“Are you seeing two of anything?” She shakes her head. “Just one.”', 'Diplopia highlighted, unchecked.'),
  gateShot('vertical', '“Looking straight ahead at rest, I don’t see her eyes beating up or down.”', 'Spontaneous vertical nystagmus at rest, unchecked.'),
  gateShot('speech', '“Her speech is clear. No slurring.”', 'Dysarthria, unchecked.'),
  gateShot('voice', '“She says her voice sounds normal. No new persistent hiccups, either.”', 'Dysphonia, unchecked.'),
  gateShot('swallow', '“Any trouble swallowing?” She says no.', 'Dysphagia, unchecked.'),
  gateShot('pause', '“Dysmetria… I know that word. What exactly am I checking again?”', 'Kale pauses on Dysmetria. Definitions are still off.'),
  gateShot('return', '“Wait, there’s a Definitions switch up top.”', 'Kale scrolls back to the Definitions switch.'),
  gateShot('definitions', '“Let’s turn that on.”', 'Definitions is on. Each finding now has an explanation.'),
  gateShot('dysmetria', '“Right. Does she miss the target? Finger to nose and heel down the shin are accurate on both sides.”', 'Dysmetria expanded with the finger-nose and heel-shin definition.'),
  gateShot('weakness', '“No new numbness or tingling. Strength and sensation are symmetric.”', 'Focal weakness or paresthesias, unchecked.'),
  gateShot('trunk', '“The vomiting has eased. With me beside her, she can sit upright with her arms crossed.”', 'Severe truncal ataxia, unchecked.'),
  gateShot('walk', '“I stay close for safety. She stands and walks without support.”', 'Unable to walk unaided, unchecked.'),
  gateShot('head', '“Any new headache, or one that feels different from usual?” She says no.', 'New or changed headache, unchecked.'),
  gateShot('neck', '“How about new pain in your neck?” No neck pain.', 'New neck pain, unchecked.'),
  gateShot('clear', '“I’ve checked each finding. None are present, so I’ll tap the green button.”', 'All Clear — No Central Features highlighted. All eleven findings remain unchecked.'),
  gateShot('timing', '“Now it’s asking about timing.”', 'The green button takes Kale to the timing assessment.'),
  { ...reading, pose: '0 100%', action: 'Kale sets down his tablet', label: 'KALE SETS DOWN HIS TABLET', line: '“Got it, Dr. Kit. I’m screening for central causes of vertigo. I didn’t find any of those red flags, so I can keep evaluating her.”' },
  { ...attending, line: '“Exactly, Kale. A new focal deficit or severe truncal ataxia would prompt an urgent stroke evaluation. We still haven’t ruled out stroke. Now pull up a chair and let her tell you what happened.”', ref: 'grace' },
];

export const vertigoHints: CaseShot[] = [
  { ...attending, line: '“Kale, I asked her what happens when she sits perfectly still. She said, ‘The room keeps spinning.’ It’s been constant for 24 hours. No particular movement starts it.”' },
  { ...attending, line: '“That’s acute vestibular syndrome, or AVS. I use HINTS in patients with ongoing AVS and spontaneous nystagmus. Did you see her eyes beating while she looked straight ahead?”', ref: 'grace' },
  { ...answering, line: '“Yes, even when she was looking right at me. But I have no idea how to do a HINTS exam. It seems so complicated.”' },
  { ...attending, line: '“It’s easy to misinterpret. I’ll watch you and check the findings with you. Open HINTS+ in myVertigo. It’ll help you make sense of what you’re seeing.”', note: 'HINTS requires training. Kale is examining this patient under direct supervision.', ref: 'grace' },
  { ...gateShot('topbar', '“There’s HINTS+ in the top bar.”', 'HINTS+ highlighted in the navigation above Timing & Triggers.'), motion: false },
  gateShot('hints', '“Constant symptoms and spontaneous nystagmus. That fits her presentation.”', 'HINTS+ opens the Acute Vestibular Syndrome exam.'),
  gateShot('step', '“Step one. Let’s look at her nystagmus.”', 'Kale taps Continue to open Step 1, Nystagmus Assessment.'),
  gateShot('pattern', '“What pattern did I see? I’ll watch the quick part of each beat.”', 'The app asks which nystagmus pattern Kale saw.'),
  { ...gateShot('straight', '“Her eyes drift to her left, then snap back to her right. That’s right-beating horizontal nystagmus.”', 'Both eyes drift toward the patient’s left and reset rapidly to her right.'), gaze: 'Straight ahead' },
  { ...gateShot('gazeright', '“Look a little to your right, please.” The beats get stronger.', 'Looking to her right increases the amplitude of the rightward beats.'), gaze: 'Patient looks right' },
  { ...gateShot('gazeleft', '“Now a little to your left.” The beats get smaller, but the fast phase is still to her right.', 'Looking to her left weakens the beats without reversing them.'), gaze: 'Patient looks left', ref: 'avs' },
  gateShot('lateralize', '“Same direction in all three positions. I’ll tap Lateralize.”', 'Kale opens the Lateralize tool from the nystagmus card.'),
  gateShot('rightbeat', '“The fast phase is toward her right ear. I’ll choose Right-beating.”', 'Kale taps the right-ear option, confirming the initial selection.'),
  gateShot('affected', '“There it is. In a typical peripheral example, the affected ear is opposite the fast phase.”', 'The app highlights LEFT EAR AFFECTED for this peripheral example.'),
  gateShot('localize', '“Watch the slow drift toward her left, then the quick reset toward her right.”', 'Five-second myVertigo animation shows the patient’s left ear marked affected and the fast beat to her right.'),
  { ...answering, portrait: 'insight', pose: '50% 50%', action: 'A light bulb glows above Kale as Dr. Kit smiles behind him.', line: '“Oh, I get it! If this is vestibular neuritis, it’s her left ear. I’ll keep that in mind when I interpret the head impulse test.”', ref: 'avs' },
  { ...attending, line: '“You’ve got it, Kale. The left side fits that pattern. We still need the rest of the exam. Keep going with HINTS+.”', ref: 'grace' },
];

export const vertigoFinal: CaseShot[] = [
  { ...answering, line: '“Dr. Kit, I checked for skew and did the ‘plus’ part, hearing. No vertical correction on alternate cover, and she hears equally well on both sides.”' },
  { ...answering, line: '“I see why you checked those first. Skew or new hearing loss on one side would send us straight into a stroke workup, including MRI. But how do I interpret the head impulse test? Can your app help?”', ref: 'grace' },
  { ...attending, line: '“Yes, Kale. Remember which ear you thought might be involved? If this is vestibular neuritis, you predicted the left. Let’s compare what happens when we turn her head each way.”' },
  { ...gateShot('hitstart', '“I’ll go back to HINTS+ at the top.”', 'HINTS+ highlighted above the lateralization tool.'), motion: false },
  gateShot('hitbar', '“The exam tools are along the bottom.”', 'Kale taps HINTS+ to return to the exam tools.'),
  gateShot('findhit', '“I’ll scroll across to HIT.”', 'HIT highlighted in the bottom toolbar.'),
  gateShot('hitcard', '“What did I see? Let’s open Demonstration.”', 'The HIT findings card with Demonstration highlighted.'),
  gateShot('hitdemo', '“It asks which ear I suspect.”', 'The findings demonstration offers right and left ear choices.'),
  gateShot('hitleft', '“Left ear. That’s the side opposite her right-beating nystagmus.”', 'Kale selects Left ear as the suspected affected side.'),
  gateShot('hitview', '“I’ll watch her eyes as her head turns to her left.”', 'The abnormal HIT demonstration comes into view. The hatched ear is the patient’s left.'),
  gateShot('hitmotion', '“There! Her eyes move with her head, then jump back to the target.”', 'The app demonstrates a leftward head impulse with a corrective eye movement back to the examiner’s nose.'),
  gateShot('hitlat', '“Let’s compare the two sides in Lateralize.”', 'Kale returns to Lateralize. Head impulse is the third tab.'),
  gateShot('hitfocus', '“Her fast phase is to the right. Here’s the predicted response on the left.”', 'The Head impulse tab highlights Test LEFT · affected.'),
  gateShot('hitaffected', '“There’s the catch-up saccade. Her eyes jump back to her right.”', 'Slowed left impulse showing loss of fixation and a corrective saccade to the patient’s right.'),
  gateShot('hitcompare', '“What happens if we turn her head to her right?”', 'Kale taps Test RIGHT · compare.'),
  gateShot('hitright', '“Her eyes stay on target. No catch-up saccade on this side.”', 'Rightward impulse with preserved fixation throughout.'),
  { ...answering, line: '“I see it, Dr. Kit. She loses focus on my nose only when I turn her head quickly to her left. Then her eyes snap back.”' },
  { ...attending, line: '“Exactly. I repeated the exam and got the same clear findings. Taken together, they fit left vestibular neuritis. Fill out the HINTS+ calculator so we can document what we saw.”', ref: 'avs' },
  { ...gateShot('charttop', '“Back to HINTS+.”', 'HINTS+ highlighted above the head impulse comparison.'), motion: false },
  gateShot('chartbar', '“This time I’ll use the calculator.”', 'The HINTS+ overview opens again.'),
  gateShot('findcalc', '“There’s HINTS Calc in the bottom row.”', 'The bottom toolbar scrolls to HINTS Calc.'),
  gateShot('calculator', '“I’ll enter our findings in order.”', 'Kale opens the HINTS Calculator.'),
  gateShot('calcnyst', '“Horizontal and direction-fixed. The fast phase stayed rightward in every gaze position.”', 'Horizontal, unilateral (direction-fixed) selected.'),
  gateShot('calcskew', '“No vertical correction when I alternated the cover. Negative skew.”', 'Negative test of skew selected.'),
  gateShot('calchit', '“Catch-up saccade with the head turn to her left, opposite the fast phase.”', 'Catch-up saccade with impulse toward the affected ear selected.'),
  gateShot('calchear', '“Hearing was normal on both sides.”', 'Normal bilateral hearing selected.'),
  { ...gateShot('calcclear', '“Dr. Kit, you repeated the exam. Were all four findings clear?”', 'Clear selected for the trained attending’s independent examination.'), note: 'Dr. Kit confirms all four findings. This answer reflects his exam. An untrained examiner working alone should choose “Not sure.”', ref: 'grace' },
  { ...gateShot('calcgreen', '“The green result says vestibular neuritis. That fits what we saw at the bedside.”', 'Green peripheral result with the trained-examiner condition and follow-up information.'), note: 'New or concerning findings still warrant reassessment. Normal hearing alone cannot exclude stroke.', ref: 'grace' },
  { ...gateShot('dictate', '“Here’s the suggested dictation. I’ll add the side and who confirmed it.”', 'The full Dictate in patient’s chart text is highlighted for review.'), note: 'Case detail to add — Right-beating nystagmus. Catch-up saccade on leftward impulse only. Attending repeated the exam. Findings support left vestibular neuritis.' },
  { ...answering, action: 'Kale looks up at Dr. Kit', line: '“This was great, Dr. Kit. Now when my next dizzy patient comes in, I’ll know where to start, when to stop, and what to look for.”' },
];
