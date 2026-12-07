import {circleServices, circleDispatch, postGuard, TOKEN_SHAPE} from './lib/circle.mjs';
export function createHandler(svc) {
  return async (req, res) => {
    if (postGuard(req, res)) return;
    if (!svc.configured) return res.status(503).json({error: 'unavailable'});
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    if (!TOKEN_SHAPE.test(token)) return res.status(404).json({error: 'not_found'});
    if (req.body?.action === 'preview') {
      // Non-consuming: shows the self-declared name and role so a victim of a misused address can see what was submitted.
      let p;
      try { p = await svc.confirmPreview(token); } catch { return res.status(503).json({error: 'unavailable'}); }
      if (p?.status === 'expired') return res.status(410).json({error: 'expired'});
      if (p?.status === 'already_confirmed') return res.status(200).json({state: 'already_confirmed'});
      if (p?.status !== 'ok') return res.status(404).json({error: 'not_found'});
      return res.status(200).json({state: 'ok', display_name: p.display_name, role_label: p.role_label});
    }
    let state;
    try { state = await svc.confirm(token); } catch { return res.status(503).json({error: 'unavailable'}); }
    if (state === 'expired') return res.status(410).json({error: 'expired'});
    if (state === 'confirmed' || state === 'already_confirmed') {
      if (state === 'confirmed' && svc.mailConfigured) { try { await circleDispatch(svc, 'owner_request'); } catch { /* daily run recovers */ } }
      return res.status(200).json({state});
    }
    return res.status(404).json({error: 'not_found'});
  };
}
export default (req, res) => createHandler(circleServices(process.env))(req, res);
