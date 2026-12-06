// Titles from the eleven consults in the reviewed myMedKitt preview.
const titles: Record<string, string> = {
  "svt": "Supraventricular Tachycardia (SVT)",
  "chest-pain-hub": "Chest Pain Hub",
  "pep": "Post Exposure Prophylaxis",
  "isoniazid-toxicity": "INH (Isoniazid) Toxicity",
  "neurosyphilis": "Neurosyphilis Workup",
  "shoulder-dystocia": "Shoulder Dystocia",
  "dress-syndrome": "DRESS Syndrome",
  "pneumonia": "Pneumonia",
  "meningitis": "Meningitis/Encephalitis",
  "eclampsia": "Eclampsia",
  "tca-toxidrome": "TCA Overdose"
};
const examples: Record<string, string> = {
  "antibiotics for community acquired pneumonia": "pneumonia",
  "empiric antibiotics for meningitis": "meningitis",
  "tca overdose bicarb": "tca-toxidrome",
  "shoulder dystocia maneuvers": "shoulder-dystocia"
};

export function consultPreviewSearch(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'preview-consult-search';
  section.innerHTML = '<h2>Search the myMedKitt preview</h2><p>Find a consult by title or try one of the example questions.</p><form><label>Consult title or example question <input type="search" maxlength="160" autocomplete="off"></label> <button>Search</button></form><div class="preview-examples"></div><output aria-live="polite"></output>';
  const input = section.querySelector('input')!;
  const output = section.querySelector('output')!;
  function search(): void {
    const query = input.value.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!query) { output.textContent = ''; return; }
    const matches = Object.prototype.hasOwnProperty.call(examples, query)
      ? [titles[examples[query]]]
      : Object.entries(titles).filter(([id, title]) => query.split(' ').every(word => (id + ' ' + title).toLowerCase().includes(word))).map(([,title]) => title);
    output.textContent = matches.length ? matches.join(' · ') : 'No matching consult in this preview.';
  }
  section.querySelector('form')!.onsubmit = event => { event.preventDefault(); search(); };
  for (const question of Object.keys(examples)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = question;
    button.onclick = () => { input.value = question; search(); };
    section.querySelector('.preview-examples')!.append(button);
  }
  return section;
}
