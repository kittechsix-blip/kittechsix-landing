// A one-shot flag for the "You are in." card: set by the sign-in page when a code is accepted, taken once by the Circle shell.
// It lives in sessionStorage and holds no text; storage that is unavailable simply means no card.
const KEY = 'circle.arrival.v1';
export function markArrival(): void { try { sessionStorage.setItem(KEY, '1'); } catch { /* storage unavailable */ } }
export function takeArrival(): boolean {
  try { const on = sessionStorage.getItem(KEY) === '1'; if (on) sessionStorage.removeItem(KEY); return on; } catch { return false; }
}
