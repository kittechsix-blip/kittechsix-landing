import { WORK_APPS, type PUBLIC_APPS } from '../data/app-registry.js';
import { airway, cyanide, escharotomy, houseFire, vertigoOpening, vertigoHints, vertigoFinal, sources } from './case-data.js';

type Id = typeof PUBLIC_APPS[number];
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function openCase(id: Id, title: string) {
  const burns = id === 'mymedkitt';
  const app = WORK_APPS[id];
  const shots = burns ? houseFire : [...vertigoOpening, ...vertigoHints, ...vertigoFinal];
  const folder = burns ? 'assets/cases/house-fire/' : 'assets/cases/vertigo/';
  const end = shots.length;
  const scene = location.hostname === '127.0.0.1' ? new URLSearchParams(location.search).get('scene') : null;
  const preview = burns ? scene : null;
  let page = !burns && scene === 'hit' ? vertigoOpening.length + vertigoHints.length + 1 :
    !burns && scene === 'hints' ? vertigoOpening.length + 1 :
    preview === 'escharotomy' ? houseFire.indexOf(escharotomy[0]) + 1 :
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
  function handoff() {
    const image = burns ? 'assets/shift-intro.webp' : folder + 'handoff.webp';
    const alt = burns ? 'Illustration of Dr. K and Kale on shift' : 'Illustration of a woman sitting on a gurney, leaning over an emesis bag';
    const text = burns
      ? 'EMS brings in a 42-year-old man pulled from a house fire. He’s confused, his BP is 82/48, and he can’t clear the copious sooty secretions in his mouth. He has extensive burns, including his face and all the way around his right arm. His right hand is cool with a weak pulse.'
      : 'A 46-year-old woman has had dizziness and nausea for 24 hours. She’s sitting up on the gurney, actively vomiting. She has hypertension and takes hydrochlorothiazide (HCTZ).';
    panel.innerHTML = `<div class="shift-intro"><img src="${image}" alt="${alt}">
      <div><small>HANDOFF</small><h2>${title}</h2><p>${text}</p>
      <p class="shift-hint">${burns ? 'The airway and burn teams are already at bedside.' : 'AI illustration · Fictional patient'}</p>
      </div></div>`;
  }

  function draw() {
    release?.();
    release = undefined;
    dialog.querySelector('progress')!.value = page + 1;
    dialog.querySelector('[data-count]')!.textContent = (page+1) + ' / ' + (end+1);
    btn('back').disabled = page === 0;
    btn('next').disabled = page === end;
    if (page) {
      const shot = shots[page-1];
      const refs = [...(shot.ref ? [shot.ref] : []), ...(shot.extraRefs ?? [])];
      const base = folder + shot.screen;
      panel.innerHTML = `<div class="shift-intro airway-scene ${shot.gaze ? 'gaze-scene' : ''} ${shot.zoom ? 'dose-focus' : ''} ${shot.screen ? 'with-screen' : ''}">
        <div class="airway-copy">
          <div class="airway-art ${shot.portrait || ''}" role="img" aria-label="${shot.action}" style="background-position:${shot.pose}"></div>
          ${shot.gaze ? `<h2>${shot.gaze}</h2>
            <div class="eye-key"><span>← Patient’s right</span><span>Patient’s left →</span></div>
            <div class="airway-screen" data-screen="${shot.screen}"><img src="${base}.webp" alt="${shot.alt}"></div>
            <small>Simulated exam · Horizontal component</small>` : ''}
          <small>${shot.label}</small>
          <p>${shot.line}</p>
          ${shot.note ? `<p class="shift-hint">${shot.note}</p>` : ''}
          ${shot.screen === 'rxdetails' ? '<small class="rx-scroll">Scroll down to read the full card ↓</small>' : ''}
          ${refs.length ? `<div class="shift-refs">${refs.map(key => `<a href="${sources[key][1]}" target="_blank" rel="noopener">${sources[key][0]} ↗</a>`).join('')}</div>` : ''}
        </div>
        ${shot.screen && !shot.gaze ? `<div class="airway-screen" data-screen="${shot.screen}"><img src="${base}.webp" alt="${shot.alt}"></div>` : ''}
      </div>`;
      if (shot.motion && !reduced() && navigator.onLine) {
        const frame = panel.querySelector('.airway-screen')!;
        const clip = document.createElement('video');
        clip.muted = true;
        clip.playsInline = true;
        clip.disablePictureInPicture = true;
        clip.setAttribute('aria-hidden','true');
        clip.onended = clip.onerror = () => clip.remove();
        clip.loop = !!shot.gaze;
        const previous = shots[page-2];
        clip.poster = !burns ? folder + (shot.gaze || previous?.gaze ? shot.screen : previous?.screen ?? shot.screen) + '.webp'
          : folder + (previous?.screen || (shot.screen === 'eschome' ? 'parkrate' : shot.screen === 'fluidhome' ? 'cndose' : 'home')) + '.webp';
        clip.src = base + '.mp4';
        frame.append(clip);
        void clip.play().catch(() => clip.remove());
        release = () => { clip.pause(); clip.remove(); };
      }
    } else handoff();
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
