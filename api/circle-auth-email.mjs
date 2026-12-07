import {createHmac, timingSafeEqual} from 'node:crypto';
import {circleServices} from './lib/circle.mjs';
// Raw body is required for the signature, so the platform must not parse it.
export const config = {api: {bodyParser: false}};
const SIGN_IN_TYPES = new Set(['magiclink', 'signup', 'email']);

async function rawBody(req) {
  for (const v of [req.rawBody, req.body]) {
    if (typeof v === 'string') return v;
    if (Buffer.isBuffer(v)) return v.toString('utf8');
  }
  if (typeof req.on === 'function' && req.readable !== false) {
    const chunks = [];
    for await (const c of req) chunks.push(Buffer.from(c));
    return Buffer.concat(chunks).toString('utf8');
  }
  // Already-parsed body: re-serialising may not match what was signed, which fails closed (401).
  return req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : '';
}

// Standard Webhooks: signed content is `${id}.${timestamp}.${body}`, HMAC-SHA256 with the base64-decoded secret,
// header is a space separated list of `v1,<base64 signature>`. Supabase secrets look like `v1,whsec_<base64>`.
export function verifyWebhook(headers, body, secret, now = Date.now()) {
  const id = headers['webhook-id'], ts = headers['webhook-timestamp'], sigs = headers['webhook-signature'];
  if (!secret || !id || !ts || !sigs || !/^\d{1,12}$/.test(String(ts))) return false;
  if (Math.abs(now / 1000 - Number(ts)) > 300) return false;
  const key = Buffer.from(String(secret).replace(/^v1,/, '').replace(/^whsec_/, ''), 'base64');
  if (!key.length) return false;
  const expected = createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest();
  let ok = false;
  for (const part of String(sigs).split(' ')) {
    const [version, sig] = part.split(',');
    if (version !== 'v1' || !sig) continue;
    const actual = Buffer.from(sig, 'base64');
    if (actual.length === expected.length && timingSafeEqual(actual, expected)) ok = true;
  }
  return ok;
}

export function createHandler(svc, secret, now = () => Date.now()) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({error: 'method_not_allowed'});
    if (!secret || !svc.mailConfigured) return res.status(503).json({error: {http_code: 503, message: 'unavailable'}});
    const body = await rawBody(req);
    if (!verifyWebhook(req.headers, body, secret, now())) return res.status(401).json({error: {http_code: 401, message: 'invalid_signature'}});
    let payload;
    try { payload = JSON.parse(body); } catch { return res.status(400).json({error: {http_code: 400, message: 'invalid_body'}}); }
    const type = payload?.email_data?.email_action_type;
    if (!SIGN_IN_TYPES.has(type)) return res.status(200).json({});
    const to = payload?.user?.email, code = payload?.email_data?.token;
    if (typeof to !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      return res.status(400).json({error: {http_code: 400, message: 'invalid_payload'}});
    }
    try {
      const r = await svc.sendSignInCode(to, code);
      if (r.state !== 'accepted') return res.status(500).json({error: {http_code: 500, message: 'send_failed'}});
    } catch { return res.status(500).json({error: {http_code: 500, message: 'send_failed'}}); }
    return res.status(200).json({});
  };
}
export default (req, res) => createHandler(circleServices(process.env), process.env.CIRCLE_AUTH_HOOK_SECRET)(req, res);
