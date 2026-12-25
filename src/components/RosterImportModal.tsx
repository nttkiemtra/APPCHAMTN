import React, { useRef, useState } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  Users,
  CheckCircle,
  Trash2,
  AlertTriangle
} from 'lucide-react';
import {
  RosterEntry,
  parseRosterFile,
  parseRosterFromText,
  downloadSampleRosterExcel
} from '../services/rosterService';
import { appConfirm, appToast } from '../services/dialogService';

interface RosterImportModalProps {
  sessionName: string;
  currentRoster: RosterEntry[];
  matchingRecordsCount: number;
  onSaveRoster: (entries: RosterEntry[], applyToExisting: boolean) => void;
  onClearRoster: () => void;
  onClose: () => void;
}

export const RosterImportModal: React.FC<RosterImportModalProps> = ({
  sessionName,
  currentRoster,
  matchingRecordsCount,
  onSaveRoster,
  onClearRoster,
  onClose
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [draftEntries, setDraftEntries] = useState<RosterEntry[]>(currentRoster);
  const [pasteText, setPasteText] = useState('');
  const [activeMode, setActiveMode] = useState<'file' | 'paste'>('file');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setIsLoadingFile(true);
    try {
      const parsed = await parseRosterFile(file);
      if (parsed.length === 0) {
        setErrorMsg('Không tìm thấy dòng hợp lệ có cột SBD và Họ tên trong tệp đã chọn.');
        return;
      }
      setDraftEntries(parsed);
      appToast(`Đã đọc ${parsed.length} học sinh từ "${file.name}".`, 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể đọc tệp Excel/CSV.');
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handleParsePaste = () => {
    setErrorMsg(null);
    const parsed = parseRosterFromText(pasteText);
    if (parsed.length === 0) {
      setErrorMsg('Chưa nhận diện được dòng học sinh nào. Ví dụ: 001 [Tab] Nguyễn Minh Anh [Tab] 9A1');
      return;
    }
    setDraftEntries(parsed);
    appToast(`Đã tách ${parsed.length} học sinh từ văn bản.`, 'success');
  };

  const handleClear = async () => {
    const ok = await appConfirm({
      title: 'Xóa danh sách lớp khỏi đợt chấm?',
      message: 'Danh sách SBD → Họ tên của đợt này sẽ bị xóa (điểm và bài thi đã chấm vẫn giữ nguyên).',
      confirmLabel: 'Xóa danh sách',
      tone: 'danger'
    });
    if (!ok) return;
    onClearRoster();
    setDraftEntries([]);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92dvh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Danh Sách Lớp &amp; Khớp SBD Tự Động
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Đợt: {sessionName || 'Hiện tại'} • Tự điền họ tên khi quét hoặc cập nhật bài đã chấm
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Mode Tabs */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setActiveMode('file')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeMode === 'file' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Tải Excel / CSV
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('paste')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeMode === 'paste' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Dán từ Excel / Zalo
              </button>
            </div>

            <button
              type="button"
              onClick={downloadSampleRosterExcel}
              className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải file mẫu .xlsx</span>
            </button>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeMode === 'file' ? (
            <div className="border-2 border-dashed border-indigo-200 bg-indigo-50/40 rounded-xl p-5 text-center space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                className="hidden"
                onChange={handleFileChange}
              />
              <FileSpreadsheet className="w-8 h-8 text-indigo-600 mx-auto" />
              <div className="font-bold text-slate-800">
                Chọn file Excel (.xlsx, .xls) hoặc .csv
              </div>
              <p className="text-[11px] text-slate-600">
                Tự nhận diện cột <strong>SBD / Mã HS</strong>, <strong>Họ và tên</strong> (hoặc tách Họ + Tên), và <strong>Lớp</strong>.
              </p>
              <button
                type="button"
                disabled={isLoadingFile}
                onClick={() => fileInputRef.current?.click()}
                className="mt-1 min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl inline-flex items-center gap-1.5 shadow-sm"
              >
                <Upload className="w-4 h-4" />
                <span>{isLoadingFile ? 'Đang đọc file...' : 'Chọn tệp danh sách lớp'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <textarea
                value={pasteText}
                onChange={e => setPasteText(e.target.value)}
                rows={5}
                placeholder={`001\tNguyễn Minh Anh\t9A1\n002\tTrần Hoàng Bảo\t9A1\n003\tLê Thu Hà\t9A2`}
                className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={handleParsePaste}
                className="min-h-[38px] px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl"
              >
                Đọc danh sách vừa dán
              </button>
            </div>
          )}

          {/* Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">
                Xem trước ({draftEntries.length} học sinh)
              </span>
              {currentRoster.length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="text-rose-600 hover:text-rose-800 font-bold inline-flex items-center gap-1 text-[11px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa danh sách đã lưu</span>
                </button>
              )}
            </div>

            {draftEntries.length === 0 ? (
              <div className="p-5 text-center border border-slate-200 rounded-xl bg-slate-50 text-slate-500">
                Chưa có học sinh nào trong danh sách của đợt chấm này.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 w-24">SBD</th>
                      <th className="py-2 px-3">Họ và tên</th>
                      <th className="py-2 px-3 w-20">Lớp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draftEntries.slice(0, 12).map((row, idx) => (
                      <tr key={`${row.sbd}-${idx}`}>
                        <td className="py-1.5 px-3 font-mono font-bold text-indigo-700">{row.sbd}</td>
                        <td className="py-1.5 px-3 font-semibold text-slate-900">{row.name}</td>
                        <td className="py-1.5 px-3 text-slate-600">{row.className || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {draftEntries.length > 12 && (
                  <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 text-center">
                    ... và {draftEntries.length - 12} học sinh khác
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={draftEntries.length === 0}
            onClick={() => {
              onSaveRoster(draftEntries, false);
              onClose();
            }}
            className="min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-white hover:bg-indigo-50 disabled:opacity-50 text-indigo-700 border border-indigo-300 text-xs font-bold rounded-xl"
          >
            Lưu danh sách
          </button>
          <button
            type="button"
            disabled={draftEntries.length === 0}
            onClick={() => {
              onSaveRoster(draftEntries, true);
              onClose();
            }}
            className="min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 shadow-sm"
          >
            <CheckCircle className="w-4 h-4" />
            <span>
              Lưu &amp; Điền tên{matchingRecordsCount > 0 ? ` (${matchingRecordsCount} bài)` : ''}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
