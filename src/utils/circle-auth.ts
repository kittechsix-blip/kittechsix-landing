// Circle sign-in: plain fetch to Supabase Auth (GoTrue) on the Circle-only project. Email code, no password.
// Docs: https://supabase.com/docs/guides/auth/passwordless-login/auth-email-otp
//       https://github.com/supabase/auth/blob/master/openapi.yaml  (POST /otp, /verify, /token, /logout)
// CAPTCHA: POST /otp takes `gotrue_meta_security: { captcha_token }` (openapi.yaml, schema GoTrueSecurity; the JS client's options.captchaToken maps to it).
// Turn on Auth > Attack Protection > CAPTCHA (Turnstile) in the Supabase dashboard so the project enforces it.
import { CIRCLE_SUPABASE_URL, CIRCLE_SUPABASE_ANON_KEY } from './circle-config.js';

export interface CircleSession { accessToken: string; refreshToken: string; expiresAt: number; userId: string; email: string }

const KEY = 'circle.session.v1';
const listeners = new Set<() => void>();

function emit(): void { [...listeners].forEach(f => f()); } // a snapshot: a listener may add another while it runs
export function onCircleAuthChange(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

function headers(token?: string): Record<string, string> {
  return { 'Content-Type': 'application/json', apikey: CIRCLE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token ?? CIRCLE_SUPABASE_ANON_KEY}` };
}

function load(): CircleSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as CircleSession | null;
    return s && s.accessToken && s.refreshToken ? s : null;
  } catch { return null; }
}
function save(s: CircleSession | null): void {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
  emit();
}

interface TokenResponse { access_token?: string; refresh_token?: string; expires_at?: number; expires_in?: number; user?: { id?: string; email?: string } }
function toSession(r: TokenResponse): CircleSession | null {
  if (!r.access_token || !r.refresh_token || !r.user?.id) return null;
  const expiresAt = r.expires_at ?? Math.floor(Date.now() / 1000) + (r.expires_in ?? 3600);
  return { accessToken: r.access_token, refreshToken: r.refresh_token, expiresAt, userId: r.user.id, email: r.user.email ?? '' };
}

/** Asks for a sign-in code. The caller shows the same message whatever this returns. */
export async function requestCode(email: string, captchaToken: string): Promise<{ ok: boolean; status: number }> {
  try {
    const r = await fetch(`${CIRCLE_SUPABASE_URL}/auth/v1/otp`, { method: 'POST', headers: headers(), body: JSON.stringify({ email, create_user: true, gotrue_meta_security: { captcha_token: captchaToken } }) });
    return { ok: r.ok, status: r.status };
  } catch { return { ok: false, status: 0 }; }
}

export async function verifyCode(email: string, code: string): Promise<boolean> {
  try {
    const r = await fetch(`${CIRCLE_SUPABASE_URL}/auth/v1/verify`, { method: 'POST', headers: headers(), body: JSON.stringify({ type: 'email', email, token: code }) });
    if (!r.ok) return false;
    const s = toSession(await r.json() as TokenResponse);
    if (!s) return false;
    save(s);
    return true;
  } catch { return false; }
}

async function refresh(s: CircleSession): Promise<CircleSession | null> {
  try {
    const r = await fetch(`${CIRCLE_SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: headers(), body: JSON.stringify({ refresh_token: s.refreshToken }) });
    if (r.status === 400 || r.status === 401 || r.status === 403) { save(null); return null; }
    if (!r.ok) return s; // transient: keep the session for a later try
    const next = toSession(await r.json() as TokenResponse);
    if (next) save(next);
    return next ?? s;
  } catch { return s; }
}

/** Current session, refreshed when it is within a minute of expiry. */
export async function getSession(): Promise<CircleSession | null> {
  const s = load();
  if (!s) return null;
  if (s.expiresAt - 60 > Date.now() / 1000) return s;
  return refresh(s);
}

export async function signOut(): Promise<void> {
  const s = load();
  save(null);
  if (!s) return;
  try { await fetch(`${CIRCLE_SUPABASE_URL}/auth/v1/logout?scope=local`, { method: 'POST', headers: headers(s.accessToken) }); } catch { /* already signed out locally */ }
}

// The address typed on the request form is kept on this device only, so the sign-in page can fill it in after approval.
// It never goes into a link. It is cleared once a sign-in succeeds.
const REQUEST_EMAIL_KEY = 'kittechsix-circle-request-email';
export function rememberRequestEmail(email: string): void {
  try { localStorage.setItem(REQUEST_EMAIL_KEY, email.trim().slice(0, 254)); } catch { /* storage unavailable */ }
}
export function recallRequestEmail(): string {
  try { return localStorage.getItem(REQUEST_EMAIL_KEY) ?? ''; } catch { return ''; }
}
export function forgetRequestEmail(): void {
  try { localStorage.removeItem(REQUEST_EMAIL_KEY); } catch { /* storage unavailable */ }
}
