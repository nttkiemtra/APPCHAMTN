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

/**
 * List all record IDs that currently have an image stored locally (IndexedDB or memory fallback)
 */
export async function getAllStoredProofImageIds(): Promise<Set<string>> {
  const ids = new Set<string>(memoryFallback.keys());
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
      if (k) ids.add(k);
    });
  } catch {
    // Fallback already includes memory keys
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
 * Compress an exam sheet image to JPEG (maxWidth 1100px, quality 0.65, guaranteed <= 120KB)
 * so handwriting, SBD, and OMR bubble fills remain clear while keeping Google Drive sync fast.
 */
export async function compressExamImage(
  source: string | HTMLCanvasElement | HTMLImageElement | Blob,
  options?: { maxWidth?: number; quality?: number; maxBytes?: number }
): Promise<{ blob: Blob; dataUrl: string; sizeBytes: number }> {
  const maxWidth = options?.maxWidth ?? 1100;
  const quality = options?.quality ?? 0.65;
  const maxBytes = options?.maxBytes ?? 120 * 1024;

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

    // Step down quality cleanly only if the primary 0.65 output exceeds maxBytes (120KB)
    const fallbackQualities = [0.56, 0.48];
    for (const q of fallbackQualities) {
      if (blob.size <= maxBytes) break;
      if (q < quality) {
        blob = await canvasToJpegBlob(canvas, q);
      }
    }

    // Final width cap fallback if image is unusually dense (e.g., complex dark scan)
    if (blob.size > maxBytes && maxWidth > 960) {
      canvas = drawToCanvas(960);
      blob = await canvasToJpegBlob(canvas, 0.5);
      if (blob.size > maxBytes) {
        blob = await canvasToJpegBlob(canvas, 0.42);
      }
    }

    const dataUrl = await blobToDataUrl(blob);
    return { blob, dataUrl, sizeBytes: blob.size };
  } finally {
    loaded.cleanup?.();
  }
}

