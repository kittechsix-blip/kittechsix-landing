// Sign in (#/circle/sign-in): email, then the emailed code. The outward message never reveals whether an address is approved.
import { circleConfigured, TURNSTILE_SITE_KEY } from '../utils/circle-config.js';
import { requestCode, verifyCode, recallRequestEmail, forgetRequestEmail } from '../utils/circle-auth.js';
import { markArrival } from '../utils/circle-arrival.js';
import { mountTurnstile, type TurnstileHandle } from '../utils/turnstile.js';

export function renderCircleSignIn(parent: HTMLElement): void {
  document.title = 'Sign in to the Circle — Kittech-Six';
  const el = document.createElement('section');
  el.className = 'hub circle circle-flow';
  if (!circleConfigured()) {
    el.innerHTML = `<header class="hub-page-head"><p class="hub-kicker">The Circle</p><h1>Sign-in opens soon</h1><p class="hub-intro">Sign-in is not open yet. Nothing is sent from this page.</p></header><p><a class="circle-link" href="#/circle">Back to the Circle</a></p>`;
    parent.appendChild(el);
    return;
  }
  el.innerHTML = `<header class="hub-page-head"><p class="hub-kicker">The Circle</p><h1>Sign in</h1><p class="hub-intro">Enter the email address you were approved with. We will send a sign-in code.</p></header>
    <form class="circle-form" data-email novalidate>
      <label for="si-email">Email</label><input id="si-email" name="email" type="email" required autocomplete="email" maxlength="254">
      <div data-ts class="circle-ts"></div>
      <button type="submit" class="hub-primary circle-submit" disabled>Send code</button>
    </form>
    <form class="circle-form" data-code novalidate hidden>
      <label for="si-code">Sign-in code</label><input id="si-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
      <button type="submit" class="hub-primary circle-submit">Sign in</button>
    </form>
    <p class="circle-status" role="status" aria-live="polite" data-status></p>
    <p><a class="circle-link" href="#/circle/request">Ask to join</a> · <a class="circle-link" href="#/circle">Back to the Circle</a></p>`;
  parent.appendChild(el);
  const status = el.querySelector<HTMLElement>('[data-status]')!;
  const f1 = el.querySelector<HTMLFormElement>('[data-email]')!;
  const f2 = el.querySelector<HTMLFormElement>('[data-code]')!;
  let email = '';
  // Filled in from the request made on this device, so an approved person only has to press Send code.
  f1.querySelector<HTMLInputElement>('input')!.value = recallRequestEmail();
  let token: string | null = null;
  let handle: TurnstileHandle | null = null;
  let sending = false;
  const send = f1.querySelector<HTMLButtonElement>('button')!;
  const sync = (): void => { send.disabled = !token || sending; };
  void mountTurnstile(el.querySelector<HTMLElement>('[data-ts]')!, TURNSTILE_SITE_KEY, t => { token = t; sync(); },
    () => { status.textContent = 'The human check could not load. Please reload the page and try again.'; })
    .then(h => { handle = h; });

  f1.addEventListener('submit', async e => {
    e.preventDefault();
    if (sending || !token || !f1.reportValidity()) return;
    email = f1.querySelector<HTMLInputElement>('input')!.value.trim();
    sending = true; sync();
    await requestCode(email, token);
    sending = false;
    handle?.reset(); // a Turnstile token is single use
    // One sentence for every outcome: approved, not approved, rate limited, or a failed call.
    status.textContent = 'If this address is approved, a code is on its way.';
    f2.hidden = false;
    f2.querySelector<HTMLInputElement>('input')!.focus();
  });
  f2.addEventListener('submit', async e => {
    e.preventDefault();
    if (!f2.reportValidity()) return;
    const b = f2.querySelector('button')!; b.disabled = true;
    const ok = await verifyCode(email, f2.querySelector<HTMLInputElement>('input')!.value.trim());
    if (ok) { forgetRequestEmail(); markArrival(); window.location.hash = '#/circle'; return; }
    b.disabled = false;
    status.textContent = 'That code did not work. Check it and try again, or ask for a new one.';
  });
}
