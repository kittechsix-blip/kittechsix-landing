import { WORK_APPS, type PUBLIC_APPS } from '../data/app-registry.js';
import { airway, cyanide, escharotomy, houseFire, dizzy, sources } from './case-data.js';
import { showExam } from './vertigo-case.js';

type Id = typeof PUBLIC_APPS[number];
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function openCase(id: Id, title: string, card: HTMLElement) {
  const burns = id === 'mymedkitt';
  const app = WORK_APPS[id];
  const steps = dizzy;
  const end = burns ? houseFire.length : steps.length + 1;
  const seen = steps.map(() => new Set<number>());
  const preview = burns && location.hostname === '127.0.0.1' ? new URLSearchParams(location.search).get('scene') : null;
  let page = preview === 'escharotomy' ? houseFire.indexOf(escharotomy[0]) + 1 :
    preview === 'fluids' ? airway.length + cyanide.length + 1 :
    preview === 'treatment' ? houseFire.findIndex(shot => shot.zoom) + 1 :
    preview === 'cyanide' ? airway.length + 1 : 0;
  let release: (() => void) | undefined;
  const dialog = document.createElement('dialog');
  dialog.className = 'shift-player';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<header><img width="36" height="36" alt="" src="${app.iconSrc}"><div><b>${title}</b><small>${app.name} · Simulated case</small></div><button data-exit aria-label="Close case">Close ×</button></header>
    <progress aria-label="Case progress" max="${end+1}"></progress>
    <div class="shift-panel" tabindex="-1"></div>
    <footer><button data-back>Back</button><small data-count></small><button data-next>Next →</button></footer>`;
  document.body.append(dialog);
  const btn = (key: string) => dialog.querySelector<HTMLButtonElement>('[data-'+key+']')!;
  const panel = dialog.querySelector<HTMLElement>('.shift-panel')!;
  function closeTo(target: string) {
    dialog.close();
    const dest = document.querySelector<HTMLElement>(target);
    if (!dest) return;
    dest.focus({preventScroll:true});
    dest.scrollIntoView({block:'center',behavior:reduced()?'instant':'smooth'});
  }
  function bookend() {
    const opening = page === 0;
    const handoff = burns
      ? 'EMS brings in a 42-year-old man pulled from a house fire. He’s confused, his BP is 82/48, and he can’t clear the copious sooty secretions in his mouth. He has extensive burns, including his face and all the way around his right arm. His right hand is cool with a weak pulse.'
      : 'A woman has had constant spinning and vomiting for 26 hours. She’s unsteady. A clinician trained in HINTS is examining her with Kale.';
    panel.innerHTML = `<div class="shift-intro"><img src="assets/shift-intro.webp" alt="Illustration of Dr. K and Kale on shift">
      <div><small>${opening ? 'HANDOFF' : 'END OF CASE'}</small>
      <h2>${opening ? title : 'Imagine having this on your next shift.'}</h2>
      <p>${opening ? handoff : 'Kale connected the eye findings to the left ear, checked the rest of the exam and documented the reasoning.'}</p>
      ${opening ? `<p class="shift-hint">${burns ? 'The airway and burn teams are already at bedside.' : 'Educational simulation · Adapted app cards · No patient data'}</p>` :
        '<div class="shift-end"><button data-list>Get launch updates</button><button data-other>Try the other case</button><a href="#/circle">Join the Circle →</a><button data-proof>Meet the AI review team ↓</button></div>'}
      </div></div>`;
    if (!opening) {
      btn('list').onclick = () => {
        card.querySelector('details')!.open = true;
        closeTo('#case-' + id + ' input');
      };
      btn('other').onclick = () => {
        dialog.close();
        document.querySelector<HTMLButtonElement>('#case-' + (burns?'myvertigoapp':'mymedkitt') + ' [data-open-case]')?.click();
      };
      btn('proof').onclick = () => closeTo('#kx-agents button');
    }
  }

  function draw() {
    release?.();
    release = undefined;
    dialog.querySelector('progress')!.value = page + 1;
    dialog.querySelector('[data-count]')!.textContent = (page+1) + ' / ' + (end+1);
    btn('back').disabled = page === 0;
    btn('next').disabled = page === end;
    if (burns && page) {
      const shot = houseFire[page-1];
      const refs = [...(shot.ref ? [shot.ref] : []), ...(shot.extraRefs ?? [])];
      const base = 'assets/cases/house-fire/' + shot.screen;
      panel.innerHTML = `<div class="shift-intro airway-scene ${shot.zoom ? 'dose-focus' : ''} ${shot.screen ? 'with-screen' : ''}">
        <div class="airway-copy">
          <div class="airway-art ${shot.portrait || ''}" role="img" aria-label="${shot.action}" style="background-position:${shot.pose}"></div>
          <small>${shot.label}</small>
          <p>${shot.line}</p>
          ${shot.note ? `<p class="shift-hint">${shot.note}</p>` : ''}
          ${shot.screen === 'rxdetails' ? '<small class="rx-scroll">Scroll down to read the full card ↓</small>' : ''}
          ${refs.length ? `<div class="shift-refs">${refs.map(key => `<a href="${sources[key][1]}" target="_blank" rel="noopener">${sources[key][0]} ↗</a>`).join('')}</div>` : ''}
        </div>
        ${shot.screen ? `<div class="airway-screen" data-screen="${shot.screen}"><img src="${base}.webp" alt="${shot.alt}"></div>` : ''}
      </div>`;
      if (shot.motion && !reduced() && navigator.onLine) {
        const frame = panel.querySelector('.airway-screen')!;
        const clip = document.createElement('video');
        clip.muted = true;
        clip.playsInline = true;
        clip.disablePictureInPicture = true;
        clip.setAttribute('aria-hidden','true');
        clip.onended = clip.onerror = () => clip.remove();
        clip.poster = 'assets/cases/house-fire/' + (houseFire[page-2]?.screen || (shot.screen === 'eschome' ? 'parkrate' : shot.screen === 'fluidhome' ? 'cndose' : 'home')) + '.webp';
        clip.src = base + '.mp4';
        frame.append(clip);
        void clip.play().catch(() => clip.remove());
        release = () => { clip.pause(); clip.remove(); };
      }
    } else if (!page || page === end) bookend();
    else {
      const step = steps[page - 1];
      const selected = seen[page - 1];
      const exam = step.tool === 'eyes' || step.tool === 'hit';
      const note = step.tool === 'note';
      const label = step.tool === 'hints' ? 'Enter the five case findings' : 'Select the case findings';
      panel.innerHTML = `<div class="shift-stage">
        <aside><div class="shift-speaker"><span></span><small>KALE &nbsp; / &nbsp; MS4</small></div><p>“${step.voice}”</p>
        <small>STEP ${page} OF ${steps.length}</small></aside>
        <article class="shift-paper">
          <small>${app.name} &nbsp; / &nbsp; Acute vertigo</small>
          <h2>${step.title}</h2>
          <div class="shift-tool"></div>
          ${step.findings.length ? `<div class="shift-items">${step.findings.map((f,i)=>`<button data-item="${i}" aria-pressed="false">${f}</button>`).join('')}</div>` : ''}
          <div class="shift-answer" aria-live="polite"></div>
          <div class="shift-refs">${step.refs.map(k=>`<a target="_blank" rel="noopener" href="${sources[k][1]}">${sources[k][0]} ↗</a>`).join('')}</div>
        </article></div>`;
      const tool = panel.querySelector<HTMLElement>('.shift-tool')!;
      const buttons = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-item]'));
      const answer = panel.querySelector<HTMLElement>('.shift-answer')!;
      function update() {
        buttons.forEach((b,i)=>b.setAttribute('aria-pressed', String(selected.has(i))));
        const ready = selected.size === buttons.length;
        answer.textContent = ready ? step.result : label + ' · ' + selected.size + ' of ' + buttons.length;
        answer.classList.toggle('pending',!ready);
      }
      function toggle(i: number) {
        if (selected.has(i)) selected.delete(i); else selected.add(i);
        update();
      }
      buttons.forEach((b,i)=>b.onclick = () => toggle(i));
      if (exam) {
        release = showExam(tool, step.tool === 'hit');
      }
      if (note) tool.innerHTML = '<strong>Sample note · Fictional patient</strong>';
      update();
    }
    panel.scrollTop = 0;
    panel.focus({preventScroll:true});
  }
  btn('exit').onclick = () => dialog.close();
  btn('back').onclick = () => { if (page) { page--; draw(); } };
  btn('next').onclick = () => { if (page < end) { page++; draw(); } };
  dialog.onkeydown = event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.repeat) return;
    if (event.key === 'ArrowLeft') btn('back').click();
    if (event.key === 'ArrowRight') btn('next').click();
  };
  const leave = () => dialog.close();
  window.addEventListener('hashchange', leave);
  dialog.addEventListener('close', () => {
    release?.();
    window.removeEventListener('hashchange',leave);
    dialog.remove();
  }, {once:true});
  dialog.showModal();
  draw();
}
