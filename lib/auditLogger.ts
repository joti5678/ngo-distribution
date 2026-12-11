import { getGdtAdminSupabase } from '@/lib/gdtServer';

export type AuditSeverity = 'INFO' | 'WARN' | 'CRITICAL';

export interface ParsedDeviceInfo {
  device_type: 'mobile' | 'tablet' | 'desktop';
  os: string;
  browser: string;
  label: string;
}

export interface AuditLogInput {
  event_type: string;
  severity?: AuditSeverity;
  actor_user_id?: string | null;
  actor_email?: string | null;
  actor_name?: string | null;
  target_user_id?: string | null;
  target_email?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  summary: string;
  metadata?: Record<string, any> | null;
}

export function parseUserAgent(rawUa?: string | null): ParsedDeviceInfo {
  const ua = String(rawUa || '').trim();
  const low = ua.toLowerCase();

  let os = 'Unknown OS';
  if (low.includes('windows nt 10') || low.includes('windows nt 11')) os = 'Windows 10/11';
  else if (low.includes('windows')) os = 'Windows';
  else if (low.includes('android')) os = 'Android';
  else if (low.includes('iphone')) os = 'iPhone (iOS)';
  else if (low.includes('ipad')) os = 'iPad (iPadOS)';
  else if (low.includes('mac os x') || low.includes('macintosh')) os = 'macOS';
  else if (low.includes('linux')) os = 'Linux';

  let browser = 'Unknown Browser';
  if (low.includes('edg/')) browser = 'Edge';
  else if (low.includes('opr/') || low.includes('opera')) browser = 'Opera';
  else if (low.includes('chrome/') && !low.includes('edg/')) browser = 'Chrome';
  else if (low.includes('firefox/')) browser = 'Firefox';
  else if (low.includes('safari/') && !low.includes('chrome/')) browser = 'Safari';

  let device_type: ParsedDeviceInfo['device_type'] = 'desktop';
  if (low.includes('ipad') || low.includes('tablet')) {
    device_type = 'tablet';
  } else if (low.includes('mobile') || low.includes('android') || low.includes('iphone')) {
    device_type = 'mobile';
  }

  const label =
    browser === 'Unknown Browser' && os === 'Unknown OS'
      ? ua.slice(0, 48) || 'Unknown Device'
      : `${browser} on ${os}`;

  return { device_type, os, browser, label };
}

export function formatGmt6LogTimestamp(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return String(iso);
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const min = String(shifted.getUTCMinutes()).padStart(2, '0');
  const sec = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${sec} GMT+6`;
}

export function formatLogLine(entry: {
  created_at?: string | null;
  severity?: string | null;
  event_type?: string | null;
  actor_email?: string | null;
  target_email?: string | null;
  ip_address?: string | null;
  device_label?: string | null;
  summary?: string | null;
}): string {
  const ts = formatGmt6LogTimestamp(entry.created_at);
  const sev = String(entry.severity || 'INFO').toUpperCase().padEnd(8, ' ');
  const evt = String(entry.event_type || 'EVENT').toUpperCase();
  const parts = [
    `[${ts}]`,
    `[${sev.trim()}]`,
    `[${evt}]`,
    entry.actor_email ? `actor=${entry.actor_email}` : null,
    entry.target_email && entry.target_email !== entry.actor_email
      ? `target=${entry.target_email}`
      : null,
    `ip=${entry.ip_address || 'unknown'}`,
    `device="${String(entry.device_label || 'Unknown').replace(/"/g, "'")}"`,
    `msg="${String(entry.summary || '').replace(/"/g, "'")}"`,
  ].filter(Boolean);
  return parts.join(' ');
}

/**
 * Safe append-only audit writer.
 * Never throws (so login / admin flows never fail even if the SQL table is not created yet).
 */
export async function writeSecurityAuditLog(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  input: AuditLogInput
): Promise<void> {
  try {
    const parsed = parseUserAgent(input.user_agent);
    await supabase.from('security_audit_logs').insert([
      {
        event_type: String(input.event_type || 'EVENT').slice(0, 64),
        severity: input.severity || 'INFO',
        actor_user_id: input.actor_user_id || null,
        actor_email: input.actor_email || null,
        actor_name: input.actor_name || null,
        target_user_id: input.target_user_id || null,
        target_email: input.target_email || null,
        ip_address: input.ip_address ? String(input.ip_address).slice(0, 100) : null,
        user_agent: input.user_agent ? String(input.user_agent).slice(0, 300) : null,
        device_label: parsed.label,
        summary: String(input.summary || '').slice(0, 500),
        metadata: input.metadata || null,
        created_at: new Date().toISOString(),
      },
    ]);
  } catch {
    // Graceful no-op if security_audit_logs table is not yet created
  }
}