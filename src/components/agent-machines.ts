// The four agents on the home page: one rendered machine each, with one moving part (a 12-frame strip laid
// over the still). Each is revealed as it scrolls into view and only moves while on screen.
import { make } from './agent-text.js';

/** Where each moving strip sits over its still, as fractions of the picture (from the render). */
const MACHINES = [
  { file: 'reader', x: 0, y: 0, w: 1, h: 0.925 },
  { file: 'comparator', x: 0, y: 0.008333333333333304, w: 1, h: 0.725 },
  { file: 'stylus', x: 0.2125, y: 0, w: 0.7875, h: 1 },
  { file: 'cardfile', x: 0.19166666666666668, y: 0.29374999999999996, w: 0.6083333333333333, h: 0.575 },
] as const;

const FRAMES = 12, STEP = 100, HOLD = 7;                 // out, rest, back, rest
const CYCLE = 2 * (FRAMES - 1) + 2 * HOLD;

/** Which frame of the strip is showing `ms` into the loop. */
export function frameAt(ms: number): number {
  const k = Math.floor(ms / STEP) % CYCLE;
  const f = k < FRAMES ? k : k < FRAMES + HOLD ? FRAMES - 1 : k < 2 * FRAMES + HOLD - 1 ? 2 * FRAMES - 2 + HOLD - k : 0;
  return Math.max(0, Math.min(FRAMES - 1, f));
}

export function mountMachines(root: ParentNode): () => void {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const items = Array.from(root.querySelectorAll<HTMLElement>('.kx-machine')).map((el, i) => {
    const spec = MACHINES[i];
    const move = make('div', 'kx-machine-move');
    move.setAttribute('aria-hidden', 'true');
    Object.assign(move.style, { left: `${spec.x * 100}%`, top: `${spec.y * 100}%`, width: `${spec.w * 100}%`, height: `${spec.h * 100}%` });
    el.append(move);
    return { el, card: el.parentElement ?? el, move, spec, offset: i * 700, visible: false, ready: false, asked: false };
  });

  let raf = 0, start = 0;
  const playing = () => !still.matches && !document.hidden && items.some((it) => it.visible && it.ready);
  const tick = (now: number) => {
    start ||= now;
    for (const it of items) {
      if (!it.visible || !it.ready) continue;
      const f = frameAt(now - start + it.offset);
      it.move.style.backgroundPosition = `${(f % 4) * 100 / 3}% ${Math.floor(f / 4) * 50}%`;
      it.move.style.visibility = 'visible';
    }
    raf = requestAnimationFrame(tick);
  };
  const sync = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    if (still.matches) items.forEach((it) => { it.move.style.visibility = 'hidden'; });
    else if (playing()) raf = requestAnimationFrame(tick);
  };
  const load = (it: (typeof items)[number]) => {
    if (it.asked || still.matches) return;
    it.asked = true;
    const strip = new Image();
    strip.onload = () => { it.move.style.backgroundImage = `url("${strip.src}")`; it.ready = true; sync(); };
    strip.src = `assets/agents/machines/${it.spec.file}-loop.webp`;
  };

  let observer: IntersectionObserver | null = null;
  if ('IntersectionObserver' in window) {
    // Armed only when the observer can reveal them, so a picture is never left hidden.
    if (!still.matches) items.forEach((it) => it.el.classList.add('kx-armed'));
    observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const it = items.find((x) => x.card === e.target);
        if (!it) continue;
        it.visible = e.isIntersecting;
        if (e.isIntersecting) { it.el.classList.add('kx-revealed'); load(it); }
      }
      sync();
    }, { threshold: 0.15 });
    // The article is watched, not the picture: a fully clipped picture never counts as on screen.
    items.forEach((it) => observer?.observe(it.card));
  }
  const motion = () => {
    if (still.matches) items.forEach((it) => it.el.classList.remove('kx-armed'));
    else items.filter((it) => it.visible).forEach(load);
    sync();
  };
  document.addEventListener('visibilitychange', sync);
  still.addEventListener('change', motion);

  return () => {
    cancelAnimationFrame(raf);
    observer?.disconnect();
    document.removeEventListener('visibilitychange', sync);
    still.removeEventListener('change', motion);
  };
}
