// Moderator view (#/circle/moderate), Requests tab. Shown only when the server says the signed-in user is a moderator.
import { getSession } from '../utils/circle-auth.js';
import { isModerator, modRequests, modDecide, type ModRequest } from '../utils/circle-api.js';
import { roleText } from '../utils/circle-config.js';

export function renderCircleModerate(parent: HTMLElement): void {
  document.title = 'Moderate the Circle — Kittech-Six';
  const el = document.createElement('section');
  el.className = 'hub circle circle-flow';
  el.innerHTML = `<header class="hub-page-head"><p class="hub-kicker">The Circle</p><h1>Moderation</h1></header>
    <div role="tablist" class="circle-tabs"><button type="button" role="tab" aria-selected="true" class="circle-tab">Requests</button></div>
    <p class="circle-note">Approvals made here send the invitation with the next daily mail run.</p>
    <p class="circle-status" role="status" aria-live="polite" data-status>Loading…</p><ul class="circle-reqs" data-list></ul>
    <p><a class="circle-link" href="#/circle">Back to the Circle</a></p>`;
  parent.appendChild(el);
  const status = el.querySelector<HTMLElement>('[data-status]')!;
  const list = el.querySelector<HTMLElement>('[data-list]')!;

  const row = (r: ModRequest): HTMLLIElement => {
    const li = document.createElement('li'); li.className = 'circle-req';
    const h = document.createElement('h3'); h.textContent = `${r.display_name}, ${roleText(r.role_label)}`;
    const p1 = document.createElement('p'); p1.textContent = `Workplace: ${r.workplace ?? ''}`;
    const p2 = document.createElement('p'); p2.textContent = `Reason: ${r.reason ?? ''}`;
    const p3 = document.createElement('p'); p3.className = 'circle-note'; p3.textContent = `Requested ${new Date(r.created_at).toLocaleDateString()}. Role and workplace are self-declared and unverified.`;
    const bar = document.createElement('div'); bar.className = 'circle-actions';
    for (const [action, label] of [['approve', 'Approve'], ['decline', 'Decline']] as const) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'circle-btn'; b.textContent = label;
      b.addEventListener('click', async () => {
        bar.querySelectorAll('button').forEach(x => { x.disabled = true; });
        if (await modDecide(r.id, action)) li.remove();
        else { bar.querySelectorAll('button').forEach(x => { x.disabled = false; }); status.textContent = 'That did not go through. Please try again.'; }
      });
      bar.appendChild(b);
    }
    li.append(h, p1, p2, p3, bar);
    return li;
  };

  void (async () => {
    if (!(await getSession())) { status.textContent = 'Please sign in first.'; return; }
    if (!(await isModerator())) { status.textContent = 'This page is for moderators.'; return; }
    const reqs = await modRequests();
    if (!reqs) { status.textContent = 'The requests could not be loaded.'; return; }
    status.textContent = reqs.length ? '' : 'No requests are waiting.';
    reqs.forEach(r => list.appendChild(row(r)));
  })();
}
