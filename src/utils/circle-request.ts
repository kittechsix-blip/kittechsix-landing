// Both Circle forms use one durable enrollment route.
export async function requestCircle(email: string): Promise<{error: string | null; status: number}> {
  try {
    const response = await fetch('/api/circle-request', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({email}),
    });
    return {error:response.ok ? null : 'Request unavailable', status:response.status};
  } catch { return {error:'Network error',status:0}; }
}
