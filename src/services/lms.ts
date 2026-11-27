import { ExamSession, ExamTemplate, GradedRecord } from '../types';
import { formatRecordPartScore } from './omr';

export interface LmsExportFormat {
  id: 'vnedu' | 'smas' | 'k12online' | 'moodle' | 'standard';
  name: string;
  description: string;
}

export const LMS_FORMATS: LmsExportFormat[] = [
  { id: 'vnedu', name: 'vnEdu (Tập đoàn VNPT)', description: 'Mẫu bảng điểm chuẩn vnEdu cho giáo viên THCS / THPT' },
  { id: 'smas', name: 'SMAS (Viettel Education)', description: 'Định dạng điểm số import hệ sinh thái SMAS' },
  { id: 'k12online', name: 'K12Online', description: 'Cấu trúc đồng bộ điểm bài thi LMS K12' },
  { id: 'moodle', name: 'Moodle / Canvas', description: 'Định dạng chuẩn quốc tế CSV cho hệ thống đào tạo trực tuyến' },
  { id: 'standard', name: 'Excel / CSV Chuẩn Bộ GD&ĐT', description: 'Đầy đủ cột SBD, Họ tên, Điểm từng phần I, II, III, IV' },
];

const csvCell = (val: unknown): string => {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
};

const csvRow = (cells: unknown[]): string => {
  return `${cells.map(csvCell).join(',')}\n`;
};

export function generateLmsCsv(
  records: GradedRecord[],
  format: string = 'vnedu',
  sessions?: ExamSession[],
  templates?: ExamTemplate[]
): string {
  let content = '\uFEFF'; // UTF-8 BOM for Excel

  const resolveTemplate = (r: GradedRecord): ExamTemplate | undefined => {
    if (!sessions || !templates) return undefined;
    const sess = sessions.find(s => s.id === r.sessionId);
    if (!sess) return undefined;
    return templates.find(t => t.id === sess.templateId);
  };

  if (format === 'vnedu') {
    content += 'STT,SBD,Họ và tên,Lớp,Mã đề,Điểm kiểm tra,Điểm phần I,Điểm phần II,Điểm phần III,Điểm phần IV,Thời gian chấm\n';
    records.forEach((r, idx) => {
      const tmpl = resolveTemplate(r);
      content += csvRow([
        idx + 1,
        r.studentId || '',
        r.studentName || '',
        r.className || '',
        r.examCode || '',
        r.totalScore.toFixed(2),
        formatRecordPartScore(r, 1, tmpl),
        formatRecordPartScore(r, 2, tmpl),
        formatRecordPartScore(r, 3, tmpl),
        formatRecordPartScore(r, 4, tmpl),
        r.timestamp || ''
      ]);
    });
  } else if (format === 'smas') {
    content += 'Số thứ tự,Mã học sinh,Họ tên,Lớp học,Mã đề thi,Điểm số (thang 10),Ghi chú\n';
    records.forEach((r, idx) => {
      content += csvRow([
        idx + 1,
        r.studentId || '',
        r.studentName || '',
        r.className || '',
        r.examCode || '',
        r.totalScore.toFixed(2),
        'OMR Scanner'
      ]);
    });
  } else if (format === 'k12online') {
    content += 'STT,Mã học sinh,Họ và tên,Lớp,Mã đề,Điểm tổng kết,Phần I,Phần II,Phần III,Phần IV,Đợt kiểm tra,Thời gian\n';
    records.forEach((r, idx) => {
      const tmpl = resolveTemplate(r);
      content += csvRow([
        idx + 1,
        r.studentId || '',
        r.studentName || '',
        r.className || '',
        r.examCode || '',
        r.totalScore.toFixed(2),
        formatRecordPartScore(r, 1, tmpl),
        formatRecordPartScore(r, 2, tmpl),
        formatRecordPartScore(r, 3, tmpl),
        formatRecordPartScore(r, 4, tmpl),
        r.sessionName || '',
        r.timestamp || ''
      ]);
    });
  } else if (format === 'moodle') {
    content += 'Username,Full name,Grade,Exam Code,Feedback\n';
    records.forEach(r => {
      const tmpl = resolveTemplate(r);
      content += csvRow([
        r.studentId || r.studentName || '',
        r.studentName || '',
        r.totalScore.toFixed(2),
        r.examCode || '',
        `P1: ${formatRecordPartScore(r, 1, tmpl)} - P2: ${formatRecordPartScore(r, 2, tmpl)} - P3: ${formatRecordPartScore(r, 3, tmpl)} - P4: ${formatRecordPartScore(r, 4, tmpl)}`
      ]);
    });
  } else {
    content += 'STT,Thời gian,Đợt chấm,Lớp,SBD,Họ và tên,Mã đề,Điểm Phần I,Điểm Phần II,Điểm Phần III,Điểm Phần IV,Tổng điểm\n';
    records.forEach((r, idx) => {
      const tmpl = resolveTemplate(r);
      content += csvRow([
        idx + 1,
        r.timestamp || '',
        r.sessionName || '',
        r.className || '',
        r.studentId || '',
        r.studentName || '',
        r.examCode || '',
        formatRecordPartScore(r, 1, tmpl),
        formatRecordPartScore(r, 2, tmpl),
        formatRecordPartScore(r, 3, tmpl),
        formatRecordPartScore(r, 4, tmpl),
        r.totalScore.toFixed(2)
      ]);
    });
  }

  return content;
}

export async function syncToLmsWebhook(endpointUrl: string, apiKey: string, records: GradedRecord[]): Promise<{ success: boolean; message: string }> {
  try {
    const payload = {
      timestamp: new Date().toISOString(),
      provider: 'OMR_AI_Smart_Grader',
      recordsCount: records.length,
      submissions: records.map(r => ({
        id: r.id,
        sessionId: r.sessionId,
        studentName: r.studentName,
        studentId: r.studentId,
        className: r.className,
        examCode: r.examCode,
        totalScore: r.totalScore,
        scoreP1: r.scoreP1,
        scoreP2: r.scoreP2,
        scoreP3: r.scoreP3 || 0,
        scoreP4: r.scoreP4 || 0,
        gradedAt: r.timestamp
      }))
    };

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      throw new Error(`Máy chủ LMS phản hồi mã lỗi HTTP ${res.status}`);
    }

    return { success: true, message: `Đồng bộ thành công ${records.length} bài thi lên hệ thống LMS!` };
  } catch (err: any) {
    return { success: false, message: err.message || 'Không thể kết nối đến máy chủ LMS' };
  }
}
