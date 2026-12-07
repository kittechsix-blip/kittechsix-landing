import {timingSafeEqual} from 'node:crypto';
import {services, dispatch, circleServices, circleCron} from './lib/circle.mjs';
// createHandler(legacy, secret) is the original behaviour. A third argument adds the Circle-project drain.
export function createHandler(svc, secret, circle) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') return res.status(405).json({error: 'method_not_allowed'});
    const actual = Buffer.from(String(req.headers.authorization ?? ''));
    const expected = Buffer.from(`Bearer ${secret}`);
    if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return res.status(401).json({error: 'unauthorized'});
    const legacyOn = Boolean(svc.configured && svc.mailConfigured), circleOn = Boolean(circle?.configured && circle.mailConfigured);
    if (!legacyOn && !circleOn) return res.status(503).json({error: 'unavailable'});
    // Each half has its own try/catch so one failing cannot stop the other. 503 only when a configured half failed
    // or still has pending / sending mail. Mail parked in review or bounced is reported but never keeps the cron red.
    let body = {}, bad = false, circleBody = null;
    if (legacyOn) {
      try {
        const result = await dispatch(svc, null, {maxJobs: 30});
        const outstanding = await svc.status();
        body = {...result, outstanding};
        bad = Boolean(result.review || outstanding.review || outstanding.pending || outstanding.sending);
      } catch { body = {error: 'unavailable'}; bad = true; }
    }
    if (circleOn) {
      try {
        const c = await circleCron(circle);
        bad = bad || Boolean(c.outstanding.pending || c.outstanding.sending);
        circleBody = c;
      } catch { circleBody = {error: 'unavailable'}; bad = true; }
    }
    return res.status(bad ? 503 : 200).json(circleBody ? (legacyOn ? {...body, circle: circleBody} : circleBody) : body);
  };
}
export default (req, res) => createHandler(services(process.env), process.env.CRON_SECRET, circleServices(process.env))(req, res);
