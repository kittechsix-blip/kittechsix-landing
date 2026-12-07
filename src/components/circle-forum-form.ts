// The new-thread form and the reply form. Nothing typed is stored or put in the address; drafts are not saved.
import { CONSULT_LISTINGS } from '../data/consult-list.js';
import { screenMany } from '../utils/identifier-screen.js';
import { postReply, postThread, safeSourceUrl, type ForumAppTag, type ForumBoard, type ForumBoardSlug, type PostedResult } from '../utils/circle-forum.js';
import { el, errorText, flagWords, focusNode, liveRegion, standingNotice, consultTitle } from './circle-forum-ui.js';

const field = (label: string, id: string, control: HTMLElement, hint?: string): HTMLElement => {
  const d = el('div', 'cf-field');
  const l = el('label', undefined, label); l.htmlFor = id;
  control.id = id;
  d.append(l, control);
  if (hint) { const h = el('p', 'cf-hint', hint); h.id = id + '-hint'; control.setAttribute('aria-describedby', id + '-hint'); d.append(h); }
  return d;
};

/** Runs the browser identifier screen before a send. The first press with a finding shows what was found and waits; the second press sends. The server stays the authority. */
function screenGate(form: HTMLFormElement, texts: () => string[], warn: HTMLElement, send: HTMLButtonElement, plain: string, flagged: string): () => boolean {
  let acked = false;
  warn.hidden = true;
  const reset = (): void => { acked = false; warn.hidden = true; warn.textContent = ''; send.textContent = plain; };
  form.addEventListener('input', reset);
  return () => {
    if (acked) return true;
    const flags = screenMany(texts());
    if (flags.length === 0) return true;
    acked = true;
    warn.textContent = `This may contain ${flagWords(flags)}. Posts here must not identify a patient. Take it out, or send it and a moderator will read it before it appears.`;
    warn.hidden = false;
    send.textContent = flagged;
    focusNode(warn);
    return false;
  };
}

export interface ThreadPreset { kind: 'challenge'; board: ForumBoardSlug; appTag: ForumAppTag; consultRef: string; stepTitle: string }

export function mountThreadForm(root: HTMLElement, o: { boards: ForumBoard[]; board?: ForumBoardSlug | null; preset?: ThreadPreset }): void {
  const challenge = !!o.preset;
  const form = el('form', 'circle-form cf-form'); form.noValidate = true;
  const status = liveRegion();
  const error = el('p', 'cf-error'); error.setAttribute('role', 'alert'); error.tabIndex = -1;

  let board: HTMLSelectElement | null = null;
  if (!challenge) {
    board = el('select');
    for (const b of o.boards) { const op = el('option', undefined, b.title); op.value = b.slug; board.append(op); }
    if (o.board && o.boards.some(b => b.slug === o.board)) board.value = o.board;
    form.append(field('Board', 'cf-board', board));
  } else {
    form.append(el('p', 'cf-context', `Challenging: ${o.preset!.stepTitle}`));
  }
  const app = el('select');
  for (const [v, t] of [['mymedkitt', 'myMedKitt'], ['my-vertigo-app', 'my-vertigo-app']] as const) { const op = el('option', undefined, t); op.value = v; app.append(op); }
  if (challenge) app.value = o.preset!.appTag;
  if (!challenge) form.append(field('App', 'cf-app', app));
  const title = el('input'); title.type = 'text'; title.maxLength = 140; title.autocomplete = 'off';
  const body = el('textarea'); body.rows = 7; body.maxLength = 5000;
  form.append(field(challenge ? 'What would you change in this step?' : 'Title', 'cf-title', title));
  form.append(field(challenge ? 'Your reasoning' : 'Post', 'cf-body', body));
  let consult: HTMLInputElement | null = null;
  if (!challenge) {
    consult = el('input'); consult.type = 'text'; consult.autocomplete = 'off'; consult.setAttribute('list', 'cf-consult-list');
    const dl = el('datalist'); dl.id = 'cf-consult-list';
    for (const c of CONSULT_LISTINGS) { const op = el('option'); op.value = c.id; op.label = c.title; op.textContent = c.title; dl.append(op); }
    form.append(field('Consult (optional)', 'cf-consult', consult, 'Type to search by name, then pick one from the list.'), dl);
  }
  let source: HTMLInputElement | null = null;
  if (challenge) {
    source = el('input'); source.type = 'text'; source.maxLength = 300; source.autocomplete = 'off'; source.inputMode = 'url';
    form.append(field('Source (required)', 'cf-source', source, 'A link that starts with http:// or https://.'));
  }
  const warn = el('p', 'cf-screen'); warn.tabIndex = -1; warn.setAttribute('role', 'alert');
  const send = el('button', 'hub-primary circle-submit', challenge ? 'Send challenge' : 'Post thread'); send.type = 'submit';
  const plain = send.textContent!;
  const ok = screenGate(form, () => [title.value, body.value, source?.value ?? ''], warn, send, plain, challenge ? 'Send challenge for review' : 'Send for review');
  form.append(warn, error, send, status);
  root.append(standingNotice(), form);

  let sending = false;
  const fail = (msg: string, at?: HTMLElement | null): void => { error.textContent = msg; focusNode(at ?? error); };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (sending) return;
    error.textContent = '';
    const t = title.value.trim(), b = body.value.trim(), src = source?.value.trim() ?? '';
    const cref = consult?.value.trim() ?? '';
    if (t.length < 3) return fail('Add a title of at least 3 characters.', title);
    if (!b) return fail('Write something in the post.', body);
    if (cref && !consultTitle(cref)) return fail('Pick a consult from the list, or leave this empty.', consult);
    if (challenge && !safeSourceUrl(src)) return fail('Add a source that starts with http:// or https://.', source);
    if (!ok()) return;
    sending = true; send.disabled = true; status.textContent = 'Sending.';
    const slug = (challenge ? o.preset!.board : board!.value) as ForumBoardSlug;
    const r = await postThread(challenge
      ? { board: slug, kind: 'challenge', appTag: o.preset!.appTag, consultRef: o.preset!.consultRef, sourceRef: src, title: t, body: b }
      : { board: slug, appTag: app.value as ForumAppTag, consultRef: cref || null, title: t, body: b });
    if (!root.isConnected) return;
    sending = false; send.disabled = false; status.textContent = '';
    if (!r.ok) {
      if (r.error === 'forum_closed') { form.replaceWith(el('p', 'circle-stage', errorText('forum_closed'))); return; }
      return fail(errorText(r.error));
    }
    done(r);
  });

  function done(r: { ok: true } & PostedResult): void {
    if (r.state === 'live') { window.location.hash = '#/circle/t/' + r.id; return; }
    const box = el('div', 'cf-held');
    box.tabIndex = -1;
    box.append(el('p', 'cf-held-h', 'Your post is waiting for review.'), el('p', undefined, r.holdReasonPlain ?? 'A moderator will read it before it appears.'));
    const a = el('a', 'circle-link', 'Back to the Circle'); a.href = '#/circle';
    box.append(a);
    form.replaceWith(box);
    focusNode(box);
  }
}

/** A reply box for one thread. `onPosted` gets the result so the caller can show the reply or the held notice. */
export function mountReplyForm(root: HTMLElement, threadId: string, onPosted: (r: PostedResult) => void, label = 'Your reply'): void {
  const form = el('form', 'circle-form cf-form cf-reply-form'); form.noValidate = true;
  const body = el('textarea'); body.rows = 5; body.maxLength = 5000;
  const id = 'cf-reply-' + threadId;
  const status = liveRegion();
  const error = el('p', 'cf-error'); error.setAttribute('role', 'alert'); error.tabIndex = -1;
  const warn = el('p', 'cf-screen'); warn.tabIndex = -1; warn.setAttribute('role', 'alert');
  const send = el('button', 'circle-btn', 'Send reply'); send.type = 'submit';
  const ok = screenGate(form, () => [body.value], warn, send, 'Send reply', 'Send for review');
  form.append(field(label, id, body), warn, error, send, status);
  root.append(standingNotice(), form);
  let sending = false;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (sending) return;
    error.textContent = '';
    const b = body.value.trim();
    if (!b) { error.textContent = 'Write a reply first.'; focusNode(body); return; }
    if (!ok()) return;
    sending = true; send.disabled = true; status.textContent = 'Sending.';
    const r = await postReply(threadId, b);
    if (!root.isConnected) return;
    sending = false; send.disabled = false; status.textContent = '';
    if (!r.ok) { error.textContent = errorText(r.error); focusNode(error); return; }
    body.value = '';
    form.dispatchEvent(new Event('input'));
    onPosted(r);
  });
}
