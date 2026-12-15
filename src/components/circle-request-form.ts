// Circle request form (#/circle/request): self-declared details plus a Turnstile human check.
import { circleConfigured, TURNSTILE_SITE_KEY, ROLE_LABELS, roleText } from '../utils/circle-config.js';
import { requestCircle } from '../utils/circle-request.js';
import { mountTurnstile, type TurnstileHandle } from '../utils/turnstile.js';
import { HOUSE_RULES } from '../utils/circle-copy.js';
import { getSession, rememberRequestEmail } from '../utils/circle-auth.js';
import { circleMe } from '../utils/circle-api.js';

// Privacy line shown under the request form. Wording approved by the owner 2026-12-07; legal audit pending.
export const CIRCLE_PRIVACY_LINE = 'We store your email, display name, role, workplace and reason so the administrator can review your request. Only the administrator sees them. Your workplace and reason are deleted 30 days after a decision. If a request is declined, the email address is kept for 90 days so the request cannot be repeated, then deleted. A hashed form of your network address is kept for up to 3 days to limit abuse. The human check is Cloudflare Turnstile. If a request is declined, you will not get a reply.';

// Shown under the display-name field. Forum reading is public; posting is members-only (owner confirmed 2026-12-15).
export const CIRCLE_PUBLIC_NOTE = 'Your display name and posts are publicly visible.';

const FIELD_LABELS: Record<string, string> = {
  email: 'email address', display_name: 'display name', role_label: 'role', workplace: 'workplace', reason: 'reason', adult: 'the age box', rules: 'the community rules box',
};

const REASON_MAX = 500; // the reason textarea's maxlength
const DEFAULT_QUESTION = 'Which medical topic brings you here?';
const QUESTIONS: Record<string, string[]> = {
  'What did you last look up on shift?': ['Physician', 'PA or NP', 'Resident or fellow'],
  'What do you most often have to look up in a hurry?': ['Nurse', 'Paramedic or EMT'],
  'Which drug question do you get asked most often?': ['Pharmacist'],
  'Which topic was hardest to learn from a textbook?': ['Student'],
  'Which topic do you most want a good teaching case for?': ['Educator'],
  'Which consult or calculator do you wish existed?': ['Developer or engineer', 'Industry'],
  'Which clinical process in your department needs a clearer protocol?': ['Administrator'],
  [DEFAULT_QUESTION]: ['Other'],
};
const questionFor = (role: string): string => Object.keys(QUESTIONS).find(q => QUESTIONS[q].includes(role)) ?? DEFAULT_QUESTION;

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
const fire = (n: HTMLElement, type: string): void => { n.dispatchEvent(new Event(type, { bubbles: true })); };

// Role door: pick a role, answer one question, and the answer prefills the request. The form stays hidden until the door is used or skipped.
function mountRoleDoor(el: HTMLElement, form: HTMLFormElement, onFormShown: () => void): void {
  const head = el.querySelector<HTMLElement>('.hub-page-head')!;
  const note = el.querySelector<HTMLElement>('.circle-note');
  const select = form.querySelector<HTMLSelectElement>('[name=role_label]')!;
  const reason = form.querySelector<HTMLTextAreaElement>('[name=reason]')!;
  const email = form.querySelector<HTMLInputElement>('[name=email]');

  const door = node('section', 'role-door frame-box');
  door.setAttribute('aria-labelledby', 'role-door-h');
  const h = node('h2', 'role-door-h', 'Choose your role');
  h.id = 'role-door-h';
  h.tabIndex = -1;
  const lede = node('p', 'role-door-lede', 'Pick the role closest to yours. I will ask you one question about medicine, and your answer starts your request.');
  const grid = node('div', 'role-door-roles');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', 'Role');
  const panel = node('div', 'role-door-q');
  panel.hidden = true;
  const skip = node('button', 'role-door-skip', 'Go straight to the form');
  skip.type = 'button';
  door.append(h, lede, grid, panel, skip);
  head.after(door);

  const summary = node('p', 'role-door-summary');
  summary.hidden = true;
  const sumText = node('span', 'role-door-sum-text');
  const back = node('button', 'role-door-skip', 'Back to the role door');
  back.type = 'button';
  summary.append(sumText, back);
  door.after(summary);

  let lastPrefill: string | null = null;
  const showForm = (on: boolean): void => {
    form.hidden = !on;
    if (note) note.hidden = !on;
    door.hidden = on;
    summary.hidden = !on;
    if (on) onFormShown();
  };
  showForm(false);

  const choose = (role: string, btn: HTMLButtonElement): void => {
    for (const b of Array.from(grid.children)) b.setAttribute('aria-pressed', String(b === btn));
    const q = questionFor(role);
    const max = REASON_MAX - q.length - 1;
    panel.replaceChildren();
    const lab = node('label', 'role-door-q-lab', q);
    lab.htmlFor = 'role-door-answer';
    const ta = node('textarea', 'role-door-q-in');
    ta.id = 'role-door-answer';
    ta.rows = 3;
    ta.maxLength = max;
    const left = node('p', 'role-door-q-meta', `${max} characters left.`);
    left.setAttribute('aria-live', 'off');
    ta.addEventListener('input', () => { left.textContent = `${max - ta.value.length} characters left.`; });
    const rule = node('p', 'role-door-q-meta role-door-rule', 'No patient-identifying information, ever.');
    const sent = node('p', 'role-door-q-meta', 'Your answer is sent with your request to join.');
    const go = node('button', 'role-door-go', 'Continue to the request');
    go.type = 'button';
    go.addEventListener('click', () => {
      select.value = role;
      fire(select, 'input');
      fire(select, 'change');
      const a = ta.value.trim();
      if (a && (reason.value === '' || reason.value === lastPrefill)) {
        lastPrefill = `${q}\n${a}`;
        reason.value = lastPrefill;
        fire(reason, 'input');
      }
      sumText.textContent = `Role set to ${roleText(role)}. `;
      showForm(true);
      form.scrollIntoView({ block: 'start' });
      const next = a ? reason : email;
      if (next) next.focus({ preventScroll: true });
    });
    panel.append(lab, ta, left, rule, sent, go);
    panel.hidden = false;
    ta.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'nearest' });
  };

  for (const role of ROLE_LABELS) {
    const b = node('button', 'role-door-role');
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.append(node('span', 'role-door-role-n', role), node('span', 'role-door-role-s', ' (self-declared)'));
    b.addEventListener('click', () => choose(role, b));
    grid.append(b);
  }
  const syncSummary = (): void => { sumText.textContent = select.value ? `Role set to ${roleText(select.value)}. ` : ''; };
  select.addEventListener('change', syncSummary);
  skip.addEventListener('click', () => {
    syncSummary();
    showForm(true);
    email?.focus({ preventScroll: true });
  });
  back.addEventListener('click', () => {
    showForm(false);
    door.scrollIntoView({ block: 'start' });
    const pressed = grid.querySelector<HTMLElement>('[aria-pressed=true]');
    (pressed ?? h).focus({ preventScroll: true });
  });
}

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
      <label for="cr-name">Display name</label><input id="cr-name" name="display_name" type="text" required maxlength="60" autocomplete="nickname" aria-describedby="cr-name-note">
      <p class="circle-hint" id="cr-name-note">${CIRCLE_PUBLIC_NOTE}</p>
      <label for="cr-role">Role</label><select id="cr-role" name="role_label" required><option value="">Choose a role</option>${ROLE_LABELS.map(r => `<option value="${r}">${roleText(r)}</option>`).join('')}</select>
      <label for="cr-work">Workplace</label><input id="cr-work" name="workplace" type="text" maxlength="120" autocomplete="organization">
      <label for="cr-reason">Why do you want to join?</label><textarea id="cr-reason" name="reason" required maxlength="500" rows="4"></textarea>
      <label class="circle-check"><input type="checkbox" name="adult"> <span>I am 18 or older</span></label>
      <div class="circle-rules"><p>The community rules</p><ul data-rules></ul></div>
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
  const rulesList = el.querySelector<HTMLElement>('[data-rules]')!;
  for (const rule of HOUSE_RULES) rulesList.appendChild(Object.assign(document.createElement('li'), { textContent: rule }));

  const form = el.querySelector<HTMLFormElement>('[data-circle-form]')!;
  const status = el.querySelector<HTMLElement>('[data-status]')!;
  const submit = form.querySelector<HTMLButtonElement>('.circle-submit')!;
  let token: string | null = null;
  let handle: TurnstileHandle | null = null;
  let sending = false;
  const sync = (): void => { submit.disabled = !token || sending; };

  // The form is display:none until the role door is used or skipped, so the human check mounts once, the first time it is shown.
  let checkMounted = false;
  const startCheck = (): void => {
    if (checkMounted) return;
    checkMounted = true;
    void mountTurnstile(el.querySelector<HTMLElement>('[data-ts]')!, TURNSTILE_SITE_KEY, t => { token = t; sync(); },
      () => { status.textContent = 'The human check could not load. Please reload the page and try again.'; })
      .then(h => { handle = h; });
  };

  mountRoleDoor(el, form, startCheck);

  // Someone who is already a member has nothing to ask for: swap the door and the form for a way back in.
  void (async () => {
    if (!(await getSession()) || !(await circleMe())) return;
    (handle as TurnstileHandle | null)?.remove();
    el.querySelectorAll('.role-door, .role-door-summary, .circle-note').forEach(n => n.remove());
    const done = document.createElement('p'); done.className = 'circle-done'; done.textContent = 'You are already a member of the Circle. ';
    done.appendChild(Object.assign(document.createElement('a'), { className: 'circle-link', href: '#/circle', textContent: 'Go to the Circle' }));
    form.replaceWith(done);
  })();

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
      rememberRequestEmail(val('email'));
      handle?.remove();
      el.querySelectorAll('.role-door, .role-door-summary').forEach(n => n.remove());
      el.querySelector('[data-circle-form]')!.replaceWith(Object.assign(document.createElement('p'), {
        className: 'circle-done', textContent: 'Request received. There is nothing else to do now, and no email is sent to you yet. Requests are reviewed within a few days, and you will hear back only if you are approved. That email comes from circle@kittech-six.org, so look in your spam folder too.',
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
