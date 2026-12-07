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
import { GradedRecord } from '../types';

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

export function clearSyncFolderCache() {
  syncFolderIdByUid.clear();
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

/**
 * Checks whether root folder "OMR_Data_Sync" exists on the signed-in user's Google Drive,
 * creating it automatically if absent, and caches folderId per user UID.
 */
export async function getOrCreateSyncFolder(interactive: boolean = true): Promise<string> {
  const uid = auth.currentUser?.uid || 'default';
  const cached = syncFolderIdByUid.get(uid);
  if (cached) return cached;

  const queryFolder = async (token: string): Promise<Response> => {
    const q = `'root' in parents and name = '${escapeDriveQueryValue(OMR_SYNC_FOLDER_NAME)}' and mimeType = '${DRIVE_FOLDER_MIME}' and trashed = false`;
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
  let listRes = await queryFolder(token);

  if (!listRes.ok) {
    const errBody = await listRes.json().catch(() => ({}));
    if (isDriveAuthFailureStatus(listRes.status, errBody)) {
      invalidatePrimaryAccessToken();
      if (!interactive) {
        throw new DriveAuthError('AUTH_REQUIRED', 'Phiên Google Drive đã hết hạn.');
      }
      token = await requirePrimarySyncToken(true);
      listRes = await queryFolder(token);
    } else {
      throw new Error(errBody?.error?.message || `Không thể tìm thư mục ${OMR_SYNC_FOLDER_NAME} trên Google Drive.`);
    }
  }

  if (!listRes.ok) {
    await handleDriveResponseError(
      listRes,
      `Không thể kiểm tra thư mục ${OMR_SYNC_FOLDER_NAME} trên Google Drive.`,
      false
    );
  }

  const listData = await listRes.json();
  const existingId: string | undefined = listData?.files?.[0]?.id;
  if (existingId) {
    syncFolderIdByUid.set(uid, existingId);
    return existingId;
  }

  // Create OMR_Data_Sync folder at root
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: OMR_SYNC_FOLDER_NAME,
      mimeType: DRIVE_FOLDER_MIME,
      parents: ['root']
    })
  });

  if (!createRes.ok) {
    await handleDriveResponseError(
      createRes,
      `Không thể tạo thư mục ${OMR_SYNC_FOLDER_NAME} trên Google Drive.`,
      false
    );
  }

  const created = await createRes.json();
  const newFolderId: string = created.id;
  syncFolderIdByUid.set(uid, newFolderId);
  return newFolderId;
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
 * Uploads a compressed JPEG exam image into OMR_Data_Sync on the signed-in user's Google Drive,
 * returning the newly assigned Drive fileId.
 */
export async function uploadExamImageToSyncDrive(
  record: GradedRecord,
  imageBlob: Blob,
  folderId: string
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

    return fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`
        },
        body
      }
    );
  };

  const uid = auth.currentUser?.uid || 'default';
  let activeFolderId = folderId;
  let token = await requirePrimarySyncToken(true);
  let res = await sendUpload(token, activeFolderId);

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    if (isDriveAuthFailureStatus(res.status, errBody)) {
      invalidatePrimaryAccessToken();
      token = await requirePrimarySyncToken(true);
      res = await sendUpload(token, activeFolderId);
    } else if (res.status === 404) {
      // Folder may have been deleted manually on Drive; recreate once
      syncFolderIdByUid.delete(uid);
      activeFolderId = await getOrCreateSyncFolder(true);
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
    fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId.trim())}?alt=media&acknowledgeAbuse=true`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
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

