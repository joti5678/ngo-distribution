import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { pruneExpiredBackups, runDatabaseBackupJob } from '@/lib/dbBackupServer';

export const maxDuration = 60;

function getNowGmt6Info() {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  const hh = String(nowGmt6.getUTCHours()).padStart(2, '0');
  const mi = String(nowGmt6.getUTCMinutes()).padStart(2, '0');
  return {
    dateStr: `${yyyy}-${mm}-${dd}`,
    hhmm: `${hh}:${mi}`,
  };
}

export async function GET(req: NextRequest) {
  try {
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    const authHeader = req.headers.get('authorization') || '';
    const querySecret = req.nextUrl.searchParams.get('secret') || '';

    if (cronSecret) {
      const bearer = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
      if (bearer !== cronSecret && querySecret !== cronSecret) {
        return NextResponse.json({ error: 'Unauthorized cron call.' }, { status: 401 });
      }
    }

    const supabase = getGdtAdminSupabase();
    const { data: settings } = await supabase
      .from('backup_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (!settings || !settings.auto_backup_enabled) {
      return NextResponse.json({ ok: true, skipped: true, reason: 'Auto backup is paused.' });
    }

    const { dateStr, hhmm } = getNowGmt6Info();
    const forceRun = req.nextUrl.searchParams.get('force') === '1';

    if (!forceRun && settings.last_auto_backup_date === dateStr) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: `Auto backup already completed for ${dateStr}.`,
      });
    }

    const scheduledTime = String(settings.backup_time_gmt6 || '02:00').trim();
    if (!forceRun && hhmm < scheduledTime) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: `Waiting for scheduled time ${scheduledTime} GMT+6 (now ${hhmm}).`,
      });
    }

    const saved = await runDatabaseBackupJob({
      backupType: 'auto',
      includeLogs: Boolean(settings.include_logs_tables),
      notes: `Scheduled daily auto-backup (${dateStr} GMT+6)`,
      createdByName: 'Auto Scheduler',
    });

    await supabase
      .from('backup_settings')
      .update({
        last_auto_backup_date: dateStr,
        last_auto_backup_at: new Date().toISOString(),
      })
      .eq('id', 1);

    const pruned = await pruneExpiredBackups(Number(settings.retention_days) || 14);

    return NextResponse.json({
      ok: true,
      backup_id: saved.id,
      backup_name: saved.backup_name,
      total_rows: saved.total_rows,
      pruned_count: pruned,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Scheduled auto-backup failed.' },
      { status: 500 }
    );
  }
}