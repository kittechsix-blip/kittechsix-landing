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
