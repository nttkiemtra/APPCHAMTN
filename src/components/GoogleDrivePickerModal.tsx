import React, { useEffect, useState, useCallback } from 'react';
import {
  X,
  Folder,
  FileText,
  Image as ImageIcon,
  Search,
  ChevronRight,
  ArrowLeft,
  RefreshCw,
  Check,
  Cloud,
  Clock,
  Users,
  HardDrive,
  AlertTriangle,
  Loader2,
  Download,
  ArrowLeftRight,
  FolderKanban
} from 'lucide-react';
import {
  DriveAuthError,
  DriveBrowseMode,
  DriveItem,
  SharedDriveInfo,
  downloadDriveFileAsFile,
  isDriveFolder,
  isDrivePdf,
  listDriveItems,
  listSharedDrives
} from '../services/drive';
import {
  DriveAccountInfo,
  connectDriveAccount,
  getDriveAccountInfo
} from '../services/firebase';
import { Language } from '../types';

interface BreadcrumbEntry {
  id: string;
  name: string;
}

interface GoogleDrivePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onFilesSelected: (files: File[]) => void;
  language: Language;
  appendMode?: boolean;
}

function formatFileSize(sizeStr?: string): string {
  const bytes = Number(sizeStr);
  if (!bytes || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatModifiedDate(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  } catch {
    return '';
  }
}

export const GoogleDrivePickerModal: React.FC<GoogleDrivePickerModalProps> = ({
  isOpen,
  onClose,
  onFilesSelected,
  language,
  appendMode = false
}) => {
  const isVi = language === 'vi';
  const [mode, setMode] = useState<DriveBrowseMode>('recent');
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbEntry[]>([
    { id: 'root', name: 'Drive của tôi' }
  ]);
  const [activeSharedDriveId, setActiveSharedDriveId] = useState<string | null>(null);
  const [sharedDrives, setSharedDrives] = useState<SharedDriveInfo[]>([]);
  const [driveAccount, setDriveAccount] = useState<DriveAccountInfo | null>(null);
  const [accountVersion, setAccountVersion] = useState(0);

  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [items, setItems] = useState<DriveItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [needsDriveAuth, setNeedsDriveAuth] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const [selectedMap, setSelectedMap] = useState<Record<string, DriveItem>>({});
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<string>('');
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] || { id: 'root', name: 'Drive của tôi' };

  const loadFiles = useCallback(
    async (opts?: {
      targetMode?: DriveBrowseMode;
      targetFolderId?: string;
      targetDriveId?: string | null;
      targetSearch?: string;
      pageToken?: string;
      append?: boolean;
    }) => {
      const m = opts?.targetMode ?? mode;
      const fid = opts?.targetFolderId ?? currentFolder.id;
      const did = opts?.targetDriveId !== undefined ? opts.targetDriveId : activeSharedDriveId;
      const sq = opts?.targetSearch ?? activeSearch;
      const append = Boolean(opts?.append);

      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setErrorMsg(null);
      setDriveAccount(getDriveAccountInfo());

      try {
        // When on "Bộ nhớ dùng chung" root without search, list Shared Drives themselves
        if (m === 'shared_drives' && !did && !sq.trim()) {
          const drives = await listSharedDrives();
          setSharedDrives(drives);
          setItems([]);
          setNextPageToken(undefined);
          setNeedsDriveAuth(false);
          setAuthNotice(null);
          return;
        }

        const res = await listDriveItems({
          mode: m,
          folderId: fid,
          driveId: did || undefined,
          searchQuery: sq,
          pageToken: opts?.pageToken
        });
        setNeedsDriveAuth(false);
        setAuthNotice(null);
        setItems(prev => (append ? [...prev, ...res.files] : res.files));
        setNextPageToken(res.nextPageToken);
      } catch (err: any) {
        if (err instanceof DriveAuthError) {
          setNeedsDriveAuth(true);
          setAuthNotice(err.message);
          setItems([]);
          setSharedDrives([]);
          setNextPageToken(undefined);
        } else {
          setErrorMsg(err?.message || 'Không thể kết nối Google Drive lúc này.');
        }
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [mode, currentFolder.id, activeSharedDriveId, activeSearch]
  );

  // Load whenever modal opens, account switches, or browse context changes
  useEffect(() => {
    if (!isOpen) return;
    setDriveAccount(getDriveAccountInfo());
    void loadFiles();
  }, [isOpen, mode, currentFolder.id, activeSharedDriveId, activeSearch, accountVersion]);

  // Reset transient selection when modal closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedMap({});
      setDownloadProgress('');
      setDownloadPercent(null);
      setIsDownloading(false);
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedItems: DriveItem[] = Object.values(selectedMap);

  const handleSwitchMode = (nextMode: DriveBrowseMode) => {
    setMode(nextMode);
    setActiveSharedDriveId(null);
    setActiveSearch('');
    setSearchInput('');
    setBreadcrumbs([
      {
        id: 'root',
        name:
          nextMode === 'shared'
            ? isVi
              ? 'Được chia sẻ'
              : 'Shared with me'
            : nextMode === 'shared_drives'
              ? isVi
                ? 'Bộ nhớ dùng chung'
                : 'Shared Drives'
              : isVi
                ? 'Drive của tôi'
                : 'My Drive'
      }
    ]);
  };

  const handleOpenSharedDrive = (drive: SharedDriveInfo) => {
    setActiveSharedDriveId(drive.id);
    setBreadcrumbs([
      { id: 'root', name: isVi ? 'Bộ nhớ dùng chung' : 'Shared Drives' },
      { id: drive.id, name: drive.name }
    ]);
    setActiveSearch('');
    setSearchInput('');
  };

  const handleOpenFolder = (folder: DriveItem) => {
    const targetId = folder.shortcutDetails?.targetId || folder.id;
    if (mode === 'recent') {
      setMode('my_drive');
      setActiveSharedDriveId(null);
      setBreadcrumbs([
        { id: 'root', name: isVi ? 'Drive của tôi' : 'My Drive' },
        { id: targetId, name: folder.name }
      ]);
    } else {
      setBreadcrumbs(prev => [...prev, { id: targetId, name: folder.name }]);
    }
    setActiveSearch('');
    setSearchInput('');
  };

  const handleBreadcrumbClick = (idx: number) => {
    if (mode === 'shared_drives' && idx === 0) {
      setActiveSharedDriveId(null);
    }
    setBreadcrumbs(prev => prev.slice(0, idx + 1));
    setActiveSearch('');
    setSearchInput('');
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveSearch(searchInput.trim());
  };

  const toggleSelectFile = (item: DriveItem) => {
    setSelectedMap(prev => {
      const next = { ...prev };
      if (next[item.id]) {
        delete next[item.id];
      } else {
        next[item.id] = item;
      }
      return next;
    });
  };

  // Switch or connect to ANY Google Drive account without signing out the teacher's main app session
  const handleConnectOrSwitchDrive = async () => {
    setIsConnecting(true);
    setErrorMsg(null);
    try {
      const res = await connectDriveAccount();
      if (res.error || !res.accessToken) {
        if (!res.popupBlocked && res.error) {
          setErrorMsg(res.error);
        }
        return;
      }
      setDriveAccount(res.account || getDriveAccountInfo());
      setNeedsDriveAuth(false);
      setAuthNotice(null);
      setSelectedMap({});
      setActiveSharedDriveId(null);
      setActiveSearch('');
      setSearchInput('');
      setBreadcrumbs([
        {
          id: 'root',
          name:
            mode === 'shared'
              ? isVi
                ? 'Được chia sẻ'
                : 'Shared with me'
              : mode === 'shared_drives'
                ? isVi
                  ? 'Bộ nhớ dùng chung'
                  : 'Shared Drives'
                : isVi
                  ? 'Drive của tôi'
                  : 'My Drive'
        }
      ]);
      setAccountVersion(v => v + 1);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể kết nối Google Drive.');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDownloadAndOpen = async (itemsToDownload: DriveItem[]) => {
    if (itemsToDownload.length === 0 || isDownloading) return;
    setIsDownloading(true);
    setErrorMsg(null);
    setDownloadPercent(0);
    const downloadedFiles: File[] = [];

    try {
      for (let i = 0; i < itemsToDownload.length; i++) {
        const item = itemsToDownload[i];
        const prefix = isVi
          ? `Đang tải từ Drive (${i + 1}/${itemsToDownload.length}): "${item.name}"`
          : `Downloading (${i + 1}/${itemsToDownload.length}): "${item.name}"`;
        setDownloadProgress(`${prefix}...`);

        const file = await downloadDriveFileAsFile(item, ({ loadedBytes, totalBytes }) => {
          const loadedMb = (loadedBytes / (1024 * 1024)).toFixed(1);
          if (totalBytes && totalBytes > 0) {
            const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);
            const fileRatio = Math.min(1, loadedBytes / totalBytes);
            const overallPct = Math.round(((i + fileRatio) / itemsToDownload.length) * 100);
            setDownloadPercent(overallPct);
            setDownloadProgress(`${prefix} — ${loadedMb}/${totalMb} MB (${Math.round(fileRatio * 100)}%)`);
          } else {
            setDownloadProgress(`${prefix} — ${loadedMb} MB...`);
          }
        });

        downloadedFiles.push(file);
        setDownloadPercent(Math.round(((i + 1) / itemsToDownload.length) * 100));
      }

      onFilesSelected(downloadedFiles);
      onClose();
    } catch (err: any) {
      if (err instanceof DriveAuthError) {
        setNeedsDriveAuth(true);
        setAuthNotice(err.message);
      } else {
        setErrorMsg(err?.message || 'Không thể tải tệp từ Google Drive.');
      }
    } finally {
      setIsDownloading(false);
      setDownloadProgress('');
      setDownloadPercent(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={e => {
        if (e.target === e.currentTarget && !isDownloading) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 sm:px-5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {appendMode
                  ? isVi
                    ? 'Thêm PDF / Ảnh từ Google Drive'
                    : 'Add PDF / Images from Google Drive'
                  : isVi
                    ? 'Mở Tệp PDF / Ảnh từ Google Drive'
                    : 'Open PDF / Images from Google Drive'}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {isVi
                  ? 'Chọn 1 hoặc nhiều tệp PDF, ảnh bài làm lưu trên Drive để chấm OMR trực tiếp'
                  : 'Select one or more PDF/image exam sheets from Google Drive'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isDownloading}
            className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition disabled:opacity-40 shrink-0"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Connected Google Drive Account Bar + Switch Drive Account Button */}
        {!needsDriveAuth && (
          <div className="shrink-0 px-4 py-2 sm:px-5 bg-blue-50/70 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {driveAccount?.photoURL ? (
                <img
                  src={driveAccount.photoURL}
                  alt={driveAccount.email}
                  className="w-6 h-6 rounded-full border border-blue-200 shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {(driveAccount?.email || 'G')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0 text-xs">
                <span className="text-slate-500">{isVi ? 'Đang mở Drive: ' : 'Connected Drive: '}</span>
                <strong className="text-blue-900 truncate">
                  {driveAccount?.email || (isVi ? 'Tài khoản Google hiện tại' : 'Current Google account')}
                </strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleConnectOrSwitchDrive()}
              disabled={isConnecting || isDownloading}
              className="min-h-[40px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl sm:rounded-lg text-xs font-bold bg-white hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 shadow-2xs transition shrink-0 disabled:opacity-50"
              title={
                isVi
                  ? 'Chọn một tài khoản Gmail / Google Drive khác mà không làm đăng xuất ứng dụng'
                  : 'Switch to another Google Drive account without signing out of the app'
              }
            >
              {isConnecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ArrowLeftRight className="w-3.5 h-3.5" />
              )}
              <span>{isVi ? 'Đổi Drive khác' : 'Switch Drive'}</span>
            </button>
          </div>
        )}

        {/* Navigation Tabs & Search */}
        {!needsDriveAuth && (
          <div className="shrink-0 px-4 py-2.5 sm:px-5 border-b border-slate-200 space-y-2 bg-white">
            <div className="flex items-center justify-between gap-2">
              <div className="flex-1 min-w-0 overflow-x-auto no-scrollbar">
                <div className="inline-flex bg-slate-100 p-1 rounded-xl gap-1 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('recent')}
                    className={`min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      mode === 'recent'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{isVi ? 'Gần đây' : 'Recent'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('my_drive')}
                    className={`min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      mode === 'my_drive'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <HardDrive className="w-3.5 h-3.5 shrink-0" />
                    <span>{isVi ? 'Drive của tôi' : 'My Drive'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('shared_drives')}
                    className={`min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      mode === 'shared_drives'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                    <span>{isVi ? 'Bộ nhớ chung' : 'Shared Drives'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('shared')}
                    className={`min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      mode === 'shared'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>{isVi ? 'Được chia sẻ' : 'Shared'}</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void loadFiles()}
                disabled={isLoading || isDownloading}
                className="min-h-[40px] sm:min-h-[34px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl sm:rounded-lg text-xs font-semibold text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 border border-slate-200 transition disabled:opacity-50 shrink-0"
                title={isVi ? 'Tải lại danh sách' : 'Refresh'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{isVi ? 'Làm mới' : 'Refresh'}</span>
              </button>
            </div>

            <form onSubmit={handleSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  placeholder={
                    isVi
                      ? 'Tìm kiếm tên tệp PDF hoặc ảnh trên Google Drive...'
                      : 'Search PDF or image files in Google Drive...'
                  }
                  className="w-full min-h-[42px] sm:min-h-[36px] pl-9 pr-10 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setActiveSearch('');
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="min-h-[42px] sm:min-h-[36px] px-4 sm:px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition shrink-0"
              >
                {isVi ? 'Tìm' : 'Search'}
              </button>
            </form>

            {/* Folder Breadcrumbs */}
            {mode !== 'recent' && !activeSearch && (
              <div className="flex items-center gap-1 text-xs text-slate-600 overflow-x-auto pb-0.5">
                {breadcrumbs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleBreadcrumbClick(breadcrumbs.length - 2)}
                    className="p-1 rounded-md hover:bg-slate-100 text-slate-600 mr-0.5 shrink-0"
                    title="Quay lại thư mục trước"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                )}
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={`${crumb.id}_${idx}`}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                    <button
                      type="button"
                      onClick={() => handleBreadcrumbClick(idx)}
                      className={`px-1.5 py-0.5 rounded-md truncate max-w-[180px] transition ${
                        idx === breadcrumbs.length - 1
                          ? 'font-bold text-indigo-700 bg-indigo-50'
                          : 'hover:bg-slate-100 font-medium'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Sticky Error / Download Progress Banner */}
        {(errorMsg || isDownloading) && (
          <div className="shrink-0 px-4 pt-3 sm:px-5 space-y-2 bg-slate-50/40">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span className="flex-1">{errorMsg}</span>
              </div>
            )}
            {isDownloading && (
              <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-bold min-w-0">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
                    <span className="truncate">{downloadProgress || (isVi ? 'Đang tải tệp từ Google Drive...' : 'Downloading from Google Drive...')}</span>
                  </span>
                  {downloadPercent !== null && (
                    <span className="font-black text-indigo-700 tabular-nums shrink-0">{downloadPercent}%</span>
                  )}
                </div>
                {downloadPercent !== null && (
                  <div className="w-full h-1.5 bg-indigo-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all duration-200"
                      style={{ width: `${Math.max(4, downloadPercent)}%` }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Main Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-5 bg-slate-50/40">

          {needsDriveAuth ? (
            <div className="py-10 px-4 text-center max-w-md mx-auto space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                <Cloud className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h4 className="text-base font-bold text-slate-900">
                  {isVi ? 'Chọn tài khoản Google Drive để mở tệp' : 'Choose a Google Drive account'}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {authNotice ||
                    (isVi
                      ? 'Bạn có thể chọn bất kỳ tài khoản Gmail / Google Drive nào chứa bài làm của học sinh mà không ảnh hưởng đến tài khoản đang đăng nhập chấm bài.'
                      : 'Choose any Google Drive account containing student exam files without affecting your current app sign-in.')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleConnectOrSwitchDrive()}
                disabled={isConnecting}
                className="inline-flex items-center justify-center gap-2.5 px-5 py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl shadow-xs font-bold text-sm transition disabled:opacity-60"
              >
                {isConnecting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>
                  {isConnecting
                    ? isVi
                      ? 'Đang kết nối...'
                      : 'Connecting...'
                    : isVi
                      ? 'Chọn tài khoản Google Drive'
                      : 'Choose Google Drive account'}
                </span>
              </button>
            </div>
          ) : isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              <span className="text-xs font-medium">
                {isVi ? 'Đang tải danh sách tệp từ Google Drive...' : 'Loading Google Drive files...'}
              </span>
            </div>
          ) : mode === 'shared_drives' && !activeSharedDriveId && !activeSearch ? (
            sharedDrives.length === 0 ? (
              <div className="py-14 text-center space-y-2 text-slate-500">
                <FolderKanban className="w-10 h-10 mx-auto text-slate-300" />
                <p className="text-sm font-semibold text-slate-700">
                  {isVi
                    ? 'Tài khoản này chưa có Bộ nhớ dùng chung (Shared Drive)'
                    : 'No Shared Drives found for this account'}
                </p>
                <p className="text-xs text-slate-400">
                  {isVi
                    ? 'Bạn có thể bấm "Đổi Drive khác" ở thanh trên để mở Google Drive của tài khoản Gmail khác.'
                    : 'Click "Switch Drive" above to browse a different Google account.'}
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {sharedDrives.map(sd => (
                  <div
                    key={sd.id}
                    onClick={() => handleOpenSharedDrive(sd)}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border bg-white hover:bg-indigo-50/50 border-slate-200 hover:border-indigo-300 cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                        <FolderKanban className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-slate-800 truncate">{sd.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {isVi ? 'Bộ nhớ dùng chung' : 'Shared Drive'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                ))}
              </div>
            )
          ) : items.length === 0 ? (
            <div className="py-14 text-center space-y-2 text-slate-500">
              <Folder className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">
                {activeSearch
                  ? isVi
                    ? `Không tìm thấy tệp PDF hoặc ảnh nào khớp "${activeSearch}"`
                    : `No PDF or image files match "${activeSearch}"`
                  : isVi
                    ? 'Thư mục này chưa có tệp PDF hoặc ảnh nào'
                    : 'No PDF or image files found here'}
              </p>
              <p className="text-xs text-slate-400">
                {isVi
                  ? 'Chỉ hiển thị thư mục, tệp PDF (.pdf) và tệp ảnh phiếu bài làm.'
                  : 'Only folders, PDF files, and exam sheet images are shown.'}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {items.map(item => {
                const folder = isDriveFolder(item);
                const pdf = isDrivePdf(item);
                const isSelected = Boolean(selectedMap[item.id]);

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (isDownloading) return;
                      if (folder) {
                        handleOpenFolder(item);
                      } else {
                        toggleSelectFile(item);
                      }
                    }}
                    onDoubleClick={() => {
                      if (isDownloading) return;
                      if (!folder) {
                        void handleDownloadAndOpen([item]);
                      }
                    }}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border cursor-pointer transition select-none ${
                      folder
                        ? 'bg-white hover:bg-amber-50/50 border-slate-200 hover:border-amber-300'
                        : isSelected
                          ? 'bg-indigo-50 border-indigo-400 shadow-2xs'
                          : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-indigo-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {!folder && (
                        <div
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                            isSelected
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                      )}

                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          folder
                            ? 'bg-amber-100 text-amber-700'
                            : pdf
                              ? 'bg-rose-100 text-rose-600'
                              : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {folder ? (
                          <Folder className="w-5 h-5" />
                        ) : pdf ? (
                          <FileText className="w-5 h-5" />
                        ) : (
                          <ImageIcon className="w-5 h-5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                          {item.name}
                        </p>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                          <span className="font-medium">
                            {folder ? (isVi ? 'Thư mục' : 'Folder') : pdf ? 'PDF' : isVi ? 'Ảnh' : 'Image'}
                          </span>
                          {!folder && item.size && (
                            <>
                              <span>•</span>
                              <span>{formatFileSize(item.size)}</span>
                            </>
                          )}
                          {item.modifiedTime && (
                            <>
                              <span>•</span>
                              <span>{formatModifiedDate(item.modifiedTime)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {folder ? (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          void handleDownloadAndOpen([item]);
                        }}
                        disabled={isDownloading}
                        className="min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 transition shrink-0 disabled:opacity-50"
                      >
                        {isVi ? 'Mở ngay' : 'Open'}
                      </button>
                    )}
                  </div>
                );
              })}

              {nextPageToken && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => void loadFiles({ pageToken: nextPageToken, append: true })}
                    disabled={isLoadingMore}
                    className="min-h-[40px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition disabled:opacity-50"
                  >
                    {isLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isVi ? 'Tải thêm tệp' : 'Load more'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-4 py-3 sm:px-5 border-t border-slate-200 bg-white flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2">
          <div className="text-xs text-slate-600 min-w-0 truncate flex-1">
            {isDownloading ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span className="truncate">{downloadProgress}</span>
              </span>
            ) : selectedItems.length > 0 ? (
              <span>
                {isVi ? 'Đã chọn' : 'Selected'}{' '}
                <strong className="text-indigo-700">{selectedItems.length}</strong>{' '}
                {isVi ? 'tệp' : 'file(s)'}
              </span>
            ) : (
              <span className="text-slate-400">
                {isVi
                  ? 'Nhấn chọn tệp PDF/Ảnh hoặc bấm "Mở ngay" để tải về chấm bài'
                  : 'Select PDF/Image files or click Open'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isDownloading}
              className="min-h-[42px] sm:min-h-[36px] px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 border border-slate-200 transition disabled:opacity-50"
            >
              {isVi ? 'Đóng' : 'Cancel'}
            </button>
            {!needsDriveAuth && (
              <button
                type="button"
                onClick={() => void handleDownloadAndOpen(selectedItems)}
                disabled={selectedItems.length === 0 || isDownloading}
                className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs transition disabled:opacity-40"
              >
                {isDownloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {isDownloading
                    ? isVi
                      ? 'Đang tải...'
                      : 'Downloading...'
                    : isVi
                      ? `Mở & Chấm (${selectedItems.length})`
                      : `Open & Grade (${selectedItems.length})`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
