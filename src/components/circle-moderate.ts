// Moderator view (#/circle/moderate), Requests tab. Shown only when the server says the signed-in user is a moderator.
import { getSession } from '../utils/circle-auth.js';
import { isModerator, modRequests, modDecide, type ModRequest } from '../utils/circle-api.js';
import { roleText } from '../utils/circle-config.js';
import { circlePost } from '../utils/circle-request.js';
import { mountModPosts } from './circle-forum-mod.js';

export function renderCircleModerate(parent: HTMLElement): void {
  document.title = 'Moderate the Circle — Kittech-Six';
  const el = document.createElement('section');
  el.className = 'hub circle circle-flow';
  el.innerHTML = `<header class="hub-page-head"><p class="hub-kicker">The Circle</p><h1>Moderation</h1></header>
    <div role="tablist" class="circle-tabs" aria-label="Moderation"><button type="button" role="tab" id="mod-tab-req" aria-selected="true" aria-controls="mod-panel-req" class="circle-tab">Requests</button></div>
    <div role="tabpanel" id="mod-panel-req" aria-labelledby="mod-tab-req">
    <p class="circle-note">Approving here sends the invitation email. If it cannot be sent at once, it goes with the next daily mail run.</p>
    <p class="circle-status" role="status" aria-live="polite" data-status>Loading…</p><ul class="circle-reqs" data-list></ul></div>
    <div role="tabpanel" id="mod-panel-posts" hidden></div>
    <p><a class="circle-link" href="#/circle">Back to the Circle</a></p>`;
  parent.appendChild(el);
  const status = el.querySelector<HTMLElement>('[data-status]')!;
  const list = el.querySelector<HTMLElement>('[data-list]')!;
  const tabs: HTMLButtonElement[] = Array.from(el.querySelectorAll<HTMLButtonElement>('[role=tab]'));
  const panels = [el.querySelector<HTMLElement>('#mod-panel-req')!, el.querySelector<HTMLElement>('#mod-panel-posts')!];
  let postsMounted = false;
  const pick = (i: number): void => {
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; panels[k]!.hidden = k !== i; });
    if (i === 1 && !postsMounted) { postsMounted = true; mountModPosts(panels[1]!); }
  };
  const wire = (t: HTMLButtonElement, i: number): void => {
    t.addEventListener('click', () => pick(i));
    t.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const n = tabs[(tabs.indexOf(t) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]!;
      e.preventDefault(); pick(tabs.indexOf(n)); n.focus();
    });
  };
  tabs.forEach(wire);
  // The Posts tab is not in the page at all until the server says the caller is a moderator.
  const addPostsTab = (): void => {
    const t = document.createElement('button');
    t.type = 'button'; t.setAttribute('role', 'tab'); t.id = 'mod-tab-posts'; t.setAttribute('aria-selected', 'false'); t.setAttribute('aria-controls', 'mod-panel-posts'); t.tabIndex = -1; t.className = 'circle-tab'; t.textContent = 'Posts';
    panels[1]!.setAttribute('aria-labelledby', 'mod-tab-posts');
    el.querySelector('.circle-tabs')!.appendChild(t);
    tabs.push(t); wire(t, 1);
  };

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
        if (await modDecide(r.id, action)) { li.remove(); if (action === 'approve') void circlePost('/api/circle-decision', { action: 'flush' }); }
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
    addPostsTab();
    const reqs = await modRequests();
    if (!reqs) { status.textContent = 'The requests could not be loaded.'; return; }
    status.textContent = reqs.length ? '' : 'No requests are waiting.';
    reqs.forEach(r => list.appendChild(row(r)));
  })();
}
