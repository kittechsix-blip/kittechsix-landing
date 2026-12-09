// #/circle/you: who you are in the Circle, the profile form, the house rules, sign out, and the moderator link.
import { isModerator, updateProfile, type CircleMember } from '../utils/circle-api.js';
import { ROLE_LABELS, roleText } from '../utils/circle-config.js';
import { signOut } from '../utils/circle-auth.js';
import { HOUSE_RULES } from '../utils/circle-copy.js';
import { alive, el, liveRegion } from './circle-forum-ui.js';
import { keyButton, keyLink, link, roleLine, shellPage } from './circle-shell.js';

function profileForm(me: CircleMember, nameLine: HTMLElement): HTMLFormElement {
  const form = el('form', 'circle-form cs-profile'); form.noValidate = true;
  const nl = el('label', undefined, 'Display name'); nl.htmlFor = 'cm-name';
  const name = el('input'); name.id = 'cm-name'; name.type = 'text'; name.required = true; name.maxLength = 60; name.value = me.display_name;
  const rl = el('label', undefined, 'Role'); rl.htmlFor = 'cm-role';
  const role = el('select'); role.id = 'cm-role';
  for (const r of ROLE_LABELS) { const o = el('option', undefined, roleText(r)); o.value = r; role.append(o); }
  role.value = me.role_label;
  const save = keyButton('Save profile', 'primary'); save.type = 'submit';
  const st = liveRegion();
  form.append(nl, name, rl, role, save, st);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    save.disabled = true;
    const ok = await updateProfile(name.value.trim(), role.value);
    if (!alive(form)) return;
    save.disabled = false;
    st.textContent = ok ? 'Profile saved.' : 'That did not save. The name may be taken. Please try another.';
    if (ok) { me.display_name = name.value.trim(); me.role_label = role.value; nameLine.textContent = `${me.display_name}, ${roleLine(me)}`; }
  });
  return form;
}

export function renderCircleYou(parent: HTMLElement): void {
  shellPage(parent, {
    docTitle: 'You — The Circle — Kittech-Six', allowClosed: true,
    shell: me => ({ title: 'You', me, current: 'you', side: 'none', back: { label: 'Circle', href: '#/circle' } }),
    build: async (shell, _st, me) => {
      if (!me) {
        const c = el('section', 'cs-card cs-empty');
        c.append(el('p', 'cs-lead-read', 'The Circle is for approved members, who sign in with an emailed code.'));
        const keys = el('div', 'cs-keys'); keys.append(keyLink('Ask to join', '#/circle/request', 'primary'), keyLink('Sign in', '#/circle/sign-in', 'paper'));
        c.append(keys); shell.main.append(c);
        return;
      }
      const who = el('section', 'cs-card');
      const nameLine = el('p', 'cs-who-line cs-who-big', `${me.display_name}, ${roleLine(me)}`);
      who.append(el('h2', undefined, 'Your profile'), nameLine, profileForm(me, nameLine));
      const rules = el('section', 'cs-card'); rules.append(el('h2', undefined, 'House rules'));
      const ol = el('ol', 'cs-rules'); for (const r of HOUSE_RULES) ol.append(el('li', undefined, r));
      rules.append(ol);
      const acts = el('div', 'cs-keys');
      const out = keyButton('Sign out', 'paper');
      out.addEventListener('click', async () => { out.disabled = true; await signOut(); window.location.hash = '#/circle'; });
      acts.append(out);
      shell.main.append(who, rules, acts);
      if (await isModerator() && alive(shell.root)) acts.append(link('cs-key cs-key-paper', 'Moderate requests and posts', '#/circle/moderate'));
    },
  });
}
