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
import {
  CloudSyncProgressInfo,
  ExamSession,
  GradedRecord,
  Language,
  UserProfile
} from '../types';
import { testConnection } from '../services/firebase';
import { appAlert, appConfirm, appToast } from '../services/dialogService';

interface SecurityTabProps {
  language: Language;
  userProfile: UserProfile | null;
  canGrade?: boolean;
  onUpdateUserProfile: (profile: UserProfile) => void;
  sessions: ExamSession[];
  records: GradedRecord[];
  pendingSyncCountOverride?: number;
  bgRestoreProgress?: CloudSyncProgressInfo | null;
  onImportArchive?: (file: File) => Promise<void> | void;
  onSyncToCloud?: (
    onProgress?: (info: CloudSyncProgressInfo) => void
  ) => Promise<{
    syncedSessions: number;
    syncedRecords: number;
    syncedImages: number;
    alreadyUpToDate: boolean;
    driveWarning?: string;
  } | null>;
  onRestoreFromCloud?: (
    onProgress?: (info: CloudSyncProgressInfo) => void,
    options?: { interactiveDrive?: boolean }
  ) => Promise<{
    restoredSessions: number;
    restoredRecords: number;
    newlyAddedRecords: number;
    totalCloudSessions: number;
    totalCloudRecords: number;
    queuedDriveImages: number;
    driveWarning?: string;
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
  pendingSyncCountOverride,
  bgRestoreProgress,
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
  const [syncProgressInfo, setSyncProgressInfo] = useState<CloudSyncProgressInfo | null>(null);
  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  const pendingSyncCount =
    typeof pendingSyncCountOverride === 'number'
      ? pendingSyncCountOverride
      : records.filter(r => r.syncedToCloud !== true).length;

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
    setSyncProgressInfo({
      phase: 'sessions',
      current: 0,
      total: 1,
      message: 'Đang kiểm tra dữ liệu và ảnh bài thi cần đồng bộ...'
    });

    try {
      const result = await onSyncToCloud(info => setSyncProgressInfo(info));
      if (!result) return;

      if (result.alreadyUpToDate) {
        appToast(
          isVi
            ? 'Tất cả đợt chấm, điểm số và ảnh bài thi đã được đồng bộ mới nhất trên Cloud & Google Drive!'
            : 'All sessions, scores, and exam images are already up to date!',
          'info'
        );
      } else if (result.driveWarning) {
        const hasCloudChanges =
          result.syncedSessions > 0 || result.syncedRecords > 0 || result.syncedImages > 0;
        const msg = hasCloudChanges
          ? isVi
            ? `Đã đồng bộ an toàn ${result.syncedSessions} đợt chấm và ${result.syncedRecords} bài thi lên Cloud Firestore!\n\nTuy nhiên phần tải ảnh lên Google Drive chưa hoàn tất:\n${result.driveWarning}`
            : `Synced ${result.syncedSessions} session(s) and ${result.syncedRecords} record(s) to Firestore, but Google Drive image sync needs attention:\n${result.driveWarning}`
          : isVi
            ? `Dữ liệu điểm đã có trên Cloud Firestore, nhưng chưa tải được ảnh bài thi lên Google Drive:\n${result.driveWarning}`
            : `Scores are on Cloud Firestore, but Google Drive image sync could not complete:\n${result.driveWarning}`;
        appAlert(msg, 'warning', isVi ? 'Đồng bộ điểm thành công (chưa xong ảnh Drive)' : 'Drive Image Sync Needed');
      } else {
        const imgNote =
          result.syncedImages > 0 ? ` và ${result.syncedImages} ảnh bài thi (vào Google Drive OMR_Data_Sync)` : '';
        appToast(
          isVi
            ? `Đã đồng bộ thành công ${result.syncedSessions} đợt chấm, ${result.syncedRecords} bài thi${imgNote}!`
            : `Synced ${result.syncedSessions} session(s), ${result.syncedRecords} record(s), and ${result.syncedImages} image(s)!`,
          'success',
          4500
        );
      }
    } catch (err: any) {
      console.warn('Sync note:', err);
      appAlert((isVi ? 'Lỗi đồng bộ: ' : 'Sync error: ') + (err?.message || err), 'error');
    } finally {
      setIsSyncingAll(false);
      setSyncProgressInfo(null);
    }
  };

  const handleRestoreFromFirestore = async () => {
    if (!userProfile || !canGrade) {
      onRequireAuth?.();
      return;
    }
    if (!onRestoreFromCloud) return;

    const confirmed = await appConfirm({
      title: isVi ? 'Khôi phục điểm & ảnh bài thi về máy?' : 'Restore scores & exam images from Cloud?',
      message: isVi
        ? `Hệ thống sẽ tải ngay bảng điểm từ Cloud Firestore của ${userProfile.email}, sau đó tự động tải ngầm toàn bộ ảnh bài thi từ thư mục OMR_Data_Sync trên Google Drive về máy này.`
        : `Restore sessions, scores, and exam images for ${userProfile.email} into this device?`,
      confirmLabel: isVi ? 'Khôi phục ngay' : 'Restore now',
      cancelLabel: isVi ? 'Hủy' : 'Cancel',
      tone: 'primary'
    });
    if (!confirmed) return;

    setIsRestoringCloud(true);
    setSyncProgressInfo({
      phase: 'restore_db',
      current: 0,
      total: 1,
      message: 'Đang tải bảng điểm từ Cloud Firestore...'
    });

    try {
      const res = await onRestoreFromCloud(info => setSyncProgressInfo(info), {
        interactiveDrive: true
      });
      if (!res) return;

      if (res.totalCloudSessions === 0 && res.totalCloudRecords === 0) {
        appAlert(
          isVi
            ? `Chưa tìm thấy đợt chấm hay bài thi nào của tài khoản ${userProfile.email} trên Cloud Firestore.`
            : `No cloud records found for ${userProfile.email}.`,
          'info',
          isVi ? 'Chưa có dữ liệu đám mây' : 'No Cloud Data'
        );
      } else if (res.driveWarning) {
        appAlert(
          isVi
            ? `Đã khôi phục ngay ${res.totalCloudSessions} đợt chấm và ${res.totalCloudRecords} bài thi từ Cloud Firestore vào Sổ Điểm!\n\nLưu ý tải ảnh Google Drive: ${res.driveWarning}\n(Bạn có thể mở Sổ Điểm ngay, hoặc bấm "Khôi Phục Về Máy" / mở từng bài thi để thử cấp quyền Drive tải ảnh sau.)`
            : `Restored ${res.totalCloudSessions} session(s) and ${res.totalCloudRecords} record(s), but Drive image restore could not start:\n${res.driveWarning}`,
          'warning',
          isVi ? 'Đã khôi phục bảng điểm (chưa tải ảnh Drive)' : 'Scores Restored (Drive Pending)'
        );
        if (res.totalCloudRecords > 0 && onOpenHistory) {
          onOpenHistory();
        }
      } else {
        const driveBgText =
          res.queuedDriveImages > 0
            ? `\n\nHệ thống đang tự động tải ngầm ${res.queuedDriveImages} ảnh bài thi từ Google Drive về máy (bạn có thể mở ngay Sổ Điểm hoặc bấm xem bất kỳ bài nào để ưu tiên tải tức thì).`
            : '\n\nToàn bộ ảnh bài thi của các đợt này đã sẵn sàng trên thiết bị.';
        appAlert(
          isVi
            ? `Đã khôi phục ngay ${res.totalCloudSessions} đợt chấm và ${res.totalCloudRecords} bài thi từ Cloud Firestore vào Sổ Điểm!${driveBgText}`
            : `Restored ${res.totalCloudSessions} session(s) and ${res.totalCloudRecords} record(s)!`,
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
      setSyncProgressInfo(null);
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

      {/* CLOUD FIRESTORE & GOOGLE DRIVE AUTO SYNC */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center">
              <Cloud className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                {isVi ? 'Đồng Bộ & Khôi Phục Đám Mây (Cloud + Google Drive)' : 'Cloud & Google Drive Sync & Restore'}
              </h2>
              <p className="text-xs text-slate-500">
                {isVi
                  ? 'Tự động đồng bộ điểm lên Cloud Firestore và ảnh bài thi nén gọn (<120KB) vào thư mục OMR_Data_Sync trên Drive.'
                  : 'Sync scores to Cloud Firestore and compressed exam sheet images to your Google Drive OMR_Data_Sync folder.'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Cloud Firestore + Google Drive Sync + Restore */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="font-bold text-slate-800 flex items-center justify-between gap-2">
                <span>Cloud &amp; Drive ({userProfile?.email || 'Chưa đăng nhập'}):</span>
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
                <span className="text-slate-600 font-medium">Trạng thái bài thi &amp; ảnh trên máy:</span>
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

              {/* Active foreground sync/restore progress bar */}
              {(isSyncingAll || isRestoringCloud) && syncProgressInfo && (
                <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-lg text-indigo-900 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 text-indigo-600" />
                      <span className="truncate">{syncProgressInfo.message}</span>
                    </div>
                    {syncProgressInfo.total > 0 && (
                      <span className="font-extrabold tabular-nums shrink-0 text-indigo-700">
                        {Math.min(100, Math.round((syncProgressInfo.current / syncProgressInfo.total) * 100))}%
                      </span>
                    )}
                  </div>
                  <div className="w-full h-2 bg-indigo-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full transition-all duration-200"
                      style={{
                        width: `${
                          syncProgressInfo.total > 0
                            ? Math.min(100, Math.max(4, Math.round((syncProgressInfo.current / syncProgressInfo.total) * 100)))
                            : 15
                        }%`
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Background Drive image restore progress bar */}
              {!isSyncingAll && !isRestoringCloud && bgRestoreProgress && bgRestoreProgress.total > 0 && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 text-emerald-600" />
                      <span className="truncate">{bgRestoreProgress.message}</span>
                    </div>
                    <span className="font-extrabold tabular-nums shrink-0 text-emerald-700">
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
                Tự động lưu điểm lên Firestore &amp; nén ảnh bài làm (&lt;120KB) vào thư mục <strong>OMR_Data_Sync</strong> trên Google Drive của Gmail đang đăng nhập; khi khôi phục sang máy mới sẽ tải ngay điểm và tải ngầm/theo yêu cầu toàn bộ ảnh bài thi.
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
