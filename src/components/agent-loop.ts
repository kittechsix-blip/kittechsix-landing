// "Watch them work": four recorded corrections, one after another, forever. One clock (requestAnimationFrame,
// no timers) that runs only while the player is on screen, the tab is visible, nobody has pressed Pause and
// the visitor has not asked for reduced motion.
import { REPLAYS, STEP_NAMES, readingMs } from '../data/agent-replays.js';
import { SCENES } from './agent-scenes.js';
import { make } from './agent-text.js';

export function mountAgentLoop(host: HTMLElement): () => void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const button = (cls: string, text: string): HTMLButtonElement => {
    const b = make('button', cls, text);
    b.type = 'button';
    return b;
  };

  const root = make('div', 'kx-loop');
  const heading = make('h3', undefined, 'Watch them work');
  const lede = make('p', 'kx-loop-lede', 'Four recorded corrections from myMedKitt. Each takes about 15 seconds. Pause to read the full lines.');

  const tabs = make('div', 'kx-loop-tabs');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Choose a correction');

  const caption = make('div', 'kx-loop-cap');
  const who = make('p', 'kx-loop-who');
  const say = make('p', 'kx-loop-say');
  const meter = make('div', 'kx-loop-meter');
  meter.setAttribute('aria-hidden', 'true');
  const fills = STEP_NAMES.map(() => { const seg = make('i'); const fill = make('b'); seg.append(fill); meter.append(seg); return fill; });
  caption.append(who, say, meter);

  const controls = make('div', 'kx-loop-controls');
  const back = button('kx-ctl', 'Previous step');
  const pause = button('kx-ctl kx-ctl-main', 'Pause');
  const forward = button('kx-ctl', 'Next step');
  controls.append(back, pause, forward);

  const stage = make('div', 'kx-loop-stage');
  const scenes = SCENES.map((build, i) => build(REPLAYS[i]));
  stage.append(...scenes.map((s) => s.el));

  const note = make('p', 'kx-loop-note', 'These are replays of recorded corrections, not a live view. A change goes in overnight, and I review the next day what was done.');

  const times = REPLAYS.map((r) => r.captions.map(readingMs));
  const stepMs = (i = step): number => times[scene][i];
  const lastStep = STEP_NAMES.length - 1;

  let scene = 0, step = 0, elapsed = 0, held = false, visible = false, raf = 0, last = 0;
  const running = () => visible && !held && !reduced.matches && !document.hidden;

  const tabButtons = REPLAYS.map((r, i) => {
    const b = button('kx-tab', '');
    b.append(make('span', undefined, String(i + 1)), make('strong', undefined, r.tab));
    b.addEventListener('click', () => go(i, 0));
    tabs.append(b);
    return b;
  });

  /** Draw the current step from its start; a step that is not playing is drawn finished. */
  function render(): void {
    const current = scenes[scene];
    root.dataset.scene = String(scene);
    root.dataset.step = String(step);
    tabButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === scene)));
    scenes.forEach((s, i) => {
      s.el.classList.toggle('on', i === scene);
      s.el.setAttribute('aria-hidden', String(i !== scene));
    });
    current.el.dataset.step = String(step);
    current.el.querySelectorAll<HTMLElement>('[data-from]').forEach((e) => e.classList.toggle('kx-off', step < Number(e.dataset.from)));
    current.el.querySelectorAll<HTMLElement>('[data-only]').forEach((e) => e.classList.toggle('kx-off', !e.dataset.only?.split(' ').includes(String(step))));
    const name = STEP_NAMES[step];
    who.textContent = `Step ${step + 1} of ${STEP_NAMES.length} · ${name}`;
    say.textContent = REPLAYS[scene].captions[step];
    if (visible) { current.load?.(); scenes[(scene + 1) % scenes.length].load?.(); }
    current.show(step);
    current.progress(running() ? elapsed : stepMs(), step);
    paint();
    pause.hidden = reduced.matches;
    pause.textContent = held ? 'Play' : 'Pause';
    say.setAttribute('aria-live', running() ? 'off' : 'polite');
  }
  function paint(): void {
    fills.forEach((f, i) => {
      const done = i < step ? 1 : i > step ? 0 : running() || held ? elapsed / stepMs(i) : 1;
      f.style.transform = `scaleX(${Math.min(1, done)})`;
    });
  }
  function tick(now: number): void {
    elapsed += last ? Math.min(100, now - last) : 0;
    last = now;
    if (elapsed >= stepMs()) {
      elapsed = 0;
      step = (step + 1) % STEP_NAMES.length;
      if (step === 0) scene = (scene + 1) % scenes.length;
      render();
    } else {
      scenes[scene].progress(elapsed, step);
      paint();
    }
    raf = requestAnimationFrame(tick);
  }
  function sync(): void {
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    root.dataset.running = String(running());
    if (running()) raf = requestAnimationFrame(tick);
  }
  function go(toScene: number, toStep: number): void {
    scene = (toScene + scenes.length) % scenes.length;
    step = toStep;
    elapsed = 0;
    last = 0;
    render();
  }

  back.addEventListener('click', () => (step > 0 ? go(scene, step - 1) : go(scene - 1, lastStep)));
  forward.addEventListener('click', () => (step < lastStep ? go(scene, step + 1) : go(scene + 1, 0)));
  pause.addEventListener('click', () => { held = !held; sync(); render(); });

  root.append(heading, lede, tabs, caption, controls, stage, note);
  host.replaceChildren(root);

  const relayout = () => scenes.forEach((s) => s.layout?.());
  let observer: IntersectionObserver | null = null;
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
      render();
    }, { rootMargin: '-12% 0px -12% 0px' });
    observer.observe(stage);
  }
  const resize = 'ResizeObserver' in window ? new ResizeObserver(relayout) : null;
  resize?.observe(stage);
  const visibility = () => { sync(); if (!document.hidden) render(); };
  const motion = () => { elapsed = 0; sync(); render(); };
  document.addEventListener('visibilitychange', visibility);
  reduced.addEventListener('change', motion);
  render();
  void document.fonts?.ready.then(relayout);

  return () => {
    cancelAnimationFrame(raf);
    raf = 0;
    visible = false;
    observer?.disconnect();
    resize?.disconnect();
    document.removeEventListener('visibilitychange', visibility);
    reduced.removeEventListener('change', motion);
  };
}
