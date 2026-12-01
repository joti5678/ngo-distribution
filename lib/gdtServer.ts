import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

const ALGORITHM = 'aes-256-gcm';

export function getGdtAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('.env.local ফাইলে NEXT_PUBLIC_SUPABASE_URL এবং SUPABASE_SERVICE_ROLE_KEY সেট করুন।');
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

function getEncKey(): Buffer {
  const hex = process.env.GDT_ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new Error('GDT_ENCRYPTION_KEY অবশ্যই ৬৪ অক্ষরের হেক্স স্ট্রিং হতে হবে।');
  }
  return Buffer.from(hex, 'hex');
}

export function encryptGdtText(plainText: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, getEncKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptGdtText(payload: string | null | undefined): string {
  if (!payload) return '';
  const parts = payload.split(':');
  if (parts.length !== 3) return '';
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(ALGORITHM, getEncKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function hashMasterPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export async function verifyMasterPassword(inputPassword: string): Promise<boolean> {
  if (!inputPassword) return false;
  const supabase = getGdtAdminSupabase();
  const { data } = await supabase
    .from('gdt_system_settings')
    .select('master_password_hash')
    .eq('id', 1)
    .maybeSingle();

  const storedHash = data?.master_password_hash;

  // এখনো ওয়েবসাইট থেকে বদলানো না হয়ে থাকলে .env-এর প্রাথমিক পাসওয়ার্ড (12345678) চেক করবে
  if (!storedHash) {
    const initialPass = process.env.GDT_INITIAL_MASTER_PASSWORD || '12345678';
    return inputPassword === initialPass;
  }

  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHashHex] = parts;
  const derivedHex = crypto.scryptSync(inputPassword, salt, 64).toString('hex');

  const a = Buffer.from(originalHashHex, 'hex');
  const b = Buffer.from(derivedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function maskEmail(email: string): string {
  if (!email) return 'সেট করা নেই';
  const [user, domain] = email.split('@');
  if (!domain) return '••••••••';
  const visible = user.slice(0, 2);
  return `${visible}••••@${domain}`;
}