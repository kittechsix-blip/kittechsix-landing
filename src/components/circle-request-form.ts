// Circle request form (#/circle/request): self-declared details plus a Turnstile human check.
import { circleConfigured, TURNSTILE_SITE_KEY, ROLE_LABELS, roleText } from '../utils/circle-config.js';
import { requestCircle } from '../utils/circle-request.js';
import { mountTurnstile, type TurnstileHandle } from '../utils/turnstile.js';

// Privacy line shown under the request form. Wording approved by the owner 2026-12-07; legal audit pending.
export const CIRCLE_PRIVACY_LINE = 'We store your email, display name, role, workplace and reason so the administrator can review your request. Only the administrator sees them. Your workplace and reason are deleted 30 days after a decision. If a request is declined, the email address is kept for 90 days so the request cannot be repeated, then deleted. A hashed form of your network address is kept for up to 3 days to limit abuse. The human check is Cloudflare Turnstile. If a request is declined, you will not get a reply.';

const FIELD_LABELS: Record<string, string> = {
  email: 'email address', display_name: 'display name', role_label: 'role', workplace: 'workplace', reason: 'reason', adult: 'the age box', rules: 'the community rules box',
};

export function renderCircleRequestForm(parent: HTMLElement): void {
  document.title = 'Ask to join the Circle — Kittech-Six';
  const el = document.createElement('section');
  el.className = 'hub circle circle-flow';
  if (!circleConfigured()) {
    el.innerHTML = `<header class="hub-page-head"><p class="hub-kicker">The Circle</p><h1>Requests open soon</h1><p class="hub-intro">Requests to join are not open yet. Nothing is collected on this page.</p></header><p><a class="circle-link" href="#/circle">Back to the Circle</a></p>`;
    parent.appendChild(el);
    return;
  }
  el.innerHTML = `
    <header class="hub-page-head"><p class="hub-kicker">The Circle</p><h1>Ask to join the Circle</h1><p class="hub-intro">The Circle is for anyone who works in healthcare or health tech. Role and workplace are self-declared and are not verified. Reading is open to everyone; posting is for approved members.</p></header>
    <p class="circle-note">Asked to join before December 2026? Please ask again with these details.</p>
    <form class="circle-form" data-circle-form novalidate>
      <label for="cr-email">Email</label><input id="cr-email" name="email" type="email" required autocomplete="email" maxlength="254">
      <label for="cr-name">Display name</label><input id="cr-name" name="display_name" type="text" required maxlength="60" autocomplete="nickname">
      <label for="cr-role">Role</label><select id="cr-role" name="role_label" required><option value="">Choose a role</option>${ROLE_LABELS.map(r => `<option value="${r}">${roleText(r)}</option>`).join('')}</select>
      <label for="cr-work">Workplace</label><input id="cr-work" name="workplace" type="text" maxlength="120" autocomplete="organization">
      <label for="cr-reason">Why do you want to join?</label><textarea id="cr-reason" name="reason" required maxlength="500" rows="4"></textarea>
      <label class="circle-check"><input type="checkbox" name="adult"> <span>I am 18 or older</span></label>
      <label class="circle-check"><input type="checkbox" name="rules"> <span>I agree to the community rules</span></label>
      <div class="circle-hp" aria-hidden="true"><label>Website <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
      <div data-ts class="circle-ts"></div>
      <button type="submit" class="hub-primary circle-submit" disabled>Send request</button>
      <p class="circle-status" role="status" aria-live="polite" data-status></p>
    </form>
    <p class="circle-privacy" data-privacy></p>
    <p><a class="circle-link" href="#/circle">Back to the Circle</a></p>`;
  parent.appendChild(el);
  el.querySelector('[data-privacy]')!.textContent = CIRCLE_PRIVACY_LINE;

  const form = el.querySelector<HTMLFormElement>('[data-circle-form]')!;
  const status = el.querySelector<HTMLElement>('[data-status]')!;
  const submit = form.querySelector<HTMLButtonElement>('.circle-submit')!;
  let token: string | null = null;
  let handle: TurnstileHandle | null = null;
  let sending = false;
  const sync = (): void => { submit.disabled = !token || sending; };

  void mountTurnstile(el.querySelector<HTMLElement>('[data-ts]')!, TURNSTILE_SITE_KEY, t => { token = t; sync(); },
    () => { status.textContent = 'The human check could not load. Please reload the page and try again.'; })
    .then(h => { handle = h; });

  const val = (n: string): string => String(new FormData(form).get(n) ?? '').trim();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (sending || !token) return;
    if (val('website')) { status.textContent = 'Your request has been received.'; return; }
    if (!form.reportValidity()) return;
    const adult = form.querySelector<HTMLInputElement>('[name=adult]')!.checked;
    const rules = form.querySelector<HTMLInputElement>('[name=rules]')!.checked;
    if (!adult || !rules) { status.textContent = 'Please confirm you are 18 or older and agree to the community rules.'; return; }
    sending = true; sync(); status.textContent = 'Sending…';
    const r = await requestCircle({ email: val('email'), display_name: val('display_name'), role_label: val('role_label'), workplace: val('workplace'), reason: val('reason'), adult, rules, website: val('website'), turnstile: token });
    sending = false;
    if (!r.error) {
      handle?.remove();
      el.querySelector('[data-circle-form]')!.replaceWith(Object.assign(document.createElement('p'), {
        className: 'circle-done', textContent: 'Request received. If the address is valid, we have sent an email asking you to confirm it. Requests are reviewed within a few days, and you will hear back only if you are approved.',
      }));
      return;
    }
    handle?.reset();
    if (r.status === 400 && r.error === 'invalid_fields') {
      const names = (r.fields ?? []).map(f => FIELD_LABELS[f] ?? f).join(', ');
      status.textContent = names ? `Please check: ${names}.` : 'Please check the details and try again.';
    } else if (r.error === 'human_check_failed') status.textContent = 'The human check did not pass. Please try again.';
    else if (r.status === 429) status.textContent = 'Too many requests from this network. Please try again later.';
    else status.textContent = 'That did not go through. Please try again in a little while.';
    sync();
  });
}
