import React, { useMemo, useState } from 'react';
import {
  X,
  Archive,
  ArchiveRestore,
  Trash2,
  Package,
  ImageOff,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  FolderArchive
} from 'lucide-react';
import { ExamSession, GradedRecord, Language } from '../types';
import { mergeClassLists } from '../services/omr';

interface SessionArchiveModalProps {
  language: Language;
  sessions: ExamSession[];
  records: GradedRecord[];
  activeSessionId: string;
  onClose: () => void;
  onSelectActiveSession: (sessionId: string) => void;
  onToggleArchiveSession: (sessionId: string) => void;
  onStripSessionImages: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onDeleteAllSessions: () => Promise<boolean | void> | boolean | void;
  onExportSessionZip: (sessionId: string) => Promise<void> | void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export const SessionArchiveModal: React.FC<SessionArchiveModalProps> = ({
  language,
  sessions,
  records,
  activeSessionId,
  onClose,
  onSelectActiveSession,
  onToggleArchiveSession,
  onStripSessionImages,
  onDeleteSession,
  onDeleteAllSessions,
  onExportSessionZip
}) => {
  const isVi = language === 'vi';
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'ARCHIVED'>('ALL');
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    sessionId: string;
    type: 'delete' | 'strip';
  } | null>(null);
  const [pendingDeleteAll, setPendingDeleteAll] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<{
    type: 'warning' | 'success';
    text: string;
  } | null>(null);

  const availableYears = useMemo(() => {
    const years = Array.from(
      new Set(sessions.map(s => (s.academicYear || '2026 - 2027').trim()).filter(Boolean))
    ).sort((a, b) => b.localeCompare(a, 'vi'));
    return years;
  }, [sessions]);

  const effectiveYearFilter =
    yearFilter !== 'ALL' && availableYears.includes(yearFilter) ? yearFilter : 'ALL';

  const totalImageBytes = useMemo(
    () => records.reduce((acc, r) => acc + (r.annotatedImgData ? r.annotatedImgData.length : 0), 0),
    [records]
  );

  const filteredSessions = useMemo(() => {
    return sessions.filter(s => {
      const y = (s.academicYear || '2026 - 2027').trim();
      const matchYear = effectiveYearFilter === 'ALL' || y === effectiveYearFilter;
      const matchStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && !s.isArchived) ||
        (statusFilter === 'ARCHIVED' && Boolean(s.isArchived));
      return matchYear && matchStatus;
    });
  }, [sessions, effectiveYearFilter, statusFilter]);

  const activeCount = sessions.filter(s => !s.isArchived).length;
  const archivedCount = sessions.filter(s => Boolean(s.isArchived)).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center">
              <FolderArchive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-800">
                {isVi ? 'Lưu Trữ & Dọn Đợt Chấm Cũ' : 'Archive & Cleanup Grading Sessions'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isVi
                  ? 'Ẩn đợt đã dạy xong để danh sách chấm gọn nhẹ, tải ZIP sao lưu, hoặc xóa riêng từng đợt cũ kèm ảnh bài thi.'
                  : 'Hide completed sessions, backup as ZIP, strip old images, or delete individual sessions.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-xl transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary & Filters */}
        <div className="px-4 sm:px-5 py-3 bg-white border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold">
                Tổng: {sessions.length} đợt ({records.length} bài)
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                Đang hiện khi chấm: {activeCount} đợt
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
                Đã lưu trữ: {archivedCount} đợt
              </span>
            </div>
            <div
              className={`px-2.5 py-1 rounded-lg border font-bold ${
                totalImageBytes > 3.5 * 1024 * 1024
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              Dung lượng ảnh hiện tại: {formatBytes(totalImageBytes)}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="text-xs font-bold text-slate-700">Năm học:</span>
              <select
                value={effectiveYearFilter}
                onChange={e => setYearFilter(e.target.value)}
                disabled={sessions.length === 0}
                className="flex-1 sm:flex-none min-h-[40px] sm:min-h-[34px] text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-800 disabled:opacity-60"
              >
                <option value="ALL">
                  {sessions.length === 0 ? '-- Trống --' : `Tất cả năm học (${sessions.length})`}
                </option>
                {availableYears.map(y => (
                  <option key={y} value={y}>
                    Năm học {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-wrap">
              <div className="grid grid-cols-3 sm:flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
                {(['ALL', 'ACTIVE', 'ARCHIVED'] as const).map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1 rounded-lg transition text-center ${
                      statusFilter === st
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'ALL' ? 'Tất cả' : st === 'ACTIVE' ? 'Đang dạy' : 'Lưu trữ'}
                  </button>
                ))}
              </div>

              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingConfirm(null);
                    setFeedbackNotice(null);
                    setPendingDeleteAll(true);
                  }}
                  className="w-full sm:w-auto min-h-[40px] sm:min-h-[34px] px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa tất cả đợt cũ</span>
                </button>
              )}
            </div>
          </div>

          {pendingDeleteAll && sessions.length > 0 && (
            <div className="p-3 rounded-xl border bg-rose-50 border-rose-300 text-rose-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-0.5">
                <div className="font-extrabold">
                  Xác nhận XÓA HẾT toàn bộ {sessions.length} đợt chấm và {records.length} bài thi?
                </div>
                <div className="text-[11px] opacity-90">
                  Sau khi xóa hết, mục Đợt chấm và Năm học sẽ hiển thị trống để bạn tạo đợt mới từ đầu.
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-center flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setPendingDeleteAll(false)}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const result = await onDeleteAllSessions();
                    if (result === false) {
                      setPendingDeleteAll(false);
                      return;
                    }
                    setPendingDeleteAll(false);
                    setYearFilter('ALL');
                    setFeedbackNotice({
                      type: 'success',
                      text: 'Đã xóa toàn bộ đợt chấm cũ. Danh sách Đợt chấm và Năm học hiện đang trống.'
                    });
                  }}
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg shadow-xs whitespace-nowrap"
                >
                  Xác nhận XÓA HẾT
                </button>
              </div>
            </div>
          )}

          {feedbackNotice && (
            <div
              className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                feedbackNotice.type === 'warning'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <span>{feedbackNotice.text}</span>
              <button
                type="button"
                onClick={() => setFeedbackNotice(null)}
                className="text-slate-500 hover:text-slate-800 font-bold px-1.5"
              >
                ✕
              </button>
            </div>
          )}
        </div>

        {/* Sessions List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/70">
          {filteredSessions.length === 0 ? (
            <div className="text-center py-12 text-xs text-slate-400">
              {sessions.length === 0
                ? 'Hiện chưa có đợt chấm nào (đã xóa hết). Hãy đóng cửa sổ và bấm "Tạo Đợt Chấm Mới" để bắt đầu.'
                : 'Không có đợt chấm nào phù hợp bộ lọc hiện tại.'}
            </div>
          ) : (
            filteredSessions.map(sess => {
              const sessRecords = records.filter(r => r.sessionId === sess.id);
              const classes = mergeClassLists(
                sess.classes,
                sess.className,
                sessRecords.map(r => r.className)
              );
              const imgBytes = sessRecords.reduce(
                (acc, r) => acc + (r.annotatedImgData ? r.annotatedImgData.length : 0),
                0
              );
              const imgCount = sessRecords.filter(r => Boolean(r.annotatedImgData)).length;
              const isCurrentActive = sess.id === activeSessionId;
              const yearLabel = sess.academicYear || '2026 - 2027';
              const semLabel = sess.semester || 'HK1';

              return (
                <div
                  key={sess.id}
                  className={`rounded-2xl border p-3.5 sm:p-4 transition bg-white shadow-xs space-y-3 ${
                    sess.isArchived
                      ? 'border-slate-200 opacity-90 bg-slate-50/60'
                      : isCurrentActive
                      ? 'border-indigo-300 ring-1 ring-indigo-200'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-slate-900 truncate">
                          {sess.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                          {yearLabel} • {semLabel}
                        </span>
                        {sess.isArchived ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-200 text-slate-700">
                            Đã lưu trữ (ẩn)
                          </span>
                        ) : isCurrentActive ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Đang chọn chấm</span>
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 font-medium">
                        <span>Môn: <strong className="text-slate-700">{sess.subject || 'Chưa rõ'}</strong></span>
                        <span>• Tạo ngày: {sess.createdAt}</span>
                        <span>
                          • Số lớp: <strong className="text-slate-700">{classes.length}</strong>
                          {classes.length > 0 ? ` (${classes.join(', ')})` : ''}
                        </span>
                        <span>• Bài thi: <strong className="text-indigo-700">{sessRecords.length} bài</strong></span>
                        <span>
                          • Ảnh lưu: <strong className="text-slate-700">{imgCount} ảnh ({formatBytes(imgBytes)})</strong>
                        </span>
                      </div>
                    </div>

                    {!sess.isArchived && !isCurrentActive && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectActiveSession(sess.id);
                          onClose();
                        }}
                        className="w-full sm:w-auto min-h-[40px] sm:min-h-[30px] px-3 sm:px-2.5 py-1.5 sm:py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold self-start sm:self-center whitespace-nowrap"
                      >
                        Chọn chấm đợt này
                      </button>
                    )}
                  </div>

                  {/* Per-session actions */}
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      disabled={sessRecords.length === 0 || exportingId === sess.id}
                      onClick={async () => {
                        setExportingId(sess.id);
                        try {
                          await onExportSessionZip(sess.id);
                        } finally {
                          setExportingId(null);
                        }
                      }}
                      className="min-h-[40px] sm:min-h-[32px] px-3 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white font-bold rounded-xl sm:rounded-lg transition flex items-center justify-center gap-1.5"
                      title="Tải xuống toàn bộ ảnh + điểm + đáp án của đợt này thành 1 file .ZIP trước khi dọn dẹp"
                    >
                      <Package className="w-3.5 h-3.5 shrink-0" />
                      <span>{exportingId === sess.id ? 'Đang nén ZIP...' : 'Tải ZIP Sao Lưu Đợt Này'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleArchiveSession(sess.id)}
                      className={`min-h-[40px] sm:min-h-[32px] px-3 py-1.5 font-bold rounded-xl sm:rounded-lg border transition flex items-center justify-center gap-1.5 ${
                        sess.isArchived
                          ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                      }`}
                      title={
                        sess.isArchived
                          ? 'Khôi phục đợt này về danh sách chấm bài hằng ngày'
                          : 'Ẩn đợt này khỏi màn hình Chấm Bài (vẫn giữ điểm trong Sổ Điểm)'
                      }
                    >
                      {sess.isArchived ? (
                        <>
                          <ArchiveRestore className="w-3.5 h-3.5 shrink-0" />
                          <span>Khôi phục về Chấm Bài</span>
                        </>
                      ) : (
                        <>
                          <Archive className="w-3.5 h-3.5 shrink-0" />
                          <span>Lưu trữ (Ẩn khỏi Chấm Bài)</span>
                        </>
                      )}
                    </button>

                    {imgCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setFeedbackNotice(null);
                          setPendingConfirm({ sessionId: sess.id, type: 'strip' });
                        }}
                        className="min-h-[40px] sm:min-h-[32px] px-3 py-1.5 bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200 font-bold rounded-xl sm:rounded-lg transition flex items-center justify-center gap-1.5"
                        title="Chỉ xóa ảnh nặng trong bộ nhớ trình duyệt, vẫn giữ lại toàn bộ bảng điểm của đợt này"
                      >
                        <ImageOff className="w-3.5 h-3.5 shrink-0" />
                        <span>Dọn ảnh nhẹ máy (Giữ điểm)</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setPendingDeleteAll(false);
                        setFeedbackNotice(null);
                        setPendingConfirm({ sessionId: sess.id, type: 'delete' });
                      }}
                      className="min-h-[40px] sm:min-h-[32px] px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-xl sm:rounded-lg transition flex items-center justify-center gap-1.5 sm:ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Xóa đợt &amp; bài thi</span>
                    </button>
                  </div>

                  {/* Inline Confirmation Bar (works reliably inside iframe without window.confirm) */}
                  {pendingConfirm?.sessionId === sess.id && (
                    <div
                      className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        pendingConfirm.type === 'delete'
                          ? 'bg-rose-50 border-rose-300 text-rose-950'
                          : 'bg-orange-50 border-orange-300 text-orange-950'
                      }`}
                    >
                      <div className="space-y-0.5">
                        {pendingConfirm.type === 'delete' ? (
                          <>
                            <div className="font-extrabold">
                              Xác nhận XÓA HẲN đợt &ldquo;{sess.name}&rdquo; ({yearLabel}) cùng {sessRecords.length} bài thi?
                            </div>
                            <div className="text-[11px] opacity-90">
                              Các đợt chấm khác vẫn được giữ nguyên vẹn. Nếu muốn lưu lại điểm & ảnh trước khi xóa, hãy bấm &ldquo;Tải ZIP Sao Lưu&rdquo;.
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="font-extrabold">
                              Xác nhận xóa {imgCount} ảnh ({formatBytes(imgBytes)}) của đợt &ldquo;{sess.name}&rdquo;?
                            </div>
                            <div className="text-[11px] opacity-90">
                              Toàn bộ bảng điểm và tên/SBD học sinh vẫn được giữ nguyên.
                            </div>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => setPendingConfirm(null)}
                          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold rounded-lg"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (pendingConfirm.type === 'delete') {
                              onDeleteSession(sess.id);
                              setFeedbackNotice({
                                type: 'success',
                                text: `Đã xóa xong đợt "${sess.name}" và ${sessRecords.length} bài thi thuộc đợt này.`
                              });
                            } else {
                              onStripSessionImages(sess.id);
                              setFeedbackNotice({
                                type: 'success',
                                text: `Đã dọn sạch ${imgCount} ảnh của đợt "${sess.name}" (toàn bộ bảng điểm vẫn được giữ lại).`
                              });
                            }
                            setPendingConfirm(null);
                          }}
                          className={`px-3.5 py-1.5 text-white font-bold rounded-lg shadow-xs ${
                            pendingConfirm.type === 'delete'
                              ? 'bg-rose-600 hover:bg-rose-700'
                              : 'bg-orange-600 hover:bg-orange-700'
                          }`}
                        >
                          {pendingConfirm.type === 'delete' ? 'Xác nhận XÓA HẲN' : 'Xác nhận dọn ảnh'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer tip */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
            <span>
              Mẹo cuối năm học: Bấm <strong>Tải ZIP Sao Lưu</strong> để cất lên Google Drive/ổ cứng, rồi <strong>Dọn ảnh</strong> hoặc <strong>Xóa đợt cũ</strong> (có thể nạp lại file ZIP bất cứ lúc nào).
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[40px] sm:min-h-[34px] px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl text-xs"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
