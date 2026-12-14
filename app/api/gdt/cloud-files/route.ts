import { NextRequest, NextResponse } from 'next/server';
import * as zlib from 'zlib';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';

export const maxDuration = 60;

const CLOUD_REPORTS_BUCKET = 'dp-reports-cloud';

interface CloudFileRow {
  id: string;
  storage_path: string;
  report_date: string;
  site_name: string;
  file_name: string;
  file_format: 'pdf' | 'excel' | 'word' | 'other';
  file_size_bytes: number;
  worker_name: string | null;
  created_at: string;
}

function extractDateBounds(folderKey: string, fallbackCreatedAt?: string): {
  start: string;
  end: string;
  isRange: boolean;
} {
  const clean = String(folderKey || '').trim();
  const rangeMatch = clean.match(/^(\d{4}-\d{2}-\d{2})_to_(\d{4}-\d{2}-\d{2})$/);
  if (rangeMatch) {
    return { start: rangeMatch[1], end: rangeMatch[2], isRange: true };
  }
  const singleMatch = clean.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (singleMatch) {
    return { start: singleMatch[1], end: singleMatch[1], isRange: false };
  }
  const fb = String(fallbackCreatedAt || '').slice(0, 10) || '1970-01-01';
  return { start: fb, end: fb, isRange: false };
}

/* ---------------- PURE NODE PKZIP BUILDER (ZERO EXTERNAL DEPS) ---------------- */

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosDateTime(dt: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, dt.getUTCFullYear());
  const dosTime =
    ((dt.getUTCHours() & 0x1f) << 11) |
    ((dt.getUTCMinutes() & 0x3f) << 5) |
    ((dt.getUTCSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((dt.getUTCMonth() + 1) & 0x0f) << 5) |
    (dt.getUTCDate() & 0x1f);
  return { dosTime, dosDate };
}

function buildZipFromBuffers(entries: { zipPath: string; data: Buffer; mtime?: Date }[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const item of entries) {
    const rawData = item.data;
    const deflated = zlib.deflateRawSync(rawData);
    const useDeflate = deflated.length < rawData.length;
    const compData = useDeflate ? deflated : rawData;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(rawData);
    const nameBuf = Buffer.from(item.zipPath, 'utf8');
    const { dosTime, dosDate } = toDosDateTime(item.mtime || new Date());

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0x0800, 6);
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(dosTime, 10);
    localHdr.writeUInt16LE(dosDate, 12);
    localHdr.writeUInt32LE(checksum, 14);
    localHdr.writeUInt32LE(compData.length, 18);
    localHdr.writeUInt32LE(rawData.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    const cdHdr = Buffer.alloc(46);
    cdHdr.writeUInt32LE(0x02014b50, 0);
    cdHdr.writeUInt16LE(20, 4);
    cdHdr.writeUInt16LE(20, 6);
    cdHdr.writeUInt16LE(0x0800, 8);
    cdHdr.writeUInt16LE(method, 10);
    cdHdr.writeUInt16LE(dosTime, 12);
    cdHdr.writeUInt16LE(dosDate, 14);
    cdHdr.writeUInt32LE(checksum, 16);
    cdHdr.writeUInt32LE(compData.length, 20);
    cdHdr.writeUInt32LE(rawData.length, 24);
    cdHdr.writeUInt16LE(nameBuf.length, 28);
    cdHdr.writeUInt16LE(0, 30);
    cdHdr.writeUInt16LE(0, 32);
    cdHdr.writeUInt16LE(0, 34);
    cdHdr.writeUInt16LE(0, 36);
    cdHdr.writeUInt32LE(0, 38);
    cdHdr.writeUInt32LE(offset, 42);

    localParts.push(localHdr, nameBuf, compData);
    centralParts.push(cdHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + compData.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

async function removeFilesFromStorageAndDb(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  rows: CloudFileRow[]
): Promise<{ deletedCount: number; freedBytes: number }> {
  if (!rows || rows.length === 0) return { deletedCount: 0, freedBytes: 0 };

  const storagePaths = rows.map((r) => r.storage_path).filter(Boolean);
  const dbIds = rows.map((r) => r.id).filter(Boolean);
  const freedBytes = rows.reduce((s, r) => s + (Number(r.file_size_bytes) || 0), 0);

  // Remove from Supabase Storage in safe batches of 100
  for (let i = 0; i < storagePaths.length; i += 100) {
    const chunk = storagePaths.slice(i, i + 100);
    await supabase.storage.from(CLOUD_REPORTS_BUCKET).remove(chunk);
  }

  // Remove from index table in safe batches of 200
  for (let i = 0; i < dbIds.length; i += 200) {
    const chunk = dbIds.slice(i, i + 200);
    const { error } = await supabase.from('gdt_cloud_files').delete().in('id', chunk);
    if (error) throw error;
  }

  return { deletedCount: dbIds.length, freedBytes };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const fromDate = (req.nextUrl.searchParams.get('fromDate') || '').trim();
    const toDate = (req.nextUrl.searchParams.get('toDate') || '').trim();
    const siteName = (req.nextUrl.searchParams.get('siteName') || 'ALL').trim();
    const workerName = (req.nextUrl.searchParams.get('workerName') || 'ALL').trim();
    const format = (req.nextUrl.searchParams.get('format') || 'ALL').toLowerCase().trim();
    const folderType = (req.nextUrl.searchParams.get('folderType') || 'ALL').toUpperCase().trim();
    const search = (req.nextUrl.searchParams.get('search') || '').trim().toLowerCase();

    const { data, error } = await supabase
      .from('gdt_cloud_files')
      .select('*')
      .order('report_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(2000);

    if (error) throw error;

    const allFiles = (data || []) as CloudFileRow[];

    const totalStorageBytes = allFiles.reduce(
      (sum, f) => sum + (Number(f.file_size_bytes) || 0),
      0
    );
    const availableSites = Array.from(new Set(allFiles.map((f) => f.site_name).filter(Boolean))).sort();
    const availableWorkers = Array.from(
      new Set(allFiles.map((f) => String(f.worker_name || '').trim()).filter(Boolean))
    ).sort();

    const filtered = allFiles.filter((f) => {
      const bounds = extractDateBounds(f.report_date, f.created_at);

      if (folderType === 'DAILY' && bounds.isRange) return false;
      if (folderType === 'RANGE' && !bounds.isRange) return false;

      if (fromDate && bounds.end < fromDate) return false;
      if (toDate && bounds.start > toDate) return false;

      if (siteName !== 'ALL' && f.site_name !== siteName) return false;
      if (workerName !== 'ALL' && (f.worker_name || '') !== workerName) return false;
      if (format !== 'all' && f.file_format !== format) return false;

      if (search) {
        const hit =
          f.file_name.toLowerCase().includes(search) ||
          f.report_date.toLowerCase().includes(search) ||
          f.site_name.toLowerCase().includes(search) ||
          String(f.worker_name || '').toLowerCase().includes(search);
        if (!hit) return false;
      }

      return true;
    });

    const filteredBytes = filtered.reduce((sum, f) => sum + (Number(f.file_size_bytes) || 0), 0);

    return NextResponse.json(
      {
        ok: true,
        files: filtered,
        stats: {
          total_files_all: allFiles.length,
          total_bytes_all: totalStorageBytes,
          filtered_files: filtered.length,
          filtered_bytes: filteredBytes,
        },
        available_sites: availableSites,
        available_workers: availableWorkers,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load cloud archive files.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { action, masterPassword, payload } = body || {};
    const supabase = getGdtAdminSupabase();

    // 1. SINGLE FILE SIGNED DOWNLOAD URL
    if (action === 'get_signed_url') {
      const storagePath = String(payload?.storage_path || '').trim();
      const fileName = String(payload?.file_name || 'report').trim();
      if (!storagePath) {
        return NextResponse.json({ error: 'Storage path is required.' }, { status: 400 });
      }

      const { data: signed, error } = await supabase.storage
        .from(CLOUD_REPORTS_BUCKET)
        .createSignedUrl(storagePath, 300, { download: fileName });

      if (error || !signed?.signedUrl) {
        throw new Error(error?.message || 'Could not generate download link.');
      }

      return NextResponse.json({
        ok: true,
        signed_url: signed.signedUrl,
        file_name: fileName,
      });
    }

    // 2. DOWNLOAD SELECTED FILES OR AN ENTIRE DATE/RANGE FOLDER AS ZIP
    if (action === 'download_zip') {
      const fileIds: string[] = Array.isArray(payload?.ids)
        ? payload.ids.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];
      const folderKey = String(payload?.folder_key || '').trim();
      const siteName = String(payload?.site_name || 'ALL').trim();
      const workerName = String(payload?.worker_name || 'ALL').trim();

      let q = supabase.from('gdt_cloud_files').select('*').limit(300);
      if (fileIds.length > 0) {
        q = q.in('id', fileIds);
      } else if (folderKey) {
        q = q.eq('report_date', folderKey);
        if (siteName !== 'ALL') q = q.eq('site_name', siteName);
        if (workerName !== 'ALL') q = q.eq('worker_name', workerName);
      } else {
        return NextResponse.json(
          { error: 'Provide either selected file IDs or a folder key to download as ZIP.' },
          { status: 400 }
        );
      }

      const { data: targetRows, error: qErr } = await q;
      if (qErr) throw qErr;

      const rows = (targetRows || []) as CloudFileRow[];
      if (rows.length === 0) {
        return NextResponse.json({ error: 'No matching cloud files found.' }, { status: 404 });
      }

      const zipEntries: { zipPath: string; data: Buffer; mtime?: Date }[] = [];
      let totalRawBytes = 0;

      for (const row of rows) {
        const { data: blob, error: dlErr } = await supabase.storage
          .from(CLOUD_REPORTS_BUCKET)
          .download(row.storage_path);
        if (dlErr || !blob) continue;

        const buf = Buffer.from(await blob.arrayBuffer());
        totalRawBytes += buf.length;
        if (totalRawBytes > 90 * 1024 * 1024) {
          return NextResponse.json(
            {
              error:
                'Selected files exceed 90 MB ZIP limit. Please download fewer files or one date folder at a time.',
            },
            { status: 400 }
          );
        }

        zipEntries.push({
          zipPath: row.storage_path.replace(/^\/+/, ''),
          data: buf,
          mtime: row.created_at ? new Date(row.created_at) : new Date(),
        });
      }

      if (zipEntries.length === 0) {
        return NextResponse.json(
          { error: 'Files could not be read from cloud storage.' },
          { status: 404 }
        );
      }

      const zipBuffer = buildZipFromBuffers(zipEntries);
      const zipLabel = folderKey
        ? `DP_Reports_${folderKey}${siteName !== 'ALL' ? `_${siteName}` : ''}.zip`
        : `DP_Reports_Selected_${zipEntries.length}_Files.zip`;
      const safeDownloadName = zipLabel.replace(/[^a-zA-Z0-9._-]+/g, '_');

      return new NextResponse(new Uint8Array(zipBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
          'Content-Length': String(zipBuffer.length),
          'Cache-Control': 'no-store',
        },
      });
    }

    // DESTRUCTIVE ACTIONS REQUIRE EXPLICIT CONFIRMATION + SUPER ADMIN OR MASTER PASSWORD
    if (
      action === 'delete_selected' ||
      action === 'delete_folder' ||
      action === 'delete_date_range' ||
      action === 'delete_all_filtered'
    ) {
      if (payload?.confirmed !== true) {
        return NextResponse.json(
          { error: 'Explicit user confirmation is required before deleting cloud files.' },
          { status: 400 }
        );
      }

      let authorizedToDelete = Boolean(auth.isSuperAdmin);
      if (!authorizedToDelete && masterPassword) {
        authorizedToDelete = await verifyGlobalMasterPassword(String(masterPassword));
      }
      if (!authorizedToDelete) {
        return NextResponse.json(
          { error: 'Admin permission or Common Master Password is required to delete cloud files.' },
          { status: 403 }
        );
      }

      // 3A. DELETE SELECTED FILES (OR SELECT ALL CHECKED)
      if (action === 'delete_selected') {
        const ids: string[] = Array.isArray(payload?.ids)
          ? payload.ids.map((x: any) => String(x || '').trim()).filter(Boolean)
          : [];
        if (ids.length === 0) {
          return NextResponse.json(
            { error: 'Select at least one cloud file to delete.' },
            { status: 400 }
          );
        }

        const { data: rows, error } = await supabase
          .from('gdt_cloud_files')
          .select('*')
          .in('id', ids);
        if (error) throw error;

        const res = await removeFilesFromStorageAndDb(supabase, (rows || []) as CloudFileRow[]);
        return NextResponse.json({
          ok: true,
          deleted_count: res.deletedCount,
          freed_bytes: res.freedBytes,
          message: `Deleted ${res.deletedCount} cloud file(s) and freed ${(
            res.freedBytes /
            1024 /
            1024
          ).toFixed(2)} MB of server storage.`,
        });
      }

      // 3B. DELETE SINGLE DATE / RANGE FOLDER (OPTIONAL SITE OR PC SCOPE)
      if (action === 'delete_folder') {
        const folderKey = String(payload?.folder_key || '').trim();
        const siteName = String(payload?.site_name || 'ALL').trim();
        const workerName = String(payload?.worker_name || 'ALL').trim();
        if (!folderKey) {
          return NextResponse.json({ error: 'Folder date key is required.' }, { status: 400 });
        }

        let q = supabase.from('gdt_cloud_files').select('*').eq('report_date', folderKey);
        if (siteName !== 'ALL') q = q.eq('site_name', siteName);
        if (workerName !== 'ALL') q = q.eq('worker_name', workerName);

        const { data: rows, error } = await q.limit(1000);
        if (error) throw error;

        const res = await removeFilesFromStorageAndDb(supabase, (rows || []) as CloudFileRow[]);
        return NextResponse.json({
          ok: true,
          deleted_count: res.deletedCount,
          freed_bytes: res.freedBytes,
          message: `Deleted folder "${folderKey}" (${res.deletedCount} file(s), freed ${(
            res.freedBytes /
            1024 /
            1024
          ).toFixed(2)} MB).`,
        });
      }

      // 3C. DELETE BY DATE RANGE (FROM -> TO, OPTIONAL SITE / PC / FORMAT SCOPE)
      if (action === 'delete_date_range') {
        const rawFrom = String(payload?.from_date || '').split('T')[0].trim();
        const rawTo = String(payload?.to_date || '').split('T')[0].trim();
        const siteName = String(payload?.site_name || 'ALL').trim();
        const workerName = String(payload?.worker_name || 'ALL').trim();
        const format = String(payload?.format || 'ALL').toLowerCase().trim();
        const includeRangeFolders = Boolean(payload?.include_range_folders);

        if (!/^\d{4}-\d{2}-\d{2}$/.test(rawFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(rawTo)) {
          return NextResponse.json(
            { error: 'Valid From Date and To Date (YYYY-MM-DD) are required.' },
            { status: 400 }
          );
        }

        const fromD = rawFrom <= rawTo ? rawFrom : rawTo;
        const toD = rawFrom <= rawTo ? rawTo : rawFrom;

        const { data: allRows, error } = await supabase
          .from('gdt_cloud_files')
          .select('*')
          .limit(3000);
        if (error) throw error;

        const matched = ((allRows || []) as CloudFileRow[]).filter((f) => {
          const bounds = extractDateBounds(f.report_date, f.created_at);
          if (bounds.isRange && !includeRangeFolders) return false;
          const insideRange = bounds.start >= fromD && bounds.end <= toD;
          if (!insideRange) return false;
          if (siteName !== 'ALL' && f.site_name !== siteName) return false;
          if (workerName !== 'ALL' && (f.worker_name || '') !== workerName) return false;
          if (format !== 'all' && f.file_format !== format) return false;
          return true;
        });

        const res = await removeFilesFromStorageAndDb(supabase, matched);
        return NextResponse.json({
          ok: true,
          deleted_count: res.deletedCount,
          freed_bytes: res.freedBytes,
          message: `Deleted ${res.deletedCount} cloud file(s) from ${fromD} to ${toD} (freed ${(
            res.freedBytes /
            1024 /
            1024
          ).toFixed(2)} MB).`,
        });
      }

      // 3D. DELETE ALL MATCHING CURRENT FILTER
      if (action === 'delete_all_filtered') {
        const fromDate = String(payload?.from_date || '').trim();
        const toDate = String(payload?.to_date || '').trim();
        const siteName = String(payload?.site_name || 'ALL').trim();
        const workerName = String(payload?.worker_name || 'ALL').trim();
        const format = String(payload?.format || 'ALL').toLowerCase().trim();
        const folderType = String(payload?.folder_type || 'ALL').toUpperCase().trim();

        const { data: allRows, error } = await supabase
          .from('gdt_cloud_files')
          .select('*')
          .limit(3000);
        if (error) throw error;

        const matched = ((allRows || []) as CloudFileRow[]).filter((f) => {
          const bounds = extractDateBounds(f.report_date, f.created_at);
          if (folderType === 'DAILY' && bounds.isRange) return false;
          if (folderType === 'RANGE' && !bounds.isRange) return false;
          if (fromDate && bounds.end < fromDate) return false;
          if (toDate && bounds.start > toDate) return false;
          if (siteName !== 'ALL' && f.site_name !== siteName) return false;
          if (workerName !== 'ALL' && (f.worker_name || '') !== workerName) return false;
          if (format !== 'all' && f.file_format !== format) return false;
          return true;
        });

        const res = await removeFilesFromStorageAndDb(supabase, matched);
        return NextResponse.json({
          ok: true,
          deleted_count: res.deletedCount,
          freed_bytes: res.freedBytes,
          message: `Deleted all ${res.deletedCount} matching cloud file(s) (freed ${(
            res.freedBytes /
            1024 /
            1024
          ).toFixed(2)} MB).`,
        });
      }
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Cloud file operation failed.' },
      { status: 500 }
    );
  }
}