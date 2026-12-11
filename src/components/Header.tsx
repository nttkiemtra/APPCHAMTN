import React, { useState } from 'react';
import {
  Camera,
  Volume2,
  VolumeX,
  Globe,
  ShieldCheck,
  ShieldAlert,
  Cloud,
  CloudOff,
  LogOut,
  User as UserIcon,
  HardDrive,
  Lock,
  Mail,
  AlertTriangle
} from 'lucide-react';
import { Language, MemberAuthStatus, UserProfile } from '../types';
import { googleSignIn } from '../services/firebase';
import { SUPPORT_CONTACT_EMAIL } from '../services/memberService';
import { User } from 'firebase/auth';

interface HeaderProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  soundEnabled: boolean;
  onSoundToggle: () => void;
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
  onOpenSecurity: () => void;
  onOpenGoogleDrive: () => void;
  onSignOut: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  language,
  onLanguageChange,
  soundEnabled,
  onSoundToggle,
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
  onOpenSecurity,
  onOpenGoogleDrive,
  onSignOut
}) => {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [popupNotice, setPopupNotice] = useState<string | null>(null);

  const isVi = language === 'vi';
  const activeProfile = user ? userProfile || user : null;
  const isSignedInButBlocked = Boolean(user && !isCheckingAccess && !canGrade);

  const handleGoogleSignInClick = async () => {
    setIsSigningIn(true);
    setPopupNotice(null);
    try {
      const res = await googleSignIn();
      if (res.user) {
        onCloseSignInModal();
      } else if (res.popupBlocked) {
        setPopupNotice(
          isVi
            ? `Cửa sổ đăng nhập Google bị trình duyệt chặn hoặc đã bị đóng. Vui lòng cho phép cửa sổ bật lên (pop-up) hoặc mở ứng dụng ở tab trình duyệt mới để đăng nhập, hoặc liên hệ ${SUPPORT_CONTACT_EMAIL}.`
            : `Google sign-in popup was blocked or closed. Please allow pop-ups or open the app in a new tab, or contact ${SUPPORT_CONTACT_EMAIL}.`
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

  return (
    <header className="bg-slate-900 text-white border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 py-1.5 lg:py-1 flex items-center justify-between gap-2">
        {/* Brand Logo & Title */}
        <div className="flex items-center space-x-2 min-w-0 flex-shrink">
          <div className="w-7 h-7 sm:w-7 sm:h-7 rounded-lg bg-gradient-to-tr from-indigo-600 to-emerald-500 p-0.5 flex-shrink-0 flex items-center justify-center shadow-md">
            <div className="w-full h-full bg-slate-900 rounded-[5px] flex items-center justify-center">
              <Camera className="w-3.5 h-3.5 text-emerald-400" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-xs sm:text-sm md:text-base font-bold text-white tracking-tight truncate">
                {isVi ? 'OMR Hồ Tùng Mậu' : 'OMR Smart Grader'}
              </h1>
              <span className="hidden lg:inline-block px-2 py-0.5 bg-indigo-500/20 text-indigo-300 text-[10px] font-bold rounded-md border border-indigo-500/30 whitespace-nowrap">
                THCS Hồ Tùng Mậu
              </span>
            </div>
          </div>
        </div>

        {/* Quick Utility Toggles & User Account */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          {/* Cloud / Offline status indicator */}
          <div
            className={`hidden sm:flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border ${
              isOnline
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
            }`}
            title={isOnline ? 'Đã kết nối đám mây' : 'Chế độ ngoại tuyến'}
          >
            {isOnline ? <Cloud className="w-3.5 h-3.5" /> : <CloudOff className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{isOnline ? 'Đám mây' : 'Ngoại tuyến'}</span>
          </div>

          {/* 2FA Security badge button - accessible on mobile & desktop */}
          <button
            onClick={onOpenSecurity}
            className={`flex items-center justify-center gap-1 min-w-[40px] min-h-[40px] lg:min-w-0 lg:min-h-[30px] px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
              userProfile?.twoFactorEnabled
                ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60 hover:bg-emerald-900/60'
                : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
            title={userProfile?.twoFactorEnabled ? 'Bảo mật 2FA đang BẬT' : 'Cài đặt bảo mật 2 lớp'}
          >
            {userProfile?.twoFactorEnabled ? (
              <ShieldCheck className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-emerald-400" />
            ) : (
              <ShieldAlert className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-amber-400" />
            )}
            <span className="hidden sm:inline">2FA</span>
          </button>

          {/* Sound Toggle */}
          <button
            onClick={onSoundToggle}
            className="min-w-[40px] min-h-[40px] lg:min-w-[30px] lg:min-h-[30px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
            title={soundEnabled ? 'Tắt âm thanh thông báo' : 'Bật âm thanh bíp'}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-emerald-400" />
            ) : (
              <VolumeX className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-slate-400" />
            )}
          </button>

          {/* Language Switcher - compact */}
          <button
            onClick={() => onLanguageChange(language === 'vi' ? 'en' : 'vi')}
            className="flex items-center justify-center gap-1 min-h-[40px] lg:min-h-[30px] px-2.5 lg:px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] sm:text-xs font-bold border border-slate-700 transition"
            title="Đổi ngôn ngữ (VI / EN)"
          >
            <Globe className="w-3.5 h-3.5 text-indigo-300" />
            <span>{language.toUpperCase()}</span>
          </button>

          {/* User Account / Profile */}
          {activeProfile ? (
            <div className="flex items-center gap-1.5 sm:gap-2">
              {canGrade && (
                <button
                  onClick={onOpenGoogleDrive}
                  className="flex items-center justify-center gap-1 min-w-[40px] min-h-[40px] lg:min-w-0 lg:min-h-[30px] px-2.5 py-1 rounded-lg bg-indigo-600/35 hover:bg-indigo-600/55 text-indigo-100 text-xs font-semibold border border-indigo-400/40 transition"
                  title="Quản lý đồng bộ Google Drive"
                >
                  <HardDrive className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">Drive</span>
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
                <span className="text-xs font-medium text-slate-100 max-w-[96px] truncate hidden md:inline">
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
                  className="min-w-[38px] min-h-[38px] lg:min-w-[28px] lg:min-h-[28px] flex items-center justify-center rounded-md text-slate-300 hover:text-rose-300 hover:bg-slate-700/80 transition"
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

            {popupNotice && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 leading-relaxed">
                {popupNotice}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                onClick={handleGoogleSignInClick}
                disabled={isSigningIn}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition shadow-sm"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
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
