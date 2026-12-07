// Circle member and moderator RPCs on the Circle project, called with the signed-in session as bearer.
import { CIRCLE_SUPABASE_URL, CIRCLE_SUPABASE_ANON_KEY } from './circle-config.js';
import { getSession } from './circle-auth.js';

export interface CircleMember { display_name: string; role_label: string; status?: string }
export interface ModRequest { id: string; display_name: string; role_label: string; workplace: string | null; reason: string | null; created_at: string; state?: string }

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<{ ok: boolean; data: T | null }> {
  const s = await getSession();
  if (!s) return { ok: false, data: null };
  try {
    const r = await fetch(`${CIRCLE_SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: CIRCLE_SUPABASE_ANON_KEY, Authorization: `Bearer ${s.accessToken}` },
      body: JSON.stringify(args),
    });
    if (!r.ok) return { ok: false, data: null };
    const text = await r.text();
    return { ok: true, data: text ? JSON.parse(text) as T : null };
  } catch { return { ok: false, data: null }; }
}

const one = <T>(d: T | T[] | null): T | null => (Array.isArray(d) ? d[0] ?? null : d);

export async function circleMe(): Promise<CircleMember | null> {
  const r = await rpc<CircleMember | CircleMember[]>('circle_me');
  return r.ok ? one(r.data) : null;
}
export async function updateProfile(displayName: string, roleLabel: string): Promise<boolean> {
  return (await rpc('circle_update_profile', { display_name: displayName, role_label: roleLabel })).ok;
}
export async function isModerator(): Promise<boolean> {
  const r = await rpc<boolean>('is_moderator');
  return r.ok && r.data === true;
}
export async function modRequests(): Promise<ModRequest[] | null> {
  const r = await rpc<ModRequest[]>('circle_mod_requests');
  return r.ok ? r.data ?? [] : null;
}
export async function modDecide(requestId: string, action: 'approve' | 'decline'): Promise<boolean> {
  return (await rpc('circle_mod_decide_request', { request_id: requestId, action })).ok;
}
