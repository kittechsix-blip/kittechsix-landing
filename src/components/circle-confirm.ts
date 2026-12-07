// Confirm page (#/circle/confirm/:token). Acts only on the button press, never on load.
import { circlePost } from '../utils/circle-request.js';
import { circleConfigured, roleText } from '../utils/circle-config.js';

export function renderCircleConfirm(parent: HTMLElement, token: string): void {
  document.title = 'Confirm your Circle request — Kittech-Six';
  const el = document.createElement('section');
  el.className = 'hub circle circle-flow';
  el.innerHTML = `<header class="hub-page-head"><p class="hub-kicker">The Circle</p><h1>Confirm your request</h1><p class="hub-intro">Press the button to confirm your email address and send your request for review.</p></header>
    <p class="circle-note" data-who hidden></p>
    <button type="button" class="hub-primary circle-submit" data-go hidden>Confirm my request</button>
    <p class="circle-status" role="status" aria-live="polite" data-status></p>
    <p><a class="circle-link" href="#/circle">Back to the Circle</a></p>`;
  parent.appendChild(el);
  const btn = el.querySelector<HTMLButtonElement>('[data-go]')!;
  const status = el.querySelector<HTMLElement>('[data-status]')!;
  const who = el.querySelector<HTMLElement>('[data-who]')!;
  if (!circleConfigured()) { btn.remove(); status.textContent = 'Requests to join are not open yet.'; return; }
  void (async () => {
    // Read-only preview: nothing is confirmed until the button is pressed.
    const p = await circlePost('/api/circle-confirm', { token, action: 'preview' });
    if (p.status === 200 && p.data['state'] === 'already_confirmed') { btn.remove(); status.textContent = 'This request was already confirmed. It is waiting for review.'; return; }
    if (p.status === 410) { btn.remove(); status.textContent = 'This link has expired. You can send a new request.'; return; }
    if (p.status === 404) { btn.remove(); status.textContent = 'This link is not valid.'; return; }
    if (p.status !== 200) { status.textContent = 'The request could not be loaded. Please reload the page.'; return; }
    who.textContent = `You are confirming a request for: ${String(p.data['display_name'] ?? '')}, ${roleText(String(p.data['role_label'] ?? ''))}. If this is not you, close this page.`;
    who.hidden = false; btn.hidden = false;
  })();
  btn.addEventListener('click', async () => {
    btn.disabled = true; status.textContent = 'Confirming…';
    const { status: code, data } = await circlePost('/api/circle-confirm', { token });
    if (code === 200) {
      btn.remove();
      status.textContent = data['state'] === 'already_confirmed'
        ? 'This request was already confirmed. It is waiting for review.'
        : 'Confirmed. Your request is waiting for review. Requests are reviewed within a few days, and you will hear back only if you are approved.';
    } else if (code === 410) { btn.remove(); status.textContent = 'This link has expired. You can send a new request.'; }
    else if (code === 404) { btn.remove(); status.textContent = 'This link is not valid.'; }
    else { btn.disabled = false; status.textContent = 'That did not go through. Please try again.'; }
  });
}
