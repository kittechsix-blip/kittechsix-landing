// Searches recorded in the Kittech Daily News test of 2026-12-22. `line` and the references are copied from
// myMedKitt (checked against its released main branch the same day). Change nothing without reading the app.

export type Search = {
  query: string;
  found: null | { consult: string; screen: string; line: string; references: Array<[number, string]> };
};

export const SEARCHES: Search[] = [
  { query: 'osteonecrosis of the hip workup after normal radiographs', found: {
    consult: 'Hip Pain Hub', screen: 'AVN Femoral Head — Image + Refer',
    line: '**MRI is the gold standard** and can detect AVN before plain-film changes; get AP + frog-leg films first, then arrange MRI (ED or urgent outpatient depending on severity).',
    references: [[6, 'Petek D, Hannouche D, Suva D. Osteonecrosis of the femoral head: pathophysiology and current concepts of treatment. EFORT Open Rev. 2019;4(3):85-97.']],
  } },
  { query: 'HAPE drug dose when descent is delayed', found: {
    consult: 'Altitude Sickness', screen: 'HAPE — Treatment',
    line: '• Nifedipine 30mg SR PO q12h (reduces PAP)',
    references: [
      [1, 'Luks AM, Beidleman BA, Freer L, et al. Wilderness Medical Society Clinical Practice Guidelines for the Prevention, Diagnosis, and Treatment of Acute Altitude Illness: 2024 Update. Wilderness Environ Med. 2024;35(1_suppl):2S-19S. doi:10.1016/j.wem.2023.05.013. PMID 37833187.'],
      [6, 'Stream JO, Grissom CK. Update on high-altitude pulmonary edema: pathogenesis, prevention, and treatment. Wilderness Environ Med. 2008;19(4):293-303.'],
    ],
  } },
  { query: 'perivalvular abscess next step in management', found: {
    consult: 'Infectious Endocarditis', screen: 'Unstable / Complicated IE',
    line: 'STAT ECG: new AV block/PR prolongation suggests periannular abscess until proven otherwise',
    references: [
      [1, 'Delgado V, Ajmone Marsan N, de Waha S, et al. 2023 ESC Guidelines for the management of endocarditis. Eur Heart J. 2023;44(39):3948-4042. doi:10.1093/eurheartj/ehad193.'],
      [3, 'Baddour LM, Wilson WR, Bayer AS, et al. Infective Endocarditis in Adults: Diagnosis, Antimicrobial Therapy, and Management of Complications. Circulation. 2015;132(15):1435-1486. doi:10.1161/CIR.0000000000000296.'],
    ],
  } },
  { query: 'early dislodged PEG tube next step in management', found: null },
];
