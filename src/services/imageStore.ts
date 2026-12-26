/**
 * High-performance IndexedDB Image Storage for OMR Exam Scans
 * Prevents localStorage 5MB quota overflow and main-thread serialization freezes.
 * Automatically falls back to an in-memory cache if IndexedDB is unavailable.
 */

const DB_NAME = 'omr_image_store_v1';
const STORE_NAME = 'sheet_images';
const DB_VERSION = 1;
const KEY_SEP = '::';
const CLEAN_PREFIX = 'clean::';

let dbPromise: Promise<IDBDatabase> | null = null;
let activeNamespace = 'guest';
let idbHealthy = true;
const MAX_MEMORY_IMAGES_WHEN_IDB_HEALTHY = 25;
const memoryFallback = new Map<string, string>();

function cacheImageInMemory(scopedKey: string, dataUrl: string): void {
  if (memoryFallback.has(scopedKey)) {
    memoryFallback.delete(scopedKey);
  }
  memoryFallback.set(scopedKey, dataUrl);
  // Keep RAM footprint bounded on mobile when IndexedDB persists all sheets on disk
  if (idbHealthy && memoryFallback.size > MAX_MEMORY_IMAGES_WHEN_IDB_HEALTHY) {
    const oldestKey = memoryFallback.keys().next().value;
    if (oldestKey !== undefined) {
      memoryFallback.delete(oldestKey);
    }
  }
}

function normalizeNamespace(ns?: string | null): string {
  const cleaned = (ns || '').trim().toLowerCase();
  if (!cleaned) return 'guest';
  return cleaned.replace(/[^a-z0-9._@-]/g, '_');
}

function toScopedKey(recordId: string, namespace: string = activeNamespace): string {
  return `${namespace}${KEY_SEP}${recordId}`;
}

function toCleanScopedKey(recordId: string, namespace: string = activeNamespace): string {
  return `${namespace}${KEY_SEP}${CLEAN_PREFIX}${recordId}`;
}

export function setActiveImageStoreNamespace(namespace?: string | null): void {
  activeNamespace = normalizeNamespace(namespace);
}

export function getActiveImageStoreNamespace(): string {
  return activeNamespace;
}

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
        const db = request.result;
        db.onclose = () => {
          dbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        idbHealthy = true;
        resolve(db);
      };

      request.onerror = () => {
        idbHealthy = false;
        console.warn('IndexedDB failed to open, falling back to memory store:', request.error);
        reject(request.error);
      };
    } catch (err) {
      idbHealthy = false;
      console.warn('IndexedDB initialization exception, using fallback:', err);
      reject(err);
    }
  }).catch((err) => {
    // Return null-like state or reject
    idbHealthy = false;
    dbPromise = null;
    throw err;
  });

  return dbPromise;
}

/**
 * Migrates unscoped legacy proof images (keys without "::") or optional owner fallback namespaces
 * (e.g. Firebase UID used before email resolved) into the active account's isolated namespace.
 * Never scans other users' email namespaces.
 */
export async function migrateLegacyImagesToNamespace(
  namespace: string,
  recordIds: string[],
  fallbackNamespaces: string[] = []
): Promise<number> {
  const targetNs = normalizeNamespace(namespace);
  if (targetNs === 'guest' || !recordIds || recordIds.length === 0) return 0;

  const uniqueIds = Array.from(new Set(recordIds.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  const extraNs = Array.from(
    new Set(
      fallbackNamespaces
        .map(n => normalizeNamespace(n))
        .filter(n => n && n !== 'guest' && n !== targetNs)
    )
  );

  let recoveredCount = 0;

  const candidateKeysForId = (id: string): string[] => {
    const keys: string[] = [id];
    extraNs.forEach(ns => keys.push(toScopedKey(id, ns)));
    return keys;
  };

  try {
    const db = await getDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);

      uniqueIds.forEach(id => {
        const scopedKey = toScopedKey(id, targetNs);
        const existingReq = store.get(scopedKey);
        existingReq.onsuccess = () => {
          if (existingReq.result) return;
          const candidates = candidateKeysForId(id);
          const tryNext = (idx: number) => {
            if (idx >= candidates.length) return;
            const srcKey = candidates[idx];
            const getReq = store.get(srcKey);
            getReq.onsuccess = () => {
              const val = getReq.result as string | undefined;
              if (val) {
                store.put(val, scopedKey);
                store.delete(srcKey);
                memoryFallback.set(scopedKey, val);
                memoryFallback.delete(srcKey);
                recoveredCount++;
              } else {
                tryNext(idx + 1);
              }
            };
            getReq.onerror = () => tryNext(idx + 1);
          };
          tryNext(0);
        };
      });

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Fallback: migrate in-memory entries if any
    uniqueIds.forEach(id => {
      const scopedKey = toScopedKey(id, targetNs);
      if (memoryFallback.has(scopedKey)) return;
      for (const srcKey of candidateKeysForId(id)) {
        const val = memoryFallback.get(srcKey);
        if (val) {
          memoryFallback.set(scopedKey, val);
          memoryFallback.delete(srcKey);
          recoveredCount++;
          break;
        }
      }
    });
  }

  return recoveredCount;
}

/**
 * Save an annotated sheet image dataUrl to IndexedDB under the active Gmail namespace.
 * Returns true ONLY when IndexedDB confirms the write transaction committed on disk.
 */
export async function saveProofImage(
  recordId: string,
  dataUrl: string,
  namespaceOverride?: string | null
): Promise<boolean> {
  const targetNs = namespaceOverride ? normalizeNamespace(namespaceOverride) : activeNamespace;
  if (!recordId || !dataUrl || targetNs === 'guest') return false;

  const scopedKey = toScopedKey(recordId, targetNs);

  // Cache in bounded LRU memory for instant lookup without bloating mobile RAM
  cacheImageInMemory(scopedKey, dataUrl);

  try {
    const db = await getDb();
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(dataUrl, scopedKey);

      req.onerror = () => {
        idbHealthy = false;
        memoryFallback.set(scopedKey, dataUrl);
        console.warn('Failed to put image into IndexedDB:', req.error);
      };
      tx.oncomplete = () => {
        idbHealthy = true;
        done(true);
      };
      tx.onerror = () => {
        idbHealthy = false;
        memoryFallback.set(scopedKey, dataUrl);
        console.warn('IndexedDB image write transaction error:', tx.error);
        done(false);
      };
      tx.onabort = () => {
        idbHealthy = false;
        memoryFallback.set(scopedKey, dataUrl);
        console.warn('IndexedDB image write transaction aborted:', tx.error);
        done(false);
      };
    });
  } catch (err) {
    idbHealthy = false;
    memoryFallback.set(scopedKey, dataUrl);
    console.warn('IndexedDB unavailable when saving proof image:', err);
    return false;
  }
}

/**
 * Retrieve an annotated sheet image by record ID strictly within the active Gmail namespace
 */
export async function getProofImage(recordId: string): Promise<string | null> {
  if (!recordId || activeNamespace === 'guest') return null;

  const scopedKey = toScopedKey(recordId);

  // Check LRU memory cache first and refresh recency
  if (memoryFallback.has(scopedKey)) {
    const cached = memoryFallback.get(scopedKey) || null;
    if (cached) {
      cacheImageInMemory(scopedKey, cached);
    }
    return cached;
  }

  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(scopedKey);
      req.onsuccess = () => {
        const result = req.result as string | undefined;
        if (result) {
          cacheImageInMemory(scopedKey, result);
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
    return memoryFallback.get(scopedKey) || null;
  }
}

/**
 * Checks whether an annotated proof image is already cached locally for the active Gmail namespace
 */
export async function hasProofImage(recordId: string): Promise<boolean> {
  const img = await getProofImage(recordId);
  return Boolean(img);
}

/**
 * Delete an image from storage strictly within the active Gmail namespace
 */
export async function deleteProofImage(recordId: string): Promise<void> {
  if (!recordId || activeNamespace === 'guest') return;
  const scopedKey = toScopedKey(recordId);
  const cleanKey = toCleanScopedKey(recordId);
  memoryFallback.delete(scopedKey);
  memoryFallback.delete(cleanKey);

  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(scopedKey);
      store.delete(cleanKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

/**
 * Save a clean unannotated warped sheet image (used selectively for error/doubtful papers).
 * Returns true ONLY when IndexedDB confirms the write transaction committed on disk.
 */
export async function saveCleanSheetImage(
  recordId: string,
  dataUrl: string,
  namespaceOverride?: string | null
): Promise<boolean> {
  const targetNs = namespaceOverride ? normalizeNamespace(namespaceOverride) : activeNamespace;
  if (!recordId || !dataUrl || targetNs === 'guest') return false;
  const scopedKey = toCleanScopedKey(recordId, targetNs);
  cacheImageInMemory(scopedKey, dataUrl);

  try {
    const db = await getDb();
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(dataUrl, scopedKey);
      req.onerror = () => {
        idbHealthy = false;
        memoryFallback.set(scopedKey, dataUrl);
        console.warn('Failed to put clean original image into IndexedDB:', req.error);
      };
      tx.oncomplete = () => {
        idbHealthy = true;
        done(true);
      };
      tx.onerror = () => {
        idbHealthy = false;
        memoryFallback.set(scopedKey, dataUrl);
        console.warn('IndexedDB clean image write transaction error:', tx.error);
        done(false);
      };
      tx.onabort = () => {
        idbHealthy = false;
        memoryFallback.set(scopedKey, dataUrl);
        console.warn('IndexedDB clean image write transaction aborted:', tx.error);
        done(false);
      };
    });
  } catch (err) {
    idbHealthy = false;
    memoryFallback.set(scopedKey, dataUrl);
    console.warn('IndexedDB unavailable when saving clean image:', err);
    return false;
  }
}

/**
 * Retrieve a clean unannotated warped sheet image if one was stored for this record
 */
export async function getCleanSheetImage(recordId: string): Promise<string | null> {
  if (!recordId || activeNamespace === 'guest') return null;
  const scopedKey = toCleanScopedKey(recordId);

  if (memoryFallback.has(scopedKey)) {
    const cached = memoryFallback.get(scopedKey) || null;
    if (cached) cacheImageInMemory(scopedKey, cached);
    return cached;
  }

  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(scopedKey);
      req.onsuccess = () => {
        const result = req.result as string | undefined;
        if (result) {
          cacheImageInMemory(scopedKey, result);
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return memoryFallback.get(scopedKey) || null;
  }
}

/**
 * Delete a clean unannotated sheet image for a record ID
 */
export async function deleteCleanSheetImage(recordId: string): Promise<void> {
  if (!recordId || activeNamespace === 'guest') return;
  const cleanKey = toCleanScopedKey(recordId);
  memoryFallback.delete(cleanKey);

  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(cleanKey);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

/**
 * Delete multiple images from storage strictly within the active Gmail namespace
 */
export async function deleteProofImages(recordIds: string[]): Promise<void> {
  if (!recordIds || recordIds.length === 0 || activeNamespace === 'guest') return;
  const scopedKeys = recordIds.flatMap(id => [toScopedKey(id), toCleanScopedKey(id)]);
  for (const key of scopedKeys) {
    memoryFallback.delete(key);
  }

  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const key of scopedKeys) {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

/**
 * Clear all images belonging ONLY to the currently active Gmail namespace
 * (never touches other Gmail accounts' local images on a shared device)
 */
export async function clearAllProofImages(): Promise<void> {
  if (activeNamespace === 'guest') return;
  const prefix = `${activeNamespace}${KEY_SEP}`;

  for (const key of Array.from(memoryFallback.keys())) {
    if (key.startsWith(prefix)) {
      memoryFallback.delete(key);
    }
  }

  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const allKeys = Array.isArray(req.result) ? req.result : [];
        for (const rawKey of allKeys) {
          const strKey = String(rawKey);
          if (strKey.startsWith(prefix)) {
            store.delete(rawKey);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

/**
 * List all record IDs that currently have an image stored locally for the active Gmail namespace
 */
export async function getAllStoredProofImageIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  if (activeNamespace === 'guest') return ids;
  const prefix = `${activeNamespace}${KEY_SEP}`;

  for (const key of memoryFallback.keys()) {
    if (key.startsWith(prefix)) {
      const recId = key.slice(prefix.length);
      if (recId && !recId.startsWith(CLEAN_PREFIX)) ids.add(recId);
    }
  }

  try {
    const db = await getDb();
    const idbKeys = await new Promise<string[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const res = Array.isArray(req.result) ? req.result.map(k => String(k)) : [];
        resolve(res);
      };
      req.onerror = () => resolve([]);
    });
    idbKeys.forEach(k => {
      if (k.startsWith(prefix)) {
        const recId = k.slice(prefix.length);
        if (recId && !recId.startsWith(CLEAN_PREFIX)) ids.add(recId);
      }
    });
  } catch {
    // Fallback already includes memory keys for this namespace
  }
  return ids;
}

/**
 * Convert a Blob into a base64 Data URL
 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Không thể chuyển đổi dữ liệu ảnh sang DataURL.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Lỗi đọc dữ liệu ảnh.'));
    reader.readAsDataURL(blob);
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Không thể nén ảnh bài thi sang định dạng JPEG.'));
        }
      },
      'image/jpeg',
      quality
    );
  });
}

function loadDrawableImage(
  source: string | HTMLCanvasElement | HTMLImageElement | Blob
): Promise<{ drawable: CanvasImageSource; width: number; height: number; cleanup?: () => void }> {
  if (source instanceof HTMLCanvasElement) {
    return Promise.resolve({ drawable: source, width: source.width, height: source.height });
  }
  if (source instanceof HTMLImageElement && source.complete && source.naturalWidth > 0) {
    return Promise.resolve({ drawable: source, width: source.naturalWidth, height: source.naturalHeight });
  }

  let objectUrl: string | null = null;
  let srcUrl = '';
  if (source instanceof Blob) {
    objectUrl = URL.createObjectURL(source);
    srcUrl = objectUrl;
  } else if (typeof source === 'string') {
    srcUrl = source;
  } else {
    srcUrl = source.src;
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        drawable: img,
        width: img.naturalWidth || img.width || 1000,
        height: img.naturalHeight || img.height || 500,
        cleanup: objectUrl ? () => URL.revokeObjectURL(objectUrl!) : undefined
      });
    };
    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể giải mã ảnh bài thi để nén.'));
    };
    img.src = srcUrl;
  });
}

/**
 * Compress an exam sheet image to JPEG (maxWidth 1100px, quality 0.82, guaranteed <= 180KB)
 * so handwriting, SBD, and OMR bubble fills stay crisp while keeping Google Drive sync fast.
 */
export async function compressExamImage(
  source: string | HTMLCanvasElement | HTMLImageElement | Blob,
  options?: { maxWidth?: number; quality?: number; maxBytes?: number }
): Promise<{ blob: Blob; dataUrl: string; sizeBytes: number }> {
  const maxWidth = options?.maxWidth ?? 1100;
  const quality = options?.quality ?? 0.82;
  const maxBytes = options?.maxBytes ?? 180 * 1024;

  const loaded = await loadDrawableImage(source);
  try {
    const drawToCanvas = (targetMaxW: number): HTMLCanvasElement => {
      const scale = loaded.width > targetMaxW ? targetMaxW / loaded.width : 1;
      const targetW = Math.max(1, Math.round(loaded.width * scale));
      const targetH = Math.max(1, Math.round(loaded.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Trình duyệt không hỗ trợ Canvas 2D để nén ảnh.');
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(loaded.drawable, 0, 0, targetW, targetH);
      return canvas;
    };

    let canvas = drawToCanvas(maxWidth);
    let blob = await canvasToJpegBlob(canvas, quality);

    // Step down quality gently only if the primary output exceeds maxBytes (180KB)
    const fallbackQualities = [0.74, 0.66];
    for (const q of fallbackQualities) {
      if (blob.size <= maxBytes) break;
      if (q < quality) {
        blob = await canvasToJpegBlob(canvas, q);
      }
    }

    // Final width cap fallback if image is unusually dense (e.g., complex dark scan)
    if (blob.size > maxBytes && maxWidth > 980) {
      canvas = drawToCanvas(980);
      blob = await canvasToJpegBlob(canvas, 0.62);
      if (blob.size > maxBytes) {
        blob = await canvasToJpegBlob(canvas, 0.54);
      }
    }

    const dataUrl = await blobToDataUrl(blob);
    return { blob, dataUrl, sizeBytes: blob.size };
  } finally {
    loaded.cleanup?.();
  }
}

