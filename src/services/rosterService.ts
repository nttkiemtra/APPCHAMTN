import * as XLSX from 'xlsx';
import { GradedRecord } from '../types';

export interface RosterEntry {
  sbd: string;
  name: string;
  className?: string;
}

const STORAGE_PREFIX = 'omr_roster_v1::';

function getStorageKey(accountKey: string, sessionId: string): string {
  const acc = (accountKey || 'guest').trim().toLowerCase() || 'guest';
  const sess = (sessionId || 'default').trim() || 'default';
  return `${STORAGE_PREFIX}${acc}::${sess}`;
}

export function normalizeSbdKey(raw?: string | null): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function stripLeadingZeros(normSbd: string): string {
  if (!/^\d+$/.test(normSbd)) return normSbd;
  const stripped = normSbd.replace(/^0+/, '');
  return stripped || '0';
}

export function loadSessionRoster(accountKey: string, sessionId: string): RosterEntry[] {
  if (!sessionId || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getStorageKey(accountKey, sessionId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e: any) => e && typeof e.sbd === 'string' && typeof e.name === 'string')
      .map((e: any) => ({
        sbd: e.sbd.trim(),
        name: e.name.trim(),
        className: typeof e.className === 'string' && e.className.trim() ? e.className.trim() : undefined
      }))
      .filter(e => e.sbd && e.name);
  } catch {
    return [];
  }
}

export function saveSessionRoster(accountKey: string, sessionId: string, entries: RosterEntry[]): void {
  if (!sessionId || typeof window === 'undefined') return;
  try {
    const key = getStorageKey(accountKey, sessionId);
    if (entries.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(entries.slice(0, 5000)));
    }
  } catch (err) {
    console.warn('Roster localStorage save note:', err);
  }
}

export function clearSessionRoster(accountKey: string, sessionId: string): void {
  if (!sessionId || typeof window === 'undefined') return;
  try {
    localStorage.removeItem(getStorageKey(accountKey, sessionId));
  } catch {
    // Ignore
  }
}

export function matchStudentFromRoster(
  entries: RosterEntry[],
  rawSbd?: string | null,
  preferredClass?: string | null
): RosterEntry | null {
  if (!entries || entries.length === 0) return null;
  const target = normalizeSbdKey(rawSbd);
  if (!target || target === '---') return null;

  const targetNoZero = stripLeadingZeros(target);
  const prefCls = (preferredClass || '').trim().toLowerCase();

  let fallbackExact: RosterEntry | null = null;
  let fallbackNumeric: RosterEntry | null = null;

  for (const entry of entries) {
    const entryKey = normalizeSbdKey(entry.sbd);
    if (!entryKey) continue;
    const entryCls = (entry.className || '').trim().toLowerCase();
    const classMatches = Boolean(prefCls && entryCls && entryCls === prefCls);

    if (entryKey === target) {
      if (classMatches) return entry;
      if (!fallbackExact) fallbackExact = entry;
    } else if (stripLeadingZeros(entryKey) === targetNoZero && /^\d+$/.test(entryKey) && /^\d+$/.test(target)) {
      if (classMatches) return entry;
      if (!fallbackNumeric) fallbackNumeric = entry;
    }
  }

  return fallbackExact || fallbackNumeric;
}

export function isGenericStudentName(name?: string | null): boolean {
  const s = (name || '').trim();
  if (!s) return true;
  return (
    /^Học sinh(\s+\(?L\u1ed7i\)?|\s+#?\d+)?$/i.test(s) ||
    /^HS\s+SBD\b/i.test(s) ||
    /^Trang[_\s-]+\d+/i.test(s) ||
    /\.(jpe?g|png|pdf|webp)$/i.test(s) ||
    /_Trang_\d+/i.test(s)
  );
}

export function applyRosterToRecords(
  records: GradedRecord[],
  entries: RosterEntry[],
  sessionId: string
): { updatedRecords: GradedRecord[]; matchedCount: number } {
  let matchedCount = 0;
  const updatedRecords = records.map(rec => {
    if (rec.sessionId !== sessionId) return rec;
    const matched = matchStudentFromRoster(entries, rec.studentId, rec.className);
    if (!matched) return rec;
    const nextClass =
      matched.className && (!rec.className || rec.className === 'Chưa rõ lớp')
        ? matched.className
        : rec.className;
    if (rec.studentName === matched.name && rec.className === nextClass) {
      return rec;
    }
    matchedCount++;
    return {
      ...rec,
      studentName: matched.name,
      className: nextClass,
      syncStatus: 'pending' as const,
      syncedToCloud: false
    };
  });
  return { updatedRecords, matchedCount };
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function rowsToRosterEntries(rows: unknown[][]): RosterEntry[] {
  if (!rows || rows.length === 0) return [];

  // Detect header row within first 10 rows
  let headerRowIdx = -1;
  let sbdCol = -1;
  let nameCol = -1;
  let lastNameCol = -1;
  let firstNameCol = -1;
  let classCol = -1;

  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const cells = rows[r] || [];
    let foundSbd = -1;
    let foundName = -1;
    let foundLast = -1;
    let foundFirst = -1;
    let foundClass = -1;

    cells.forEach((cell, c) => {
      const h = normalizeHeader(cell);
      if (!h) return;
      if (
        foundSbd === -1 &&
        (h === 'sbd' ||
          h.includes('so bao danh') ||
          h === 'ma hs' ||
          h.includes('ma hoc sinh') ||
          h === 'mshs' ||
          h === 'student id' ||
          h === 'id')
      ) {
        foundSbd = c;
      } else if (
        foundName === -1 &&
        (h === 'ho va ten' || h === 'ho ten' || h === 'ten hs' || h === 'ten hoc sinh' || h === 'full name' || h === 'name')
      ) {
        foundName = c;
      } else if (foundLast === -1 && (h === 'ho dem' || h === 'ho lot' || h === 'ho' || h === 'last name')) {
        foundLast = c;
      } else if (foundFirst === -1 && (h === 'ten' || h === 'first name')) {
        foundFirst = c;
      } else if (foundClass === -1 && (h === 'lop' || h === 'lop hoc' || h === 'class')) {
        foundClass = c;
      }
    });

    if (foundSbd !== -1 && (foundName !== -1 || foundFirst !== -1)) {
      headerRowIdx = r;
      sbdCol = foundSbd;
      nameCol = foundName;
      lastNameCol = foundLast;
      firstNameCol = foundFirst;
      classCol = foundClass;
      break;
    }
  }

  // Fallback for headerless simple tables: [SBD, Họ tên, Lớp?]
  let startIdx = headerRowIdx + 1;
  if (headerRowIdx === -1) {
    startIdx = 0;
    sbdCol = 0;
    nameCol = 1;
    classCol = 2;
  }

  const dedupMap = new Map<string, RosterEntry>();

  for (let r = startIdx; r < rows.length; r++) {
    const row = rows[r] || [];
    const rawSbd = String(row[sbdCol] ?? '').trim();
    if (!rawSbd || /^(sbd|so bao danh|stt)$/i.test(normalizeHeader(rawSbd))) continue;

    let name = '';
    if (nameCol !== -1) {
      name = String(row[nameCol] ?? '').trim();
    } else if (firstNameCol !== -1) {
      const ln = lastNameCol !== -1 ? String(row[lastNameCol] ?? '').trim() : '';
      const fn = String(row[firstNameCol] ?? '').trim();
      name = [ln, fn].filter(Boolean).join(' ');
    }
    if (!name) continue;

    const className = classCol !== -1 ? String(row[classCol] ?? '').trim() : '';
    const dedupKey = `${normalizeSbdKey(rawSbd)}::${className.toLowerCase()}`;
    dedupMap.set(dedupKey, {
      sbd: rawSbd,
      name,
      ...(className ? { className } : {})
    });
  }

  return Array.from(dedupMap.values());
}

export async function parseRosterFile(file: File): Promise<RosterEntry[]> {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  return rowsToRosterEntries(rows);
}

export function parseRosterFromText(rawText: string): RosterEntry[] {
  const lines = (rawText || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  const rows = lines.map(line => {
    if (line.includes('\t')) return line.split('\t').map(c => c.trim());
    if (line.includes(';')) return line.split(';').map(c => c.trim());
    return line.split(',').map(c => c.trim());
  });
  return rowsToRosterEntries(rows);
}

export function downloadSampleRosterExcel(): void {
  const sampleRows = [
    ['SBD', 'Họ và tên', 'Lớp'],
    ['001', 'Nguyễn Minh Anh', '9A1'],
    ['002', 'Trần Hoàng Bảo', '9A1'],
    ['003', 'Lê Thu Hà', '9A2']
  ];
  const ws = XLSX.utils.aoa_to_sheet(sampleRows);
  ws['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 10 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DanhSachHS');
  XLSX.writeFile(wb, 'Mau_Danh_Sach_Hoc_Sinh_SBD.xlsx');
}
