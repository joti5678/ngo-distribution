import crypto from 'crypto';
import { NextRequest } from 'next/server';

export const AUTH_COOKIE_NAME = 'dp_auth_token';
export const SESSION_ABSOLUTE_SECONDS = 60 * 60 * 10; // সর্বোচ্চ ১০ ঘণ্টা (১ কর্মদিবস)
export const SESSION_IDLE_MS = 45 * 60 * 1000; // ৪৫ মিনিট নিষ্ক্রিয় থাকলে লগআউট
export const SESSION_WARNING_BEFORE_MS = 5 * 60 * 1000; // লগআউটের ৫ মিনিট আগে ওয়ার্নিং

export interface SignedSessionPayload {
  uid: string;
  sid?: string;
  email: string;
  role: string;
  exp: number;
}

function getSigningKey(): Buffer {
  const secret =
    process.env.AUTH_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';
  if (!secret) {
    throw new Error('Server signing secret is not configured.');
  }
  return crypto.createHash('sha256').update(`dp-auth-session-v1:${secret}`).digest();
}

export function createSessionToken(data: {
  uid: string;
  sid?: string;
  email: string;
  role: string;
  expSeconds?: number;
}): string {
  const ttl = data.expSeconds || SESSION_ABSOLUTE_SECONDS;
  const payload: SignedSessionPayload = {
    uid: String(data.uid).trim(),
    ...(data.sid ? { sid: String(data.sid).trim() } : {}),
    email: String(data.email || '').trim().toLowerCase(),
    role: String(data.role || '').trim(),
    exp: Math.floor(Date.now() / 1000) + ttl,
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(encoded)
    .digest('base64url');

  return `${encoded}.${sig}`;
}

export function verifySessionToken(token?: string | null): SignedSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningKey())
      .update(encoded)
      .digest('base64url');

    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SignedSessionPayload;

    if (!parsed?.uid || !parsed?.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;

    return parsed;
  } catch {
    return null;
  }
}

export function getVerifiedSessionFromRequest(req: NextRequest): SignedSessionPayload | null {
  const token = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function extractClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  return 'Unknown IP';
}