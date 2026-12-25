/**
 * High-Capacity IndexedDB Workspace Storage for OMR Sessions, Graded Records & Sync Queue
 * Eliminates the browser 5MB localStorage ceiling and main-thread JSON.stringify freezes,
 * enabling smooth persistence for 10,000–50,000+ graded exam records per teacher account.
 * Strictly isolated per signed-in Gmail namespace with automatic fallback if IDB is unavailable.
 */

import { ExamSession, GradedRecord } from '../types';
import { SyncQueueItem } from './drive';

const WORKSPACE_DB_NAME = 'omr_workspace_db_v1';
const WORKSPACE_DB_VERSION = 1;
const RECORDS_STORE = 'records';
const SESSIONS_STORE = 'sessions';
const META_STORE = 'meta';
const KEY_SEP = '::';

interface StoredRecordRow {
  scopedKey: string;
  namespace: string;
  id: string;
  sessionId: string;
  data: GradedRecord;
}

interface StoredSessionRow {
  scopedKey: string;
  namespace: string;
  id: string;
  data: ExamSession;
}

interface StoredMetaRow {
  scopedKey: string;
  namespace: string;
  key: string;
  value: unknown;
}

let workspaceDbPromise: Promise<IDBDatabase> | null = null;
let idbUnavailable = false;

// In-memory differential tracking per namespace so each React state commit writes ONLY changed/deleted rows
const persistedRecordRefByNs = new Map<string, Map<string, GradedRecord>>();
const persistedSessionRefByNs = new Map<string, Map<string, ExamSession>>();

function normalizeNs(accountKey: string): string {
  const cleaned = (accountKey || '').trim().toLowerCase();
  if (!cleaned) return 'guest';
  return cleaned.replace(/[^a-z0-9._@-]/g, '_');
}

function toScopedKey(ns: string, id: string): string {
  return `${ns}${KEY_SEP}${id}`;
}

function stripImgForPersistence(rec: GradedRecord): GradedRecord {
  if (!rec.annotatedImgData) return rec;
  const { annotatedImgData: _img, ...rest } = rec;
  return rest as GradedRecord;
}

function getWorkspaceDb(): Promise<IDBDatabase> {
  if (idbUnavailable) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (workspaceDbPromise) return workspaceDbPromise;

  workspaceDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      idbUnavailable = true;
      return reject(new Error('IndexedDB not supported'));
    }

    try {
      const request = window.indexedDB.open(WORKSPACE_DB_NAME, WORKSPACE_DB_VERSION);

      request.onupgradeneeded = event => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(RECORDS_STORE)) {
          const recStore = db.createObjectStore(RECORDS_STORE, { keyPath: 'scopedKey' });
          recStore.createIndex('by_namespace', 'namespace', { unique: false });
          recStore.createIndex('by_ns_session', ['namespace', 'sessionId'], { unique: false });
        }
        if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
          const sessStore = db.createObjectStore(SESSIONS_STORE, { keyPath: 'scopedKey' });
          sessStore.createIndex('by_namespace', 'namespace', { unique: false });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          const metaStore = db.createObjectStore(META_STORE, { keyPath: 'scopedKey' });
          metaStore.createIndex('by_namespace', 'namespace', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        console.warn('Workspace IndexedDB open failed, falling back to localStorage:', request.error);
        idbUnavailable = true;
        reject(request.error);
      };
    } catch (err) {
      console.warn('Workspace IndexedDB init exception:', err);
      idbUnavailable = true;
      reject(err);
    }
  }).catch(err => {
    workspaceDbPromise = null;
    throw err;
  });

  return workspaceDbPromise;
}

export function isWorkspaceIdbAvailable(): boolean {
  return !idbUnavailable && typeof window !== 'undefined' && Boolean(window.indexedDB);
}

/**
 * Loads all persisted sessions, records, and sync queue items for a specific Gmail account from IndexedDB.
 * Returns null if IndexedDB is unavailable.
 */
export async function loadAccountWorkspaceFromIdb(accountKey: string): Promise<{
  sessions: ExamSession[];
  records: GradedRecord[];
  syncQueue: SyncQueueItem[] | null;
  hasIdbData: boolean;
} | null> {
  const ns = normalizeNs(accountKey);
  if (ns === 'guest') return null;

  try {
    const db = await getWorkspaceDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([SESSIONS_STORE, RECORDS_STORE, META_STORE], 'readonly');
      const sessReq = tx.objectStore(SESSIONS_STORE).index('by_namespace').getAll(IDBKeyRange.only(ns));
      const recReq = tx.objectStore(RECORDS_STORE).index('by_namespace').getAll(IDBKeyRange.only(ns));
      const queueReq = tx.objectStore(META_STORE).get(toScopedKey(ns, 'sync_queue_v1'));

      let sessions: ExamSession[] = [];
      let records: GradedRecord[] = [];
      let syncQueue: SyncQueueItem[] | null = null;

      sessReq.onsuccess = () => {
        const rows = Array.isArray(sessReq.result) ? (sessReq.result as StoredSessionRow[]) : [];
        sessions = rows.map(r => r.data).filter(Boolean);
      };
      recReq.onsuccess = () => {
        const rows = Array.isArray(recReq.result) ? (recReq.result as StoredRecordRow[]) : [];
        records = rows.map(r => r.data).filter(Boolean);
      };
      queueReq.onsuccess = () => {
        const row = queueReq.result as StoredMetaRow | undefined;
        if (row && Array.isArray(row.value)) {
          syncQueue = row.value as SyncQueueItem[];
        }
      };

      tx.oncomplete = () => {
        const recMap = new Map<string, GradedRecord>();
        records.forEach(r => {
          if (r?.id) recMap.set(r.id, r);
        });
        persistedRecordRefByNs.set(ns, recMap);

        const sessMap = new Map<string, ExamSession>();
        sessions.forEach(s => {
          if (s?.id) sessMap.set(s.id, s);
        });
        persistedSessionRefByNs.set(ns, sessMap);

        resolve({
          sessions,
          records,
          syncQueue,
          hasIdbData: sessions.length > 0 || records.length > 0 || syncQueue !== null
        });
      };
      tx.onerror = () => reject(tx.error || new Error('IndexedDB read transaction failed'));
    });
  } catch (err) {
    console.warn('Could not load workspace from IndexedDB:', err);
    return null;
  }
}

/**
 * Incrementally persists ONLY added, modified, or deleted GradedRecords into IndexedDB
 * (O(changed) instead of O(total)), preventing main-thread jank even with 20,000+ records.
 */
export async function syncRecordsDiffToIdb(
  accountKey: string,
  records: GradedRecord[],
  forceFullWrite: boolean = false
): Promise<boolean> {
  const ns = normalizeNs(accountKey);
  if (ns === 'guest') return false;

  try {
    const db = await getWorkspaceDb();
    const prevMap = forceFullWrite
      ? new Map<string, GradedRecord>()
      : persistedRecordRefByNs.get(ns) || new Map<string, GradedRecord>();

    const nextMap = new Map<string, GradedRecord>();
    const toPut: StoredRecordRow[] = [];

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      if (!rec?.id) continue;
      const clean = stripImgForPersistence(rec);
      nextMap.set(rec.id, rec);

      const prev = prevMap.get(rec.id);
      if (forceFullWrite || !prev || prev !== rec) {
        toPut.push({
          scopedKey: toScopedKey(ns, rec.id),
          namespace: ns,
          id: rec.id,
          sessionId: rec.sessionId || 'default_session',
          data: clean
        });
      }
    }

    const toDeleteKeys: string[] = [];
    if (!forceFullWrite) {
      prevMap.forEach((_val, id) => {
        if (!nextMap.has(id)) {
          toDeleteKeys.push(toScopedKey(ns, id));
        }
      });
    }

    if (toPut.length === 0 && toDeleteKeys.length === 0) {
      return true;
    }

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RECORDS_STORE, 'readwrite');
      const store = tx.objectStore(RECORDS_STORE);
      for (const row of toPut) {
        store.put(row);
      }
      for (const key of toDeleteKeys) {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB records write failed'));
    });

    persistedRecordRefByNs.set(ns, nextMap);
    return true;
  } catch (err) {
    console.warn('IndexedDB records diff write warning:', err);
    return false;
  }
}

/**
 * Incrementally persists ONLY added, modified, or deleted ExamSessions into IndexedDB.
 */
export async function syncSessionsDiffToIdb(
  accountKey: string,
  sessions: ExamSession[],
  forceFullWrite: boolean = false
): Promise<boolean> {
  const ns = normalizeNs(accountKey);
  if (ns === 'guest') return false;

  try {
    const db = await getWorkspaceDb();
    const prevMap = forceFullWrite
      ? new Map<string, ExamSession>()
      : persistedSessionRefByNs.get(ns) || new Map<string, ExamSession>();

    const nextMap = new Map<string, ExamSession>();
    const toPut: StoredSessionRow[] = [];

    for (let i = 0; i < sessions.length; i++) {
      const sess = sessions[i];
      if (!sess?.id) continue;
      nextMap.set(sess.id, sess);
      const prev = prevMap.get(sess.id);
      if (forceFullWrite || !prev || prev !== sess) {
        toPut.push({
          scopedKey: toScopedKey(ns, sess.id),
          namespace: ns,
          id: sess.id,
          data: sess
        });
      }
    }

    const toDeleteKeys: string[] = [];
    if (!forceFullWrite) {
      prevMap.forEach((_val, id) => {
        if (!nextMap.has(id)) {
          toDeleteKeys.push(toScopedKey(ns, id));
        }
      });
    }

    if (toPut.length === 0 && toDeleteKeys.length === 0) {
      return true;
    }

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSIONS_STORE, 'readwrite');
      const store = tx.objectStore(SESSIONS_STORE);
      for (const row of toPut) {
        store.put(row);
      }
      for (const key of toDeleteKeys) {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB sessions write failed'));
    });

    persistedSessionRefByNs.set(ns, nextMap);
    return true;
  } catch (err) {
    console.warn('IndexedDB sessions diff write warning:', err);
    return false;
  }
}

/**
 * Persists the Auto-Sync queue in IndexedDB without any 2,000-item localStorage ceiling.
 */
export async function saveSyncQueueToIdb(accountKey: string, items: SyncQueueItem[]): Promise<boolean> {
  const ns = normalizeNs(accountKey);
  if (ns === 'guest') return false;

  try {
    const db = await getWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(META_STORE, 'readwrite');
      const store = tx.objectStore(META_STORE);
      const key = toScopedKey(ns, 'sync_queue_v1');
      if (items.length === 0) {
        store.delete(key);
      } else {
        const row: StoredMetaRow = {
          scopedKey: key,
          namespace: ns,
          key: 'sync_queue_v1',
          value: items
        };
        store.put(row);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB sync queue write failed'));
    });
    return true;
  } catch (err) {
    console.warn('IndexedDB sync queue write warning:', err);
    return false;
  }
}

/**
 * Resets in-memory diff cache for an account (used on full clear/reset).
 */
export function clearWorkspaceDiffCache(accountKey?: string): void {
  if (!accountKey) {
    persistedRecordRefByNs.clear();
    persistedSessionRefByNs.clear();
    return;
  }
  const ns = normalizeNs(accountKey);
  persistedRecordRefByNs.delete(ns);
  persistedSessionRefByNs.delete(ns);
}
