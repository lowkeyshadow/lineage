import type { Env } from '../types';

interface TurnstileResponse {
  success: boolean;
  'error-codes'?: string[];
}

export async function verifyTurnstile(
  env: Env,
  token: string | undefined,
  remoteIp?: string,
): Promise<boolean> {
  // If Turnstile secret key is not configured, do not block requests
  if (!env.TURNSTILE_SECRET_KEY) {
    return true;
  }

  // Cloudflare standard dummy tokens for testing
  if (token === '1x00000000000000000000AA' || token === 'XXXX.DUMMY.TOKEN.XXXX') {
    return true;
  }

  if (!token) return false;

  const body = new URLSearchParams({
    secret: env.TURNSTILE_SECRET_KEY,
    response: token,
  });
  if (remoteIp) body.set('remoteip', remoteIp);

  try {
    const response = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        body,
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      },
    );

    if (!response.ok) return false;

    const result = (await response.json()) as TurnstileResponse;
    return result.success === true;
  } catch (err) {
    console.error('Turnstile verification network error:', err);
    return false;
  }
}
