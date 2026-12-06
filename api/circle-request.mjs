import {services, dispatch} from './lib/circle.mjs';
export function createHandler(svc) {
  return async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    if (req.method !== 'POST') return res.status(405).json({error:'method_not_allowed'});
    if (req.headers.origin !== 'https://kittech-six.org') return res.status(403).json({error:'invalid_origin'});
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return res.status(415).json({error:'invalid_content_type'});
    if (!svc.configured) return res.status(503).json({error:'unavailable'});
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({error:'invalid_email'});
    let id;
    try { id = await svc.enroll(email); } catch (error) { if(error.message === 'request_limit') { res.setHeader('Retry-After','3600'); return res.status(429).json({error:'try_later'}); } return res.status(503).json({error:'unavailable'}); }
    // Enrollment is durable. A notification failure must not tell the applicant it failed.
    if (id && svc.mailConfigured) { try { await dispatch(svc,id); } catch { /* daily recovery claims unsent pending jobs */ } }
    return res.status(202).json({saved:true});
  };
}
export default (req,res) => createHandler(services(process.env))(req,res);
