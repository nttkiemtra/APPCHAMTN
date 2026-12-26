import React, { useState } from 'react';
import {
  X,
  Printer,
  HardDrive,
  Sparkles,
  Download,
  Award,
  CheckCircle2,
  XCircle,
  HelpCircle,
  RefreshCw,
  Image as ImageIcon
} from 'lucide-react';
import { ExamTemplate, GradedRecord, Language } from '../types';
import { fetchIndividualStudentFeedback, StudentAIFeedback } from '../services/gemini';
import {
  getOrCreateSyncFolder,
  getOrCreateSessionClassSyncFolder,
  upsertFileInSyncFolder
} from '../services/drive';
import { appAlert, appConfirm, appToast } from '../services/dialogService';
import { calculateTemplateMaxScore, formatRecordPartScore } from '../services/omr';

interface StudentScorecardModalProps {
  language: Language;
  record: GradedRecord;
  template?: ExamTemplate;
  academicYear?: string;
  isHydratingImage?: boolean;
  onRetryHydrateImage?: () => void;
  onSaveRecord?: (updated: GradedRecord) => void;
  onClose: () => void;
}

export const StudentScorecardModal: React.FC<StudentScorecardModalProps> = ({
  language,
  record,
  template,
  academicYear,
  isHydratingImage = false,
  onRetryHydrateImage,
  onSaveRecord,
  onClose
}) => {
  const isVi = language === 'vi';
  const p1ScoreText = formatRecordPartScore(record, 1, template, 'đ');
  const p2ScoreText = formatRecordPartScore(record, 2, template, 'đ');
  const p3ScoreText = formatRecordPartScore(record, 3, template, 'đ');
  const p4ScoreText = formatRecordPartScore(record, 4, template, 'đ');
  const [aiFeedback, setAiFeedback] = useState<StudentAIFeedback | null>(record.aiFeedback || null);
  const [isLoadingAi, setIsLoadingAi] = useState(false);
  const [isSavingToDrive, setIsSavingToDrive] = useState(false);
  const [driveLink, setDriveLink] = useState<string | null>(null);
  const [showAnnotatedImage, setShowAnnotatedImage] = useState(true);

  const rawTemplateMax = template ? calculateTemplateMaxScore(template) : 10;
  const maxScore = rawTemplateMax > 0 ? Math.max(rawTemplateMax, Number(record.totalScore || 0)) : 10;
  const maxScoreLabel = Number.isInteger(maxScore)
    ? String(maxScore)
    : maxScore.toFixed(2).replace(/\.?0+$/, '');
  const scorePercent = maxScore > 0 ? (Number(record.totalScore || 0) / maxScore) * 100 : 0;

  // Determine achievement level based on percentage of maxScore
  let badgeColor = 'bg-emerald-100 text-emerald-800 border-emerald-300';
  let badgeLabel = 'Xuất Sắc';
  const eps = 1e-6;
  if (scorePercent + eps < 50) {
    badgeColor = 'bg-rose-100 text-rose-800 border-rose-300';
    badgeLabel = 'Cần Cố Gắng';
  } else if (scorePercent + eps < 65) {
    badgeColor = 'bg-amber-100 text-amber-800 border-amber-300';
    badgeLabel = 'Trung Bình';
  } else if (scorePercent + eps < 80) {
    badgeColor = 'bg-indigo-100 text-indigo-800 border-indigo-300';
    badgeLabel = 'Khá';
  } else if (scorePercent + eps < 90) {
    badgeColor = 'bg-blue-100 text-blue-800 border-blue-300';
    badgeLabel = 'Giỏi';
  }

  const handleGenerateAiFeedback = async () => {
    setIsLoadingAi(true);
    try {
      const incorrectP1 = (record.breakdownP1 || [])
        .filter(q => !q.isCorrect)
        .map(q => ({ part: 'Phần I', question: q.question, chosen: q.chosen, correct: q.correct }));
      const incorrectP2 = (record.breakdownP2 || [])
        .filter(q => q.correctCount < 4)
        .map(q => ({
          part: 'Phần II',
          question: q.question,
          wrongSubs: ['a', 'b', 'c', 'd']
            .filter(s => q.subDetails?.[s] && !q.subDetails[s].isCorrect)
            .map(s => `${s}:${q.subDetails[s].chosen}->${q.subDetails[s].correct}`)
        }));
      const incorrectP3 = (record.breakdownP3 || [])
        .filter(q => !q.isCorrect)
        .map(q => ({ part: 'Phần III', question: `Cặp ${q.item}`, chosen: q.chosen, correct: q.correct }));
      const incorrectP4 = (record.breakdownP4 || [])
        .filter(q => !q.isCorrect)
        .map(q => ({ part: 'Phần IV', question: q.question, chosen: q.studentText, correct: q.correctText }));

      const incorrect = [...incorrectP1, ...incorrectP2, ...incorrectP3, ...incorrectP4];
      const result = await fetchIndividualStudentFeedback(
        record.studentName,
        record.className,
        record.totalScore,
        record.examCode,
        incorrect,
        maxScore
      );
      setAiFeedback(result);
      onSaveRecord?.({
        ...record,
        aiFeedback: result
      });
      appToast(
        isVi ? 'Đã tạo và lưu nhận xét AI vào phiếu điểm học sinh.' : 'AI feedback generated and saved.',
        'success'
      );
    } catch (err: any) {
      appAlert(err?.message || (isVi ? 'Không thể tạo nhận xét từ Gemini AI.' : 'Failed to generate AI feedback.'), 'error');
    } finally {
      setIsLoadingAi(false);
    }
  };

  const handleSaveToDrive = async () => {
    const confirmed = await appConfirm({
      title: isVi ? 'Lưu lên Google Drive' : 'Upload to Google Drive',
      message: isVi
        ? `Lưu phiếu báo điểm của em ${record.studentName} lên Google Drive của bạn?`
        : `Upload scorecard for ${record.studentName} to your Google Drive?`,
      confirmLabel: isVi ? 'Lưu lên Drive' : 'Upload',
      tone: 'primary'
    });
    if (!confirmed) return;

    setIsSavingToDrive(true);
    try {
      const rootSyncId = await getOrCreateSyncFolder(true);
      const folderId = await getOrCreateSessionClassSyncFolder(
        rootSyncId,
        record.sessionName || 'Đợt chấm',
        record.className || 'Chưa phân lớp',
        true
      );

      const esc = (val: unknown): string =>
        String(val ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');

      // Generate HTML report content
      const htmlContent = `
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>Phiếu Báo Điểm - ${esc(record.studentName)}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 24px; color: #1e293b; max-width: 800px; margin: 0 auto; }
    .header { text-align: center; border-bottom: 2px solid #4338ca; padding-bottom: 12px; }
    .title { font-size: 20px; font-weight: bold; color: #1e1b4b; text-transform: uppercase; margin-top: 6px; }
    .score-box { background: #eef2ff; border: 2px solid #6366f1; border-radius: 12px; padding: 16px; margin: 20px 0; text-align: center; }
    .score-num { font-size: 36px; font-weight: 800; color: #059669; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; }
    .correct { color: #059669; font-weight: bold; }
    .wrong { color: #dc2626; font-weight: bold; }
  </style>
</head>
<body>
  <div class="header">
    <h3>TRƯỜNG THCS HỒ TÙNG MẬU • NĂM HỌC ${esc(academicYear || '2026 - 2027')}</h3>
    <div class="title">PHIẾU BÁO ĐIỂM KIỂM TRA TRẮC NGHIỆM OMR</div>
    <div style="font-size:12px;color:#475569;margin-top:4px;">Đợt: ${esc(record.sessionName || 'Kiểm tra định kỳ')}</div>
  </div>
  <p><strong>Họ và tên:</strong> ${esc(record.studentName)} | <strong>SBD:</strong> ${esc(record.studentId || '------')} | <strong>Lớp:</strong> ${esc(record.className)} | <strong>Mã đề:</strong> ${esc(record.examCode)}</p>
  <div class="score-box">
    <div>TỔNG ĐIỂM</div>
    <div class="score-num">${record.totalScore.toFixed(2)} / ${maxScoreLabel}</div>
    <div>(Phần I: ${p1ScoreText} • Phần II: ${p2ScoreText} • Phần III: ${p3ScoreText} • Phần IV: ${p4ScoreText})</div>
  </div>
  <h4>CHI TIẾT CÂU TRẢ LỜI</h4>
  ${(record.breakdownP1?.length || 0) > 0 ? `
  <h5>Phần I: Trắc nghiệm</h5>
  <table>
    <tr><th>Câu</th><th>Đáp án học sinh</th><th>Đáp án chuẩn</th><th>Kết quả</th><th>Điểm</th></tr>
    ${record.breakdownP1.map(p => `
      <tr>
        <td>Câu ${p.question}</td>
        <td>${esc(p.chosen)}</td>
        <td>${esc(p.correct)}</td>
        <td class="${p.isCorrect ? 'correct' : 'wrong'}">${p.isCorrect ? 'Đúng' : 'Sai'}</td>
        <td>+${p.points.toFixed(2)}đ</td>
      </tr>
    `).join('')}
  </table>` : ''}
  ${(record.breakdownP2?.length || 0) > 0 ? `
  <h5 style="margin-top:16px;">Phần II: Đúng / Sai</h5>
  <table>
    <tr><th>Câu</th><th>Chi tiết ý a, b, c, d</th><th>Điểm</th></tr>
    ${record.breakdownP2.map(p => `
      <tr>
        <td>Câu ${p.question}</td>
        <td>${['a', 'b', 'c', 'd'].map(sub => {
          const it = p.subDetails?.[sub];
          if (!it) return '';
          return `<span class="${it.isCorrect ? 'correct' : 'wrong'}" style="margin-right:10px;">${sub}) ${esc(it.chosen)} ${it.isCorrect ? '✓' : `(Đúng: ${esc(it.correct)})`}</span>`;
        }).join('')}</td>
        <td>+${p.qScore.toFixed(2)}đ</td>
      </tr>
    `).join('')}
  </table>` : ''}
  ${(record.breakdownP3?.length || 0) > 0 ? `
  <h5 style="margin-top:16px;">Phần III: Ghép nối</h5>
  <table>
    <tr><th>Cặp</th><th>Học sinh chọn</th><th>Khóa chuẩn</th><th>Kết quả</th><th>Điểm</th></tr>
    ${record.breakdownP3!.map(p => `
      <tr>
        <td>Cặp ${p.item}</td>
        <td>${esc(p.chosen)}</td>
        <td>${esc(p.correct)}</td>
        <td class="${p.isCorrect ? 'correct' : 'wrong'}">${p.isCorrect ? 'Đúng' : 'Sai'}</td>
        <td>+${p.points.toFixed(2)}đ</td>
      </tr>
    `).join('')}
  </table>` : ''}
  ${(record.breakdownP4?.length || 0) > 0 ? `
  <h5 style="margin-top:16px;">Phần IV: Điền khuyết</h5>
  <table>
    <tr><th>Câu</th><th>Câu trả lời</th><th>Từ khóa chuẩn</th><th>Kết quả</th><th>Điểm</th></tr>
    ${record.breakdownP4!.map(p => `
      <tr>
        <td>Câu ${p.question}</td>
        <td>${esc(p.studentText)}</td>
        <td>${esc(p.correctText)}</td>
        <td class="${p.isCorrect ? 'correct' : 'wrong'}">${p.isCorrect ? 'Đúng' : 'Sai'}</td>
        <td>+${p.points.toFixed(2)}đ</td>
      </tr>
    `).join('')}
  </table>` : ''}
  ${aiFeedback ? `
    <div style="margin-top: 24px; padding: 14px; background: #faf5ff; border: 1px solid #c084fc; border-radius: 10px;">
      <h4 style="color: #6b21a8; margin: 0 0 6px 0;">Nhận Xét Từ Giáo Viên (AI Hỗ Trợ):</h4>
      <p><strong>Đánh giá:</strong> ${esc(aiFeedback.evaluation)}</p>
      <p><strong>Điểm mạnh:</strong> ${esc(aiFeedback.strength)}</p>
      <p><strong>Cần ôn lại:</strong> ${esc(aiFeedback.improvement)}</p>
      <p><strong>Lời nhắn:</strong> ${esc(aiFeedback.message)}</p>
    </div>
  ` : ''}
</body>
</html>
      `;

      const fileName = `PhieuDiem_${record.className}_${record.studentName.replace(/\s+/g, '_')}_M${record.examCode}.html`;
      const res = await upsertFileInSyncFolder(fileName, 'text/html', htmlContent, folderId, true);
      setDriveLink(res.webViewLink || '#');
      appToast(
        isVi
          ? `Đã lưu phiếu điểm của ${record.studentName} vào OMR_Data_Sync / ${record.sessionName || 'Đợt chấm'} / ${record.className}!`
          : 'Saved scorecard to OMR_Data_Sync on Google Drive!',
        'success'
      );
    } catch (err: any) {
      console.warn('Drive upload note:', err);
      appAlert((isVi ? 'Không thể lưu lên Google Drive: ' : 'Google Drive error: ') + (err.message || err), 'error');
    } finally {
      setIsSavingToDrive(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="print-scorecard-modal bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-hidden flex flex-col my-auto">
        {/* MODAL HEADER */}
        <div className="print-hide px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-800">
              {isVi ? 'Phiếu Báo Điểm Chi Tiết Cho Học Sinh' : 'Detailed Student Scorecard'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {record.studentName} • Lớp {record.className} • Mã đề {record.examCode}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 rounded-xl transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* PRINTABLE SCORECARD BODY */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {/* School Header Banner */}
          <div className="text-center border-b border-indigo-100 pb-3 space-y-1">
            <span className="text-[11px] font-bold tracking-wider text-indigo-900 uppercase">
              TRƯỜNG THCS HỒ TÙNG MẬU • NĂM HỌC {academicYear || '2026 - 2027'}
            </span>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              PHIẾU BÁO ĐIỂM KIỂM TRA TRẮC NGHIỆM
            </h2>
            <div className="text-slate-500 text-[11px]">
              Đợt thi: <strong>{record.sessionName || 'Kiểm tra định kỳ'}</strong> • Ngày chấm: {record.timestamp}
            </div>
          </div>

          {/* Student Profile & Big Score Card */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-center">
            <div className="md:col-span-7 bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5">
              <div>Họ và tên học sinh: <strong className="text-sm text-slate-900">{record.studentName}</strong></div>
              <div>Lớp: <strong className="text-indigo-700">{record.className}</strong> {record.studentId && <span>• Số báo danh (SBD): <strong className="font-mono text-indigo-800 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">{record.studentId}</strong></span>}</div>
              <div>Mã đề thi: <strong className="text-slate-800">{record.examCode}</strong></div>
              <div className="pt-1 flex items-center gap-2">
                <span>Xếp loại năng lực:</span>
                <span className={`px-2.5 py-0.5 rounded-lg font-bold text-xs border ${badgeColor}`}>
                  {badgeLabel}
                </span>
              </div>
            </div>

            <div className="md:col-span-5 bg-gradient-to-br from-indigo-900 to-indigo-800 text-white rounded-xl p-4 text-center space-y-1 shadow-sm">
              <span className="text-[11px] uppercase tracking-wider text-indigo-200 font-semibold block">TỔNG ĐIỂM BÀI THI</span>
              <div className="text-3xl sm:text-4xl font-black text-emerald-400">
                {record.totalScore.toFixed(2)}
                <span className="text-sm font-normal text-indigo-200"> / {maxScoreLabel}đ</span>
              </div>
              <div className="text-[11px] text-indigo-200 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 tabular-nums">
                <span>Phần I: <strong className="text-white">{p1ScoreText}</strong></span>
                <span>•</span>
                <span>Phần II: <strong className="text-white">{p2ScoreText}</strong></span>
                <span>•</span>
                <span>Phần III: <strong className="text-white">{p3ScoreText}</strong></span>
                <span>•</span>
                <span>Phần IV: <strong className="text-white">{p4ScoreText}</strong></span>
              </div>
            </div>
          </div>

          {/* GRADED EXAM SHEET PREVIEW (LAZY-HYDRATED FROM DRIVE IF NEEDED) */}
          {(record.annotatedImgData || isHydratingImage || record.driveFileId) && (
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70">
              <div className="print-hide px-3 py-2 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-700 text-[11px]">
                  <ImageIcon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>{isVi ? 'Ảnh Minh Chứng Bài Làm Đã Chấm' : 'Graded Answer Sheet'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAnnotatedImage(prev => !prev)}
                  className="px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 rounded-lg transition"
                >
                  {showAnnotatedImage ? (isVi ? 'Thu gọn' : 'Hide') : (isVi ? 'Xem ảnh' : 'Show')}
                </button>
              </div>
              {showAnnotatedImage && (
                <div className="p-2.5 sm:p-3 bg-slate-900/95 flex items-center justify-center min-h-[140px]">
                  {record.annotatedImgData ? (
                    <img
                      src={record.annotatedImgData}
                      alt={isVi ? 'Ảnh bài làm đã chấm' : 'Graded answer sheet'}
                      className="max-w-full h-auto max-h-[320px] sm:max-h-[400px] object-contain rounded"
                    />
                  ) : isHydratingImage ? (
                    <div className="text-center text-slate-200 text-xs space-y-2 py-6">
                      <RefreshCw className="w-5 h-5 animate-spin text-indigo-400 mx-auto" />
                      <div className="font-bold">
                        {isVi ? 'Đang tải ảnh bài làm từ Google Drive...' : 'Loading exam sheet from Google Drive...'}
                      </div>
                    </div>
                  ) : (
                    <div className="text-center text-slate-300 text-xs space-y-2 py-4 max-w-sm">
                      <div className="text-amber-300 font-semibold">
                        {isVi
                          ? 'Chưa tải được ảnh bài làm từ Google Drive (có thể cần kết nối Drive).'
                          : 'Could not load sheet image from Google Drive.'}
                      </div>
                      {onRetryHydrateImage && (
                        <button
                          type="button"
                          onClick={onRetryHydrateImage}
                          className="min-h-[36px] px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 transition"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{isVi ? 'Tải ảnh từ Google Drive' : 'Load from Drive'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* QUESTION BREAKDOWN TABLE */}
          <div className="space-y-3">
            <h4 className="font-bold text-slate-700 uppercase tracking-wider text-[11px]">
              Chi Tiết Kết Quả Từng Câu Hỏi
            </h4>
            
            {/* Part I Table */}
            {record.breakdownP1 && record.breakdownP1.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-indigo-50/70 px-3 py-1.5 font-bold text-indigo-900 text-[11px] border-b border-indigo-100 flex justify-between">
                  <span>Phần I: Trắc nghiệm ({record.breakdownP1.length} câu)</span>
                  <span>+{record.scoreP1.toFixed(2)}đ</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[320px]">
                    <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                      <tr>
                        <th className="py-2 px-2.5">Câu</th>
                        <th className="py-2 px-2.5">Đáp án của em</th>
                        <th className="py-2 px-2.5">Đáp án đúng</th>
                        <th className="py-2 px-2.5">Kết quả</th>
                        <th className="py-2 px-2.5 text-right">Điểm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {record.breakdownP1.map(p => (
                        <tr key={p.question} className="hover:bg-slate-50">
                          <td className="py-1.5 px-2.5 font-bold whitespace-nowrap">Câu {p.question}</td>
                          <td className="py-1.5 px-2.5 font-bold">{p.chosen}</td>
                          <td className="py-1.5 px-2.5 text-slate-500">{p.correct}</td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            {p.isCorrect ? (
                              <span className="text-emerald-600 font-bold flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Đúng
                              </span>
                            ) : (
                              <span className="text-rose-600 font-bold flex items-center gap-1">
                                <XCircle className="w-3.5 h-3.5" /> Sai
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-bold whitespace-nowrap">
                            +{p.points.toFixed(2)}đ
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Part II Table */}
            {record.breakdownP2 && record.breakdownP2.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-purple-50/70 px-3 py-1.5 font-bold text-purple-900 text-[11px] border-b border-purple-100 flex justify-between">
                  <span>Phần II: Đúng / Sai ({record.breakdownP2.length} câu)</span>
                  <span>+{record.scoreP2.toFixed(2)}đ</span>
                </div>
                <div className="p-2 space-y-2 bg-white">
                  {record.breakdownP2.map(p => (
                    <div key={p.question} className="bg-slate-50 p-2 rounded-lg border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">Câu {p.question}:</span>
                      <div className="flex flex-wrap gap-1.5 sm:gap-2">
                        {['a', 'b', 'c', 'd'].map(sub => {
                          const it = p.subDetails?.[sub];
                          if (!it) return null;
                          return (
                            <span key={sub} className={`px-2 py-0.5 rounded border text-[11px] font-bold ${it.isCorrect ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300'}`}>
                              {sub}) {it.chosen} {it.isCorrect ? '✓' : `(Đúng: ${it.correct})`}
                            </span>
                          );
                        })}
                      </div>
                      <span className="font-bold text-indigo-700">+{p.qScore.toFixed(2)}đ</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Part III Table */}
            {record.breakdownP3 && record.breakdownP3.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-amber-50/70 px-3 py-1.5 font-bold text-amber-900 text-[11px] border-b border-amber-100 flex justify-between">
                  <span>Phần III: Ghép nối ({record.breakdownP3.length} cặp)</span>
                  <span>+{record.scoreP3?.toFixed(2) || '0.00'}đ</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[320px]">
                    <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                      <tr>
                        <th className="py-1.5 px-2.5">Cặp</th>
                        <th className="py-1.5 px-2.5">Học sinh chọn</th>
                        <th className="py-1.5 px-2.5">Khóa chuẩn</th>
                        <th className="py-1.5 px-2.5">Kết quả</th>
                        <th className="py-1.5 px-2.5 text-right">Điểm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {record.breakdownP3.map(p => (
                        <tr key={p.item} className="hover:bg-slate-50">
                          <td className="py-1.5 px-2.5 font-bold whitespace-nowrap">Cặp {p.item}-</td>
                          <td className="py-1.5 px-2.5 font-bold">{p.chosen}</td>
                          <td className="py-1.5 px-2.5 text-slate-500">{p.correct}</td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            {p.isCorrect ? (
                              <span className="text-emerald-600 font-bold">✓ Đúng</span>
                            ) : (
                              <span className="text-rose-600 font-bold">✗ Sai</span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-bold whitespace-nowrap">+{p.points.toFixed(2)}đ</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Part IV Table */}
            {record.breakdownP4 && record.breakdownP4.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-emerald-50/70 px-3 py-1.5 font-bold text-emerald-900 text-[11px] border-b border-emerald-100 flex justify-between">
                  <span>Phần IV: Điền khuyết / Trả lời ngắn ({record.breakdownP4.length} câu)</span>
                  <span>+{record.scoreP4?.toFixed(2) || '0.00'}đ</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[320px]">
                    <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                      <tr>
                        <th className="py-1.5 px-2.5">Câu</th>
                        <th className="py-1.5 px-2.5">Câu trả lời</th>
                        <th className="py-1.5 px-2.5">Từ khóa chuẩn</th>
                        <th className="py-1.5 px-2.5">Kết quả</th>
                        <th className="py-1.5 px-2.5 text-right">Điểm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {record.breakdownP4.map(p => (
                        <tr key={p.question} className="hover:bg-slate-50">
                          <td className="py-1.5 px-2.5 font-bold whitespace-nowrap">Câu {p.question}</td>
                          <td className="py-1.5 px-2.5 font-bold">{p.studentText}</td>
                          <td className="py-1.5 px-2.5 text-slate-500">{p.correctText}</td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            {p.isCorrect ? (
                              <span className="text-emerald-600 font-bold">✓ Đúng</span>
                            ) : (
                              <span className="text-rose-600 font-bold">✗ Sai</span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-bold whitespace-nowrap">+{p.points.toFixed(2)}đ</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* GEMINI AI PERSONALIZED PEDAGOGICAL FEEDBACK */}
          <div className="p-4 bg-gradient-to-r from-violet-50 to-indigo-50 border border-violet-200 rounded-xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-violet-900">
                <Sparkles className="w-4 h-4 text-violet-600 shrink-0" />
                <span>Nhận Xét Sư Phạm &amp; Lời Khuyên Từ Gemini AI</span>
              </div>
              <button
                onClick={handleGenerateAiFeedback}
                disabled={isLoadingAi}
                className="w-full sm:w-auto min-h-[40px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 bg-violet-600 hover:bg-violet-700 text-white font-bold rounded-xl sm:rounded-lg text-xs sm:text-[11px] shadow-sm transition flex items-center justify-center gap-1.5"
              >
                {isLoadingAi ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{isLoadingAi ? 'Đang tạo...' : 'Tạo Nhận Xét AI'}</span>
              </button>
            </div>

            {aiFeedback ? (
              <div className="space-y-1.5 text-slate-700 text-xs">
                <div><strong>📌 Đánh giá:</strong> {aiFeedback.evaluation}</div>
                <div><strong>🌟 Điểm mạnh:</strong> {aiFeedback.strength}</div>
                <div><strong>📖 Cần ôn lại:</strong> {aiFeedback.improvement}</div>
                <div className="text-violet-800 font-medium pt-1">
                  <strong>💬 Lời nhắn:</strong> "{aiFeedback.message}"
                </div>
              </div>
            ) : (
              <p className="text-slate-500 text-[11px]">
                Bấm "Tạo Nhận Xét AI" để Gemini phân tích lỗi sai và viết lời nhận xét sư phạm chi tiết cho học sinh.
              </p>
            )}
          </div>
        </div>

        {/* MODAL ACTIONS */}
        <div className="print-hide px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            {driveLink && (
              <a
                href={driveLink}
                target="_blank"
                rel="noreferrer"
                className="text-emerald-600 font-bold underline flex items-center gap-1"
              >
                <span>✓ Đã lưu trên Google Drive (Bấm để xem)</span>
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>In Phiếu Điểm</span>
            </button>

            <button
              onClick={handleSaveToDrive}
              disabled={isSavingToDrive}
              className="min-h-[42px] sm:min-h-[36px] px-3.5 sm:px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
            >
              <HardDrive className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>{isSavingToDrive ? 'Đang tải...' : 'Lưu Google Drive'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
