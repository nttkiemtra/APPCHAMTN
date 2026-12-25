import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import { AnswerKeyData, ExamTemplate } from '../types';
import { createDefaultFirstOptionKey } from './omr';
import {
  buildTemplateFileSlug,
  formatTemplateRangeSummary,
  getP2DisplayQuestionNumber,
  getP3DisplayInfo,
  getP4DisplayInfo,
  getTemplateQuestionPlan
} from './questionNumbering';

function normText(val: unknown): string {
  return String(val ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

function normalizeChoiceABCD(val: unknown): string | null {
  const s = String(val ?? '').trim().toUpperCase();
  return ['A', 'B', 'C', 'D'].includes(s) ? s : null;
}

function normalizeDS(val: unknown): 'Đ' | 'S' | null {
  const s = String(val ?? '').trim().toUpperCase();
  if (['Đ', 'D', 'T', 'TRUE', 'ĐÚNG', 'DUNG', '1'].includes(s)) return 'Đ';
  if (['S', 'F', 'FALSE', 'SAI', '0'].includes(s)) return 'S';
  return null;
}

function parseP2ComboString(raw: string): Record<string, string> | null {
  const cleaned = raw.trim().toUpperCase();
  const out: Record<string, string> = {};
  const subs = ['a', 'b', 'c', 'd'];

  const pairRegex = /([ABCD])\s*[:=\-]\s*(ĐÚNG|DUNG|SAI|Đ|D|S|T|F)/gi;
  let m: RegExpExecArray | null;
  while ((m = pairRegex.exec(cleaned)) !== null) {
    const subKey = m[1].toLowerCase();
    const ds = normalizeDS(m[2]);
    if (ds) out[subKey] = ds;
  }
  if (Object.keys(out).length > 0) return out;

  const tokens = cleaned.replace(/[^ĐDSTF]/g, '').split('');
  if (tokens.length === 4) {
    subs.forEach((sub, idx) => {
      const ds = normalizeDS(tokens[idx]);
      if (ds) out[sub] = ds;
    });
    if (Object.keys(out).length === 4) return out;
  }

  return null;
}

function detectPartFromLabel(label: string): 1 | 2 | 3 | 4 | null {
  const n = normText(label);
  if (!n) return null;
  if (/\b(phan\s*4|phan\s*iv|p4|iv|dien\s*khuyet|tra\s*loi\s*ngan)\b/.test(n)) return 4;
  if (/\b(phan\s*3|phan\s*iii|p3|iii|ghep\s*noi)\b/.test(n)) return 3;
  if (/\b(phan\s*2|phan\s*ii|p2|ii|dung\s*sai|d\/s)\b/.test(n)) return 2;
  if (/\b(phan\s*1|phan\s*i|p1|i|trac\s*nghiem)\b/.test(n)) return 1;
  return null;
}

export interface ParsedAnswerKeySpreadsheet {
  keys: Record<string, AnswerKeyData>;
  codeCount: number;
  entryCount: number;
}

interface ParsedQuestionRef {
  qNum: number;
  subIdx: number | null; // 1..4 when written as "15.2" or "15-2"
  subKey: string | null; // 'a'..'d' when written as "13a"
}

function parseQuestionCell(rawCell: string): ParsedQuestionRef | null {
  const cleaned = rawCell
    .replace(/^(câu|cau|cặp|cap|ý|y|q)\s*/i, '')
    .trim();

  // Matches "15.2", "15-2", "15/2", "15 (2)"
  const dotMatch = cleaned.match(/^(\d+)\s*(?:[./\-]|\(\s*)([1-4])\)?$/);
  if (dotMatch) {
    return { qNum: Number(dotMatch[1]), subIdx: Number(dotMatch[2]), subKey: null };
  }

  // Matches "13a", "13 a", "13.a"
  const alphaMatch = cleaned.match(/^(\d+)\s*[.)\-]?\s*([a-dA-D])\)?$/);
  if (alphaMatch) {
    return { qNum: Number(alphaMatch[1]), subIdx: null, subKey: alphaMatch[2].toLowerCase() };
  }

  // Plain integer "12"
  const intMatch = cleaned.match(/^(\d+)$/);
  if (intMatch) {
    return { qNum: Number(intMatch[1]), subIdx: null, subKey: null };
  }

  return null;
}

/**
 * Resolves either sequential display question numbers (e.g., P2: 13a, P3: 15.1, P4: 16.1)
 * OR legacy relative indices (e.g., P2: 1a, P3: 1, P4: 1) back into internal 1-based slots.
 */
function resolveInternalIndex(
  part: 1 | 2 | 3 | 4,
  ref: ParsedQuestionRef,
  template: ExamTemplate
): number | null {
  const plan = getTemplateQuestionPlan(template);

  if (part === 1) {
    return ref.qNum >= 1 && ref.qNum <= plan.p1Count ? ref.qNum : null;
  }

  if (part === 2) {
    if (plan.p2Count <= 0) return null;
    if (ref.qNum >= plan.p2Start && ref.qNum <= plan.p2End) {
      return ref.qNum - plan.p2Start + 1;
    }
    if (ref.qNum >= 1 && ref.qNum <= plan.p2Count) {
      return ref.qNum;
    }
    return null;
  }

  if (part === 3) {
    if (plan.p3Count <= 0) return null;
    if (plan.p3Grouped && ref.subIdx !== null && ref.qNum >= plan.p3Start && ref.qNum <= plan.p3End) {
      const idx = (ref.qNum - plan.p3Start) * 4 + ref.subIdx;
      return idx >= 1 && idx <= plan.p3Count ? idx : null;
    }
    if (plan.p3Grouped && ref.subKey !== null && ref.qNum >= plan.p3Start && ref.qNum <= plan.p3End) {
      const subIdx = ['a', 'b', 'c', 'd'].indexOf(ref.subKey) + 1;
      const idx = (ref.qNum - plan.p3Start) * 4 + subIdx;
      return idx >= 1 && idx <= plan.p3Count ? idx : null;
    }
    if (!plan.p3Grouped && ref.qNum >= plan.p3Start && ref.qNum <= plan.p3End) {
      return ref.qNum - plan.p3Start + 1;
    }
    if (ref.qNum >= 1 && ref.qNum <= plan.p3Count) {
      return ref.qNum;
    }
    return null;
  }

  // part === 4
  if (plan.p4Count <= 0) return null;
  if (plan.p4Grouped && ref.subIdx !== null && ref.qNum >= plan.p4Start && ref.qNum <= plan.p4End) {
    const idx = (ref.qNum - plan.p4Start) * 4 + ref.subIdx;
    return idx >= 1 && idx <= plan.p4Count ? idx : null;
  }
  if (plan.p4Grouped && ref.subKey !== null && ref.qNum >= plan.p4Start && ref.qNum <= plan.p4End) {
    const subIdx = ['a', 'b', 'c', 'd'].indexOf(ref.subKey) + 1;
    const idx = (ref.qNum - plan.p4Start) * 4 + subIdx;
    return idx >= 1 && idx <= plan.p4Count ? idx : null;
  }
  if (!plan.p4Grouped && ref.qNum >= plan.p4Start && ref.qNum <= plan.p4End) {
    return ref.qNum - plan.p4Start + 1;
  }
  if (ref.qNum >= 1 && ref.qNum <= plan.p4Count) {
    return ref.qNum;
  }
  return null;
}

function assignAnswerCell(
  target: AnswerKeyData,
  part: 1 | 2 | 3 | 4,
  ref: ParsedQuestionRef,
  rawAnswer: unknown,
  template: ExamTemplate
): boolean {
  const internalIdx = resolveInternalIndex(part, ref, template);
  if (internalIdx === null) return false;
  const isP4Bubbles =
    template.p4Mode === 'bubbles' || Boolean(template.learnedConfig?.p4BubbleCoords?.length);
  const str = String(rawAnswer ?? '').trim();
  if (!str) return false;

  if (part === 1) {
    const ch = normalizeChoiceABCD(str);
    if (ch) {
      target.p1[internalIdx] = ch;
      return true;
    }
  } else if (part === 2) {
    if (!target.p2[internalIdx]) target.p2[internalIdx] = { a: 'Đ', b: 'S', c: 'Đ', d: 'S' };
    if (ref.subKey && ['a', 'b', 'c', 'd'].includes(ref.subKey)) {
      const ds = normalizeDS(str);
      if (ds) {
        target.p2[internalIdx][ref.subKey] = ds;
        return true;
      }
    } else {
      const combo = parseP2ComboString(str);
      if (combo) {
        target.p2[internalIdx] = { ...target.p2[internalIdx], ...combo };
        return true;
      }
    }
  } else if (part === 3) {
    const ch = normalizeChoiceABCD(str);
    if (ch) {
      if (!target.p3) target.p3 = {};
      target.p3[internalIdx] = ch;
      return true;
    }
  } else if (part === 4) {
    if (!target.p4) target.p4 = {};
    if (isP4Bubbles) {
      const ch = normalizeChoiceABCD(str);
      if (ch) {
        target.p4[internalIdx] = ch;
        return true;
      }
    } else {
      target.p4[internalIdx] = str;
      return true;
    }
  }
  return false;
}

/**
 * Parses an Excel (.xlsx/.xls) or CSV answer key file into a multi-code map.
 * Supports:
 *  1. Wide multi-code matrix: columns [Phần?, Câu, Ghi chú?, 101, 102, 103...]
 *  2. Vertical table: columns [Mã đề, Phần?, Câu, Đáp án]
 *  Accepts both sequential numbering (13a, 14b, 15.1, 16.1) and legacy relative numbering (1a, 2b, 1).
 */
export async function parseAnswerKeySpreadsheet(
  file: File,
  template: ExamTemplate
): Promise<ParsedAnswerKeySpreadsheet> {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Tệp Excel/CSV không có dữ liệu.');
  }
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (rows.length < 2) {
    throw new Error('Tệp đáp án cần ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu.');
  }

  // Locate actual header row (skipping optional merged title/subtitle rows at top)
  let headerIdx = 0;
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const cells = (rows[r] || []).map(normText);
    const hasPhanOrMa = cells.some(
      c => c === 'phan' || c === 'part' || c === 'ma de' || c === 'made'
    );
    const hasCau = cells.some(c => c === 'cau' || c === 'cau hoi' || c === 'stt' || c === 'q');
    if (hasCau && (hasPhanOrMa || cells.length >= 3)) {
      headerIdx = r;
      break;
    }
  }

  const headerRow = (rows[headerIdx] || []).map(c => String(c ?? '').trim());
  const headerNorm = headerRow.map(normText);

  const partCol = headerNorm.findIndex(h => h === 'phan' || h === 'part');
  const qCol = headerNorm.findIndex(
    h => h === 'cau' || h === 'cau hoi' || h === 'stt' || h === 'q' || h.includes('cau ')
  );
  const noteCol = headerNorm.findIndex(
    h => h.includes('ghi chu') || h.includes('noi dung') || h.includes('mo ta') || h === 'note' || h === 'loai'
  );
  const codeCol = headerNorm.findIndex(h => h === 'ma de' || h === 'made' || h === 'code');
  const ansCol = headerNorm.findIndex(h => h === 'dap an' || h === 'dapan' || h === 'answer');

  const resultKeys: Record<string, AnswerKeyData> = {};
  let entryCount = 0;

  const ensureCode = (code: string): AnswerKeyData => {
    const clean = code.trim();
    if (!resultKeys[clean]) {
      resultKeys[clean] = createDefaultFirstOptionKey(template);
    }
    return resultKeys[clean];
  };

  if (codeCol !== -1 && ansCol !== -1 && qCol !== -1) {
    let activePart: 1 | 2 | 3 | 4 = 1;
    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const rawCode = String(row[codeCol] ?? '').trim();
      if (!rawCode) continue;

      if (partCol !== -1) {
        const dp = detectPartFromLabel(String(row[partCol] ?? ''));
        if (dp) activePart = dp;
      }

      const ref = parseQuestionCell(String(row[qCol] ?? '').trim());
      if (!ref) continue;

      if (assignAnswerCell(ensureCode(rawCode), activePart, ref, row[ansCol], template)) {
        entryCount++;
      }
    }
  } else {
    const codeCols: Array<{ colIdx: number; code: string }> = [];
    headerRow.forEach((rawH, c) => {
      if (c === partCol || c === qCol || c === noteCol) return;
      const cleaned = rawH.replace(/^(mã\s*đề|ma\s*de|đề|de)\s*/i, '').trim();
      if (!cleaned) return;
      const n = normText(cleaned);
      if (n.includes('ghi chu') || n.includes('noi dung') || n.includes('huong dan') || n.includes('note')) return;
      if (/^[a-zA-Z0-9_-]{1,8}$/.test(cleaned)) {
        codeCols.push({ colIdx: c, code: cleaned });
      }
    });

    if (codeCols.length === 0) {
      throw new Error(
        'Không nhận diện được cột Mã đề (ví dụ: 101, 102, 103). Hãy tải file mẫu Excel để xem đúng định dạng.'
      );
    }

    const effectiveQCol = qCol !== -1 ? qCol : partCol !== -1 ? partCol + 1 : 0;
    let activePart: 1 | 2 | 3 | 4 = 1;

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const partCellRaw = partCol !== -1 ? String(row[partCol] ?? '').trim() : '';
      if (partCellRaw) {
        const dp = detectPartFromLabel(partCellRaw);
        if (dp) activePart = dp;
      }
      const qCellRaw = String(row[effectiveQCol] ?? '').trim();
      if (!qCellRaw) continue;

      const sectionFromQ = detectPartFromLabel(qCellRaw);
      if (sectionFromQ && !/\d+\s*(?:[./\-][1-4]|[a-d])?$/i.test(qCellRaw.replace(/phần\s*\d+/i, '').trim())) {
        activePart = sectionFromQ;
        continue;
      }

      const ref = parseQuestionCell(qCellRaw);
      if (!ref) continue;

      codeCols.forEach(({ colIdx, code }) => {
        if (assignAnswerCell(ensureCode(code), activePart, ref, row[colIdx], template)) {
          entryCount++;
        }
      });
    }
  }

  const codeCount = Object.keys(resultKeys).length;
  if (codeCount === 0 || entryCount === 0) {
    throw new Error('Không tìm thấy đáp án hợp lệ khớp cấu trúc mẫu phiếu đang chọn.');
  }

  return { keys: resultKeys, codeCount, entryCount };
}

interface PartPalette {
  badgeFill: string;
  badgeText: string;
  rowEven: string;
  rowOdd: string;
  groupAlt: string;
}

const PART_PALETTES: Record<1 | 2 | 3 | 4, PartPalette> = {
  1: {
    badgeFill: 'FFDBEAFE',
    badgeText: 'FF1E3A8A',
    rowEven: 'FFEFF6FF',
    rowOdd: 'FFFFFFFF',
    groupAlt: 'FFEFF6FF'
  },
  2: {
    badgeFill: 'FFA7F3D0',
    badgeText: 'FF065F46',
    rowEven: 'FFECFDF5',
    rowOdd: 'FFFFFFFF',
    groupAlt: 'FFD1FAE5'
  },
  3: {
    badgeFill: 'FFFDE68A',
    badgeText: 'FF92400E',
    rowEven: 'FFFFFBEB',
    rowOdd: 'FFFFFFFF',
    groupAlt: 'FFFEF3C7'
  },
  4: {
    badgeFill: 'FFDDD6FE',
    badgeText: 'FF5B21B6',
    rowEven: 'FFF5F3FF',
    rowOdd: 'FFFFFFFF',
    groupAlt: 'FFEDE9FE'
  }
};

function makeBorder(
  topStyle: ExcelJS.BorderStyle,
  bottomStyle: ExcelJS.BorderStyle,
  topColor = 'FF94A3B8',
  bottomColor = 'FF94A3B8'
): Partial<ExcelJS.Borders> {
  return {
    top: { style: topStyle, color: { argb: topColor } },
    bottom: { style: bottomStyle, color: { argb: bottomColor } },
    left: { style: 'thin', color: { argb: 'FF94A3B8' } },
    right: { style: 'thin', color: { argb: 'FF94A3B8' } }
  };
}

/**
 * Generates a richly color-coded, framed, bordered Excel (.xlsx) answer key template
 * matching the EXACT structure and sequential question numbering of the selected ExamTemplate.
 */
export async function downloadSampleAnswerKeyExcel(
  template: ExamTemplate,
  existingCodes: string[],
  existingKeys?: Record<string, AnswerKeyData>
): Promise<void> {
  const codes = existingCodes.length > 0 ? existingCodes.slice(0, 10) : ['101', '102', '103'];
  const plan = getTemplateQuestionPlan(template);
  const totalCols = 3 + codes.length; // [Phần, Câu, Nội dung, ...codes]

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'OMR Smart Grader';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('DapAn', {
    views: [{ state: 'frozen', ySplit: 3 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
    }
  });

  // Set column widths cleanly
  sheet.columns = [
    { key: 'part', width: 9 },
    { key: 'q', width: 10 },
    { key: 'note', width: 24 },
    ...codes.map(code => ({ key: `code_${code}`, width: 11 }))
  ];

  // Row 1: Dark indigo banner title
  const titleRow = sheet.addRow([`BẢNG ĐÁP ÁN MẪU — ${template.name.toUpperCase()}`]);
  sheet.mergeCells(1, 1, 1, totalCols);
  titleRow.height = 28;
  const titleCell = sheet.getCell(1, 1);
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  titleCell.border = makeBorder('medium', 'thin', 'FF1E1B4B', 'FF312E81');

  // Row 2: Structure & sequential numbering subtitle
  const summaryText = `Cấu trúc: ${formatTemplateRangeSummary(template)} • Giữ nguyên cột "Phần" & "Câu" khi nhập lại vào app`;
  const subRow = sheet.addRow([summaryText]);
  sheet.mergeCells(2, 1, 2, totalCols);
  subRow.height = 22;
  const subCell = sheet.getCell(2, 1);
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF312E81' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  subCell.border = makeBorder('thin', 'medium', 'FF312E81', 'FF334155');

  // Row 3: Column headers
  const headerRow = sheet.addRow(['Phần', 'Câu', 'Loại câu / Ghi chú', ...codes]);
  headerRow.height = 24;
  for (let c = 1; c <= totalCols; c++) {
    const cell = headerRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0F172A' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF64748B' } },
      right: { style: 'thin', color: { argb: 'FF64748B' } }
    };
  }

  interface ExportRowSpec {
    part: 1 | 2 | 3 | 4;
    partCode: string;
    qLabel: string;
    note: string;
    values: string[];
    isSectionStart: boolean;
    isSectionEnd: boolean;
    isGroupStart: boolean;
    isGroupEnd: boolean;
    groupAltFlag: boolean;
  }

  const specs: ExportRowSpec[] = [];

  // Part I: Multiple Choice (1 .. p1Count)
  for (let q = 1; q <= plan.p1Count; q++) {
    specs.push({
      part: 1,
      partCode: 'P1',
      qLabel: `${q}`,
      note: 'Trắc nghiệm (A/B/C/D)',
      values: codes.map(code => existingKeys?.[code]?.p1?.[q] || 'A'),
      isSectionStart: q === 1,
      isSectionEnd: q === plan.p1Count,
      isGroupStart: q === 1,
      isGroupEnd: q === plan.p1Count,
      groupAltFlag: q % 2 === 0
    });
  }

  // Part II: True/False (p2Start .. p2End with a, b, c, d)
  for (let q = 1; q <= plan.p2Count; q++) {
    const dispQ = getP2DisplayQuestionNumber(q, template);
    ['a', 'b', 'c', 'd'].forEach((sub, si) => {
      specs.push({
        part: 2,
        partCode: 'P2',
        qLabel: `${dispQ}${sub}`,
        note: `Đúng/Sai — Câu ${dispQ} ý ${sub}`,
        values: codes.map(code => existingKeys?.[code]?.p2?.[q]?.[sub] || (si % 2 === 0 ? 'Đ' : 'S')),
        isSectionStart: q === 1 && si === 0,
        isSectionEnd: q === plan.p2Count && si === 3,
        isGroupStart: si === 0,
        isGroupEnd: si === 3,
        groupAltFlag: q % 2 === 0
      });
    });
  }

  // Part III: Matching (sequential starting right after P1+P2)
  for (let item = 1; item <= plan.p3Count; item++) {
    const info = getP3DisplayInfo(item, template);
    const isFirstInGroup = !plan.p3Grouped || (item - 1) % 4 === 0;
    const isLastInGroup = !plan.p3Grouped || item % 4 === 0 || item === plan.p3Count;
    const groupIdx = plan.p3Grouped ? Math.floor((item - 1) / 4) : item - 1;
    specs.push({
      part: 3,
      partCode: 'P3',
      qLabel: info.excelLabel,
      note: info.subIdx !== null ? `Ghép nối — Câu ${info.qNum} ý ${info.subIdx}` : `Ghép nối — Câu ${info.qNum}`,
      values: codes.map(code => existingKeys?.[code]?.p3?.[item] || 'A'),
      isSectionStart: item === 1,
      isSectionEnd: item === plan.p3Count,
      isGroupStart: isFirstInGroup,
      isGroupEnd: isLastInGroup,
      groupAltFlag: groupIdx % 2 === 1
    });
  }

  // Part IV: Fill-in / Short Answer (sequential starting right after P3)
  for (let item = 1; item <= plan.p4Count; item++) {
    const info = getP4DisplayInfo(item, template);
    const isFirstInGroup = !plan.p4Grouped || (item - 1) % 4 === 0;
    const isLastInGroup = !plan.p4Grouped || item % 4 === 0 || item === plan.p4Count;
    const groupIdx = plan.p4Grouped ? Math.floor((item - 1) / 4) : item - 1;
    specs.push({
      part: 4,
      partCode: 'P4',
      qLabel: info.excelLabel,
      note: plan.isP4Bubbles
        ? info.subIdx !== null
          ? `Điền khuyết tô — Câu ${info.qNum} ý ${info.subIdx}`
          : `Điền khuyết tô — Câu ${info.qNum}`
        : `Điền khuyết / Tự luận ngắn`,
      values: codes.map(code => {
        const val = existingKeys?.[code]?.p4?.[item];
        if (val && val.trim()) return val.trim();
        return plan.isP4Bubbles ? 'A' : 'RAM';
      }),
      isSectionStart: item === 1,
      isSectionEnd: item === plan.p4Count,
      isGroupStart: isFirstInGroup,
      isGroupEnd: isLastInGroup,
      groupAltFlag: groupIdx % 2 === 1
    });
  }

  // Write styled data rows
  specs.forEach(spec => {
    const pal = PART_PALETTES[spec.part];
    const row = sheet.addRow([spec.partCode, spec.qLabel, spec.note, ...spec.values]);
    row.height = 20;

    const topStyle: ExcelJS.BorderStyle = spec.isSectionStart
      ? 'medium'
      : spec.isGroupStart
      ? 'thin'
      : 'hair';
    const bottomStyle: ExcelJS.BorderStyle = spec.isSectionEnd
      ? 'medium'
      : spec.isGroupEnd
      ? 'thin'
      : 'hair';
    const topColor = spec.isSectionStart ? 'FF1E293B' : spec.isGroupStart ? 'FF64748B' : 'FFCBD5E1';
    const bottomColor = spec.isSectionEnd ? 'FF1E293B' : spec.isGroupEnd ? 'FF64748B' : 'FFCBD5E1';

    const rowBg = spec.part === 1 ? (spec.groupAltFlag ? pal.rowEven : pal.rowOdd) : spec.groupAltFlag ? pal.groupAlt : pal.rowEven;

    for (let c = 1; c <= totalCols; c++) {
      const cell = row.getCell(c);
      if (c === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pal.badgeFill } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: pal.badgeText } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (c === 2) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (c === 3) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
        cell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        const valUpper = String(cell.value ?? '').trim().toUpperCase();
        const textColor =
          spec.part === 2 && valUpper === 'Đ'
            ? 'FF047857'
            : spec.part === 2 && valUpper === 'S'
            ? 'FFBE123C'
            : 'FF0F172A';
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: textColor } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }

      cell.border = {
        top: { style: topStyle, color: { argb: topColor } },
        bottom: { style: bottomStyle, color: { argb: bottomColor } },
        left: { style: c === 1 || c === 4 ? 'medium' : 'thin', color: { argb: c === 1 || c === 4 ? 'FF334155' : 'FF94A3B8' } },
        right: { style: c === totalCols ? 'medium' : 'thin', color: { argb: c === totalCols ? 'FF334155' : 'FF94A3B8' } }
      };
    }
  });

  // Footer Legend Row
  const legendRow = sheet.addRow([
    'Ghi chú: Có thể thêm cột mã đề mới (vd: 104, 105...) bên phải • Giá trị hợp lệ: P1/P3/P4(tô) = A/B/C/D • P2 = Đ hoặc S • P4(chữ) = từ khóa.'
  ]);
  const lastRowNum = legendRow.number;
  sheet.mergeCells(lastRowNum, 1, lastRowNum, totalCols);
  legendRow.height = 24;
  const legendCell = sheet.getCell(lastRowNum, 1);
  legendCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
  legendCell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };
  legendCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  legendCell.border = makeBorder('thin', 'thin', 'FF94A3B8', 'FF94A3B8');

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Mau_Dap_An_${buildTemplateFileSlug(template)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
