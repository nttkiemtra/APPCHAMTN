import React, { useState } from 'react';
import { MonitorSmartphone, ShieldAlert, ArrowRightLeft, LogOut, RefreshCw } from 'lucide-react';
import { Language } from '../types';
import { SessionConflictInfo } from '../services/sessionLockService';

interface SessionLockModalProps {
  language: Language;
  mode: 'conflict' | 'revoked';
  conflictInfo: SessionConflictInfo | null;
  pendingSyncCount: number;
  onTakeover: () => Promise<void>;
  onSignOut: () => void;
  onReSignIn?: () => void;
}

export const SessionLockModal: React.FC<SessionLockModalProps> = ({
  language,
  mode,
  conflictInfo,
  pendingSyncCount,
  onTakeover,
  onSignOut,
  onReSignIn
}) => {
  const [isTakingOver, setIsTakingOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const isVi = language === 'vi';
  const otherDevice = conflictInfo?.activeDeviceLabel || (isVi ? 'Thiết bị khác' : 'Another device');
  const updatedTimeStr = conflictInfo?.activeSessionUpdatedAtMs
    ? new Date(conflictInfo.activeSessionUpdatedAtMs).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    : null;

  const handleConfirmTakeover = async () => {
    setIsTakingOver(true);
    setErrorMsg(null);
    try {
      await onTakeover();
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isVi
            ? 'Không thể chuyển quyền phiên làm việc. Vui lòng kiểm tra kết nối mạng và thử lại.'
            : 'Could not transfer session lock. Please check your connection and try again.')
      );
    } finally {
      setIsTakingOver(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white text-slate-800 rounded-2xl shadow-2xl max-w-md w-full p-5 sm:p-6 border border-slate-200 max-h-[92dvh] overflow-y-auto">
        <div className="text-center mb-4">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-inner ${
              mode === 'revoked'
                ? 'bg-rose-50 text-rose-600 border border-rose-200'
                : 'bg-amber-50 text-amber-600 border border-amber-200'
            }`}
          >
            {mode === 'revoked' ? (
              <ShieldAlert className="w-6 h-6" />
            ) : (
              <MonitorSmartphone className="w-6 h-6" />
            )}
          </div>

          <h3 className="text-base sm:text-lg font-bold text-slate-900">
            {mode === 'revoked'
              ? isVi
                ? 'Phiên đã bị chuyển sang thiết bị khác'
                : 'Session transferred to another device'
              : isVi
                ? 'Phát hiện đang mở trên thiết bị khác'
                : 'Account active on another device'}
          </h3>

          <p className="text-xs text-slate-600 mt-2 leading-relaxed">
            {mode === 'revoked'
              ? isVi
                ? `Phiên làm việc đã được chuyển sang "${otherDevice}". Thao tác chấm bài và ghi dữ liệu trên thiết bị này đã bị khóa để tránh ghi đè sổ điểm.`
                : `Your session has been transferred to "${otherDevice}". Grading and saving on this device are locked to prevent data conflicts.`
              : isVi
                ? `Tài khoản của bạn hiện đang hoạt động trên "${otherDevice}"${updatedTimeStr ? ` (heartbeat lúc ${updatedTimeStr})` : ''}. Mỗi tài khoản chỉ chấm bài trên 01 thiết bị tại một thời điểm.`
                : `Your account is currently active on "${otherDevice}"${updatedTimeStr ? ` (heartbeat at ${updatedTimeStr})` : ''}. Only one active grading device is allowed at a time.`}
          </p>
        </div>

        <div className="mb-4 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-medium">
              {isVi ? 'Thiết bị đang giữ phiên:' : 'Active device:'}
            </span>
            <span className="font-bold text-slate-900 truncate">{otherDevice}</span>
          </div>
          {updatedTimeStr && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-medium">
                {isVi ? 'Mốc heartbeat gần nhất:' : 'Last heartbeat:'}
              </span>
              <span className="font-mono font-semibold text-slate-700">{updatedTimeStr}</span>
            </div>
          )}
          {pendingSyncCount > 0 && (
            <div className="pt-1.5 mt-1.5 border-t border-slate-200 text-amber-800 font-medium">
              {isVi
                ? `Có ${pendingSyncCount} bài chấm cục bộ đang được giữ an toàn trên máy này (không bị xóa). Khi kết nối lại, hệ thống sẽ tự động đẩy lên Google Drive & Firestore.`
                : `${pendingSyncCount} local papers are safely preserved on this device and will auto-sync once you reconnect.`}
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={isTakingOver}
            onClick={handleConfirmTakeover}
            className="w-full min-h-[44px] sm:min-h-[40px] flex items-center justify-center gap-2 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-sm transition"
          >
            {isTakingOver ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowRightLeft className="w-4 h-4" />
            )}
            <span>
              {isTakingOver
                ? isVi
                  ? 'Đang chuyển phiên...'
                  : 'Transferring session...'
                : mode === 'revoked'
                  ? isVi
                    ? 'Kết nối lại'
                    : 'Reconnect'
                  : isVi
                    ? 'Chuyển phiên sang máy này'
                    : 'Transfer session to this device'}
            </span>
          </button>

          <button
            type="button"
            disabled={isTakingOver}
            onClick={mode === 'revoked' && onReSignIn ? onReSignIn : onSignOut}
            className="w-full min-h-[42px] sm:min-h-[38px] flex items-center justify-center gap-2 py-2 px-4 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition"
          >
            <LogOut className="w-4 h-4" />
            <span>
              {mode === 'revoked'
                ? isVi
                  ? 'Đăng nhập lại'
                  : 'Sign in again'
                : isVi
                  ? 'Hủy / Đăng xuất'
                  : 'Cancel / Sign out'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
