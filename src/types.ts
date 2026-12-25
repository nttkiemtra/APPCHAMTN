import type { Timestamp } from 'firebase/firestore';

export type Language = 'vi' | 'en';

export interface P1ResultItem {
  question: number;
  chosen: string;
  correct: string;
  isCorrect: boolean;
  isMultiple?: boolean;
  isDoubtful?: boolean;
  points: number;
}

export interface P2SubDetail {
  chosen: string;
  correct: string;
  isCorrect: boolean;
  isDoubtful?: boolean;
}

export interface P2ResultItem {
  question: number;
  correctCount: number;
  qScore: number;
  subDetails: Record<string, P2SubDetail>;
}

export interface P3ResultItem {
  item: number;
  chosen: string;
  correct: string;
  isCorrect: boolean;
  isDoubtful?: boolean;
  points: number;
}

export interface P4ResultItem {
  question: number;
  studentText: string;
  correctText: string;
  isCorrect: boolean;
  isDoubtful?: boolean;
  points: number;
}

export interface SheetGridOffset {
  dx: number;
  dy: number;
}

export interface SheetBlockOffsets {
  examCode: SheetGridOffset;
  sbd: SheetGridOffset;
  p1Cols: SheetGridOffset[];
  p2: SheetGridOffset;
  p3: SheetGridOffset;
  p4: SheetGridOffset;
}

export interface OMRGradingResult {
  studentName: string;
  studentId?: string;
  examCode: string;
  scoreP1: number;
  scoreP2: number;
  scoreP3?: number;
  scoreP4?: number;
  totalScore: number;
  p1Results: P1ResultItem[];
  p2Results: P2ResultItem[];
  p3Results?: P3ResultItem[];
  p4Results?: P4ResultItem[];
  warpedCanvas?: HTMLCanvasElement;
  annotatedCanvas?: HTMLCanvasElement;
  annotatedDataUrl?: string;
  timestamp?: string;
  hasFilledSbd?: boolean;
  detectedExamCodeRaw?: string;
  hasFilledExamCode?: boolean;
  examCodeStatus?: 'valid' | 'missing' | 'invalid' | 'ambiguous';
  examCodeError?: string;
  sbdStatus?: 'valid' | 'missing' | 'incomplete' | 'ambiguous' | 'disabled';
  sbdFilledCols?: number;
  sbdTotalCols?: number;
  sbdError?: string;
  sheetFingerprint?: string;
  blockOffsets?: SheetBlockOffsets;
  hasDoubtfulMarks?: boolean;
  hasMultipleMarks?: boolean;
  reviewFlags?: ('error' | 'doubtful' | 'multiple')[];
  cleanWarpedDataUrl?: string;
}

export type CalibrationBlockKind =
  | 'examCode'
  | 'sbd'
  | 'p1'
  | 'p2'
  | 'p3'
  | 'p4_bubbles'
  | 'p4_text';

export interface CalibrationBlock {
  id: string;
  kind: CalibrationBlockKind;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rows: number;
  cols: number;
  startIndex: number;
  colLabels?: string[];
  rowLabels?: string[];
  enabled?: boolean;
}

export interface LearnedTemplateLayout {
  canvasWidth: number;
  canvasHeight: number;
  hasPart1: boolean;
  hasPart2: boolean;
  hasPart3: boolean;
  hasPart4: boolean;
  p1Count: number;
  p2Count: number;
  p3Count: number;
  p4Count: number;
  p1ScoreEach: number;
  p2ScoreEach: number;
  p2Mode?: 'equal' | 'ladder';
  p3ScoreEach: number;
  p4ScoreEach: number;
  p1RowsPerCol?: number;
  p4Mode?: 'text' | 'bubbles';
  p1Coords?: { q: number; options: { opt: string; x: number; y: number }[] }[];
  p2Coords?: { q: number; subs: { sub: string; xd: number; xs: number; y: number }[] }[];
  p3Coords?: { item: number; options: { opt: string; x: number; y: number }[] }[];
  p4Coords?: { q: number; box: { x: number; y: number; w: number; h: number } }[];
  p4BubbleCoords?: { item: number; options: { opt: string; x: number; y: number }[] }[];
  examCodeCols?: number[];
  examCodeYs?: number[];
  sbdCols?: number[];
  sbdYs?: number[];
  calibrationBlocks?: CalibrationBlock[];
  learnedAt?: string;
}

export interface ExamTemplate {
  id: string;
  name: string;
  gradeLevel: string;
  hasPart1?: boolean;
  p1Count: number;
  p1ScoreEach: number;
  hasPart2?: boolean;
  p2Count: number;
  p2Mode?: 'equal' | 'ladder';
  p2ScoreEach?: number;
  hasPart3?: boolean;
  p3Count?: number;
  p3ScoreEach?: number;
  hasPart4?: boolean;
  p4Count?: number;
  p4ScoreEach?: number;
  p4Mode?: 'text' | 'bubbles';
  description: string;
  badge?: string;
  isPreset: boolean;
  teacherId?: string;
  templateImageDataUrl?: string;
  isLearnedCustomTemplate?: boolean;
  learnedConfig?: LearnedTemplateLayout;
  cameraSensitivity?: CameraSensitivityConfig;
}

export interface CameraSensitivityConfig {
  sensitivity: number; // 1 - 100
  bubbleThreshold: number; // 90 - 165
  contrastDelta: number; // 8 - 25
  cornerThreshold: number; // 80 - 150
  presetName?: 'balanced' | 'faint_pencil' | 'high_contrast' | 'low_light' | 'custom';
  updatedAt?: string;
}

export interface AnswerKeyData {
  p1: Record<number | string, string>;
  p1ScoreEach?: number;
  p2: Record<number | string, Record<string, string>>;
  p2Mode?: 'equal' | 'ladder';
  p2ScoreEach?: number;
  p3?: Record<number | string, string>;
  p3ScoreEach?: number;
  p4?: Record<number | string, string>;
  p4ScoreEach?: number;
}

export interface SessionScoringConfig {
  p1ScoreEach: number;
  p2Mode: 'equal' | 'ladder';
  p2ScoreEach: number;
  p3ScoreEach: number;
  p4ScoreEach: number;
}

export interface ExamSession {
  id: string;
  name: string;
  className: string;
  classes?: string[];
  subject: string;
  templateId: string;
  defaultCode: string;
  createdAt: string;
  updatedAt?: string;
  teacherId?: string;
  totalGraded?: number;
  answerKeys?: Record<string, AnswerKeyData>;
  answerKeyConfigured?: boolean;
  answerKeysByTemplate?: Record<string, Record<string, AnswerKeyData>>;
  answerKeyConfiguredByTemplate?: Record<string, boolean>;
  scoringByTemplate?: Record<string, SessionScoringConfig>;
  academicYear?: string;
  semester?: string;
  isArchived?: boolean;
  deviceId?: string;
  syncVersion?: number;
  syncStatus?: 'synced' | 'pending' | 'error';
}

export interface StudentAIFeedback {
  evaluation: string;
  strength: string;
  improvement: string;
  message: string;
}

export interface GradedRecord {
  id: string;
  timestamp: string;
  updatedAt?: string;
  sessionId: string;
  sessionName: string;
  studentName: string;
  studentId?: string;
  className: string;
  examCode: string;
  scoreP1: number;
  scoreP2: number;
  scoreP3?: number;
  scoreP4?: number;
  totalScore: number;
  annotatedImgData?: string;
  breakdownP1: P1ResultItem[];
  breakdownP2: P2ResultItem[];
  breakdownP3?: P3ResultItem[];
  breakdownP4?: P4ResultItem[];
  aiFeedback?: StudentAIFeedback;
  syncedToCloud?: boolean;
  driveFileId?: string;
  sheetFingerprint?: string;
  gradingStatus?: 'ok' | 'error';
  gradingError?: string;
  hasDoubtfulMarks?: boolean;
  hasMultipleMarks?: boolean;
  hasCleanOriginal?: boolean;
  deviceId?: string;
  syncVersion?: number;
  syncStatus?: 'synced' | 'pending' | 'error';
}

export interface CloudSyncProgressInfo {
  phase: 'sessions' | 'images' | 'records' | 'restore_db' | 'restore_images' | 'done';
  current: number;
  total: number;
  message: string;
}

export interface ClassAnalytics {
  total: number;
  average: number;
  max: number;
  min: number;
  passRate: number;
  maxScore?: number;
  passThreshold?: number;
  averagePercent?: number;
  includedPartsLabel?: string;
  excellent: number; // >= 90%
  good: number;      // 80 - <90%
  fair: number;      // 65 - <80%
  averageCount: number; // 50 - <65%
  weak: number;      // < 50%
  distribution: { range: string; count: number }[];
  questionStats: {
    question: number;
    part: string;
    correctPercent: number;
    wrongCount: number;
    commonWrongAnswer?: string;
  }[];
}

export interface UserProfile {
  userId: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: 'teacher' | 'admin' | 'user';
  twoFactorEnabled: boolean;
  twoFactorPin?: string;
  startDate?: string;
  endDate?: string;
  activeDeviceId?: string | null;
  activeDeviceLabel?: string | null;
  activeSessionUpdatedAt?: Timestamp | string | null;
  sessionVersion?: number;
}

export interface AppMember {
  id: string; // document key / email
  email: string; // lowercase email
  displayName: string;
  role: 'admin' | 'user'; // admin có quyền thêm gv và gia hạn, user là giáo viên
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: 'active' | 'locked';
  createdAt: string;
  updatedAt: string;
  notes?: string;
  addedBy?: string;
}

export interface MemberAuthStatus {
  isWhitelisted: boolean;
  isExpired: boolean;
  daysRemaining: number;
  isExpiringSoon: boolean; // <= 10 days
  isLocked: boolean;
  member: AppMember | null;
  message?: string;
}

export type AdminAuditAction =
  | 'add_member'
  | 'extend_member'
  | 'lock_member'
  | 'unlock_member'
  | 'change_role'
  | 'delete_member';

export interface AdminAuditLog {
  id: string;
  action: AdminAuditAction;
  actorEmail: string;
  actorName: string;
  targetEmail: string;
  targetName: string;
  summary: string;
  createdAt: string;
}

