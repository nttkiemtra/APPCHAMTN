import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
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

// Google Auth Provider configured with Workspace Drive scope
const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/drive.file');
provider.setCustomParameters({ prompt: 'select_account' });

let cachedAccessToken: string | null = null;
let isSigningIn = false;

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn("Client offline mode.");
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
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignIn = async (): Promise<{ user: User | null; accessToken: string | null; popupBlocked?: boolean; error?: string }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to get access token from Firebase Auth');
    }
    cachedAccessToken = credential.accessToken;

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

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const logout = async () => {
  await signOut(auth);
  cachedAccessToken = null;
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
      ...(record.sheetFingerprint ? { sheetFingerprint: clampStr(record.sheetFingerprint, 256) } : {}),
      ...(cleanAiFeedback !== undefined ? { aiFeedback: cleanAiFeedback } : {})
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

