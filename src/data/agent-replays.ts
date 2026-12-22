// Four recorded corrections, replayed on the home page. Every string under `before`, `after`, `consult`,
// `screen` and `found` is copied from myMedKitt (checked against its released main branch, 2026-12-22),
// keeping the app's own **bold** and line breaks. `quote` is copied word for word from the source named
// beside it. `limit` says what that sentence does not cover and is never placed inside the quotation.
// Change nothing here without reading the app and the source again.

export type Replay = {
  key: 'agitation' | 'torsades' | 'glucagon' | 'nmosd';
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
  /** A search on record for this same consult. Leave out when there is none: the step then claims no search. */
  search?: { query: string; opened: string };
  /** One caption per step: the old line, then the Researcher, Skeptic, Tester and Librarian. */
  captions: [string, string, string, string, string];
};

const filed = 'The Librarian files the old wording, the new wording and the source together, so the change can be reviewed and reversed.';
const noSearch = 'There is no recorded search for this consult, so the Tester shows none. This is the screen that carries the new wording.';

export const REPLAYS: Replay[] = [
  {
    key: 'agitation',
    tab: 'Acute agitation',
    consult: 'Acute Agitation',
    screen: 'Rescue Sedation',
    night: '2026-12-14',
    before: '**If gave benzodiazepine alone:**\n→ Consider antipsychotic (olanzapine 10 mg or ziprasidone 20 mg)',
    after: '**If gave benzodiazepine alone:**\n→ Consider antipsychotic (ziprasidone 20 mg IM)\n→ Avoid IM olanzapine after a parenteral benzodiazepine (excessive sedation, cardiorespiratory depression)',
    quote: 'Concomitant administration of intramuscular olanzapine and parenteral benzodiazepine is not recommended due to the potential for excessive sedation and cardiorespiratory depression.',
    from: 'FDA label, olanzapine for injection, section 5.7 (DailyMed)',
    url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=c44a96cc-817d-4eb5-a13a-00977f76e666',
    limit: 'This sentence is about olanzapine. It does not cover the ziprasidone dose.',
    search: { query: 'acute agitation intramuscular sedation regimen', opened: 'Droperidol Protocol' },
    captions: [
      'This rescue sedation screen offered IM olanzapine to a patient who had only had a benzodiazepine.',
      'The Researcher reads the source: the FDA label for olanzapine for injection.',
      'The Skeptic checks the claim against the label. The line is rewritten to avoid IM olanzapine after a parenteral benzodiazepine.',
      'The Tester tries the search. In a recorded search, the first result was Droperidol Protocol, in the same consult.',
      filed,
    ],
  },
  {
    key: 'torsades',
    tab: 'Torsades de pointes',
    consult: 'Torsades de Pointes',
    screen: 'Stable TdP — Proceed to Etiology Assessment',
    night: '2026-12-21',
    before: 'Patient is hemodynamically stable with TdP on monitor.',
    after: 'Patient is perfusing with recurrent, self-terminating runs of TdP on monitor.\n\n**Place defibrillator pads now.** If TdP becomes sustained, deliver an immediate unsynchronized shock - do not wait for magnesium (2025 AHA: all polymorphic VT is treated as unstable).',
    quote: 'Immediate unsynchronized shock is recommended for adults with sustained polymorphic ventricular tachycardia.',
    from: '2025 AHA Guidelines, Part 9: Adult Advanced Life Support, polymorphic VT, recommendation 1 (Class 1)',
    url: 'https://cpr.heart.org/en/resuscitation-science/cpr-and-ecc-guidelines/adult-advanced-life-support',
    limit: 'This sentence is about sustained polymorphic VT. Placing the pads ahead of time is the app’s instruction.',
    captions: [
      'This torsades screen began by calling the patient stable.',
      'The Researcher reads the source: the 2025 AHA advanced life support guideline on polymorphic VT.',
      'The Skeptic checks the claim. Runs of torsades can become sustained, so the screen now says to place pads and be ready to shock.',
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
      'This seizure screen gave one glucagon dose for both the intramuscular and intranasal routes.',
      'The Researcher reads the source: the FDA label for BAQSIMI, glucagon nasal powder.',
      'The Skeptic checks the claim. The intranasal dose is 3 mg, not 1 mg, so the two routes are now written separately.',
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
      'This optic neuritis screen listed rituximab among the approved drugs for NMOSD.',
      'The Researcher reads the source: the 2024 recommendations of the Neuromyelitis Optica Study Group.',
      'The Skeptic checks the claim. Rituximab is off-label in the United States, so the line now says so.',
      noSearch,
      filed,
    ],
  },
];

export const STEP_NAMES = ['The line before', 'Researcher: read the source', 'Skeptic: check the claim', 'Tester: try the search', 'Librarian: file the record'];
/** Milliseconds on each step: about 45 seconds for one correction. */
export const STEP_MS = [8000, 9500, 10500, 8500, 8500];
