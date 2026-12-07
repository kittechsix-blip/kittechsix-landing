// Circle membership request: self-declared fields plus the Turnstile token, sent in the POST body only.
export interface CircleRequestInput {
  email: string; display_name: string; role_label: string; workplace: string; reason: string;
  adult: boolean; rules: boolean; website: string; turnstile: string;
}
export interface CircleRequestResult { error: string | null; status: number; fields?: string[] }

export async function requestCircle(input: CircleRequestInput): Promise<CircleRequestResult> {
  try {
    const response = await fetch('/api/circle-request', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    });
    if (response.ok) return { error: null, status: response.status };
    let body: { error?: string; fields?: string[] } = {};
    try { body = await response.json() as typeof body; } catch { /* no body */ }
    return { error: body.error ?? 'Request unavailable', status: response.status, ...(body.fields ? { fields: body.fields } : {}) };
  } catch { return { error: 'Network error', status: 0 }; }
}

/** Confirm and decision calls share one shape: POST JSON, the token goes in the body. */
export async function circlePost(path: string, body: Record<string, string>): Promise<{ status: number; data: Record<string, unknown> }> {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let data: Record<string, unknown> = {};
    try { data = await r.json() as Record<string, unknown>; } catch { /* no body */ }
    return { status: r.status, data };
  } catch { return { status: 0, data: {} }; }
}
