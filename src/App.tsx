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
  compressExamImage
} from './services/imageStore';
import {
  initAuth,
  syncSessionToCloud,
  syncSubmissionToCloud,
  fetchAllUserDataFromCloud,
  isQuotaExceededError,
  deleteSessionFromCloud,
  deleteSubmissionFromCloud,
  clearSubmissionsFromCloud,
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
  uploadExamImageToSyncDrive,
  downloadSyncedExamImageFromDrive,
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

  const [sessions, setSessions] = useState<ExamSession[]>(() => {
    try {
      const saved = localStorage.getItem('omr_sessions');
      if (saved !== null) {
        const parsed: ExamSession[] = JSON.parse(saved);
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
      return DEFAULT_SESSIONS;
    } catch {
      return DEFAULT_SESSIONS;
    }
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    const firstActive = sessions.find(s => !s.isArchived);
    return firstActive?.id || sessions[0]?.id || '';
  });

  const [templates, setTemplates] = useState<ExamTemplate[]>(() => {
    const presetIds = new Set(DEFAULT_TEMPLATES.map(d => d.id));
    try {
      const ver = localStorage.getItem('omr_templates_version');
      const saved = localStorage.getItem('omr_templates');
      if (ver !== TEMPLATES_STORAGE_VERSION) {
        localStorage.setItem('omr_templates_version', TEMPLATES_STORAGE_VERSION);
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
  });

  const [answerKeys, setAnswerKeys] = useState<Record<string, AnswerKeyData>>(() => {
    try {
      const saved = localStorage.getItem('omr_answer_keys');
      if (!saved) return DEFAULT_ANSWER_KEYS;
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
      return DEFAULT_ANSWER_KEYS;
    }
  });

  const [records, setRecords] = useState<GradedRecord[]>(() => {
    try {
      const saved = localStorage.getItem('omr_records');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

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

  // Save changes to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('omr_sessions', JSON.stringify(sessions));
    } catch (e) { console.warn(e); }
  }, [sessions]);

  useEffect(() => {
    try {
      localStorage.setItem('omr_templates', JSON.stringify(templates));
    } catch (e) { console.warn(e); }
  }, [templates]);

  useEffect(() => {
    try {
      localStorage.setItem('omr_answer_keys', JSON.stringify(answerKeys));
    } catch (e) { console.warn(e); }
  }, [answerKeys]);

  // Index locally stored proof images on mount
  useEffect(() => {
    getAllStoredProofImageIds()
      .then(ids => setLocalImageIds(ids))
      .catch(() => {});
  }, []);

  // Save changes to localStorage & persist sheet images asynchronously to IndexedDB
  useEffect(() => {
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
      localStorage.setItem('omr_records', JSON.stringify(lightweight));
    } catch (e) {
      console.warn('LocalStorage save error:', e);
    }
  }, [records]);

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

  // Record actions (upsert by id so editing an auto-saved sheet updates in place)
  const handleSaveRecord = async (record: GradedRecord, syncFilterScope: boolean = true) => {
    setRecords(prev => {
      const existingIdx = prev.findIndex(r => r.id === record.id);
      if (existingIdx !== -1) {
        const next = [...prev];
        next[existingIdx] = record;
        return next;
      }
      return [...prev, record];
    });

    if (syncFilterScope) {
      if (record.sessionId) setFilterSessionId(record.sessionId);
      if (record.className) setFilterClassName(record.className);
    }

    // If online & authorized user is signed in, ensure parent session exists on Cloud first, then sync submission
    if (user && canGrade && isOnline) {
      try {
        const targetSessId = record.sessionId || 'default_session';
        const parentSession =
          sessions.find(s => s.id === targetSessId) || {
            id: targetSessId,
            name: record.sessionName || 'Đợt chấm',
            className: record.className || '',
            classes: record.className ? [record.className] : [],
            subject: activeSession?.subject || '',
            templateId: activeTemplate.id,
            defaultCode: record.examCode || '101',
            createdAt: new Date().toLocaleDateString('vi-VN'),
            academicYear: activeSession?.academicYear || '2026 - 2027',
            semester: activeSession?.semester || 'HK1',
            isArchived: false
          };
        const sigMap = readSyncedSessionSignatures(user.uid);
        const parentSig = getSessionSyncSignature(parentSession);
        if (sigMap[parentSession.id] !== parentSig) {
          await syncSessionToCloud(parentSession);
          sigMap[parentSession.id] = parentSig;
          writeSyncedSessionSignatures(user.uid, sigMap);
        }
        await syncSubmissionToCloud(record);
        setRecords(prev =>
          prev.map(r => (r.id === record.id ? { ...r, syncedToCloud: true } : r))
        );
      } catch (e) {
        console.warn('Sync record error:', e);
      }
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

  const handleDeleteRecord = async (id: string) => {
    const target = records.find(r => r.id === id);
    const confirmed = await appConfirm({
      title: 'Xóa bài thi khỏi sổ điểm?',
      message: 'Bài thi và điểm của học sinh này sẽ bị xóa khỏi Sổ Điểm.',
      confirmLabel: 'Xóa bài thi',
      cancelLabel: 'Hủy',
      tone: 'danger'
    });
    if (confirmed) {
      deleteProofImage(id);
      setLocalImageIds(prev => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setRecords(prev => prev.filter(r => r.id !== id));
      if (user && canGrade && isOnline && target) {
        deleteSubmissionFromCloud(target.sessionId, id).catch(console.warn);
      }
      appToast('Đã xóa bài thi khỏi sổ điểm.', 'info');
    }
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
    if (user && canGrade && isOnline && prevRecords.length > 0) {
      clearSubmissionsFromCloud(prevRecords).catch(console.warn);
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

    if (snapshotUpdate && user && canGrade && isOnline) {
      syncSessionToCloud(snapshotUpdate.next).catch(console.warn);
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

    if (snapshotUpdate && user && canGrade && isOnline) {
      syncSessionToCloud(snapshotUpdate.next).catch(console.warn);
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

    if (snapshotUpdate && user && canGrade && isOnline) {
      syncSessionToCloud(snapshotUpdate.next).catch(console.warn);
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

    if (user && canGrade && isOnline) {
      syncSessionToCloud(newSess).catch(console.warn);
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

    if (snapshot?.next && user && canGrade && isOnline) {
      syncSessionToCloud(snapshot.next).catch(console.warn);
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

    let updatedTarget: ExamSession | null = null;
    setSessions(prev =>
      prev.map(s => {
        if (s.id !== sessionId) return s;
        const merged = mergeClassLists(s.classes, parseClassListInput(s.className || ''), cleanToAdd);
        updatedTarget = {
          ...s,
          classes: merged,
          className: merged.length === 1 ? merged[0] : ''
        };
        return updatedTarget;
      })
    );

    if (updatedTarget && user && canGrade && isOnline) {
      syncSessionToCloud(updatedTarget).catch(console.warn);
    }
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

    const updatedTarget = updatedSessions.find(s => s.id === sessionId);
    if (updatedTarget && user && canGrade && isOnline) {
      syncSessionToCloud(updatedTarget).catch(console.warn);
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

    if (user && canGrade && isOnline) {
      deleteSessionFromCloud(sessionId).catch(console.warn);
    }
  };

  // Delete all grading sessions and their records, leaving Session & Academic Year lists empty
  const handleDeleteAllSessions = async (): Promise<boolean> => {
    const ok = await verify2FaIfEnabled('Xóa toàn bộ các đợt chấm và bài thi');
    if (!ok) return false;
    const oldSessionIds = sessions.map(s => s.id);
    setSessions([]);
    setRecords([]);
    setActiveSessionId('');
    setFilterAcademicYear('ALL');
    setFilterSessionId('ALL');
    setFilterClassName('ALL');

    if (user && canGrade && isOnline && oldSessionIds.length > 0) {
      Promise.allSettled(oldSessionIds.map(id => deleteSessionFromCloud(id))).catch(console.warn);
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

  const getSessionSyncSignature = (s: ExamSession): string => {
    try {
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
        scoringByTemplate: s.scoringByTemplate
      });
    } catch {
      return `${s.id}:${s.name}:${s.templateId}`;
    }
  };

  const readSyncedSessionSignatures = (uid: string): Record<string, string> => {
    try {
      const raw = localStorage.getItem(`omr_synced_sessions_${uid}`);
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  };

  const writeSyncedSessionSignatures = (uid: string, map: Record<string, string>) => {
    try {
      localStorage.setItem(`omr_synced_sessions_${uid}`, JSON.stringify(map));
    } catch {
      // ignore quota
    }
  };

  // Accurate pending sync count (scores unsynced OR local image not yet uploaded to Drive OMR_Data_Sync)
  const pendingSyncCount = records.filter(
    r => r.syncedToCloud !== true || (!r.driveFileId && (Boolean(r.annotatedImgData) || localImageIds.has(r.id)))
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

    void (async () => {
      const CONCURRENCY = 2;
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

  // Optimized incremental sync: push changed sessions, compress & upload unsynced images to Google Drive (OMR_Data_Sync), then sync scores + driveFileId to Firestore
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

    const prevSigMap = readSyncedSessionSignatures(user.uid);
    const nextSigMap: Record<string, string> = { ...prevSigMap };
    const storedImageIds = await getAllStoredProofImageIds();

    const pendingRecords = records.filter(
      r => r.syncedToCloud !== true || (!r.driveFileId && (Boolean(r.annotatedImgData) || storedImageIds.has(r.id)))
    );
    const pendingSessionMap = new Map<string, ExamSession>();
    sessions.forEach(s => {
      if (prevSigMap[s.id] !== getSessionSyncSignature(s)) {
        pendingSessionMap.set(s.id, s);
      }
    });
    // Ensure every pending record has its parent session created on Cloud (required by Master Gate rule)
    pendingRecords.forEach(rec => {
      const sid = rec.sessionId || 'default_session';
      if (!prevSigMap[sid] && !pendingSessionMap.has(sid)) {
        const existingSess = sessions.find(s => s.id === sid);
        pendingSessionMap.set(
          sid,
          existingSess || {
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
          }
        );
      }
    });
    const pendingSessions = Array.from(pendingSessionMap.values());

    if (pendingSessions.length === 0 && pendingRecords.length === 0) {
      return { syncedSessions: 0, syncedRecords: 0, syncedImages: 0, alreadyUpToDate: true };
    }

    let syncedSessions = 0;
    let syncedRecords = 0;
    let syncedImages = 0;
    let driveWarning: string | undefined;
    const syncedUpdatesMap = new Map<string, GradedRecord>();

    const flushSyncedUpdates = () => {
      if (syncedUpdatesMap.size === 0) return;
      const snapshot = new Map(syncedUpdatesMap);
      setRecords(prev =>
        prev.map(r => {
          const upd = snapshot.get(r.id);
          return upd
            ? {
                ...r,
                ...(upd.driveFileId ? { driveFileId: upd.driveFileId } : {}),
                syncedToCloud: true
              }
            : r;
        })
      );
    };

    try {
      for (let i = 0; i < pendingSessions.length; i++) {
        const s = pendingSessions[i];
        onProgress?.({
          phase: 'sessions',
          current: i + 1,
          total: pendingSessions.length,
          message: `Đang đồng bộ đợt chấm (${i + 1}/${pendingSessions.length})...`
        });
        await syncSessionToCloud(s);
        nextSigMap[s.id] = getSessionSyncSignature(s);
        syncedSessions++;
      }

      const recordsNeedingDriveImage = pendingRecords.filter(
        r => !r.driveFileId && (Boolean(r.annotatedImgData) || storedImageIds.has(r.id))
      );
      const recordsMetadataOnly = pendingRecords.filter(
        r => r.driveFileId || (!r.annotatedImgData && !storedImageIds.has(r.id))
      );

      if (recordsNeedingDriveImage.length > 0) {
        let syncFolderId: string | null = null;
        try {
          onProgress?.({
            phase: 'images',
            current: 0,
            total: recordsNeedingDriveImage.length,
            message: `Đang chuẩn bị thư mục OMR_Data_Sync trên Google Drive...`
          });
          syncFolderId = await getOrCreateSyncFolder(true);
        } catch (driveInitErr: any) {
          console.warn('Drive sync folder/auth skipped:', driveInitErr);
          driveWarning =
            driveInitErr?.message ||
            'Chưa thể kết nối Google Drive để tải ảnh bài thi. Điểm số vẫn sẽ được đồng bộ lên Cloud Firestore.';
          // Fall back to syncing all unsynced scores/records to Firestore without blocking
          recordsNeedingDriveImage.forEach(r => {
            if (r.syncedToCloud !== true) {
              recordsMetadataOnly.push(r);
            }
          });
        }

        if (syncFolderId) {
          for (let i = 0; i < recordsNeedingDriveImage.length; i++) {
            const rec = recordsNeedingDriveImage[i];
            onProgress?.({
              phase: 'images',
              current: i + 1,
              total: recordsNeedingDriveImage.length,
              message: `Đang đồng bộ ảnh ${i + 1}/${recordsNeedingDriveImage.length}...`
            });

            const rawImg = rec.annotatedImgData || (await getProofImage(rec.id));
            let nextDriveFileId = rec.driveFileId;
            if (rawImg) {
              try {
                const compressed = await compressExamImage(rawImg, {
                  maxWidth: 1100,
                  quality: 0.65,
                  maxBytes: 120 * 1024
                });
                nextDriveFileId = await uploadExamImageToSyncDrive(rec, compressed.blob, syncFolderId);
                syncedImages++;
              } catch (driveUploadErr: any) {
                console.warn('Drive image upload interrupted:', driveUploadErr);
                if (
                  driveUploadErr instanceof DriveSyncAuthError ||
                  driveUploadErr instanceof DriveAuthError
                ) {
                  driveWarning = driveUploadErr.message;
                  // Sync remaining unsynced records' metadata/scores to Firestore so nothing is lost
                  for (let j = i; j < recordsNeedingDriveImage.length; j++) {
                    if (recordsNeedingDriveImage[j].syncedToCloud !== true) {
                      recordsMetadataOnly.push(recordsNeedingDriveImage[j]);
                    }
                  }
                  break;
                }
                throw driveUploadErr;
              }
            }

            const updatedRec: GradedRecord = {
              ...rec,
              ...(nextDriveFileId ? { driveFileId: nextDriveFileId } : {}),
              syncedToCloud: true
            };
            await syncSubmissionToCloud(updatedRec);
            syncedUpdatesMap.set(rec.id, updatedRec);
            syncedRecords++;

            if ((i + 1) % 15 === 0) {
              flushSyncedUpdates();
            }
          }
        }
      }

      for (let i = 0; i < recordsMetadataOnly.length; i++) {
        const rec = recordsMetadataOnly[i];
        onProgress?.({
          phase: 'records',
          current: i + 1,
          total: recordsMetadataOnly.length,
          message: `Đang đồng bộ điểm bài thi (${i + 1}/${recordsMetadataOnly.length})...`
        });
        await syncSubmissionToCloud(rec);
        syncedUpdatesMap.set(rec.id, { ...rec, syncedToCloud: true });
        syncedRecords++;
      }
    } catch (err) {
      if (syncedSessions > 0) {
        writeSyncedSessionSignatures(user.uid, nextSigMap);
      }
      flushSyncedUpdates();
      if (isQuotaExceededError(err)) {
        throw new Error(
          'Hạn mức miễn phí trong ngày của Cloud Firestore đã đạt giới hạn (sẽ tự đặt lại vào ngày mai). Dữ liệu vẫn được lưu an toàn trên máy — thầy/cô có thể dùng Xuất .JSON / Tải .ZIP.'
        );
      }
      throw err;
    }

    writeSyncedSessionSignatures(user.uid, nextSigMap);
    flushSyncedUpdates();

    return { syncedSessions, syncedRecords, syncedImages, alreadyUpToDate: false, driveWarning };
  };

  // Restore signed-in teacher's own sessions & graded records from Cloud Firestore, then queue missing Drive images in background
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
  } | null> => {
    if (!user || !canGrade) {
      handleRequireGradingAuth();
      return null;
    }

    onProgress?.({
      phase: 'restore_db',
      current: 0,
      total: 1,
      message: 'Đang tải đợt chấm & bảng điểm từ Cloud Firestore...'
    });
    let cloudData: { sessions: ExamSession[]; records: GradedRecord[] };
    try {
      cloudData = await fetchAllUserDataFromCloud();
    } catch (err) {
      if (isQuotaExceededError(err)) {
        throw new Error(
          'Hạn mức đọc miễn phí trong ngày của Cloud Firestore đã đạt giới hạn (sẽ tự đặt lại vào ngày mai).'
        );
      }
      throw err;
    }

    const { sessions: cloudSessions, records: cloudRecords } = cloudData;
    if (cloudSessions.length === 0 && cloudRecords.length === 0) {
      return {
        restoredSessions: 0,
        restoredRecords: 0,
        newlyAddedRecords: 0,
        totalCloudSessions: 0,
        totalCloudRecords: 0,
        queuedDriveImages: 0
      };
    }

    const normalizedCloudSessions: ExamSession[] = cloudSessions.map(s => {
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
      const sigMap = readSyncedSessionSignatures(user.uid);
      normalizedCloudSessions.forEach(cs => {
        sigMap[cs.id] = getSessionSyncSignature(cs);
      });
      writeSyncedSessionSignatures(user.uid, sigMap);
    }

    let restoredNewOrMergedCount = 0;
    const existingById = new Map(records.map(r => [r.id, r]));
    if (cloudRecords.length > 0) {
      cloudRecords.forEach(cr => {
        if (!existingById.has(cr.id)) restoredNewOrMergedCount++;
      });

      setRecords(prev => {
        const prevMap = new Map(prev.map(r => [r.id, r]));
        cloudRecords.forEach(cr => {
          const local = prevMap.get(cr.id);
          if (local) {
            // Preserve local unsynced edits and local proof image if present
            if (local.syncedToCloud === false) return;
            prevMap.set(cr.id, {
              ...cr,
              annotatedImgData: local.annotatedImgData || cr.annotatedImgData,
              driveFileId: cr.driveFileId || local.driveFileId,
              syncedToCloud: true
            });
          } else {
            prevMap.set(cr.id, { ...cr, syncedToCloud: true });
          }
        });
        return Array.from(prevMap.values());
      });
    }

    // Identify records with a Drive fileId whose images are not yet cached locally
    const storedImageIds = await getAllStoredProofImageIds();
    const driveMissingRecords = cloudRecords.filter(cr => {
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
        driveToken = await reauthorizePrimaryDriveToken(Boolean(options?.interactiveDrive));
      } catch (err: any) {
        console.warn('Drive reauthorization skipped/cancelled during restore:', err);
        if (options?.interactiveDrive) {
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
      restoredRecords: restoredNewOrMergedCount || cloudRecords.length,
      newlyAddedRecords: restoredNewOrMergedCount,
      totalCloudSessions: normalizedCloudSessions.length,
      totalCloudRecords: cloudRecords.length,
      queuedDriveImages,
      driveWarning
    };
  };

  // Automatically smart-merge teacher's Cloud Firestore sessions & records once per sign-in (enables seamless Phone -> PC viewing)
  useEffect(() => {
    if (!user?.uid) {
      autoCloudRestoredUidRef.current = null;
      return;
    }
    if (!canGrade || !isOnline) return;
    if (autoCloudRestoredUidRef.current === user.uid) return;
    autoCloudRestoredUidRef.current = user.uid;

    handleRestoreFromCloud(undefined, { interactiveDrive: false })
      .then(res => {
        if (res && res.newlyAddedRecords > 0) {
          appToast(
            `Đã tự động tải ${res.newlyAddedRecords} bài chấm từ Cloud Firestore về thiết bị này.`,
            'info',
            3600
          );
        }
      })
      .catch(err => {
        console.warn('Auto cloud restore note:', err);
      });
  }, [user?.uid, canGrade, isOnline]);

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
        <div className="shrink-0 bg-indigo-50 text-indigo-950 px-3.5 py-1.5 sm:px-6 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-3.5 h-3.5 shrink-0 text-indigo-600" />
            <span className="font-medium leading-snug">
              Bạn đang xem giao diện ứng dụng. Vui lòng <strong>đăng nhập</strong> để thực hiện chấm bài hoặc liên hệ{' '}
              <a
                href={`mailto:${SUPPORT_CONTACT_EMAIL}`}
                className="font-bold text-indigo-700 underline hover:text-indigo-900"
              >
                {SUPPORT_CONTACT_EMAIL}
              </a>
              .
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleRequireGradingAuth()}
            className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold shadow-xs transition shrink-0"
          >
            Đăng nhập ngay
          </button>
        </div>
      )}

      {/* SIGNED IN BUT UNAUTHORIZED / EXPIRED / LOCKED BANNER */}
      {isSignedInButBlocked && (
        <div className="shrink-0 bg-rose-50 text-rose-950 px-3.5 py-2 sm:px-6 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span className="font-semibold leading-snug">
              {authStatus.message ||
                `Tài khoản (${activeEmail}) chưa được cấp quyền chấm bài. Vui lòng liên hệ ${SUPPORT_CONTACT_EMAIL}.`}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={`mailto:${SUPPORT_CONTACT_EMAIL}?subject=${encodeURIComponent(
                `[OMR] Yêu cầu cấp quyền / gia hạn tài khoản: ${activeEmail}`
              )}`}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-bold transition"
            >
              <Mail className="w-3 h-3" />
              <span>Liên hệ {SUPPORT_CONTACT_EMAIL}</span>
            </a>
            <button
              type="button"
              onClick={() => handleOpenSignInModal(authStatus.message || null)}
              className="px-2.5 py-1 bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 rounded-lg text-[11px] font-bold transition"
            >
              Đổi tài khoản
            </button>
          </div>
        </div>
      )}

      {/* EXPIRING SOON BANNER */}
      {canGrade && authStatus.isExpiringSoon && !dismissExpiryBanner && (
        <div className="shrink-0 bg-amber-500 text-slate-950 px-3.5 py-1.5 sm:px-6 shadow-sm border-b border-amber-600 flex items-center justify-between gap-3 text-xs font-semibold">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-slate-950 animate-bounce" />
            <span className="truncate">
              {authStatus.message ||
                `Tài khoản của Thầy/Cô sẽ hết hạn sau ${authStatus.daysRemaining} ngày (ngày ${authStatus.member?.endDate}). Vui lòng liên hệ ${SUPPORT_CONTACT_EMAIL} để được gia hạn.`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`mailto:${SUPPORT_CONTACT_EMAIL}?subject=${encodeURIComponent(
                `[OMR] Yêu cầu gia hạn tài khoản OMR: ${activeEmail}`
              )}`}
              className="px-2.5 py-1 bg-slate-950 hover:bg-slate-900 text-amber-300 rounded-lg text-[11px] font-bold shadow-sm transition"
            >
              Gia Hạn Ngay
            </a>
            <button
              onClick={() => setDismissExpiryBanner(true)}
              className="p-1 hover:bg-amber-600/50 rounded-lg text-slate-950 transition"
              title="Đóng thông báo"
            >
              <X className="w-3.5 h-3.5" />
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
              language={language}
              records={records}
              activeSession={activeSession}
            />
          )}

          {currentTab === 'templates' && (
            <TemplatesTab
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
              members={members}
              onMembersChange={setMembers}
              currentUserProfile={userProfile}
              language={language}
            />
          )}

          {currentTab === 'security' && (
            <SecurityTab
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

              <div className="flex items-center gap-1.5 flex-shrink-0">
                {orderedList.length > 1 && (
                  <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-2xs">
                    <button
                      type="button"
                      disabled={!hasPrev}
                      onClick={() => hasPrev && void handleOpenProofModal(orderedList[currentIdx - 1])}
                      className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent rounded-lg inline-flex items-center gap-1 transition"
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
                      className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent rounded-lg inline-flex items-center gap-1 transition"
                      title="Bài kế tiếp (phím →)"
                    >
                      <span className="hidden sm:inline">Bài tiếp</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <button
                  onClick={() => setProofModalRecord(null)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg"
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

            <div className="p-4 bg-slate-900 flex items-center justify-center overflow-hidden min-h-[200px] relative">
              {proofModalRecord.annotatedImgData ? (
                <img
                  src={proofModalRecord.annotatedImgData}
                  alt="Minh chứng bài thi"
                  className="max-w-full h-auto max-h-[60vh] object-contain rounded"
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

            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    const rec = proofModalRecord;
                    setProofModalRecord(null);
                    void handleOpenRegradingRecord(rec);
                  }}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-xl shadow-sm transition"
                >
                  Phúc Khảo / Chấm Lại Bài Này
                </button>
                <button
                  type="button"
                  onClick={() => handleStartRetakeRecord(proofModalRecord)}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm inline-flex items-center gap-1.5 transition"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Chụp lại bài này</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setProofModalRecord(null)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl"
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
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition"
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
