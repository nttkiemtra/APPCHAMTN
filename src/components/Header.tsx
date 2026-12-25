import React, { useState, useRef, useEffect } from 'react';
import {
  Camera,
  Volume2,
  VolumeX,
  LogOut,
  User as UserIcon,
  HardDrive,
  Lock,
  Mail,
  AlertTriangle,
  RefreshCw,
  CloudUpload,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  HelpCircle
} from 'lucide-react';
import { Language, MemberAuthStatus, UserProfile } from '../types';
import {
  auth,
  googleSignIn,
  googleSignInWithDrive,
  resetInFlightGoogleSignIn,
  isRunningInEmbeddedIframe,
  detectInAppBrowser
} from '../services/firebase';
import { SUPPORT_CONTACT_EMAIL } from '../services/memberService';
import { User } from 'firebase/auth';

interface HeaderProps {
  language: Language;
  soundEnabled: boolean;
  onSoundToggle: () => void;
  onOpenGuide?: () => void;
  isOnline: boolean;
  user: User | null;
  userProfile: UserProfile | null;
  authStatus?: MemberAuthStatus;
  canGrade?: boolean;
  isCheckingAccess?: boolean;
  isSignInModalOpen: boolean;
  signInModalMessage?: string | null;
  onOpenSignInModal: (message?: string | null) => void;
  onCloseSignInModal: () => void;
  onOpenGoogleDrive: () => void;
  onSignOut: () => void;
  pendingSyncCount?: number;
  isAutoSyncing?: boolean;
  driveAuthNeeded?: boolean;
  lastSyncedAt?: string | null;
  autoSyncEnabled?: boolean;
  onTriggerSyncNow?: () => void;
  onConnectDrive?: () => void;
  desktopNav?: React.ReactNode;
}

export const Header: React.FC<HeaderProps> = ({
  language,
  soundEnabled,
  onSoundToggle,
  onOpenGuide,
  isOnline,
  user,
  userProfile,
  authStatus,
  canGrade = false,
  isCheckingAccess = false,
  isSignInModalOpen,
  signInModalMessage,
  onOpenSignInModal,
  onCloseSignInModal,
  onOpenGoogleDrive,
  onSignOut,
  pendingSyncCount = 0,
  isAutoSyncing = false,
  driveAuthNeeded = false,
  lastSyncedAt = null,
  autoSyncEnabled = true,
  onTriggerSyncNow,
  onConnectDrive,
  desktopNav
}) => {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [popupNotice, setPopupNotice] = useState<string | null>(null);
  const [copiedAppLink, setCopiedAppLink] = useState(false);
  const [isSyncPopoverOpen, setIsSyncPopoverOpen] = useState(false);
  const syncPopoverRef = useRef<HTMLDivElement | null>(null);
  const leftForAuthTabRef = useRef(false);
  const signInStartUidRef = useRef<string | null>(null);
  const signInReturnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isVi = language === 'vi';
  const activeProfile = user ? userProfile || user : null;
  const isSignedInButBlocked = Boolean(user && !isCheckingAccess && !canGrade);
  const inEmbeddedIframe = isRunningInEmbeddedIframe();
  const inAppBrowser = detectInAppBrowser();

  const handleCopyAppUrl = async () => {
    if (typeof window === 'undefined') return;
    const url = window.location.href;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedAppLink(true);
      setTimeout(() => setCopiedAppLink(false), 3000);
    } catch {
      setPopupNotice(
        isVi
          ? `Thầy/Cô hãy sao chép địa chỉ: ${url} rồi dán vào Safari hoặc Chrome.`
          : `Please copy this address: ${url} and open it in Safari or Chrome.`
      );
    }
  };

  useEffect(() => {
    if (!isSyncPopoverOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (syncPopoverRef.current && !syncPopoverRef.current.contains(e.target as Node)) {
        setIsSyncPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isSyncPopoverOpen]);

  // Auto-clear stuck signing-in UI only when a NEW Firebase user completes auth while modal is open
  useEffect(() => {
    if (user?.uid && isSigningIn && user.uid !== signInStartUidRef.current) {
      if (signInReturnTimerRef.current) {
        clearTimeout(signInReturnTimerRef.current);
        signInReturnTimerRef.current = null;
      }
      leftForAuthTabRef.current = false;
      setIsSigningIn(false);
      setPopupNotice(null);
      onCloseSignInModal();
    }
  }, [user?.uid, isSigningIn, onCloseSignInModal]);

  // Recover gracefully when mobile browsers jump to an OAuth tab and lose window.opener upon returning
  useEffect(() => {
    if (!isSigningIn) {
      leftForAuthTabRef.current = false;
      if (signInReturnTimerRef.current) {
        clearTimeout(signInReturnTimerRef.current);
        signInReturnTimerRef.current = null;
      }
      return;
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        leftForAuthTabRef.current = true;
        if (signInReturnTimerRef.current) {
          clearTimeout(signInReturnTimerRef.current);
          signInReturnTimerRef.current = null;
        }
      } else if (document.visibilityState === 'visible' && leftForAuthTabRef.current) {
        if (signInReturnTimerRef.current) {
          clearTimeout(signInReturnTimerRef.current);
        }
        signInReturnTimerRef.current = setTimeout(() => {
          // If Firebase already switched to a newly signed-in user while returning from mobile OAuth tab, do not reset!
          if (auth.currentUser && auth.currentUser.uid !== signInStartUidRef.current) return;
          resetInFlightGoogleSignIn();
          setIsSigningIn(false);
          setPopupNotice(
            inAppBrowser.isInApp
              ? isVi
                ? `Bạn đang mở liên kết bên trong ${inAppBrowser.appName} nên không thể hoàn tất đăng nhập Google. Hãy bấm "Sao chép liên kết" rồi mở bằng Safari (iPhone) hoặc Chrome (Android).`
                : `Google Sign-In cannot complete inside ${inAppBrowser.appName}. Please copy the link and open it in Safari or Chrome.`
              : inEmbeddedIframe
                ? isVi
                  ? 'Trình duyệt điện thoại đã nhảy sang tab đăng nhập Google nhưng không tự trả kết quả về khung xem trước. Thầy/Cô hãy bấm "Mở ứng dụng ở tab riêng" bên dưới rồi đăng nhập Gmail.'
                  : 'Your mobile browser opened Google Sign-In in another tab and could not return to the preview frame. Please open the app in a standalone tab below to sign in.'
                : isVi
                  ? 'Tab đăng nhập Google vừa rồi chưa tự trả kết quả hoặc bị chặn popup. Thầy/Cô hãy bấm "Đăng nhập với Google" lại một lần nữa.'
                  : 'The Google Sign-In tab did not return automatically. Please tap Sign in with Google again.'
          );
        }, 8000);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (signInReturnTimerRef.current) {
        clearTimeout(signInReturnTimerRef.current);
        signInReturnTimerRef.current = null;
      }
    };
  }, [isSigningIn, inEmbeddedIframe, inAppBrowser.isInApp, inAppBrowser.appName, isVi]);

  const formattedLastSynced = (() => {
    if (!lastSyncedAt) return isVi ? 'Chưa có mốc đồng bộ' : 'Not synced yet';
    const ms = Date.parse(lastSyncedAt);
    if (Number.isNaN(ms)) return lastSyncedAt;
    return new Date(ms).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit'
    });
  })();

  const showDriveConnectAction = Boolean(driveAuthNeeded && pendingSyncCount > 0);
  const syncBadgeState: 'syncing' | 'drive_needed' | 'pending' | 'synced' = isAutoSyncing
    ? 'syncing'
    : showDriveConnectAction
      ? 'drive_needed'
      : pendingSyncCount > 0
        ? 'pending'
        : 'synced';

  const runGoogleSignInFlow = async (includeDriveScope: boolean) => {
    signInStartUidRef.current = user?.uid || auth.currentUser?.uid || null;
    setIsSigningIn(true);
    setPopupNotice(null);
    leftForAuthTabRef.current = false;
    try {
      const res = await (includeDriveScope ? googleSignInWithDrive() : googleSignIn());
      if (res.user) {
        onCloseSignInModal();
      } else if (res.driveConsentBlocked) {
        setPopupNotice(
          res.error ||
            (isVi
              ? 'Google đã dừng ở bước cấp quyền Drive. Thầy/Cô hãy dùng nút "Đăng nhập với Google" ở trên để vào chấm bài ngay.'
              : 'Google paused at Drive permissions. Please use the main Sign in with Google button above.')
        );
      } else if (res.popupBlocked) {
        setPopupNotice(
          res.error ||
            (isVi
              ? `Cửa sổ đăng nhập Google bị trình duyệt chặn hoặc đã bị đóng. Vui lòng mở ứng dụng ở tab trình duyệt riêng để đăng nhập, hoặc liên hệ ${SUPPORT_CONTACT_EMAIL}.`
              : `Google sign-in popup was blocked or closed. Please open the app in a standalone browser tab to sign in, or contact ${SUPPORT_CONTACT_EMAIL}.`)
        );
      } else if (res.error) {
        setPopupNotice(res.error);
      }
    } catch (err: any) {
      console.warn('Google sign in note:', err?.message || err);
      setPopupNotice(
        isVi
          ? `Không thể hoàn tất đăng nhập Google. Vui lòng thử lại hoặc liên hệ ${SUPPORT_CONTACT_EMAIL}.`
          : `Could not complete Google sign-in. Please try again or contact ${SUPPORT_CONTACT_EMAIL}.`
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignInClick = () => {
    void runGoogleSignInFlow(false);
  };

  const handleDriveGoogleSignInClick = () => {
    void runGoogleSignInFlow(true);
  };

  return (
    <header className="bg-slate-900 text-white border-b border-slate-800">
      <div className="max-w-7xl lg:max-w-[1440px] mx-auto px-2.5 sm:px-4 lg:px-3 py-1.5 lg:py-1 flex items-center justify-between gap-2">
        {/* Compact Brand Logo & Title */}
        <div className="flex items-center gap-1.5 min-w-0 flex-shrink-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-600 to-emerald-500 p-0.5 flex-shrink-0 flex items-center justify-center shadow-md">
            <div className="w-full h-full bg-slate-900 rounded-[5px] flex items-center justify-center">
              <Camera className="w-3.5 h-3.5 text-emerald-400" />
            </div>
          </div>
          <h1 className="text-sm font-extrabold text-white tracking-tight whitespace-nowrap">
            OMR
          </h1>
        </div>

        {/* Inline Primary Navigation on PC (lg+) */}
        {desktopNav && (
          <div className="hidden lg:flex items-center justify-center flex-1 min-w-0 px-1">
            {desktopNav}
          </div>
        )}

        {/* Quick Utility Toggles & User Account */}
        <div className="flex items-center gap-1 sm:gap-1.5 flex-shrink-0">
          {/* Compact 4-State Sync Status Badge + Popover */}
          {user && canGrade && (
            <div className="relative" ref={syncPopoverRef}>
              <button
                type="button"
                onClick={() => setIsSyncPopoverOpen(prev => !prev)}
                className={`flex items-center justify-center gap-1 sm:gap-1.5 min-w-[40px] min-h-[40px] lg:min-w-0 lg:min-h-[28px] px-2 lg:px-2 py-1 lg:py-0.5 rounded-lg text-[11px] font-bold border transition ${
                  syncBadgeState === 'syncing'
                    ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40'
                    : syncBadgeState === 'drive_needed'
                      ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border-rose-400/50'
                      : syncBadgeState === 'pending'
                        ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-400/50'
                        : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-500/40'
                }`}
                title={
                  isVi
                    ? 'Xem chi tiết trạng thái đồng bộ hoặc bấm Đồng bộ ngay'
                    : 'View sync status details or sync now'
                }
              >
                {syncBadgeState === 'syncing' ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : syncBadgeState === 'drive_needed' ? (
                  <HardDrive className="w-3.5 h-3.5 shrink-0" />
                ) : syncBadgeState === 'pending' ? (
                  <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                )}
                {syncBadgeState === 'pending' && (
                  <span className="sm:hidden tabular-nums">{pendingSyncCount}</span>
                )}
                {syncBadgeState === 'drive_needed' && (
                  <span className="sm:hidden font-black">!</span>
                )}
                <span className="hidden sm:inline lg:hidden xl:inline whitespace-nowrap">
                  {syncBadgeState === 'syncing'
                    ? isVi
                      ? 'Đang đồng bộ...'
                      : 'Syncing...'
                    : syncBadgeState === 'drive_needed'
                      ? isVi
                        ? 'Cần kết nối Drive'
                        : 'Connect Drive'
                      : syncBadgeState === 'pending'
                        ? isVi
                          ? `${pendingSyncCount} bài chờ`
                          : `${pendingSyncCount} pending`
                        : isVi
                          ? 'Đã đồng bộ'
                          : 'Synced'}
                </span>
              </button>

              {isSyncPopoverOpen && (
                <div className="fixed sm:absolute right-2 sm:right-0 top-[54px] sm:top-full sm:mt-1.5 w-[min(17.5rem,calc(100vw-16px))] sm:w-64 bg-white text-slate-800 rounded-xl shadow-xl border border-slate-200 p-3 z-50 text-xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <span className="font-bold text-slate-900">
                      {isVi ? 'Trạng thái đồng bộ' : 'Sync status'}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        autoSyncEnabled
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {autoSyncEnabled
                        ? isVi
                          ? 'Auto-Sync: BẬT'
                          : 'Auto-Sync: ON'
                        : isVi
                          ? 'Auto-Sync: TẮT'
                          : 'Auto-Sync: OFF'}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-[11px] text-slate-600">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{isVi ? 'Lần gần nhất:' : 'Last synced:'}</span>
                      </span>
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {formattedLastSynced}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">{isVi ? 'Hàng đợi chờ đẩy:' : 'Pending queue:'}</span>
                      <span
                        className={`font-bold ${
                          pendingSyncCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {pendingSyncCount > 0
                          ? isVi
                            ? `${pendingSyncCount} bài chờ`
                            : `${pendingSyncCount} pending`
                          : isVi
                            ? '0 bài (đã đủ)'
                            : '0 (up to date)'}
                      </span>
                    </div>
                  </div>

                  {showDriveConnectAction ? (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        disabled={isAutoSyncing}
                        onClick={() => {
                          setIsSyncPopoverOpen(false);
                          if (onConnectDrive) {
                            onConnectDrive();
                          } else {
                            onTriggerSyncNow?.();
                          }
                        }}
                        className="w-full min-h-[36px] py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                      >
                        <HardDrive className="w-3.5 h-3.5" />
                        <span>{isVi ? 'Kết nối Drive & Đồng bộ' : 'Connect Drive & Sync'}</span>
                      </button>
                      {isRunningInEmbeddedIframe() && typeof window !== 'undefined' && (
                        <a
                          href={window.location.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full min-h-[32px] py-1 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center transition text-center"
                        >
                          {isVi
                            ? 'Mở tab riêng nếu điện thoại chặn popup Drive'
                            : 'Open in new tab if Drive popup is blocked'}
                        </a>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isAutoSyncing || !isOnline}
                      onClick={() => {
                        setIsSyncPopoverOpen(false);
                        onTriggerSyncNow?.();
                      }}
                      className="w-full min-h-[36px] py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isAutoSyncing ? 'animate-spin' : ''}`} />
                      <span>
                        {isAutoSyncing
                          ? isVi
                            ? 'Đang đồng bộ...'
                            : 'Syncing...'
                          : isVi
                            ? 'Đồng bộ ngay'
                            : 'Sync now'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Sound Toggle */}
          <button
            onClick={onSoundToggle}
            className="min-w-[40px] min-h-[40px] lg:min-w-[28px] lg:min-h-[28px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
            title={soundEnabled ? 'Tắt âm thanh thông báo' : 'Bật âm thanh bíp'}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-emerald-400" />
            ) : (
              <VolumeX className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-slate-400" />
            )}
          </button>

          {/* User Guide & Workflow */}
          {onOpenGuide && (
            <button
              onClick={onOpenGuide}
              className="min-w-[40px] min-h-[40px] lg:min-w-[28px] lg:min-h-[28px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-indigo-600/40 text-indigo-300 hover:text-white border border-slate-700 hover:border-indigo-400/50 transition"
              title="Hướng dẫn sử dụng & Quy trình"
              aria-label="Hướng dẫn sử dụng & Quy trình"
            >
              <HelpCircle className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
            </button>
          )}

          {/* User Account / Profile */}
          {activeProfile ? (
            <div className="flex items-center gap-1 sm:gap-1.5">
              {canGrade && (
                <button
                  onClick={onOpenGoogleDrive}
                  className="hidden sm:flex items-center justify-center gap-1 min-h-[40px] lg:min-h-[26px] px-2.5 lg:px-2 py-1 lg:py-0.5 rounded-lg bg-indigo-600/35 hover:bg-indigo-600/55 text-indigo-100 text-xs lg:text-[11px] font-semibold border border-indigo-400/40 transition"
                  title="Quản lý đồng bộ Google Drive"
                >
                  <HardDrive className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-emerald-400" />
                  <span>Drive</span>
                </button>
              )}

              <div className="flex items-center gap-1.5 bg-slate-800 py-0.5 pl-1.5 pr-0.5 rounded-lg border border-slate-700">
                {'photoURL' in activeProfile && activeProfile.photoURL ? (
                  <img
                    src={activeProfile.photoURL}
                    alt={activeProfile.displayName || 'Teacher'}
                    className={`w-6 h-6 lg:w-5 lg:h-5 rounded-full object-cover ring-1 ${
                      isSignedInButBlocked ? 'ring-rose-400' : 'ring-emerald-400'
                    }`}
                  />
                ) : (
                  <div className="w-6 h-6 lg:w-5 lg:h-5 rounded-full bg-indigo-600 flex items-center justify-center text-[10px] font-bold text-white uppercase">
                    {(activeProfile.displayName || activeProfile.email || 'GV')[0]}
                  </div>
                )}
                <span className="text-xs font-medium text-slate-100 max-w-[84px] truncate hidden md:inline lg:hidden xl:inline">
                  {activeProfile.displayName || activeProfile.email?.split('@')[0]}
                </span>
                {isSignedInButBlocked ? (
                  <button
                    type="button"
                    onClick={() => onOpenSignInModal(authStatus?.message || null)}
                    className="hidden md:inline px-1.5 py-0.5 bg-rose-500/30 hover:bg-rose-500/45 text-rose-200 text-[11px] font-bold rounded border border-rose-400/40 transition"
                    title="Tài khoản chưa được cấp phép hoặc đã hết hạn"
                  >
                    {authStatus?.isExpired ? 'Hết hạn' : authStatus?.isLocked ? 'Bị khóa' : 'Chưa cấp quyền'}
                  </button>
                ) : (
                  userProfile?.role === 'admin' && (
                    <span className="hidden md:inline px-1.5 py-0.5 bg-indigo-500/30 text-indigo-200 text-[10px] font-bold rounded border border-indigo-400/40">
                      Admin
                    </span>
                  )
                )}
                <button
                  onClick={onSignOut}
                  className="min-w-[38px] min-h-[38px] lg:min-w-[26px] lg:min-h-[26px] flex items-center justify-center rounded-md text-slate-300 hover:text-rose-300 hover:bg-slate-700/80 transition"
                  title={isVi ? 'Đăng xuất' : 'Sign out'}
                >
                  <LogOut className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => {
                setPopupNotice(null);
                onOpenSignInModal(null);
              }}
              disabled={isSigningIn}
              className="flex items-center gap-1.5 min-h-[40px] lg:min-h-[30px] px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow-sm transition"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>{isVi ? 'Đăng nhập' : 'Sign in'}</span>
            </button>
          )}
        </div>
      </div>

      {/* SIGN IN / ACCESS REQUIRED MODAL */}
      {isSignInModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white text-slate-800 rounded-2xl shadow-2xl max-w-md w-full p-5 sm:p-6 relative border border-slate-200 max-h-[92dvh] overflow-y-auto">
            <button
              onClick={() => {
                setPopupNotice(null);
                onCloseSignInModal();
              }}
              className="absolute top-3 right-3 w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 text-base font-bold transition"
              title="Đóng"
            >
              ✕
            </button>

            <div className="text-center mb-4">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-inner ${
                  isSignedInButBlocked
                    ? 'bg-rose-50 text-rose-600 border border-rose-200'
                    : 'bg-indigo-50 text-indigo-600 border border-indigo-100'
                }`}
              >
                {isSignedInButBlocked ? (
                  <AlertTriangle className="w-6 h-6" />
                ) : (
                  <Lock className="w-6 h-6" />
                )}
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900">
                {isSignedInButBlocked
                  ? authStatus?.isExpired
                    ? 'Tài Khoản Đã Hết Hạn Sử Dụng'
                    : authStatus?.isLocked
                      ? 'Tài Khoản Đang Bị Khóa'
                      : 'Tài Khoản Chưa Được Cấp Phép'
                  : isVi
                    ? 'Đăng Nhập Để Sử Dụng Chấm Bài'
                    : 'Sign In To Grade Exams'}
              </h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {signInModalMessage ||
                  (isSignedInButBlocked
                    ? authStatus?.message ||
                      `Tài khoản (${user?.email}) chưa được cấp quyền chấm bài. Vui lòng liên hệ ${SUPPORT_CONTACT_EMAIL}.`
                    : isVi
                      ? `Vui lòng đăng nhập bằng tài khoản Google đã được cấp phép để sử dụng chức năng chấm bài, hoặc liên hệ ${SUPPORT_CONTACT_EMAIL} để được hỗ trợ cấp quyền.`
                      : `Please sign in with an authorized Google account to grade exams, or contact ${SUPPORT_CONTACT_EMAIL}.`)}
              </p>
            </div>

            {isSignedInButBlocked && user?.email && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-left space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-rose-700 font-medium">Gmail đang đăng nhập:</span>
                  <span className="font-bold text-rose-900 font-mono truncate">{user.email}</span>
                </div>
                {authStatus?.member?.endDate && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-rose-700 font-medium">Hạn sử dụng:</span>
                    <span className="font-bold text-rose-900 font-mono">{authStatus.member.endDate}</span>
                  </div>
                )}
              </div>
            )}

            {inAppBrowser.isInApp && (
              <div className="mb-4 p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 space-y-2.5 text-left">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-amber-900">
                      {isVi
                        ? `Đang mở bằng trình duyệt trong ${inAppBrowser.appName}`
                        : `Opened inside ${inAppBrowser.appName} in-app browser`}
                    </p>
                    <p className="text-[11px] leading-relaxed text-amber-800">
                      {isVi
                        ? 'Trình duyệt trong Zalo / Messenger / Facebook xóa phiên đăng nhập Google (gây lỗi "missing initial state" hoặc tự thoát). Thầy/Cô hãy mở ứng dụng bằng Safari (iPhone) hoặc Chrome (Android):'
                        : 'In-app browsers clear Google OAuth session storage ("missing initial state"). Please open this link in Safari (iPhone) or Chrome (Android):'}
                    </p>
                    <ul className="text-[11px] text-amber-900 space-y-0.5 list-disc pl-4">
                      <li>
                        <strong>iPhone:</strong> Bấm dấu <strong>...</strong> hoặc nút <strong>Chia sẻ</strong> ở góc màn hình → chọn <strong>Mở bằng Safari</strong>.
                      </li>
                      <li>
                        <strong>Android:</strong> Bấm dấu <strong>⋮</strong> ở góc trên phải → chọn <strong>Mở bằng trình duyệt / Chrome</strong>.
                      </li>
                    </ul>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAppUrl}
                  className="w-full min-h-[38px] flex items-center justify-center gap-1.5 py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition shadow-sm"
                >
                  {copiedAppLink ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{isVi ? 'Đã sao chép! Hãy dán vào Safari / Chrome' : 'Copied! Paste in Safari / Chrome'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{isVi ? 'Sao chép đường dẫn mở bằng Safari / Chrome' : 'Copy link to open in Safari / Chrome'}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {popupNotice && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 leading-relaxed">
                {popupNotice}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleGoogleSignInClick}
                disabled={isSigningIn}
                className="w-full min-h-[42px] flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition shadow-sm"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span>
                  {isSigningIn
                    ? isVi
                      ? 'Đang mở cửa sổ đăng nhập Google...'
                      : 'Opening Google Sign-in...'
                    : isSignedInButBlocked
                      ? isVi
                        ? 'Đổi tài khoản Google khác'
                        : 'Switch Google Account'
                      : isVi
                        ? 'Đăng nhập với Google'
                        : 'Sign in with Google'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleDriveGoogleSignInClick}
                disabled={isSigningIn}
                className="w-full min-h-[40px] flex items-center justify-center gap-2 py-2 px-4 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-60 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition"
              >
                <HardDrive className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>
                  {isVi
                    ? 'Đăng nhập Google kèm kết nối sẵn Drive'
                    : 'Sign in with Google + Google Drive'}
                </span>
              </button>

              {inEmbeddedIframe && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[40px] flex items-center justify-center gap-2 py-2 px-4 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-bold transition text-center"
                >
                  <span>
                    {isVi
                      ? 'Mở ứng dụng ở tab riêng (nếu điện thoại nhảy sang tab khác)'
                      : 'Open app in standalone tab (if mobile login jumps tabs)'}
                  </span>
                </a>
              )}

              <a
                href={`mailto:${SUPPORT_CONTACT_EMAIL}?subject=${encodeURIComponent(
                  `[OMR] Yêu cầu cấp quyền / gia hạn sử dụng${user?.email ? `: ${user.email}` : ''}`
                )}&body=${encodeURIComponent(
                  `Kính gửi Thầy Trần Hữu Châu,\n\nTôi muốn đăng ký cấp quyền / gia hạn sử dụng ứng dụng Chấm Trắc Nghiệm OMR.\nGmail của tôi: ${user?.email || '(điền Gmail của bạn)'}\n\nXin cảm ơn!`
                )}`}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold transition"
              >
                <Mail className="w-4 h-4 text-indigo-600" />
                <span>Liên hệ cấp quyền: {SUPPORT_CONTACT_EMAIL}</span>
              </a>

              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setPopupNotice(null);
                    onSignOut();
                    onCloseSignInModal();
                  }}
                  className="w-full py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  Đăng xuất về chế độ xem trước
                </button>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 text-center">
              <span className="text-[11px] text-slate-500">
                Bạn vẫn có thể xem giao diện các thẻ chức năng trước khi đăng nhập.
              </span>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
