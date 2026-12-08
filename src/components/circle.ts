// The Circle — coming-soon page for the forum (#/circle). Read-only copy plus the existing Educator Circle signup.

import { renderEmailSignup } from './email-signup.js';
import { circleConfigured, roleText, ROLE_LABELS } from '../utils/circle-config.js';
import { getSession, signOut, onCircleAuthChange } from '../utils/circle-auth.js';
import { requestChangesScroll } from './medicine-changes.js';
import { circleMe, updateProfile, isModerator } from '../utils/circle-api.js';
import { HOUSE_RULES, ROOMS } from '../utils/circle-copy.js';
import { mountForumHome, refreshOpenLine } from './circle-forum-home.js';

const STAGES: ReadonlyArray<readonly [string, string]> = [
  ['Open', 'The request is ready for discussion.'],
  ['Planned', 'The request has a place in the queue.'],
  ['Building', 'Work on the calculator has started.'],
  ['Shipped', 'The calculator is available in the app.'],
];
const RULES = HOUSE_RULES;

export function renderCircle(parent: HTMLElement): void {
  document.title = 'The Circle — Kittech-Six';
  const el = document.createElement('section');
  el.className = 'hub circle';
  el.setAttribute('data-circle', '');
  el.innerHTML = `
    <header class="hub-page-head"><p class="hub-kicker">The Circle</p><h1>A place to talk shop. Opening soon.</h1><p class="hub-intro">The Circle is a forum for clinicians who use myMedKitt and my-vertigo-app. Talk about cases and medicine, how you use the apps, ideas, and the content you want added.</p></header>
    <div class="circle-entry" data-circle-entry></div>
    <section class="circle-finder" aria-labelledby="circle-finder-h">
      <h2 id="circle-finder-h">Choose a Circle room</h2>
      <div class="circle-finder-choices" role="group" aria-label="Rooms">
        ${ROOMS.map(([n], i) => `<button type="button" class="circle-finder-choice" data-room="${i}" aria-pressed="${i === 0}">${n}</button>`).join('')}
      </div>
      <div class="circle-finder-panel" aria-live="polite">
        <h3 data-finder-name>${ROOMS[0]![0]}</h3>
        <p data-finder-desc>${ROOMS[0]![1]}</p>
        <a class="circle-finder-join" href="#/circle/request">Ask to join the Circle</a>
      </div>
    </section>
    <a class="hub-primary circle-cta" href="#/circle/request">Ask to join</a>
    <p class="mc-link" data-mc-link><a href="#/projects/mymedkitt">See what changed in myMedKitt's medicine</a></p>

    <section class="circle-band" aria-labelledby="circle-rooms-h">
      <h2 id="circle-rooms-h">Five rooms</h2>
      <ul class="circle-doors">
        ${ROOMS.map(([n, l], i) => `<li class="circle-door"><span class="circle-num" aria-hidden="true">0${i + 1}</span><h3>${n}</h3><p>${l}</p></li>`).join('')}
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
        <div><dt>Post</dt><dd>Posting is for approved members, who sign in with an emailed code.</dd></div>
        <div><dt>Name</dt><dd>You choose a display name and an optional role label.</dd></div>
      </dl>
    </section>

    <section class="circle-band circle-invite" id="circle-invite" aria-labelledby="circle-invite-h">
      <h3 id="circle-invite-h">Ask to join</h3>
      <p>The Circle is for anyone who works in healthcare or health tech. Tell us a little about yourself and your request is reviewed within a few days.</p>
      <div class="circle-slot" data-circle-slot></div>
    </section>
  `;
  parent.appendChild(el);
  el.querySelector('[data-mc-link] a')!.addEventListener('click', requestChangesScroll);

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

  renderEmailSignup(el.querySelector<HTMLElement>('[data-circle-slot]')!, 'educator-circle');
  mountEntry(el.querySelector<HTMLElement>('[data-circle-entry]')!);
  // An admitted caller (moderator, tester, or everyone once the gate opens) gets the forum on this page; for anyone else this does nothing.
  void mountForumHome(el).catch(() => { /* closed page stays as it is */ });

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


// Entry points and signed-in state. Member data comes from the server; user text is set with textContent.
function mountEntry(box: HTMLElement): void {
  const render = async (): Promise<void> => {
    box.textContent = '';
    if (!circleConfigured()) {
      const p = document.createElement('p'); p.className = 'circle-stage';
      p.textContent = 'Requests open soon.';
      box.appendChild(p);
      return;
    }
    const session = await getSession();
    const me = session ? await circleMe() : null;
    if (!box.isConnected) return;
    box.textContent = '';
    if (!me) {
      box.innerHTML = '<p class="circle-stage"><a class="hub-primary circle-cta" href="#/circle/request">Ask to join</a> <a class="circle-link" href="#/circle/sign-in">Sign in</a></p>';
      return;
    }
    const wrap = document.createElement('div'); wrap.className = 'circle-member';
    const h = document.createElement('p'); h.className = 'circle-stage'; h.textContent = "You're in. Discussion opens shortly.";
    const who = document.createElement('p'); who.textContent = `${me.display_name}, ${roleText(me.role_label)}`;
    const form = document.createElement('form'); form.className = 'circle-form'; form.noValidate = true;
    form.innerHTML = '<label for="cm-name">Display name</label><input id="cm-name" type="text" required maxlength="60"><label for="cm-role">Role</label><select id="cm-role"></select><button type="submit" class="circle-btn">Save profile</button><p class="circle-status" role="status" aria-live="polite"></p>';
    const name = form.querySelector<HTMLInputElement>('#cm-name')!; name.value = me.display_name;
    const role = form.querySelector<HTMLSelectElement>('#cm-role')!;
    for (const r of ROLE_LABELS) { const o = document.createElement('option'); o.value = r; o.textContent = roleText(r); role.appendChild(o); }
    role.value = me.role_label;
    const st = form.querySelector<HTMLElement>('.circle-status')!;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      st.textContent = (await updateProfile(name.value.trim(), role.value)) ? 'Profile saved.' : 'That did not save. The name may be taken. Please try another.';
    });
    const out = document.createElement('button'); out.type = 'button'; out.className = 'circle-btn'; out.textContent = 'Sign out';
    out.addEventListener('click', () => { void signOut(); });
    wrap.append(h, who, form, out);
    if (await isModerator()) {
      const a = document.createElement('a'); a.className = 'circle-link'; a.href = '#/circle/moderate'; a.textContent = 'Moderate requests';
      wrap.appendChild(a);
    }
    box.appendChild(wrap);
    const pageEl = box.closest<HTMLElement>('[data-circle]');
    if (pageEl) refreshOpenLine(pageEl);
  };
  // Signing in or out re-renders the whole page, so nothing fetched for the old caller (threads, boards, the open flag) stays on screen.
  const off = onCircleAuthChange(() => {
    if (!box.isConnected) { off(); return; }
    const old = box.closest<HTMLElement>('[data-circle]');
    const parent = old?.parentElement;
    if (!old || !parent) { void render(); return; }
    renderCircle(parent);
    old.replaceWith(parent.lastElementChild!);
  });
  void render();
}
