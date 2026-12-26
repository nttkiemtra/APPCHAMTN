import {
  auth,
  clearCachedAccessToken,
  clearDriveAccessToken,
  getAccessToken,
  getDriveAccessToken,
  getPrimaryAccessToken,
  invalidatePrimaryAccessToken,
  reauthorizePrimaryDriveToken
} from './firebase';
import { blobToDataUrl } from './imageStore';
import { ExamSession, ExamTemplate, GradedRecord } from '../types';

export interface DriveUploadResult {
  id: string;
  name: string;
  webViewLink?: string;
}

export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  iconLink?: string;
  thumbnailLink?: string;
  parents?: string[];
  shortcutDetails?: {
    targetId?: string;
    targetMimeType?: string;
  };
}

export interface SharedDriveInfo {
  id: string;
  name: string;
}

export type DriveBrowseMode = 'recent' | 'my_drive' | 'shared' | 'shared_drives';

export class DriveAuthError extends Error {
  code: 'AUTH_REQUIRED' | 'PERMISSION_REQUIRED';
  constructor(code: 'AUTH_REQUIRED' | 'PERMISSION_REQUIRED', message: string) {
    super(message);
    this.name = 'DriveAuthError';
    this.code = code;
  }
}

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
export const DRIVE_SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';

export function getEffectiveDriveMimeType(item: DriveItem): string {
  if (item.mimeType === DRIVE_SHORTCUT_MIME && item.shortcutDetails?.targetMimeType) {
    return item.shortcutDetails.targetMimeType;
  }
  return item.mimeType;
}

export function isDriveFolder(item: DriveItem): boolean {
  return getEffectiveDriveMimeType(item) === DRIVE_FOLDER_MIME;
}

export function isDrivePdf(item: DriveItem): boolean {
  const mime = getEffectiveDriveMimeType(item);
  return mime === 'application/pdf' || item.name.toLowerCase().endsWith('.pdf');
}

export function isDriveImage(item: DriveItem): boolean {
  const mime = getEffectiveDriveMimeType(item);
  return mime.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(item.name);
}

export function isSupportedExamDriveItem(item: DriveItem): boolean {
  return isDriveFolder(item) || isDrivePdf(item) || isDriveImage(item);
}

async function requireBrowseToken(): Promise<string> {
  const token = await getDriveAccessToken();
  if (!token) {
    throw new DriveAuthError(
      'AUTH_REQUIRED',
      'Phiên truy cập Google Drive chưa sẵn sàng. Vui lòng chọn tài khoản Google Drive để mở tệp.'
    );
  }
  return token;
}

async function requireUploadToken(): Promise<string> {
  const token = (await getAccessToken()) || (await getDriveAccessToken());
  if (!token) {
    throw new DriveAuthError(
      'AUTH_REQUIRED',
      'Chưa đăng nhập Google hoặc chưa có quyền truy cập Google Drive.'
    );
  }
  return token;
}

async function handleDriveResponseError(
  response: Response,
  fallbackMsg: string,
  clearBrowseOnly: boolean = true
): Promise<never> {
  const errBody = await response.json().catch(() => ({}));
  const apiMessage: string = errBody?.error?.message || '';
  const reason: string = errBody?.error?.errors?.[0]?.reason || '';

  if (response.status === 401) {
    if (clearBrowseOnly) {
      clearDriveAccessToken();
    } else {
      clearCachedAccessToken();
    }
    throw new DriveAuthError(
      'AUTH_REQUIRED',
      'Phiên Google Drive đã hết hạn. Vui lòng bấm "Chọn tài khoản Google Drive" để làm mới quyền truy cập.'
    );
  }

  if (
    response.status === 403 &&
    (reason === 'insufficientPermissions' ||
      reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' ||
      apiMessage.toLowerCase().includes('insufficient'))
  ) {
    if (clearBrowseOnly) {
      clearDriveAccessToken();
    } else {
      clearCachedAccessToken();
    }
    throw new DriveAuthError(
      'PERMISSION_REQUIRED',
      'Tài khoản này cần cấp lại quyền đọc tệp Google Drive. Vui lòng bấm "Chọn tài khoản Google Drive" và chọn Cho phép.'
    );
  }

  throw new Error(apiMessage || fallbackMsg);
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function listSharedDrives(): Promise<SharedDriveInfo[]> {
  const token = await requireBrowseToken();
  const params = new URLSearchParams({
    pageSize: '50',
    fields: 'drives(id,name)'
  });
  const response = await fetch(`https://www.googleapis.com/drive/v3/drives?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
  if (!response.ok) {
    await handleDriveResponseError(response, 'Không thể tải danh sách Bộ nhớ dùng chung', true);
  }
  const data = await response.json();
  return Array.isArray(data.drives) ? data.drives : [];
}

export async function listDriveItems(options: {
  mode: DriveBrowseMode;
  folderId?: string;
  driveId?: string;
  searchQuery?: string;
  pageToken?: string;
  pageSize?: number;
}): Promise<{ files: DriveItem[]; nextPageToken?: string }> {
  const token = await requireBrowseToken();
  const { mode, folderId = 'root', driveId, searchQuery = '', pageToken, pageSize = 40 } = options;
  const trimmedSearch = searchQuery.trim();

  const clauses: string[] = ['trashed = false'];

  const examFileFilter =
    "(mimeType = 'application/pdf' or mimeType contains 'image/' or mimeType = 'application/vnd.google-apps.shortcut')";
  const folderOrExamFilter =
    `(mimeType = '${DRIVE_FOLDER_MIME}' or mimeType = 'application/pdf' or mimeType contains 'image/' or mimeType = '${DRIVE_SHORTCUT_MIME}')`;

  if (trimmedSearch) {
    clauses.push(`name contains '${escapeDriveQueryValue(trimmedSearch)}'`);
    clauses.push(folderOrExamFilter);
  } else if (mode === 'recent') {
    clauses.push(examFileFilter);
  } else if (mode === 'shared') {
    if (folderId && folderId !== 'root') {
      clauses.push(`'${escapeDriveQueryValue(folderId)}' in parents`);
    } else {
      clauses.push('sharedWithMe = true');
    }
    clauses.push(folderOrExamFilter);
  } else if (mode === 'shared_drives' && driveId) {
    clauses.push(`'${escapeDriveQueryValue(folderId || driveId)}' in parents`);
    clauses.push(folderOrExamFilter);
  } else {
    clauses.push(`'${escapeDriveQueryValue(folderId)}' in parents`);
    clauses.push(folderOrExamFilter);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields:
      'nextPageToken,files(id,name,mimeType,size,modifiedTime,iconLink,thumbnailLink,parents,shortcutDetails)',
    orderBy: mode === 'recent' && !trimmedSearch ? 'modifiedTime desc' : 'folder,modifiedTime desc',
    pageSize: String(pageSize),
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true'
  });

  if (mode === 'shared_drives' && driveId && !trimmedSearch) {
    params.set('corpora', 'drive');
    params.set('driveId', driveId);
  }

  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  if (!response.ok) {
    await handleDriveResponseError(response, 'Không thể tải danh sách tệp từ Google Drive', true);
  }

  const data = await response.json();
  const rawFiles: DriveItem[] = Array.isArray(data.files) ? data.files : [];
  const filtered = rawFiles.filter(item => isSupportedExamDriveItem(item));

  return {
    files: filtered,
    nextPageToken: data.nextPageToken || undefined
  };
}

export interface DriveDownloadProgress {
  loadedBytes: number;
  totalBytes?: number;
}

export async function downloadDriveFileAsFile(
  item: DriveItem,
  onProgress?: (progress: DriveDownloadProgress) => void
): Promise<File> {
  const token = await requireBrowseToken();
  const targetId =
    item.mimeType === DRIVE_SHORTCUT_MIME && item.shortcutDetails?.targetId
      ? item.shortcutDetails.targetId
      : item.id;

  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(targetId)}?alt=media&supportsAllDrives=true&acknowledgeAbuse=true`,
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  if (!response.ok) {
    await handleDriveResponseError(response, `Không thể tải tệp "${item.name}" từ Google Drive`, true);
  }

  const headerLength = Number(response.headers.get('Content-Length') || item.size || 0);
  const totalBytes = Number.isFinite(headerLength) && headerLength > 0 ? headerLength : undefined;

  let blob: Blob;
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value.slice());
        loadedBytes += value.byteLength;
        onProgress?.({ loadedBytes, totalBytes });
      }
    }

    const effectiveResponseMime =
      getEffectiveDriveMimeType(item) ||
      response.headers.get('Content-Type') ||
      (item.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
    blob = new Blob(chunks, { type: effectiveResponseMime });
  } else {
    blob = await response.blob();
    onProgress?.({ loadedBytes: blob.size, totalBytes: totalBytes ?? blob.size });
  }

  if (!blob || blob.size === 0) {
    throw new Error(`Tệp "${item.name}" tải từ Google Drive bị rỗng (0 byte).`);
  }

  // Verify downloaded PDF is genuinely a PDF rather than an HTML error/warning page
  if (isDrivePdf(item)) {
    const headText = await blob.slice(0, 1024).text().catch(() => '');
    const trimmedHead = headText.trimStart().toLowerCase();
    if (!headText.includes('%PDF-') && (trimmedHead.startsWith('<!doctype') || trimmedHead.startsWith('<html'))) {
      throw new Error(
        `Không thể tải nội dung PDF "${item.name}" từ Google Drive (máy chủ trả về trang HTML thay vì dữ liệu PDF). Vui lòng kiểm tra quyền truy cập tệp hoặc bấm "Đổi Drive khác" để cấp lại quyền.`
      );
    }
  }

  const effectiveMime =
    getEffectiveDriveMimeType(item) ||
    blob.type ||
    (item.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

  return new File([blob], item.name, {
    type: effectiveMime,
    lastModified: item.modifiedTime ? new Date(item.modifiedTime).getTime() : Date.now()
  });
}

export async function createDriveFolder(folderName: string): Promise<string> {
  const token = await requireUploadToken();

  const metadata = {
    name: folderName,
    mimeType: DRIVE_FOLDER_MIME
  };

  const response = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(metadata)
  });

  if (!response.ok) {
    await handleDriveResponseError(response, 'Không thể tạo thư mục trên Google Drive', false);
  }

  const data = await response.json();
  return data.id;
}

export async function uploadFileToDrive(
  fileName: string,
  mimeType: string,
  content: string | Blob,
  folderId?: string
): Promise<DriveUploadResult> {
  const token = await requireUploadToken();

  const metadata: Record<string, any> = {
    name: fileName
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const boundary = '-------314159265358979323846';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  let body: any;
  if (typeof content === 'string') {
    body =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${mimeType}\r\n\r\n` +
      content +
      closeDelimiter;
  } else {
    const metaBlob = new Blob(
      [
        delimiter +
          'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
          JSON.stringify(metadata) +
          delimiter +
          `Content-Type: ${mimeType}\r\n\r\n`
      ],
      { type: 'text/plain' }
    );

    const closeBlob = new Blob([closeDelimiter], { type: 'text/plain' });
    body = new Blob([metaBlob, content, closeBlob], {
      type: `multipart/related; boundary=${boundary}`
    });
  }

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`
      },
      body
    }
  );

  if (!response.ok) {
    await handleDriveResponseError(response, 'Lỗi tải tệp lên Google Drive', false);
  }

  return await response.json();
}

export const OMR_SYNC_FOLDER_NAME = 'OMR_Data_Sync';
const syncFolderIdByUid = new Map<string, string>();
const syncSubfolderIdCache = new Map<string, string>();
const syncJsonFileIdCache = new Map<string, string>();
const inFlightFolderPromises = new Map<string, Promise<string>>();

export function clearSyncFolderCache() {
  syncFolderIdByUid.clear();
  syncSubfolderIdCache.clear();
  syncJsonFileIdCache.clear();
  inFlightFolderPromises.clear();
}

function isDriveAuthFailureStatus(status: number, errBody?: any): boolean {
  if (status === 401) return true;
  if (status !== 403) return false;
  const reason: string = errBody?.error?.errors?.[0]?.reason || '';
  const apiMessage: string = String(errBody?.error?.message || '').toLowerCase();
  return (
    reason === 'insufficientPermissions' ||
    reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' ||
    apiMessage.includes('insufficient')
  );
}

function isDriveRetryableStatus(status: number, errBody?: any): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (status === 403) {
    const reason: string = String(errBody?.error?.errors?.[0]?.reason || '').toLowerCase();
    return (
      reason.includes('ratelimit') ||
      reason.includes('userratelimitexceeded') ||
      reason.includes('backenderror')
    );
  }
  return false;
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Executes a Google Drive fetch call with jittered exponential backoff on HTTP 429 / 5xx / Drive rate-limit
 * errors or transient network hiccups. Never retries 401/permission failures.
 */
async function fetchWithRateLimitRetry(
  requestFactory: () => Promise<Response>,
  maxRetries: number = 3
): Promise<Response> {
  let attempt = 0;
  let lastErr: unknown = null;

  while (attempt <= maxRetries) {
    try {
      const res = await requestFactory();
      if (res.ok || attempt === maxRetries) {
        return res;
      }
      const errBody = await res.clone().json().catch(() => ({}));
      if (isDriveAuthFailureStatus(res.status, errBody) || !isDriveRetryableStatus(res.status, errBody)) {
        return res;
      }
      const retryAfterSec = Number(res.headers.get('Retry-After') || 0);
      const baseDelay =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(8000, retryAfterSec * 1000)
          : Math.min(5000, 600 * Math.pow(2, attempt));
      const jitter = Math.floor(Math.random() * 250);
      await sleepMs(baseDelay + jitter);
    } catch (netErr) {
      lastErr = netErr;
      if (attempt === maxRetries) {
        throw netErr;
      }
      const baseDelay = Math.min(5000, 600 * Math.pow(2, attempt));
      await sleepMs(baseDelay + Math.floor(Math.random() * 250));
    }
    attempt++;
  }

  throw lastErr || new Error('Google Drive request failed after retries.');
}

async function acquirePrimarySyncToken(interactive: boolean): Promise<string | null> {
  const existing = getPrimaryAccessToken();
  if (existing) return existing;
  return await reauthorizePrimaryDriveToken(interactive);
}

async function requirePrimarySyncToken(interactive: boolean): Promise<string> {
  const token = await acquirePrimarySyncToken(interactive);
  if (!token) {
    throw new DriveAuthError(
      'AUTH_REQUIRED',
      'Vui lòng cấp quyền Google Drive cho tài khoản đang đăng nhập để đồng bộ ảnh bài thi.'
    );
  }
  return token;
}

export function sanitizeDriveFolderName(val: string, fallback: string, maxLen: number = 80): string {
  const cleaned = (val || '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ');
  if (!cleaned) return fallback;
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen).trim() : cleaned;
}

export function formatSyncClassFolderName(className: string): string {
  const cleaned = sanitizeDriveFolderName(className, '', 48);
  if (!cleaned) return 'Chưa phân lớp';
  if (/^(lớp|lop)\b/i.test(cleaned)) {
    return cleaned;
  }
  return `Lớp ${cleaned}`;
}

/**
 * Finds or creates a child folder directly inside `parentId` on the signed-in user's Google Drive,
 * caching the folderId in memory AND deduplicating concurrent in-flight requests so parallel workers
 * never create duplicate folders with the same name.
 */
async function getOrCreateDriveSubfolder(
  parentId: string,
  folderName: string,
  interactive: boolean = true
): Promise<string> {
  const uid = auth.currentUser?.uid || 'default';
  const cacheKey = `${uid}::${parentId}::${folderName.toLowerCase()}`;
  const cached = syncSubfolderIdCache.get(cacheKey);
  if (cached) return cached;

  const existingInFlight = inFlightFolderPromises.get(cacheKey);
  if (existingInFlight) return existingInFlight;

  const promise = (async () => {
    try {

  const queryChildFolder = async (token: string): Promise<Response> => {
    const q = `'${escapeDriveQueryValue(parentId)}' in parents and name = '${escapeDriveQueryValue(folderName)}' and mimeType = '${DRIVE_FOLDER_MIME}' and trashed = false`;
    const params = new URLSearchParams({
      q,
      fields: 'files(id,name)',
      pageSize: '10',
      spaces: 'drive'
    });
    return fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
  };

  let token = await requirePrimarySyncToken(interactive);
  let listRes = await queryChildFolder(token);

  if (!listRes.ok) {
    const errBody = await listRes.json().catch(() => ({}));
    if (isDriveAuthFailureStatus(listRes.status, errBody)) {
      invalidatePrimaryAccessToken();
      if (!interactive) {
        throw new DriveAuthError('AUTH_REQUIRED', 'Phiên Google Drive đã hết hạn.');
      }
      token = await requirePrimarySyncToken(true);
      listRes = await queryChildFolder(token);
    } else {
      throw new Error(errBody?.error?.message || `Không thể tìm thư mục "${folderName}" trên Google Drive.`);
    }
  }

  if (!listRes.ok) {
    await handleDriveResponseError(
      listRes,
      `Không thể kiểm tra thư mục "${folderName}" trên Google Drive.`,
      false
    );
  }

  const listData = await listRes.json();
  const existingId: string | undefined = listData?.files?.[0]?.id;
  if (existingId) {
    syncSubfolderIdCache.set(cacheKey, existingId);
    return existingId;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: DRIVE_FOLDER_MIME,
      parents: [parentId]
    })
  });

  if (!createRes.ok) {
    await handleDriveResponseError(
      createRes,
      `Không thể tạo thư mục "${folderName}" trên Google Drive.`,
      false
    );
  }

      const created = await createRes.json();
      const newFolderId: string = created.id;
      syncSubfolderIdCache.set(cacheKey, newFolderId);
      return newFolderId;
    } finally {
      inFlightFolderPromises.delete(cacheKey);
    }
  })();

  inFlightFolderPromises.set(cacheKey, promise);
  return promise;
}

/**
 * Creates or updates a file by exact name inside a canonical OMR_Data_Sync subfolder
 * using the primary signed-in sync token so repeated exports overwrite cleanly without duplicates.
 */
export async function upsertFileInSyncFolder(
  fileName: string,
  mimeType: string,
  content: string | Blob,
  folderId: string,
  interactive: boolean = true
): Promise<DriveUploadResult> {
  const token = await requirePrimarySyncToken(interactive);

  let existingFileId: string | null = null;
  try {
    const q = `'${escapeDriveQueryValue(folderId)}' in parents and name = '${escapeDriveQueryValue(fileName)}' and trashed = false`;
    const params = new URLSearchParams({
      q,
      fields: 'files(id,name,webViewLink)',
      pageSize: '5',
      spaces: 'drive'
    });
    const listRes = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (listRes.ok) {
      const listData = await listRes.json();
      existingFileId = listData?.files?.[0]?.id || null;
    }
  } catch {
    // Fall back to creating a new file if lookup fails transiently
  }

  const boundary = '-------omrupsert314159265358979';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;
  const metadata: Record<string, any> = existingFileId
    ? { name: fileName }
    : { name: fileName, parents: [folderId] };

  let body: BodyInit;
  if (typeof content === 'string') {
    body =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${mimeType}; charset=UTF-8\r\n\r\n` +
      content +
      closeDelimiter;
  } else {
    const metaBlob = new Blob(
      [
        delimiter +
          'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
          JSON.stringify(metadata) +
          delimiter +
          `Content-Type: ${mimeType}\r\n\r\n`
      ],
      { type: 'text/plain' }
    );
    body = new Blob([metaBlob, content, new Blob([closeDelimiter], { type: 'text/plain' })], {
      type: `multipart/related; boundary=${boundary}`
    });
  }

  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink';

  const response = await fetchWithRateLimitRetry(() =>
    fetch(url, {
      method: existingFileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`
      },
      body
    })
  );

  if (!response.ok) {
    await handleDriveResponseError(response, `Lỗi lưu tệp "${fileName}" lên Google Drive`, false);
  }

  return await response.json();
}

/**
 * Checks whether root folder "OMR_Data_Sync" exists on the signed-in user's Google Drive,
 * creating it automatically if absent, and caches folderId per user UID.
 */
export async function getOrCreateSyncFolder(interactive: boolean = true): Promise<string> {
  const uid = auth.currentUser?.uid || 'default';
  const cached = syncFolderIdByUid.get(uid);
  if (cached) return cached;

  const folderId = await getOrCreateDriveSubfolder('root', OMR_SYNC_FOLDER_NAME, interactive);
  syncFolderIdByUid.set(uid, folderId);
  return folderId;
}

/**
 * Resolves or creates the nested folder hierarchy:
 *   OMR_Data_Sync / <Session Name> / <Class Name>
 * on the signed-in user's Google Drive.
 */
export async function getOrCreateSessionClassSyncFolder(
  rootSyncFolderId: string,
  sessionName: string,
  className: string,
  interactive: boolean = true
): Promise<string> {
  const safeSessionFolder = sanitizeDriveFolderName(sessionName, 'Đợt chấm', 80);
  const safeClassFolder = formatSyncClassFolderName(className);
  const sessionFolderId = await getOrCreateDriveSubfolder(rootSyncFolderId, safeSessionFolder, interactive);
  return await getOrCreateDriveSubfolder(sessionFolderId, safeClassFolder, interactive);
}

function sanitizeSyncFilePart(val: string, maxLen: number = 32): string {
  const cleaned = (val || 'item')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_');
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned || 'item';
}

function buildSyncImageFileName(record: GradedRecord): string {
  const cls = sanitizeSyncFilePart(record.className || 'Lop', 20);
  const name = sanitizeSyncFilePart(record.studentName || 'HocSinh', 30);
  const code = sanitizeSyncFilePart(record.examCode || '101', 12);
  const recId = sanitizeSyncFilePart(record.id, 48);
  return `${cls}_${name}_Ma${code}_${recId}.jpg`;
}

/**
 * Uploads a compressed JPEG exam image into the target folder (OMR_Data_Sync / <Session> / <Class>)
 * on the signed-in user's Google Drive, returning the newly assigned Drive fileId.
 */
export async function uploadExamImageToSyncDrive(
  record: GradedRecord,
  imageBlob: Blob,
  folderId: string,
  folderContext?: { sessionName?: string; className?: string },
  interactive: boolean = true
): Promise<string> {
  const fileName = buildSyncImageFileName(record);
  const boundary = '-------omrsync314159265358979';

  const sendUpload = async (token: string, targetFolderId: string): Promise<Response> => {
    const metadata = {
      name: fileName,
      mimeType: 'image/jpeg',
      parents: [targetFolderId]
    };
    const metaPart =
      `\r\n--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      `\r\n--${boundary}\r\n` +
      'Content-Type: image/jpeg\r\n\r\n';
    const closePart = `\r\n--${boundary}--`;
    const body = new Blob([metaPart, imageBlob, closePart], {
      type: `multipart/related; boundary=${boundary}`
    });

    return fetchWithRateLimitRetry(() =>
      fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`
          },
          body
        }
      )
    );
  };

  let activeFolderId = folderId;
  let token = await requirePrimarySyncToken(interactive);
  let res = await sendUpload(token, activeFolderId);

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    if (isDriveAuthFailureStatus(res.status, errBody)) {
      invalidatePrimaryAccessToken();
      if (!interactive) {
        throw new DriveAuthError('AUTH_REQUIRED', 'Phiên Google Drive đã hết hạn.');
      }
      token = await requirePrimarySyncToken(true);
      res = await sendUpload(token, activeFolderId);
    } else if (res.status === 404) {
      // Folder or parent subfolder may have been deleted manually on Drive; recreate once
      clearSyncFolderCache();
      const recreatedRootId = await getOrCreateSyncFolder(interactive);
      activeFolderId = folderContext
        ? await getOrCreateSessionClassSyncFolder(
            recreatedRootId,
            folderContext.sessionName || record.sessionName || 'Đợt chấm',
            folderContext.className || record.className || 'Chưa phân lớp',
            interactive
          )
        : recreatedRootId;
      res = await sendUpload(token, activeFolderId);
    } else {
      throw new Error(errBody?.error?.message || `Không thể tải ảnh bài "${record.studentName}" lên Google Drive.`);
    }
  }

  if (!res.ok) {
    await handleDriveResponseError(
      res,
      `Lỗi tải ảnh bài "${record.studentName}" lên Google Drive.`,
      false
    );
  }

  const data = await res.json();
  if (!data?.id) {
    throw new Error('Google Drive không trả về fileId sau khi tải ảnh.');
  }
  return String(data.id);
}

/**
 * Downloads a synced exam sheet image by Drive fileId using REST API v3 and returns a Data URL.
 * Returns null if the file is missing (404) or if non-interactive mode lacks an active token.
 */
export async function downloadSyncedExamImageFromDrive(
  driveFileId: string,
  interactive: boolean = false
): Promise<string | null> {
  if (!driveFileId || !driveFileId.trim()) return null;
  let token = await acquirePrimarySyncToken(interactive);
  if (!token) return null;

  const fetchMedia = (accessToken: string) =>
    fetchWithRateLimitRetry(() =>
      fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId.trim())}?alt=media&acknowledgeAbuse=true`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`
          }
        }
      )
    );

  let res = await fetchMedia(token);

  if (!res.ok) {
    if (res.status === 404) {
      return null;
    }
    const errBody = await res.json().catch(() => ({}));
    if (isDriveAuthFailureStatus(res.status, errBody)) {
      invalidatePrimaryAccessToken();
      if (!interactive) {
        return null;
      }
      token = await acquirePrimarySyncToken(true);
      if (!token) return null;
      res = await fetchMedia(token);
      if (!res.ok) {
        if (res.status === 404) return null;
        await handleDriveResponseError(res, 'Không thể tải ảnh bài thi từ Google Drive.', false);
      }
    } else {
      throw new Error(errBody?.error?.message || 'Lỗi tải ảnh bài thi từ Google Drive.');
    }
  }

  const blob = await res.blob();
  if (!blob || blob.size === 0) return null;
  return await blobToDataUrl(blob);
}

// ============================================================================
// 100% PERSONAL GOOGLE DRIVE JSON DATABASE SYNC (OMR_Data_Sync)
// ============================================================================

export interface DriveSessionSyncPayload {
  schemaVersion: 1;
  updatedAt: string;
  deviceId?: string;
  syncVersion?: number;
  session: ExamSession;
  records: GradedRecord[];
}

export interface DriveWorkspaceIndexPayload {
  schemaVersion: 1;
  updatedAt: string;
  customTemplates: ExamTemplate[];
}

const SESSION_DATA_FILE_NAME = 'session_data.json';
const WORKSPACE_INDEX_FILE_NAME = 'omr_workspace_index.json';

function stripHeavyRecordFieldsForDriveJson(record: GradedRecord): GradedRecord {
  const { annotatedImgData: _ignoredImg, syncStatus: _ignoredSyncStatus, ...rest } = record;
  return {
    ...rest,
    syncedToCloud: true
  };
}

function stripClientOnlySessionFieldsForDriveJson(session: ExamSession): ExamSession {
  const { syncStatus: _ignoredSyncStatus, ...rest } = session;
  return {
    ...rest,
    updatedAt: rest.updatedAt || new Date().toISOString()
  };
}

function isCandidateNewer(
  candidate: { syncVersion?: number; updatedAt?: string },
  existing: { syncVersion?: number; updatedAt?: string }
): boolean {
  const candVer = typeof candidate.syncVersion === 'number' ? candidate.syncVersion : 0;
  const existVer = typeof existing.syncVersion === 'number' ? existing.syncVersion : 0;
  if (candVer !== existVer) return candVer > existVer;
  const candTime = candidate.updatedAt ? Date.parse(candidate.updatedAt) : 0;
  const existTime = existing.updatedAt ? Date.parse(existing.updatedAt) : 0;
  if (!Number.isNaN(candTime) && !Number.isNaN(existTime) && candTime !== existTime) {
    return candTime >= existTime;
  }
  return true;
}

async function fetchDriveJsonWithRetry(
  url: string,
  initFactory: (token: string) => RequestInit,
  interactive: boolean
): Promise<Response> {
  let token = await requirePrimarySyncToken(interactive);
  let res = await fetchWithRateLimitRetry(() => fetch(url, initFactory(token)));
  if (!res.ok) {
    const errBody = await res.clone().json().catch(() => ({}));
    if (isDriveAuthFailureStatus(res.status, errBody)) {
      invalidatePrimaryAccessToken();
      if (!interactive) {
        throw new DriveAuthError('AUTH_REQUIRED', 'Phiên Google Drive đã hết hạn.');
      }
      token = await requirePrimarySyncToken(true);
      res = await fetchWithRateLimitRetry(() => fetch(url, initFactory(token)));
    }
  }
  return res;
}

async function downloadDriveJsonFile<T>(fileId: string, interactive: boolean): Promise<T | null> {
  const res = await fetchDriveJsonWithRetry(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    token => ({
      headers: { Authorization: `Bearer ${token}` }
    }),
    interactive
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    await handleDriveResponseError(res, 'Không thể đọc tệp dữ liệu trên Google Drive.', false);
  }
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function upsertDriveJsonFile(params: {
  cacheKey: string;
  existingFileId?: string | null;
  parentFolderId: string;
  fileName: string;
  appProperties: Record<string, string>;
  payload: unknown;
  interactive: boolean;
}): Promise<string> {
  const { cacheKey, existingFileId, parentFolderId, fileName, appProperties, payload, interactive } = params;
  const jsonText = JSON.stringify(payload);

  if (existingFileId) {
    const patchBoundary = '-------omrjsonpatch2026314159';
    const patchMeta = {
      name: fileName,
      mimeType: 'application/json',
      appProperties
    };
    const patchBody =
      `\r\n--${patchBoundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(patchMeta) +
      `\r\n--${patchBoundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      jsonText +
      `\r\n--${patchBoundary}--`;

    const patchRes = await fetchDriveJsonWithRetry(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id`,
      token => ({
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${patchBoundary}`
        },
        body: patchBody
      }),
      interactive
    );
    if (patchRes.ok) {
      syncJsonFileIdCache.set(cacheKey, existingFileId);
      return existingFileId;
    }
    if (patchRes.status !== 404) {
      await handleDriveResponseError(patchRes, `Không thể cập nhật tệp ${fileName} trên Google Drive.`, false);
    }
    // 404 means file was removed externally; fall through to create a new file
    syncJsonFileIdCache.delete(cacheKey);
  }

  const boundary = '-------omrjsonsync2026314159';
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    parents: [parentFolderId],
    appProperties
  };
  const body =
    `\r\n--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    `\r\n--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    jsonText +
    `\r\n--${boundary}--`;

  const createRes = await fetchDriveJsonWithRetry(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    token => ({
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`
      },
      body
    }),
    interactive
  );

  if (!createRes.ok) {
    await handleDriveResponseError(createRes, `Không thể tạo tệp ${fileName} trên Google Drive.`, false);
  }
  const created = await createRes.json();
  const newId = String(created.id);
  syncJsonFileIdCache.set(cacheKey, newId);
  return newId;
}

async function findDriveJsonFileByAppProperty(
  appPropsFilter: string,
  interactive: boolean
): Promise<{ id: string; parents?: string[] } | null> {
  const q = `${appPropsFilter} and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,parents,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '5',
    spaces: 'drive'
  });
  const res = await fetchDriveJsonWithRetry(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token => ({
      headers: { Authorization: `Bearer ${token}` }
    }),
    interactive
  );
  if (!res.ok) {
    await handleDriveResponseError(res, 'Không thể tìm tệp dữ liệu trên Google Drive.', false);
  }
  const data = await res.json();
  const first = data?.files?.[0];
  return first?.id ? { id: String(first.id), parents: first.parents } : null;
}

/**
 * Syncs a single ExamSession and all of its GradedRecords (without base64 images, keeping driveFileId)
 * into `OMR_Data_Sync / <Session Name> / session_data.json`.
 * Smart-merges any remote-only records (excluding explicitly deleted IDs) so 2 devices do not overwrite each other.
 */
export async function syncSessionDataJsonToDrive(
  rootSyncFolderId: string,
  session: ExamSession,
  localSessionRecords: GradedRecord[],
  deletedRecordIds?: Set<string>,
  interactive: boolean = true
): Promise<{ fileId: string; mergedRecords: GradedRecord[] }> {
  const uid = auth.currentUser?.uid || 'default';
  const safeSessionFolder = sanitizeDriveFolderName(session.name, 'Đợt chấm', 80);
  const sessionFolderId = await getOrCreateDriveSubfolder(rootSyncFolderId, safeSessionFolder, interactive);

  const cacheKey = `${uid}::session_json::${session.id}`;
  let existingFileId: string | null = syncJsonFileIdCache.get(cacheKey) || null;
  if (!existingFileId) {
    const found = await findDriveJsonFileByAppProperty(
      `appProperties has { key='omrType' and value='session_data' } and appProperties has { key='sessionId' and value='${escapeDriveQueryValue(session.id)}' }`,
      interactive
    );
    if (found?.id) {
      existingFileId = found.id;
      syncJsonFileIdCache.set(cacheKey, existingFileId);
    }
  }

  // Smart-merge with remote session_data.json if present so records graded on another device are preserved
  const mergedById = new Map<string, GradedRecord>();
  if (existingFileId) {
    try {
      const remotePayload = await downloadDriveJsonFile<DriveSessionSyncPayload>(existingFileId, interactive);
      if (remotePayload && Array.isArray(remotePayload.records)) {
        remotePayload.records.forEach(rem => {
          if (!rem?.id) return;
          if (deletedRecordIds?.has(rem.id)) return;
          mergedById.set(rem.id, stripHeavyRecordFieldsForDriveJson(rem));
        });
      }
    } catch (mergeErr) {
      console.warn('Could not read prior remote session JSON before merge:', mergeErr);
    }
  }

  // Local records merge cleanly using syncVersion/updatedAt (preserving any remote driveFileId)
  localSessionRecords.forEach(loc => {
    if (!loc?.id) return;
    const prevRemote = mergedById.get(loc.id);
    if (!prevRemote || isCandidateNewer(loc, prevRemote)) {
      const cleaned = stripHeavyRecordFieldsForDriveJson({
        ...loc,
        driveFileId: loc.driveFileId || prevRemote?.driveFileId
      });
      mergedById.set(loc.id, cleaned);
    } else if (loc.driveFileId && !prevRemote.driveFileId) {
      mergedById.set(loc.id, { ...prevRemote, driveFileId: loc.driveFileId });
    }
  });

  const cleanSession = stripClientOnlySessionFieldsForDriveJson(session);
  const mergedRecords = Array.from(mergedById.values());
  const payload: DriveSessionSyncPayload = {
    schemaVersion: 1,
    updatedAt: cleanSession.updatedAt || new Date().toISOString(),
    ...(cleanSession.deviceId ? { deviceId: cleanSession.deviceId } : {}),
    ...(typeof cleanSession.syncVersion === 'number' ? { syncVersion: cleanSession.syncVersion } : {}),
    session: cleanSession,
    records: mergedRecords
  };

  const fileId = await upsertDriveJsonFile({
    cacheKey,
    existingFileId,
    parentFolderId: sessionFolderId,
    fileName: SESSION_DATA_FILE_NAME,
    appProperties: {
      omrType: 'session_data',
      sessionId: session.id,
      isArchived: cleanSession.isArchived ? 'true' : 'false'
    },
    payload,
    interactive
  });

  return { fileId, mergedRecords };
}

/**
 * Syncs custom (non-preset) exam templates into `OMR_Data_Sync / omr_workspace_index.json`.
 */
export async function syncWorkspaceIndexToDrive(
  rootSyncFolderId: string,
  customTemplates: ExamTemplate[],
  interactive: boolean = true
): Promise<string> {
  const uid = auth.currentUser?.uid || 'default';
  const cacheKey = `${uid}::workspace_index`;
  let existingFileId: string | null = syncJsonFileIdCache.get(cacheKey) || null;
  if (!existingFileId) {
    const found = await findDriveJsonFileByAppProperty(
      `appProperties has { key='omrType' and value='workspace_index' }`,
      interactive
    );
    if (found?.id) {
      existingFileId = found.id;
      syncJsonFileIdCache.set(cacheKey, existingFileId);
    }
  }

  const payload: DriveWorkspaceIndexPayload = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    customTemplates
  };

  return await upsertDriveJsonFile({
    cacheKey,
    existingFileId,
    parentFolderId: rootSyncFolderId,
    fileName: WORKSPACE_INDEX_FILE_NAME,
    appProperties: {
      omrType: 'workspace_index'
    },
    payload,
    interactive
  });
}

/**
 * Moves a deleted session's `session_data.json` to Google Drive Trash (recoverable for 30 days).
 * Call ONLY after explicit user confirmation in the UI.
 */
export async function trashSessionDataOnDrive(
  sessionId: string,
  interactive: boolean = false
): Promise<boolean> {
  const token = await acquirePrimarySyncToken(interactive);
  if (!token) return false;

  try {
    const found = await findDriveJsonFileByAppProperty(
      `appProperties has { key='omrType' and value='session_data' } and appProperties has { key='sessionId' and value='${escapeDriveQueryValue(sessionId)}' }`,
      interactive
    );
    if (!found?.id) return false;

    const res = await fetchDriveJsonWithRetry(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(found.id)}`,
      t => ({
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${t}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ trashed: true })
      }),
      interactive
    );
    if (res.ok) {
      const uid = auth.currentUser?.uid || 'default';
      syncJsonFileIdCache.delete(`${uid}::session_json::${sessionId}`);
      return true;
    }
    return false;
  } catch (err) {
    console.warn('Could not trash Drive session JSON:', err);
    return false;
  }
}

/**
 * Restores 100% of the signed-in teacher's sessions, custom templates, and graded records
 * from `OMR_Data_Sync` JSON files on their personal Google Drive.
 * Returns null if `interactive === false` and no active Drive access token is in memory.
 */
export async function fetchAllGradingDataFromDrive(
  interactive: boolean = true,
  onProgress?: (info: { current: number; total: number; message: string }) => void,
  options?: { includeArchived?: boolean }
): Promise<{
  sessions: ExamSession[];
  records: GradedRecord[];
  customTemplates: ExamTemplate[];
  hasDriveData: boolean;
  skippedArchivedSessionIds: string[];
} | null> {
  const includeArchived = options?.includeArchived !== false;
  const token = await acquirePrimarySyncToken(interactive);
  if (!token) {
    if (interactive) {
      throw new DriveAuthError(
        'AUTH_REQUIRED',
        'Vui lòng cấp quyền Google Drive cho tài khoản đang đăng nhập để khôi phục dữ liệu.'
      );
    }
    return null;
  }

  const uid = auth.currentUser?.uid || 'default';
  const files: Array<{
    id: string;
    name?: string;
    modifiedTime?: string;
    appProperties?: Record<string, string>;
  }> = [];

  let pageToken: string | undefined;
  do {
    const q = `(appProperties has { key='omrType' and value='session_data' } or appProperties has { key='omrType' and value='workspace_index' }) and trashed = false`;
    const params = new URLSearchParams({
      q,
      fields: 'nextPageToken,files(id,name,modifiedTime,appProperties)',
      orderBy: 'modifiedTime desc',
      pageSize: '100',
      spaces: 'drive'
    });
    if (pageToken) params.set('pageToken', pageToken);

    const res = await fetchDriveJsonWithRetry(
      `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
      t => ({ headers: { Authorization: `Bearer ${t}` } }),
      interactive
    );
    if (!res.ok) {
      await handleDriveResponseError(res, 'Không thể đọc danh sách dữ liệu từ Google Drive.', false);
    }
    const data = await res.json();
    if (Array.isArray(data?.files)) {
      files.push(...data.files);
    }
    pageToken = data?.nextPageToken || undefined;
  } while (pageToken);

  if (files.length === 0) {
    return {
      sessions: [],
      records: [],
      customTemplates: [],
      hasDriveData: false,
      skippedArchivedSessionIds: []
    };
  }

  // Deduplicate by sessionId / workspace_index (keep latest modifiedTime since query is ordered desc)
  let indexFileId: string | null = null;
  const sessionFilesBySessionId = new Map<string, string>();
  const skippedArchivedSessionIds: string[] = [];
  files.forEach(f => {
    if (!f?.id) return;
    const omrType = f.appProperties?.omrType;
    if (omrType === 'workspace_index') {
      if (!indexFileId) {
        indexFileId = f.id;
        syncJsonFileIdCache.set(`${uid}::workspace_index`, f.id);
      }
    } else if (omrType === 'session_data') {
      const sid = f.appProperties?.sessionId || f.id;
      if (!sessionFilesBySessionId.has(sid)) {
        syncJsonFileIdCache.set(`${uid}::session_json::${sid}`, f.id);
        if (!includeArchived && f.appProperties?.isArchived === 'true') {
          skippedArchivedSessionIds.push(sid);
          return;
        }
        sessionFilesBySessionId.set(sid, f.id);
      }
    }
  });

  const sessionFileIds = Array.from(sessionFilesBySessionId.values());
  const totalDownloads = sessionFileIds.length + (indexFileId ? 1 : 0);
  let completed = 0;

  let customTemplates: ExamTemplate[] = [];
  if (indexFileId) {
    onProgress?.({
      current: completed,
      total: totalDownloads,
      message: 'Đang tải cấu hình mẫu phiếu từ Google Drive...'
    });
    const idxData = await downloadDriveJsonFile<DriveWorkspaceIndexPayload>(indexFileId, interactive);
    if (idxData && Array.isArray(idxData.customTemplates)) {
      customTemplates = idxData.customTemplates.filter(t => t && t.id && !t.isPreset);
    }
    completed++;
  }

  const sessionsMap = new Map<string, ExamSession>();
  const recordsMap = new Map<string, GradedRecord>();
  const CONCURRENCY = 5;
  let cursor = 0;

  const worker = async () => {
    while (cursor < sessionFileIds.length) {
      const fileId = sessionFileIds[cursor++];
      const payload = await downloadDriveJsonFile<DriveSessionSyncPayload>(fileId, interactive);
      completed++;
      onProgress?.({
        current: completed,
        total: totalDownloads,
        message: `Đang tải dữ liệu đợt chấm từ Google Drive (${completed}/${totalDownloads})...`
      });
      if (payload?.session?.id) {
        sessionsMap.set(payload.session.id, {
          ...payload.session,
          updatedAt: payload.session.updatedAt || payload.updatedAt,
          syncStatus: 'synced'
        });
      }
      if (Array.isArray(payload?.records)) {
        payload.records.forEach(r => {
          if (r?.id) {
            recordsMap.set(r.id, { ...r, syncedToCloud: true, syncStatus: 'synced' });
          }
        });
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, sessionFileIds.length) }, () => worker())
  );

  return {
    sessions: Array.from(sessionsMap.values()),
    records: Array.from(recordsMap.values()),
    customTemplates,
    hasDriveData:
      sessionsMap.size > 0 ||
      recordsMap.size > 0 ||
      customTemplates.length > 0 ||
      skippedArchivedSessionIds.length > 0,
    skippedArchivedSessionIds
  };
}

/**
 * Lazily fetches a single session's `session_data.json` from Google Drive on demand
 * (used when the teacher opens an archived session or historical academic year).
 */
export async function fetchSingleSessionDataFromDrive(
  sessionId: string,
  interactive: boolean = false
): Promise<{ session?: ExamSession; records: GradedRecord[] } | null> {
  if (!sessionId) return null;
  const token = await acquirePrimarySyncToken(interactive);
  if (!token) return null;

  const uid = auth.currentUser?.uid || 'default';
  const cacheKey = `${uid}::session_json::${sessionId}`;
  let fileId: string | null = syncJsonFileIdCache.get(cacheKey) || null;
  if (!fileId) {
    const found = await findDriveJsonFileByAppProperty(
      `appProperties has { key='omrType' and value='session_data' } and appProperties has { key='sessionId' and value='${escapeDriveQueryValue(sessionId)}' }`,
      interactive
    );
    if (found?.id) {
      fileId = found.id;
      syncJsonFileIdCache.set(cacheKey, fileId);
    }
  }
  if (!fileId) return null;

  const payload = await downloadDriveJsonFile<DriveSessionSyncPayload>(fileId, interactive);
  if (!payload) return null;

  const records: GradedRecord[] = Array.isArray(payload.records)
    ? payload.records
        .filter(r => Boolean(r?.id))
        .map(r => ({ ...r, syncedToCloud: true, syncStatus: 'synced' as const }))
    : [];

  return {
    session: payload.session
      ? {
          ...payload.session,
          updatedAt: payload.session.updatedAt || payload.updatedAt,
          syncStatus: 'synced'
        }
      : undefined,
    records
  };
}

/**
 * Verifies live connectivity to the signed-in teacher's Google Drive account for OMR_Data_Sync.
 */
export async function testDriveSyncConnection(
  interactive: boolean = true
): Promise<{ ok: boolean; offline?: boolean; email?: string; message?: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, offline: true, message: 'Thiết bị đang ngoại tuyến (Offline).' };
  }
  try {
    const token = await acquirePrimarySyncToken(interactive);
    if (!token) {
      return {
        ok: false,
        message: 'Chưa cấp quyền Google Drive. Hãy bấm "Kiểm tra" hoặc "Đồng Bộ Lên Drive" để xác nhận quyền.'
      };
    }
    const res = await fetchDriveJsonWithRetry(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
      t => ({ headers: { Authorization: `Bearer ${t}` } }),
      interactive
    );
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      return {
        ok: false,
        message: errBody?.error?.message || 'Không thể kết nối tới Google Drive.'
      };
    }
    const data = await res.json();
    return {
      ok: true,
      email: data?.user?.emailAddress || auth.currentUser?.email || undefined
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err?.message || 'Không thể kết nối tới Google Drive.'
    };
  }
}

export function hasActiveDriveSyncToken(): boolean {
  return Boolean(getPrimaryAccessToken());
}

export function isDriveSyncAuthError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DriveAuthError) return true;
  const anyErr = err as { name?: string; code?: string; message?: string };
  if (anyErr.name === 'DriveSyncAuthError' || anyErr.name === 'DriveAuthError') return true;
  if (anyErr.code === 'AUTH_REQUIRED' || anyErr.code === 'PERMISSION_REQUIRED') return true;
  const msg = String(anyErr.message || '').toLowerCase();
  return (
    msg.includes('cấp quyền google drive') ||
    msg.includes('phiên google drive đã hết hạn') ||
    msg.includes('auth_required')
  );
}

// ============================================================================
// PERSISTENT ACCOUNT-SCOPED AUTO-SYNC QUEUE (LOCALSTORAGE)
// ============================================================================

export interface SyncQueueItem {
  key: string;
  kind: 'record' | 'session';
  id: string;
  sessionId: string;
  enqueuedAt: string;
  syncVersion: number;
  attempts: number;
  lastError?: string;
}

function getSyncQueueStorageKey(accountKey: string): string {
  return `omr_acct::${(accountKey || 'guest').trim().toLowerCase()}::sync_queue_v1`;
}

export function makeSyncQueueKey(kind: 'record' | 'session', id: string): string {
  return `${kind}:${id}`;
}

export function loadSyncQueue(accountKey: string): SyncQueueItem[] {
  if (!accountKey || accountKey === 'guest') return [];
  try {
    const raw = localStorage.getItem(getSyncQueueStorageKey(accountKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SyncQueueItem =>
        Boolean(item && typeof item.key === 'string' && typeof item.id === 'string' && (item.kind === 'record' || item.kind === 'session'))
    );
  } catch {
    return [];
  }
}

export function saveSyncQueue(accountKey: string, items: SyncQueueItem[]): void {
  if (!accountKey || accountKey === 'guest') return;
  try {
    const key = getSyncQueueStorageKey(accountKey);
    if (items.length === 0) {
      localStorage.removeItem(key);
    } else {
      // Keep localStorage mirror bounded safely while full large queues persist in IndexedDB
      localStorage.setItem(key, JSON.stringify(items.slice(-2000)));
    }
  } catch (err) {
    console.warn('Could not persist sync queue mirror to localStorage:', err);
  }
}

export function enqueueSyncItem(
  accountKey: string,
  input: { kind: 'record' | 'session'; id: string; sessionId: string; syncVersion?: number }
): SyncQueueItem[] {
  if (!accountKey || accountKey === 'guest' || !input.id) return [];
  const current = loadSyncQueue(accountKey);
  const key = makeSyncQueueKey(input.kind, input.id);
  const idx = current.findIndex(item => item.key === key);
  const nextItem: SyncQueueItem = {
    key,
    kind: input.kind,
    id: input.id,
    sessionId: input.sessionId || input.id,
    enqueuedAt: new Date().toISOString(),
    syncVersion: typeof input.syncVersion === 'number' && Number.isFinite(input.syncVersion) ? input.syncVersion : 1,
    attempts: idx >= 0 ? current[idx].attempts : 0
  };
  const updated =
    idx >= 0
      ? current.map((item, i) => (i === idx ? nextItem : item))
      : [...current, nextItem];
  saveSyncQueue(accountKey, updated);
  return updated;
}

export function removeSyncQueueKeys(accountKey: string, keys: string[]): SyncQueueItem[] {
  if (!accountKey || accountKey === 'guest' || keys.length === 0) {
    return loadSyncQueue(accountKey);
  }
  const removeSet = new Set(keys);
  const updated = loadSyncQueue(accountKey).filter(item => !removeSet.has(item.key));
  saveSyncQueue(accountKey, updated);
  return updated;
}

export function markSyncQueueError(
  accountKey: string,
  keys: string[],
  errorMsg: string
): SyncQueueItem[] {
  if (!accountKey || accountKey === 'guest' || keys.length === 0) {
    return loadSyncQueue(accountKey);
  }
  const targetSet = new Set(keys);
  const updated = loadSyncQueue(accountKey).map(item =>
    targetSet.has(item.key)
      ? { ...item, attempts: item.attempts + 1, lastError: errorMsg.slice(0, 200) }
      : item
  );
  saveSyncQueue(accountKey, updated);
  return updated;
}


