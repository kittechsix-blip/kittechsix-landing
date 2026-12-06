import {timingSafeEqual} from 'node:crypto';
import {services, dispatch} from './lib/circle.mjs';
export function createHandler(svc, secret) {
  return async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    if (req.method !== 'GET') return res.status(405).json({error:'method_not_allowed'});
    const actual = Buffer.from(String(req.headers.authorization ?? ''));
    const expected = Buffer.from(`Bearer ${secret}`);
    if (!secret || actual.length !== expected.length || !timingSafeEqual(actual,expected)) return res.status(401).json({error:'unauthorized'});
    if (!svc.configured || !svc.mailConfigured) return res.status(503).json({error:'unavailable'});
    try {
      const result = await dispatch(svc,null,{maxJobs:30});
      const outstanding = await svc.status();
      return res.status(result.review || outstanding.review || outstanding.pending || outstanding.sending ? 503 : 200).json({...result,outstanding});
    } catch { return res.status(503).json({error:'unavailable'}); }
  };
}
export default (req,res) => createHandler(services(process.env),process.env.CRON_SECRET)(req,res);
