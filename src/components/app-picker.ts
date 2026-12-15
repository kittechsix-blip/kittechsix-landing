import { openCase } from '../cases/case-player.js';
import { PREVIEWS } from '../data/previews.js';
import { renderEmailSignup } from './email-signup.js';
import { PUBLIC_APPS, WORK_APPS } from '../data/app-registry.js';
import { previewHref } from '../data/release.js';

const cases = {
  mymedkitt: {
    title: 'The House Fire',
    question: '“He’s confused, his pressure is low and there’s soot in his mouth. Does he need to be intubated now?”',
    scope: 'Airway · Cyanide · TBSA · Parkland fluids · Escharotomy',
    clip: 'mymedkitt-burn-tbsa.mp4', poster: 'mymedkitt-burn-tbsa.jpg',
    caption: 'Burn calculator demo. Watch the marked areas add up to a burn percentage, then see the fluid estimate.',
  },
  myvertigoapp: {
    title: 'Stroke or Inner Ear?',
    question: '“The spinning hasn’t stopped since yesterday. Which findings would change what I do next?”',
    scope: 'Red flags · GRACE-3 · HINTS+ · Documentation',
    clip: 'vertigo-hints-demo-v4.mp4', poster: 'vertigo-hints-demo-v4.png',
    caption: 'Eye movement demo. This recording uses a left-beating example to show how the app illustrates lateralization.',
  },
};

export function pickerMarkup(id: typeof PUBLIC_APPS[number], index: number): string {
  const item = cases[id], app = WORK_APPS[id];
  const other = PUBLIC_APPS[1 - index];
  return `<article class="kx-case" id="case-${id}" data-pick-app="${id}">
    <div class="kx-case-id"><img src="${app.iconSrc}" alt="" width="46" height="46"><b>${app.name}</b><span>CASE 0${index + 1}</span></div>
    <h3>${item.title}</h3><p class="kx-question">${item.question}</p><p class="kx-scope">${item.scope}</p>
    <div class="kx-choices"><button class="kx-btn kx-btn-cu" data-open-case>Start case →</button>
</div>
    <div class="kx-case-links"><button data-watch>${index ? 'Left-beating demo' : 'Burn calculator demo'}</button><button data-explore>App screens</button></div>
    <dialog aria-labelledby="case-title-${id}">
      <div class="kx-dialog-head"><strong id="case-title-${id}">${app.name}</strong><button aria-label="Close preview" data-close>Close ×</button></div>
      <div class="kx-view">
        <video controls playsinline muted preload="none" poster="assets/screens/${item.poster}" aria-label="${item.caption}"></video>
        <img data-still alt="" hidden>
      </div>
      <p data-caption aria-live="polite"></p>
      <div class="kx-controls"><button data-prev>← Back</button><button data-mode></button><button data-next>Next →</button></div>
      <div class="kx-finish" hidden>
        <strong>Imagine having this on your next shift.</strong>
        <button data-kx-scroll="case-${other}">Try the other case</button>
        <a href="#/circle">Join the Circle</a>
        <button data-kx-scroll="kx-agents">How is the evidence checked?</button>
      </div>
      <button class="kx-text" data-notify>Get launch updates ↓</button>
    </dialog>
    <details class="kx-notify"><summary>${app.name} launch list</summary>
      <p>One email when ${app.name} launches.</p><div data-signup></div>
    </details>
    <div class="kx-case-links"><a href="${previewHref(id)}">Full app preview →</a><button data-kx-scroll="case-${other}">Other case ${index ? "↑" : "↓"}</button></div>
  </article>`;
}

export function mountPickers(root: HTMLElement): void {
  PUBLIC_APPS.forEach(id => {
    const card = root.querySelector<HTMLElement>(`[data-pick-app="${id}"]`)!;
    const get = <T extends HTMLElement = HTMLButtonElement>(sel: string) => card.querySelector<T>(sel)!;
    get('[data-open-case]').onclick = () => openCase(id, cases[id].title, card);
    const dialog = get<HTMLDialogElement>('dialog');
    const video = get<HTMLVideoElement>('video');
    const still = get<HTMLImageElement>('[data-still]');
    const caption = get<HTMLElement>('[data-caption]');
    const signup = get<HTMLDetailsElement>('details');
    const shots = PREVIEWS[id];
    const finish = get<HTMLElement>('.kx-finish');
    let index = 0;
    renderEmailSignup(get('[data-signup]'), 'launch-' + id);
    // The independent dock form uses the same launch list.
    get('[data-signup] .email-signup').id = 'case-notify-' + id;
    finish.querySelectorAll('button').forEach(button => button.onclick = () => dialog.close());
    video.onended = () => {
      finish.hidden = false;
      caption.textContent = "End of demo. " + cases[id].caption;
      get("[data-mode]").textContent = "Replay demo";
      finish.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    };

    function showShot(i: number, error = '') {
      video.pause();
      index = (i + shots.length) % shots.length;
      finish.hidden = true;
      video.hidden = true;
      still.hidden = false;
      still.src = shots[index].src;
      still.alt = shots[index].caption;
      caption.textContent = error + (index + 1) + ' / ' + shots.length + ' · ' + still.alt;
      get('[data-mode]').textContent = 'Watch demo';
      get('[data-prev]').hidden = get('[data-next]').hidden = false;
    }
    function fallback() {
      if (dialog.open && !video.hidden) showShot(0, 'Video unavailable. Browse the app instead. ');
    }
    function watch() {
      finish.hidden = true;
      video.hidden = false;
      still.hidden = true;
      get('[data-prev]').hidden = get('[data-next]').hidden = true;
      get('[data-mode]').textContent = 'Explore screens';
      caption.textContent = cases[id].caption;
      video.src = 'assets/screens/' + cases[id].clip;
      void video.play().catch(error => { if (error.name !== 'AbortError') fallback(); });
    }
    video.addEventListener('error', fallback);
    dialog.addEventListener('close', () => video.pause());
    get('[data-close]').onclick = () => dialog.close();
    get('[data-watch]').onclick = () => { dialog.showModal(); watch(); };
    get('[data-explore]').onclick = () => { dialog.showModal(); showShot(0); };
    get('[data-prev]').onclick = () => showShot(index - 1);
    get('[data-next]').onclick = () => showShot(index + 1);
    get('[data-mode]').onclick = () => video.hidden || video.ended ? watch() : showShot(0);
    get('[data-notify]').onclick = () => {
      dialog.close();
      signup.open = true;
      (signup.querySelector<HTMLInputElement>('input') ?? signup.querySelector('summary'))?.focus();
    };
  });
}
