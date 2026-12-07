// Circle Release 1 configuration. All three are empty until the Circle-only Supabase project and Turnstile widget exist.
// Circle project URL, e.g. https://<project-ref>.supabase.co (must match the CSP connect-src entry in vercel.json).
export const CIRCLE_SUPABASE_URL = 'https://ocpcxnayfxszzwiwvmqr.supabase.co';
// Circle project anon (publishable) key. Public by design; never put a service key here.
export const CIRCLE_SUPABASE_ANON_KEY = 'sb_publishable_VsAlXeOsh1ES4g3QCvHNiA_GpHMtG70';
// Cloudflare Turnstile site key (public). The secret key lives only in the server env.
export const TURNSTILE_SITE_KEY = '0x4AAAAAAGkpsZwr0tuDGZKL';

export function circleConfigured(): boolean {
  return Boolean(CIRCLE_SUPABASE_URL && CIRCLE_SUPABASE_ANON_KEY && TURNSTILE_SITE_KEY);
}

export const ROLE_LABELS: readonly string[] = [
  'Physician', 'PA or NP', 'Nurse', 'Pharmacist', 'Paramedic or EMT', 'Resident or fellow',
  'Student', 'Developer or engineer', 'Educator', 'Administrator', 'Industry', 'Other',
];

/** Role labels are self-declared and always shown that way. */
export function roleText(role: string): string {
  return `${role} (self-declared)`;
}

export function escHtml(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}
