import { NextRequest, NextResponse } from 'next/server';
import zlib from 'zlib';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';
import {
  BUCKET_NAME,
  getTodayGmt6,
  pruneExpiredBackups,
  restoreSnapshotToDatabase,
  runDatabaseBackupJob,
} from '@/lib/dbBackupServer';

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    if (!auth.isSuperAdmin) {
      return NextResponse.json({ error: 'Super Admin access required.' }, { status: 403 });
    }

    const supabase = getGdtAdminSupabase();
    const downloadId = (req.nextUrl.searchParams.get('downloadId') || '').trim();
    const siteBackup = req.nextUrl.searchParams.get('siteBackup') === '1';

    // ১. নির্দিষ্ট ডাটাবেজ ব্যাকআপ ফাইল (.json.gz) ডাউনলোড
    if (downloadId) {
      const { data: row, error: findErr } = await supabase
        .from('database_backups')
        .select('backup_name, storage_path')
        .eq('id', downloadId)
        .maybeSingle();

      if (findErr || !row) {
        return NextResponse.json({ error: 'Backup record not found.' }, { status: 404 });
      }

      const { data: blob, error: dlErr } = await supabase.storage
        .from(BUCKET_NAME)
        .download(row.storage_path);

      if (dlErr || !blob) {
        return NextResponse.json(
          { error: dlErr?.message || 'Failed to download backup file from storage.' },
          { status: 500 }
        );
      }

      const arrayBuf = await blob.arrayBuffer();
      return new NextResponse(arrayBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/gzip',
          'Content-Disposition': `attachment; filename="${row.backup_name}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    // ২. GitHub থেকে ১-ক্লিক Full Site Source Code (.zip) ডাউনলোড
    if (siteBackup) {
      const { data: settingsRow } = await supabase
        .from('backup_settings')
        .select('github_repo')
        .eq('id', 1)
        .maybeSingle();

      const repoSlug = (process.env.GITHUB_REPO || settingsRow?.github_repo || '')
        .trim()
        .replace(/^https?:\/\/github\.com\//i, '')
        .replace(/\.git$/i, '')
        .replace(/^\/+|\/+$/g, '');

      const ghToken = (process.env.GITHUB_BACKUP_TOKEN || '').trim();

      if (!repoSlug || !repoSlug.includes('/')) {
        return NextResponse.json(
          {
            error:
              'GitHub Repository (owner/repo) is not configured. Save it in Site Backup settings or set GITHUB_REPO in environment variables.',
          },
          { status: 400 }
        );
      }

      const ghHeaders: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Distribution-System-Backup',
      };
      if (ghToken) {
        ghHeaders['Authorization'] = `Bearer ${ghToken}`;
      }

      const ghRes = await fetch(`https://api.github.com/repos/${repoSlug}/zipball`, {
        headers: ghHeaders,
        redirect: 'follow',
        cache: 'no-store',
      });

      if (!ghRes.ok) {
        return NextResponse.json(
          {
            error:
              ghRes.status === 404 || ghRes.status === 401
                ? 'GitHub denied access. For private repositories, set GITHUB_BACKUP_TOKEN (with repo scope) in Vercel & .env.local.'
                : `GitHub API returned status ${ghRes.status}.`,
          },
          { status: ghRes.status }
        );
      }

      const zipBuf = await ghRes.arrayBuffer();
      const safeRepoName = repoSlug.replace('/', '_');
      const fileName = `Site_Source_${safeRepoName}_${getTodayGmt6()}.zip`;

      return new NextResponse(zipBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${fileName}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    // ৩. ব্যাকআপ সেন্টারের সব তথ্য লোড
    const [{ data: backups, error: bErr }, { data: settingsRow }] = await Promise.all([
      supabase
        .from('database_backups')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase.from('backup_settings').select('*').eq('id', 1).maybeSingle(),
    ]);

    if (bErr) throw bErr;

    const totalSizeBytes = (backups || []).reduce(
      (sum: number, b: any) => sum + (Number(b.file_size_bytes) || 0),
      0
    );

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: getTodayGmt6(),
        backups: backups || [],
        total_size_bytes: totalSizeBytes,
        settings: settingsRow || {
          id: 1,
          auto_backup_enabled: true,
          backup_time_gmt6: '02:00',
          retention_days: 14,
          include_logs_tables: false,
          github_repo: '',
          last_auto_backup_date: null,
          last_auto_backup_at: null,
        },
        github_env_configured: {
          has_token: Boolean(process.env.GITHUB_BACKUP_TOKEN),
          env_repo: process.env.GITHUB_REPO || '',
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load backup center.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    if (!auth.isSuperAdmin) {
      return NextResponse.json({ error: 'Super Admin access required.' }, { status: 403 });
    }

    const body = await req.json();
    const { action, payload, masterPassword } = body || {};
    const supabase = getGdtAdminSupabase();

    // ১. ম্যানুয়াল ব্যাকআপ তৈরি
    if (action === 'create_backup') {
      const { data: settingsRow } = await supabase
        .from('backup_settings')
        .select('include_logs_tables, retention_days')
        .eq('id', 1)
        .maybeSingle();

      const includeLogs =
        payload?.include_logs_tables !== undefined
          ? Boolean(payload.include_logs_tables)
          : Boolean(settingsRow?.include_logs_tables);

      const saved = await runDatabaseBackupJob({
        backupType: 'manual',
        includeLogs,
        notes: payload?.notes ? String(payload.notes).trim() : 'Manual full database backup',
        createdById: auth.userId,
        createdByName: auth.userName,
        createdByEmail: auth.userEmail,
      });

      const pruned = await pruneExpiredBackups(Number(settingsRow?.retention_days) || 14);

      return NextResponse.json({
        ok: true,
        backup: saved,
        pruned_count: pruned,
        message: `Backup created (${saved.total_rows.toLocaleString()} rows across ${saved.table_count} tables).`,
      });
    }

    // ২. ব্যাকআপ সেটিংস সেভ
    if (action === 'save_settings') {
      const autoEnabled = Boolean(payload?.auto_backup_enabled);
      const backupTime = String(payload?.backup_time_gmt6 || '02:00').trim();
      const retentionDays = Math.max(
        1,
        Math.min(365, parseInt(String(payload?.retention_days ?? 14), 10) || 14)
      );
      const includeLogs = Boolean(payload?.include_logs_tables);
      const githubRepo = String(payload?.github_repo || '').trim();

      const { error } = await supabase.from('backup_settings').upsert(
        [
          {
            id: 1,
            auto_backup_enabled: autoEnabled,
            backup_time_gmt6: backupTime,
            retention_days: retentionDays,
            include_logs_tables: includeLogs,
            github_repo: githubRepo || null,
            updated_by_name: auth.userName,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id' }
      );
      if (error) throw error;

      return NextResponse.json({
        ok: true,
        message: 'Backup schedule & retention settings saved!',
      });
    }

    // ৩. ১-ক্লিক রিস্টোর
    if (action === 'restore_backup') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      if (String(payload?.confirm_text || '').trim().toUpperCase() !== 'RESTORE') {
        return NextResponse.json(
          { error: 'Please type RESTORE in uppercase to confirm.' },
          { status: 400 }
        );
      }

      await runDatabaseBackupJob({
        backupType: 'pre_restore',
        includeLogs: false,
        notes: 'Automatic safety snapshot before database restore',
        createdById: auth.userId,
        createdByName: auth.userName,
        createdByEmail: auth.userEmail,
      });

      let snapshotObj: any = null;

      if (payload?.backup_id) {
        const { data: row, error: findErr } = await supabase
          .from('database_backups')
          .select('storage_path')
          .eq('id', payload.backup_id)
          .maybeSingle();
        if (findErr || !row) {
          return NextResponse.json({ error: 'Selected backup not found.' }, { status: 404 });
        }

        const { data: blob, error: dlErr } = await supabase.storage
          .from(BUCKET_NAME)
          .download(row.storage_path);
        if (dlErr || !blob) {
          throw new Error(dlErr?.message || 'Failed to download backup file for restore.');
        }

        const buf = Buffer.from(await blob.arrayBuffer());
        const jsonStr = zlib.gunzipSync(buf).toString('utf8');
        snapshotObj = JSON.parse(jsonStr);
      } else if (payload?.uploaded_base64) {
        const rawBuf = Buffer.from(String(payload.uploaded_base64), 'base64');
        const isGzip = rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b;
        const jsonStr = isGzip ? zlib.gunzipSync(rawBuf).toString('utf8') : rawBuf.toString('utf8');
        snapshotObj = JSON.parse(jsonStr);
      } else {
        return NextResponse.json(
          { error: 'Select a cloud backup or upload a .json.gz backup file.' },
          { status: 400 }
        );
      }

      const restoreRes = await restoreSnapshotToDatabase(snapshotObj);

      return NextResponse.json({
        ok: true,
        ...restoreRes,
        message: `Restored ${restoreRes.restoredRows.toLocaleString()} row(s) across ${restoreRes.restoredTables} table(s). (Pre-restore safety backup was saved automatically.)`,
      });
    }

    // ৪. একটি ব্যাকআপ ডিলিট
    if (action === 'delete_backup') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      const backupId = String(payload?.backup_id || '').trim();
      const { data: row } = await supabase
        .from('database_backups')
        .select('id, storage_path')
        .eq('id', backupId)
        .maybeSingle();

      if (!row) {
        return NextResponse.json({ error: 'Backup not found.' }, { status: 404 });
      }

      if (row.storage_path) {
        await supabase.storage.from(BUCKET_NAME).remove([row.storage_path]);
      }
      await supabase.from('database_backups').delete().eq('id', row.id);

      return NextResponse.json({ ok: true, message: 'Backup deleted permanently.' });
    }

    // ৫. সব ব্যাকআপ একসাথে ডিলিট
    if (action === 'delete_all_backups') {
      const validPwd = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!validPwd) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }

      if (String(payload?.confirm_text || '').trim().toUpperCase() !== 'DELETE ALL') {
        return NextResponse.json(
          { error: 'Type DELETE ALL in uppercase to confirm.' },
          { status: 400 }
        );
      }

      const { data: allRows } = await supabase
        .from('database_backups')
        .select('id, storage_path');

      const paths = (allRows || []).map((r: any) => r.storage_path).filter(Boolean);
      if (paths.length > 0) {
        await supabase.storage.from(BUCKET_NAME).remove(paths);
      }

      await supabase.from('database_backups').delete().not('id', 'is', null);

      return NextResponse.json({
        ok: true,
        deleted_count: (allRows || []).length,
        message: `Deleted all ${(allRows || []).length} backup(s) from storage and database.`,
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Backup operation failed.' },
      { status: 500 }
    );
  }
}