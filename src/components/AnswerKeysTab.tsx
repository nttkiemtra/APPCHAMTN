import React, { useEffect, useState } from 'react';
import {
  Plus,
  Sparkles,
  Check,
  AlertCircle,
  RotateCcw,
  Calendar,
  Copy,
  Pencil,
  Trash2,
  FileSpreadsheet,
  Lock,
  Upload,
  Camera,
  Download,
  FileText,
  Loader2
} from 'lucide-react';
import { AnswerKeyData, ExamSession, ExamTemplate, Language, SessionScoringConfig } from '../types';
import { parseAnswerKeyFromImage, parseAnswerKeyFromRawText } from '../services/gemini';
import {
  downloadSampleAnswerKeyExcel,
  parseAnswerKeySpreadsheet
} from '../services/answerKeyImport';
import {
  createDefaultFirstOptionKey,
  createInitialSessionAnswerKeys,
  extractTemplateScoringConfig,
  mergeTemplateWithScoring,
  mergeClassLists,
  parseClassListInput
} from '../services/omr';
import { appAlert, appConfirm, appToast } from '../services/dialogService';
import { SessionScoringBar } from './SessionScoringBar';
import {
  getP2DisplayQuestionNumber,
  getP4DisplayInfo,
  getTemplateQuestionPlan
} from '../services/questionNumbering';

interface AnswerKeysTabProps {
  language: Language;
  sessions: ExamSession[];
  activeSessionId: string;
  onSelectSession: (sessionId: string) => void;
  onChangeSessionTemplate?: (sessionId: string, templateId: string) => void;
  onUpdateSessionMeta?: (
    sessionId: string,
    updates: Partial<Pick<ExamSession, 'name' | 'academicYear' | 'semester' | 'subject' | 'templateId'>>
  ) => void;
  onUpdateSessionScoring?: (
    sessionId: string,
    templateId: string,
    scoring: SessionScoringConfig
  ) => void;
  onOpenNewSessionModal?: () => void;
  templates: ExamTemplate[];
  fallbackAnswerKeys: Record<string, AnswerKeyData>;
  activeTemplate: ExamTemplate;
  onUpdateSessionAnswerKeys: (
    sessionId: string,
    keys: Record<string, AnswerKeyData>,
    markConfigured?: boolean,
    preferredDefaultCode?: string
  ) => void;
  onOpenScannerTab?: () => void;
}

export const AnswerKeysTab: React.FC<AnswerKeysTabProps> = ({
  language,
  sessions,
  activeSessionId,
  onSelectSession,
  onChangeSessionTemplate,
  onUpdateSessionMeta,
  onUpdateSessionScoring,
  onOpenNewSessionModal,
  templates,
  fallbackAnswerKeys,
  activeTemplate,
  onUpdateSessionAnswerKeys,
  onOpenScannerTab
}) => {
  const isVi = language === 'vi';
  const selectedSession = sessions.find(s => s.id === activeSessionId) || sessions[0];
  const baseSessionTemplate =
    templates.find(t => t.id === selectedSession?.templateId) || activeTemplate;
  const sessionAnswerKeys =
    selectedSession?.answerKeysByTemplate?.[baseSessionTemplate.id] ||
    selectedSession?.answerKeys ||
    fallbackAnswerKeys;
  const currentScoring = extractTemplateScoringConfig(
    baseSessionTemplate,
    selectedSession?.scoringByTemplate?.[baseSessionTemplate.id],
    Object.values(sessionAnswerKeys)[0]
  );
  const sessionTemplate = mergeTemplateWithScoring(baseSessionTemplate, currentScoring);
  const isConfigured =
    selectedSession?.answerKeyConfiguredByTemplate?.[sessionTemplate.id] !== undefined
      ? selectedSession.answerKeyConfiguredByTemplate[sessionTemplate.id] !== false
      : selectedSession?.answerKeyConfigured !== false;

  const examCodes = Object.keys(sessionAnswerKeys).sort((a, b) => a.localeCompare(b, 'vi'));
  const [selectedCode, setSelectedCode] = useState(
    selectedSession?.defaultCode && examCodes.includes(selectedSession.defaultCode)
      ? selectedSession.defaultCode
      : examCodes[0] || '101'
  );
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [hideArchived, setHideArchived] = useState<boolean>(true);
  const [isEditingSession, setIsEditingSession] = useState<boolean>(false);
  const [editSessName, setEditSessName] = useState<string>('');
  const [editSessYear, setEditSessYear] = useState<string>('');
  const [editSessSemester, setEditSessSemester] = useState<string>('HK1');
  const [editSessSubject, setEditSessSubject] = useState<string>('');
  const [editSessTemplateId, setEditSessTemplateId] = useState<string>('');
  const [newCodeInput, setNewCodeInput] = useState('');
  const [isRenamingCode, setIsRenamingCode] = useState(false);
  const [renameCodeDraft, setRenameCodeDraft] = useState('');
  const [copySourceSessionId, setCopySourceSessionId] = useState('');
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<'excel' | 'image' | 'text'>('excel');
  const [aiRawText, setAiRawText] = useState('');
  const [isAiParsing, setIsAiParsing] = useState(false);
  const [isExcelParsing, setIsExcelParsing] = useState(false);
  const [keyImageDataUrl, setKeyImageDataUrl] = useState<string>('');
  const [keyImageName, setKeyImageName] = useState<string>('');
  const [useDetectedCode, setUseDetectedCode] = useState<boolean>(true);
  const [isImageParsing, setIsImageParsing] = useState(false);
  const excelInputRef = React.useRef<HTMLInputElement>(null);
  const keyImageInputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    const keysForTemplate =
      selectedSession?.answerKeysByTemplate?.[sessionTemplate.id] ||
      selectedSession?.answerKeys ||
      fallbackAnswerKeys;
    const codes = Object.keys(keysForTemplate).sort((a, b) => a.localeCompare(b, 'vi'));
    const preferred = selectedSession?.defaultCode;
    if (preferred && codes.includes(preferred)) {
      setSelectedCode(preferred);
    } else if (codes.length > 0 && !codes.includes(selectedCode)) {
      setSelectedCode(codes[0]);
    }
    setIsRenamingCode(false);
    setRenameCodeDraft('');
    setIsEditingSession(false);
  }, [selectedSession?.id, selectedSession?.templateId]);

  useEffect(() => {
    if (examCodes.length > 0 && !examCodes.includes(selectedCode)) {
      setSelectedCode(examCodes[0]);
    }
  }, [examCodes.join(',')]);

  const defaultBlankKey = createDefaultFirstOptionKey(sessionTemplate);
  const currentKey = sessionAnswerKeys[selectedCode] || defaultBlankKey;

  const cloneKeys = (): Record<string, AnswerKeyData> =>
    JSON.parse(JSON.stringify(sessionAnswerKeys));

  const commitKeys = (
    updated: Record<string, AnswerKeyData>,
    markConfigured: boolean = true,
    preferredDefaultCode?: string
  ) => {
    if (!selectedSession) return;
    onUpdateSessionAnswerKeys(selectedSession.id, updated, markConfigured, preferredDefaultCode);
  };

  const handleAddNewCode = () => {
    const code = newCodeInput.trim();
    if (!code) return;
    if (sessionAnswerKeys[code]) {
      setSelectedCode(code);
      setNewCodeInput('');
      appToast(isVi ? `Mã đề ${code} đã tồn tại — đã chuyển sang mã này.` : `Code ${code} exists.`, 'info');
      return;
    }

    const updated = {
      ...cloneKeys(),
      [code]: createDefaultFirstOptionKey(sessionTemplate, currentScoring)
    };
    commitKeys(updated, isConfigured);
    setSelectedCode(code);
    setNewCodeInput('');
    appToast(
      isVi ? `Đã thêm Mã đề ${code} cho đợt "${selectedSession?.name}".` : `Added code ${code}.`,
      'success'
    );
  };

  const handleConfirmRenameCode = () => {
    if (!selectedSession) return;
    const nextCode = renameCodeDraft.trim();
    if (!nextCode) {
      appAlert(isVi ? 'Vui lòng nhập tên / số mã đề mới.' : 'Please enter new exam code.', 'warning');
      return;
    }
    if (nextCode === selectedCode) {
      setIsRenamingCode(false);
      return;
    }
    if (sessionAnswerKeys[nextCode]) {
      appAlert(
        isVi
          ? `Mã đề "${nextCode}" đã tồn tại trong đợt này. Vui lòng chọn tên mã khác.`
          : `Exam code "${nextCode}" already exists.`,
        'warning'
      );
      return;
    }

    const updated = cloneKeys();
    const movedKey = updated[selectedCode] || createDefaultFirstOptionKey(sessionTemplate);
    delete updated[selectedCode];
    updated[nextCode] = movedKey;

    const nextDefault =
      selectedSession.defaultCode === selectedCode ? nextCode : selectedSession.defaultCode;
    commitKeys(updated, isConfigured, nextDefault);
    setSelectedCode(nextCode);
    setIsRenamingCode(false);
    setRenameCodeDraft('');
    appToast(
      isVi ? `Đã đổi mã đề thành "${nextCode}".` : `Renamed exam code to "${nextCode}".`,
      'success'
    );
  };

  const handleDeleteExamCode = async (codeToDelete: string) => {
    if (!selectedSession) return;
    if (examCodes.length <= 1) {
      appAlert(
        isVi
          ? 'Mỗi đợt chấm cần giữ lại ít nhất 1 mã đề. Bạn có thể sửa tên mã đề này thay vì xóa.'
          : 'At least 1 exam code must remain.',
        'warning'
      );
      return;
    }

    const ok = await appConfirm({
      title: isVi ? `Xóa Mã đề ${codeToDelete}?` : `Delete code ${codeToDelete}?`,
      message: isVi
        ? `Xóa toàn bộ đáp án của Mã đề ${codeToDelete} khỏi đợt "${selectedSession.name}" (${sessionTemplate.name})?`
        : `Delete code ${codeToDelete} from this session?`,
      confirmLabel: isVi ? 'Xóa mã đề' : 'Delete',
      tone: 'danger'
    });
    if (!ok) return;

    const updated = cloneKeys();
    delete updated[codeToDelete];
    const remaining = Object.keys(updated).sort((a, b) => a.localeCompare(b, 'vi'));
    const nextCode = remaining[0] || '101';
    const nextDefault =
      selectedSession.defaultCode === codeToDelete ? nextCode : selectedSession.defaultCode;
    commitKeys(updated, isConfigured, nextDefault);
    if (selectedCode === codeToDelete) {
      setSelectedCode(nextCode);
    }
    setIsRenamingCode(false);
    appToast(isVi ? `Đã xóa Mã đề ${codeToDelete}.` : `Deleted code ${codeToDelete}.`, 'info');
  };

  const handleToggleP1 = (q: number, opt: string) => {
    const updated = cloneKeys();
    if (!updated[selectedCode]) {
      updated[selectedCode] = createDefaultFirstOptionKey(sessionTemplate);
    }
    updated[selectedCode].p1 = {
      ...updated[selectedCode].p1,
      [q]: opt
    };
    commitKeys(updated, true);
  };

  const handleToggleP2 = (q: number, sub: string, val: string) => {
    const updated = cloneKeys();
    if (!updated[selectedCode]) {
      updated[selectedCode] = createDefaultFirstOptionKey(sessionTemplate);
    }
    if (!updated[selectedCode].p2[q]) {
      updated[selectedCode].p2[q] = { a: 'Đ', b: 'Đ', c: 'Đ', d: 'Đ' };
    }
    updated[selectedCode].p2[q] = {
      ...updated[selectedCode].p2[q],
      [sub]: val
    };
    commitKeys(updated, true);
  };

  const handleToggleP3 = (item: number, opt: string) => {
    const updated = cloneKeys();
    if (!updated[selectedCode]) {
      updated[selectedCode] = createDefaultFirstOptionKey(sessionTemplate);
    }
    if (!updated[selectedCode].p3) {
      updated[selectedCode].p3 = {};
    }
    updated[selectedCode].p3[item] = opt;
    commitKeys(updated, true);
  };

  const handleUpdateP4 = (q: number, text: string) => {
    const updated = cloneKeys();
    if (!updated[selectedCode]) {
      updated[selectedCode] = createDefaultFirstOptionKey(sessionTemplate);
    }
    if (!updated[selectedCode].p4) {
      updated[selectedCode].p4 = {};
    }
    updated[selectedCode].p4[q] = text;
    commitKeys(updated, true);
  };

  const handleRunAiKeyParser = async () => {
    if (!aiRawText.trim()) return;
    setIsAiParsing(true);
    try {
      const p4ModeArg =
        sessionTemplate.p4Mode === 'bubbles' ||
        Boolean(sessionTemplate.learnedConfig?.p4BubbleCoords?.length)
          ? 'bubbles'
          : 'text';
      const parsed = await parseAnswerKeyFromRawText(
        aiRawText,
        sessionTemplate.p1Count,
        sessionTemplate.p2Count,
        sessionTemplate.p3Count || 0,
        sessionTemplate.p4Count || 0,
        p4ModeArg
      );
      const updated = cloneKeys();
      if (!updated[selectedCode]) {
        updated[selectedCode] = createDefaultFirstOptionKey(sessionTemplate);
      }
      if (parsed.p1 && Object.keys(parsed.p1).length > 0) {
        updated[selectedCode].p1 = { ...updated[selectedCode].p1, ...parsed.p1 };
      }
      if (parsed.p2 && Object.keys(parsed.p2).length > 0) {
        updated[selectedCode].p2 = { ...updated[selectedCode].p2, ...parsed.p2 };
      }
      if (parsed.p3 && Object.keys(parsed.p3).length > 0) {
        updated[selectedCode].p3 = { ...(updated[selectedCode].p3 || {}), ...parsed.p3 };
      }
      if (parsed.p4 && Object.keys(parsed.p4).length > 0) {
        updated[selectedCode].p4 = { ...(updated[selectedCode].p4 || {}), ...parsed.p4 };
      }
      commitKeys(updated, true);
      setIsAiModalOpen(false);
      setAiRawText('');
      appToast(
        isVi
          ? `Đã nạp thành công đáp án cho Mã đề ${selectedCode} (Đợt "${selectedSession?.name}") từ Gemini AI!`
          : 'Parsed keys successfully with Gemini AI!',
        'success'
      );
    } catch (err: any) {
      appAlert(
        err?.message || (isVi ? 'Không thể trích xuất đáp án bằng Gemini AI.' : 'Failed to parse answer key with Gemini AI.'),
        'error'
      );
    } finally {
      setIsAiParsing(false);
    }
  };

  const compressAnswerKeyImage = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
      reader.onload = () => {
        const rawUrl = String(reader.result || '');
        const img = new Image();
        img.onerror = () => resolve(rawUrl);
        img.onload = () => {
          const maxDim = 1800;
          let { width, height } = img;
          if (width <= maxDim && height <= maxDim && rawUrl.length < 2_500_000) {
            resolve(rawUrl);
            return;
          }
          const scale = Math.min(1, maxDim / Math.max(width, height));
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawUrl);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });

  const handleExcelAnswerKeyUpload = async (file: File | null) => {
    if (!file) return;
    setIsExcelParsing(true);
    try {
      const parsed = await parseAnswerKeySpreadsheet(file, sessionTemplate);
      const updated = cloneKeys();
      const importedCodes = Object.keys(parsed.keys).sort((a, b) => a.localeCompare(b, 'vi'));
      for (const code of importedCodes) {
        const src = parsed.keys[code];
        const base = updated[code] || createDefaultFirstOptionKey(sessionTemplate, currentScoring);
        updated[code] = {
          p1: { ...base.p1, ...src.p1 },
          p2: { ...base.p2, ...src.p2 },
          ...(src.p3 || base.p3 ? { p3: { ...(base.p3 || {}), ...(src.p3 || {}) } } : {}),
          ...(src.p4 || base.p4 ? { p4: { ...(base.p4 || {}), ...(src.p4 || {}) } } : {}),
        };
      }
      commitKeys(updated, true, importedCodes[0]);
      if (importedCodes.length > 0) setSelectedCode(importedCodes[0]);
      setIsAiModalOpen(false);
      appToast(
        isVi
          ? `Đã nhập ${parsed.codeCount} mã đề (${importedCodes.join(', ')}) với ${parsed.entryCount} đáp án từ Excel!`
          : `Imported ${parsed.codeCount} exam codes (${parsed.entryCount} entries)!`,
        'success'
      );
    } catch (err: any) {
      appAlert(
        err?.message || (isVi ? 'Không đọc được tệp đáp án Excel/CSV.' : 'Failed to parse Excel/CSV answer key.'),
        'error'
      );
    } finally {
      setIsExcelParsing(false);
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const handlePickKeyImage = async (file: File | null) => {
    if (!file) return;
    try {
      const compressed = await compressAnswerKeyImage(file);
      setKeyImageDataUrl(compressed);
      setKeyImageName(file.name);
    } catch (err: any) {
      appAlert(err?.message || 'Không tải được ảnh đáp án.', 'error');
    } finally {
      if (keyImageInputRef.current) keyImageInputRef.current.value = '';
    }
  };

  const handleRunImageKeyParser = async () => {
    if (!keyImageDataUrl) return;
    setIsImageParsing(true);
    try {
      const p4ModeArg =
        sessionTemplate.p4Mode === 'bubbles' ||
        Boolean(sessionTemplate.learnedConfig?.p4BubbleCoords?.length)
          ? 'bubbles'
          : 'text';
      const { keys: parsed, detectedExamCode } = await parseAnswerKeyFromImage(
        keyImageDataUrl,
        sessionTemplate.p1Count,
        sessionTemplate.p2Count,
        sessionTemplate.p3Count || 0,
        sessionTemplate.p4Count || 0,
        p4ModeArg
      );
      const targetCode =
        useDetectedCode && detectedExamCode ? detectedExamCode : selectedCode;
      const updated = cloneKeys();
      if (!updated[targetCode]) {
        updated[targetCode] = createDefaultFirstOptionKey(sessionTemplate, currentScoring);
      }
      if (parsed.p1 && Object.keys(parsed.p1).length > 0) {
        updated[targetCode].p1 = { ...updated[targetCode].p1, ...parsed.p1 };
      }
      if (parsed.p2 && Object.keys(parsed.p2).length > 0) {
        updated[targetCode].p2 = { ...updated[targetCode].p2, ...parsed.p2 };
      }
      if (parsed.p3 && Object.keys(parsed.p3).length > 0) {
        updated[targetCode].p3 = { ...(updated[targetCode].p3 || {}), ...parsed.p3 };
      }
      if (parsed.p4 && Object.keys(parsed.p4).length > 0) {
        updated[targetCode].p4 = { ...(updated[targetCode].p4 || {}), ...parsed.p4 };
      }
      commitKeys(updated, true, targetCode);
      setSelectedCode(targetCode);
      setIsAiModalOpen(false);
      setKeyImageDataUrl('');
      setKeyImageName('');
      appToast(
        isVi
          ? `Đã đọc ảnh đáp án và nạp vào Mã đề ${targetCode}! Hãy rà nhanh lại các câu trước khi chấm.`
          : `Parsed answer key photo into code ${targetCode}!`,
        'success'
      );
    } catch (err: any) {
      appAlert(
        err?.message || (isVi ? 'Không đọc được đáp án từ ảnh chụp.' : 'Failed to parse answer key image.'),
        'error'
      );
    } finally {
      setIsImageParsing(false);
    }
  };

  const handleResetSessionToDefaults = async () => {
    if (!selectedSession) return;
    const confirmed = await appConfirm({
      title: isVi ? 'Đặt lại đáp án về A / Đ?' : 'Reset answer keys?',
      message: isVi
        ? `Đặt lại đáp án của đợt "${selectedSession.name}" (Mẫu: ${sessionTemplate.name}) về mặc định 3 mã đề (101, 102, 103 — tất cả ở A và Đ)?`
        : 'Reset all answer keys for this session to default (3 codes at A / Đ)?',
      confirmLabel: isVi ? 'Đặt lại 3 mã A/Đ' : 'Reset',
      tone: 'warning'
    });
    if (!confirmed) return;
    const resetMap = createInitialSessionAnswerKeys(sessionTemplate, '101', currentScoring);
    commitKeys(resetMap, false, '101');
    setSelectedCode('101');
    appToast(
      isVi ? `Đã đặt lại đáp án đợt "${selectedSession.name}" về 3 mã đề A / Đ.` : 'Keys reset to A/Đ.',
      'info'
    );
  };

  const handleCopyFromSession = async (sourceId: string) => {
    if (!sourceId || !selectedSession) return;
    const src = sessions.find(s => s.id === sourceId);
    if (!src) return;

    if (src.templateId !== sessionTemplate.id) {
      const srcTmpl = templates.find(t => t.id === src.templateId);
      const structureDiffers =
        !srcTmpl ||
        srcTmpl.p1Count !== sessionTemplate.p1Count ||
        srcTmpl.p2Count !== sessionTemplate.p2Count ||
        (srcTmpl.p3Count || 0) !== (sessionTemplate.p3Count || 0) ||
        (srcTmpl.p4Count || 0) !== (sessionTemplate.p4Count || 0);
      if (structureDiffers) {
        const proceed = await appConfirm({
          title: isVi ? 'Khác cấu trúc mẫu phiếu!' : 'Template Structure Differs!',
          message: isVi
            ? `Đợt "${src.name}" dùng mẫu "${srcTmpl?.name || src.templateId}" có số câu khác với mẫu "${sessionTemplate.name}" đang chọn. Bạn vẫn muốn chép phần đáp án tương ứng sang không?`
            : `Source session uses a different template structure. Proceed copying matching items?`,
          confirmLabel: isVi ? 'Vẫn chép' : 'Copy Anyway',
          cancelLabel: isVi ? 'Hủy' : 'Cancel',
          tone: 'warning'
        });
        if (!proceed) {
          setCopySourceSessionId('');
          return;
        }
      }
    }

    const srcKeys =
      src.answerKeysByTemplate?.[sessionTemplate.id] ||
      src.answerKeysByTemplate?.[src.templateId] ||
      src.answerKeys ||
      fallbackAnswerKeys;
    const codes = Object.keys(srcKeys).sort((a, b) => a.localeCompare(b, 'vi'));
    commitKeys(JSON.parse(JSON.stringify(srcKeys)), true, codes[0] || '101');
    setCopySourceSessionId('');
    if (codes.length > 0) setSelectedCode(codes[0]);
    appToast(
      isVi
        ? `Đã chép bộ đáp án từ đợt "${src.name}" sang đợt "${selectedSession.name}"!`
        : `Copied answer keys from "${src.name}".`,
      'success'
    );
  };

  const p1Count = sessionTemplate.p1Count || 12;
  const p2Count = sessionTemplate.p2Count || 0;
  const p3Count = sessionTemplate.p3Count || 0;
  const p4Count = sessionTemplate.p4Count || 0;
  const otherSessions = sessions.filter(s => s.id !== selectedSession?.id);
  const availableYears = Array.from(
    new Set(sessions.map(s => (s.academicYear || '2026 - 2027').trim()).filter(Boolean))
  ).sort((a, b) => b.localeCompare(a, 'vi'));
  const filteredSessions = sessions.filter(s => {
    if (s.id === selectedSession?.id) return true;
    if (hideArchived && s.isArchived) return false;
    const yr = (s.academicYear || '2026 - 2027').trim();
    if (yearFilter !== 'ALL' && yr !== yearFilter) return false;
    return true;
  });

  const isP4BubblesGlobal =
    sessionTemplate.p4Mode === 'bubbles' ||
    Boolean(sessionTemplate.learnedConfig?.p4BubbleCoords?.length);
  const countEditedQuestionsForKey = (keyObj?: AnswerKeyData): number => {
    if (!keyObj) return 0;
    let count = 0;
    for (let q = 1; q <= p1Count; q++) {
      if ((keyObj.p1?.[q] || 'A') !== 'A') count++;
    }
    for (let q = 1; q <= p2Count; q++) {
      const subObj = keyObj.p2?.[q];
      if (subObj && ['a', 'b', 'c', 'd'].some(sub => (subObj[sub] || 'Đ') !== 'Đ')) {
        count++;
      }
    }
    for (let item = 1; item <= p3Count; item++) {
      if ((keyObj.p3?.[item] || 'A') !== 'A') count++;
    }
    for (let q = 1; q <= p4Count; q++) {
      const val = (keyObj.p4?.[q] || '').trim();
      if (isP4BubblesGlobal ? val !== '' && val.toUpperCase() !== 'A' : val !== '') {
        count++;
      }
    }
    return count;
  };
  const editedQuestionCount = countEditedQuestionsForKey(currentKey);
  const totalQuestionUnits = p1Count + p2Count + p3Count + p4Count;

  const sessionClasses = selectedSession
    ? mergeClassLists(
        selectedSession.classes,
        parseClassListInput(selectedSession.className || '')
      )
    : [];

  if (!selectedSession) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 sm:p-12 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center">
          <Calendar className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-base font-bold text-slate-800">
            {isVi ? 'Chưa có đợt chấm nào' : 'No Grading Sessions Yet'}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {isVi
              ? 'Tất cả đợt chấm đã được xóa trống. Hãy tạo một đợt chấm mới trước khi chọn mẫu phiếu và thiết lập đáp án.'
              : 'All grading sessions have been cleared. Create a new session first to configure answer keys.'}
          </p>
        </div>
        {onOpenNewSessionModal && (
          <button
            type="button"
            onClick={onOpenNewSessionModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>{isVi ? 'Tạo Đợt Chấm Mới' : 'Create New Session'}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-5">
      {/* HEADER & ACTION TOOLS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-base font-bold text-slate-800">
            {isVi ? 'Ma Trận Đáp Án Theo Đợt Chấm & Mẫu Phiếu' : 'Per-Session & Template Answer Key Matrix'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isVi
              ? 'Mỗi đợt chấm đi kèm mẫu phiếu đã chọn và bộ đáp án riêng theo từng Mã đề (mặc định 3 mã: 101, 102, 103 — cho phép thêm, sửa, xóa mã đề).'
              : 'Each session binds its own template and answer keys per exam code (3 default codes, editable and deletable).'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:flex-wrap w-full sm:w-auto">
          <button
            type="button"
            onClick={() => void downloadSampleAnswerKeyExcel(sessionTemplate, examCodes, sessionAnswerKeys)}
            className="min-h-[42px] sm:min-h-[36px] px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl sm:rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5"
            title={`Tải file Excel đáp án mẫu có màu & kẻ khung đúng cấu trúc "${sessionTemplate.name}"`}
          >
            <Download className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="sm:hidden">{isVi ? 'Excel mẫu' : 'Sample'}</span>
            <span className="hidden sm:inline">{isVi ? 'Tải Excel mẫu' : 'Sample Excel'}</span>
          </button>

          <button
            onClick={() => {
              setImportMode('excel');
              setIsAiModalOpen(true);
            }}
            className="min-h-[42px] sm:min-h-[36px] px-3 py-1.5 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-xl sm:rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm"
          >
            <Upload className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="sm:hidden">{isVi ? 'Nhập nhanh' : 'Import'}</span>
            <span className="hidden sm:inline">{isVi ? 'Nhập Excel / Ảnh / AI' : 'Excel / Photo / AI'}</span>
          </button>

          <button
            type="button"
            onClick={handleResetSessionToDefaults}
            className="col-span-2 sm:col-span-1 min-h-[42px] sm:min-h-[36px] px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl sm:rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5"
            title="Đặt lại toàn bộ đáp án của đợt & mẫu này về 3 mã mặc định A / Đ"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">{isVi ? 'Đặt lại A/Đ' : 'Reset'}</span>
            <span className="hidden sm:inline">{isVi ? 'Đặt về 3 mã A/Đ' : 'Reset 3 Codes A/Đ'}</span>
          </button>
        </div>
      </div>

      {/* Configuration Status & Ready to Grade Banner */}
      <div className={`p-3.5 sm:p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isConfigured
          ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950'
          : 'bg-amber-50/90 border-amber-300 text-amber-950'
      }`}>
        <div className="flex items-start sm:items-center gap-2.5">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 font-bold text-sm ${
            isConfigured ? 'bg-emerald-200 text-emerald-800' : 'bg-amber-200 text-amber-800'
          }`}>
            {isConfigured ? '✓' : '⚠️'}
          </div>
          <div>
            <div className="font-bold text-xs sm:text-sm flex flex-wrap items-center gap-1.5">
              <span>{isConfigured ? 'Đáp án đã cài đặt hoàn tất' : 'Chưa xác nhận cài đặt đáp án chuẩn'}</span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                isConfigured ? 'bg-emerald-200 text-emerald-900' : 'bg-amber-200 text-amber-900'
              }`}>
                {isConfigured ? 'Đã mở khóa nhập lớp' : 'Đang khóa nhập lớp'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {isConfigured
                ? 'Mọi thay đổi đáp án hoặc thang điểm đều được tự động lưu ngay lập tức cho đợt này.'
                : 'Quy tắc chấm bắt buộc: Phải cài đặt đáp án đầy đủ trước khi hệ thống cho phép nhập lớp để chấm bài.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto sm:self-center">
          <button
            type="button"
            onClick={() => {
              commitKeys(sessionAnswerKeys, true);
              appToast(
                isVi
                  ? 'Đã xác nhận cài đặt xong đáp án! Đã mở khóa tính năng nhập lớp để chấm bài.'
                  : 'Answer keys confirmed! Class input unlocked.',
                'success'
              );
              onOpenScannerTab?.();
            }}
            className={`w-full sm:w-auto min-h-[42px] sm:min-h-[36px] px-4 py-2 text-xs font-bold rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 text-center ${
              isConfigured
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
            }`}
          >
            <span>{isConfigured ? 'Chuyển Sang Nhập Lớp & Chấm Bài ➔' : '✓ Hoàn Tất Cài Đặt — Chuyển Sang Nhập Lớp ➔'}</span>
          </button>
        </div>
      </div>

      {/* SESSION + TEMPLATE + EXAM CODE MANAGEMENT BAR */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 sm:p-4 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          {/* Session selector */}
          <div className="lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
              <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                <span>{isVi ? '1. Đợt chấm đang thiết lập:' : '1. Grading Session:'}</span>
              </label>
              <div className="flex items-center gap-1.5">
                {availableYears.length > 1 && (
                  <select
                    value={yearFilter}
                    onChange={e => setYearFilter(e.target.value)}
                    className="text-[10px] font-bold px-1.5 py-0.5 rounded-md border border-slate-300 bg-white text-slate-700"
                    title="Lọc theo năm học"
                  >
                    <option value="ALL">Mọi năm học</option>
                    {availableYears.map(yr => (
                      <option key={yr} value={yr}>
                        NH {yr}
                      </option>
                    ))}
                  </select>
                )}
                {sessions.some(s => s.isArchived) && (
                  <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={hideArchived}
                      onChange={e => setHideArchived(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Ẩn lưu trữ</span>
                  </label>
                )}
              </div>
            </div>
            <select
              value={selectedSession.id}
              onChange={e => onSelectSession(e.target.value)}
              className="w-full min-h-[42px] sm:min-h-[38px] text-xs font-bold px-3 py-2 rounded-xl border border-indigo-300 bg-white text-indigo-950 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs truncate"
            >
              {filteredSessions.map(s => {
                const tmplConfigured =
                  s.answerKeyConfiguredByTemplate?.[s.templateId] !== undefined
                    ? s.answerKeyConfiguredByTemplate[s.templateId] !== false
                    : s.answerKeyConfigured !== false;
                return (
                  <option key={s.id} value={s.id}>
                    {s.name} [{s.academicYear || '2026 - 2027'}] — {!tmplConfigured ? 'Chưa cài Đ/A' : 'Đã cài Đ/A'}{s.isArchived ? ' (Lưu trữ)' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Template locked to this session (changeable only via "Sửa đợt chấm") */}
          <div className="lg:col-span-4">
            <div className="flex items-center justify-between gap-1.5 mb-1">
              <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>{isVi ? '2. Mẫu phiếu của đợt này:' : '2. Session Template:'}</span>
              </label>
              {(onUpdateSessionMeta || onChangeSessionTemplate) && (
                <button
                  type="button"
                  onClick={() => {
                    if (!isEditingSession) {
                      setEditSessName(selectedSession.name);
                      setEditSessYear(selectedSession.academicYear || '2026 - 2027');
                      setEditSessSemester(selectedSession.semester || 'HK1');
                      setEditSessSubject(selectedSession.subject || '');
                      setEditSessTemplateId(selectedSession.templateId);
                    }
                    setIsEditingSession(prev => !prev);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
                    isEditingSession
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                  }`}
                  title="Sửa thông tin đợt chấm hoặc đổi mẫu phiếu của đợt này"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>{isVi ? 'Sửa đợt chấm' : 'Edit Session'}</span>
                </button>
              )}
            </div>
            <div
              className="w-full text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 bg-slate-100/90 text-slate-700 shadow-2xs flex items-center gap-1.5 select-none"
              title="Mẫu phiếu được cố định theo đợt chấm. Bấm 'Sửa đợt chấm' nếu cần thay đổi."
            >
              <Lock className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
              <span className="truncate">
                {sessionTemplate.name} ({sessionTemplate.p1Count} TN{sessionTemplate.p2Count ? ` + ${sessionTemplate.p2Count} ĐS` : ''}{sessionTemplate.p3Count ? ` + ${sessionTemplate.p3Count} GN` : ''}{sessionTemplate.p4Count ? ` + ${sessionTemplate.p4Count} ĐK` : ''})
              </span>
            </div>
          </div>

          {/* Copy from another session */}
          {otherSessions.length > 0 && (
            <div className="lg:col-span-3">
              <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1 mb-1">
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>Chép từ đợt khác:</span>
              </label>
              <select
                value={copySourceSessionId}
                onChange={e => {
                  const val = e.target.value;
                  setCopySourceSessionId(val);
                  if (val) handleCopyFromSession(val);
                }}
                className="w-full min-h-[42px] sm:min-h-[38px] text-xs font-semibold px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700"
              >
                <option value="">-- Chọn đợt để chép --</option>
                {otherSessions.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Inline Edit Session Panel ("Sửa đợt chấm") */}
        {isEditingSession && (
          <div className="p-3 rounded-xl bg-indigo-50/80 border border-indigo-200 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-indigo-950 flex items-center gap-1.5">
                <Pencil className="w-3.5 h-3.5 text-indigo-600" />
                <span>{isVi ? 'Sửa đợt chấm & mẫu phiếu' : 'Edit Session & Template'}</span>
              </span>
              <span className="text-[10px] text-indigo-700 font-semibold">
                Chỉ thay đổi mẫu phiếu khi sửa đợt chấm
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-3">
                <label className="text-[11px] font-bold text-indigo-950 block mb-1">Tên đợt chấm</label>
                <input
                  type="text"
                  value={editSessName}
                  onChange={e => setEditSessName(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-slate-900 font-bold text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-indigo-950 block mb-1">Năm học</label>
                <input
                  type="text"
                  value={editSessYear}
                  onChange={e => setEditSessYear(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-slate-900 font-bold text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-indigo-950 block mb-1">Học kỳ</label>
                <select
                  value={editSessSemester}
                  onChange={e => setEditSessSemester(e.target.value)}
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
                  value={editSessSubject}
                  onChange={e => setEditSessSubject(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-slate-900 font-bold text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="text-[11px] font-bold text-emerald-900 block mb-1">Mẫu phiếu OMR của đợt</label>
                <select
                  value={editSessTemplateId || selectedSession.templateId}
                  onChange={e => setEditSessTemplateId(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-emerald-400 bg-white text-emerald-950 font-bold text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {templates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.p1Count} TN{t.p2Count ? ` + ${t.p2Count} ĐS` : ''}{t.p3Count ? ` + ${t.p3Count} GN` : ''}{t.p4Count ? ` + ${t.p4Count} ĐK` : ''})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setIsEditingSession(false)}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg font-semibold text-xs"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextTmplId = editSessTemplateId || selectedSession.templateId;
                  const changedTmpl = nextTmplId !== selectedSession.templateId;
                  if (onUpdateSessionMeta) {
                    onUpdateSessionMeta(selectedSession.id, {
                      name: editSessName,
                      academicYear: editSessYear,
                      semester: editSessSemester,
                      subject: editSessSubject,
                      ...(changedTmpl ? { templateId: nextTmplId } : {})
                    });
                    if (!changedTmpl) {
                      appToast(isVi ? 'Đã cập nhật thông tin đợt chấm.' : 'Updated session.', 'success');
                    }
                  } else if (changedTmpl && onChangeSessionTemplate) {
                    onChangeSessionTemplate(selectedSession.id, nextTmplId);
                  }
                  setIsEditingSession(false);
                }}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs inline-flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Lưu thay đổi</span>
              </button>
            </div>
          </div>
        )}

        {/* Session's classes summary */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 pt-1 border-t border-slate-200/70">
          <span className="font-semibold text-slate-700">Lớp thuộc đợt này:</span>
          {sessionClasses.length === 0 ? (
            <span className="italic text-slate-400">Chưa nhập lớp (sẽ nhập khi bắt đầu chấm bài)</span>
          ) : (
            sessionClasses.map(cls => (
              <span
                key={cls}
                className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold"
              >
                {cls}
              </span>
            ))
          )}
        </div>

        {/* Session-level template scoring config (applies uniformly to ALL exam codes) */}
        {onUpdateSessionScoring && (
          <SessionScoringBar
            language={language}
            sessionName={selectedSession.name}
            template={sessionTemplate}
            scoring={currentScoring}
            examCodesCount={examCodes.length}
            onChangeScoring={nextScoring =>
              onUpdateSessionScoring(selectedSession.id, sessionTemplate.id, nextScoring)
            }
          />
        )}

        {/* Exam Codes Pills + Add / Rename / Delete Controls */}
        <div className="pt-2 border-t border-slate-200/80 space-y-2.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 sm:gap-1.5">
              <span className="text-[11px] font-bold text-slate-700 mr-1 w-full sm:w-auto">
                3. Mã đề của đợt ({examCodes.length} mã):
              </span>
              {examCodes.map(code => {
                const isActive = code === selectedCode;
                const codeEdited = countEditedQuestionsForKey(sessionAnswerKeys[code]);
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setSelectedCode(code);
                      setIsRenamingCode(false);
                    }}
                    title={
                      codeEdited > 0
                        ? `Mã ${code}: đã tự động lưu (${codeEdited}/${totalQuestionUnits} câu khác A/Đ)`
                        : `Mã ${code}: đang ở mặc định A / Đ`
                    }
                    className={`min-h-[40px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 rounded-xl sm:rounded-lg text-xs font-extrabold border transition inline-flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white hover:bg-indigo-50 text-slate-700 border-slate-300'
                    }`}
                  >
                    <span>Mã {code}</span>
                    {codeEdited > 0 && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-bold tabular-nums ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        ✓ {codeEdited}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Edit / Delete Selected Code + Add New Code */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-1.5">
              {isRenamingCode ? (
                <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-xl border border-indigo-300 shadow-xs w-full sm:w-auto">
                  <input
                    type="text"
                    value={renameCodeDraft}
                    onChange={e => setRenameCodeDraft(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmRenameCode();
                      } else if (e.key === 'Escape') {
                        setIsRenamingCode(false);
                      }
                    }}
                    placeholder="Mã mới..."
                    maxLength={6}
                    autoFocus
                    className="flex-1 sm:flex-none sm:w-20 min-h-[40px] sm:min-h-[30px] text-xs font-bold px-2 py-1 rounded-lg border border-slate-300 text-center focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmRenameCode}
                    className="min-h-[40px] sm:min-h-[30px] px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-[11px] font-bold rounded-lg"
                  >
                    Lưu
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRenamingCode(false)}
                    className="min-h-[40px] sm:min-h-[30px] px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-[11px] font-semibold rounded-lg"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-1.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setRenameCodeDraft(selectedCode);
                      setIsRenamingCode(true);
                    }}
                    className="min-h-[40px] sm:min-h-[32px] px-2.5 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl sm:rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    title={`Đổi số/tên mã đề ${selectedCode}`}
                  >
                    <Pencil className="w-3 h-3 shrink-0" />
                    <span className="sm:hidden">Sửa mã</span>
                    <span className="hidden sm:inline">Sửa mã {selectedCode}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteExamCode(selectedCode)}
                    disabled={examCodes.length <= 1}
                    className="min-h-[40px] sm:min-h-[32px] px-2.5 py-1.5 bg-white hover:bg-rose-50 disabled:opacity-40 text-rose-700 border border-rose-200 rounded-xl sm:rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    title={
                      examCodes.length <= 1
                        ? 'Cần giữ lại ít nhất 1 mã đề'
                        : `Xóa mã đề ${selectedCode}`
                    }
                  >
                    <Trash2 className="w-3 h-3 shrink-0" />
                    <span className="sm:hidden">Xóa mã</span>
                    <span className="hidden sm:inline">Xóa mã {selectedCode}</span>
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 sm:gap-1 pl-0 sm:pl-1.5 border-l-0 sm:border-l border-slate-300 w-full sm:w-auto">
                <input
                  type="text"
                  value={newCodeInput}
                  onChange={e => setNewCodeInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddNewCode();
                    }
                  }}
                  placeholder="Thêm mã..."
                  className="flex-1 sm:flex-none sm:w-20 min-h-[40px] sm:min-h-[32px] bg-white border border-slate-300 text-slate-800 text-xs font-bold px-2 py-1.5 rounded-xl sm:rounded-lg text-center focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  maxLength={6}
                />
                <button
                  type="button"
                  onClick={handleAddNewCode}
                  className="min-h-[40px] sm:min-h-[32px] px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl sm:rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {!isConfigured ? (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-start gap-2 text-amber-950">
              <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">
                  Đợt &ldquo;{selectedSession.name}&rdquo; (Mẫu: {sessionTemplate.name}) CHƯA cài đặt đáp án chuẩn!
                </div>
                <div className="text-[11px] text-amber-800 mt-0.5">
                  Mã <strong>{selectedCode}</strong> hiện có <strong>{editedQuestionCount}/{totalQuestionUnits}</strong> câu đã đổi khỏi mặc định A / Đ. Hãy chọn đáp án đúng bên dưới (hệ thống tự lưu riêng theo đợt &amp; mẫu phiếu này).
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => commitKeys(cloneKeys(), true)}
              className="w-full sm:w-auto min-h-[40px] sm:min-h-[34px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl sm:rounded-lg text-xs whitespace-nowrap shadow-xs flex items-center justify-center gap-1 self-start sm:self-center"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Xác nhận đã cài xong</span>
            </button>
          </div>
        ) : (
          <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 font-semibold">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>
                Đã lưu đáp án riêng cho Đợt &ldquo;{selectedSession.name}&rdquo; • Mẫu &ldquo;{sessionTemplate.name}&rdquo; • Mã đang xem: <strong>{selectedCode}</strong>.
              </span>
            </div>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-emerald-800 tabular-nums">
              Đã chỉnh {editedQuestionCount}/{totalQuestionUnits} câu khác A/Đ
            </span>
          </div>
        )}
      </div>

      {/* PART I: MULTIPLE CHOICE */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-indigo-100 text-indigo-700 text-xs flex items-center justify-center font-bold">
              I
            </span>
            <span>Phần I: Trắc nghiệm 4 lựa chọn ({p1Count} câu)</span>
          </h3>
          <span className="text-xs text-slate-500 font-medium">
            Điểm mỗi câu: <strong>{currentScoring.p1ScoreEach}đ</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
          {Array.from({ length: p1Count }, (_, i) => i + 1).map(q => {
            const chosenOpt = currentKey.p1[q] || 'A';
            return (
              <div
                key={q}
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm"
              >
                <span className="font-bold text-slate-800 min-w-[50px]">Câu {q}:</span>
                <div className="flex items-center gap-2 sm:gap-1.5">
                  {['A', 'B', 'C', 'D'].map(opt => (
                    <button
                      key={opt}
                      onClick={() => handleToggleP1(q, opt)}
                      className={`w-10 h-10 sm:w-8 sm:h-8 rounded-lg border text-sm sm:text-xs font-bold transition flex items-center justify-center ${
                        chosenOpt === opt
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm ring-1 ring-indigo-400'
                          : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* PART II: TRUE / FALSE */}
      {p2Count > 0 && (
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-800 text-xs flex items-center justify-center font-bold">
                II
              </span>
              <span>Phần II: Đúng / Sai (a, b, c, d) - {p2Count} câu</span>
            </h3>
            <span className="text-xs text-slate-500 font-medium">
              Cách tính: <strong>{currentScoring.p2Mode === 'ladder' ? 'Bậc thang BGD (0.1 - 1.0đ)' : `Mỗi ý ${currentScoring.p2ScoreEach}đ`}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: p2Count }, (_, i) => i + 1).map(q => {
              const displayQ = getP2DisplayQuestionNumber(q, sessionTemplate);
              const qData = currentKey.p2[q] || { a: 'Đ', b: 'Đ', c: 'Đ', d: 'Đ' };
              return (
                <div key={q} className="p-3 bg-emerald-50/35 border border-emerald-200 rounded-xl space-y-2 text-xs">
                  <div className="font-bold text-slate-800 border-b border-emerald-200 pb-1 flex justify-between items-center">
                    <span>Câu {displayQ}</span>
                    <span className="text-[11px] text-emerald-700 font-semibold">Đúng / Sai</span>
                  </div>
                  {['a', 'b', 'c', 'd'].map(sub => (
                    <div key={sub} className="flex items-center justify-between py-0.5">
                      <span className="font-semibold text-slate-700">Ý {sub}):</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleToggleP2(q, sub, 'Đ')}
                          className={`min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[32px] px-2.5 rounded-lg border text-sm sm:text-xs font-bold transition ${
                            qData[sub] === 'Đ'
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          Đ
                        </button>
                        <button
                          onClick={() => handleToggleP2(q, sub, 'S')}
                          className={`min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[32px] px-2.5 rounded-lg border text-sm sm:text-xs font-bold transition ${
                            qData[sub] === 'S'
                              ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          S
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PART III: MATCHING (GHÉP NỐI) */}
      {p3Count > 0 && (() => {
        const plan = getTemplateQuestionPlan(sessionTemplate);
        const p3Grouped = plan.p3Grouped;
        const p3QuestionGroups = plan.p3QuestionCount;
        const p3StartQuestion = plan.p3Start;

        return (
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-amber-100 text-amber-800 text-xs flex items-center justify-center font-bold">
                  III
                </span>
                <span>
                  {p3Grouped
                    ? `Phần III: Ghép nối (${p3QuestionGroups} câu: ${
                        plan.p3Start === plan.p3End ? `Câu ${plan.p3Start}` : `Câu ${plan.p3Start}–${plan.p3End}`
                      } • ${p3Count} ý)`
                    : `Phần III: Ghép nối (Câu ${plan.p3Start}${plan.p3End > plan.p3Start ? `–${plan.p3End}` : ''})`}
                </span>
              </h3>
              <span className="text-xs text-slate-500 font-medium">
                Điểm mỗi cặp: <strong>{currentScoring.p3ScoreEach}đ</strong>
              </span>
            </div>

            {p3Grouped ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: p3QuestionGroups }, (_, gIdx) => {
                  const qNum = p3StartQuestion + gIdx;
                  return (
                    <div
                      key={qNum}
                      className="p-3 bg-amber-50/50 border border-amber-200 rounded-xl space-y-2 text-xs"
                    >
                      <div className="font-bold text-slate-800 border-b border-amber-200 pb-1 flex justify-between items-center">
                        <span>Câu {qNum}</span>
                        <span className="text-[11px] text-amber-800 font-semibold">Ghép nối</span>
                      </div>
                      {[1, 2, 3, 4].map(subIdx => {
                        const item = gIdx * 4 + subIdx;
                        const currentChoice = currentKey.p3?.[item] || 'A';
                        return (
                          <div key={item} className="flex flex-wrap items-center justify-between gap-2 py-0.5">
                            <span className="font-semibold text-slate-700 min-w-[46px]">Ý {qNum}.{subIdx}:</span>
                            <div className="flex items-center gap-2 sm:gap-1.5">
                              {['A', 'B', 'C', 'D'].map(opt => (
                                <button
                                  key={opt}
                                  onClick={() => handleToggleP3(item, opt)}
                                  className={`w-10 h-10 sm:w-8 sm:h-8 rounded-lg border text-sm sm:text-xs font-bold transition flex items-center justify-center ${
                                    currentChoice === opt
                                      ? 'bg-amber-600 text-white border-amber-600 shadow-sm ring-1 ring-amber-400'
                                      : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                                  }`}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {Array.from({ length: p3Count }, (_, i) => i + 1).map(item => {
                  const qNum = p3StartQuestion + (item - 1);
                  const currentChoice = currentKey.p3?.[item] || 'A';
                  return (
                    <div
                      key={item}
                      className="p-2.5 bg-amber-50/50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs"
                    >
                      <span className="font-bold text-slate-800 min-w-[54px]">Câu {qNum}:</span>
                      <div className="flex items-center gap-2 sm:gap-1.5">
                        {['A', 'B', 'C', 'D'].map(opt => (
                          <button
                            key={opt}
                            onClick={() => handleToggleP3(item, opt)}
                            className={`w-10 h-10 sm:w-8 sm:h-8 rounded-lg border text-sm sm:text-xs font-bold transition flex items-center justify-center ${
                              currentChoice === opt
                                ? 'bg-amber-600 text-white border-amber-600 shadow-sm ring-1 ring-amber-400'
                                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* PART IV: FILL-IN / SHORT ANSWER (ĐIỀN KHUYẾT) */}
      {p4Count > 0 && (() => {
        const plan = getTemplateQuestionPlan(sessionTemplate);
        const isP4Bubbles = plan.isP4Bubbles;
        const p4RangeText =
          plan.p4Start === plan.p4End ? `Câu ${plan.p4Start}` : `Câu ${plan.p4Start}–${plan.p4End}`;

        return (
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-violet-100 text-violet-800 text-xs flex items-center justify-center font-bold">
                  IV
                </span>
                <span>
                  {isP4Bubbles
                    ? `Phần IV: Điền khuyết — Tô đáp án A, B, C, D (${p4RangeText} • ${p4Count} ý)`
                    : `Phần IV: Điền khuyết / Trả lời ngắn (${p4RangeText})`}
                </span>
              </h3>
              <span className="text-xs text-slate-500 font-medium">
                Điểm mỗi {isP4Bubbles ? 'ý' : 'câu'}: <strong>{currentScoring.p4ScoreEach}đ</strong>
              </span>
            </div>

            {plan.p4Grouped ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: plan.p4QuestionCount }, (_, gIdx) => {
                  const qNum = plan.p4Start + gIdx;
                  return (
                    <div
                      key={qNum}
                      className="p-3 bg-violet-50/50 border border-violet-200 rounded-xl space-y-2 text-xs"
                    >
                      <div className="font-bold text-slate-800 border-b border-violet-200 pb-1 flex justify-between items-center">
                        <span>Câu {qNum}</span>
                        <span className="text-[11px] text-violet-800 font-semibold">Điền khuyết (A–D)</span>
                      </div>
                      {[1, 2, 3, 4].map(subIdx => {
                        const item = gIdx * 4 + subIdx;
                        const rawVal = (currentKey.p4?.[item] || 'A').trim().toUpperCase();
                        const currentChoice = ['A', 'B', 'C', 'D'].includes(rawVal) ? rawVal : 'A';
                        return (
                          <div key={item} className="flex flex-wrap items-center justify-between gap-2 py-0.5">
                            <span className="font-semibold text-slate-700 min-w-[46px]">Ý {qNum}.{subIdx}:</span>
                            <div className="flex items-center gap-2 sm:gap-1.5">
                              {['A', 'B', 'C', 'D'].map(opt => (
                                <button
                                  key={opt}
                                  onClick={() => handleUpdateP4(item, opt)}
                                  className={`w-10 h-10 sm:w-8 sm:h-8 rounded-lg border text-sm sm:text-xs font-bold transition flex items-center justify-center ${
                                    currentChoice === opt
                                      ? 'bg-violet-600 text-white border-violet-600 shadow-sm ring-1 ring-violet-400'
                                      : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                                  }`}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ) : isP4Bubbles ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {Array.from({ length: p4Count }, (_, i) => i + 1).map(item => {
                  const info = getP4DisplayInfo(item, sessionTemplate);
                  const rawVal = (currentKey.p4?.[item] || 'A').trim().toUpperCase();
                  const currentChoice = ['A', 'B', 'C', 'D'].includes(rawVal) ? rawVal : 'A';
                  return (
                    <div
                      key={item}
                      className="p-2.5 bg-violet-50/50 border border-violet-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs"
                    >
                      <span className="font-bold text-slate-800 min-w-[54px]">{info.uiLabel}:</span>
                      <div className="flex items-center gap-2 sm:gap-1.5">
                        {['A', 'B', 'C', 'D'].map(opt => (
                          <button
                            key={opt}
                            onClick={() => handleUpdateP4(item, opt)}
                            className={`w-10 h-10 sm:w-8 sm:h-8 rounded-lg border text-sm sm:text-xs font-bold transition flex items-center justify-center ${
                              currentChoice === opt
                                ? 'bg-violet-600 text-white border-violet-600 shadow-sm ring-1 ring-violet-400'
                                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {Array.from({ length: p4Count }, (_, i) => i + 1).map(q => {
                  const info = getP4DisplayInfo(q, sessionTemplate);
                  const currentText = currentKey.p4?.[q] || '';
                  return (
                    <div
                      key={q}
                      className="p-3 bg-violet-50/40 border border-violet-200 rounded-xl space-y-1.5 text-xs shadow-xs"
                    >
                      <div className="flex items-center justify-between font-bold text-slate-700">
                        <span>{info.uiLabel}</span>
                        <span className="text-[10px] text-slate-500">Từ khóa đáp án</span>
                      </div>
                      <input
                        type="text"
                        value={currentText}
                        onChange={e => handleUpdateP4(q, e.target.value)}
                        placeholder="Ví dụ: RAM, CPU, 8, Hà Nội..."
                        className="w-full min-h-[40px] sm:min-h-[36px] bg-white border border-slate-300 text-slate-800 font-bold px-2.5 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500 text-xs"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* MULTI-MODE ANSWER KEY IMPORT MODAL (Excel / Photo / AI Text) */}
      {isAiModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[92dvh] overflow-hidden flex flex-col">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2 min-w-0">
                <Upload className="w-5 h-5 text-indigo-600 shrink-0" />
                <h3 className="text-sm sm:text-base font-bold text-slate-800 truncate">
                  Nhập Đáp Án Nhanh
                </h3>
              </div>
              <button
                onClick={() => setIsAiModalOpen(false)}
                className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Mode tabs */}
            <div className="px-4 sm:px-5 pt-3 bg-white">
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setImportMode('excel')}
                  className={`min-h-[38px] rounded-lg px-2 py-1.5 flex items-center justify-center gap-1.5 transition ${
                    importMode === 'excel'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                  <span>Excel / CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('image')}
                  className={`min-h-[38px] rounded-lg px-2 py-1.5 flex items-center justify-center gap-1.5 transition ${
                    importMode === 'image'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5 shrink-0" />
                  <span>Ảnh chụp</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('text')}
                  className={`min-h-[38px] rounded-lg px-2 py-1.5 flex items-center justify-center gap-1.5 transition ${
                    importMode === 'text'
                      ? 'bg-white text-violet-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Văn bản</span>
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-3 text-xs overflow-y-auto flex-1">
              {importMode === 'excel' && (
                <div className="space-y-3">
                  <p className="text-slate-600 leading-relaxed">
                    Nhập <strong>cùng lúc nhiều mã đề</strong> từ file Excel (<code className="bg-slate-100 px-1 rounded">.xlsx/.xls/.csv</code>), xử lý trực tiếp trên máy không cần mạng.
                  </p>
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-950 space-y-1.5 text-[11px]">
                    <div className="font-bold">Hỗ trợ 2 kiểu bảng phổ biến:</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-emerald-900">
                      <li>Bảng ngang nhiều mã: cột <strong>Phần | Câu | 101 | 102 | 103</strong></li>
                      <li>Bảng dọc: cột <strong>Mã đề | Phần | Câu | Đáp án</strong></li>
                    </ul>
                  </div>

                  <input
                    ref={excelInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={e => void handleExcelAnswerKeyUpload(e.target.files?.[0] || null)}
                  />

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      disabled={isExcelParsing}
                      onClick={() => excelInputRef.current?.click()}
                      className="flex-1 min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-2"
                    >
                      {isExcelParsing ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>{isExcelParsing ? 'Đang đọc file...' : 'Chọn file Excel / CSV đáp án'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void downloadSampleAnswerKeyExcel(sessionTemplate, examCodes, sessionAnswerKeys)}
                      className="min-h-[44px] px-3.5 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-4 h-4 text-emerald-600" />
                      <span>Tải file mẫu</span>
                    </button>
                  </div>
                </div>
              )}

              {importMode === 'image' && (
                <div className="space-y-3">
                  <p className="text-slate-600 leading-relaxed">
                    Chụp hoặc tải ảnh bảng đáp án in/viết tay (tờ đáp án đề thi). AI sẽ tự đọc từng câu và nạp vào mã đề.
                  </p>
                  <input
                    ref={keyImageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => void handlePickKeyImage(e.target.files?.[0] || null)}
                  />

                  {keyImageDataUrl ? (
                    <div className="space-y-2.5">
                      <div className="rounded-xl border border-slate-200 bg-slate-900/5 overflow-hidden relative">
                        <img
                          src={keyImageDataUrl}
                          alt="Xem trước ảnh đáp án"
                          className="w-full max-h-60 object-contain mx-auto"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-600 truncate max-w-[60%] font-medium">
                          {keyImageName || 'Ảnh đã chọn'}
                        </span>
                        <button
                          type="button"
                          onClick={() => keyImageInputRef.current?.click()}
                          className="text-indigo-600 hover:underline font-bold"
                        >
                          Chọn ảnh khác
                        </button>
                      </div>
                      <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useDetectedCode}
                          onChange={e => setUseDetectedCode(e.target.checked)}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>
                          Tự chuyển/tạo mã đề theo số in trên ảnh (nếu không có sẽ nạp vào Mã <strong>{selectedCode}</strong>)
                        </span>
                      </label>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => keyImageInputRef.current?.click()}
                      className="w-full min-h-[120px] border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-indigo-50/40 hover:bg-indigo-50 rounded-2xl p-4 flex flex-col items-center justify-center gap-2 text-indigo-700 transition"
                    >
                      <Camera className="w-8 h-8" />
                      <span className="font-bold text-xs">Chụp ảnh / Chọn ảnh bảng đáp án</span>
                      <span className="text-[11px] text-slate-500">Hỗ trợ JPG, PNG, WEBP — chụp thẳng góc đủ sáng</span>
                    </button>
                  )}
                </div>
              )}

              {importMode === 'text' && (
                <div className="space-y-3">
                  <p className="text-slate-600">
                    Dán bảng đáp án thô (ví dụ từ file Word, tin nhắn Zalo) để nạp vào <strong>Mã đề {selectedCode}</strong>.
                  </p>
                  <textarea
                    value={aiRawText}
                    onChange={e => setAiRawText(e.target.value)}
                    placeholder="Ví dụ:
Phần I: 1B, 2C, 3A, 4D, 5B...
Phần II:
Câu 1: a-Đ, b-S, c-Đ, d-Đ
Phần III (nếu có): 1A, 2C, 3B, 4D
Phần IV (nếu có): 1: RAM, 2: CPU"
                    rows={7}
                    className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-mono p-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              )}
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              <button
                onClick={() => setIsAiModalOpen(false)}
                className="min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-medium rounded-xl"
              >
                Đóng
              </button>
              {importMode === 'image' && (
                <button
                  onClick={() => void handleRunImageKeyParser()}
                  disabled={isImageParsing || !keyImageDataUrl}
                  className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                >
                  {isImageParsing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{isImageParsing ? 'Đang đọc ảnh...' : 'Đọc đáp án từ ảnh'}</span>
                </button>
              )}
              {importMode === 'text' && (
                <button
                  onClick={() => void handleRunAiKeyParser()}
                  disabled={isAiParsing || !aiRawText.trim()}
                  className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                >
                  {isAiParsing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{isAiParsing ? 'Đang trích xuất...' : 'Trích Xuất Đáp Án'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
