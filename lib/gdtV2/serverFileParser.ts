import * as zlib from 'zlib';
import { ParsedSheetResult } from './types';
import { parseExcelWorkbookBuffer, parseRawGridToSheetResult } from './engine';

export interface ServerParsedFileResult {
  ok: boolean;
  fileName: string;
  fileType: 'excel' | 'word' | 'pdf' | 'unsupported';
  isScannedPdf?: boolean;
  error?: string;
  sheets: ParsedSheetResult[];
}

/* ---------------- DOCX (ZIP -> word/document.xml) PARSER ---------------- */

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

function extractZipEntryBuffer(zipBuf: Buffer, targetFileName: string): Buffer | null {
  let offset = 0;
  while (offset + 30 <= zipBuf.length) {
    const sig = zipBuf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;

    const flags = zipBuf.readUInt16LE(offset + 6);
    const compression = zipBuf.readUInt16LE(offset + 8);
    let compSize = zipBuf.readUInt32LE(offset + 18);
    const nameLen = zipBuf.readUInt16LE(offset + 26);
    const extraLen = zipBuf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const fileName = zipBuf.slice(nameStart, nameStart + nameLen).toString('utf8');
    const dataStart = nameStart + nameLen + extraLen;

    // Handle data descriptor bit (bit 3) when compressed size is 0 in local header
    if ((flags & 0x08) !== 0 && compSize === 0) {
      const nextSig = zipBuf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), dataStart);
      const cdSig = zipBuf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), dataStart);
      const endPos =
        nextSig >= 0 && cdSig >= 0
          ? Math.min(nextSig, cdSig)
          : nextSig >= 0
          ? nextSig
          : cdSig >= 0
          ? cdSig
          : zipBuf.length;
      const slice = zipBuf.slice(dataStart, endPos);
      if (fileName === targetFileName) {
        if (compression === 0) return slice;
        if (compression === 8) {
          try {
            return zlib.inflateRawSync(slice);
          } catch {
            return null;
          }
        }
      }
      offset = endPos;
      continue;
    }

    const dataEnd = dataStart + compSize;
    if (fileName === targetFileName) {
      const slice = zipBuf.slice(dataStart, dataEnd);
      if (compression === 0) return slice;
      if (compression === 8) return zlib.inflateRawSync(slice);
      return null;
    }

    offset = dataEnd;
  }

  // Fallback: locate via Central Directory
  const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const eocdIdx = zipBuf.lastIndexOf(eocdSig);
  if (eocdIdx < 0) return null;

  const cdOffset = zipBuf.readUInt32LE(eocdIdx + 16);
  const cdSize = zipBuf.readUInt32LE(eocdIdx + 12);
  let pos = cdOffset;
  const cdEnd = Math.min(zipBuf.length, cdOffset + cdSize);

  while (pos + 46 <= cdEnd) {
    if (zipBuf.readUInt32LE(pos) !== 0x02014b50) break;
    const compression = zipBuf.readUInt16LE(pos + 10);
    const compSize = zipBuf.readUInt32LE(pos + 20);
    const nameLen = zipBuf.readUInt16LE(pos + 28);
    const extraLen = zipBuf.readUInt16LE(pos + 30);
    const commentLen = zipBuf.readUInt16LE(pos + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(pos + 42);
    const fileName = zipBuf.slice(pos + 46, pos + 46 + nameLen).toString('utf8');

    if (fileName === targetFileName) {
      const lNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
      const lExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
      const dStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const slice = zipBuf.slice(dStart, dStart + compSize);
      if (compression === 0) return slice;
      if (compression === 8) return zlib.inflateRawSync(slice);
      return null;
    }

    pos += 46 + nameLen + extraLen + commentLen;
  }

  return null;
}

function parseDocxToGrid(buffer: Buffer): string[][] {
  const xmlBuf = extractZipEntryBuffer(buffer, 'word/document.xml');
  if (!xmlBuf) {
    throw new Error('Could not read word/document.xml from this Word (.docx) file.');
  }
  const xml = xmlBuf.toString('utf8');
  const grid: string[][] = [];

  const bodyMatch = xml.match(/<w:body[^>]*>([\s\S]*?)<\/w:body>/);
  const body = bodyMatch ? bodyMatch[1] : xml;

  const tokenRegex = /<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/g;
  let m: RegExpExecArray | null;

  while ((m = tokenRegex.exec(body)) !== null) {
    const block = m[0];
    if (block.startsWith('<w:tbl')) {
      const rowMatches = block.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
      for (const tr of rowMatches) {
        const cellMatches = tr.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
        const rowCells: string[] = [];
        for (const tc of cellMatches) {
          const texts = Array.from(tc.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)).map((x) =>
            decodeXmlEntities(x[1])
          );
          rowCells.push(texts.join('').replace(/\s+/g, ' ').trim());
        }
        if (rowCells.some(Boolean)) {
          grid.push(rowCells);
        }
      }
    } else {
      const texts = Array.from(block.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)).map((x) =>
        decodeXmlEntities(x[1])
      );
      const line = texts.join('').replace(/\s+/g, ' ').trim();
      if (!line) continue;

      const kv = line.match(
        /^(Manifest Name|Begin Date|End Date|Date|Distribution Period)\s*[:：]\s*(.+)$/i
      );
      if (kv) {
        grid.push([kv[1].trim(), kv[2].trim()]);
      } else {
        grid.push([line]);
      }
    }
  }

  return grid;
}

/* ---------------- COORDINATE-AWARE SSRS PDF PARSER ---------------- */

function unescapePdfLiteral(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    if (next === 'n') {
      out += ' ';
      i++;
    } else if (next === 'r') {
      out += ' ';
      i++;
    } else if (next === 't') {
      out += ' ';
      i++;
    } else if (next === 'b' || next === 'f') {
      i++;
    } else if (next === '(' || next === ')' || next === '\\') {
      out += next;
      i++;
    } else if (/[0-7]/.test(next)) {
      const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || '';
      out += String.fromCharCode(parseInt(oct, 8));
      i += oct.length;
    } else if (next === '\r' || next === '\n') {
      if (next === '\r' && raw[i + 2] === '\n') i += 2;
      else i++;
    } else {
      out += next;
      i++;
    }
  }
  return out;
}

function parseToUnicodeCMap(cmapText: string): Map<number, string> {
  const map = new Map<number, string>();

  const bfCharBlocks = cmapText.match(/beginbfchar([\s\S]*?)endbfchar/g) || [];
  for (const blk of bfCharBlocks) {
    const pairs = blk.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g);
    for (const p of pairs) {
      const src = parseInt(p[1], 16);
      const dstHex = p[2];
      let str = '';
      for (let i = 0; i < dstHex.length; i += 4) {
        const code = parseInt(dstHex.slice(i, i + 4), 16);
        if (!Number.isNaN(code)) str += String.fromCharCode(code);
      }
      if (str) map.set(src, str);
    }
  }

  const bfRangeBlocks = cmapText.match(/beginbfrange([\s\S]*?)endbfrange/g) || [];
  for (const blk of bfRangeBlocks) {
    const ranges = blk.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g);
    for (const r of ranges) {
      const start = parseInt(r[1], 16);
      const end = parseInt(r[2], 16);
      const dstStart = parseInt(r[3], 16);
      if (end - start <= 2048) {
        for (let code = start; code <= end; code++) {
          map.set(code, String.fromCharCode(dstStart + (code - start)));
        }
      }
    }
  }

  return map;
}

function decodePdfHexString(hexRaw: string, cmap: Map<number, string>): string {
  const clean = hexRaw.replace(/\s+/g, '');
  if (!clean) return '';

  // 4-hex-digit CID / UTF-16BE decoding (typical for SSRS Type0 CID fonts)
  if (clean.length % 4 === 0) {
    let fromCmap = '';
    let cmapHits = 0;
    let utf16 = '';
    for (let i = 0; i < clean.length; i += 4) {
      const code = parseInt(clean.slice(i, i + 4), 16);
      if (cmap.has(code)) {
        fromCmap += cmap.get(code)!;
        cmapHits++;
      } else if (code >= 32 && code <= 126) {
        fromCmap += String.fromCharCode(code);
      }
      if (code >= 32 && code <= 0xfffd) {
        utf16 += String.fromCharCode(code);
      }
    }
    if (cmapHits > 0) return fromCmap;
    if (utf16.trim()) return utf16;
  }

  let ascii = '';
  for (let i = 0; i < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16);
    if (code >= 32 && code <= 126) ascii += String.fromCharCode(code);
  }
  return ascii;
}

function isPdfFooterNoiseRow(cells: string[]): boolean {
  const joined = cells.join(' ').toLowerCase().trim();
  if (!joined) return true;
  if (
    joined.includes('partner signature') ||
    joined.includes('vendor signature') ||
    joined.includes('unhcr signature')
  ) {
    return true;
  }
  if (/^page\s*\d+\s*\/\s*\d+/i.test(joined)) return true;
  return false;
}

function parsePdfBufferToGrid(buffer: Buffer): { grid: string[][]; totalTextChars: number } {
  const latin = buffer.toString('latin1');
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;

  const decodedStreams: string[] = [];
  const mergedCMap = new Map<number, string>();

  let sm: RegExpExecArray | null;
  while ((sm = streamRegex.exec(latin)) !== null) {
    const rawSlice = Buffer.from(sm[1], 'latin1');
    let text = '';
    try {
      text = zlib.inflateSync(rawSlice).toString('latin1');
    } catch {
      try {
        text = zlib.inflateRawSync(rawSlice).toString('latin1');
      } catch {
        text = sm[1];
      }
    }

    if (text.includes('beginbfchar') || text.includes('beginbfrange')) {
      const cm = parseToUnicodeCMap(text);
      for (const [k, v] of cm.entries()) mergedCMap.set(k, v);
    }
    if (text.includes('BT') && (text.includes('Tj') || text.includes('TJ'))) {
      decodedStreams.push(text);
    }
  }

  const allGridRows: string[][] = [];
  let totalTextChars = 0;

  const opRegex =
    /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+T[dD]|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm|\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*Tj|<([0-9a-fA-F\s]+)>\s*Tj|\[([\s\S]*?)\]\s*TJ/g;

  for (const streamText of decodedStreams) {
    const tokens: { y: number; x: number; text: string }[] = [];
    const btRegex = /BT([\s\S]*?)ET/g;
    let btm: RegExpExecArray | null;

    while ((btm = btRegex.exec(streamText)) !== null) {
      const btBody = btm[1];
      let curX = 0;
      let curY = 0;

      opRegex.lastIndex = 0;
      let om: RegExpExecArray | null;
      while ((om = opRegex.exec(btBody)) !== null) {
        if (om[1] !== undefined && om[2] !== undefined) {
          curX += parseFloat(om[1]);
          curY += parseFloat(om[2]);
        } else if (om[7] !== undefined && om[8] !== undefined) {
          curX = parseFloat(om[7]);
          curY = parseFloat(om[8]);
        } else if (om[9] !== undefined) {
          const decoded = unescapePdfLiteral(om[9]);
          if (decoded.trim()) {
            tokens.push({ y: curY, x: curX, text: decoded });
            totalTextChars += decoded.trim().length;
          }
        } else if (om[10] !== undefined) {
          const decoded = decodePdfHexString(om[10], mergedCMap);
          if (decoded.trim()) {
            tokens.push({ y: curY, x: curX, text: decoded });
            totalTextChars += decoded.trim().length;
          }
        } else if (om[11] !== undefined) {
          const arrBody = om[11];
          const itemMatches = arrBody.matchAll(
            /\(([^)\\]*(?:\\.[^)\\]*)*)\)|<([0-9a-fA-F\s]+)>/g
          );
          let combined = '';
          for (const im of itemMatches) {
            if (im[1] !== undefined) combined += unescapePdfLiteral(im[1]);
            else if (im[2] !== undefined) combined += decodePdfHexString(im[2], mergedCMap);
          }
          if (combined.trim()) {
            tokens.push({ y: curY, x: curX, text: combined });
            totalTextChars += combined.trim().length;
          }
        }
      }
    }

    if (tokens.length === 0) continue;

    // Sort visually: top-to-bottom (Y descending), left-to-right (X ascending)
    tokens.sort((a, b) => b.y - a.y || a.x - b.x);

    const visualRows: { y: number; items: { x: number; text: string }[] }[] = [];
    for (const tok of tokens) {
      const last = visualRows[visualRows.length - 1];
      if (last && Math.abs(last.y - tok.y) <= 4.5) {
        last.items.push({ x: tok.x, text: tok.text });
      } else {
        visualRows.push({ y: tok.y, items: [{ x: tok.x, text: tok.text }] });
      }
    }

    for (const vr of visualRows) {
      vr.items.sort((a, b) => a.x - b.x);
      const cells: string[] = [];
      let estRightX: number | null = null;

      for (const it of vr.items) {
        const clean = it.text.replace(/\s+/g, ' ');
        if (cells.length > 0 && estRightX !== null && it.x - estRightX < 10) {
          cells[cells.length - 1] = `${cells[cells.length - 1]}${clean}`;
        } else {
          cells.push(clean.trim());
        }
        estRightX = it.x + clean.length * 4.4;
      }

      const cleanedCells = cells.map((c) => c.trim()).filter(Boolean);
      if (cleanedCells.length === 0 || isPdfFooterNoiseRow(cleanedCells)) continue;

      // Split single-cell "Manifest Name: XYZ" or "Begin Date: 14 Dec 2026" cleanly
      if (cleanedCells.length === 1) {
        const kv = cleanedCells[0].match(
          /^(Manifest Name|Begin Date|End Date|Date|Distribution Period)\s*[:：]\s*(.+)$/i
        );
        if (kv) {
          allGridRows.push([kv[1].trim(), kv[2].trim()]);
          continue;
        }
      }

      allGridRows.push(cleanedCells);
    }
  }

  return { grid: allGridRows, totalTextChars };
}

/* ---------------- MAIN ENTRYPOINT ---------------- */

export function parseUploadedGdtFile(buffer: Buffer, fileName: string): ServerParsedFileResult {
  const ext = (fileName.split('.').pop() || '').toLowerCase();

  try {
    if (ext === 'xlsx' || ext === 'xls') {
      const arrBuf = buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength
      ) as ArrayBuffer;
      const sheets = parseExcelWorkbookBuffer(arrBuf, fileName);
      if (sheets.length === 0) {
        return {
          ok: false,
          fileName,
          fileType: 'excel',
          error: 'No readable worksheet found in this Excel file.',
          sheets: [],
        };
      }
      return { ok: true, fileName, fileType: 'excel', sheets };
    }

    if (ext === 'docx') {
      const grid = parseDocxToGrid(buffer);
      if (grid.length === 0) {
        return {
          ok: false,
          fileName,
          fileType: 'word',
          error: 'No readable tables or text found in this Word (.docx) file.',
          sheets: [],
        };
      }
      const sheet = parseRawGridToSheetResult(grid, 'Word Document', fileName);
      sheet.isPrimaryCandidate = true;
      return { ok: true, fileName, fileType: 'word', sheets: [sheet] };
    }

    if (ext === 'pdf') {
      const { grid, totalTextChars } = parsePdfBufferToGrid(buffer);
      if (grid.length === 0 || totalTextChars < 12) {
        return {
          ok: false,
          fileName,
          fileType: 'pdf',
          isScannedPdf: true,
          error:
            'This PDF appears to be a scanned/image-only PDF (no selectable text layer). Please upload the digital GDT PDF or Excel (.xlsx) export instead.',
          sheets: [],
        };
      }
      const sheet = parseRawGridToSheetResult(grid, 'PDF Document', fileName);
      sheet.isPrimaryCandidate = true;
      return { ok: true, fileName, fileType: 'pdf', sheets: [sheet] };
    }

    return {
      ok: false,
      fileName,
      fileType: 'unsupported',
      error: `Unsupported file type ".${ext}". Supported formats: .xlsx, .xls, .docx, .pdf`,
      sheets: [],
    };
  } catch (err: any) {
    return {
      ok: false,
      fileName,
      fileType:
        ext === 'xlsx' || ext === 'xls'
          ? 'excel'
          : ext === 'docx'
          ? 'word'
          : ext === 'pdf'
          ? 'pdf'
          : 'unsupported',
      error: err?.message || 'Failed to parse uploaded report file.',
      sheets: [],
    };
  }
}