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
  Info,
  MonitorSmartphone,
  Activity
} from 'lucide-react';
import {
  CloudSyncProgressInfo,
  ExamSession,
  GradedRecord,
  Language,
  UserProfile
} from '../types';
import { testDriveSyncConnection } from '../services/drive';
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
    migratedFromLegacyFirestore?: boolean;
  } | null>;
  onOpenHistory?: () => void;
  onRequireAuth?: () => void;
  activeDeviceLabel?: string;
  isCurrentDeviceOwner?: boolean;
  lastHeartbeatAtMs?: number | null;
  autoSyncEnabled?: boolean;
  onToggleAutoSync?: (enabled: boolean) => void;
  lastSyncedAt?: string | null;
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
  onRequireAuth,
  activeDeviceLabel,
  isCurrentDeviceOwner = true,
  lastHeartbeatAtMs = null,
  autoSyncEnabled = true,
  onToggleAutoSync,
  lastSyncedAt = null
}) => {
  const isVi = language === 'vi';
  const [pinInput, setPinInput] = useState(userProfile?.twoFactorPin || '1234');
  const [is2FaEnabled, setIs2FaEnabled] = useState(userProfile?.twoFactorEnabled || false);
  const [isTestingCloud, setIsTestingCloud] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<{ state: 'connected' | 'offline' | 'warning'; message: string } | null>(null);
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
    if (!userProfile || !canGrade) {
      onRequireAuth?.();
      return;
    }
    setIsTestingCloud(true);
    setCloudStatus(null);
    const res = await testDriveSyncConnection(true);
    setIsTestingCloud(false);
    if (res.ok) {
      setCloudStatus({
        state: 'connected',
        message: isVi
          ? `Kết nối thành công tới Google Drive (${res.email || userProfile.email})!`
          : `Connected to Google Drive (${res.email || userProfile.email})!`
      });
    } else if (res.offline) {
      setCloudStatus({
        state: 'offline',
        message: isVi
          ? 'Đang ở chế độ Offline. Dữ liệu vẫn được lưu an toàn trong máy.'
          : 'Offline mode. Your data remains safely stored on this device.'
      });
    } else {
      setCloudStatus({
        state: 'warning',
        message:
          res.message ||
          (isVi
            ? 'Chưa kết nối được Google Drive. Hãy thử lại và bấm Cho phép truy cập Drive.'
            : 'Could not connect to Google Drive.')
      });
    }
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
      message: 'Đang kiểm tra đợt chấm, điểm số và ảnh bài thi cần đồng bộ lên Google Drive...'
    });

    try {
      const result = await onSyncToCloud(info => setSyncProgressInfo(info));
      if (!result) return;

      if (result.alreadyUpToDate) {
        appToast(
          isVi
            ? 'Toàn bộ đợt chấm, đáp án, điểm số và ảnh bài thi đã được đồng bộ mới nhất trên Google Drive!'
            : 'All sessions, scores, and exam images are already up to date on Google Drive!',
          'info'
        );
      } else {
        const imgNote =
          result.syncedImages > 0 ? ` và ${result.syncedImages} ảnh bài thi` : '';
        appToast(
          isVi
            ? `Đã đồng bộ thành công ${result.syncedSessions} đợt chấm (${result.syncedRecords} bài thi)${imgNote} lên Google Drive (OMR_Data_Sync)!`
            : `Synced ${result.syncedSessions} session(s), ${result.syncedRecords} record(s), and ${result.syncedImages} image(s) to Google Drive!`,
          'success',
          4500
        );
      }
    } catch (err: any) {
      console.warn('Drive sync note:', err);
      appAlert((isVi ? 'Lỗi đồng bộ Google Drive: ' : 'Drive sync error: ') + (err?.message || err), 'error');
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
      title: isVi ? 'Khôi phục dữ liệu từ Google Drive về máy?' : 'Restore data from Google Drive?',
      message: isVi
        ? `Hệ thống sẽ tải ngay toàn bộ đợt chấm, đáp án, mẫu phiếu và bảng điểm từ thư mục OMR_Data_Sync trên Google Drive của ${userProfile.email}, sau đó tự động tải ngầm toàn bộ ảnh bài thi về máy này.`
        : `Restore sessions, scores, templates, and exam images from Google Drive (${userProfile.email}) into this device?`,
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
      message: 'Đang tải dữ liệu đợt chấm & bảng điểm từ Google Drive...'
    });

    try {
      const res = await onRestoreFromCloud(info => setSyncProgressInfo(info), {
        interactiveDrive: true
      });
      if (!res) return;

      if (res.totalCloudSessions === 0 && res.totalCloudRecords === 0) {
        appAlert(
          isVi
            ? `Chưa tìm thấy dữ liệu đợt chấm hay bài thi nào trong thư mục OMR_Data_Sync trên Google Drive của ${userProfile.email}.`
            : `No synced grading data found in Google Drive (OMR_Data_Sync) for ${userProfile.email}.`,
          'info',
          isVi ? 'Chưa có dữ liệu trên Google Drive' : 'No Google Drive Data'
        );
      } else {
        const legacyNote = res.migratedFromLegacyFirestore
          ? '\n\n(Đã tự động chuyển dữ liệu cũ trước đây về máy — bạn nên bấm "Đồng Bộ Lên Drive" 1 lần để lưu trọn bộ vào thư mục OMR_Data_Sync trên Google Drive.)'
          : '';
        const driveBgText =
          res.queuedDriveImages > 0
            ? `\n\nHệ thống đang tự động tải ngầm ${res.queuedDriveImages} ảnh bài thi từ Google Drive về máy (bạn có thể mở ngay Sổ Điểm hoặc bấm xem bất kỳ bài nào để ưu tiên tải tức thì).`
            : '\n\nToàn bộ ảnh bài thi của các đợt này đã sẵn sàng trên thiết bị.';
        appAlert(
          isVi
            ? `Đã khôi phục ngay ${res.totalCloudSessions} đợt chấm và ${res.totalCloudRecords} bài thi từ Google Drive vào Sổ Điểm!${driveBgText}${legacyNote}`
            : `Restored ${res.totalCloudSessions} session(s) and ${res.totalCloudRecords} record(s) from Google Drive!`,
          'success',
          isVi ? 'Khôi Phục Thành Công' : 'Restore Successful'
        );
        if (res.totalCloudRecords > 0 && onOpenHistory) {
          onOpenHistory();
        }
      }
    } catch (err: any) {
      console.warn('Drive restore note:', err);
      appAlert((isVi ? 'Lỗi khôi phục từ Google Drive: ' : 'Drive restore error: ') + (err?.message || err), 'error');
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
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="flex items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
            </div>
            <div className="min-w-0">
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

          <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1 sm:mt-0">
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
              <Key className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Mã PIN Xác Thực 2 Lớp Của Giáo Viên:</span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                type="password"
                maxLength={6}
                value={pinInput}
                onChange={e => setPinInput(e.target.value)}
                placeholder="Nhập 4-6 chữ số..."
                className="w-full sm:w-40 min-h-[42px] sm:min-h-[38px] bg-white border border-emerald-300 text-slate-800 text-sm font-black px-3 py-2 rounded-xl tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
              />
              <span className="text-[11px] text-slate-500">
                (Dùng để mở khóa thao tác xóa toàn bộ sổ điểm/đợt chấm hoặc xuất lên Google Drive)
              </span>
            </div>

            <div className="pt-1 flex items-center gap-3">
              <button
                onClick={handleSave2Fa}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-sm transition"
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
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl sm:rounded-lg text-xs shrink-0"
            >
              Bật Ngay
            </button>
          </div>
        )}
      </div>

      {/* CLOUD FIRESTORE & GOOGLE DRIVE AUTO SYNC */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5 text-indigo-600" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-800">
                {isVi ? 'Phiên Thiết Bị & Đồng Bộ Tự Động (Auto-Sync)' : 'Active Session & Auto-Sync'}
              </h2>
              <p className="text-xs text-slate-500">
                {isVi
                  ? 'Tự động đồng bộ đợt chấm, đáp án, điểm số và ảnh bài thi (<120KB) giữa Google Drive (OMR_Data_Sync) và Cloud Firestore theo cơ chế khóa phiên đơn thiết bị.'
                  : 'Automatically sync sessions, answer keys, scores, and exam images across Google Drive and Firestore with single-device session locking.'}
              </p>
            </div>
          </div>

          {onToggleAutoSync && (
            <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <div className="text-left sm:text-right">
                <div className="text-xs font-bold text-slate-800">
                  {isVi ? 'Tự động đồng bộ' : 'Auto-Sync'}
                </div>
                <div className="text-[10px] text-slate-500">
                  {autoSyncEnabled
                    ? isVi
                      ? 'Đang bật (đẩy ngầm)'
                      : 'Enabled (background)'
                    : isVi
                      ? 'Đang tắt (thủ công)'
                      : 'Disabled (manual)'}
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={autoSyncEnabled}
                  onChange={e => onToggleAutoSync(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>
          )}
        </div>

        {/* Active Session Lock & Heartbeat Info */}
        {userProfile && canGrade && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                  isCurrentDeviceOwner
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                    : 'bg-amber-50 border-amber-200 text-amber-600'
                }`}
              >
                <MonitorSmartphone className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-slate-800">
                    {isVi ? 'Thiết bị đang giữ phiên:' : 'Active session device:'}
                  </span>
                  <span className="font-bold text-indigo-700 truncate">
                    {activeDeviceLabel || (isVi ? 'Trình duyệt này' : 'This browser')}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      isCurrentDeviceOwner
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {isCurrentDeviceOwner
                      ? isVi
                        ? 'Máy hiện tại'
                        : 'This device'
                      : isVi
                        ? 'Thiết bị khác'
                        : 'Other device'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Activity className="w-3 h-3 text-emerald-500" />
                    <span>
                      {isVi ? 'Heartbeat gần nhất:' : 'Last heartbeat:'}{' '}
                      <strong className="text-slate-700 font-mono">
                        {lastHeartbeatAtMs
                          ? new Date(lastHeartbeatAtMs).toLocaleTimeString('vi-VN', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit'
                            })
                          : isVi
                            ? 'Chưa có'
                            : 'N/A'}
                      </strong>
                    </span>
                  </span>
                  {lastSyncedAt && (
                    <span>
                      {isVi ? 'Đồng bộ gần nhất:' : 'Last synced:'}{' '}
                      <strong className="text-slate-700 font-mono">
                        {new Date(lastSyncedAt).toLocaleString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          day: '2-digit',
                          month: '2-digit'
                        })}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="text-[11px] text-slate-500 sm:text-right shrink-0">
              {isVi ? 'Khóa đơn thiết bị (heartbeat 45s / TTL 2 phút)' : 'Single-device lock (45s beat / 2m TTL)'}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* 100% Personal Google Drive Sync + Restore */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="font-bold text-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-all">Google Drive ({userProfile?.email || 'Chưa đăng nhập'}):</span>
                <button
                  onClick={handleTestCloudConnection}
                  disabled={isTestingCloud}
                  className="min-h-[40px] sm:min-h-[32px] px-3 sm:px-2.5 py-1 bg-white hover:bg-slate-100 text-indigo-600 font-bold border border-slate-300 rounded-xl sm:rounded-lg flex items-center gap-1.5 shadow-sm shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 sm:w-3 sm:h-3 ${isTestingCloud ? 'animate-spin' : ''}`} />
                  <span>Kiểm tra</span>
                </button>
              </div>

              {cloudStatus?.state === 'connected' && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{cloudStatus.message}</span>
                </div>
              )}
              {(cloudStatus?.state === 'offline' || cloudStatus?.state === 'warning') && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{cloudStatus.message}</span>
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
                  className="w-full min-h-[44px] sm:min-h-[40px] py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                >
                  <CloudUpload className="w-4 h-4 shrink-0" />
                  <span>
                    {isSyncingAll
                      ? 'Đang đồng bộ...'
                      : pendingSyncCount > 0
                        ? `Đồng Bộ Mới (${pendingSyncCount})`
                        : 'Đồng Bộ Lên Drive'}
                  </span>
                </button>

                <button
                  onClick={handleRestoreFromFirestore}
                  disabled={isSyncingAll || isRestoringCloud}
                  className="w-full min-h-[44px] sm:min-h-[40px] py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                >
                  <CloudDownload className="w-4 h-4 shrink-0" />
                  <span>{isRestoringCloud ? 'Đang khôi phục...' : 'Khôi Phục Từ Drive'}</span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-500 flex items-start gap-1.5 leading-relaxed">
              <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
              <span>
                Lưu trọn bộ <strong>đợt chấm, đáp án, điểm số (session_data.json)</strong> và <strong>ảnh bài thi (&lt;120KB)</strong> trong thư mục <strong>OMR_Data_Sync / Đợt chấm / Lớp</strong> trên Google Drive cá nhân của Gmail đang đăng nhập; khi khôi phục sang máy mới sẽ tải ngay toàn bộ bảng điểm và tải ngầm/theo yêu cầu ảnh bài thi.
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
