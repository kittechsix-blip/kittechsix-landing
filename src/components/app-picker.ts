import { mountConsultPhone } from './consult-phone.js';
// App picker — one playable instrument per flagship app on the home page.
// Pick a screen, see the real screenshot and its real caption. After two different
// screens are tapped, the launch-list signup slides in. Styles: styles/home.css (kx-pick-).

import { PREVIEWS } from '../data/previews.js';
import { renderEmailSignup } from './email-signup.js';

export interface PickerCfg {
  id: 'mymedkitt' | 'myvertigoapp';
  previewKey: string;
  name: string;
  iconSrc: string;
  desc: string;
  href: string;
  linkAttrs: string;
  verb: string;
  signupSource: string;
  demo: { src: string; poster: string; caption: string; ariaLabel: string };
}

const DEMO_NOTE = 'Recorded in the current app · Pause or replay anytime';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Chip name = the screen's own file name ("04-tree-ecg-first.jpg" -> "Tree ECG first").
function chipName(src: string): string {
  const file = src.split('/').pop() ?? src;
  const s = file.replace(/^\d+-/, '').replace(/\.\w+$/, '').replace(/-/g, ' ')
    .replace(/\b3d\b/i, '3D').replace(/\becg\b/i, 'ECG').replace(/\bhints\b/i, 'HINTS');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function pickerMarkup(cfg: PickerCfg): string {
  const shots = PREVIEWS[cfg.previewKey] ?? [];
  const chips = shots.map((s, i) =>
    `<button type="button" class="kx-pick-chip" data-pick-chip="${i}" aria-pressed="${i === 0}">${esc(chipName(s.src))}</button>`).join('');
  const first = shots[0];
  return `<article class="kx-pick-app frame-box" data-pick-app="${esc(cfg.id)}" data-preview-key="${esc(cfg.previewKey)}" data-signup="${esc(cfg.signupSource)}" data-demo-src="${esc(cfg.demo.src)}" data-demo-caption="${esc(cfg.demo.caption)}">
    <div class="kx-pick-id"><h3><img src="${esc(cfg.iconSrc)}" alt="" width="30" height="30">${esc(cfg.name)}</h3><p>${esc(cfg.desc)}</p></div>
    <div class="kx-pick-chips">
      <span class="kx-pick-kick">Pick a screen</span>
      <div class="kx-pick-rowbox" data-more="none"><div class="kx-pick-row" role="group" aria-label="Screens in ${esc(cfg.name)}">${chips}</div></div>
      <button type="button" class="kx-pick-chip kx-pick-demo" data-pick-demo aria-pressed="false">Watch demo</button>
    </div>
    <div class="kx-phone kx-pick-phone">
      <img data-pick-img src="${esc(first?.src ?? '')}" width="390" height="844" alt="${esc(first?.caption ?? '')}">
      <video data-pick-video poster="${esc(cfg.demo.poster)}" width="390" height="844" muted loop playsinline controls preload="none" hidden aria-label="${esc(cfg.demo.ariaLabel)}"></video>
    </div>
    <div class="kx-pick-cap"><p class="kx-pick-cap-text" data-pick-cap aria-live="polite">${esc(first?.caption ?? '')}</p><small class="kx-pick-cap-note" data-pick-note></small></div>
    <div class="kx-pick-ask" data-pick-ask aria-hidden="true" inert><div class="kx-pick-ask-in"><h4>Tell me when it launches</h4><p>One email when ${esc(cfg.name)} is released. Nothing else.</p><div data-pick-signup></div></div></div>
    <a class="kx-go kx-pick-go" href="${cfg.href}"${cfg.linkAttrs}>${esc(cfg.verb)} ${esc(cfg.name)} →</a>
  </article>`;
}

function mountOne(app: HTMLElement): void {
  if (app.dataset.pickApp === 'mymedkitt') {
    mountConsultPhone(app);
    renderEmailSignup(app.querySelector<HTMLElement>('[data-pick-signup]')!, app.dataset.signup ?? 'landing');
    return;
  }
  const shots = PREVIEWS[app.dataset.previewKey ?? ''] ?? [];
  const demoSrc = app.dataset.demoSrc ?? '';
  const demoCaption = app.dataset.demoCaption ?? '';
  const q = <T extends HTMLElement>(sel: string): T => app.querySelector<T>(sel) as T;
  const row = q<HTMLElement>('.kx-pick-row');
  const rowBox = q<HTMLElement>('.kx-pick-rowbox');
  const img = q<HTMLImageElement>('[data-pick-img]');
  const video = q<HTMLVideoElement>('[data-pick-video]');
  const capText = q<HTMLElement>('[data-pick-cap]');
  const capNote = q<HTMLElement>('[data-pick-note]');
  const demoBtn = q<HTMLButtonElement>('[data-pick-demo]');
  const ask = q<HTMLElement>('[data-pick-ask]');
  const chips = Array.from(app.querySelectorAll<HTMLButtonElement>('[data-pick-chip]'));
  video.muted = true;

  const seen = new Set<number>();
  let current = 0;
  let revealed = false;

  const reveal = (): void => {
    if (revealed) return;
    revealed = true;
    ask.classList.add('kx-pick-open');
    ask.removeAttribute('aria-hidden');
    ask.removeAttribute('inert');
  };
  renderEmailSignup(q<HTMLElement>('[data-pick-signup]'), app.dataset.signup ?? 'landing');

  const edges = (): void => {
    const max = row.scrollWidth - row.clientWidth;
    rowBox.dataset.more = max > 2 ? (row.scrollLeft < 2 ? 'end' : row.scrollLeft > max - 2 ? 'start' : 'both') : 'none';
  };

  const showStill = (i: number): void => {
    const s = shots[i];
    if (!s) return;
    video.pause();
    video.hidden = true;
    img.hidden = false;
    img.src = s.src;
    img.alt = s.caption;
    capText.textContent = s.caption;
    capNote.textContent = '';
    demoBtn.setAttribute('aria-pressed', 'false');
    chips.forEach((c, j) => c.setAttribute('aria-pressed', String(j === i)));
    current = i;
    const c = chips[i];
    const left = c.offsetLeft - (row.clientWidth - c.offsetWidth) / 2;
    row.scrollTo({ left: Math.max(0, left), behavior: reduced() ? 'auto' : 'smooth' });
  };

  chips.forEach((b, i) => {
    b.addEventListener('click', () => {
      if (current !== i) showStill(i);
      seen.add(i);
      if (seen.size >= 2) reveal();
    });
  });

  demoBtn.addEventListener('click', () => {
    img.hidden = true;
    video.hidden = false;
    video.currentTime = 0;
    video.src = demoSrc;
    if (!reduced()) void video.play().catch(() => {});
    capText.textContent = demoCaption;
    capNote.textContent = DEMO_NOTE;
    chips.forEach((c) => c.setAttribute('aria-pressed', 'false'));
    demoBtn.setAttribute('aria-pressed', 'true');
    current = -2;
  });

  row.addEventListener('scroll', edges, { passive: true });
  new ResizeObserver(edges).observe(row);
  requestAnimationFrame(edges);
}

export function mountPickers(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('[data-pick-app]').forEach(mountOne);
}
