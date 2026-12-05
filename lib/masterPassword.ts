import bcrypt from 'bcryptjs';
import { getGdtAdminSupabase } from '@/lib/gdtServer';

export const GLOBAL_MASTER_MODULE = 'global_master';

function isBcryptHash(val: string): boolean {
  return /^\$2[aby]\$\d{2}\$.{53}$/.test(val);
}

export async function getGlobalMasterPasswordStatus(): Promise<{
  configured: boolean;
  updated_at: string | null;
  updated_by_email: string | null;
}> {
  const supabase = getGdtAdminSupabase();
  const { data } = await supabase
    .from('master_passwords')
    .select('password, updated_at, updated_by_email')
    .eq('module_name', GLOBAL_MASTER_MODULE)
    .maybeSingle();

  return {
    configured: Boolean(data?.password),
    updated_at: data?.updated_at || null,
    updated_by_email: data?.updated_by_email || null,
  };
}

export async function verifyGlobalMasterPassword(inputPassword: string): Promise<boolean> {
  const cleanInput = String(inputPassword || '');
  if (!cleanInput) return false;

  const supabase = getGdtAdminSupabase();

  let { data: row } = await supabase
    .from('master_passwords')
    .select('module_name, password')
    .eq('module_name', GLOBAL_MASTER_MODULE)
    .maybeSingle();

  // ফলব্যাক: global_master না থাকলে holiday_settings থেকে পড়ে নেওয়া
  if (!row?.password) {
    const { data: legacy } = await supabase
      .from('master_passwords')
      .select('module_name, password')
      .eq('module_name', 'holiday_settings')
      .maybeSingle();
    row = legacy || null;
  }

  if (!row?.password) return false;

  const stored = String(row.password);

  if (isBcryptHash(stored)) {
    try {
      return bcrypt.compareSync(cleanInput, stored);
    } catch {
      return false;
    }
  }

  // পুরনো প্লেইন টেক্সট মিললে সাথে সাথে bcrypt হ্যাশে আপগ্রেড
  if (cleanInput === stored) {
    try {
      const hashed = bcrypt.hashSync(cleanInput, bcrypt.genSaltSync(10));
      await supabase.from('master_passwords').upsert(
        [
          {
            module_name: GLOBAL_MASTER_MODULE,
            password: hashed,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'module_name' }
      );
    } catch {
      // আপগ্রেড ব্যর্থ হলেও যাচাই সফল থাকবে
    }
    return true;
  }

  return false;
}

export async function changeGlobalMasterPassword(params: {
  currentPassword: string;
  newPassword: string;
  updatedByEmail: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const { currentPassword, newPassword, updatedByEmail } = params;

  const status = await getGlobalMasterPasswordStatus();
  if (status.configured) {
    const validCurrent = await verifyGlobalMasterPassword(currentPassword);
    if (!validCurrent) {
      return { ok: false, error: 'Current Master Password is incorrect!' };
    }
  }

  const cleanNew = String(newPassword || '').trim();
  if (cleanNew.length < 6) {
    return { ok: false, error: 'New Master Password must be at least 6 characters long.' };
  }

  const supabase = getGdtAdminSupabase();
  const hashed = bcrypt.hashSync(cleanNew, bcrypt.genSaltSync(10));

  const { error } = await supabase.from('master_passwords').upsert(
    [
      {
        module_name: GLOBAL_MASTER_MODULE,
        password: hashed,
        updated_at: new Date().toISOString(),
        updated_by_email: updatedByEmail || null,
      },
    ],
    { onConflict: 'module_name' }
  );

  if (error) {
    return { ok: false, error: error.message || 'Failed to update Master Password.' };
  }

  return { ok: true };
}