import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, Info, KeyRound, X, XCircle } from 'lucide-react';

export type DialogTone = 'info' | 'success' | 'warning' | 'error' | 'danger' | 'primary';

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'warning' | 'danger';
}

interface AlertState {
  id: number;
  title?: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

interface ConfirmState extends ConfirmOptions {
  id: number;
  resolve: (value: boolean) => void;
}

interface PinPromptOptions {
  title?: string;
  message?: string;
  actionLabel?: string;
  expectedPin: string;
}

interface PinPromptState extends PinPromptOptions {
  id: number;
  resolve: (verified: boolean) => void;
}

interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

type Listener = () => void;

let seq = 1;
let currentAlert: AlertState | null = null;
let currentConfirm: ConfirmState | null = null;
let currentPinPrompt: PinPromptState | null = null;
let activeToasts: ToastItem[] = [];
const listeners = new Set<Listener>();

function notifyListeners() {
  listeners.forEach(fn => fn());
}

export function appAlert(
  message: string,
  tone: 'info' | 'success' | 'warning' | 'error' = 'info',
  title?: string
): void {
  currentAlert = { id: seq++, message, tone, title };
  notifyListeners();
}

export function appToast(
  message: string,
  tone: 'info' | 'success' | 'warning' | 'error' = 'success',
  durationMs = 3600
): void {
  const id = seq++;
  activeToasts = [...activeToasts.slice(-2), { id, message, tone }];
  notifyListeners();
  window.setTimeout(() => {
    activeToasts = activeToasts.filter(t => t.id !== id);
    notifyListeners();
  }, durationMs);
}

export function appConfirm(options: ConfirmOptions | string): Promise<boolean> {
  const normalized: ConfirmOptions =
    typeof options === 'string' ? { message: options } : options;

  return new Promise<boolean>(resolve => {
    if (currentConfirm) {
      currentConfirm.resolve(false);
    }
    currentConfirm = {
      ...normalized,
      id: seq++,
      resolve
    };
    notifyListeners();
  });
}

export function appVerifyPin(
  expectedPin: string,
  options?: { title?: string; message?: string; actionLabel?: string }
): Promise<boolean> {
  if (!expectedPin || !expectedPin.trim()) {
    return Promise.resolve(true);
  }
  return new Promise<boolean>(resolve => {
    if (currentPinPrompt) {
      currentPinPrompt.resolve(false);
    }
    currentPinPrompt = {
      id: seq++,
      expectedPin: expectedPin.trim(),
      title: options?.title || 'Xác thực mã PIN bảo mật (2FA)',
      message:
        options?.message ||
        'Thao tác này được bảo vệ bởi Bảo mật 2 lớp. Vui lòng nhập mã PIN để tiếp tục.',
      actionLabel: options?.actionLabel || 'Xác nhận PIN',
      resolve
    };
    notifyListeners();
  });
}

export const AppDialogHost: React.FC = () => {
  const [, setTick] = useState(0);
  const [pinDraft, setPinDraft] = useState('');
  const [pinError, setPinError] = useState('');

  useEffect(() => {
    const fn = () => setTick(t => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  useEffect(() => {
    setPinDraft('');
    setPinError('');
  }, [currentPinPrompt?.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (currentPinPrompt) {
          const r = currentPinPrompt.resolve;
          currentPinPrompt = null;
          notifyListeners();
          r(false);
        } else if (currentConfirm) {
          const r = currentConfirm.resolve;
          currentConfirm = null;
          notifyListeners();
          r(false);
        } else if (currentAlert) {
          currentAlert = null;
          notifyListeners();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const closeAlert = () => {
    currentAlert = null;
    notifyListeners();
  };

  const resolveConfirm = (val: boolean) => {
    if (!currentConfirm) return;
    const fn = currentConfirm.resolve;
    currentConfirm = null;
    notifyListeners();
    fn(val);
  };

  const cancelPinPrompt = () => {
    if (!currentPinPrompt) return;
    const fn = currentPinPrompt.resolve;
    currentPinPrompt = null;
    setPinDraft('');
    setPinError('');
    notifyListeners();
    fn(false);
  };

  const submitPinPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPinPrompt) return;
    if (pinDraft.trim() !== currentPinPrompt.expectedPin) {
      setPinError('Mã PIN chưa chính xác. Vui lòng thử lại.');
      return;
    }
    const fn = currentPinPrompt.resolve;
    currentPinPrompt = null;
    setPinDraft('');
    setPinError('');
    notifyListeners();
    fn(true);
  };

  const dismissToast = (id: number) => {
    activeToasts = activeToasts.filter(t => t.id !== id);
    notifyListeners();
  };

  return (
    <>
      {/* TOAST STACK */}
      {activeToasts.length > 0 && (
        <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-[70] flex flex-col gap-2 sm:max-w-sm pointer-events-none">
          {activeToasts.map(toast => (
            <div
              key={toast.id}
              className={`pointer-events-auto rounded-xl px-3.5 py-2.5 shadow-lg border text-xs font-semibold flex items-start gap-2.5 backdrop-blur-md transition ${
                toast.tone === 'error'
                  ? 'bg-rose-950/95 border-rose-700 text-rose-50'
                  : toast.tone === 'warning'
                  ? 'bg-amber-950/95 border-amber-700 text-amber-50'
                  : toast.tone === 'info'
                  ? 'bg-slate-900/95 border-slate-700 text-slate-50'
                  : 'bg-emerald-950/95 border-emerald-700 text-emerald-50'
              }`}
            >
              {toast.tone === 'error' ? (
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              ) : toast.tone === 'warning' ? (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              ) : toast.tone === 'info' ? (
                <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              )}
              <span className="flex-1 leading-relaxed">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="opacity-70 hover:opacity-100 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* CONFIRMATION MODAL */}
      {currentConfirm && (
        <div
          className="fixed inset-0 z-[80] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => resolveConfirm(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-5 flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  currentConfirm.tone === 'danger'
                    ? 'bg-rose-50 border-rose-200 text-rose-600'
                    : currentConfirm.tone === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-600'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-600'
                }`}
              >
                {currentConfirm.tone === 'danger' || currentConfirm.tone === 'warning' ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <HelpCircle className="w-5 h-5" />
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <h3 className="text-sm font-extrabold text-slate-900">
                  {currentConfirm.title || 'Xác nhận thao tác'}
                </h3>
                <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                  {currentConfirm.message}
                </p>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition"
              >
                {currentConfirm.cancelLabel || 'Hủy'}
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className={`px-4 py-2 text-white rounded-xl text-xs font-bold shadow-sm transition ${
                  currentConfirm.tone === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : currentConfirm.tone === 'warning'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                {currentConfirm.confirmLabel || 'Đồng ý'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ALERT MODAL */}
      {currentAlert && (
        <div
          className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={closeAlert}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-5 flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  currentAlert.tone === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-600'
                    : currentAlert.tone === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-600'
                    : currentAlert.tone === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-600'
                }`}
              >
                {currentAlert.tone === 'error' ? (
                  <XCircle className="w-5 h-5" />
                ) : currentAlert.tone === 'warning' ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : currentAlert.tone === 'success' ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Info className="w-5 h-5" />
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <h3 className="text-sm font-extrabold text-slate-900">
                  {currentAlert.title ||
                    (currentAlert.tone === 'error'
                      ? 'Thông báo lỗi'
                      : currentAlert.tone === 'warning'
                      ? 'Lưu ý'
                      : currentAlert.tone === 'success'
                      ? 'Thành công'
                      : 'Thông báo')}
                </h3>
                <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                  {currentAlert.message}
                </p>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={closeAlert}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2FA PIN VERIFICATION MODAL */}
      {currentPinPrompt && (
        <div
          className="fixed inset-0 z-[85] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={cancelPinPrompt}
        >
          <form
            onSubmit={submitPinPrompt}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-5 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <h3 className="text-sm font-extrabold text-slate-900">
                  {currentPinPrompt.title}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {currentPinPrompt.message}
                </p>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={pinDraft}
                  onChange={e => {
                    setPinDraft(e.target.value);
                    if (pinError) setPinError('');
                  }}
                  placeholder="Nhập mã PIN (4-6 số)..."
                  className="w-full bg-slate-50 border border-slate-300 text-slate-900 text-base font-black px-3 py-2 rounded-xl tracking-[0.35em] text-center focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {pinError && (
                  <p className="text-[11px] font-bold text-rose-600">{pinError}</p>
                )}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={cancelPinPrompt}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition"
              >
                {currentPinPrompt.actionLabel}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
