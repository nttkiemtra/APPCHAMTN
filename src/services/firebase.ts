import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  browserPopupRedirectResolver,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  getRedirectResult,
  signInWithPopup,
  reauthenticateWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  inMemoryPersistence,
  User
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  enableNetwork,
  doc,
  getDocFromServer,
  setDoc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
  deleteDoc,
  onSnapshot,
  writeBatch
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { ExamSession, GradedRecord, UserProfile } from '../types';
import { getOrCreateDeviceId } from './sessionLockService';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.warn('Firestore Operation Note: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Initialize Firebase with resilient multi-tier Auth persistence so iOS Safari / strict mobile
// storage environments fall back cleanly instead of dropping the session right after sign-in.
const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = (() => {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence
      ],
      popupRedirectResolver: browserPopupRedirectResolver
    });
  } catch {
    return getAuth(app);
  }
})();
// Force HTTP long-polling with proxy-safe timeout so Cloud Firestore connects reliably
// inside embedded iframes, mobile Safari, and restricted school Wi-Fi/proxies without
// stalling 10s on WebChannel streaming handshakes.
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: { timeoutSeconds: 20 }
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();

// Google Auth Provider configured with Workspace Drive scopes
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly'
];

// Minimal non-sensitive scope needed for OMR_Data_Sync folder & synced exam image upload/restore
export const DRIVE_SYNC_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const provider = new GoogleAuthProvider();
// Request only minimal non-sensitive drive.file scope on primary sign-in (with include_granted_scopes)
// so teacher Gmail sign-in avoids restricted drive.readonly verification blocks in the auth popup tab.
provider.addScope(DRIVE_SYNC_SCOPE);
provider.setCustomParameters({
  prompt: 'select_account',
  include_granted_scopes: 'true'
});

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

let cachedAccessToken: string | null = null;
let cachedAccessTokenEmail: string | null = null;
let isSigningIn = false;
let inFlightGoogleSignInPromise: Promise<GoogleSignInResult> | null = null;
let inFlightDriveReauthPromise: Promise<string | null> | null = null;

export interface GoogleSignInResult {
  user: User | null;
  accessToken: string | null;
  popupBlocked?: boolean;
  driveConsentBlocked?: boolean;
  error?: string;
}

export function resetInFlightGoogleSignIn(): void {
  inFlightGoogleSignInPromise = null;
  isSigningIn = false;
}

export function isRunningInEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface InAppBrowserInfo {
  isInApp: boolean;
  appName: string;
}

/**
 * Detects restricted in-app WebViews (Zalo, Facebook, Messenger, Instagram, Line, TikTok, iOS WKWebView)
 * where Google OAuth / Firebase Auth lose sessionStorage ("missing initial state") or exit after sign-in.
 */
export function detectInAppBrowser(): InAppBrowserInfo {
  if (typeof navigator === 'undefined') return { isInApp: false, appName: '' };
  const ua = navigator.userAgent || '';
  if (/Zalo/i.test(ua)) return { isInApp: true, appName: 'Zalo' };
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return { isInApp: true, appName: 'Facebook / Messenger' };
  if (/Instagram/i.test(ua)) return { isInApp: true, appName: 'Instagram' };
  if (/Line\//i.test(ua)) return { isInApp: true, appName: 'LINE' };
  if (/MicroMessenger/i.test(ua)) return { isInApp: true, appName: 'WeChat' };
  if (/BytedanceWebview|Musical_ly|TikTok/i.test(ua)) return { isInApp: true, appName: 'TikTok' };
  // Generic iOS WKWebView: iPhone/iPad AppleWebKit without Safari, Chrome, Firefox, Edge, or Opera tokens
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const hasSafari = /Safari\//i.test(ua);
  const isKnownIOSBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
  if (isIOS && /AppleWebKit/i.test(ua) && !hasSafari && !isKnownIOSBrowser) {
    return { isInApp: true, appName: 'trình duyệt trong ứng dụng (Zalo / Chat)' };
  }
  // Android WebView marker (wv)
  if (/Android/i.test(ua) && /\bwv\b/i.test(ua)) {
    return { isInApp: true, appName: 'trình duyệt tích hợp trong ứng dụng' };
  }
  return { isInApp: false, appName: '' };
}

export interface DriveAccountInfo {
  email: string;
  displayName?: string;
  photoURL?: string;
}

// Separate in-memory token/account for browsing Google Drive so switching Drive accounts
// never logs out or alters the teacher's main authorized app session
let driveAccessToken: string | null = null;
let driveAccountInfo: DriveAccountInfo | null = null;

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await enableNetwork(db).catch(() => {});
    const uid = auth.currentUser?.uid;
    if (uid) {
      await getDocFromServer(doc(db, 'users', uid));
      return true;
    }
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error: any) {
    const code = String(error?.code || '').toLowerCase();
    const message = String(error?.message || '').toLowerCase();
    if (code === 'unavailable' || message.includes('the client is offline') || message.includes('offline')) {
      console.warn('Client offline mode.');
      return false;
    }
    // When not signed in yet, a permission-denied response comes directly from the Firestore server, confirming connectivity
    if (!auth.currentUser && (code === 'permission-denied' || message.includes('missing or insufficient permissions'))) {
      return true;
    }
    return false;
  }
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  // Capture any pending redirect auth result silently if a mobile browser completed a redirect flow
  getRedirectResult(auth)
    .then(result => {
      if (!result?.user) return;
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
        cachedAccessTokenEmail = result.user.email?.toLowerCase() || null;
        if (result.user.email) {
          driveAccessToken = cachedAccessToken;
          driveAccountInfo = {
            email: result.user.email,
            displayName: result.user.displayName || undefined,
            photoURL: result.user.photoURL || undefined
          };
        }
      }
    })
    .catch(err => {
      console.warn('Redirect auth recovery note:', err?.code || err?.message || err);
    });

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken || '');
    } else {
      cachedAccessToken = null;
      cachedAccessTokenEmail = null;
      driveAccessToken = null;
      driveAccountInfo = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

const executeGooglePopupSignIn = (
  authProvider: GoogleAuthProvider,
  requestDriveToken: boolean
): Promise<GoogleSignInResult> => {
  if (inFlightGoogleSignInPromise) {
    return inFlightGoogleSignInPromise;
  }

  // Invoke signInWithPopup synchronously inside the click handler (zero await before popup!)
  isSigningIn = true;
  const popupPromise = signInWithPopup(auth, authProvider);

  let runPromise: Promise<GoogleSignInResult> | null = null;
  runPromise = (async () => {
    try {
      const result = await popupPromise;
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (requestDriveToken && credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
        cachedAccessTokenEmail = result.user.email?.toLowerCase() || null;
        if (result.user.email) {
          driveAccessToken = cachedAccessToken;
          driveAccountInfo = {
            email: result.user.email,
            displayName: result.user.displayName || undefined,
            photoURL: result.user.photoURL || undefined
          };
        }
      }

      // Save/update user profile in Firestore (clamped to match firestore.rules isValidUser bounds)
      try {
        const userDocRef = doc(db, 'users', result.user.uid);
        const isRootEmail = result.user.email?.toLowerCase() === 'nttkiemtra@gmail.com';
        await setDoc(userDocRef, {
          userId: result.user.uid,
          email: (result.user.email || '').slice(0, 256),
          displayName: (result.user.displayName || 'Giáo viên').slice(0, 128),
          photoURL: (result.user.photoURL || '').slice(0, 1024),
          role: isRootEmail ? 'admin' : 'teacher',
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (e) {
        console.warn('Could not sync user profile to Firestore:', e);
      }

      return { user: result.user, accessToken: requestDriveToken ? cachedAccessToken : null };
    } catch (error: any) {
      const code = error?.code || '';
      const rawMsg = String(error?.message || '').toLowerCase();
      const inIframe = isRunningInEmbeddedIframe();
      const inApp = detectInAppBrowser();
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        return {
          user: null,
          accessToken: null,
          popupBlocked: false,
          error: `Tên miền "${host}" chưa được cấp phép trong Firebase Authentication. Quản trị viên cần vào Firebase Console → Authentication → Settings → Authorized domains và thêm "${host}".`
        };
      }
      if (
        code === 'auth/missing-initial-state' ||
        code === 'auth/web-storage-unsupported' ||
        rawMsg.includes('missing initial state') ||
        rawMsg.includes('sessionstorage')
      ) {
        return {
          user: null,
          accessToken: null,
          popupBlocked: true,
          error: inApp.isInApp
            ? `Bạn đang mở liên kết bên trong ${inApp.appName} nên trình duyệt xóa mất phiên đăng nhập (missing initial state). Hãy bấm "Sao chép liên kết" rồi dán mở bằng Safari (iPhone) hoặc Chrome (Android) để đăng nhập bình thường.`
            : 'Trình duyệt đang chặn lưu phiên đăng nhập (chế độ Duyệt web riêng tư / chặn Cookie hoặc mở trong ứng dụng chat). Vui lòng mở bằng Safari/Chrome thường và tắt chế độ ẩn danh rồi thử lại.'
        };
      }
      if (code === 'auth/network-request-failed') {
        return {
          user: null,
          accessToken: null,
          popupBlocked: false,
          error: 'Kết nối mạng không ổn định khi xác thực Google. Vui lòng kiểm tra Wi-Fi / 4G và thử đăng nhập lại.'
        };
      }
      if (code === 'auth/user-cancelled') {
        return {
          user: null,
          accessToken: null,
          popupBlocked: false,
          driveConsentBlocked: requestDriveToken,
          error: requestDriveToken
            ? 'Google đã dừng ở bước cấp quyền Google Drive (hoặc bạn đã bấm Hủy). Thầy/Cô có thể bấm "Đăng nhập nhanh chỉ bằng Gmail" bên dưới để vào chấm bài ngay.'
            : 'Bạn đã hủy đăng nhập Google. Vui lòng thử lại.'
        };
      }
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/internal-error' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        console.warn('Google sign in popup was blocked or closed:', code);
        return {
          user: null,
          accessToken: null,
          popupBlocked: true,
          error: inApp.isInApp
            ? `Trình duyệt bên trong ${inApp.appName} không hỗ trợ cửa sổ đăng nhập Google. Hãy bấm "Sao chép liên kết" và mở bằng Safari (iPhone) hoặc Chrome (Android).`
            : inIframe
              ? 'Trình duyệt đang chạy ứng dụng trong khung xem trước nên cửa sổ đăng nhập Google nhảy sang tab khác hoặc không tự quay lại. Hãy bấm "Mở ứng dụng ở tab riêng" bên dưới rồi đăng nhập Gmail.'
              : 'Cửa sổ đăng nhập Google bị đóng hoặc trình duyệt chặn popup. Vui lòng cho phép popup (hoặc dùng nút "Đăng nhập nhanh chỉ bằng Gmail") và thử lại.'
        };
      }
      console.warn('Google sign in failed:', error?.message || error);
      return {
        user: null,
        accessToken: null,
        popupBlocked: false,
        error: error?.message || 'Đăng nhập không thành công'
      };
    } finally {
      if (inFlightGoogleSignInPromise === runPromise) {
        inFlightGoogleSignInPromise = null;
      }
      isSigningIn = false;
    }
  })();

  inFlightGoogleSignInPromise = runPromise;
  return runPromise;
};

// Primary Gmail sign-in uses standard OpenID scopes only so EVERY teacher Gmail logs in
// smoothly without hitting unverified-app Google Drive consent blocks or extra mobile redirects.
export const googleSignIn = (): Promise<GoogleSignInResult> => {
  return executeGooglePopupSignIn(basicGoogleProvider, false);
};

// Optional sign-in that also requests Google Drive sync scope in the same step
export const googleSignInWithDrive = (): Promise<GoogleSignInResult> => {
  return executeGooglePopupSignIn(provider, true);
};

// Backwards-compatible alias
export const googleSignInBasic = (): Promise<GoogleSignInResult> => {
  return executeGooglePopupSignIn(basicGoogleProvider, false);
};

/**
 * Connect or switch to any Google Drive account using an isolated in-memory Auth instance,
 * without changing or signing out the teacher's primary app session.
 */
export const connectDriveAccount = async (): Promise<{
  accessToken: string | null;
  account: DriveAccountInfo | null;
  popupBlocked?: boolean;
  error?: string;
}> => {
  try {
    const existingDriveApp = getApps().find(a => a.name === 'drive-account-selector');
    const driveApp = existingDriveApp || initializeApp(firebaseConfig, 'drive-account-selector');
    // Initialize synchronously with inMemoryPersistence (zero await before signInWithPopup)
    // so iOS Safari / Chrome preserve the user click gesture and never detach the popup.
    let driveAuth;
    try {
      driveAuth = initializeAuth(driveApp, {
        persistence: inMemoryPersistence,
        popupRedirectResolver: browserPopupRedirectResolver
      });
    } catch {
      driveAuth = getAuth(driveApp);
    }

    const driveProvider = new GoogleAuthProvider();
    WORKSPACE_SCOPES.forEach(scope => driveProvider.addScope(scope));
    driveProvider.setCustomParameters({ prompt: 'select_account' });

    const result = await signInWithPopup(driveAuth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken || null;

    const account: DriveAccountInfo | null = result.user.email
      ? {
          email: result.user.email,
          displayName: result.user.displayName || undefined,
          photoURL: result.user.photoURL || undefined
        }
      : null;

    // Immediately sign out the temporary isolated instance so no extra session persists
    await signOut(driveAuth).catch(() => {});

    if (!token) {
      return {
        accessToken: null,
        account: null,
        error: 'Chưa nhận được quyền truy cập Google Drive. Vui lòng thử lại và cho phép đọc tệp Drive.'
      };
    }

    driveAccessToken = token;
    driveAccountInfo = account;

    // If the user selected the same email as their main signed-in app account, also refresh cachedAccessToken
    if (
      auth.currentUser?.email &&
      account?.email &&
      auth.currentUser.email.toLowerCase() === account.email.toLowerCase()
    ) {
      cachedAccessToken = token;
      cachedAccessTokenEmail = account.email.toLowerCase();
    }

    return { accessToken: token, account };
  } catch (error: any) {
    if (error?.code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return {
        accessToken: null,
        account: null,
        error: `Tên miền "${host}" chưa được cấp phép trong Firebase Authentication.`
      };
    }
    if (
      error?.code === 'auth/popup-blocked' ||
      error?.code === 'auth/popup-closed-by-user' ||
      error?.code === 'auth/cancelled-popup-request' ||
      error?.code === 'auth/user-cancelled'
    ) {
      return {
        accessToken: null,
        account: null,
        popupBlocked: true,
        error:
          error?.code === 'auth/user-cancelled'
            ? 'Quyền truy cập Google Drive chưa được cấp (bạn đã hủy hoặc chưa tích chọn quyền Drive).'
            : 'Cửa sổ chọn tài khoản Google đã bị đóng hoặc chặn.'
      };
    }
    console.warn('Connect Drive account failed:', error?.message || error);
    return {
      accessToken: null,
      account: null,
      error: error?.message || 'Không thể kết nối tài khoản Google Drive.'
    };
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export class DriveSyncAuthError extends Error {
  code: 'CANCELLED' | 'POPUP_BLOCKED' | 'USER_MISMATCH' | 'UNAUTHORIZED_DOMAIN' | 'AUTH_ERROR';
  constructor(
    code: 'CANCELLED' | 'POPUP_BLOCKED' | 'USER_MISMATCH' | 'UNAUTHORIZED_DOMAIN' | 'AUTH_ERROR',
    message: string
  ) {
    super(message);
    this.name = 'DriveSyncAuthError';
    this.code = code;
  }
}

export const getPrimaryAccessToken = (): string | null => {
  if (!auth.currentUser) return null;
  const curEmail = auth.currentUser.email?.toLowerCase();

  if (cachedAccessToken) {
    if (!cachedAccessTokenEmail || !curEmail || cachedAccessTokenEmail === curEmail) {
      return cachedAccessToken;
    }
  }

  // Also reuse in-memory driveAccessToken if it belongs to the same signed-in teacher email
  if (
    driveAccessToken &&
    driveAccountInfo?.email &&
    curEmail &&
    driveAccountInfo.email.toLowerCase() === curEmail
  ) {
    cachedAccessToken = driveAccessToken;
    cachedAccessTokenEmail = curEmail;
    return cachedAccessToken;
  }

  return null;
};

export const invalidatePrimaryAccessToken = () => {
  if (driveAccessToken && driveAccessToken === cachedAccessToken) {
    driveAccessToken = null;
  }
  cachedAccessToken = null;
  cachedAccessTokenEmail = null;
};

/**
 * Ensures a valid Google Drive OAuth token (drive.file) belonging strictly to the currently
 * signed-in Firebase Gmail account for automatic OMR_Data_Sync backup/restore.
 * When interactive === false (e.g. silent mount restore), returns null instead of opening popups.
 */
export const reauthorizePrimaryDriveToken = async (
  interactive: boolean = true
): Promise<string | null> => {
  const existing = getPrimaryAccessToken();
  if (existing) return existing;
  if (!auth.currentUser || !interactive) return null;

  // Deduplicate rapid taps so mobile browsers never spawn overlapping OAuth tabs
  if (inFlightDriveReauthPromise) {
    return inFlightDriveReauthPromise;
  }

  const currentUser = auth.currentUser;
  const primaryProvider = new GoogleAuthProvider();
  // Request only minimal drive.file scope (non-sensitive) for OMR_Data_Sync to avoid
  // triggering restricted drive.readonly consent blocks during automatic cloud sync.
  primaryProvider.addScope(DRIVE_SYNC_SCOPE);
  primaryProvider.setCustomParameters({
    ...(currentUser.email ? { login_hint: currentUser.email } : {}),
    include_granted_scopes: 'true'
  });

  // Trigger popup synchronously inside the user-gesture turn (zero await before popup call)
  const popupPromise = reauthenticateWithPopup(currentUser, primaryProvider);

  inFlightDriveReauthPromise = (async () => {
    try {
      const result = await popupPromise;
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken || null;
      if (token) {
        cachedAccessToken = token;
        cachedAccessTokenEmail =
          result.user.email?.toLowerCase() || currentUser.email?.toLowerCase() || null;
        if (
          !driveAccountInfo ||
          (cachedAccessTokenEmail && driveAccountInfo.email.toLowerCase() === cachedAccessTokenEmail)
        ) {
          driveAccessToken = token;
          if (!driveAccountInfo && result.user.email) {
            driveAccountInfo = {
              email: result.user.email,
              displayName: result.user.displayName || undefined,
              photoURL: result.user.photoURL || undefined
            };
          }
        }
      }
      return token;
    } catch (error: any) {
      const code = error?.code || '';
      const rawMsg = String(error?.message || '').toLowerCase();
      const inIframe = isRunningInEmbeddedIframe();
      const inApp = detectInAppBrowser();
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        throw new DriveSyncAuthError(
          'UNAUTHORIZED_DOMAIN',
          `Tên miền "${host}" chưa được thêm vào Authorized domains của Firebase Authentication.`
        );
      }
      if (
        code === 'auth/missing-initial-state' ||
        code === 'auth/web-storage-unsupported' ||
        rawMsg.includes('missing initial state') ||
        rawMsg.includes('sessionstorage')
      ) {
        throw new DriveSyncAuthError(
          'POPUP_BLOCKED',
          inApp.isInApp
            ? `Trình duyệt bên trong ${inApp.appName} không giữ được phiên kết nối Google Drive. Hãy mở ứng dụng bằng Safari (iPhone) hoặc Chrome (Android).`
            : 'Trình duyệt đang chặn lưu phiên xác thực Drive (chế độ ẩn danh hoặc chặn cookie). Vui lòng mở bằng Safari/Chrome thường.'
        );
      }
      if (code === 'auth/user-cancelled') {
        throw new DriveSyncAuthError(
          'CANCELLED',
          `Chưa hoàn tất cấp quyền Google Drive cho ${currentUser?.email || 'tài khoản đang đăng nhập'} (bạn đã bấm Hủy hoặc chưa tích chọn quyền Drive). Điểm số vẫn tự động lưu an toàn trên Cloud.`
        );
      }
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/internal-error' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        throw new DriveSyncAuthError(
          'POPUP_BLOCKED',
          inApp.isInApp
            ? `Trình duyệt trong ${inApp.appName} chặn cửa sổ kết nối Drive. Hãy mở ứng dụng bằng Safari hoặc Chrome (điểm số vẫn đã lưu an toàn trên Cloud).`
            : inIframe
              ? 'Trình duyệt di động đang chạy trong khung xem trước nên cửa sổ cấp quyền Google Drive bị chuyển sang tab khác hoặc bị chặn. Thầy/Cô hãy bấm "Mở tab riêng" rồi kết nối Drive (điểm số vẫn đã lưu an toàn trên Cloud).'
              : 'Cửa sổ cấp quyền Google Drive bị đóng hoặc chặn. Vui lòng cho phép popup trình duyệt và bấm thử lại.'
        );
      }
      if (code === 'auth/user-mismatch') {
        throw new DriveSyncAuthError(
          'USER_MISMATCH',
          `Vui lòng chọn đúng tài khoản Gmail đang đăng nhập (${currentUser?.email || ''}) khi cấp quyền Google Drive.`
        );
      }
      throw new DriveSyncAuthError(
        'AUTH_ERROR',
        error?.message || 'Không thể cấp quyền truy cập Google Drive cho tài khoản hiện tại.'
      );
    } finally {
      inFlightDriveReauthPromise = null;
    }
  })();

  return inFlightDriveReauthPromise;
};

export const getDriveAccessToken = async (): Promise<string | null> => {
  return driveAccessToken || cachedAccessToken;
};

export const getDriveAccountInfo = (): DriveAccountInfo | null => {
  if (driveAccountInfo) return driveAccountInfo;
  if (cachedAccessToken && auth.currentUser?.email) {
    return {
      email: auth.currentUser.email,
      displayName: auth.currentUser.displayName || undefined,
      photoURL: auth.currentUser.photoURL || undefined
    };
  }
  return null;
};

export const clearCachedAccessToken = () => {
  cachedAccessToken = null;
  cachedAccessTokenEmail = null;
};

export const clearDriveAccessToken = () => {
  if (driveAccessToken && driveAccessToken === cachedAccessToken) {
    cachedAccessToken = null;
    cachedAccessTokenEmail = null;
  }
  driveAccessToken = null;
  driveAccountInfo = null;
};

export const logout = async () => {
  inFlightGoogleSignInPromise = null;
  inFlightDriveReauthPromise = null;
  isSigningIn = false;
  await signOut(auth);
  cachedAccessToken = null;
  cachedAccessTokenEmail = null;
  driveAccessToken = null;
  driveAccountInfo = null;
};

function clampStr(val: unknown, maxLen: number): string {
  const s = String(val ?? '');
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function sanitizeDocId(raw: string, maxLen: number = 128): string {
  const cleaned = (raw || 'doc').replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned || 'doc';
}

export function toCloudSessionDocId(uid: string, logicalSessionId: string): string {
  const safeUid = sanitizeDocId(uid, 40);
  const safeSess = sanitizeDocId(logicalSessionId || 'default_session', 80);
  if (safeSess.startsWith(`${safeUid}_`)) {
    return safeSess.slice(0, 128);
  }
  return `${safeUid}_${safeSess}`.slice(0, 128);
}

// Cloud Firestore sync utilities
export async function syncSessionToCloud(session: ExamSession): Promise<void> {
  if (!auth.currentUser) return;
  const uid = auth.currentUser.uid;
  const logicalId = clampStr(session.id || 'default_session', 128);
  const cloudDocId = toCloudSessionDocId(uid, logicalId);
  const path = `sessions/${cloudDocId}`;
  try {
    const cleanClasses = Array.isArray(session.classes)
      ? session.classes.slice(0, 50).map(c => clampStr(c, 64)).filter(Boolean)
      : undefined;

    const cleanSession: Record<string, any> = {
      id: logicalId,
      cloudDocId,
      teacherId: uid,
      name: clampStr(session.name || 'Đợt chấm', 256),
      className: clampStr(session.className || '', 64),
      ...(cleanClasses ? { classes: cleanClasses } : {}),
      subject: clampStr(session.subject || '', 128),
      templateId: clampStr(session.templateId || '', 128),
      defaultCode: clampStr(session.defaultCode || '101', 32),
      createdAt: clampStr(session.createdAt || new Date().toLocaleDateString('vi-VN'), 64),
      updatedAt: clampStr(session.updatedAt || new Date().toISOString(), 64),
      deviceId: clampStr(session.deviceId || getOrCreateDeviceId(), 128),
      syncVersion:
        typeof session.syncVersion === 'number' && Number.isFinite(session.syncVersion)
          ? Math.max(1, Math.min(100000000, Math.floor(session.syncVersion)))
          : 1,
      ...(typeof session.totalGraded === 'number' && Number.isFinite(session.totalGraded)
        ? { totalGraded: Math.max(0, Math.min(100000, session.totalGraded)) }
        : {}),
      ...(session.answerKeys ? { answerKeys: session.answerKeys } : {}),
      ...(typeof session.answerKeyConfigured === 'boolean'
        ? { answerKeyConfigured: session.answerKeyConfigured }
        : {}),
      ...(session.answerKeysByTemplate ? { answerKeysByTemplate: session.answerKeysByTemplate } : {}),
      ...(session.answerKeyConfiguredByTemplate
        ? { answerKeyConfiguredByTemplate: session.answerKeyConfiguredByTemplate }
        : {}),
      ...(session.scoringByTemplate ? { scoringByTemplate: session.scoringByTemplate } : {}),
      academicYear: clampStr(session.academicYear || '2026 - 2027', 32),
      semester: clampStr(session.semester || 'HK1', 16),
      isArchived: Boolean(session.isArchived)
    };
    Object.keys(cleanSession).forEach(k => {
      if (cleanSession[k] === undefined) delete cleanSession[k];
    });
    await setDoc(doc(db, 'sessions', cloudDocId), cleanSession, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function buildCleanCloudSubmissionPayload(uid: string, record: GradedRecord): {
  cloudSessId: string;
  submissionDocId: string;
  path: string;
  cleanRecord: Record<string, any>;
} {
  const logicalSessionId = clampStr(record.sessionId || 'default_session', 128);
  const cloudSessId = toCloudSessionDocId(uid, logicalSessionId);
  const submissionDocId = sanitizeDocId(record.id, 128);
  const path = `sessions/${cloudSessId}/submissions/${submissionDocId}`;

  let cleanAiFeedback: any = undefined;
  if (typeof record.aiFeedback === 'string') {
    cleanAiFeedback = clampStr(record.aiFeedback, 2048);
  } else if (record.aiFeedback && typeof record.aiFeedback === 'object') {
    cleanAiFeedback = {
      evaluation: clampStr(record.aiFeedback.evaluation, 1024),
      strength: clampStr(record.aiFeedback.strength, 1024),
      improvement: clampStr(record.aiFeedback.improvement, 1024),
      message: clampStr(record.aiFeedback.message, 1024)
    };
  }

  const clampScore = (v: unknown): number | undefined => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
    return Math.max(0, Math.min(10, v));
  };

  // Never store base64 sheet images in Firestore (1MB document limit & strict rule guard)
  const cleanRecord: Record<string, any> = {
    id: submissionDocId,
    sessionId: cloudSessId,
    logicalSessionId,
    sessionName: clampStr(record.sessionName || '', 256),
    teacherId: uid,
    timestamp: clampStr(record.timestamp || new Date().toLocaleString('vi-VN'), 64),
    updatedAt: clampStr(record.updatedAt || new Date().toISOString(), 64),
    deviceId: clampStr(record.deviceId || getOrCreateDeviceId(), 128),
    syncVersion:
      typeof record.syncVersion === 'number' && Number.isFinite(record.syncVersion)
        ? Math.max(1, Math.min(100000000, Math.floor(record.syncVersion)))
        : 1,
    studentName: clampStr(record.studentName || 'Học sinh', 128),
    studentId: clampStr(record.studentId || '', 64),
    className: clampStr(record.className || '', 64),
    examCode: clampStr(record.examCode || '101', 32),
    totalScore: clampScore(record.totalScore) ?? 0,
    ...(clampScore(record.scoreP1) !== undefined ? { scoreP1: clampScore(record.scoreP1) } : {}),
    ...(clampScore(record.scoreP2) !== undefined ? { scoreP2: clampScore(record.scoreP2) } : {}),
    ...(clampScore(record.scoreP3) !== undefined ? { scoreP3: clampScore(record.scoreP3) } : {}),
    ...(clampScore(record.scoreP4) !== undefined ? { scoreP4: clampScore(record.scoreP4) } : {}),
    annotatedImgData: '',
    ...(Array.isArray(record.breakdownP1) ? { breakdownP1: record.breakdownP1.slice(0, 120) } : {}),
    ...(Array.isArray(record.breakdownP2) ? { breakdownP2: record.breakdownP2.slice(0, 60) } : {}),
    ...(Array.isArray(record.breakdownP3) ? { breakdownP3: record.breakdownP3.slice(0, 60) } : {}),
    ...(Array.isArray(record.breakdownP4) ? { breakdownP4: record.breakdownP4.slice(0, 60) } : {}),
    syncedToCloud: true,
    driveFileId: clampStr(record.driveFileId || '', 256),
    ...(record.sheetFingerprint ? { sheetFingerprint: clampStr(record.sheetFingerprint, 256) } : {}),
    ...(cleanAiFeedback !== undefined ? { aiFeedback: cleanAiFeedback } : {}),
    gradingStatus: record.gradingStatus === 'error' ? 'error' : 'ok',
    gradingError: record.gradingStatus === 'error' ? clampStr(record.gradingError || 'Bài lỗi chưa chấm', 512) : '',
    ...(typeof record.hasDoubtfulMarks === 'boolean' ? { hasDoubtfulMarks: record.hasDoubtfulMarks } : {}),
    ...(typeof record.hasMultipleMarks === 'boolean' ? { hasMultipleMarks: record.hasMultipleMarks } : {})
  };
  Object.keys(cleanRecord).forEach(k => {
    if (cleanRecord[k] === undefined) delete cleanRecord[k];
  });

  return { cloudSessId, submissionDocId, path, cleanRecord };
}

export async function syncSubmissionToCloud(record: GradedRecord): Promise<void> {
  if (!auth.currentUser) return;
  const uid = auth.currentUser.uid;
  const { cloudSessId, submissionDocId, path, cleanRecord } = buildCleanCloudSubmissionPayload(uid, record);
  try {
    await setDoc(doc(db, 'sessions', cloudSessId, 'submissions', submissionDocId), cleanRecord, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Bulk-commits submissions using Firestore writeBatch (up to 350 docs per commit) for 15x faster sync,
 * falling back to per-record writes if any individual batch encounters a validation error.
 */
export async function syncSubmissionsBatchToCloud(records: GradedRecord[]): Promise<Set<string>> {
  const syncedIds = new Set<string>();
  if (!auth.currentUser || records.length === 0) return syncedIds;
  const uid = auth.currentUser.uid;
  const CHUNK_SIZE = 350;

  for (let offset = 0; offset < records.length; offset += CHUNK_SIZE) {
    const chunk = records.slice(offset, offset + CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      chunk.forEach(rec => {
        const { cloudSessId, submissionDocId, cleanRecord } = buildCleanCloudSubmissionPayload(uid, rec);
        batch.set(doc(db, 'sessions', cloudSessId, 'submissions', submissionDocId), cleanRecord, { merge: true });
      });
      await batch.commit();
      chunk.forEach(rec => syncedIds.add(rec.id));
    } catch (batchErr) {
      console.warn('Firestore writeBatch fallback to individual writes:', batchErr);
      const FALLBACK_CONCURRENCY = 10;
      for (let i = 0; i < chunk.length; i += FALLBACK_CONCURRENCY) {
        await Promise.all(
          chunk.slice(i, i + FALLBACK_CONCURRENCY).map(async rec => {
            try {
              await syncSubmissionToCloud(rec);
              syncedIds.add(rec.id);
            } catch (recErr) {
              console.warn('Firestore submission sync warning:', recErr);
            }
          })
        );
      }
    }
  }

  return syncedIds;
}

interface CloudSessionEntry {
  docId: string;
  session: ExamSession;
  updatedAt?: string;
}

async function fetchUserSessionEntriesFromCloud(): Promise<CloudSessionEntry[]> {
  if (!auth.currentUser) return [];
  const path = 'sessions';
  try {
    const q = query(collection(db, 'sessions'), where('teacherId', '==', auth.currentUser.uid));
    const querySnapshot = await getDocs(q);
    const entries: CloudSessionEntry[] = [];
    querySnapshot.forEach(docSnap => {
      const raw = docSnap.data() as ExamSession & { cloudDocId?: string; updatedAt?: string };
      const { cloudDocId: _c, ...rest } = raw;
      entries.push({
        docId: docSnap.id,
        updatedAt: raw.updatedAt,
        session: {
          ...rest,
          id: raw.id || docSnap.id,
          updatedAt: raw.updatedAt,
          syncStatus: 'synced'
        }
      });
    });
    return entries;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserSessionsFromCloud(): Promise<ExamSession[]> {
  const entries = await fetchUserSessionEntriesFromCloud();
  const byLogicalId = new Map<string, CloudSessionEntry>();
  entries.forEach(entry => {
    const prev = byLogicalId.get(entry.session.id);
    if (!prev || (entry.updatedAt || '') >= (prev.updatedAt || '')) {
      byLogicalId.set(entry.session.id, entry);
    }
  });
  return Array.from(byLogicalId.values()).map(e => e.session);
}

export async function fetchSubmissionsFromCloud(
  cloudSessionDocId: string,
  fallbackLogicalSessionId?: string
): Promise<GradedRecord[]> {
  if (!auth.currentUser) return [];
  const path = `sessions/${cloudSessionDocId}/submissions`;
  try {
    const q = query(
      collection(db, 'sessions', cloudSessionDocId, 'submissions'),
      where('teacherId', '==', auth.currentUser.uid)
    );
    const querySnapshot = await getDocs(q);
    const records: GradedRecord[] = [];
    querySnapshot.forEach(docSnap => {
      const raw = docSnap.data() as GradedRecord & { logicalSessionId?: string; updatedAt?: string };
      const { logicalSessionId, ...rest } = raw;
      records.push({
        ...rest,
        id: raw.id || docSnap.id,
        sessionId: logicalSessionId || fallbackLogicalSessionId || raw.sessionId || cloudSessionDocId,
        updatedAt: raw.updatedAt,
        driveFileId: typeof raw.driveFileId === 'string' && raw.driveFileId.trim() ? raw.driveFileId.trim() : undefined,
        annotatedImgData: undefined,
        syncedToCloud: true,
        syncStatus: 'synced'
      });
    });
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllUserDataFromCloud(options?: {
  includeArchived?: boolean;
}): Promise<{
  sessions: ExamSession[];
  records: GradedRecord[];
  skippedArchivedSessionIds: string[];
}> {
  if (!auth.currentUser) {
    return { sessions: [], records: [], skippedArchivedSessionIds: [] };
  }

  const includeArchived = options?.includeArchived !== false;
  const entries = await fetchUserSessionEntriesFromCloud();

  // Deduplicate logical sessions (prefer newest updatedAt if both legacy and UID-scoped docs exist)
  const byLogicalId = new Map<string, CloudSessionEntry>();
  entries.forEach(entry => {
    const prev = byLogicalId.get(entry.session.id);
    if (!prev || (entry.updatedAt || '') >= (prev.updatedAt || '')) {
      byLogicalId.set(entry.session.id, entry);
    }
  });

  const archivedLogicalIds = new Set<string>();
  byLogicalId.forEach((entry, logicalId) => {
    if (entry.session.isArchived) {
      archivedLogicalIds.add(logicalId);
    }
  });

  // Tiered Auto-Pull: skip archived sessions' submissions on routine login to save 80-90% Firestore reads
  const entriesToFetch = includeArchived
    ? entries
    : entries.filter(entry => !archivedLogicalIds.has(entry.session.id));

  // Bounded concurrency (5) so huge multi-session accounts never flood Firestore connections
  const submissionsLists: GradedRecord[][] = [];
  const CONCURRENCY = 5;
  for (let i = 0; i < entriesToFetch.length; i += CONCURRENCY) {
    const batch = entriesToFetch.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map(entry =>
        fetchSubmissionsFromCloud(entry.docId, entry.session.id).catch(() => [] as GradedRecord[])
      )
    );
    submissionsLists.push(...batchResults);
  }

  // Also check legacy 'default_session' submissions if not already scanned
  const scannedDocIds = new Set(entries.map(e => e.docId));
  const scopedDefault = toCloudSessionDocId(auth.currentUser.uid, 'default_session');
  for (const candidate of [scopedDefault, 'default_session']) {
    if (!scannedDocIds.has(candidate)) {
      try {
        const legacyDefault = await fetchSubmissionsFromCloud(candidate, 'default_session');
        if (legacyDefault.length > 0) {
          submissionsLists.push(legacyDefault);
        }
      } catch {
        // Ignore if not accessible
      }
    }
  }

  const recordMap = new Map<string, GradedRecord>();
  submissionsLists.flat().forEach(rec => {
    if (rec.id) {
      recordMap.set(rec.id, rec);
    }
  });

  return {
    sessions: Array.from(byLogicalId.values()).map(e => e.session),
    records: Array.from(recordMap.values()),
    skippedArchivedSessionIds: includeArchived ? [] : Array.from(archivedLogicalIds)
  };
}

/**
 * Lazily loads submissions from Firestore ONLY for specific archived/historical session IDs on demand.
 */
export async function fetchSubmissionsForSessionsFromCloud(
  sessionIds: string[]
): Promise<GradedRecord[]> {
  if (!auth.currentUser || sessionIds.length === 0) return [];
  const uid = auth.currentUser.uid;
  const uniqueIds = Array.from(new Set(sessionIds.filter(Boolean)));
  const recordMap = new Map<string, GradedRecord>();

  const CONCURRENCY = 4;
  for (let i = 0; i < uniqueIds.length; i += CONCURRENCY) {
    const batch = uniqueIds.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async logicalId => {
        const scopedDocId = toCloudSessionDocId(uid, logicalId);
        const candidates = scopedDocId === logicalId ? [scopedDocId] : [scopedDocId, logicalId];
        for (const docId of candidates) {
          try {
            const recs = await fetchSubmissionsFromCloud(docId, logicalId);
            recs.forEach(r => {
              if (r?.id) recordMap.set(r.id, r);
            });
          } catch {
            // Ignore missing legacy doc path
          }
        }
      })
    );
  }

  return Array.from(recordMap.values());
}

export function isQuotaExceededError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return msg.includes('quota exceeded') || msg.includes('resource-exhausted');
}

async function deleteSessionDocAndSubs(docId: string): Promise<void> {
  if (!auth.currentUser) return;
  const subsQuery = query(
    collection(db, 'sessions', docId, 'submissions'),
    where('teacherId', '==', auth.currentUser.uid)
  );
  const subsSnap = await getDocs(subsQuery);
  await Promise.all(
    subsSnap.docs.map(d => deleteDoc(doc(db, 'sessions', docId, 'submissions', d.id)))
  );
  await deleteDoc(doc(db, 'sessions', docId));
}

export async function deleteSessionFromCloud(sessionId: string): Promise<void> {
  if (!auth.currentUser) return;
  const scopedId = toCloudSessionDocId(auth.currentUser.uid, sessionId);
  const path = `sessions/${scopedId}`;
  try {
    await deleteSessionDocAndSubs(scopedId);
    if (scopedId !== sessionId) {
      deleteSessionDocAndSubs(sessionId).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteSubmissionFromCloud(sessionId: string, recordId: string): Promise<void> {
  if (!auth.currentUser || !recordId) return;
  const targetSessId = sessionId || 'default_session';
  const scopedSessId = toCloudSessionDocId(auth.currentUser.uid, targetSessId);
  const safeRecordId = sanitizeDocId(recordId, 128);
  const path = `sessions/${scopedSessId}/submissions/${safeRecordId}`;
  try {
    await deleteDoc(doc(db, 'sessions', scopedSessId, 'submissions', safeRecordId));
    if (scopedSessId !== targetSessId) {
      deleteDoc(doc(db, 'sessions', targetSessId, 'submissions', safeRecordId)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearSubmissionsFromCloud(records: GradedRecord[]): Promise<void> {
  if (!auth.currentUser || records.length === 0) return;
  await Promise.allSettled(
    records.map(r => deleteSubmissionFromCloud(r.sessionId || 'default_session', r.id))
  );
}

