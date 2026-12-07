// Decision page (#/circle/decide/:action/:token). Loads a read-only preview; approve or decline happens only on a button press.
import { circlePost } from '../utils/circle-request.js';
import { circleConfigured, roleText } from '../utils/circle-config.js';

export function renderCircleDecide(parent: HTMLElement, action: string, token: string): void {
  document.title = 'Circle request — Kittech-Six';
  const el = document.createElement('section');
  el.className = 'hub circle circle-flow';
  el.innerHTML = `<header class="hub-page-head"><p class="hub-kicker">The Circle</p><h1>Circle request</h1></header>
    <p class="circle-status" role="status" aria-live="polite" data-status>Loading the request…</p>
    <dl class="circle-preview" data-preview hidden></dl>
    <p class="circle-note" data-caveat hidden>Role and workplace are self-declared and unverified.</p>
    <div class="circle-actions" data-actions hidden></div>`;
  parent.appendChild(el);
  const status = el.querySelector<HTMLElement>('[data-status]')!;
  if (action !== 'approve' && action !== 'decline') { status.textContent = 'This link is not valid.'; return; }
  if (!circleConfigured()) { status.textContent = 'Requests to join are not open yet.'; return; }

  const finish = (state: unknown, date?: unknown, already = true): void => {
    el.querySelector<HTMLElement>('[data-actions]')!.hidden = true;
    const when = typeof date === 'string' && date ? ` on ${new Date(date).toLocaleDateString()}` : '';
    status.textContent = state === 'approved' ? `${already ? 'Already approved' : 'Approved'}${when}.` : state === 'declined' ? `${already ? 'Already declined' : 'Declined'}${when}.` : 'This request has already been decided.';
  };

  void (async () => {
    const p = await circlePost('/api/circle-decision', { token, action: 'preview' });
    if (p.status === 404) { status.textContent = 'This link is not valid.'; return; }
    if (p.status === 410) { status.textContent = 'This link has expired.'; return; }
    if (p.status === 409) { finish(p.data['state'], p.data['decided_at']); return; }
    if (p.status !== 200) { status.textContent = 'The request could not be loaded. Please try again.'; return; }
    const state = p.data['state'];
    const req = (p.data['request'] ?? {}) as Record<string, unknown>;
    const dl = el.querySelector<HTMLElement>('[data-preview]')!;
    const rows: Array<[string, string]> = [
      ['Display name', String(req['display_name'] ?? '')], ['Role', roleText(String(req['role_label'] ?? ''))],
      ['Workplace', String(req['workplace'] ?? '')], ['Reason', String(req['reason'] ?? '')],
      ['Requested', req['created_at'] ? new Date(String(req['created_at'])).toLocaleDateString() : ''],
    ];
    for (const [k, v] of rows) {
      const d = document.createElement('div');
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      d.append(dt, dd); dl.appendChild(d);
    }
    dl.hidden = false;
    el.querySelector<HTMLElement>('[data-caveat]')!.hidden = false;
    if (state === 'approved' || state === 'declined') { finish(state); return; }
    status.textContent = '';
    const box = el.querySelector<HTMLElement>('[data-actions]')!;
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'hub-primary circle-submit';
    btn.textContent = action === 'approve' ? 'Approve this request' : 'Decline this request';
    box.appendChild(btn); box.hidden = false;
    btn.addEventListener('click', async () => {
      btn.disabled = true; status.textContent = 'Saving…';
      const r = await circlePost('/api/circle-decision', { token, action });
      if (r.status === 200) finish(r.data['state'] ?? (action === 'approve' ? 'approved' : 'declined'), undefined, false);
      else if (r.status === 409) finish(r.data['state'], r.data['decided_at']);
      else if (r.status === 410) { box.hidden = true; status.textContent = 'This link has expired.'; }
      else { btn.disabled = false; status.textContent = 'That did not go through. Please try again.'; }
    });
  })();
}
