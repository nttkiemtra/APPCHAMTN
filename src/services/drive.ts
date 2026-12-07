import {
  clearCachedAccessToken,
  clearDriveAccessToken,
  getAccessToken,
  getDriveAccessToken
} from './firebase';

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
