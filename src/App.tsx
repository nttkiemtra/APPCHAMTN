import React, { useState, useEffect, useRef } from 'react';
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
  Camera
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
  fetchAllUserDataFromCloud,
  reauthorizePrimaryDriveToken,
  DriveSyncAuthError,
  testConnection,
  logout
} from './services/firebase';
import {
  DriveAuthError,
  createDriveFolder,
  uploadFileToDrive,
  getOrCreateSyncFolder,
  getOrCreateSessionClassSyncFolder,
  uploadExamImageToSyncDrive,
  downloadSyncedExamImageFromDrive,
  syncSessionDataJsonToDrive,
  syncWorkspaceIndexToDrive,
  trashSessionDataOnDrive,
  fetchAllGradingDataFromDrive,
  clearSyncFolderCache
} from './services/drive';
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
  const [isSignInModalOpen, setIsSignInModalOpen] = useState(false);
  const [signInModalMessage, setSignInModalMessage] = useState<string | null>(null);

  const [currentTab, setCurrentTab] = useState<TabType>('scanner');
  const [members, setMembers] = useState<AppMember[]>(() => [...DEFAULT_MEMBERS]);

  const [dismissExpiryBanner, setDismissExpiryBanner] = useState(false);
  const autoCloudRestoredUidRef = useRef<string | null>(null);
  const [localImageIds, setLocalImageIds] = useState<Set<string>>(() => new Set());
  const [bgRestoreProgress, setBgRestoreProgress] = useState<CloudSyncProgressInfo | null>(null);
  const [isHydratingProofModal, setIsHydratingProofModal] = useState(false);
  const inFlightHydrationsRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const bgRestoreRunIdRef = useRef(0);

  // Sync members from Firestore whenever signed-in user or network status changes
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setMembers([...DEFAULT_MEMBERS]);
      setIsCheckingMemberAccess(false);
      return;
    }
    setIsCheckingMemberAccess(true);
    fetchMembersFromCloud()
      .then(list => {
        if (!cancelled) {
          setMembers(list);
        }
      })
      .catch(err => console.warn('Fetch members note:', err))
      .finally(() => {
        if (!cancelled) {
          setIsCheckingMemberAccess(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isOnline]);

  const activeAccountKey = getAccountStorageKey(user);
  const [loadedAccountKey, setLoadedAccountKey] = useState<string>('guest');

  const [sessions, setSessions] = useState<ExamSession[]>(() =>
    JSON.parse(JSON.stringify(DEFAULT_SESSIONS))
  );
  const [activeSessionId, setActiveSessionId] = useState<string>(() => DEFAULT_SESSIONS[0]?.id || '');
  const [templates, setTemplates] = useState<ExamTemplate[]>(() => DEFAULT_TEMPLATES);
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
  const [modalRecordOrderIds, setModalRecordOrderIds] = useState<string[]>([]);
  const [retakeTargetRecord, setRetakeTargetRecord] = useState<GradedRecord | null>(null);

  // Switch local workspace cleanly whenever the signed-in Gmail changes (prevents any cross-account bleed on shared devices)
  useEffect(() => {
    let cancelled = false;

    // Cancel any in-flight work from the previous account
    bgRestoreRunIdRef.current++;
    setBgRestoreProgress(null);
    inFlightHydrationsRef.current.clear();
    clearSyncFolderCache();

    // Close modals and reset filters so nothing from the previous account remains on screen
    setIsNewSessionModalOpen(false);
    setIsArchiveModalOpen(false);
    setSelectedScorecardRecord(null);
    setProofModalRecord(null);
    setRegradingRecord(null);
    setModalRecordOrderIds([]);
    setRetakeTargetRecord(null);
    setFilterAcademicYear('ALL');
    setFilterSessionId('ALL');
    setFilterClassName('ALL');
    setLocalImageIds(new Set());

    // Switch IndexedDB proof image namespace before reading or hydrating images
    setActiveImageStoreNamespace(activeAccountKey);

    const workspace = loadAccountWorkspace(activeAccountKey, user?.uid);
    setSessions(workspace.sessions);
    setActiveSessionId(workspace.activeSessionId);
    setTemplates(workspace.templates);
    setAnswerKeys(workspace.answerKeys);
    setRecords(workspace.records);
    setLoadedAccountKey(activeAccountKey);

    void (async () => {
      if (workspace.migratedRecordIds.length > 0 && activeAccountKey !== 'guest') {
        await migrateLegacyImagesToNamespace(activeAccountKey, workspace.migratedRecordIds);
      }
      if (cancelled) return;
      const ids = await getAllStoredProofImageIds().catch(() => new Set<string>());
      if (!cancelled) {
        setLocalImageIds(ids);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeAccountKey, user?.uid]);

  // Auth access check (whitelist, lock, expiration) — only real signed-in Google accounts can grade
  const activeEmail = user?.email || '';
  const authStatus: MemberAuthStatus = checkMemberAccess(activeEmail, members);
  const canGrade = Boolean(
    user &&
      !isCheckingMemberAccess &&
      authStatus.isWhitelisted &&
      !authStatus.isExpired &&
      !authStatus.isLocked
  );
  const isSignedInButBlocked = Boolean(user && !isCheckingMemberAccess && !canGrade);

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
  }, [user, members, userProfile?.email]);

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

  // Save changes strictly to the currently loaded signed-in Gmail's localStorage namespace
  useEffect(() => {
    if (loadedAccountKey !== activeAccountKey || activeAccountKey === 'guest') return;
    try {
      localStorage.setItem(getScopedStorageKey(activeAccountKey, 'sessions'), JSON.stringify(sessions));
    } catch (e) { console.warn(e); }
  }, [sessions, activeAccountKey, loadedAccountKey]);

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

  // Save changes strictly to the signed-in Gmail's localStorage & IndexedDB namespace
  useEffect(() => {
    if (loadedAccountKey !== activeAccountKey || activeAccountKey === 'guest') return;
    try {
      const newlySavedIds: string[] = [];
      records.forEach(r => {
        if (r.id && r.annotatedImgData) {
          void saveProofImage(r.id, r.annotatedImgData);
          if (!localImageIds.has(r.id)) {
            newlySavedIds.push(r.id);
          }
        }
      });
      if (newlySavedIds.length > 0) {
        setLocalImageIds(prev => {
          const next = new Set(prev);
          newlySavedIds.forEach(id => next.add(id));
          return next;
        });
      }
      // Strip heavy base64 strings from localStorage to stay well below 5MB quota and prevent UI freeze
      const lightweight = records.map(r => {
        if (!r.annotatedImgData) return r;
        const { annotatedImgData, ...rest } = r;
        return rest as GradedRecord;
      });
      localStorage.setItem(getScopedStorageKey(activeAccountKey, 'records'), JSON.stringify(lightweight));
    } catch (e) {
      console.warn('LocalStorage save error:', e);
    }
  }, [records, activeAccountKey, loadedAccountKey]);

  // Current active session, template (with session-level scoring applied) & session-scoped answer keys
  const activeSession: ExamSession | undefined = sessions.find(s => s.id === activeSessionId) || sessions[0];
  const baseActiveTemplate = templates.find(t => t.id === activeSession?.templateId) || templates[0];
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
          await saveProofImage(rec.id, downloaded);
          setLocalImageIds(prev => {
            if (prev.has(rec.id)) return prev;
            const next = new Set(prev);
            next.add(rec.id);
            return next;
          });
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
    if (orderedIds && orderedIds.length > 0) {
      setModalRecordOrderIds(orderedIds);
    }
    let target = rec;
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
    setRegradingRecord(target);
  };

  const handleStartRetakeRecord = (rec: GradedRecord) => {
    setProofModalRecord(null);
    setRegradingRecord(null);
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
    let target = rec;
    if (!target.annotatedImgData) {
      const img = await ensureRecordImageHydrated(target, true);
      if (img) {
        target = { ...target, annotatedImgData: img };
      }
    }
    setSelectedScorecardRecord(target);
  };

  // Record actions (upsert by id locally; synced to personal Google Drive on user sync)
  const handleSaveRecord = async (record: GradedRecord, syncFilterScope: boolean = true) => {
    const localRecord: GradedRecord = { ...record, syncedToCloud: false };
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
    setLocalImageIds(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setRecords(prev => prev.filter(r => r.id !== id));
    if (activeAccountKey !== 'guest' && target) {
      appendDrivePendingDeletes(activeAccountKey, 'records', [id]);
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
        next: {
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
        }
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
        next: {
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
        }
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
        next: {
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
        }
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
    const newSess: ExamSession = {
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
    };

    setSessions(prev => [newSess, ...prev]);
    setActiveSessionId(newSess.id);
    setFilterAcademicYear('ALL');
    setFilterSessionId(newSess.id);
    setFilterClassName('ALL');
    setAnswerKeys(initialKeys);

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

        next = {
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
        };
        return { next, nextKeys, switchedTemplate: true };
      }

      return { next, switchedTemplate: false };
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
        return {
          ...s,
          classes: merged,
          className: merged.length === 1 ? merged[0] : ''
        };
      })
    );
  };

  // Toggle Archive / Hide status for an individual session (keeps its records in Sổ Điểm)
  const handleToggleArchiveSession = (sessionId: string) => {
    const target = sessions.find(s => s.id === sessionId);
    if (!target) return;
    const nextArchived = !target.isArchived;

    const updatedSessions = sessions.map(s =>
      s.id === sessionId ? { ...s, isArchived: nextArchived } : s
    );
    setSessions(updatedSessions);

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
      if (user && canGrade && isOnline) {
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
    const targetRecs = records.filter(r => r.sessionId === sessionId);
    if (!targetSess || targetRecs.length === 0) {
      appAlert('Đợt chấm này chưa có bài thi nào để nén ZIP.', 'warning');
      return;
    }
    const hydratedRecs = await hydrateRecordsForZip(targetRecs);
    const classes = Array.from(new Set(hydratedRecs.map(r => r.className).filter(Boolean)));
    const labelClass = classes.length === 1 ? classes[0] : `${classes.length}_Lop`;
    await exportResultsZip(hydratedRecs, sessions, {
      ...targetSess,
      className: labelClass
    });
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
    await exportResultsZip(hydratedRecords, sessions, {
      ...targetSession,
      className: labelClass
    });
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

  // Export to Google Drive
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
      title: 'Đồng bộ lên Google Drive',
      message: `Đồng bộ bảng điểm Lớp ${labelClass} — Đợt "${targetSession.name}" (${targetRecords.length} bài) lên thư mục Google Drive của bạn?`,
      confirmLabel: 'Đồng bộ ngay',
      cancelLabel: 'Để sau',
      tone: 'primary'
    });
    if (!confirmed) return;

    const pinOk = await verify2FaIfEnabled('Đồng bộ bảng điểm lên Google Drive');
    if (!pinOk) return;

    try {
      const cleanSession = sanitizeFilenamePart(targetSession.name);
      const cleanClass = sanitizeFilenamePart(labelClass);
      const folderName = `OMR_${cleanSession}_Lop_${cleanClass}`;
      const folderId = await createDriveFolder(folderName);

      const csvContent = generateLmsCsv(targetRecords, 'standard', sessions, templates);
      const csvName = `BangDiem_${cleanSession}_Lop_${cleanClass}.csv`;
      await uploadFileToDrive(csvName, 'text/csv', csvContent, folderId);

      appAlert(
        `Đã xuất thành công bảng điểm Lớp ${labelClass} (${targetSession.name}) vào thư mục "${folderName}" trên Google Drive!`,
        'success',
        'Đồng Bộ Google Drive Thành Công'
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
    if (user && isCheckingMemberAccess) {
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
      return JSON.stringify({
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
    } catch {
      return `${s.id}:${s.name}:${s.templateId}:${sessionRecords.length}`;
    }
  };

  const readDriveSyncedSignatures = (accountKey: string): Record<string, string> => {
    if (!accountKey || accountKey === 'guest') return {};
    try {
      const raw = localStorage.getItem(getScopedStorageKey(accountKey, 'drive_synced_sessions'));
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  };

  const writeDriveSyncedSignatures = (accountKey: string, map: Record<string, string>) => {
    if (!accountKey || accountKey === 'guest') return;
    try {
      localStorage.setItem(getScopedStorageKey(accountKey, 'drive_synced_sessions'), JSON.stringify(map));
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

  // Accurate pending Drive sync count (records unsynced, local image not uploaded, or parent session not yet written to Drive JSON)
  const driveSyncedSigSnapshot = readDriveSyncedSignatures(activeAccountKey);
  const pendingSyncCount = records.filter(
    r =>
      r.syncedToCloud !== true ||
      (!r.driveFileId && (Boolean(r.annotatedImgData) || localImageIds.has(r.id))) ||
      (activeAccountKey !== 'guest' && !driveSyncedSigSnapshot[r.sessionId || 'default_session'])
  ).length;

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

  // 100% Personal Google Drive sync:
  // 1. Compress & upload unsynced exam images into OMR_Data_Sync / <Session> / Lớp <Class>
  // 2. Smart-merge & save each changed session's full metadata + answer keys + scores into OMR_Data_Sync / <Session> / session_data.json
  // 3. Save custom templates into OMR_Data_Sync / omr_workspace_index.json
  // Zero Cloud Firestore reads or writes for grading data!
  const handleSyncPendingToCloud = async (
    onProgress?: (info: CloudSyncProgressInfo) => void
  ): Promise<{
    syncedSessions: number;
    syncedRecords: number;
    syncedImages: number;
    alreadyUpToDate: boolean;
    driveWarning?: string;
  } | null> => {
    if (!user || !canGrade) {
      handleRequireGradingAuth();
      return null;
    }

    const acctKey = activeAccountKey;
    const prevSigMap = readDriveSyncedSignatures(acctKey);
    const nextSigMap: Record<string, string> = { ...prevSigMap };
    const storedImageIds = await getAllStoredProofImageIds();
    const pendingDeletedSessions = readDrivePendingDeletes(acctKey, 'sessions');
    const pendingDeletedRecords = new Set(readDrivePendingDeletes(acctKey, 'records'));

    // Group current records by sessionId and ensure synthetic parent sessions exist for orphan records
    const sessionById = new Map<string, ExamSession>();
    sessions.forEach(s => sessionById.set(s.id, s));

    const recordsBySessionId = new Map<string, GradedRecord[]>();
    records.forEach(rec => {
      const sid = rec.sessionId || 'default_session';
      if (!sessionById.has(sid)) {
        sessionById.set(sid, {
          id: sid,
          name: rec.sessionName || 'Đợt chấm',
          className: rec.className || '',
          classes: rec.className ? [rec.className] : [],
          subject: activeSession?.subject || '',
          templateId: activeTemplate.id,
          defaultCode: rec.examCode || '101',
          createdAt: new Date().toLocaleDateString('vi-VN'),
          academicYear: activeSession?.academicYear || '2026 - 2027',
          semester: activeSession?.semester || 'HK1',
          isArchived: false
        });
      }
      const list = recordsBySessionId.get(sid) || [];
      list.push(rec);
      recordsBySessionId.set(sid, list);
    });

    const recordsNeedingDriveImage = records.filter(
      r => !r.driveFileId && (Boolean(r.annotatedImgData) || storedImageIds.has(r.id))
    );

    const changedSessionIds = new Set<string>();
    sessionById.forEach((sess, sid) => {
      const sessRecs = recordsBySessionId.get(sid) || [];
      const curSig = getSessionBundleSyncSignature(sess, sessRecs);
      const hasUnsyncedRec = sessRecs.some(r => r.syncedToCloud !== true);
      if (prevSigMap[sid] !== curSig || hasUnsyncedRec) {
        changedSessionIds.add(sid);
      }
    });
    recordsNeedingDriveImage.forEach(r => {
      changedSessionIds.add(r.sessionId || 'default_session');
    });

    const customTemplates = templates.filter(t => !t.isPreset);
    const customTmplSig = JSON.stringify(customTemplates);
    const prevCustomTmplSig = prevSigMap.__custom_templates || '';
    const customTemplatesChanged = customTemplates.length > 0 && customTmplSig !== prevCustomTmplSig;

    if (
      changedSessionIds.size === 0 &&
      recordsNeedingDriveImage.length === 0 &&
      pendingDeletedSessions.length === 0 &&
      !customTemplatesChanged
    ) {
      return { syncedSessions: 0, syncedRecords: 0, syncedImages: 0, alreadyUpToDate: true };
    }

    onProgress?.({
      phase: 'sessions',
      current: 0,
      total: Math.max(1, recordsNeedingDriveImage.length + changedSessionIds.size),
      message: 'Đang kết nối thư mục OMR_Data_Sync trên Google Drive...'
    });

    let syncFolderId: string;
    try {
      syncFolderId = await getOrCreateSyncFolder(true);
    } catch (driveInitErr: any) {
      console.warn('Drive sync folder/auth failed:', driveInitErr);
      throw new Error(
        driveInitErr?.message ||
          'Chưa thể kết nối Google Drive cá nhân. Vui lòng cấp quyền Google Drive và thử lại.'
      );
    }

    let syncedSessions = 0;
    let syncedRecords = 0;
    let syncedImages = 0;
    const syncedUpdatesMap = new Map<string, GradedRecord>();
    const workingRecordsById = new Map<string, GradedRecord>(records.map(r => [r.id, r]));

    const flushSyncedUpdates = () => {
      if (syncedUpdatesMap.size === 0) return;
      const snapshot = new Map(syncedUpdatesMap);
      setRecords(prev => {
        const nextMap = new Map(prev.map(r => [r.id, r]));
        snapshot.forEach((upd, id) => {
          const cur = nextMap.get(id);
          if (cur) {
            nextMap.set(id, {
              ...cur,
              ...(upd.driveFileId ? { driveFileId: upd.driveFileId } : {}),
              syncedToCloud: upd.syncedToCloud
            });
          } else {
            nextMap.set(id, { ...upd });
          }
        });
        return Array.from(nextMap.values());
      });
    };

    try {
      // 1. Compress & upload missing exam sheet images into OMR_Data_Sync / <Session> / Lớp <Class>
      if (recordsNeedingDriveImage.length > 0) {
        for (let i = 0; i < recordsNeedingDriveImage.length; i++) {
          const rec = recordsNeedingDriveImage[i];
          onProgress?.({
            phase: 'images',
            current: i + 1,
            total: recordsNeedingDriveImage.length,
            message: `Đang đồng bộ ảnh ${i + 1}/${recordsNeedingDriveImage.length}...`
          });

          const rawImg = rec.annotatedImgData || (await getProofImage(rec.id));
          if (!rawImg) continue;

          const compressed = await compressExamImage(rawImg, {
            maxWidth: 1100,
            quality: 0.65,
            maxBytes: 120 * 1024
          });
          const recSessionObj = sessionById.get(rec.sessionId || 'default_session');
          const resolvedSessionName = recSessionObj?.name || rec.sessionName || 'Đợt chấm';
          const resolvedClassName = rec.className || 'Chưa phân lớp';
          const targetFolderId = await getOrCreateSessionClassSyncFolder(
            syncFolderId,
            resolvedSessionName,
            resolvedClassName,
            true
          );
          const nextDriveFileId = await uploadExamImageToSyncDrive(rec, compressed.blob, targetFolderId, {
            sessionName: resolvedSessionName,
            className: resolvedClassName
          });
          syncedImages++;

          const updatedRec: GradedRecord = {
            ...rec,
            driveFileId: nextDriveFileId,
            syncedToCloud: false // becomes true once parent session_data.json finishes writing
          };
          workingRecordsById.set(rec.id, updatedRec);
          syncedUpdatesMap.set(rec.id, updatedRec);

          if ((i + 1) % 15 === 0) {
            flushSyncedUpdates();
          }
        }
      }

      // 2. Write each changed session's full metadata + answer keys + scores into session_data.json on Drive
      const changedList = Array.from(changedSessionIds)
        .map(sid => sessionById.get(sid))
        .filter((s): s is ExamSession => Boolean(s));

      for (let i = 0; i < changedList.length; i++) {
        const sess = changedList[i];
        onProgress?.({
          phase: 'sessions',
          current: i + 1,
          total: changedList.length,
          message: `Đang lưu dữ liệu đợt "${sess.name}" lên Google Drive (${i + 1}/${changedList.length})...`
        });

        const sessRecs = Array.from(workingRecordsById.values()).filter(
          r => (r.sessionId || 'default_session') === sess.id
        );
        const { mergedRecords } = await syncSessionDataJsonToDrive(
          syncFolderId,
          sess,
          sessRecs,
          pendingDeletedRecords,
          true
        );

        mergedRecords.forEach(mr => {
          const localCur = workingRecordsById.get(mr.id);
          const finalRec: GradedRecord = {
            ...mr,
            annotatedImgData: localCur?.annotatedImgData,
            driveFileId: localCur?.driveFileId || mr.driveFileId,
            syncedToCloud: true
          };
          workingRecordsById.set(mr.id, finalRec);
          syncedUpdatesMap.set(mr.id, finalRec);
        });

        syncedRecords += mergedRecords.length;
        nextSigMap[sess.id] = getSessionBundleSyncSignature(sess, mergedRecords);
        syncedSessions++;
      }

      // 3. Sync custom templates index if needed
      if (customTemplatesChanged) {
        await syncWorkspaceIndexToDrive(syncFolderId, customTemplates, true);
        nextSigMap.__custom_templates = customTmplSig;
      }

      // 4. Trash any sessions explicitly deleted locally while offline
      if (pendingDeletedSessions.length > 0) {
        const trashedIds: string[] = [];
        for (const sid of pendingDeletedSessions) {
          if (sessionById.has(sid)) {
            trashedIds.push(sid);
            continue;
          }
          await trashSessionDataOnDrive(sid, true);
          delete nextSigMap[sid];
          trashedIds.push(sid);
        }
        removeDrivePendingDeletes(acctKey, 'sessions', trashedIds);
      }

      if (pendingDeletedRecords.size > 0) {
        removeDrivePendingDeletes(acctKey, 'records', Array.from(pendingDeletedRecords));
      }
    } catch (err) {
      if (syncedSessions > 0) {
        writeDriveSyncedSignatures(acctKey, nextSigMap);
      }
      flushSyncedUpdates();
      throw err;
    }

    writeDriveSyncedSignatures(acctKey, nextSigMap);
    flushSyncedUpdates();

    return { syncedSessions, syncedRecords, syncedImages, alreadyUpToDate: false };
  };

  // Restore 100% of signed-in teacher's sessions, custom templates, scores, and exam images from personal Google Drive (OMR_Data_Sync).
  // Falls back once (read-only) to legacy Cloud Firestore if Drive has no session_data.json yet so existing users seamlessly migrate.
  const handleRestoreFromCloud = async (
    onProgress?: (info: CloudSyncProgressInfo) => void,
    options?: { interactiveDrive?: boolean }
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
    if (!user || !canGrade) {
      handleRequireGradingAuth();
      return null;
    }

    const requestUid = user.uid;
    const acctKey = activeAccountKey;
    const interactive = Boolean(options?.interactiveDrive);

    onProgress?.({
      phase: 'restore_db',
      current: 0,
      total: 1,
      message: 'Đang kiểm tra dữ liệu trong Google Drive (OMR_Data_Sync)...'
    });

    const driveData = await fetchAllGradingDataFromDrive(interactive, info => {
      onProgress?.({
        phase: 'restore_db',
        current: info.current,
        total: info.total,
        message: info.message
      });
    });

    // Silent auto-restore with no active Drive token yet -> skip quietly without interrupting the user
    if (!driveData) {
      return null;
    }

    // Discard stale response if the user signed out or switched Gmail mid-request
    if (auth.currentUser?.uid !== requestUid) {
      return null;
    }

    let sourceSessions = driveData.sessions;
    let sourceRecords = driveData.records;
    const sourceCustomTemplates = driveData.customTemplates;
    let migratedFromLegacyFirestore = false;

    // 1-time seamless read-only rescue for teachers who previously synced to Cloud Firestore before switching to 100% Google Drive
    if (!driveData.hasDriveData) {
      try {
        onProgress?.({
          phase: 'restore_db',
          current: 0,
          total: 1,
          message: 'Chưa có dữ liệu trên Drive — đang kiểm tra dữ liệu cũ để di chuyển sang Drive...'
        });
        const legacyData = await fetchAllUserDataFromCloud();
        if (auth.currentUser?.uid !== requestUid) {
          return null;
        }
        if (legacyData.sessions.length > 0 || legacyData.records.length > 0) {
          sourceSessions = legacyData.sessions;
          sourceRecords = legacyData.records;
          migratedFromLegacyFirestore = true;
        }
      } catch (legacyErr) {
        console.warn('Legacy Firestore fallback note:', legacyErr);
      }
    }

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

    // Merge custom templates from Drive (if any) while preserving all built-in presets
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
        isArchived: Boolean(s.isArchived)
      };
    });

    let addedOrUpdatedSessions = 0;
    const existingSessionIds = new Set(sessions.map(s => s.id));
    normalizedCloudSessions.forEach(s => {
      if (!existingSessionIds.has(s.id)) addedOrUpdatedSessions++;
    });

    if (normalizedCloudSessions.length > 0) {
      setSessions(prev => {
        const byId = new Map(prev.map(s => [s.id, s]));
        normalizedCloudSessions.forEach(cs => {
          byId.set(cs.id, cs);
        });
        return Array.from(byId.values());
      });
      if (!activeSessionId && normalizedCloudSessions[0]?.id) {
        setActiveSessionId(normalizedCloudSessions[0].id);
      }

      // Only record Drive sync signatures when data actually came from Google Drive (leave legacy Firestore data ready to sync to Drive)
      if (!migratedFromLegacyFirestore) {
        const sigMap = readDriveSyncedSignatures(acctKey);
        normalizedCloudSessions.forEach(cs => {
          const csRecs = sourceRecords.filter(r => (r.sessionId || 'default_session') === cs.id);
          sigMap[cs.id] = getSessionBundleSyncSignature(cs, csRecs);
        });
        writeDriveSyncedSignatures(acctKey, sigMap);
      }
    }

    let restoredNewOrMergedCount = 0;
    const existingById = new Map(records.map(r => [r.id, r]));
    if (sourceRecords.length > 0) {
      sourceRecords.forEach(cr => {
        if (!existingById.has(cr.id)) restoredNewOrMergedCount++;
      });

      setRecords(prev => {
        const prevMap = new Map(prev.map(r => [r.id, r]));
        sourceRecords.forEach(cr => {
          const local = prevMap.get(cr.id);
          if (local) {
            // Preserve local unsynced edits and local proof image if present
            if (local.syncedToCloud === false) return;
            prevMap.set(cr.id, {
              ...cr,
              annotatedImgData: local.annotatedImgData || cr.annotatedImgData,
              driveFileId: cr.driveFileId || local.driveFileId,
              syncedToCloud: !migratedFromLegacyFirestore
            });
          } else {
            prevMap.set(cr.id, { ...cr, syncedToCloud: !migratedFromLegacyFirestore });
          }
        });
        return Array.from(prevMap.values());
      });
    }

    // Identify records with a Drive fileId whose images are not yet cached locally
    const storedImageIds = await getAllStoredProofImageIds();
    const driveMissingRecords = sourceRecords.filter(cr => {
      if (!cr.driveFileId) return false;
      const local = existingById.get(cr.id);
      if (local?.syncedToCloud === false) return false;
      if (local?.annotatedImgData || storedImageIds.has(cr.id)) return false;
      return true;
    });

    let queuedDriveImages = 0;
    let driveWarning: string | undefined;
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

  // Automatically smart-merge teacher's Google Drive sessions & records once per sign-in if Drive access token is already warm in memory
  useEffect(() => {
    if (!user?.uid) {
      autoCloudRestoredUidRef.current = null;
      return;
    }
    if (!canGrade || !isOnline) return;
    if (loadedAccountKey !== activeAccountKey || activeAccountKey === 'guest') return;
    if (autoCloudRestoredUidRef.current === user.uid) return;
    autoCloudRestoredUidRef.current = user.uid;

    handleRestoreFromCloud(undefined, { interactiveDrive: false })
      .then(res => {
        if (res && res.newlyAddedRecords > 0) {
          appToast(
            `Đã tự động tải ${res.newlyAddedRecords} bài chấm từ Google Drive về thiết bị này.`,
            'info',
            3600
          );
        }
      })
      .catch(err => {
        console.warn('Auto Drive restore note:', err);
      });
  }, [user?.uid, canGrade, isOnline, loadedAccountKey, activeAccountKey]);

  const handleSignOut = async () => {
    bgRestoreRunIdRef.current++;
    setBgRestoreProgress(null);
    clearSyncFolderCache();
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
          onLanguageChange={setLanguage}
          soundEnabled={soundEnabled}
          onSoundToggle={() => setSoundEnabled(!soundEnabled)}
          isOnline={isOnline}
          user={user}
          userProfile={userProfile}
          authStatus={authStatus}
          canGrade={canGrade}
          isCheckingAccess={isCheckingMemberAccess}
          isSignInModalOpen={isSignInModalOpen}
          signInModalMessage={signInModalMessage}
          onOpenSignInModal={handleOpenSignInModal}
          onCloseSignInModal={() => setIsSignInModalOpen(false)}
          onOpenSecurity={() => setCurrentTab('security')}
          onOpenGoogleDrive={() => handleExportToDrive()}
          onSignOut={handleSignOut}
        />

        <NavigationTabs
          currentTab={currentTab}
          onTabChange={setCurrentTab}
          gradedCount={records.length}
          membersExpiringCount={membersExpiringCount}
          language={language}
        />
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

      {/* MAIN CONTENT AREA (always viewable; grading actions gated by auth + whitelist) */}
      <main
        className={
          isScannerDesktopFit
            ? 'flex-1 max-w-[1440px] w-full mx-auto p-2.5 sm:p-4 lg:py-1.5 lg:px-4 lg:min-h-0 lg:flex lg:flex-col lg:overflow-hidden'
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
                setCurrentTab('answerKeys');
              }}
              onOpenArchiveModal={() => setIsArchiveModalOpen(true)}
              templates={templates}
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
              retakeTargetRecord={retakeTargetRecord}
              onClearRetakeTarget={() => setRetakeTargetRecord(null)}
              onHydrateRecordImage={ensureRecordImageHydrated}
            />
          )}

          {currentTab === 'history' && (
            <HistoryTab
              key={activeAccountKey}
              language={language}
              sessions={sessions}
              templates={templates}
              records={records}
              filterAcademicYear={filterAcademicYear}
              onAcademicYearFilterChange={year => {
                setFilterAcademicYear(year);
                setFilterSessionId('ALL');
                setFilterClassName('ALL');
              }}
              filterSessionId={filterSessionId}
              onFilterChange={id => {
                setFilterSessionId(id);
                setFilterClassName('ALL');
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
            />
          )}

          {currentTab === 'analytics' && (
            <AnalyticsTab
              key={activeAccountKey}
              language={language}
              records={records}
              activeSession={activeSession}
            />
          )}

          {currentTab === 'templates' && (
            <TemplatesTab
              key={activeAccountKey}
              language={language}
              templates={templates}
              activeTemplateId={activeTemplate.id}
              activeTemplateOverride={activeTemplate}
              sessions={sessions}
              activeSession={activeSession}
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
              }}
              onUpdateTemplate={updatedTmpl => {
                setTemplates(prev => prev.map(t => t.id === updatedTmpl.id ? updatedTmpl : t));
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
              templates={templates}
              fallbackAnswerKeys={answerKeys}
              activeTemplate={activeTemplate}
              onUpdateSessionAnswerKeys={handleUpdateSessionAnswerKeys}
              onOpenScannerTab={() => setCurrentTab('scanner')}
            />
          )}

          {currentTab === 'members' && (
            <MembersTab
              key={activeAccountKey}
              members={members}
              onMembersChange={setMembers}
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
              onOpenHistory={() => setCurrentTab('history')}
              onRequireAuth={handleRequireGradingAuth}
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

      {/* MODALS */}
      {isNewSessionModalOpen && (
        <NewSessionModal
          language={language}
          templates={templates}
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
        const recTemplate = recSession
          ? templates.find(t => t.id === recSession.templateId)
          : undefined;
        return (
          <StudentScorecardModal
            language={language}
            record={selectedScorecardRecord}
            template={recTemplate}
            academicYear={recSession?.academicYear}
            onSaveRecord={updated => {
              handleSaveRecord(updated, false);
              setSelectedScorecardRecord(updated);
            }}
            onClose={() => setSelectedScorecardRecord(null)}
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
          (recSession && templates.find(t => t.id === recSession.templateId)) || baseActiveTemplate;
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
            template={recTemplate}
            answerKeys={recAnswerKeys}
            currentIndex={currentIdx >= 0 ? currentIdx : 0}
            totalCount={orderedList.length}
            onPrev={hasPrev ? () => void handleOpenRegradingRecord(orderedList[currentIdx - 1]) : undefined}
            onNext={hasNext ? () => void handleOpenRegradingRecord(orderedList[currentIdx + 1]) : undefined}
            onRetakeRecord={handleStartRetakeRecord}
            onClose={() => setRegradingRecord(null)}
            onSaveRegraded={updated => {
              handleSaveRecord(updated, false);
              if (selectedScorecardRecord?.id === updated.id) {
                setSelectedScorecardRecord(updated);
              }
            }}
          />
        );
      })()}

      {/* GLOBAL IFRAME-SAFE DIALOGS & TOASTS */}
      <AppDialogHost />
    </div>
  );
}
