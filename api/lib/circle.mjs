const DB = 'https://kzzqloklnxlqbccxbxgr.supabase.co';
const ACCOUNT = 'caed46890790f2f187ff5541574842c3';
const OWNER = 'kittechsix@gmail.com';
export function services(env, fetcher = fetch) {
  const configured = Boolean(env.CIRCLE_QUEUE_SECRET && env.SUPABASE_ANON_KEY);
  async function rpc(name, args = {}) {
    const r = await fetcher(`${DB}/rest/v1/rpc/${name}`, {
      method: 'POST', signal: AbortSignal.timeout(5000),
      headers: {apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, 'Content-Type':'application/json', 'x-circle-key':env.CIRCLE_QUEUE_SECRET},
      body: JSON.stringify(args),
    });
    if (!r.ok) { const failure = await r.json().catch(()=>({})); throw Error(failure.code === 'P0429' ? 'request_limit' : 'queue_unavailable'); }
    return r.status === 204 ? null : r.json();
  }
  return {
    configured,
    mailConfigured: Boolean(env.CLOUDFLARE_EMAIL_API_TOKEN),
    status: () => rpc('circle_status'),
    enroll: email => rpc('circle_enroll', {address:email}),
    claim: id => rpc('circle_claim', {target_id:id ?? null}),
    finish: (job, state, receipt) => rpc('circle_finish', {job_id:job.id, claim_token:job.lease_token, outcome:state, receipt:receipt ?? null}),
    async send(job) {
      // No retries: a timeout may occur after the provider has accepted the email.
      const r = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/email/sending/send`, {
        method:'POST', signal:AbortSignal.timeout(10000),
        headers:{Authorization:`Bearer ${env.CLOUDFLARE_EMAIL_API_TOKEN}`, 'Content-Type':'application/json'},
        body:JSON.stringify({from:'circle@kittech-six.org', to:OWNER, subject:'New Circle invitation request',
          text:`A Circle invitation request was received on kittech-six.org.\n\nEmail: ${job.email}\nReceived: ${job.created_at}\nRequest ID: ${job.id}\n\nThis is an invitation-list request, not an activated forum account.`}),
      });
      const data = await r.json();
      const result = data.result;
      if (r.ok && data.success === true && typeof result?.message_id === 'string' && result.message_id) {
        if (result.permanent_bounces?.includes(OWNER)) return {state:'bounced',receipt:result.message_id};
        if (result.suppressed_recipients?.includes(OWNER)) return {state:'suppressed',receipt:result.message_id};
        if (result.delivered?.includes(OWNER) || result.queued?.includes(OWNER)) return {state:'accepted',receipt:result.message_id};
      }
      return {state:'review'};
    },
  };
}
export async function dispatch(svc, id = null, {maxJobs = 1, deadline = Date.now()+30000} = {}) {
  let claimed=0, accepted=0, review=0;
  while (claimed < maxJobs && Date.now() < deadline) {
    const jobs = await svc.claim(id);
    if (!jobs.length) break;
    const job = jobs[0];
    claimed++;
    let result;
    try { result = await svc.send(job); } catch { result = {state:'review'}; }
    try { await svc.finish(job, result.state, result.receipt); } catch { result = {state:'review'}; }
    if (result.state === 'accepted') accepted++; else review++;
    if (id) break;
  }
  return {claimed, accepted, review};
}

// ---------------------------------------------------------------------------------------------------------------
// Circle Release 1 (new Circle-only Supabase project). The legacy exports above are unchanged and stay in use until
// the owner sets the new environment variables; nothing below runs without CIRCLE_SUPABASE_URL + keys.
import {createHmac} from 'node:crypto';
export const ROLE_LABELS = ['Physician','PA or NP','Nurse','Pharmacist','Paramedic or EMT','Resident or fellow','Student','Developer or engineer','Educator','Administrator','Industry','Other'];
const SITE = 'https://kittech-six.org';
const SENDER = 'circle@kittech-six.org';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const line = s => String(s ?? '').replace(/[\r\n]+/g, ' ');

export function circleServices(env, fetcher = fetch) {
  let base = null;
  try { const u = new URL(env.CIRCLE_SUPABASE_URL || ''); if (u.protocol === 'https:') base = u.origin; } catch { /* not configured */ }
  const configured = Boolean(base && env.CIRCLE_SUPABASE_ANON_KEY && env.CIRCLE_DB_KEY);
  async function rpc(name, args = {}) {
    const r = await fetcher(`${base}/rest/v1/rpc/${name}`, {
      method: 'POST', signal: AbortSignal.timeout(5000),
      headers: {apikey: env.CIRCLE_SUPABASE_ANON_KEY, Authorization: `Bearer ${env.CIRCLE_SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json', 'x-circle-key': env.CIRCLE_DB_KEY},
      body: JSON.stringify(args),
    });
    if (!r.ok) throw Error('queue_unavailable');
    return r.status === 204 ? null : r.json();
  }
  async function sendRaw(to, msg) {
    // No retries: a timeout may occur after the provider has accepted the email.
    const r = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/email/sending/send`, {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: {Authorization: `Bearer ${env.CLOUDFLARE_EMAIL_API_TOKEN}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({from: SENDER, to, subject: msg.subject, text: msg.text, html: msg.html}),
    });
    const data = await r.json();
    const result = data.result;
    if (r.ok && data.success === true && typeof result?.message_id === 'string' && result.message_id) {
      if (result.permanent_bounces?.includes(to)) return {state: 'bounced', receipt: result.message_id};
      if (result.suppressed_recipients?.includes(to)) return {state: 'suppressed', receipt: result.message_id};
      if (result.delivered?.includes(to) || result.queued?.includes(to)) return {state: 'accepted', receipt: result.message_id};
    }
    return {state: 'review'};
  }
  return {
    configured,
    requestConfigured: Boolean(configured && env.TURNSTILE_SECRET_KEY && env.CIRCLE_IP_PEPPER),
    mailConfigured: Boolean(env.CLOUDFLARE_EMAIL_API_TOKEN),
    ipHash: ip => createHmac('sha256', String(env.CIRCLE_IP_PEPPER ?? '')).update(String(ip)).digest('hex'),
    // Fails closed: any non-2xx or unreadable answer throws, which the handler turns into 503.
    async verifyHuman(token) {
      const r = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST', signal: AbortSignal.timeout(5000), headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({secret: env.TURNSTILE_SECRET_KEY, response: token}),
      });
      if (!r.ok) throw Error('turnstile_unavailable');
      const data = await r.json();
      if (typeof data?.success !== 'boolean') throw Error('turnstile_unavailable');
      return data.success;
    },
    submit: f => rpc('circle_submit_request', {p_email: f.email, p_display_name: f.display_name, p_role_label: f.role_label, p_workplace: f.workplace, p_reason: f.reason, p_ip_hash: f.ip_hash}),
    confirm: token => rpc('circle_confirm', {p_token: token}),
    confirmPreview: token => rpc('circle_confirm_preview', {p_token: token}),
    decide: (token, action) => rpc('circle_decision', {p_token: token, p_action: action}),
    claim: (kind, maxJobs = 1) => rpc('circle_claim_mail', {p_max_jobs: maxJobs, p_kind: kind ?? null}),
    finish: (job, state, receipt) => rpc('circle_finish_mail', {p_job_id: job.id, p_claim_token: job.lease_token, p_outcome: state, p_receipt: receipt ?? null}),
    status: () => rpc('circle_status'),
    maintenance: () => rpc('circle_queue_maintenance'),
    purge: () => rpc('circle_purge'),
    send: job => sendRaw(job.recipient === 'owner' ? OWNER : job.recipient, buildMail(job)),
    sendSignInCode: (to, code) => sendRaw(to, signInCodeMail(code)),
  };
}

const wrap = body => `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#241004">${body}</div>`;
export function signInCodeMail(code) {
  return {subject: 'Your Circle sign-in code',
    text: `Your Circle sign-in code is ${code}\n\nIt is valid for 15 minutes. If you did not ask for it, ignore this email.`,
    html: wrap(`<p>Your Circle sign-in code is</p><p style="font-size:28px;letter-spacing:4px"><strong>${esc(code)}</strong></p><p>It is valid for 15 minutes. If you did not ask for it, ignore this email.</p>`)};
}
const ownerBlock = (tok) => {
  const approve = `${SITE}/#/circle/decide/approve/${tok}`, decline = `${SITE}/#/circle/decide/decline/${tok}`;
  return {approve, decline};
};
export function buildMail(job) {
  const d = job.detail ?? {};
  if (job.kind === 'confirm') {
    const link = `${SITE}/#/circle/confirm/${job.token}`;
    return {subject: 'Confirm your request to join the Circle',
      text: `Open this link to confirm your request to join the Circle:\n\n${link}\n\nRequests are reviewed within a few days. You will hear back only if your request is approved. If you did not make this request, ignore this email.`,
      html: wrap(`<p>Open this link to confirm your request to join the Circle:</p><p><a href="${esc(link)}">${esc(link)}</a></p><p>Requests are reviewed within a few days. You will hear back only if your request is approved. If you did not make this request, ignore this email.</p>`)};
  }
  if (job.kind === 'owner_request') {
    const {approve, decline} = ownerBlock(job.token);
    const received = String(d.created_at ?? '').slice(0, 10);
    return {subject: line(`Circle request: ${d.display_name}, ${d.role_label}`),
      text: `A new request to join the Circle came in.\n\nName: ${line(d.display_name)}\nRole: ${line(d.role_label)} (self-declared)\nWorkplace: ${line(d.workplace)} (self-declared)\nReason: ${line(d.reason)}\nEmail: ${line(d.email)}\nDate: ${received}\n\nRole and workplace are self-declared and unverified. The email address is not checked until they sign in with a code sent to it.\n\nApprove: ${approve}\nDecline: ${decline}`,
      html: wrap(`<p>A new request to join the Circle came in.</p><p>Name: ${esc(d.display_name)}<br>Role: ${esc(d.role_label)} (self-declared)<br>Workplace: ${esc(d.workplace)} (self-declared)<br>Reason: ${esc(d.reason)}<br>Email: ${esc(d.email)}<br>Date: ${esc(received)}</p><p>Role and workplace are self-declared and unverified. The email address is not checked until they sign in with a code sent to it.</p><p><a href="${esc(approve)}">Approve</a> &nbsp; <a href="${esc(decline)}">Decline</a></p>`)};
  }
  if (job.kind === 'invite') {
    const link = `${SITE}/#/circle/sign-in`, rules = `${SITE}/#/circle`;
    return {subject: "You're approved for the Circle",
      text: `Your request to join the Circle was approved.\n\nSign in with your email address and a code we send you:\n${link}\n\nPlease read the house rules first:\n${rules}`,
      html: wrap(`<p>Your request to join the Circle was approved.</p><p>Sign in with your email address and a code we send you:<br><a href="${esc(link)}">${esc(link)}</a></p><p>Please read the <a href="${esc(rules)}">house rules</a> first.</p>`)};
  }
  if (job.kind === 'owner_digest') {
    const items = Array.isArray(d.items) ? d.items.slice(0, 25) : [];
    const total = Number(d.total) || items.length, rest = Number(d.remaining) || 0;
    const rows = items.map(i => ({name: i.display_name, role: i.role_label, date: String(i.created_at ?? '').slice(0, 10), a: `${SITE}/#/circle/decide/approve/${i.token}`, d: `${SITE}/#/circle/decide/decline/${i.token}`}));
    return {subject: `Circle: ${total} ${total === 1 ? 'request' : 'requests'} waiting`,
      text: `${rows.map(r => `${r.name}, ${r.role} (self-declared), ${r.date}\nApprove: ${r.a}\nDecline: ${r.d}`).join('\n\n')}${rest ? `\n\nAnd ${rest} more waiting.` : ''}\n\nRole and workplace are self-declared and unverified.`,
      html: wrap(`${rows.map(r => `<p>${esc(r.name)}, ${esc(r.role)} (self-declared), ${esc(r.date)}<br><a href="${esc(r.a)}">Approve</a> &nbsp; <a href="${esc(r.d)}">Decline</a></p>`).join('')}${rest ? `<p>And ${rest} more waiting.</p>` : ''}<p>Role and workplace are self-declared and unverified.</p>`)};
  }
  throw Error('unknown_mail_kind');
}

export async function circleDispatch(svc, kind = null, {maxJobs = 1, deadline = Date.now() + 30000} = {}) {
  let claimed = 0, accepted = 0, review = 0;
  while (claimed < maxJobs && Date.now() < deadline) {
    const jobs = await svc.claim(kind, 1);
    if (!jobs?.length) break;
    const job = jobs[0];
    claimed++;
    let result;
    try { result = await svc.send(job); } catch { result = {state: 'review'}; }
    try { await svc.finish(job, result.state, result.receipt); } catch { result = {state: 'review'}; }
    // Kind and outcome only, never an address: without this line a mail that was not accepted leaves no trace.
    (result.state === 'accepted' ? console.log : console.error)(`circle-mail: kind=${job.kind} outcome=${result.state}`);
    if (result.state === 'accepted') accepted++; else review++;
  }
  return {claimed, accepted, review};
}

// Daily recovery: queue re-issues and the owner digest, send everything pending, then purge.
export async function circleCron(svc) {
  const maintenance = await svc.maintenance();
  const result = await circleDispatch(svc, null, {maxJobs: 30});
  let purge = null;
  try { purge = await svc.purge(); } catch { /* reported by absence; sending outcome matters more */ }
  const outstanding = await svc.status();
  return {...result, maintenance, purge, outstanding};
}

// Shared request guards: same 405 / 403 / 415 behaviour as the legacy handler. Returns true if it answered.
export function postGuard(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({error: 'method_not_allowed'}); return true; }
  if (req.headers.origin !== SITE) { res.status(403).json({error: 'invalid_origin'}); return true; }
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) { res.status(415).json({error: 'invalid_content_type'}); return true; }
  return false;
}
export const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
