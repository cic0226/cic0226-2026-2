import type { VercelRequest, VercelResponse } from '@vercel/node';
import type * as admin from 'firebase-admin';

const JANELA_RATE_LIMIT_MS = 60_000;
const MAX_REQS_POR_MINUTO = 30;
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

export function applyCors(req: VercelRequest, res: VercelResponse): void {
  const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
  const origin = req.headers.origin;

  if (allowedOrigin && origin === allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  } else if (!allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
}

export function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const current = rateLimitMap.get(uid);

  if (!current || current.resetAt <= now) {
    rateLimitMap.set(uid, { count: 1, resetAt: now + JANELA_RATE_LIMIT_MS });
    return true;
  }

  if (current.count >= MAX_REQS_POR_MINUTO) {
    return false;
  }

  current.count += 1;
  return true;
}

export async function authenticateRequest(
  req: VercelRequest,
  auth: Pick<admin.auth.Auth, 'verifyIdToken'>,
): Promise<string | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return null;
  }

  try {
    const decoded = await auth.verifyIdToken(token);
    return decoded.uid || null;
  } catch {
    return null;
  }
}

export function parseJsonBody(req: VercelRequest): Record<string, unknown> {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  return {};
}
