import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Key,
  Cloud,
  CloudDownload,
  CloudUpload,
  RefreshCw,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Info
} from 'lucide-react';
import { ExamSession, GradedRecord, Language, UserProfile } from '../types';
import { testConnection } from '../services/firebase';
import { appAlert, appConfirm, appToast } from '../services/dialogService';

interface SecurityTabProps {
  language: Language;
  userProfile: UserProfile | null;
  canGrade?: boolean;
  onUpdateUserProfile: (profile: UserProfile) => void;
  sessions: ExamSession[];
  records: GradedRecord[];
  onImportArchive?: (file: File) => Promise<void> | void;
  onSyncToCloud?: (
    onProgress?: (msg: string) => void
  ) => Promise<{ syncedSessions: number; syncedRecords: number; alreadyUpToDate: boolean } | null>;
  onRestoreFromCloud?: (
    onProgress?: (msg: string) => void
  ) => Promise<{
    restoredSessions: number;
    restoredRecords: number;
    totalCloudSessions: number;
    totalCloudRecords: number;
  } | null>;
  onOpenHistory?: () => void;
  onRequireAuth?: () => void;
}

export const SecurityTab: React.FC<SecurityTabProps> = ({
  language,
  userProfile,
  canGrade = false,
  onUpdateUserProfile,
  sessions,
  records,
  onImportArchive,
  onSyncToCloud,
  onRestoreFromCloud,
  onOpenHistory,
  onRequireAuth
}) => {
  const isVi = language === 'vi';
  const [pinInput, setPinInput] = useState(userProfile?.twoFactorPin || '1234');
  const [is2FaEnabled, setIs2FaEnabled] = useState(userProfile?.twoFactorEnabled || false);
  const [isTestingCloud, setIsTestingCloud] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [isRestoringCloud, setIsRestoringCloud] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');
  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  const pendingSyncCount = records.filter(r => r.syncedToCloud !== true).length;

  useEffect(() => {
    setPinInput(userProfile?.twoFactorPin || '1234');
    setIs2FaEnabled(Boolean(userProfile?.twoFactorEnabled));
  }, [userProfile?.twoFactorEnabled, userProfile?.twoFactorPin, userProfile?.email]);

  const handleSave2Fa = () => {
    if (!userProfile || !canGrade) {
      onRequireAuth?.();
      return;
    }
    const cleanPin = pinInput.trim();
    if (is2FaEnabled && (!cleanPin || cleanPin.length < 4 || !/^\d+$/.test(cleanPin))) {
      appAlert(
        isVi ? 'Vui lòng đặt mã PIN bảo mật gồm 4-6 chữ số.' : 'PIN must be 4-6 numeric digits.',
        'warning'
      );
      return;
    }

    const updated: UserProfile = {
      ...userProfile,
      twoFactorEnabled: is2FaEnabled,
      twoFactorPin: cleanPin || '1234'
    };

    onUpdateUserProfile(updated);
    appToast(isVi ? 'Đã lưu cấu hình bảo mật 2 lớp (2FA) thành công!' : '2FA settings saved successfully!', 'success');
  };

  const handleTestCloudConnection = async () => {
    setIsTestingCloud(true);
    setCloudStatus(null);
    const ok = await testConnection();
    setIsTestingCloud(false);
    setCloudStatus(ok ? 'connected' : 'offline');
  };

  const handleSyncToFirestore = async () => {
    if (!userProfile || !canGrade) {
      onRequireAuth?.();
      return;
    }
    if (!onSyncToCloud) return;

    setIsSyncingAll(true);
    setSyncProgress('Đang kiểm tra dữ liệu cần đồng bộ...');

    try {
      const result = await onSyncToCloud(msg => setSyncProgress(msg));
      if (!result) return;

      if (result.alreadyUpToDate) {
        appToast(
          isVi
            ? 'Tất cả đợt chấm và bài thi đã được đồng bộ mới nhất trên Cloud Firestore!'
            : 'All sessions and records are already up to date on Cloud Firestore!',
          'info'
        );
      } else {
        appToast(
          isVi
            ? `Đã đồng bộ thành công ${result.syncedSessions} đợt chấm và ${result.syncedRecords} bài thi mới/cập nhật lên Cloud Firestore!`
            : `Synced ${result.syncedSessions} session(s) and ${result.syncedRecords} record(s) to Cloud Firestore!`,
          'success',
          4000
        );
      }
    } catch (err: any) {
      console.warn('Sync note:', err);
      appAlert((isVi ? 'Lỗi đồng bộ: ' : 'Sync error: ') + (err?.message || err), 'error');
    } finally {
      setIsSyncingAll(false);
      setSyncProgress('');
    }
  };

  const handleRestoreFromFirestore = async () => {
    if (!userProfile || !canGrade) {
      onRequireAuth?.();
      return;
    }
    if (!onRestoreFromCloud) return;

    const confirmed = await appConfirm({
      title: isVi ? 'Khôi phục dữ liệu từ Cloud Firestore?' : 'Restore data from Cloud Firestore?',
      message: isVi
        ? `Hệ thống sẽ tải các đợt chấm và bảng điểm của tài khoản ${userProfile.email} từ Cloud Firestore và gộp vào thiết bị này (không xóa ảnh bài làm hay bài chưa đồng bộ đang có trên máy).`
        : `Restore sessions and records for ${userProfile.email} from Cloud Firestore and merge into this device?`,
      confirmLabel: isVi ? 'Khôi phục ngay' : 'Restore now',
      cancelLabel: isVi ? 'Hủy' : 'Cancel',
      tone: 'primary'
    });
    if (!confirmed) return;

    setIsRestoringCloud(true);
    setSyncProgress('Đang tải dữ liệu từ Cloud Firestore...');

    try {
      const res = await onRestoreFromCloud(msg => setSyncProgress(msg));
      if (!res) return;

      if (res.totalCloudSessions === 0 && res.totalCloudRecords === 0) {
        appAlert(
          isVi
            ? `Chưa tìm thấy đợt chấm hay bài thi nào của tài khoản ${userProfile.email} trên Cloud Firestore.`
            : `No cloud records found for ${userProfile.email}.`,
          'info',
          isVi ? 'Chưa có dữ liệu đám mây' : 'No Cloud Data'
        );
      } else {
        appAlert(
          isVi
            ? `Đã khôi phục thành công ${res.totalCloudSessions} đợt chấm và ${res.totalCloudRecords} bài thi từ Cloud Firestore vào Sổ Điểm!\n(Lưu ý: Cloud Firestore chỉ lưu bảng điểm, đáp án và chi tiết từng câu; ảnh bài làm được giữ theo bản lưu trên thiết bị hoặc tệp .ZIP/.JSON).`
            : `Restored ${res.totalCloudSessions} session(s) and ${res.totalCloudRecords} record(s) from Cloud Firestore!`,
          'success',
          isVi ? 'Khôi Phục Thành Công' : 'Restore Successful'
        );
        if (res.totalCloudRecords > 0 && onOpenHistory) {
          onOpenHistory();
        }
      }
    } catch (err: any) {
      console.warn('Restore note:', err);
      appAlert((isVi ? 'Lỗi khôi phục: ' : 'Restore error: ') + (err?.message || err), 'error');
    } finally {
      setIsRestoringCloud(false);
      setSyncProgress('');
    }
  };

  const handleExportBackupJson = () => {
    const data = {
      timestamp: new Date().toISOString(),
      app: 'OMR_AI_Smart_Grader',
      sessions,
      records
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OMR_Backup_THCS_HoTungMau_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* 2FA SECURITY CARD */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                {isVi ? 'Chế Độ Bảo Mật Hai Lớp (2FA)' : 'Two-Factor Authentication (2FA)'}
              </h2>
              <p className="text-xs text-slate-500">
                {isVi
                  ? 'Bảo vệ sổ điểm, khóa thao tác xóa hàng loạt và xác thực mã PIN khi đồng bộ lên Google Drive.'
                  : 'Protect exam records, bulk delete actions, and Drive exports with 2FA PIN.'}
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={is2FaEnabled}
              onChange={e => setIs2FaEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
          </label>
        </div>

        {is2FaEnabled ? (
          <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-emerald-950">
              <Key className="w-4 h-4 text-emerald-600" />
              <span>Mã PIN Xác Thực 2 Lớp Của Giáo Viên:</span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                type="password"
                maxLength={6}
                value={pinInput}
                onChange={e => setPinInput(e.target.value)}
                placeholder="Nhập 4-6 chữ số..."
                className="w-full sm:w-40 bg-white border border-emerald-300 text-slate-800 text-sm font-black px-3 py-2 rounded-xl tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
              />
              <span className="text-[11px] text-slate-500">
                (Dùng để mở khóa thao tác xóa toàn bộ sổ điểm/đợt chấm hoặc xuất lên Google Drive)
              </span>
            </div>

            <div className="pt-2 flex items-center gap-3">
              <button
                onClick={handleSave2Fa}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-sm transition"
              >
                Lưu Cấu Hình 2FA
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Bảo mật 2 lớp hiện đang TẮT. Hãy bật công tắc phía trên để kích hoạt bảo vệ.</span>
            </div>
            <button
              onClick={() => setIs2FaEnabled(true)}
              className="px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-lg text-xs shrink-0 self-start sm:self-center"
            >
              Bật Ngay
            </button>
          </div>
        )}
      </div>

      {/* CLOUD FIRESTORE & DATA BACKUP */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center">
              <Cloud className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                {isVi ? 'Đồng Bộ & Khôi Phục Đám Mây (Cloud Firestore)' : 'Cloud Firestore Sync & Restore'}
              </h2>
              <p className="text-xs text-slate-500">
                {isVi
                  ? 'Lưu trữ riêng biệt theo từng Gmail đã cấp phép, chỉ đồng bộ dữ liệu mới/cập nhật để tiết kiệm dung lượng.'
                  : 'Private per-teacher Firestore storage with incremental sync & cross-device restore.'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Cloud Firestore Sync + Restore */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="font-bold text-slate-800 flex items-center justify-between gap-2">
                <span>Cloud Firestore ({userProfile?.email || 'Chưa đăng nhập'}):</span>
                <button
                  onClick={handleTestCloudConnection}
                  disabled={isTestingCloud}
                  className="px-2.5 py-1 bg-white hover:bg-slate-100 text-indigo-600 font-bold border border-slate-300 rounded-lg flex items-center gap-1 shadow-sm shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${isTestingCloud ? 'animate-spin' : ''}`} />
                  <span>Kiểm tra</span>
                </button>
              </div>

              {cloudStatus === 'connected' && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Kết nối thành công đến Cloud Firestore!</span>
                </div>
              )}
              {cloudStatus === 'offline' && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Đang ở chế độ Offline. Dữ liệu vẫn được lưu an toàn trong máy.</span>
                </div>
              )}

              {/* Sync status summary */}
              <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center justify-between text-[11px]">
                <span className="text-slate-600 font-medium">Trạng thái bài thi trên máy:</span>
                {records.length === 0 ? (
                  <span className="font-bold text-slate-500">Chưa có bài thi</span>
                ) : pendingSyncCount > 0 ? (
                  <span className="font-bold text-amber-700">
                    {pendingSyncCount}/{records.length} bài chờ đồng bộ
                  </span>
                ) : (
                  <span className="font-bold text-emerald-700">
                    Đã đồng bộ đủ ({records.length} bài)
                  </span>
                )}
              </div>

              {(isSyncingAll || isRestoringCloud) && syncProgress && (
                <div className="p-2 bg-indigo-50 border border-indigo-200 rounded-lg text-indigo-800 font-semibold flex items-center gap-1.5 text-[11px]">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>{syncProgress}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  onClick={handleSyncToFirestore}
                  disabled={isSyncingAll || isRestoringCloud}
                  className="w-full py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                >
                  <CloudUpload className="w-4 h-4 shrink-0" />
                  <span>
                    {isSyncingAll
                      ? 'Đang đồng bộ...'
                      : pendingSyncCount > 0
                        ? `Đồng Bộ Mới (${pendingSyncCount})`
                        : 'Đồng Bộ Lên Cloud'}
                  </span>
                </button>

                <button
                  onClick={handleRestoreFromFirestore}
                  disabled={isSyncingAll || isRestoringCloud}
                  className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                >
                  <CloudDownload className="w-4 h-4 shrink-0" />
                  <span>{isRestoringCloud ? 'Đang khôi phục...' : 'Khôi Phục Về Máy'}</span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-500 flex items-start gap-1.5 leading-relaxed">
              <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
              <span>
                Chỉ đẩy các bài mới/đã sửa để tối ưu hạn mức miễn phí. Firestore lưu đợt chấm, đáp án &amp; bảng điểm (không lưu ảnh bài làm).
              </span>
            </div>
          </div>

          {/* Local JSON / ZIP Full Backup */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <span className="font-bold text-slate-800 block">
                Sao Lưu &amp; Khôi Phục Đầy Đủ Có Ảnh (.JSON / .ZIP):
              </span>
              <p className="text-slate-600 leading-relaxed">
                Xuất tệp sao lưu <strong>.JSON</strong> hoặc nạp lại gói kết quả <strong>.ZIP / .JSON</strong> để chuyển dữ liệu kèm đầy đủ <strong>ảnh bài làm đã chấm</strong> sang thiết bị khác và phúc khảo lại bất kỳ lúc nào.
              </p>
              <input
                ref={importInputRef}
                type="file"
                accept=".zip,.json,application/zip,application/json"
                className="hidden"
                onChange={async e => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file && onImportArchive) {
                    await onImportArchive(file);
                  }
                }}
              />
              <div className="pt-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  onClick={handleExportBackupJson}
                  className="w-full py-2.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-indigo-600" />
                  <span>Xuất Tệp (.JSON)</span>
                </button>
                {onImportArchive && (
                  <button
                    onClick={() => importInputRef.current?.click()}
                    className="w-full py-2.5 bg-violet-600 hover:bg-violet-700 text-white font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Nạp Lại (.ZIP / .JSON)</span>
                  </button>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-500 flex items-start gap-1.5 leading-relaxed">
              <Info className="w-3.5 h-3.5 text-violet-500 shrink-0 mt-0.5" />
              <span>
                Khuyến nghị tải gói <strong>.ZIP</strong> ở thẻ Sổ Điểm sau mỗi đợt kiểm tra để lưu trữ trọn bộ ảnh bài làm + Excel lâu dài trên máy tính hoặc Google Drive.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
