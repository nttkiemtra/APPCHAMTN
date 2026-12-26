import JSZip from 'jszip';
import { ExamSession, GradedRecord } from '../types';
import { generateLmsCsv } from './lms';

export interface ArchiveImportResult {
  sessions: ExamSession[];
  records: GradedRecord[];
  sourceType: 'json' | 'zip_full' | 'zip_legacy';
}

interface ExportedRecordPayload extends GradedRecord {
  zipImagePath?: string;
}

function sanitizeFilePart(value: string): string {
  return (value || 'item')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_');
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result.map(s => s.trim());
}

function normalizeRecord(raw: any, fallbackSession: ExamSession): GradedRecord {
  const { zipImagePath: _ignored, ...rest } = raw || {};
  return {
    id: typeof rest.id === 'string' && rest.id.trim()
      ? rest.id
      : `IMP_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: typeof rest.timestamp === 'string' && rest.timestamp.trim()
      ? rest.timestamp
      : new Date().toLocaleString('vi-VN'),
    sessionId: typeof rest.sessionId === 'string' && rest.sessionId.trim()
      ? rest.sessionId
      : fallbackSession.id,
    sessionName: typeof rest.sessionName === 'string' && rest.sessionName.trim()
      ? rest.sessionName
      : fallbackSession.name,
    studentName: typeof rest.studentName === 'string' && rest.studentName.trim()
      ? rest.studentName
      : 'Học sinh',
    studentId: typeof rest.studentId === 'string' ? rest.studentId : '',
    className: typeof rest.className === 'string' && rest.className.trim()
      ? rest.className
      : fallbackSession.className,
    examCode: typeof rest.examCode === 'string' && rest.examCode.trim()
      ? rest.examCode
      : fallbackSession.defaultCode || '101',
    scoreP1: Number(rest.scoreP1) || 0,
    scoreP2: Number(rest.scoreP2) || 0,
    scoreP3: rest.scoreP3 !== undefined ? Number(rest.scoreP3) || 0 : undefined,
    scoreP4: rest.scoreP4 !== undefined ? Number(rest.scoreP4) || 0 : undefined,
    totalScore: Number(rest.totalScore) || 0,
    annotatedImgData: typeof rest.annotatedImgData === 'string' ? rest.annotatedImgData : undefined,
    breakdownP1: Array.isArray(rest.breakdownP1) ? rest.breakdownP1 : [],
    breakdownP2: Array.isArray(rest.breakdownP2) ? rest.breakdownP2 : [],
    breakdownP3: Array.isArray(rest.breakdownP3) ? rest.breakdownP3 : undefined,
    breakdownP4: Array.isArray(rest.breakdownP4) ? rest.breakdownP4 : undefined,
    aiFeedback: rest.aiFeedback,
    syncedToCloud: false,
    driveFileId: typeof rest.driveFileId === 'string' && rest.driveFileId.trim() ? rest.driveFileId.trim() : undefined,
    sheetFingerprint: typeof rest.sheetFingerprint === 'string' ? rest.sheetFingerprint : undefined
  };
}

function toAsciiSlug(value: string): string {
  return (value || 'item')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, m => (m === 'đ' ? 'd' : 'D'))
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_');
}

function formatScoreForFile(score: number): string {
  const num = Number.isFinite(score) ? score : 0;
  return num.toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
}

export interface ZipExportSummary {
  totalRecords: number;
  includedImages: number;
  missingImages: number;
}

/**
 * Exports target records + annotated exam images + CSV + full omr_data.json inside a single ZIP file,
 * automatically grouped into per-class folders with descriptive SBD/name/code/score filenames.
 */
export async function exportResultsZip(
  targetRecords: GradedRecord[],
  sessions: ExamSession[],
  activeSession: ExamSession
): Promise<ZipExportSummary> {
  const zip = new JSZip();
  const cleanSession = sanitizeFilePart(activeSession.name || 'Dot_Cham');
  const cleanClass = sanitizeFilePart(activeSession.className || 'Cac_Lop');
  const rootFolderName = `${cleanSession}_${cleanClass}`;
  const rootFolder = zip.folder(rootFolderName);

  // Group records by class for clean subfolder organization
  const byClass = new Map<string, GradedRecord[]>();
  targetRecords.forEach(rec => {
    const clsKey = (rec.className || 'Chua_Ro_Lop').trim() || 'Chua_Ro_Lop';
    const arr = byClass.get(clsKey) || [];
    arr.push(rec);
    byClass.set(clsKey, arr);
  });

  const usedPaths = new Set<string>();
  const exportedRecords: ExportedRecordPayload[] = [];
  const multipleClasses = byClass.size > 1;
  let includedImages = 0;
  let missingImages = 0;

  const sortedClasses = Array.from(byClass.keys()).sort((a, b) => a.localeCompare(b, 'vi'));
  for (const clsName of sortedClasses) {
    const clsRecords = byClass.get(clsName) || [];
    const safeClsFolder = `Lop_${sanitizeFilePart(clsName)}`;
    const clsFolder = rootFolder?.folder(safeClsFolder);

    clsRecords.forEach((rec, idxInClass) => {
      const cleanSbd = (rec.studentId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
      const prefix = cleanSbd ? `${cleanSbd}_` : `${String(idxInClass + 1).padStart(2, '0')}_`;
      const cleanName = toAsciiSlug(rec.studentName || 'HocSinh');
      const cleanCode = sanitizeFilePart(rec.examCode || '---');
      const scoreTag =
        rec.gradingStatus === 'error' ? 'LOI' : `${formatScoreForFile(rec.totalScore)}d`;

      const baseFileName = `${prefix}${cleanName}_Ma${cleanCode}_${scoreTag}`;
      let candidateName = `${baseFileName}.jpg`;
      let dedup = 2;
      while (usedPaths.has(`${safeClsFolder}/${candidateName}`)) {
        candidateName = `${baseFileName}_${dedup}.jpg`;
        dedup++;
      }
      usedPaths.add(`${safeClsFolder}/${candidateName}`);

      const imgRaw = typeof rec.annotatedImgData === 'string' ? rec.annotatedImgData.trim() : '';
      if (imgRaw && /^data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(imgRaw)) {
        const base64Data = imgRaw.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/i, '');
        clsFolder?.file(candidateName, base64Data, { base64: true });
        includedImages++;
        const { annotatedImgData: _omit, ...withoutImg } = rec;
        exportedRecords.push({
          ...withoutImg,
          zipImagePath: `${rootFolderName}/${safeClsFolder}/${candidateName}`
        });
      } else {
        missingImages++;
        exportedRecords.push({ ...rec });
      }
    });

    if (multipleClasses) {
      const clsCsv = generateLmsCsv(clsRecords, 'standard');
      clsFolder?.file(`BangDiem_${safeClsFolder}.csv`, clsCsv);
    }
  }

  const usedSessionIds = new Set(targetRecords.map(r => r.sessionId));
  const relevantSessions = sessions.filter(s => usedSessionIds.has(s.id));

  const metadataPayload = {
    app: 'OMR_AI_Smart_Grader',
    version: 2,
    exportedAt: new Date().toISOString(),
    sessions: relevantSessions.length > 0 ? relevantSessions : [activeSession],
    records: exportedRecords
  };
  rootFolder?.file('omr_data.json', JSON.stringify(metadataPayload, null, 2));

  const csvContent = generateLmsCsv(targetRecords, 'standard');
  rootFolder?.file(`BangDiem_${cleanSession}_${cleanClass}.csv`, csvContent);

  const blobContent = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blobContent);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Bai_Cham_${cleanSession}_${cleanClass}_${Date.now()}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return {
    totalRecords: targetRecords.length,
    includedImages,
    missingImages
  };
}

/**
 * Parses an uploaded .zip or .json archive (saved backup or ZIP export) back into sessions & graded records.
 */
export async function importArchiveFile(
  file: File,
  fallbackSession: ExamSession
): Promise<ArchiveImportResult> {
  const lowerName = file.name.toLowerCase();

  // 1. JSON Backup File
  if (lowerName.endsWith('.json') || file.type === 'application/json') {
    const rawText = await file.text();
    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error('Tệp .JSON không đúng định dạng hoặc bị hỏng.');
    }

    const rawSessions: ExamSession[] = Array.isArray(parsed?.sessions) ? parsed.sessions : [];
    const rawRecords: any[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.records)
        ? parsed.records
        : [];

    if (rawRecords.length === 0) {
      throw new Error('Không tìm thấy dữ liệu bài chấm nào trong tệp .JSON.');
    }

    return {
      sessions: rawSessions,
      records: rawRecords.map(r => normalizeRecord(r, fallbackSession)),
      sourceType: 'json'
    };
  }

  // 2. ZIP Archive File
  if (lowerName.endsWith('.zip') || file.type.includes('zip')) {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(file);
    } catch {
      throw new Error('Không thể giải nén tệp .ZIP. Vui lòng kiểm tra lại tệp đã chọn.');
    }

    // Check for embedded omr_data.json or backup .json inside the ZIP
    const jsonEntry =
      zip.file(/(^|\/)omr_data\.json$/i)[0] ||
      zip.file(/\.json$/i)[0];

    if (jsonEntry) {
      const jsonText = await jsonEntry.async('text');
      const parsed = JSON.parse(jsonText);
      const rawSessions: ExamSession[] = Array.isArray(parsed?.sessions) ? parsed.sessions : [];
      const rawRecords: any[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.records)
          ? parsed.records
          : [];

      const imageEntries = zip.file(/\.(jpe?g|png|webp)$/i);
      const restoredRecords: GradedRecord[] = [];

      for (const raw of rawRecords) {
        const rec = normalizeRecord(raw, fallbackSession);

        if (!rec.annotatedImgData && raw.zipImagePath) {
          const exactEntry = zip.file(raw.zipImagePath);
          const fallbackName = String(raw.zipImagePath).split('/').pop() || '';
          const matchedEntry =
            exactEntry ||
            imageEntries.find(entry => entry.name.endsWith(`/${fallbackName}`) || entry.name === fallbackName);

          if (matchedEntry) {
            const b64 = await matchedEntry.async('base64');
            const ext = matchedEntry.name.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
            rec.annotatedImgData = `data:image/${ext};base64,${b64}`;
          }
        }

        restoredRecords.push(rec);
      }

      if (restoredRecords.length > 0) {
        return {
          sessions: rawSessions,
          records: restoredRecords,
          sourceType: 'zip_full'
        };
      }
    }

    // Legacy ZIP fallback: parse CSV + pair with JPG/PNG images inside the ZIP
    const csvEntry = zip.file(/\.csv$/i)[0];
    const imageEntries = zip.file(/\.(jpe?g|png|webp)$/i);

    if (csvEntry) {
      const csvText = (await csvEntry.async('text')).replace(/^\uFEFF/, '');
      const lines = csvText
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);

      if (lines.length >= 2) {
        const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase());
        const findCol = (keywords: string[]) =>
          headers.findIndex(h => keywords.some(kw => h.includes(kw)));

        const idxTime = findCol(['thời gian', 'time']);
        const idxSession = findCol(['đợt chấm', 'session']);
        const idxClass = findCol(['lớp', 'class']);
        const idxSbd = findCol(['sbd', 'mã học sinh', 'username']);
        const idxName = findCol(['họ và tên', 'họ tên', 'full name']);
        const idxCode = findCol(['mã đề', 'exam code']);
        const idxP1 = findCol(['phần i', 'trắc nghiệm']);
        const idxP2 = findCol(['phần ii', 'đúng sai']);
        const idxP3 = findCol(['phần iii']);
        const idxP4 = findCol(['phần iv']);
        const idxTotal = findCol(['tổng điểm', 'điểm kiểm tra', 'điểm số', 'grade']);

        const usedImages = new Set<string>();
        const legacyRecords: GradedRecord[] = [];

        for (let i = 1; i < lines.length; i++) {
          const cols = parseCsvLine(lines[i]);
          if (cols.length < 3) continue;

          const studentName = (idxName >= 0 ? cols[idxName] : cols[5]) || `Học sinh #${i}`;
          const className = (idxClass >= 0 ? cols[idxClass] : cols[3]) || fallbackSession.className;
          const examCode = (idxCode >= 0 ? cols[idxCode] : cols[6]) || fallbackSession.defaultCode || '101';
          const studentId = idxSbd >= 0 ? cols[idxSbd] : '';
          const sessionName = (idxSession >= 0 ? cols[idxSession] : '') || fallbackSession.name;
          const timestamp = (idxTime >= 0 ? cols[idxTime] : '') || new Date().toLocaleString('vi-VN');
          const scoreP1 = idxP1 >= 0 ? parseFloat(cols[idxP1]) || 0 : 0;
          const scoreP2 = idxP2 >= 0 ? parseFloat(cols[idxP2]) || 0 : 0;
          const scoreP3 = idxP3 >= 0 ? parseFloat(cols[idxP3]) || 0 : 0;
          const scoreP4 = idxP4 >= 0 ? parseFloat(cols[idxP4]) || 0 : 0;
          const totalScore = idxTotal >= 0 ? parseFloat(cols[idxTotal]) || 0 : scoreP1 + scoreP2 + scoreP3 + scoreP4;

          const cleanStudent = sanitizeFilePart(studentName).toLowerCase();
          const cleanClass = sanitizeFilePart(className).toLowerCase();
          let matchedImg = imageEntries.find(
            img =>
              !usedImages.has(img.name) &&
              img.name.toLowerCase().includes(cleanStudent) &&
              img.name.toLowerCase().includes(`ma${examCode.toLowerCase()}`)
          );
          if (!matchedImg) {
            matchedImg = imageEntries.find(
              img =>
                !usedImages.has(img.name) &&
                img.name.toLowerCase().includes(cleanClass) &&
                img.name.toLowerCase().includes(cleanStudent)
            );
          }
          if (!matchedImg && imageEntries[i - 1] && !usedImages.has(imageEntries[i - 1].name)) {
            matchedImg = imageEntries[i - 1];
          }

          let annotatedImgData: string | undefined;
          if (matchedImg) {
            usedImages.add(matchedImg.name);
            const b64 = await matchedImg.async('base64');
            const ext = matchedImg.name.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
            annotatedImgData = `data:image/${ext};base64,${b64}`;
          }

          legacyRecords.push({
            id: `ZIP_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp,
            sessionId: fallbackSession.id,
            sessionName,
            studentName,
            studentId,
            className,
            examCode,
            scoreP1,
            scoreP2,
            scoreP3,
            scoreP4,
            totalScore,
            annotatedImgData,
            breakdownP1: [],
            breakdownP2: [],
            syncedToCloud: false
          });
        }

        if (legacyRecords.length > 0) {
          return {
            sessions: [],
            records: legacyRecords,
            sourceType: 'zip_legacy'
          };
        }
      }
    }

    // Edge case: ZIP containing only annotated JPG/PNG images (no JSON or CSV)
    if (imageEntries.length > 0) {
      const imgOnlyRecords: GradedRecord[] = [];
      for (let i = 0; i < imageEntries.length; i++) {
        const entry = imageEntries[i];
        const baseName = (entry.name.split('/').pop() || entry.name).replace(/\.[^/.]+$/, '');
        const codeMatch = baseName.match(/Ma(\d+)/i);
        const examCode = codeMatch ? codeMatch[1] : fallbackSession.defaultCode || '101';
        const b64 = await entry.async('base64');
        const ext = entry.name.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';

        imgOnlyRecords.push({
          id: `ZIPIMG_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toLocaleString('vi-VN'),
          sessionId: fallbackSession.id,
          sessionName: fallbackSession.name,
          studentName: baseName.replace(/_/g, ' '),
          studentId: '',
          className: fallbackSession.className,
          examCode,
          scoreP1: 0,
          scoreP2: 0,
          totalScore: 0,
          annotatedImgData: `data:image/${ext};base64,${b64}`,
          breakdownP1: [],
          breakdownP2: [],
          syncedToCloud: false
        });
      }
      return {
        sessions: [],
        records: imgOnlyRecords,
        sourceType: 'zip_legacy'
      };
    }

    throw new Error('Tệp .ZIP không chứa dữ liệu bảng điểm hay ảnh bài chấm hợp lệ.');
  }

  throw new Error('Vui lòng chọn tệp định dạng .ZIP hoặc .JSON đã tải xuống từ hệ thống.');
}
