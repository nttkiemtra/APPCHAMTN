import {
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
  type Unsubscribe
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export const DEVICE_ID_STORAGE_KEY = 'omr_device_id';
export const SESSION_LOCK_TTL_MS = 120_000; // 2 minutes
export const SESSION_HEARTBEAT_INTERVAL_MS = 45_000; // 45 seconds

export interface SessionConflictInfo {
  activeDeviceId: string;
  activeDeviceLabel: string;
  activeSessionUpdatedAtMs: number | null;
  sessionVersion: number;
}

export interface AcquireSessionResult {
  status: 'acquired' | 'conflict';
  sessionVersion?: number;
  conflict?: SessionConflictInfo;
}

let inMemoryFallbackDeviceId: string | null = null;
let activeHeartbeatUid: string | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let visibilityListener: (() => void) | null = null;
let lastHeartbeatAtMs = 0;
let activeHeartbeatCallback: ((tsMs: number) => void) | null = null;

export function getLastHeartbeatAtMs(): number | null {
  return lastHeartbeatAtMs > 0 ? lastHeartbeatAtMs : null;
}

function generateFallbackUuid(): string {
  const rnd = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).substring(1);
  return `${rnd()}${rnd()}-${rnd()}-4${rnd().slice(1)}-${rnd()}-${rnd()}${rnd()}${rnd()}`;
}

export function getOrCreateDeviceId(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing && existing.trim().length >= 8) {
        return existing.trim().slice(0, 128);
      }
      const generated =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : generateFallbackUuid();
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
      return generated;
    }
  } catch {
    // Fallback to memory if storage is blocked
  }

  if (!inMemoryFallbackDeviceId) {
    inMemoryFallbackDeviceId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : generateFallbackUuid();
  }
  return inMemoryFallbackDeviceId;
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Trình duyệt web';
  const ua = navigator.userAgent || '';

  let browser = 'Trình duyệt';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Cốc Cốc|coc_coc_browser/i.test(ua)) browser = 'Cốc Cốc';
  else if (/Chrome\/|CriOS\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\/|FxiOS\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let os = 'Thiết bị';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} – ${os}`.slice(0, 64);
}

function toTimestampMillis(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof value === 'object') {
    const obj = value as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000;
    }
  }
  return null;
}

function buildInitialUserDocPayload(uid: string, deviceId: string, deviceLabel: string) {
  const nowIso = new Date().toISOString();
  const currentUser = auth.currentUser;
  const isRootEmail = currentUser?.email?.toLowerCase() === 'nttkiemtra@gmail.com';
  return {
    userId: uid,
    email: currentUser?.email || '',
    displayName: (currentUser?.displayName || 'Giáo viên').slice(0, 128),
    photoURL: (currentUser?.photoURL || '').slice(0, 1024),
    role: isRootEmail ? 'admin' : 'teacher',
    createdAt: nowIso,
    updatedAt: nowIso,
    activeDeviceId: deviceId,
    activeDeviceLabel: deviceLabel,
    activeSessionUpdatedAt: serverTimestamp(),
    sessionVersion: 1
  };
}

/**
 * Atomically checks and acquires the single-device session lock for `/users/{uid}`.
 * Acquires if `activeDeviceId` is empty, matches this device, or heartbeat expired (> 2 min).
 * Otherwise returns `{ status: 'conflict', conflict }` without overwriting the other device.
 */
export async function checkAndAcquireSession(uid: string): Promise<AcquireSessionResult> {
  const path = `users/${uid}`;
  const deviceId = getOrCreateDeviceId();
  const deviceLabel = getDeviceLabel();

  try {
    const userRef = doc(db, 'users', uid);
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      const nowIso = new Date().toISOString();

      if (!snap.exists()) {
        tx.set(userRef, buildInitialUserDocPayload(uid, deviceId, deviceLabel));
        return { status: 'acquired' as const, sessionVersion: 1 };
      }

      const data = snap.data() || {};
      const existingDeviceId =
        typeof data.activeDeviceId === 'string' ? data.activeDeviceId.trim() : '';
      const existingLabel =
        typeof data.activeDeviceLabel === 'string' && data.activeDeviceLabel.trim()
          ? data.activeDeviceLabel.trim()
          : 'Thiết bị khác';
      const existingUpdatedMs = toTimestampMillis(data.activeSessionUpdatedAt);
      const prevVersion =
        typeof data.sessionVersion === 'number' && Number.isFinite(data.sessionVersion)
          ? Math.max(0, Math.floor(data.sessionVersion))
          : 0;

      const isExpired =
        existingUpdatedMs === null || Date.now() - existingUpdatedMs > SESSION_LOCK_TTL_MS;
      const canAcquire =
        !existingDeviceId || existingDeviceId === deviceId || isExpired;

      if (!canAcquire) {
        return {
          status: 'conflict' as const,
          conflict: {
            activeDeviceId: existingDeviceId,
            activeDeviceLabel: existingLabel,
            activeSessionUpdatedAtMs: existingUpdatedMs,
            sessionVersion: prevVersion
          }
        };
      }

      const nextVersion =
        existingDeviceId === deviceId ? Math.max(1, prevVersion) : prevVersion + 1;

      tx.update(userRef, {
        activeDeviceId: deviceId,
        activeDeviceLabel: deviceLabel,
        activeSessionUpdatedAt: serverTimestamp(),
        sessionVersion: nextVersion,
        updatedAt: nowIso
      });

      return { status: 'acquired' as const, sessionVersion: nextVersion };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Forces session takeover onto this device via an atomic Firestore transaction,
 * incrementing `sessionVersion` so the previously active device detects revocation immediately.
 */
export async function forceTakeoverSession(uid: string): Promise<number> {
  const path = `users/${uid}`;
  const deviceId = getOrCreateDeviceId();
  const deviceLabel = getDeviceLabel();

  try {
    const userRef = doc(db, 'users', uid);
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      const nowIso = new Date().toISOString();

      if (!snap.exists()) {
        tx.set(userRef, buildInitialUserDocPayload(uid, deviceId, deviceLabel));
        return 1;
      }

      const data = snap.data() || {};
      const prevVersion =
        typeof data.sessionVersion === 'number' && Number.isFinite(data.sessionVersion)
          ? Math.max(0, Math.floor(data.sessionVersion))
          : 0;
      const nextVersion = prevVersion + 1;

      tx.update(userRef, {
        activeDeviceId: deviceId,
        activeDeviceLabel: deviceLabel,
        activeSessionUpdatedAt: serverTimestamp(),
        sessionVersion: nextVersion,
        updatedAt: nowIso
      });

      return nextVersion;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function sendHeartbeatBeat(uid: string): Promise<void> {
  if (activeHeartbeatUid !== uid) return;
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const nowMs = Date.now();
  lastHeartbeatAtMs = nowMs;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeSessionUpdatedAt: serverTimestamp(),
      updatedAt: new Date(nowMs).toISOString()
    });
    activeHeartbeatCallback?.(nowMs);
  } catch (err) {
    console.warn('Session heartbeat update skipped:', err);
  }
}

export function stopHeartbeat(): void {
  activeHeartbeatUid = null;
  activeHeartbeatCallback = null;
  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (visibilityListener && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', visibilityListener);
    visibilityListener = null;
  }
}

/**
 * Starts the 45-second foreground heartbeat while this device owns the session lock.
 * Only sends updates when `document.visibilityState === 'visible'`.
 */
export function startHeartbeat(
  uid: string,
  onHeartbeatTick?: (timestampMs: number) => void
): () => void {
  stopHeartbeat();
  activeHeartbeatUid = uid;
  activeHeartbeatCallback = onHeartbeatTick || null;
  lastHeartbeatAtMs = Date.now();
  onHeartbeatTick?.(lastHeartbeatAtMs);

  heartbeatTimer = setInterval(() => {
    void sendHeartbeatBeat(uid);
  }, SESSION_HEARTBEAT_INTERVAL_MS);

  if (typeof document !== 'undefined') {
    visibilityListener = () => {
      if (
        document.visibilityState === 'visible' &&
        activeHeartbeatUid === uid &&
        Date.now() - lastHeartbeatAtMs >= 15_000
      ) {
        void sendHeartbeatBeat(uid);
      }
    };
    document.addEventListener('visibilitychange', visibilityListener);
  }

  return () => {
    if (activeHeartbeatUid === uid) {
      stopHeartbeat();
    }
  };
}

/**
 * Listens in real time to `/users/{uid}` and invokes `onRevoked` immediately if another
 * device takes over `activeDeviceId`.
 */
export function subscribeSessionConflict(
  uid: string,
  onRevoked: (info: SessionConflictInfo) => void
): Unsubscribe {
  const localDeviceId = getOrCreateDeviceId();
  const userRef = doc(db, 'users', uid);

  return onSnapshot(
    userRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() || {};
      const remoteDeviceId =
        typeof data.activeDeviceId === 'string' ? data.activeDeviceId.trim() : '';

      if (remoteDeviceId && remoteDeviceId !== localDeviceId) {
        stopHeartbeat();
        onRevoked({
          activeDeviceId: remoteDeviceId,
          activeDeviceLabel:
            typeof data.activeDeviceLabel === 'string' && data.activeDeviceLabel.trim()
              ? data.activeDeviceLabel.trim()
              : 'Thiết bị khác',
          activeSessionUpdatedAtMs: toTimestampMillis(data.activeSessionUpdatedAt),
          sessionVersion:
            typeof data.sessionVersion === 'number' && Number.isFinite(data.sessionVersion)
              ? Math.max(0, Math.floor(data.sessionVersion))
              : 0
        });
      }
    },
    (err) => {
      console.warn('Session conflict listener note:', err?.message || err);
    }
  );
}

/**
 * Releases the single-device session lock ONLY if Firestore's current `activeDeviceId`
 * still belongs to this device. Called during voluntary sign-out after flushing sync.
 */
export async function releaseSession(uid: string): Promise<void> {
  stopHeartbeat();
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) return;
  const localDeviceId = getOrCreateDeviceId();

  try {
    const userRef = doc(db, 'users', uid);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) return;
      const data = snap.data() || {};
      if (data.activeDeviceId === localDeviceId) {
        tx.update(userRef, {
          activeDeviceId: '',
          activeDeviceLabel: '',
          updatedAt: new Date().toISOString()
        });
      }
    });
  } catch (err) {
    console.warn('Could not release session lock cleanly:', err);
  }
}
