// Cloudflare Turnstile, explicit rendering, loaded only on the request page.
// Docs: https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/
interface TurnstileApi {
  render(el: HTMLElement, o: { sitekey: string; callback: (t: string) => void; 'error-callback'?: () => void; 'expired-callback'?: () => void }): string;
  reset(id: string): void;
  remove(id: string): void;
}
const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | null = null;

function api(): TurnstileApi | undefined { return (window as unknown as { turnstile?: TurnstileApi }).turnstile; }

function load(): Promise<TurnstileApi> {
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const ready = api();
    if (ready) { resolve(ready); return; }
    const s = document.createElement('script');
    s.src = SRC; s.async = true; s.defer = true;
    s.onload = () => { const t = api(); if (t) resolve(t); else reject(new Error('turnstile')); };
    s.onerror = () => { loading = null; s.remove(); reject(new Error('turnstile')); };
    document.head.appendChild(s);
  });
  return loading;
}

export interface TurnstileHandle { reset(): void; remove(): void }

export async function mountTurnstile(el: HTMLElement, siteKey: string, onToken: (t: string | null) => void, onFail: () => void): Promise<TurnstileHandle | null> {
  try {
    const t = await load();
    const id = t.render(el, { sitekey: siteKey, callback: tok => onToken(tok), 'error-callback': () => { onToken(null); onFail(); }, 'expired-callback': () => onToken(null) });
    return { reset: () => { onToken(null); t.reset(id); }, remove: () => t.remove(id) };
  } catch { onFail(); return null; }
}
