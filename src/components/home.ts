// Home — the KittechSix front door.
//
// Two clinical previews, teaching resources and the Circle.
import { PUBLIC_APPS, WORK_APPS } from '../data/app-registry.js';
import { releaseUrl, previewHref } from '../data/release.js';
import { SOCIAL_ICONS } from './footer.js';
import { shiftIntro, auditSections } from './home-sections.js';
import { mountMachines } from './agent-machines.js';
import { mountAgentLoop } from './agent-loop.js';
import { pickerMarkup, mountPickers } from './app-picker.js';

// Flagship links go to the on-site preview until each app launches (data/release.ts).
const MYMEDKITT_URL = releaseUrl('mymedkitt') ?? previewHref('mymedkitt');
const VERTIGO_URL = releaseUrl('myvertigoapp') ?? previewHref('myvertigoapp');
const linkAttrs = (href: string): string => href.startsWith('http') ? ' target="_blank" rel="noopener"' : '';
const verb = (id: string): string => releaseUrl(id) ? 'Open' : 'Preview';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

function socials(): string {
  const links: Array<[keyof typeof SOCIAL_ICONS, string, string]> = [
    ['tiktok', 'TikTok', 'https://www.tiktok.com/@kittechsix'],
    ['instagram', 'Instagram', 'https://www.instagram.com/kittechsix/'],
    ['linkedin', 'LinkedIn', 'https://www.linkedin.com/in/andrew-kitlowski-059266197/'],
    ['facebook', 'Facebook', 'https://www.facebook.com/profile.php?id=61591723356651'],
  ];
  return links.map(([key, label, url]) =>
    `<a class="kx-soc" href="${url}" target="_blank" rel="noopener" aria-label="Andy on ${label}">${SOCIAL_ICONS[key]}</a>`).join('');
}

const heartbeatApps = [...PUBLIC_APPS, ...PUBLIC_APPS].map(id => WORK_APPS[id]);
const fireworkColors: Record<string, string> = { mymedkitt: '#39d786', myvertigoapp: '#55dae0' };
const finaleSlots = [...heartbeatApps, ...heartbeatApps];

// Shuffle copies, not independent coin flips, so both apps always get equal billing.
export function shuffleFinale(random = Math.random) {
  const apps = [...finaleSlots];
  for (let i = apps.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [apps[i], apps[j]] = [apps[j], apps[i]];
  }
  return apps;
}

function prepareFinale(logo: HTMLElement): void {
  const apps = shuffleFinale();
  logo.querySelectorAll<HTMLElement>('.kx-finale-firework').forEach((slot, i) => {
    slot.style.setProperty('--spark-color', fireworkColors[apps[i].id]);
    slot.querySelector('img')!.src = apps[i].iconSrc;
  });
}

const logoLayers = `
  <img class="kx-wordmark" src="assets/kittech-logo.webp" alt="" width="1120" height="948">
  <div class="kx-brain">
  <img class="kx-dim" src="assets/kittech-logo.webp" alt="" width="1120" height="948">
  <img class="kx-lit" src="assets/kittech-logo.webp" alt="" width="1120" height="948" fetchpriority="high">
  <img class="kx-front" src="assets/kittech-logo.webp" alt="" width="1120" height="948">
  <div class="kx-ignite"></div>
  <div class="kx-shimmer"></div>
  ${heartbeatApps.map((app, index) => `<div class="kx-circuit-pulse" aria-hidden="true" style="--icon-index:${index}; --spark-color:${fireworkColors[app.id]}"></div>`).join('')}
  ${heartbeatApps.map((app, index) => `<span class="kx-heart-icon" style="--icon-index:${index}; --icon-count:${heartbeatApps.length}; --spark-color:${fireworkColors[app.id]}"><img src="${esc(app.iconSrc)}" alt="" width="121" height="121"></span>`).join('')}
  </div>
  ${heartbeatApps.map((app, index) => `<div class="kx-firework ${['kx-firework-up', 'kx-firework-right', 'kx-firework-left'][index % 3]}" aria-hidden="true" style="--icon-index:${index}; --icon-count:${heartbeatApps.length}; --spark-color:${fireworkColors[app.id]}">
    <span class="kx-rocket"></span><span class="kx-burst">${Array.from({ length: 32 }, (_, ray) => `<i style="--ray:${ray}; --distance:${48 + (ray % 5) * 13}px; --spark-delay:${(ray % 4) * .035}s"></i>`).join('')}</span><span class="kx-firework-name">${esc(app.name)}</span>
  </div>`).join('')}
  ${finaleSlots.map((_, index) => {
    const angle = ((index * 3 % finaleSlots.length) / finaleSlots.length * Math.PI * 2) - Math.PI / 2;
    const x = 49 + Math.cos(angle) * 42;
    const y = 30 + Math.sin(angle) * 31;
    return `<div class="kx-finale-firework" aria-hidden="true" style="--x:${x}%; --y:${y}%; --dx:${(49 - x) / 100}; --dy:${(30 - y) / 100}; --stagger:${index * 180}ms">
      <img class="kx-finale-icon" alt=""><span class="kx-finale-rocket"></span><span class="kx-finale-burst">${Array.from({ length: 64 }, (_, ray) => `<i style="--ray:${ray}; --distance:${70 + (ray % 8) * 17}px"></i>`).join('')}</span>
    </div>`;
  }).join('')}
  <div class="kx-finale-wordmark" aria-hidden="true">${Array.from({ length: 960 }, (_, index) => {
    const fountain = index % 60;
    const angle = fountain * Math.PI * 2 / 60;
    const spread = ((index * 137) % 71) - 35;
    return `<i style="--x:${50 + Math.cos(angle) * 41}%; --y:${83 + Math.sin(angle) * 10}%; --angle:${fountain * 6 + spread}deg; --reach:${55 + (index * 37) % 140}px; --twinkle-delay:${(Math.floor(index / 60) % 12) * .16}s; --size:${3 + index % 3}px"></i>`;
  }).join('')}</div>`;

const plus = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 0h3v4.5H12v3H7.5V12h-3V7.5H0v-3h4.5z" fill="currentColor"/></svg>';

// The home route is redrawn from scratch on every visit, so the last visit's clocks are stopped first.
let stopAgents: Array<() => void> = [];
function stopAgentMotion(): void {
  stopAgents.forEach((stop) => stop());
  stopAgents = [];
}

export function renderHome(parent: HTMLElement): void {
  stopAgentMotion();
  document.body.classList.add('kx-body');
  const root = document.createElement('div');
  root.className = 'kx';
  root.innerHTML = `
  <header class="kx-top">
    <a class="kx-brand" href="#/"><img src="assets/kittech-logo-sm.webp" alt="" width="200" height="169"><span>KITTECHSIX</span></a>
    <nav class="kx-nav" aria-label="Primary">
      <button data-kx-scroll="kx-tools">Cases</button>
      <button data-kx-scroll="kx-agents">AI review</button>
      <button data-kx-scroll="kx-rounds">Morning Rounds</button>
      <button data-kx-scroll="kx-build">The Circle</button>
    </nav>
    <button class="kx-btn kx-btn-cu" data-kx-scroll="kx-tools">Come on shift ↓</button>
  </header>

  <section class="kx-hero" aria-labelledby="kx-claim">
    <div class="kx-logo kx-show" style="--icon-count:${heartbeatApps.length}; --show-delay:6.5s" role="img" aria-label="KittechSix: a copper brain made of circuit traces around a chip with a medical cross">${logoLayers}</div>
    <div class="kx-rule kx-rise" style="animation-delay:2.2s" aria-hidden="true"><i></i>${plus}<i></i></div>
    <p class="kx-byline kx-rise" style="animation-delay:2.3s">ANDY KITLOWSKI, MD · EMERGENCY MEDICINE</p>
    <h1 class="kx-claim kx-rise" id="kx-claim" style="animation-delay:2.45s">Clinical judgment, amplified.</h1>
    <p class="kx-sub kx-rise" style="animation-delay:2.55s">Two clinical apps built by an emergency physician. Try them on a case and see how the evidence gets checked.</p>
    <div class="kx-actions kx-rise" style="animation-delay:2.65s">
      <a class="kx-btn kx-btn-cu" href="${MYMEDKITT_URL}"${linkAttrs(MYMEDKITT_URL)}>${verb('mymedkitt')} myMedKitt</a>
      <a class="kx-btn kx-btn-ghost" href="${VERTIGO_URL}"${linkAttrs(VERTIGO_URL)}>${verb('myvertigoapp')} myVertigo</a>
    </div>
    <button class="kx-text kx-rise" style="animation-delay:2.75s" data-kx-scroll="kx-rounds">What did the audit catch? ↓</button>
  </section>

  <section class="kx-section kx-shift" id="kx-tools" aria-labelledby="kx-tools-h">
    <div class="kx-wrap">
      ${shiftIntro}
      <div class="kx-cases" id="kx-cases">${PUBLIC_APPS.map(pickerMarkup).join('')}</div>
      <p class="kx-disclosure">Follow Kale through a fictional case at your own pace. Use Back and Next to revisit any step.</p>
      <p class="kx-disclosure">Educational decision support for licensed clinicians. Not FDA cleared. Not a substitute for clinical judgment.</p>
    </div>
  </section>

  ${auditSections}

  <section class="kx-section kx-community" id="kx-build" aria-labelledby="kx-build-h">
    <div class="kx-wrap">
      <span class="kx-label">The Circle</span>
      <h2 id="kx-build-h">Help build the tools you use on shift.</h2>
      <p>What took too many taps? Which source would you challenge? Bring a question or suggest a case. Leave patient details out.</p>
      <p>EMS professionals, medical students, residents, APPs, physicians and educators are welcome.</p>
      <div class="kx-choices"><a class="kx-btn kx-btn-cu" href="#/circle/request">Ask to join the Circle</a><a class="kx-btn kx-btn-ghost" href="#/circle">Visit the Circle →</a></div>
    </div>
  </section>

  <section class="kx-band" id="kx-about" aria-labelledby="kx-about-h">
    <div class="kx-about">
      <div class="kx-pic"><img src="assets/andy-kitlowski-profile-20261103.png" alt="Dr. Andy Kitlowski, emergency physician in black scrubs." width="304" height="380" loading="lazy"></div>
      <div>
        <span class="kx-kick">THE PHYSICIAN</span>
        <h2 id="kx-about-h">Andy Kitlowski, MD</h2>
        <p>I’m an emergency physician in Austin. After more than 15 years teaching emergency medicine and simulation, I built these apps around the questions learners ask me on shift. My goal is to make that teaching available wherever you work, even as the way you access it changes.</p>
        <div class="kx-all" style="justify-content:flex-start;margin-top:22px"><a class="kx-go" href="#/about">More about me →</a><a class="kx-go" href="#/how-i-build">How I build →</a></div>
      </div>
    </div>
  </section>

  <footer class="kx-foot">
    <a class="kx-brand" href="#/"><img src="assets/kittech-logo-sm.webp" alt="" width="200" height="169"><span>KITTECHSIX</span></a>
    <span>Andy Kitlowski, MD · Austin, Texas · © 2026 Kittech-Six LLC</span>
    <nav aria-label="Footer"><a href="#/projects">Apps</a><a href="#/learn">Learn</a><a href="#/legal">Legal &amp; privacy</a></nav>
    <div class="kx-socials">${socials()}</div>
  </footer>`;
  parent.appendChild(root);
  const logo = root.querySelector<HTMLElement>('.kx-logo');
  if (logo && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    prepareFinale(logo);
    const showDuration = heartbeatApps.length * 4200 + 9000 + 10000;
    const repeatShow = () => {
      if (!logo.isConnected) return;
      logo.classList.remove('kx-show');
      prepareFinale(logo);
      logo.style.setProperty('--show-delay', '6.5s');
      void logo.offsetWidth; // Restart the coordinated CSS animations together.
      logo.classList.add('kx-show');
      window.setTimeout(repeatShow, 6500 + showDuration);
    };
    window.setTimeout(repeatShow, 6500 + showDuration);
  }
  mountPickers(root);
  const loop = root.querySelector<HTMLElement>('#kx-loop');
  if (loop) stopAgents = [mountMachines(root), mountAgentLoop(loop)];
  if (location.hostname === '127.0.0.1' && ['airway', 'cyanide', 'treatment', 'fluids', 'escharotomy'].includes(new URLSearchParams(location.search).get('scene') ?? '')) {
    root.querySelector<HTMLButtonElement>('#case-mymedkitt [data-open-case]')?.click();
  }

  if (location.hostname === '127.0.0.1' && ['vertigo', 'hints', 'hit'].includes(new URLSearchParams(location.search).get('scene') ?? '')) {
    root.querySelector<HTMLButtonElement>('#case-myvertigoapp [data-open-case]')?.click();
  }

  // In-page jumps are buttons: a bare "#section" href would be read by the hash router as a route.
  root.querySelectorAll<HTMLButtonElement>('[data-kx-scroll]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.kxScroll ?? '');
      if (!target) return;
      const focus = target.matches('.kx-case') ? target.querySelector<HTMLElement>('[data-open-case]') : target;
      if (focus === target) target.tabIndex = -1;
      focus?.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
  });

}

/** Called when leaving the home route so the dark ground never bleeds into other pages. */
export function leaveHome(): void {
  stopAgentMotion();
  document.body.classList.remove('kx-body');
}
