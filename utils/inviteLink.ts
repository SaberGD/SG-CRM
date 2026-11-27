// One-time invite links for email + password sign-in (server side: functions/passwordInvite.js).
// The token is shown once to the leader; Firestore keeps only its SHA-256.

export const ACCEPT_INVITE_URL = 'https://us-central1-sg-crm-e3a38.cloudfunctions.net/acceptPasswordInvite';
export const INVITE_TTL_DAYS = 7;

const toHex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

export async function makeInviteToken(): Promise<{ token: string; tokenHash: string }> {
  const raw = new Uint8Array(32);
  crypto.getRandomValues(raw);
  const token = toHex(raw);
  const tokenHash = toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return { token, tokenHash };
}

export function buildInviteLink(inviteId: string, token: string): string {
  return `${window.location.origin}/#/invite?i=${encodeURIComponent(inviteId)}&t=${token}`;
}

export async function callAcceptInvite(body: Record<string, string>): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(ACCEPT_INVITE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}
