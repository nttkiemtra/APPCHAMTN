import { getAccessToken } from './firebase';

export interface DriveUploadResult {
  id: string;
  name: string;
  webViewLink?: string;
}

export async function createDriveFolder(folderName: string): Promise<string> {
  const token = await getAccessToken();
  if (!token) throw new Error('Chưa đăng nhập Google hoặc chưa có quyền truy cập Google Drive');

  const metadata = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
  };

  const response = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Không thể tạo thư mục trên Google Drive');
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
  const token = await getAccessToken();
  if (!token) throw new Error('Chưa đăng nhập Google hoặc chưa có quyền truy cập Google Drive');

  const metadata: any = {
    name: fileName,
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const boundary = '-------314159265358979323846';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  let body: any;
  if (typeof content === 'string') {
    body = delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${mimeType}\r\n\r\n` +
      content +
      closeDelimiter;
  } else {
    // Blob handling with multipart
    const metaBlob = new Blob([
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${mimeType}\r\n\r\n`
    ], { type: 'text/plain' });

    const closeBlob = new Blob([closeDelimiter], { type: 'text/plain' });
    body = new Blob([metaBlob, content, closeBlob], { type: `multipart/related; boundary=${boundary}` });
  }

  const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Lỗi tải tệp lên Google Drive');
  }

  return await response.json();
}
