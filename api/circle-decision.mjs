import {circleServices, circleDispatch, postGuard, TOKEN_SHAPE} from './lib/circle.mjs';
export function createHandler(svc) {
  return async (req, res) => {
    if (postGuard(req, res)) return;
    if (!svc.configured) return res.status(503).json({error: 'unavailable'});
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const action = req.body?.action;
    if (!['preview', 'approve', 'decline'].includes(action)) return res.status(400).json({error: 'invalid_action'});
    if (!TOKEN_SHAPE.test(token)) return res.status(404).json({error: 'not_found'});
    let r;
    try { r = await svc.decide(token, action); } catch { return res.status(503).json({error: 'unavailable'}); }
    if (r?.status === 'already') return res.status(409).json({state: r.state, decided_at: r.decided_at});
    if (r?.status === 'expired') return res.status(410).json({error: 'expired'});
    if (r?.status !== 'ok') return res.status(404).json({error: 'not_found'});
    if (action === 'preview') return res.status(200).json({state: r.state, request: r.request});
    // Only an approval sends mail (one invite). A decline is silent.
    if (action === 'approve' && svc.mailConfigured) { try { await circleDispatch(svc, 'invite'); } catch { /* daily run recovers */ } }
    return res.status(200).json({state: r.state});
  };
}
export default (req, res) => createHandler(circleServices(process.env))(req, res);
