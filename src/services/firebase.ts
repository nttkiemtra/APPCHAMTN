import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  reauthenticateWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  setPersistence,
  inMemoryPersistence,
  User
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
  deleteDoc,
  onSnapshot
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { ExamSession, GradedRecord, UserProfile } from '../types';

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

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// Google Auth Provider configured with Workspace Drive scopes
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly'
];

// Minimal non-sensitive scope needed for OMR_Data_Sync folder & synced exam image upload/restore
export const DRIVE_SYNC_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const provider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach(scope => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

let cachedAccessToken: string | null = null;
let cachedAccessTokenEmail: string | null = null;
let isSigningIn = false;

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

export const googleSignIn = async (): Promise<{ user: User | null; accessToken: string | null; popupBlocked?: boolean; error?: string }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedAccessToken = credential?.accessToken || null;
    cachedAccessTokenEmail = cachedAccessToken ? (result.user.email?.toLowerCase() || null) : null;
    if (cachedAccessToken && result.user.email) {
      driveAccessToken = cachedAccessToken;
      driveAccountInfo = {
        email: result.user.email,
        displayName: result.user.displayName || undefined,
        photoURL: result.user.photoURL || undefined
      };
    }

    // Save/update user profile in Firestore
    try {
      const userDocRef = doc(db, 'users', result.user.uid);
      const isRootEmail = result.user.email?.toLowerCase() === 'nttkiemtra@gmail.com';
      await setDoc(userDocRef, {
        userId: result.user.uid,
        email: result.user.email || '',
        displayName: result.user.displayName || 'Giáo viên',
        photoURL: result.user.photoURL || '',
        role: isRootEmail ? 'admin' : 'teacher',
        updatedAt: new Date().toISOString()
      }, { merge: true });
    } catch (e) {
      console.warn('Could not sync user profile to Firestore:', e);
    }

    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    if (error?.code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return {
        user: null,
        accessToken: null,
        popupBlocked: false,
        error: `Tên miền "${host}" chưa được cấp phép trong Firebase Authentication. Quản trị viên cần vào Firebase Console → Authentication → Settings → Authorized domains và thêm "${host}".`
      };
    }
    if (error?.code === 'auth/popup-blocked' || error?.code === 'auth/popup-closed-by-user' || error?.code === 'auth/cancelled-popup-request') {
      console.warn('Google sign in popup was blocked or closed:', error.code);
      return { user: null, accessToken: null, popupBlocked: true, error: error.message };
    }
    console.warn('Google sign in failed:', error?.message || error);
    return { user: null, accessToken: null, popupBlocked: false, error: error?.message || 'Đăng nhập không thành công' };
  } finally {
    isSigningIn = false;
  }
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
    const driveApp =
      getApps().find(a => a.name === 'drive-account-selector') ||
      initializeApp(firebaseConfig, 'drive-account-selector');
    const driveAuth = getAuth(driveApp);
    await setPersistence(driveAuth, inMemoryPersistence);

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

  const primaryProvider = new GoogleAuthProvider();
  // Request only minimal drive.file scope (non-sensitive) for OMR_Data_Sync to avoid
  // triggering restricted drive.readonly consent blocks during automatic cloud sync.
  primaryProvider.addScope(DRIVE_SYNC_SCOPE);
  if (auth.currentUser.email) {
    primaryProvider.setCustomParameters({
      login_hint: auth.currentUser.email
    });
  }

  try {
    const result = await reauthenticateWithPopup(auth.currentUser, primaryProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken || null;
    if (token) {
      cachedAccessToken = token;
      cachedAccessTokenEmail =
        result.user.email?.toLowerCase() || auth.currentUser.email?.toLowerCase() || null;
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
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      throw new DriveSyncAuthError(
        'UNAUTHORIZED_DOMAIN',
        `Tên miền "${host}" chưa được thêm vào Authorized domains của Firebase Authentication.`
      );
    }
    if (code === 'auth/user-cancelled') {
      throw new DriveSyncAuthError(
        'CANCELLED',
        `Chưa hoàn tất cấp quyền Google Drive cho ${auth.currentUser?.email || 'tài khoản đang đăng nhập'} (bạn đã bấm Hủy hoặc Google từ chối cấp quyền). Vui lòng mở popup, chọn đúng Gmail đang đăng nhập và tích chọn quyền truy cập Google Drive (nếu hiện cảnh báo chưa xác minh hãy chọn "Nâng cao" → "Đi tới ứng dụng").`
      );
    }
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      throw new DriveSyncAuthError(
        'POPUP_BLOCKED',
        'Cửa sổ cấp quyền Google Drive bị đóng hoặc chặn. Vui lòng cho phép popup trình duyệt và bấm thử lại để đồng bộ ảnh.'
      );
    }
    if (code === 'auth/user-mismatch') {
      throw new DriveSyncAuthError(
        'USER_MISMATCH',
        `Vui lòng chọn đúng tài khoản Gmail đang đăng nhập (${auth.currentUser?.email || ''}) khi cấp quyền Google Drive.`
      );
    }
    throw new DriveSyncAuthError(
      'AUTH_ERROR',
      error?.message || 'Không thể cấp quyền truy cập Google Drive cho tài khoản hiện tại.'
    );
  }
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
      updatedAt: new Date().toISOString(),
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

export async function syncSubmissionToCloud(record: GradedRecord): Promise<void> {
  if (!auth.currentUser) return;
  const uid = auth.currentUser.uid;
  const logicalSessionId = clampStr(record.sessionId || 'default_session', 128);
  const cloudSessId = toCloudSessionDocId(uid, logicalSessionId);
  const submissionDocId = sanitizeDocId(record.id, 128);
  const path = `sessions/${cloudSessId}/submissions/${submissionDocId}`;
  try {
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
      updatedAt: new Date().toISOString(),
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
      gradingError: record.gradingStatus === 'error' ? clampStr(record.gradingError || 'Bài lỗi chưa chấm', 512) : ''
    };
    Object.keys(cleanRecord).forEach(k => {
      if (cleanRecord[k] === undefined) delete cleanRecord[k];
    });
    await setDoc(doc(db, 'sessions', cloudSessId, 'submissions', submissionDocId), cleanRecord, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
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
      const { cloudDocId: _c, updatedAt, ...rest } = raw;
      entries.push({
        docId: docSnap.id,
        updatedAt,
        session: {
          ...rest,
          id: raw.id || docSnap.id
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
      const { logicalSessionId, updatedAt: _u, ...rest } = raw;
      records.push({
        ...rest,
        id: raw.id || docSnap.id,
        sessionId: logicalSessionId || fallbackLogicalSessionId || raw.sessionId || cloudSessionDocId,
        driveFileId: typeof raw.driveFileId === 'string' && raw.driveFileId.trim() ? raw.driveFileId.trim() : undefined,
        annotatedImgData: undefined,
        syncedToCloud: true
      });
    });
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllUserDataFromCloud(): Promise<{
  sessions: ExamSession[];
  records: GradedRecord[];
}> {
  if (!auth.currentUser) {
    return { sessions: [], records: [] };
  }

  const entries = await fetchUserSessionEntriesFromCloud();

  // Deduplicate logical sessions (prefer newest updatedAt if both legacy and UID-scoped docs exist)
  const byLogicalId = new Map<string, CloudSessionEntry>();
  entries.forEach(entry => {
    const prev = byLogicalId.get(entry.session.id);
    if (!prev || (entry.updatedAt || '') >= (prev.updatedAt || '')) {
      byLogicalId.set(entry.session.id, entry);
    }
  });

  // Fetch submissions from EVERY matching session docId (both UID-scoped and any legacy docs)
  const submissionsLists = await Promise.all(
    entries.map(entry =>
      fetchSubmissionsFromCloud(entry.docId, entry.session.id).catch(() => [] as GradedRecord[])
    )
  );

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
    records: Array.from(recordMap.values())
  };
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

