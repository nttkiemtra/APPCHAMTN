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
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        if (onAuthFailure) onAuthFailure();
      }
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

export const createLocalTeacherProfile = (): UserProfile => {
  return {
    userId: 'teacher_ntt',
    email: 'nttkiemtra@gmail.com',
    displayName: 'Trần Hữu Châu (Quản Trị)',
    photoURL: '',
    role: 'admin',
    twoFactorEnabled: false
  };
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

// Cloud Firestore sync utilities
export async function syncSessionToCloud(session: ExamSession): Promise<void> {
  if (!auth.currentUser) return;
  const path = `sessions/${session.id}`;
  try {
    const cleanSession: Record<string, any> = {
      ...session,
      name: clampStr(session.name || 'Đợt chấm', 256),
      className: clampStr(session.className || '', 64),
      subject: clampStr(session.subject || '', 128),
      templateId: clampStr(session.templateId || '', 128),
      defaultCode: clampStr(session.defaultCode || '101', 32),
      academicYear: clampStr(session.academicYear || '2026 - 2027', 32),
      semester: clampStr(session.semester || 'HK1', 16),
      isArchived: Boolean(session.isArchived),
      teacherId: auth.currentUser.uid,
      updatedAt: new Date().toISOString()
    };
    Object.keys(cleanSession).forEach(k => {
      if (cleanSession[k] === undefined) delete cleanSession[k];
    });
    await setDoc(doc(db, 'sessions', session.id), cleanSession, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncSubmissionToCloud(record: GradedRecord): Promise<void> {
  if (!auth.currentUser) return;
  const sessionId = record.sessionId || 'default_session';
  const path = `sessions/${sessionId}/submissions/${record.id}`;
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

    // Do not store truncated base64 fragments in Firestore (would exceed 1MB or render broken images)
    const cleanRecord: Record<string, any> = {
      ...record,
      sessionId,
      teacherId: auth.currentUser.uid,
      studentName: clampStr(record.studentName || 'Học sinh', 128),
      studentId: clampStr(record.studentId || '', 64),
      className: clampStr(record.className || '', 64),
      examCode: clampStr(record.examCode || '101', 32),
      annotatedImgData: '',
      ...(cleanAiFeedback !== undefined ? { aiFeedback: cleanAiFeedback } : {})
    };
    Object.keys(cleanRecord).forEach(k => {
      if (cleanRecord[k] === undefined) delete cleanRecord[k];
    });
    await setDoc(doc(db, 'sessions', sessionId, 'submissions', record.id), cleanRecord, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserSessionsFromCloud(): Promise<ExamSession[]> {
  if (!auth.currentUser) return [];
  const path = 'sessions';
  try {
    const q = query(collection(db, 'sessions'), where('teacherId', '==', auth.currentUser.uid));
    const querySnapshot = await getDocs(q);
    const sessions: ExamSession[] = [];
    querySnapshot.forEach(docSnap => {
      sessions.push(docSnap.data() as ExamSession);
    });
    return sessions;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSubmissionsFromCloud(sessionId: string): Promise<GradedRecord[]> {
  if (!auth.currentUser) return [];
  const path = `sessions/${sessionId}/submissions`;
  try {
    const q = query(
      collection(db, 'sessions', sessionId, 'submissions'),
      where('teacherId', '==', auth.currentUser.uid)
    );
    const querySnapshot = await getDocs(q);
    const records: GradedRecord[] = [];
    querySnapshot.forEach(docSnap => {
      records.push(docSnap.data() as GradedRecord);
    });
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteSessionFromCloud(sessionId: string): Promise<void> {
  if (!auth.currentUser) return;
  const path = `sessions/${sessionId}`;
  try {
    const subsQuery = query(
      collection(db, 'sessions', sessionId, 'submissions'),
      where('teacherId', '==', auth.currentUser.uid)
    );
    const subsSnap = await getDocs(subsQuery);
    await Promise.all(
      subsSnap.docs.map(d => deleteDoc(doc(db, 'sessions', sessionId, 'submissions', d.id)))
    );
    await deleteDoc(doc(db, 'sessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteSubmissionFromCloud(sessionId: string, recordId: string): Promise<void> {
  if (!auth.currentUser || !recordId) return;
  const targetSessId = sessionId || 'default_session';
  const path = `sessions/${targetSessId}/submissions/${recordId}`;
  try {
    await deleteDoc(doc(db, 'sessions', targetSessId, 'submissions', recordId));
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

