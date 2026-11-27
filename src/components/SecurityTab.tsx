import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Key,
  Cloud,
  RefreshCw,
  Download,
  Upload,
  Lock,
  Smartphone,
  CheckCircle2,
  FileCheck,
  AlertTriangle
} from 'lucide-react';
import { ExamSession, GradedRecord, Language, UserProfile } from '../types';
import { syncSessionToCloud, syncSubmissionToCloud, testConnection } from '../services/firebase';
import { appAlert, appToast } from '../services/dialogService';

interface SecurityTabProps {
  language: Language;
  userProfile: UserProfile | null;
  onUpdateUserProfile: (profile: UserProfile) => void;
  sessions: ExamSession[];
  records: GradedRecord[];
  onImportArchive?: (file: File) => Promise<void> | void;
}

export const SecurityTab: React.FC<SecurityTabProps> = ({
  language,
  userProfile,
  onUpdateUserProfile,
  sessions,
  records,
  onImportArchive
}) => {
  const isVi = language === 'vi';
  const [pinInput, setPinInput] = useState(userProfile?.twoFactorPin || '1234');
  const [is2FaEnabled, setIs2FaEnabled] = useState(userProfile?.twoFactorEnabled || false);
  const [isTestingCloud, setIsTestingCloud] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');
  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPinInput(userProfile?.twoFactorPin || '1234');
    setIs2FaEnabled(Boolean(userProfile?.twoFactorEnabled));
  }, [userProfile?.twoFactorEnabled, userProfile?.twoFactorPin, userProfile?.email]);

  const handleSave2Fa = () => {
    const cleanPin = pinInput.trim();
    if (is2FaEnabled && (!cleanPin || cleanPin.length < 4 || !/^\d+$/.test(cleanPin))) {
      appAlert(
        isVi ? 'Vui lòng đặt mã PIN bảo mật gồm 4-6 chữ số.' : 'PIN must be 4-6 numeric digits.',
        'warning'
      );
      return;
    }

    const updated: UserProfile = {
      userId: userProfile?.userId || 'local_user',
      email: userProfile?.email || 'nttkiemtra@gmail.com',
      displayName: userProfile?.displayName || 'Trần Hữu Châu',
      photoURL: userProfile?.photoURL || '',
      role: userProfile?.role || 'teacher',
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

  const handleSyncAllToFirestore = async () => {
    setIsSyncingAll(true);
    setSyncProgress('Đang đồng bộ đợt chấm...');

    try {
      for (const session of sessions) {
        await syncSessionToCloud(session);
      }

      setSyncProgress(`Đang đồng bộ ${records.length} bài thi lên Firestore...`);
      for (const rec of records) {
        await syncSubmissionToCloud(rec);
      }

      setSyncProgress('');
      appToast(
        isVi
          ? 'Đã đồng bộ toàn bộ cơ sở dữ liệu lên Firebase Firestore thành công!'
          : 'Synced all records to Cloud Firestore successfully!',
        'success'
      );
    } catch (err: any) {
      console.warn('Sync note:', err);
      appAlert((isVi ? 'Lỗi đồng bộ: ' : 'Sync error: ') + (err.message || err), 'error');
    } finally {
      setIsSyncingAll(false);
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
                  ? 'Bảo vệ sổ điểm, khóa chỉnh sửa điểm bài thi và xác thực khi xuất dữ liệu ra hệ thống bên ngoài.'
                  : 'Protect exam records, score edits, and data export with 2FA verification.'}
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
                (Dùng để mở khóa thao tác xóa sổ điểm hoặc thay đổi điểm học sinh)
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
                {isVi ? 'Đồng Bộ Cơ Sở Dữ Liệu Đám Mây (Cloud Firestore)' : 'Cloud Firestore Database Sync'}
              </h2>
              <p className="text-xs text-slate-500">
                {isVi
                  ? 'Lưu trữ đám mây an toàn với quy tắc bảo mật ABAC zero-trust, tự động khôi phục dữ liệu.'
                  : 'Zero-trust Firestore storage with automatic sync across devices.'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="font-bold text-slate-800 flex items-center justify-between">
              <span>Kiểm Tra Kết Nối Cloud Firestore:</span>
              <button
                onClick={handleTestCloudConnection}
                disabled={isTestingCloud}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-indigo-600 font-bold border border-slate-300 rounded-lg flex items-center gap-1 shadow-sm"
              >
                <RefreshCw className={`w-3 h-3 ${isTestingCloud ? 'animate-spin' : ''}`} />
                <span>Kiểm tra</span>
              </button>
            </div>

            {cloudStatus === 'connected' && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Kết nối thành công đến Cloud Firestore!</span>
              </div>
            )}
            {cloudStatus === 'offline' && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Đang ở chế độ Offline. Dữ liệu vẫn được lưu an toàn trong máy.</span>
              </div>
            )}

            <button
              onClick={handleSyncAllToFirestore}
              disabled={isSyncingAll}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
            >
              <Cloud className="w-4 h-4" />
              <span>{isSyncingAll ? (syncProgress || 'Đang đồng bộ...') : 'Đồng Bộ Tất Cả Lên Cloud Firestore'}</span>
            </button>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <span className="font-bold text-slate-800 block">Sao Lưu & Khôi Phục Dữ Liệu (.JSON / .ZIP):</span>
            <p className="text-slate-500">
              Xuất hoặc tải lên lại tệp sao lưu .JSON / .ZIP kết quả đã chấm để xem lại ảnh bài làm và phúc khảo.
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
            <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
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
        </div>
      </div>
    </div>
  );
};
