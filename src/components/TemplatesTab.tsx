import React, { useState, useRef, useEffect } from 'react';
import {
  FileSpreadsheet,
  Plus,
  Upload,
  Copy,
  Download,
  Check,
  Eye,
  FileText,
  FileCheck,
  Sparkles,
  Camera,
  Layers,
  HelpCircle,
  ScanLine,
  SlidersHorizontal,
  Gauge,
  RotateCcw,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  SunMedium,
  Moon,
  PencilLine,
  AlertCircle,
  Crosshair
} from 'lucide-react';
import {
  CalibrationBlock,
  ExamSession,
  ExamTemplate,
  Language,
  CameraSensitivityConfig,
  SessionScoringConfig
} from '../types';
import {
  generateBlankSheetCanvas,
  loadBlankSheetCanvasAsync,
  prepareCanonicalTemplateImage,
  createDefaultCalibrationBlocks,
  extractCalibrationBlocksFromTemplate,
  buildLearnedLayoutFromBlocks,
  LearnTemplateOptions,
  DEFAULT_CAMERA_SENSITIVITY,
  getSavedCameraSensitivity,
  saveCameraSensitivity,
  extractTemplateScoringConfig,
  mergeTemplateWithScoring
} from '../services/omr';
import { appAlert, appToast } from '../services/dialogService';
import { SessionScoringBar } from './SessionScoringBar';
import { TemplateCalibratorCanvas } from './TemplateCalibratorCanvas';
import { downloadSampleAnswerKeyExcel } from '../services/answerKeyImport';
import {
  TEMPLATE_OVERRIDE_LIMITS,
  TemplateOverride
} from '../services/templateOverrideService';
import { formatTemplateRangeSummary } from '../services/questionNumbering';

interface TemplatesTabProps {
  language: Language;
  templates: ExamTemplate[];
  activeTemplateId: string;
  activeTemplateOverride?: ExamTemplate;
  sessions?: ExamSession[];
  activeSession?: ExamSession;
  onSelectSession?: (sessionId: string) => void;
  onApplyTemplate: (templateId: string) => void;
  onUpdateSessionScoring?: (
    sessionId: string,
    templateId: string,
    scoring: SessionScoringConfig
  ) => void;
  onCreateTemplate: (template: ExamTemplate) => void;
  onUpdateTemplate?: (template: ExamTemplate) => void;
  isSuperAdmin?: boolean;
  templateOverrides?: Record<string, TemplateOverride>;
  onSaveTemplateOverride?: (params: {
    id: string;
    name: string;
    gradeLevel: string;
    badge: string;
    description: string;
  }) => Promise<void>;
  onResetTemplateOverride?: (templateId: string) => Promise<void>;
}

export const TemplatesTab: React.FC<TemplatesTabProps> = ({
  language,
  templates,
  activeTemplateId,
  activeTemplateOverride,
  sessions = [],
  activeSession,
  onSelectSession,
  onApplyTemplate,
  onUpdateSessionScoring,
  onCreateTemplate,
  onUpdateTemplate,
  isSuperAdmin = false,
  templateOverrides = {},
  onSaveTemplateOverride,
  onResetTemplateOverride
}) => {
  const isVi = language === 'vi';
  const baseActiveTemplate = templates.find(t => t.id === activeTemplateId) || templates[0];
  const sessionAnswerKeys =
    activeSession?.answerKeysByTemplate?.[baseActiveTemplate.id] ||
    activeSession?.answerKeys ||
    {};
  const currentSessionScoring = extractTemplateScoringConfig(
    baseActiveTemplate,
    activeSession?.scoringByTemplate?.[baseActiveTemplate.id],
    Object.values(sessionAnswerKeys)[0]
  );
  const activeTemplate =
    activeTemplateOverride && activeTemplateOverride.id === baseActiveTemplate.id
      ? activeTemplateOverride
      : mergeTemplateWithScoring(baseActiveTemplate, currentSessionScoring);
  const examCodesCount = Math.max(Object.keys(sessionAnswerKeys).length, 1);

  const [previewTemplate, setPreviewTemplate] = useState<ExamTemplate | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isLearnModalOpen, setIsLearnModalOpen] = useState(false);
  const [editingMetaTemplate, setEditingMetaTemplate] = useState<ExamTemplate | null>(null);
  const [metaName, setMetaName] = useState('');
  const [metaGrade, setMetaGrade] = useState('');
  const [metaBadge, setMetaBadge] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [isSavingMeta, setIsSavingMeta] = useState(false);

  // Learn / Upload & Interactive Coordinate Calibration Form State
  const fileUploadInputRef = useRef<HTMLInputElement>(null);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [learnTmplName, setLearnTmplName] = useState('Mẫu Phiếu Tự Tạo 1000x500');
  const [learnTmplGrade, setLearnTmplGrade] = useState('Khối 6, 7, 8, 9');

  // Header fields (Mã đề & SBD)
  const [examCodeColsCount, setExamCodeColsCount] = useState(3);
  const [hasSbd, setHasSbd] = useState(true);
  const [sbdColsCount, setSbdColsCount] = useState(6);

  // Part toggles, counts & layout grid
  const [hasP1, setHasP1] = useState(true);
  const [learnP1Count, setLearnP1Count] = useState(12);
  const [learnP1RowsPerCol, setLearnP1RowsPerCol] = useState(12);
  const [learnP1Score, setLearnP1Score] = useState(0.25);

  const [hasP2, setHasP2] = useState(true);
  const [learnP2Count, setLearnP2Count] = useState(4);
  const [learnP2Score, setLearnP2Score] = useState(0.25);
  const [learnP2Mode, setLearnP2Mode] = useState<'equal' | 'ladder'>('equal');

  const [hasP3, setHasP3] = useState(false);
  const [learnP3Count, setLearnP3Count] = useState(4);
  const [learnP3RowsPerCol, setLearnP3RowsPerCol] = useState(4);
  const [learnP3Score, setLearnP3Score] = useState(0.25);

  const [hasP4, setHasP4] = useState(false);
  const [learnP4Count, setLearnP4Count] = useState(4);
  const [learnP4Mode, setLearnP4Mode] = useState<'bubbles' | 'text'>('bubbles');
  const [learnP4Score, setLearnP4Score] = useState(0.25);

  // Canonical canvas & draggable calibration blocks
  const [canonicalCanvas, setCanonicalCanvas] = useState<HTMLCanvasElement | null>(null);
  const [canonicalImageUrl, setCanonicalImageUrl] = useState<string | null>(null);
  const [foundCorners, setFoundCorners] = useState<boolean>(true);
  const [calibrationBlocks, setCalibrationBlocks] = useState<CalibrationBlock[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Camera Sensitivity & Threshold State
  const [sensitivity, setSensitivity] = useState<CameraSensitivityConfig>(() => {
    return activeTemplate.cameraSensitivity || getSavedCameraSensitivity();
  });
  const [showAdvancedSensitivity, setShowAdvancedSensitivity] = useState(false);
  const [sensitivitySuccessMsg, setSensitivitySuccessMsg] = useState<string | null>(null);

  // Sync sensitivity when active template changes
  useEffect(() => {
    const cur = templates.find(t => t.id === activeTemplateId);
    if (cur?.cameraSensitivity) {
      setSensitivity(cur.cameraSensitivity);
    } else {
      setSensitivity(getSavedCameraSensitivity());
    }
  }, [activeTemplateId, templates]);

  const applyPreset = (preset: 'balanced' | 'faint_pencil' | 'high_contrast' | 'low_light') => {
    let newSens: CameraSensitivityConfig;
    if (preset === 'balanced') {
      newSens = {
        sensitivity: 50,
        bubbleThreshold: 125,
        contrastDelta: 15,
        cornerThreshold: 110,
        presetName: 'balanced',
        updatedAt: new Date().toISOString()
      };
    } else if (preset === 'faint_pencil') {
      newSens = {
        sensitivity: 75,
        bubbleThreshold: 142,
        contrastDelta: 11,
        cornerThreshold: 122,
        presetName: 'faint_pencil',
        updatedAt: new Date().toISOString()
      };
    } else if (preset === 'high_contrast') {
      newSens = {
        sensitivity: 25,
        bubbleThreshold: 112,
        contrastDelta: 19,
        cornerThreshold: 98,
        presetName: 'high_contrast',
        updatedAt: new Date().toISOString()
      };
    } else {
      newSens = {
        sensitivity: 85,
        bubbleThreshold: 148,
        contrastDelta: 10,
        cornerThreshold: 135,
        presetName: 'low_light',
        updatedAt: new Date().toISOString()
      };
    }
    setSensitivity(newSens);
  };

  const handleMasterSliderChange = (val: number) => {
    const ratio = Math.max(0, Math.min(100, val)) / 100;
    const bubbleThreshold = Math.round(95 + ratio * 65);
    const contrastDelta = Math.round(22 - ratio * 14);
    const cornerThreshold = Math.round(85 + ratio * 55);

    setSensitivity({
      sensitivity: val,
      bubbleThreshold,
      contrastDelta,
      cornerThreshold,
      presetName: 'custom',
      updatedAt: new Date().toISOString()
    });
  };

  const handleSaveSensitivity = () => {
    const updatedSens: CameraSensitivityConfig = {
      ...sensitivity,
      updatedAt: new Date().toISOString()
    };
    saveCameraSensitivity(updatedSens);

    if (onUpdateTemplate) {
      onUpdateTemplate({
        ...activeTemplate,
        cameraSensitivity: updatedSens
      });
    }

    setSensitivitySuccessMsg(
      isVi
        ? 'Đã lưu cấu hình độ nhạy camera thành công! Hệ thống sẽ áp dụng cho tất cả các lần chấm tiếp theo.'
        : 'Camera threshold sensitivity saved successfully!'
    );
    setTimeout(() => setSensitivitySuccessMsg(null), 4000);
  };

  const handleResetSensitivity = () => {
    applyPreset('balanced');
    saveCameraSensitivity(DEFAULT_CAMERA_SENSITIVITY);
    if (onUpdateTemplate) {
      onUpdateTemplate({
        ...activeTemplate,
        cameraSensitivity: DEFAULT_CAMERA_SENSITIVITY
      });
    }
    setSensitivitySuccessMsg(isVi ? 'Đã khôi phục về độ nhạy chuẩn mặc định (50%).' : 'Reset to default sensitivity.');
    setTimeout(() => setSensitivitySuccessMsg(null), 3000);
  };

  const buildCurrentLearnOptions = (
    overrides?: Partial<LearnTemplateOptions>
  ): LearnTemplateOptions => ({
    hasPart1: overrides?.hasPart1 ?? hasP1,
    p1Count: overrides?.p1Count ?? (hasP1 ? learnP1Count : 0),
    p1RowsPerCol: overrides?.p1RowsPerCol ?? learnP1RowsPerCol,
    p1ScoreEach: overrides?.p1ScoreEach ?? learnP1Score,
    hasPart2: overrides?.hasPart2 ?? hasP2,
    p2Count: overrides?.p2Count ?? (hasP2 ? learnP2Count : 0),
    p2ScoreEach: overrides?.p2ScoreEach ?? learnP2Score,
    p2Mode: overrides?.p2Mode ?? learnP2Mode,
    hasPart3: overrides?.hasPart3 ?? hasP3,
    p3Count: overrides?.p3Count ?? (hasP3 ? learnP3Count : 0),
    p3RowsPerCol: overrides?.p3RowsPerCol ?? learnP3RowsPerCol,
    p3ScoreEach: overrides?.p3ScoreEach ?? learnP3Score,
    hasPart4: overrides?.hasPart4 ?? hasP4,
    p4Count: overrides?.p4Count ?? (hasP4 ? learnP4Count : 0),
    p4Mode: overrides?.p4Mode ?? learnP4Mode,
    p4ScoreEach: overrides?.p4ScoreEach ?? learnP4Score,
    hasExamCode: true,
    examCodeColsCount: overrides?.examCodeColsCount ?? examCodeColsCount,
    hasSbd: overrides?.hasSbd ?? hasSbd,
    sbdColsCount: overrides?.sbdColsCount ?? sbdColsCount
  });

  const syncBlocksForOptions = (nextOpts: LearnTemplateOptions, preserveExisting = true) => {
    const fresh = createDefaultCalibrationBlocks(nextOpts);
    if (!preserveExisting) {
      setCalibrationBlocks(fresh);
      return;
    }
    setCalibrationBlocks(prev => {
      const prevMap = new Map(prev.map(b => [b.id, b]));
      return fresh.map(defBlk => {
        const existing = prevMap.get(defBlk.id);
        if (
          existing &&
          existing.kind === defBlk.kind &&
          existing.rows === defBlk.rows &&
          existing.cols === defBlk.cols
        ) {
          return { ...defBlk, x: existing.x, y: existing.y, w: existing.w, h: existing.h };
        }
        return defBlk;
      });
    });
  };

  const prepareSheetFromSource = (
    source: HTMLImageElement | HTMLCanvasElement,
    initialBlocks?: CalibrationBlock[]
  ) => {
    setIsAnalyzing(true);
    setTimeout(() => {
      try {
        const prepared = prepareCanonicalTemplateImage(source);
        setCanonicalCanvas(prepared.canonicalCanvas);
        setCanonicalImageUrl(prepared.canonicalDataUrl);
        setFoundCorners(prepared.foundCorners);
        if (initialBlocks) {
          setCalibrationBlocks(initialBlocks);
        } else {
          setCalibrationBlocks(prev =>
            prev.length > 0 ? prev : createDefaultCalibrationBlocks(buildCurrentLearnOptions())
          );
        }
      } catch (err) {
        console.warn('Prepare canonical sheet error:', err);
      } finally {
        setIsAnalyzing(false);
      }
    }, 30);
  };

  const buildStandardDummyCanvas = (opts: LearnTemplateOptions) => {
    const dummyTmpl: ExamTemplate = {
      id: 'sample',
      name: learnTmplName || 'Mẫu Phiếu OMR',
      gradeLevel: learnTmplGrade,
      hasPart1: opts.hasPart1,
      p1Count: opts.hasPart1 ? opts.p1Count : 0,
      p1ScoreEach: opts.p1ScoreEach,
      hasPart2: opts.hasPart2,
      p2Count: opts.hasPart2 ? opts.p2Count : 0,
      p2Mode: opts.p2Mode,
      p2ScoreEach: opts.p2ScoreEach,
      hasPart3: opts.hasPart3,
      p3Count: opts.hasPart3 ? opts.p3Count : 0,
      p3ScoreEach: opts.p3ScoreEach,
      hasPart4: opts.hasPart4,
      p4Count: opts.hasPart4 ? opts.p4Count : 0,
      p4ScoreEach: opts.p4ScoreEach,
      p4Mode: opts.p4Mode,
      description: '',
      isPreset: false
    };
    return generateBlankSheetCanvas(dummyTmpl);
  };

  const handleOpenLearnModal = () => {
    setEditingTemplateId(null);
    setLearnTmplName('Mẫu Phiếu Tự Tạo 1000x500');
    setLearnTmplGrade('Khối 6, 7, 8, 9');
    setExamCodeColsCount(3);
    setHasSbd(true);
    setSbdColsCount(6);
    setHasP1(true);
    setLearnP1Count(12);
    setLearnP1RowsPerCol(12);
    setLearnP1Score(0.25);
    setHasP2(true);
    setLearnP2Count(4);
    setLearnP2Mode('equal');
    setLearnP2Score(0.25);
    setHasP3(false);
    setLearnP3Count(4);
    setLearnP3RowsPerCol(4);
    setLearnP3Score(0.25);
    setHasP4(false);
    setLearnP4Count(4);
    setLearnP4Mode('bubbles');
    setLearnP4Score(0.25);

    const initialOpts: LearnTemplateOptions = {
      hasPart1: true,
      p1Count: 12,
      p1RowsPerCol: 12,
      p1ScoreEach: 0.25,
      hasPart2: true,
      p2Count: 4,
      p2Mode: 'equal',
      p2ScoreEach: 0.25,
      hasPart3: false,
      p3Count: 0,
      p3RowsPerCol: 4,
      p3ScoreEach: 0.25,
      hasPart4: false,
      p4Count: 0,
      p4Mode: 'bubbles',
      p4ScoreEach: 0.25,
      hasExamCode: true,
      examCodeColsCount: 3,
      hasSbd: true,
      sbdColsCount: 6
    };
    const defaultBlocks = createDefaultCalibrationBlocks(initialOpts);
    const canvas = buildStandardDummyCanvas(initialOpts);
    setIsLearnModalOpen(true);
    prepareSheetFromSource(canvas, defaultBlocks);
  };

  const handleOpenEditCustomTemplate = (tmpl: ExamTemplate) => {
    const lc = tmpl.learnedConfig;
    const p1Has = tmpl.hasPart1 ?? tmpl.p1Count > 0;
    const p2Has = tmpl.hasPart2 ?? tmpl.p2Count > 0;
    const p3Has = tmpl.hasPart3 ?? (tmpl.p3Count || 0) > 0;
    const p4Has = tmpl.hasPart4 ?? (tmpl.p4Count || 0) > 0;
    const p4M: 'bubbles' | 'text' =
      tmpl.p4Mode === 'bubbles' ||
      lc?.p4Mode === 'bubbles' ||
      Boolean(lc?.p4BubbleCoords && lc.p4BubbleCoords.length > 0)
        ? 'bubbles'
        : 'text';
    const p1Rpc = lc?.p1RowsPerCol || 12;
    const p3Cnt = tmpl.p3Count || 4;
    const p3Rpc = p3Cnt <= 6 ? Math.max(2, p3Cnt) : Math.ceil(p3Cnt / 2);

    setEditingTemplateId(tmpl.id);
    setLearnTmplName(tmpl.name);
    setLearnTmplGrade(tmpl.gradeLevel || 'Khối 6, 7, 8, 9');
    setExamCodeColsCount(lc?.examCodeCols?.length || 3);
    setHasSbd(lc?.sbdCols ? lc.sbdCols.length > 0 : true);
    setSbdColsCount(lc?.sbdCols && lc.sbdCols.length > 0 ? lc.sbdCols.length : 6);
    setHasP1(p1Has);
    setLearnP1Count(Math.max(1, tmpl.p1Count || 12));
    setLearnP1RowsPerCol(p1Rpc);
    setLearnP1Score(tmpl.p1ScoreEach ?? 0.25);
    setHasP2(p2Has);
    setLearnP2Count(Math.max(1, tmpl.p2Count || 4));
    setLearnP2Mode(tmpl.p2Mode || 'equal');
    setLearnP2Score(tmpl.p2ScoreEach ?? 0.25);
    setHasP3(p3Has);
    setLearnP3Count(Math.max(1, p3Cnt));
    setLearnP3RowsPerCol(p3Rpc);
    setLearnP3Score(tmpl.p3ScoreEach ?? 0.25);
    setHasP4(p4Has);
    setLearnP4Count(Math.max(1, tmpl.p4Count || 4));
    setLearnP4Mode(p4M);
    setLearnP4Score(tmpl.p4ScoreEach ?? 0.25);

    const extractedBlocks = extractCalibrationBlocksFromTemplate(tmpl);
    setIsLearnModalOpen(true);

    if (tmpl.templateImageDataUrl) {
      const img = new Image();
      img.onload = () => prepareSheetFromSource(img, extractedBlocks);
      img.onerror = () => prepareSheetFromSource(generateBlankSheetCanvas(tmpl), extractedBlocks);
      img.src = tmpl.templateImageDataUrl;
    } else {
      prepareSheetFromSource(generateBlankSheetCanvas(tmpl), extractedBlocks);
    }
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = ev => {
      const dataUrl = ev.target?.result as string;
      const img = new Image();
      img.onload = () => {
        prepareSheetFromSource(img);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const learnMaxTotalScore = (() => {
    let total = 0;
    if (hasP1) total += (Number(learnP1Count) || 0) * (Number(learnP1Score) || 0);
    if (hasP2) {
      total +=
        learnP2Mode === 'ladder'
          ? (Number(learnP2Count) || 0) * 1.0
          : (Number(learnP2Count) || 0) * 4 * (Number(learnP2Score) || 0);
    }
    if (hasP3) total += (Number(learnP3Count) || 0) * (Number(learnP3Score) || 0);
    if (hasP4) total += (Number(learnP4Count) || 0) * (Number(learnP4Score) || 0);
    return Math.round(total * 100) / 100;
  })();

  const handleSaveLearnedTemplate = () => {
    if (!learnTmplName.trim()) {
      appAlert(isVi ? 'Vui lòng nhập tên cho mẫu phiếu.' : 'Please enter template name.', 'warning');
      return;
    }
    if (!canonicalImageUrl || calibrationBlocks.length === 0) {
      appAlert(
        isVi ? 'Đang khởi tạo khung mẫu phiếu, vui lòng thử lại sau giây lát.' : 'Initializing template sheet, please retry.',
        'info'
      );
      return;
    }

    const opts = buildCurrentLearnOptions();
    const learnedConfig = buildLearnedLayoutFromBlocks(calibrationBlocks, opts);
    const partsSummary = [
      hasP1 ? `${learnP1Count} câu TN` : null,
      hasP2 ? `${learnP2Count} câu Đ/S` : null,
      hasP3 ? `${learnP3Count} ý ghép nối` : null,
      hasP4 ? `${learnP4Count} câu ${learnP4Mode === 'bubbles' ? 'tô A-D' : 'điền khuyết'}` : null
    ]
      .filter(Boolean)
      .join(' • ');

    const existing = editingTemplateId ? templates.find(t => t.id === editingTemplateId) : undefined;
    const savedTemplate: ExamTemplate = {
      ...(existing || {}),
      id: editingTemplateId || 'tmpl_custom_' + Date.now(),
      name: learnTmplName.trim(),
      gradeLevel: learnTmplGrade.trim() || 'Khối 6, 7, 8, 9',
      hasPart1: hasP1,
      p1Count: hasP1 ? learnP1Count : 0,
      p1ScoreEach: learnP1Score,
      hasPart2: hasP2,
      p2Count: hasP2 ? learnP2Count : 0,
      p2Mode: learnP2Mode,
      p2ScoreEach: learnP2Score,
      hasPart3: hasP3,
      p3Count: hasP3 ? learnP3Count : 0,
      p3ScoreEach: learnP3Score,
      hasPart4: hasP4,
      p4Count: hasP4 ? learnP4Count : 0,
      p4ScoreEach: learnP4Score,
      p4Mode: hasP4 ? learnP4Mode : undefined,
      description: `Mẫu tự căn tọa độ (${learnMaxTotalScore}đ): ${partsSummary || 'Tùy chỉnh'}.`,
      badge: 'Mẫu Tự Căn Tọa Độ',
      isPreset: false,
      templateImageDataUrl: canonicalImageUrl,
      isLearnedCustomTemplate: true,
      learnedConfig
    };

    if (editingTemplateId && onUpdateTemplate) {
      onUpdateTemplate(savedTemplate);
      appToast(
        isVi
          ? `Đã cập nhật tọa độ chấm cho mẫu "${savedTemplate.name}"!`
          : `Updated calibrated coordinates for "${savedTemplate.name}"!`,
        'success'
      );
    } else {
      onCreateTemplate(savedTemplate);
      appToast(
        isVi
          ? `Đã lưu mẫu "${savedTemplate.name}" cùng toàn bộ tọa độ đã căn chỉnh!`
          : `Saved "${savedTemplate.name}" with custom calibrated coordinates!`,
        'success'
      );
    }
    setIsLearnModalOpen(false);
  };

  // New Template basic form state
  const [newTmplName, setNewTmplName] = useState('');
  const [newTmplGrade, setNewTmplGrade] = useState('Khối 6, 7, 8, 9');
  const [newP1Count, setNewP1Count] = useState(12);
  const [newP2Count, setNewP2Count] = useState(4);
  const [newP3Count, setNewP3Count] = useState(0);
  const [newP4Count, setNewP4Count] = useState(0);
  const [newP1Score, setNewP1Score] = useState(0.25);
  const [newP2Mode, setNewP2Mode] = useState<'equal' | 'ladder'>('equal');
  const [newP2Score, setNewP2Score] = useState(0.25);

  const handleCreateNew = () => {
    if (!newTmplName.trim()) {
      appAlert(isVi ? 'Vui lòng nhập tên cho mẫu phiếu mới.' : 'Please enter template name.', 'warning');
      return;
    }

    const created: ExamTemplate = {
      id: 'tmpl_' + Date.now(),
      name: newTmplName.trim(),
      gradeLevel: newTmplGrade.trim(),
      p1Count: Number(newP1Count) || 12,
      p1ScoreEach: Number(newP1Score) || 0.25,
      p2Count: Number(newP2Count) || 0,
      p2Mode: newP2Mode,
      p2ScoreEach: Number(newP2Score) || 0.25,
      p3Count: Number(newP3Count) || 0,
      p3ScoreEach: 0.25,
      p4Count: Number(newP4Count) || 0,
      p4ScoreEach: 0.25,
      description: `Mẫu phiếu tùy chỉnh gồm ${newP1Count} câu TN, ${newP2Count} câu Đ/S, ${newP3Count} câu ghép nối.`,
      badge: 'Tùy Chỉnh',
      isPreset: false
    };

    onCreateTemplate(created);
    setIsNewModalOpen(false);
    setNewTmplName('');
  };

  const copyTemplateToClipboard = async (tmpl: ExamTemplate) => {
    const canvas = await loadBlankSheetCanvasAsync(tmpl);
    try {
      if (navigator.clipboard && (window as any).ClipboardItem) {
        canvas.toBlob(async blob => {
          if (!blob) return;
          try {
            await navigator.clipboard.write([new (window as any).ClipboardItem({ 'image/png': blob })]);
            appToast(
              isVi
                ? `Đã sao chép ảnh "${tmpl.name}" vào Clipboard! Mở Word và bấm Ctrl + V để dán.`
                : 'Copied blank sheet image to clipboard! Paste into Word with Ctrl+V.',
              'success'
            );
          } catch (e) {
            await downloadTemplateImage(tmpl);
          }
        }, 'image/png');
      } else {
        await downloadTemplateImage(tmpl);
      }
    } catch (e) {
      await downloadTemplateImage(tmpl);
    }
  };

  const downloadTemplateImage = async (tmpl: ExamTemplate) => {
    const canvas = await loadBlankSheetCanvasAsync(tmpl);
    const link = document.createElement('a');
    link.download = `Mau_Phieu_OMR_${tmpl.name.replace(/\s+/g, '_')}.png`;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="space-y-6">
      {/* Hidden file input for custom template sheet */}
      <input
        ref={fileUploadInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleImageFileChange}
      />

      {/* HEADER BAR */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-800">
              {isVi ? 'Thư Viện & Quản Lý Mẫu Phiếu Chấm OMR' : 'OMR Sheet Templates Library'}
            </h2>
            <span className="bg-indigo-100 text-indigo-800 text-xs px-2.5 py-0.5 rounded-full font-bold">
              Đa Khối Lớp
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isVi
              ? 'Tải lên mẫu phiếu chuẩn 1000x500 hoặc tùy chỉnh 4 phần thi: I. Trắc nghiệm, II. Đúng/Sai, III. Ghép nối, IV. Điền khuyết.'
              : 'Upload 1000x500 sheet or customize 4 test sections: I. Multiple choice, II. True/False, III. Matching, IV. Fill-in.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full md:w-auto">
          <button
            onClick={handleOpenLearnModal}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm transition flex items-center justify-center gap-1.5"
          >
            <Crosshair className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{isVi ? 'Tải Mẫu Mới & Căn Chỉnh Tọa Độ' : 'Upload & Calibrate Sheet'}</span>
          </button>
          <button
            onClick={() => setIsNewModalOpen(true)}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition flex items-center justify-center gap-1.5 border border-slate-300"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{isVi ? 'Tạo Nhanh' : 'Quick New'}</span>
          </button>
        </div>
      </div>

      {/* ACTIVE TEMPLATE BANNER */}
      <div className="p-4 bg-gradient-to-r from-indigo-900 to-indigo-800 text-white rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center font-bold text-sm text-emerald-400 shrink-0">
            ✓
          </div>
          <div>
            <span className="text-[11px] text-indigo-300 uppercase tracking-wider block font-semibold">
              {activeSession
                ? `Mẫu Phiếu Đang Gắn Cho Đợt "${activeSession.name}":`
                : isVi
                  ? 'Chưa có đợt chấm nào (Tạo đợt chấm để gắn mẫu phiếu):'
                  : 'No active grading session:'}
            </span>
            <h3 className="text-sm sm:text-base font-bold text-white">{activeTemplate.name}</h3>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {sessions.length > 0 && activeSession && onSelectSession && (
            <select
              value={activeSession.id}
              onChange={e => onSelectSession(e.target.value)}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[34px] text-xs font-bold px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/20 text-white border border-white/25 focus:outline-none truncate"
              title="Chọn đợt chấm để gắn mẫu phiếu"
            >
              {sessions.map(s => (
                <option key={s.id} value={s.id} className="text-slate-900">
                  Đợt: {s.name} ({s.academicYear || '2026 - 2027'})
                </option>
              ))}
            </select>
          )}
          <div className="text-xs text-indigo-200 bg-white/10 px-3 py-1.5 rounded-lg border border-white/15">
            Phần I: {activeTemplate.p1Count} câu TN • Phần II: {activeTemplate.p2Count} câu Đ/S
            {activeTemplate.p3Count ? ` • Phần III: ${activeTemplate.p3Count} cặp` : ''}
            {activeTemplate.p4Count ? ` • Phần IV: ${activeTemplate.p4Count}` : ''}
          </div>
        </div>
      </div>

      {/* UNIFIED 1-TIME SESSION SCORING FOR ACTIVE TEMPLATE */}
      {activeSession && onUpdateSessionScoring && (
        <SessionScoringBar
          language={language}
          sessionName={activeSession.name}
          template={activeTemplate}
          scoring={currentSessionScoring}
          examCodesCount={examCodesCount}
          onChangeScoring={nextScoring =>
            onUpdateSessionScoring(activeSession.id, activeTemplate.id, nextScoring)
          }
          className="!p-4 !border-indigo-300"
        />
      )}

      {/* CAMERA THRESHOLD SENSITIVITY CONFIGURATION CARD */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-slate-800">
                  {isVi
                    ? 'Thiết Lập Độ Nhạy Nhận Diện Camera (Threshold Sensitivity)'
                    : 'Camera Recognition Threshold Sensitivity'}
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
                  {sensitivity.sensitivity}% • {sensitivity.presetName ? (
                    sensitivity.presetName === 'balanced' ? 'Cân Bằng' :
                    sensitivity.presetName === 'faint_pencil' ? 'Bút Mờ' :
                    sensitivity.presetName === 'high_contrast' ? 'Chống Lem' :
                    sensitivity.presetName === 'low_light' ? 'Ánh Sáng Yếu' : 'Tùy Chỉnh'
                  ) : 'Tùy Chỉnh'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {isVi
                  ? 'Cấu hình được lưu vĩnh viễn trên thiết bị và áp dụng cho camera soi bài. Giúp tăng độ chính xác trên các thiết bị camera khác nhau.'
                  : 'Configuration is saved across sessions to increase accuracy across devices.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto sm:self-center">
            <button
              onClick={handleResetSensitivity}
              className="min-h-[40px] sm:min-h-[34px] px-2.5 py-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1 border border-slate-200"
              title="Khôi phục về mặc định 50%"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isVi ? 'Mặc Định' : 'Reset'}</span>
            </button>
            <button
              onClick={handleSaveSensitivity}
              className="min-h-[40px] sm:min-h-[34px] px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>{isVi ? 'Lưu Cấu Hình' : 'Save Config'}</span>
            </button>
          </div>
        </div>

        {/* Success Alert */}
        {sensitivitySuccessMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-medium flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{sensitivitySuccessMsg}</span>
          </div>
        )}

        {/* Quick Presets */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-2">
            {isVi ? '1. Chọn nhanh chế độ môi trường / loại bút:' : '1. Quick Environment & Pencil Presets:'}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => applyPreset('balanced')}
              className={`p-2.5 rounded-xl border text-left transition ${
                sensitivity.presetName === 'balanced'
                  ? 'bg-indigo-50 border-indigo-400 ring-2 ring-indigo-400/20 shadow-sm'
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Cân Bằng Chuẩn</span>
                <span className="text-[10px] font-bold text-indigo-600 tabular-nums">50%</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Tối ưu cho bút chì 2B thông thường và phòng học đủ sáng.
              </p>
            </button>

            <button
              type="button"
              onClick={() => applyPreset('faint_pencil')}
              className={`p-2.5 rounded-xl border text-left transition ${
                sensitivity.presetName === 'faint_pencil'
                  ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-400/20 shadow-sm'
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Bút Chì Mờ / Nhạt</span>
                <span className="text-[10px] font-bold text-amber-600 tabular-nums">75%</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Nhận diện vết chì HB nhạt, học sinh gạch nhẹ tay hoặc nét mảnh.
              </p>
            </button>

            <button
              type="button"
              onClick={() => applyPreset('high_contrast')}
              className={`p-2.5 rounded-xl border text-left transition ${
                sensitivity.presetName === 'high_contrast'
                  ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-400/20 shadow-sm'
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Giấy Mỏng / Chống Lem</span>
                <span className="text-[10px] font-bold text-emerald-600 tabular-nums">25%</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Lọc bóng mờ ngón tay, nếp gấp giấy hoặc mực thấu qua mặt sau.
              </p>
            </button>

            <button
              type="button"
              onClick={() => applyPreset('low_light')}
              className={`p-2.5 rounded-xl border text-left transition ${
                sensitivity.presetName === 'low_light'
                  ? 'bg-purple-50 border-purple-400 ring-2 ring-purple-400/20 shadow-sm'
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Camera Mờ / Tối</span>
                <span className="text-[10px] font-bold text-purple-600 tabular-nums">85%</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Tăng bắt 4 mốc định vị góc và điểm đen khi camera bị mờ/nhiễu.
              </p>
            </button>
          </div>
        </div>

        {/* Master Slider */}
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <Gauge className="w-4 h-4 text-indigo-600" />
              <span>Độ nhạy tổng quát (Master Sensitivity):</span>
              <span className="text-indigo-600 font-extrabold text-sm font-mono tabular-nums">
                {sensitivity.sensitivity}%
              </span>
            </span>

            <span className="text-[11px] font-semibold text-slate-600">
              {sensitivity.sensitivity <= 35 ? (
                <span className="text-emerald-700">Khắt khe (Yêu cầu tô thật đậm)</span>
              ) : sensitivity.sensitivity <= 65 ? (
                <span className="text-indigo-700">Cân bằng (Chuẩn bút chì 2B)</span>
              ) : sensitivity.sensitivity <= 85 ? (
                <span className="text-amber-700">Nhạy cao (Nhận cả vết chì mờ)</span>
              ) : (
                <span className="text-rose-700">Cực nhạy (Bắt trọn nét gạch nhẹ)</span>
              )}
            </span>
          </div>

          <div className="relative">
            <input
              type="range"
              min="1"
              max="100"
              value={sensitivity.sensitivity}
              onChange={e => handleMasterSliderChange(Number(e.target.value))}
              className="w-full h-2.5 bg-gradient-to-r from-emerald-400 via-indigo-500 to-amber-500 rounded-lg appearance-none cursor-pointer accent-indigo-600"
            />
            <div className="flex justify-between text-[10px] text-slate-400 font-medium mt-1">
              <span>0% (Cần tô rất đậm)</span>
              <span>50% (Tiêu chuẩn)</span>
              <span>100% (Nhận cả nét mờ)</span>
            </div>
          </div>

          {/* Real-time Visual Bubble Simulation Gauge */}
          <div className="pt-2 border-t border-slate-200/80">
            <div className="text-[11px] font-bold text-slate-700 mb-1.5 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
              <span>Mô phỏng khả năng nhận diện thực tế theo độ nhạy hiện tại:</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="p-2 bg-white rounded-lg border border-slate-200 flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center shrink-0 shadow-sm">
                  A
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-800">Tô bút chì 2B đậm</div>
                  <div className="text-[10px] text-emerald-600 font-semibold flex items-center gap-0.5">
                    <Check className="w-3 h-3" /> Nhận diện 100%
                  </div>
                </div>
              </div>

              <div className="p-2 bg-white rounded-lg border border-slate-200 flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-slate-300 text-slate-700 text-[10px] font-bold flex items-center justify-center shrink-0">
                  B
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-800">Tô mờ / bút HB nhạt</div>
                  {135 < sensitivity.bubbleThreshold ? (
                    <div className="text-[10px] text-emerald-600 font-semibold flex items-center gap-0.5">
                      <Check className="w-3 h-3" /> Nhận diện tốt ({sensitivity.bubbleThreshold} &gt; 135)
                    </div>
                  ) : (
                    <div className="text-[10px] text-amber-600 font-semibold flex items-center gap-0.5">
                      <AlertCircle className="w-3 h-3" /> Cần tăng nhạy để nhận
                    </div>
                  )}
                </div>
              </div>

              <div className="p-2 bg-white rounded-lg border border-slate-200 flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-slate-400 text-[10px] font-bold flex items-center justify-center shrink-0">
                  C
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-800">Vết tẩy dơ / bóng mờ</div>
                  <div className="text-[10px] text-slate-500 font-semibold">
                    🛡️ Tự động lọc bỏ
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Accordion: Advanced Technical Parameters */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvancedSensitivity(!showAdvancedSensitivity)}
            className="w-full p-3 bg-slate-50 hover:bg-slate-100 text-left text-xs font-bold text-slate-700 flex items-center justify-between transition"
          >
            <span className="flex items-center gap-1.5">
              <span>Thông số kỹ thuật chi tiết (Advanced Calibration)</span>
              <span className="text-[10px] text-slate-400 font-normal">
                (Ngưỡng vết chì: {sensitivity.bubbleThreshold} • Chênh lệch: {sensitivity.contrastDelta} • Bắt 4 mốc: {sensitivity.cornerThreshold})
              </span>
            </span>
            {showAdvancedSensitivity ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {showAdvancedSensitivity && (
            <div className="p-4 bg-white space-y-4 border-t border-slate-200 text-xs animate-in fade-in">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Bubble Threshold */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">Ngưỡng vết tô (Bubble Threshold)</span>
                    <span className="font-mono font-bold text-indigo-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {sensitivity.bubbleThreshold}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="90"
                    max="160"
                    value={sensitivity.bubbleThreshold}
                    onChange={e =>
                      setSensitivity(prev => ({
                        ...prev,
                        bubbleThreshold: Number(e.target.value),
                        presetName: 'custom'
                      }))
                    }
                    className="w-full accent-indigo-600 cursor-pointer"
                  />
                  <p className="text-[10px] text-slate-500">
                    Càng cao càng bắt được vết bút chì nhạt (HB, 2B mờ). Mặc định: 125.
                  </p>
                </div>

                {/* Contrast Delta */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">Chênh lệch tương phản (Contrast Delta)</span>
                    <span className="font-mono font-bold text-indigo-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {sensitivity.contrastDelta}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="8"
                    max="25"
                    value={sensitivity.contrastDelta}
                    onChange={e =>
                      setSensitivity(prev => ({
                        ...prev,
                        contrastDelta: Number(e.target.value),
                        presetName: 'custom'
                      }))
                    }
                    className="w-full accent-indigo-600 cursor-pointer"
                  />
                  <p className="text-[10px] text-slate-500">
                    Khoảng cách giữa ô tô đậm nhất và ô kế tiếp. Ngăn chọn nhầm ô tẩy chưa sạch. Mặc định: 15.
                  </p>
                </div>

                {/* Corner Marker Threshold */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">Bắt 4 mốc góc (Corner Threshold)</span>
                    <span className="font-mono font-bold text-indigo-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {sensitivity.cornerThreshold}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="80"
                    max="150"
                    value={sensitivity.cornerThreshold}
                    onChange={e =>
                      setSensitivity(prev => ({
                        ...prev,
                        cornerThreshold: Number(e.target.value),
                        presetName: 'custom'
                      }))
                    }
                    className="w-full accent-indigo-600 cursor-pointer"
                  />
                  <p className="text-[10px] text-slate-500">
                    Độ nhạy bắt 4 ô vuông đen góc trong điều kiện ngược sáng hoặc camera mờ. Mặc định: 110.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* TEMPLATES GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {templates.map(tmpl => {
          const isCurrent = tmpl.id === activeTemplate.id;
          const displayTmpl = isCurrent ? activeTemplate : tmpl;
          return (
            <div
              key={tmpl.id}
              className={`p-4 sm:p-5 rounded-2xl border transition-all ${
                isCurrent
                  ? 'bg-indigo-50/70 border-indigo-400 shadow-md ring-2 ring-indigo-400/30'
                  : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                      isCurrent
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tmpl.badge || 'Mẫu Phiếu'}
                  </span>
                  <h4 className="text-sm sm:text-base font-bold text-slate-800 mt-1">{tmpl.name}</h4>
                  <p className="text-xs text-indigo-700 font-semibold mt-0.5">{tmpl.gradeLevel}</p>
                </div>
                {isCurrent && (
                  <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>Đang dùng</span>
                  </span>
                )}
              </div>

              <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1.5">
                <p>{tmpl.description}</p>
                <div className="flex flex-wrap gap-2 pt-1 font-medium">
                  <span className="px-2 py-0.5 bg-slate-100 rounded text-slate-700">
                    I. Trắc nghiệm: <strong>{displayTmpl.p1Count} câu</strong> ({displayTmpl.p1ScoreEach}đ/câu)
                  </span>
                  <span className="px-2 py-0.5 bg-slate-100 rounded text-slate-700">
                    II. Đúng/Sai: <strong>{displayTmpl.p2Count} câu</strong> ({displayTmpl.p2Mode === 'ladder' ? 'Bậc thang BGD' : `${displayTmpl.p2ScoreEach ?? 0.25}đ/ý`})
                  </span>
                  {displayTmpl.p3Count ? (
                    <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded">
                      III. Ghép nối: <strong>{displayTmpl.p3Count} cặp</strong> ({displayTmpl.p3ScoreEach ?? 0.25}đ/cặp)
                    </span>
                  ) : null}
                  {displayTmpl.p4Count ? (
                    <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                      {displayTmpl.p4Mode === 'bubbles'
                        ? <>IV. Điền khuyết (Tô A-D): <strong>{displayTmpl.p4Count} ý</strong> ({displayTmpl.p4ScoreEach ?? 0.25}đ/ý)</>
                        : <>IV. Điền khuyết: <strong>{displayTmpl.p4Count} câu</strong> ({displayTmpl.p4ScoreEach ?? 0.25}đ/câu)</>}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2">
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-1.5 w-full sm:w-auto">
                  <button
                    onClick={() => setPreviewTemplate(tmpl)}
                    className="min-h-[42px] sm:min-h-[32px] px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl sm:rounded-lg text-xs transition flex items-center justify-center gap-1.5"
                    title="Xem trước mẫu phiếu"
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>Xem Mẫu</span>
                  </button>
                  <button
                    onClick={() => copyTemplateToClipboard(tmpl)}
                    className="min-h-[42px] sm:min-h-[32px] px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-xl sm:rounded-lg text-xs transition flex items-center justify-center gap-1.5 border border-indigo-200"
                    title="Sao chép ảnh vào clipboard để dán Ctrl+V vào Word"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>Sao Chép (Ctrl+V)</span>
                  </button>
                  <button
                    onClick={() => downloadTemplateImage(tmpl)}
                    className="min-h-[42px] sm:min-h-[32px] px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-xl sm:rounded-lg text-xs transition flex items-center justify-center gap-1.5 border border-emerald-200"
                    title="Tải ảnh PNG độ nét cao"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>Tải Ảnh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const sessionKeysForTmpl =
                        activeSession?.answerKeysByTemplate?.[tmpl.id] ||
                        (activeSession?.templateId === tmpl.id ? activeSession?.answerKeys : undefined);
                      const codes = sessionKeysForTmpl ? Object.keys(sessionKeysForTmpl) : ['101', '102', '103'];
                      void downloadSampleAnswerKeyExcel(displayTmpl, codes, sessionKeysForTmpl);
                    }}
                    className="min-h-[42px] sm:min-h-[32px] px-2.5 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold rounded-xl sm:rounded-lg text-xs transition flex items-center justify-center gap-1.5 border border-sky-200"
                    title={`Tải file Excel đáp án mẫu có màu & kẻ khung đúng cấu trúc "${tmpl.name}"`}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                    <span>Đ/A Mẫu</span>
                  </button>
                  {!tmpl.isPreset && onUpdateTemplate && (
                    <button
                      onClick={() => handleOpenEditCustomTemplate(tmpl)}
                      className="min-h-[42px] sm:min-h-[32px] px-2.5 py-1.5 bg-violet-50 hover:bg-violet-100 text-violet-700 font-bold rounded-xl sm:rounded-lg text-xs transition flex items-center justify-center gap-1.5 border border-violet-200"
                      title="Mở bộ kéo-thả căn chỉnh vị trí từng vùng ô tô trên mẫu phiếu này"
                    >
                      <Crosshair className="w-3.5 h-3.5 shrink-0" />
                      <span>Căn Tọa Độ</span>
                    </button>
                  )}
                  {isSuperAdmin && onSaveTemplateOverride && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMetaTemplate(tmpl);
                        setMetaName(tmpl.name || '');
                        setMetaGrade(tmpl.gradeLevel || '');
                        setMetaBadge(tmpl.badge || '');
                        setMetaDescription(tmpl.description || '');
                      }}
                      className="min-h-[42px] sm:min-h-[32px] px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold rounded-xl sm:rounded-lg text-xs transition flex items-center justify-center gap-1.5 border border-amber-300"
                      title="Chỉ Super Admin (nttkiemtra@gmail.com): sửa tên và thông tin hiển thị của mẫu phiếu cho toàn hệ thống"
                    >
                      <PencilLine className="w-3.5 h-3.5 shrink-0" />
                      <span>Sửa tên &amp; TT</span>
                    </button>
                  )}
                </div>

                {!isCurrent && (
                  <span
                    className="px-2.5 py-1.5 bg-slate-50 text-slate-500 border border-slate-200 font-semibold rounded-lg text-[11px] text-center sm:text-left"
                    title="Mẫu phiếu được cố định theo từng đợt chấm. Vào mục Sửa đợt chấm để thay đổi mẫu phiếu."
                  >
                    Đổi mẫu tại &ldquo;Sửa đợt chấm&rdquo;
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* MODAL: PREVIEW & EXPORT TO WORD */}
      {previewTemplate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92dvh] overflow-hidden flex flex-col">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-slate-800 truncate">
                  Ảnh Mẫu Phiếu Chấm Chuẩn OMR: {previewTemplate.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Tỷ lệ chuẩn 1000 x 500 px • 4 mốc đen góc định vị chuẩn xác 100%
                </p>
              </div>
              <button
                onClick={() => setPreviewTemplate(null)}
                className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 rounded-xl shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 bg-slate-100">
              <div className="bg-white rounded-xl p-2 sm:p-3 border border-slate-300 shadow-sm flex items-center justify-center">
                {previewTemplate.templateImageDataUrl ? (
                  <img
                    src={previewTemplate.templateImageDataUrl}
                    alt={previewTemplate.name}
                    className="max-w-full h-auto object-contain border border-slate-200 rounded"
                  />
                ) : (
                  <canvas
                    ref={el => {
                      if (el) {
                        const c = generateBlankSheetCanvas(previewTemplate);
                        el.width = 1000;
                        el.height = 500;
                        el.getContext('2d')?.drawImage(c, 0, 0);
                      }
                    }}
                    className="max-w-full h-auto object-contain border border-slate-200 rounded"
                  />
                )}
              </div>

              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 space-y-1">
                <strong>💡 Hướng dẫn dán vào đề thi Word (.docx):</strong>
                <p className="text-slate-600">
                  • Bấm nút <strong>"📋 Sao Chép Ảnh"</strong>, mở đề thi Word và bấm <strong>Ctrl + V</strong> để dán thẳng vào trang làm bài.<br />
                  • Hoặc bấm <strong>"📥 Tải Ảnh Mẫu (PNG)"</strong> để chèn qua menu <em>Insert ➔ Pictures</em> trong Word.
                </p>
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-end gap-2">
              <button
                onClick={() => setPreviewTemplate(null)}
                className="col-span-2 sm:col-span-1 min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl"
              >
                Đóng
              </button>
              <button
                onClick={() => copyTemplateToClipboard(previewTemplate)}
                className="min-h-[42px] sm:min-h-[36px] px-3 sm:px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
              >
                <Copy className="w-4 h-4 shrink-0" />
                <span>Sao Chép Ảnh</span>
              </button>
              <button
                onClick={() => downloadTemplateImage(previewTemplate)}
                className="min-h-[42px] sm:min-h-[36px] px-3 sm:px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Tải Ảnh (PNG)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE NEW TEMPLATE */}
      {isNewModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full max-h-[92dvh] overflow-hidden flex flex-col">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm sm:text-base font-bold text-slate-800">
                Tạo Mẫu Phiếu Chấm Mới
              </h3>
              <button
                onClick={() => setIsNewModalOpen(false)}
                className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-200/70"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên mẫu phiếu:</label>
                <input
                  type="text"
                  value={newTmplName}
                  onChange={e => setNewTmplName(e.target.value)}
                  placeholder="Ví dụ: Phiếu Tin Học 7 - Giữa HK2..."
                  className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold px-3 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Khối lớp áp dụng:</label>
                <input
                  type="text"
                  value={newTmplGrade}
                  onChange={e => setNewTmplGrade(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold px-3 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phần I: Số câu trắc nghiệm:</label>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    value={newP1Count}
                    onChange={e => setNewP1Count(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold px-3 py-2 rounded-xl text-center"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phần I: Điểm mỗi câu:</label>
                  <input
                    type="number"
                    step={0.05}
                    value={newP1Score}
                    onChange={e => setNewP1Score(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold px-3 py-2 rounded-xl text-center"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phần II: Số câu Đúng/Sai:</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={newP2Count}
                    onChange={e => setNewP2Count(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold px-3 py-2 rounded-xl text-center"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cách tính điểm Phần II:</label>
                  <select
                    value={newP2Mode}
                    onChange={e => setNewP2Mode(e.target.value as any)}
                    className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold px-2 py-2 rounded-xl"
                  >
                    <option value="equal">Tính đều từng ý</option>
                    <option value="ladder">Bậc thang BGD (0.1 - 1.0đ)</option>
                  </select>
                </div>
              </div>
              {newP2Mode === 'equal' && newP2Count > 0 && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phần II: Điểm mỗi ý (a, b, c, d):</label>
                  <input
                    type="number"
                    step={0.05}
                    min={0}
                    value={newP2Score}
                    onChange={e => setNewP2Score(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold px-3 py-2 rounded-xl text-center"
                  />
                </div>
              )}
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                onClick={() => setIsNewModalOpen(false)}
                className="min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-medium rounded-xl"
              >
                Hủy
              </button>
              <button
                onClick={handleCreateNew}
                className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition"
              >
                Lưu Mẫu Phiếu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: UPLOAD CUSTOM SHEET & INTERACTIVE DRAG-RESIZE COORDINATE CALIBRATOR */}
      {isLearnModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full max-h-[96dvh] overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold shrink-0">
                  <Crosshair className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-800 truncate">
                    {editingTemplateId
                      ? isVi
                        ? `Căn Chỉnh Tọa Độ: ${learnTmplName}`
                        : `Calibrate Coordinates: ${learnTmplName}`
                      : isVi
                        ? 'Tải Lên Mẫu Phiếu Bất Kỳ & Căn Chỉnh Tọa Độ Ô Tô'
                        : 'Upload Custom Sheet & Calibrate Bubble Coordinates'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isVi
                      ? 'Tải ảnh mẫu phiếu tự thiết kế, kéo-thả & co giãn từng khung lưới cho khớp đúng vòng tròn in trên giấy, rồi lưu để chấm chính xác.'
                      : 'Upload any custom sheet, drag & resize bubble grids to match printed circles, then save.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsLearnModalOpen(false)}
                className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 rounded-xl shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-3.5 sm:p-5 overflow-y-auto flex-1 bg-slate-50/50">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* LEFT: CONFIGURATION DECK (4 cols) */}
                <div className="lg:col-span-4 space-y-3 text-xs">
                  {/* Upload Image Box */}
                  <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2 shadow-xs">
                    <label className="block font-bold text-slate-800">1. Ảnh mẫu phiếu thi:</label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => fileUploadInputRef.current?.click()}
                        disabled={isAnalyzing}
                        className="flex-1 min-h-[42px] sm:min-h-[36px] py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg flex items-center justify-center gap-1.5 transition"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isAnalyzing ? 'Đang xử lý...' : 'Tải ảnh từ máy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const opts = buildCurrentLearnOptions();
                          const c = buildStandardDummyCanvas(opts);
                          prepareSheetFromSource(c, createDefaultCalibrationBlocks(opts));
                        }}
                        className="min-h-[42px] sm:min-h-[36px] py-2 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg border border-slate-300 transition"
                        title="Tạo khung mẫu chuẩn 1000x500 theo cấu hình hiện tại"
                      >
                        Khung chuẩn
                      </button>
                    </div>
                  </div>

                  {/* General Info */}
                  <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2 shadow-xs">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Tên mẫu phiếu:</label>
                      <input
                        type="text"
                        value={learnTmplName}
                        onChange={e => setLearnTmplName(e.target.value)}
                        placeholder="Ví dụ: Phiếu Tự Thiết Kế Tin 8 (7đ)..."
                        className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold px-2.5 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex-1">
                        <label className="block font-bold text-slate-700 mb-1">Khối lớp:</label>
                        <input
                          type="text"
                          value={learnTmplGrade}
                          onChange={e => setLearnTmplGrade(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold px-2.5 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div className="text-right pt-4 shrink-0">
                        <div className="text-[10px] font-semibold text-slate-500 uppercase">Tổng điểm</div>
                        <div className="text-sm font-extrabold text-indigo-700 tabular-nums">
                          {learnMaxTotalScore}đ
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Mã đề & SBD config */}
                  <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2 shadow-xs">
                    <span className="font-bold text-slate-700 block uppercase tracking-wider text-[10px]">
                      2. Vùng Mã Đề & Số Báo Danh:
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[11px] text-slate-600 font-medium">Số cột Mã đề:</span>
                        <input
                          type="number"
                          min={1}
                          max={6}
                          value={examCodeColsCount}
                          onChange={e => {
                            const v = Math.max(1, Math.min(6, Number(e.target.value) || 3));
                            setExamCodeColsCount(v);
                            syncBlocksForOptions(buildCurrentLearnOptions({ examCodeColsCount: v }));
                          }}
                          className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-center font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="flex items-center justify-between text-[11px] text-slate-600 font-medium">
                          <span>Số cột SBD:</span>
                          <input
                            type="checkbox"
                            checked={hasSbd}
                            onChange={e => {
                              const checked = e.target.checked;
                              setHasSbd(checked);
                              syncBlocksForOptions(buildCurrentLearnOptions({ hasSbd: checked }));
                            }}
                            className="w-3.5 h-3.5 accent-sky-600"
                            title="Bật/tắt vùng Số Báo Danh trên phiếu"
                          />
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          disabled={!hasSbd}
                          value={sbdColsCount}
                          onChange={e => {
                            const v = Math.max(1, Math.min(10, Number(e.target.value) || 6));
                            setSbdColsCount(v);
                            syncBlocksForOptions(buildCurrentLearnOptions({ sbdColsCount: v }));
                          }}
                          className="w-full bg-slate-50 disabled:opacity-40 border border-slate-300 rounded px-2 py-1 text-center font-bold tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 4 SECTIONS CONFIGURATION */}
                  <div className="space-y-2">
                    <span className="font-bold text-slate-700 block uppercase tracking-wider text-[10px]">
                      3. Cấu Hình Các Phần Thi Trên Phiếu:
                    </span>

                    {/* Section I */}
                    <div className={`p-2.5 rounded-xl border transition ${hasP1 ? 'bg-indigo-50/60 border-indigo-300' : 'bg-white border-slate-200 opacity-65'}`}>
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={hasP1}
                            onChange={e => {
                              const checked = e.target.checked;
                              setHasP1(checked);
                              syncBlocksForOptions(
                                buildCurrentLearnOptions({ hasPart1: checked, p1Count: checked ? learnP1Count : 0 })
                              );
                            }}
                            className="w-4 h-4 accent-indigo-600 rounded"
                          />
                          <span>I. Trắc nghiệm (A, B, C, D)</span>
                        </label>
                      </div>
                      {hasP1 && (
                        <div className="grid grid-cols-3 gap-1.5 mt-2 pt-2 border-t border-indigo-100">
                          <div>
                            <span className="text-[10px] text-slate-600 font-medium">Số câu:</span>
                            <input
                              type="number"
                              min={1}
                              max={40}
                              value={learnP1Count}
                              onChange={e => {
                                const v = Math.max(1, Math.min(40, Number(e.target.value) || 1));
                                setLearnP1Count(v);
                                syncBlocksForOptions(buildCurrentLearnOptions({ p1Count: v }));
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-center font-bold tabular-nums"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-600 font-medium">Câu / cột:</span>
                            <input
                              type="number"
                              min={4}
                              max={25}
                              value={learnP1RowsPerCol}
                              onChange={e => {
                                const v = Math.max(4, Math.min(25, Number(e.target.value) || 12));
                                setLearnP1RowsPerCol(v);
                                syncBlocksForOptions(buildCurrentLearnOptions({ p1RowsPerCol: v }));
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-center font-bold tabular-nums"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-600 font-medium">Điểm/câu:</span>
                            <input
                              type="number"
                              step={0.05}
                              min={0}
                              value={learnP1Score}
                              onChange={e => setLearnP1Score(Number(e.target.value))}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-center font-bold tabular-nums"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Section II */}
                    <div className={`p-2.5 rounded-xl border transition ${hasP2 ? 'bg-purple-50/60 border-purple-300' : 'bg-white border-slate-200 opacity-65'}`}>
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={hasP2}
                            onChange={e => {
                              const checked = e.target.checked;
                              setHasP2(checked);
                              syncBlocksForOptions(
                                buildCurrentLearnOptions({ hasPart2: checked, p2Count: checked ? learnP2Count : 0 })
                              );
                            }}
                            className="w-4 h-4 accent-purple-600 rounded"
                          />
                          <span>II. Đúng / Sai (a, b, c, d)</span>
                        </label>
                      </div>
                      {hasP2 && (
                        <div className="grid grid-cols-2 gap-1.5 mt-2 pt-2 border-t border-purple-100">
                          <div>
                            <span className="text-[10px] text-slate-600 font-medium">Số câu (mỗi câu 4 ý):</span>
                            <input
                              type="number"
                              min={1}
                              max={8}
                              value={learnP2Count}
                              onChange={e => {
                                const v = Math.max(1, Math.min(8, Number(e.target.value) || 1));
                                setLearnP2Count(v);
                                syncBlocksForOptions(buildCurrentLearnOptions({ p2Count: v }));
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold tabular-nums"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-600 font-medium">Cách tính điểm:</span>
                            <select
                              value={learnP2Mode}
                              onChange={e => setLearnP2Mode(e.target.value as 'equal' | 'ladder')}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-[11px] font-bold"
                            >
                              <option value="equal">Đều theo ý</option>
                              <option value="ladder">Bậc thang BGD</option>
                            </select>
                          </div>
                          {learnP2Mode === 'equal' && (
                            <div className="col-span-2">
                              <span className="text-[10px] text-slate-600 font-medium">Điểm/ý (a, b, c, d):</span>
                              <input
                                type="number"
                                step={0.05}
                                min={0}
                                value={learnP2Score}
                                onChange={e => setLearnP2Score(Number(e.target.value))}
                                className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold tabular-nums"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Section III */}
                    <div className={`p-2.5 rounded-xl border transition ${hasP3 ? 'bg-amber-50/60 border-amber-300' : 'bg-white border-slate-200 opacity-65'}`}>
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={hasP3}
                            onChange={e => {
                              const checked = e.target.checked;
                              setHasP3(checked);
                              syncBlocksForOptions(
                                buildCurrentLearnOptions({ hasPart3: checked, p3Count: checked ? learnP3Count : 0 })
                              );
                            }}
                            className="w-4 h-4 accent-amber-600 rounded"
                          />
                          <span>III. Ghép nối (Tô A–D)</span>
                        </label>
                      </div>
                      {hasP3 && (
                        <div className="grid grid-cols-3 gap-1.5 mt-2 pt-2 border-t border-amber-100">
                          <div>
                            <span className="text-[10px] text-slate-600 font-medium">Số ý/cặp:</span>
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={learnP3Count}
                              onChange={e => {
                                const v = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                                setLearnP3Count(v);
                                syncBlocksForOptions(buildCurrentLearnOptions({ p3Count: v }));
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-center font-bold tabular-nums"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-600 font-medium">Dòng / cột:</span>
                            <input
                              type="number"
                              min={2}
                              max={12}
                              value={learnP3RowsPerCol}
                              onChange={e => {
                                const v = Math.max(2, Math.min(12, Number(e.target.value) || 4));
                                setLearnP3RowsPerCol(v);
                                syncBlocksForOptions(buildCurrentLearnOptions({ p3RowsPerCol: v }));
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-center font-bold tabular-nums"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-600 font-medium">Điểm/ý:</span>
                            <input
                              type="number"
                              step={0.05}
                              min={0}
                              value={learnP3Score}
                              onChange={e => setLearnP3Score(Number(e.target.value))}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-center font-bold tabular-nums"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Section IV */}
                    <div className={`p-2.5 rounded-xl border transition ${hasP4 ? 'bg-emerald-50/60 border-emerald-300' : 'bg-white border-slate-200 opacity-65'}`}>
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={hasP4}
                            onChange={e => {
                              const checked = e.target.checked;
                              setHasP4(checked);
                              syncBlocksForOptions(
                                buildCurrentLearnOptions({ hasPart4: checked, p4Count: checked ? learnP4Count : 0 })
                              );
                            }}
                            className="w-4 h-4 accent-emerald-600 rounded"
                          />
                          <span>IV. Điền khuyết / Tô A–D</span>
                        </label>
                      </div>
                      {hasP4 && (
                        <div className="grid grid-cols-2 gap-1.5 mt-2 pt-2 border-t border-emerald-100">
                          <div className="col-span-2">
                            <span className="text-[10px] text-slate-600 font-medium">Kiểu nhận diện Phần IV:</span>
                            <select
                              value={learnP4Mode}
                              onChange={e => {
                                const m = e.target.value as 'bubbles' | 'text';
                                setLearnP4Mode(m);
                                syncBlocksForOptions(buildCurrentLearnOptions({ p4Mode: m }));
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-[11px] font-bold"
                            >
                              <option value="bubbles">Tô tròn A, B, C, D (Chấm tự động 100%)</option>
                              <option value="text">Ô điền chữ / số tự do</option>
                            </select>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-600 font-medium">Số câu/ý:</span>
                            <input
                              type="number"
                              min={1}
                              max={16}
                              value={learnP4Count}
                              onChange={e => {
                                const v = Math.max(1, Math.min(16, Number(e.target.value) || 1));
                                setLearnP4Count(v);
                                syncBlocksForOptions(buildCurrentLearnOptions({ p4Count: v }));
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold tabular-nums"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-600 font-medium">Điểm/câu:</span>
                            <input
                              type="number"
                              step={0.05}
                              min={0}
                              value={learnP4Score}
                              onChange={e => setLearnP4Score(Number(e.target.value))}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold tabular-nums"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* RIGHT: INTERACTIVE DRAG-AND-RESIZE CALIBRATOR STAGE (8 cols) */}
                <div className="lg:col-span-8 space-y-2.5">
                  <TemplateCalibratorCanvas
                    canonicalImageUrl={canonicalImageUrl}
                    canonicalCanvas={canonicalCanvas}
                    foundCorners={foundCorners}
                    blocks={calibrationBlocks}
                    onChangeBlocks={setCalibrationBlocks}
                    onResetBlocks={() => syncBlocksForOptions(buildCurrentLearnOptions(), false)}
                    isVi={isVi}
                  />

                  <div className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>Mẹo căn nhanh:</strong> Kéo khung vào vùng ô tô trên ảnh, kéo 4 góc trắng để co giãn cho vừa hàng/cột, sau đó bấm <strong>&ldquo;Tự bắt vòng tròn&rdquo;</strong> để máy tự khóa tâm từng ô.
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2">
              <div className="grid grid-cols-2 sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (canonicalImageUrl) {
                      copyTemplateToClipboard({
                        id: 'export',
                        name: learnTmplName,
                        gradeLevel: learnTmplGrade,
                        hasPart1: hasP1,
                        p1Count: hasP1 ? learnP1Count : 0,
                        p1ScoreEach: learnP1Score,
                        hasPart2: hasP2,
                        p2Count: hasP2 ? learnP2Count : 0,
                        p2Mode: learnP2Mode,
                        p2ScoreEach: learnP2Score,
                        hasPart3: hasP3,
                        p3Count: hasP3 ? learnP3Count : 0,
                        p3ScoreEach: learnP3Score,
                        hasPart4: hasP4,
                        p4Count: hasP4 ? learnP4Count : 0,
                        p4ScoreEach: learnP4Score,
                        p4Mode: learnP4Mode,
                        description: '',
                        isPreset: false,
                        templateImageDataUrl: canonicalImageUrl
                      });
                    }
                  }}
                  className="min-h-[42px] sm:min-h-[36px] px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl border border-indigo-200 transition flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>Sao Chép (Ctrl+V)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (canonicalImageUrl) {
                      downloadTemplateImage({
                        id: 'export',
                        name: learnTmplName,
                        gradeLevel: learnTmplGrade,
                        hasPart1: hasP1,
                        p1Count: hasP1 ? learnP1Count : 0,
                        p1ScoreEach: learnP1Score,
                        hasPart2: hasP2,
                        p2Count: hasP2 ? learnP2Count : 0,
                        p2Mode: learnP2Mode,
                        p2ScoreEach: learnP2Score,
                        hasPart3: hasP3,
                        p3Count: hasP3 ? learnP3Count : 0,
                        p3ScoreEach: learnP3Score,
                        hasPart4: hasP4,
                        p4Count: hasP4 ? learnP4Count : 0,
                        p4ScoreEach: learnP4Score,
                        p4Mode: learnP4Mode,
                        description: '',
                        isPreset: false,
                        templateImageDataUrl: canonicalImageUrl
                      });
                    }
                  }}
                  className="min-h-[42px] sm:min-h-[36px] px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold rounded-xl border border-emerald-200 transition flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Tải Ảnh PNG</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsLearnModalOpen(false)}
                  className="min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={handleSaveLearnedTemplate}
                  className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-xs font-bold rounded-xl shadow-md transition flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{editingTemplateId ? 'Lưu Tọa Độ Đã Chỉnh' : 'Lưu Mẫu & Tọa Độ Chấm'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SUPER ADMIN EDIT TEMPLATE NAME & INFO */}
      {editingMetaTemplate && isSuperAdmin && onSaveTemplateOverride && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[92dvh] overflow-hidden flex flex-col border border-slate-200">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-amber-50/70 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <PencilLine className="w-4 h-4 text-amber-700 shrink-0" />
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                    Sửa Tên &amp; Thông Tin Mẫu Phiếu
                  </h3>
                </div>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Quyền Super Admin • Đồng bộ toàn bộ giáo viên trên Cloud
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMetaTemplate(null)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 text-xs overflow-y-auto">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                <div>
                  <strong>Mã mẫu (ID):</strong>{' '}
                  <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200 font-mono">
                    {editingMetaTemplate.id}
                  </code>
                </div>
                <div className="mt-1">
                  <strong>Thứ tự câu:</strong> {formatTemplateRangeSummary(editingMetaTemplate)}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tên mẫu phiếu <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  maxLength={TEMPLATE_OVERRIDE_LIMITS.nameMax}
                  value={metaName}
                  onChange={e => setMetaName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                  placeholder="Ví dụ: Phiếu chuẩn HK1 (12 TN, 2 ĐS, 1 GN, 1 ĐK)"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nhãn / Badge</label>
                  <input
                    type="text"
                    maxLength={TEMPLATE_OVERRIDE_LIMITS.badgeMax}
                    value={metaBadge}
                    onChange={e => setMetaBadge(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    placeholder="Ví dụ: Chuẩn Trường"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Khối lớp / Phạm vi</label>
                  <input
                    type="text"
                    maxLength={TEMPLATE_OVERRIDE_LIMITS.gradeLevelMax}
                    value={metaGrade}
                    onChange={e => setMetaGrade(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    placeholder="Ví dụ: Khối 6, 7, 8, 9"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Mô tả chi tiết</label>
                <textarea
                  rows={3}
                  maxLength={TEMPLATE_OVERRIDE_LIMITS.descriptionMax}
                  value={metaDescription}
                  onChange={e => setMetaDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  placeholder="Ghi chú hướng dẫn sử dụng mẫu phiếu..."
                />
                <div className="text-[10px] text-slate-400 text-right mt-0.5 tabular-nums">
                  {metaDescription.length}/{TEMPLATE_OVERRIDE_LIMITS.descriptionMax}
                </div>
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                {editingMetaTemplate.isPreset &&
                  templateOverrides[editingMetaTemplate.id] &&
                  onResetTemplateOverride && (
                    <button
                      type="button"
                      disabled={isSavingMeta}
                      onClick={async () => {
                        setIsSavingMeta(true);
                        try {
                          await onResetTemplateOverride(editingMetaTemplate.id);
                          setEditingMetaTemplate(null);
                          appToast('Đã khôi phục tên và thông tin gốc của mẫu phiếu.', 'info');
                        } catch (err: any) {
                          appAlert(err?.message || 'Không thể khôi phục mẫu phiếu.', 'error');
                        } finally {
                          setIsSavingMeta(false);
                        }
                      }}
                      className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Khôi phục gốc</span>
                    </button>
                  )}
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  disabled={isSavingMeta}
                  onClick={() => setEditingMetaTemplate(null)}
                  className="min-h-[38px] px-3.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isSavingMeta || !metaName.trim()}
                  onClick={async () => {
                    setIsSavingMeta(true);
                    try {
                      await onSaveTemplateOverride({
                        id: editingMetaTemplate.id,
                        name: metaName.trim(),
                        gradeLevel: metaGrade.trim(),
                        badge: metaBadge.trim(),
                        description: metaDescription.trim()
                      });
                      setEditingMetaTemplate(null);
                      appToast('Đã lưu & đồng bộ tên/thông tin mẫu phiếu cho toàn hệ thống!', 'success');
                    } catch (err: any) {
                      appAlert(err?.message || 'Không thể lưu thay đổi mẫu phiếu.', 'error');
                    } finally {
                      setIsSavingMeta(false);
                    }
                  }}
                  className="min-h-[38px] px-4 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm inline-flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingMeta ? 'Đang lưu...' : 'Lưu & Đồng Bộ'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
