import React, { useState } from 'react';
import {
  Package,
  HardDrive,
  FileSpreadsheet,
  Upload,
  Trash2,
  Eye,
  Search,
  Filter,
  CheckCircle,
  FileText,
  Edit3,
  FolderArchive,
  Calendar,
  Camera,
  AlertTriangle,
  RefreshCw,
  Users,
  MoreVertical,
  ChevronDown
} from 'lucide-react';
import { CloudSyncProgressInfo, ExamSession, ExamTemplate, GradedRecord, Language } from '../types';
import { appConfirm } from '../services/dialogService';
import { LMS_FORMATS } from '../services/lms';
import { formatRecordPartScore } from '../services/omr';

interface HistoryTabProps {
  language: Language;
  sessions: ExamSession[];
  templates?: ExamTemplate[];
  records: GradedRecord[];
  filterAcademicYear: string;
  onAcademicYearFilterChange: (year: string) => void;
  filterSessionId: string;
  onFilterChange: (id: string) => void;
  filterClassName: string;
  onClassFilterChange: (cls: string) => void;
  onOpenArchiveModal: () => void;
  onViewRecord: (record: GradedRecord, orderedIds?: string[]) => void;
  onViewScorecard: (record: GradedRecord) => void;
  onRegradeRecord: (record: GradedRecord, orderedIds?: string[]) => void;
  onRetakeRecord?: (record: GradedRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearHistory: () => void;
  onDownloadZip: () => void;
  onImportArchive: (file: File) => Promise<void> | void;
  onExportCsv: (format?: string) => void;
  onExportToDrive: () => void;
  bgRestoreProgress?: CloudSyncProgressInfo | null;
  rosterCount?: number;
  onOpenRosterModal?: () => void;
  lastReviewedRecordId?: string | null;
}

export const HistoryTab: React.FC<HistoryTabProps> = ({
  language,
  sessions,
  templates,
  records,
  filterAcademicYear,
  onAcademicYearFilterChange,
  filterSessionId,
  onFilterChange,
  filterClassName,
  onClassFilterChange,
  onOpenArchiveModal,
  onViewRecord,
  onViewScorecard,
  onRegradeRecord,
  onRetakeRecord,
  onDeleteRecord,
  onClearHistory,
  onDownloadZip,
  onImportArchive,
  onExportCsv,
  onExportToDrive,
  bgRestoreProgress,
  rosterCount = 0,
  onOpenRosterModal,
  lastReviewedRecordId
}) => {
  const isVi = language === 'vi';
  const [searchTerm, setSearchTerm] = useState('');
  const [reviewFilter, setReviewFilter] = useState<'all' | 'review' | 'error' | 'marks' | 'duplicate_sbd'>('all');
  const [lmsFormat, setLmsFormat] = useState<string>('standard');
  const [isImporting, setIsImporting] = useState(false);
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);
  const archiveInputRef = React.useRef<HTMLInputElement | null>(null);
  const mobileMoreRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!isMobileMoreOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (mobileMoreRef.current && !mobileMoreRef.current.contains(e.target as Node)) {
        setIsMobileMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isMobileMoreOpen]);

  const availableYears = Array.from(
    new Set(sessions.map(s => (s.academicYear || '2026 - 2027').trim()).filter(Boolean))
  ).sort((a, b) => b.localeCompare(a, 'vi'));

  const sessionsForYear = sessions.filter(
    s =>
      filterAcademicYear === 'ALL' ||
      (s.academicYear || '2026 - 2027').trim() === filterAcademicYear
  );
  const yearSessionIds = new Set(sessionsForYear.map(s => s.id));

  const yearFilteredRecords =
    filterAcademicYear === 'ALL'
      ? records
      : records.filter(r => yearSessionIds.has(r.sessionId));

  const sessionFilteredRecords = yearFilteredRecords.filter(
    r => filterSessionId === 'ALL' || r.sessionId === filterSessionId
  );

  const availableClasses = Array.from(
    new Set(sessionFilteredRecords.map(r => r.className).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'vi'));

  const matchClassFilter = (recClass: string) =>
    filterClassName === 'ALL' ||
    (recClass || '').trim().toLowerCase() === filterClassName.trim().toLowerCase();

  const classMatchedRecords = sessionFilteredRecords.filter(r => matchClassFilter(r.className));

  // Detect duplicate non-empty SBDs within the active scope (grouped per session so cross-session repeats don't false-positive)
  const sbdCounts = new Map<string, number>();
  classMatchedRecords.forEach(r => {
    const normSbd = (r.studentId || '').trim().toUpperCase();
    if (!normSbd || normSbd === '---') return;
    const key = `${r.sessionId}::${normSbd}`;
    sbdCounts.set(key, (sbdCounts.get(key) || 0) + 1);
  });

  const getRecordFlags = (r: GradedRecord) => {
    const isError = r.gradingStatus === 'error';
    const hasMultiple = Boolean(r.hasMultipleMarks || r.breakdownP1?.some(p => p.isMultiple));
    const hasDoubtful = Boolean(
      r.hasDoubtfulMarks ||
      r.breakdownP1?.some(p => p.isDoubtful) ||
      r.breakdownP2?.some(p => Object.values(p.subDetails || {}).some(s => s.isDoubtful)) ||
      r.breakdownP3?.some(p => p.isDoubtful) ||
      r.breakdownP4?.some(p => p.isDoubtful)
    );
    const normSbd = (r.studentId || '').trim().toUpperCase();
    const isDuplicateSbd = Boolean(
      normSbd && normSbd !== '---' && (sbdCounts.get(`${r.sessionId}::${normSbd}`) || 0) >= 2
    );
    const needsReview = isError || hasMultiple || hasDoubtful || isDuplicateSbd;
    return { isError, hasMultiple, hasDoubtful, isDuplicateSbd, needsReview };
  };

  let errorCount = 0;
  let marksWarningCount = 0;
  let duplicateSbdCount = 0;
  let reviewCount = 0;
  const flagsByRecordId = new Map<string, ReturnType<typeof getRecordFlags>>();
  classMatchedRecords.forEach(r => {
    const f = getRecordFlags(r);
    flagsByRecordId.set(r.id, f);
    if (f.isError) errorCount++;
    if (f.hasMultiple || f.hasDoubtful) marksWarningCount++;
    if (f.isDuplicateSbd) duplicateSbdCount++;
    if (f.needsReview) reviewCount++;
  });

  const activeReviewFilter =
    (reviewFilter === 'error' && errorCount === 0) ||
    (reviewFilter === 'marks' && marksWarningCount === 0) ||
    (reviewFilter === 'duplicate_sbd' && duplicateSbdCount === 0) ||
    (reviewFilter === 'review' && reviewCount === 0)
      ? 'all'
      : reviewFilter;

  const filteredRecords = classMatchedRecords.filter(r => {
    const f = flagsByRecordId.get(r.id);
    if (activeReviewFilter === 'review' && !f?.needsReview) return false;
    if (activeReviewFilter === 'error' && !f?.isError) return false;
    if (activeReviewFilter === 'marks' && !(f?.hasMultiple || f?.hasDoubtful)) return false;
    if (activeReviewFilter === 'duplicate_sbd' && !f?.isDuplicateSbd) return false;

    const matchSearch =
      r.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (r.studentId || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.className.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.examCode.includes(searchTerm) ||
      (r.gradingError || '').toLowerCase().includes(searchTerm.toLowerCase());
    return matchSearch;
  });

  const filteredRecordIds = filteredRecords.map(r => r.id);

  // Calculate quick stats
  const total = filteredRecords.length;
  let sumScore = 0;
  let maxScore = 0;
  let minScore = total > 0 ? 10 : 0;
  let passCount = 0;

  filteredRecords.forEach(r => {
    sumScore += r.totalScore;
    if (r.totalScore > maxScore) maxScore = r.totalScore;
    if (r.totalScore < minScore) minScore = r.totalScore;
    if (r.totalScore >= 5.0) passCount++;
  });

  const avgScore = total > 0 ? (sumScore / total).toFixed(2) : '0.00';
  const passRate = total > 0 ? ((passCount / total) * 100).toFixed(1) : '0.0';

  const getRecordTemplate = (rec: GradedRecord): ExamTemplate | undefined => {
    if (!templates || templates.length === 0) return undefined;
    const sess = sessions.find(s => s.id === rec.sessionId);
    if (!sess) return undefined;
    return templates.find(t => t.id === sess.templateId);
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-5">
      {/* HEADER & ACTION BUTTONS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-base font-bold text-slate-800">
            {isVi ? 'Sổ Điểm & Nhật Ký Truy Vết' : 'Grade Roster & Audit Records'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isVi
              ? 'Toàn bộ bài thi đã chấm được lưu trữ an toàn; hỗ trợ tải xuống .ZIP/.JSON và tải lên lại để xem, phúc khảo.'
              : 'Stored exam records with ZIP/JSON export & re-import for review and re-grading.'}
          </p>
          {isVi && sessions.length > 0 && (
            <div className="mt-1.5 inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-900">
              <span>Phạm vi xuất / lưu hiện tại:</span>
              {filterAcademicYear !== 'ALL' && (
                <>
                  <strong>Năm học {filterAcademicYear}</strong>
                  <span>•</span>
                </>
              )}
              <strong>
                {filterSessionId === 'ALL'
                  ? 'Tất cả các đợt'
                  : sessions.find(s => s.id === filterSessionId)?.name || 'Đợt đang chọn'}
              </strong>
              <span>•</span>
              <strong>
                {filterClassName === 'ALL'
                  ? `Tất cả lớp (${availableClasses.length})`
                  : `Chỉ Lớp ${filterClassName}`}
              </strong>
              <span>({sessionFilteredRecords.filter(r => matchClassFilter(r.className)).length} bài)</span>
            </div>
          )}
        </div>

        {/* Hidden Archive Input (.ZIP / .JSON) */}
        <input
          ref={archiveInputRef}
          type="file"
          accept=".zip,.json,application/zip,application/json"
          className="hidden"
          onChange={async e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setIsImporting(true);
            try {
              await onImportArchive(file);
            } finally {
              setIsImporting(false);
            }
          }}
        />

        {/* Action Toolbar: Decluttered on mobile (Xuất Excel + ZIP + Khác ▾), full row on sm:+ */}
        <div className="space-y-2 sm:space-y-0">
          {/* Mobile Compact Toolbar (< sm) */}
          <div className="flex sm:hidden flex-col gap-2">
            <div className="inline-flex items-stretch rounded-xl overflow-hidden border border-emerald-700 shadow-sm min-h-[44px]">
              <select
                value={lmsFormat}
                onChange={e => setLmsFormat(e.target.value)}
                className="bg-emerald-50 text-emerald-950 text-xs font-bold px-2.5 py-2 border-r border-emerald-200 focus:outline-none min-h-[44px]"
                title="Chọn mẫu file Excel / LMS"
              >
                {LMS_FORMATS.map(f => (
                  <option key={f.id} value={f.id}>
                    {f.id === 'standard'
                      ? 'Chuẩn BGD'
                      : f.id === 'vnedu'
                      ? 'vnEdu'
                      : f.id === 'smas'
                      ? 'SMAS'
                      : f.id === 'k12online'
                      ? 'K12Online'
                      : 'Moodle'}
                  </option>
                ))}
              </select>
              <button
                onClick={() => onExportCsv(lmsFormat)}
                className="flex-1 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[44px]"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{isVi ? 'Xuất Excel' : 'Export CSV'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={onDownloadZip}
                className="px-3 py-2 min-h-[44px] bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold rounded-xl shadow-2xs transition flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Package className="w-4 h-4 text-amber-800 shrink-0" />
                <span className="truncate">{isVi ? 'Tải ZIP' : 'Export ZIP'}</span>
              </button>

              <div className="relative" ref={mobileMoreRef}>
                <button
                  type="button"
                  onClick={() => setIsMobileMoreOpen(prev => !prev)}
                  className="w-full px-3 py-2 min-h-[44px] bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold rounded-xl shadow-2xs transition flex items-center justify-center gap-1.5"
                >
                  <MoreVertical className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>{isVi ? 'Khác' : 'More'}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${isMobileMoreOpen ? 'rotate-180' : ''}`} />
                </button>

                {isMobileMoreOpen && (
                  <div className="absolute right-0 mt-1.5 w-56 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-40 text-xs font-bold text-slate-800">
                    {onOpenRosterModal && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMoreOpen(false);
                          onOpenRosterModal();
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-indigo-50 flex items-center gap-2.5"
                      >
                        <Users className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span className="flex-1">{isVi ? 'Danh sách HS (SBD)' : 'Class Roster'}</span>
                        {rosterCount > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-extrabold">
                            {rosterCount}
                          </span>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => {
                        setIsMobileMoreOpen(false);
                        archiveInputRef.current?.click();
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 disabled:opacity-50 flex items-center gap-2.5"
                    >
                      <Upload className="w-4 h-4 text-violet-600 shrink-0" />
                      <span>{isImporting ? 'Đang nạp...' : (isVi ? 'Nhập .ZIP / .JSON' : 'Import ZIP/JSON')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMoreOpen(false);
                        onExportToDrive();
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <HardDrive className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>{isVi ? 'Lưu Google Drive' : 'Sync Drive'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMoreOpen(false);
                        onOpenArchiveModal();
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5"
                    >
                      <FolderArchive className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>{isVi ? 'Lưu trữ & Dọn đợt' : 'Archive & Cleanup'}</span>
                    </button>
                    {records.length > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          setIsMobileMoreOpen(false);
                          const ok = await appConfirm({
                            title: isVi ? 'Xóa toàn bộ Sổ Điểm?' : 'Clear all records?',
                            message: isVi
                              ? 'Thầy/Cô có chắc chắn muốn xóa toàn bộ lịch sử bài chấm không? Nếu chỉ muốn xóa một đợt cũ, hãy dùng nút "Lưu trữ & Dọn đợt cũ".'
                              : 'Clear all exam records?',
                            confirmLabel: isVi ? 'Xóa Sổ Điểm' : 'Clear',
                            tone: 'danger'
                          });
                          if (ok) {
                            onClearHistory();
                          }
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-rose-700 hover:bg-rose-50 border-t border-slate-100 mt-1 pt-2.5 flex items-center gap-2.5"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" />
                        <span>{isVi ? 'Xóa Sổ Điểm' : 'Clear'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Desktop / Tablet Full Toolbar (>= sm) */}
          <div className="hidden sm:flex sm:flex-wrap items-center gap-1.5">
            <div className="inline-flex items-stretch rounded-lg overflow-hidden border border-emerald-700 shadow-xs shrink-0 min-h-[34px]">
              <select
                value={lmsFormat}
                onChange={e => setLmsFormat(e.target.value)}
                className="bg-emerald-50 text-emerald-950 text-xs font-bold px-2 py-1 border-r border-emerald-200 focus:outline-none min-h-[34px]"
                title="Chọn mẫu file Excel / LMS"
              >
                {LMS_FORMATS.map(f => (
                  <option key={f.id} value={f.id}>
                    {f.id === 'standard'
                      ? 'Chuẩn BGD'
                      : f.id === 'vnedu'
                      ? 'vnEdu'
                      : f.id === 'smas'
                      ? 'SMAS'
                      : f.id === 'k12online'
                      ? 'K12Online'
                      : 'Moodle'}
                  </option>
                ))}
              </select>
              <button
                onClick={() => onExportCsv(lmsFormat)}
                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[34px]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{isVi ? 'Xuất Excel' : 'Export CSV'}</span>
              </button>
            </div>

            <button
              onClick={onDownloadZip}
              className="px-2.5 py-1 min-h-[34px] bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold rounded-lg shadow-2xs transition flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              title="Tải 1 file ZIP tự chia thư mục theo từng lớp và đặt tên ảnh theo SBD / Họ tên / Mã đề / Điểm"
            >
              <Package className="w-3.5 h-3.5 text-amber-800 shrink-0" />
              <span className="truncate">{isVi ? 'Tải ZIP' : 'Export ZIP'}</span>
            </button>

            {onOpenRosterModal && (
              <button
                type="button"
                onClick={onOpenRosterModal}
                className={`px-2.5 py-1 min-h-[34px] border text-xs font-bold rounded-lg shadow-2xs transition flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                  rosterCount > 0
                    ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-300'
                    : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                }`}
                title="Nhập danh sách lớp từ Excel/CSV để tự điền họ tên theo SBD"
              >
                <Users className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>
                  {isVi ? 'Danh sách HS' : 'Roster'}
                  {rosterCount > 0 ? ` (${rosterCount})` : ''}
                </span>
              </button>
            )}

            <button
              onClick={() => archiveInputRef.current?.click()}
              disabled={isImporting}
              className="px-2.5 py-1 min-h-[34px] bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 border border-slate-300 text-xs font-bold rounded-lg shadow-2xs transition flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              title="Tải lên tệp .ZIP hoặc .JSON kết quả đã lưu để xem lại và phúc khảo"
            >
              <Upload className="w-3.5 h-3.5 text-violet-600 shrink-0" />
              <span className="truncate">{isImporting ? 'Đang nạp...' : (isVi ? 'Nhập ZIP' : 'Import')}</span>
            </button>

            <button
              onClick={onExportToDrive}
              className="px-2.5 py-1 min-h-[34px] bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold rounded-lg shadow-2xs transition flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              title="Đồng bộ toàn bộ bảng điểm và phiếu kết quả lên Google Drive của giáo viên"
            >
              <HardDrive className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="truncate">{isVi ? 'Lưu Drive' : 'Sync Drive'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenArchiveModal}
              className="px-2.5 py-1 min-h-[34px] bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold rounded-lg shadow-2xs transition flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              title="Lưu trữ ẩn đợt cũ, sao lưu ZIP riêng từng đợt, dọn ảnh hoặc xóa riêng từng đợt đã xong"
            >
              <FolderArchive className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span className="truncate">{isVi ? 'Lưu trữ' : 'Archive'}</span>
            </button>

            {records.length > 0 && (
              <button
                onClick={async () => {
                  const ok = await appConfirm({
                    title: isVi ? 'Xóa toàn bộ Sổ Điểm?' : 'Clear all records?',
                    message: isVi
                      ? 'Thầy/Cô có chắc chắn muốn xóa toàn bộ lịch sử bài chấm không? Nếu chỉ muốn xóa một đợt cũ, hãy dùng nút "Lưu trữ & Dọn đợt cũ".'
                      : 'Clear all exam records?',
                    confirmLabel: isVi ? 'Xóa Sổ Điểm' : 'Clear',
                    tone: 'danger'
                  });
                  if (ok) {
                    onClearHistory();
                  }
                }}
                className="px-2.5 py-1 min-h-[34px] bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isVi ? 'Xóa Sổ' : 'Clear'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* NON-BLOCKING BACKGROUND DRIVE IMAGE RESTORE PROGRESS */}
      {bgRestoreProgress && bgRestoreProgress.total > 0 && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1.5 text-xs text-emerald-950">
          <div className="flex items-center justify-between gap-2 font-bold">
            <div className="flex items-center gap-2 min-w-0">
              <RefreshCw className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
              <span className="truncate">{bgRestoreProgress.message}</span>
            </div>
            <span className="tabular-nums text-emerald-700 shrink-0">
              {Math.min(100, Math.round((bgRestoreProgress.current / bgRestoreProgress.total) * 100))}%
            </span>
          </div>
          <div className="w-full h-2 bg-emerald-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all duration-200"
              style={{
                width: `${Math.min(
                  100,
                  Math.max(4, Math.round((bgRestoreProgress.current / bgRestoreProgress.total) * 100))
                )}%`
              }}
            />
          </div>
        </div>
      )}

      {/* QUICK STATS CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-indigo-50/80 border border-indigo-100 rounded-xl p-3 text-center">
          <div className="text-[11px] text-slate-500 font-medium">{isVi ? 'Số bài đã chấm' : 'Total Papers'}</div>
          <div className="text-xl font-extrabold text-indigo-700 mt-0.5">{total}</div>
        </div>
        <div className="bg-emerald-50/80 border border-emerald-100 rounded-xl p-3 text-center">
          <div className="text-[11px] text-slate-500 font-medium">{isVi ? 'Điểm trung bình' : 'Average Score'}</div>
          <div className="text-xl font-extrabold text-emerald-700 mt-0.5">{avgScore}</div>
        </div>
        <div className="bg-blue-50/80 border border-blue-100 rounded-xl p-3 text-center">
          <div className="text-[11px] text-slate-500 font-medium">{isVi ? 'Điểm cao nhất' : 'Highest'}</div>
          <div className="text-xl font-extrabold text-blue-700 mt-0.5">{maxScore.toFixed(2)}</div>
        </div>
        <div className="bg-amber-50/80 border border-amber-100 rounded-xl p-3 text-center">
          <div className="text-[11px] text-slate-500 font-medium">{isVi ? 'Điểm thấp nhất' : 'Lowest'}</div>
          <div className="text-xl font-extrabold text-amber-700 mt-0.5">{minScore.toFixed(2)}</div>
        </div>
        <div className="bg-violet-50/80 border border-violet-100 rounded-xl p-3 text-center col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-500 font-medium">{isVi ? 'Tỉ lệ đạt (>=5.0)' : 'Pass Rate'}</div>
          <div className="text-xl font-extrabold text-violet-700 mt-0.5">{passRate}%</div>
        </div>
      </div>

      {/* FILTER & SEARCH BAR */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2">
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="w-4 h-4 text-slate-500 flex-shrink-0" />
            <span className="text-xs text-slate-600 font-semibold whitespace-nowrap">{isVi ? 'Năm học:' : 'Year:'}</span>
            <select
              value={filterAcademicYear}
              onChange={e => onAcademicYearFilterChange(e.target.value)}
              disabled={sessions.length === 0}
              className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[36px] text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 min-w-0 max-w-full truncate disabled:opacity-60"
            >
              <option value="ALL">
                {sessions.length === 0 ? (isVi ? '-- Trống --' : '-- Empty --') : (isVi ? 'Tất cả năm học' : 'All Years')}
              </option>
              {availableYears.map(yr => (
                <option key={yr} value={yr}>
                  NH {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <Filter className="w-4 h-4 text-slate-500 flex-shrink-0" />
            <span className="text-xs text-slate-600 font-semibold whitespace-nowrap">{isVi ? 'Đợt chấm:' : 'Session:'}</span>
            <select
              value={filterSessionId}
              onChange={e => onFilterChange(e.target.value)}
              disabled={sessionsForYear.length === 0}
              className="flex-1 sm:flex-none sm:max-w-[260px] min-h-[42px] sm:min-h-[36px] text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 min-w-0 max-w-full truncate disabled:opacity-60"
            >
              <option value="ALL">
                {sessionsForYear.length === 0 ? (isVi ? '-- Trống --' : '-- Empty --') : (isVi ? 'Tất Cả Các Đợt' : 'All Sessions')}
              </option>
              {sessionsForYear.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} [{s.academicYear || '2026 - 2027'} • {s.semester || 'HK1'}]{s.isArchived ? ' [Đã lưu trữ]' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs text-slate-600 font-semibold whitespace-nowrap">{isVi ? 'Lớp:' : 'Class:'}</span>
            <select
              value={filterClassName}
              onChange={e => onClassFilterChange(e.target.value)}
              disabled={availableClasses.length === 0}
              className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[36px] text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-indigo-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 min-w-0 max-w-full truncate disabled:opacity-60"
            >
              <option value="ALL">
                {sessions.length === 0
                  ? (isVi ? '-- Trống --' : '-- Empty --')
                  : isVi ? `Tất cả lớp (${availableClasses.length})` : `All classes (${availableClasses.length})`}
              </option>
              {availableClasses.map(cls => {
                const cnt = sessionFilteredRecords.filter(r => r.className === cls).length;
                return (
                  <option key={cls} value={cls}>
                    Lớp {cls} ({cnt} bài)
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={isVi ? 'Tìm tên HS, SBD, mã đề, lớp...' : 'Search student, SBD, code, class...'}
            className="w-full min-h-[42px] sm:min-h-[36px] bg-slate-50 border border-slate-300 text-xs font-semibold pl-9 pr-10 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 text-xs font-bold rounded-lg"
              title="Xóa từ khóa tìm kiếm"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* QUICK REVIEW FILTER BAR */}
      {reviewCount > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 -mt-1">
          <button
            type="button"
            onClick={() => setReviewFilter('all')}
            className={`shrink-0 min-h-[36px] sm:min-h-[32px] px-3 py-1 rounded-lg border text-xs font-bold transition ${
              activeReviewFilter === 'all'
                ? 'bg-slate-800 text-white border-slate-900 shadow-xs'
                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
            }`}
          >
            {isVi ? `Tất cả (${classMatchedRecords.length})` : `All (${classMatchedRecords.length})`}
          </button>
          <button
            type="button"
            onClick={() => setReviewFilter(prev => (prev === 'review' ? 'all' : 'review'))}
            className={`shrink-0 min-h-[36px] sm:min-h-[32px] px-3 py-1 rounded-lg border text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
              activeReviewFilter === 'review'
                ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{isVi ? `Cần kiểm tra (${reviewCount})` : `Needs review (${reviewCount})`}</span>
          </button>
          {errorCount > 0 && (
            <button
              type="button"
              onClick={() => setReviewFilter(prev => (prev === 'error' ? 'all' : 'error'))}
              className={`shrink-0 min-h-[36px] sm:min-h-[32px] px-3 py-1 rounded-lg border text-xs font-extrabold transition ${
                activeReviewFilter === 'error'
                  ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                  : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-300'
              }`}
            >
              {isVi ? `Lỗi / Chưa chấm (${errorCount})` : `Errors (${errorCount})`}
            </button>
          )}
          {marksWarningCount > 0 && (
            <button
              type="button"
              onClick={() => setReviewFilter(prev => (prev === 'marks' ? 'all' : 'marks'))}
              className={`shrink-0 min-h-[36px] sm:min-h-[32px] px-3 py-1 rounded-lg border text-xs font-bold transition ${
                activeReviewFilter === 'marks'
                  ? 'bg-orange-600 text-white border-orange-700 shadow-xs'
                  : 'bg-orange-50 hover:bg-orange-100 text-orange-900 border-orange-300'
              }`}
            >
              {isVi ? `Tô mờ / Trùng ô (${marksWarningCount})` : `Faint / Double (${marksWarningCount})`}
            </button>
          )}
          {duplicateSbdCount > 0 && (
            <button
              type="button"
              onClick={() => setReviewFilter(prev => (prev === 'duplicate_sbd' ? 'all' : 'duplicate_sbd'))}
              className={`shrink-0 min-h-[36px] sm:min-h-[32px] px-3 py-1 rounded-lg border text-xs font-bold transition ${
                activeReviewFilter === 'duplicate_sbd'
                  ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                  : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-300'
              }`}
            >
              {isVi ? `Trùng SBD (${duplicateSbdCount})` : `Duplicate SBD (${duplicateSbdCount})`}
            </button>
          )}
        </div>
      )}

      {/* MOBILE CARD ROSTER (< md) */}
      <div className="md:hidden space-y-2.5">
        {filteredRecords.map((rec, idx) => {
          const flags = flagsByRecordId.get(rec.id);
          const isErrorRecord = Boolean(flags?.isError);
          const isFlaggedWarning = !isErrorRecord && Boolean(flags?.needsReview);
          const isLastReviewed = Boolean(lastReviewedRecordId && rec.id === lastReviewedRecordId);
          return (
          <div
            key={rec.id}
            className={`border rounded-xl p-3 space-y-2.5 shadow-xs ${
              isLastReviewed
                ? 'ring-2 ring-indigo-500 border-indigo-400 bg-indigo-50/60'
                : isErrorRecord
                  ? 'border-rose-300 bg-rose-50/70'
                  : isFlaggedWarning
                    ? 'border-amber-300 bg-amber-50/40'
                    : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-400">#{idx + 1}</span>
                  <span className="font-bold text-slate-900 text-sm truncate">{rec.studentName}</span>
                  {isLastReviewed && (
                    <span className="text-[10px] bg-indigo-600 text-white font-extrabold px-1.5 py-0.5 rounded">
                      Vừa xem
                    </span>
                  )}
                  {isErrorRecord && (
                    <span className="inline-flex items-center gap-1 text-[10px] bg-rose-600 text-white font-extrabold px-1.5 py-0.5 rounded">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Lỗi / Chưa chấm</span>
                    </span>
                  )}
                  {flags?.hasMultiple && (
                    <span className="text-[10px] bg-orange-100 text-orange-900 border border-orange-300 font-bold px-1.5 py-0.5 rounded">
                      Tô trùng
                    </span>
                  )}
                  {flags?.hasDoubtful && (
                    <span className="text-[10px] bg-amber-100 text-amber-900 border border-amber-300 font-bold px-1.5 py-0.5 rounded">
                      Tô mờ
                    </span>
                  )}
                  {flags?.isDuplicateSbd && (
                    <span className="text-[10px] bg-indigo-100 text-indigo-800 border border-indigo-300 font-bold px-1.5 py-0.5 rounded">
                      Trùng SBD
                    </span>
                  )}
                  {rec.studentId && (
                    <span className="text-[10px] bg-indigo-50 text-indigo-700 font-mono font-bold px-1.5 py-0.5 rounded border border-indigo-200">
                      SBD: {rec.studentId}
                    </span>
                  )}
                </div>
                {isErrorRecord && rec.gradingError && (
                  <p className="text-[11px] font-semibold text-rose-700 leading-snug">
                    {rec.gradingError}
                  </p>
                )}
                {(() => {
                  const recTmpl = getRecordTemplate(rec);
                  return (
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                      <span className="font-bold text-indigo-700">Lớp {rec.className}</span>
                      <span>• Mã {rec.examCode}</span>
                      <span>• P1: {formatRecordPartScore(rec, 1, recTmpl, 'đ')}</span>
                      <span>• P2: {formatRecordPartScore(rec, 2, recTmpl, 'đ')}</span>
                      <span>• P3: {formatRecordPartScore(rec, 3, recTmpl, 'đ')}</span>
                      <span>• P4: {formatRecordPartScore(rec, 4, recTmpl, 'đ')}</span>
                    </div>
                  );
                })()}
              </div>

              <span
                className={`font-black text-sm px-2.5 py-1 rounded-lg shrink-0 ${
                  isErrorRecord
                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                    : rec.totalScore >= 8.0
                      ? 'bg-emerald-100 text-emerald-800'
                      : rec.totalScore >= 5.0
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-rose-100 text-rose-800'
                }`}
              >
                {isErrorRecord ? 'LỖI' : `${rec.totalScore.toFixed(2)}đ`}
              </span>
            </div>

            <div className="pt-2 border-t border-slate-200/80 flex items-center gap-1.5">
              {isErrorRecord && onRetakeRecord ? (
                <button
                  onClick={() => onRetakeRecord(rec)}
                  className="flex-1 min-h-[42px] py-2 px-2.5 text-xs bg-rose-600 hover:bg-rose-700 text-white shadow-xs rounded-xl font-bold transition inline-flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>Chụp lại</span>
                </button>
              ) : (
                <button
                  onClick={() => onViewRecord(rec, filteredRecordIds)}
                  className="flex-1 min-h-[42px] py-2 px-2.5 text-xs bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl font-bold transition inline-flex items-center justify-center gap-1.5"
                >
                  <Eye className="w-4 h-4 shrink-0 text-indigo-600" />
                  <span>Xem ảnh</span>
                </button>
              )}
              <button
                onClick={() => onRegradeRecord(rec, filteredRecordIds)}
                className="flex-1 min-h-[42px] py-2 px-2.5 text-xs bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl font-bold transition inline-flex items-center justify-center gap-1.5"
              >
                <Edit3 className="w-4 h-4 shrink-0" />
                <span>Phúc khảo</span>
              </button>
              <button
                onClick={() => onViewScorecard(rec)}
                className="min-h-[42px] min-w-[42px] px-2.5 text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl font-bold transition inline-flex items-center justify-center gap-1 shrink-0"
                title="Xem phiếu điểm"
              >
                <FileText className="w-4 h-4 shrink-0" />
              </button>
              {!isErrorRecord && onRetakeRecord && (
                <button
                  onClick={() => onRetakeRecord(rec)}
                  className="min-h-[42px] min-w-[42px] p-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-xl transition inline-flex items-center justify-center shrink-0"
                  title="Chụp lại bài này"
                >
                  <Camera className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={() => onDeleteRecord(rec.id)}
                className="min-h-[42px] min-w-[42px] p-2 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-300 rounded-xl transition inline-flex items-center justify-center shrink-0"
                title="Xóa bài này"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
          );
        })}

        {filteredRecords.length === 0 && (
          <div className="border border-dashed border-slate-300 rounded-xl bg-slate-50/70 text-center py-10 px-4 text-slate-600 text-xs space-y-1.5">
            <p className="font-bold text-slate-800">
              {isVi ? 'Chưa có bài thi nào phù hợp bộ lọc.' : 'No exam records match this view.'}
            </p>
            <p className="text-xs text-slate-600">
              {isVi
                ? 'Chuyển sang tab "Soi Chấm" để chấm bài mới hoặc chọn lại Năm học / Đợt chấm / Lớp.'
                : 'Switch to Scanner tab to grade test sheets or adjust filters above.'}
            </p>
          </div>
        )}
      </div>

      {/* DESKTOP & TABLET ROSTER TABLE (>= md) */}
      <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs sm:text-sm text-slate-600">
          <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[11px] tracking-wider border-b border-slate-200">
            <tr>
              <th className="py-3 px-3">STT</th>
              <th className="py-3 px-3">{isVi ? 'Học sinh / SBD' : 'Student'}</th>
              <th className="py-3 px-3">{isVi ? 'Lớp' : 'Class'}</th>
              <th className="py-3 px-3">{isVi ? 'Mã đề' : 'Code'}</th>
              <th className="py-3 px-3">Phần I</th>
              <th className="py-3 px-3">Phần II</th>
              <th className="py-3 px-3">Phần III</th>
              <th className="py-3 px-3">Phần IV</th>
              <th className="py-3 px-3 font-extrabold">{isVi ? 'Tổng điểm' : 'Total'}</th>
              <th className="py-3 px-3">{isVi ? 'Thời gian' : 'Time'}</th>
              <th className="py-3 px-3 text-right">{isVi ? 'Thao tác' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRecords.map((rec, idx) => {
              const recTmpl = getRecordTemplate(rec);
              const p1Str = formatRecordPartScore(rec, 1, recTmpl, 'đ');
              const p2Str = formatRecordPartScore(rec, 2, recTmpl, 'đ');
              const p3Str = formatRecordPartScore(rec, 3, recTmpl, 'đ');
              const p4Str = formatRecordPartScore(rec, 4, recTmpl, 'đ');
              const flags = flagsByRecordId.get(rec.id);
              const isErrorRecord = Boolean(flags?.isError);
              const isFlaggedWarning = !isErrorRecord && Boolean(flags?.needsReview);
              const isLastReviewed = Boolean(lastReviewedRecordId && rec.id === lastReviewedRecordId);
              return (
              <tr
                key={rec.id}
                className={`transition ${
                  isLastReviewed
                    ? 'bg-indigo-50/80 ring-1 ring-inset ring-indigo-400 hover:bg-indigo-50'
                    : isErrorRecord
                      ? 'bg-rose-50/70 hover:bg-rose-50'
                      : isFlaggedWarning
                        ? 'bg-amber-50/40 hover:bg-amber-50/70'
                        : 'hover:bg-slate-50'
                }`}
              >
                <td className="py-3 px-3 font-semibold text-slate-600 tabular-nums">{idx + 1}</td>
                <td className="py-3 px-3 font-bold text-slate-900">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span>{rec.studentName}</span>
                    {isLastReviewed && (
                      <span className="text-[10px] bg-indigo-600 text-white font-extrabold px-1.5 py-0.5 rounded">
                        Vừa xem
                      </span>
                    )}
                    {isErrorRecord && (
                      <span
                        className="inline-flex items-center gap-1 text-[10px] bg-rose-600 text-white font-extrabold px-1.5 py-0.5 rounded"
                        title={rec.gradingError || 'Bài lỗi chưa chấm'}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        <span>Lỗi / Chưa chấm</span>
                      </span>
                    )}
                    {flags?.hasMultiple && (
                      <span className="text-[10px] bg-orange-100 text-orange-900 border border-orange-300 font-bold px-1.5 py-0.5 rounded">
                        Tô trùng
                      </span>
                    )}
                    {flags?.hasDoubtful && (
                      <span className="text-[10px] bg-amber-100 text-amber-900 border border-amber-300 font-bold px-1.5 py-0.5 rounded">
                        Tô mờ
                      </span>
                    )}
                    {flags?.isDuplicateSbd && (
                      <span className="text-[10px] bg-indigo-100 text-indigo-800 border border-indigo-300 font-bold px-1.5 py-0.5 rounded">
                        Trùng SBD
                      </span>
                    )}
                    {rec.studentId && (
                      <span className="text-[11px] bg-indigo-50 text-indigo-800 font-mono font-bold px-1.5 py-0.5 rounded border border-indigo-200">
                        SBD: {rec.studentId}
                      </span>
                    )}
                  </div>
                  {isErrorRecord && rec.gradingError && (
                    <div className="text-[11px] font-medium text-rose-700 mt-0.5 max-w-[260px] truncate" title={rec.gradingError}>
                      {rec.gradingError}
                    </div>
                  )}
                </td>
                <td className="py-3 px-3 font-bold text-indigo-700">{rec.className}</td>
                <td className={`py-3 px-3 font-bold ${isErrorRecord ? 'text-rose-700' : 'text-slate-800'}`}>{rec.examCode}</td>
                <td className={`py-3 px-3 tabular-nums ${p1Str === '-' ? 'text-slate-500 font-semibold' : 'text-slate-800'}`}>{p1Str}</td>
                <td className={`py-3 px-3 tabular-nums ${p2Str === '-' ? 'text-slate-500 font-semibold' : 'text-slate-800'}`}>{p2Str}</td>
                <td className={`py-3 px-3 tabular-nums ${p3Str === '-' ? 'text-slate-500 font-semibold' : 'text-slate-800'}`}>{p3Str}</td>
                <td className={`py-3 px-3 tabular-nums ${p4Str === '-' ? 'text-slate-500 font-semibold' : 'text-slate-800'}`}>{p4Str}</td>
                <td className="py-3 px-3 tabular-nums">
                  <span
                    className={`font-black text-sm px-2 py-0.5 rounded-lg ${
                      isErrorRecord
                        ? 'bg-rose-100 text-rose-800 border border-rose-300'
                        : rec.totalScore >= 8.0
                          ? 'bg-emerald-100 text-emerald-900'
                          : rec.totalScore >= 5.0
                          ? 'bg-blue-100 text-blue-900'
                          : 'bg-rose-100 text-rose-900'
                    }`}
                  >
                    {isErrorRecord ? 'LỖI' : `${rec.totalScore.toFixed(2)}đ`}
                  </span>
                </td>
                <td className="py-3 px-3 text-slate-600 text-xs whitespace-nowrap">{rec.timestamp}</td>
                <td className="py-3 px-3 text-right whitespace-nowrap space-x-1">
                  {onRetakeRecord && (
                    <button
                      onClick={() => onRetakeRecord(rec)}
                      className={`px-2.5 py-1.5 text-xs rounded-lg font-bold transition inline-flex items-center gap-1 ${
                        isErrorRecord
                          ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300'
                      }`}
                      title="Chụp hoặc tải lại ảnh bài này để chấm đè vào đúng vị trí"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Chụp lại</span>
                    </button>
                  )}
                  <button
                    onClick={() => onRegradeRecord(rec, filteredRecordIds)}
                    className="px-2.5 py-1.5 text-xs bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg font-bold transition inline-flex items-center gap-1"
                    title="Mở lại bài đã chấm để phúc khảo và điều chỉnh đáp án"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Phúc khảo</span>
                  </button>
                  <button
                    onClick={() => onViewScorecard(rec)}
                    className="px-2.5 py-1.5 text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg font-bold transition inline-flex items-center gap-1"
                    title="Xem & in phiếu báo điểm chi tiết cho học sinh"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Phiếu Điểm</span>
                  </button>
                  <button
                    onClick={() => onViewRecord(rec, filteredRecordIds)}
                    className="px-2.5 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-lg font-semibold transition inline-flex items-center gap-1"
                    title="Xem ảnh minh chứng bài làm đã chấm"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Ảnh Bài</span>
                  </button>
                  <button
                    onClick={() => onDeleteRecord(rec.id)}
                    className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                    title="Xóa bài này"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>

        {filteredRecords.length === 0 && (
          <div className="text-center py-12 text-slate-600 text-xs space-y-2">
            <p className="font-bold text-slate-800">{isVi ? 'Chưa có bài thi nào trong đợt này.' : 'No exam records in this session yet.'}</p>
            <p className="text-xs text-slate-600">
              {isVi ? 'Hãy sang tab "Soi Chấm" để chấm các bài thi của học sinh.' : 'Switch to Scanner tab to grade test sheets.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
