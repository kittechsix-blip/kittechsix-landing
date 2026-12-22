export type Replay = {
  key: 'apixaban' | 'clevidipine' | 'glucagon' | 'nmosd';
  tab: string;
  consult: string;
  screen: string;
  /** The night the change went in. */
  night: string;
  before: string;
  after: string;
  quote: string;
  from: string;
  url: string;
  limit: string;
  /** One caption per step: the old line, then the Researcher, Skeptic, Tester and Librarian. */
  captions: [string, string, string, string, string];
};

const filed = 'The Librarian files old line, new line, source.';
const noSearch = 'No search is recorded. Here is the screen.';

export const REPLAYS: Replay[] = [
  {
    key: 'apixaban',
    tab: 'Apixaban dose',
    consult: 'NSTEMI',
    screen: 'Triple Therapy — AF + ACS + Stent',
    night: '2026-12-07',
    before: 'AUGUSTUS trial preferred regimen. Reduce apixaban to 2.5 mg BID if age ≥80, weight ≤60 kg, or Cr ≥1.5.',
    after: 'AUGUSTUS trial preferred regimen. Reduce apixaban to 2.5 mg BID only if at least 2 of: age ≥80, weight ≤60 kg, serum creatinine ≥1.5 mg/dL.',
    quote: 'The recommended dose of ELIQUIS is 2.5 mg twice daily in patients with at least two of the following characteristics: • age greater than or equal to 80 years • body weight less than or equal to 60 kg • serum creatinine greater than or equal to 1.5 mg/dL',
    from: 'FDA label, ELIQUIS (apixaban), section 2.1, nonvalvular atrial fibrillation (DailyMed)',
    url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=e9481622-7cc6-418a-acb6-c5450daae9b0',
    limit: 'This is the label’s dose for stroke prevention in atrial fibrillation. It does not cover which blood thinners to combine after a heart attack or stent.',
    captions: [
      'This screen cut apixaban for any one criterion.',
      'The Researcher reads the FDA apixaban label.',
      'The Skeptic finds the label requires at least two.',
      noSearch,
      filed,
    ],
  },
  {
    key: 'clevidipine',
    tab: 'Clevidipine',
    consult: 'Hypertension in Pregnancy',
    screen: 'Refractory Severe HTN',
    night: '2026-12-21',
    before: '• Contraindicated in egg/soy allergy, severe hyperlipidemia',
    after: '• Contraindicated in egg/soy allergy, defective lipid metabolism (pathologic hyperlipemia, lipoid nephrosis, acute pancreatitis with hyperlipidemia), severe aortic stenosis',
    quote: 'Cleviprex is contraindicated in patients with defective lipid metabolism such as pathologic hyperlipemia, lipoid nephrosis, or acute pancreatitis if it is accompanied by hyperlipidemia. … Cleviprex is contraindicated in patients with severe aortic stenosis because afterload reduction can be expected to reduce myocardial oxygen delivery.',
    from: 'FDA label, CLEVIPREX (clevidipine), sections 4.2 and 4.3 (DailyMed)',
    url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=f9290625-b723-4eda-bab8-a97bef6041f6',
    limit: 'These sentences list contraindications. They do not cover dosing or use in pregnancy.',
    captions: [
      'This clevidipine line left out severe aortic stenosis.',
      'The Researcher reads the FDA clevidipine label.',
      'The Skeptic confirms severe aortic stenosis is contraindicated.',
      noSearch,
      filed,
    ],
  },
  {
    key: 'glucagon',
    tab: 'Glucagon dose',
    consult: 'Seizure Hub',
    screen: 'Hypoglycemic Seizure — Fastest Reversible Cause',
    night: '2026-12-04',
    before: '**No IV?** glucagon 1 mg IM/IN (slower, ineffective in glycogen-depleted / alcoholic patients — get IV access).',
    after: '**No IV?** glucagon 1 mg IM/SC or 3 mg intranasal (slower, ineffective in glycogen-depleted / alcoholic patients — get IV access).',
    quote: 'The recommended dose of BAQSIMI is 3 mg administered as one actuation of the intranasal device into one nostril.',
    from: 'FDA label, BAQSIMI (glucagon) nasal powder, section 2.2',
    url: 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2019/210134s000lbl.pdf',
    limit: 'This label covers the 3 mg intranasal dose only.',
    captions: [
      'One glucagon dose was given for two routes.',
      'The Researcher reads the FDA nasal glucagon label.',
      'The Skeptic confirms the intranasal dose is 3 mg.',
      noSearch,
      filed,
    ],
  },
  {
    key: 'nmosd',
    tab: 'Optic neuritis',
    consult: 'Optic Neuritis',
    screen: 'NMOSD (Neuromyelitis Optica Spectrum Disorder)',
    night: '2026-12-21',
    before: '**Long-term:** Lifelong immunosuppression once confirmed. Approved agents: rituximab, eculizumab, satralizumab, inebilizumab. Mycophenolate and azathioprine are older alternatives. Relapses cause cumulative blindness/paralysis - prevention is everything.',
    after: '**Long-term:** Lifelong immunosuppression once confirmed. Approved agents for AQP4-IgG-positive NMOSD: eculizumab, ravulizumab, satralizumab, inebilizumab. Rituximab is widely used off-label (approved for NMOSD only in Japan). Mycophenolate and azathioprine are older alternatives. Relapses cause cumulative blindness/paralysis - prevention is everything.',
    quote: 'Based on the results of the trial, rituximab has been recently approved for the treatment of NMOSD in Japan but not in other regions of the world, including Europe and the United States, where it is widely used as an off-label therapy.',
    from: 'Kümpfel T, et al. J Neurol 2024;271(1):141-176 (CC BY 4.0)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10770020/',
    limit: 'This sentence is about rituximab. It does not list the four approved drugs.',
    captions: [
      'Rituximab was listed as approved for NMOSD.',
      'The Researcher reads the 2024 expert recommendations.',
      'The Skeptic confirms rituximab is off-label here.',
      noSearch,
      filed,
    ],
  },
];

export const STEP_NAMES = ['The line before', 'Researcher: read the source', 'Skeptic: check the claim', 'Tester: find the new line', 'Librarian: file the record'];
/** Reading time for a caption or step: 0.8 s plus 0.25 s a word, never under 2.5 s or over 5 s. */
export const readingMs = (text: string): number =>
  Math.min(5000, Math.max(2500, 800 + 250 * text.trim().split(/\s+/).length));
