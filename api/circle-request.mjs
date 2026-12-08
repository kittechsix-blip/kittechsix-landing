import {services, dispatch, circleServices, circleDispatch, postGuard, ROLE_LABELS} from './lib/circle.mjs';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const oneLine = /^[^\u0000-\u001f\u007f]*$/;
const multiLine = /^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/;
const str = v => (typeof v === 'string' ? v.trim() : null);
// Returns {fields:[bad names], clean}. Nothing here touches the network or the store.
export function validate(body) {
  const bad = [];
  const email = str(body.email)?.toLowerCase() ?? '';
  if (!email || email.length > 254 || !EMAIL.test(email)) bad.push('email');
  const display_name = str(body.display_name) ?? '';
  if (display_name.length < 1 || display_name.length > 60 || !oneLine.test(display_name)) bad.push('display_name');
  const role_label = typeof body.role_label === 'string' ? body.role_label : '';
  if (!ROLE_LABELS.includes(role_label)) bad.push('role_label');
  const workplace = body.workplace == null ? '' : str(body.workplace);
  if (workplace === null || workplace.length > 120 || !oneLine.test(workplace)) bad.push('workplace');
  const reason = str(body.reason) ?? '';
  if (reason.length < 1 || reason.length > 500 || !multiLine.test(reason)) bad.push('reason');
  if (body.adult !== true) bad.push('adult');
  if (body.rules !== true) bad.push('rules');
  return {fields: bad, clean: {email, display_name, role_label, workplace: workplace || null, reason}};
}
function clientIp(req) {
  const first = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
  return first || 'unknown';
}
async function circleRequest(svc, req, res) {
  if (!svc.configured || !svc.requestConfigured) { console.error('circle-request: not configured'); return res.status(503).json({error: 'unavailable'}); }
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  // Honeypot: a bot that fills it gets the normal answer and nothing is stored or checked.
  if (typeof body.website === 'string' && body.website !== '') return res.status(202).json({saved: true});
  const {fields, clean} = validate(body);
  if (fields.length) return res.status(400).json({error: 'invalid_fields', fields});
  const token = typeof body.turnstile === 'string' ? body.turnstile : '';
  if (!token || token.length > 2048) return res.status(400).json({error: 'human_check_failed'});
  let human;
  try { human = await svc.verifyHuman(token); } catch (e) { console.error('circle-request: human check unavailable:', e?.message); return res.status(503).json({error: 'unavailable'}); }
  if (!human) { console.error('circle-request: human check rejected'); return res.status(400).json({error: 'human_check_failed'}); }
  let status;
  // The raw address goes only into the keyed hash; the store receives the hash.
  try { status = await svc.submit({...clean, ip_hash: svc.ipHash(clientIp(req))}); } catch (e) { console.error('circle-request: store unavailable:', e?.message); return res.status(503).json({error: 'unavailable'}); }
  if (status === 'ip_limited') { res.setHeader('Retry-After', '3600'); return res.status(429).json({error: 'try_later'}); }
  // new, duplicate and cooldown are indistinguishable to the caller.
  // A new request goes straight to review: the owner's Approve / Decline mail is sent now. The requester gets no mail until approved.
  if (status === 'new' && svc.mailConfigured) { try { await circleDispatch(svc, 'owner_request'); } catch (e) { console.error('circle-request: owner mail not sent now:', e?.message); /* the daily run picks up unsent mail */ } }
  return res.status(202).json({saved: true});
}
// createHandler(legacy) keeps the original email-only behaviour. With a second argument, the new flow handles
// requests whenever the Circle project is configured (or the body carries the new fields); otherwise an
// email-only body still goes through the legacy flow, so production keeps working until the owner configures it.
export function createHandler(svc, circle) {
  return async (req, res) => {
    if (postGuard(req, res)) return;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (circle && (circle.configured || 'display_name' in body)) return circleRequest(circle, req, res);
    if (!svc.configured) return res.status(503).json({error: 'unavailable'});
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({error: 'invalid_email'});
    let id;
    try { id = await svc.enroll(email); } catch (error) { if (error.message === 'request_limit') { res.setHeader('Retry-After', '3600'); return res.status(429).json({error: 'try_later'}); } return res.status(503).json({error: 'unavailable'}); }
    // Enrollment is durable. A notification failure must not tell the applicant it failed.
    if (id && svc.mailConfigured) { try { await dispatch(svc, id); } catch { /* daily recovery claims unsent pending jobs */ } }
    return res.status(202).json({saved: true});
  };
}
export default (req, res) => createHandler(services(process.env), circleServices(process.env))(req, res);
