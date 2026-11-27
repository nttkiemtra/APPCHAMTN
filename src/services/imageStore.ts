/**
 * High-performance IndexedDB Image Storage for OMR Exam Scans
 * Prevents localStorage 5MB quota overflow and main-thread serialization freezes.
 * Automatically falls back to an in-memory cache if IndexedDB is unavailable.
 */

const DB_NAME = 'omr_image_store_v1';
const STORE_NAME = 'sheet_images';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;
const memoryFallback = new Map<string, string>();

function getDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB not supported in this environment'));
    }

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        console.warn('IndexedDB failed to open, falling back to memory store:', request.error);
        reject(request.error);
      };
    } catch (err) {
      console.warn('IndexedDB initialization exception, using fallback:', err);
      reject(err);
    }
  }).catch((err) => {
    // Return null-like state or reject
    dbPromise = null;
    throw err;
  });

  return dbPromise;
}

/**
 * Save an annotated sheet image dataUrl to IndexedDB
 */
export async function saveProofImage(recordId: string, dataUrl: string): Promise<void> {
  if (!recordId || !dataUrl) return;

  // Cache in memory for instant synchronous lookup
  memoryFallback.set(recordId, dataUrl);

  try {
    const db = await getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(dataUrl, recordId);
      req.onsuccess = () => resolve();
      req.onerror = () => {
        console.warn('Failed to put image into IndexedDB:', req.error);
        resolve(); // Don't throw, memory fallback has it
      };
    });
  } catch {
    // Memory fallback already has it
  }
}

/**
 * Retrieve an annotated sheet image by record ID
 */
export async function getProofImage(recordId: string): Promise<string | null> {
  if (!recordId) return null;

  // Check memory cache first
  if (memoryFallback.has(recordId)) {
    return memoryFallback.get(recordId) || null;
  }

  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(recordId);
      req.onsuccess = () => {
        const result = req.result as string | undefined;
        if (result) {
          memoryFallback.set(recordId, result);
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        resolve(null);
      };
    });
  } catch {
    return memoryFallback.get(recordId) || null;
  }
}

/**
 * Delete an image from storage
 */
export async function deleteProofImage(recordId: string): Promise<void> {
  if (!recordId) return;
  memoryFallback.delete(recordId);

  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(recordId);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

/**
 * Delete multiple images from storage
 */
export async function deleteProofImages(recordIds: string[]): Promise<void> {
  if (!recordIds || recordIds.length === 0) return;
  for (const id of recordIds) {
    memoryFallback.delete(id);
  }

  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const id of recordIds) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

/**
 * Clear all images from storage
 */
export async function clearAllProofImages(): Promise<void> {
  memoryFallback.clear();
  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}
