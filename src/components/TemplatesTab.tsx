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
  AlertCircle
} from 'lucide-react';
import {
  ExamSession,
  ExamTemplate,
  Language,
  LearnedTemplateLayout,
  CameraSensitivityConfig,
  SessionScoringConfig
} from '../types';
import {
  generateBlankSheetCanvas,
  loadBlankSheetCanvasAsync,
  learnTemplateLayoutFromImage,
  DEFAULT_CAMERA_SENSITIVITY,
  getSavedCameraSensitivity,
  saveCameraSensitivity,
  extractTemplateScoringConfig,
  mergeTemplateWithScoring
} from '../services/omr';
import { appAlert, appToast } from '../services/dialogService';
import { SessionScoringBar } from './SessionScoringBar';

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
  onUpdateTemplate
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

  // Learn / Upload Template Form State
  const fileUploadInputRef = useRef<HTMLInputElement>(null);
  const [uploadedImageSrc, setUploadedImageSrc] = useState<string | null>(null);
  const [learnTmplName, setLearnTmplName] = useState('Mẫu Phiếu Chuẩn 1000x500');
  const [learnTmplGrade, setLearnTmplGrade] = useState('Khối 6, 7, 8, 9');

  // Part toggles & counts
  const [hasP1, setHasP1] = useState(true);
  const [learnP1Count, setLearnP1Count] = useState(12);
  const [learnP1Score, setLearnP1Score] = useState(0.25);

  const [hasP2, setHasP2] = useState(true);
  const [learnP2Count, setLearnP2Count] = useState(4);
  const [learnP2Score, setLearnP2Score] = useState(0.25);
  const [learnP2Mode, setLearnP2Mode] = useState<'equal' | 'ladder'>('equal');

  const [hasP3, setHasP3] = useState(true);
  const [learnP3Count, setLearnP3Count] = useState(4);
  const [learnP3Score, setLearnP3Score] = useState(0.25);

  const [hasP4, setHasP4] = useState(true);
  const [learnP4Count, setLearnP4Count] = useState(4);
  const [learnP4Score, setLearnP4Score] = useState(0.25);

  const [applyImmediately, setApplyImmediately] = useState(true);
  const [calibratedPreviewUrl, setCalibratedPreviewUrl] = useState<string | null>(null);
  const [learnedData, setLearnedData] = useState<{
    canonicalCanvas: HTMLCanvasElement;
    canonicalDataUrl: string;
    previewDataUrl: string;
    learnedConfig: LearnedTemplateLayout;
  } | null>(null);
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

  const handleOpenLearnModal = () => {
    setIsLearnModalOpen(true);
    if (!uploadedImageSrc) {
      const dummyTmpl: ExamTemplate = {
        id: 'sample',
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
        description: '',
        isPreset: false
      };
      const canvas = generateBlankSheetCanvas(dummyTmpl);
      const url = canvas.toDataURL('image/png');
      setUploadedImageSrc(url);
      runCalibration(canvas);
    }
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = ev => {
      const dataUrl = ev.target?.result as string;
      setUploadedImageSrc(dataUrl);
      const img = new Image();
      img.onload = () => {
        runCalibration(img);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const runCalibration = (imgOrCanvas?: HTMLImageElement | HTMLCanvasElement) => {
    setIsAnalyzing(true);
    setTimeout(() => {
      try {
        let source: HTMLImageElement | HTMLCanvasElement;
        if (imgOrCanvas) {
          source = imgOrCanvas;
        } else if (uploadedImageSrc) {
          const img = new Image();
          img.src = uploadedImageSrc;
          source = img;
        } else {
          const dummyTmpl: ExamTemplate = {
            id: 'sample',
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
            description: '',
            isPreset: false
          };
          source = generateBlankSheetCanvas(dummyTmpl);
        }

        const res = learnTemplateLayoutFromImage(source, {
          hasPart1: hasP1,
          p1Count: hasP1 ? learnP1Count : 0,
          p1ScoreEach: learnP1Score,
          hasPart2: hasP2,
          p2Count: hasP2 ? learnP2Count : 0,
          p2ScoreEach: learnP2Score,
          p2Mode: learnP2Mode,
          hasPart3: hasP3,
          p3Count: hasP3 ? learnP3Count : 0,
          p3ScoreEach: learnP3Score,
          hasPart4: hasP4,
          p4Count: hasP4 ? learnP4Count : 0,
          p4ScoreEach: learnP4Score
        });

        setLearnedData(res);
        setCalibratedPreviewUrl(res.previewDataUrl);
      } catch (err) {
        console.warn('Learning error:', err);
      } finally {
        setIsAnalyzing(false);
      }
    }, 50);
  };

  const handleSaveLearnedTemplate = () => {
    if (!learnTmplName.trim()) {
      appAlert(isVi ? 'Vui lòng nhập tên cho mẫu phiếu.' : 'Please enter template name.', 'warning');
      return;
    }
    if (!learnedData) {
      runCalibration();
      appAlert(isVi ? 'Đang phân tích mẫu học, vui lòng bấm Lưu lại lần nữa.' : 'Analyzing template, please click Save again.', 'info');
      return;
    }

    const templateId = 'tmpl_custom_' + Date.now();
    const created: ExamTemplate = {
      id: templateId,
      name: learnTmplName.trim(),
      gradeLevel: learnTmplGrade.trim(),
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
      description: `Mẫu học chuẩn 1000x500 gồm: ${hasP1 ? `${learnP1Count} câu TN` : ''} ${hasP2 ? `• ${learnP2Count} câu Đ/S` : ''} ${hasP3 ? `• ${learnP3Count} câu ghép nối` : ''} ${hasP4 ? `• ${learnP4Count} câu điền khuyết` : ''}`.trim(),
      badge: 'Mẫu Tự Học 1000x500',
      isPreset: false,
      templateImageDataUrl: learnedData.canonicalDataUrl,
      isLearnedCustomTemplate: true,
      learnedConfig: learnedData.learnedConfig
    };

    onCreateTemplate(created);
    setIsLearnModalOpen(false);
    appToast(
      isVi
        ? `Đã lưu mẫu "${created.name}" vào thư viện và học xong toàn bộ tọa độ chấm!`
        : 'Template learned and saved successfully!',
      'success'
    );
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleOpenLearnModal}
            className="px-3.5 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm transition flex items-center gap-1.5"
          >
            <Camera className="w-4 h-4 text-amber-300" />
            <span>{isVi ? 'Tải Lên Mẫu 1000x500 & Nhận Diện Học' : 'Upload 1000x500 & Learn'}</span>
          </button>
          <button
            onClick={() => setIsNewModalOpen(true)}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition flex items-center gap-1.5 border border-slate-300"
          >
            <Plus className="w-4 h-4" />
            <span>{isVi ? 'Tạo Nhanh' : 'Quick New'}</span>
          </button>
        </div>
      </div>

      {/* ACTIVE TEMPLATE BANNER */}
      <div className="p-4 bg-gradient-to-r from-indigo-900 to-indigo-800 text-white rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center font-bold text-sm text-emerald-400">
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
        <div className="flex flex-wrap items-center gap-2">
          {sessions.length > 0 && activeSession && onSelectSession && (
            <select
              value={activeSession.id}
              onChange={e => onSelectSession(e.target.value)}
              className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/20 text-white border border-white/25 focus:outline-none"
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

          <div className="flex items-center gap-2 self-end sm:self-center">
            <button
              onClick={handleResetSensitivity}
              className="px-2.5 py-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl text-xs font-semibold transition flex items-center gap-1 border border-slate-200"
              title="Khôi phục về mặc định 50%"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isVi ? 'Mặc Định' : 'Reset'}</span>
            </button>
            <button
              onClick={handleSaveSensitivity}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5"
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

              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => setPreviewTemplate(tmpl)}
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg text-xs transition flex items-center gap-1"
                    title="Xem trước mẫu phiếu"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Xem Mẫu</span>
                  </button>
                  <button
                    onClick={() => copyTemplateToClipboard(tmpl)}
                    className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-lg text-xs transition flex items-center gap-1 border border-indigo-200"
                    title="Sao chép ảnh vào clipboard để dán Ctrl+V vào Word"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Sao Chép (Ctrl+V)</span>
                  </button>
                  <button
                    onClick={() => downloadTemplateImage(tmpl)}
                    className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-lg text-xs transition flex items-center gap-1 border border-emerald-200"
                    title="Tải ảnh PNG độ nét cao"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Tải Ảnh</span>
                  </button>
                </div>

                {!isCurrent && (
                  <span
                    className="px-2.5 py-1.5 bg-slate-50 text-slate-500 border border-slate-200 font-semibold rounded-lg text-[11px]"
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
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-800">
                  Ảnh Mẫu Phiếu Chấm Chuẩn OMR: {previewTemplate.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Tỷ lệ chuẩn 1000 x 500 px • 4 mốc đen góc định vị chuẩn xác 100%
                </p>
              </div>
              <button
                onClick={() => setPreviewTemplate(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg"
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

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                onClick={() => setPreviewTemplate(null)}
                className="px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl"
              >
                Đóng
              </button>
              <button
                onClick={() => copyTemplateToClipboard(previewTemplate)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center gap-1.5"
              >
                <Copy className="w-4 h-4" />
                <span>Sao Chép Ảnh (Ctrl + V)</span>
              </button>
              <button
                onClick={() => downloadTemplateImage(previewTemplate)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>Tải Ảnh Mẫu (PNG)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE NEW TEMPLATE */}
      {isNewModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm sm:text-base font-bold text-slate-800">
                Tạo Mẫu Phiếu Chấm Mới
              </h3>
              <button onClick={() => setIsNewModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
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

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                onClick={() => setIsNewModalOpen(false)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-medium rounded-xl"
              >
                Hủy
              </button>
              <button
                onClick={handleCreateNew}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition"
              >
                Lưu Mẫu Phiếu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: UPLOAD 1000x500 & LEARN TEMPLATE */}
      {isLearnModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full max-h-[96vh] overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                  <Camera className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-800">
                    {isVi ? 'Tải Lên Mẫu Phiếu 1000x500 & Nhận Diện Mẫu Học' : 'Upload 1000x500 Sheet & Learn Template'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isVi
                      ? 'Chọn các phần thi (I, II, III, IV), tải ảnh mẫu chuẩn 1000x500, app tự động học vị trí và lưu lại cho các lần chấm sau.'
                      : 'Configure sections (I, II, III, IV), upload 1000x500 template, app learns bubble coordinates for future sessions.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsLearnModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 bg-slate-50/50">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* LEFT: SETTINGS & 4 SECTIONS */}
                <div className="lg:col-span-5 space-y-3.5 text-xs">
                  {/* Upload Image Box */}
                  <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2 shadow-xs">
                    <label className="block font-bold text-slate-800">Ảnh mẫu phiếu thi:</label>
                    <div className="flex gap-2">
                      <button
                        onClick={() => fileUploadInputRef.current?.click()}
                        className="flex-1 py-2 px-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-lg border border-indigo-200 flex items-center justify-center gap-1.5 transition"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Tải ảnh từ máy</span>
                      </button>
                      <button
                        onClick={() => {
                          const dummyTmpl: ExamTemplate = {
                            id: 'sample',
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
                            description: '',
                            isPreset: false
                          };
                          const c = generateBlankSheetCanvas(dummyTmpl);
                          const url = c.toDataURL('image/png');
                          setUploadedImageSrc(url);
                          runCalibration(c);
                        }}
                        className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg border border-slate-300 transition"
                        title="Tạo khung mẫu chuẩn tỷ lệ 1000x500 theo cấu hình hiện tại"
                      >
                        Khung mẫu chuẩn
                      </button>
                    </div>
                  </div>

                  {/* General Info */}
                  <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2.5 shadow-xs">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Tên mẫu phiếu:</label>
                      <input
                        type="text"
                        value={learnTmplName}
                        onChange={e => setLearnTmplName(e.target.value)}
                        placeholder="Ví dụ: Phiếu 4 Dạng Bài KHTN 8 - Giữa HK2"
                        className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold px-2.5 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Khối lớp:</label>
                      <input
                        type="text"
                        value={learnTmplGrade}
                        onChange={e => setLearnTmplGrade(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold px-2.5 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  {/* 4 SECTIONS CONFIGURATION */}
                  <div className="space-y-2">
                    <span className="font-bold text-slate-700 block uppercase tracking-wider text-[10px]">
                      Cấu Hình 4 Phần Thi Tham Gia:
                    </span>

                    {/* Section I */}
                    <div className={`p-2.5 rounded-xl border transition ${hasP1 ? 'bg-indigo-50/60 border-indigo-300' : 'bg-white border-slate-200 opacity-60'}`}>
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={hasP1}
                            onChange={e => {
                              setHasP1(e.target.checked);
                              setTimeout(runCalibration, 50);
                            }}
                            className="w-4 h-4 text-indigo-600 rounded"
                          />
                          <span>I. Trắc nghiệm nhiều lựa chọn</span>
                        </label>
                        <span className="text-[11px] font-bold text-indigo-700">A, B, C, D</span>
                      </div>
                      {hasP1 && (
                        <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-indigo-100">
                          <div>
                            <span className="text-[11px] text-slate-600 font-medium">Số câu:</span>
                            <input
                              type="number"
                              min={1}
                              max={40}
                              value={learnP1Count}
                              onChange={e => {
                                setLearnP1Count(Number(e.target.value));
                                setTimeout(runCalibration, 50);
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold"
                            />
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-600 font-medium">Điểm/câu:</span>
                            <input
                              type="number"
                              step={0.05}
                              value={learnP1Score}
                              onChange={e => setLearnP1Score(Number(e.target.value))}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Section II */}
                    <div className={`p-2.5 rounded-xl border transition ${hasP2 ? 'bg-purple-50/60 border-purple-300' : 'bg-white border-slate-200 opacity-60'}`}>
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={hasP2}
                            onChange={e => {
                              setHasP2(e.target.checked);
                              setTimeout(runCalibration, 50);
                            }}
                            className="w-4 h-4 text-purple-600 rounded"
                          />
                          <span>II. Đúng / Sai</span>
                        </label>
                        <span className="text-[11px] font-bold text-purple-700">a, b, c, d (Đ/S)</span>
                      </div>
                      {hasP2 && (
                        <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-purple-100">
                          <div>
                            <span className="text-[11px] text-slate-600 font-medium">Số câu:</span>
                            <input
                              type="number"
                              min={1}
                              max={8}
                              value={learnP2Count}
                              onChange={e => {
                                setLearnP2Count(Number(e.target.value));
                                setTimeout(runCalibration, 50);
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold"
                            />
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-600 font-medium">Cách tính điểm:</span>
                            <select
                              value={learnP2Mode}
                              onChange={e => setLearnP2Mode(e.target.value as any)}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-[11px] font-bold"
                            >
                              <option value="equal">Đều theo ý</option>
                              <option value="ladder">Bậc thang BGD</option>
                            </select>
                          </div>
                          {learnP2Mode === 'equal' && (
                            <div className="col-span-2">
                              <span className="text-[11px] text-slate-600 font-medium">Điểm/ý (a, b, c, d):</span>
                              <input
                                type="number"
                                step={0.05}
                                min={0}
                                value={learnP2Score}
                                onChange={e => setLearnP2Score(Number(e.target.value))}
                                className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Section III */}
                    <div className={`p-2.5 rounded-xl border transition ${hasP3 ? 'bg-amber-50/60 border-amber-300' : 'bg-white border-slate-200 opacity-60'}`}>
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={hasP3}
                            onChange={e => {
                              setHasP3(e.target.checked);
                              setTimeout(runCalibration, 50);
                            }}
                            className="w-4 h-4 text-amber-600 rounded"
                          />
                          <span>III. Ghép nối</span>
                        </label>
                        <span className="text-[11px] font-bold text-amber-700">Cặp nối (A, B, C, D)</span>
                      </div>
                      {hasP3 && (
                        <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-amber-100">
                          <div>
                            <span className="text-[11px] text-slate-600 font-medium">Số câu / cặp:</span>
                            <input
                              type="number"
                              min={1}
                              max={6}
                              value={learnP3Count}
                              onChange={e => {
                                setLearnP3Count(Number(e.target.value));
                                setTimeout(runCalibration, 50);
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold"
                            />
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-600 font-medium">Điểm/cặp:</span>
                            <input
                              type="number"
                              step={0.05}
                              value={learnP3Score}
                              onChange={e => setLearnP3Score(Number(e.target.value))}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Section IV */}
                    <div className={`p-2.5 rounded-xl border transition ${hasP4 ? 'bg-emerald-50/60 border-emerald-300' : 'bg-white border-slate-200 opacity-60'}`}>
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={hasP4}
                            onChange={e => {
                              setHasP4(e.target.checked);
                              setTimeout(runCalibration, 50);
                            }}
                            className="w-4 h-4 text-emerald-600 rounded"
                          />
                          <span>IV. Điền khuyết / Trả lời ngắn</span>
                        </label>
                        <span className="text-[11px] font-bold text-emerald-700">Ô từ khóa / số</span>
                      </div>
                      {hasP4 && (
                        <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-emerald-100">
                          <div>
                            <span className="text-[11px] text-slate-600 font-medium">Số câu:</span>
                            <input
                              type="number"
                              min={1}
                              max={6}
                              value={learnP4Count}
                              onChange={e => {
                                setLearnP4Count(Number(e.target.value));
                                setTimeout(runCalibration, 50);
                              }}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold"
                            />
                          </div>
                          <div>
                            <span className="text-[11px] text-slate-600 font-medium">Điểm/câu:</span>
                            <input
                              type="number"
                              step={0.05}
                              value={learnP4Score}
                              onChange={e => setLearnP4Score(Number(e.target.value))}
                              className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-center font-bold"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 pt-1">
                    Mẫu sau khi lưu sẽ xuất hiện trong thư viện để chọn khi <strong>Tạo Đợt Chấm Mới</strong> hoặc trong mục <strong>Sửa đợt chấm</strong>.
                  </p>
                </div>

                {/* RIGHT: INTERACTIVE 1000x500 CALIBRATION PREVIEW */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <ScanLine className="w-4 h-4 text-indigo-600" />
                        <span className="font-bold text-slate-800 text-xs">
                          Khung Nhận Diện Tọa Độ 1000 x 500 px
                        </span>
                      </div>
                      <button
                        onClick={() => runCalibration()}
                        disabled={isAnalyzing}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold rounded-lg border border-slate-300 flex items-center gap-1 transition"
                      >
                        <Sparkles className="w-3 h-3 text-amber-500" />
                        <span>{isAnalyzing ? 'Đang phân tích...' : 'Cập nhật tọa độ'}</span>
                      </button>
                    </div>

                    {/* Canvas view */}
                    <div className="bg-slate-900 rounded-xl p-1.5 flex items-center justify-center border border-slate-300 shadow-inner overflow-hidden min-h-[220px]">
                      {calibratedPreviewUrl ? (
                        <img
                          src={calibratedPreviewUrl}
                          alt="Calibrated Preview"
                          className="max-w-full h-auto object-contain rounded"
                        />
                      ) : (
                        <div className="text-slate-400 text-xs text-center py-10">
                          Đang khởi tạo khung chuẩn 1000x500...
                        </div>
                      )}
                    </div>

                    {/* Color Legend */}
                    <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block flex-shrink-0" />
                        <span className="text-slate-600">4 Mốc Góc Đen (16px)</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-xs bg-blue-500 inline-block flex-shrink-0" />
                        <span className="text-slate-600">Mã Đề + SBD (6 Cột)</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-xs bg-indigo-600 inline-block flex-shrink-0" />
                        <span className="text-slate-600">Phần I (Trắc nghiệm)</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-xs bg-purple-600 inline-block flex-shrink-0" />
                        <span className="text-slate-600">Phần II (Đúng/Sai)</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-xs bg-amber-500 inline-block flex-shrink-0" />
                        <span className="text-slate-600">Phần III (Ghép nối)</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block flex-shrink-0" />
                        <span className="text-slate-600">Phần IV (Điền khuyết)</span>
                      </div>
                    </div>

                    <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-xl text-[11px] text-blue-900 space-y-1">
                      <strong>💡 Cơ chế nhận diện mẫu học thông minh:</strong>
                      <p className="text-slate-600">
                        Hệ thống tự động nắn phẳng (Perspective Warp) theo 4 góc định vị, căn chỉnh tọa độ tâm các bong bóng cho từng phần thi đã chọn và lưu vĩnh viễn vào hệ thống.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (learnedData) {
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
                        description: '',
                        isPreset: false,
                        templateImageDataUrl: learnedData.canonicalDataUrl
                      });
                    }
                  }}
                  className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl border border-indigo-200 transition flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Sao Chép (Ctrl+V) vào Word</span>
                </button>
                <button
                  onClick={() => {
                    if (learnedData) {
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
                        description: '',
                        isPreset: false,
                        templateImageDataUrl: learnedData.canonicalDataUrl
                      });
                    }
                  }}
                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold rounded-xl border border-emerald-200 transition flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải Ảnh PNG</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsLearnModalOpen(false)}
                  className="px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl"
                >
                  Đóng
                </button>
                <button
                  onClick={handleSaveLearnedTemplate}
                  className="px-4 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-xs font-bold rounded-xl shadow-md transition flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4 text-emerald-300" />
                  <span>Nhận Diện Mẫu Học & Lưu Vào Thư Viện</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
