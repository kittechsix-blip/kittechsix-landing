export type Search = {
  query: string;
  /** The app has the screen, but this search did not bring it up. */
  missed?: true;
  found: null | { consult: string; screen: string; line: string; references: Array<[number, string]> };
};

export const SEARCHES: Search[] = [
  { query: 'avascular necrosis hip next imaging after normal radiographs', found: {
    consult: 'Hip Pain Hub', screen: 'Avascular Necrosis of Femoral Head — Risk',
    line: '**Plain films are often normal early** (before subchondral collapse / the "crescent sign"); **MRI is the most sensitive test**.',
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
  { query: 'syphilis in pregnancy first line treatment', found: {
    consult: 'Syphilis ED Evaluation', screen: 'Syphilis in Pregnancy — Treatment',
    line: '**Primary, secondary or early latent:** Benzathine penicillin G (Bicillin L-A) 2.4 million units IM once. Consider an additional dose 1 week later in pregnancy.',
    references: [
      [50, 'CDC. Syphilis During Pregnancy. https://www.cdc.gov/std/treatment-guidelines/syphilis-pregnancy.htm'],
      [51, 'CDC. Latent Syphilis. https://www.cdc.gov/std/treatment-guidelines/latent-syphilis.htm'],
    ],
  } },
  { query: 'perivalvular abscess next step in management', missed: true, found: {
    consult: 'Infectious Endocarditis', screen: 'Unstable / Complicated IE',
    line: 'STAT ECG: new AV block/PR prolongation suggests periannular abscess until proven otherwise',
    references: [
      [1, 'Delgado V, Ajmone Marsan N, de Waha S, et al. 2023 ESC Guidelines for the management of endocarditis. Eur Heart J. 2023;44(39):3948-4042. doi:10.1093/eurheartj/ehad193.'],
      [3, 'Baddour LM, Wilson WR, Bayer AS, et al. Infective Endocarditis in Adults: Diagnosis, Antimicrobial Therapy, and Management of Complications. Circulation. 2015;132(15):1435-1486. doi:10.1161/CIR.0000000000000296.'],
    ],
  } },
  { query: 'early dislodged PEG tube next step in management', found: null },
];
