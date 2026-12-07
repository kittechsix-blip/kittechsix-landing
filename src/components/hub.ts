import { contactSheet } from './contact-sheet.js';
import { consultPreviewSearch } from './consult-preview-search.js';
import { medicineChanges, takeChangesScroll } from './medicine-changes.js';
import { svtStepCard } from './circle-forum-svt.js';
import { PROJECTS, CATEGORIES, FEATURED_CLINICAL_TOOL_IDS, FEATURED_LEARNING_IDS, isOpenableProject, isPreview, orderFeaturedProjects, type Project } from '../data/studio-catalog.js';
import { RELEASE_BANNER, RELEASE_SUB, previewHref } from '../data/release.js';
import { PREVIEWS } from '../data/previews.js';
import { renderEmailSignup } from './email-signup.js';

const esc = (s: string): string => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const arrow = '<span aria-hidden="true">↗</span>';
function openLink(url: string, label: string): string {
  return `<a class="hub-link" href="${esc(url)}"${url.startsWith('https:') ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(label)} ${arrow}</a>`;
}
const previewLink = (id: string): string => `<a class="hub-link" href="${esc(previewHref(id))}">See the preview →</a>`;
const reviewLink = '<a class="hub-link" href="mailto:kittechsix@gmail.com?subject=Application%20review%20request">Email kittechsix@gmail.com to request an application review →</a>';
function card(p: Project): string {
  const openAction = isPreview(p.id)
    ? previewLink(p.id)
    : isOpenableProject(p) && p.url
      ? openLink(p.url, p.status === 'Available' ? 'Open' : 'Request access')
      : reviewLink;
  return `<article class="hub-card"><div class="hub-card-top"><span class="hub-kicker">${esc(p.category)}</span><span class="hub-status">${esc(p.status)}</span></div><a class="hub-card-title" href="#/projects/${esc(p.id)}">${p.icon ? `<img src="${esc(p.icon)}" alt="" width="42" height="42" loading="lazy">` : ''}<h3>${esc(p.name)}</h3><span aria-hidden="true">↗</span></a><p>${esc(p.summary)}</p><details class="hub-more"><summary>What is this? <span class="hub-more-plus" aria-hidden="true">+</span></summary><p>${esc(p.description)}</p></details><div class="hub-card-bottom"><a href="#/projects/${esc(p.id)}">View explanation <span aria-hidden="true">→</span></a>${openAction}</div></article>`;
}
function section(parent: HTMLElement, content: string, extra = ''): HTMLElement {
  const el = document.createElement('section'); el.className = 'hub ' + extra; el.innerHTML = content; parent.appendChild(el); return el;
}
function header(kicker: string, title: string, desc: string, cls = ''): string {
  return `<header class="hub-page-head${cls ? ' ' + cls : ''}"><p class="hub-kicker">${kicker}</p><h1>${title}</h1><p class="hub-intro">${desc}</p></header>`;
}
const CHOOSE_APPS = [['mymedkitt', 'myMedKitt'], ['myvertigoapp', 'my-vertigo-app']] as const;
function choosePanel(id: string): string {
  const shot = PREVIEWS[id]?.[0], name = CHOOSE_APPS.find(a => a[0] === id)?.[1];
  return shot && name ? `<figure><img src="${esc(shot.src)}" alt="${esc(shot.caption)}" width="390" height="844" decoding="async"><figcaption>${esc(shot.caption)}</figcaption></figure><a class="hub-choose-link" href="#/projects/${esc(id)}">Preview ${esc(name)}</a>` : '';
}
export function renderHub(parent: HTMLElement): void {
  document.title = 'Kittech-Six — Andy Kitlowski’s building collection';
  const el = section(parent, `
    <div class="hub-edition"><span>Andy Kitlowski, MD · Austin, Texas</span><span>A working collection / September 2026</span></div>
    <section class="hub-choose" aria-labelledby="hub-choose-title"><h2 id="hub-choose-title">Choose an app by its screens</h2><div class="hub-choose-choices" role="group" aria-label="Apps">${CHOOSE_APPS.map(([id, name], i) => `<button type="button" data-choose="${esc(id)}" aria-pressed="${i === 0}">${esc(name)}</button>`).join('')}</div><div class="hub-choose-panel" aria-live="polite">${choosePanel(CHOOSE_APPS[0][0])}</div></section>
    <header class="hub-cover"><div><p class="hub-kicker">Medicine. Teaching. Making things.</p><h1>Clinical tools and teaching materials</h1><p class="hub-intro">I build clinical apps and teach emergency medicine. You can browse the apps, lectures and workflows here.</p><a class="hub-primary" href="#/projects">Explore the collection <span aria-hidden="true">↗</span></a></div><aside class="hub-author"><img src="assets/andy-kitlowski-profile-20260909.jpg" alt="Andy Kitlowski, emergency physician and builder" width="320" height="380"><div><span class="hub-kicker">The person behind the projects</span><p>From the bedside<br>to the build.</p><a href="#/about">Meet Andy →</a></div></aside></header>
    <div class="hub-start"><a href="#/projects/category/Clinical%20tools"><span>01 / Find something useful</span><strong>Clinical tools for the bedside</strong><span aria-hidden="true">↗</span></a><a href="#/learn"><span>02 / Learn something</span><strong>Lectures & guided learning</strong><span aria-hidden="true">↗</span></a></div>
    <div class="hub-section-label"><h2>A few places to start</h2><a href="#/projects">All ${PROJECTS.length} projects →</a></div><div class="hub-grid">${['mymedkitt','myvertigoapp','acidbase','mystroke-kitt','electrokitt','echokitt'].map(id => card(PROJECTS.find(p => p.id === id)!)).join('')}</div>
    <div class="hub-process-tease"><span class="hub-kicker">The work behind the work</span><h2>A problem. A prototype.<br>A better way to do it.</h2><div><p>The apps are only part of the story. The reusable skills, teaching systems, and automation that produce them belong here too.</p><a class="hub-link" href="#/how-i-build">See how I build →</a></div></div>
    <div class="hub-section-label"><h2>Find your next useful thing</h2><span>${PROJECTS.length} projects</span></div><form class="hub-home-search"><label for="home-search">Search the collection</label><div><input id="home-search" name="q" type="search" placeholder="Try lectures, ultrasound, or a clinical topic"><button class="hub-primary" type="submit">Search →</button></div></form>
  `, 'hub-home');
  el.querySelector('.hub-cover')!.after(contactSheet());
  el.querySelector('form')!.addEventListener('submit', e => { e.preventDefault(); const q = el.querySelector<HTMLInputElement>('input')!.value.trim(); location.hash = '/projects/search/' + encodeURIComponent(q || 'all'); });
  const choose = el.querySelectorAll<HTMLButtonElement>('[data-choose]');
  choose.forEach(b => b.addEventListener('click', () => { choose.forEach(o => o.setAttribute('aria-pressed', String(o === b))); el.querySelector('.hub-choose-panel')!.innerHTML = choosePanel(b.dataset.choose!); }));
}
function compareBox(): string {
  const items = ([['mymedkitt', 'myMedKitt'], ['myvertigoapp', 'my-vertigo-app']] as const).map(([id, name]) =>
    `<article><h3>${esc(name)}</h3><p>${esc(PROJECTS.find(p => p.id === id)!.summary)}</p><p class="hub-compare-count">${PREVIEWS[id]?.length ?? 0} preview screens</p><a class="hub-compare-link" href="#/projects/${esc(id)}">Preview ${esc(name)}</a></article>`).join('');
  return `<section class="hub-compare" aria-labelledby="hub-compare-title"><h2 id="hub-compare-title">Compare the two previews</h2><div class="hub-compare-grid">${items}</div></section>`;
}
export function renderDirectory(parent: HTMLElement, category = 'All projects', initial = ''): void {
  document.title = 'Projects — Kittech-Six';
  const el = section(parent, header('The complete collection', 'Find something useful.', 'Clinical tools, everyday experiments, teaching projects, and the systems that connect them. Explore the work or preview a featured app.') + `
    ${category === 'All projects' && !initial ? compareBox() : ''}<div class="hub-controls"><label for="project-search">Search projects</label><input id="project-search" type="search" placeholder="Search by name, problem, or topic" value="${esc(initial === 'all' ? '' : initial)}"><div class="hub-filters" role="group" aria-label="Project categories">${CATEGORIES.map(c => `<button type="button" data-category="${esc(c)}" aria-pressed="${c === category}">${esc(c)}</button>`).join('')}</div><div class="hub-resultbar"><span id="result-count" role="status" aria-live="polite"></span><label class="hub-checkbox"><input type="checkbox" id="available-only"> Available to open</label></div></div><div class="hub-grid" id="project-results"></div><p class="hub-note">Clinical projects are for clinician education and decision support. Development and access labels describe availability, not clinical validation.</p><p class="hub-note hub-access-note">Clinical tools shown in this section are the featured set. Other apps and projects remain available in Browse every project as explanations only. ${reviewLink}</p>`);
  let selected = CATEGORIES.includes(category) ? category : 'All projects';
  const search = el.querySelector<HTMLInputElement>('#project-search')!;
  const available = el.querySelector<HTMLInputElement>('#available-only')!;
  const update = (): void => {
    const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const categoryItems = selected === 'Clinical tools'
      ? orderFeaturedProjects(PROJECTS.filter(p => p.category === selected && FEATURED_CLINICAL_TOOL_IDS.includes(p.id as typeof FEATURED_CLINICAL_TOOL_IDS[number])), FEATURED_CLINICAL_TOOL_IDS)
      : PROJECTS.filter(p => selected === 'All projects' || p.category === selected);
    const items = categoryItems.filter(p => (!available.checked || isOpenableProject(p)) && terms.every(t => `${p.name} ${p.summary} ${p.description} ${p.category} ${p.status}`.toLowerCase().includes(t)));
    el.querySelector('#result-count')!.textContent = `${items.length} ${items.length === 1 ? 'project' : 'projects'}`;
    el.querySelector('#project-results')!.innerHTML = items.length ? items.map(card).join('') : '<div class="hub-empty"><h2>No projects match yet.</h2><p>Try a broader term or clear the filters.</p><button type="button" class="hub-primary" data-reset>Reset search</button></div>';
    el.querySelector('[data-reset]')?.addEventListener('click', () => { search.value = ''; selected = 'All projects'; available.checked = false; sync(); search.focus(); });
  };
  const sync = (): void => { el.querySelectorAll<HTMLButtonElement>('[data-category]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.category === selected))); update(); };
  search.addEventListener('input', update); available.addEventListener('change', update);
  el.querySelectorAll<HTMLButtonElement>('[data-category]').forEach(b => b.addEventListener('click', () => { selected = b.dataset.category!; sync(); })); sync();
}
const LAUNCH_IDS = ['mymedkitt', 'myvertigoapp'];
const JOINED_HTML = '<div class="email-signup-success">You\'re on the list! ✓</div>';
const store = {
  get(area: 'local' | 'session', k: string): string | null { try { return (area === 'local' ? localStorage : sessionStorage).getItem(k); } catch { return null; } },
  set(area: 'local' | 'session', k: string, v: string): void { try { (area === 'local' ? localStorage : sessionStorage).setItem(k, v); } catch { /* storage unavailable */ } },
};
function renderLaunch(parent: HTMLElement, p: Project, shots: { src: string; caption: string }[]): void {
  const name = esc(p.name);
  const total = shots.length;
  const other = PROJECTS.find(x => x.id === LAUNCH_IDS.find(i => i !== p.id));
  const joinedKey = 'pv-joined:' + p.id;
  const joined = store.get('local', joinedKey) === '1';
  const barDismissed = store.get('session', 'pv-bar-dismissed') === '1';
  const frame = (i: number, cls: string): string => `<div class="pv-frame ${cls}"><img src="${esc(shots[i].src)}" alt="${name}: ${esc(shots[i].caption)}" width="390" height="844"${i ? ' loading="lazy"' : ' fetchpriority="high"'} decoding="async"></div>`;
  const findBox = p.id === 'myvertigoapp' ? '<section class="pv-find" aria-labelledby="pv-find-h"><h2 id="pv-find-h">Find a screen by name</h2><label for="pv-find-q">Find a screen</label><input id="pv-find-q" type="search" autocomplete="off"><p>Your search stays on this page.</p><div class="pv-find-panel" aria-live="polite"></div><div class="pv-find-choices" role="group" aria-label="Matching screens"></div></section>' : '';
  const page = section(parent, `<a class="hub-back" href="#/projects">← All projects</a>
    <nav class="pv-jump" aria-labelledby="pv-jump-h"><p class="pv-jump-h" id="pv-jump-h">Jump to a part of the preview</p><div class="pv-jump-row"><button type="button" data-jump="strip">Browse screens</button><button type="button" data-jump="about">Read about the app</button><button type="button" data-jump="signup">Join the launch list</button>${p.id === 'mymedkitt' ? '<button type="button" class="mc-jump" data-jump="changes">See what changed in the medicine</button><button type="button" class="mc-jump" data-jump="svt">Read a step of the SVT consult</button>' : ''}</div></nav>
    <div class="pv-hero"><div class="pv-hero-copy">${header(esc(p.category) + ' / ' + esc(p.status), name, esc(p.summary), 'umber-plate')}<div class="pv-banner" role="status"><span class="pv-dot" aria-hidden="true"></span><div><strong>${RELEASE_BANNER}</strong><span>${RELEASE_SUB}</span></div></div><div class="pv-notify frame-box"><h3>Tell me when it launches</h3><p>One email when ${name} is released. Nothing else.</p><div data-pv-signup></div></div></div>${frame(0, 'pv-frame-hero')}</div>
    ${p.id === 'mymedkitt' ? `<section class="pv-teach" aria-label="Project a screen for teaching"><h2>Project a screen for teaching</h2><figure><img src="${esc(shots[0].src)}" alt="${name}: ${esc(shots[0].caption)}" width="390" height="844" loading="lazy" decoding="async"><figcaption>${esc(shots[0].caption)}</figcaption></figure><div class="pv-teach-actions"><button type="button" class="pv-teach-open">Open teaching view</button><a class="pv-teach-join" href="#/projects/mymedkitt">Join the ${name} launch list</a></div></section>` : ''}
    ${findBox}
    <section class="pv-strip" aria-label="A look inside"><div class="hub-section-label pv-label"><h2>A look inside</h2><span class="pv-readout" aria-live="polite">1 of ${total}</span></div>
    <div class="pv-stage frame-box"><button type="button" class="pv-arrow pv-prev" aria-label="Previous screen" disabled><span aria-hidden="true">←</span></button>
    <div class="pv-track" role="region" aria-roledescription="carousel" aria-label="Screens from ${name}" tabindex="0">${shots.map((s, i) => `<figure class="pv-slide" data-i="${i}">${frame(i, 'pv-frame-sm')}<figcaption>${esc(s.caption)}</figcaption></figure>`).join('')}</div>
    <button type="button" class="pv-arrow pv-next" aria-label="Next screen"><span aria-hidden="true">→</span></button></div></section>
    <div class="hub-project-body"><div><h2>What it is</h2><p>${esc(p.description)}</p><div class="hub-actions">${p.detail ? openLink(p.detail, 'Overview & interactive tour') : ''}</div>${p.category === 'Clinical tools' ? '<p class="hub-note">For clinician education and decision support. Use professional judgment and consult the source material. A project listing is not a clinical validation claim.</p>' : ''}</div></div>
    ${other ? `<div class="hub-section-label"><h2>Keep exploring</h2></div><div class="hub-grid pv-explore">${card(other)}</div>` : ''}`, 'pv-launch pv-launch-' + p.id);

  const observers: IntersectionObserver[] = [];
  let bar: HTMLElement | null = null;
  let barTimer: number | undefined;
  const cleanup = (): void => { observers.forEach(o => o.disconnect()); observers.length = 0; if (barTimer) clearTimeout(barTimer); };
  window.addEventListener('hashchange', cleanup, { once: true });

  // Remove the bar without dropping keyboard focus to <body>.
  const dropBar = (b: HTMLElement): void => { if (b.contains(document.activeElement)) track.focus({ preventScroll: true }); b.remove(); if (bar === b) bar = null; };
  if (p.id === 'mymedkitt') {
    page.querySelector('.pv-hero')!.after(consultPreviewSearch());
    page.querySelector('.hub-project-body')!.after(medicineChanges());
    page.querySelector('#changes')!.after(svtStepCard());
  }
  const heroSlot = page.querySelector<HTMLElement>('[data-pv-signup]')!;
  let barSlot: HTMLElement | null = null;
  const onJoined = (): void => {
    store.set('local', joinedKey, '1');
    [heroSlot, barSlot].forEach(s => { if (s && !s.querySelector('.email-signup-success')) s.innerHTML = JOINED_HTML; });
    if (bar) { const b = bar; barTimer = window.setTimeout(() => dropBar(b), 2000); }
  };
  if (joined) heroSlot.innerHTML = JOINED_HTML; else renderEmailSignup(heroSlot, 'launch-' + p.id, onJoined);

  // jump links: focus the destination on this page, then bring it into view
  const jumpTarget = (k: string | undefined): HTMLElement | null =>
    k === 'strip' ? page.querySelector<HTMLElement>('.pv-strip')
    : k === 'about' ? page.querySelector<HTMLElement>('.hub-project-body')
    : k === 'changes' ? page.querySelector<HTMLElement>('#changes')
    : k === 'svt' ? page.querySelector<HTMLElement>('#svt-step')
    : k === 'signup' ? heroSlot.querySelector<HTMLElement>('input') ?? page.querySelector<HTMLElement>('.pv-notify')
    : null;
  const jumpTo = (t: HTMLElement): void => {
    if (!t.matches('input, button, a[href], [tabindex]')) t.setAttribute('tabindex', '-1');
    t.focus({ preventScroll: true });
    t.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  page.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach(b => b.addEventListener('click', () => {
    const t = jumpTarget(b.dataset.jump);
    if (t) jumpTo(t);
  }));
  // arriving from the Circle page link: the router scrolls to the top after rendering, so go to the section just after that
  if (takeChangesScroll()) setTimeout(() => { const t = jumpTarget('changes'); if (t?.isConnected) jumpTo(t); }, 50);
  // teaching view (mymedkitt only)
  const teach = page.querySelector<HTMLElement>('.pv-teach');
  if (teach) {
    const openBtn = teach.querySelector<HTMLButtonElement>('.pv-teach-open')!;
    teach.querySelector<HTMLAnchorElement>('.pv-teach-join')!.addEventListener('click', e => {
      e.preventDefault();
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      heroSlot.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      heroSlot.querySelector<HTMLInputElement>('.email-signup-input')?.focus({ preventScroll: true });
    });
    openBtn.addEventListener('click', () => {
      let idx = 0;
      const dlg = document.createElement('dialog');
      dlg.className = 'pv-teach-dialog';
      dlg.setAttribute('aria-label', 'Preview screens');
      const mkBtn = (label: string): HTMLButtonElement => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; return b; };
      const closeBtn = mkBtn('Close');
      const prev = mkBtn('Previous');
      const next = mkBtn('Next');
      const fig = document.createElement('figure');
      const img = document.createElement('img');
      img.width = 390; img.height = 844; img.decoding = 'async';
      const cap = document.createElement('figcaption');
      fig.append(img, cap);
      const frameEl = document.createElement('div');
      frameEl.className = 'pv-teach-frame';
      frameEl.append(fig);
      const nav = document.createElement('div');
      nav.className = 'pv-teach-nav';
      nav.append(prev, next);
      const update = (): void => {
        img.src = shots[idx].src;
        img.alt = `${p.name}: ${shots[idx].caption}`;
        cap.textContent = shots[idx].caption;
        prev.disabled = idx === 0;
        next.disabled = idx === total - 1;
      };
      const step = (d: number): void => { idx = Math.min(total - 1, Math.max(0, idx + d)); update(); };
      prev.addEventListener('click', () => step(-1));
      next.addEventListener('click', () => step(1));
      closeBtn.addEventListener('click', () => dlg.close());
      dlg.addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft' && !prev.disabled) { e.preventDefault(); step(-1); }
        else if (e.key === 'ArrowRight' && !next.disabled) { e.preventDefault(); step(1); }
      });
      dlg.addEventListener('close', () => { dlg.remove(); openBtn.focus(); });
      dlg.append(closeBtn, frameEl, nav);
      update();
      teach.append(dlg);
      dlg.showModal();
    });
  }

  // find a screen by name (nothing typed is stored or sent)
  const find = page.querySelector<HTMLElement>('.pv-find');
  if (find) {
    const q = find.querySelector<HTMLInputElement>('#pv-find-q')!;
    const panel = find.querySelector<HTMLElement>('.pv-find-panel')!;
    const choices = find.querySelector<HTMLElement>('.pv-find-choices')!;
    const show = (i: number): void => {
      panel.innerHTML = `<figure><img src="${esc(shots[i].src)}" alt="${name}: ${esc(shots[i].caption)}" width="390" height="844" decoding="async"><figcaption>${esc(shots[i].caption)}</figcaption></figure><button type="button" class="pv-find-join">Join the ${name} launch list</button>`;
      choices.querySelectorAll<HTMLButtonElement>('[data-find]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.find === String(i))));
    };
    const render = (): void => {
      const query = q.value.trim().toLowerCase();
      const hits = shots.map((s, i) => ({ s, i })).filter(({ s }) => s.caption.toLowerCase().includes(query));
      if (!hits.length) { panel.innerHTML = '<p>No matching screens.</p>'; choices.innerHTML = ''; return; }
      choices.innerHTML = hits.map(({ s, i }) => `<button type="button" data-find="${i}" aria-pressed="false">${esc(s.caption)}</button>`).join('');
      show(hits[0].i);
    };
    choices.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-find]');
      if (b) show(Number(b.dataset.find));
    });
    panel.addEventListener('click', e => {
      if (!(e.target as HTMLElement).closest('.pv-find-join')) return;
      const t = jumpTarget('signup');
      if (t) jumpTo(t);
    });
    q.addEventListener('input', render);
    render();
  }

  // strip
  const track = page.querySelector<HTMLElement>('.pv-track')!;
  const readout = page.querySelector<HTMLElement>('.pv-readout')!;
  const prev = page.querySelector<HTMLButtonElement>('.pv-prev')!;
  const next = page.querySelector<HTMLButtonElement>('.pv-next')!;
  const slides = Array.from(page.querySelectorAll<HTMLElement>('.pv-slide'));
  const viewed = new Set<number>();
  let cur = 0;
  let heroIn = true, footerIn = false;
  const refreshBar = (): void => { if (bar) bar.hidden = !(viewed.size >= 3 && !heroIn && !footerIn); };
  const go = (i: number): void => {
    const t = Math.max(0, Math.min(total - 1, i));
    slides[t].scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', inline: 'start', block: 'nearest' });
  };
  prev.addEventListener('click', () => go(cur - 1));
  next.addEventListener('click', () => go(cur + 1));
  track.addEventListener('keydown', e => {
    const k = e.key;
    if (k === 'ArrowRight') go(cur + 1); else if (k === 'ArrowLeft') go(cur - 1); else if (k === 'Home') go(0); else if (k === 'End') go(total - 1); else return;
    e.preventDefault();
  });
  const slideIO = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.intersectionRatio < 0.6) return;
      cur = Number((en.target as HTMLElement).dataset.i);
      readout.textContent = `${cur + 1} of ${total}`;
      viewed.add(cur);
      prev.disabled = cur === 0; next.disabled = cur === total - 1;
      refreshBar();
    });
  }, { root: track, threshold: [0.6] });
  slides.forEach(s => slideIO.observe(s));
  observers.push(slideIO);

  // docked bar
  if (!joined && !barDismissed) {
    bar = document.createElement('div');
    bar.className = 'pv-bar'; bar.hidden = true;
    bar.setAttribute('role', 'region'); bar.setAttribute('aria-labelledby', 'pv-bar-label-' + p.id);
    bar.innerHTML = '<span class="pv-bar-label" id="pv-bar-label-' + p.id + '">Tell me when it launches</span><div class="pv-bar-form"></div><button type="button" class="pv-bar-x" aria-label="Dismiss"><span aria-hidden="true">×</span></button>';
    page.appendChild(bar);
    barSlot = bar.querySelector<HTMLElement>('.pv-bar-form')!;
    renderEmailSignup(barSlot, 'launch-' + p.id, onJoined);
    barSlot.querySelector('.email-signup')?.removeAttribute('id'); // the hero form already carries this id
    const b = bar;
    bar.querySelector('.pv-bar-x')!.addEventListener('click', () => { store.set('session', 'pv-bar-dismissed', '1'); dropBar(b); });
    const heroIO = new IntersectionObserver(es => { heroIn = es[es.length - 1].isIntersecting; refreshBar(); });
    heroIO.observe(page.querySelector('.pv-notify')!); observers.push(heroIO);
    // The router renders the footer right after this page, so look it up once that has run.
    queueMicrotask(() => {
      const footer = page.isConnected ? parent.querySelector('footer.footer') : null;
      if (footer) { const fIO = new IntersectionObserver(es => { footerIn = es[es.length - 1].isIntersecting; refreshBar(); }); fIO.observe(footer); observers.push(fIO); }
    });
  }
}
export function renderProject(parent: HTMLElement, id: string): void {
  const p = PROJECTS.find(x => x.id === id);
  if (!p) { section(parent, header('Project not found', 'Let’s get you back to the collection.', 'That link may have changed.') + '<a class="hub-primary" href="#/projects">Explore projects →</a>'); return; }
  document.title = `${p.name} — Kittech-Six`;
  const peers = PROJECTS.filter(x => x.category === p.category && x.id !== p.id).slice(0,3);
  const preview = isPreview(p.id);
  const shots = PREVIEWS[p.id] ?? [];
  if (preview && shots.length && LAUNCH_IDS.includes(p.id)) { renderLaunch(parent, p, shots); return; }
  const previewBlock = preview ? `<div class="pv-banner" role="status"><span class="pv-dot" aria-hidden="true"></span><div><strong>${RELEASE_BANNER}</strong><span>${RELEASE_SUB}</span></div></div>` + (shots.length ? `<div class="hub-section-label pv-label"><h2>A look inside</h2><span>${shots.length} screens · swipe</span></div><div class="pv-gallery" role="region" aria-label="Screens from ${esc(p.name)}" tabindex="0">${shots.map(s => `<figure class="pv-shot"><img src="${esc(s.src)}" alt="${esc(p.name)}: ${esc(s.caption)}" width="390" height="844" loading="lazy" decoding="async"><figcaption>${esc(s.caption)}</figcaption></figure>`).join('')}</div>` : '') : '';
  const projectAction = preview ? `<div class="pv-notify"><h3>Tell me when it launches</h3><p>One email when ${esc(p.name)} is released. Nothing else.</p><div data-pv-signup></div></div>` : isOpenableProject(p) && p.url ? openLink(p.url, p.status === 'Available' ? 'Open '+p.name : 'Request access') : `<p class="hub-note">This project is shown as an explanation only. ${reviewLink}</p>`;
  const page = section(parent, `<a class="hub-back" href="#/projects">← All projects</a>` + header(esc(p.category) + ' / ' + esc(p.status), esc(p.name), esc(p.summary)) + previewBlock + `<div class="hub-project-body"><div><h2>What it is</h2><p>${esc(p.description)}</p><div class="hub-actions">${projectAction}${p.detail ? openLink(p.detail, 'Overview & interactive tour') : ''}</div>${p.category === 'Clinical tools' ? '<p class="hub-note">For clinician education and decision support. Use professional judgment and consult the source material. A project listing is not a clinical validation claim.</p>' : ''}</div><aside><span class="hub-kicker">In the collection</span><dl><dt>Area</dt><dd>${esc(p.category)}</dd><dt>Availability</dt><dd>${esc(p.status)}</dd><dt>Catalog reviewed</dt><dd>October 26, 2026</dd></dl></aside></div><div class="hub-section-label"><h2>Keep exploring</h2></div><div class="hub-grid">${peers.map(card).join('')}</div>`);
  const signup = page.querySelector<HTMLElement>('[data-pv-signup]');
  if (signup) renderEmailSignup(signup, 'launch-' + p.id);
}
export function renderLearning(parent: HTMLElement): void {
  document.title = 'Lectures & Learning — Kittech-Six';
  const learning = orderFeaturedProjects(PROJECTS.filter(p => p.category === 'Lectures & learning'), FEATURED_LEARNING_IDS);
  const teachNames: Record<string, string> = { mymedkitt: 'myMedKitt', myvertigoapp: 'my-vertigo-app' };
  const teachOpts: { id: string; name: string; i: number; label: string }[] = [];
  for (const id of ['mymedkitt', 'myvertigoapp']) {
    (PREVIEWS[id] ?? []).forEach((_, i) => teachOpts.push({ id, name: teachNames[id], i, label: `${teachNames[id]} · Screen ${i + 1}` }));
  }
  const first = teachOpts[0];
  const firstShot = first ? PREVIEWS[first.id][first.i] : undefined;
  const teachBlock = first && firstShot ? `<section class="hub-teach" aria-labelledby="hub-teach-title"><h2 id="hub-teach-title">Prepare a teaching session</h2><label class="hub-teach-label" for="hub-teach-screen">Screen for discussion</label><select id="hub-teach-screen">${teachOpts.map(o => `<option value="${esc(o.id)}:${o.i}">${esc(o.label)}</option>`).join('')}</select><figure class="hub-teach-shot"><img src="${esc(firstShot.src)}" alt="${esc(first.label)}" width="390" height="844" decoding="async"><figcaption id="hub-teach-caption" hidden>${esc(firstShot.caption)}</figcaption></figure><div class="hub-teach-actions"><button type="button" class="hub-teach-reveal" aria-expanded="false" aria-controls="hub-teach-caption">Reveal caption</button><a class="hub-teach-link" href="${esc(previewHref(first.id))}">Preview ${esc(first.name)}</a></div></section>` : '';
  const page = section(parent, header('The teaching collection', 'Lectures and guided practice', 'Case-based lectures, procedural learning, and courses for people who want to build with AI.') + teachBlock + `<div class="hub-section-label"><h2>Lectures & learning tools</h2><span>Featured teaching first, then the rest of the collection</span></div><div class="hub-grid">${learning.map(card).join('')}</div><p class="hub-note hub-access-note">The featured lectures and courses above can be opened. Other teaching projects are available here as explanations only. ${reviewLink}</p>`);
  const sel = page.querySelector<HTMLSelectElement>('#hub-teach-screen');
  const img = page.querySelector<HTMLImageElement>('.hub-teach-shot img');
  const cap = page.querySelector<HTMLElement>('#hub-teach-caption');
  const btn = page.querySelector<HTMLButtonElement>('.hub-teach-reveal');
  const link = page.querySelector<HTMLAnchorElement>('.hub-teach-link');
  if (sel && img && cap && btn && link) {
    const setCaption = (show: boolean): void => {
      cap.hidden = !show;
      btn.textContent = show ? 'Hide caption' : 'Reveal caption';
      btn.setAttribute('aria-expanded', String(show));
    };
    sel.addEventListener('change', () => {
      const [id, idx] = sel.value.split(':');
      const shot = (PREVIEWS[id] ?? [])[Number(idx)];
      if (!shot) return;
      img.src = shot.src;
      img.alt = sel.options[sel.selectedIndex].textContent ?? '';
      cap.textContent = shot.caption;
      link.href = previewHref(id);
      link.textContent = `Preview ${teachNames[id] ?? id}`;
      setCaption(false);
    });
    btn.addEventListener('click', () => setCaption(!!cap.hidden));
  }
}
export function renderProcess(parent: HTMLElement): void {
  document.title = 'How I Build — Kittech-Six';
  const steps = [
    ['Notice the friction', 'Start with a problem worth removing.', 'A recurring bedside decision, a lecture trapped in slides, or a task that keeps being done by hand. Define the person, the problem, and what a useful result looks like.'],
    ['Make the plan portable', 'Write down the intent.', 'A short brief captures the scope, decisions, constraints, and verification plan. Shared project context makes the handoff between tools deliberate.'],
    ['Build the smallest useful version', 'Give the idea a working shape.', 'Use AI coding tools to turn the brief into a prototype. Reuse the design system, keep content structured, and make the main user journey work first.'],
    ['Check the work', 'Evidence before confidence.', 'Inspect sources, test behavior, review the interface, and check the result against the brief. Clinical material needs professional review and traceable evidence.'],
    ['Make it repeatable', 'Keep the method, not just the result.', 'Capture reusable prompts, skills, and project notes. Automate recurring steps only when inputs, permissions, failure handling, and outputs are clear.'],
    ['Share what helps', 'Put useful work within reach.', 'Publish suitable apps, lectures, and explainers. Bring their entry points back into this collection so a new project is easier to find.'],
  ];
  section(parent, header('Inside the workshop', 'How I build a clinical tool', 'A physician’s approach to building: start with a real problem, make the reasoning visible, check the result, and keep improving the process.') + `<ol class="hub-steps">${steps.map((s,i) => `<li><span class="hub-step-number">0${i+1}</span><div><p class="hub-kicker">${s[0]}</p><h2>${s[1]}</h2><p>${s[2]}</p></div></li>`).join('')}</ol>`);
}
export function renderProfile(parent: HTMLElement): void {
  document.title = 'Andy Kitlowski — Physician, Educator & Builder';
  section(parent, header('The person behind Kittech-Six', 'Andy Kitlowski, MD', 'I’m an emergency physician in Austin. I teach emergency medicine and build tools I use on shift.') + `<div class="hub-profile"><img src="assets/andy-kitlowski-profile-20260909.jpg" alt="Andy Kitlowski" width="320" height="380"><div><p class="hub-kicker">My work</p><h2>Teaching emergency medicine</h2><p>More than 15 years of emergency medicine teaching and simulation shaped the way I work: make the important decision clear, show the reasoning, and give people a chance to practice.</p><p>AI expanded what I could build. Clinical apps sit alongside lecture decks, learning platforms, mobile experiments, and the automation that ties the work together.</p><p>This collection is my working portfolio. Some projects are ready to use. Others are prototypes, internal systems, or ideas still taking shape. Each has a place here.</p></div></div><div class="hub-section-label"><h2>Experience, shown through the work</h2></div><div class="hub-grid"><article class="hub-card"><p class="hub-kicker">Clinical product design</p><h3>Reasoning made usable</h3><p>Clinical workflows, mobile interfaces, and source-aware decision support.</p><a class="hub-link" href="#/projects/category/Clinical%20tools">Explore clinical projects →</a></article><article class="hub-card"><p class="hub-kicker">Education & simulation</p><h3>Learning beyond the slide</h3><p>Case-based teaching, interactive lectures, and curricula with practice and sign-offs.</p><a class="hub-link" href="#/learn">Explore the teaching →</a></article><article class="hub-card"><p class="hub-kicker">AI-assisted development</p><h3>A repeatable way to build</h3><p>Structured briefs, reusable skills, project memory, and automation with verification.</p><a class="hub-link" href="#/how-i-build">Explore the process →</a></article></div>`);
}
