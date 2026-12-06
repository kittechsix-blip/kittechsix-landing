// The Circle — coming-soon page for the forum (#/circle). Read-only copy plus the existing Educator Circle signup.

import { renderEmailSignup } from './email-signup.js';

const ROOMS: ReadonlyArray<readonly [string, string, boolean]> = [
  ['Cases and Medicine', 'Talk through cases and the medicine behind them, colleague to colleague.', false],
  ['Using the Apps', 'How you use the apps at work, and where they get in your way.', false],
  ['Ideas', 'What the apps should do next. Every idea shows where it stands.', false],
  ['Content Requests', 'Ask for a consult, a calculator or a topic to be added.', false],
  ['Living with Vertigo', 'A separate room for people who live with vertigo, kept apart from the clinician rooms.', true],
];
const STAGES: ReadonlyArray<readonly [string, string]> = [
  ['Open', 'The request is ready for discussion.'],
  ['Planned', 'The request has a place in the queue.'],
  ['Building', 'Work on the calculator has started.'],
  ['Shipped', 'The calculator is available in the app.'],
];
const RULES: readonly string[] = [
  'No patient-identifying information, ever.',
  'Discussion among members is not medical advice or care.',
  'Your first post is reviewed before it appears.',
  'Be the colleague you are at the bedside.',
];

export function renderCircle(parent: HTMLElement): void {
  document.title = 'The Circle — Kittech-Six';
  const el = document.createElement('section');
  el.className = 'hub circle';
  el.setAttribute('data-circle', '');
  el.innerHTML = `
    <header class="hub-page-head"><p class="hub-kicker">The Circle</p><h1>A place to talk shop. Opening soon.</h1><p class="hub-intro">The Circle is a forum for people who use myMedKitt and my-vertigo-app. Talk about cases and medicine, how you use the apps, ideas, and the content you want added.</p></header>
    <p class="circle-stage"><span class="circle-chip circle-chip-soon">Not open yet</span><span>Opening in stages: first me, then invited people, then everyone.</span></p>
    <section class="circle-finder" aria-labelledby="circle-finder-h">
      <h2 id="circle-finder-h">Choose a Circle room</h2>
      <div class="circle-finder-choices" role="group" aria-label="Rooms">
        ${ROOMS.map(([n], i) => `<button type="button" class="circle-finder-choice" data-room="${i}" aria-pressed="${i === 0}">${n}</button>`).join('')}
      </div>
      <div class="circle-finder-panel" aria-live="polite">
        <h3 data-finder-name>${ROOMS[0]![0]}</h3>
        <p data-finder-desc>${ROOMS[0]![1]}</p>
        <button type="button" class="circle-finder-join" data-finder-join>Join the Circle invitation list</button>
      </div>
    </section>
    <button type="button" class="hub-primary circle-cta" data-circle-scroll>Be invited first</button>

    <section class="circle-band" aria-labelledby="circle-rooms-h">
      <h2 id="circle-rooms-h">Five rooms</h2>
      <ul class="circle-doors">
        ${ROOMS.map(([n, l, p], i) => `<li class="circle-door${p ? ' circle-door-pt' : ''}"><span class="circle-num" aria-hidden="true">0${i + 1}</span><h3>${n}</h3><p>${l}</p>${p ? '<span class="circle-chip">For patients</span>' : ''}</li>`).join('')}
      </ul>
      <p class="circle-tags"><span>Every thread is tagged with one of two apps:</span><span class="circle-tag">myMedKitt</span><span class="circle-tag">my-vertigo-app</span></p>
    </section>

    <section class="circle-band" aria-labelledby="circle-request-h">
      <h2 id="circle-request-h">Request clinical content</h2>
      <p>Examples from myMedKitt include Eclampsia, Burns Management and Tracheostomy Emergencies.</p>
      <form data-request-preview><label for="circle-request-topic">Content request</label>
        <textarea id="circle-request-topic" maxlength="300" required aria-describedby="circle-request-hint"></textarea>
        <p id="circle-request-hint">Use a topic or tool name. Leave out patient details. Your sample request stays on this page.</p>
        <button type="submit">Preview request</button><output aria-live="polite"></output>
      </form>
    </section>
    <section class="circle-band" aria-labelledby="circle-life-h">
      <h2 id="circle-life-h">Follow a content request</h2>
      <p class="circle-sub">Tap a stop, or drag along the track, to follow one idea from first post to shipped.</p>
      <div class="circle-life" data-stage="0">
        <article class="circle-card">
          <div class="circle-card-top"><span class="circle-chip">Sample request</span></div>
          <h3>Ventilator settings calculator</h3>
          <div class="circle-ballot"><button type="button" data-request-vote aria-pressed="false">Vote for this request</button>
            <small>Votes in this preview stay on this page.</small><output aria-live="polite"></output></div>
          <div class="circle-meter" aria-hidden="true"><i></i></div>
          <p class="circle-chiprow" aria-live="polite"><span class="circle-chip circle-chip-stage" data-circle-chip>${STAGES[0][0]}</span><span data-circle-note>${STAGES[0][1]}</span></p>
        </article>
        <div class="circle-track" role="group" aria-label="Idea status, four stops">
          <div class="circle-rail" aria-hidden="true"><i></i></div>
          ${STAGES.map(([s], i) => `<button type="button" class="circle-stop" data-i="${i}" aria-pressed="${i === 0}"><span class="circle-dot" aria-hidden="true"></span><span class="circle-stoplabel">${s}</span></button>`).join('')}
        </div>
      </div>
    </section>

    <section class="circle-band" aria-labelledby="circle-rules-h">
      <h2 id="circle-rules-h">House rules</h2>
      <ol class="circle-rules">${RULES.map(r => `<li>${r}</li>`).join('')}</ol>
    </section>

    <section class="circle-band" aria-labelledby="circle-who-h">
      <h2 id="circle-who-h">Who can do what</h2>
      <dl class="circle-who">
        <div><dt>Read</dt><dd>Anyone can read.</dd></div>
        <div><dt>Post</dt><dd>Posting needs a free account, made with an e-mail link.</dd></div>
        <div><dt>Name</dt><dd>You choose a display name and an optional role label.</dd></div>
      </dl>
    </section>

    <section class="circle-band circle-invite" id="circle-invite" aria-labelledby="circle-invite-h">
      <h3 id="circle-invite-h">Be invited first</h3>
      <p>The Educator Circle list hears first. For residents, attendings and educators who teach with technology. One email when something ships, early access, and first say on what gets built next. Nothing else.</p>
      <div class="circle-slot" data-circle-slot></div>
    </section>
  `;
  parent.appendChild(el);

  const form = el.querySelector<HTMLFormElement>('[data-request-preview]')!;
  form.onsubmit = event => {
    event.preventDefault();
    const field = form.querySelector('textarea')!;
    form.querySelector('output')!.textContent = field.value.trim() ? 'Sample request: ' + field.value.trim() : '';
    if (!field.value.trim()) field.focus();
  };
  const vote = el.querySelector<HTMLButtonElement>('[data-request-vote]')!;
  vote.onclick = () => {
    const voted = vote.getAttribute('aria-pressed') !== 'true';
    vote.setAttribute('aria-pressed', String(voted));
    vote.textContent = voted ? 'Undo vote' : 'Vote for this request';
    vote.parentElement!.querySelector('output')!.textContent = voted ? 'Your sample vote is counted.' : 'Your sample vote was removed.';
  };

  const invite = el.querySelector<HTMLElement>('#circle-invite')!;
  const slot = el.querySelector<HTMLElement>('[data-circle-slot]')!;
  renderEmailSignup(slot, 'educator-circle');

  const goInvite = (): void => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    invite.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    slot.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
  };
  el.querySelector<HTMLButtonElement>('[data-circle-scroll]')!.addEventListener('click', goInvite);
  el.querySelector<HTMLButtonElement>('[data-finder-join]')!.addEventListener('click', goInvite);

  const choices = Array.from(el.querySelectorAll<HTMLButtonElement>('.circle-finder-choice'));
  const fName = el.querySelector<HTMLElement>('[data-finder-name]')!;
  const fDesc = el.querySelector<HTMLElement>('[data-finder-desc]')!;
  choices.forEach((b, i) => b.addEventListener('click', () => {
    choices.forEach(c => c.setAttribute('aria-pressed', String(c === b)));
    fName.textContent = ROOMS[i]![0];
    fDesc.textContent = ROOMS[i]![1];
  }));

  const life = el.querySelector<HTMLElement>('.circle-life')!;
  const track = life.querySelector<HTMLElement>('.circle-track')!;
  const stops = Array.from(life.querySelectorAll<HTMLButtonElement>('.circle-stop'));
  const chip = life.querySelector<HTMLElement>('[data-circle-chip]')!;
  const note = life.querySelector<HTMLElement>('[data-circle-note]')!;
  const last = STAGES.length - 1;
  const setStage = (n: number): number => {
    const i = Math.max(0, Math.min(last, n));
    life.dataset['stage'] = String(i);
    stops.forEach((b, k) => { b.setAttribute('aria-pressed', String(k === i)); b.classList.toggle('on', k < i); });
    chip.textContent = STAGES[i]![0];
    note.textContent = STAGES[i]![1];
    return i;
  };
  const nearest = (x: number): number => {
    let best = 0, bestD = Infinity;
    stops.forEach((s, k) => { const r = s.getBoundingClientRect(); const d = Math.abs(r.left + r.width / 2 - x); if (d < bestD) { bestD = d; best = k; } });
    return best;
  };
  stops.forEach((b, k) => b.addEventListener('click', () => setStage(k)));
  let dragging = false;
  // Pointer capture retargets the click to the track, so the stop is chosen here by position.
  track.addEventListener('pointerdown', e => { if (e.button !== 0) return; dragging = true; setStage(nearest(e.clientX)); try { track.setPointerCapture(e.pointerId); } catch { /* capture unavailable */ } });
  track.addEventListener('pointermove', e => { if (dragging) setStage(nearest(e.clientX)); });
  const stop = (e: PointerEvent): void => { dragging = false; try { track.releasePointerCapture(e.pointerId); } catch { /* not captured */ } };
  track.addEventListener('pointerup', stop);
  track.addEventListener('pointercancel', stop);
  track.addEventListener('keydown', e => {
    const cur = Number(life.dataset['stage'] ?? 0);
    let next = cur;
    if (e.key === 'ArrowRight') next = cur + 1;
    else if (e.key === 'ArrowLeft') next = cur - 1;
    else return;
    e.preventDefault();
    stops[setStage(next)]!.focus();
  });
}
