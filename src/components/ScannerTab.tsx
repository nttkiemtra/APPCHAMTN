import React, { useRef, useState, useEffect, useMemo } from 'react';
import {
  Camera,
  Upload,
  RefreshCw,
  RotateCw,
  FlipHorizontal,
  ChevronLeft,
  ChevronRight,
  Save,
  CheckCircle,
  AlertTriangle,
  FileText,
  Package,
  Layers,
  Sparkles,
  Eye,
  SwitchCamera,
  XCircle,
  HelpCircle,
  Calendar,
  Plus,
  FileSpreadsheet,
  FolderArchive,
  SlidersHorizontal,
  ChevronDown,
  Download,
  Pencil,
  Check,
  Lock,
  Play,
  Pause,
  Volume2,
  Cloud,
  RotateCcw,
  Trash2,
  Image as ImageIcon,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { extractPagesFromPdf, isPdfFile } from '../services/pdfService';
import { GoogleDrivePickerModal } from './GoogleDrivePickerModal';
import { DesktopWebcamCaptureModal } from './DesktopWebcamCaptureModal';
import {
  AnswerKeyData,
  CameraSensitivityConfig,
  ExamSession,
  ExamTemplate,
  GradedRecord,
  Language,
  OMRGradingResult
} from '../types';
import {
  ANNOTATED_CANVAS_H,
  autoCorrectOrientation,
  buildDigitBubbles,
  computeSheetBlockOffsets,
  detectExamCodeFromSheet,
  detectStudentIdFromSheet,
  drawExamCodeAndSbdOverlay,
  extractCanonicalSheetRobust,
  find4CornerMarkers,
  flipCanvasHorizontal,
  gradeCanonicalCanvas,
  ZERO_GRID_OFFSET,
  playAudioFeedback,
  rotateCanvas180,
  warpToCanonicalCanvas,
  getSavedCameraSensitivity,
  formatP3ItemLabel,
  saveCameraSensitivity,
  isSamePhysicalSheet,
  rebuildSheetFingerprint,
  parseClassListInput,
  mergeClassLists,
  isSessionTemplateConfigured,
  computeQuadContentSignature,
  compareQuadSignatures,
  Point
} from '../services/omr';
import { appAlert, appConfirm, appToast } from '../services/dialogService';
import { saveCleanSheetImage } from '../services/imageStore';
import {
  RosterEntry,
  isGenericStudentName,
  matchStudentFromRoster
} from '../services/rosterService';
import {
  getP2DisplayQuestionNumber,
  getP4DisplayInfo
} from '../services/questionNumbering';

interface ScannerTabProps {
  language: Language;
  soundEnabled: boolean;
  sessions: ExamSession[];
  activeSessionId: string;
  onSessionChange: (id: string) => void;
  onSessionTemplateChange?: (sessionId: string, templateId: string) => void;
  onUpdateSessionMeta?: (
    sessionId: string,
    updates: Partial<Pick<ExamSession, 'name' | 'academicYear' | 'semester' | 'subject' | 'templateId'>>
  ) => void;
  onClassScopeChange?: (sessionId: string, className: string) => void;
  onAddClassToSession?: (sessionId: string, classesToAdd: string[]) => void;
  onUpdateTemplate?: (updatedTemplate: ExamTemplate) => void;
  onOpenNewSessionModal: () => void;
  onOpenAnswerKeys?: (sessionId?: string) => void;
  onOpenArchiveModal?: () => void;
  templates: ExamTemplate[];
  activeTemplate: ExamTemplate;
  answerKeys: Record<string, AnswerKeyData>;
  records?: GradedRecord[];
  onSaveRecord: (record: GradedRecord) => void;
  onDeleteRecord?: (id: string, skipConfirm?: boolean) => Promise<boolean> | boolean | void;
  onViewScorecard: (record: GradedRecord) => void;
  onDownloadZip: () => void;
  onExportClassZip?: (sessionId: string, className: string) => void;
  onExportClassCsv?: (sessionId: string, className: string) => void;
  canGrade?: boolean;
  onRequireAuth?: () => void;
  sessionLockedOut?: boolean;
  sessionLockedByLabel?: string;
  onReclaimSession?: () => void;
  onFlushSync?: (reason: string) => void;
  retakeTargetRecord?: GradedRecord | null;
  onClearRetakeTarget?: () => void;
  onHydrateRecordImage?: (rec: GradedRecord, interactive?: boolean) => Promise<string | null>;
  sessionRoster?: RosterEntry[];
}

export const ScannerTab: React.FC<ScannerTabProps> = ({
  language,
  soundEnabled,
  sessions,
  activeSessionId,
  onSessionChange,
  onSessionTemplateChange,
  onUpdateSessionMeta,
  onClassScopeChange,
  onAddClassToSession,
  onUpdateTemplate,
  onOpenNewSessionModal,
  onOpenAnswerKeys,
  onOpenArchiveModal,
  templates,
  activeTemplate,
  answerKeys,
  records,
  onSaveRecord,
  onDeleteRecord,
  onViewScorecard,
  onDownloadZip,
  onExportClassZip,
  onExportClassCsv,
  canGrade = true,
  onRequireAuth,
  sessionLockedOut = false,
  sessionLockedByLabel,
  onReclaimSession,
  onFlushSync,
  retakeTargetRecord,
  onClearRetakeTarget,
  onHydrateRecordImage,
  sessionRoster
}) => {
  const isVi = language === 'vi';
  const activeSession = sessions.find(s => s.id === activeSessionId) || sessions[0];
  const [yearFilter, setYearFilter] = useState<string>('ALL');

  const sessionClasses = useMemo(() => {
    if (!activeSession) return [];
    const configured = [
      ...(Array.isArray(activeSession.classes) ? activeSession.classes : []),
      ...parseClassListInput(activeSession.className || '')
    ];
    const recorded = (records || [])
      .filter(r => r.sessionId === activeSession.id)
      .map(r => r.className)
      .filter(Boolean);
    return mergeClassLists(configured, recorded);
  }, [activeSession, records]);

  const resolveInitialClassForSession = (sess?: ExamSession): string => {
    if (!sess) return '';
    const list = mergeClassLists(
      Array.isArray(sess.classes) ? sess.classes : [],
      parseClassListInput(sess.className || ''),
      (records || []).filter(r => r.sessionId === sess.id).map(r => r.className)
    );
    if (list.length !== 1) return '';
    const onlyCls = list[0];
    const hasPriorRecords = (records || []).some(
      r => r.sessionId === sess.id && r.className.trim().toLowerCase() === onlyCls.toLowerCase()
    );
    return hasPriorRecords ? '' : onlyCls;
  };

  // Canvas and Camera references
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appendFileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraNativeInputRef = useRef<HTMLInputElement | null>(null);

  // Component states
  const [currentResult, setCurrentResult] = useState<OMRGradingResult | null>(null);
  const [showingAnnotated, setShowingAnnotated] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingMsg, setProcessingMsg] = useState('');

  // Editable Student details
  const [studentNameInput, setStudentNameInput] = useState('');
  const [studentIdInput, setStudentIdInput] = useState('');
  const [classNameInput, setClassNameInput] = useState(() =>
    resolveInitialClassForSession(activeSession)
  );
  const [isAddingClass, setIsAddingClass] = useState(() =>
    Boolean(activeSession && resolveInitialClassForSession(activeSession) === '' && (activeSession.classes || []).length === 0)
  );
  const [newClassDraft, setNewClassDraft] = useState('');
  const [finishedClassBanner, setFinishedClassBanner] = useState<{
    sessionId: string;
    sessionName: string;
    className: string;
    count: number;
  } | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showSensitivityPanel, setShowSensitivityPanel] = useState(false);
  const [localSensitivity, setLocalSensitivity] = useState<CameraSensitivityConfig>(() =>
    activeTemplate?.cameraSensitivity || getSavedCameraSensitivity()
  );
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [showSessionReviewPopover, setShowSessionReviewPopover] = useState(false);
  const sessionReviewPopoverRef = useRef<HTMLDivElement | null>(null);
  const [selectedExamCode, setSelectedExamCode] = useState(activeSession ? activeSession.defaultCode : '101');
  const [isEditingSessionMeta, setIsEditingSessionMeta] = useState(false);
  const [editSessionName, setEditSessionName] = useState('');
  const [editSessionYear, setEditSessionYear] = useState('');
  const [editSessionSemester, setEditSessionSemester] = useState('HK1');
  const [editSessionSubject, setEditSessionSubject] = useState('');
  const [editSessionTemplateId, setEditSessionTemplateId] = useState('');

  useEffect(() => {
    setIsEditingSessionMeta(false);
  }, [activeSession?.id]);

  useEffect(() => {
    setLocalSensitivity(activeTemplate?.cameraSensitivity || getSavedCameraSensitivity());
  }, [activeTemplate?.id, activeTemplate?.cameraSensitivity?.sensitivity, activeTemplate?.cameraSensitivity?.presetName]);

  useEffect(() => {
    if (!showExportMenu) return;
    const handleOutside = (ev: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(ev.target as Node)) {
        setShowExportMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showExportMenu]);

  useEffect(() => {
    if (!showSessionReviewPopover) return;
    const handleOutside = (ev: MouseEvent) => {
      if (
        sessionReviewPopoverRef.current &&
        !sessionReviewPopoverRef.current.contains(ev.target as Node)
      ) {
        setShowSessionReviewPopover(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showSessionReviewPopover]);

  const applyQuickSensitivityPreset = (preset: 'balanced' | 'faint_pencil' | 'high_contrast' | 'low_light') => {
    const map: Record<'balanced' | 'faint_pencil' | 'high_contrast' | 'low_light', CameraSensitivityConfig> = {
      balanced: {
        sensitivity: 50,
        bubbleThreshold: 125,
        contrastDelta: 15,
        cornerThreshold: 110,
        presetName: 'balanced',
        updatedAt: new Date().toISOString()
      },
      faint_pencil: {
        sensitivity: 75,
        bubbleThreshold: 142,
        contrastDelta: 10,
        cornerThreshold: 125,
        presetName: 'faint_pencil',
        updatedAt: new Date().toISOString()
      },
      high_contrast: {
        sensitivity: 25,
        bubbleThreshold: 108,
        contrastDelta: 20,
        cornerThreshold: 98,
        presetName: 'high_contrast',
        updatedAt: new Date().toISOString()
      },
      low_light: {
        sensitivity: 85,
        bubbleThreshold: 148,
        contrastDelta: 10,
        cornerThreshold: 135,
        presetName: 'low_light',
        updatedAt: new Date().toISOString()
      }
    };
    const nextCfg = map[preset];
    setLocalSensitivity(nextCfg);
    saveCameraSensitivity(nextCfg);
    if (activeTemplate && onUpdateTemplate) {
      onUpdateTemplate({
        ...activeTemplate,
        cameraSensitivity: nextCfg
      });
    }
    const labels = {
      balanced: 'Cân bằng (50%)',
      faint_pencil: 'Bút chì mờ (75%)',
      high_contrast: 'Chống lem (25%)',
      low_light: 'Ánh sáng yếu (85%)'
    };
    appToast(
      isVi ? `Đã đặt độ nhạy OMR: ${labels[preset]}` : `OMR sensitivity: ${preset}`,
      'info',
      2500
    );
  };

  // Camera state
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraScanPhase, setCameraScanPhase] = useState<'scanning' | 'paused_result'>('scanning');
  const [cameraViewMode, setCameraViewMode] = useState<'camera' | 'result'>('camera');
  const [videoAspectRatio, setVideoAspectRatio] = useState<number>(4 / 3);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [cameraStatus, setCameraStatus] = useState<string>('Đang quét 4 mốc...');
  // Keep Step 1 & 2 expanded by default so returning from other tabs never unexpectedly collapses it.
  // Only persist explicit user toggle via "Thu gọn" / "Đổi đợt/lớp".
  const SETUP_COLLAPSE_STORAGE_KEY = 'omr_scanner_setup_collapsed';
  const [isSetupCollapsed, setIsSetupCollapsed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SETUP_COLLAPSE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const setSetupCollapsedByUser = (next: boolean) => {
    setIsSetupCollapsed(next);
    try {
      sessionStorage.setItem(SETUP_COLLAPSE_STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  };
  // Allow temporarily expanding Step 1 & 2 while actively grading/reviewing a sheet
  const [forceExpandSetupWhileGrading, setForceExpandSetupWhileGrading] = useState(false);
  // Fullscreen expand mode for exam sheet image preview (matches Proof modal size)
  const [isImageExpanded, setIsImageExpanded] = useState(false);

  useEffect(() => {
    if (!isImageExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsImageExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isImageExpanded]);

  useEffect(() => {
    if (!currentResult && !isCameraActive) {
      setForceExpandSetupWhileGrading(false);
      setIsImageExpanded(false);
    }
  }, [currentResult, isCameraActive]);

  // SBD (Student ID) recognition toggle — defaults to OFF for regular classroom quizzes
  const SBD_RECOGNITION_STORAGE_KEY = 'omr_sbd_recognition_enabled';
  const [sbdRecognitionEnabled, setSbdRecognitionEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SBD_RECOGNITION_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const sbdRecognitionEnabledRef = useRef<boolean>(sbdRecognitionEnabled);
  const hasSbdValidationError = (status?: OMRGradingResult['sbdStatus']) =>
    Boolean(sbdRecognitionEnabledRef.current && status && status !== 'valid' && status !== 'disabled');

  const [autoCaptureEnabled, setAutoCaptureEnabled] = useState(true);
  const [liveGradedCount, setLiveGradedCount] = useState(0);
  const [activeSavedRecordId, setActiveSavedRecordId] = useState<string | null>(null);
  const [cameraFeedback, setCameraFeedback] = useState<{
    type: 'success' | 'duplicate' | 'error' | 'warning' | 'info';
    title: string;
    detail?: string;
  } | null>(null);
  const cameraAnimIdRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const latestLiveResultRef = useRef<OMRGradingResult | null>(null);
  const autoCaptureEnabledRef = useRef(true);
  const classNameInputRef = useRef<string>(resolveInitialClassForSession(activeSession));
  const topClassSelectRef = useRef<HTMLSelectElement | null>(null);
  const newClassInputRef = useRef<HTMLInputElement | null>(null);
  const recordsRef = useRef<GradedRecord[]>(records || []);
  const recentSavedSheetsRef = useRef<GradedRecord[]>([]);
  const activeSavedRecordIdRef = useRef<string | null>(null);
  const activeSavedTimestampRef = useRef<string | null>(null);
  const lastSavedClassRef = useRef<string>('');
  const lastActiveClassRef = useRef<string>(resolveInitialClassForSession(activeSession));
  const prevQuadRef = useRef<{ x: number; y: number }[] | null>(null);
  const stableQuadCountRef = useRef(0);
  const lastNoQuadAtRef = useRef<number>(0);
  const lastAutoCaptureAtRef = useRef<number>(0);
  const lastDuplicateWarnKeyRef = useRef<string | null>(null);
  const isLiveCapturingRef = useRef(false);
  const liveLoopHandlerRef = useRef<
    ((snapCanvas: HTMLCanvasElement, mode: 'auto' | 'manual', hintQuad?: [Point, Point, Point, Point], signatureAtPause?: Int16Array | null) => void) | null
  >(null);
  const cameraOffscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraOffscreenCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const lastMarkerCheckTimeRef = useRef<number>(0);
  const lastDetectedQuadRef = useRef<{ tl: { x: number; y: number }; tr: { x: number; y: number }; br: { x: number; y: number }; bl: { x: number; y: number } } | null>(null);
  const lastDetectedRawQuadRef = useRef<[Point, Point, Point, Point] | null>(null);
  const isCameraActiveRef = useRef<boolean>(false);
  const cameraFacingRef = useRef<'environment' | 'user'>('environment');
  const cameraScanPhaseRef = useRef<'scanning' | 'paused_result'>('scanning');
  const cameraViewModeRef = useRef<'camera' | 'result'>('camera');
  const pausedQuadSignatureRef = useRef<Int16Array | null>(null);
  const pausedAtRef = useRef<number>(0);
  const resumedAtRef = useRef<number>(0);
  const sheetRemovedCountRef = useRef<number>(0);
  const sheetChangedCountRef = useRef<number>(0);
  const videoAspectRatioRef = useRef<number>(4 / 3);
  const hasPendingValidationErrorRef = useRef<boolean>(false);
  const pendingLiveCameraSaveRef = useRef<boolean>(false);

  const setCameraViewModeSynced = (mode: 'camera' | 'result') => {
    cameraViewModeRef.current = mode;
    setCameraViewMode(mode);
  };

  const [activeRetakeTarget, setActiveRetakeTarget] = useState<GradedRecord | null>(null);
  const activeRetakeTargetRef = useRef<GradedRecord | null>(null);
  const setRetakeTargetState = (rec: GradedRecord | null) => {
    activeRetakeTargetRef.current = rec;
    setActiveRetakeTarget(rec);
  };

  const [failedCaptureDataUrl, setFailedCaptureDataUrl] = useState<string | null>(null);
  const [failedCaptureMessage, setFailedCaptureMessage] = useState<string | null>(null);
  const [failedCaptureSuggestedName, setFailedCaptureSuggestedName] = useState<string>('Học sinh');

  const updateClassNameInput = (val: string) => {
    setClassNameInput(val);
    classNameInputRef.current = val;

    const normalizedNew = val.trim().toLowerCase();
    const normalizedPrev = lastActiveClassRef.current.trim().toLowerCase();
    if (normalizedNew !== normalizedPrev) {
      lastActiveClassRef.current = val;
      setLiveGradedCount(0);
      setCameraFeedback(null);
      setBatchSummary(null);
      lastDuplicateWarnKeyRef.current = null;
    }

    if (
      activeSavedRecordIdRef.current &&
      normalizedNew !== lastSavedClassRef.current.trim().toLowerCase()
    ) {
      setActiveSavedRecordId(null);
      activeSavedRecordIdRef.current = null;
      activeSavedTimestampRef.current = null;
    }
  };

  const isCurrentTemplateConfigured = isSessionTemplateConfigured(activeSession, activeTemplate?.id);

  const ensureAnswerKeysConfigured = async (): Promise<boolean> => {
    if (!activeSession) return false;
    if (isSessionTemplateConfigured(activeSession, activeTemplate?.id)) {
      return true;
    }
    playAudioFeedback('error', soundEnabled);
    appAlert(
      isVi
        ? `Đợt chấm "${activeSession.name}" (Mẫu: ${activeTemplate?.name || 'mặc định'}) CHƯA được cài đặt đáp án chuẩn.\n\nTheo quy tắc chấm: Đợt chấm — Mẫu phiếu — Đáp án phải được cài đặt đầy đủ trước khi cho phép nhập lớp để chấm bài.`
        : `Session "${activeSession.name}" does not have answer keys configured yet. Please configure answer keys before grading.`,
      'warning',
      isVi ? 'Yêu Cầu Cài Đặt Đáp Án' : 'Answer Keys Required'
    );
    onOpenAnswerKeys?.(activeSession.id);
    return false;
  };

  const requireClassName = (): boolean => {
    if (!activeSession) {
      playAudioFeedback('error', soundEnabled);
      appAlert(
        isVi
          ? 'Hiện chưa có đợt chấm nào. Vui lòng bấm "Tạo Đợt Chấm Mới" trước khi chấm bài!'
          : 'No grading session available. Please create a new session first!',
        'warning',
        isVi ? 'Chưa có đợt chấm' : 'No Session'
      );
      return false;
    }
    if (!isSessionTemplateConfigured(activeSession, activeTemplate?.id)) {
      ensureAnswerKeysConfigured();
      return false;
    }
    const trimmed = classNameInputRef.current.trim();
    if (!trimmed) {
      playAudioFeedback('error', soundEnabled);
      appAlert(
        isVi
          ? 'Vui lòng nhập hoặc chọn 1 lớp cần chấm cho đợt này trước khi bắt đầu chấm!'
          : 'Please enter or select 1 class to grade before grading!',
        'warning',
        isVi ? 'Chưa chọn lớp chấm' : 'Class Required'
      );
      if (newClassInputRef.current) {
        newClassInputRef.current.focus();
      } else {
        topClassSelectRef.current?.focus();
      }
      return false;
    }
    return true;
  };

  const requireReadyToGrade = async (): Promise<boolean> => {
    if (sessionLockedOut) {
      playAudioFeedback('warning', soundEnabled);
      appToast(
        isVi
          ? `Phiên chấm bài đang thuộc về "${sessionLockedByLabel || 'thiết bị khác'}". Bấm "Giành lại quyền chấm" để tiếp tục.`
          : `Grading session is held by "${sessionLockedByLabel || 'another device'}". Reclaim session to continue.`,
        'warning',
        3800
      );
      onReclaimSession?.();
      return false;
    }
    if (!canGrade) {
      playAudioFeedback('warning', soundEnabled);
      onRequireAuth?.();
      return false;
    }
    if (!isSessionTemplateConfigured(activeSession, activeTemplate?.id)) {
      return ensureAnswerKeysConfigured();
    }
    if (!requireClassName()) return false;
    return true;
  };

  const [isDrivePickerOpen, setIsDrivePickerOpen] = useState(false);
  const [drivePickerAppendMode, setDrivePickerAppendMode] = useState(false);
  const [isWebcamCaptureModalOpen, setIsWebcamCaptureModalOpen] = useState(false);

  const isMobileOrTabletDevice = (): boolean => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isMobileUa =
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(ua);
    const isIpadOs =
      navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
    const isUaDataMobile = Boolean((navigator as any).userAgentData?.mobile);
    return isMobileUa || isIpadOs || isUaDataMobile;
  };

  const triggerProtectedFilePicker = async (inputRef: React.RefObject<HTMLInputElement | null>) => {
    const ready = await requireReadyToGrade();
    if (!ready) return;
    inputRef.current?.click();
  };

  const handleNativeCameraCaptureClick = async () => {
    const ready = await requireReadyToGrade();
    if (!ready) return;

    if (isMobileOrTabletDevice()) {
      cameraNativeInputRef.current?.click();
      return;
    }

    stopCamera();
    setIsWebcamCaptureModalOpen(true);
  };

  const triggerProtectedDrivePicker = async (appendMode = false) => {
    const ready = await requireReadyToGrade();
    if (!ready) return;
    setDrivePickerAppendMode(appendMode);
    setIsDrivePickerOpen(true);
  };

  useEffect(() => {
    autoCaptureEnabledRef.current = autoCaptureEnabled;
  }, [autoCaptureEnabled]);

  useEffect(() => {
    classNameInputRef.current = classNameInput;
  }, [classNameInput]);

  useEffect(() => {
    recordsRef.current = records || [];
  }, [records]);

  useEffect(() => {
    activeSavedRecordIdRef.current = activeSavedRecordId;
  }, [activeSavedRecordId]);

  // Batch Queue
  interface BatchItem {
    name: string;
    dataUrl: string;
    sourceFileName?: string;
    hintExamCode?: string;
  }
  const [batchQueue, setBatchQueue] = useState<BatchItem[]>([]);
  const [batchIdx, setBatchIdx] = useState(0);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchSummary, setBatchSummary] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const batchCancelRef = useRef(false);
  const batchSavedMapRef = useRef<Record<number, { id: string; timestamp: string; className: string }>>({});

  // Live & Active-Class Session Review Queue (lets teacher review/regrade ALL graded papers in current session right on working screen)
  interface SessionReviewItem {
    recordId: string;
    timestamp: string;
    className: string;
    studentName: string;
    studentId: string;
    examCode: string;
    totalScore: number;
    result?: OMRGradingResult;
    record: GradedRecord;
  }
  const [sessionReviewItems, setSessionReviewItems] = useState<SessionReviewItem[]>([]);
  const [activeReviewIdx, setActiveReviewIdx] = useState(0);
  const sessionReviewItemsRef = useRef<SessionReviewItem[]>([]);
  const activeReviewIdxRef = useRef(0);

  const upsertSessionReviewItem = (
    record: GradedRecord,
    result?: OMRGradingResult,
    selectItem: boolean = true
  ) => {
    const prev = sessionReviewItemsRef.current;
    const existingIdx = prev.findIndex(it => it.recordId === record.id);
    const nextItem: SessionReviewItem = {
      recordId: record.id,
      timestamp: record.timestamp,
      className: record.className,
      studentName: record.studentName,
      studentId: record.studentId || '',
      examCode: record.examCode,
      totalScore: record.totalScore,
      result: result ?? (existingIdx >= 0 ? prev[existingIdx].result : undefined),
      record
    };

    let nextList: SessionReviewItem[];
    let targetIdx: number;
    if (existingIdx >= 0) {
      nextList = prev.map((it, idx) => (idx === existingIdx ? nextItem : it));
      targetIdx = existingIdx;
    } else {
      nextList = [...prev, nextItem];
      targetIdx = nextList.length - 1;
    }

    sessionReviewItemsRef.current = nextList;
    setSessionReviewItems(nextList);
    setLiveGradedCount(nextList.length);
    if (selectItem) {
      activeReviewIdxRef.current = targetIdx;
      setActiveReviewIdx(targetIdx);
    }
  };

  const hydrateRecordToGradingResult = async (record: GradedRecord): Promise<OMRGradingResult> => {
    const warpedCanvas = document.createElement('canvas');
    warpedCanvas.width = 1000;
    warpedCanvas.height = 500;
    const wCtx = warpedCanvas.getContext('2d')!;
    wCtx.fillStyle = '#ffffff';
    wCtx.fillRect(0, 0, 1000, 500);

    const annotatedCanvas = document.createElement('canvas');
    annotatedCanvas.width = 1000;
    annotatedCanvas.height = ANNOTATED_CANVAS_H;
    const aCtx = annotatedCanvas.getContext('2d')!;
    aCtx.fillStyle = '#ffffff';
    aCtx.fillRect(0, 0, 1000, ANNOTATED_CANVAS_H);

    let resolvedImgData = record.annotatedImgData;
    if (!resolvedImgData && onHydrateRecordImage) {
      resolvedImgData = (await onHydrateRecordImage(record, true)) || undefined;
    }

    if (resolvedImgData) {
      await new Promise<void>(resolve => {
        const img = new Image();
        img.onload = () => {
          const isExtendedFooter = img.naturalHeight > 515;
          if (isExtendedFooter) {
            const sheetSrcH = Math.round(img.naturalHeight * (500 / ANNOTATED_CANVAS_H));
            wCtx.drawImage(img, 0, 0, img.naturalWidth, sheetSrcH, 0, 0, 1000, 500);
            aCtx.drawImage(img, 0, 0, 1000, ANNOTATED_CANVAS_H);
          } else {
            wCtx.drawImage(img, 0, 0, 1000, 500);
            aCtx.drawImage(img, 0, 0, 1000, 500);
          }
          resolve();
        };
        img.onerror = () => resolve();
        img.src = resolvedImgData!;
      });
    } else {
      aCtx.drawImage(warpedCanvas, 0, 0);
    }

    const sbdEnabled = sbdRecognitionEnabledRef.current;
    const sbdColsCount = activeTemplate?.learnedConfig?.sbdCols?.length || 6;
    const cleanedSbd = (record.studentId || '').replace(/[^0-9]/g, '');
    const isSbdValid = cleanedSbd.length === sbdColsCount;
    const hasExamValid = Boolean(answerKeys[record.examCode]);

    return {
      studentName: record.studentName,
      studentId: record.studentId || '',
      hasFilledSbd: sbdEnabled ? isSbdValid : cleanedSbd.length > 0,
      examCode: record.examCode,
      detectedExamCodeRaw: record.examCode,
      hasFilledExamCode: Boolean(record.examCode),
      examCodeStatus: hasExamValid ? 'valid' : 'invalid',
      examCodeError: hasExamValid
        ? undefined
        : `Mã đề "${record.examCode}" không có trong bộ đáp án hiện tại.`,
      sbdStatus: !sbdEnabled
        ? 'disabled'
        : isSbdValid
          ? 'valid'
          : cleanedSbd.length === 0
            ? 'missing'
            : 'incomplete',
      sbdFilledCols: cleanedSbd.length,
      sbdTotalCols: sbdColsCount,
      sbdError:
        !sbdEnabled || isSbdValid
          ? undefined
          : cleanedSbd.length === 0
            ? 'Học sinh chưa tô Số báo danh (SBD)!'
            : `Số báo danh chưa đủ (${cleanedSbd.length}/${sbdColsCount} số)!`,
      scoreP1: record.scoreP1,
      scoreP2: record.scoreP2,
      scoreP3: record.scoreP3,
      scoreP4: record.scoreP4,
      totalScore: record.totalScore,
      p1Results: (record.breakdownP1 || []).map(it => ({ ...it })),
      p2Results: (record.breakdownP2 || []).map(it => ({
        ...it,
        subDetails: Object.fromEntries(
          Object.entries(it.subDetails || {}).map(([k, v]) => [k, { ...v }])
        )
      })),
      p3Results: (record.breakdownP3 || []).map(it => ({ ...it })),
      p4Results: (record.breakdownP4 || []).map(it => ({ ...it })),
      warpedCanvas,
      annotatedCanvas,
      annotatedDataUrl: resolvedImgData || annotatedCanvas.toDataURL('image/jpeg', 0.86),
      timestamp: record.timestamp,
      sheetFingerprint: record.sheetFingerprint
    };
  };

  const loadSessionReviewItem = async (idx: number, overrideList?: SessionReviewItem[]) => {
    const list = overrideList || sessionReviewItemsRef.current;
    if (idx < 0 || idx >= list.length) return;
    const item = list[idx];
    activeReviewIdxRef.current = idx;
    setActiveReviewIdx(idx);

    let res = item.result;
    if (!res) {
      res = await hydrateRecordToGradingResult(item.record);
      const updatedList = (overrideList || sessionReviewItemsRef.current).map((it, i) =>
        i === idx ? { ...it, result: res } : it
      );
      sessionReviewItemsRef.current = updatedList;
      setSessionReviewItems(updatedList);
    }

    pendingLiveCameraSaveRef.current = false;
    hasPendingValidationErrorRef.current = false;
    setActiveSavedRecordId(item.recordId);
    activeSavedRecordIdRef.current = item.recordId;
    activeSavedTimestampRef.current = item.timestamp;
    lastSavedClassRef.current = item.className;
    if (answerKeys[res.examCode]) {
      setSelectedExamCode(res.examCode);
    }
    setStudentNameInput(item.studentName);
    setStudentIdInput(item.studentId || '');
    setCurrentResult(res);
    setSaveNotice(
      isVi
        ? `ℹ️ Đang xem phúc khảo bài #${idx + 1}/${list.length} (${item.studentName}) — chỉnh đáp án sẽ tự lưu đè kết quả.`
        : `Reviewing sheet #${idx + 1}/${list.length} (${item.studentName}).`
    );
  };

  // Synchronize class selection when active session changes or all sessions are deleted
  useEffect(() => {
    stopCamera();
    setCurrentResult(null);
    setBatchQueue([]);
    setBatchIdx(0);
    setSessionReviewItems([]);
    sessionReviewItemsRef.current = [];
    setActiveReviewIdx(0);
    activeReviewIdxRef.current = 0;
    batchSavedMapRef.current = {};
    recentSavedSheetsRef.current = [];
    setStudentNameInput('');
    setStudentIdInput('');
    setSaveNotice(null);
    setLiveGradedCount(0);
    setCameraFeedback(null);
    setBatchSummary(null);
    setFinishedClassBanner(null);

    if (activeSession) {
      const initialClass = resolveInitialClassForSession(activeSession);
      const sessClassList = mergeClassLists(
        Array.isArray(activeSession.classes) ? activeSession.classes : [],
        parseClassListInput(activeSession.className || ''),
        (records || []).filter(r => r.sessionId === activeSession.id).map(r => r.className)
      );
      lastSavedClassRef.current = '';
      lastActiveClassRef.current = initialClass;
      updateClassNameInput(initialClass);
      setSelectedExamCode(activeSession.defaultCode || '101');
      setActiveSavedRecordId(null);
      activeSavedRecordIdRef.current = null;
      activeSavedTimestampRef.current = null;
      setIsAddingClass(sessClassList.length === 0);
      setNewClassDraft('');
      onClassScopeChange?.(activeSession.id, initialClass);
    } else {
      lastSavedClassRef.current = '';
      lastActiveClassRef.current = '';
      updateClassNameInput('');
      setSelectedExamCode('101');
      setIsAddingClass(false);
      setNewClassDraft('');
      setYearFilter('ALL');
    }
  }, [activeSession?.id]);

  // Synchronize external Retake request (from Sổ Điểm, Ảnh Minh Chứng, or Phúc Khảo)
  useEffect(() => {
    if (!retakeTargetRecord) return;
    setRetakeTargetState(retakeTargetRecord);
    setFailedCaptureDataUrl(null);
    setFailedCaptureMessage(null);
    if (retakeTargetRecord.className) {
      setClassNameInput(retakeTargetRecord.className);
      classNameInputRef.current = retakeTargetRecord.className;
      lastActiveClassRef.current = retakeTargetRecord.className;
    }
    setIsSetupCollapsed(true);
    setActiveSavedRecordId(retakeTargetRecord.id);
    activeSavedRecordIdRef.current = retakeTargetRecord.id;
    activeSavedTimestampRef.current = retakeTargetRecord.timestamp;
    lastSavedClassRef.current = retakeTargetRecord.className || '';
    setStudentNameInput(retakeTargetRecord.studentName || '');
    setStudentIdInput(retakeTargetRecord.studentId || '');
    setSaveNotice(
      isVi
        ? `🎯 Đang ở chế độ CHỤP LẠI cho "${retakeTargetRecord.studentName}" — kết quả mới sẽ ghi đè đúng vị trí bài này.`
        : `Retake mode active for "${retakeTargetRecord.studentName}".`
    );
    void hydrateRecordToGradingResult(retakeTargetRecord).then(res => {
      setCurrentResult(res);
    });
  }, [retakeTargetRecord?.id]);

  const prevTemplateTrackRef = useRef<string>(
    `${activeSession?.id || ''}::${activeSession?.templateId || ''}`
  );
  useEffect(() => {
    const key = `${activeSession?.id || ''}::${activeSession?.templateId || ''}`;
    if (prevTemplateTrackRef.current === key) return;
    const prevSessionId = prevTemplateTrackRef.current.split('::')[0];
    prevTemplateTrackRef.current = key;
    // Same session switched to a different template -> clear stale graded result/camera preview
    if (activeSession && prevSessionId === activeSession.id) {
      stopCamera();
      setCurrentResult(null);
      setSessionReviewItems([]);
      sessionReviewItemsRef.current = [];
      setActiveReviewIdx(0);
      activeReviewIdxRef.current = 0;
      setActiveSavedRecordId(null);
      activeSavedRecordIdRef.current = null;
      activeSavedTimestampRef.current = null;
      setSaveNotice(null);
      setCameraFeedback(null);
      const codes = Object.keys(answerKeys).sort((a, b) => a.localeCompare(b, 'vi'));
      const preferred = activeSession.defaultCode;
      setSelectedExamCode(
        preferred && codes.includes(preferred) ? preferred : codes[0] || '101'
      );
    }
  }, [activeSession?.id, activeSession?.templateId]);

  const answerKeyCodesList = Object.keys(answerKeys).sort((a, b) => a.localeCompare(b, 'vi'));
  useEffect(() => {
    if (answerKeyCodesList.length > 0 && !answerKeyCodesList.includes(selectedExamCode)) {
      const preferred = activeSession?.defaultCode;
      setSelectedExamCode(
        preferred && answerKeyCodesList.includes(preferred) ? preferred : answerKeyCodesList[0]
      );
    }
  }, [answerKeyCodesList.join(','), activeSession?.defaultCode]);

  // Clean up camera when unmounting
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  // Update canvas display whenever currentResult changes
  useEffect(() => {
    if (currentResult && canvasRef.current && !isCameraActive) {
      const display = canvasRef.current;
      const targetCanvas = showingAnnotated
        ? currentResult.annotatedCanvas
        : currentResult.warpedCanvas;

      if (targetCanvas) {
        display.width = targetCanvas.width;
        display.height = targetCanvas.height;
        const ctx = display.getContext('2d');
        if (ctx) {
          ctx.drawImage(targetCanvas, 0, 0);
        }
      }
    }
  }, [currentResult, showingAnnotated, isCameraActive]);

  // Ensure live camera <video> always attaches to active MediaStream after React mounts it
  useEffect(() => {
    isCameraActiveRef.current = isCameraActive;
    if (!isCameraActive) return;
    const vid = videoRef.current;
    const stream = streamRef.current;
    if (vid && stream) {
      if (vid.srcObject !== stream) {
        vid.srcObject = stream;
      }
      vid.setAttribute('playsinline', 'true');
      vid.setAttribute('webkit-playsinline', 'true');
      vid.muted = true;
      void vid.play().catch(() => {});
    }
    if (!cameraAnimIdRef.current) {
      cameraAnimIdRef.current = requestAnimationFrame(renderLiveCameraLoop);
    }
  }, [isCameraActive]);

  // Infer known exam code from uploaded PDF/image filename (e.g. "Ma_102.pdf", "De 103.pdf")
  const inferExamCodeFromFileName = (fileName: string): string | undefined => {
    const knownCodes = Object.keys(answerKeys).sort((a, b) => b.length - a.length);
    for (const code of knownCodes) {
      const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(?:^|[^0-9])${escaped}(?:$|[^0-9])`);
      if (regex.test(fileName)) {
        return code;
      }
    }
    return undefined;
  };

  // Helper: active template's MÃ ĐỀ & SBD grid coordinates
  const getExamAndSbdCoords = () => ({
    examCols: activeTemplate?.learnedConfig?.examCodeCols || [62, 85, 108],
    examYs: activeTemplate?.learnedConfig?.examCodeYs || [242, 266, 290, 314, 338, 362, 386, 410, 434, 458],
    sbdCols: activeTemplate?.learnedConfig?.sbdCols || [185, 209, 231, 255, 278, 301],
    sbdYs: activeTemplate?.learnedConfig?.sbdYs || [242, 266, 290, 314, 338, 362, 386, 410, 434, 458]
  });

  // Shared helper: validate detected Exam Code & SBD on a canonical warped canvas and grade it
  const gradeWarpedCanvasWithValidation = (
    warpedCanvas: HTMLCanvasElement,
    suggestedStudentName: string = 'Học sinh'
  ): OMRGradingResult => {
    const cameraSens = activeTemplate?.cameraSensitivity || getSavedCameraSensitivity();
    const validCodes = Object.keys(answerKeys).sort();

    // 1. Detect & validate Exam Code strictly against configured answerKeys
    const detectedExam = detectExamCodeFromSheet(warpedCanvas, activeTemplate, cameraSens);
    let examCodeStatus: 'valid' | 'missing' | 'invalid' | 'ambiguous' = 'valid';
    let examCodeError: string | undefined;

    if (detectedExam.ambiguousColsCount > 0) {
      examCodeStatus = 'ambiguous';
      examCodeError = isVi
        ? `Học sinh tô trùng nhiều số ở cột Mã đề (đọc được: ${detectedExam.rawCode}). Vui lòng chọn lại mã đề đúng và đánh dấu lại vòng tô.`
        : `Multiple bubbles filled in Exam Code (${detectedExam.rawCode}). Please select the valid exam code.`;
    } else if (!detectedExam.hasFilledCode) {
      examCodeStatus = 'missing';
      examCodeError = isVi
        ? detectedExam.filledColsCount === 0
          ? 'Học sinh chưa tô Mã đề! Vui lòng chọn đúng mã đề và đánh dấu lại vòng tô.'
          : `Học sinh tô thiếu Mã đề (${detectedExam.filledColsCount}/${detectedExam.totalCols} cột: ${detectedExam.rawCode})! Vui lòng chọn lại mã đề đúng.`
        : `Exam code not filled (${detectedExam.filledColsCount}/${detectedExam.totalCols}). Please select a valid exam code.`;
    } else if (!answerKeys[detectedExam.code]) {
      examCodeStatus = 'invalid';
      examCodeError = isVi
        ? `Mã đề "${detectedExam.code}" không có trong danh sách đáp án đã chọn (${validCodes.join(', ')})! Vui lòng chọn lại mã đề đúng.`
        : `Exam code "${detectedExam.code}" is not in configured answer keys (${validCodes.join(', ')}).`;
    }

    const codeForGrading = examCodeStatus === 'valid' ? detectedExam.code : detectedExam.rawCode;

    // 2. Detect & validate Student ID (SBD) only when SBD recognition is enabled
    const sbdColsCount = (activeTemplate?.learnedConfig?.sbdCols || [185, 209, 231, 255, 278, 301]).length;
    const sbdEnabled = sbdRecognitionEnabledRef.current;
    const detectedSbd = sbdEnabled
      ? detectStudentIdFromSheet(warpedCanvas, activeTemplate, cameraSens)
      : {
          studentId: '',
          rawStudentId: '',
          hasFilledSbd: false,
          filledColsCount: 0,
          totalCols: sbdColsCount,
          ambiguousColsCount: 0,
          bubbles: []
        };
    let sbdStatus: 'valid' | 'missing' | 'incomplete' | 'ambiguous' | 'disabled' = sbdEnabled ? 'valid' : 'disabled';
    let sbdError: string | undefined;

    if (sbdEnabled) {
      if (detectedSbd.ambiguousColsCount > 0) {
        sbdStatus = 'ambiguous';
        sbdError = isVi
          ? `Số báo danh có cột tô trùng nhiều số (${detectedSbd.rawStudentId}). Vui lòng đánh dấu lại vòng tô SBD.`
          : `Multiple bubbles filled in Student ID (${detectedSbd.rawStudentId}).`;
      } else if (detectedSbd.filledColsCount === 0) {
        sbdStatus = 'missing';
        sbdError = isVi
          ? 'Học sinh chưa tô Số báo danh (SBD)! Vui lòng nhập hoặc chạm vào vòng tô SBD trên ảnh.'
          : 'Student ID (SBD) is blank! Please enter or tap the SBD bubbles on the sheet.';
      } else if (!detectedSbd.hasFilledSbd) {
        sbdStatus = 'incomplete';
        sbdError = isVi
          ? `Số báo danh tô chưa đủ (${detectedSbd.filledColsCount}/${detectedSbd.totalCols} cột: ${detectedSbd.rawStudentId})! Vui lòng nhập hoặc chạm vào vòng tô SBD.`
          : `Incomplete Student ID (${detectedSbd.filledColsCount}/${detectedSbd.totalCols}: ${detectedSbd.rawStudentId}).`;
      }
    }

    return gradeCanonicalCanvas(
      warpedCanvas,
      codeForGrading,
      suggestedStudentName,
      answerKeys,
      activeTemplate,
      detectedExam,
      detectedSbd,
      cameraSens,
      {
        examCodeStatus,
        examCodeError,
        detectedExamCodeRaw: detectedExam.rawCode,
        hasFilledExamCode: examCodeStatus === 'valid',
        sbdStatus,
        sbdError,
        sbdFilledCols: detectedSbd.filledColsCount,
        sbdTotalCols: detectedSbd.totalCols
      }
    );
  };

  // Synchronous OMR grading pipeline returning OMRGradingResult directly
  const gradeImageElement = (
    src: HTMLImageElement | HTMLCanvasElement,
    suggestedStudentName: string = 'Học sinh',
    _hintExamCode?: string,
    hintQuad?: [Point, Point, Point, Point],
    requireQuad: boolean = false
  ): OMRGradingResult | null => {
    const offCanvas = document.createElement('canvas');
    const srcW = (src as HTMLImageElement).naturalWidth || src.width || 1000;
    const srcH = (src as HTMLImageElement).naturalHeight || src.height || 500;
    offCanvas.width = srcW;
    offCanvas.height = srcH;
    const offCtx = offCanvas.getContext('2d');
    if (!offCtx) return null;
    offCtx.drawImage(src, 0, 0, srcW, srcH);

    const cameraSens = activeTemplate?.cameraSensitivity || getSavedCameraSensitivity();

    // Multi-pass robust 4-corner detection + template-invariant orientation correction
    // (handles full A4 PDF pages, markers touching 1px borders, 90°/180°/270° scans, and prevents false 180° flips)
    const extracted = extractCanonicalSheetRobust(offCanvas, {
      template: activeTemplate,
      customCornerThreshold: cameraSens.cornerThreshold,
      hintQuad: hintQuad || null,
      requireQuad,
      allowHorizontalFlip: Boolean(hintQuad || requireQuad)
    });

    if (!extracted) return null;
    const { warpedCanvas } = extracted;

    return gradeWarpedCanvasWithValidation(warpedCanvas, suggestedStudentName);
  };

  // Create annotated fallback JPEG image when 4 corner markers cannot be detected
  const createErrorFallbackImage = (
    src: HTMLImageElement | HTMLCanvasElement,
    headline: string,
    detail: string
  ): string => {
    const srcW = (src as HTMLImageElement).naturalWidth || src.width || 1000;
    const srcH = (src as HTMLImageElement).naturalHeight || src.height || 500;
    const scale = Math.min(1, 1000 / Math.max(1, srcW));
    const w = Math.max(320, Math.round(srcW * scale));
    const h = Math.max(200, Math.round(srcH * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.drawImage(src, 0, 0, w, h);
      ctx.fillStyle = 'rgba(190, 18, 60, 0.9)';
      ctx.fillRect(0, 0, w, 58);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(headline, 14, 24);
      ctx.font = '13px sans-serif';
      ctx.fillText(detail.slice(0, 95), 14, 46);
    }
    return c.toDataURL('image/jpeg', 0.7);
  };

  // Merge retake target metadata so re-capturing overwrites the exact saved slot
  const applyRetakeTargetMetadata = (record: GradedRecord, retakeTarget: GradedRecord | null): GradedRecord => {
    if (!retakeTarget) return record;
    const trimmedOld = (retakeTarget.studentName || '').trim();
    const isGenericOld =
      !trimmedOld ||
      /^Học sinh(\s+#\d+)?$/i.test(trimmedOld) ||
      /^Lỗi\b/i.test(trimmedOld) ||
      /^HS SBD\b/i.test(trimmedOld) ||
      /^Trang\s+\d+/i.test(trimmedOld);
    return {
      ...record,
      id: retakeTarget.id,
      timestamp: retakeTarget.timestamp || record.timestamp,
      className: retakeTarget.className || record.className,
      studentName: !isGenericOld ? retakeTarget.studentName : record.studentName,
      driveFileId: undefined,
      gradingStatus: record.gradingStatus || 'ok',
      gradingError: record.gradingStatus === 'error' ? record.gradingError : undefined
    };
  };

  // Build an error GradedRecord so errored/unrecognized sheets stay tracked in Sổ Điểm
  const buildErrorRecord = (params: {
    suggestedName: string;
    errorReason: string;
    graded?: OMRGradingResult | null;
    rawSource?: HTMLImageElement | HTMLCanvasElement | null;
    uniqueSuffix?: string;
    retakeTarget?: GradedRecord | null;
  }): GradedRecord => {
    const { suggestedName, errorReason, graded, rawSource, uniqueSuffix, retakeTarget } = params;
    const finalClass = retakeTarget?.className || classNameInputRef.current.trim() || 'Chưa rõ lớp';
    const rawSbd = (graded?.studentId || retakeTarget?.studentId || '').trim();
    const rosterMatch = sessionRoster?.length
      ? matchStudentFromRoster(sessionRoster, rawSbd, finalClass)
      : null;
    const rawFallbackName =
      suggestedName.trim() ||
      (rawSbd ? `HS SBD ${rawSbd}` : retakeTarget?.studentName || 'Học sinh (Lỗi)');
    const fallbackName =
      rosterMatch && isGenericStudentName(rawFallbackName) ? rosterMatch.name : rawFallbackName;
    const imgData =
      graded?.annotatedDataUrl ||
      (rawSource ? createErrorFallbackImage(rawSource, 'LỖI / CHƯA CHẤM ĐƯỢC BÀI', errorReason) : undefined);
    const suffix = uniqueSuffix || `ERR_${Math.random().toString(36).substring(2, 6)}`;
    const codeRaw = (graded?.detectedExamCodeRaw || graded?.examCode || 'LỖI').replace(/\s+/g, '').slice(0, 24) || 'LỖI';

    return {
      id: retakeTarget?.id || `REC_${Date.now()}_${suffix}`,
      timestamp: retakeTarget?.timestamp || new Date().toLocaleString('vi-VN'),
      sessionId: activeSession?.id || retakeTarget?.sessionId || '',
      sessionName: activeSession?.name || retakeTarget?.sessionName || '',
      studentName: fallbackName,
      studentId: rawSbd,
      className: finalClass,
      examCode: codeRaw,
      scoreP1: 0,
      scoreP2: 0,
      scoreP3: (activeTemplate?.p3Count || 0) > 0 ? 0 : undefined,
      scoreP4: (activeTemplate?.p4Count || 0) > 0 ? 0 : undefined,
      totalScore: 0,
      annotatedImgData: imgData,
      breakdownP1: graded?.p1Results || [],
      breakdownP2: graded?.p2Results || [],
      breakdownP3: graded?.p3Results || [],
      breakdownP4: graded?.p4Results || [],
      syncedToCloud: false,
      driveFileId: undefined,
      sheetFingerprint: graded?.sheetFingerprint,
      gradingStatus: 'error',
      gradingError: errorReason.slice(0, 500),
      ...(graded?.hasDoubtfulMarks ? { hasDoubtfulMarks: true } : {}),
      ...(graded?.hasMultipleMarks ? { hasMultipleMarks: true } : {}),
      ...(graded?.cleanWarpedDataUrl ? { hasCleanOriginal: true } : {})
    };
  };

  // Start Retake for a specific saved record directly from ScannerTab (review list or current camera result)
  const handleStartLocalRetake = (rec: GradedRecord, openCameraImmediately: boolean = false) => {
    setRetakeTargetState(rec);
    setFailedCaptureDataUrl(null);
    setFailedCaptureMessage(null);
    setActiveSavedRecordId(rec.id);
    activeSavedRecordIdRef.current = rec.id;
    activeSavedTimestampRef.current = rec.timestamp;
    lastSavedClassRef.current = rec.className || '';
    if (rec.className) {
      setClassNameInput(rec.className);
      classNameInputRef.current = rec.className;
    }
    setStudentNameInput(rec.studentName || '');
    setStudentIdInput(rec.studentId || '');
    setSaveNotice(
      isVi
        ? `🎯 Chế độ chụp lại: "${rec.studentName}" — kết quả mới sẽ ghi đè đúng bài này.`
        : `Retaking "${rec.studentName}" — new capture overwrites this record.`
    );
    if (openCameraImmediately) {
      if (isCameraActive) {
        resumeCameraScanning();
        setCameraStatus(`🎯 Chụp lại "${rec.studentName}" — Đưa phiếu vào ngay ngắn`);
      } else {
        void startCamera();
      }
    } else {
      void hydrateRecordToGradingResult(rec).then(res => setCurrentResult(res));
    }
  };

  const handleRetakeCurrentCameraSheet = () => {
    const savedId = activeSavedRecordIdRef.current;
    const target =
      (savedId
        ? recentSavedSheetsRef.current.find(r => r.id === savedId) ||
          recordsRef.current.find(r => r.id === savedId) ||
          sessionReviewItemsRef.current.find(it => it.recordId === savedId)?.record
        : null) || activeRetakeTargetRef.current;

    if (target) {
      setRetakeTargetState(target);
      resumeCameraScanning();
      setCameraStatus(`🎯 Chụp lại bài "${target.studentName}" — Đưa phiếu ngay ngắn vào khung`);
      setCameraFeedback({
        type: 'info',
        title: `Đang chụp lại bài "${target.studentName}"`,
        detail: 'Giữ phiếu thẳng và chờ camera chụp nét để ghi đè lại kết quả cũ.'
      });
    } else {
      // Previous capture had an error & wasn't saved yet -> simply reset lock & rescan
      resumeCameraScanning();
      setCameraStatus('🎯 Chụp lại bài hiện tại — Giữ phiếu ngay ngắn trong khung');
    }
  };

  // Delete the currently displayed/latest graded sheet from Sổ Điểm & queue, and immediately reopen camera if active
  const handleDeleteCurrentSheet = async () => {
    const savedId = activeSavedRecordIdRef.current;
    if (savedId) {
      const deleted = onDeleteRecord ? await onDeleteRecord(savedId, isCameraActive) : true;
      if (deleted === false) return;

      recentSavedSheetsRef.current = recentSavedSheetsRef.current.filter(r => r.id !== savedId);
      const nextBatchSaved: Record<number, { id: string; timestamp: string; className: string }> = {};
      Object.entries(batchSavedMapRef.current).forEach(([k, v]) => {
        if (v && v.id !== savedId) {
          nextBatchSaved[Number(k)] = v;
        }
      });
      batchSavedMapRef.current = nextBatchSaved;

      const nextReviewList = sessionReviewItemsRef.current.filter(it => it.recordId !== savedId);
      sessionReviewItemsRef.current = nextReviewList;
      setSessionReviewItems(nextReviewList);
      setLiveGradedCount(nextReviewList.length);

      if (activeRetakeTargetRef.current?.id === savedId) {
        setRetakeTargetState(null);
        onClearRetakeTarget?.();
      }
      setActiveSavedRecordId(null);
      activeSavedRecordIdRef.current = null;
      activeSavedTimestampRef.current = null;

      if (isCameraActive) {
        setCurrentResult(null);
        setStudentNameInput('');
        setStudentIdInput('');
        setSaveNotice(null);
        resumeCameraScanning();
        setCameraStatus(isVi ? 'Đã xóa bài vừa chấm — Đưa phiếu vào để quét lại...' : 'Deleted — ready to scan...');
        appToast(
          isVi
            ? 'Đã xóa bài vừa chấm khỏi Sổ điểm & mở lại khung Camera!'
            : 'Deleted sheet & reopened live camera!',
          'info',
          2600
        );
      } else if (nextReviewList.length > 0 && batchQueue.length === 0) {
        const nextIdx = Math.min(activeReviewIdxRef.current, nextReviewList.length - 1);
        await loadSessionReviewItem(nextIdx, nextReviewList);
      } else if (batchQueue.length === 0) {
        setCurrentResult(null);
        setStudentNameInput('');
        setStudentIdInput('');
        setSaveNotice(null);
      }
      return;
    }

    // Unsaved capture (e.g. validation warning / failed capture) -> discard & return to camera
    setFailedCaptureDataUrl(null);
    setFailedCaptureMessage(null);
    pendingLiveCameraSaveRef.current = false;
    hasPendingValidationErrorRef.current = false;
    setCurrentResult(null);
    setStudentNameInput('');
    setStudentIdInput('');
    setSaveNotice(null);
    if (isCameraActive) {
      resumeCameraScanning();
      appToast(
        isVi ? 'Đã hủy ảnh chụp lỗi — Camera đã sẵn sàng quét lại!' : 'Discarded capture & reopened camera!',
        'info',
        2200
      );
    }
  };

  // Process raw image element / canvas for interactive preview
  const processImageSource = (
    src: HTMLImageElement | HTMLCanvasElement,
    suggestedStudentName: string = 'Học sinh',
    hintExamCode?: string,
    existingSaved?: { id: string; timestamp: string; className: string }
  ) => {
    if (!canGrade) {
      onRequireAuth?.();
      return;
    }
    setIsProcessing(true);
    setFailedCaptureDataUrl(null);
    setFailedCaptureMessage(null);
    setProcessingMsg(isVi ? 'Đang phân tích 4 mốc định vị và nắn phẳng bài thi...' : 'Detecting 4 corners and warping...');

    setTimeout(() => {
      try {
        const graded = gradeImageElement(src, suggestedStudentName, hintExamCode);
        if (!graded) {
          const errMsg = isVi
            ? 'Không nhận diện được đủ 4 mốc góc đen trên phiếu (ảnh mờ, thiếu góc hoặc lệch).'
            : 'Could not detect all 4 corner markers on sheet.';
          const fallbackImg = createErrorFallbackImage(src, 'KHÔNG NHẬN DIỆN ĐƯỢC 4 MỐC GÓC', errMsg);
          setFailedCaptureDataUrl(fallbackImg);
          setFailedCaptureMessage(errMsg);
          setFailedCaptureSuggestedName(suggestedStudentName);
          playAudioFeedback('error', soundEnabled);
          appToast(
            isVi
              ? 'Không nhận diện được 4 mốc góc! Bạn có thể lưu bài lỗi để chấm sau hoặc chụp lại.'
              : '4 corner markers not found. Save as error sheet or retake.',
            'error',
            4500
          );
          return;
        }

        pendingLiveCameraSaveRef.current = false;
        hasPendingValidationErrorRef.current = false;

        const hasExamErr = Boolean(graded.examCodeStatus && graded.examCodeStatus !== 'valid');
        const hasSbdErr = hasSbdValidationError(graded.sbdStatus);
        const retakeTarget = activeRetakeTargetRef.current;

        const matchedDuplicate = retakeTarget
          ? retakeTarget
          : !hasExamErr && existingSaved
            ? recordsRef.current.find(r => r.id === existingSaved.id) || null
            : !hasExamErr
              ? findDuplicateInSession(graded)
              : null;

        if (retakeTarget) {
          setActiveSavedRecordId(retakeTarget.id);
          activeSavedRecordIdRef.current = retakeTarget.id;
          activeSavedTimestampRef.current = retakeTarget.timestamp;
          lastSavedClassRef.current = retakeTarget.className || classNameInputRef.current.trim();
        } else if (existingSaved) {
          setActiveSavedRecordId(existingSaved.id);
          activeSavedRecordIdRef.current = existingSaved.id;
          activeSavedTimestampRef.current = existingSaved.timestamp;
          lastSavedClassRef.current = existingSaved.className;
          setSaveNotice(
            isVi
              ? 'ℹ️ Đang xem lại bài đã lưu — nếu chỉnh sửa hoặc bấm Lưu, hệ thống sẽ cập nhật đè (không lưu trùng).'
              : 'Reviewing saved sheet — saving will update in place.'
          );
        } else if (matchedDuplicate) {
          setActiveSavedRecordId(matchedDuplicate.id);
          activeSavedRecordIdRef.current = matchedDuplicate.id;
          activeSavedTimestampRef.current = matchedDuplicate.timestamp;
          lastSavedClassRef.current = matchedDuplicate.className || classNameInputRef.current.trim();
          setSaveNotice(
            isVi
              ? 'ℹ️ Bài này đã được chấm & lưu trước đó — mọi thay đổi hoặc bấm Lưu sẽ cập nhật đè (không lưu thêm bản trùng).'
              : 'Already saved previously — saving will update in place.'
          );
        } else {
          setActiveSavedRecordId(null);
          activeSavedRecordIdRef.current = null;
          activeSavedTimestampRef.current = null;
          setSaveNotice(null);
        }

        if (!hasExamErr && answerKeys[graded.examCode]) {
          setSelectedExamCode(graded.examCode);
        }
        setCurrentResult(graded);
        setStudentNameInput(matchedDuplicate?.studentName || suggestedStudentName);
        setStudentIdInput(matchedDuplicate?.studentId || graded.studentId || '');

        // Auto-save retake overwrite immediately if valid!
        if (retakeTarget && !hasExamErr) {
          const rebuilt = applyRetakeTargetMetadata(
            buildRecordFromResult(graded, matchedDuplicate?.studentName || suggestedStudentName, 'RTK'),
            retakeTarget
          );
          rebuilt.gradingStatus = 'ok';
          rebuilt.gradingError = undefined;
          if (graded.cleanWarpedDataUrl) {
            rebuilt.hasCleanOriginal = true;
            void saveCleanSheetImage(rebuilt.id, graded.cleanWarpedDataUrl);
          }
          recentSavedSheetsRef.current = recentSavedSheetsRef.current.some(r => r.id === rebuilt.id)
            ? recentSavedSheetsRef.current.map(r => (r.id === rebuilt.id ? rebuilt : r))
            : [rebuilt, ...recentSavedSheetsRef.current].slice(0, 120);
          upsertSessionReviewItem(rebuilt, graded, true);
          onSaveRecord(rebuilt);
          setRetakeTargetState(null);
          onClearRetakeTarget?.();
          setSaveNotice(
            isVi
              ? `✅ Đã chụp chấm lại & cập nhật đè "${rebuilt.studentName}" (${rebuilt.totalScore.toFixed(2)}đ)!`
              : `Retake saved (${rebuilt.totalScore.toFixed(2)})!`
          );
        }

        if (hasExamErr) {
          playAudioFeedback('error', soundEnabled);
          appToast(
            graded.examCodeError || (isVi ? 'Lỗi nhận diện Mã đề! Vui lòng chọn lại mã đề hoặc lưu bài lỗi.' : 'Invalid Exam Code!'),
            'error',
            4500
          );
        } else if (hasSbdErr) {
          playAudioFeedback('warning', soundEnabled);
          appToast(
            graded.sbdError || (isVi ? 'Thiếu Số báo danh (SBD)! Vui lòng kiểm tra lại.' : 'Missing Student ID!'),
            'warning',
            4000
          );
        } else {
          playAudioFeedback('success', soundEnabled);
        }
      } catch (err) {
        console.warn('Grading note:', err);
        playAudioFeedback('error', soundEnabled);
      } finally {
        setIsProcessing(false);
      }
    }, 40);
  };

  // Start Camera
  const startCamera = async (facingOverride?: unknown) => {
    if (!(await requireReadyToGrade())) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      appAlert(
        isVi
          ? 'Trình duyệt chưa hỗ trợ camera trực tiếp. Vui lòng nhấn nút "Chụp Ảnh Máy" để dùng camera thiết bị.'
          : 'Camera not supported.',
        'warning'
      );
      return;
    }

    const explicitFacing =
      facingOverride === 'environment' || facingOverride === 'user' ? facingOverride : undefined;
    const targetFacing = explicitFacing || cameraFacingRef.current;
    if (explicitFacing) {
      cameraFacingRef.current = explicitFacing;
      setCameraFacing(explicitFacing);
    }

    try {
      if (cameraAnimIdRef.current) {
        cancelAnimationFrame(cameraAnimIdRef.current);
        cameraAnimIdRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }

      setIsSetupCollapsed(true);
      isCameraActiveRef.current = true;
      setIsCameraActive(true);
      cameraScanPhaseRef.current = 'scanning';
      setCameraScanPhase('scanning');
      setCameraViewModeSynced('camera');
      pausedQuadSignatureRef.current = null;
      sheetRemovedCountRef.current = 0;
      sheetChangedCountRef.current = 0;
      setLiveGradedCount(sessionReviewItemsRef.current.length);
      setCameraFeedback(null);
      stableQuadCountRef.current = 0;
      prevQuadRef.current = null;
      lastDuplicateWarnKeyRef.current = null;
      setCameraStatus(isVi ? 'Đang bật camera...' : 'Starting camera...');

      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        });
      } catch (e1) {
        console.warn('Fallback basic camera constraints:', e1);
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false
        });
      }

      streamRef.current = stream;
      if (videoRef.current) {
        const vid = videoRef.current;
        vid.srcObject = stream;
        vid.setAttribute('playsinline', 'true');
        vid.setAttribute('webkit-playsinline', 'true');
        vid.muted = true;
        await vid.play().catch(() => {});
      }

      setCameraStatus(isVi ? 'Đang tìm 4 mốc...' : 'Searching markers...');
      renderLiveCameraLoop();
    } catch (err: any) {
      console.warn('Camera open note:', err);
      isCameraActiveRef.current = false;
      setIsCameraActive(false);
      appAlert(
        isVi
          ? 'Không thể mở camera trực tiếp. Vui lòng bấm nút "Chụp Ảnh Máy" để chụp bài thi bằng camera thiết bị.'
          : 'Cannot open live camera.',
        'warning'
      );
    }
  };

  // Resume scanning when teacher swaps to another sheet or clicks "Quét bài tiếp theo"
  const resumeCameraScanning = () => {
    cameraScanPhaseRef.current = 'scanning';
    setCameraScanPhase('scanning');
    setCameraViewModeSynced('camera');
    hasPendingValidationErrorRef.current = false;
    pendingLiveCameraSaveRef.current = false;
    pausedQuadSignatureRef.current = null;
    sheetRemovedCountRef.current = 0;
    sheetChangedCountRef.current = 0;
    stableQuadCountRef.current = 0;
    prevQuadRef.current = null;
    lastDetectedQuadRef.current = null;
    lastDetectedRawQuadRef.current = null;
    lastDuplicateWarnKeyRef.current = null;
    resumedAtRef.current = Date.now();
    setFailedCaptureDataUrl(null);
    setFailedCaptureMessage(null);
    setCameraFeedback(null);
    setCameraStatus(
      activeRetakeTargetRef.current
        ? `🎯 Chụp lại "${activeRetakeTargetRef.current.studentName}" — Giữ phiếu ngay ngắn trong khung...`
        : isVi
          ? 'Đưa bài tiếp theo vào khung...'
          : 'Place next sheet into frame...'
    );
  };

  // Stop Camera
  const stopCamera = () => {
    isCameraActiveRef.current = false;
    setIsCameraActive(false);
    cameraScanPhaseRef.current = 'scanning';
    setCameraScanPhase('scanning');
    setCameraViewModeSynced('camera');
    hasPendingValidationErrorRef.current = false;
    pendingLiveCameraSaveRef.current = false;
    pausedQuadSignatureRef.current = null;
    sheetRemovedCountRef.current = 0;
    sheetChangedCountRef.current = 0;
    stableQuadCountRef.current = 0;
    prevQuadRef.current = null;
    lastDetectedQuadRef.current = null;
    lastDetectedRawQuadRef.current = null;
    lastMarkerCheckTimeRef.current = 0;
    isLiveCapturingRef.current = false;
    if (cameraAnimIdRef.current) {
      cancelAnimationFrame(cameraAnimIdRef.current);
      cameraAnimIdRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  // Immediately stop live camera & webcam modal if another device takes over the single active session
  useEffect(() => {
    if (sessionLockedOut) {
      stopCamera();
      setIsWebcamCaptureModalOpen(false);
    }
  }, [sessionLockedOut]);

  // Check if a newly graded sheet was already graded & saved in the active session + active class
  const findDuplicateInSession = (graded: OMRGradingResult): GradedRecord | null => {
    if (!activeSession) return null;
    const targetClass = classNameInputRef.current.trim();
    const sessionRecords = [
      ...recentSavedSheetsRef.current,
      ...recordsRef.current
    ].filter(r => {
      if (r.sessionId !== activeSession.id) return false;
      if (targetClass && r.className) {
        return r.className.trim().toLowerCase() === targetClass.toLowerCase();
      }
      return true;
    });

    for (const existing of sessionRecords) {
      // 1. If SBD is clearly bubbled, check SBD + ExamCode (or same physical fingerprint)
      if (graded.hasFilledSbd && graded.studentId && existing.studentId === graded.studentId) {
        if (existing.examCode === graded.examCode || isSamePhysicalSheet(existing.sheetFingerprint, graded.sheetFingerprint)) {
          return existing;
        }
      }
      // 2. Fallback / blank SBD: perceptual sheet hash + answer signature check within the same class
      if (graded.sheetFingerprint && existing.sheetFingerprint) {
        if (isSamePhysicalSheet(existing.sheetFingerprint, graded.sheetFingerprint)) {
          return existing;
        }
      }
    }
    return null;
  };

  // Finalize & save a live-camera sheet that was held waiting for Exam Code / SBD correction
  const finalizePendingLiveCameraSave = (
    res: OMRGradingResult,
    overrides?: { studentName?: string; studentId?: string }
  ) => {
    if (!activeSession) return;
    if (res.examCodeStatus && res.examCodeStatus !== 'valid') {
      playAudioFeedback('error', soundEnabled);
      return;
    }
    const targetClass = classNameInputRef.current.trim();
    const cleanedSbd = (overrides?.studentId ?? res.studentId ?? '').replace(/[^0-9]/g, '');
    const finalName =
      (overrides?.studentName ?? studentNameInput).trim() ||
      (cleanedSbd.length > 0 ? `HS SBD ${cleanedSbd}` : res.studentName || 'Học sinh');

    const resForSave: OMRGradingResult = {
      ...res,
      studentId: cleanedSbd,
      studentName: finalName
    };

    const retakeTarget = activeRetakeTargetRef.current;
    const duplicate = retakeTarget ? null : findDuplicateInSession(resForSave);
    if (duplicate) {
      pendingLiveCameraSaveRef.current = false;
      hasPendingValidationErrorRef.current = false;
      setActiveSavedRecordId(duplicate.id);
      activeSavedRecordIdRef.current = duplicate.id;
      activeSavedTimestampRef.current = duplicate.timestamp;
      lastSavedClassRef.current = duplicate.className || targetClass;
      setCameraFeedback({
        type: 'duplicate',
        title: isVi ? 'Bài này đã chấm rồi — không lưu lại!' : 'Already graded — duplicate skipped!',
        detail: `${duplicate.studentId ? `SBD ${duplicate.studentId}` : duplicate.studentName} • Mã ${duplicate.examCode} • ${duplicate.totalScore.toFixed(2)}đ`
      });
      setCameraStatus(`⏸ Đã chấm (${duplicate.totalScore.toFixed(2)}đ) — Đưa bài mới để quét tiếp`);
      playAudioFeedback('warning', soundEnabled);
      return;
    }

    const baseRecord = buildRecordFromResult(
      resForSave,
      finalName,
      `CAM_${Math.random().toString(36).substring(2, 6)}`
    );
    const record = applyRetakeTargetMetadata(baseRecord, retakeTarget);
    record.gradingStatus = 'ok';
    record.gradingError = undefined;
    record.sheetFingerprint = resForSave.sheetFingerprint;
    if (resForSave.cleanWarpedDataUrl) {
      record.hasCleanOriginal = true;
      void saveCleanSheetImage(record.id, resForSave.cleanWarpedDataUrl);
    }
    recentSavedSheetsRef.current = recentSavedSheetsRef.current.some(r => r.id === record.id)
      ? recentSavedSheetsRef.current.map(r => (r.id === record.id ? record : r))
      : [record, ...recentSavedSheetsRef.current].slice(0, 120);
    onSaveRecord(record);

    if (retakeTarget) {
      setRetakeTargetState(null);
      onClearRetakeTarget?.();
    }

    pendingLiveCameraSaveRef.current = false;
    hasPendingValidationErrorRef.current = false;
    lastDuplicateWarnKeyRef.current = null;
    setActiveSavedRecordId(record.id);
    activeSavedRecordIdRef.current = record.id;
    activeSavedTimestampRef.current = record.timestamp;
    lastSavedClassRef.current = record.className;
    upsertSessionReviewItem(record, resForSave, true);
    setStudentNameInput(record.studentName);
    setStudentIdInput(cleanedSbd);

    const sbdDisplay = cleanedSbd ? `SBD ${cleanedSbd}` : record.studentName;
    setCameraFeedback({
      type: 'success',
      title: retakeTarget
        ? isVi
          ? `Đã chụp lại & cập nhật: ${res.totalScore.toFixed(2)}đ`
          : `Retaken & updated: ${res.totalScore.toFixed(2)}`
        : isVi
          ? `Đã xác nhận & lưu: ${res.totalScore.toFixed(2)}đ`
          : `Confirmed & saved: ${res.totalScore.toFixed(2)}`,
      detail: `${sbdDisplay} • Mã ${res.examCode} — Đưa bài khác vào để tự quét tiếp`
    });
    setCameraStatus(`⏸ Đã lưu (${res.totalScore.toFixed(2)}đ) — Đưa bài khác vào để chấm tiếp`);
    playAudioFeedback('success', soundEnabled);
  };

  // Process a live camera snapshot: auto-grade, validate Exam Code & SBD, check duplicate, save if valid, and pause on result
  const processCapturedCameraFrame = (
    snapCanvas: HTMLCanvasElement,
    mode: 'auto' | 'manual',
    hintQuad?: [Point, Point, Point, Point],
    signatureAtPause?: Int16Array | null
  ) => {
    if (!activeSession) return;
    if (!classNameInputRef.current.trim()) {
      setCameraStatus('⚠️ Chọn 1 Lớp ở thanh trên để lưu kết quả!');
      return;
    }
    try {
      const retakeTarget = activeRetakeTargetRef.current;
      const targetClass = retakeTarget?.className || classNameInputRef.current.trim();
      const existingCount = recordsRef.current.filter(
        r => r.sessionId === activeSession.id && (!targetClass || r.className === targetClass)
      ).length;
      const suggestedLabel = retakeTarget?.studentName || `Học sinh #${existingCount + 1}`;
      const graded = gradeImageElement(
        snapCanvas,
        suggestedLabel,
        undefined,
        hintQuad,
        mode === 'auto'
      );
      if (!graded) {
        if (mode === 'manual') {
          const errMsg = 'Không nhận diện được đủ 4 mốc góc đen trên phiếu (ảnh mờ hoặc thiếu góc).';
          const fallbackImg = createErrorFallbackImage(snapCanvas, 'KHÔNG NHẬN DIỆN ĐƯỢC 4 MỐC GÓC', errMsg);
          setFailedCaptureDataUrl(fallbackImg);
          setFailedCaptureMessage(errMsg);
          setFailedCaptureSuggestedName(suggestedLabel);
          setCameraFeedback({
            type: 'error',
            title: '❌ Chưa nhận diện được 4 mốc góc!',
            detail: 'Bấm "Chụp lại" hoặc chọn "Lưu bài lỗi (chấm sau)" để giữ STT.'
          });
          setCameraStatus('⚠️ Không thấy đủ 4 mốc góc — Chỉnh phiếu hoặc lưu bài lỗi');
          playAudioFeedback('error', soundEnabled);
        }
        return;
      }

      setFailedCaptureDataUrl(null);
      setFailedCaptureMessage(null);

      if (graded.hasFilledSbd && graded.studentId) {
        graded.studentName = `HS SBD ${graded.studentId}`;
      }

      const hasExamErr = Boolean(graded.examCodeStatus && graded.examCodeStatus !== 'valid');
      const hasSbdErr = hasSbdValidationError(graded.sbdStatus);

      // If Exam Code or SBD is missing / invalid / ambiguous: PAUSE, HOLD auto-save, ALERT with text + sound!
      if (hasExamErr || hasSbdErr) {
        pausedQuadSignatureRef.current = signatureAtPause || null;
        pausedAtRef.current = Date.now();
        sheetRemovedCountRef.current = 0;
        sheetChangedCountRef.current = 0;
        cameraScanPhaseRef.current = 'paused_result';
        setCameraScanPhase('paused_result');
        setCameraViewModeSynced('result');

        hasPendingValidationErrorRef.current = true;
        pendingLiveCameraSaveRef.current = true;
        if (!retakeTarget) {
          setActiveSavedRecordId(null);
          activeSavedRecordIdRef.current = null;
          activeSavedTimestampRef.current = null;
        }
        setCurrentResult(graded);
        if (!hasExamErr && answerKeys[graded.examCode]) {
          setSelectedExamCode(graded.examCode);
        }
        setStudentNameInput(retakeTarget?.studentName || graded.studentName);
        setStudentIdInput(graded.studentId || '');

        const issues: string[] = [];
        if (hasExamErr && graded.examCodeError) issues.push(graded.examCodeError);
        if (hasSbdErr && graded.sbdError) issues.push(graded.sbdError);

        setCameraFeedback({
          type: hasExamErr ? 'error' : 'warning',
          title:
            hasExamErr && hasSbdErr
              ? '⚠️ LỖI MÃ ĐỀ & SỐ BÁO DANH — Chưa lưu bài!'
              : hasExamErr
                ? '❌ LỖI MÃ ĐỀ — Chưa chấm & chưa lưu bài!'
                : `⚠️ THIẾU SỐ BÁO DANH (${graded.totalScore.toFixed(2)}đ) — Chờ xác nhận SBD!`,
          detail: issues.join(' • ')
        });
        setCameraStatus(
          hasExamErr
            ? '🛑 Dừng quét: Lỗi Mã đề — Chọn lại mã đề, chụp lại hoặc lưu bài lỗi'
            : '⚠️ Dừng quét: Thiếu SBD — Nhập hoặc chạm vòng tô SBD'
        );
        playAudioFeedback(hasExamErr ? 'error' : 'warning', soundEnabled);
        return;
      }

      const duplicate = retakeTarget ? null : findDuplicateInSession(graded);
      if (duplicate) {
        const dupKey = duplicate.id || duplicate.studentId || duplicate.sheetFingerprint || 'dup';
        const sbdLabel = duplicate.studentId ? `SBD ${duplicate.studentId}` : duplicate.studentName;
        const msgTitle = isVi
          ? `Bài này đã chấm rồi — không lưu lại!`
          : `Already graded — duplicate skipped!`;
        const msgDetail = `${sbdLabel} • Mã ${duplicate.examCode} • ${duplicate.totalScore.toFixed(2)}đ (lưu lúc ${duplicate.timestamp})`;

        setCameraFeedback({
          type: 'duplicate',
          title: msgTitle,
          detail: msgDetail
        });
        setCameraStatus(`⏸ Đã chấm (${duplicate.totalScore.toFixed(2)}đ) — Đưa bài mới hoặc bấm Chụp lại bài này`);

        // Pause scanning & show graded result in viewfinder
        pausedQuadSignatureRef.current = signatureAtPause || null;
        pausedAtRef.current = Date.now();
        sheetRemovedCountRef.current = 0;
        sheetChangedCountRef.current = 0;
        hasPendingValidationErrorRef.current = false;
        pendingLiveCameraSaveRef.current = false;
        cameraScanPhaseRef.current = 'paused_result';
        setCameraScanPhase('paused_result');
        setCameraViewModeSynced('result');

        setActiveSavedRecordId(duplicate.id);
        activeSavedRecordIdRef.current = duplicate.id;
        activeSavedTimestampRef.current = duplicate.timestamp;
        lastSavedClassRef.current = duplicate.className || targetClass;
        upsertSessionReviewItem(duplicate, graded, true);
        setCurrentResult(graded);
        setSelectedExamCode(graded.examCode);
        setStudentNameInput(duplicate.studentName || graded.studentName);
        setStudentIdInput(duplicate.studentId || graded.studentId || '');

        if (mode === 'manual' || lastDuplicateWarnKeyRef.current !== dupKey) {
          lastDuplicateWarnKeyRef.current = dupKey;
          playAudioFeedback('warning', soundEnabled);
        }
        return;
      }

      // New valid sheet or Retake overwrite -> Save automatically!
      const baseRecord = buildRecordFromResult(
        graded,
        graded.studentName,
        `CAM_${Math.random().toString(36).substring(2, 6)}`
      );
      const record = applyRetakeTargetMetadata(baseRecord, retakeTarget);
      record.gradingStatus = 'ok';
      record.gradingError = undefined;
      record.sheetFingerprint = graded.sheetFingerprint;
      if (graded.cleanWarpedDataUrl) {
        record.hasCleanOriginal = true;
        void saveCleanSheetImage(record.id, graded.cleanWarpedDataUrl);
      }

      recentSavedSheetsRef.current = recentSavedSheetsRef.current.some(r => r.id === record.id)
        ? recentSavedSheetsRef.current.map(r => (r.id === record.id ? record : r))
        : [record, ...recentSavedSheetsRef.current].slice(0, 120);
      onSaveRecord(record);

      if (retakeTarget) {
        setRetakeTargetState(null);
        onClearRetakeTarget?.();
      }

      lastDuplicateWarnKeyRef.current = null;
      hasPendingValidationErrorRef.current = false;
      pendingLiveCameraSaveRef.current = false;
      setActiveSavedRecordId(record.id);
      activeSavedRecordIdRef.current = record.id;
      activeSavedTimestampRef.current = record.timestamp;
      lastSavedClassRef.current = record.className;
      upsertSessionReviewItem(record, graded, true);
      setCurrentResult(graded);
      setSelectedExamCode(graded.examCode);
      setStudentNameInput(record.studentName);
      setStudentIdInput(graded.studentId || '');

      // Pause scanning & display graded result directly on viewfinder until next sheet is presented
      pausedQuadSignatureRef.current = signatureAtPause || null;
      pausedAtRef.current = Date.now();
      sheetRemovedCountRef.current = 0;
      sheetChangedCountRef.current = 0;
      cameraScanPhaseRef.current = 'paused_result';
      setCameraScanPhase('paused_result');
      setCameraViewModeSynced('result');

      const sbdDisplay = graded.hasFilledSbd && graded.studentId ? `SBD ${graded.studentId}` : record.studentName;
      setCameraFeedback({
        type: 'success',
        title: retakeTarget
          ? isVi
            ? `Đã chụp lại & cập nhật đè: ${graded.totalScore.toFixed(2)}đ`
            : `Retaken & updated: ${graded.totalScore.toFixed(2)}`
          : isVi
            ? `Đã chấm & lưu: ${graded.totalScore.toFixed(2)}đ`
            : `Auto-graded & saved: ${graded.totalScore.toFixed(2)}`,
        detail: `${sbdDisplay} • Mã ${graded.examCode} — Rút hoặc đưa bài khác vào để tự quét tiếp`
      });
      setCameraStatus(`⏸ Đã dừng quét (${graded.totalScore.toFixed(2)}đ) — Đưa bài khác vào để chấm tiếp`);
      playAudioFeedback('success', soundEnabled);
    } catch (err) {
      console.warn('Live camera grade error:', err);
      playAudioFeedback('error', soundEnabled);
    }
  };

  liveLoopHandlerRef.current = processCapturedCameraFrame;

  // Camera Live Animation Loop
  const renderLiveCameraLoop = () => {
    if (!isCameraActiveRef.current) {
      cameraAnimIdRef.current = null;
      return;
    }
    const video = videoRef.current;
    const canvas = liveOverlayCanvasRef.current;
    if (!video || !canvas) {
      cameraAnimIdRef.current = requestAnimationFrame(renderLiveCameraLoop);
      return;
    }

    if (video.readyState >= 2 && video.videoWidth > 0) {
      const vw = video.videoWidth;
      const vh = video.videoHeight;

      const streamRatio = vw / vh;
      if (Math.abs(streamRatio - videoAspectRatioRef.current) > 0.05) {
        videoAspectRatioRef.current = streamRatio;
        setVideoAspectRatio(streamRatio);
      }

      if (canvas.width !== vw || canvas.height !== vh) {
        canvas.width = vw;
        canvas.height = vh;
      }

      // Persistent small offscreen canvas to avoid GC churn
      if (!cameraOffscreenCanvasRef.current) {
        cameraOffscreenCanvasRef.current = document.createElement('canvas');
        cameraOffscreenCtxRef.current = cameraOffscreenCanvasRef.current.getContext('2d', { willReadFrequently: true });
      }
      const offCanvas = cameraOffscreenCanvasRef.current;
      const offCtx = cameraOffscreenCtxRef.current;

      const scale = Math.min(1, 640 / vw);
      const targetW = Math.round(vw * scale);
      const targetH = Math.round(vh * scale);
      if (offCanvas.width !== targetW || offCanvas.height !== targetH) {
        offCanvas.width = targetW;
        offCanvas.height = targetH;
      }

      const now = Date.now();
      const liveSens = activeTemplate?.cameraSensitivity || getSavedCameraSensitivity();

      // STATE 1: PAUSED AFTER GRADING — Monitor quietly for sheet removal or new sheet replacement
      // (Hold pause locked whenever an unresolved Exam Code / SBD validation error is active!)
      if (cameraScanPhaseRef.current === 'paused_result') {
        if (
          !hasPendingValidationErrorRef.current &&
          offCtx &&
          now - lastMarkerCheckTimeRef.current >= 240 &&
          now - pausedAtRef.current >= 1400
        ) {
          lastMarkerCheckTimeRef.current = now;
          offCtx.drawImage(video, 0, 0, targetW, targetH);
          const rawQuad = find4CornerMarkers(offCtx, targetW, targetH, liveSens.cornerThreshold);

          if (!rawQuad) {
            sheetRemovedCountRef.current += 1;
            sheetChangedCountRef.current = 0;
            if (sheetRemovedCountRef.current >= 3) {
              resumeCameraScanning();
            }
          } else {
            sheetRemovedCountRef.current = 0;
            if (pausedQuadSignatureRef.current) {
              const curSig = computeQuadContentSignature(offCtx, targetW, targetH, rawQuad);
              const mad = compareQuadSignatures(curSig, pausedQuadSignatureRef.current);
              if (mad >= 18) {
                sheetChangedCountRef.current += 1;
                if (sheetChangedCountRef.current >= 3) {
                  resumeCameraScanning();
                }
              } else {
                sheetChangedCountRef.current = 0;
              }
            }
          }
        }
        cameraAnimIdRef.current = requestAnimationFrame(renderLiveCameraLoop);
        return;
      }

      // STATE 2: ACTIVE SCANNING — Detect 4 corners, draw overlay, and capture when genuinely steady
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, vw, vh);
        const cooldownElapsed = now - lastAutoCaptureAtRef.current >= 2200;
        const resumeGraceElapsed = now - resumedAtRef.current >= 650;
        const readyForStability = cooldownElapsed && resumeGraceElapsed;

        // Throttle marker detection to ~9 FPS (every 110ms)
        if (offCtx && now - lastMarkerCheckTimeRef.current >= 110) {
          lastMarkerCheckTimeRef.current = now;
          offCtx.drawImage(video, 0, 0, targetW, targetH);
          const rawQuad = find4CornerMarkers(offCtx, targetW, targetH, liveSens.cornerThreshold);

          if (rawQuad) {
            lastDetectedRawQuadRef.current = rawQuad;
            lastDetectedQuadRef.current = {
              tl: { x: rawQuad[0].x / scale, y: rawQuad[0].y / scale },
              tr: { x: rawQuad[1].x / scale, y: rawQuad[1].y / scale },
              br: { x: rawQuad[2].x / scale, y: rawQuad[2].y / scale },
              bl: { x: rawQuad[3].x / scale, y: rawQuad[3].y / scale }
            };

            const prevPts = prevQuadRef.current;
            if (readyForStability && prevPts && prevPts.length === 4) {
              const maxDelta = Math.max(
                Math.hypot(rawQuad[0].x - prevPts[0].x, rawQuad[0].y - prevPts[0].y),
                Math.hypot(rawQuad[1].x - prevPts[1].x, rawQuad[1].y - prevPts[1].y),
                Math.hypot(rawQuad[2].x - prevPts[2].x, rawQuad[2].y - prevPts[2].y),
                Math.hypot(rawQuad[3].x - prevPts[3].x, rawQuad[3].y - prevPts[3].y)
              );
              if (maxDelta < 12) {
                stableQuadCountRef.current += 1;
              } else {
                stableQuadCountRef.current = 1;
              }
            } else {
              stableQuadCountRef.current = readyForStability ? 1 : 0;
            }
            prevQuadRef.current = rawQuad.map(p => ({ x: p.x, y: p.y }));
            lastNoQuadAtRef.current = 0;
          } else {
            lastDetectedRawQuadRef.current = null;
            lastDetectedQuadRef.current = null;
            stableQuadCountRef.current = 0;
            prevQuadRef.current = null;
            if (lastNoQuadAtRef.current === 0) {
              lastNoQuadAtRef.current = now;
            } else if (now - lastNoQuadAtRef.current > 700) {
              lastDuplicateWarnKeyRef.current = null;
            }
          }
        }

        const quad = lastDetectedQuadRef.current;
        if (quad) {
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = Math.max(4, Math.round(vw / 240));
          ctx.beginPath();
          ctx.moveTo(quad.tl.x, quad.tl.y);
          ctx.lineTo(quad.tr.x, quad.tr.y);
          ctx.lineTo(quad.br.x, quad.br.y);
          ctx.lineTo(quad.bl.x, quad.bl.y);
          ctx.closePath();
          ctx.stroke();

          const dotR = Math.max(8, Math.round(vw / 120));
          [quad.tl, quad.tr, quad.br, quad.bl].forEach(pt => {
            ctx.fillStyle = '#22c55e';
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();
          });

          if (autoCaptureEnabledRef.current) {
            // 6 consecutive steady checks (< 12px jitter, ~700ms) after settle -> crisp, blur-free capture
            if (stableQuadCountRef.current >= 6 && readyForStability && !isLiveCapturingRef.current) {
              isLiveCapturingRef.current = true;
              lastAutoCaptureAtRef.current = now;
              stableQuadCountRef.current = 0;

              let signatureAtPause: Int16Array | null = null;
              if (offCtx && lastDetectedRawQuadRef.current) {
                signatureAtPause = computeQuadContentSignature(
                  offCtx,
                  targetW,
                  targetH,
                  lastDetectedRawQuadRef.current
                );
              }
              const fullResQuad: [Point, Point, Point, Point] = [
                quad.tl,
                quad.tr,
                quad.br,
                quad.bl
              ];

              const snapCanvas = document.createElement('canvas');
              snapCanvas.width = vw;
              snapCanvas.height = vh;
              const snapCtx = snapCanvas.getContext('2d');
              if (snapCtx && liveLoopHandlerRef.current) {
                snapCtx.drawImage(video, 0, 0, vw, vh);
                liveLoopHandlerRef.current(snapCanvas, 'auto', fullResQuad, signatureAtPause);
              }
              isLiveCapturingRef.current = false;
            } else if (!readyForStability) {
              setCameraStatus('⏳ Đang ổn định khung hình — Căn phiếu ngay ngắn...');
            } else {
              setCameraStatus(`🟢 Giữ yên phiếu để lấy nét (${Math.min(stableQuadCountRef.current, 6)}/6)...`);
            }
          } else {
            setCameraStatus('🟢 Đã bắt 4 góc đen! Nhấn Chụp để chấm');
          }
        } else {
          // Draw cyan guide reticle
          const padX = vw * 0.08;
          const padY = vh * 0.1;
          const boxW = vw - padX * 2;
          const boxH = vh - padY * 2;

          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = Math.max(3, Math.round(vw / 300));
          const bLen = Math.max(26, Math.round(vw / 28));
          ctx.beginPath();
          ctx.moveTo(padX, padY + bLen); ctx.lineTo(padX, padY); ctx.lineTo(padX + bLen, padY);
          ctx.moveTo(padX + boxW - bLen, padY); ctx.lineTo(padX + boxW, padY); ctx.lineTo(padX + boxW, padY + bLen);
          ctx.moveTo(padX, padY + boxH - bLen); ctx.lineTo(padX, padY + boxH); ctx.lineTo(padX + bLen, padY + boxH);
          ctx.moveTo(padX + boxW - bLen, padY + boxH); ctx.lineTo(padX + boxW, padY + boxH); ctx.lineTo(padX + boxW, padY + boxH - bLen);
          ctx.stroke();

          setCameraStatus(
            autoCaptureEnabledRef.current
              ? 'Đưa phiếu 4 mốc đen vào khung...'
              : 'Căn 4 góc đen vào khung...'
          );
        }
      }
    }

    cameraAnimIdRef.current = requestAnimationFrame(renderLiveCameraLoop);
  };

  // Manual capture current frame from live camera (with duplicate check & auto-save)
  const captureLiveFrame = () => {
    if (videoRef.current) {
      const video = videoRef.current;
      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;
      const snapCanvas = document.createElement('canvas');
      snapCanvas.width = vw;
      snapCanvas.height = vh;
      const snapCtx = snapCanvas.getContext('2d');
      if (snapCtx) {
        snapCtx.drawImage(video, 0, 0, vw, vh);
        lastAutoCaptureAtRef.current = Date.now();
        let hintQuad: [Point, Point, Point, Point] | undefined;
        let signatureAtPause: Int16Array | null = null;
        const offCtx = cameraOffscreenCtxRef.current;
        const offCanvas = cameraOffscreenCanvasRef.current;
        let rawQuad = lastDetectedRawQuadRef.current;

        if (!rawQuad && offCtx && offCanvas && offCanvas.width > 0) {
          const liveSens = activeTemplate?.cameraSensitivity || getSavedCameraSensitivity();
          offCtx.drawImage(video, 0, 0, offCanvas.width, offCanvas.height);
          rawQuad = find4CornerMarkers(offCtx, offCanvas.width, offCanvas.height, liveSens.cornerThreshold);
          if (rawQuad) {
            const sc = offCanvas.width / vw;
            hintQuad = [
              { x: rawQuad[0].x / sc, y: rawQuad[0].y / sc },
              { x: rawQuad[1].x / sc, y: rawQuad[1].y / sc },
              { x: rawQuad[2].x / sc, y: rawQuad[2].y / sc },
              { x: rawQuad[3].x / sc, y: rawQuad[3].y / sc }
            ];
          }
        } else if (lastDetectedQuadRef.current) {
          const q = lastDetectedQuadRef.current;
          hintQuad = [q.tl, q.tr, q.br, q.bl];
        }

        if (offCtx && offCanvas && rawQuad) {
          signatureAtPause = computeQuadContentSignature(
            offCtx,
            offCanvas.width,
            offCanvas.height,
            rawQuad
          );
        }
        processCapturedCameraFrame(snapCanvas, 'manual', hintQuad, signatureAtPause);
      }
    }
  };

  // Shared Multi-page PDF & Image File Processor (used by both Local Upload and Google Drive Picker)
  const processExamFiles = async (files: File[], appendMode = false) => {
    if (!canGrade) {
      onRequireAuth?.();
      return;
    }
    stopCamera();
    if (files.length === 0) return;

    setIsProcessing(true);
    setBatchSummary(null);
    setProcessingMsg(
      isVi
        ? `Đang đọc ${files.length} tệp bài thi...`
        : `Reading ${files.length} exam file(s)...`
    );

    const existingQueue = appendMode && batchQueue.length > 0 ? [...batchQueue] : [];
    const baseStartIdx = existingQueue.length;
    const accumulatedQueue: BatchItem[] = [...existingQueue];
    let totalNewPages = 0;
    let firstNewLoaded = false;
    const fileErrors: string[] = [];

    if (!appendMode) {
      batchSavedMapRef.current = {};
      setSaveNotice(null);
    }

    try {
      for (let fIdx = 0; fIdx < files.length; fIdx++) {
        const file = files[fIdx];
        const hintExamCode = inferExamCodeFromFileName(file.name);
        const fileItems: BatchItem[] = [];

        try {
          if (await isPdfFile(file)) {
            setProcessingMsg(
              isVi
                ? `Đang mở tệp PDF (${fIdx + 1}/${files.length}): "${file.name}"...`
                : `Opening PDF (${fIdx + 1}/${files.length}): "${file.name}"...`
            );
            const pdfPages = await extractPagesFromPdf(file, (curr, total) => {
              setProcessingMsg(
                isVi
                  ? `Tệp ${fIdx + 1}/${files.length} ("${file.name}"): đang trích xuất trang ${curr}/${total}...`
                  : `File ${fIdx + 1}/${files.length} ("${file.name}"): extracting page ${curr}/${total}...`
              );
            });

            for (const page of pdfPages) {
              fileItems.push({
                name: page.name,
                dataUrl: page.dataUrl,
                sourceFileName: file.name,
                hintExamCode
              });
            }
          } else {
            // Regular image file
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = ev => resolve(ev.target?.result as string);
              reader.onerror = () => reject(new Error(`Không thể đọc ảnh "${file.name}"`));
              reader.readAsDataURL(file);
            });
            fileItems.push({
              name: file.name.replace(/\.[^/.]+$/, ''),
              dataUrl,
              sourceFileName: file.name,
              hintExamCode
            });
          }

          if (fileItems.length > 0) {
            accumulatedQueue.push(...fileItems);
            totalNewPages += fileItems.length;
            const snapshotQueue = [...accumulatedQueue];
            setBatchQueue(snapshotQueue);

            if (!firstNewLoaded) {
              firstNewLoaded = true;
              const startIdx = appendMode ? baseStartIdx : 0;
              setBatchIdx(startIdx);
              loadBatchItem(startIdx, snapshotQueue);
            }
          }
        } catch (fileErr: any) {
          console.error(`Error extracting file "${file.name}":`, fileErr);
          fileErrors.push(`"${file.name}": ${fileErr?.message || fileErr}`);
        }
      }

      if (totalNewPages > 0) {
        playAudioFeedback('success', soundEnabled);
      }

      if (fileErrors.length > 0) {
        appAlert(
          isVi
            ? `Không thể trích xuất ${fileErrors.length} tệp:\n${fileErrors.join('\n')}`
            : `Failed to extract ${fileErrors.length} file(s):\n${fileErrors.join('\n')}`,
          'error',
          isVi ? 'Lỗi đọc tệp bài thi' : 'File Extraction Error'
        );
      } else if (totalNewPages === 0) {
        appAlert(
          isVi
            ? 'Không trích xuất được trang bài làm nào từ tệp đã chọn.'
            : 'No exam sheet pages were extracted from the selected files.',
          'warning'
        );
      }
    } catch (err: any) {
      console.error('File upload error:', err);
      appAlert(isVi ? `Lỗi khi đọc file: ${err?.message || err}` : `Error reading file: ${err?.message || err}`, 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  // Multi-page PDF & Image File Upload Handler (supports multiple PDFs at once & appending)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, appendMode = false) => {
    const files = Array.from(e.target.files || []);
    if (e.target) {
      e.target.value = '';
    }
    if (files.length === 0) return;
    await processExamFiles(files, appendMode);
  };

  const loadBatchItem = (idx: number, queue = batchQueue) => {
    if (idx < 0 || idx >= queue.length) return;
    setBatchIdx(idx);
    const item = queue[idx];
    const savedMeta = batchSavedMapRef.current[idx];
    const currentCls = classNameInputRef.current.trim().toLowerCase();
    const matchingSaved =
      savedMeta && (!currentCls || savedMeta.className.trim().toLowerCase() === currentCls)
        ? savedMeta
        : undefined;
    const img = new Image();
    img.onload = () => {
      processImageSource(img, item.name, item.hintExamCode, matchingSaved);
    };
    img.onerror = () => {
      appToast(
        isVi ? `Không thể hiển thị trang "${item.name}".` : `Failed to load page "${item.name}".`,
        'error'
      );
    };
    img.src = item.dataUrl;
  };

  // Build GradedRecord directly from a computed OMRGradingResult (safe for synchronous batch loops)
  const buildRecordFromResult = (graded: OMRGradingResult, studentNameOverride?: string, uniqueSuffix?: string): GradedRecord => {
    const rawCandidateName = (studentNameOverride ?? graded.studentName).trim() || 'Học sinh';
    const finalClass = classNameInputRef.current.trim() || 'Chưa rõ lớp';
    const rosterMatch = sessionRoster?.length
      ? matchStudentFromRoster(sessionRoster, graded.studentId, finalClass)
      : null;
    const finalStudentName =
      rosterMatch && isGenericStudentName(rawCandidateName) ? rosterMatch.name : rawCandidateName;
    const suffix = uniqueSuffix || Math.random().toString(36).substring(2, 6);

    return {
      id: `REC_${Date.now()}_${suffix}`,
      timestamp: new Date().toLocaleString('vi-VN'),
      sessionId: activeSession?.id || '',
      sessionName: activeSession?.name || '',
      studentName: finalStudentName,
      studentId: graded.studentId || '',
      className: finalClass,
      examCode: graded.examCode,
      scoreP1: graded.scoreP1,
      scoreP2: graded.scoreP2,
      scoreP3: graded.scoreP3,
      scoreP4: graded.scoreP4,
      totalScore: graded.totalScore,
      annotatedImgData: graded.annotatedDataUrl,
      breakdownP1: graded.p1Results,
      breakdownP2: graded.p2Results,
      breakdownP3: graded.p3Results,
      breakdownP4: graded.p4Results,
      syncedToCloud: false,
      sheetFingerprint: graded.sheetFingerprint,
      ...(graded.hasDoubtfulMarks ? { hasDoubtfulMarks: true } : {}),
      ...(graded.hasMultipleMarks ? { hasMultipleMarks: true } : {}),
      ...(graded.cleanWarpedDataUrl ? { hasCleanOriginal: true } : {})
    };
  };

  // Batch grade all pages in queue sequentially without stale React state closures
  const handleBatchGradeAll = async () => {
    if (!canGrade) {
      onRequireAuth?.();
      return;
    }
    if (batchQueue.length === 0 || isBatchRunning) return;
    if (!(await requireReadyToGrade())) return;
    setIsBatchRunning(true);
    setIsProcessing(true);
    setBatchSummary(null);
    batchCancelRef.current = false;

    const codeCounts: Record<string, number> = {};
    let gradedCount = 0;
    let errorSavedCount = 0;
    const errorPages: number[] = [];
    const sbdWarningPages: number[] = [];
    const targetClass = classNameInputRef.current.trim() || 'Chưa rõ lớp';

    try {
      for (let i = 0; i < batchQueue.length; i++) {
        if (batchCancelRef.current) break;

        setBatchIdx(i);
        const item = batchQueue[i];
        setProcessingMsg(
          isVi
            ? `Đang chấm tự động (${i + 1}/${batchQueue.length}): ${item.name}...`
            : `Auto-grading (${i + 1}/${batchQueue.length}): ${item.name}...`
        );

        const img = await new Promise<HTMLImageElement | null>((resolve) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = () => resolve(null);
          image.src = item.dataUrl;
        });

        const existingBatchSaved = batchSavedMapRef.current[i];

        if (!img) {
          const errRec = buildErrorRecord({
            suggestedName: item.name,
            errorReason: `Không đọc được ảnh trang ${i + 1} (${item.name}).`,
            rawSource: null,
            uniqueSuffix: `BERR_${i}`,
            retakeTarget:
              existingBatchSaved && existingBatchSaved.className.trim().toLowerCase() === targetClass.toLowerCase()
                ? recordsRef.current.find(r => r.id === existingBatchSaved.id) || null
                : null
          });
          errRec.className = targetClass;
          batchSavedMapRef.current[i] = { id: errRec.id, timestamp: errRec.timestamp, className: errRec.className };
          recentSavedSheetsRef.current = recentSavedSheetsRef.current.some(r => r.id === errRec.id)
            ? recentSavedSheetsRef.current.map(r => (r.id === errRec.id ? errRec : r))
            : [errRec, ...recentSavedSheetsRef.current].slice(0, 120);
          upsertSessionReviewItem(errRec, undefined, false);
          onSaveRecord(errRec);
          errorSavedCount++;
          errorPages.push(i + 1);
          await new Promise((r) => setTimeout(r, 20));
          continue;
        }

        const graded = gradeImageElement(img, item.name, item.hintExamCode);
        if (!graded) {
          const errRec = buildErrorRecord({
            suggestedName: item.name,
            errorReason: `Trang ${i + 1}: Không nhận diện được đủ 4 mốc góc đen trên phiếu.`,
            rawSource: img,
            uniqueSuffix: `BMK_${i}`,
            retakeTarget:
              existingBatchSaved && existingBatchSaved.className.trim().toLowerCase() === targetClass.toLowerCase()
                ? recordsRef.current.find(r => r.id === existingBatchSaved.id) || null
                : null
          });
          errRec.className = targetClass;
          batchSavedMapRef.current[i] = { id: errRec.id, timestamp: errRec.timestamp, className: errRec.className };
          recentSavedSheetsRef.current = recentSavedSheetsRef.current.some(r => r.id === errRec.id)
            ? recentSavedSheetsRef.current.map(r => (r.id === errRec.id ? errRec : r))
            : [errRec, ...recentSavedSheetsRef.current].slice(0, 120);
          upsertSessionReviewItem(errRec, undefined, false);
          onSaveRecord(errRec);
          errorSavedCount++;
          errorPages.push(i + 1);
          await new Promise((r) => setTimeout(r, 20));
          continue;
        }

        const hasExamErr = Boolean(graded.examCodeStatus && graded.examCodeStatus !== 'valid');
        const hasSbdErr = hasSbdValidationError(graded.sbdStatus);

        // Update preview state for live visual feedback
        setCurrentResult(graded);
        setStudentNameInput(item.name);
        if (!hasExamErr && answerKeys[graded.examCode]) {
          setSelectedExamCode(graded.examCode);
        }
        setStudentIdInput(graded.studentId || '');

        // Save errored exam-code sheets with gradingStatus: 'error' at their exact position instead of skipping!
        if (hasExamErr) {
          const errReason =
            graded.examCodeError || `Trang ${i + 1}: Không nhận diện được Mã đề hợp lệ.`;
          const errRec = buildErrorRecord({
            suggestedName: item.name,
            errorReason: errReason,
            graded,
            uniqueSuffix: `BEX_${i}`,
            retakeTarget:
              existingBatchSaved && existingBatchSaved.className.trim().toLowerCase() === targetClass.toLowerCase()
                ? recordsRef.current.find(r => r.id === existingBatchSaved.id) || null
                : null
          });
          errRec.className = targetClass;
          if (graded.cleanWarpedDataUrl) {
            errRec.hasCleanOriginal = true;
            void saveCleanSheetImage(errRec.id, graded.cleanWarpedDataUrl);
          }
          batchSavedMapRef.current[i] = { id: errRec.id, timestamp: errRec.timestamp, className: errRec.className };
          recentSavedSheetsRef.current = recentSavedSheetsRef.current.some(r => r.id === errRec.id)
            ? recentSavedSheetsRef.current.map(r => (r.id === errRec.id ? errRec : r))
            : [errRec, ...recentSavedSheetsRef.current].slice(0, 120);
          upsertSessionReviewItem(errRec, graded, false);
          onSaveRecord(errRec);
          errorSavedCount++;
          errorPages.push(i + 1);
          await new Promise((r) => setTimeout(r, 20));
          continue;
        }

        if (hasSbdErr) {
          sbdWarningPages.push(i + 1);
        }

        const existingDup = existingBatchSaved ? null : findDuplicateInSession(graded);
        const record = buildRecordFromResult(graded, item.name, `${i}_${Math.random().toString(36).substring(2, 5)}`);
        if (existingBatchSaved && existingBatchSaved.className.trim().toLowerCase() === targetClass.toLowerCase()) {
          record.id = existingBatchSaved.id;
          record.timestamp = existingBatchSaved.timestamp;
        } else if (existingDup) {
          record.id = existingDup.id;
          record.timestamp = existingDup.timestamp;
        }
        record.className = targetClass;
        record.gradingStatus = 'ok';
        record.gradingError = undefined;
        if (graded.cleanWarpedDataUrl) {
          record.hasCleanOriginal = true;
          void saveCleanSheetImage(record.id, graded.cleanWarpedDataUrl);
        }
        batchSavedMapRef.current[i] = {
          id: record.id,
          timestamp: record.timestamp,
          className: record.className
        };
        recentSavedSheetsRef.current = recentSavedSheetsRef.current.some(r => r.id === record.id)
          ? recentSavedSheetsRef.current.map(r => (r.id === record.id ? record : r))
          : [record, ...recentSavedSheetsRef.current].slice(0, 120);
        setActiveSavedRecordId(record.id);
        activeSavedRecordIdRef.current = record.id;
        activeSavedTimestampRef.current = record.timestamp;
        lastSavedClassRef.current = record.className;
        upsertSessionReviewItem(record, graded, false);
        onSaveRecord(record);

        gradedCount++;
        codeCounts[graded.examCode] = (codeCounts[graded.examCode] || 0) + 1;

        // Yield 1 tick so React renders progress & keeps UI responsive
        await new Promise((r) => setTimeout(r, 20));
      }

      const breakdownText = Object.entries(codeCounts)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, cnt]) => `Mã ${code}: ${cnt}`)
        .join(' • ');

      const issueParts: string[] = [];
      if (errorPages.length > 0) {
        issueParts.push(
          `⚠️ Đã lưu ${errorSavedCount} bài ở trạng thái LỖI để giữ đúng STT (trang ${errorPages.join(', ')}) — xem/chụp lại trong Sổ Điểm`
        );
      }
      if (sbdWarningPages.length > 0) {
        issueParts.push(
          `⚠️ ${sbdWarningPages.length} bài thiếu/chưa tô SBD (trang ${sbdWarningPages.join(', ')})`
        );
      }

      const totalProcessed = gradedCount + errorSavedCount;
      setBatchSummary(
        isVi
          ? `Đã lưu đủ ${totalProcessed}/${batchQueue.length} bài (đạt: ${gradedCount}${breakdownText ? ` • ${breakdownText}` : ''})${issueParts.length > 0 ? ` • ${issueParts.join(' • ')}` : ''}.`
          : `Saved ${totalProcessed}/${batchQueue.length} sheets (${gradedCount} graded, ${errorSavedCount} flagged error).`
      );

      if (errorPages.length > 0) {
        playAudioFeedback('error', soundEnabled);
        loadBatchItem(errorPages[0] - 1);
      } else if (sbdWarningPages.length > 0) {
        playAudioFeedback('warning', soundEnabled);
        loadBatchItem(sbdWarningPages[0] - 1);
      } else {
        playAudioFeedback('success', soundEnabled);
      }
    } finally {
      setIsBatchRunning(false);
      setIsProcessing(false);
    }
  };

  // Helper to update an already-saved record in place whenever user edits answers/name/SBD/class
  const persistEditedRecord = (
    res: OMRGradingResult,
    overrides?: { studentName?: string; studentId?: string; className?: string }
  ) => {
    const existingId = activeSavedRecordIdRef.current;
    if (!existingId || !activeSession) return;

    const finalStudentName = (overrides?.studentName ?? studentNameInput).trim() || res.studentName || 'Học sinh';
    const finalStudentId = (overrides?.studentId ?? studentIdInput).trim() || res.studentId || '';
    const finalClass = (overrides?.className ?? classNameInputRef.current).trim() || 'Chưa rõ lớp';
    const hasExamErr = Boolean(res.examCodeStatus && res.examCodeStatus !== 'valid');

    const updatedRecord: GradedRecord = {
      id: existingId,
      timestamp: activeSavedTimestampRef.current || new Date().toLocaleString('vi-VN'),
      sessionId: activeSession.id,
      sessionName: activeSession.name,
      studentName: finalStudentName,
      studentId: finalStudentId,
      className: finalClass,
      examCode: res.examCode,
      scoreP1: hasExamErr ? 0 : res.scoreP1,
      scoreP2: hasExamErr ? 0 : res.scoreP2,
      scoreP3: hasExamErr ? undefined : res.scoreP3,
      scoreP4: hasExamErr ? undefined : res.scoreP4,
      totalScore: hasExamErr ? 0 : res.totalScore,
      annotatedImgData: res.annotatedDataUrl,
      breakdownP1: res.p1Results,
      breakdownP2: res.p2Results,
      breakdownP3: res.p3Results,
      breakdownP4: res.p4Results,
      syncedToCloud: false,
      driveFileId: undefined,
      sheetFingerprint: res.sheetFingerprint,
      gradingStatus: hasExamErr ? 'error' : 'ok',
      gradingError: hasExamErr ? (res.examCodeError || 'Mã đề không hợp lệ') : undefined,
      ...(res.hasDoubtfulMarks ? { hasDoubtfulMarks: true } : {}),
      ...(res.hasMultipleMarks ? { hasMultipleMarks: true } : {}),
      ...(res.cleanWarpedDataUrl ? { hasCleanOriginal: true } : {})
    };
    if (res.cleanWarpedDataUrl) {
      void saveCleanSheetImage(updatedRecord.id, res.cleanWarpedDataUrl);
    }

    recentSavedSheetsRef.current = recentSavedSheetsRef.current.some(r => r.id === existingId)
      ? recentSavedSheetsRef.current.map(r => (r.id === existingId ? updatedRecord : r))
      : [updatedRecord, ...recentSavedSheetsRef.current].slice(0, 120);
    lastSavedClassRef.current = updatedRecord.className;

    if (sessionReviewItemsRef.current.some(it => it.recordId === existingId)) {
      upsertSessionReviewItem(updatedRecord, res, false);
    }

    onSaveRecord(updatedRecord);
  };

  // Explicit helper to save the current failed/unrecognized sheet into Sổ Điểm with gradingStatus: 'error'
  const handleSaveAsErrorRecord = async (overrideReason?: string): Promise<boolean> => {
    if (!canGrade) {
      onRequireAuth?.();
      return false;
    }
    if (!activeSession) return false;
    if (!requireClassName()) return false;

    const retakeTarget = activeRetakeTargetRef.current;
    const reason =
      overrideReason ||
      failedCaptureMessage ||
      currentResult?.examCodeError ||
      'Không nhận diện được Mã đề hoặc thiếu 4 mốc góc.';

    const suggested =
      studentNameInput.trim() ||
      retakeTarget?.studentName ||
      failedCaptureSuggestedName ||
      currentResult?.studentName ||
      `Học sinh (Lỗi)`;

    const errRecord = buildErrorRecord({
      suggestedName: suggested,
      errorReason: reason,
      graded: currentResult,
      retakeTarget:
        retakeTarget ||
        (activeSavedRecordIdRef.current
          ? recordsRef.current.find(r => r.id === activeSavedRecordIdRef.current) || null
          : null)
    });
    if (!errRecord.annotatedImgData && failedCaptureDataUrl) {
      errRecord.annotatedImgData = failedCaptureDataUrl;
    }

    recentSavedSheetsRef.current = recentSavedSheetsRef.current.some(r => r.id === errRecord.id)
      ? recentSavedSheetsRef.current.map(r => (r.id === errRecord.id ? errRecord : r))
      : [errRecord, ...recentSavedSheetsRef.current].slice(0, 120);

    setActiveSavedRecordId(errRecord.id);
    activeSavedRecordIdRef.current = errRecord.id;
    activeSavedTimestampRef.current = errRecord.timestamp;
    lastSavedClassRef.current = errRecord.className;
    if (batchQueue.length > 0) {
      batchSavedMapRef.current[batchIdx] = {
        id: errRecord.id,
        timestamp: errRecord.timestamp,
        className: errRecord.className
      };
    }

    if (currentResult?.cleanWarpedDataUrl) {
      errRecord.hasCleanOriginal = true;
      void saveCleanSheetImage(errRecord.id, currentResult.cleanWarpedDataUrl);
    }
    upsertSessionReviewItem(errRecord, currentResult || undefined, true);
    onSaveRecord(errRecord);

    if (retakeTarget) {
      setRetakeTargetState(null);
      onClearRetakeTarget?.();
    }
    setFailedCaptureDataUrl(null);
    setFailedCaptureMessage(null);
    pendingLiveCameraSaveRef.current = false;
    hasPendingValidationErrorRef.current = false;

    setSaveNotice(
      isVi
        ? `⚠️ Đã lưu "${errRecord.studentName}" ở trạng thái LỖI vào Sổ Điểm (giữ nguyên vị trí STT để chụp lại hoặc phúc khảo sau).`
        : `Saved "${errRecord.studentName}" as error record.`
    );
    appToast(
      isVi ? 'Đã lưu bài lỗi vào Sổ Điểm để kiểm tra sau!' : 'Saved error record to roster.',
      'warning',
      3500
    );

    if (isCameraActive) {
      setCameraFeedback({
        type: 'warning',
        title: '⚠️ Đã lưu bài lỗi vào Sổ Điểm!',
        detail: `${errRecord.studentName} • Đưa bài tiếp theo vào để chấm tiếp`
      });
      setCameraStatus('⏸ Đã lưu bài lỗi — Đưa bài khác vào để quét tiếp');
    }
    return true;
  };

  // Save current record to class roster (allows explicit save as error record when Exam Code invalid, warns on missing SBD)
  const handleSaveCurrent = async (options?: { skipSbdConfirm?: boolean }): Promise<boolean> => {
    if (!canGrade) {
      onRequireAuth?.();
      return false;
    }
    if (!currentResult || !activeSession) return false;
    if (!requireClassName()) return false;

    if (currentResult.examCodeStatus && currentResult.examCodeStatus !== 'valid') {
      playAudioFeedback('error', soundEnabled);
      const saveAsError = await appConfirm({
        title: isVi ? 'Lỗi nhận diện Mã đề' : 'Exam Code Error',
        message: isVi
          ? `${currentResult.examCodeError || 'Mã đề không hợp lệ hoặc học sinh chưa tô Mã đề!'}\n\nBạn có muốn lưu bài này ở trạng thái "Lỗi / Chưa chấm" vào Sổ Điểm để giữ đúng số lượng & thứ tự bài (sau đó chụp lại hoặc phúc khảo) không?`
          : 'Invalid or missing Exam Code! Save as an Error record to preserve sheet count & order?',
        confirmLabel: isVi ? 'Lưu bài lỗi (chấm sau)' : 'Save Error Sheet',
        cancelLabel: isVi ? 'Quay lại chọn Mã đề' : 'Pick Exam Code',
        tone: 'warning'
      });
      if (saveAsError) {
        return await handleSaveAsErrorRecord(currentResult.examCodeError);
      }
      return false;
    }

    const cleanedSbd = (studentIdInput.trim() || currentResult.studentId || '').replace(/[^0-9]/g, '');
    if (
      !options?.skipSbdConfirm &&
      hasSbdValidationError(currentResult.sbdStatus)
    ) {
      playAudioFeedback('warning', soundEnabled);
      const ok = await appConfirm({
        title: isVi ? 'Cảnh báo Số báo danh (SBD)' : 'Missing Student ID',
        message: isVi
          ? `${currentResult.sbdError || 'Học sinh chưa tô đủ Số báo danh (SBD).'}\n\nBạn có muốn tiếp tục lưu bài này mà chưa đủ SBD không?`
          : 'Student ID is missing or incomplete. Save anyway?',
        confirmLabel: isVi ? 'Vẫn lưu không đủ SBD' : 'Save anyway',
        cancelLabel: isVi ? 'Quay lại nhập/tô SBD' : 'Back to edit SBD',
        tone: 'warning'
      });
      if (!ok) return false;
    }

    const retakeTarget = activeRetakeTargetRef.current;
    const finalStudentName = studentNameInput.trim() || currentResult.studentName || 'Học sinh';
    const finalClass = retakeTarget?.className || classNameInputRef.current.trim() || 'Chưa rõ lớp';
    const matchedExisting = retakeTarget
      ? retakeTarget
      : activeSavedRecordIdRef.current
        ? null
        : findDuplicateInSession(currentResult);
    const wasAlreadySaved = Boolean(retakeTarget || activeSavedRecordIdRef.current || matchedExisting);
    const recordId =
      retakeTarget?.id ||
      activeSavedRecordIdRef.current ||
      matchedExisting?.id ||
      'REC_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const timestamp =
      retakeTarget?.timestamp ||
      activeSavedTimestampRef.current ||
      matchedExisting?.timestamp ||
      new Date().toLocaleString('vi-VN');

    const record: GradedRecord = {
      id: recordId,
      timestamp,
      sessionId: activeSession.id,
      sessionName: activeSession.name,
      studentName: finalStudentName,
      studentId: cleanedSbd,
      className: finalClass,
      examCode: currentResult.examCode,
      scoreP1: currentResult.scoreP1,
      scoreP2: currentResult.scoreP2,
      scoreP3: currentResult.scoreP3,
      scoreP4: currentResult.scoreP4,
      totalScore: currentResult.totalScore,
      annotatedImgData: currentResult.annotatedDataUrl,
      breakdownP1: currentResult.p1Results,
      breakdownP2: currentResult.p2Results,
      breakdownP3: currentResult.p3Results,
      breakdownP4: currentResult.p4Results,
      syncedToCloud: false,
      driveFileId: undefined,
      sheetFingerprint: currentResult.sheetFingerprint,
      gradingStatus: 'ok',
      gradingError: undefined,
      ...(currentResult.hasDoubtfulMarks ? { hasDoubtfulMarks: true } : {}),
      ...(currentResult.hasMultipleMarks ? { hasMultipleMarks: true } : {}),
      ...(currentResult.cleanWarpedDataUrl ? { hasCleanOriginal: true } : {})
    };
    if (currentResult.cleanWarpedDataUrl) {
      void saveCleanSheetImage(recordId, currentResult.cleanWarpedDataUrl);
    }

    if (retakeTarget) {
      setRetakeTargetState(null);
      onClearRetakeTarget?.();
    }

    pendingLiveCameraSaveRef.current = false;
    hasPendingValidationErrorRef.current = false;
    setActiveSavedRecordId(recordId);
    activeSavedRecordIdRef.current = recordId;
    activeSavedTimestampRef.current = timestamp;
    lastSavedClassRef.current = finalClass;
    if (batchQueue.length > 0) {
      batchSavedMapRef.current[batchIdx] = { id: recordId, timestamp, className: finalClass };
    }
    recentSavedSheetsRef.current = recentSavedSheetsRef.current.some(r => r.id === recordId)
      ? recentSavedSheetsRef.current.map(r => (r.id === recordId ? record : r))
      : [record, ...recentSavedSheetsRef.current].slice(0, 120);
    if (batchQueue.length === 0) {
      upsertSessionReviewItem(record, currentResult, true);
    }
    onSaveRecord(record);
    setSaveNotice(
      wasAlreadySaved
        ? isVi
          ? `Đã cập nhật đè kết quả "${finalStudentName}" vào Sổ Điểm (không tạo bản ghi trùng).`
          : `Updated existing record "${finalStudentName}".`
        : isVi
        ? `Đã lưu "${finalStudentName}" (${record.totalScore.toFixed(2)}đ) vào Sổ Điểm.`
        : `Saved "${finalStudentName}" (${record.totalScore.toFixed(2)}).`
    );
    playAudioFeedback('success', soundEnabled);
    return true;
  };

  // Save & Next (works seamlessly for BOTH uploaded batchQueue AND live-session review list!)
  const handleSaveAndNext = async () => {
    if (!currentResult) return;
    if (!requireClassName()) return;
    const wasAlreadySaved = Boolean(activeSavedRecordIdRef.current);

    const saved = await handleSaveCurrent();
    if (!saved) return;

    if (batchQueue.length > 0) {
      if (batchIdx < batchQueue.length - 1) {
        setSaveNotice(null);
        loadBatchItem(batchIdx + 1);
        return;
      }
      const totalLabel = ` (${batchIdx + 1}/${batchQueue.length})`;
      if (wasAlreadySaved) {
        const msg = isVi
          ? `Đã ở bài cuối cùng${totalLabel} và bài này đã được lưu trước đó.\nHệ thống chỉ cập nhật lại đúng bản ghi này trong Sổ Điểm — không lưu trùng thành 2 kết quả!`
          : `Already at the last paper${totalLabel} and already saved. Updated in place without creating duplicates.`;
        setSaveNotice(`ℹ️ ${msg.replace(/\n/g, ' ')}`);
        appAlert(msg, 'info', isVi ? 'Đã ở bài cuối cùng' : 'Last Paper');
      } else {
        const msg = isVi
          ? `Đã lưu bài cuối cùng${totalLabel} vào Sổ Điểm! Không còn bài kế tiếp trong hàng đợi.`
          : `Saved the last paper${totalLabel}. No more papers in queue.`;
        setSaveNotice(`✅ ${msg}`);
        appAlert(msg, 'success', isVi ? 'Hoàn thành danh sách' : 'Queue Completed');
      }
      return;
    }

    const reviewList = sessionReviewItemsRef.current;
    if (reviewList.length > 0) {
      let curIdx = activeReviewIdxRef.current;
      if (curIdx < 0 || curIdx >= reviewList.length || reviewList[curIdx]?.recordId !== activeSavedRecordIdRef.current) {
        const foundIdx = reviewList.findIndex(it => it.recordId === activeSavedRecordIdRef.current);
        if (foundIdx >= 0) curIdx = foundIdx;
      }
      if (curIdx >= 0 && curIdx < reviewList.length - 1) {
        await loadSessionReviewItem(curIdx + 1);
        return;
      }
      const totalLabel = ` (${Math.max(1, curIdx + 1)}/${reviewList.length})`;
      const msg = isVi
        ? `Đã cập nhật bài cuối cùng${totalLabel} trong phiên chấm này! Bạn có thể bấm "Soi Camera" để quét tiếp hoặc bấm "Kết thúc chấm".`
        : `Updated the last sheet${totalLabel} in this session!`;
      setSaveNotice(`✅ ${msg}`);
      appToast(msg, 'success', 3600);
      return;
    }

    const msg = isVi
      ? 'Đã lưu bài hiện tại vào Sổ Điểm! Không còn bài kế tiếp.'
      : 'Saved current sheet! No more papers.';
    setSaveNotice(`✅ ${msg}`);
    appToast(msg, 'success', 3200);
  };

  // Re-annotate canvas visuals cleanly (bubbles + updated score & SBD banner)
  const reAnnotateCanvas = (res: OMRGradingResult) => {
    if (!res.warpedCanvas || !res.annotatedCanvas) return;
    if (res.annotatedCanvas.width !== 1000 || res.annotatedCanvas.height !== ANNOTATED_CANVAS_H) {
      res.annotatedCanvas.width = 1000;
      res.annotatedCanvas.height = ANNOTATED_CANVAS_H;
    }
    const aCtx = res.annotatedCanvas.getContext('2d')!;
    aCtx.fillStyle = '#ffffff';
    aCtx.fillRect(0, 0, res.annotatedCanvas.width, res.annotatedCanvas.height);
    aCtx.drawImage(res.warpedCanvas, 0, 0);

    const blockOffsets =
      res.blockOffsets || (res.blockOffsets = computeSheetBlockOffsets(res.warpedCanvas, activeTemplate));

    // Draw Part I circles based on learnedConfig or default coords with uniform column block offset
    const learnedP1 = activeTemplate?.learnedConfig?.p1Coords;
    const defaultP1Xs = [381, 404, 426, 449];
    const defaultP1Ys = [198, 221, 245, 269, 292, 317, 340, 365, 388, 412, 436, 459];
    res.p1Results.forEach(item => {
      const qIdx = item.question - 1;
      const colBlockIdx = Math.floor(qIdx / 12);
      const p1Off = blockOffsets.p1Cols[colBlockIdx] || blockOffsets.p1Cols[0] || ZERO_GRID_OFFSET;
      const rawOptions =
        learnedP1 && learnedP1[qIdx]
          ? learnedP1[qIdx].options
          : ['A', 'B', 'C', 'D'].map((opt, oi) => ({
              opt,
              x: defaultP1Xs[oi],
              y: defaultP1Ys[qIdx] ?? 198 + qIdx * 24
            }));
      const options = rawOptions.map(o => ({ opt: o.opt, x: o.x + p1Off.dx, y: o.y + p1Off.dy }));
      const chosenPt = options.find(o => o.opt === item.chosen);
      const correctPt = options.find(o => o.opt === item.correct);
      if (item.isCorrect && chosenPt) {
        aCtx.strokeStyle = '#16a34a';
        aCtx.lineWidth = 2.8;
        aCtx.beginPath();
        aCtx.arc(chosenPt.x, chosenPt.y, 8.5, 0, Math.PI * 2);
        aCtx.stroke();
      } else {
        if (chosenPt) {
          aCtx.strokeStyle = '#dc2626';
          aCtx.lineWidth = 2.8;
          aCtx.beginPath();
          aCtx.arc(chosenPt.x, chosenPt.y, 8.5, 0, Math.PI * 2);
          aCtx.stroke();
        }
        if (correctPt) {
          aCtx.strokeStyle = '#eab308';
          aCtx.lineWidth = 2.2;
          aCtx.beginPath();
          aCtx.arc(correctPt.x, correctPt.y, 7.8, 0, Math.PI * 2);
          aCtx.stroke();
        }
      }
    });

    // Draw Part II circles with uniform block offset
    const learnedP2 = activeTemplate?.learnedConfig?.p2Coords;
    const p2Off = blockOffsets.p2 || ZERO_GRID_OFFSET;
    const defaultP2Cols = [
      { xd: 536, xs: 558, ys: [222, 247, 270, 295] },
      { xd: 618, xs: 641, ys: [222, 247, 270, 295] },
      { xd: 536, xs: 558, ys: [388, 411, 435, 459] },
      { xd: 618, xs: 641, ys: [388, 411, 435, 459] }
    ];
    res.p2Results.forEach(item => {
      const qIdx = item.question - 1;
      const subs =
        learnedP2 && learnedP2[qIdx]
          ? learnedP2[qIdx].subs
          : ['a', 'b', 'c', 'd'].map((sub, si) => ({
              sub,
              xd: defaultP2Cols[qIdx]?.xd ?? 543,
              xs: defaultP2Cols[qIdx]?.xs ?? 565,
              y: defaultP2Cols[qIdx]?.ys[si] ?? 222 + si * 24
            }));
      subs.forEach(s => {
        const detail = item.subDetails[s.sub];
        if (!detail) return;
        const sxD = s.xd + p2Off.dx;
        const sxS = s.xs + p2Off.dx;
        const sy = s.y + p2Off.dy;
        const chosenX = detail.chosen === 'Đ' ? sxD : detail.chosen === 'S' ? sxS : null;
        const correctX = detail.correct === 'Đ' ? sxD : sxS;
        if (detail.isCorrect && chosenX !== null) {
          aCtx.strokeStyle = '#16a34a';
          aCtx.lineWidth = 2.5;
          aCtx.beginPath();
          aCtx.arc(chosenX, sy, 7.5, 0, Math.PI * 2);
          aCtx.stroke();
        } else {
          if (chosenX !== null) {
            aCtx.strokeStyle = '#dc2626';
            aCtx.lineWidth = 2.5;
            aCtx.beginPath();
            aCtx.arc(chosenX, sy, 7.5, 0, Math.PI * 2);
            aCtx.stroke();
          }
          aCtx.strokeStyle = '#eab308';
          aCtx.lineWidth = 2;
          aCtx.beginPath();
          aCtx.arc(correctX, sy, 7, 0, Math.PI * 2);
          aCtx.stroke();
        }
      });
    });

    // Draw Part III circles if any with uniform block offset
    const learnedP3 = activeTemplate?.learnedConfig?.p3Coords;
    const p3Off = blockOffsets.p3 || ZERO_GRID_OFFSET;
    if (res.p3Results && res.p3Results.length > 0 && learnedP3) {
      res.p3Results.forEach(item => {
        const rawCoords = learnedP3[item.item - 1]?.options;
        if (!rawCoords) return;
        const coords = rawCoords.map(o => ({ opt: o.opt, x: o.x + p3Off.dx, y: o.y + p3Off.dy }));
        const chosenPt = coords.find(o => o.opt === item.chosen);
        const correctPt = coords.find(o => o.opt === item.correct);
        if (item.isCorrect && chosenPt) {
          aCtx.strokeStyle = '#16a34a';
          aCtx.lineWidth = 2.5;
          aCtx.beginPath();
          aCtx.arc(chosenPt.x, chosenPt.y, 8, 0, Math.PI * 2);
          aCtx.stroke();
        } else {
          if (chosenPt) {
            aCtx.strokeStyle = '#dc2626';
            aCtx.lineWidth = 2.5;
            aCtx.beginPath();
            aCtx.arc(chosenPt.x, chosenPt.y, 8, 0, Math.PI * 2);
            aCtx.stroke();
          }
          if (correctPt) {
            aCtx.strokeStyle = '#eab308';
            aCtx.lineWidth = 2;
            aCtx.beginPath();
            aCtx.arc(correctPt.x, correctPt.y, 7.5, 0, Math.PI * 2);
            aCtx.stroke();
          }
        }
      });
    }

    // Draw Part IV bubble circles if any with uniform block offset
    const learnedP4Bubbles = activeTemplate?.learnedConfig?.p4BubbleCoords;
    const p4Off = blockOffsets.p4 || ZERO_GRID_OFFSET;
    if (res.p4Results && res.p4Results.length > 0 && learnedP4Bubbles) {
      res.p4Results.forEach(item => {
        const rawCoords = learnedP4Bubbles[item.question - 1]?.options;
        if (!rawCoords) return;
        const coords = rawCoords.map(o => ({ opt: o.opt, x: o.x + p4Off.dx, y: o.y + p4Off.dy }));
        const studentOpt = item.studentText.trim().toUpperCase();
        const correctOpt = item.correctText.trim().toUpperCase();
        const chosenPt = coords.find(o => o.opt === studentOpt);
        const correctPt = coords.find(o => o.opt === correctOpt);
        if (item.isCorrect && chosenPt) {
          aCtx.strokeStyle = '#16a34a';
          aCtx.lineWidth = 2.5;
          aCtx.beginPath();
          aCtx.arc(chosenPt.x, chosenPt.y, 8, 0, Math.PI * 2);
          aCtx.stroke();
        } else {
          if (chosenPt) {
            aCtx.strokeStyle = '#dc2626';
            aCtx.lineWidth = 2.5;
            aCtx.beginPath();
            aCtx.arc(chosenPt.x, chosenPt.y, 8, 0, Math.PI * 2);
            aCtx.stroke();
          }
          if (correctPt) {
            aCtx.strokeStyle = '#eab308';
            aCtx.lineWidth = 2;
            aCtx.beginPath();
            aCtx.arc(correctPt.x, correctPt.y, 7.5, 0, Math.PI * 2);
            aCtx.stroke();
          }
        }
      });
    }

    // Draw MÃ ĐỀ bubbles, SBD bubbles, warning frames (if any), score badge & footer banner
    const { examCols: rawExamCols, examYs: rawExamYs, sbdCols: rawSbdCols, sbdYs: rawSbdYs } = getExamAndSbdCoords();
    const examOff = blockOffsets.examCode || ZERO_GRID_OFFSET;
    const sbdOff = blockOffsets.sbd || ZERO_GRID_OFFSET;
    const examCols = rawExamCols.map(x => x + examOff.dx);
    const examYs = rawExamYs.map(y => y + examOff.dy);
    const sbdCols = rawSbdCols.map(x => x + sbdOff.dx);
    const sbdYs = rawSbdYs.map(y => y + sbdOff.dy);
    const resolvedExamStatus = res.examCodeStatus || (answerKeys[res.examCode] ? 'valid' : 'invalid');
    const resolvedSbdStatus = !sbdRecognitionEnabledRef.current
      ? 'disabled'
      : res.sbdStatus || (res.hasFilledSbd ? 'valid' : res.studentId ? 'incomplete' : 'missing');

    drawExamCodeAndSbdOverlay(aCtx, {
      template: activeTemplate,
      examCode: res.examCode,
      detectedExamCodeRaw: res.detectedExamCodeRaw || res.examCode,
      examCodeStatus: resolvedExamStatus,
      examBubbles: buildDigitBubbles(
        resolvedExamStatus === 'valid' ? res.examCode : res.detectedExamCodeRaw || res.examCode || '',
        examCols,
        examYs
      ),
      studentId: res.studentId || '',
      sbdStatus: resolvedSbdStatus,
      sbdBubbles: buildDigitBubbles(res.studentId || '', sbdCols, sbdYs),
      scoreP1: res.scoreP1,
      scoreP2: res.scoreP2,
      scoreP3: res.scoreP3,
      scoreP4: res.scoreP4,
      totalScore: res.totalScore,
      hasP1: (activeTemplate.p1Count || 0) > 0 || (res.p1Results?.length || 0) > 0,
      hasP2: (activeTemplate.p2Count || 0) > 0 || (res.p2Results?.length || 0) > 0,
      hasP3: (activeTemplate.p3Count || 0) > 0 || (res.p3Results?.length || 0) > 0,
      hasP4: (activeTemplate.p4Count || 0) > 0 || (res.p4Results?.length || 0) > 0,
      blockOffsets
    });

    res.annotatedDataUrl = res.annotatedCanvas.toDataURL('image/jpeg', 0.86);
    res.sheetFingerprint = rebuildSheetFingerprint(res.warpedCanvas, res);
  };

  // Toggle SBD (Student ID) recognition ON / OFF (persisted, default OFF)
  const toggleSbdRecognition = () => {
    const next = !sbdRecognitionEnabledRef.current;
    sbdRecognitionEnabledRef.current = next;
    setSbdRecognitionEnabled(next);
    try {
      localStorage.setItem(SBD_RECOGNITION_STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // ignore storage quota errors
    }

    if (!next) {
      // Turning OFF: clear any active SBD warning on the current sheet immediately
      if (
        currentResult &&
        currentResult.sbdStatus &&
        currentResult.sbdStatus !== 'valid' &&
        currentResult.sbdStatus !== 'disabled'
      ) {
        const updated: OMRGradingResult = {
          ...currentResult,
          sbdStatus: 'disabled',
          sbdError: undefined
        };
        reAnnotateCanvas(updated);
        setCurrentResult(updated);
        const examValid = !updated.examCodeStatus || updated.examCodeStatus === 'valid';
        if (isCameraActive && pendingLiveCameraSaveRef.current && examValid) {
          finalizePendingLiveCameraSave(updated);
        }
      }
      appToast(
        isVi
          ? 'Đã TẮT nhận diện SBD — bỏ qua kiểm tra SBD (phù hợp kiểm tra thường xuyên).'
          : 'Student ID (SBD) recognition turned OFF.',
        'info',
        2600
      );
    } else {
      appToast(
        isVi
          ? 'Đã BẬT nhận diện & kiểm tra Số báo danh (SBD) khi quét bài.'
          : 'Student ID (SBD) recognition turned ON.',
        'info',
        2600
      );
    }
  };

  // Select a valid Exam Code: re-grade immediately, re-mark MÃ ĐỀ bubble circles on sheet, clear error, and save/update
  const handleSelectExamCodeForResult = (newCode: string) => {
    if (!currentResult || !currentResult.warpedCanvas || !answerKeys[newCode]) return;
    const { examCols, examYs, sbdCols, sbdYs } = getExamAndSbdCoords();
    const cameraSens = activeTemplate?.cameraSensitivity || getSavedCameraSensitivity();

    const sbdEnabled = sbdRecognitionEnabledRef.current;
    const sbdStr = currentResult.studentId || studentIdInput.trim() || '';
    const digitsOnlySbd = sbdStr.replace(/[^0-9]/g, '');
    const sbdTotalCols = sbdCols.length;
    const isSbdValid =
      sbdStr.length === sbdTotalCols &&
      !sbdStr.includes('?') &&
      digitsOnlySbd.length === sbdTotalCols;
    const preservedSbdStatus: 'valid' | 'missing' | 'incomplete' | 'ambiguous' | 'disabled' = !sbdEnabled
      ? 'disabled'
      : isSbdValid
        ? 'valid'
        : currentResult.sbdStatus && currentResult.sbdStatus !== 'valid' && currentResult.sbdStatus !== 'disabled'
          ? currentResult.sbdStatus
          : digitsOnlySbd.length === 0
            ? 'missing'
            : 'incomplete';
    const preservedSbdError =
      !sbdEnabled || isSbdValid
        ? undefined
        : currentResult.sbdError ||
          (digitsOnlySbd.length === 0
            ? 'Học sinh chưa tô Số báo danh (SBD)! Vui lòng nhập hoặc chạm vào vòng tô SBD trên ảnh.'
            : `Số báo danh tô chưa đủ (${digitsOnlySbd.length}/${sbdTotalCols} cột: ${sbdStr})!`);

    const regraded = gradeCanonicalCanvas(
      currentResult.warpedCanvas,
      newCode,
      studentNameInput || currentResult.studentName,
      answerKeys,
      activeTemplate,
      {
        code: newCode,
        rawCode: newCode,
        hasFilledCode: true,
        filledColsCount: examCols.length,
        totalCols: examCols.length,
        ambiguousColsCount: 0,
        bubbles: buildDigitBubbles(newCode, examCols, examYs)
      },
      {
        studentId: sbdStr,
        rawStudentId: sbdStr,
        hasFilledSbd: isSbdValid,
        filledColsCount: digitsOnlySbd.length,
        totalCols: sbdTotalCols,
        ambiguousColsCount: preservedSbdStatus === 'ambiguous' ? 1 : 0,
        bubbles: buildDigitBubbles(sbdStr, sbdCols, sbdYs)
      },
      cameraSens,
      {
        examCodeStatus: 'valid',
        examCodeError: undefined,
        detectedExamCodeRaw: newCode,
        hasFilledExamCode: true,
        sbdStatus: preservedSbdStatus,
        sbdError: preservedSbdError,
        sbdFilledCols: digitsOnlySbd.length,
        sbdTotalCols: sbdTotalCols
      }
    );

    setSelectedExamCode(newCode);
    setCurrentResult(regraded);

    const sbdReady = !sbdEnabled || isSbdValid;
    if (isCameraActive && pendingLiveCameraSaveRef.current) {
      if (sbdReady) {
        finalizePendingLiveCameraSave(regraded);
      } else {
        hasPendingValidationErrorRef.current = true;
        setCameraFeedback({
          type: 'warning',
          title: `✓ Đã chọn Mã ${newCode} (${regraded.totalScore.toFixed(2)}đ) — Còn thiếu SBD!`,
          detail: preservedSbdError
        });
        setCameraStatus(`⚠️ Đã chấm Mã ${newCode} (${regraded.totalScore.toFixed(2)}đ) — Nhập/chạm SBD để lưu`);
        playAudioFeedback('warning', soundEnabled);
      }
    } else {
      persistEditedRecord(regraded);
      if (sbdReady) {
        playAudioFeedback('success', soundEnabled);
        appToast(
          isVi
            ? `Đã chọn Mã ${newCode}, đánh dấu lại vòng tô & chấm được ${regraded.totalScore.toFixed(2)}đ`
            : `Selected Code ${newCode}: ${regraded.totalScore.toFixed(2)}`,
          'success',
          2600
        );
      } else {
        playAudioFeedback('warning', soundEnabled);
        appToast(
          isVi
            ? `Đã chấm Mã ${newCode} (${regraded.totalScore.toFixed(2)}đ) — Nhớ kiểm tra bổ sung SBD!`
            : `Graded Code ${newCode} — Student ID still incomplete!`,
          'warning',
          3000
        );
      }
    }
  };

  // Click directly on a digit (0-9) in the MÃ ĐỀ bubble grid on the sheet
  const handleExamCodeBubbleClick = (colIdx: number, digit: number) => {
    if (!currentResult) return;
    const { examCols } = getExamAndSbdCoords();
    const totalCols = examCols.length;
    const baseStr =
      currentResult.examCodeStatus === 'valid'
        ? currentResult.examCode
        : currentResult.detectedExamCodeRaw || '';
    const chars = baseStr.padEnd(totalCols, '?').slice(0, totalCols).split('');
    chars[colIdx] = String(digit);
    const nextCode = chars.join('');

    if (!nextCode.includes('?') && answerKeys[nextCode]) {
      handleSelectExamCodeForResult(nextCode);
      return;
    }

    const validCodes = Object.keys(answerKeys).sort();
    const filledCount = nextCode.replace(/[^0-9]/g, '').length;
    const nextStatus: 'missing' | 'invalid' = nextCode.includes('?') ? 'missing' : 'invalid';
    const nextError =
      nextStatus === 'missing'
        ? isVi
          ? `Đang chọn Mã đề (${filledCount}/${totalCols} cột: ${nextCode}) — Chạm tiếp các cột còn lại hoặc chọn nhanh bên trên.`
          : `Selecting Exam Code (${nextCode})...`
        : isVi
          ? `Mã đề "${nextCode}" không có trong danh sách đáp án đã chọn (${validCodes.join(', ')})!`
          : `Exam code "${nextCode}" is not in configured answer keys (${validCodes.join(', ')}).`;

    const updated: OMRGradingResult = {
      ...currentResult,
      examCode: nextCode,
      detectedExamCodeRaw: nextCode,
      hasFilledExamCode: false,
      examCodeStatus: nextStatus,
      examCodeError: nextError,
      scoreP1: 0,
      scoreP2: 0,
      scoreP3: activeTemplate.p3Count ? 0 : undefined,
      scoreP4: activeTemplate.p4Count ? 0 : undefined,
      totalScore: 0,
      p1Results: [],
      p2Results: [],
      p3Results: [],
      p4Results: []
    };
    reAnnotateCanvas(updated);
    setCurrentResult(updated);
    if (nextStatus === 'invalid') {
      playAudioFeedback('error', soundEnabled);
      appToast(nextError, 'error', 3500);
    }
  };

  // Update SBD (via typing or clicking SBD bubbles on the sheet) and immediately re-mark SBD circles on canvas
  const handleUpdateStudentIdForResult = (rawVal: string, fromBubbleClick: boolean = false) => {
    const { sbdCols } = getExamAndSbdCoords();
    const totalCols = sbdCols.length;
    const cleaned = fromBubbleClick
      ? rawVal.replace(/[^0-9?]/g, '').slice(0, totalCols)
      : rawVal.replace(/[^0-9]/g, '').slice(0, totalCols);

    setStudentIdInput(cleaned);
    if (!currentResult) return;

    const sbdEnabled = sbdRecognitionEnabledRef.current;
    const filledDigits = cleaned.replace(/[^0-9]/g, '').length;
    const isComplete =
      cleaned.length === totalCols && !cleaned.includes('?') && filledDigits === totalCols;
    const nextSbdStatus: 'valid' | 'missing' | 'incomplete' | 'disabled' = !sbdEnabled
      ? isComplete
        ? 'valid'
        : 'disabled'
      : isComplete
        ? 'valid'
        : filledDigits === 0
          ? 'missing'
          : 'incomplete';
    const nextSbdError =
      !sbdEnabled || isComplete
        ? undefined
        : filledDigits === 0
          ? isVi
            ? 'Học sinh chưa tô Số báo danh (SBD)! Vui lòng nhập hoặc chạm vào vòng tô SBD trên ảnh.'
            : 'Student ID is empty!'
          : isVi
            ? `Số báo danh tô chưa đủ (${filledDigits}/${totalCols} cột: ${cleaned})!`
            : `Incomplete Student ID (${filledDigits}/${totalCols}).`;

    let nextStudentName = studentNameInput;
    if (
      isComplete &&
      (!studentNameInput.trim() ||
        studentNameInput.startsWith('Học sinh #') ||
        studentNameInput.startsWith('HS SBD '))
    ) {
      nextStudentName = `HS SBD ${cleaned}`;
      setStudentNameInput(nextStudentName);
    }

    const updated: OMRGradingResult = {
      ...currentResult,
      studentId: cleaned,
      studentName: nextStudentName || currentResult.studentName,
      hasFilledSbd: isComplete,
      sbdStatus: nextSbdStatus,
      sbdFilledCols: filledDigits,
      sbdTotalCols: totalCols,
      sbdError: nextSbdError
    };
    reAnnotateCanvas(updated);
    setCurrentResult(updated);

    const examValid = !updated.examCodeStatus || updated.examCodeStatus === 'valid';
    if (isCameraActive && pendingLiveCameraSaveRef.current) {
      if (isComplete && examValid) {
        finalizePendingLiveCameraSave(updated, {
          studentId: cleaned,
          studentName: nextStudentName
        });
      } else if (isComplete && !examValid) {
        setCameraFeedback({
          type: 'error',
          title: `✓ Đã đánh dấu SBD ${cleaned} — Còn lỗi Mã đề!`,
          detail: updated.examCodeError
        });
        playAudioFeedback('warning', soundEnabled);
      }
    } else if (activeSavedRecordIdRef.current && examValid) {
      persistEditedRecord(updated, {
        studentId: cleaned.replace(/\?/g, ''),
        studentName: nextStudentName
      });
      if (isComplete && fromBubbleClick) {
        playAudioFeedback('success', soundEnabled);
      }
    } else if (isComplete && examValid && fromBubbleClick) {
      playAudioFeedback('success', soundEnabled);
      appToast(isVi ? `Đã đánh dấu đủ SBD: ${cleaned}` : `Student ID marked: ${cleaned}`, 'success', 2000);
    }
  };

  // Override answer for Part I question
  const handleOverrideP1 = (qNum: number, newChoice: string) => {
    if (!currentResult) return;
    const nextP1 = currentResult.p1Results.map(it => {
      if (it.question !== qNum) return it;
      const isCorrect = newChoice === it.correct;
      const scoreEach = activeTemplate.p1ScoreEach ?? 0.25;
      return {
        ...it,
        chosen: newChoice,
        isMultiple: false,
        isCorrect,
        points: isCorrect ? scoreEach : 0.0
      };
    });

    const newP1 = nextP1.reduce((acc, r) => acc + r.points, 0);
    const updated: OMRGradingResult = {
      ...currentResult,
      p1Results: nextP1,
      scoreP1: newP1,
      totalScore: Math.min(10.0, newP1 + currentResult.scoreP2 + (currentResult.scoreP3 || 0) + (currentResult.scoreP4 || 0))
    };

    reAnnotateCanvas(updated);
    setCurrentResult(updated);
    persistEditedRecord(updated);
  };

  // Override answer for Part II sub-item
  const handleOverrideP2 = (qNum: number, sub: string, newVal: string) => {
    if (!currentResult) return;
    const nextP2 = currentResult.p2Results.map(it => {
      if (it.question !== qNum || !it.subDetails[sub]) return it;
      const nextSubs = {
        ...it.subDetails,
        [sub]: {
          ...it.subDetails[sub],
          chosen: newVal,
          isCorrect: newVal === it.subDetails[sub].correct
        }
      };
      let correctCount = 0;
      ['a', 'b', 'c', 'd'].forEach(s => {
        if (nextSubs[s]?.isCorrect) correctCount++;
      });
      const mode = activeTemplate.p2Mode || 'equal';
      let qScore = 0;
      if (mode === 'ladder') {
        if (correctCount === 1) qScore = 0.1;
        else if (correctCount === 2) qScore = 0.25;
        else if (correctCount === 3) qScore = 0.5;
        else if (correctCount === 4) qScore = 1.0;
      } else {
        const each = activeTemplate.p2ScoreEach ?? 0.25;
        qScore = correctCount * each;
      }
      return {
        ...it,
        subDetails: nextSubs,
        correctCount,
        qScore
      };
    });

    const newP2 = nextP2.reduce((acc, r) => acc + r.qScore, 0);
    const updated: OMRGradingResult = {
      ...currentResult,
      p2Results: nextP2,
      scoreP2: newP2,
      totalScore: Math.min(10.0, currentResult.scoreP1 + newP2 + (currentResult.scoreP3 || 0) + (currentResult.scoreP4 || 0))
    };

    reAnnotateCanvas(updated);
    setCurrentResult(updated);
    persistEditedRecord(updated);
  };

  // Override answer for Part III matching item
  const handleOverrideP3 = (itemNum: number, newChoice: string) => {
    if (!currentResult || !currentResult.p3Results) return;
    const scoreEachP3 = activeTemplate.p3ScoreEach ?? 0.25;
    const nextP3 = currentResult.p3Results.map(it => {
      if (it.item !== itemNum) return it;
      const isCorrect = newChoice === it.correct;
      return {
        ...it,
        chosen: newChoice,
        isCorrect,
        points: isCorrect ? scoreEachP3 : 0.0
      };
    });

    const newP3 = nextP3.reduce((acc, r) => acc + r.points, 0);
    const updated: OMRGradingResult = {
      ...currentResult,
      p3Results: nextP3,
      scoreP3: newP3,
      totalScore: Math.min(10.0, currentResult.scoreP1 + currentResult.scoreP2 + newP3 + (currentResult.scoreP4 || 0))
    };

    reAnnotateCanvas(updated);
    setCurrentResult(updated);
    persistEditedRecord(updated);
  };

  // Override answer for Part IV (bubbles or text/verdict)
  const handleOverrideP4 = (
    qNum: number,
    updates: { studentText?: string; forceIsCorrect?: boolean }
  ) => {
    if (!currentResult || !currentResult.p4Results) return;
    const scoreEachP4 = activeTemplate.p4ScoreEach ?? 0.25;
    const nextP4 = currentResult.p4Results.map(it => {
      if (it.question !== qNum) return it;
      const studentText = updates.studentText !== undefined ? updates.studentText : it.studentText;
      const isCorrect =
        updates.forceIsCorrect !== undefined
          ? updates.forceIsCorrect
          : studentText.trim() !== '' &&
            studentText.trim().toUpperCase() === it.correctText.trim().toUpperCase();
      return {
        ...it,
        studentText,
        isCorrect,
        points: isCorrect ? scoreEachP4 : 0.0
      };
    });

    const newP4 = nextP4.reduce((acc, r) => acc + r.points, 0);
    const updated: OMRGradingResult = {
      ...currentResult,
      p4Results: nextP4,
      scoreP4: newP4,
      totalScore: Math.min(
        10.0,
        currentResult.scoreP1 + currentResult.scoreP2 + (currentResult.scoreP3 || 0) + newP4
      )
    };

    reAnnotateCanvas(updated);
    setCurrentResult(updated);
    persistEditedRecord(updated);
  };

  // Hit-test canonical 1000x500 coordinates on annotated sheet (supports MÃ ĐỀ, SBD, and Parts I-IV)
  const handleSheetPointClick = (clickX: number, clickY: number) => {
    if (!currentResult) return;

    const blockOffsets =
      currentResult.blockOffsets ||
      (currentResult.warpedCanvas
        ? (currentResult.blockOffsets = computeSheetBlockOffsets(currentResult.warpedCanvas, activeTemplate))
        : null);

    // 0A. Check MÃ ĐỀ bubble grid (3 cols x 10 digits)
    const { examCols: rawExamCols, examYs: rawExamYs, sbdCols: rawSbdCols, sbdYs: rawSbdYs } = getExamAndSbdCoords();
    const examOff = blockOffsets?.examCode || ZERO_GRID_OFFSET;
    const sbdOff = blockOffsets?.sbd || ZERO_GRID_OFFSET;
    const examCols = rawExamCols.map(x => x + examOff.dx);
    const examYs = rawExamYs.map(y => y + examOff.dy);
    const sbdCols = rawSbdCols.map(x => x + sbdOff.dx);
    const sbdYs = rawSbdYs.map(y => y + sbdOff.dy);

    for (let colIdx = 0; colIdx < examCols.length; colIdx++) {
      for (let digit = 0; digit < examYs.length; digit++) {
        if (Math.hypot(clickX - examCols[colIdx], clickY - examYs[digit]) < 12) {
          handleExamCodeBubbleClick(colIdx, digit);
          return;
        }
      }
    }

    // 0B. Check SỐ BÁO DANH (SBD) bubble grid (6 cols x 10 digits) when SBD recognition is enabled
    if (sbdRecognitionEnabledRef.current) {
      for (let colIdx = 0; colIdx < sbdCols.length; colIdx++) {
        for (let digit = 0; digit < sbdYs.length; digit++) {
          if (Math.hypot(clickX - sbdCols[colIdx], clickY - sbdYs[digit]) < 11.5) {
            const baseSbd = (currentResult.studentId || studentIdInput || '')
              .padEnd(sbdCols.length, '?')
              .slice(0, sbdCols.length)
              .split('');
            baseSbd[colIdx] = String(digit);
            handleUpdateStudentIdForResult(baseSbd.join(''), true);
            return;
          }
        }
      }
    }

    // If exam code is still invalid, ignore answer clicks until a valid exam code is chosen
    if (currentResult.examCodeStatus && currentResult.examCodeStatus !== 'valid') {
      playAudioFeedback('warning', soundEnabled);
      appToast(
        isVi
          ? 'Vui lòng chọn Mã đề hợp lệ (hoặc chạm vào vòng tô MÃ ĐỀ trên ảnh) trước khi sửa đáp án!'
          : 'Select a valid Exam Code first!',
        'warning',
        2600
      );
      return;
    }

    // 1. Check Part I bubbles
    const learnedP1 = activeTemplate?.learnedConfig?.p1Coords;
    if (learnedP1 && learnedP1.length > 0) {
      for (const item of learnedP1) {
        const colBlockIdx = Math.floor((item.q - 1) / 12);
        const p1Off = blockOffsets?.p1Cols[colBlockIdx] || blockOffsets?.p1Cols[0] || ZERO_GRID_OFFSET;
        for (const opt of item.options) {
          if (Math.hypot(clickX - (opt.x + p1Off.dx), clickY - (opt.y + p1Off.dy)) < 14) {
            handleOverrideP1(item.q, opt.opt);
            return;
          }
        }
      }
    } else {
      const p1Options = ['A', 'B', 'C', 'D'];
      const p1Xs = [381, 404, 426, 449];
      const p1Ys = [198, 221, 245, 269, 292, 317, 340, 365, 388, 412, 436, 459];
      const p1Off = blockOffsets?.p1Cols[0] || ZERO_GRID_OFFSET;
      for (let q = 1; q <= 12; q++) {
        const y = p1Ys[q - 1] + p1Off.dy;
        for (let i = 0; i < 4; i++) {
          if (Math.hypot(clickX - (p1Xs[i] + p1Off.dx), clickY - y) < 14) {
            handleOverrideP1(q, p1Options[i]);
            return;
          }
        }
      }
    }

    // 2. Check Part II Đ/S bubbles
    const learnedP2 = activeTemplate?.learnedConfig?.p2Coords;
    const p2Off = blockOffsets?.p2 || ZERO_GRID_OFFSET;
    if (learnedP2 && learnedP2.length > 0) {
      for (const item of learnedP2) {
        for (const sub of item.subs) {
          if (Math.hypot(clickX - (sub.xd + p2Off.dx), clickY - (sub.y + p2Off.dy)) < 13) {
            handleOverrideP2(item.q, sub.sub, 'Đ');
            return;
          }
          if (Math.hypot(clickX - (sub.xs + p2Off.dx), clickY - (sub.y + p2Off.dy)) < 13) {
            handleOverrideP2(item.q, sub.sub, 'S');
            return;
          }
        }
      }
    }

    // 3. Check Part III matching bubbles
    const learnedP3 = activeTemplate?.learnedConfig?.p3Coords;
    const p3Off = blockOffsets?.p3 || ZERO_GRID_OFFSET;
    if (learnedP3 && learnedP3.length > 0) {
      for (const item of learnedP3) {
        for (const opt of item.options) {
          if (Math.hypot(clickX - (opt.x + p3Off.dx), clickY - (opt.y + p3Off.dy)) < 14) {
            handleOverrideP3(item.item, opt.opt);
            return;
          }
        }
      }
    }

    // 4. Check Part IV bubbles (if bubble mode)
    const learnedP4Bubbles = activeTemplate?.learnedConfig?.p4BubbleCoords;
    const p4Off = blockOffsets?.p4 || ZERO_GRID_OFFSET;
    if (learnedP4Bubbles && learnedP4Bubbles.length > 0) {
      for (const item of learnedP4Bubbles) {
        for (const opt of item.options) {
          if (Math.hypot(clickX - (opt.x + p4Off.dx), clickY - (opt.y + p4Off.dy)) < 14) {
            handleOverrideP4(item.item, { studentText: opt.opt });
            return;
          }
        }
      }
    }
  };

  // Direct Click on Canvas to toggle/pick bubble (accounts for object-contain letterboxing)
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!currentResult || isCameraActive || !canvasRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas.width || !canvas.height) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const canvasAspect = canvas.width / canvas.height;
    const rectAspect = rect.width / rect.height;
    let drawW = rect.width;
    let drawH = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (rectAspect > canvasAspect) {
      drawH = rect.height;
      drawW = drawH * canvasAspect;
      offsetX = (rect.width - drawW) / 2;
    } else {
      drawW = rect.width;
      drawH = drawW / canvasAspect;
      offsetY = (rect.height - drawH) / 2;
    }

    const relX = e.clientX - rect.left - offsetX;
    const relY = e.clientY - rect.top - offsetY;
    if (relX < 0 || relY < 0 || relX > drawW || relY > drawH) return;

    const clickX = (relX * canvas.width) / drawW;
    const clickY = (relY * canvas.height) / drawH;
    handleSheetPointClick(clickX, clickY);
  };

  // Interactive text + quick-fix alert panel for missing/invalid Exam Code and/or SBD
  const renderValidationAlertPanel = (variant: 'camera' | 'standard') => {
    if (!currentResult) return null;
    const hasExamErr = Boolean(currentResult.examCodeStatus && currentResult.examCodeStatus !== 'valid');
    const hasSbdErr = hasSbdValidationError(currentResult.sbdStatus);
    if (!hasExamErr && !hasSbdErr) return null;

    const isDark = variant === 'camera';
    const validCodes = Object.keys(answerKeys).sort();
    const sbdTotalCols = activeTemplate?.learnedConfig?.sbdCols?.length || 6;

    return (
      <div
        className={`rounded-xl border-2 p-2.5 sm:p-3 space-y-2.5 shadow-sm ${
          hasExamErr
            ? isDark
              ? 'bg-rose-950/90 border-rose-400 text-rose-50'
              : 'bg-rose-50 border-rose-400 text-rose-950'
            : isDark
              ? 'bg-amber-950/90 border-amber-400 text-amber-50'
              : 'bg-amber-50 border-amber-400 text-amber-950'
        }`}
      >
        {/* Header Row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle
              className={`w-4 h-4 flex-shrink-0 mt-0.5 ${
                hasExamErr
                  ? isDark
                    ? 'text-rose-300'
                    : 'text-rose-600'
                  : isDark
                    ? 'text-amber-300'
                    : 'text-amber-600'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-extrabold uppercase tracking-wide">
                {hasExamErr && hasSbdErr
                  ? 'Cảnh báo: Lỗi Mã đề & Số báo danh (SBD)'
                  : hasExamErr
                    ? 'Cảnh báo lỗi nhận diện Mã đề — Chưa chấm bài'
                    : 'Cảnh báo Số báo danh (SBD) chưa hợp lệ'}
              </div>
              {hasExamErr && currentResult.examCodeError && (
                <p className="text-[11px] font-semibold mt-0.5 opacity-95">
                  • {currentResult.examCodeError}
                </p>
              )}
              {hasSbdErr && currentResult.sbdError && (
                <p className="text-[11px] font-semibold mt-0.5 opacity-95">
                  • {currentResult.sbdError}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => playAudioFeedback(hasExamErr ? 'error' : 'warning', true)}
            title="Phát lại âm báo lỗi"
            className={`min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 rounded-lg border text-[11px] flex items-center justify-center gap-1 flex-shrink-0 transition ${
              isDark
                ? 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
                : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
            }`}
          >
            <Volume2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </button>
        </div>

        {/* Quick Fix Exam Code */}
        {hasExamErr && (
          <div
            className={`rounded-lg p-2 space-y-2 sm:space-y-1.5 border ${
              isDark
                ? 'bg-slate-900/70 border-rose-400/40'
                : 'bg-white border-rose-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[11px] font-bold">
                Chọn lại Mã đề hợp lệ (tự đánh dấu lại vòng tô & chấm ngay):
              </span>
              {currentResult.detectedExamCodeRaw && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/20 font-bold">
                  Đọc được: {currentResult.detectedExamCodeRaw}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2 sm:gap-1.5">
              {validCodes.map(code => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleSelectExamCodeForResult(code)}
                  className="min-h-[40px] sm:min-h-0 px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm transition"
                >
                  Mã {code}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void handleSaveAsErrorRecord(currentResult.examCodeError)}
                className="min-h-[40px] sm:min-h-0 px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold border border-white/20 shadow-sm inline-flex items-center gap-1.5 sm:gap-1 transition"
                title="Lưu bài này ở trạng thái Lỗi để không mất thứ tự & số lượng bài, sau đó chụp lại hoặc phúc khảo"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Lưu bài lỗi (chấm sau)</span>
              </button>
            </div>
            <p className={`text-[10px] ${isDark ? 'text-rose-200/90' : 'text-rose-700'}`}>
              Mẹo: Chọn mã đề ở trên, chạm trực tiếp vào vòng số 0–9 ở cột <strong>MÃ ĐỀ</strong>, hoặc bấm <strong>Chụp lại bài này</strong> / <strong>Lưu bài lỗi</strong>.
            </p>
          </div>
        )}

        {/* Quick Fix SBD */}
        {hasSbdErr && (
          <div
            className={`rounded-lg p-2 space-y-1.5 border ${
              isDark
                ? 'bg-slate-900/70 border-amber-400/40'
                : 'bg-white border-amber-200'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-[11px] font-bold whitespace-nowrap">
                Nhập / đánh dấu lại SBD ({sbdTotalCols} số):
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={sbdTotalCols}
                value={studentIdInput.replace(/\?/g, '')}
                onChange={e => handleUpdateStudentIdForResult(e.target.value, false)}
                placeholder={`Nhập đủ ${sbdTotalCols} số (VD: 090123)`}
                className="flex-1 min-w-[140px] min-h-[40px] sm:min-h-0 bg-white border border-amber-400 text-slate-900 text-xs font-mono font-extrabold px-2.5 py-1.5 sm:py-1 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              {isCameraActive && pendingLiveCameraSaveRef.current && !hasExamErr && (
                <button
                  type="button"
                  onClick={() => finalizePendingLiveCameraSave(currentResult)}
                  className="min-h-[40px] sm:min-h-0 px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold shadow-sm whitespace-nowrap transition"
                >
                  Vẫn lưu không đủ SBD
                </button>
              )}
            </div>
            <p className={`text-[10px] ${isDark ? 'text-amber-200/90' : 'text-amber-800'}`}>
              Mẹo: Khi nhập số ở trên hoặc chạm trực tiếp vào các vòng số 0–9 vùng <strong>SỐ BÁO DANH</strong> trên ảnh, vòng tô SBD sẽ tự động được đánh dấu lại.
            </p>
          </div>
        )}
      </div>
    );
  };

  // Active-session records & class workspace lifecycle handlers (shared across Step 1/2, Step 3 & Review Strip)
  const activeSessionRecords = useMemo(
    () => (activeSession ? (records || []).filter(r => r.sessionId === activeSession.id) : []),
    [activeSession?.id, records]
  );

  const resetGradingWorkspaceForClass = (nextClass: string) => {
    stopCamera();
    setCurrentResult(null);
    setBatchQueue([]);
    setBatchIdx(0);
    setSessionReviewItems([]);
    sessionReviewItemsRef.current = [];
    setActiveReviewIdx(0);
    activeReviewIdxRef.current = 0;
    batchSavedMapRef.current = {};
    recentSavedSheetsRef.current = [];
    setStudentNameInput('');
    setStudentIdInput('');
    setActiveSavedRecordId(null);
    activeSavedRecordIdRef.current = null;
    activeSavedTimestampRef.current = null;
    lastSavedClassRef.current = '';
    setLiveGradedCount(0);
    setCameraFeedback(null);
    setBatchSummary(null);
    setSaveNotice(null);
    updateClassNameInput(nextClass);
    if (activeSession) {
      onClassScopeChange?.(activeSession.id, nextClass);
    }
  };

  const handleSwitchToClass = async (nextClass: string): Promise<boolean> => {
    if (!activeSession) return false;
    const targetTrimmed = nextClass.trim();
    const curTrimmed = classNameInput.trim();
    if (targetTrimmed.toLowerCase() === curTrimmed.toLowerCase()) return true;

    if (currentResult && !activeSavedRecordIdRef.current && curTrimmed) {
      const ok = await appConfirm({
        title: isVi ? `Chuyển khỏi Lớp ${curTrimmed}?` : `Leave class ${curTrimmed}?`,
        message: isVi
          ? `Bài thi hiện tại của Lớp ${curTrimmed} chưa bấm lưu vào Sổ Điểm. Bạn có muốn chuyển sang ${targetTrimmed ? `Lớp ${targetTrimmed}` : 'lớp khác'} không?`
          : 'Current sheet is not saved yet. Switch class?',
        confirmLabel: isVi ? 'Chuyển lớp' : 'Switch Class',
        tone: 'warning'
      });
      if (!ok) return false;
    }

    // Check if the chosen class already has saved papers from a previous/unfinished grading session
    const existingClassRecords = targetTrimmed
      ? activeSessionRecords.filter(
          r => r.className.trim().toLowerCase() === targetTrimmed.toLowerCase()
        )
      : [];

    if (targetTrimmed && existingClassRecords.length > 0) {
      const resumeOk = await appConfirm({
        title: isVi
          ? `Tiếp tục chấm Lớp ${targetTrimmed} đang chấm dở?`
          : `Resume grading unfinished class ${targetTrimmed}?`,
        message: isVi
          ? `Lớp ${targetTrimmed} trong đợt "${activeSession.name}" đã có ${existingClassRecords.length} bài chấm từ phiên làm việc trước.\n\nBạn có muốn tiếp tục chọn lớp đang chấm dở này để chấm tiếp không? Các bài chấm mới sẽ được lưu nối tiếp vào cuối danh sách lớp mà không xóa bỏ kết quả ở phiên làm việc trước.`
          : `Class ${targetTrimmed} already has ${existingClassRecords.length} graded papers from a previous session. Continue appending to this class without deleting previous results?`,
        confirmLabel: isVi ? 'Tiếp tục chấm lớp này' : 'Resume This Class',
        cancelLabel: isVi ? 'Không, chọn lớp khác' : 'Choose Another Class',
        tone: 'primary'
      });
      if (!resumeOk) return false;

      setFinishedClassBanner(null);
      resetGradingWorkspaceForClass(targetTrimmed);

      // Load existing class records into sessionReviewItems so user can also review/regrade them & append new scans at the end
      const hydratedItems: SessionReviewItem[] = existingClassRecords.map(rec => ({
        recordId: rec.id,
        timestamp: rec.timestamp,
        className: rec.className,
        studentName: rec.studentName,
        studentId: rec.studentId || '',
        examCode: rec.examCode,
        totalScore: rec.totalScore,
        record: rec
      }));
      sessionReviewItemsRef.current = hydratedItems;
      setSessionReviewItems(hydratedItems);
      setLiveGradedCount(hydratedItems.length);
      void loadSessionReviewItem(hydratedItems.length - 1, hydratedItems);

      appToast(
        isVi
          ? `Đã mở lại Lớp ${targetTrimmed} (${hydratedItems.length} bài trước đó). Bài mới sẽ lưu nối tiếp vào cuối danh sách!`
          : `Resumed class ${targetTrimmed} (${hydratedItems.length} existing papers). New scans will append at the end.`,
        'success',
        4200
      );
      onFlushSync?.('switch_class');
      return true;
    }

    setFinishedClassBanner(null);
    resetGradingWorkspaceForClass(targetTrimmed);
    onFlushSync?.('switch_class');
    return true;
  };

  const handleFinishCurrentClass = async () => {
    if (!activeSession) return;
    const finishedCls = classNameInput.trim();
    if (!finishedCls) return;

    let savedCountNow = activeSessionRecords.filter(
      r => r.className.trim().toLowerCase() === finishedCls.toLowerCase()
    ).length;

    // Auto-save current preview sheet if valid & not yet saved so nothing is lost when finishing a class
    if (
      currentResult &&
      !activeSavedRecordIdRef.current &&
      (!currentResult.examCodeStatus || currentResult.examCodeStatus === 'valid')
    ) {
      const saved = await handleSaveCurrent({ skipSbdConfirm: true });
      if (saved) savedCountNow += 1;
    }

    resetGradingWorkspaceForClass('');
    setSetupCollapsedByUser(false);
    setIsAddingClass(sessionClasses.length === 0);
    setNewClassDraft('');
    setFinishedClassBanner({
      sessionId: activeSession.id,
      sessionName: activeSession.name,
      className: finishedCls,
      count: savedCountNow
    });
    playAudioFeedback('success', soundEnabled);
    onFlushSync?.('finish_class');
    appToast(
      isVi
        ? `Đã kết thúc chấm Lớp ${finishedCls} (${savedCountNow} bài đã lưu). Đang tự động đồng bộ lên Google Drive & đám mây!`
        : `Finished grading class ${finishedCls} (${savedCountNow} saved). Auto-syncing now!`,
      'success',
      4500
    );
  };

  const handleConfirmAddClass = async () => {
    if (!activeSession) return;
    const parsed = parseClassListInput(newClassDraft);
    if (parsed.length === 0) {
      appAlert(
        isVi ? 'Vui lòng nhập tên lớp để bắt đầu chấm (VD: 9A1).' : 'Please enter a class name.',
        'warning'
      );
      return;
    }
    const targetCls = parsed[0];
    const hasExistingForTarget = activeSessionRecords.some(
      r => r.className.trim().toLowerCase() === targetCls.trim().toLowerCase()
    );
    const switched = await handleSwitchToClass(targetCls);
    if (!switched) return;
    onAddClassToSession?.(activeSession.id, parsed);
    setIsAddingClass(false);
    setNewClassDraft('');
    if (!hasExistingForTarget) {
      appToast(
        isVi
          ? `Đã tạo lượt chấm mới cho Lớp ${targetCls} — Đợt "${activeSession.name}".`
          : `Started fresh grading session for class ${targetCls}.`,
        'success'
      );
    }
  };

  return (
    <div className="space-y-2.5 sm:space-y-3 lg:space-y-1.5 lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.pdf,application/pdf"
        className="hidden"
        onChange={(e) => handleFileUpload(e, false)}
      />
      <input
        ref={appendFileInputRef}
        type="file"
        multiple
        accept="image/*,.pdf,application/pdf"
        className="hidden"
        onChange={(e) => handleFileUpload(e, true)}
      />
      <input
        ref={cameraNativeInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFileUpload(e, false)}
      />

      {sessionLockedOut && (
        <div className="shrink-0 bg-amber-50 border border-amber-300 text-amber-950 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-2xs">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="font-semibold leading-snug">
              {isVi
                ? `Phiên chấm bài đang ở chế độ chỉ xem vì "${sessionLockedByLabel || 'thiết bị khác'}" đang giữ quyền chấm.`
                : `Read-only mode: "${sessionLockedByLabel || 'another device'}" currently holds the grading session.`}
            </span>
          </div>
          {onReclaimSession && (
            <button
              type="button"
              onClick={onReclaimSession}
              className="w-full sm:w-auto min-h-[40px] sm:min-h-[30px] px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs sm:text-[11px] font-bold shadow-xs transition shrink-0"
            >
              {isVi ? 'Giành lại quyền chấm' : 'Reclaim Session'}
            </button>
          )}
        </div>
      )}

      {/* 1. SESSION SELECTOR BAR (CHỌN ĐỢT CHẤM & CHỌN 1 LỚP ĐANG CHẤM) */}
      {(() => {
        const sessionRecords = activeSession
          ? (records || []).filter(r => r.sessionId === activeSession.id)
          : [];
        const classCountMap = new Map<string, number>();
        sessionRecords.forEach(r => {
          if (r.className) {
            classCountMap.set(r.className, (classCountMap.get(r.className) || 0) + 1);
          }
        });
        const gradedClassesInSession = Array.from(classCountMap.entries()).sort(([a], [b]) =>
          a.localeCompare(b, 'vi')
        );
        const hasClass = Boolean(classNameInput.trim());

        const availableAcademicYears = Array.from(
          new Set(sessions.map(s => (s.academicYear || '2026 - 2027').trim()).filter(Boolean))
        ).sort((a, b) => b.localeCompare(a, 'vi'));

        const effectiveYearFilter =
          yearFilter !== 'ALL' && availableAcademicYears.includes(yearFilter) ? yearFilter : 'ALL';

        const visibleSessions = sessions.filter(s => {
          const isActiveChoice = s.id === activeSession?.id;
          if (s.isArchived && !isActiveChoice) return false;
          const yr = (s.academicYear || '2026 - 2027').trim();
          if (effectiveYearFilter !== 'ALL' && yr !== effectiveYearFilter && !isActiveChoice) return false;
          return true;
        });

        const archivedCount = sessions.filter(s => Boolean(s.isArchived)).length;
        const isGradingFocusActive = Boolean(currentResult || isCameraActive);
        const canCollapseSetup = Boolean(
          activeSession && isCurrentTemplateConfigured && hasClass && !isEditingSessionMeta && !isAddingClass
        );
        const shouldShowCompactBar =
          canCollapseSetup &&
          (isGradingFocusActive ? !forceExpandSetupWhileGrading : isSetupCollapsed);
        const trimmedActiveClass = classNameInput.trim();
        const activeClassSavedCount = trimmedActiveClass
          ? sessionRecords.filter(r => r.className.toLowerCase() === trimmedActiveClass.toLowerCase()).length
          : 0;

        if (shouldShowCompactBar) {
          return (
            <div className="shrink-0 bg-white rounded-xl shadow-sm border border-slate-200 p-2 lg:px-2 lg:py-1 space-y-1.5 lg:space-y-1">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 lg:gap-1.5">
                {/* Left: Compact Session + Class + Quick SBD/Sensitivity Toggles */}
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap xl:flex-nowrap">
                  <div
                    className="w-7 h-7 lg:w-6 lg:h-6 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center flex-shrink-0"
                    title={`${activeSession!.name} • Mẫu: ${activeTemplate.name} • ${activeSession!.subject || 'Tin học'} (${activeSession!.semester || 'HK1'})`}
                  >
                    <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  </div>
                  <div
                    className="flex items-center gap-1 min-w-0 text-xs font-extrabold text-slate-900"
                    title={`${activeSession!.name} • Lớp ${trimmedActiveClass} • Mẫu: ${activeTemplate.name}`}
                  >
                    <span className="truncate max-w-[140px] sm:max-w-[170px] xl:max-w-[190px]">{activeSession!.name}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-emerald-700 whitespace-nowrap">Lớp {trimmedActiveClass}</span>
                    {activeClassSavedCount > 0 && (
                      <span className="text-[11px] font-bold text-slate-500 tabular-nums whitespace-nowrap">
                        ({activeClassSavedCount})
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (isGradingFocusActive) {
                        setForceExpandSetupWhileGrading(true);
                      } else {
                        setSetupCollapsedByUser(false);
                      }
                    }}
                    className="px-2.5 py-1.5 lg:px-2 lg:py-0.5 min-h-[38px] lg:min-h-[26px] bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold rounded-lg text-xs lg:text-[11px] transition inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    title="Đổi đợt chấm hoặc chuyển lớp khác"
                  >
                    <span>Đổi đợt/lớp</span>
                    <ChevronDown className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                  </button>

                  {!isCameraActive && (
                    <>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={sbdRecognitionEnabled}
                        onClick={toggleSbdRecognition}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 lg:px-2 lg:py-1 min-h-[40px] lg:min-h-[28px] text-xs lg:text-[11px] font-bold rounded-lg border transition whitespace-nowrap shrink-0 ${
                          sbdRecognitionEnabled
                            ? 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                        title={
                          sbdRecognitionEnabled
                            ? 'Đang BẬT nhận diện & cảnh báo Số báo danh. Bấm để tắt.'
                            : 'Đang TẮT nhận diện Số báo danh. Bấm để bật.'
                        }
                      >
                        <span>SBD:</span>
                        <span
                          className={`relative inline-flex h-3.5 w-6 items-center rounded-full transition-colors ${
                            sbdRecognitionEnabled ? 'bg-indigo-600' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-2.5 w-2.5 transform rounded-full bg-white shadow transition-transform ${
                              sbdRecognitionEnabled ? 'translate-x-3' : 'translate-x-0.5'
                            }`}
                          />
                        </span>
                        <span className={sbdRecognitionEnabled ? 'text-indigo-700' : 'text-slate-500'}>
                          {sbdRecognitionEnabled ? 'BẬT' : 'TẮT'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowSensitivityPanel(prev => !prev)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 lg:px-2 lg:py-1 min-h-[40px] lg:min-h-[28px] text-xs lg:text-[11px] font-semibold rounded-lg border transition whitespace-nowrap shrink-0 ${
                          showSensitivityPanel
                            ? 'bg-indigo-50 text-indigo-800 border-indigo-300'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                        title="Chỉnh nhanh độ nhạy bắt nét tô mờ / ánh sáng phòng"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 lg:w-3 lg:h-3 text-indigo-600" />
                        <span>Nhạy {localSensitivity.sensitivity}%</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 lg:w-3 lg:h-3 transition-transform ${showSensitivityPanel ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </>
                  )}
                </div>

                {/* Right: Mobile 2-Col Thumb-Friendly Grid -> Desktop Single-Row Compact Actions */}
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap xl:flex-nowrap items-center gap-2 lg:gap-1.5 w-full lg:w-auto shrink-0">
                  {!isCameraActive ? (
                    (currentResult || batchQueue.length > 0 || sessionReviewItems.length > 0) && (
                      <>
                        <button
                          onClick={startCamera}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 lg:px-2 lg:py-0.5 min-h-[40px] lg:min-h-[26px] bg-indigo-600 hover:bg-indigo-700 text-white text-xs lg:text-[11px] font-bold rounded-lg shadow-xs transition whitespace-nowrap"
                          title="Soi camera trực tiếp"
                        >
                          <Camera className="w-4 h-4 lg:w-3 lg:h-3" />
                          <span>Soi Camera</span>
                        </button>
                        <button
                          onClick={() => void handleNativeCameraCaptureClick()}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 lg:px-2 lg:py-0.5 min-h-[40px] lg:min-h-[26px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs lg:text-[11px] font-bold rounded-lg shadow-xs transition whitespace-nowrap"
                          title="Chụp ảnh bằng camera thiết bị hoặc webcam máy tính"
                        >
                          <Camera className="w-4 h-4 lg:w-3 lg:h-3" />
                          <span>Chụp Ảnh</span>
                        </button>
                        <button
                          onClick={() => triggerProtectedFilePicker(fileInputRef)}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 lg:px-2 lg:py-0.5 min-h-[40px] lg:min-h-[26px] bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-300 text-xs lg:text-[11px] font-bold rounded-lg transition whitespace-nowrap"
                          title="Tải ảnh hoặc file PDF từ máy"
                        >
                          <Upload className="w-4 h-4 lg:w-3 lg:h-3 text-indigo-600" />
                          <span>Tải Ảnh</span>
                        </button>
                        <button
                          onClick={() => void triggerProtectedDrivePicker(false)}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 lg:px-2 lg:py-0.5 min-h-[40px] lg:min-h-[26px] bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-300 text-xs lg:text-[11px] font-bold rounded-lg transition whitespace-nowrap"
                          title="Mở file PDF hoặc ảnh từ Google Drive"
                        >
                          <Cloud className="w-4 h-4 lg:w-3 lg:h-3 text-blue-600" />
                          <span>Mở Drive</span>
                        </button>
                      </>
                    )
                  ) : (
                    <>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={sbdRecognitionEnabled}
                        onClick={toggleSbdRecognition}
                        className={`inline-flex items-center justify-center gap-1 px-3 py-2 lg:px-2 lg:py-1 min-h-[42px] lg:min-h-[28px] text-xs lg:text-[11px] font-bold rounded-lg border transition whitespace-nowrap ${
                          sbdRecognitionEnabled
                            ? 'bg-indigo-50 text-indigo-800 border-indigo-300'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        <span>SBD: {sbdRecognitionEnabled ? 'BẬT' : 'TẮT'}</span>
                      </button>
                      <button
                        onClick={() => setAutoCaptureEnabled(prev => !prev)}
                        className={`inline-flex items-center justify-center gap-1.5 lg:gap-1 px-3 py-2 lg:px-2 lg:py-1 min-h-[42px] lg:min-h-[28px] text-xs lg:text-[11px] font-bold rounded-lg border transition whitespace-nowrap ${
                          autoCaptureEnabled
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        <Sparkles className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                        <span>{autoCaptureEnabled ? 'Tự động: BẬT' : 'Tự động: TẮT'}</span>
                      </button>
                      {liveGradedCount > 0 && (
                        <span className="col-span-2 sm:col-span-1 text-center px-2.5 py-2 lg:px-2 lg:py-1 bg-indigo-100 text-indigo-900 text-xs lg:text-[11px] font-bold rounded-lg border border-indigo-200 tabular-nums whitespace-nowrap">
                          Đã lưu: {liveGradedCount}
                        </span>
                      )}
                    </>
                  )}

                  {(activeClassSavedCount > 0 || currentResult || batchQueue.length > 0 || sessionReviewItems.length > 0) && (
                    <button
                      type="button"
                      onClick={() => void handleFinishCurrentClass()}
                      className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 lg:px-2 lg:py-0.5 min-h-[40px] lg:min-h-[26px] bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-lg text-xs lg:text-[11px] shadow-xs transition whitespace-nowrap"
                      title={`Kết thúc lượt chấm Lớp ${trimmedActiveClass}`}
                    >
                      <CheckCircle className="w-4 h-4 lg:w-3 lg:h-3" />
                      <span>Kết thúc chấm</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Collapsible Quick OMR Sensitivity Presets inside merged bar */}
              {showSensitivityPanel && !isCameraActive && (
                <div className="pt-2 lg:pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[11px] font-semibold text-slate-600">
                    Chọn nhanh độ nhạy nhận diện dấu tô:
                  </span>
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 lg:gap-1.5 w-full sm:w-auto">
                    {[
                      { key: 'balanced' as const, label: 'Cân bằng (50%)' },
                      { key: 'faint_pencil' as const, label: 'Bút chì mờ (75%)' },
                      { key: 'high_contrast' as const, label: 'Chống lem (25%)' },
                      { key: 'low_light' as const, label: 'Thiếu sáng (85%)' }
                    ].map(preset => {
                      const isSelected = localSensitivity.presetName === preset.key;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => {
                            applyQuickSensitivityPreset(preset.key);
                            setShowSensitivityPanel(false);
                          }}
                          className={`min-h-[40px] lg:min-h-0 px-2.5 py-1.5 lg:py-1 rounded-lg font-bold border text-xs lg:text-[11px] transition whitespace-nowrap ${
                            isSelected
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        }

        return (
          <div
            className={`shrink-0 bg-white rounded-xl sm:rounded-2xl shadow-sm border border-slate-200 p-3 sm:p-4 lg:px-2.5 lg:py-1.5 space-y-2.5 lg:space-y-1 ${
              currentResult || isCameraActive ? 'lg:max-h-[34vh] lg:overflow-y-auto' : ''
            }`}
          >
            {/* Step header & quick management actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 lg:gap-1.5 pb-2 lg:pb-1 border-b border-slate-100">
              <div className="flex items-center gap-2 lg:gap-1.5 min-w-0">
                <div className="w-8 h-8 lg:w-6 lg:h-6 rounded-lg lg:rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center flex-shrink-0">
                  <Calendar className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-indigo-600" />
                </div>
                <div className="min-w-0 lg:flex lg:items-center lg:gap-2">
                  <div className="text-xs lg:text-[11px] font-extrabold text-slate-800 truncate whitespace-nowrap">
                    {isVi ? 'Bước 1 & 2: Chọn Đợt Chấm, Mẫu Phiếu & Lớp' : 'Step 1 & 2: Session, Template & Class'}
                  </div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="lg:hidden text-[11px] text-slate-600 truncate">
                      {activeSession
                        ? `${activeSession.name} (${activeSession.subject || 'Tin học'} • ${activeSession.semester || 'HK1'}) • ${activeTemplate.name}`
                        : isVi
                        ? 'Chưa có đợt chấm nào — hãy tạo đợt mới để bắt đầu'
                        : 'No session available — create one to begin'}
                    </span>
                    {activeSession && onUpdateSessionMeta && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!isEditingSessionMeta) {
                            setEditSessionName(activeSession.name);
                            setEditSessionYear(activeSession.academicYear || '2026 - 2027');
                            setEditSessionSemester(activeSession.semester || 'HK1');
                            setEditSessionSubject(activeSession.subject || '');
                            setEditSessionTemplateId(activeSession.templateId);
                          }
                          setIsEditingSessionMeta(prev => !prev);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 lg:px-1.5 lg:py-0.5 rounded-md text-[11px] lg:text-[10px] font-bold border transition flex-shrink-0 ${
                          isEditingSessionMeta
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                        }`}
                        title="Sửa tên đợt, năm học, học kỳ, môn học hoặc đổi mẫu phiếu của đợt chấm"
                      >
                        <Pencil className="w-3 h-3 lg:w-2.5 lg:h-2.5" />
                        <span>{isVi ? 'Sửa đợt chấm' : 'Edit Session'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-1.5 lg:gap-1 w-full sm:w-auto">
                {canCollapseSetup && (
                  <button
                    type="button"
                    onClick={() => {
                      setForceExpandSetupWhileGrading(false);
                      setSetupCollapsedByUser(true);
                    }}
                    className="px-3 py-2 lg:px-2 lg:py-0.5 min-h-[42px] lg:min-h-[24px] bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-bold rounded-xl lg:rounded-md text-xs lg:text-[11px] transition inline-flex items-center gap-1 whitespace-nowrap"
                    title="Thu gọn bước 1 & 2 để mở rộng khung camera"
                  >
                    <span>Thu gọn</span>
                    <ChevronDown className="w-3.5 h-3.5 lg:w-3 lg:h-3 rotate-180" />
                  </button>
                )}
                {(() => {
                  const trimmedClass = classNameInput.trim();
                  const activeClassCount = trimmedClass
                    ? sessionRecords.filter(r => r.className.toLowerCase() === trimmedClass.toLowerCase()).length
                    : 0;
                  if (!activeSession || !trimmedClass) return null;
                  return (
                    <>
                      {(activeClassCount > 0 || currentResult || batchQueue.length > 0 || sessionReviewItems.length > 0) && (
                        <button
                          type="button"
                          onClick={() => void handleFinishCurrentClass()}
                          className="px-3 py-2 lg:px-2 lg:py-0.5 min-h-[42px] lg:min-h-[24px] bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl lg:rounded-md text-xs lg:text-[11px] shadow-sm transition inline-flex items-center gap-1 whitespace-nowrap"
                          title={`Kết thúc lượt chấm Lớp ${trimmedClass}, lưu toàn bộ kết quả và sẵn sàng chọn lớp khác`}
                        >
                          <CheckCircle className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                          <span>Kết thúc chấm Lớp {trimmedClass} ({Math.max(activeClassCount, sessionReviewItems.length)})</span>
                        </button>
                      )}
                      {activeClassCount > 0 && (
                        <div className="relative" ref={exportMenuRef}>
                          <button
                            type="button"
                            onClick={() => setShowExportMenu(prev => !prev)}
                            className="px-3 py-2 lg:px-2 lg:py-0.5 min-h-[42px] lg:min-h-[24px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl lg:rounded-md text-xs lg:text-[11px] shadow-sm transition inline-flex items-center gap-1 whitespace-nowrap"
                            title={`Xuất ZIP hoặc Excel riêng của Lớp ${trimmedClass}`}
                          >
                            <Download className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                            <span>Xuất lớp {trimmedClass}</span>
                            <ChevronDown className="w-3.5 h-3.5 lg:w-3 lg:h-3 opacity-80" />
                          </button>
                          {showExportMenu && (
                            <div className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-56 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-30 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setShowExportMenu(false);
                                  onExportClassCsv?.(activeSession.id, trimmedClass);
                                }}
                                className="w-full min-h-[42px] sm:min-h-0 px-3 py-2.5 text-left hover:bg-emerald-50 text-slate-800 font-semibold flex items-center gap-2"
                              >
                                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                                <span>Xuất bảng điểm Excel ({activeClassCount})</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowExportMenu(false);
                                  onExportClassZip?.(activeSession.id, trimmedClass);
                                }}
                                className="w-full min-h-[42px] sm:min-h-0 px-3 py-2.5 text-left hover:bg-amber-50 text-slate-800 font-semibold flex items-center gap-2"
                              >
                                <Package className="w-4 h-4 text-amber-700" />
                                <span>Tải gói ảnh + điểm ZIP</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}
                {onOpenArchiveModal && (
                  <button
                    type="button"
                    onClick={onOpenArchiveModal}
                    className="px-3 py-2 lg:px-2 lg:py-0.5 min-h-[42px] lg:min-h-[24px] bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold rounded-xl lg:rounded-md text-xs lg:text-[11px] shadow-2xs transition inline-flex items-center gap-1 whitespace-nowrap"
                    title="Quản lý lưu trữ, dọn ảnh hoặc xóa riêng từng đợt chấm cũ theo năm học"
                  >
                    <FolderArchive className="w-3.5 h-3.5 lg:w-3 lg:h-3 text-amber-700" />
                    <span className="lg:hidden">
                      Lưu trữ &amp; Dọn đợt cũ{archivedCount > 0 ? ` (${archivedCount})` : ''}
                    </span>
                    <span className="hidden lg:inline">
                      Lưu trữ{archivedCount > 0 ? ` (${archivedCount})` : ''}
                    </span>
                  </button>
                )}
                <button
                  onClick={onOpenNewSessionModal}
                  className="px-3.5 py-2 lg:px-2 lg:py-0.5 min-h-[42px] lg:min-h-[24px] bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl lg:rounded-md text-xs lg:text-[11px] shadow-sm transition inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                  <span className="lg:hidden">{isVi ? 'Đợt Chấm Mới' : 'New Session'}</span>
                  <span className="hidden lg:inline">{isVi ? 'Đợt mới' : 'New'}</span>
                </button>
              </div>
            </div>

            {isEditingSessionMeta && activeSession && onUpdateSessionMeta && (
              <div className="p-3 rounded-xl bg-indigo-50/80 border border-indigo-200 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-indigo-950 flex items-center gap-1.5">
                    <Pencil className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{isVi ? 'Chỉnh sửa thông tin & mẫu phiếu đợt chấm' : 'Edit Session Info & Template'}</span>
                  </span>
                  <span className="text-[11px] text-indigo-800 font-semibold">
                    Chỉ thay đổi mẫu phiếu tại đây
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-3">
                    <label className="text-[11px] font-bold text-indigo-950 block mb-1">Tên đợt chấm</label>
                    <input
                      type="text"
                      value={editSessionName}
                      onChange={e => setEditSessionName(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-slate-900 font-bold text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-indigo-950 block mb-1">Năm học</label>
                    <input
                      type="text"
                      value={editSessionYear}
                      onChange={e => setEditSessionYear(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-slate-900 font-bold text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-indigo-950 block mb-1">Học kỳ</label>
                    <select
                      value={editSessionSemester}
                      onChange={e => setEditSessionSemester(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-slate-900 font-bold text-xs"
                    >
                      <option value="HK1">HK1</option>
                      <option value="HK2">HK2</option>
                      <option value="Hè">Hè</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-indigo-950 block mb-1">Môn học</label>
                    <input
                      type="text"
                      value={editSessionSubject}
                      onChange={e => setEditSessionSubject(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-slate-900 font-bold text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="text-[11px] font-bold text-emerald-900 block mb-1">Mẫu phiếu OMR của đợt</label>
                    <select
                      value={editSessionTemplateId || activeSession.templateId}
                      onChange={e => setEditSessionTemplateId(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-emerald-400 bg-white text-emerald-950 font-bold text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      {templates.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {editSessionTemplateId && editSessionTemplateId !== activeSession.templateId && sessionRecords.length > 0 && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                    <span>
                      Đợt chấm này đã có {sessionRecords.length} bài đã lưu. Đổi mẫu phiếu sẽ chuyển sang bộ đáp án của mẫu mới.
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-end gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setIsEditingSessionMeta(false)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg font-semibold text-xs"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const nextTemplateId = editSessionTemplateId || activeSession.templateId;
                      const isChangingTemplate = nextTemplateId !== activeSession.templateId;
                      if (isChangingTemplate && sessionRecords.length > 0) {
                        const ok = await appConfirm({
                          title: 'Xác nhận đổi mẫu phiếu đợt chấm',
                          message: isVi
                            ? `Đợt "${activeSession.name}" đã có ${sessionRecords.length} bài đã chấm. Bạn có chắc chắn muốn đổi sang mẫu phiếu mới không?`
                            : `Session "${activeSession.name}" already has ${sessionRecords.length} graded sheets. Change template?`,
                          confirmLabel: 'Đổi mẫu & Lưu',
                          tone: 'warning'
                        });
                        if (!ok) return;
                      }
                      onUpdateSessionMeta(activeSession.id, {
                        name: editSessionName,
                        academicYear: editSessionYear,
                        semester: editSessionSemester,
                        subject: editSessionSubject,
                        ...(isChangingTemplate ? { templateId: nextTemplateId } : {})
                      });
                      setIsEditingSessionMeta(false);
                      if (!isChangingTemplate) {
                        appToast(isVi ? 'Đã cập nhật thông tin đợt chấm.' : 'Updated session.', 'success');
                      }
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs inline-flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Lưu thay đổi</span>
                  </button>
                </div>
              </div>
            )}

            {/* Responsive 3-column selectors grid */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 lg:gap-2 items-end">
              {/* Session & Academic Year Selector */}
              <div className="md:col-span-5">
                <div className="flex items-center gap-1.5 lg:gap-1 flex-wrap mb-1 lg:mb-0.5">
                  <span className="text-xs lg:text-[11px] font-bold text-slate-800">
                    {isVi ? '1. Đợt Chấm:' : '1. Session:'}
                  </span>
                  <select
                    value={availableAcademicYears.length === 0 ? '' : effectiveYearFilter}
                    onChange={e => setYearFilter(e.target.value)}
                    disabled={availableAcademicYears.length === 0}
                    className="text-[11px] lg:text-[10px] font-bold px-2 lg:px-1.5 py-0.5 lg:py-0 rounded-md border border-slate-300 bg-slate-50 text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60"
                    title="Lọc danh sách đợt chấm theo năm học"
                  >
                    {availableAcademicYears.length === 0 ? (
                      <option value="">-- Năm học trống --</option>
                    ) : (
                      <>
                        <option value="ALL">Tất cả năm học</option>
                        {availableAcademicYears.map(yr => (
                          <option key={yr} value={yr}>
                            NH {yr}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  {activeSession?.isArchived && (
                    <span className="bg-slate-200 text-slate-700 text-[10px] font-bold px-2 py-0.5 rounded-md">
                      Đã lưu trữ
                    </span>
                  )}
                  {activeSession && (
                    !isCurrentTemplateConfigured ? (
                      <button
                        type="button"
                        onClick={() => onOpenAnswerKeys?.(activeSession.id)}
                        className="bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold px-2 py-0.5 rounded-md border border-amber-300 transition whitespace-nowrap"
                        title="Bấm để cài đặt đáp án chuẩn cho đợt này"
                      >
                        Chưa cài Đ/A
                      </button>
                    ) : (
                      <span className="bg-emerald-50 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-md border border-emerald-200 whitespace-nowrap">
                        Đã cài Đ/A
                      </span>
                    )
                  )}
                </div>
                <select
                  value={activeSession ? activeSession.id : ''}
                  onChange={e => onSessionChange(e.target.value)}
                  disabled={visibleSessions.length === 0}
                  className="w-full min-h-[38px] lg:min-h-[28px] bg-slate-50 border border-slate-300 text-slate-800 text-xs lg:text-[11px] font-bold px-2.5 lg:px-2 py-2 lg:py-0.5 rounded-lg lg:rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm truncate disabled:opacity-60"
                >
                      {visibleSessions.length === 0 ? (
                        <option value="">-- Chưa có đợt chấm nào --</option>
                      ) : (
                        visibleSessions.map(s => {
                          const sessRecs = records ? records.filter(r => r.sessionId === s.id) : [];
                          const clsList = mergeClassLists(
                            s.classes,
                            parseClassListInput(s.className || ''),
                            sessRecs.map(r => r.className)
                          );
                          const clsSuffix = clsList.length > 0 ? `${clsList.length} lớp • ` : '';
                          const yearTag = s.academicYear || '2026 - 2027';
                          const keyFlag = !isSessionTemplateConfigured(s) ? ' [Chưa cài Đ/A]' : '';
                          const archiveFlag = s.isArchived ? ' [Đã lưu trữ]' : '';
                          return (
                            <option key={s.id} value={s.id}>
                              {s.name} [{yearTag}] ({clsSuffix}{sessRecs.length} bài){keyFlag}{archiveFlag}
                            </option>
                          );
                        })
                      )}
                    </select>
                  </div>

                  {/* Template Locked to Active Session (Changeable only via "Sửa đợt chấm") */}
                  <div className="md:col-span-3">
                    <div className="flex items-center justify-between gap-1 mb-1 lg:mb-0.5">
                      <label className="text-xs lg:text-[11px] font-bold text-slate-800 inline-flex items-center gap-1">
                        <span>{isVi ? 'Mẫu Phiếu:' : 'Template:'}</span>
                        <span className="text-[10px] font-semibold text-slate-500 inline-flex items-center gap-0.5">
                          <Lock className="w-2.5 h-2.5 text-slate-400" />
                          <span>Cố định</span>
                        </span>
                      </label>
                    </div>
                    <div
                      className="w-full min-h-[38px] lg:min-h-[28px] bg-slate-100/90 border border-slate-200 text-slate-700 text-xs lg:text-[11px] font-bold px-2.5 lg:px-2 py-2 lg:py-0.5 rounded-lg lg:rounded-md flex items-center gap-1.5 shadow-2xs select-none"
                      title="Mẫu phiếu được cố định theo đợt chấm. Dùng nút 'Sửa đợt chấm' ở phía trên nếu cần đổi mẫu phiếu."
                    >
                      <Lock className="w-3.5 h-3.5 lg:w-3 lg:h-3 text-slate-400 flex-shrink-0" />
                      <span className="truncate">
                        {activeSession ? activeTemplate.name : '-- Trống --'}
                      </span>
                    </div>
                  </div>

                  {/* Single-Class Entry / Dropdown for Active Session */}
                  <div className="md:col-span-4">
                    <div className="flex items-center justify-between gap-1 mb-1 lg:mb-0.5">
                      <label className="text-xs lg:text-[11px] font-bold text-slate-800">
                        {isVi ? '2. Lớp Đang Chấm *:' : '2. Active Class *:'}
                      </label>
                      <div className="flex items-center gap-1.5">
                        {activeSession && !isCurrentTemplateConfigured ? (
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                            Chưa cài đáp án
                          </span>
                        ) : (
                          <>
                            {activeSession && !hasClass && !isAddingClass && (
                              <span className="text-[10px] font-bold text-rose-600">
                                Chọn / Nhập lớp
                              </span>
                            )}
                            {activeSession && !isAddingClass && (
                              <button
                                type="button"
                                onClick={() => {
                                  setIsAddingClass(true);
                                  setNewClassDraft('');
                                }}
                                className="text-[11px] lg:text-[10px] font-bold px-2.5 py-1.5 sm:px-2 sm:py-0.5 lg:px-1.5 lg:py-0 min-h-[36px] sm:min-h-0 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition whitespace-nowrap"
                              >
                                + Nhập lớp
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {activeSession && !isCurrentTemplateConfigured ? (
                      <div className="p-2.5 rounded-xl bg-amber-50 border-2 border-amber-300 text-amber-950 space-y-1.5 shadow-xs">
                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-900">
                            <Lock className="w-3.5 h-3.5 text-amber-600" />
                            <span>Khóa nhập lớp</span>
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-200 text-amber-900">
                            Chưa cài Đ/A
                          </span>
                        </div>
                        <p className="text-[10px] text-amber-800 leading-tight">
                          Đợt chấm & mẫu phiếu này chưa cài đáp án. Bắt buộc cài đáp án đầy đủ trước khi cho phép nhập lớp để chấm.
                        </p>
                        <button
                          type="button"
                          onClick={() => onOpenAnswerKeys?.(activeSession?.id || '')}
                          className="w-full min-h-[42px] sm:min-h-[34px] py-2 sm:py-1.5 px-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg transition flex items-center justify-center gap-1 shadow-xs"
                        >
                          <span>Cài Đặt Đáp Án Cho Mẫu Này ➔</span>
                        </button>
                      </div>
                    ) : isAddingClass && activeSession ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={newClassInputRef}
                          type="text"
                          value={newClassDraft}
                          onChange={e => setNewClassDraft(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleConfirmAddClass();
                            } else if (e.key === 'Escape' && sessionClasses.length > 0) {
                              setIsAddingClass(false);
                              setNewClassDraft('');
                            }
                          }}
                          placeholder="Nhập tên lớp (VD: 9A1)..."
                          autoFocus
                          className="flex-1 min-w-0 min-h-[38px] text-xs font-bold px-2.5 py-1.5 rounded-lg border-2 border-indigo-400 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={handleConfirmAddClass}
                          className="px-3 min-h-[38px] bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg whitespace-nowrap"
                        >
                          Bắt đầu
                        </button>
                        {sessionClasses.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsAddingClass(false);
                              setNewClassDraft('');
                            }}
                            className="px-2.5 min-h-[38px] bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap"
                          >
                            Hủy
                          </button>
                        )}
                      </div>
                    ) : (
                      <select
                        ref={topClassSelectRef}
                        value={hasClass ? classNameInput : ''}
                        disabled={!activeSession}
                        onChange={e => {
                          const val = e.target.value;
                          if (val === '__ADD_NEW__') {
                            setIsAddingClass(true);
                            setNewClassDraft('');
                            return;
                          }
                          handleSwitchToClass(val);
                        }}
                        className={`w-full min-h-[38px] lg:min-h-[28px] text-xs lg:text-[11px] font-extrabold px-2.5 lg:px-2 py-2 lg:py-0.5 rounded-lg lg:rounded-md focus:outline-none focus:ring-2 shadow-sm transition disabled:opacity-60 ${
                          !activeSession
                            ? 'bg-slate-50 border border-slate-300 text-slate-500'
                            : hasClass
                              ? 'bg-emerald-50/70 border border-emerald-300 text-emerald-950 focus:ring-emerald-500'
                              : 'bg-amber-50 border-2 border-amber-400 text-slate-900 focus:ring-amber-500'
                        }`}
                      >
                        {!activeSession ? (
                          <option value="">-- Trống --</option>
                        ) : sessionClasses.length === 0 ? (
                          <option value="">-- Nhập lớp để bắt đầu chấm --</option>
                        ) : (
                          <>
                            {(!hasClass || sessionClasses.length > 1) && (
                              <option value="">
                                -- Chọn 1 lớp để chấm ({sessionClasses.length} lớp) --
                              </option>
                            )}
                            {sessionClasses.map(cls => {
                              const cnt = classCountMap.get(cls) || 0;
                              return (
                                <option key={cls} value={cls}>
                                  Lớp {cls}{cnt > 0 ? ` (${cnt} bài đã lưu)` : ''}
                                </option>
                              );
                            })}
                          </>
                        )}
                        {activeSession && (
                          <option value="__ADD_NEW__">+ Nhập lớp mới để chấm...</option>
                        )}
                      </select>
                    )}
                  </div>
            </div>

            {/* Completed Class Isolation Banner (when ending 1 class & starting fresh for next class) */}
            {finishedClassBanner && activeSession && finishedClassBanner.sessionId === activeSession.id && (
              <div className="p-3 rounded-xl bg-teal-50 border border-teal-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-start gap-2 text-teal-950">
                  <CheckCircle className="w-4 h-4 text-teal-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-extrabold">
                      Đã lưu riêng kết quả Lớp {finishedClassBanner.className} ({finishedClassBanner.count} bài)
                    </span>{' '}
                    <span>
                      vào Đợt &ldquo;{finishedClassBanner.sessionName}&rdquo;. Mời nhập lớp mới ở ô <strong>2. Lớp Đang Chấm</strong> phía trên!
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {finishedClassBanner.count > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onExportClassZip?.(finishedClassBanner.sessionId, finishedClassBanner.className)
                        }
                        className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-lg text-[11px] whitespace-nowrap"
                      >
                        Tải ZIP {finishedClassBanner.className}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onExportClassCsv?.(finishedClassBanner.sessionId, finishedClassBanner.className)
                        }
                        className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-[11px] whitespace-nowrap"
                      >
                        Excel {finishedClassBanner.className}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setFinishedClassBanner(null)}
                    className="px-2 py-1 text-teal-700 hover:text-teal-950 font-bold"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}

            {/* Quick Class Switcher Bar for Current Session */}
            {activeSession && sessionClasses.length > 0 && (
              <div
                className={`pt-2 lg:pt-1 border-t border-slate-100 flex flex-wrap items-center gap-1.5 lg:gap-1 text-[11px] ${
                  sessionClasses.length <= 1 ? 'lg:hidden' : ''
                }`}
              >
                <span className="text-slate-500 font-semibold mr-1">
                  Lớp của đợt:
                </span>
                {sessionClasses.map(cls => {
                  const cnt = classCountMap.get(cls) || 0;
                  const isCurrent = classNameInput.trim().toLowerCase() === cls.toLowerCase();
                  return (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => handleSwitchToClass(cls)}
                      className={`px-2.5 py-1 lg:px-2 lg:py-0.5 rounded-lg lg:rounded-md font-bold border transition whitespace-nowrap tabular-nums ${
                        isCurrent
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-slate-50 hover:bg-indigo-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      Lớp {cls}{cnt > 0 ? ` (${cnt})` : ''}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Unconfigured Session Answer Key Warning */}
            {activeSession && !isCurrentTemplateConfigured && (
              <div className="p-2.5 sm:p-3 rounded-xl bg-amber-50 border-2 border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-start gap-2 text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-extrabold">
                      Đợt chấm &ldquo;{activeSession.name}&rdquo; (Mẫu: {activeTemplate.name}) chưa cài đặt đáp án chuẩn!
                    </span>{' '}
                    <span className="text-amber-900">
                      Toàn bộ đáp án hiện đang ở lựa chọn đầu tiên (<strong>A</strong> và <strong>Đ</strong>). Vui lòng thiết lập đáp án cho mẫu phiếu của đợt này trước khi chấm.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenAnswerKeys?.(activeSession.id)}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg text-xs whitespace-nowrap shadow-xs transition self-start sm:self-center"
                >
                  Cài Đáp Án Đợt Này ➔
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {!activeSession ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center">
            <Layers className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base sm:text-lg font-bold text-slate-800">
              {isVi ? 'Chưa Có Đợt Chấm Nào' : 'No Grading Sessions Available'}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {isVi
                ? 'Danh sách đợt chấm và năm học hiện đang trống. Hãy bấm nút bên dưới để tạo đợt chấm mới và nhập các lớp cần chấm.'
                : 'All grading sessions have been removed. Create a new session to select academic year, classes, and begin grading.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewSessionModal}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>{isVi ? 'Tạo Đợt Chấm Mới' : 'Create New Grading Session'}</span>
          </button>
        </div>
      ) : (
        <>
      {/* 2. STEP 3 ACTION TOOLBAR (shown only when Setup Bar is expanded; otherwise merged into the single top row) */}
      {!(
        activeSession &&
        isCurrentTemplateConfigured &&
        Boolean(classNameInput.trim()) &&
        !isEditingSessionMeta &&
        !isAddingClass &&
        ((currentResult || isCameraActive) ? !forceExpandSetupWhileGrading : isSetupCollapsed)
      ) && (
      <div className="shrink-0 bg-white rounded-xl shadow-sm border border-slate-200 p-2 sm:p-2.5 lg:py-1 lg:px-2.5 space-y-2 lg:space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 lg:gap-1.5">
          <div className="flex items-center gap-2 lg:gap-1.5 flex-wrap">
            <span className="text-xs lg:text-[11px] font-bold text-slate-800">
              {isVi ? '3. Quét & Chấm Bài:' : '3. Scan & Grade:'}
            </span>
            {classNameInput.trim() ? (
              <span className="text-xs lg:text-[11px] bg-emerald-50 text-emerald-800 font-bold px-2.5 py-1 lg:px-2 lg:py-0.5 rounded-lg lg:rounded-md border border-emerald-200">
                Đang chấm Lớp {classNameInput.trim()}
              </span>
            ) : !isCurrentTemplateConfigured ? (
              <span className="text-xs lg:text-[11px] bg-amber-50 text-amber-900 font-bold px-2.5 py-1 lg:px-2 lg:py-0.5 rounded-lg lg:rounded-md border border-amber-300">
                🔒 Khóa chấm: Cần cài đáp án trước
              </span>
            ) : (
              <span className="text-xs lg:text-[11px] bg-amber-50 text-amber-800 font-semibold px-2.5 py-1 lg:px-2 lg:py-0.5 rounded-lg lg:rounded-md border border-amber-200">
                Chọn hoặc nhập lớp ở bước 2 để bắt đầu
              </span>
            )}
            {!isCameraActive && (
              <>
                <button
                  type="button"
                  role="switch"
                  aria-checked={sbdRecognitionEnabled}
                  onClick={toggleSbdRecognition}
                  className={`inline-flex items-center gap-2 lg:gap-1 px-3 py-2 lg:px-2 lg:py-0.5 min-h-[42px] lg:min-h-[24px] text-xs lg:text-[11px] font-bold rounded-lg lg:rounded-md border transition whitespace-nowrap ${
                    sbdRecognitionEnabled
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                  title={
                    sbdRecognitionEnabled
                      ? 'Đang BẬT nhận diện & cảnh báo Số báo danh (phù hợp kiểm tra tập trung/thi). Bấm để tắt.'
                      : 'Đang TẮT nhận diện Số báo danh (phù hợp kiểm tra thường xuyên, bỏ qua ô SBD). Bấm để bật.'
                  }
                >
                  <span>Nhận diện SBD:</span>
                  <span
                    className={`relative inline-flex h-4 w-7 lg:h-3.5 lg:w-6 items-center rounded-full transition-colors ${
                      sbdRecognitionEnabled ? 'bg-indigo-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 lg:h-2.5 lg:w-2.5 transform rounded-full bg-white shadow transition-transform ${
                        sbdRecognitionEnabled ? 'translate-x-3.5 lg:translate-x-3' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                  <span className={sbdRecognitionEnabled ? 'text-indigo-700' : 'text-slate-500'}>
                    {sbdRecognitionEnabled ? 'BẬT' : 'TẮT'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSensitivityPanel(prev => !prev)}
                  className={`inline-flex items-center gap-1.5 lg:gap-1 px-3 py-2 lg:px-2 lg:py-0.5 min-h-[42px] lg:min-h-[24px] text-xs lg:text-[11px] font-semibold rounded-lg lg:rounded-md border transition whitespace-nowrap ${
                    showSensitivityPanel
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-300'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                  title="Chỉnh nhanh độ nhạy bắt nét tô mờ / ánh sáng phòng"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 lg:w-3 lg:h-3 text-indigo-600" />
                  <span>Độ nhạy {localSensitivity.sensitivity}%</span>
                  <ChevronDown className={`w-3.5 h-3.5 lg:w-3 lg:h-3 transition-transform ${showSensitivityPanel ? 'rotate-180' : ''}`} />
                </button>
              </>
            )}
          </div>

          {/* Action Buttons — Mobile 2-col touch grid -> Desktop wrap row */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
            {!isCameraActive ? (
              (currentResult || batchQueue.length > 0 || sessionReviewItems.length > 0) ? (
                <>
                  <button
                    onClick={startCamera}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 lg:py-1.5 min-h-[42px] lg:min-h-[32px] text-white text-xs font-bold rounded-xl shadow-sm transition whitespace-nowrap ${
                      !isCurrentTemplateConfigured
                        ? 'bg-slate-400 hover:bg-slate-500 opacity-80'
                        : 'bg-indigo-600 hover:bg-indigo-700'
                    }`}
                    title={!isCurrentTemplateConfigured ? 'Cần cài đặt đáp án trước khi bật camera' : 'Soi camera trực tiếp'}
                  >
                    <Camera className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                    <span>Soi Camera</span>
                  </button>

                  <button
                    onClick={() => void handleNativeCameraCaptureClick()}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 lg:py-1.5 min-h-[42px] lg:min-h-[32px] text-white text-xs font-bold rounded-xl shadow-sm transition whitespace-nowrap ${
                      !isCurrentTemplateConfigured
                        ? 'bg-slate-400 hover:bg-slate-500 opacity-80'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                    title={!isCurrentTemplateConfigured ? 'Cần cài đặt đáp án trước khi chụp ảnh' : 'Chụp ảnh sắc nét bằng camera điện thoại hoặc webcam máy tính'}
                  >
                    <Camera className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                    <span>Chụp Ảnh Máy</span>
                  </button>

                  <button
                    onClick={() => triggerProtectedFilePicker(fileInputRef)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 lg:py-1.5 min-h-[42px] lg:min-h-[32px] text-xs font-bold rounded-xl border transition whitespace-nowrap ${
                      !isCurrentTemplateConfigured
                        ? 'bg-slate-100 text-slate-400 border-slate-300'
                        : 'bg-white hover:bg-indigo-50 text-indigo-800 border-indigo-300'
                    }`}
                    title={!isCurrentTemplateConfigured ? 'Cần cài đặt đáp án trước khi tải ảnh / PDF' : 'Tải ảnh hoặc file PDF scan cả lớp từ máy tính'}
                  >
                    <Upload className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-indigo-600" />
                    <span>Tải Ảnh / PDF</span>
                  </button>

                  <button
                    onClick={() => void triggerProtectedDrivePicker(false)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 lg:py-1.5 min-h-[42px] lg:min-h-[32px] text-xs font-bold rounded-xl border transition whitespace-nowrap ${
                      !isCurrentTemplateConfigured
                        ? 'bg-slate-100 text-slate-400 border-slate-300'
                        : 'bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-300'
                    }`}
                    title={!isCurrentTemplateConfigured ? 'Cần cài đặt đáp án trước khi mở từ Google Drive' : 'Mở trực tiếp file PDF hoặc ảnh bài thi từ Google Drive'}
                  >
                    <Cloud className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-blue-600" />
                    <span>Mở từ Drive</span>
                  </button>

                  {classNameInput.trim() && (
                    <button
                      type="button"
                      onClick={() => void handleFinishCurrentClass()}
                      className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 lg:py-1.5 min-h-[42px] lg:min-h-[32px] bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold rounded-xl shadow-sm transition whitespace-nowrap"
                      title="Kết thúc lượt chấm lớp hiện tại và lưu toàn bộ kết quả"
                    >
                      <CheckCircle className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                      <span>Kết thúc chấm</span>
                    </button>
                  )}
                </>
              ) : null
            ) : (
              <div className="col-span-2 flex items-center gap-2 flex-wrap w-full">
                <button
                  type="button"
                  role="switch"
                  aria-checked={sbdRecognitionEnabled}
                  onClick={toggleSbdRecognition}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] lg:min-h-[38px] text-xs font-bold rounded-xl border transition whitespace-nowrap ${
                    sbdRecognitionEnabled
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100'
                      : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                  }`}
                  title={
                    sbdRecognitionEnabled
                      ? 'Đang BẬT nhận diện & kiểm tra Số báo danh (SBD). Bấm để tắt.'
                      : 'Đang TẮT nhận diện SBD (kiểm tra thường xuyên). Bấm để bật.'
                  }
                >
                  <span>SBD:</span>
                  <span
                    className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                      sbdRecognitionEnabled ? 'bg-indigo-600' : 'bg-slate-400'
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                        sbdRecognitionEnabled ? 'translate-x-3.5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                  <span>{sbdRecognitionEnabled ? 'BẬT' : 'TẮT'}</span>
                </button>
                <button
                  onClick={() => setAutoCaptureEnabled(prev => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] lg:min-h-[38px] text-xs font-bold rounded-xl border transition whitespace-nowrap ${
                    autoCaptureEnabled
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                      : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                  }`}
                  title="Bật/tắt chế độ tự động chụp, chấm và lưu khi camera bắt được bài thi"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{autoCaptureEnabled ? 'Tự động chấm: BẬT' : 'Tự động chấm: TẮT'}</span>
                </button>
                {liveGradedCount > 0 && (
                  <span className="px-3 py-2 bg-indigo-100 text-indigo-900 text-xs font-bold rounded-xl border border-indigo-200 tabular-nums">
                    Đã lưu: {liveGradedCount} bài
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Collapsible Quick OMR Sensitivity Presets */}
        {showSensitivityPanel && !isCameraActive && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[11px] font-semibold text-slate-600">
              Chọn nhanh độ nhạy nhận diện dấu tô:
            </span>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-1.5 w-full sm:w-auto">
              {[
                { key: 'balanced' as const, label: 'Cân bằng (50%)' },
                { key: 'faint_pencil' as const, label: 'Bút chì mờ (75%)' },
                { key: 'high_contrast' as const, label: 'Chống lem (25%)' },
                { key: 'low_light' as const, label: 'Thiếu sáng (85%)' }
              ].map(preset => {
                const isSelected = localSensitivity.presetName === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => applyQuickSensitivityPreset(preset.key)}
                    className={`min-h-[40px] lg:min-h-0 px-2.5 py-2 lg:py-1.5 rounded-lg font-bold border text-xs lg:text-[11px] transition whitespace-nowrap ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
      )}

      {/* Active Retake Target Banner */}
      {activeRetakeTarget && (
        <div className="shrink-0 p-2.5 lg:py-1.5 lg:px-3 bg-indigo-50 border-2 border-indigo-400 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center flex-shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-indigo-950 flex items-center gap-1.5 flex-wrap">
                <span>Đang chụp chấm lại cho: {activeRetakeTarget.studentName}</span>
                {activeRetakeTarget.className && (
                  <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold text-[11px]">
                    Lớp {activeRetakeTarget.className}
                  </span>
                )}
                {activeRetakeTarget.gradingStatus === 'error' && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold text-[10px]">
                    Bài lỗi
                  </span>
                )}
              </div>
              <p className="text-[11px] text-indigo-800 mt-0.5">
                Bật Camera, chụp ảnh hoặc tải lại ảnh bài thi — kết quả mới sẽ ghi đè vào đúng vị trí bài này trong Sổ Điểm.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
            {!isCameraActive && (
              <button
                type="button"
                onClick={startCamera}
                className="min-h-[40px] lg:min-h-0 px-3 py-2 lg:px-2.5 lg:py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs lg:text-[11px] inline-flex items-center justify-center gap-1 shadow-2xs transition"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Soi Camera</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleNativeCameraCaptureClick()}
              className="min-h-[40px] lg:min-h-0 px-3 py-2 lg:px-2.5 lg:py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs lg:text-[11px] inline-flex items-center justify-center gap-1 shadow-2xs transition"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Chụp Ảnh Máy</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRetakeTargetState(null);
                onClearRetakeTarget?.();
                setSaveNotice(null);
              }}
              className="col-span-2 sm:col-span-1 min-h-[40px] lg:min-h-0 px-3 py-2 lg:px-2.5 lg:py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold rounded-lg text-xs lg:text-[11px] transition"
            >
              Hủy chụp lại
            </button>
          </div>
        </div>
      )}

      {/* Unrecognized / Failed 4-corner Capture Banner (allows saving error sheet OR retaking) */}
      {failedCaptureDataUrl && (
        <div className="shrink-0 p-2.5 lg:py-1.5 lg:px-3 bg-rose-50 border-2 border-rose-400 rounded-xl space-y-2 text-xs shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
              <div>
                <div className="font-extrabold text-rose-950">
                  Không nhận diện được 4 mốc góc để chấm tự động
                </div>
                <p className="text-[11px] text-rose-800 mt-0.5">
                  {failedCaptureMessage || 'Ảnh bị mờ, thiếu góc hoặc lệch.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              <button
                type="button"
                onClick={() => void handleSaveAsErrorRecord(failedCaptureMessage || undefined)}
                className="flex-1 sm:flex-none min-h-[42px] lg:min-h-0 px-3 py-2 lg:py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-extrabold rounded-lg text-xs inline-flex items-center justify-center gap-1.5 shadow-xs transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Lưu bài lỗi vào Sổ Điểm (chấm sau)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFailedCaptureDataUrl(null);
                  setFailedCaptureMessage(null);
                  if (isCameraActive) {
                    resumeCameraScanning();
                  } else {
                    void handleNativeCameraCaptureClick();
                  }
                }}
                className="flex-1 sm:flex-none min-h-[42px] lg:min-h-0 px-3 py-2 lg:py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-bold rounded-lg text-xs inline-flex items-center justify-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Chụp lại ảnh khác</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live & Active-Class Session Review Bar (only outside 2-col view; when in 2-col view it lives in the Left card header popover) */}
      {!isCameraActive && !currentResult && batchQueue.length === 0 && sessionReviewItems.length > 0 && (
        <div className="shrink-0 p-2.5 lg:py-1.5 lg:px-3 bg-emerald-50/80 border border-emerald-200 rounded-xl space-y-2 lg:space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span className="font-extrabold text-emerald-950">
                {isVi
                  ? `Phúc khảo phiên chấm Lớp ${classNameInput.trim() || ''} (${sessionReviewItems.length} bài)`
                  : `Session Review (${sessionReviewItems.length} graded)`}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              <button
                type="button"
                onClick={startCamera}
                className="flex-1 sm:flex-none min-h-[40px] lg:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 lg:px-2.5 lg:py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs lg:text-[11px] shadow-xs transition whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Tiếp tục Soi Camera</span>
              </button>
              <button
                type="button"
                onClick={() => void handleFinishCurrentClass()}
                className="flex-1 sm:flex-none min-h-[40px] lg:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 lg:px-2.5 lg:py-1 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-lg text-xs lg:text-[11px] shadow-xs transition whitespace-nowrap"
              >
                <CheckCircle className="w-3.5 h-3.5" />
                <span>Kết thúc chấm</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {sessionReviewItems.map((item, idx) => {
              const isSelected = idx === activeReviewIdx && activeSavedRecordId === item.recordId;
              const isItemError = item.record?.gradingStatus === 'error';
              return (
                <div
                  key={item.recordId}
                  className={`flex-shrink-0 rounded-lg border transition flex items-center ${
                    isItemError
                      ? isSelected
                        ? 'bg-rose-700 text-white border-rose-800 shadow-sm'
                        : 'bg-rose-50 text-rose-900 border-rose-300'
                      : isSelected
                        ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm'
                        : 'bg-white hover:bg-indigo-50 text-slate-800 border-emerald-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void loadSessionReviewItem(idx)}
                    className="min-h-[40px] lg:min-h-0 px-2.5 py-1.5 text-left flex items-center gap-1.5"
                  >
                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      #{idx + 1}
                    </span>
                    <span className="font-bold text-[11px] max-w-[120px] truncate">
                      {item.studentId ? `SBD ${item.studentId}` : item.studentName}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums bg-emerald-100 text-emerald-800">
                      {isItemError ? 'LỖI' : `${item.totalScore.toFixed(2)}đ`}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Batch Queue Progress Bar (only outside 2-col view; when grading/scanning it lives cleanly inside Left card header) */}
      {!currentResult && !isCameraActive && batchQueue.length > 0 && (() => {
        const uniqueFileCount = new Set(batchQueue.map(b => b.sourceFileName || b.name)).size;
        return (
          <div className="shrink-0 p-2.5 lg:py-1.5 lg:px-3 bg-indigo-50 border border-indigo-200 rounded-xl space-y-2 lg:space-y-1 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-indigo-950 flex items-center gap-1.5 truncate">
                <Package className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                <span>
                  Hàng đợi: <strong>{batchIdx + 1}/{batchQueue.length} trang</strong>
                  {uniqueFileCount > 1 ? ` (${uniqueFileCount} tệp)` : ''} • {batchQueue[batchIdx]?.name}
                </span>
              </span>
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  onClick={() => triggerProtectedFilePicker(appendFileInputRef)}
                  disabled={isBatchRunning || isProcessing}
                  className="min-h-[40px] lg:min-h-0 px-2.5 py-1.5 lg:py-1 bg-white hover:bg-indigo-100 text-indigo-700 font-bold border border-indigo-200 rounded-lg text-xs transition flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm từ máy</span>
                </button>
                <button
                  onClick={() => void triggerProtectedDrivePicker(true)}
                  disabled={isBatchRunning || isProcessing}
                  className="min-h-[40px] lg:min-h-0 px-2.5 py-1.5 lg:py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold border border-blue-200 rounded-lg text-xs transition flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Thêm từ Drive</span>
                </button>
                {!isBatchRunning ? (
                  <button
                    onClick={handleBatchGradeAll}
                    disabled={isProcessing}
                    className="min-h-[40px] lg:min-h-0 px-3 py-1.5 lg:py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg shadow-sm transition text-xs disabled:opacity-50"
                  >
                    Chấm tất cả ({batchQueue.length})
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      batchCancelRef.current = true;
                    }}
                    className="min-h-[40px] lg:min-h-0 px-3 py-1.5 lg:py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg shadow-sm transition text-xs"
                  >
                    Dừng ({batchIdx + 1}/{batchQueue.length})
                  </button>
                )}
                <button
                  onClick={() => {
                    if (isBatchRunning) return;
                    setBatchQueue([]);
                    setBatchIdx(0);
                    setBatchSummary(null);
                  }}
                  disabled={isBatchRunning}
                  className="min-h-[40px] lg:min-h-0 px-2.5 py-1.5 lg:py-1 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  Xóa
                </button>
              </div>
            </div>
            {batchSummary && (
              <div className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg font-semibold flex items-center gap-1.5">
                <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>{batchSummary}</span>
              </div>
            )}
          </div>
        );
      })()}

      {/* PROCESSING ALERT */}
      {isProcessing && (
        <div className="shrink-0 rounded-xl p-2.5 lg:py-1.5 bg-indigo-50 border border-indigo-200 text-indigo-900 flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
          <RefreshCw className="animate-spin w-4 h-4 text-indigo-600 shrink-0" />
          <span>{processingMsg}</span>
        </div>
      )}

      {/* MAIN VIEWPORT: ~68% LEFT CANVAS PROOF & ~32% RIGHT SCORECARD */}
      {(currentResult || isCameraActive) ? (
        <div className="grid grid-cols-1 lg:grid-cols-[66fr_34fr] xl:grid-cols-[68fr_32fr] gap-2 lg:flex-1 lg:min-h-0">
          {isImageExpanded && (
            <div
              className="fixed inset-0 z-40 bg-slate-950/75 backdrop-blur-xs"
              onClick={() => setIsImageExpanded(false)}
              aria-hidden="true"
            />
          )}
          {/* LEFT: CANONICAL DISPLAY CANVAS (Expands fullscreen cleanly when toggled) */}
          <div
            className={
              isImageExpanded
                ? 'fixed inset-2 sm:inset-3 z-50 bg-white rounded-2xl shadow-2xl border border-slate-300 p-2 sm:p-2.5 flex flex-col gap-1.5 min-h-0'
                : 'bg-white rounded-xl sm:rounded-2xl shadow-sm border border-slate-200 p-2 lg:p-1.5 flex flex-col gap-1.5 lg:gap-1 lg:min-h-0 lg:h-full'
            }
          >
          {/* Compact Left Header: Title + Score + Camera/Result Switcher + Embedded Queue / Review Popover + Flip/Rotate/Expand */}
          <div className="shrink-0 flex items-center justify-between gap-1.5 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 whitespace-nowrap">
                {isCameraActive ? 'Soi Camera Trực Tiếp' : (currentResult ? 'Ảnh Bài Thi' : 'Khung Quét Bài Thi')}
              </h3>
              <span className={`text-[10px] sm:text-xs px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1 whitespace-nowrap tabular-nums ${
                isCameraActive
                  ? cameraScanPhase === 'paused_result'
                    ? currentResult?.examCodeStatus && currentResult.examCodeStatus !== 'valid'
                      ? 'bg-rose-100 text-rose-900 border border-rose-300'
                      : 'bg-amber-100 text-amber-900 border border-amber-300'
                    : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  : currentResult?.examCodeStatus && currentResult.examCodeStatus !== 'valid'
                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                    : 'bg-indigo-100 text-indigo-700'
              }`}>
                {isCameraActive
                  ? cameraStatus
                  : currentResult
                    ? currentResult.examCodeStatus && currentResult.examCodeStatus !== 'valid'
                      ? '⚠️ Lỗi Mã đề'
                      : `${currentResult.totalScore.toFixed(2)}đ`
                    : 'Sẵn sàng'}
              </span>

              {/* Smart View Switcher inside Left Frame Header when Camera is Active */}
              {isCameraActive && currentResult && (
                <div className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex items-center bg-slate-100 border border-slate-200 rounded-lg p-1 sm:p-0.5 gap-1.5 sm:gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (cameraScanPhaseRef.current === 'paused_result') {
                        resumeCameraScanning();
                      } else {
                        setCameraViewModeSynced('camera');
                      }
                    }}
                    className={`min-h-[40px] sm:min-h-[26px] px-2.5 sm:px-2 py-1.5 sm:py-0.5 rounded-md text-xs sm:text-[11px] font-bold inline-flex items-center justify-center gap-1 transition whitespace-nowrap ${
                      cameraViewMode === 'camera'
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    <span>Màn hình Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCameraViewModeSynced('result')}
                    className={`min-h-[40px] sm:min-h-[26px] px-2.5 sm:px-2 py-1.5 sm:py-0.5 rounded-md text-xs sm:text-[11px] font-bold inline-flex items-center justify-center gap-1 transition whitespace-nowrap tabular-nums ${
                      cameraViewMode === 'result'
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'text-emerald-800 hover:bg-white'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    <span>
                      Ảnh vừa chấm (
                      {currentResult.examCodeStatus && currentResult.examCodeStatus !== 'valid'
                        ? 'Lỗi'
                        : `${currentResult.totalScore.toFixed(2)}đ`}
                      )
                    </span>
                  </button>
                </div>
              )}

              {/* Embedded Batch Queue Compact Badge & Controls (saves a whole horizontal bar!) */}
              {batchQueue.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1 sm:px-1.5 sm:py-0.5 w-full sm:w-auto">
                  <span
                    className="text-[11px] font-bold text-indigo-900 inline-flex items-center gap-1 tabular-nums"
                    title={batchQueue[batchIdx]?.name}
                  >
                    <Package className="w-3 h-3 text-indigo-600" />
                    <span>Hàng đợi: {batchIdx + 1}/{batchQueue.length}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => triggerProtectedFilePicker(appendFileInputRef)}
                    disabled={isBatchRunning || isProcessing}
                    className="min-h-[36px] sm:min-h-0 px-2.5 py-1 sm:px-1.5 sm:py-0.5 bg-white hover:bg-indigo-100 text-indigo-700 font-bold border border-indigo-200 rounded text-[11px] sm:text-[10px] transition disabled:opacity-50"
                    title="Thêm ảnh hoặc PDF từ máy vào hàng đợi"
                  >
                    + Máy
                  </button>
                  <button
                    type="button"
                    onClick={() => void triggerProtectedDrivePicker(true)}
                    disabled={isBatchRunning || isProcessing}
                    className="min-h-[36px] sm:min-h-0 px-2.5 py-1 sm:px-1.5 sm:py-0.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold border border-blue-200 rounded text-[11px] sm:text-[10px] transition disabled:opacity-50"
                    title="Thêm ảnh hoặc PDF từ Google Drive vào hàng đợi"
                  >
                    + Drive
                  </button>
                  {!isBatchRunning ? (
                    <button
                      type="button"
                      onClick={handleBatchGradeAll}
                      disabled={isProcessing}
                      className="min-h-[36px] sm:min-h-0 px-2.5 py-1 sm:px-2 sm:py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-[11px] sm:text-[10px] transition disabled:opacity-50 whitespace-nowrap"
                    >
                      Chấm tất cả ({batchQueue.length})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        batchCancelRef.current = true;
                      }}
                      className="min-h-[36px] sm:min-h-0 px-2.5 py-1 sm:px-2 sm:py-0.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded text-[11px] sm:text-[10px] transition whitespace-nowrap"
                    >
                      Dừng ({batchIdx + 1}/{batchQueue.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (isBatchRunning) return;
                      setBatchQueue([]);
                      setBatchIdx(0);
                      setBatchSummary(null);
                    }}
                    disabled={isBatchRunning}
                    className="min-h-[36px] sm:min-h-0 px-2.5 py-1 sm:px-1.5 sm:py-0.5 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded text-[11px] sm:text-[10px] font-bold disabled:opacity-50"
                    title="Xóa hàng đợi hiện tại"
                  >
                    Xóa
                  </button>
                </div>
              )}

              {/* Embedded Session Review Quick-Jump Popover (when reviewing saved sheets without batch queue) */}
              {!isCameraActive && batchQueue.length === 0 && sessionReviewItems.length > 0 && (
                <div className="relative" ref={sessionReviewPopoverRef}>
                  <button
                    type="button"
                    onClick={() => setShowSessionReviewPopover(prev => !prev)}
                    className="min-h-[40px] sm:min-h-0 px-3 py-1.5 sm:px-2 sm:py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs sm:text-[11px] font-bold inline-flex items-center gap-1 transition whitespace-nowrap"
                    title="Mở nhanh danh sách các bài đã chấm trong lớp này"
                  >
                    <span>Danh sách ({sessionReviewItems.length})</span>
                    <ChevronDown className={`w-3.5 h-3.5 sm:w-3 sm:h-3 transition-transform ${showSessionReviewPopover ? 'rotate-180' : ''}`} />
                  </button>

                  {showSessionReviewPopover && (
                    <div className="absolute left-0 mt-1.5 w-[min(18rem,calc(100vw-2.5rem))] max-h-64 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 z-40 space-y-1 text-xs">
                      <div className="px-2 py-1 text-[11px] font-extrabold text-slate-600 border-b border-slate-100 flex items-center justify-between">
                        <span>Phúc khảo Lớp {classNameInput.trim() || ''}</span>
                        <span>{sessionReviewItems.length} bài</span>
                      </div>
                      {sessionReviewItems.map((item, idx) => {
                        const isSelected = idx === activeReviewIdx && activeSavedRecordId === item.recordId;
                        const isItemError = item.record?.gradingStatus === 'error';
                        return (
                          <div
                            key={item.recordId}
                            className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5 sm:py-1 ${
                              isItemError
                                ? isSelected
                                  ? 'bg-rose-600 text-white border-rose-700'
                                  : 'bg-rose-50 text-rose-900 border-rose-200'
                                : isSelected
                                  ? 'bg-indigo-600 text-white border-indigo-700'
                                  : 'bg-slate-50 hover:bg-indigo-50 text-slate-800 border-slate-200'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setShowSessionReviewPopover(false);
                                void loadSessionReviewItem(idx);
                              }}
                              className="flex-1 min-w-0 min-h-[36px] sm:min-h-0 text-left flex items-center gap-1.5"
                            >
                              <span className="text-[10px] font-black opacity-80">#{idx + 1}</span>
                              <span className="font-bold text-[11px] truncate">
                                {item.studentId ? `SBD ${item.studentId}` : item.studentName}
                              </span>
                            </button>
                            <span className="text-[10px] font-bold tabular-nums shrink-0">
                              {isItemError ? 'LỖI' : `${item.totalScore.toFixed(2)}đ`}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setShowSessionReviewPopover(false);
                                handleStartLocalRetake(item.record, false);
                              }}
                              title="Chụp chấm lại bài này"
                              className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 flex items-center justify-center hover:opacity-80 shrink-0"
                            >
                              <Camera className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {batchSummary && batchQueue.length > 0 && (
                <span className="text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md truncate max-w-[180px]" title={batchSummary}>
                  ✓ {batchSummary}
                </span>
              )}

              {!isCameraActive && saveNotice && (
                <span
                  className="hidden sm:inline-block text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md truncate max-w-[220px] xl:max-w-[280px]"
                  title={saveNotice}
                >
                  {saveNotice}
                </span>
              )}
            </div>

            {!isCameraActive && currentResult && (
              <div className="flex items-center gap-2 sm:gap-1.5 shrink-0">
                <button
                  onClick={() => {
                    if (currentResult.warpedCanvas) {
                      flipCanvasHorizontal(currentResult.warpedCanvas);
                      const regraded = gradeWarpedCanvasWithValidation(
                        currentResult.warpedCanvas,
                        studentNameInput || currentResult.studentName
                      );
                      const hasExamErr = Boolean(regraded.examCodeStatus && regraded.examCodeStatus !== 'valid');
                      const hasSbdErr = hasSbdValidationError(regraded.sbdStatus);
                      setStudentIdInput(regraded.studentId || '');
                      if (!hasExamErr && answerKeys[regraded.examCode]) {
                        setSelectedExamCode(regraded.examCode);
                      }
                      setCurrentResult(regraded);
                      if (!hasExamErr) {
                        persistEditedRecord(regraded);
                      }
                      playAudioFeedback(hasExamErr ? 'error' : hasSbdErr ? 'warning' : 'success', soundEnabled);
                    }
                  }}
                  title="Lật ảnh"
                  className="min-h-[40px] sm:min-h-0 px-3 py-1.5 sm:px-2 sm:py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs sm:text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <FlipHorizontal className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  <span>Lật</span>
                </button>
                <button
                  onClick={() => {
                    if (currentResult.warpedCanvas) {
                      rotateCanvas180(currentResult.warpedCanvas);
                      const regraded = gradeWarpedCanvasWithValidation(
                        currentResult.warpedCanvas,
                        studentNameInput || currentResult.studentName
                      );
                      const hasExamErr = Boolean(regraded.examCodeStatus && regraded.examCodeStatus !== 'valid');
                      const hasSbdErr = hasSbdValidationError(regraded.sbdStatus);
                      setStudentIdInput(regraded.studentId || '');
                      if (!hasExamErr && answerKeys[regraded.examCode]) {
                        setSelectedExamCode(regraded.examCode);
                      }
                      setCurrentResult(regraded);
                      if (!hasExamErr) {
                        persistEditedRecord(regraded);
                      }
                      playAudioFeedback(hasExamErr ? 'error' : hasSbdErr ? 'warning' : 'success', soundEnabled);
                    }
                  }}
                  title="Xoay ngược ảnh 180° và chấm lại"
                  className="min-h-[40px] sm:min-h-0 px-3 py-1.5 sm:px-2 sm:py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs sm:text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1"
                >
                  <RotateCw className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  <span>Xoay 180°</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsImageExpanded(prev => !prev)}
                  title={isImageExpanded ? 'Thu nhỏ ảnh bài thi (Esc)' : 'Phóng to ảnh bài thi toàn màn hình'}
                  className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 sm:px-2 sm:py-0.5 rounded-lg border text-xs sm:text-[11px] font-bold whitespace-nowrap inline-flex items-center gap-1 transition ${
                    isImageExpanded
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600 shadow-xs'
                      : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                  }`}
                >
                  {isImageExpanded ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                      <span>Thu nhỏ</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                      <span>Phóng to</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Unified Single Stage Viewfinder: Switches cleanly between Live Camera <video> and Graded Result Image */}
          <div
            className={`relative rounded-xl overflow-hidden border flex items-center justify-center w-full mx-auto min-h-[260px] sm:min-h-[320px] ${
              isImageExpanded ? 'flex-1 min-h-0' : 'lg:flex-1 lg:min-h-0'
            } ${
              isCameraActive
                ? 'bg-slate-950 border-slate-700'
                : 'bg-slate-100 border-slate-200 aspect-[4/3] sm:aspect-[16/9] lg:aspect-auto'
            }`}
          >
            {isCameraActive ? (
              <>
                {/* Live Camera Stream + 4-Corner Guide Canvas stay mounted seamlessly so video never drops when switching tabs */}
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-150 ${
                    cameraViewMode === 'result' && currentResult
                      ? 'opacity-0 pointer-events-none'
                      : 'opacity-100'
                  }`}
                />
                <canvas
                  ref={liveOverlayCanvasRef}
                  className={`absolute inset-0 w-full h-full object-contain pointer-events-none transition-opacity duration-150 ${
                    cameraViewMode === 'result' && currentResult
                      ? 'opacity-0'
                      : 'opacity-100'
                  }`}
                />

                {cameraViewMode === 'camera' && (
                  <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 z-10">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950/75 backdrop-blur-xs border border-white/15 text-[11px] font-bold text-white shadow-sm">
                      Căn 4 mốc đen góc phiếu nằm trong khung ngắm
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950/75 backdrop-blur-xs border border-white/15 text-[11px] font-bold text-emerald-300 shadow-sm tabular-nums hidden sm:inline">
                      {cameraStatus}
                    </span>
                  </div>
                )}

                {cameraViewMode === 'result' && currentResult ? (
                  <div className="relative z-10 w-full lg:h-full flex flex-col gap-2 lg:gap-1.5 p-2 sm:p-2.5 bg-slate-900 lg:overflow-y-auto">
                    {/* Top Result Header Bar inside Viewfinder with Delete Action */}
                    <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 sm:py-1.5 rounded-xl bg-slate-800/95 border border-slate-700 text-white">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className="text-[11px] font-bold text-slate-200 whitespace-nowrap">
                          {isVi ? 'Ảnh kết quả vừa chấm:' : 'Graded sheet:'}
                        </span>
                        {currentResult.examCodeStatus && currentResult.examCodeStatus !== 'valid' ? (
                          <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-rose-500/25 text-rose-200 border border-rose-400/60">
                            ⚠️ Lỗi Mã đề
                          </span>
                        ) : (
                          <>
                            <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-emerald-500/25 text-emerald-300 border border-emerald-400/50 tabular-nums">
                              {currentResult.totalScore.toFixed(2)}đ
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/25 text-indigo-200 border border-indigo-400/50 tabular-nums">
                              Mã {currentResult.examCode}
                            </span>
                          </>
                        )}
                        {hasSbdValidationError(currentResult.sbdStatus) ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/60">
                            ⚠️ Thiếu SBD
                          </span>
                        ) : (studentIdInput || currentResult.studentId) ? (
                          <span className="text-xs font-semibold text-slate-200 truncate tabular-nums">
                            SBD {studentIdInput || currentResult.studentId}
                          </span>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-1.5 w-full sm:w-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleDeleteCurrentSheet()}
                          className="min-h-[42px] sm:min-h-[30px] px-3 py-2 sm:px-2.5 sm:py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 sm:gap-1 shadow-xs transition whitespace-nowrap"
                          title="Xóa bài vừa chấm khỏi Sổ điểm & hàng đợi, mở lại Camera ngay để quét lại"
                        >
                          <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          <span>Xóa bài này</span>
                        </button>
                        <button
                          type="button"
                          onClick={resumeCameraScanning}
                          className="min-h-[42px] sm:min-h-[30px] px-3 py-2 sm:px-2.5 sm:py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 sm:gap-1 shadow-xs transition whitespace-nowrap"
                          title="Quay lại màn hình Camera để quét bài tiếp theo"
                        >
                          <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          <span>Quét tiếp</span>
                        </button>
                      </div>
                    </div>

                    {/* Prominent Interactive Alert & Quick-Fix Panel inside Viewfinder when Exam Code or SBD fails */}
                    <div className="shrink-0">{renderValidationAlertPanel('camera')}</div>

                    {/* Interactive Annotated Graded Sheet inside Viewfinder (auto-fits remaining 100vh height) */}
                    {currentResult.annotatedDataUrl && (
                      <div className="flex-1 min-h-[160px] lg:min-h-0 relative rounded-xl overflow-hidden border border-slate-600 bg-white shadow-inner flex items-center justify-center p-1">
                        <img
                          src={currentResult.annotatedDataUrl}
                          alt="Kết quả chấm trực tiếp"
                          onClick={e => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const imgW = e.currentTarget.naturalWidth || 1000;
                            const imgH = e.currentTarget.naturalHeight || ANNOTATED_CANVAS_H;
                            const clickX = ((e.clientX - rect.left) * imgW) / rect.width;
                            const clickY = ((e.clientY - rect.top) * imgH) / rect.height;
                            handleSheetPointClick(clickX, clickY);
                          }}
                          className="max-w-full max-h-full w-auto h-auto object-contain block cursor-crosshair"
                          title="Chạm trực tiếp vào vòng tô Mã đề, SBD hoặc ô đáp án trên ảnh để sửa"
                        />
                      </div>
                    )}

                    {/* Feedback Banner inside Viewfinder */}
                    {cameraFeedback && (
                      <div
                        className={`shrink-0 px-3 py-1.5 rounded-xl border flex items-start gap-2 text-xs ${
                          cameraFeedback.type === 'error'
                            ? 'bg-rose-950/95 border-rose-400 text-rose-100'
                            : cameraFeedback.type === 'duplicate' || cameraFeedback.type === 'warning'
                              ? 'bg-amber-950/90 border-amber-400 text-amber-100'
                              : 'bg-emerald-950/90 border-emerald-400 text-emerald-100'
                        }`}
                      >
                        {cameraFeedback.type === 'error' ? (
                          <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                        ) : cameraFeedback.type === 'duplicate' || cameraFeedback.type === 'warning' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-extrabold">{cameraFeedback.title}</div>
                          {cameraFeedback.detail && (
                            <div className="text-[11px] opacity-90 truncate mt-0.5">{cameraFeedback.detail}</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  cameraFeedback && (
                    <div
                      className={`absolute bottom-3 left-3 right-3 px-3.5 py-2.5 rounded-xl shadow-lg backdrop-blur-md border flex items-start gap-2.5 text-xs z-10 ${
                        cameraFeedback.type === 'error'
                          ? 'bg-rose-950/95 border-rose-400 text-rose-100'
                          : cameraFeedback.type === 'duplicate' || cameraFeedback.type === 'warning'
                            ? 'bg-amber-950/90 border-amber-400 text-amber-100'
                            : cameraFeedback.type === 'success'
                              ? 'bg-emerald-950/90 border-emerald-400 text-emerald-100'
                              : 'bg-slate-900/90 border-slate-500 text-white'
                      }`}
                    >
                      {cameraFeedback.type === 'error' ? (
                        <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                      ) : cameraFeedback.type === 'duplicate' || cameraFeedback.type === 'warning' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-extrabold">{cameraFeedback.title}</div>
                        {cameraFeedback.detail && (
                          <div className="text-[11px] opacity-90 truncate mt-0.5">{cameraFeedback.detail}</div>
                        )}
                      </div>
                    </div>
                  )
                )}
              </>
            ) : currentResult ? (
              <canvas
                ref={canvasRef}
                onClick={handleCanvasClick}
                className="w-full h-full object-contain cursor-crosshair block"
              />
            ) : (
              <div className="p-6 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-xl bg-slate-900 border border-slate-800 text-indigo-400 flex items-center justify-center">
                  <Camera className="w-6 h-6" />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    onClick={() => void startCamera()}
                    className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow transition flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Soi Camera</span>
                  </button>
                  <button
                    onClick={() => void handleNativeCameraCaptureClick()}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow transition flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Chụp Ảnh Máy</span>
                  </button>
                  <button
                    onClick={() => triggerProtectedFilePicker(fileInputRef)}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg border border-slate-700 transition flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Tải tệp</span>
                  </button>
                  <button
                    onClick={() => void triggerProtectedDrivePicker(false)}
                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow transition flex items-center gap-1.5"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>Mở từ Drive</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Exam Code & SBD Alert + Quick-Fix Panel for uploaded images / PDFs */}
          {!isCameraActive && (
            <div className="shrink-0">{renderValidationAlertPanel('standard')}</div>
          )}

          {/* Single Ergonomic Thumb-Zone Camera Control Bar (2-col Mobile Grid -> Desktop Horizontal Row) */}
          {isCameraActive && (
            <div className="shrink-0 grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const nextFacing: 'environment' | 'user' =
                    cameraFacingRef.current === 'environment' ? 'user' : 'environment';
                  stopCamera();
                  setTimeout(() => {
                    void startCamera(nextFacing);
                  }, 180);
                }}
                className={`${
                  cameraViewMode === 'result' && currentResult ? 'order-4 sm:order-1' : 'order-2 sm:order-1'
                } min-h-[44px] sm:min-h-[46px] px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl border border-slate-300 flex items-center justify-center gap-1.5 text-xs font-bold transition shrink-0`}
                title="Đổi camera trước / sau"
              >
                <SwitchCamera className="w-5 h-5" />
                <span>Đổi cam</span>
              </button>
              {cameraViewMode === 'result' && currentResult ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCurrentSheet()}
                    className="order-2 sm:order-2 min-h-[44px] sm:min-h-[46px] py-2.5 px-3 bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md flex items-center justify-center gap-1.5 transition shrink-0"
                    title="Xóa bài vừa chấm khỏi Sổ điểm & hàng đợi và mở lại Camera ngay"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Xóa bài này</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRetakeCurrentCameraSheet}
                    className="order-3 sm:order-3 min-h-[44px] sm:min-h-[46px] py-2.5 px-3 bg-amber-500 hover:bg-amber-600 active:scale-[0.98] text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md flex items-center justify-center gap-1.5 transition shrink-0"
                    title="Chụp lại bài vừa quét (bị mờ/lỗi/sai) và ghi đè lại kết quả"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Chụp lại</span>
                  </button>
                  <button
                    type="button"
                    onClick={resumeCameraScanning}
                    className="order-1 sm:order-4 col-span-2 sm:col-span-1 sm:flex-1 sm:min-w-[150px] sm:max-w-md min-h-[46px] py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white font-extrabold text-sm rounded-xl shadow-md flex items-center justify-center gap-2 transition"
                  >
                    <Play className="w-4 h-4" />
                    <span>QUÉT BÀI TIẾP THEO</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={captureLiveFrame}
                  className="order-1 sm:order-2 col-span-2 sm:col-span-1 sm:flex-1 sm:max-w-md min-h-[46px] py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-extrabold text-sm rounded-xl shadow-md flex items-center justify-center gap-2 transition"
                >
                  <Camera className="w-5 h-5" />
                  <span>{activeRetakeTarget ? 'CHỤP LẠI BÀI NÀY' : 'CHỤP & CHẤM NGAY'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={stopCamera}
                className={`${
                  cameraViewMode === 'result' && currentResult ? 'order-5 sm:order-5' : 'order-3 sm:order-3'
                } min-h-[44px] sm:min-h-[46px] px-3 bg-rose-50 hover:bg-rose-100 text-rose-800 rounded-xl border border-rose-300 flex items-center justify-center gap-1.5 text-xs font-bold transition shrink-0`}
                title="Đóng camera"
              >
                <XCircle className="w-5 h-5" />
                <span>Đóng</span>
              </button>
            </div>
          )}

          {/* Ultra-Compact 2-Row Sub-image Controls (Hidden while actively aiming live camera so <video> gets full 100vh height) */}
          {currentResult && (!isCameraActive || cameraViewMode === 'result') && (
            <div className="shrink-0 bg-indigo-50/75 border border-indigo-200 rounded-xl px-2 py-1.5 lg:px-1.5 lg:py-1 space-y-1.5 lg:space-y-1">
              {/* Row 1: [< Trước] 1/32 [Tiếp >] + Họ tên + SBD + Lớp on 1 single line */}
              <div className="flex flex-col lg:flex-row lg:items-center gap-1.5 lg:gap-1">
                {!isCameraActive && (() => {
                  const isBatchMode = batchQueue.length > 0;
                  const isSessionReviewMode = !isBatchMode && sessionReviewItems.length > 0;
                  const navCount = isBatchMode
                    ? batchQueue.length
                    : isSessionReviewMode
                      ? sessionReviewItems.length
                      : 0;
                  const navIdx = isBatchMode
                    ? batchIdx
                    : isSessionReviewMode
                      ? activeReviewIdx
                      : 0;
                  const canGoPrev = navCount > 0 && navIdx > 0;
                  const canGoNext = navCount > 0 && navIdx < navCount - 1;
                  return (
                    <div className="flex items-center gap-1.5 lg:gap-1 shrink-0 w-full lg:w-auto">
                      <button
                        type="button"
                        onClick={() => {
                          if (isBatchMode) loadBatchItem(batchIdx - 1);
                          else if (isSessionReviewMode) void loadSessionReviewItem(activeReviewIdx - 1);
                        }}
                        disabled={!canGoPrev}
                        className="flex-1 lg:flex-none px-2.5 lg:px-1.5 min-h-[40px] lg:min-h-[26px] lg:h-[26px] bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-800 font-bold rounded-lg border border-slate-300 shadow-2xs flex items-center justify-center gap-0.5 text-xs lg:text-[11px] whitespace-nowrap"
                      >
                        <ChevronLeft className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                        <span>Trước</span>
                      </button>

                      <div className="text-center px-2 lg:px-1.5 min-h-[40px] lg:min-h-[26px] lg:h-[26px] bg-white rounded-lg border border-indigo-200 flex items-center justify-center min-w-[74px] lg:min-w-[60px]">
                        <span className="text-xs lg:text-[11px] font-extrabold text-indigo-900 tabular-nums whitespace-nowrap">
                          {navCount > 0 ? `${navIdx + 1}/${navCount}` : 'Bài này'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (isBatchMode) loadBatchItem(batchIdx + 1);
                          else if (isSessionReviewMode) void loadSessionReviewItem(activeReviewIdx + 1);
                        }}
                        disabled={!canGoNext}
                        className="flex-1 lg:flex-none px-2.5 lg:px-1.5 min-h-[40px] lg:min-h-[26px] lg:h-[26px] bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-800 font-bold rounded-lg border border-slate-300 shadow-2xs flex items-center justify-center gap-0.5 text-xs lg:text-[11px] whitespace-nowrap"
                      >
                        <span>Tiếp</span>
                        <ChevronRight className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                      </button>
                    </div>
                  );
                })()}

                <div className="flex-1 min-w-0 grid grid-cols-12 lg:flex lg:items-center gap-1.5 lg:gap-1">
                  <div className="col-span-12 sm:col-span-5 lg:flex-1 lg:min-w-[120px] flex items-center gap-1 bg-white border border-indigo-300 rounded-lg px-2 lg:px-1.5 min-h-[40px] lg:min-h-[26px] lg:h-[26px] focus-within:ring-2 focus-within:ring-indigo-500">
                    <span className="text-[11px] lg:text-[10px] font-bold text-indigo-900 shrink-0">Tên:</span>
                    <input
                      type="text"
                      value={studentNameInput}
                      onChange={e => {
                        const val = e.target.value;
                        setStudentNameInput(val);
                        if (currentResult) {
                          persistEditedRecord(currentResult, { studentName: val });
                        }
                      }}
                      placeholder="Nhập họ và tên..."
                      title="Họ và tên học sinh"
                      className="w-full min-w-0 bg-transparent text-slate-800 text-xs lg:text-[11px] font-bold focus:outline-none"
                    />
                  </div>

                  <div
                    className={`col-span-6 sm:col-span-4 lg:w-[100px] shrink-0 flex items-center gap-1 bg-white rounded-lg px-2 lg:px-1.5 min-h-[40px] lg:min-h-[26px] lg:h-[26px] focus-within:ring-2 ${
                      hasSbdValidationError(currentResult?.sbdStatus)
                        ? 'border-2 border-amber-400 focus-within:ring-amber-500'
                        : 'border border-indigo-300 focus-within:ring-indigo-500'
                    }`}
                    title={
                      !sbdRecognitionEnabled
                        ? 'Số báo danh (SBD đang tắt)'
                        : hasSbdValidationError(currentResult?.sbdStatus)
                          ? 'Thiếu/Lỗi Số báo danh (SBD)'
                          : 'Số báo danh (SBD)'
                    }
                  >
                    <span className="text-[11px] lg:text-[10px] font-bold text-indigo-900 shrink-0">SBD:</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={activeTemplate?.learnedConfig?.sbdCols?.length || 6}
                      value={studentIdInput.replace(/\?/g, '')}
                      onChange={e => handleUpdateStudentIdForResult(e.target.value, false)}
                      placeholder={sbdRecognitionEnabled ? '090123' : 'Tắt'}
                      className="w-full min-w-0 bg-transparent text-slate-800 text-xs lg:text-[11px] font-bold font-mono text-center focus:outline-none"
                    />
                  </div>

                  <div className="col-span-6 sm:col-span-3 lg:w-[90px] shrink-0 flex items-center gap-1 bg-white border border-indigo-300 rounded-lg px-2 lg:px-1.5 min-h-[40px] lg:min-h-[26px] lg:h-[26px] focus-within:ring-2 focus-within:ring-indigo-500">
                    <span className="text-[11px] lg:text-[10px] font-bold text-indigo-900 shrink-0">Lớp:</span>
                    <select
                      value={classNameInput}
                      onChange={e => {
                        const val = e.target.value;
                        updateClassNameInput(val);
                        if (activeSession) {
                          onClassScopeChange?.(activeSession.id, val);
                        }
                        if (currentResult) {
                          persistEditedRecord(currentResult, { className: val });
                        }
                      }}
                      title="Lớp"
                      className="w-full min-w-0 bg-transparent text-slate-800 text-xs lg:text-[11px] font-bold focus:outline-none"
                    >
                      <option value="">-- Lớp --</option>
                      {mergeClassLists(sessionClasses, classNameInput).map(cls => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Row 2: [Lưu Sổ Điểm] [Lưu & Tiếp ->] [Phiếu điểm] [Xóa] + Legend */}
              <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-1.5 lg:gap-1">
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap xl:flex-nowrap items-center gap-1.5 lg:gap-1 w-full lg:w-auto lg:flex-1 min-w-0">
                  <button
                    onClick={() => void handleSaveCurrent()}
                    className="lg:flex-none min-h-[40px] lg:min-h-[26px] lg:h-[26px] px-2.5 lg:px-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg shadow-xs transition flex items-center justify-center gap-1 text-xs lg:text-[11px] whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                    <span>{activeSavedRecordId ? 'Cập nhật' : 'Lưu Điểm'}</span>
                  </button>

                  {!isCameraActive && (() => {
                    const isBatchMode = batchQueue.length > 0;
                    const totalItems = isBatchMode ? batchQueue.length : sessionReviewItems.length;
                    const curPos = isBatchMode ? batchIdx : activeReviewIdx;
                    const isAtEnd = totalItems <= 1 || curPos >= totalItems - 1;
                    return (
                      <button
                        onClick={handleSaveAndNext}
                        title={
                          isAtEnd
                            ? activeSavedRecordId
                              ? 'Đã ở bài cuối (bấm để cập nhật)'
                              : 'Lưu bài cuối'
                            : 'Lưu và chuyển sang bài tiếp theo'
                        }
                        className={`lg:flex-none min-h-[40px] lg:min-h-[26px] lg:h-[26px] px-2.5 lg:px-2 text-white font-bold rounded-lg shadow-xs transition flex items-center justify-center gap-1 text-xs lg:text-[11px] whitespace-nowrap ${
                          isAtEnd
                            ? 'bg-teal-600 hover:bg-teal-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        <span>
                          {isAtEnd
                            ? activeSavedRecordId
                              ? 'Bài cuối'
                              : 'Lưu (Cuối)'
                            : 'Lưu & Tiếp →'}
                        </span>
                      </button>
                    );
                  })()}

                  <button
                    onClick={() => {
                      const finalRec: GradedRecord = {
                        id: activeSavedRecordId || 'PREVIEW_' + Date.now(),
                        timestamp: activeSavedTimestampRef.current || new Date().toLocaleString('vi-VN'),
                        sessionId: activeSession?.id || '',
                        sessionName: activeSession?.name || '',
                        studentName: studentNameInput || currentResult.studentName,
                        studentId: studentIdInput.trim() || currentResult.studentId || '',
                        className: classNameInput || 'Chưa rõ lớp',
                        examCode: currentResult.examCode,
                        scoreP1: currentResult.scoreP1,
                        scoreP2: currentResult.scoreP2,
                        scoreP3: currentResult.scoreP3,
                        scoreP4: currentResult.scoreP4,
                        totalScore: currentResult.totalScore,
                        annotatedImgData: currentResult.annotatedDataUrl,
                        breakdownP1: currentResult.p1Results,
                        breakdownP2: currentResult.p2Results,
                        breakdownP3: currentResult.p3Results,
                        breakdownP4: currentResult.p4Results
                      };
                      onViewScorecard(finalRec);
                    }}
                    className="min-h-[40px] lg:min-h-[26px] lg:h-[26px] px-2.5 lg:px-2 bg-white hover:bg-blue-50 text-blue-800 border border-blue-300 font-bold rounded-lg shadow-2xs text-xs lg:text-[11px] flex items-center justify-center gap-1 transition whitespace-nowrap shrink-0"
                    title="Xem phiếu điểm"
                  >
                    <Eye className="w-3.5 h-3.5 lg:w-3 lg:h-3 text-blue-600" />
                    <span>Phiếu điểm</span>
                  </button>

                  {activeSavedRecordId && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteCurrentSheet()}
                      className="min-h-[40px] lg:min-h-[26px] lg:h-[26px] px-2.5 lg:px-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg shadow-2xs text-xs lg:text-[11px] flex items-center justify-center gap-1 transition whitespace-nowrap shrink-0"
                      title="Xóa bài này khỏi Sổ Điểm"
                    >
                      <Trash2 className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>

                {/* Color dot legend right on the bottom action row */}
                <div className="shrink-0 flex items-center gap-2 text-[10px] text-slate-600 font-semibold pl-1">
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Đúng
                  </span>
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> Sai
                  </span>
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> Đ/a chuẩn
                  </span>
                </div>
              </div>

              {saveNotice && (
                <div className="sm:hidden px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 text-[10px] font-semibold truncate" title={saveNotice}>
                  {saveNotice}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT: SCORECARD & QUESTION AUDIT INSPECTOR (~32% width, independent scroll) */}
        <div className="bg-white rounded-xl sm:rounded-2xl shadow-sm border border-slate-200 p-2 lg:p-1.5 flex flex-col gap-1.5 lg:min-h-0 lg:h-full">
            {/* SCORE SUMMARY CARD */}
            <div className="shrink-0 bg-gradient-to-br from-indigo-950 via-indigo-900 to-indigo-800 text-white rounded-xl p-2.5 lg:p-2 shadow-sm relative overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-baseline gap-1.5">
                  {currentResult?.examCodeStatus && currentResult.examCodeStatus !== 'valid' ? (
                    <span className="text-base font-extrabold text-rose-300">
                      Chờ chọn Mã đề
                    </span>
                  ) : (
                    <>
                      <span className="text-2xl lg:text-[22px] lg:leading-none font-extrabold text-emerald-400 tabular-nums">
                        {(currentResult?.totalScore ?? 0).toFixed(2)}
                      </span>
                      <span className="text-[11px] font-medium text-indigo-200">/ 10đ</span>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center space-x-1">
                    <span className="text-[10px] text-indigo-300 font-semibold">{isVi ? 'SBD:' : 'ID:'}</span>
                    <span
                      className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md border ${
                        hasSbdValidationError(currentResult?.sbdStatus)
                          ? 'bg-amber-500/25 text-amber-200 border-amber-400'
                          : !sbdRecognitionEnabled && !(studentIdInput || currentResult?.studentId)
                            ? 'bg-indigo-900/80 text-indigo-300 border-indigo-700'
                            : 'bg-indigo-800 text-emerald-300 border-indigo-600'
                      }`}
                    >
                      {studentIdInput || currentResult?.studentId || (sbdRecognitionEnabled ? '------' : 'Tắt')}
                    </span>
                  </div>
                  <div className="flex items-center space-x-1">
                    <span className="text-[10px] text-indigo-200 font-semibold">{isVi ? 'Mã:' : 'Code:'}</span>
                    <select
                      value={
                        currentResult?.examCodeStatus && currentResult.examCodeStatus !== 'valid'
                          ? ''
                          : selectedExamCode
                      }
                      onChange={e => {
                        const newCode = e.target.value;
                        if (!newCode) return;
                        handleSelectExamCodeForResult(newCode);
                      }}
                      className={`text-white text-[11px] font-bold px-2 py-0.5 rounded-md border focus:outline-none focus:ring-1 focus:ring-emerald-400 ${
                        currentResult?.examCodeStatus && currentResult.examCodeStatus !== 'valid'
                          ? 'bg-rose-700 border-rose-400'
                          : 'bg-indigo-800 border-indigo-600'
                      }`}
                    >
                      {currentResult?.examCodeStatus && currentResult.examCodeStatus !== 'valid' && (
                        <option value="">
                          ⚠️ Lỗi ({currentResult.detectedExamCodeRaw || 'Trống'}) — Chọn mã
                        </option>
                      )}
                      {Object.keys(answerKeys).sort().map(c => (
                        <option key={c} value={c}>
                          Mã {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Compact 1-line Part Scores */}
              <div className="mt-1.5 pt-1.5 border-t border-indigo-700/60 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-indigo-200 tabular-nums">
                <span>
                  P.I:{' '}
                  <strong className="text-white">
                    {(activeTemplate.p1Count || 0) > 0 || (currentResult?.p1Results?.length || 0) > 0
                      ? `${(currentResult?.scoreP1 ?? 0).toFixed(2)}`
                      : '-'}
                  </strong>
                </span>
                <span>
                  P.II:{' '}
                  <strong className="text-white">
                    {(activeTemplate.p2Count || 0) > 0 || (currentResult?.p2Results?.length || 0) > 0
                      ? `${(currentResult?.scoreP2 ?? 0).toFixed(2)}`
                      : '-'}
                  </strong>
                </span>
                <span>
                  P.III:{' '}
                  <strong className="text-white">
                    {(activeTemplate.p3Count || 0) > 0 || (currentResult?.p3Results?.length || 0) > 0
                      ? `${(currentResult?.scoreP3 ?? 0).toFixed(2)}`
                      : '-'}
                  </strong>
                </span>
                <span>
                  P.IV:{' '}
                  <strong className="text-white">
                    {(activeTemplate.p4Count || 0) > 0 || (currentResult?.p4Results?.length || 0) > 0
                      ? `${(currentResult?.scoreP4 ?? 0).toFixed(2)}`
                      : '-'}
                  </strong>
                </span>
              </div>
            </div>

            {/* QUESTION AUDIT LIST */}
            <div className="flex-1 flex flex-col min-h-[260px] lg:min-h-0">
              <div className="shrink-0 flex items-center justify-between mb-1">
                <h4 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  {isVi ? 'Chi Tiết & Phúc Khảo' : 'Item Breakdown'}
                </h4>
                <span className="text-[10px] text-slate-500">Bấm ô để sửa nhanh</span>
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
                {/* Part I Questions */}
                <div className="px-2.5 py-1 bg-slate-100 font-bold text-slate-700 text-[10px] uppercase tracking-wider flex justify-between">
                  <span>Phần I: Trắc nghiệm ({currentResult?.p1Results.length || 0} câu)</span>
                  <span>{(currentResult?.scoreP1 ?? 0).toFixed(2)}đ</span>
                </div>

                {currentResult?.p1Results.map(item => (
                  <div
                    key={item.question}
                    className="px-2.5 py-1.5 lg:px-2 lg:py-1 flex flex-wrap items-center justify-between gap-1.5 hover:bg-slate-50 transition border-b border-slate-100"
                  >
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-slate-700 w-12">Câu {item.question}:</span>
                      {item.isMultiple ? (
                        <span className="px-2 py-0.5 rounded text-[11px] font-extrabold bg-rose-600 text-white">
                          ⚠️ {item.chosen}
                        </span>
                      ) : item.isCorrect ? (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-800">
                          Tô: {item.chosen} ✓
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-rose-100 text-rose-800">
                          Tô: {item.chosen} ✗
                        </span>
                      )}
                      {!item.isCorrect && (
                        <span className="text-[11px] text-amber-700 font-semibold">(Đ/a: {item.correct})</span>
                      )}
                    </div>

                    <div className="flex items-center space-x-1.5">
                      <span className={`font-bold tabular-nums ${item.isCorrect ? 'text-emerald-700' : 'text-slate-500'}`}>
                        +{item.points.toFixed(2)}đ
                      </span>
                      <div className="flex items-center gap-2 sm:gap-1.5 ml-1">
                        {['A', 'B', 'C', 'D'].map(opt => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => handleOverrideP1(item.question, opt)}
                            className={`min-w-[40px] min-h-[40px] lg:min-w-[26px] lg:min-h-[26px] px-1 rounded-md text-sm lg:text-[11px] font-bold transition ${
                              item.chosen === opt
                                ? 'bg-indigo-600 text-white shadow-sm'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}

                {/* Part II Questions */}
                {currentResult && currentResult.p2Results.length > 0 && (
                  <>
                    <div className="px-3 py-1.5 bg-slate-100 font-bold text-slate-700 text-[11px] uppercase tracking-wider flex justify-between border-t border-slate-200">
                      <span>Phần II: Đúng / Sai ({currentResult.p2Results.length} câu)</span>
                      <span>{(currentResult.scoreP2 ?? 0).toFixed(2)}đ</span>
                    </div>

                    {currentResult.p2Results.map(item => (
                      <div key={item.question} className="px-3 py-2 hover:bg-slate-50 transition border-b border-slate-100 space-y-1.5">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                          <span className="font-bold text-slate-800">Câu {getP2DisplayQuestionNumber(item.question, activeTemplate)}:</span>
                          <span className="font-extrabold text-indigo-700 tabular-nums">+{item.qScore.toFixed(2)}đ</span>
                        </div>
                        <div className="space-y-2 sm:space-y-1.5 pl-1">
                          {['a', 'b', 'c', 'd'].map(sub => {
                            const d = item.subDetails[sub];
                            if (!d) return null;
                            return (
                              <div key={sub} className="flex flex-wrap items-center justify-between gap-2 py-0.5 text-xs">
                                <span className="font-medium text-slate-800">
                                  Ý {sub}): Tô: <strong className={d.isCorrect ? 'text-emerald-700' : 'text-rose-700'}>{d.chosen}</strong>
                                  {!d.isCorrect && <span className="text-amber-800 font-semibold ml-1">(Đ/a: {d.correct})</span>}
                                </span>
                                <div className="flex items-center gap-2 sm:gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOverrideP2(item.question, sub, 'Đ')}
                                    className={`min-w-[40px] min-h-[40px] lg:min-w-[28px] lg:min-h-[26px] px-2 lg:px-1.5 rounded-md text-sm lg:text-[11px] font-bold transition ${
                                      d.chosen === 'Đ' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                                    }`}
                                  >
                                    Đ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOverrideP2(item.question, sub, 'S')}
                                    className={`min-w-[40px] min-h-[40px] lg:min-w-[28px] lg:min-h-[26px] px-2 lg:px-1.5 rounded-md text-sm lg:text-[11px] font-bold transition ${
                                      d.chosen === 'S' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                                    }`}
                                  >
                                    S
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </>
                )}

                {/* Part III Items */}
                {currentResult?.p3Results && currentResult.p3Results.length > 0 && (
                  <>
                    <div className="px-3 py-1.5 bg-amber-50/80 font-bold text-amber-900 text-[11px] uppercase tracking-wider flex justify-between border-t border-amber-200">
                      <span>Phần III: Ghép nối ({currentResult.p3Results.length} cặp)</span>
                      <span>{(currentResult?.scoreP3 ?? 0).toFixed(2)}đ</span>
                    </div>
                    {currentResult.p3Results.map(item => (
                      <div
                        key={item.item}
                        className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 border-b border-slate-100"
                      >
                        <span className="font-bold text-slate-800">{formatP3ItemLabel(item.item, activeTemplate)}:</span>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2 py-0.5 rounded text-xs font-bold ${item.isCorrect ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                            {item.chosen} {item.isCorrect ? '✓' : `(Đúng: ${item.correct})`}
                          </span>
                          <span className="font-bold text-amber-800 tabular-nums">+{item.points.toFixed(2)}đ</span>
                          <div className="flex items-center gap-2 sm:gap-1.5">
                            {['A', 'B', 'C', 'D'].map(opt => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => handleOverrideP3(item.item, opt)}
                                className={`min-w-[40px] min-h-[40px] lg:min-w-[26px] lg:min-h-[26px] px-1 rounded-md text-sm lg:text-[11px] font-bold transition ${
                                  item.chosen === opt
                                    ? 'bg-indigo-600 text-white shadow-sm'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </>
                )}

                {/* Part IV Items */}
                {currentResult?.p4Results && currentResult.p4Results.length > 0 && (() => {
                  const isP4Bubbles =
                    activeTemplate.p4Mode === 'bubbles' ||
                    Boolean(activeTemplate?.learnedConfig?.p4BubbleCoords?.length);
                  return (
                    <>
                      <div className="px-3 py-1.5 bg-emerald-50/80 font-bold text-emerald-900 text-[11px] uppercase tracking-wider flex justify-between border-t border-emerald-200">
                        <span>Phần IV: Điền khuyết ({currentResult.p4Results.length} {isP4Bubbles ? 'ý' : 'câu'})</span>
                        <span>{(currentResult?.scoreP4 ?? 0).toFixed(2)}đ</span>
                      </div>
                      {currentResult.p4Results.map(item => {
                        const normStudent = item.studentText.trim().toUpperCase();
                        return (
                          <div
                            key={item.question}
                            className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 border-b border-slate-100"
                          >
                            {isP4Bubbles ? (
                              <>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-slate-800">{getP4DisplayInfo(item.question, activeTemplate).uiLabel}:</span>
                                  <span
                                    className={`px-2 py-0.5 rounded text-xs font-bold ${
                                      item.isCorrect ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                    }`}
                                  >
                                    {item.studentText || 'Chưa tô'} {item.isCorrect ? '✓' : `(Đúng: ${item.correctText})`}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 sm:gap-1.5 flex-wrap">
                                  <span className="font-bold text-emerald-800 tabular-nums">+{item.points.toFixed(2)}đ</span>
                                  <div className="flex items-center gap-2 sm:gap-1.5">
                                    {['A', 'B', 'C', 'D'].map(opt => (
                                      <button
                                        key={opt}
                                        type="button"
                                        onClick={() => handleOverrideP4(item.question, { studentText: opt })}
                                        className={`min-w-[40px] min-h-[40px] lg:min-w-[26px] lg:min-h-[26px] px-1 rounded-md text-sm lg:text-[11px] font-bold transition ${
                                          normStudent === opt
                                            ? 'bg-emerald-600 text-white shadow-sm'
                                            : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                                        }`}
                                      >
                                        {opt}
                                      </button>
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() => handleOverrideP4(item.question, { studentText: 'Chưa tô' })}
                                      className={`min-w-[40px] min-h-[40px] lg:min-w-[26px] lg:min-h-[26px] px-1 rounded-md text-sm lg:text-[11px] font-bold transition ${
                                        item.studentText === 'Chưa tô' || !item.studentText.trim()
                                          ? 'bg-slate-700 text-white'
                                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
                                      }`}
                                    >
                                      -
                                    </button>
                                  </div>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[140px]">
                                  <span className="font-bold text-slate-800">{getP4DisplayInfo(item.question, activeTemplate).uiLabel}:</span>
                                  <input
                                    type="text"
                                    value={item.studentText}
                                    onChange={e => handleOverrideP4(item.question, { studentText: e.target.value })}
                                    className="w-24 min-h-[40px] sm:min-h-[36px] bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold"
                                  />
                                  <span className="text-xs text-slate-600">(Đúng: {item.correctText})</span>
                                </div>
                                <div className="flex items-center gap-2 sm:gap-1.5">
                                  <span className="font-bold text-emerald-800 tabular-nums">+{item.points.toFixed(2)}đ</span>
                                  <button
                                    type="button"
                                    onClick={() => handleOverrideP4(item.question, { forceIsCorrect: true })}
                                    className={`min-h-[42px] sm:min-h-[34px] px-3 rounded-lg text-xs font-bold transition ${
                                      item.isCorrect
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-100 text-slate-800 border border-slate-300'
                                    }`}
                                  >
                                    Đúng
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOverrideP4(item.question, { forceIsCorrect: false })}
                                    className={`min-h-[42px] sm:min-h-[34px] px-3 rounded-lg text-xs font-bold transition ${
                                      !item.isCorrect
                                        ? 'bg-rose-600 text-white'
                                        : 'bg-slate-100 text-slate-800 border border-slate-300'
                                    }`}
                                  >
                                    Sai
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* READY BANNER (When no paper is scanned yet) - Minimalist & Mobile-Friendly */
        <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto flex items-center justify-center">
          <div className="w-full bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-8 text-center space-y-4">
          <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center">
            <Camera className="w-7 h-7 sm:w-8 sm:h-8 text-indigo-600" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-800">
              {isVi ? 'Sẵn Sàng Chấm Bài Thi OMR' : 'Ready to Grade Exam Sheets'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {isVi
                ? 'Chọn một phương thức để bắt đầu chấm bài thi nhanh chóng'
                : 'Select an option below to start grading quickly'}
            </p>
          </div>

          <div className="grid grid-cols-2 lg:flex lg:flex-wrap lg:items-center lg:justify-center gap-2.5 lg:gap-2 max-w-3xl mx-auto pt-1">
            <button
              onClick={startCamera}
              className="min-h-[76px] lg:min-h-[42px] p-3 lg:px-4 lg:py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl lg:rounded-lg font-bold text-xs shadow-sm flex flex-col lg:flex-row items-center justify-center gap-1.5 lg:gap-2 transition whitespace-nowrap"
            >
              <Camera className="w-5 h-5 lg:w-4 lg:h-4 shrink-0" />
              <span>Soi Camera</span>
            </button>

            <button
              onClick={() => void handleNativeCameraCaptureClick()}
              className="min-h-[76px] lg:min-h-[42px] p-3 lg:px-4 lg:py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl lg:rounded-lg font-bold text-xs shadow-sm flex flex-col lg:flex-row items-center justify-center gap-1.5 lg:gap-2 transition whitespace-nowrap"
            >
              <Camera className="w-5 h-5 lg:w-4 lg:h-4 shrink-0" />
              <span>Chụp Ảnh Máy</span>
            </button>

            <button
              onClick={() => triggerProtectedFilePicker(fileInputRef)}
              className="min-h-[76px] lg:min-h-[42px] p-3 lg:px-4 lg:py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl lg:rounded-lg font-bold text-xs flex flex-col lg:flex-row items-center justify-center gap-1.5 lg:gap-2 transition whitespace-nowrap"
            >
              <Upload className="w-5 h-5 lg:w-4 lg:h-4 text-indigo-600 shrink-0" />
              <span className="lg:hidden">Tải Ảnh / PDF Từ Máy</span>
              <span className="hidden lg:inline">Tải Ảnh / PDF</span>
            </button>

            <button
              onClick={() => void triggerProtectedDrivePicker(false)}
              className="min-h-[76px] lg:min-h-[42px] p-3 lg:px-4 lg:py-2 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-300 rounded-xl lg:rounded-lg font-bold text-xs flex flex-col lg:flex-row items-center justify-center gap-1.5 lg:gap-2 transition whitespace-nowrap"
            >
              <Cloud className="w-5 h-5 lg:w-4 lg:h-4 text-blue-600 shrink-0" />
              <span className="lg:hidden">Mở PDF / Ảnh Từ Drive</span>
              <span className="hidden lg:inline">Mở từ Drive</span>
            </button>
          </div>
          </div>
        </div>
      )}
        </>
      )}

      <DesktopWebcamCaptureModal
        isOpen={isWebcamCaptureModalOpen}
        onClose={() => setIsWebcamCaptureModalOpen(false)}
        onCapturedFile={file => void processExamFiles([file], false)}
        onFallbackToFilePicker={() => {
          fileInputRef.current?.click();
        }}
        language={language}
      />

      <GoogleDrivePickerModal
        isOpen={isDrivePickerOpen}
        onClose={() => setIsDrivePickerOpen(false)}
        onFilesSelected={files => void processExamFiles(files, drivePickerAppendMode)}
        language={language}
        appendMode={drivePickerAppendMode}
      />
    </div>
  );
};
