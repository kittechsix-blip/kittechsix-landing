// Curated snapshots only. The private review queue never reaches the browser.
import { WORK_APPS, type PUBLIC_APPS } from '../data/app-registry.js';

type Round = {
  app: typeof PUBLIC_APPS[number];
  date: string;
  status: 'Live' | 'Awaiting release';
  title: string;
  before: string;
  after: string;
  source: string;
  url: string;
};

const rounds: Round[] = [
  {
    app: 'mymedkitt', date: 'Dec 14, 2026', status: 'Live',
    title: 'A warning ended too soon',
    before: 'In the weakness consult, a line about organophosphate poisoning singled out the immediate danger and dismissed weakness.',
    after: 'The revised card also explains why delayed respiratory weakness matters. The overnight check found the new wording in the released app.',
    source: 'Eddleston et al. · The Lancet', url: 'https://pubmed.ncbi.nlm.nih.gov/17706760/',
  },
  {
    app: 'myvertigoapp', date: 'Dec 8, 2026', status: 'Awaiting release',
    title: 'Where did “probable” go?',
    before: 'The vestibular migraine screen sent people who fell short of the full criteria straight to other explanations.',
    after: 'The proposed revision adds a separate path for probable vestibular migraine, a distinction in the published criteria. This review did not confirm it in the released app.',
    source: 'Lempert et al. · Journal of Vestibular Research', url: 'https://pubmed.ncbi.nlm.nih.gov/34719447/',
  },
];

const machines: Array<[string, string]> = [
  ['reader', 'Machine for the Researcher: a reading head on two rails moving over an open book.'],
  ['comparator', 'Machine for the Skeptic: a two-pan balance weighing a line from the app against its source.'],
  ['stylus', 'Machine for the Tester: a jointed arm tapping a search into a phone.'],
  ['cardfile', 'Machine for the Librarian: a rotary card file with the changed line raised on one card.'],
];

const roles = [
  ['Researcher', 'What does the source say?', 'I compare the wording on a clinical card with the cited paper or guideline.'],
  ['Skeptic', 'What might we have missed?', 'I take a second look at flagged claims and check whether the evidence supports a change.'],
  ['Tester', 'Can I find the answer?', 'I type a clinical question into the app and check which screen it opens.'],
  ['Librarian', 'Can you trace the claim?', 'I track the wording, source and review date in myMedKitt and flag gaps in the evidence.'],
];

export const agentRoles = `<div class="kx-roles">${roles.map(([name, question, answer], i) => `
      <article><div class="kx-machine"><img src="assets/agents/machines/${machines[i][0]}.webp" alt="${machines[i][1]}" width="640" height="640" loading="lazy" decoding="async"></div>
      <h3>The ${name}</h3><strong>${question}</strong><p>${answer}</p></article>`).join('')}</div>`;

export const shiftIntro = `
  <div class="kx-intro">
    <div>
      <span class="kx-label">Clinical previews &nbsp; / &nbsp; Emergency medicine</span>
      <h2 id="kx-tools-h">Come on Shift With Us</h2>
      <p>Two patients. Two clinical challenges. Follow Kale, a fourth-year medical student, as he works through each case with the tools Dr. K built for the bedside.</p>
      <button class="kx-text" data-kx-scroll="kx-cases">Choose a case ↓</button>
    </div>
    <figure><img src="assets/shift-intro.webp" width="1536" height="1024" alt="Illustration of Dr. K listening as Kale presents a case in the emergency department.">
      <figcaption>Dr. K &nbsp; / &nbsp; Attending &emsp; Kale &nbsp; / &nbsp; MS4</figcaption>
    </figure>
  </div>`;

export const auditSections = `
<section class="kx-section kx-agents" id="kx-agents" aria-labelledby="kx-agents-h">
  <div class="kx-wrap">
    <span class="kx-label">Behind the apps &nbsp; / &nbsp; AI review</span>
    <h2 id="kx-agents-h">My Medical Student Agents Have Your Back</h2>
    <p class="kx-lede">Where did that answer come from? What would change it?</p>
    <p>Four AI agents do these jobs in the review, and each machine below is a computer rendering that stands for one of them. AI checks selected content each night. Coverage is partial, and the agents can miss things.</p>
    ${agentRoles}
    <div id="kx-loop"></div>
    <p class="kx-more"><a class="kx-btn kx-btn-cu" href="#/agents">How the apps are checked →</a></p>
    <aside class="kx-signoff"><h3>Where I come in</h3><p>A correction with a named source goes in overnight. I review the next day what was done. I get the original text, the revision and the source, and I can reverse the change. <b>— Dr. K</b></p></aside>
    <button class="kx-text" data-kx-scroll="kx-rounds">See what the agents found ↓</button>
  </div>
</section>
<section class="kx-section kx-rounds" id="kx-rounds" aria-labelledby="kx-rounds-h">
  <div class="kx-wrap">
    <span class="kx-label">Selected audit records &nbsp; / &nbsp; December 15, 2026</span>
    <h2 id="kx-rounds-h">Morning Rounds</h2>
    <p>Open a finding to see what changed and read the source. Each status reflects the dated audit. “Live” means the change was found in the app. Neither record confirms physician sign-off.</p>
    ${rounds.map(r => `<details class="kx-record">
      <summary><span>${WORK_APPS[r.app].name}<small>${r.date}</small></span><strong>${r.title}</strong><span class="kx-state">${r.status}</span></summary>
      <div class="kx-report"><div><h3>What the agent flagged</h3><p>${r.before}</p></div>
      <div><h3>${r.status === 'Live' ? 'What changed' : 'Proposed change'}</h3><p>${r.after}</p></div>
      <a href="${r.url}" target="_blank" rel="noopener">Read the source · ${r.source} ↗</a></div>
    </details>`).join('')}
    <a class="kx-text" href="#/circle">Have a better source? Bring it to the Circle →</a>
  </div>
</section>`;
