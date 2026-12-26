import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Header } from './components/Header';
import { NavigationTabs, TabType } from './components/NavigationTabs';
import { ScannerTab } from './components/ScannerTab';
import { HistoryTab } from './components/HistoryTab';
import { AnalyticsTab } from './components/AnalyticsTab';
import { TemplatesTab } from './components/TemplatesTab';
import { AnswerKeysTab } from './components/AnswerKeysTab';
import { SecurityTab } from './components/SecurityTab';
import { MembersTab } from './components/MembersTab';
import { StudentScorecardModal } from './components/StudentScorecardModal';
import { RegradeRecordModal } from './components/RegradeRecordModal';
import { NewSessionModal } from './components/NewSessionModal';
import { SessionArchiveModal } from './components/SessionArchiveModal';
import { SessionLockModal } from './components/SessionLockModal';
import { RosterImportModal } from './components/RosterImportModal';
import { UserGuideModal } from './components/UserGuideModal';
import {
  TemplateOverride,
  applyTemplateOverrides,
  deleteTemplateOverride,
  fetchTemplateOverridesFromCloud,
  isSuperAdminEmail,
  loadLocalTemplateOverrides,
  saveTemplateOverride
} from './services/templateOverrideService';
import {
  RosterEntry,
  loadSessionRoster,
  saveSessionRoster,
  clearSessionRoster,
  applyRosterToRecords,
  matchStudentFromRoster
} from './services/rosterService';
import {
  AnswerKeyData,
  CloudSyncProgressInfo,
  ExamSession,
  ExamTemplate,
  GradedRecord,
  Language,
  UserProfile,
  AppMember,
  MemberAuthStatus,
  SessionScoringConfig
} from './types';
import {
  fetchMembersFromCloud,
  checkMemberAccess,
  calculateDaysRemaining,
  DEFAULT_MEMBERS,
  ROOT_ADMIN_EMAIL,
  SUPPORT_CONTACT_EMAIL
} from './services/memberService';
import {
  AlertTriangle,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
  CheckCircle,
  X,
  ChevronLeft,
  ChevronRight,
  Camera,
  HardDrive
} from 'lucide-react';
import {
  DEFAULT_ANSWER_KEYS,
  DEFAULT_TEMPLATES,
  createInitialSessionAnswerKeys,
  extractTemplateScoringConfig,
  mergeTemplateWithScoring,
  applyScoringToAnswerKeyMap,
  parseClassListInput,
  mergeClassLists,
  isSessionTemplateConfigured
} from './services/omr';
import {
  saveProofImage,
  getProofImage,
  getCleanSheetImage,
  deleteProofImage,
  deleteProofImages,
  clearAllProofImages,
  getAllStoredProofImageIds,
  setActiveImageStoreNamespace,
  migrateLegacyImagesToNamespace,
  compressExamImage
} from './services/imageStore';
import {
  auth,
  initAuth,
  syncSessionToCloud,
  syncSubmissionsBatchToCloud,
  deleteSessionFromCloud,
  deleteSubmissionFromCloud,
  fetchAllUserDataFromCloud,
  fetchSubmissionsForSessionsFromCloud,
  reauthorizePrimaryDriveToken,
  isRunningInEmbeddedIframe,
  DriveSyncAuthError,
  testConnection,
  logout
} from './services/firebase';
import {
  DriveAuthError,
  upsertFileInSyncFolder,
  formatSyncClassFolderName,
  sanitizeDriveFolderName,
  getOrCreateSyncFolder,
  getOrCreateSessionClassSyncFolder,
  uploadExamImageToSyncDrive,
  downloadSyncedExamImageFromDrive,
  syncSessionDataJsonToDrive,
  syncWorkspaceIndexToDrive,
  trashSessionDataOnDrive,
  fetchAllGradingDataFromDrive,
  fetchSingleSessionDataFromDrive,
  clearSyncFolderCache,
  hasActiveDriveSyncToken,
  isDriveSyncAuthError,
  SyncQueueItem,
  loadSyncQueue,
  saveSyncQueue,
  enqueueSyncItem,
  removeSyncQueueKeys,
  markSyncQueueError,
  makeSyncQueueKey
} from './services/drive';
import {
  loadAccountWorkspaceFromIdb,
  syncRecordsDiffToIdb,
  syncSessionsDiffToIdb,
  saveSyncQueueToIdb
} from './services/workspaceDb';
import {
  checkAndAcquireSession,
  forceTakeoverSession,
  startHeartbeat,
  stopHeartbeat,
  subscribeSessionConflict,
  releaseSession,
  getOrCreateDeviceId,
  getDeviceLabel,
  SessionConflictInfo
} from './services/sessionLockService';
import { generateLmsCsv } from './services/lms';
import { exportResultsZip, importArchiveFile } from './services/archiveService';
import { AppDialogHost, appAlert, appConfirm, appToast, appVerifyPin } from './services/dialogService';
import { User } from 'firebase/auth';

const TWO_FA_STORAGE_KEY = 'omr_2fa_settings';

function getSaved2FaForEmail(email?: string): { enabled: boolean; pin?: string } {
  if (!email) return { enabled: false };
  try {
    const raw = localStorage.getItem(TWO_FA_STORAGE_KEY);
    if (!raw) return { enabled: false };
    const map = JSON.parse(raw) as Record<string, { enabled: boolean; pin?: string }>;
    return map[email.trim().toLowerCase()] || { enabled: false };
  } catch {
    return { enabled: false };
  }
}

function save2FaForEmail(email: string | undefined, enabled: boolean, pin?: string): void {
  if (!email) return;
  try {
    const raw = localStorage.getItem(TWO_FA_STORAGE_KEY);
    const map: Record<string, { enabled: boolean; pin?: string }> = raw ? JSON.parse(raw) : {};
    map[email.trim().toLowerCase()] = { enabled, ...(pin ? { pin } : {}) };
    localStorage.setItem(TWO_FA_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

const TEMPLATES_STORAGE_VERSION = 'v10_htm_2026_11_24_add_12_2_2';
const REMOVED_PRESET_IDS = new Set(['tmpl_bgd2025', 'tmpl_quiz20', 'tmpl_4types', 'tmpl_survey40']);

const DEFAULT_SESSIONS: ExamSession[] = [
  {
    id: 'sess_hk1',
    name: 'Đánh giá Giữa HK1',
    className: '9A12',
    classes: ['9A12'],
    subject: 'Tin học',
    templateId: 'tmpl_qm2025',
    defaultCode: '101',
    createdAt: '03/11/2026',
    answerKeys: JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS)),
    answerKeyConfigured: true,
    answerKeysByTemplate: {
      tmpl_qm2025: JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS))
    },
    answerKeyConfiguredByTemplate: {
      tmpl_qm2025: true
    },
    academicYear: '2026 - 2027',
    semester: 'HK1',
    isArchived: false
  },
  {
    id: 'sess_15p',
    name: 'Kiểm tra Thường xuyên 1',
    className: '9A12',
    classes: ['9A12'],
    subject: 'Tin học',
    templateId: 'tmpl_htm_12_2_1_1',
    defaultCode: '101',
    createdAt: '20/10/2026',
    answerKeys: JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS)),
    answerKeyConfigured: true,
    answerKeysByTemplate: {
      tmpl_htm_12_2_1_1: JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS))
    },
    answerKeyConfiguredByTemplate: {
      tmpl_htm_12_2_1_1: true
    },
    academicYear: '2026 - 2027',
    semester: 'HK1',
    isArchived: false
  }
];

const ACCOUNT_STORAGE_PREFIX = 'omr_acct';

function getAccountStorageKey(account?: { email?: string | null; uid?: string | null } | null): string {
  const raw = (account?.email || account?.uid || '').trim().toLowerCase();
  if (!raw) return 'guest';
  return raw.replace(/[^a-z0-9._@-]/g, '_');
}

function getScopedStorageKey(accountKey: string, suffix: string): string {
  return `${ACCOUNT_STORAGE_PREFIX}::${accountKey}::${suffix}`;
}

function normalizeStoredSessions(parsed: ExamSession[]): ExamSession[] {
  return parsed.map(s => {
    const normalizedClasses = mergeClassLists(
      s.classes,
      parseClassListInput(s.className || '')
    );
    const resolvedTemplateId = REMOVED_PRESET_IDS.has(s.templateId)
      ? 'tmpl_htm_12_2_1_1'
      : s.templateId;
    const baseKeys: Record<string, AnswerKeyData> =
      s.answerKeys && Object.keys(s.answerKeys).length > 0
        ? s.answerKeys
        : JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS));
    const keysByTemplate = {
      ...(s.answerKeysByTemplate || {}),
      [resolvedTemplateId]:
        s.answerKeysByTemplate?.[resolvedTemplateId] || baseKeys
    };
    const configuredFlag = s.answerKeyConfigured !== false;
    const configuredByTemplate = {
      ...(s.answerKeyConfiguredByTemplate || {}),
      [resolvedTemplateId]:
        s.answerKeyConfiguredByTemplate?.[resolvedTemplateId] ?? configuredFlag
    };
    return {
      ...s,
      classes: normalizedClasses,
      className: normalizedClasses.length === 1 ? normalizedClasses[0] : '',
      templateId: resolvedTemplateId,
      answerKeys: keysByTemplate[resolvedTemplateId],
      answerKeyConfigured: configuredByTemplate[resolvedTemplateId],
      answerKeysByTemplate: keysByTemplate,
      answerKeyConfiguredByTemplate: configuredByTemplate,
      scoringByTemplate: s.scoringByTemplate || undefined,
      academicYear: s.academicYear || '2026 - 2027',
      semester: s.semester || 'HK1',
      isArchived: Boolean(s.isArchived)
    };
  });
}

function normalizeStoredTemplates(saved: string | null, ver: string | null): ExamTemplate[] {
  const presetIds = new Set(DEFAULT_TEMPLATES.map(d => d.id));
  try {
    if (ver !== TEMPLATES_STORAGE_VERSION) {
      if (saved) {
        const parsed: ExamTemplate[] = JSON.parse(saved);
        const refreshedDefaults = DEFAULT_TEMPLATES.map(def => {
          const existing = parsed.find(t => t.id === def.id);
          return existing?.cameraSensitivity
            ? { ...def, cameraSensitivity: existing.cameraSensitivity }
            : def;
        });
        const customOnes = parsed.filter(
          t =>
            !t.isPreset &&
            !REMOVED_PRESET_IDS.has(t.id) &&
            !presetIds.has(t.id)
        );
        return [...refreshedDefaults, ...customOnes];
      }
      return DEFAULT_TEMPLATES;
    }
    if (saved) {
      const parsed: ExamTemplate[] = JSON.parse(saved);
      const filtered = parsed.filter(t => !REMOVED_PRESET_IDS.has(t.id));
      const missingPreset = DEFAULT_TEMPLATES.some(def => !filtered.some(t => t.id === def.id));
      if (missingPreset) {
        const customOnes = filtered.filter(t => !presetIds.has(t.id));
        return [...DEFAULT_TEMPLATES, ...customOnes];
      }
      return filtered;
    }
    return DEFAULT_TEMPLATES;
  } catch {
    return DEFAULT_TEMPLATES;
  }
}

function normalizeStoredAnswerKeys(saved: string | null): Record<string, AnswerKeyData> {
  try {
    if (!saved) return JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS));
    const parsed: Record<string, AnswerKeyData> = JSON.parse(saved);
    const validOpts = new Set(['A', 'B', 'C', 'D']);
    const oldDefaults = new Set(['RAM', 'ROM', 'CPU', 'LAN']);
    Object.keys(parsed).forEach(code => {
      const curP4 = parsed[code]?.p4;
      if (curP4 && oldDefaults.has((curP4[1] || '').trim()) && !validOpts.has((curP4[1] || '').trim())) {
        parsed[code].p4 = DEFAULT_ANSWER_KEYS[code]?.p4 || { 1: 'A', 2: 'B', 3: 'C', 4: 'D' };
      }
    });
    return parsed;
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS));
  }
}

interface AccountWorkspaceSnapshot {
  sessions: ExamSession[];
  activeSessionId: string;
  templates: ExamTemplate[];
  answerKeys: Record<string, AnswerKeyData>;
  records: GradedRecord[];
  migratedRecordIds: string[];
}

function loadAccountWorkspace(accountKey: string, uid?: string | null): AccountWorkspaceSnapshot {
  if (accountKey === 'guest') {
    const guestSessions: ExamSession[] = JSON.parse(JSON.stringify(DEFAULT_SESSIONS));
    return {
      sessions: guestSessions,
      activeSessionId: guestSessions[0]?.id || '',
      templates: DEFAULT_TEMPLATES,
      answerKeys: JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS)),
      records: [],
      migratedRecordIds: []
    };
  }

  const sessionsKey = getScopedStorageKey(accountKey, 'sessions');
  const recordsKey = getScopedStorageKey(accountKey, 'records');
  const templatesKey = getScopedStorageKey(accountKey, 'templates');
  const templatesVerKey = getScopedStorageKey(accountKey, 'templates_version');
  const answerKeysKey = getScopedStorageKey(accountKey, 'answer_keys');
  const activeSessKey = getScopedStorageKey(accountKey, 'active_session_id');

  const savedScopedSessions = localStorage.getItem(sessionsKey);
  const savedScopedRecords = localStorage.getItem(recordsKey);
  const hasScopedWorkspace = savedScopedSessions !== null || savedScopedRecords !== null;

  if (hasScopedWorkspace) {
    let loadedSessions: ExamSession[] = [];
    try {
      loadedSessions = savedScopedSessions ? normalizeStoredSessions(JSON.parse(savedScopedSessions)) : [];
    } catch {
      loadedSessions = [];
    }
    let loadedRecords: GradedRecord[] = [];
    try {
      loadedRecords = savedScopedRecords ? JSON.parse(savedScopedRecords) : [];
    } catch {
      loadedRecords = [];
    }
    const savedActive = localStorage.getItem(activeSessKey) || '';
    const resolvedActive = loadedSessions.some(s => s.id === savedActive)
      ? savedActive
      : loadedSessions.find(s => !s.isArchived)?.id || loadedSessions[0]?.id || '';
    const templates = normalizeStoredTemplates(
      localStorage.getItem(templatesKey),
      localStorage.getItem(templatesVerKey)
    );
    try {
      localStorage.setItem(templatesVerKey, TEMPLATES_STORAGE_VERSION);
    } catch {
      // ignore
    }
    const answerKeys = normalizeStoredAnswerKeys(localStorage.getItem(answerKeysKey));
    return {
      sessions: loadedSessions,
      activeSessionId: resolvedActive,
      templates,
      answerKeys,
      records: loadedRecords,
      migratedRecordIds: []
    };
  }

  // First sign-in on this browser after upgrading to per-Gmail isolation:
  // Safely check whether unscoped legacy localStorage data belongs to THIS signed-in account.
  const legacySessionsRaw = localStorage.getItem('omr_sessions');
  const legacyRecordsRaw = localStorage.getItem('omr_records');
  if (legacySessionsRaw !== null || legacyRecordsRaw !== null) {
    let legacySessions: ExamSession[] = [];
    let legacyRecords: GradedRecord[] = [];
    try {
      legacySessions = legacySessionsRaw ? normalizeStoredSessions(JSON.parse(legacySessionsRaw)) : [];
    } catch {
      legacySessions = [];
    }
    try {
      legacyRecords = legacyRecordsRaw ? JSON.parse(legacyRecordsRaw) : [];
    } catch {
      legacyRecords = [];
    }

    const defaultIds = new Set(DEFAULT_SESSIONS.map(s => s.id));
    const hasCustomLegacySessions = legacySessions.some(s => !defaultIds.has(s.id));
    const hasRealLegacyData = legacyRecords.length > 0 || hasCustomLegacySessions;

    if (!hasRealLegacyData) {
      // Only untouched default demo sessions existed -> discard legacy globals and give clean empty workspace
      try {
        localStorage.removeItem('omr_sessions');
        localStorage.removeItem('omr_records');
        localStorage.removeItem('omr_templates');
        localStorage.removeItem('omr_templates_version');
        localStorage.removeItem('omr_answer_keys');
      } catch {
        // ignore
      }
    } else {
      // Verify ownership via per-UID synced session signature maps so Account B never inherits Account A's local data
      const legacySessionIds = new Set<string>([
        ...legacySessions.map(s => s.id),
        ...legacyRecords.map(r => r.sessionId).filter(Boolean)
      ]);
      let matchesCurrentUid = false;
      let matchesOtherUid = false;

      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k || !k.startsWith('omr_synced_sessions_')) continue;
          const sigUid = k.slice('omr_synced_sessions_'.length);
          const rawMap = localStorage.getItem(k);
          if (!rawMap) continue;
          const parsedMap = JSON.parse(rawMap) as Record<string, string>;
          const overlap = Object.keys(parsedMap).some(sid => legacySessionIds.has(sid));
          if (overlap) {
            if (uid && sigUid === uid) {
              matchesCurrentUid = true;
            } else {
              matchesOtherUid = true;
            }
          }
        }
      } catch {
        // ignore parse issues
      }

      const canClaimLegacy = matchesCurrentUid || !matchesOtherUid;
      if (canClaimLegacy) {
        const templates = normalizeStoredTemplates(
          localStorage.getItem('omr_templates'),
          localStorage.getItem('omr_templates_version')
        );
        const answerKeys = normalizeStoredAnswerKeys(localStorage.getItem('omr_answer_keys'));
        const resolvedActive =
          legacySessions.find(s => !s.isArchived)?.id || legacySessions[0]?.id || '';
        try {
          localStorage.setItem(sessionsKey, JSON.stringify(legacySessions));
          localStorage.setItem(recordsKey, JSON.stringify(legacyRecords));
          localStorage.setItem(templatesKey, JSON.stringify(templates));
          localStorage.setItem(templatesVerKey, TEMPLATES_STORAGE_VERSION);
          localStorage.setItem(answerKeysKey, JSON.stringify(answerKeys));
          localStorage.setItem(activeSessKey, resolvedActive);
          localStorage.removeItem('omr_sessions');
          localStorage.removeItem('omr_records');
          localStorage.removeItem('omr_templates');
          localStorage.removeItem('omr_templates_version');
          localStorage.removeItem('omr_answer_keys');
        } catch {
          // ignore quota errors
        }
        return {
          sessions: legacySessions,
          activeSessionId: resolvedActive,
          templates,
          answerKeys,
          records: legacyRecords,
          migratedRecordIds: legacyRecords.map(r => r.id).filter(Boolean)
        };
      }
    }
  }

  // Brand-new local workspace for this Gmail (Cloud Firestore auto-restore will populate their own sessions/records if any)
  return {
    sessions: [],
    activeSessionId: '',
    templates: DEFAULT_TEMPLATES,
    answerKeys: JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS)),
    records: [],
    migratedRecordIds: []
  };
}

export default function App() {
  const [language, setLanguage] = useState<Language>('vi');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isCheckingMemberAccess, setIsCheckingMemberAccess] = useState(false);
  const [membersCheckedEmail, setMembersCheckedEmail] = useState<string>('');
  const [isSignInModalOpen, setIsSignInModalOpen] = useState(false);
  const [signInModalMessage, setSignInModalMessage] = useState<string | null>(null);

  const [currentTab, setCurrentTab] = useState<TabType>('scanner');
  const [members, setMembers] = useState<AppMember[]>(() => [...DEFAULT_MEMBERS]);

  const [dismissExpiryBanner, setDismissExpiryBanner] = useState(false);
  const autoCloudRestoredUidRef = useRef<string | null>(null);
  const [localImageIds, setLocalImageIds] = useState<Set<string>>(() => new Set());
  const [bgRestoreProgress, setBgRestoreProgress] = useState<CloudSyncProgressInfo | null>(null);
  const [isHydratingProofModal, setIsHydratingProofModal] = useState(false);
  const [isHydratingScorecardModal, setIsHydratingScorecardModal] = useState(false);
  const scorecardTargetIdRef = useRef<string | null>(null);
  const inFlightHydrationsRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const bgRestoreRunIdRef = useRef(0);
  const unhydratedArchivedSessionIdsRef = useRef<Set<string>>(new Set());
  const inFlightArchivedHydrationsRef = useRef<Set<string>>(new Set());
  const idbHydratedAccountRef = useRef<string | null>(null);
  const [idbHydratedAccountKey, setIdbHydratedAccountKey] = useState<string | null>(null);
  const savedProofImgDataRef = useRef<Map<string, string>>(new Map());
  const confirmedIdbImageIdsRef = useRef<Set<string>>(new Set());
  const idbImageSaveWarnedRef = useRef(false);

  // Single Active Session Lock & Auto-Sync state
  type SessionLockStatus = 'idle' | 'checking' | 'acquired' | 'conflict' | 'revoked' | 'readonly';
  const [sessionLockStatus, setSessionLockStatus] = useState<SessionLockStatus>('idle');
  const [sessionConflictInfo, setSessionConflictInfo] = useState<SessionConflictInfo | null>(null);
  const [isSessionLockModalOpen, setIsSessionLockModalOpen] = useState(false);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [isAutoSyncing, setIsAutoSyncing] = useState(false);
  const [autoPullStatus, setAutoPullStatus] = useState<string | null>(null);
  const [driveAuthNeeded, setDriveAuthNeeded] = useState(false);
  const [isConnectingDriveSync, setIsConnectingDriveSync] = useState(false);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastHeartbeatAtMs, setLastHeartbeatAtMs] = useState<number | null>(null);

  const autoPushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAutoSyncRunningRef = useRef(false);
  const pendingFlushAfterCurrentRef = useRef(false);
  const conflictUnsubRef = useRef<(() => void) | null>(null);
  const sessionLockAcquireUidRef = useRef<string | null>(null);

  // Sync members from Firestore whenever signed-in user, network status, or Members tab changes
  useEffect(() => {
    let cancelled = false;
    const normEmail = (user?.email || '').trim().toLowerCase();
    if (!user || !normEmail) {
      setMembers([...DEFAULT_MEMBERS]);
      setMembersCheckedEmail('');
      setIsCheckingMemberAccess(false);
      return;
    }
    setIsCheckingMemberAccess(true);
    fetchMembersFromCloud()
      .then(list => {
        if (!cancelled) {
          setMembers(list);
          setMembersCheckedEmail(normEmail);
        }
      })
      .catch(err => console.warn('Fetch members note:', err))
      .finally(() => {
        if (!cancelled) {
          setMembersCheckedEmail(normEmail);
          setIsCheckingMemberAccess(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isOnline]);

  // Refresh members from Cloud whenever an admin opens the Members tab
  useEffect(() => {
    if (currentTab !== 'members' || !user || !isOnline) return;
    let cancelled = false;
    fetchMembersFromCloud()
      .then(list => {
        if (!cancelled) setMembers(list);
      })
      .catch(err => console.warn('Refresh members on tab open note:', err));
    return () => {
      cancelled = true;
    };
  }, [currentTab, user?.uid, isOnline]);

  const activeAccountKey = getAccountStorageKey(user);
  const [loadedAccountKey, setLoadedAccountKey] = useState<string>('guest');

  const [sessions, setSessions] = useState<ExamSession[]>(() =>
    JSON.parse(JSON.stringify(DEFAULT_SESSIONS))
  );
  const [activeSessionId, setActiveSessionId] = useState<string>(() => DEFAULT_SESSIONS[0]?.id || '');
  const [templates, setTemplates] = useState<ExamTemplate[]>(() => DEFAULT_TEMPLATES);
  const [templateOverrides, setTemplateOverrides] = useState<Record<string, TemplateOverride>>(
    () => loadLocalTemplateOverrides()
  );
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const isSuperAdmin = isSuperAdminEmail(user?.email);
  const isAdminUser = isSuperAdmin || userProfile?.role === 'admin';
  const displayTemplates = useMemo(
    () => applyTemplateOverrides(templates, templateOverrides),
    [templates, templateOverrides]
  );

  // Sync Super Admin template name/info overrides from Firestore when signed in & online
  useEffect(() => {
    if (!user || !isOnline) return;
    let cancelled = false;
    fetchTemplateOverridesFromCloud()
      .then(map => {
        if (!cancelled) setTemplateOverrides(map);
      })
      .catch(err => console.warn('Template overrides sync note:', err));
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isOnline]);

  const handleSaveTemplateOverride = async (params: {
    id: string;
    name: string;
    gradeLevel: string;
    badge: string;
    description: string;
  }) => {
    const saved = await saveTemplateOverride(params);
    setTemplateOverrides(prev => ({ ...prev, [saved.id]: saved }));
  };

  const handleResetTemplateOverride = async (templateId: string) => {
    await deleteTemplateOverride(templateId);
    setTemplateOverrides(prev => {
      const next = { ...prev };
      delete next[templateId];
      return next;
    });
  };

  const [answerKeys, setAnswerKeys] = useState<Record<string, AnswerKeyData>>(() =>
    JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS))
  );
  const [records, setRecords] = useState<GradedRecord[]>([]);

  const [filterAcademicYear, setFilterAcademicYear] = useState<string>('ALL');
  const [filterSessionId, setFilterSessionId] = useState<string>('ALL');
  const [filterClassName, setFilterClassName] = useState<string>('ALL');

  // Modals state
  const [isNewSessionModalOpen, setIsNewSessionModalOpen] = useState(false);
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
  const [selectedScorecardRecord, setSelectedScorecardRecord] = useState<GradedRecord | null>(null);
  const [proofModalRecord, setProofModalRecord] = useState<GradedRecord | null>(null);
  const [regradingRecord, setRegradingRecord] = useState<GradedRecord | null>(null);
  const [regradingCleanImg, setRegradingCleanImg] = useState<string | null>(null);
  const [modalRecordOrderIds, setModalRecordOrderIds] = useState<string[]>([]);
  const [retakeTargetRecord, setRetakeTargetRecord] = useState<GradedRecord | null>(null);
  const [lastReviewedRecordId, setLastReviewedRecordId] = useState<string | null>(null);
  const [isRosterModalOpen, setIsRosterModalOpen] = useState<boolean>(false);
  const [sessionRoster, setSessionRoster] = useState<RosterEntry[]>([]);
  const returnToProofAfterRegradeRef = useRef<boolean>(false);
  const latestSavedRegradeRef = useRef<GradedRecord | null>(null);

  const rosterTargetSessionId =
    filterSessionId && filterSessionId !== 'ALL' ? filterSessionId : activeSessionId;

  useEffect(() => {
    setSessionRoster(loadSessionRoster(activeAccountKey, rosterTargetSessionId));
  }, [activeAccountKey, rosterTargetSessionId]);

  // Switch local workspace cleanly whenever the signed-in Gmail changes (prevents any cross-account bleed on shared devices)
  useEffect(() => {
    let cancelled = false;

    // Cancel any in-flight work from the previous account
    bgRestoreRunIdRef.current++;
    setBgRestoreProgress(null);
    inFlightHydrationsRef.current.clear();
    unhydratedArchivedSessionIdsRef.current.clear();
    inFlightArchivedHydrationsRef.current.clear();
    idbHydratedAccountRef.current = null;
    setIdbHydratedAccountKey(null);
    clearSyncFolderCache();

    // Close modals and reset filters so nothing from the previous account remains on screen
    setIsNewSessionModalOpen(false);
    setIsArchiveModalOpen(false);
    setSelectedScorecardRecord(null);
    setProofModalRecord(null);
    setRegradingRecord(null);
    setRegradingCleanImg(null);
    setModalRecordOrderIds([]);
    setRetakeTargetRecord(null);
    setLastReviewedRecordId(null);
    setIsRosterModalOpen(false);
    returnToProofAfterRegradeRef.current = false;
    latestSavedRegradeRef.current = null;
    setFilterAcademicYear('ALL');
    setFilterSessionId('ALL');
    setFilterClassName('ALL');
    setLocalImageIds(new Set());
    savedProofImgDataRef.current.clear();
    confirmedIdbImageIdsRef.current.clear();
    idbImageSaveWarnedRef.current = false;

    // Switch IndexedDB proof image namespace before reading or hydrating images
    setActiveImageStoreNamespace(activeAccountKey);

    const workspace = loadAccountWorkspace(activeAccountKey, user?.uid);
    setSessions(workspace.sessions);
    setActiveSessionId(workspace.activeSessionId);
    setTemplates(workspace.templates);
    setAnswerKeys(workspace.answerKeys);
    setRecords(workspace.records);
    setSyncQueue(loadSyncQueue(activeAccountKey));
    try {
      const savedAutoSync = localStorage.getItem(getScopedStorageKey(activeAccountKey, 'auto_sync_enabled'));
      setAutoSyncEnabled(savedAutoSync === null ? true : savedAutoSync !== 'false');
      setLastSyncedAt(localStorage.getItem(getScopedStorageKey(activeAccountKey, 'last_synced_at')));
    } catch {
      setAutoSyncEnabled(true);
      setLastSyncedAt(null);
    }
    setDriveAuthNeeded(false);
    setAutoPullStatus(null);
    setLoadedAccountKey(activeAccountKey);

    void (async () => {
      if (workspace.migratedRecordIds.length > 0 && activeAccountKey !== 'guest') {
        await migrateLegacyImagesToNamespace(activeAccountKey, workspace.migratedRecordIds);
      }
      if (cancelled) return;

      // Hydrate high-capacity IndexedDB workspace (supports 10,000-50,000+ records without 5MB localStorage cap)
      if (activeAccountKey !== 'guest') {
        const idbData = await loadAccountWorkspaceFromIdb(activeAccountKey);
        if (cancelled) return;
        if (idbData?.hasIdbData) {
          if (idbData.sessions.length > 0) {
            const normalizedIdbSessions = normalizeStoredSessions(idbData.sessions);
            setSessions(prev => {
              const byId = new Map(prev.map(s => [s.id, s]));
              normalizedIdbSessions.forEach(s => {
                const cur = byId.get(s.id);
                if (!cur || isCandidateNewer(s, cur)) {
                  byId.set(s.id, s);
                }
              });
              const merged = Array.from(byId.values());
              if (!activeSessionIdRef.current && merged.length > 0) {
                const preferred = merged.find(s => !s.isArchived)?.id || merged[0].id;
                setActiveSessionId(preferred);
              }
              return merged;
            });
          }
          if (idbData.records.length > 0) {
            setRecords(prev => {
              const byId = new Map(prev.map(r => [r.id, r]));
              idbData.records.forEach(r => {
                if (!r?.id) return;
                const cur = byId.get(r.id);
                if (!cur || isCandidateNewer(r, cur)) {
                  byId.set(r.id, cur?.annotatedImgData ? { ...r, annotatedImgData: cur.annotatedImgData } : r);
                }
              });
              return Array.from(byId.values());
            });
          }
          if (idbData.syncQueue && idbData.syncQueue.length > 0) {
            setSyncQueue(prev => {
              const byKey = new Map(prev.map(q => [q.key, q]));
              idbData.syncQueue!.forEach(q => {
                if (q?.key && !byKey.has(q.key)) {
                  byKey.set(q.key, q);
                }
              });
              const merged = Array.from(byKey.values());
              syncQueueRef.current = merged;
              return merged;
            });
          }
        } else if (workspace.sessions.length > 0 || workspace.records.length > 0) {
          // One-time seamless migration of legacy localStorage records/sessions into IndexedDB
          void syncSessionsDiffToIdb(activeAccountKey, workspace.sessions, true);
          void syncRecordsDiffToIdb(activeAccountKey, workspace.records, true);
        }
        idbHydratedAccountRef.current = activeAccountKey;
        setIdbHydratedAccountKey(activeAccountKey);
      }

      if (cancelled) return;
      const ids = await getAllStoredProofImageIds().catch(() => new Set<string>());
      if (!cancelled) {
        ids.forEach(id => confirmedIdbImageIdsRef.current.add(id));
        setLocalImageIds(ids);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeAccountKey, user?.uid]);

  // Auth access check (whitelist, lock, expiration) — only real signed-in Google accounts can grade
  const activeEmail = user?.email || '';
  const normalizedActiveEmail = activeEmail.trim().toLowerCase();
  const isMemberAccessPending = Boolean(
    user && (isCheckingMemberAccess || membersCheckedEmail !== normalizedActiveEmail)
  );
  const authStatus: MemberAuthStatus = checkMemberAccess(activeEmail, members);
  const canGrade = Boolean(
    user &&
      !isMemberAccessPending &&
      authStatus.isWhitelisted &&
      !authStatus.isExpired &&
      !authStatus.isLocked
  );
  const isSignedInButBlocked = Boolean(user && !isMemberAccessPending && !canGrade);
  const isSessionLockedOut = Boolean(
    user &&
      canGrade &&
      (sessionLockStatus === 'conflict' ||
        sessionLockStatus === 'revoked' ||
        sessionLockStatus === 'readonly')
  );

  // Fresh refs for async Auto-Sync timers & lifecycle listeners
  const sessionsRef = useRef(sessions);
  const recordsRef = useRef(records);
  const templatesRef = useRef(templates);
  const activeAccountKeyRef = useRef(activeAccountKey);
  const userRef = useRef(user);
  const canGradeRef = useRef(canGrade);
  const isOnlineRef = useRef(isOnline);
  const sessionLockStatusRef = useRef(sessionLockStatus);
  const syncQueueRef = useRef(syncQueue);
  const activeSessionIdRef = useRef(activeSessionId);
  const autoSyncEnabledRef = useRef(autoSyncEnabled);

  sessionsRef.current = sessions;
  recordsRef.current = records;
  templatesRef.current = templates;
  activeAccountKeyRef.current = activeAccountKey;
  userRef.current = user;
  canGradeRef.current = canGrade;
  isOnlineRef.current = isOnline;
  sessionLockStatusRef.current = sessionLockStatus;
  syncQueueRef.current = syncQueue;
  activeSessionIdRef.current = activeSessionId;
  autoSyncEnabledRef.current = autoSyncEnabled;

  // Synchronize userProfile role with whitelist role
  useEffect(() => {
    if (user && userProfile?.email) {
      const normEmail = userProfile.email.toLowerCase();
      const isRoot = normEmail === ROOT_ADMIN_EMAIL;
      const matched = members.find(m => m.email.toLowerCase() === normEmail);
      const expectedRole = isRoot || matched?.role === 'admin' ? 'admin' : 'user';
      if (userProfile.role !== expectedRole) {
        setUserProfile(prev => (prev ? { ...prev, role: expectedRole } : null));
      }
    }
  }, [user, members, userProfile?.email, userProfile?.role]);

  // Count expiring soon members for tab badge (only visible to signed-in admins)
  const membersExpiringCount =
    userProfile?.role === 'admin'
      ? members.filter(m => {
          const d = calculateDaysRemaining(m.endDate);
          return m.status === 'active' && d >= 0 && d <= 10;
        }).length
      : 0;

  // Monitor network status and Firebase Auth state
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      testConnection();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initialize Auth listener
    const unsubscribe = initAuth(
      currentUser => {
        setUser(currentUser);
        const email = currentUser.email || '';
        const isRootAdmin = email.toLowerCase() === ROOT_ADMIN_EMAIL;
        const saved2Fa = getSaved2FaForEmail(email);

        setUserProfile({
          userId: currentUser.uid,
          email,
          displayName: currentUser.displayName || email.split('@')[0] || 'Giáo viên',
          photoURL: currentUser.photoURL || '',
          role: isRootAdmin ? 'admin' : 'user',
          twoFactorEnabled: saved2Fa.enabled,
          twoFactorPin: saved2Fa.pin
        });
      },
      () => {
        setUser(null);
        setUserProfile(null);
      }
    );

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubscribe();
    };
  }, []);

  // Save sessions incrementally to IndexedDB (primary) with compact localStorage mirror for small workspaces
  useEffect(() => {
    if (loadedAccountKey !== activeAccountKey || activeAccountKey === 'guest') return;
    if (idbHydratedAccountRef.current === activeAccountKey) {
      void syncSessionsDiffToIdb(activeAccountKey, sessions);
    }
    try {
      const lsKey = getScopedStorageKey(activeAccountKey, 'sessions');
      if (sessions.length <= 40) {
        localStorage.setItem(lsKey, JSON.stringify(sessions));
      } else {
        localStorage.removeItem(lsKey);
      }
    } catch {
      try {
        localStorage.removeItem(getScopedStorageKey(activeAccountKey, 'sessions'));
      } catch {
        // ignore quota errors; IndexedDB holds full sessions safely
      }
    }
  }, [sessions, activeAccountKey, loadedAccountKey, idbHydratedAccountKey]);

  useEffect(() => {
    if (loadedAccountKey !== activeAccountKey || activeAccountKey === 'guest') return;
    try {
      localStorage.setItem(getScopedStorageKey(activeAccountKey, 'active_session_id'), activeSessionId || '');
    } catch (e) { console.warn(e); }
  }, [activeSessionId, activeAccountKey, loadedAccountKey]);

  useEffect(() => {
    if (loadedAccountKey !== activeAccountKey || activeAccountKey === 'guest') return;
    try {
      localStorage.setItem(getScopedStorageKey(activeAccountKey, 'templates'), JSON.stringify(templates));
      localStorage.setItem(getScopedStorageKey(activeAccountKey, 'templates_version'), TEMPLATES_STORAGE_VERSION);
    } catch (e) { console.warn(e); }
  }, [templates, activeAccountKey, loadedAccountKey]);

  useEffect(() => {
    if (loadedAccountKey !== activeAccountKey || activeAccountKey === 'guest') return;
    try {
      localStorage.setItem(getScopedStorageKey(activeAccountKey, 'answer_keys'), JSON.stringify(answerKeys));
    } catch (e) { console.warn(e); }
  }, [answerKeys, activeAccountKey, loadedAccountKey]);

  // Persist full unbounded Auto-Sync queue to IndexedDB (no 2,000-item drop when grading heavily offline)
  useEffect(() => {
    if (loadedAccountKey !== activeAccountKey || activeAccountKey === 'guest') return;
    if (idbHydratedAccountRef.current === activeAccountKey) {
      void saveSyncQueueToIdb(activeAccountKey, syncQueue);
    }
  }, [syncQueue, activeAccountKey, loadedAccountKey, idbHydratedAccountKey]);

  // Save records incrementally to IndexedDB (supports 10,000-50,000+ exams) + evict old base64 images from RAM
  useEffect(() => {
    if (loadedAccountKey !== activeAccountKey || activeAccountKey === 'guest') return;
    const recordsWithImgIndices: number[] = [];

    records.forEach((r, idx) => {
      if (!r.id || !r.annotatedImgData) return;
      recordsWithImgIndices.push(idx);
      const dataUrl = r.annotatedImgData;
      // Avoid rewriting unchanged base64 images on every state tick during batch grading
      if (savedProofImgDataRef.current.get(r.id) === dataUrl) return;
      savedProofImgDataRef.current.set(r.id, dataUrl);
      const targetAcct = activeAccountKey;
      void saveProofImage(r.id, dataUrl, targetAcct).then(ok => {
        if (activeAccountKeyRef.current !== targetAcct) return;
        if (ok) {
          confirmedIdbImageIdsRef.current.add(r.id);
          setLocalImageIds(prev => {
            if (prev.has(r.id)) return prev;
            const next = new Set(prev);
            next.add(r.id);
            return next;
          });
        } else {
          if (savedProofImgDataRef.current.get(r.id) === dataUrl) {
            savedProofImgDataRef.current.delete(r.id);
          }
          if (!idbImageSaveWarnedRef.current) {
            idbImageSaveWarnedRef.current = true;
            appToast(
              'Bộ nhớ trình duyệt không thể lưu ảnh bài thi (có thể đầy dung lượng hoặc đang chặn IndexedDB). Vui lòng bấm Đồng bộ Google Drive ngay để không mất ảnh!',
              'error',
              8000
            );
          }
        }
      });
    });

    // Async O(changed) differential write into IndexedDB (zero main-thread freeze & no 5MB ceiling)
    const idbCommittedPromise =
      idbHydratedAccountRef.current === activeAccountKey
        ? syncRecordsDiffToIdb(activeAccountKey, records)
        : Promise.resolve(false);

    // Keep lightweight localStorage mirror ONLY for small workspaces (<= 200 records);
    // once > 200 records, free localStorage space immediately after IndexedDB commit succeeds.
    const lsRecKey = getScopedStorageKey(activeAccountKey, 'records');
    if (records.length <= 200) {
      try {
        const lightweight = records.map(r => {
          if (!r.annotatedImgData) return r;
          const { annotatedImgData, ...rest } = r;
          return rest as GradedRecord;
        });
        localStorage.setItem(lsRecKey, JSON.stringify(lightweight));
      } catch {
        try {
          localStorage.removeItem(lsRecKey);
        } catch {
          // ignore
        }
      }
    } else {
      void idbCommittedPromise.then(ok => {
        if (ok) {
          try {
            localStorage.removeItem(lsRecKey);
          } catch {
            // ignore
          }
        }
      });
    }

    // Bounded RAM eviction: keep at most 15 in-memory base64 images in React state,
    // and NEVER evict an image until IndexedDB has confirmed it is committed on disk.
    const MAX_IN_MEMORY_RECORD_IMAGES = 15;
    if (recordsWithImgIndices.length > MAX_IN_MEMORY_RECORD_IMAGES) {
      const keepIds = new Set<string>();
      if (proofModalRecord?.id) keepIds.add(proofModalRecord.id);
      if (selectedScorecardRecord?.id) keepIds.add(selectedScorecardRecord.id);
      if (regradingRecord?.id) keepIds.add(regradingRecord.id);
      for (
        let i = recordsWithImgIndices.length - 1;
        i >= 0 && keepIds.size < MAX_IN_MEMORY_RECORD_IMAGES + 3;
        i--
      ) {
        const rec = records[recordsWithImgIndices[i]];
        if (rec?.id) keepIds.add(rec.id);
      }

      setRecords(prev => {
        let changed = false;
        const next = prev.map(r => {
          if (
            r.annotatedImgData &&
            !keepIds.has(r.id) &&
            confirmedIdbImageIdsRef.current.has(r.id)
          ) {
            changed = true;
            const { annotatedImgData: _evicted, ...rest } = r;
            return rest as GradedRecord;
          }
          return r;
        });
        return changed ? next : prev;
      });
    }
  }, [records, activeAccountKey, loadedAccountKey, idbHydratedAccountKey]);

  // Current active session, template (with session-level scoring applied) & session-scoped answer keys
  const activeSession: ExamSession | undefined = sessions.find(s => s.id === activeSessionId) || sessions[0];
  const baseActiveTemplate =
    displayTemplates.find(t => t.id === activeSession?.templateId) || displayTemplates[0];
  const activeSessionScoring = activeSession?.scoringByTemplate?.[baseActiveTemplate.id];
  const activeTemplate = mergeTemplateWithScoring(baseActiveTemplate, activeSessionScoring);
  const activeSessionAnswerKeys = activeSession?.answerKeys || answerKeys;

  const getFilteredFallbackRecords = (): GradedRecord[] => {
    const yearSessIds = new Set(
      sessions
        .filter(
          s =>
            filterAcademicYear === 'ALL' ||
            (s.academicYear || '2026 - 2027').trim() === filterAcademicYear
        )
        .map(s => s.id)
    );
    return records.filter(r => {
      if (filterAcademicYear !== 'ALL' && !yearSessIds.has(r.sessionId)) return false;
      if (filterSessionId !== 'ALL' && r.sessionId !== filterSessionId) return false;
      if (
        filterClassName !== 'ALL' &&
        (r.className || '').trim().toLowerCase() !== filterClassName.trim().toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  };

  const getModalOrderedRecords = (currentRec: GradedRecord): GradedRecord[] => {
    const byId = new Map<string, GradedRecord>(records.map(r => [r.id, r]));
    if (modalRecordOrderIds.length > 0) {
      const resolved = modalRecordOrderIds
        .map(id => byId.get(id))
        .filter((r): r is GradedRecord => Boolean(r));
      if (resolved.some(r => r.id === currentRec.id)) {
        return resolved;
      }
    }
    const fallback = getFilteredFallbackRecords();
    if (fallback.some(r => r.id === currentRec.id)) {
      return fallback;
    }
    return records.length > 0 ? records : [currentRec];
  };

  // On-demand + deduplicated hydration from IndexedDB or Google Drive (OMR_Data_Sync)
  const ensureRecordImageHydrated = async (
    rec: GradedRecord,
    interactive: boolean = true
  ): Promise<string | null> => {
    if (rec.annotatedImgData) return rec.annotatedImgData;
    const localImg = await getProofImage(rec.id);
    if (localImg) {
      setLocalImageIds(prev => {
        if (prev.has(rec.id)) return prev;
        const next = new Set(prev);
        next.add(rec.id);
        return next;
      });
      return localImg;
    }
    if (!rec.driveFileId) return null;

    const existingPromise = inFlightHydrationsRef.current.get(rec.id);
    if (existingPromise) return existingPromise;

    const task = (async () => {
      try {
        const downloaded = await downloadSyncedExamImageFromDrive(rec.driveFileId!, interactive);
        if (downloaded) {
          const savedOk = await saveProofImage(rec.id, downloaded, activeAccountKeyRef.current);
          if (savedOk) {
            savedProofImgDataRef.current.set(rec.id, downloaded);
            confirmedIdbImageIdsRef.current.add(rec.id);
            setLocalImageIds(prev => {
              if (prev.has(rec.id)) return prev;
              const next = new Set(prev);
              next.add(rec.id);
              return next;
            });
          }
          setProofModalRecord(prev =>
            prev && prev.id === rec.id && !prev.annotatedImgData
              ? { ...prev, annotatedImgData: downloaded }
              : prev
          );
          setRegradingRecord(prev =>
            prev && prev.id === rec.id && !prev.annotatedImgData
              ? { ...prev, annotatedImgData: downloaded }
              : prev
          );
          setSelectedScorecardRecord(prev =>
            prev && prev.id === rec.id && !prev.annotatedImgData
              ? { ...prev, annotatedImgData: downloaded }
              : prev
          );
          return downloaded;
        }
        return null;
      } catch (err) {
        console.warn('On-demand Drive image hydration note:', err);
        return null;
      } finally {
        inFlightHydrationsRef.current.delete(rec.id);
      }
    })();

    inFlightHydrationsRef.current.set(rec.id, task);
    return task;
  };

  // Hydration helpers for modals to fetch image from IndexedDB or Google Drive on demand
  const handleOpenProofModal = async (rec: GradedRecord, orderedIds?: string[]) => {
    setLastReviewedRecordId(rec.id);
    if (orderedIds && orderedIds.length > 0) {
      setModalRecordOrderIds(orderedIds);
    }
    if (rec.annotatedImgData) {
      setIsHydratingProofModal(false);
      setProofModalRecord(rec);
      return;
    }
    const localImg = await getProofImage(rec.id);
    if (localImg) {
      setIsHydratingProofModal(false);
      setProofModalRecord({ ...rec, annotatedImgData: localImg });
      return;
    }
    // Open modal immediately and hydrate on-demand from Google Drive if driveFileId is present
    setProofModalRecord(rec);
    if (rec.driveFileId) {
      setIsHydratingProofModal(true);
      try {
        const downloaded = await ensureRecordImageHydrated(rec, true);
        if (downloaded) {
          setProofModalRecord(prev =>
            prev && prev.id === rec.id ? { ...prev, annotatedImgData: downloaded } : prev
          );
        }
      } finally {
        setIsHydratingProofModal(false);
      }
    } else {
      setIsHydratingProofModal(false);
    }
  };

  const handleOpenRegradingRecord = async (rec: GradedRecord, orderedIds?: string[]) => {
    setLastReviewedRecordId(rec.id);
    latestSavedRegradeRef.current = rec;
    if (orderedIds && orderedIds.length > 0) {
      setModalRecordOrderIds(orderedIds);
    }
    let target = rec;
    const cleanOriginalPromise = getCleanSheetImage(target.id);
    if (!target.annotatedImgData) {
      const localImg = await getProofImage(target.id);
      if (localImg) {
        target = { ...target, annotatedImgData: localImg };
      } else if (target.driveFileId) {
        appToast('Đang tải ảnh bài thi từ Google Drive để phúc khảo...', 'info', 2500);
        const downloaded = await ensureRecordImageHydrated(target, true);
        if (downloaded) {
          target = { ...target, annotatedImgData: downloaded };
        }
      }
    }
    const cleanImg = await cleanOriginalPromise;
    latestSavedRegradeRef.current = target;
    setRegradingCleanImg(cleanImg);
    setRegradingRecord(target);
  };

  const handleStartRetakeRecord = (rec: GradedRecord) => {
    setProofModalRecord(null);
    setRegradingRecord(null);
    setRegradingCleanImg(null);
    setSelectedScorecardRecord(null);
    if (rec.sessionId && sessions.some(s => s.id === rec.sessionId)) {
      setActiveSessionId(rec.sessionId);
      setFilterSessionId(rec.sessionId);
    }
    if (rec.className) {
      setFilterClassName(rec.className);
    }
    setRetakeTargetRecord(rec);
    setCurrentTab('scanner');
  };

  // Keyboard shortcuts (Left/Right/Escape) when Proof Image Modal is open
  useEffect(() => {
    if (!proofModalRecord || regradingRecord) return;
    const ordered = getModalOrderedRecords(proofModalRecord);
    const idx = ordered.findIndex(r => r.id === proofModalRecord.id);
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        setProofModalRecord(null);
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        e.preventDefault();
        void handleOpenProofModal(ordered[idx - 1]);
      } else if (e.key === 'ArrowRight' && idx >= 0 && idx < ordered.length - 1) {
        e.preventDefault();
        void handleOpenProofModal(ordered[idx + 1]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [proofModalRecord, regradingRecord, records, modalRecordOrderIds, filterAcademicYear, filterSessionId, filterClassName]);

  const handleOpenScorecard = async (rec: GradedRecord) => {
    scorecardTargetIdRef.current = rec.id;
    setSelectedScorecardRecord(rec);
    if (rec.annotatedImgData) {
      setIsHydratingScorecardModal(false);
      return;
    }
    setIsHydratingScorecardModal(true);
    try {
      const img = await ensureRecordImageHydrated(rec, true);
      if (img && scorecardTargetIdRef.current === rec.id) {
        setSelectedScorecardRecord(prev =>
          prev && prev.id === rec.id ? { ...prev, annotatedImgData: img } : prev
        );
      }
    } finally {
      if (scorecardTargetIdRef.current === rec.id) {
        setIsHydratingScorecardModal(false);
      }
    }
  };

  // Stamp versioning & enqueue into persistent Auto-Sync queue
  const stampSessionForSync = (s: ExamSession): ExamSession => ({
    ...s,
    updatedAt: new Date().toISOString(),
    deviceId: getOrCreateDeviceId(),
    syncVersion: (typeof s.syncVersion === 'number' && Number.isFinite(s.syncVersion) ? s.syncVersion : 0) + 1,
    syncStatus: 'pending'
  });

  const enqueueAndScheduleSync = (
    items: Array<{ kind: 'record' | 'session'; id: string; sessionId: string; syncVersion?: number }>,
    options?: { immediate?: boolean }
  ) => {
    const acctKey = activeAccountKeyRef.current;
    if (!acctKey || acctKey === 'guest' || items.length === 0) return;

    let updatedQueue = syncQueueRef.current;
    items.forEach(item => {
      updatedQueue = enqueueSyncItem(acctKey, item);
    });
    syncQueueRef.current = updatedQueue;
    setSyncQueue(updatedQueue);

    if (sessionLockStatusRef.current !== 'acquired') return;
    if (!autoSyncEnabledRef.current) return;

    if (autoPushTimerRef.current) {
      clearTimeout(autoPushTimerRef.current);
      autoPushTimerRef.current = null;
    }

    const queuedRecordCount = updatedQueue.filter(q => q.kind === 'record').length;
    if (options?.immediate || queuedRecordCount >= 5) {
      void flushAutoSyncQueueRef.current({
        interactive: false,
        reason: options?.immediate ? 'forced_event' : 'batch_threshold_5'
      });
    } else {
      autoPushTimerRef.current = setTimeout(() => {
        autoPushTimerRef.current = null;
        void flushAutoSyncQueueRef.current({ interactive: false, reason: 'debounce_4s' });
      }, 4000);
    }
  };

  const flushAutoSyncQueueRef = useRef<
    (options?: { interactive?: boolean; reason?: string }) => Promise<boolean>
  >(async () => false);

  // Record actions (upsert by id locally; auto-pushed to Google Drive + Firestore)
  const handleSaveRecord = async (record: GradedRecord, syncFilterScope: boolean = true) => {
    const prevRec = recordsRef.current.find(r => r.id === record.id);
    const nextVersion =
      Math.max(
        typeof prevRec?.syncVersion === 'number' ? prevRec.syncVersion : 0,
        typeof record.syncVersion === 'number' ? record.syncVersion : 0
      ) + 1;
    const nowIso = new Date().toISOString();
    const localRecord: GradedRecord = {
      ...record,
      updatedAt: nowIso,
      deviceId: getOrCreateDeviceId(),
      syncVersion: nextVersion,
      syncedToCloud: false,
      syncStatus: 'pending'
    };
    setRecords(prev => {
      const existingIdx = prev.findIndex(r => r.id === localRecord.id);
      if (existingIdx !== -1) {
        const next = [...prev];
        next[existingIdx] = localRecord;
        return next;
      }
      return [...prev, localRecord];
    });

    if (syncFilterScope) {
      if (localRecord.sessionId) setFilterSessionId(localRecord.sessionId);
      if (localRecord.className) setFilterClassName(localRecord.className);
    }

    enqueueAndScheduleSync([
      {
        kind: 'record',
        id: localRecord.id,
        sessionId: localRecord.sessionId || 'default_session',
        syncVersion: nextVersion
      }
    ]);
  };

  const handleSaveRoster = (entries: RosterEntry[], applyToExisting: boolean) => {
    const targetSessId = rosterTargetSessionId || activeSessionId;
    if (!targetSessId) return;
    saveSessionRoster(activeAccountKey, targetSessId, entries);
    setSessionRoster(entries);

    if (!applyToExisting) {
      appToast(`Đã lưu ${entries.length} học sinh vào danh sách lớp của đợt này.`, 'success');
      return;
    }

    const { updatedRecords, matchedCount } = applyRosterToRecords(recordsRef.current, entries, targetSessId);
    if (matchedCount === 0) {
      appToast(`Đã lưu ${entries.length} học sinh. Chưa có bài đã chấm nào khớp SBD cần cập nhật tên.`, 'info');
      return;
    }

    const nowIso = new Date().toISOString();
    const devId = getOrCreateDeviceId();
    const queueItems: Array<{ kind: 'record'; id: string; sessionId: string; syncVersion: number }> = [];
    const prevById = new Map(recordsRef.current.map(r => [r.id, r]));

    const syncedRecords = updatedRecords.map(r => {
      const prev = prevById.get(r.id);
      if (prev && (prev.studentName !== r.studentName || prev.className !== r.className)) {
        const nextVersion = (typeof prev.syncVersion === 'number' ? prev.syncVersion : 0) + 1;
        queueItems.push({
          kind: 'record',
          id: r.id,
          sessionId: r.sessionId || 'default_session',
          syncVersion: nextVersion
        });
        return {
          ...r,
          updatedAt: nowIso,
          deviceId: devId,
          syncVersion: nextVersion,
          syncedToCloud: false,
          syncStatus: 'pending' as const
        };
      }
      return r;
    });

    setRecords(syncedRecords);
    if (queueItems.length > 0) {
      enqueueAndScheduleSync(queueItems);
    }
    appToast(`Đã lưu ${entries.length} HS và tự động điền tên cho ${matchedCount} bài thi khớp SBD!`, 'success');
  };

  const handleClearRoster = () => {
    const targetSessId = rosterTargetSessionId || activeSessionId;
    if (!targetSessId) return;
    clearSessionRoster(activeAccountKey, targetSessId);
    setSessionRoster([]);
    appToast('Đã xóa danh sách lớp khỏi đợt chấm hiện tại.', 'info');
  };

  const verify2FaIfEnabled = async (actionDescription: string): Promise<boolean> => {
    if (!userProfile?.twoFactorEnabled || !userProfile?.twoFactorPin) return true;
    return appVerifyPin(userProfile.twoFactorPin, {
      title: 'Xác thực mã PIN bảo mật 2 lớp (2FA)',
      message: `Vui lòng nhập mã PIN 6 số để tiếp tục: ${actionDescription}`
    });
  };

  const handleUpdateUserProfile = (nextProfile: UserProfile) => {
    save2FaForEmail(
      nextProfile.email,
      Boolean(nextProfile.twoFactorEnabled),
      nextProfile.twoFactorPin
    );
    setUserProfile(nextProfile);
  };

  const handleDeleteRecord = async (id: string, skipConfirm = false): Promise<boolean> => {
    const target = records.find(r => r.id === id);
    if (!skipConfirm) {
      const confirmed = await appConfirm({
        title: 'Xóa bài thi khỏi sổ điểm?',
        message: 'Bài thi và điểm của học sinh này sẽ bị xóa khỏi Sổ Điểm.',
        confirmLabel: 'Xóa bài thi',
        cancelLabel: 'Hủy',
        tone: 'danger'
      });
      if (!confirmed) return false;
    }
    deleteProofImage(id);
    savedProofImgDataRef.current.delete(id);
    confirmedIdbImageIdsRef.current.delete(id);
    setLocalImageIds(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setRecords(prev => prev.filter(r => r.id !== id));
    if (activeAccountKey !== 'guest' && target) {
      appendDrivePendingDeletes(activeAccountKey, 'records', [id]);
      const cleanedQ = removeSyncQueueKeys(activeAccountKey, [makeSyncQueueKey('record', id)]);
      syncQueueRef.current = cleanedQ;
      setSyncQueue(cleanedQ);
      if (user && canGrade && isOnline && sessionLockStatus === 'acquired') {
        deleteSubmissionFromCloud(target.sessionId || 'default_session', id).catch(console.warn);
        enqueueAndScheduleSync([
          {
            kind: 'session',
            id: target.sessionId || 'default_session',
            sessionId: target.sessionId || 'default_session'
          }
        ]);
      }
    }
    if (!skipConfirm) {
      appToast('Đã xóa bài thi khỏi sổ điểm.', 'info');
    }
    return true;
  };

  const handleClearHistory = async () => {
    const ok = await verify2FaIfEnabled('Xóa toàn bộ bài thi trong Sổ Điểm');
    if (!ok) return;
    const prevRecords = [...records];
    bgRestoreRunIdRef.current++;
    setBgRestoreProgress(null);
    clearAllProofImages();
    savedProofImgDataRef.current.clear();
    confirmedIdbImageIdsRef.current.clear();
    setLocalImageIds(new Set());
    setRecords([]);
    if (activeAccountKey !== 'guest' && prevRecords.length > 0) {
      appendDrivePendingDeletes(
        activeAccountKey,
        'records',
        prevRecords.map(r => r.id).filter(Boolean)
      );
    }
    appToast('Đã dọn sạch toàn bộ bài thi trong Sổ Điểm.', 'info');
  };

  // Update answer keys (and optionally default exam code) for a specific grading session & its current template
  const handleUpdateSessionAnswerKeys = (
    sessionId: string,
    updatedKeys: Record<string, AnswerKeyData>,
    markConfigured: boolean = true,
    preferredDefaultCode?: string
  ) => {
    const buildUpdated = (s: ExamSession): { next: ExamSession; uniformKeys: Record<string, AnswerKeyData> } => {
      const tmpl = templates.find(t => t.id === s.templateId) || templates[0];
      const sessionScoring =
        s.scoringByTemplate?.[s.templateId] ||
        extractTemplateScoringConfig(tmpl, undefined, Object.values(updatedKeys)[0]);
      const uniformKeys = applyScoringToAnswerKeyMap(updatedKeys, sessionScoring);
      const availableCodes = Object.keys(uniformKeys).sort((a, b) => a.localeCompare(b, 'vi'));
      const nextDefaultCode =
        preferredDefaultCode && uniformKeys[preferredDefaultCode]
          ? preferredDefaultCode
          : uniformKeys[s.defaultCode]
            ? s.defaultCode
            : availableCodes[0] || '101';

      return {
        uniformKeys,
        next: stampSessionForSync({
          ...s,
          defaultCode: nextDefaultCode,
          answerKeys: uniformKeys,
          answerKeyConfigured: markConfigured,
          answerKeysByTemplate: {
            ...(s.answerKeysByTemplate || {}),
            [s.templateId]: uniformKeys
          },
          answerKeyConfiguredByTemplate: {
            ...(s.answerKeyConfiguredByTemplate || {}),
            [s.templateId]: markConfigured
          },
          scoringByTemplate: {
            ...(s.scoringByTemplate || {}),
            [s.templateId]: sessionScoring
          }
        })
      };
    };

    const currentTarget = sessions.find(s => s.id === sessionId);
    const snapshotUpdate = currentTarget ? buildUpdated(currentTarget) : null;

    setSessions(prev =>
      prev.map(s => (s.id === sessionId ? buildUpdated(s).next : s))
    );

    if (sessionId === activeSessionId) {
      setAnswerKeys(snapshotUpdate ? snapshotUpdate.uniformKeys : updatedKeys);
    }

    enqueueAndScheduleSync([
      {
        kind: 'session',
        id: sessionId,
        sessionId,
        syncVersion: snapshotUpdate?.next.syncVersion
      }
    ]);
  };

  // Update per-question scoring ONCE for a session's template and apply uniformly to ALL exam codes of that session
  const handleUpdateSessionScoring = (
    sessionId: string,
    templateId: string,
    scoring: SessionScoringConfig
  ) => {
    const buildUpdated = (s: ExamSession): { next: ExamSession; uniformMap: Record<string, AnswerKeyData> } => {
      const tmpl = templates.find(t => t.id === templateId) || templates[0];
      const baseMap =
        s.answerKeysByTemplate?.[templateId] ||
        (s.templateId === templateId ? s.answerKeys : undefined) ||
        createInitialSessionAnswerKeys(tmpl, s.defaultCode || '101', scoring);
      const uniformMap = applyScoringToAnswerKeyMap(baseMap, scoring);

      return {
        uniformMap,
        next: stampSessionForSync({
          ...s,
          ...(s.templateId === templateId ? { answerKeys: uniformMap } : {}),
          answerKeysByTemplate: {
            ...(s.answerKeysByTemplate || {}),
            [templateId]: uniformMap
          },
          scoringByTemplate: {
            ...(s.scoringByTemplate || {}),
            [templateId]: scoring
          }
        })
      };
    };

    const currentTarget = sessions.find(s => s.id === sessionId);
    const snapshotUpdate = currentTarget ? buildUpdated(currentTarget) : null;

    setSessions(prev =>
      prev.map(s => (s.id === sessionId ? buildUpdated(s).next : s))
    );

    if (snapshotUpdate && sessionId === activeSessionId && currentTarget?.templateId === templateId) {
      setAnswerKeys(snapshotUpdate.uniformMap);
    }

    enqueueAndScheduleSync(
      [
        {
          kind: 'session',
          id: sessionId,
          sessionId,
          syncVersion: snapshotUpdate?.next.syncVersion
        }
      ],
      { immediate: true }
    );
  };

  // Switch the template bound to a grading session and isolate/load answer keys for that template
  const handleChangeSessionTemplate = (
    sessionId: string,
    newTemplateId: string,
    customTemplateObj?: ExamTemplate
  ) => {
    const chosenTemplate =
      customTemplateObj || templates.find(t => t.id === newTemplateId) || templates[0];

    const buildUpdated = (s: ExamSession): { next: ExamSession; nextKeys: Record<string, AnswerKeyData> } | null => {
      if (s.templateId === newTemplateId) return null;

      const prevByTemplate: Record<string, Record<string, AnswerKeyData>> = {
        ...(s.answerKeysByTemplate || {}),
        ...(s.answerKeys ? { [s.templateId]: s.answerKeys } : {})
      };
      const prevConfiguredByTemplate: Record<string, boolean> = {
        ...(s.answerKeyConfiguredByTemplate || {}),
        [s.templateId]: s.answerKeyConfigured !== false
      };
      const existingScoring = s.scoringByTemplate?.[newTemplateId];

      const existingKeysForNew = prevByTemplate[newTemplateId];
      const rawNextKeys = existingKeysForNew
        ? existingKeysForNew
        : createInitialSessionAnswerKeys(chosenTemplate, '101', existingScoring);
      const resolvedScoring =
        existingScoring ||
        extractTemplateScoringConfig(chosenTemplate, undefined, Object.values(rawNextKeys)[0]);
      const nextKeys = applyScoringToAnswerKeyMap(rawNextKeys, resolvedScoring);
      const nextConfigured = existingKeysForNew
        ? prevConfiguredByTemplate[newTemplateId] ?? false
        : false;

      const nextCodes = Object.keys(nextKeys).sort((a, b) => a.localeCompare(b, 'vi'));
      const nextDefaultCode = nextKeys[s.defaultCode] ? s.defaultCode : nextCodes[0] || '101';

      return {
        nextKeys,
        next: stampSessionForSync({
          ...s,
          templateId: newTemplateId,
          defaultCode: nextDefaultCode,
          answerKeys: nextKeys,
          answerKeyConfigured: nextConfigured,
          answerKeysByTemplate: {
            ...prevByTemplate,
            [newTemplateId]: nextKeys
          },
          answerKeyConfiguredByTemplate: {
            ...prevConfiguredByTemplate,
            [newTemplateId]: nextConfigured
          },
          scoringByTemplate: {
            ...(s.scoringByTemplate || {}),
            [newTemplateId]: resolvedScoring
          }
        })
      };
    };

    const currentTarget = sessions.find(s => s.id === sessionId);
    const snapshotUpdate = currentTarget ? buildUpdated(currentTarget) : null;

    setSessions(prev =>
      prev.map(s => {
        if (s.id !== sessionId) return s;
        const res = buildUpdated(s);
        return res ? res.next : s;
      })
    );

    if (snapshotUpdate && sessionId === activeSessionId) {
      setAnswerKeys(snapshotUpdate.nextKeys);
    }

    if (snapshotUpdate) {
      enqueueAndScheduleSync([
        {
          kind: 'session',
          id: sessionId,
          sessionId,
          syncVersion: snapshotUpdate.next.syncVersion
        }
      ]);
    }

    if (chosenTemplate) {
      appToast(
        `Đã gắn mẫu "${chosenTemplate.name}" cho đợt chấm và tải bộ đáp án riêng của mẫu này.`,
        'info',
        3200
      );
    }
  };

  // Create new session (always initialized with 3 default codes at A / Đ so user can tell it's unconfigured)
  const handleCreateSession = (
    name: string,
    classes: string[],
    subject: string,
    templateId: string,
    defaultCode: string,
    openAnswerKeysAfter: boolean = false,
    academicYear: string = '2026 - 2027',
    semester: string = 'HK1'
  ) => {
    const chosenTemplate = templates.find(t => t.id === templateId) || templates[0];
    const initialScoring = extractTemplateScoringConfig(chosenTemplate);
    const initialKeys = createInitialSessionAnswerKeys(chosenTemplate, defaultCode, initialScoring);
    const normalizedClasses = mergeClassLists(classes);
    const newSess: ExamSession = stampSessionForSync({
      id: 'sess_' + Date.now(),
      name,
      className: normalizedClasses.length === 1 ? normalizedClasses[0] : '',
      classes: normalizedClasses,
      subject,
      templateId,
      defaultCode,
      createdAt: new Date().toLocaleDateString('vi-VN'),
      answerKeys: initialKeys,
      answerKeyConfigured: false,
      answerKeysByTemplate: {
        [templateId]: initialKeys
      },
      answerKeyConfiguredByTemplate: {
        [templateId]: false
      },
      scoringByTemplate: {
        [templateId]: initialScoring
      },
      academicYear: academicYear.trim() || '2026 - 2027',
      semester: semester || 'HK1',
      isArchived: false
    });

    setSessions(prev => [newSess, ...prev]);
    setActiveSessionId(newSess.id);
    setFilterAcademicYear('ALL');
    setFilterSessionId(newSess.id);
    setFilterClassName('ALL');
    setAnswerKeys(initialKeys);

    enqueueAndScheduleSync([
      {
        kind: 'session',
        id: newSess.id,
        sessionId: newSess.id,
        syncVersion: newSess.syncVersion
      }
    ]);

    if (openAnswerKeysAfter) {
      setCurrentTab('answerKeys');
    }
  };

  // Update session metadata (name, academicYear, semester, subject, and optionally templateId via "Sửa đợt chấm")
  const handleUpdateSessionMeta = (
    sessionId: string,
    updates: Partial<Pick<ExamSession, 'name' | 'academicYear' | 'semester' | 'subject' | 'templateId'>>
  ) => {
    const templateChangedTo = updates.templateId;
    const chosenTemplate = templateChangedTo
      ? templates.find(t => t.id === templateChangedTo) || templates[0]
      : undefined;

    const applyUpdate = (s: ExamSession): { next: ExamSession; nextKeys?: Record<string, AnswerKeyData>; switchedTemplate: boolean } => {
      let next: ExamSession = {
        ...s,
        ...(updates.name !== undefined ? { name: updates.name.trim() || s.name } : {}),
        ...(updates.academicYear !== undefined ? { academicYear: updates.academicYear.trim() || s.academicYear } : {}),
        ...(updates.semester !== undefined ? { semester: updates.semester.trim() || s.semester } : {}),
        ...(updates.subject !== undefined ? { subject: updates.subject.trim() || s.subject } : {})
      };

      if (templateChangedTo && templateChangedTo !== s.templateId && chosenTemplate) {
        const prevByTemplate: Record<string, Record<string, AnswerKeyData>> = {
          ...(s.answerKeysByTemplate || {}),
          ...(s.answerKeys ? { [s.templateId]: s.answerKeys } : {})
        };
        const prevConfiguredByTemplate: Record<string, boolean> = {
          ...(s.answerKeyConfiguredByTemplate || {}),
          [s.templateId]: s.answerKeyConfigured !== false
        };
        const existingScoring = s.scoringByTemplate?.[templateChangedTo];
        const existingKeysForNew = prevByTemplate[templateChangedTo];
        const rawNextKeys = existingKeysForNew
          ? existingKeysForNew
          : createInitialSessionAnswerKeys(chosenTemplate, '101', existingScoring);
        const resolvedScoring =
          existingScoring ||
          extractTemplateScoringConfig(chosenTemplate, undefined, Object.values(rawNextKeys)[0]);
        const nextKeys = applyScoringToAnswerKeyMap(rawNextKeys, resolvedScoring);
        const nextConfigured = existingKeysForNew
          ? prevConfiguredByTemplate[templateChangedTo] ?? false
          : false;
        const nextCodes = Object.keys(nextKeys).sort((a, b) => a.localeCompare(b, 'vi'));
        const nextDefaultCode = nextKeys[s.defaultCode] ? s.defaultCode : nextCodes[0] || '101';

        next = stampSessionForSync({
          ...next,
          templateId: templateChangedTo,
          defaultCode: nextDefaultCode,
          answerKeys: nextKeys,
          answerKeyConfigured: nextConfigured,
          answerKeysByTemplate: {
            ...prevByTemplate,
            [templateChangedTo]: nextKeys
          },
          answerKeyConfiguredByTemplate: {
            ...prevConfiguredByTemplate,
            [templateChangedTo]: nextConfigured
          },
          scoringByTemplate: {
            ...(s.scoringByTemplate || {}),
            [templateChangedTo]: resolvedScoring
          }
        });
        return { next, nextKeys, switchedTemplate: true };
      }

      return { next: stampSessionForSync(next), switchedTemplate: false };
    };

    const currentTarget = sessions.find(s => s.id === sessionId);
    const snapshot = currentTarget ? applyUpdate(currentTarget) : null;

    setSessions(prev =>
      prev.map(s => (s.id === sessionId ? applyUpdate(s).next : s))
    );

    if (snapshot?.switchedTemplate && snapshot.nextKeys && sessionId === activeSessionId) {
      setAnswerKeys(snapshot.nextKeys);
    }

    if (updates.name !== undefined) {
      const nextName = updates.name.trim();
      if (nextName) {
        setRecords(prev =>
          prev.map(r => (r.sessionId === sessionId ? { ...r, sessionName: nextName } : r))
        );
      }
    }

    enqueueAndScheduleSync([
      {
        kind: 'session',
        id: sessionId,
        sessionId,
        syncVersion: snapshot?.next.syncVersion
      }
    ]);

    if (snapshot?.switchedTemplate && chosenTemplate) {
      appToast(
        `Đã đổi mẫu phiếu đợt chấm sang "${chosenTemplate.name}" và tải bộ đáp án tương ứng.`,
        'info',
        3200
      );
    }
  };

  // Add class(es) into an existing session's class dropdown list
  const handleAddClassToSession = (sessionId: string, classesToAdd: string[]) => {
    const cleanToAdd = mergeClassLists(classesToAdd);
    if (cleanToAdd.length === 0) return;

    setSessions(prev =>
      prev.map(s => {
        if (s.id !== sessionId) return s;
        const merged = mergeClassLists(s.classes, parseClassListInput(s.className || ''), cleanToAdd);
        return stampSessionForSync({
          ...s,
          classes: merged,
          className: merged.length === 1 ? merged[0] : ''
        });
      })
    );

    enqueueAndScheduleSync([{ kind: 'session', id: sessionId, sessionId }]);
  };

  // Toggle Archive / Hide status for an individual session (keeps its records in Sổ Điểm)
  const handleToggleArchiveSession = (sessionId: string) => {
    const target = sessions.find(s => s.id === sessionId);
    if (!target) return;
    const nextArchived = !target.isArchived;

    const updatedSessions = sessions.map(s =>
      s.id === sessionId ? stampSessionForSync({ ...s, isArchived: nextArchived }) : s
    );
    setSessions(updatedSessions);
    enqueueAndScheduleSync([{ kind: 'session', id: sessionId, sessionId }]);

    if (!nextArchived) {
      void hydrateArchivedSessionsOnDemand([sessionId]);
    }

    if (nextArchived && sessionId === activeSessionId) {
      const nextActive = updatedSessions.find(s => !s.isArchived) || updatedSessions[0];
      if (nextActive) {
        setActiveSessionId(nextActive.id);
      }
    }
  };

  // Remove only heavy base64 images from a single session while preserving all student scores
  const handleStripSessionImages = (sessionId: string) => {
    const sessionRecordIds = records.filter(r => r.sessionId === sessionId).map(r => r.id);
    deleteProofImages(sessionRecordIds);
    sessionRecordIds.forEach(id => {
      savedProofImgDataRef.current.delete(id);
      confirmedIdbImageIdsRef.current.delete(id);
    });
    setLocalImageIds(prev => {
      const next = new Set(prev);
      sessionRecordIds.forEach(id => next.delete(id));
      return next;
    });
    setRecords(prev =>
      prev.map(r =>
        r.sessionId === sessionId
          ? { ...r, annotatedImgData: undefined }
          : r
      )
    );
  };

  // Delete an individual session together with all graded records belonging to that session (including last remaining one)
  const handleDeleteSingleSession = (sessionId: string) => {
    const sessionRecordIds = records.filter(r => r.sessionId === sessionId).map(r => r.id);
    deleteProofImages(sessionRecordIds);
    sessionRecordIds.forEach(id => {
      savedProofImgDataRef.current.delete(id);
      confirmedIdbImageIdsRef.current.delete(id);
    });
    setLocalImageIds(prev => {
      const next = new Set(prev);
      sessionRecordIds.forEach(id => next.delete(id));
      return next;
    });
    const remaining = sessions.filter(s => s.id !== sessionId);
    setSessions(remaining);
    setRecords(prev => prev.filter(r => r.sessionId !== sessionId));

    if (remaining.length === 0) {
      setActiveSessionId('');
      setFilterAcademicYear('ALL');
      setFilterSessionId('ALL');
      setFilterClassName('ALL');
    } else {
      if (activeSessionId === sessionId) {
        const nextActive = remaining.find(s => !s.isArchived) || remaining[0];
        setActiveSessionId(nextActive ? nextActive.id : '');
      }
      if (filterSessionId === sessionId) {
        setFilterSessionId('ALL');
        setFilterClassName('ALL');
      }
    }

    if (activeAccountKey !== 'guest') {
      appendDrivePendingDeletes(activeAccountKey, 'sessions', [sessionId]);
      const dropKeys = [
        makeSyncQueueKey('session', sessionId),
        ...sessionRecordIds.map(rid => makeSyncQueueKey('record', rid))
      ];
      const cleanedQ = removeSyncQueueKeys(activeAccountKey, dropKeys);
      syncQueueRef.current = cleanedQ;
      setSyncQueue(cleanedQ);
      if (user && canGrade && isOnline && sessionLockStatus === 'acquired') {
        deleteSessionFromCloud(sessionId).catch(console.warn);
        trashSessionDataOnDrive(sessionId, false)
          .then(trashed => {
            if (trashed) removeDrivePendingDeletes(activeAccountKey, 'sessions', [sessionId]);
          })
          .catch(console.warn);
      }
    }
  };

  // Delete all grading sessions and their records, leaving Session & Academic Year lists empty
  const handleDeleteAllSessions = async (): Promise<boolean> => {
    const ok = await verify2FaIfEnabled('Xóa toàn bộ các đợt chấm và bài thi');
    if (!ok) return false;
    const oldSessionIds = sessions.map(s => s.id);
    clearAllProofImages();
    setLocalImageIds(new Set());
    setSessions([]);
    setRecords([]);
    setActiveSessionId('');
    setFilterAcademicYear('ALL');
    setFilterSessionId('ALL');
    setFilterClassName('ALL');

    if (activeAccountKey !== 'guest' && oldSessionIds.length > 0) {
      appendDrivePendingDeletes(activeAccountKey, 'sessions', oldSessionIds);
      if (user && canGrade && isOnline) {
        Promise.allSettled(
          oldSessionIds.map(async id => {
            const trashed = await trashSessionDataOnDrive(id, false);
            if (trashed) removeDrivePendingDeletes(activeAccountKey, 'sessions', [id]);
          })
        ).catch(console.warn);
      }
    }
    return true;
  };

  // Hydrate missing images (from IndexedDB or Google Drive) before building ZIP archive
  const hydrateRecordsForZip = async (targetRecords: GradedRecord[]): Promise<GradedRecord[]> => {
    const acctKey = activeAccountKeyRef.current;
    if (acctKey && acctKey !== 'guest') {
      const recovered = await migrateLegacyImagesToNamespace(
        acctKey,
        targetRecords.map(r => r.id),
        userRef.current?.uid ? [userRef.current.uid] : []
      ).catch(() => 0);
      if (recovered > 0) {
        const ids = await getAllStoredProofImageIds().catch(() => new Set<string>());
        ids.forEach(id => confirmedIdbImageIdsRef.current.add(id));
        setLocalImageIds(ids);
      }
    }

    const needsHydration = targetRecords.some(r => !r.annotatedImgData);
    if (!needsHydration) return targetRecords;

    const missingRemoteCount = targetRecords.filter(
      r => !r.annotatedImgData && !localImageIds.has(r.id) && r.driveFileId
    ).length;
    if (missingRemoteCount > 0) {
      appToast(`Đang tải ${missingRemoteCount} ảnh bài thi từ Google Drive để nén ZIP...`, 'info', 3500);
    }

    const hydrated = [...targetRecords];
    const BATCH = 4;
    for (let i = 0; i < hydrated.length; i += BATCH) {
      await Promise.all(
        hydrated.slice(i, i + BATCH).map(async (rec, offset) => {
          if (rec.annotatedImgData) return;
          const img = await ensureRecordImageHydrated(rec, true);
          if (img) {
            hydrated[i + offset] = { ...rec, annotatedImgData: img };
          }
        })
      );
    }
    return hydrated;
  };

  // Export single session backup ZIP (across all classes of that session)
  const handleExportSingleSessionZip = async (sessionId: string) => {
    const targetSess = sessions.find(s => s.id === sessionId);
    if (!targetSess) {
      appAlert('Đợt chấm này chưa có bài thi nào để nén ZIP.', 'warning');
      return;
    }
    if (unhydratedArchivedSessionIdsRef.current.has(sessionId)) {
      await hydrateArchivedSessionsOnDemand([sessionId]);
    }
    const targetRecs = recordsRef.current.filter(r => r.sessionId === sessionId);
    if (targetRecs.length === 0) {
      appAlert('Đợt chấm này chưa có bài thi nào để nén ZIP.', 'warning');
      return;
    }
    const hydratedRecs = await hydrateRecordsForZip(targetRecs);
    const classes = Array.from(new Set(hydratedRecs.map(r => r.className).filter(Boolean)));
    const labelClass = classes.length === 1 ? classes[0] : `${classes.length}_Lop`;
    const zipSummary = await exportResultsZip(hydratedRecs, sessions, {
      ...targetSess,
      className: labelClass
    });
    if (zipSummary.missingImages > 0) {
      appAlert(
        `Đã tải file ZIP (${zipSummary.includedImages}/${zipSummary.totalRecords} ảnh).\n\nLưu ý: Có ${zipSummary.missingImages} bài thi hiện không còn ảnh trong bộ nhớ trình duyệt này và cũng chưa có ảnh trên Google Drive (chỉ giữ điểm số & đáp án).`,
        'warning',
        'Tải ZIP Thiếu Ảnh'
      );
    } else {
      appToast(`Đã tải ZIP đầy đủ ${zipSummary.includedImages}/${zipSummary.totalRecords} ảnh bài thi.`, 'success');
    }
  };

  const sanitizeFilenamePart = (val: string) =>
    (val || 'OMR')
      .trim()
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '_');

  const getExportTargetRecords = (overrideSessionId?: string, overrideClassName?: string) => {
    const sessId = typeof overrideSessionId === 'string' ? overrideSessionId : filterSessionId;
    const clsName = typeof overrideClassName === 'string' ? overrideClassName : filterClassName;
    const normCls = clsName.trim().toLowerCase();
    const applyYearFilter = typeof overrideSessionId !== 'string' && filterAcademicYear !== 'ALL';
    const yearSessionIds = applyYearFilter
      ? new Set(
          sessions
            .filter(s => (s.academicYear || '2026 - 2027').trim() === filterAcademicYear)
            .map(s => s.id)
        )
      : null;

    return records.filter(r => {
      const matchYear = !yearSessionIds || yearSessionIds.has(r.sessionId);
      const matchSession = sessId === 'ALL' || r.sessionId === sessId;
      const matchClass = clsName === 'ALL' || (r.className || '').trim().toLowerCase() === normCls;
      return matchYear && matchSession && matchClass;
    });
  };

  const fallbackEmptySession: ExamSession = {
    id: 'sess_import',
    name: 'Đợt Nạp Dữ Liệu',
    className: '',
    classes: [],
    subject: 'Tin học',
    templateId: activeTemplate.id,
    defaultCode: '101',
    createdAt: new Date().toLocaleDateString('vi-VN'),
    academicYear: '2026 - 2027',
    semester: 'HK1'
  };

  const getExportClassLabel = (targetRecords: GradedRecord[], overrideClassName?: string) => {
    const clsName = typeof overrideClassName === 'string' ? overrideClassName : filterClassName;
    if (clsName !== 'ALL' && clsName.trim()) return clsName.trim();
    const classes = Array.from(new Set(targetRecords.map(r => r.className).filter(Boolean)));
    if (classes.length === 1) return classes[0];
    if (classes.length > 1) return `${classes.length}_Lop`;
    return activeSession?.className || 'CacLop';
  };

  const getExportSession = (targetRecords: GradedRecord[], overrideSessionId?: string): ExamSession => {
    const baseSess = activeSession || fallbackEmptySession;
    const sessId = typeof overrideSessionId === 'string' ? overrideSessionId : filterSessionId;
    if (sessId !== 'ALL') {
      const matched = sessions.find(s => s.id === sessId);
      if (matched) return matched;
    }
    const distinctSessionIds = Array.from(new Set(targetRecords.map(r => r.sessionId).filter(Boolean)));
    if (distinctSessionIds.length === 1) {
      const matched = sessions.find(s => s.id === distinctSessionIds[0]);
      if (matched) return matched;
      return {
        ...baseSess,
        id: distinctSessionIds[0],
        name: targetRecords[0]?.sessionName || baseSess.name
      };
    }
    if (distinctSessionIds.length > 1) {
      return {
        ...baseSess,
        name: `${distinctSessionIds.length}_Dot`
      };
    }
    return baseSess;
  };

  // Download all papers, JSON data, and CSV as a single ZIP file
  const handleDownloadZip = async (overrideSessionId?: string, overrideClassName?: string) => {
    const targetRecords = getExportTargetRecords(overrideSessionId, overrideClassName);

    if (targetRecords.length === 0) {
      appAlert('Chưa có bài thi nào phù hợp lớp và đợt đang chọn để nén file ZIP.', 'warning');
      return;
    }

    const hydratedRecords = await hydrateRecordsForZip(targetRecords);
    const labelClass = getExportClassLabel(hydratedRecords, overrideClassName);
    const targetSession = getExportSession(hydratedRecords, overrideSessionId);
    const zipSummary = await exportResultsZip(hydratedRecords, sessions, {
      ...targetSession,
      className: labelClass
    });
    if (zipSummary.missingImages > 0) {
      appAlert(
        `Đã tải file ZIP (${zipSummary.includedImages}/${zipSummary.totalRecords} ảnh).\n\nLưu ý: Có ${zipSummary.missingImages} bài thi hiện không còn ảnh trong bộ nhớ trình duyệt này và cũng chưa có ảnh trên Google Drive (chỉ giữ điểm số & đáp án).`,
        'warning',
        'Tải ZIP Thiếu Ảnh'
      );
    } else {
      appToast(`Đã tải ZIP đầy đủ ${zipSummary.includedImages}/${zipSummary.totalRecords} ảnh bài thi.`, 'success');
    }
  };

  // Import previously exported .ZIP or .JSON results into Sổ Điểm for viewing and re-grading
  const handleImportArchive = async (file: File) => {
    try {
      const imported = await importArchiveFile(file, activeSession || fallbackEmptySession);

      if (imported.sessions.length > 0) {
        setSessions(prev => {
          const existingIds = new Set(prev.map(s => s.id));
          const merged = [...prev];
          imported.sessions.forEach(s => {
            if (!existingIds.has(s.id)) {
              const normalizedClasses = mergeClassLists(
                s.classes,
                parseClassListInput(s.className || '')
              );
              merged.push({
                ...s,
                classes: normalizedClasses,
                className: normalizedClasses.length === 1 ? normalizedClasses[0] : ''
              });
            }
          });
          return merged;
        });
        if (!activeSessionId) {
          setActiveSessionId(imported.sessions[0].id);
        }
      }

      setRecords(prev => {
        const byId = new Map(prev.map(r => [r.id, r]));
        imported.records.forEach(r => {
          byId.set(r.id, r);
        });
        const importedIds = new Set(imported.records.map(r => r.id));
        const remaining = prev.filter(r => !importedIds.has(r.id));
        return [...imported.records, ...remaining];
      });

      const importedSessionIds = Array.from(new Set(imported.records.map(r => r.sessionId)));
      if (importedSessionIds.length === 1) {
        setFilterSessionId(importedSessionIds[0]);
      } else {
        setFilterSessionId('ALL');
      }
      setFilterClassName('ALL');
      setCurrentTab('history');

      const legacyNote = imported.sourceType === 'zip_legacy'
        ? '\n(Lưu ý: Tệp ZIP phiên bản cũ chỉ chứa ảnh & bảng tổng điểm; các tệp tải xuống từ nay sẽ giữ đủ từng câu trả lời.)'
        : '';
      appAlert(
        `Đã nạp thành công ${imported.records.length} bài thi từ "${file.name}" vào Sổ Điểm!\nThầy/Cô có thể bấm "Ảnh Bài" để xem lại hoặc "Phúc khảo" để chấm lại từng bài.${legacyNote}`,
        'success',
        'Nạp Dữ Liệu Thành Công'
      );
    } catch (err: any) {
      appAlert(err?.message || 'Không thể đọc tệp kết quả đã tải lên.', 'error');
    }
  };

  // Export CSV (supports chuẩn BGD, vnEdu, SMAS, K12Online, Moodle)
  const handleExportCsv = (
    lmsFormat: string = 'standard',
    overrideSessionId?: string,
    overrideClassName?: string
  ) => {
    const targetRecords = getExportTargetRecords(overrideSessionId, overrideClassName);

    if (targetRecords.length === 0) {
      appAlert('Chưa có bài thi nào phù hợp lớp và đợt đang chọn để xuất bảng điểm.', 'warning');
      return;
    }

    const labelClass = getExportClassLabel(targetRecords, overrideClassName);
    const targetSession = getExportSession(targetRecords, overrideSessionId);
    const csv = generateLmsCsv(targetRecords, lmsFormat, sessions, templates);
    const formatSuffix = lmsFormat === 'standard' ? '' : `_${lmsFormat.toUpperCase()}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bang_Diem_${sanitizeFilenamePart(targetSession.name)}_Lop_${sanitizeFilenamePart(labelClass)}${formatSuffix}_${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    appToast(`Đã xuất bảng điểm Excel${formatSuffix ? ` (${lmsFormat.toUpperCase()})` : ''} Lớp ${labelClass} (${targetRecords.length} bài).`, 'success');
  };

  // Export & sync strictly into ONE root folder: OMR_Data_Sync / <Tên đợt> / Lớp <Tên lớp>
  // (includes exam sheet images, session_data.json, and updated BangDiem_*.csv)
  const handleExportToDrive = async (overrideSessionId?: string, overrideClassName?: string) => {
    if (!canGrade) {
      handleRequireGradingAuth();
      return;
    }
    const targetRecords = getExportTargetRecords(overrideSessionId, overrideClassName);

    if (targetRecords.length === 0) {
      appAlert('Chưa có dữ liệu bài thi nào phù hợp lớp và đợt đang chọn để xuất lên Google Drive.', 'warning');
      return;
    }

    const labelClass = getExportClassLabel(targetRecords, overrideClassName);
    const targetSession = getExportSession(targetRecords, overrideSessionId);
    const confirmed = await appConfirm({
      title: 'Đồng bộ vào OMR_Data_Sync',
      message: `Lưu bảng điểm CSV, dữ liệu đợt và toàn bộ ảnh bài thi (${targetRecords.length} bài) vào thư mục duy nhất OMR_Data_Sync / Đợt / Lớp trên Google Drive của bạn?`,
      confirmLabel: 'Đồng bộ ngay',
      cancelLabel: 'Để sau',
      tone: 'primary'
    });
    if (!confirmed) return;

    const pinOk = await verify2FaIfEnabled('Đồng bộ bảng điểm và ảnh lên Google Drive');
    if (!pinOk) return;

    try {
      // 1. Sync pending records, session_data.json, AND missing exam sheet images into OMR_Data_Sync first
      const syncResult = await handleSyncPendingToCloud(undefined, {
        interactiveDrive: true,
        syncReason: 'drive_export_sync'
      });

      // 2. Group target records by (sessionId, className) so each class gets its own clean subfolder inside its session
      const rootSyncId = await getOrCreateSyncFolder(true);
      const grouped = new Map<
        string,
        { session: ExamSession; className: string; recs: GradedRecord[] }
      >();

      targetRecords.forEach(rec => {
        const sid = rec.sessionId || targetSession.id || 'default_session';
        const sessObj =
          sessions.find(s => s.id === sid) || {
            ...targetSession,
            id: sid,
            name: rec.sessionName || targetSession.name || 'Đợt chấm'
          };
        const clsName = (rec.className || 'Chưa phân lớp').trim();
        const key = `${sid}::${clsName.toLowerCase()}`;
        const existing = grouped.get(key);
        if (existing) {
          existing.recs.push(rec);
        } else {
          grouped.set(key, { session: sessObj, className: clsName, recs: [rec] });
        }
      });

      let exportedCsvCount = 0;
      for (const group of grouped.values()) {
        const folderId = await getOrCreateSessionClassSyncFolder(
          rootSyncId,
          group.session.name,
          group.className,
          true
        );
        const cleanSession = sanitizeFilenamePart(group.session.name);
        const cleanClass = sanitizeFilenamePart(group.className);
        const csvContent = generateLmsCsv(group.recs, 'standard', sessions, templates);
        const csvName = `BangDiem_${cleanSession}_Lop_${cleanClass}.csv`;
        await upsertFileInSyncFolder(csvName, 'text/csv', csvContent, folderId, true);
        exportedCsvCount++;
      }

      const latestStoredIds = await getAllStoredProofImageIds().catch(() => new Set<string>());
      const latestById = new Map(recordsRef.current.map(r => [r.id, r]));
      const missingEverywhereCount = targetRecords.filter(r => {
        const latest = latestById.get(r.id) || r;
        const hasDrive = Boolean(latest.driveFileId);
        const hasLocal = Boolean(latest.annotatedImgData) || latestStoredIds.has(latest.id);
        return !hasDrive && !hasLocal;
      }).length;
      const syncedOnDriveCount = targetRecords.filter(r => {
        const latest = latestById.get(r.id) || r;
        return Boolean(latest.driveFileId);
      }).length;

      const imgParts: string[] = [];
      if (syncResult && syncResult.syncedImages > 0) {
        imgParts.push(`Đã tải thêm ${syncResult.syncedImages} ảnh bài thi.`);
      } else if (syncedOnDriveCount > 0) {
        imgParts.push(`Đã có ${syncedOnDriveCount}/${targetRecords.length} ảnh trên Drive.`);
      }
      const imgSummary = imgParts.length > 0 ? ` • ${imgParts.join(' ')}` : '';
      const warningMessages: string[] = [];
      if (syncResult?.driveWarning) {
        warningMessages.push(syncResult.driveWarning);
      }
      if (missingEverywhereCount > 0) {
        warningMessages.push(
          `Có ${missingEverywhereCount}/${targetRecords.length} bài thi không còn ảnh trong trình duyệt này và chưa từng được lưu lên Drive (nên không thể tạo file ảnh).`
        );
      }
      const warningSuffix =
        warningMessages.length > 0 ? `\n\nLưu ý ảnh: ${warningMessages.join(' • ')}` : '';
      const destPreview =
        grouped.size === 1
          ? (() => {
              const only = Array.from(grouped.values())[0];
              return `OMR_Data_Sync / ${sanitizeDriveFolderName(only.session.name, 'Đợt chấm', 80)} / ${formatSyncClassFolderName(only.className)}`;
            })()
          : `OMR_Data_Sync (${exportedCsvCount} thư mục lớp theo từng đợt)`;

      appAlert(
        `Đã lưu ${exportedCsvCount} bảng điểm CSV vào "${destPreview}"${imgSummary}${warningSuffix}`,
        warningMessages.length > 0 ? 'warning' : 'success',
        warningMessages.length > 0 ? 'Đồng Bộ Có Lưu Ý (Thiếu Ảnh)' : 'Đồng Bộ Google Drive Thành Công'
      );
    } catch (err: any) {
      console.warn('Drive export note:', err);
      appAlert('Không thể xuất lên Google Drive: ' + (err.message || err), 'error');
    }
  };

  const handleOpenSignInModal = (message?: string | null) => {
    setSignInModalMessage(message ?? null);
    setIsSignInModalOpen(true);
  };

  const handleRequireGradingAuth = () => {
    if (user && isMemberAccessPending) {
      appToast('Đang kiểm tra quyền tài khoản, vui lòng thử lại sau giây lát...', 'info', 2200);
      return;
    }
    if (user && !canGrade) {
      handleOpenSignInModal(
        authStatus.message ||
          `Tài khoản (${user.email}) chưa được cấp quyền sử dụng chức năng chấm bài. Vui lòng đổi Gmail đã được cấp phép hoặc liên hệ ${SUPPORT_CONTACT_EMAIL}.`
      );
      return;
    }
    handleOpenSignInModal(
      `Vui lòng đăng nhập bằng tài khoản Google để sử dụng chức năng chấm bài, hoặc liên hệ ${SUPPORT_CONTACT_EMAIL} để được cấp quyền sử dụng.`
    );
  };

  // Compact deterministic dual-FNV-1a hash (~32 bytes per session) so localStorage NEVER overflows even with 50,000 papers
  const hashSyncPayloadCompact = (raw: string, count: number): string => {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < raw.length; i++) {
      const c = raw.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= c + ((i & 0xff) << 8);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return `h2:${count}:${(h1 >>> 0).toString(16)}:${(h2 >>> 0).toString(16)}`;
  };

  const getSessionBundleSyncSignature = (s: ExamSession, sessionRecords: GradedRecord[]): string => {
    try {
      const compactRecords = sessionRecords
        .map(r => ({
          id: r.id,
          sn: r.studentName,
          sid: r.studentId,
          cls: r.className,
          ec: r.examCode,
          ts: r.totalScore,
          p1: r.scoreP1,
          p2: r.scoreP2,
          p3: r.scoreP3,
          p4: r.scoreP4,
          st: r.gradingStatus || 'ok',
          df: r.driveFileId || '',
          t: r.timestamp
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
      const serialized = JSON.stringify({
        id: s.id,
        name: s.name,
        className: s.className,
        classes: s.classes,
        subject: s.subject,
        templateId: s.templateId,
        defaultCode: s.defaultCode,
        academicYear: s.academicYear,
        semester: s.semester,
        isArchived: Boolean(s.isArchived),
        answerKeys: s.answerKeys,
        answerKeysByTemplate: s.answerKeysByTemplate,
        scoringByTemplate: s.scoringByTemplate,
        records: compactRecords
      });
      return hashSyncPayloadCompact(serialized, sessionRecords.length);
    } catch {
      return `h2:${sessionRecords.length}:${s.id}:${s.templateId}`;
    }
  };

  const readDriveSyncedSignatures = (accountKey: string): Record<string, string> => {
    if (!accountKey || accountKey === 'guest') return {};
    try {
      const raw = localStorage.getItem(getScopedStorageKey(accountKey, 'drive_synced_sessions'));
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, string>;
      // Drop oversized legacy raw-JSON signatures cleanly so storage stays tiny
      const clean: Record<string, string> = {};
      Object.entries(parsed).forEach(([k, v]) => {
        if (typeof v === 'string' && v.startsWith('h2:')) {
          clean[k] = v;
        }
      });
      return clean;
    } catch {
      return {};
    }
  };

  const writeDriveSyncedSignatures = (accountKey: string, map: Record<string, string>) => {
    if (!accountKey || accountKey === 'guest') return;
    try {
      const compactMap: Record<string, string> = {};
      Object.entries(map).forEach(([k, v]) => {
        if (typeof v === 'string' && v.startsWith('h2:')) {
          compactMap[k] = v;
        }
      });
      localStorage.setItem(getScopedStorageKey(accountKey, 'drive_synced_sessions'), JSON.stringify(compactMap));
    } catch {
      // ignore quota
    }
  };

  const readDrivePendingDeletes = (accountKey: string, kind: 'sessions' | 'records'): string[] => {
    if (!accountKey || accountKey === 'guest') return [];
    try {
      const raw = localStorage.getItem(getScopedStorageKey(accountKey, `drive_deleted_${kind}`));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };

  const appendDrivePendingDeletes = (accountKey: string, kind: 'sessions' | 'records', ids: string[]) => {
    if (!accountKey || accountKey === 'guest' || ids.length === 0) return;
    try {
      const merged = Array.from(new Set([...readDrivePendingDeletes(accountKey, kind), ...ids])).slice(-2000);
      localStorage.setItem(getScopedStorageKey(accountKey, `drive_deleted_${kind}`), JSON.stringify(merged));
    } catch {
      // ignore
    }
  };

  const removeDrivePendingDeletes = (accountKey: string, kind: 'sessions' | 'records', ids: string[]) => {
    if (!accountKey || accountKey === 'guest' || ids.length === 0) return;
    try {
      const drop = new Set(ids);
      const next = readDrivePendingDeletes(accountKey, kind).filter(id => !drop.has(id));
      localStorage.setItem(getScopedStorageKey(accountKey, `drive_deleted_${kind}`), JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // Accurate pending Cloud/Drive sync count: ONLY truly unsynced records, queued edits, or unuploaded local proof images
  const unsyncedRecordsCount = records.filter(
    r =>
      r.syncedToCloud !== true ||
      r.syncStatus === 'pending' ||
      r.syncStatus === 'error' ||
      (!r.driveFileId && (Boolean(r.annotatedImgData) || localImageIds.has(r.id)))
  ).length;
  const queuedRecordsCount = syncQueue.filter(q => q.kind === 'record').length;
  const pendingSyncCount = Math.max(unsyncedRecordsCount, queuedRecordsCount);

  // Non-blocking background worker downloading synced exam sheet images from Google Drive
  const startBackgroundImageRestore = (missingDriveRecords: GradedRecord[]) => {
    if (missingDriveRecords.length === 0) return;
    const runId = ++bgRestoreRunIdRef.current;
    const total = missingDriveRecords.length;
    let completed = 0;
    let downloadedCount = 0;

    setBgRestoreProgress({
      phase: 'restore_images',
      current: 0,
      total,
      message: `Đang tải ngầm ảnh bài thi từ Google Drive (0/${total})...`
    });

    (async () => {
      const CONCURRENCY = 3;
      let cursor = 0;

      const worker = async () => {
        while (cursor < missingDriveRecords.length) {
          if (bgRestoreRunIdRef.current !== runId) return;
          const rec = missingDriveRecords[cursor++];
          if (!rec?.driveFileId) {
            completed++;
            continue;
          }
          const img = await ensureRecordImageHydrated(rec, false);
          if (bgRestoreRunIdRef.current !== runId) return;
          completed++;
          if (img) downloadedCount++;
          setBgRestoreProgress({
            phase: 'restore_images',
            current: completed,
            total,
            message: `Đang tải ngầm ảnh bài thi từ Google Drive (${completed}/${total})...`
          });
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, missingDriveRecords.length) }, () => worker())
      );

      if (bgRestoreRunIdRef.current === runId) {
        setBgRestoreProgress(null);
        if (downloadedCount > 0) {
          appToast(
            `Đã tải xong ${downloadedCount}/${total} ảnh bài thi từ Google Drive về thiết bị!`,
            'success',
            3800
          );
        }
      }
    })();
  };

  // Helpers for 3-way version comparison (syncVersion first, then updatedAt timestamp)
  const parseTimeMs = (iso?: string): number => {
    if (!iso) return 0;
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? 0 : ms;
  };

  const isCandidateNewer = (
    candidate: { syncVersion?: number; updatedAt?: string },
    current: { syncVersion?: number; updatedAt?: string }
  ): boolean => {
    const cVer = typeof candidate.syncVersion === 'number' ? candidate.syncVersion : 0;
    const curVer = typeof current.syncVersion === 'number' ? current.syncVersion : 0;
    if (cVer !== curVer) return cVer > curVer;
    return parseTimeMs(candidate.updatedAt) > parseTimeMs(current.updatedAt);
  };

  // Dual-cloud Auto-Push & Manual Sync:
  // 1. Writes changed sessions & submissions to Cloud Firestore (enforced by activeDeviceId lock)
  // 2. Compresses & uploads unsynced exam images to Google Drive (OMR_Data_Sync / <Session> / Lớp <Class>)
  // 3. Writes smart-merged session_data.json & omr_workspace_index.json to Google Drive
  // 4. Never pops up OAuth dialogs when interactiveDrive === false; instead flags `driveAuthNeeded`
  const handleSyncPendingToCloud = async (
    onProgress?: (info: CloudSyncProgressInfo) => void,
    options?: { interactiveDrive?: boolean; silent?: boolean; syncReason?: string }
  ): Promise<{
    syncedSessions: number;
    syncedRecords: number;
    syncedImages: number;
    alreadyUpToDate: boolean;
    driveWarning?: string;
  } | null> => {
    const currentUser = userRef.current;
    const canGradeNow = canGradeRef.current;
    const interactiveDrive = options?.interactiveDrive !== false;
    const syncReason = options?.syncReason || (interactiveDrive ? 'manual' : 'auto');

    if (!currentUser || !canGradeNow) {
      if (interactiveDrive) handleRequireGradingAuth();
      return null;
    }

    if (sessionLockStatusRef.current !== 'acquired') {
      if (interactiveDrive) {
        setIsSessionLockModalOpen(true);
      }
      return null;
    }

    if (!isOnlineRef.current) {
      return null;
    }

    const acctKey = activeAccountKeyRef.current;
    const currentSessions = sessionsRef.current;
    const currentRecords = recordsRef.current;
    const currentTemplates = templatesRef.current;
    const currentActiveSession =
      currentSessions.find(s => s.id === activeSessionIdRef.current) || currentSessions[0];
    const currentActiveTemplate =
      currentTemplates.find(t => t.id === currentActiveSession?.templateId) || currentTemplates[0];

    const prevSigMap = readDriveSyncedSignatures(acctKey);
    const nextSigMap: Record<string, string> = { ...prevSigMap };
    const pendingDeletedSessions = readDrivePendingDeletes(acctKey, 'sessions');
    const pendingDeletedRecords = new Set(readDrivePendingDeletes(acctKey, 'records'));

    // Synchronously acquire Drive OAuth token FIRST on interactive clicks (zero await before popup!)
    // so iOS Safari / Chrome preserve the user click gesture and do not block or detach the popup tab.
    let preAuthDriveWarning: string | undefined;
    if (interactiveDrive && !hasActiveDriveSyncToken()) {
      const likelyNeedsDriveWork =
        syncQueueRef.current.length > 0 ||
        pendingDeletedSessions.length > 0 ||
        currentSessions.some(s => s.syncStatus === 'pending') ||
        currentRecords.some(
          r =>
            r.syncedToCloud !== true ||
            r.syncStatus === 'pending' ||
            r.syncStatus === 'error' ||
            (!r.driveFileId && (Boolean(r.annotatedImgData) || localImageIds.has(r.id)))
        );
      if (likelyNeedsDriveWork) {
        try {
          await reauthorizePrimaryDriveToken(true);
          setDriveAuthNeeded(false);
        } catch (preDriveErr: any) {
          preAuthDriveWarning =
            preDriveErr?.message ||
            'Chưa kết nối được Google Drive. Hệ thống sẽ vẫn lưu điểm số an toàn lên Cloud.';
          setDriveAuthNeeded(true);
        }
      }
    }

    if (acctKey && acctKey !== 'guest' && currentRecords.length > 0) {
      await migrateLegacyImagesToNamespace(
        acctKey,
        currentRecords.map(r => r.id),
        currentUser?.uid ? [currentUser.uid] : []
      ).catch(() => 0);
    }
    const storedImageIds = await getAllStoredProofImageIds();

    // Group current records by sessionId and ensure synthetic parent sessions exist for orphan records
    const sessionById = new Map<string, ExamSession>();
    currentSessions.forEach(s => sessionById.set(s.id, s));

    const recordsBySessionId = new Map<string, GradedRecord[]>();
    currentRecords.forEach(rec => {
      const sid = rec.sessionId || 'default_session';
      if (!sessionById.has(sid)) {
        sessionById.set(sid, {
          id: sid,
          name: rec.sessionName || 'Đợt chấm',
          className: rec.className || '',
          classes: rec.className ? [rec.className] : [],
          subject: currentActiveSession?.subject || '',
          templateId: currentActiveTemplate?.id || 'tmpl_htm_12_2_1_1',
          defaultCode: rec.examCode || '101',
          createdAt: new Date().toLocaleDateString('vi-VN'),
          updatedAt: rec.updatedAt || new Date().toISOString(),
          deviceId: rec.deviceId || getOrCreateDeviceId(),
          syncVersion: rec.syncVersion || 1,
          academicYear: currentActiveSession?.academicYear || '2026 - 2027',
          semester: currentActiveSession?.semester || 'HK1',
          isArchived: false
        });
      }
      const list = recordsBySessionId.get(sid) || [];
      list.push(rec);
      recordsBySessionId.set(sid, list);
    });

    const queuedRecordIds = new Set(
      syncQueueRef.current.filter(q => q.kind === 'record').map(q => q.id)
    );
    const queuedSessionIds = new Set(
      syncQueueRef.current.filter(q => q.kind === 'session').map(q => q.id)
    );

    const recordsNeedingDriveImage = currentRecords.filter(
      r => !r.driveFileId && (Boolean(r.annotatedImgData) || storedImageIds.has(r.id))
    );
    const sessionsWithPendingDriveImg = new Set(
      recordsNeedingDriveImage.map(r => r.sessionId || 'default_session')
    );

    const changedSessionIds = new Set<string>(queuedSessionIds);
    let seededAnyBaselineSig = false;
    sessionById.forEach((sess, sid) => {
      const sessRecs = recordsBySessionId.get(sid) || [];
      const curSig = getSessionBundleSyncSignature(sess, sessRecs);
      const hasUnsyncedRec = sessRecs.some(
        r =>
          r.syncedToCloud !== true ||
          r.syncStatus === 'pending' ||
          r.syncStatus === 'error' ||
          queuedRecordIds.has(r.id)
      );
      const prevSig = prevSigMap[sid];
      if (!prevSig) {
        // Fresh device or migrated compact signature: only mark dirty if records/session actually have unsynced changes
        if (hasUnsyncedRec || sess.syncStatus === 'pending' || sessionsWithPendingDriveImg.has(sid)) {
          changedSessionIds.add(sid);
        } else {
          nextSigMap[sid] = curSig;
          seededAnyBaselineSig = true;
        }
      } else if (prevSig !== curSig || hasUnsyncedRec || sess.syncStatus === 'pending') {
        changedSessionIds.add(sid);
      }
    });
    recordsNeedingDriveImage.forEach(r => {
      changedSessionIds.add(r.sessionId || 'default_session');
    });

    const pendingRecordsForFirestore = currentRecords.filter(
      r =>
        r.syncedToCloud !== true ||
        r.syncStatus === 'pending' ||
        r.syncStatus === 'error' ||
        queuedRecordIds.has(r.id)
    );

    const customTemplates = currentTemplates.filter(t => !t.isPreset);
    const customTmplSig = hashSyncPayloadCompact(JSON.stringify(customTemplates), customTemplates.length);
    const prevCustomTmplSig = prevSigMap.__custom_templates || '';
    const customTemplatesChanged =
      customTemplates.length > 0 && Boolean(prevCustomTmplSig) && customTmplSig !== prevCustomTmplSig;
    if (customTemplates.length > 0 && !prevCustomTmplSig) {
      nextSigMap.__custom_templates = customTmplSig;
      seededAnyBaselineSig = true;
    }

    if (
      changedSessionIds.size === 0 &&
      recordsNeedingDriveImage.length === 0 &&
      pendingRecordsForFirestore.length === 0 &&
      pendingDeletedSessions.length === 0 &&
      !customTemplatesChanged
    ) {
      if (seededAnyBaselineSig) {
        writeDriveSyncedSignatures(acctKey, nextSigMap);
      }
      if (syncQueueRef.current.length > 0) {
        saveSyncQueue(acctKey, []);
        syncQueueRef.current = [];
        setSyncQueue([]);
      }
      setDriveAuthNeeded(false);
      return { syncedSessions: 0, syncedRecords: 0, syncedImages: 0, alreadyUpToDate: true };
    }

    onProgress?.({
      phase: 'sessions',
      current: 0,
      total: Math.max(1, recordsNeedingDriveImage.length + changedSessionIds.size),
      message: 'Đang đồng bộ Cloud Firestore & Google Drive (OMR_Data_Sync)...'
    });

    // Resolve Google Drive sync folder (strictly non-interactive if pre-auth already failed or background tick)
    let syncFolderId: string | null = null;
    let driveWarning: string | undefined = preAuthDriveWarning;
    const canTryDrive = !preAuthDriveWarning && hasActiveDriveSyncToken();

    if (canTryDrive) {
      try {
        syncFolderId = await getOrCreateSyncFolder(false);
        setDriveAuthNeeded(false);
      } catch (driveInitErr: any) {
        if (isDriveSyncAuthError(driveInitErr)) {
          setDriveAuthNeeded(true);
          driveWarning =
            driveInitErr?.message ||
            'Cần kết nối Google Drive để đồng bộ ảnh bài thi và session_data.json.';
        } else {
          driveWarning = driveInitErr?.message || 'Không thể kết nối Google Drive tạm thời.';
        }
      }
    } else if (!driveWarning) {
      setDriveAuthNeeded(true);
      driveWarning = 'Chưa có phiên Google Drive hoạt động trên thiết bị này.';
    }

    let syncedSessions = 0;
    let syncedRecords = 0;
    let syncedImages = 0;
    const syncedUpdatesMap = new Map<string, GradedRecord>();
    const workingRecordsById = new Map<string, GradedRecord>(currentRecords.map(r => [r.id, r]));
    const completedQueueKeys: string[] = [];
    const deviceId = getOrCreateDeviceId();

    const flushSyncedUpdates = () => {
      if (syncedUpdatesMap.size === 0) return;
      const snapshot = new Map(syncedUpdatesMap);
      setRecords(prev => {
        const nextMap = new Map(prev.map(r => [r.id, r]));
        snapshot.forEach((upd, id) => {
          const cur = nextMap.get(id);
          if (cur) {
            // Do not clobber a newer local edit that occurred while this upload was in flight
            const curVer = typeof cur.syncVersion === 'number' ? cur.syncVersion : 0;
            const updVer = typeof upd.syncVersion === 'number' ? upd.syncVersion : 0;
            const stillSameVersion = curVer <= updVer;
            nextMap.set(id, {
              ...cur,
              ...(upd.driveFileId ? { driveFileId: upd.driveFileId } : {}),
              ...(stillSameVersion
                ? {
                    syncedToCloud: upd.syncedToCloud,
                    syncStatus: upd.syncStatus
                  }
                : {})
            });
          } else {
            nextMap.set(id, { ...upd });
          }
        });
        return Array.from(nextMap.values());
      });
    };

    let failedImageUploads = 0;
    let missingLocalImages = 0;
    let lastImageErrorMsg = '';

    try {
      // 1. Compress & upload missing exam sheet images in parallel (3 concurrent workers + backoff retry)
      if (syncFolderId && recordsNeedingDriveImage.length > 0) {
        const IMAGE_UPLOAD_CONCURRENCY = 3;
        let nextImgIdx = 0;
        let completedImgCount = 0;
        let imageAuthAborted = false;

        const uploadWorker = async () => {
          while (!imageAuthAborted && sessionLockStatusRef.current === 'acquired') {
            const idx = nextImgIdx++;
            if (idx >= recordsNeedingDriveImage.length) break;
            const rec = recordsNeedingDriveImage[idx];

            const rawImg = rec.annotatedImgData || (await getProofImage(rec.id));
            if (!rawImg) {
              missingLocalImages++;
              completedImgCount++;
              continue;
            }

            try {
              const compressed = await compressExamImage(rawImg, {
                maxWidth: 1100,
                quality: 0.82,
                maxBytes: 180 * 1024
              });
              if (imageAuthAborted || !syncFolderId || sessionLockStatusRef.current !== 'acquired') break;

              const recSessionObj = sessionById.get(rec.sessionId || 'default_session');
              const resolvedSessionName = recSessionObj?.name || rec.sessionName || 'Đợt chấm';
              const resolvedClassName = rec.className || 'Chưa phân lớp';
              const targetFolderId = await getOrCreateSessionClassSyncFolder(
                syncFolderId,
                resolvedSessionName,
                resolvedClassName,
                false
              );
              const nextDriveFileId = await uploadExamImageToSyncDrive(
                rec,
                compressed.blob,
                targetFolderId,
                {
                  sessionName: resolvedSessionName,
                  className: resolvedClassName
                },
                false
              );
              syncedImages++;

              const updatedRec: GradedRecord = {
                ...rec,
                driveFileId: nextDriveFileId,
                syncedToCloud: false,
                syncStatus: 'pending'
              };
              workingRecordsById.set(rec.id, updatedRec);
              syncedUpdatesMap.set(rec.id, updatedRec);
            } catch (imgErr: any) {
              if (isDriveSyncAuthError(imgErr)) {
                imageAuthAborted = true;
                setDriveAuthNeeded(true);
                driveWarning =
                  imgErr?.message || 'Phiên Google Drive đã hết hạn. Vui lòng kết nối lại Drive.';
                syncFolderId = null;
                break;
              }
              failedImageUploads++;
              lastImageErrorMsg = String(imgErr?.message || imgErr || 'Lỗi tải ảnh');
              console.warn('Sync image upload warning:', imgErr);
            } finally {
              completedImgCount++;
              onProgress?.({
                phase: 'images',
                current: completedImgCount,
                total: recordsNeedingDriveImage.length,
                message: `Đang đồng bộ ảnh ${completedImgCount}/${recordsNeedingDriveImage.length}...`
              });
              if (completedImgCount % 10 === 0) {
                flushSyncedUpdates();
              }
            }
          }
        };

        await Promise.all(
          Array.from(
            { length: Math.min(IMAGE_UPLOAD_CONCURRENCY, recordsNeedingDriveImage.length) },
            () => uploadWorker()
          )
        );

        if (!driveWarning && (failedImageUploads > 0 || missingLocalImages > 0)) {
          const parts: string[] = [];
          if (failedImageUploads > 0) {
            parts.push(`${failedImageUploads} ảnh lỗi tải lên (${lastImageErrorMsg})`);
          }
          if (missingLocalImages > 0) {
            parts.push(`${missingLocalImages} ảnh không còn lưu trong bộ nhớ máy này`);
          }
          driveWarning = parts.join(' • ');
        }
      }

      // 2. Push changed sessions + records to BOTH Firestore (metadata/scores) AND Google Drive (session_data.json)
      const changedList = Array.from(changedSessionIds)
        .map(sid => sessionById.get(sid))
        .filter((s): s is ExamSession => Boolean(s));

      const syncedSessionIdsSet = new Set<string>();

      for (let i = 0; i < changedList.length; i++) {
        if (sessionLockStatusRef.current !== 'acquired') break;
        const sess = changedList[i];
        const stampedSess: ExamSession = {
          ...sess,
          updatedAt: sess.updatedAt || new Date().toISOString(),
          deviceId: sess.deviceId || deviceId,
          syncVersion:
            typeof sess.syncVersion === 'number' && Number.isFinite(sess.syncVersion)
              ? Math.max(1, sess.syncVersion)
              : 1
        };

        onProgress?.({
          phase: 'sessions',
          current: i + 1,
          total: changedList.length,
          message: `Đang đồng bộ đợt "${sess.name}" (${i + 1}/${changedList.length})...`
        });

        // 2a. Sync session metadata to Firestore
        let firestoreOk = false;
        try {
          await syncSessionToCloud(stampedSess);
          firestoreOk = true;
        } catch (fsErr) {
          console.warn('Firestore session sync warning:', fsErr);
        }

        const sessRecs = Array.from(workingRecordsById.values()).filter(
          r => (r.sessionId || 'default_session') === sess.id
        );

        // 2b. Sync unsynced/queued records of this session to Firestore via fast writeBatch (up to 350 docs/commit)
        const recsToPushFs = sessRecs.filter(
          r =>
            r.syncedToCloud !== true ||
            r.syncStatus === 'pending' ||
            r.syncStatus === 'error' ||
            queuedRecordIds.has(r.id) ||
            syncedUpdatesMap.has(r.id)
        );
        const fsSyncedRecIds =
          recsToPushFs.length > 0 && sessionLockStatusRef.current === 'acquired'
            ? await syncSubmissionsBatchToCloud(
                recsToPushFs.map(r => ({
                  ...r,
                  deviceId: r.deviceId || deviceId,
                  updatedAt: r.updatedAt || new Date().toISOString(),
                  syncVersion:
                    typeof r.syncVersion === 'number' && Number.isFinite(r.syncVersion)
                      ? Math.max(1, r.syncVersion)
                      : 1
                }))
              )
            : new Set<string>();

        // 2c. Smart cadence for large sessions (>= 150 records):
        // During routine 4s/5-paper background ticks, individual records + Drive images are already safely pushed;
        // defer rewriting the multi-MB session_data.json until >= 15 new papers or a milestone flush
        // (finish class, switch tab, sign out, reconnect, manual sync, beforeunload).
        const isRoutineBackgroundTick =
          !interactiveDrive &&
          (syncReason === 'debounce_4s' || syncReason === 'batch_threshold_5');
        const shouldDeferLargeDriveJson =
          isRoutineBackgroundTick &&
          firestoreOk &&
          sessRecs.length >= 150 &&
          recsToPushFs.length > 0 &&
          recsToPushFs.length < 15 &&
          !queuedSessionIds.has(sess.id) &&
          pendingDeletedRecords.size === 0;

        let driveSessionOk = false;
        if (syncFolderId && !shouldDeferLargeDriveJson) {
          try {
            const { mergedRecords } = await syncSessionDataJsonToDrive(
              syncFolderId,
              stampedSess,
              sessRecs,
              pendingDeletedRecords,
              false
            );
            driveSessionOk = true;

            mergedRecords.forEach(mr => {
              const localCur = workingRecordsById.get(mr.id);
              const finalRec: GradedRecord = {
                ...mr,
                annotatedImgData: localCur?.annotatedImgData,
                driveFileId: localCur?.driveFileId || mr.driveFileId,
                syncedToCloud: true,
                syncStatus: 'synced'
              };
              workingRecordsById.set(mr.id, finalRec);
              syncedUpdatesMap.set(mr.id, finalRec);
              completedQueueKeys.push(makeSyncQueueKey('record', mr.id));
            });

            syncedRecords += mergedRecords.length;
            nextSigMap[sess.id] = getSessionBundleSyncSignature(stampedSess, mergedRecords);
            syncedSessions++;
            syncedSessionIdsSet.add(sess.id);
            completedQueueKeys.push(makeSyncQueueKey('session', sess.id));
          } catch (drvSessErr: any) {
            if (isDriveSyncAuthError(drvSessErr)) {
              setDriveAuthNeeded(true);
              driveWarning =
                drvSessErr?.message || 'Phiên Google Drive đã hết hạn. Vui lòng kết nối lại Drive.';
              syncFolderId = null;
            } else {
              console.warn('Drive session_data.json sync warning:', drvSessErr);
            }
          }
        } else if (shouldDeferLargeDriveJson) {
          // Records are already persisted to Firestore & their images are uploaded to Drive;
          // clear record queue keys while keeping nextSigMap unchanged so session_data.json flushes on next milestone.
          recsToPushFs.forEach(r => {
            if (!fsSyncedRecIds.has(r.id)) return;
            const localCur = workingRecordsById.get(r.id) || r;
            const syncedRec: GradedRecord = {
              ...localCur,
              syncedToCloud: true,
              syncStatus: 'synced'
            };
            workingRecordsById.set(r.id, syncedRec);
            syncedUpdatesMap.set(r.id, syncedRec);
            completedQueueKeys.push(makeSyncQueueKey('record', r.id));
          });
          syncedRecords += fsSyncedRecIds.size;
        }

        // Even if Drive token isn't active yet, persist Firestore-committed scores cleanly as synced
        // so they never re-trigger infinite Firestore push loops (unuploaded local proof images stay tracked via !driveFileId).
        if (!driveSessionOk && !shouldDeferLargeDriveJson && firestoreOk) {
          syncedSessions++;
          syncedSessionIdsSet.add(sess.id);
          completedQueueKeys.push(makeSyncQueueKey('session', sess.id));
          if (fsSyncedRecIds.size > 0) {
            recsToPushFs.forEach(r => {
              if (!fsSyncedRecIds.has(r.id)) return;
              const localCur = workingRecordsById.get(r.id) || r;
              const syncedRec: GradedRecord = {
                ...localCur,
                syncedToCloud: true,
                syncStatus: 'synced'
              };
              workingRecordsById.set(r.id, syncedRec);
              syncedUpdatesMap.set(r.id, syncedRec);
              completedQueueKeys.push(makeSyncQueueKey('record', r.id));
            });
            syncedRecords += fsSyncedRecIds.size;
          }
          const sessHasUnuploadedImages = sessRecs.some(
            r => !r.driveFileId && (Boolean(r.annotatedImgData) || storedImageIds.has(r.id))
          );
          if (!sessHasUnuploadedImages) {
            nextSigMap[sess.id] = getSessionBundleSyncSignature(stampedSess, sessRecs);
          }
        }
      }

      if (syncedSessionIdsSet.size > 0) {
        setSessions(prev =>
          prev.map(s =>
            syncedSessionIdsSet.has(s.id) ? { ...s, syncStatus: 'synced' } : s
          )
        );
      }

      // 3. Sync custom templates index to Google Drive if needed
      if (syncFolderId && customTemplatesChanged) {
        try {
          await syncWorkspaceIndexToDrive(syncFolderId, customTemplates, false);
          nextSigMap.__custom_templates = customTmplSig;
        } catch (tmplErr: any) {
          if (isDriveSyncAuthError(tmplErr)) {
            setDriveAuthNeeded(true);
          } else {
            console.warn('Drive workspace index sync warning:', tmplErr);
          }
        }
      }

      // 4. Trash any sessions explicitly deleted locally while offline
      if (syncFolderId && pendingDeletedSessions.length > 0) {
        const trashedIds: string[] = [];
        for (const sid of pendingDeletedSessions) {
          if (sessionById.has(sid)) {
            trashedIds.push(sid);
            continue;
          }
          await trashSessionDataOnDrive(sid, false);
          delete nextSigMap[sid];
          trashedIds.push(sid);
        }
        removeDrivePendingDeletes(acctKey, 'sessions', trashedIds);
      }

      if (syncFolderId && pendingDeletedRecords.size > 0) {
        removeDrivePendingDeletes(acctKey, 'records', Array.from(pendingDeletedRecords));
      }
    } catch (err: any) {
      if (syncedSessions > 0) {
        writeDriveSyncedSignatures(acctKey, nextSigMap);
      }
      if (completedQueueKeys.length > 0) {
        const nextQ = removeSyncQueueKeys(acctKey, completedQueueKeys);
        syncQueueRef.current = nextQ;
        setSyncQueue(nextQ);
      }
      flushSyncedUpdates();
      throw err;
    }

    writeDriveSyncedSignatures(acctKey, nextSigMap);
    if (completedQueueKeys.length > 0) {
      const nextQ = removeSyncQueueKeys(acctKey, completedQueueKeys);
      syncQueueRef.current = nextQ;
      setSyncQueue(nextQ);
    }
    flushSyncedUpdates();

    const remainingUnuploadedImages = Array.from(workingRecordsById.values()).some(
      r => !r.driveFileId && (Boolean(r.annotatedImgData) || storedImageIds.has(r.id))
    );
    if (!remainingUnuploadedImages && !driveWarning) {
      setDriveAuthNeeded(false);
    } else if (!remainingUnuploadedImages && driveWarning && syncedSessions > 0) {
      // All scores synced to Cloud Firestore and there are no local images waiting for Drive
      setDriveAuthNeeded(false);
    }

    if (!driveWarning || syncedSessions > 0 || syncedRecords > 0) {
      const syncedNowIso = new Date().toISOString();
      setLastSyncedAt(syncedNowIso);
      if (acctKey && acctKey !== 'guest') {
        try {
          localStorage.setItem(getScopedStorageKey(acctKey, 'last_synced_at'), syncedNowIso);
        } catch {
          // ignore quota
        }
      }
    }

    return {
      syncedSessions,
      syncedRecords,
      syncedImages,
      alreadyUpToDate: syncedSessions === 0 && syncedRecords === 0 && syncedImages === 0,
      driveWarning
    };
  };

  // Serialized Auto-Push queue runner (debounce 4s / batch >= 5 / forced lifecycle events)
  const flushAutoSyncQueue = async (
    options?: { interactive?: boolean; reason?: string }
  ): Promise<boolean> => {
    if (autoPushTimerRef.current) {
      clearTimeout(autoPushTimerRef.current);
      autoPushTimerRef.current = null;
    }

    const onlineNow = isOnlineRef.current || (typeof navigator !== 'undefined' && navigator.onLine !== false);
    if (!userRef.current || !canGradeRef.current || !onlineNow) return false;
    if (sessionLockStatusRef.current !== 'acquired') return false;
    if (!options?.interactive && options?.reason !== 'sign_out' && !autoSyncEnabledRef.current) {
      return false;
    }

    if (isAutoSyncRunningRef.current) {
      pendingFlushAfterCurrentRef.current = true;
      return false;
    }

    isAutoSyncRunningRef.current = true;
    setIsAutoSyncing(true);
    try {
      const res = await handleSyncPendingToCloud(undefined, {
        interactiveDrive: Boolean(options?.interactive),
        silent: !options?.interactive,
        syncReason: options?.reason
      });
      return Boolean(res && !res.driveWarning);
    } catch (err: any) {
      console.warn(`Auto-Sync (${options?.reason || 'auto'}) note:`, err?.message || err);
      const acctKey = activeAccountKeyRef.current;
      if (acctKey && acctKey !== 'guest' && syncQueueRef.current.length > 0) {
        const nextQ = markSyncQueueError(
          acctKey,
          syncQueueRef.current.map(q => q.key),
          err?.message || 'Lỗi đồng bộ tự động'
        );
        syncQueueRef.current = nextQ;
        setSyncQueue(nextQ);
      }
      return false;
    } finally {
      isAutoSyncRunningRef.current = false;
      setIsAutoSyncing(false);
      if (pendingFlushAfterCurrentRef.current) {
        pendingFlushAfterCurrentRef.current = false;
        setTimeout(() => {
          void flushAutoSyncQueue({ interactive: false, reason: 'queued_followup' });
        }, 600);
      }
    }
  };

  flushAutoSyncQueueRef.current = flushAutoSyncQueue;

  // Auto-Pull & Manual Restore from Google Drive (OMR_Data_Sync) + Cloud Firestore
  // Performs 3-way merge using syncVersion / updatedAt.
  // Tiered Auto-Pull: skips archived sessions' records by default on login (loads on demand when teacher opens them).
  // Exam sheet images are loaded STRICTLY ON-DEMAND (lazy hydration) during Auto-Pull!
  const handleRestoreFromCloud = async (
    onProgress?: (info: CloudSyncProgressInfo) => void,
    options?: { interactiveDrive?: boolean; lazyImagesOnly?: boolean; includeArchived?: boolean }
  ): Promise<{
    restoredSessions: number;
    restoredRecords: number;
    newlyAddedRecords: number;
    totalCloudSessions: number;
    totalCloudRecords: number;
    queuedDriveImages: number;
    driveWarning?: string;
    migratedFromLegacyFirestore?: boolean;
  } | null> => {
    const currentUser = userRef.current;
    const canGradeNow = canGradeRef.current;
    const interactive = Boolean(options?.interactiveDrive);
    const lazyImagesOnly = options?.lazyImagesOnly ?? !interactive;
    const includeArchived = options?.includeArchived ?? interactive;

    if (!currentUser || !canGradeNow) {
      if (interactive) handleRequireGradingAuth();
      return null;
    }

    const requestUid = currentUser.uid;
    const acctKey = activeAccountKeyRef.current;

    onProgress?.({
      phase: 'restore_db',
      current: 0,
      total: 2,
      message: 'Đang kiểm tra dữ liệu trên Google Drive (OMR_Data_Sync) & Cloud Firestore...'
    });

    let driveData: Awaited<ReturnType<typeof fetchAllGradingDataFromDrive>> = null;
    let driveAuthSkipped = false;
    try {
      driveData = await fetchAllGradingDataFromDrive(
        interactive,
        info => {
          onProgress?.({
            phase: 'restore_db',
            current: info.current,
            total: info.total,
            message: info.message
          });
        },
        { includeArchived }
      );
      if (driveData) {
        setDriveAuthNeeded(false);
      } else {
        driveAuthSkipped = true;
      }
    } catch (drvErr: any) {
      if (isDriveSyncAuthError(drvErr)) {
        driveAuthSkipped = true;
        setDriveAuthNeeded(true);
        if (interactive) throw drvErr;
      } else {
        console.warn('Drive pull note:', drvErr);
      }
    }

    if (auth.currentUser?.uid !== requestUid) return null;

    // Also pull Cloud Firestore metadata & active-session scores so multi-device pull works even before Drive token is refreshed
    let firestoreData: {
      sessions: ExamSession[];
      records: GradedRecord[];
      skippedArchivedSessionIds: string[];
    } = {
      sessions: [],
      records: [],
      skippedArchivedSessionIds: []
    };
    try {
      firestoreData = await fetchAllUserDataFromCloud({ includeArchived });
    } catch (fsErr) {
      console.warn('Firestore pull note:', fsErr);
    }

    if (auth.currentUser?.uid !== requestUid) return null;

    if (includeArchived) {
      unhydratedArchivedSessionIdsRef.current.clear();
    } else {
      const skipped = [
        ...(firestoreData.skippedArchivedSessionIds || []),
        ...(driveData?.skippedArchivedSessionIds || [])
      ];
      skipped.forEach(sid => {
        if (sid) unhydratedArchivedSessionIdsRef.current.add(sid);
      });
    }

    const hasDriveData = Boolean(driveData?.hasDriveData);
    // Only flag legacy Firestore migration when Drive was ACTUALLY queried (not skipped due to missing token!)
    const migratedFromLegacyFirestore =
      !driveAuthSkipped &&
      !hasDriveData &&
      (firestoreData.sessions.length > 0 || firestoreData.records.length > 0);

    // Combine Drive + Firestore sessions by id using syncVersion / updatedAt
    const mergedRemoteSessionsMap = new Map<string, ExamSession>();
    firestoreData.sessions.forEach(fs => {
      mergedRemoteSessionsMap.set(fs.id, fs);
    });
    (driveData?.sessions || []).forEach(ds => {
      const existing = mergedRemoteSessionsMap.get(ds.id);
      if (!existing || isCandidateNewer(ds, existing)) {
        mergedRemoteSessionsMap.set(ds.id, ds);
      }
    });

    // Combine Drive + Firestore records by id using syncVersion / updatedAt while preserving driveFileId
    const mergedRemoteRecordsMap = new Map<string, GradedRecord>();
    firestoreData.records.forEach(fr => {
      mergedRemoteRecordsMap.set(fr.id, fr);
    });
    (driveData?.records || []).forEach(dr => {
      const existing = mergedRemoteRecordsMap.get(dr.id);
      if (!existing) {
        mergedRemoteRecordsMap.set(dr.id, dr);
      } else if (isCandidateNewer(dr, existing)) {
        mergedRemoteRecordsMap.set(dr.id, {
          ...dr,
          driveFileId: dr.driveFileId || existing.driveFileId
        });
      } else if (dr.driveFileId && !existing.driveFileId) {
        mergedRemoteRecordsMap.set(dr.id, { ...existing, driveFileId: dr.driveFileId });
      }
    });

    const sourceSessions = Array.from(mergedRemoteSessionsMap.values());
    const sourceRecords = Array.from(mergedRemoteRecordsMap.values());
    const sourceCustomTemplates = driveData?.customTemplates || [];

    // Do NOT aggressively flag driveAuthNeeded on routine reload when all scores already pulled from Firestore;
    // Drive auth is only prompted when there are genuinely unsynced local proof images or user opens an image.
    if (sourceSessions.length === 0 && sourceRecords.length === 0 && sourceCustomTemplates.length === 0) {
      return {
        restoredSessions: 0,
        restoredRecords: 0,
        newlyAddedRecords: 0,
        totalCloudSessions: 0,
        totalCloudRecords: 0,
        queuedDriveImages: 0
      };
    }

    // Merge custom templates from Drive while preserving built-in presets
    if (sourceCustomTemplates.length > 0) {
      setTemplates(prev => {
        const byId = new Map(prev.map(t => [t.id, t]));
        sourceCustomTemplates.forEach(ct => {
          if (ct?.id && !byId.has(ct.id)) {
            byId.set(ct.id, ct);
          }
        });
        return Array.from(byId.values());
      });
    }

    const normalizedCloudSessions: ExamSession[] = sourceSessions.map(s => {
      const normalizedClasses = mergeClassLists(
        s.classes,
        parseClassListInput(s.className || '')
      );
      const resolvedTemplateId = REMOVED_PRESET_IDS.has(s.templateId)
        ? 'tmpl_htm_12_2_1_1'
        : s.templateId || 'tmpl_htm_12_2_1_1';
      const baseKeys: Record<string, AnswerKeyData> =
        s.answerKeys && Object.keys(s.answerKeys).length > 0
          ? s.answerKeys
          : JSON.parse(JSON.stringify(DEFAULT_ANSWER_KEYS));
      const keysByTemplate = {
        ...(s.answerKeysByTemplate || {}),
        [resolvedTemplateId]: s.answerKeysByTemplate?.[resolvedTemplateId] || baseKeys
      };
      const configuredFlag = s.answerKeyConfigured !== false;
      const configuredByTemplate = {
        ...(s.answerKeyConfiguredByTemplate || {}),
        [resolvedTemplateId]: s.answerKeyConfiguredByTemplate?.[resolvedTemplateId] ?? configuredFlag
      };
      return {
        ...s,
        classes: normalizedClasses,
        className: normalizedClasses.length === 1 ? normalizedClasses[0] : s.className || '',
        templateId: resolvedTemplateId,
        answerKeys: keysByTemplate[resolvedTemplateId],
        answerKeyConfigured: configuredByTemplate[resolvedTemplateId],
        answerKeysByTemplate: keysByTemplate,
        answerKeyConfiguredByTemplate: configuredByTemplate,
        academicYear: s.academicYear || '2026 - 2027',
        semester: s.semester || 'HK1',
        isArchived: Boolean(s.isArchived),
        syncStatus: 'synced'
      };
    });

    const localSessionsSnapshot = sessionsRef.current;
    const existingSessionMap = new Map(localSessionsSnapshot.map(s => [s.id, s]));
    let addedOrUpdatedSessions = 0;

    normalizedCloudSessions.forEach(cs => {
      const local = existingSessionMap.get(cs.id);
      if (!local || (local.syncStatus !== 'pending' && isCandidateNewer(cs, local))) {
        addedOrUpdatedSessions++;
      }
    });

    if (normalizedCloudSessions.length > 0) {
      setSessions(prev => {
        const byId = new Map(prev.map(s => [s.id, s]));
        normalizedCloudSessions.forEach(cs => {
          const local = byId.get(cs.id);
          if (!local) {
            byId.set(cs.id, cs);
          } else if (local.syncStatus === 'pending' && isCandidateNewer(local, cs)) {
            return;
          } else if (isCandidateNewer(cs, local) || local.syncStatus !== 'pending') {
            byId.set(cs.id, cs);
          }
        });
        return Array.from(byId.values());
      });
      if (!activeSessionIdRef.current && normalizedCloudSessions[0]?.id) {
        setActiveSessionId(normalizedCloudSessions[0].id);
      }

      if (hasDriveData || !migratedFromLegacyFirestore) {
        const sigMap = readDriveSyncedSignatures(acctKey);
        normalizedCloudSessions.forEach(cs => {
          const csRecs = sourceRecords.filter(r => (r.sessionId || 'default_session') === cs.id);
          sigMap[cs.id] = getSessionBundleSyncSignature(cs, csRecs);
        });
        writeDriveSyncedSignatures(acctKey, sigMap);
      }
    }

    const localRecordsSnapshot = recordsRef.current;
    const existingById = new Map(localRecordsSnapshot.map(r => [r.id, r]));
    let restoredNewOrMergedCount = 0;
    const reconciledQueueKeys: string[] = [];
    if (sourceRecords.length > 0) {
      sourceRecords.forEach(cr => {
        const local = existingById.get(cr.id);
        if (!local) {
          restoredNewOrMergedCount++;
        } else if (local.syncedToCloud !== false && local.syncStatus !== 'pending' && isCandidateNewer(cr, local)) {
          restoredNewOrMergedCount++;
        }
        // Self-heal stale pending queue keys for records already committed to cloud at same or newer version
        if (!local || !isCandidateNewer(local, cr)) {
          reconciledQueueKeys.push(makeSyncQueueKey('record', cr.id));
        }
      });

      setRecords(prev => {
        const prevMap = new Map(prev.map(r => [r.id, r]));
        sourceRecords.forEach(cr => {
          const local = prevMap.get(cr.id);
          if (local) {
            const localHasUnsynced = local.syncedToCloud === false || local.syncStatus === 'pending';
            // Keep local as pending ONLY when local is strictly newer than the cloud copy (real offline edit);
            // otherwise reconcile stale pending flags cleanly to synced!
            if (localHasUnsynced && isCandidateNewer(local, cr)) {
              if (cr.driveFileId && !local.driveFileId) {
                prevMap.set(cr.id, { ...local, driveFileId: cr.driveFileId });
              }
              return;
            }
            prevMap.set(cr.id, {
              ...cr,
              annotatedImgData: local.annotatedImgData || cr.annotatedImgData,
              driveFileId: cr.driveFileId || local.driveFileId,
              syncedToCloud: !migratedFromLegacyFirestore,
              syncStatus: migratedFromLegacyFirestore ? 'pending' : 'synced'
            });
          } else {
            prevMap.set(cr.id, {
              ...cr,
              syncedToCloud: !migratedFromLegacyFirestore,
              syncStatus: migratedFromLegacyFirestore ? 'pending' : 'synced'
            });
          }
        });
        return Array.from(prevMap.values());
      });

      if (reconciledQueueKeys.length > 0 && acctKey && acctKey !== 'guest' && syncQueueRef.current.length > 0) {
        const nextQ = removeSyncQueueKeys(acctKey, reconciledQueueKeys);
        syncQueueRef.current = nextQ;
        setSyncQueue(nextQ);
      }
    }

    // Strictly lazy hydration by default: only eagerly pre-fetch images when user explicitly clicks manual restore
    let queuedDriveImages = 0;
    let driveWarning: string | undefined;

    if (!lazyImagesOnly) {
      const storedImageIds = await getAllStoredProofImageIds();
      const driveMissingRecords = sourceRecords.filter(cr => {
        if (!cr.driveFileId) return false;
        const local = existingById.get(cr.id);
        if (local?.syncedToCloud === false) return false;
        if (local?.annotatedImgData || storedImageIds.has(cr.id)) return false;
        return true;
      });

      if (driveMissingRecords.length > 0) {
        let driveToken: string | null = null;
        try {
          driveToken = await reauthorizePrimaryDriveToken(interactive);
        } catch (err: any) {
          console.warn('Drive reauthorization skipped/cancelled during image restore:', err);
          if (interactive) {
            driveWarning =
              err?.message ||
              'Chưa hoàn tất cấp quyền Google Drive nên chưa tải ngầm được ảnh bài thi.';
          }
        }

        if (driveToken) {
          queuedDriveImages = driveMissingRecords.length;
          startBackgroundImageRestore(driveMissingRecords);
        }
      }
    }

    return {
      restoredSessions: addedOrUpdatedSessions || normalizedCloudSessions.length,
      restoredRecords: restoredNewOrMergedCount || sourceRecords.length,
      newlyAddedRecords: restoredNewOrMergedCount,
      totalCloudSessions: normalizedCloudSessions.length,
      totalCloudRecords: sourceRecords.length,
      queuedDriveImages,
      driveWarning,
      migratedFromLegacyFirestore
    };
  };

  // Lazy on-demand hydration for archived sessions skipped during fast startup Auto-Pull
  const hydrateArchivedSessionsOnDemand = async (sessionIds: string[]) => {
    const currentUser = userRef.current;
    if (!currentUser || !canGradeRef.current || !isOnlineRef.current) return;

    const toHydrate = Array.from(new Set(sessionIds.filter(Boolean))).filter(
      sid =>
        unhydratedArchivedSessionIdsRef.current.has(sid) &&
        !inFlightArchivedHydrationsRef.current.has(sid)
    );
    if (toHydrate.length === 0) return;

    const requestUid = currentUser.uid;
    toHydrate.forEach(sid => inFlightArchivedHydrationsRef.current.add(sid));
    setAutoPullStatus(
      toHydrate.length === 1
        ? 'Đang tải dữ liệu đợt chấm đã lưu trữ...'
        : `Đang tải dữ liệu ${toHydrate.length} đợt chấm đã lưu trữ...`
    );

    try {
      const mergedMap = new Map<string, GradedRecord>();

      // 1. Fetch from Firestore (always works without Drive popup)
      const fsRecs = await fetchSubmissionsForSessionsFromCloud(toHydrate).catch(() => [] as GradedRecord[]);
      fsRecs.forEach(r => {
        if (r?.id) mergedMap.set(r.id, r);
      });

      // 2. Also fetch from Drive silently if Drive token is active (captures any Drive-only fields/driveFileId)
      if (hasActiveDriveSyncToken()) {
        await Promise.all(
          toHydrate.map(async sid => {
            try {
              const drvRes = await fetchSingleSessionDataFromDrive(sid, false);
              (drvRes?.records || []).forEach(dr => {
                if (!dr?.id) return;
                const existing = mergedMap.get(dr.id);
                if (!existing || isCandidateNewer(dr, existing)) {
                  mergedMap.set(dr.id, {
                    ...dr,
                    driveFileId: dr.driveFileId || existing?.driveFileId
                  });
                } else if (dr.driveFileId && !existing.driveFileId) {
                  mergedMap.set(dr.id, { ...existing, driveFileId: dr.driveFileId });
                }
              });
            } catch {
              // ignore silent Drive failure
            }
          })
        );
      }

      if (auth.currentUser?.uid !== requestUid) return;

      const pulled = Array.from(mergedMap.values());
      if (pulled.length > 0) {
        setRecords(prev => {
          const prevMap = new Map(prev.map(r => [r.id, r]));
          pulled.forEach(cr => {
            const local = prevMap.get(cr.id);
            if (!local || (local.syncStatus !== 'pending' && isCandidateNewer(cr, local))) {
              prevMap.set(cr.id, {
                ...cr,
                annotatedImgData: local?.annotatedImgData,
                driveFileId: cr.driveFileId || local?.driveFileId,
                syncedToCloud: true,
                syncStatus: 'synced'
              });
            } else if (cr.driveFileId && !local.driveFileId) {
              prevMap.set(cr.id, { ...local, driveFileId: cr.driveFileId });
            }
          });
          return Array.from(prevMap.values());
        });
      }

      toHydrate.forEach(sid => unhydratedArchivedSessionIdsRef.current.delete(sid));
    } finally {
      toHydrate.forEach(sid => inFlightArchivedHydrationsRef.current.delete(sid));
      setAutoPullStatus(null);
    }
  };

  // Start heartbeat, realtime conflict listener, Auto-Pull (lazy images), and offline queue flush after lock acquisition
  const activateAcquiredSession = (uid: string, runPull: boolean) => {
    setSessionLockStatus('acquired');
    sessionLockStatusRef.current = 'acquired';
    setSessionConflictInfo(null);
    setIsSessionLockModalOpen(false);

    if (conflictUnsubRef.current) {
      conflictUnsubRef.current();
      conflictUnsubRef.current = null;
    }
    startHeartbeat(uid, tsMs => {
      setLastHeartbeatAtMs(tsMs);
    });

    conflictUnsubRef.current = subscribeSessionConflict(uid, info => {
      if (autoPushTimerRef.current) {
        clearTimeout(autoPushTimerRef.current);
        autoPushTimerRef.current = null;
      }
      setSessionConflictInfo(info);
      setLastHeartbeatAtMs(info.activeSessionUpdatedAtMs || Date.now());
      setSessionLockStatus('revoked');
      sessionLockStatusRef.current = 'revoked';
      setIsSessionLockModalOpen(true);
      appToast(
        `Phiên làm việc đã được chuyển sang ${info.activeDeviceLabel}.`,
        'warning',
        5000
      );
    });

    if (runPull) {
      setAutoPullStatus('Đang đồng bộ dữ liệu phiên làm việc...');
      handleRestoreFromCloud(undefined, {
        interactiveDrive: false,
        lazyImagesOnly: true,
        includeArchived: false
      })
        .then(res => {
          if (res && (res.newlyAddedRecords > 0 || res.restoredSessions > 0)) {
            const pulledIso = new Date().toISOString();
            setLastSyncedAt(pulledIso);
            const acctKey = activeAccountKeyRef.current;
            if (acctKey && acctKey !== 'guest') {
              try {
                localStorage.setItem(getScopedStorageKey(acctKey, 'last_synced_at'), pulledIso);
              } catch {
                // ignore
              }
            }
            appToast(
              res.newlyAddedRecords > 0
                ? `Đã đồng bộ ${res.newlyAddedRecords} bài chấm mới về thiết bị (ảnh bài thi sẽ tải khi bạn mở xem).`
                : 'Đã đồng bộ dữ liệu đợt chấm mới nhất về thiết bị.',
              'info',
              3600
            );
          }
        })
        .catch(err => {
          console.warn('Auto-Pull note:', err);
        })
        .finally(() => {
          setAutoPullStatus(null);
          if (
            autoSyncEnabledRef.current &&
            syncQueueRef.current.length > 0 &&
            sessionLockStatusRef.current === 'acquired'
          ) {
            void flushAutoSyncQueue({ interactive: false, reason: 'post_acquire_flush' });
          }
        });
    } else if (autoSyncEnabledRef.current && syncQueueRef.current.length > 0) {
      void flushAutoSyncQueue({ interactive: false, reason: 'takeover_flush' });
    }
  };

  // Single Active Session Lock lifecycle on sign-in / account ready
  useEffect(() => {
    if (!user?.uid) {
      stopHeartbeat();
      if (conflictUnsubRef.current) {
        conflictUnsubRef.current();
        conflictUnsubRef.current = null;
      }
      sessionLockAcquireUidRef.current = null;
      autoCloudRestoredUidRef.current = null;
      setSessionLockStatus('idle');
      setSessionConflictInfo(null);
      setIsSessionLockModalOpen(false);
      setAutoPullStatus(null);
      return;
    }
    if (!canGrade) return;
    if (loadedAccountKey !== activeAccountKey || activeAccountKey === 'guest') return;
    if (!isOnline) return;
    if (sessionLockAcquireUidRef.current === user.uid && sessionLockStatusRef.current === 'acquired') {
      return;
    }

    let cancelled = false;
    const uid = user.uid;
    sessionLockAcquireUidRef.current = uid;
    setSessionLockStatus('checking');

    void (async () => {
      try {
        const res = await checkAndAcquireSession(uid);
        if (cancelled || auth.currentUser?.uid !== uid) return;

        if (res.status === 'acquired') {
          const shouldPull = autoCloudRestoredUidRef.current !== uid;
          autoCloudRestoredUidRef.current = uid;
          activateAcquiredSession(uid, shouldPull);
        } else {
          stopHeartbeat();
          setSessionConflictInfo(res.conflict || null);
          setSessionLockStatus('conflict');
          sessionLockStatusRef.current = 'conflict';
          setIsSessionLockModalOpen(true);
        }
      } catch (err: any) {
        console.warn('Session lock acquisition note:', err);
        if (!cancelled) {
          // Allow offline/fallback grading if lock check fails due to transient network outage
          setSessionLockStatus('acquired');
          sessionLockStatusRef.current = 'acquired';
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.uid, canGrade, isOnline, loadedAccountKey, activeAccountKey]);

  // Cleanup heartbeat, conflict listener, and debounce timer on unmount
  useEffect(() => {
    return () => {
      stopHeartbeat();
      if (conflictUnsubRef.current) {
        conflictUnsubRef.current();
        conflictUnsubRef.current = null;
      }
      if (autoPushTimerRef.current) {
        clearTimeout(autoPushTimerRef.current);
        autoPushTimerRef.current = null;
      }
    };
  }, []);

  // Forced Auto-Push hooks: online reconnect, tab hidden, and beforeunload warning
  useEffect(() => {
    const onOnlineRetry = () => {
      isOnlineRef.current = true;
      if (sessionLockStatusRef.current === 'acquired' && autoSyncEnabledRef.current) {
        void flushAutoSyncQueueRef.current({ interactive: false, reason: 'online_reconnect' });
      }
    };
    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'hidden' &&
        sessionLockStatusRef.current === 'acquired' &&
        autoSyncEnabledRef.current &&
        (syncQueueRef.current.length > 0 ||
          recordsRef.current.some(r => r.syncedToCloud !== true || r.syncStatus === 'pending'))
      ) {
        void flushAutoSyncQueueRef.current({ interactive: false, reason: 'visibility_hidden' });
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const hasPending =
        syncQueueRef.current.length > 0 ||
        isAutoSyncRunningRef.current ||
        recordsRef.current.some(r => r.syncedToCloud !== true || r.syncStatus === 'pending');
      if (hasPending && userRef.current && canGradeRef.current) {
        if (sessionLockStatusRef.current === 'acquired' && autoSyncEnabledRef.current) {
          void flushAutoSyncQueueRef.current({ interactive: false, reason: 'beforeunload' });
        }
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('online', onOnlineRetry);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('online', onOnlineRetry);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  // Toggle Auto-Sync switch (persisted per signed-in account)
  const handleToggleAutoSync = (enabled: boolean) => {
    setAutoSyncEnabled(enabled);
    autoSyncEnabledRef.current = enabled;
    const acctKey = activeAccountKeyRef.current;
    if (acctKey && acctKey !== 'guest') {
      try {
        localStorage.setItem(getScopedStorageKey(acctKey, 'auto_sync_enabled'), String(enabled));
      } catch {
        // ignore
      }
    }
    if (enabled) {
      appToast('Đã bật Tự động đồng bộ (Auto-Sync).', 'success', 2600);
      if (sessionLockStatusRef.current === 'acquired' && isOnlineRef.current) {
        void flushAutoSyncQueue({ interactive: false, reason: 'auto_sync_re_enabled' });
      }
    } else {
      if (autoPushTimerRef.current) {
        clearTimeout(autoPushTimerRef.current);
        autoPushTimerRef.current = null;
      }
      appToast('Đã tắt Tự động đồng bộ. Bạn vẫn có thể bấm "Đồng bộ ngay" thủ công bất cứ lúc nào.', 'info', 3400);
    }
  };

  // Force-takeover session onto this device
  const handleTakeoverSession = async () => {
    const currentUser = userRef.current;
    if (!currentUser) return;
    await forceTakeoverSession(currentUser.uid);
    autoCloudRestoredUidRef.current = currentUser.uid;
    activateAcquiredSession(currentUser.uid, true);
    appToast('Đã chuyển quyền phiên chấm bài sang thiết bị này.', 'success', 3500);
  };

  // Sign out and re-open Google Sign-In modal from revoked modal
  const handleReSignInAfterRevoke = async () => {
    await handleSignOut();
    handleOpenSignInModal('Phiên trước đó đã chuyển sang thiết bị khác. Vui lòng đăng nhập lại để tiếp tục.');
  };

  // Interactive Google Drive reconnect when silent Auto-Push/Pull detects missing Drive token
  const handleConnectDriveSync = async () => {
    if (!user || !canGrade) {
      handleRequireGradingAuth();
      return;
    }
    setIsConnectingDriveSync(true);
    try {
      const token = await reauthorizePrimaryDriveToken(true);
      if (token) {
        setDriveAuthNeeded(false);
        appToast('Đã kết nối Google Drive! Đang đồng bộ dữ liệu...', 'info', 2800);
        if (sessionLockStatusRef.current === 'acquired') {
          await flushAutoSyncQueue({ interactive: true, reason: 'drive_reconnected' });
        }
        await handleRestoreFromCloud(undefined, {
          interactiveDrive: false,
          lazyImagesOnly: true,
          includeArchived: false
        });
        appToast('Đồng bộ Google Drive hoàn tất!', 'success', 3000);
      }
    } catch (err: any) {
      appToast(err?.message || 'Chưa hoàn tất kết nối Google Drive.', 'warning', 4000);
    } finally {
      setIsConnectingDriveSync(false);
    }
  };

  // Tab switch handler: force-flush pending sync immediately when leaving ScannerTab to History/Analytics
  const handleTabChange = (nextTab: TabType) => {
    if (
      currentTab === 'scanner' &&
      (nextTab === 'history' || nextTab === 'analytics') &&
      sessionLockStatusRef.current === 'acquired'
    ) {
      void flushAutoSyncQueue({ interactive: false, reason: `switch_tab_${nextTab}` });
    }
    setCurrentTab(nextTab);
  };

  const handleSignOut = async () => {
    const uid = userRef.current?.uid;
    if (uid && sessionLockStatusRef.current === 'acquired' && isOnlineRef.current) {
      try {
        await flushAutoSyncQueue({ interactive: false, reason: 'sign_out' });
      } catch {
        // best-effort flush before releasing lock
      }
      await releaseSession(uid);
    } else {
      stopHeartbeat();
    }

    if (conflictUnsubRef.current) {
      conflictUnsubRef.current();
      conflictUnsubRef.current = null;
    }
    if (autoPushTimerRef.current) {
      clearTimeout(autoPushTimerRef.current);
      autoPushTimerRef.current = null;
    }

    bgRestoreRunIdRef.current++;
    setBgRestoreProgress(null);
    clearSyncFolderCache();
    setSessionLockStatus('idle');
    setSessionConflictInfo(null);
    setIsSessionLockModalOpen(false);
    setDriveAuthNeeded(false);
    setAutoPullStatus(null);
    sessionLockAcquireUidRef.current = null;
    autoCloudRestoredUidRef.current = null;

    try {
      await logout();
    } catch (e) {
      console.warn('Sign out note:', e);
    }
    setUser(null);
    setUserProfile(null);
  };

  const isScannerDesktopFit = currentTab === 'scanner';

  return (
    <div
      className={`bg-slate-50 text-slate-800 flex flex-col antialiased ${
        isScannerDesktopFit ? 'min-h-screen lg:h-screen lg:overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* UNIFIED STICKY HEADER & NAVIGATION */}
      <div className="sticky top-0 z-40 shadow-sm shrink-0">
        <Header
          language={language}
          soundEnabled={soundEnabled}
          onSoundToggle={() => setSoundEnabled(!soundEnabled)}
          onOpenGuide={() => setIsGuideOpen(true)}
          isOnline={isOnline}
          user={user}
          userProfile={userProfile}
          authStatus={authStatus}
          canGrade={canGrade}
          isCheckingAccess={isMemberAccessPending}
          isSignInModalOpen={isSignInModalOpen}
          signInModalMessage={signInModalMessage}
          onOpenSignInModal={handleOpenSignInModal}
          onCloseSignInModal={() => setIsSignInModalOpen(false)}
          onOpenGoogleDrive={() => handleExportToDrive()}
          onSignOut={handleSignOut}
          pendingSyncCount={pendingSyncCount}
          isAutoSyncing={isAutoSyncing}
          driveAuthNeeded={driveAuthNeeded}
          lastSyncedAt={lastSyncedAt}
          autoSyncEnabled={autoSyncEnabled}
          onConnectDrive={() => void handleConnectDriveSync()}
          onTriggerSyncNow={() => {
            if (isSessionLockedOut) {
              setIsSessionLockModalOpen(true);
            } else if (driveAuthNeeded) {
              void handleConnectDriveSync();
            } else {
              void flushAutoSyncQueue({ interactive: true, reason: 'header_manual_sync' });
            }
          }}
          desktopNav={
            <NavigationTabs
              variant="inline"
              currentTab={currentTab}
              onTabChange={handleTabChange}
              gradedCount={records.length}
              membersExpiringCount={membersExpiringCount}
              language={language}
            />
          }
        />

        <div className="lg:hidden">
          <NavigationTabs
            currentTab={currentTab}
            onTabChange={handleTabChange}
            gradedCount={records.length}
            membersExpiringCount={membersExpiringCount}
            language={language}
          />
        </div>
      </div>

      {/* GUEST PREVIEW BANNER (unauthenticated users can browse all tabs, must sign in to grade) */}
      {!user && (
        <div className="shrink-0 bg-indigo-50 text-indigo-950 px-3 py-2 sm:px-6 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 sm:mt-0 text-indigo-600" />
            <span className="font-medium leading-snug">
              Bạn đang xem giao diện ứng dụng. Vui lòng <strong>đăng nhập</strong> để thực hiện chấm bài hoặc liên hệ{' '}
              <a
                href={`mailto:${SUPPORT_CONTACT_EMAIL}`}
                className="font-bold text-indigo-700 underline hover:text-indigo-900 break-all"
              >
                {SUPPORT_CONTACT_EMAIL}
              </a>
              .
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleRequireGradingAuth()}
            className="w-full sm:w-auto min-h-[40px] sm:min-h-[30px] px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs sm:text-[11px] font-bold shadow-xs transition shrink-0 inline-flex items-center justify-center"
          >
            Đăng nhập ngay
          </button>
        </div>
      )}

      {/* SIGNED IN BUT UNAUTHORIZED / EXPIRED / LOCKED BANNER */}
      {isSignedInButBlocked && (
        <div className="shrink-0 bg-rose-50 text-rose-950 px-3 py-2 sm:px-6 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-rose-600" />
            <span className="font-semibold leading-snug">
              {authStatus.message ||
                `Tài khoản (${activeEmail}) chưa được cấp quyền chấm bài. Vui lòng liên hệ ${SUPPORT_CONTACT_EMAIL}.`}
            </span>
          </div>
          <div className="grid grid-cols-1 xs:grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
            <a
              href={`mailto:${SUPPORT_CONTACT_EMAIL}?subject=${encodeURIComponent(
                `[OMR] Yêu cầu cấp quyền / gia hạn tài khoản: ${activeEmail}`
              )}`}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-[30px] px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs sm:text-[11px] font-bold transition"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Liên hệ {SUPPORT_CONTACT_EMAIL}</span>
            </a>
            <button
              type="button"
              onClick={() => handleOpenSignInModal(authStatus.message || null)}
              className="inline-flex items-center justify-center min-h-[40px] sm:min-h-[30px] px-3 py-1.5 bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 rounded-lg text-xs sm:text-[11px] font-bold transition"
            >
              Đổi tài khoản
            </button>
          </div>
        </div>
      )}

      {/* READ-ONLY SESSION LOCK BANNER */}
      {canGrade && sessionLockStatus === 'readonly' && (
        <div className="shrink-0 bg-amber-50 text-amber-950 px-3 py-2 sm:px-6 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-amber-600" />
            <span className="font-semibold leading-snug">
              Đang ở <strong>Chế độ chỉ xem</strong> — tài khoản đang chấm trên{' '}
              <strong>{sessionConflictInfo?.activeDeviceLabel || 'thiết bị khác'}</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsSessionLockModalOpen(true)}
            className="w-full sm:w-auto min-h-[38px] sm:min-h-[28px] px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs sm:text-[11px] font-bold shadow-xs transition shrink-0 inline-flex items-center justify-center"
          >
            Giành lại quyền chấm
          </button>
        </div>
      )}

      {/* AUTO-PULL STATUS BANNER */}
      {canGrade && autoPullStatus && (
        <div className="shrink-0 bg-sky-50 text-sky-900 px-3 py-1.5 sm:px-6 border-b border-sky-200 flex items-center gap-2 text-xs font-medium">
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-600 shrink-0" />
          <span className="truncate">{autoPullStatus}</span>
        </div>
      )}

      {/* GOOGLE DRIVE RECONNECT BANNER FOR AUTO-SYNC (only shown when real pending items await Drive) */}
      {canGrade && sessionLockStatus === 'acquired' && driveAuthNeeded && pendingSyncCount > 0 && (
        <div className="shrink-0 bg-amber-50 text-amber-950 px-3 py-1.5 sm:px-6 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
            <HardDrive className="w-3.5 h-3.5 shrink-0 mt-0.5 sm:mt-0 text-amber-600" />
            <span className="font-medium leading-snug">
              <strong>Kết nối Google Drive để hoàn tất đồng bộ ảnh</strong> ({pendingSyncCount} bài chờ đẩy lên OMR_Data_Sync — điểm số đã lưu trên Cloud).
            </span>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              disabled={isConnectingDriveSync}
              onClick={() => void handleConnectDriveSync()}
              className="flex-1 sm:flex-none min-h-[38px] sm:min-h-[28px] px-3 py-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs sm:text-[11px] font-bold shadow-xs transition inline-flex items-center justify-center gap-1.5"
            >
              {isConnectingDriveSync && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{isConnectingDriveSync ? 'Đang kết nối...' : 'Kết nối Google Drive'}</span>
            </button>
            {isRunningInEmbeddedIframe() && typeof window !== 'undefined' && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] sm:min-h-[28px] px-2.5 py-1 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs sm:text-[11px] font-bold transition inline-flex items-center justify-center whitespace-nowrap"
                title="Mở ứng dụng ở tab trình duyệt riêng để kết nối Google Drive ổn định hơn trên điện thoại"
              >
                Mở tab riêng
              </a>
            )}
            <button
              type="button"
              onClick={() => setDriveAuthNeeded(false)}
              className="min-w-[36px] min-h-[36px] sm:min-w-[28px] sm:min-h-[28px] inline-flex items-center justify-center hover:bg-amber-200/70 rounded-lg text-amber-900 transition"
              title="Ẩn tạm thời"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* EXPIRING SOON BANNER */}
      {canGrade && authStatus.isExpiringSoon && !dismissExpiryBanner && (
        <div className="shrink-0 bg-amber-500 text-slate-950 px-3 py-2 sm:px-6 shadow-sm border-b border-amber-600 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs font-semibold">
          <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-slate-950" />
            <span className="leading-snug sm:truncate">
              {authStatus.message ||
                `Tài khoản của Thầy/Cô sẽ hết hạn sau ${authStatus.daysRemaining} ngày (ngày ${authStatus.member?.endDate}). Vui lòng liên hệ ${SUPPORT_CONTACT_EMAIL} để được gia hạn.`}
            </span>
          </div>
          <div className="flex items-center justify-end gap-2 w-full sm:w-auto shrink-0">
            <a
              href={`mailto:${SUPPORT_CONTACT_EMAIL}?subject=${encodeURIComponent(
                `[OMR] Yêu cầu gia hạn tài khoản OMR: ${activeEmail}`
              )}`}
              className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-[40px] sm:min-h-[30px] px-3 py-1.5 bg-slate-950 hover:bg-slate-900 text-amber-300 rounded-lg text-xs sm:text-[11px] font-bold shadow-sm transition whitespace-nowrap"
            >
              Gia Hạn Ngay
            </a>
            <button
              onClick={() => setDismissExpiryBanner(true)}
              className="min-w-[40px] min-h-[40px] sm:min-w-[30px] sm:min-h-[30px] inline-flex items-center justify-center hover:bg-amber-600/50 rounded-lg text-slate-950 transition"
              title="Đóng thông báo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* MAIN CONTENT AREA (always viewable; grading actions gated by auth + whitelist + active session lock) */}
      <main
        className={
          isScannerDesktopFit
            ? 'flex-1 max-w-[1600px] w-full mx-auto p-2 sm:p-3 lg:py-1 lg:px-2.5 lg:min-h-0 lg:flex lg:flex-col lg:overflow-hidden'
            : 'flex-1 max-w-7xl w-full mx-auto p-3 sm:p-6 lg:p-6'
        }
      >
          {currentTab === 'scanner' && (
            <ScannerTab
              key={activeAccountKey}
              language={language}
              soundEnabled={soundEnabled}
              sessions={sessions}
              activeSessionId={activeSessionId}
              onSessionChange={sessId => {
                setActiveSessionId(sessId);
                setFilterSessionId(sessId);
                setFilterClassName('ALL');
              }}
              onSessionTemplateChange={(sessId, tmplId) =>
                handleChangeSessionTemplate(sessId, tmplId)
              }
              onUpdateSessionMeta={handleUpdateSessionMeta}
              onClassScopeChange={(sessId, cls) => {
                setFilterSessionId(sessId);
                setFilterClassName(cls || 'ALL');
              }}
              onAddClassToSession={handleAddClassToSession}
              onUpdateTemplate={updatedTmpl => {
                setTemplates(prev => prev.map(t => (t.id === updatedTmpl.id ? updatedTmpl : t)));
              }}
              onOpenNewSessionModal={() => setIsNewSessionModalOpen(true)}
              onOpenAnswerKeys={sessId => {
                if (sessId) setActiveSessionId(sessId);
                handleTabChange('answerKeys');
              }}
              onOpenArchiveModal={() => setIsArchiveModalOpen(true)}
              templates={displayTemplates}
              activeTemplate={activeTemplate}
              answerKeys={activeSessionAnswerKeys}
              records={records}
              onSaveRecord={rec => handleSaveRecord(rec, true)}
              onDeleteRecord={handleDeleteRecord}
              onViewScorecard={handleOpenScorecard}
              onDownloadZip={() => handleDownloadZip()}
              onExportClassZip={(sessId, cls) => handleDownloadZip(sessId, cls)}
              onExportClassCsv={(sessId, cls) => handleExportCsv('standard', sessId, cls)}
              canGrade={canGrade}
              onRequireAuth={handleRequireGradingAuth}
              sessionLockedOut={isSessionLockedOut}
              sessionLockedByLabel={sessionConflictInfo?.activeDeviceLabel}
              onReclaimSession={() => setIsSessionLockModalOpen(true)}
              onFlushSync={reason => {
                if (sessionLockStatusRef.current === 'acquired') {
                  void flushAutoSyncQueue({ interactive: false, reason });
                }
              }}
              retakeTargetRecord={retakeTargetRecord}
              onClearRetakeTarget={() => setRetakeTargetRecord(null)}
              onHydrateRecordImage={ensureRecordImageHydrated}
              sessionRoster={sessionRoster}
            />
          )}

          {currentTab === 'history' && (
            <HistoryTab
              key={activeAccountKey}
              language={language}
              sessions={sessions}
              templates={displayTemplates}
              records={records}
              filterAcademicYear={filterAcademicYear}
              onAcademicYearFilterChange={year => {
                setFilterAcademicYear(year);
                setFilterSessionId('ALL');
                setFilterClassName('ALL');
                const archivedInYear = sessions
                  .filter(
                    s =>
                      s.isArchived &&
                      (year === 'ALL' || (s.academicYear || '2026 - 2027').trim() === year)
                  )
                  .map(s => s.id);
                if (archivedInYear.length > 0) {
                  void hydrateArchivedSessionsOnDemand(archivedInYear);
                }
              }}
              filterSessionId={filterSessionId}
              onFilterChange={id => {
                setFilterSessionId(id);
                setFilterClassName('ALL');
                if (id && id !== 'ALL') {
                  void hydrateArchivedSessionsOnDemand([id]);
                }
              }}
              filterClassName={filterClassName}
              onClassFilterChange={setFilterClassName}
              onOpenArchiveModal={() => setIsArchiveModalOpen(true)}
              onViewRecord={handleOpenProofModal}
              onViewScorecard={handleOpenScorecard}
              onRegradeRecord={handleOpenRegradingRecord}
              onRetakeRecord={handleStartRetakeRecord}
              onDeleteRecord={handleDeleteRecord}
              onClearHistory={handleClearHistory}
              onDownloadZip={() => handleDownloadZip()}
              onImportArchive={handleImportArchive}
              onExportCsv={(fmt) => handleExportCsv(fmt)}
              onExportToDrive={() => handleExportToDrive()}
              bgRestoreProgress={bgRestoreProgress}
              rosterCount={sessionRoster.length}
              onOpenRosterModal={() => setIsRosterModalOpen(true)}
              lastReviewedRecordId={lastReviewedRecordId}
            />
          )}

          {currentTab === 'analytics' && (
            <AnalyticsTab
              key={activeAccountKey}
              language={language}
              records={records}
              activeSession={activeSession}
              templates={displayTemplates}
            />
          )}

          {currentTab === 'templates' && (
            <TemplatesTab
              key={activeAccountKey}
              language={language}
              templates={displayTemplates}
              activeTemplateId={activeTemplate.id}
              activeTemplateOverride={activeTemplate}
              sessions={sessions}
              activeSession={activeSession}
              isSuperAdmin={isSuperAdmin}
              templateOverrides={templateOverrides}
              onSaveTemplateOverride={handleSaveTemplateOverride}
              onResetTemplateOverride={handleResetTemplateOverride}
              onSelectSession={sessId => {
                setActiveSessionId(sessId);
                setFilterSessionId(sessId);
                setFilterClassName('ALL');
              }}
              onApplyTemplate={tmplId => {
                if (activeSession) {
                  handleChangeSessionTemplate(activeSession.id, tmplId);
                }
              }}
              onUpdateSessionScoring={handleUpdateSessionScoring}
              onCreateTemplate={newTmpl => {
                setTemplates(prev => [newTmpl, ...prev]);
                if (sessionLockStatusRef.current === 'acquired') {
                  void flushAutoSyncQueue({ interactive: false, reason: 'create_custom_template' });
                }
              }}
              onUpdateTemplate={updatedTmpl => {
                setTemplates(prev => prev.map(t => (t.id === updatedTmpl.id ? updatedTmpl : t)));
                if (!updatedTmpl.isPreset && sessionLockStatusRef.current === 'acquired') {
                  void flushAutoSyncQueue({ interactive: false, reason: 'update_custom_template' });
                }
              }}
            />
          )}

          {currentTab === 'answerKeys' && (
            <AnswerKeysTab
              key={activeAccountKey}
              language={language}
              sessions={sessions}
              activeSessionId={activeSessionId}
              onSelectSession={setActiveSessionId}
              onChangeSessionTemplate={(sessId, tmplId) =>
                handleChangeSessionTemplate(sessId, tmplId)
              }
              onUpdateSessionMeta={handleUpdateSessionMeta}
              onUpdateSessionScoring={handleUpdateSessionScoring}
              onOpenNewSessionModal={() => setIsNewSessionModalOpen(true)}
              templates={displayTemplates}
              fallbackAnswerKeys={answerKeys}
              activeTemplate={activeTemplate}
              onUpdateSessionAnswerKeys={handleUpdateSessionAnswerKeys}
              onOpenScannerTab={() => handleTabChange('scanner')}
            />
          )}

          {currentTab === 'members' && (
            <MembersTab
              key={activeAccountKey}
              members={members}
              onMembersChange={setMembers}
              onRefreshMembers={async () => {
                const latest = await fetchMembersFromCloud();
                setMembers(latest);
                return latest;
              }}
              currentUserProfile={userProfile}
              language={language}
            />
          )}

          {currentTab === 'security' && (
            <SecurityTab
              key={activeAccountKey}
              language={language}
              userProfile={userProfile}
              canGrade={canGrade}
              onUpdateUserProfile={handleUpdateUserProfile}
              sessions={sessions}
              records={records}
              pendingSyncCountOverride={pendingSyncCount}
              bgRestoreProgress={bgRestoreProgress}
              onImportArchive={handleImportArchive}
              onSyncToCloud={handleSyncPendingToCloud}
              onRestoreFromCloud={handleRestoreFromCloud}
              onOpenHistory={() => handleTabChange('history')}
              onRequireAuth={handleRequireGradingAuth}
              activeDeviceLabel={
                sessionLockStatus === 'acquired'
                  ? getDeviceLabel()
                  : sessionConflictInfo?.activeDeviceLabel || getDeviceLabel()
              }
              isCurrentDeviceOwner={sessionLockStatus === 'acquired'}
              lastHeartbeatAtMs={
                sessionLockStatus === 'acquired'
                  ? lastHeartbeatAtMs
                  : sessionConflictInfo?.activeSessionUpdatedAtMs || lastHeartbeatAtMs
              }
              autoSyncEnabled={autoSyncEnabled}
              onToggleAutoSync={handleToggleAutoSync}
              lastSyncedAt={lastSyncedAt}
            />
          )}
        </main>

      {/* FOOTER (hidden on desktop Scanner mode to preserve full height for exam sheet inspection) */}
      <footer
        className={`shrink-0 mt-auto border-t border-slate-200 bg-white text-center text-xs text-slate-500 ${
          isScannerDesktopFit ? 'py-2.5 lg:hidden' : 'py-5'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 font-semibold text-slate-700">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
            <span>Tác giả: <strong className="text-indigo-950 font-bold uppercase tracking-wider">TRẦN HỮU CHÂU</strong></span>
            <span className="hidden sm:inline">•</span>
            <a href="mailto:huuchauntt@gmail.com" className="text-indigo-600 hover:text-indigo-800 underline font-medium">
              huuchauntt@gmail.com
            </a>
          </div>
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 text-[11px] text-slate-500">
            <span>Trường THCS Hồ Tùng Mậu (Xã Ea Wer, Tỉnh Đắk Lắk)</span>
            <span>•</span>
            <a
              href="https://scantracnghiem.vercel.app/privacy.html"
              className="text-indigo-600 hover:text-indigo-800 underline font-semibold"
            >
              Privacy Policy
            </a>
          </div>
        </div>
      </footer>

      {/* SINGLE-DEVICE SESSION LOCK MODAL (Modal 1: Conflict | Modal 2: Revoked) */}
      {isSessionLockModalOpen &&
        (sessionLockStatus === 'conflict' || sessionLockStatus === 'revoked') && (
          <SessionLockModal
            language={language}
            mode={sessionLockStatus === 'revoked' ? 'revoked' : 'conflict'}
            conflictInfo={sessionConflictInfo}
            pendingSyncCount={pendingSyncCount}
            onTakeover={handleTakeoverSession}
            onSignOut={() => void handleSignOut()}
            onReSignIn={() => void handleReSignInAfterRevoke()}
          />
        )}

      {/* MODALS */}
      {isNewSessionModalOpen && (
        <NewSessionModal
          language={language}
          templates={displayTemplates}
          onClose={() => setIsNewSessionModalOpen(false)}
          onCreateSession={handleCreateSession}
        />
      )}

      {isArchiveModalOpen && (
        <SessionArchiveModal
          language={language}
          sessions={sessions}
          records={records}
          activeSessionId={activeSessionId}
          onClose={() => setIsArchiveModalOpen(false)}
          onSelectActiveSession={id => {
            setActiveSessionId(id);
            setFilterSessionId(id);
            setFilterClassName('ALL');
            if (id) {
              void hydrateArchivedSessionsOnDemand([id]);
            }
          }}
          onToggleArchiveSession={handleToggleArchiveSession}
          onStripSessionImages={handleStripSessionImages}
          onDeleteSession={handleDeleteSingleSession}
          onDeleteAllSessions={handleDeleteAllSessions}
          onExportSessionZip={handleExportSingleSessionZip}
        />
      )}

      {selectedScorecardRecord && (() => {
        const recSession = sessions.find(s => s.id === selectedScorecardRecord.sessionId);
        const baseRecTemplate = recSession
          ? displayTemplates.find(t => t.id === recSession.templateId)
          : undefined;
        const recTemplate = baseRecTemplate
          ? mergeTemplateWithScoring(baseRecTemplate, recSession?.scoringByTemplate?.[baseRecTemplate.id])
          : undefined;
        return (
          <StudentScorecardModal
            language={language}
            record={selectedScorecardRecord}
            template={recTemplate}
            academicYear={recSession?.academicYear}
            isHydratingImage={isHydratingScorecardModal}
            onRetryHydrateImage={() => void handleOpenScorecard(selectedScorecardRecord)}
            onSaveRecord={updated => {
              handleSaveRecord(updated, false);
              setSelectedScorecardRecord(updated);
            }}
            onClose={() => {
              scorecardTargetIdRef.current = null;
              setIsHydratingScorecardModal(false);
              setSelectedScorecardRecord(null);
            }}
          />
        );
      })()}

      {/* PROOF IMAGE MODAL */}
      {proofModalRecord && (() => {
        const orderedList = getModalOrderedRecords(proofModalRecord);
        const currentIdx = orderedList.findIndex(r => r.id === proofModalRecord.id);
        const hasPrev = currentIdx > 0;
        const hasNext = currentIdx >= 0 && currentIdx < orderedList.length - 1;
        const isErrorRec = proofModalRecord.gradingStatus === 'error';

        return (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-hidden flex flex-col">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-bold text-slate-800 truncate">
                    Ảnh Minh Chứng: {proofModalRecord.studentName} ({proofModalRecord.className})
                  </h3>
                  {isErrorRec && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-600 text-white">
                      Lỗi / Chưa chấm
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  {isErrorRec ? (
                    <strong className="text-rose-700">Chưa chấm được điểm</strong>
                  ) : (
                    <>Điểm: <strong>{proofModalRecord.totalScore.toFixed(2)}đ</strong></>
                  )}{' '}
                  • Mã đề: {proofModalRecord.examCode} • {proofModalRecord.timestamp}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {orderedList.length > 1 && (
                  <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-2xs">
                    <button
                      type="button"
                      disabled={!hasPrev}
                      onClick={() => hasPrev && void handleOpenProofModal(orderedList[currentIdx - 1])}
                      className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-[32px] px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent rounded-lg inline-flex items-center justify-center gap-1 transition"
                      title="Bài trước (phím ←)"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span className="hidden sm:inline">Bài trước</span>
                    </button>
                    <span className="px-2 text-[11px] font-extrabold text-indigo-700 tabular-nums">
                      {currentIdx + 1} / {orderedList.length}
                    </span>
                    <button
                      type="button"
                      disabled={!hasNext}
                      onClick={() => hasNext && void handleOpenProofModal(orderedList[currentIdx + 1])}
                      className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-[32px] px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent rounded-lg inline-flex items-center justify-center gap-1 transition"
                      title="Bài kế tiếp (phím →)"
                    >
                      <span className="hidden sm:inline">Bài tiếp</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <button
                  onClick={() => setProofModalRecord(null)}
                  className="text-slate-400 hover:text-slate-600 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 rounded-lg inline-flex items-center justify-center"
                  title="Đóng"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {isErrorRec && proofModalRecord.gradingError && (
              <div className="px-4 sm:px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <span>
                  <strong>Lý do chưa chấm:</strong> {proofModalRecord.gradingError}
                </span>
              </div>
            )}

            <div className="p-3 sm:p-4 bg-slate-900 flex items-center justify-center overflow-hidden min-h-[200px] relative">
              {proofModalRecord.annotatedImgData ? (
                <img
                  src={proofModalRecord.annotatedImgData}
                  alt="Minh chứng bài thi"
                  className="max-w-full h-auto max-h-[55vh] sm:max-h-[60vh] object-contain rounded"
                />
              ) : isHydratingProofModal ? (
                <div className="text-center text-slate-200 text-xs space-y-2 py-8">
                  <RefreshCw className="w-6 h-6 animate-spin text-indigo-400 mx-auto" />
                  <div className="font-bold">Đang tải ảnh bài thi từ Google Drive...</div>
                  <div className="text-slate-400 text-[11px]">
                    Tải tức thì từ thư mục OMR_Data_Sync và tự lưu vào máy.
                  </div>
                </div>
              ) : (
                <div className="text-center text-slate-300 text-xs max-w-sm space-y-1.5 py-6">
                  <div className="font-bold text-amber-300">
                    {proofModalRecord.driveFileId
                      ? 'Không thể tải ảnh từ Google Drive (chưa cấp quyền hoặc tệp đã bị xóa)'
                      : 'Ảnh bài thi của đợt này chưa được lưu trên máy hoặc Drive'}
                  </div>
                  <div className="text-slate-400">
                    Bảng điểm và từng câu trả lời vẫn được giữ đầy đủ (Thầy/Cô có thể bấm &ldquo;Phúc Khảo&rdquo;, &ldquo;Chụp lại bài này&rdquo; hoặc nạp lại file ZIP sao lưu).
                  </div>
                </div>
              )}
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2">
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    const rec = proofModalRecord;
                    returnToProofAfterRegradeRef.current = true;
                    latestSavedRegradeRef.current = rec;
                    setProofModalRecord(null);
                    void handleOpenRegradingRecord(rec);
                  }}
                  className="min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-xl shadow-sm transition inline-flex items-center justify-center"
                >
                  Phúc Khảo / Chấm Lại Bài Này
                </button>
                <button
                  type="button"
                  onClick={() => handleStartRetakeRecord(proofModalRecord)}
                  className="min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm inline-flex items-center justify-center gap-1.5 transition"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Chụp lại bài này</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:flex items-center gap-2">
                <button
                  onClick={() => setProofModalRecord(null)}
                  className="min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center justify-center"
                >
                  Đóng
                </button>
                {proofModalRecord.annotatedImgData && (
                  <button
                    onClick={() => {
                      const link = document.createElement('a');
                      link.download = `BaiCham_${proofModalRecord.studentName.replace(/\s+/g, '_')}.jpg`;
                      link.href = proofModalRecord.annotatedImgData || '';
                      link.click();
                    }}
                    className="min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition inline-flex items-center justify-center"
                  >
                    Tải Ảnh Về Máy
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* REGRADE / REVIEW SAVED RECORD MODAL */}
      {regradingRecord && (() => {
        const recSession = sessions.find(s => s.id === regradingRecord.sessionId);
        const baseRecTemplate =
          (recSession && displayTemplates.find(t => t.id === recSession.templateId)) || baseActiveTemplate;
        const recTemplate = mergeTemplateWithScoring(
          baseRecTemplate,
          recSession?.scoringByTemplate?.[baseRecTemplate.id]
        );
        const recAnswerKeys = recSession?.answerKeys || answerKeys;
        const orderedList = getModalOrderedRecords(regradingRecord);
        const currentIdx = orderedList.findIndex(r => r.id === regradingRecord.id);
        const hasPrev = currentIdx > 0;
        const hasNext = currentIdx >= 0 && currentIdx < orderedList.length - 1;

        return (
          <RegradeRecordModal
            key={regradingRecord.id}
            language={language}
            record={regradingRecord}
            cleanSheetImgData={regradingCleanImg}
            template={recTemplate}
            answerKeys={recAnswerKeys}
            currentIndex={currentIdx >= 0 ? currentIdx : 0}
            totalCount={orderedList.length}
            onPrev={hasPrev ? () => void handleOpenRegradingRecord(orderedList[currentIdx - 1]) : undefined}
            onNext={hasNext ? () => void handleOpenRegradingRecord(orderedList[currentIdx + 1]) : undefined}
            onRetakeRecord={handleStartRetakeRecord}
            onClose={() => {
              const shouldReturnToProof = returnToProofAfterRegradeRef.current;
              const targetToRestore = latestSavedRegradeRef.current || regradingRecord;
              returnToProofAfterRegradeRef.current = false;
              latestSavedRegradeRef.current = null;
              setRegradingRecord(null);
              setRegradingCleanImg(null);
              if (shouldReturnToProof && targetToRestore) {
                setLastReviewedRecordId(targetToRestore.id);
                void handleOpenProofModal(targetToRestore);
              }
            }}
            onSaveRegraded={updated => {
              latestSavedRegradeRef.current = updated;
              setLastReviewedRecordId(updated.id);
              handleSaveRecord(updated, false);
              if (selectedScorecardRecord?.id === updated.id) {
                setSelectedScorecardRecord(updated);
              }
            }}
          />
        );
      })()}

      {/* CLASS ROSTER IMPORT MODAL */}
      {isRosterModalOpen && (() => {
        const targetSess = sessions.find(s => s.id === rosterTargetSessionId) || activeSession;
        const targetSessId = targetSess?.id || '';
        const matchingRecordsCount = records.filter(
          r =>
            r.sessionId === targetSessId &&
            Boolean(matchStudentFromRoster(sessionRoster, r.studentId, r.className))
        ).length;
        return (
          <RosterImportModal
            sessionName={targetSess?.name || 'Đợt chấm hiện tại'}
            currentRoster={sessionRoster}
            matchingRecordsCount={matchingRecordsCount}
            onSaveRoster={handleSaveRoster}
            onClearRoster={handleClearRoster}
            onClose={() => setIsRosterModalOpen(false)}
          />
        );
      })()}

      {/* USER GUIDE & WORKFLOW MODAL */}
      <UserGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
        activeTemplate={activeTemplate}
        templatesCount={displayTemplates.length}
        isSuperAdmin={isSuperAdmin}
        isAdmin={isAdminUser}
        onNavigateTab={handleTabChange}
      />

      {/* GLOBAL IFRAME-SAFE DIALOGS & TOASTS */}
      <AppDialogHost />
    </div>
  );
}
