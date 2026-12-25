import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Save,
  RotateCcw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Edit3,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Camera
} from 'lucide-react';
import {
  AnswerKeyData,
  ExamTemplate,
  GradedRecord,
  Language,
  P1ResultItem,
  P2ResultItem,
  P3ResultItem,
  P4ResultItem,
  SheetBlockOffsets
} from '../types';
import {
  ANNOTATED_CANVAS_H,
  computeAnswerSignature,
  computeSheetBlockOffsets,
  DEFAULT_ANSWER_KEYS,
  drawOmrBottomSummaryBanner,
  drawOmrScoreBadgeAtAnchor,
  formatP3ItemLabel,
  ZERO_GRID_OFFSET
} from '../services/omr';
import { appConfirm } from '../services/dialogService';
import {
  getP2DisplayQuestionNumber,
  getP4DisplayInfo
} from '../services/questionNumbering';

interface RegradeRecordModalProps {
  language: Language;
  record: GradedRecord;
  cleanSheetImgData?: string | null;
  template: ExamTemplate;
  answerKeys: Record<string, AnswerKeyData>;
  currentIndex?: number;
  totalCount?: number;
  onPrev?: () => void;
  onNext?: () => void;
  onRetakeRecord?: (record: GradedRecord) => void;
  onClose: () => void;
  onSaveRegraded: (updatedRecord: GradedRecord) => void;
}

const DEFAULT_P1_XS = [381, 404, 426, 449];
const DEFAULT_P1_YS = [198, 221, 245, 269, 292, 317, 340, 365, 388, 412, 436, 459];
const DEFAULT_P2_COLS: Record<number, [number, number]> = {
  1: [671, 694],
  2: [753, 775],
  3: [858, 881],
  4: [940, 963]
};
const DEFAULT_P2_YS = [222, 246, 270, 294];
const DEFAULT_P3_XS = [671, 694, 717, 740];

function cloneP1(items: P1ResultItem[] = []): P1ResultItem[] {
  return items.map(it => ({ ...it }));
}

function cloneP2(items: P2ResultItem[] = []): P2ResultItem[] {
  return items.map(it => ({
    ...it,
    subDetails: Object.fromEntries(
      Object.entries(it.subDetails || {}).map(([k, v]) => [k, { ...v }])
    )
  }));
}

function cloneP3(items: P3ResultItem[] = []): P3ResultItem[] {
  return items.map(it => ({ ...it }));
}

function cloneP4(items: P4ResultItem[] = []): P4ResultItem[] {
  return items.map(it => ({ ...it }));
}

function buildFallbackP1(template: ExamTemplate, keyData: AnswerKeyData): P1ResultItem[] {
  const count = template.p1Count || 0;
  return Array.from({ length: count }, (_, idx) => {
    const q = idx + 1;
    return {
      question: q,
      chosen: 'Chưa tô',
      correct: keyData.p1?.[q] || 'A',
      isCorrect: false,
      points: 0
    };
  });
}

function buildFallbackP2(template: ExamTemplate, keyData: AnswerKeyData): P2ResultItem[] {
  const count = template.p2Count || 0;
  return Array.from({ length: count }, (_, idx) => {
    const q = idx + 1;
    const subDetails: P2ResultItem['subDetails'] = {};
    ['a', 'b', 'c', 'd'].forEach(sub => {
      subDetails[sub] = {
        chosen: '-',
        correct: keyData.p2?.[q]?.[sub] || 'Đ',
        isCorrect: false
      };
    });
    return {
      question: q,
      correctCount: 0,
      qScore: 0,
      subDetails
    };
  });
}

function buildFallbackP3(template: ExamTemplate, keyData: AnswerKeyData): P3ResultItem[] {
  const count = template.p3Count || 0;
  return Array.from({ length: count }, (_, idx) => {
    const item = idx + 1;
    return {
      item,
      chosen: 'Chưa tô',
      correct: keyData.p3?.[item] || 'A',
      isCorrect: false,
      points: 0
    };
  });
}

function buildFallbackP4(template: ExamTemplate, keyData: AnswerKeyData): P4ResultItem[] {
  const count = template.p4Count || 0;
  const isP4Bubbles =
    template.p4Mode === 'bubbles' ||
    Boolean(template.learnedConfig?.p4BubbleCoords?.length);
  return Array.from({ length: count }, (_, idx) => {
    const q = idx + 1;
    return {
      question: q,
      studentText: isP4Bubbles ? 'Chưa tô' : '',
      correctText: keyData.p4?.[q] ?? (isP4Bubbles ? 'A' : ''),
      isCorrect: false,
      points: 0
    };
  });
}

export const RegradeRecordModal: React.FC<RegradeRecordModalProps> = ({
  language,
  record,
  cleanSheetImgData,
  template,
  answerKeys,
  currentIndex,
  totalCount,
  onPrev,
  onNext,
  onRetakeRecord,
  onClose,
  onSaveRegraded
}) => {
  const isVi = language === 'vi';
  const hasStoredBreakdown =
    (record.breakdownP1?.length || 0) > 0 ||
    (record.breakdownP2?.length || 0) > 0 ||
    (record.breakdownP3?.length || 0) > 0 ||
    (record.breakdownP4?.length || 0) > 0;

  const initialKey =
    answerKeys[record.examCode] ||
    answerKeys['101'] ||
    Object.values(answerKeys)[0] ||
    DEFAULT_ANSWER_KEYS['101'];

  const [studentName, setStudentName] = useState(record.studentName || 'Học sinh');
  const [studentId, setStudentId] = useState(record.studentId || '');
  const [className, setClassName] = useState(record.className || '');
  const [examCode, setExamCode] = useState(
    record.examCode || Object.keys(answerKeys)[0] || '101'
  );

  const [p1Results, setP1Results] = useState<P1ResultItem[]>(() =>
    record.breakdownP1?.length ? cloneP1(record.breakdownP1) : buildFallbackP1(template, initialKey)
  );
  const [p2Results, setP2Results] = useState<P2ResultItem[]>(() =>
    record.breakdownP2?.length ? cloneP2(record.breakdownP2) : buildFallbackP2(template, initialKey)
  );
  const [p3Results, setP3Results] = useState<P3ResultItem[]>(() =>
    record.breakdownP3?.length ? cloneP3(record.breakdownP3) : buildFallbackP3(template, initialKey)
  );
  const [p4Results, setP4Results] = useState<P4ResultItem[]>(() =>
    record.breakdownP4?.length ? cloneP4(record.breakdownP4) : buildFallbackP4(template, initialKey)
  );

  const [modifiedKeys, setModifiedKeys] = useState<Set<string>>(() => new Set());
  const [hasChanges, setHasChanges] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseImageRef = useRef<HTMLImageElement | null>(null);
  const blockOffsetsRef = useRef<SheetBlockOffsets | null>(null);
  const [imageReady, setImageReady] = useState(false);

  const hasValidCleanImage =
    Boolean(cleanSheetImgData) && cleanSheetImgData!.startsWith('data:image/');
  const activeBaseImgData = hasValidCleanImage ? cleanSheetImgData! : record.annotatedImgData;
  const hasValidBaseImage =
    Boolean(activeBaseImgData) && activeBaseImgData!.startsWith('data:image/');

  // Compute live scores matching omr.ts grading rules (keep imported CSV totals untouched until an answer is edited)
  const answersEdited = hasStoredBreakdown || modifiedKeys.size > 0;
  const scoreP1 = answersEdited ? p1Results.reduce((acc, r) => acc + r.points, 0) : record.scoreP1;
  const scoreP2 = answersEdited ? p2Results.reduce((acc, r) => acc + r.qScore, 0) : record.scoreP2;
  const scoreP3 = answersEdited ? p3Results.reduce((acc, r) => acc + r.points, 0) : (record.scoreP3 || 0);
  const scoreP4 = answersEdited ? p4Results.reduce((acc, r) => acc + r.points, 0) : (record.scoreP4 || 0);
  const totalScore = answersEdited ? Math.min(10.0, scoreP1 + scoreP2 + scoreP3 + scoreP4) : record.totalScore;
  const scoreDiff = totalScore - record.totalScore;

  const getKeyForCode = (code: string): AnswerKeyData => {
    return (
      answerKeys[code] ||
      answerKeys['101'] ||
      Object.values(answerKeys)[0] ||
      DEFAULT_ANSWER_KEYS['101']
    );
  };

  const getP1OptionsCoords = (q: number) => {
    const colIdx = Math.floor((q - 1) / 12);
    const p1Off =
      blockOffsetsRef.current?.p1Cols[colIdx] ||
      blockOffsetsRef.current?.p1Cols[0] ||
      ZERO_GRID_OFFSET;
    const learnedP1 = template?.learnedConfig?.p1Coords;
    if (learnedP1 && learnedP1[q - 1]) {
      return learnedP1[q - 1].options.map(o => ({
        opt: o.opt,
        x: o.x + p1Off.dx,
        y: o.y + p1Off.dy
      }));
    }
    const rowInCol = (q - 1) % 12;
    const rawY = DEFAULT_P1_YS[rowInCol] ?? 198 + rowInCol * 24;
    const baseXs =
      colIdx === 0
        ? DEFAULT_P1_XS
        : colIdx === 1
          ? [495, 518, 540, 563]
          : colIdx === 2
            ? [605, 628, 650, 673]
            : [715, 738, 760, 783];
    return ['A', 'B', 'C', 'D'].map((opt, i) => ({
      opt,
      x: baseXs[i] + p1Off.dx,
      y: rawY + p1Off.dy
    }));
  };

  const getP2SubCoords = (q: number) => {
    const p2Off = blockOffsetsRef.current?.p2 || ZERO_GRID_OFFSET;
    const learnedP2 = template?.learnedConfig?.p2Coords;
    if (learnedP2 && learnedP2[q - 1]) {
      return learnedP2[q - 1].subs.map(s => ({
        sub: s.sub,
        xd: s.xd + p2Off.dx,
        xs: s.xs + p2Off.dx,
        y: s.y + p2Off.dy
      }));
    }
    const [xd, xs] = DEFAULT_P2_COLS[q] || [671, 694];
    return ['a', 'b', 'c', 'd'].map((sub, i) => ({
      sub,
      xd: xd + p2Off.dx,
      xs: xs + p2Off.dx,
      y: (DEFAULT_P2_YS[i] ?? 222 + i * 24) + p2Off.dy
    }));
  };

  const getP3OptionsCoords = (itemNum: number) => {
    const p3Off = blockOffsetsRef.current?.p3 || ZERO_GRID_OFFSET;
    const learnedP3 = template?.learnedConfig?.p3Coords;
    if (learnedP3 && learnedP3[itemNum - 1]) {
      return learnedP3[itemNum - 1].options.map(o => ({
        opt: o.opt,
        x: o.x + p3Off.dx,
        y: o.y + p3Off.dy
      }));
    }
    const rawY = 345 + (itemNum - 1) * 26;
    return ['A', 'B', 'C', 'D'].map((opt, i) => ({
      opt,
      x: DEFAULT_P3_XS[i] + p3Off.dx,
      y: rawY + p3Off.dy
    }));
  };

  const getP4OptionsCoords = (itemNum: number) => {
    const p4Off = blockOffsetsRef.current?.p4 || ZERO_GRID_OFFSET;
    const learnedP4 = template?.learnedConfig?.p4BubbleCoords;
    if (learnedP4 && learnedP4[itemNum - 1]) {
      return learnedP4[itemNum - 1].options.map(o => ({
        opt: o.opt,
        x: o.x + p4Off.dx,
        y: o.y + p4Off.dy
      }));
    }
    return null;
  };

  // Load saved sheet image once and compute uniform section/block offsets from its top 1000x500 sheet region
  useEffect(() => {
    if (!hasValidBaseImage || !record.annotatedImgData) {
      baseImageRef.current = null;
      blockOffsetsRef.current = null;
      setImageReady(false);
      return;
    }
    const img = new Image();
    img.onload = () => {
      baseImageRef.current = img;
      try {
        const scratch = document.createElement('canvas');
        scratch.width = 1000;
        scratch.height = 500;
        const sCtx = scratch.getContext('2d');
        if (sCtx) {
          sCtx.fillStyle = '#ffffff';
          sCtx.fillRect(0, 0, 1000, 500);
          const natW = img.naturalWidth || 1000;
          const natH = img.naturalHeight || 500;
          const srcSheetH = natH > 515 ? Math.round(natH * (500 / ANNOTATED_CANVAS_H)) : natH;
          sCtx.drawImage(img, 0, 0, natW, srcSheetH, 0, 0, 1000, 500);
          blockOffsetsRef.current = computeSheetBlockOffsets(scratch, template);
        }
      } catch {
        blockOffsetsRef.current = null;
      }
      setImageReady(true);
    };
    img.onerror = () => {
      baseImageRef.current = null;
      blockOffsetsRef.current = null;
      setImageReady(false);
    };
    img.src = activeBaseImgData!;
  }, [record.id, activeBaseImgData, hasValidBaseImage, template]);

  // Draw updated preview onto canvas whenever edits change
  const renderPreviewToCanvas = (canvas: HTMLCanvasElement) => {
    const img = baseImageRef.current;
    if (!img) return;
    const w = 1000;
    const h = ANNOTATED_CANVAS_H;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    const natW = img.naturalWidth || w;
    const natH = img.naturalHeight || 500;
    const drawH = natH > 515 ? ANNOTATED_CANVAS_H : 500;
    ctx.drawImage(img, 0, 0, natW, natH, 0, 0, w, drawH);

    // Crisp hollow ring helper: thin white perimeter backing keeps the entire interior
    // of every bubble and pencil mark 100% unobstructed and razor sharp.
    const drawCrispHollowRing = (x: number, y: number, r: number, color: string, lineWidth: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = lineWidth + 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      ctx.restore();
    };

    // Subtle hollow dashed border around an edited row (ZERO fill — never fogs or hides student marks)
    const drawEditedRowOutline = (x: number, y: number, rectW: number, rectH: number) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(79, 70, 229, 0.65)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 2]);
      ctx.strokeRect(x, y, rectW, rectH);
      ctx.restore();
    };

    // Paint clean, transparent-interior overlays:
    // - On a clean original sheet, render ALL rings fresh so zero old circles overlap.
    // - On an already-annotated sheet, draw crisp hollow rings on edited rows only.
    p1Results.forEach(item => {
      const isModified = modifiedKeys.has(`p1:${item.question}`);
      if (!hasValidCleanImage && !isModified) return;
      const opts = getP1OptionsCoords(item.question);
      const chosenPt = opts.find(o => o.opt === item.chosen);
      const correctPt = opts.find(o => o.opt === item.correct);

      if (isModified) {
        const minX = Math.min(...opts.map(o => o.x)) - 12;
        const maxX = Math.max(...opts.map(o => o.x)) + 12;
        const rowY = opts[0]?.y ?? 0;
        drawEditedRowOutline(minX, rowY - 10.5, maxX - minX, 21);
      }

      if (item.isCorrect && chosenPt) {
        drawCrispHollowRing(chosenPt.x, chosenPt.y, 8.8, '#16a34a', 2.6);
      } else {
        if (chosenPt) {
          drawCrispHollowRing(chosenPt.x, chosenPt.y, 8.8, '#dc2626', 2.6);
        }
        if (correctPt) {
          drawCrispHollowRing(correctPt.x, correctPt.y, 8.2, '#eab308', 2.3);
        }
      }
    });

    p2Results.forEach(item => {
      const subs = getP2SubCoords(item.question);
      subs.forEach(s => {
        const isModified = modifiedKeys.has(`p2:${item.question}:${s.sub}`);
        if (!hasValidCleanImage && !isModified) return;
        const detail = item.subDetails[s.sub];
        if (!detail) return;

        if (isModified) {
          drawEditedRowOutline(s.xd - 11, s.y - 9.5, s.xs - s.xd + 22, 19);
        }

        const chosenX = detail.chosen === 'Đ' ? s.xd : detail.chosen === 'S' ? s.xs : null;
        const correctX = detail.correct === 'Đ' ? s.xd : s.xs;
        if (detail.isCorrect && chosenX !== null) {
          drawCrispHollowRing(chosenX, s.y, 7.8, '#16a34a', 2.4);
        } else {
          if (chosenX !== null) {
            drawCrispHollowRing(chosenX, s.y, 7.8, '#dc2626', 2.4);
          }
          drawCrispHollowRing(correctX, s.y, 7.2, '#eab308', 2.1);
        }
      });
    });

    p3Results.forEach(item => {
      const isModified = modifiedKeys.has(`p3:${item.item}`);
      if (!hasValidCleanImage && !isModified) return;
      const opts = getP3OptionsCoords(item.item);
      const chosenPt = opts.find(o => o.opt === item.chosen);
      const correctPt = opts.find(o => o.opt === item.correct);

      if (isModified) {
        const minX = Math.min(...opts.map(o => o.x)) - 12;
        const maxX = Math.max(...opts.map(o => o.x)) + 12;
        const rowY = opts[0]?.y ?? 0;
        drawEditedRowOutline(minX, rowY - 10.5, maxX - minX, 21);
      }

      if (item.isCorrect && chosenPt) {
        drawCrispHollowRing(chosenPt.x, chosenPt.y, 8.8, '#16a34a', 2.7);
      } else {
        if (chosenPt) {
          drawCrispHollowRing(chosenPt.x, chosenPt.y, 8.8, '#dc2626', 2.7);
        }
        if (correctPt) {
          drawCrispHollowRing(correctPt.x, correctPt.y, 8.0, '#eab308', 2.3);
        }
      }
    });

    p4Results.forEach(item => {
      const isModified = modifiedKeys.has(`p4:${item.question}`);
      if (!hasValidCleanImage && !isModified) return;
      const opts = getP4OptionsCoords(item.question);
      if (!opts || opts.length === 0) return;
      const studentOpt = item.studentText.trim().toUpperCase();
      const correctOpt = item.correctText.trim().toUpperCase();
      const chosenPt = opts.find(o => o.opt === studentOpt);
      const correctPt = opts.find(o => o.opt === correctOpt);

      if (isModified) {
        const minX = Math.min(...opts.map(o => o.x)) - 12;
        const maxX = Math.max(...opts.map(o => o.x)) + 12;
        const rowY = opts[0]?.y ?? 0;
        drawEditedRowOutline(minX, rowY - 10.5, maxX - minX, 21);
      }

      if (item.isCorrect && chosenPt) {
        drawCrispHollowRing(chosenPt.x, chosenPt.y, 8.8, '#16a34a', 2.7);
      } else {
        if (chosenPt) {
          drawCrispHollowRing(chosenPt.x, chosenPt.y, 8.8, '#dc2626', 2.7);
        }
        if (correctPt) {
          drawCrispHollowRing(correctPt.x, correctPt.y, 8.0, '#eab308', 2.3);
        }
      }
    });

    // When rendering from a clean original OR after any edit, paint fresh crisp labels, score box & bottom banner
    if (hasValidCleanImage || hasChanges || modifiedKeys.size > 0) {
      const hasP1 = (template.p1Count || 0) > 0 || p1Results.length > 0;
      const hasP2 = (template.p2Count || 0) > 0 || p2Results.length > 0;
      const hasP3 = (template.p3Count || 0) > 0 || p3Results.length > 0;
      const hasP4 = (template.p4Count || 0) > 0 || p4Results.length > 0;
      const partSummaryText = [
        hasP1 ? `P1: ${scoreP1.toFixed(2)}đ` : '',
        hasP2 ? `P2: ${scoreP2.toFixed(2)}đ` : '',
        hasP3 ? `P3: ${scoreP3.toFixed(2)}đ` : '',
        hasP4 ? `P4: ${scoreP4.toFixed(2)}đ` : ''
      ]
        .filter(Boolean)
        .join(' | ');
      const sbdSegment = studentId.trim() ? `SBD: ${studentId.trim()} | ` : '';
      const bannerPrefix = hasChanges || modifiedKeys.size > 0 ? '[ĐÃ PHÚC KHẢO] ' : '';
      const bannerText = `${bannerPrefix}${sbdSegment}Mã: ${examCode} | ${partSummaryText} | Tổng: ${totalScore.toFixed(2)}đ`;
      drawOmrBottomSummaryBanner(ctx, {
        text: bannerText,
        color: '#312e81',
        template
      });

      drawOmrScoreBadgeAtAnchor(ctx, {
        totalScore,
        examCodeStatus: 'valid'
      });
    }
  };

  useEffect(() => {
    if (imageReady && canvasRef.current) {
      renderPreviewToCanvas(canvasRef.current);
    }
  }, [imageReady, hasValidCleanImage, p1Results, p2Results, p3Results, p4Results, examCode, studentId, hasChanges, modifiedKeys]);

  // Override Part I choice
  const handleOverrideP1 = (qNum: number, newChoice: string) => {
    const keyData = getKeyForCode(examCode);
    const scoreEachP1 = keyData.p1ScoreEach !== undefined ? keyData.p1ScoreEach : (template?.p1ScoreEach ?? 0.25);
    const correctOpt = keyData.p1?.[qNum] || p1Results.find(it => it.question === qNum)?.correct || 'A';

    setP1Results(prev =>
      prev.map(it => {
        if (it.question !== qNum) return it;
        const isCorrect = newChoice === correctOpt;
        return {
          ...it,
          chosen: newChoice,
          correct: correctOpt,
          isMultiple: false,
          isCorrect,
          points: isCorrect ? scoreEachP1 : 0.0
        };
      })
    );
    setModifiedKeys(prev => new Set(prev).add(`p1:${qNum}`));
    setHasChanges(true);
  };

  // Override Part II sub-item
  const handleOverrideP2 = (qNum: number, sub: string, newVal: string) => {
    const keyData = getKeyForCode(examCode);
    const mode = keyData.p2Mode || template?.p2Mode || 'equal';
    const eachP2 = keyData.p2ScoreEach !== undefined ? keyData.p2ScoreEach : (template?.p2ScoreEach ?? 0.25);

    setP2Results(prev =>
      prev.map(it => {
        if (it.question !== qNum || !it.subDetails[sub]) return it;
        const correctChoice = keyData.p2?.[qNum]?.[sub] || it.subDetails[sub].correct;
        const nextSubs = {
          ...it.subDetails,
          [sub]: {
            chosen: newVal,
            correct: correctChoice,
            isCorrect: newVal === correctChoice
          }
        };
        let correctCount = 0;
        ['a', 'b', 'c', 'd'].forEach(s => {
          if (nextSubs[s]?.isCorrect) correctCount++;
        });
        let qScore = 0;
        if (mode === 'ladder') {
          if (correctCount === 1) qScore = 0.1;
          else if (correctCount === 2) qScore = 0.25;
          else if (correctCount === 3) qScore = 0.5;
          else if (correctCount === 4) qScore = 1.0;
        } else {
          qScore = correctCount * eachP2;
        }
        return {
          ...it,
          subDetails: nextSubs,
          correctCount,
          qScore
        };
      })
    );
    setModifiedKeys(prev => new Set(prev).add(`p2:${qNum}:${sub}`));
    setHasChanges(true);
  };

  // Override Part III choice
  const handleOverrideP3 = (itemNum: number, newChoice: string) => {
    const keyData = getKeyForCode(examCode);
    const scoreEachP3 = keyData.p3ScoreEach !== undefined ? keyData.p3ScoreEach : (template?.p3ScoreEach ?? 0.25);
    const correctOpt = keyData.p3?.[itemNum] || p3Results.find(it => it.item === itemNum)?.correct || 'A';

    setP3Results(prev =>
      prev.map(it => {
        if (it.item !== itemNum) return it;
        const isCorrect = newChoice === correctOpt;
        return {
          ...it,
          chosen: newChoice,
          correct: correctOpt,
          isCorrect,
          points: isCorrect ? scoreEachP3 : 0.0
        };
      })
    );
    setModifiedKeys(prev => new Set(prev).add(`p3:${itemNum}`));
    setHasChanges(true);
  };

  // Override Part IV text / bubble / manual verdict
  const handleOverrideP4 = (qNum: number, updates: { studentText?: string; forceIsCorrect?: boolean }) => {
    const keyData = getKeyForCode(examCode);
    const scoreEachP4 = keyData.p4ScoreEach !== undefined ? keyData.p4ScoreEach : (template?.p4ScoreEach ?? 0.25);

    setP4Results(prev =>
      prev.map(it => {
        if (it.question !== qNum) return it;
        const correctText = keyData.p4?.[qNum] ?? it.correctText;
        const studentText = updates.studentText !== undefined ? updates.studentText : it.studentText;
        const isCorrect =
          updates.forceIsCorrect !== undefined
            ? updates.forceIsCorrect
            : studentText.trim() !== '' &&
              studentText.trim().toUpperCase() === correctText.trim().toUpperCase();
        return {
          ...it,
          studentText,
          correctText,
          isCorrect,
          points: isCorrect ? scoreEachP4 : 0.0
        };
      })
    );
    setModifiedKeys(prev => new Set(prev).add(`p4:${qNum}`));
    setHasChanges(true);
  };

  // Re-evaluate all current student responses against answerKeys[targetCode]
  const applyAnswerKeyToCurrentChoices = (targetCode: string) => {
    const keyData = getKeyForCode(targetCode);
    const scoreEachP1 = keyData.p1ScoreEach !== undefined ? keyData.p1ScoreEach : (template?.p1ScoreEach ?? 0.25);
    const modeP2 = keyData.p2Mode || template?.p2Mode || 'equal';
    const eachP2 = keyData.p2ScoreEach !== undefined ? keyData.p2ScoreEach : (template?.p2ScoreEach ?? 0.25);
    const scoreEachP3 = keyData.p3ScoreEach !== undefined ? keyData.p3ScoreEach : (template?.p3ScoreEach ?? 0.25);
    const scoreEachP4 = keyData.p4ScoreEach !== undefined ? keyData.p4ScoreEach : (template?.p4ScoreEach ?? 0.25);

    const changed = new Set(modifiedKeys);

    setP1Results(prev =>
      prev.map(it => {
        const correctOpt = keyData.p1?.[it.question] || it.correct;
        const isCorrect = !it.isMultiple && it.chosen === correctOpt;
        if (it.correct !== correctOpt || it.isCorrect !== isCorrect) {
          changed.add(`p1:${it.question}`);
        }
        return {
          ...it,
          correct: correctOpt,
          isCorrect,
          points: isCorrect ? scoreEachP1 : 0.0
        };
      })
    );

    setP2Results(prev =>
      prev.map(it => {
        let correctCount = 0;
        const nextSubs: P2ResultItem['subDetails'] = {};
        ['a', 'b', 'c', 'd'].forEach(sub => {
          const old = it.subDetails[sub];
          if (!old) return;
          const correctChoice = keyData.p2?.[it.question]?.[sub] || old.correct;
          const isCorrect = old.chosen === correctChoice;
          if (isCorrect) correctCount++;
          if (old.correct !== correctChoice || old.isCorrect !== isCorrect) {
            changed.add(`p2:${it.question}:${sub}`);
          }
          nextSubs[sub] = { chosen: old.chosen, correct: correctChoice, isCorrect };
        });
        let qScore = 0;
        if (modeP2 === 'ladder') {
          if (correctCount === 1) qScore = 0.1;
          else if (correctCount === 2) qScore = 0.25;
          else if (correctCount === 3) qScore = 0.5;
          else if (correctCount === 4) qScore = 1.0;
        } else {
          qScore = correctCount * eachP2;
        }
        return { ...it, subDetails: nextSubs, correctCount, qScore };
      })
    );

    setP3Results(prev =>
      prev.map(it => {
        const correctOpt = keyData.p3?.[it.item] || it.correct;
        const isCorrect = it.chosen === correctOpt;
        if (it.correct !== correctOpt || it.isCorrect !== isCorrect) {
          changed.add(`p3:${it.item}`);
        }
        return {
          ...it,
          correct: correctOpt,
          isCorrect,
          points: isCorrect ? scoreEachP3 : 0.0
        };
      })
    );

    setP4Results(prev =>
      prev.map(it => {
        const correctText = keyData.p4?.[it.question] || it.correctText;
        const isCorrect = it.studentText.trim().toLowerCase() === correctText.trim().toLowerCase();
        return {
          ...it,
          correctText,
          isCorrect,
          points: isCorrect ? scoreEachP4 : 0.0
        };
      })
    );

    setModifiedKeys(changed);
    setHasChanges(true);
  };

  // Interactive click on the saved sheet image to toggle bubbles directly
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) * canvas.width) / rect.width;
    const clickY = ((e.clientY - rect.top) * canvas.height) / rect.height;

    for (const item of p1Results) {
      const opts = getP1OptionsCoords(item.question);
      for (const opt of opts) {
        if (Math.hypot(clickX - opt.x, clickY - opt.y) < 14) {
          handleOverrideP1(item.question, opt.opt);
          return;
        }
      }
    }

    for (const item of p2Results) {
      const subs = getP2SubCoords(item.question);
      for (const s of subs) {
        if (Math.hypot(clickX - s.xd, clickY - s.y) < 13) {
          handleOverrideP2(item.question, s.sub, 'Đ');
          return;
        }
        if (Math.hypot(clickX - s.xs, clickY - s.y) < 13) {
          handleOverrideP2(item.question, s.sub, 'S');
          return;
        }
      }
    }

    for (const item of p3Results) {
      const opts = getP3OptionsCoords(item.item);
      for (const opt of opts) {
        if (Math.hypot(clickX - opt.x, clickY - opt.y) < 14) {
          handleOverrideP3(item.item, opt.opt);
          return;
        }
      }
    }

    for (const item of p4Results) {
      const opts = getP4OptionsCoords(item.question);
      if (!opts) continue;
      for (const opt of opts) {
        if (Math.hypot(clickX - opt.x, clickY - opt.y) < 14) {
          handleOverrideP4(item.question, { studentText: opt.opt });
          return;
        }
      }
    }
  };

  // Reset draft back to original saved values
  const handleReset = () => {
    setStudentName(record.studentName || 'Học sinh');
    setStudentId(record.studentId || '');
    setClassName(record.className || '');
    setExamCode(record.examCode || '101');
    setP1Results(record.breakdownP1?.length ? cloneP1(record.breakdownP1) : buildFallbackP1(template, initialKey));
    setP2Results(record.breakdownP2?.length ? cloneP2(record.breakdownP2) : buildFallbackP2(template, initialKey));
    setP3Results(record.breakdownP3?.length ? cloneP3(record.breakdownP3) : buildFallbackP3(template, initialKey));
    setP4Results(record.breakdownP4?.length ? cloneP4(record.breakdownP4) : buildFallbackP4(template, initialKey));
    setModifiedKeys(new Set());
    setHasChanges(false);
  };

  // Build updated record object
  const buildUpdatedRecord = (): GradedRecord => {
    let nextAnnotatedDataUrl = record.annotatedImgData;
    const imageUpdated = Boolean(imageReady && canvasRef.current && (hasChanges || modifiedKeys.size > 0));
    if (imageUpdated && canvasRef.current) {
      renderPreviewToCanvas(canvasRef.current);
      nextAnnotatedDataUrl = canvasRef.current.toDataURL('image/jpeg', 0.90);
    }

    const answerSig = computeAnswerSignature({
      examCode,
      p1Results,
      p2Results,
      p3Results,
      p4Results
    });
    const oldVisualHash = record.sheetFingerprint?.split('::')[0] || '';
    const nextFingerprint = oldVisualHash ? `${oldVisualHash}::${answerSig}` : record.sheetFingerprint;

    return {
      ...record,
      studentName: studentName.trim() || 'Học sinh',
      studentId: studentId.trim(),
      className: className.trim() || record.className,
      examCode,
      scoreP1,
      scoreP2,
      scoreP3: (template.p3Count || 0) > 0 || p3Results.length > 0 ? scoreP3 : undefined,
      scoreP4: (template.p4Count || 0) > 0 || p4Results.length > 0 ? scoreP4 : undefined,
      totalScore,
      annotatedImgData: nextAnnotatedDataUrl,
      breakdownP1: p1Results,
      breakdownP2: p2Results,
      breakdownP3: p3Results.length > 0 ? p3Results : record.breakdownP3,
      breakdownP4: p4Results.length > 0 ? p4Results : record.breakdownP4,
      syncedToCloud: false,
      driveFileId: imageUpdated ? undefined : record.driveFileId,
      sheetFingerprint: nextFingerprint,
      gradingStatus: 'ok',
      gradingError: undefined
    };
  };

  // Save updated record in place
  const handleSave = () => {
    onSaveRegraded(buildUpdatedRecord());
    onClose();
  };

  const handleSaveAndNext = () => {
    onSaveRegraded(buildUpdatedRecord());
    if (onNext) {
      onNext();
    } else {
      onClose();
    }
  };

  const handleNavigate = async (direction: 'prev' | 'next') => {
    const fn = direction === 'prev' ? onPrev : onNext;
    if (!fn) return;
    if (hasChanges) {
      const ok = await appConfirm({
        title: isVi ? 'Chưa lưu thay đổi phúc khảo' : 'Unsaved changes',
        message: isVi
          ? 'Bạn đã chỉnh sửa bài này nhưng chưa lưu. Bỏ thay đổi để chuyển sang bài khác?'
          : 'You have unsaved edits on this sheet. Discard changes and switch?',
        confirmLabel: isVi ? 'Bỏ thay đổi & Chuyển' : 'Discard & Switch',
        cancelLabel: isVi ? 'Ở lại để lưu' : 'Stay',
        tone: 'warning'
      });
      if (!ok) return;
    }
    fn();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft' && onPrev && !hasChanges) {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight' && onNext && !hasChanges) {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onPrev, onNext, hasChanges]);

  const examCodeOptions = Array.from(
    new Set([examCode, ...Object.keys(answerKeys)])
  ).sort();

  const hasNavigation = typeof totalCount === 'number' && totalCount > 1 && (Boolean(onPrev) || Boolean(onNext));

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full max-h-[94vh] overflow-hidden flex flex-col my-auto">
        {/* HEADER */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center flex-shrink-0">
              <Edit3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-slate-800 truncate">
                  {isVi
                    ? `Phúc Khảo & Chấm Lại Bài Thi: ${record.studentName}`
                    : `Regrade & Review Exam Sheet: ${record.studentName}`}
                </h3>
                {record.gradingStatus === 'error' && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                    Bài lỗi / Chưa chấm
                  </span>
                )}
                {hasValidCleanImage && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    {isVi ? 'Ảnh gốc sạch' : 'Clean original'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {record.sessionName} • Mẫu: {template.name} • Chấm lúc {record.timestamp}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 flex-shrink-0">
            {hasNavigation && (
              <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-2xs">
                <button
                  type="button"
                  onClick={() => void handleNavigate('prev')}
                  disabled={!onPrev}
                  className="min-h-[36px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent rounded-lg inline-flex items-center gap-1 transition"
                  title="Chuyển sang bài trước (phím ←)"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">{isVi ? 'Bài trước' : 'Prev'}</span>
                </button>
                <span className="px-2 text-[11px] font-extrabold text-indigo-700 tabular-nums">
                  {(currentIndex ?? 0) + 1} / {totalCount}
                </span>
                <button
                  type="button"
                  onClick={() => void handleNavigate('next')}
                  disabled={!onNext}
                  className="min-h-[36px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent rounded-lg inline-flex items-center gap-1 transition"
                  title="Chuyển sang bài kế tiếp (phím →)"
                >
                  <span className="hidden sm:inline">{isVi ? 'Bài tiếp' : 'Next'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {onRetakeRecord && (
              <button
                type="button"
                onClick={() => onRetakeRecord(record)}
                className="min-h-[40px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 transition"
                title="Chụp hoặc tải lại ảnh bài này để chấm đè vào đúng vị trí"
              >
                <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">{isVi ? 'Chụp lại' : 'Retake'}</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-xl transition shrink-0"
              title="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {record.gradingStatus === 'error' && (
          <div className="px-4 sm:px-6 py-2.5 bg-rose-50 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-extrabold">Bài thi này đã được lưu ở trạng thái Lỗi / Chưa chấm: </span>
                <span>{record.gradingError || 'Không nhận diện được 4 mốc góc hoặc Mã đề chưa hợp lệ.'}</span>
              </div>
            </div>
            {onRetakeRecord && (
              <button
                type="button"
                onClick={() => onRetakeRecord(record)}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg shadow-xs inline-flex items-center gap-1.5 transition"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Chụp / Chấm lại bài này</span>
              </button>
            )}
          </div>
        )}

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* LEFT: SAVED SHEET IMAGE WITH INTERACTIVE BUBBLE PICKER */}
          <div className="lg:col-span-7 flex flex-col space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                Ảnh Bài Đã Chấm (bấm trực tiếp vào ô đáp án để sửa)
              </span>
              {modifiedKeys.size > 0 && (
                <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  Đã điều chỉnh {modifiedKeys.size} mục
                </span>
              )}
            </div>

            <div className="bg-slate-900 rounded-xl border border-slate-300 overflow-hidden flex items-center justify-center min-h-[260px]">
              {hasValidBaseImage ? (
                <canvas
                  ref={canvasRef}
                  onClick={handleCanvasClick}
                  className="w-full h-auto block cursor-crosshair"
                  title="Chạm vào ô A/B/C/D hoặc Đ/S trên ảnh bài làm để chỉnh lại đáp án học sinh tô"
                />
              ) : (
                <div className="p-6 text-center text-slate-300 text-xs space-y-2 max-w-md">
                  <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="font-semibold">
                    Không có ảnh gốc độ phân giải đầy đủ cho bản ghi này.
                  </p>
                  <p className="text-slate-400 text-[11px]">
                    Thầy/Cô vẫn có thể chỉnh sửa trực tiếp từng câu ở bảng bên phải và lưu kết quả điểm mới.
                  </p>
                </div>
              )}
            </div>

            {/* Metadata Inputs */}
            <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 grid grid-cols-12 gap-2.5">
              <div className="col-span-12 sm:col-span-5">
                <label className="text-[11px] font-bold text-indigo-950 block mb-0.5">Họ và tên:</label>
                <input
                  type="text"
                  value={studentName}
                  onChange={e => {
                    setStudentName(e.target.value);
                    setHasChanges(true);
                  }}
                  className="w-full min-h-[40px] sm:min-h-[34px] bg-white border border-indigo-300 text-slate-800 text-xs font-bold px-2.5 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="col-span-6 sm:col-span-3">
                <label className="text-[11px] font-bold text-indigo-950 block mb-0.5">SBD:</label>
                <input
                  type="text"
                  value={studentId}
                  onChange={e => {
                    setStudentId(e.target.value);
                    setHasChanges(true);
                  }}
                  placeholder="090123"
                  className="w-full min-h-[40px] sm:min-h-[34px] bg-white border border-indigo-300 text-slate-800 text-xs font-bold font-mono text-center px-2 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="col-span-6 sm:col-span-2">
                <label className="text-[11px] font-bold text-indigo-950 block mb-0.5">Lớp:</label>
                <input
                  type="text"
                  value={className}
                  onChange={e => {
                    setClassName(e.target.value);
                    setHasChanges(true);
                  }}
                  className="w-full min-h-[40px] sm:min-h-[34px] bg-white border border-indigo-300 text-slate-800 text-xs font-bold text-center px-2 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="col-span-12 sm:col-span-2">
                <label className="text-[11px] font-bold text-indigo-950 block mb-0.5">Mã đề:</label>
                <select
                  value={examCode}
                  onChange={e => {
                    const nextCode = e.target.value;
                    setExamCode(nextCode);
                    applyAnswerKeyToCurrentChoices(nextCode);
                  }}
                  className="w-full min-h-[40px] sm:min-h-[34px] bg-white border border-indigo-300 text-slate-800 text-xs font-bold px-2 py-1.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {examCodeOptions.map(code => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* RIGHT: SCORE COMPARISON + QUESTION AUDIT EDITOR */}
          <div className="lg:col-span-5 flex flex-col space-y-3">
            {/* Score Summary Card */}
            <div className="bg-gradient-to-br from-indigo-950 via-indigo-900 to-indigo-800 text-white rounded-2xl p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-200">
                  Kết Quả Sau Phúc Khảo
                </span>
                <button
                  type="button"
                  onClick={() => applyAnswerKeyToCurrentChoices(examCode)}
                  className="px-2.5 py-1 bg-indigo-700 hover:bg-indigo-600 text-indigo-100 text-[11px] font-bold rounded-lg border border-indigo-500 flex items-center gap-1 transition"
                  title="Chấm lại toàn bộ bài này theo bộ đáp án chuẩn mới nhất của mã đề đang chọn"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Chấm lại theo đáp án chuẩn</span>
                </button>
              </div>

              <div className="flex items-end justify-between border-t border-indigo-700/60 pt-2.5">
                <div>
                  <div className="text-[11px] text-indigo-300">
                    Điểm cũ: <strong className="text-white">{record.totalScore.toFixed(2)}đ</strong>
                    {Math.abs(scoreDiff) > 0.001 && (
                      <span
                        className={`ml-2 px-1.5 py-0.5 rounded font-bold text-[10px] ${
                          scoreDiff > 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {scoreDiff > 0 ? `+${scoreDiff.toFixed(2)}đ` : `${scoreDiff.toFixed(2)}đ`}
                      </span>
                    )}
                  </div>
                  <div className="text-3xl font-black text-emerald-400 leading-tight mt-0.5">
                    {totalScore.toFixed(2)}
                    <span className="text-sm font-normal text-indigo-200"> / 10</span>
                  </div>
                </div>

                <div className="text-right text-[11px] text-indigo-200 space-y-0.5 tabular-nums">
                  <div>
                    Phần I:{' '}
                    <strong className="text-white">
                      {(template.p1Count || 0) > 0 || p1Results.length > 0 ? `${scoreP1.toFixed(2)}đ` : '-'}
                    </strong>
                  </div>
                  <div>
                    Phần II:{' '}
                    <strong className="text-white">
                      {(template.p2Count || 0) > 0 || p2Results.length > 0 ? `${scoreP2.toFixed(2)}đ` : '-'}
                    </strong>
                  </div>
                  <div>
                    Phần III:{' '}
                    <strong className="text-white">
                      {(template.p3Count || 0) > 0 || p3Results.length > 0 ? `${scoreP3.toFixed(2)}đ` : '-'}
                    </strong>
                  </div>
                  <div>
                    Phần IV:{' '}
                    <strong className="text-white">
                      {(template.p4Count || 0) > 0 || p4Results.length > 0 ? `${scoreP4.toFixed(2)}đ` : '-'}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Question List */}
            <div className="flex-1 border border-slate-200 rounded-xl lg:overflow-y-auto lg:max-h-[380px] divide-y divide-slate-100 text-xs">
              {/* Part I */}
              {p1Results.length > 0 && (
                <>
                  <div className="px-3 py-1.5 bg-slate-100 font-bold text-slate-700 text-[11px] uppercase tracking-wider flex justify-between sticky top-0 z-10">
                    <span>Phần I: Trắc nghiệm ({p1Results.length} câu)</span>
                    <span>{scoreP1.toFixed(2)}đ</span>
                  </div>
                  {p1Results.map(item => {
                    const isEdited = modifiedKeys.has(`p1:${item.question}`);
                    return (
                      <div
                        key={item.question}
                        className={`px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${
                          isEdited ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-800 w-11">Câu {item.question}:</span>
                          {item.isMultiple ? (
                            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold text-[11px]">
                              {item.chosen}
                            </span>
                          ) : item.isCorrect ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3" /> {item.chosen}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold flex items-center gap-0.5">
                              <XCircle className="w-3 h-3" /> {item.chosen}
                            </span>
                          )}
                          {!item.isCorrect && (
                            <span className="text-[11px] text-amber-700 font-semibold">(Đ/a: {item.correct})</span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 sm:gap-1">
                          {['A', 'B', 'C', 'D'].map(opt => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => handleOverrideP1(item.question, opt)}
                              className={`min-w-[38px] min-h-[38px] sm:min-w-[28px] sm:min-h-[28px] px-1.5 py-0.5 rounded-lg sm:rounded text-xs sm:text-[11px] font-bold transition ${
                                item.chosen === opt
                                  ? 'bg-indigo-600 text-white shadow-sm'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => handleOverrideP1(item.question, 'Chưa tô')}
                            className={`min-w-[38px] min-h-[38px] sm:min-w-[28px] sm:min-h-[28px] px-1.5 py-0.5 rounded-lg sm:rounded text-xs sm:text-[11px] font-bold transition ${
                              item.chosen === 'Chưa tô'
                                ? 'bg-slate-700 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-500 border border-slate-200'
                            }`}
                            title="Đánh dấu chưa tô"
                          >
                            -
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}

              {/* Part II */}
              {p2Results.length > 0 && (
                <>
                  <div className="px-3 py-1.5 bg-slate-100 font-bold text-slate-700 text-[11px] uppercase tracking-wider flex justify-between sticky top-0 z-10 border-t border-slate-200">
                    <span>Phần II: Đúng / Sai ({p2Results.length} câu)</span>
                    <span>{scoreP2.toFixed(2)}đ</span>
                  </div>
                  {p2Results.map(item => (
                    <div key={item.question} className="px-3 py-2 space-y-1.5">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                        <span className="font-bold text-slate-800">Câu {getP2DisplayQuestionNumber(item.question, template)}:</span>
                        <span className="font-extrabold text-indigo-700">+{item.qScore.toFixed(2)}đ</span>
                      </div>
                      {['a', 'b', 'c', 'd'].map(sub => {
                        const d = item.subDetails[sub];
                        if (!d) return null;
                        const isEdited = modifiedKeys.has(`p2:${item.question}:${sub}`);
                        return (
                          <div
                            key={sub}
                            className={`flex flex-wrap items-center justify-between gap-2 py-0.5 px-1 rounded ${
                              isEdited ? 'bg-amber-50' : ''
                            }`}
                          >
                            <span className="text-slate-700">
                              Ý {sub}): <strong className={d.isCorrect ? 'text-emerald-700' : 'text-rose-700'}>{d.chosen}</strong>
                              {!d.isCorrect && (
                                <span className="text-amber-700 font-semibold ml-1">(Đ/a: {d.correct})</span>
                              )}
                            </span>
                            <div className="flex items-center gap-1.5 sm:gap-1">
                              {['Đ', 'S', '-'].map(val => (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => handleOverrideP2(item.question, sub, val)}
                                  className={`min-w-[38px] min-h-[38px] sm:min-w-[28px] sm:min-h-[28px] px-2 py-0.5 rounded-lg sm:rounded text-xs sm:text-[11px] font-bold ${
                                    d.chosen === val
                                      ? val === '-'
                                        ? 'bg-slate-700 text-white'
                                        : 'bg-indigo-600 text-white shadow-sm'
                                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200'
                                  }`}
                                >
                                  {val}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </>
              )}

              {/* Part III */}
              {p3Results.length > 0 && (
                <>
                  <div className="px-3 py-1.5 bg-amber-50 font-bold text-amber-900 text-[11px] uppercase tracking-wider flex justify-between sticky top-0 z-10 border-t border-amber-200">
                    <span>Phần III: Ghép nối ({p3Results.length} cặp)</span>
                    <span>{scoreP3.toFixed(2)}đ</span>
                  </div>
                  {p3Results.map(item => {
                    const isEdited = modifiedKeys.has(`p3:${item.item}`);
                    return (
                      <div
                        key={item.item}
                        className={`px-3 py-2 flex flex-wrap items-center justify-between gap-1 ${
                          isEdited ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-800">{formatP3ItemLabel(item.item, template)}:</span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold ${
                              item.isCorrect ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {item.chosen} {item.isCorrect ? '✓' : `(Đ/a: ${item.correct})`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 sm:gap-1">
                          {['A', 'B', 'C', 'D'].map(opt => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => handleOverrideP3(item.item, opt)}
                              className={`min-w-[38px] min-h-[38px] sm:min-w-[28px] sm:min-h-[28px] px-1.5 py-0.5 rounded-lg sm:rounded text-xs sm:text-[11px] font-bold ${
                                item.chosen === opt
                                  ? 'bg-indigo-600 text-white shadow-sm'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => handleOverrideP3(item.item, 'Chưa tô')}
                            className={`min-w-[38px] min-h-[38px] sm:min-w-[28px] sm:min-h-[28px] px-1.5 py-0.5 rounded-lg sm:rounded text-xs sm:text-[11px] font-bold ${
                              item.chosen === 'Chưa tô'
                                ? 'bg-slate-700 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-500 border border-slate-200'
                            }`}
                          >
                            -
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}

              {/* Part IV */}
              {p4Results.length > 0 && (() => {
                const isP4Bubbles =
                  template.p4Mode === 'bubbles' ||
                  Boolean(template?.learnedConfig?.p4BubbleCoords?.length);
                return (
                  <>
                    <div className="px-3 py-1.5 bg-emerald-50 font-bold text-emerald-900 text-[11px] uppercase tracking-wider flex justify-between sticky top-0 z-10 border-t border-emerald-200">
                      <span>Phần IV: Điền khuyết ({p4Results.length} {isP4Bubbles ? 'ý' : 'câu'})</span>
                      <span>{scoreP4.toFixed(2)}đ</span>
                    </div>
                    {p4Results.map(item => {
                      const isEdited = modifiedKeys.has(`p4:${item.question}`);
                      const normStudent = item.studentText.trim().toUpperCase();
                      return (
                        <div
                          key={item.question}
                          className={`px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${
                            isEdited ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          {isP4Bubbles ? (
                            <>
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-800">{getP4DisplayInfo(item.question, template).uiLabel}:</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded font-bold ${
                                    item.isCorrect ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {item.studentText || 'Chưa tô'} {item.isCorrect ? '✓' : `(Đ/a: ${item.correctText})`}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 sm:gap-1">
                                {['A', 'B', 'C', 'D'].map(opt => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => handleOverrideP4(item.question, { studentText: opt })}
                                    className={`min-w-[38px] min-h-[38px] sm:min-w-[28px] sm:min-h-[28px] px-1.5 py-0.5 rounded-lg sm:rounded text-xs sm:text-[11px] font-bold ${
                                      normStudent === opt
                                        ? 'bg-emerald-600 text-white shadow-sm'
                                        : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => handleOverrideP4(item.question, { studentText: 'Chưa tô' })}
                                  className={`min-w-[38px] min-h-[38px] sm:min-w-[28px] sm:min-h-[28px] px-1.5 py-0.5 rounded-lg sm:rounded text-xs sm:text-[11px] font-bold ${
                                    item.studentText === 'Chưa tô' || !item.studentText.trim()
                                      ? 'bg-slate-700 text-white'
                                      : 'bg-slate-100 hover:bg-slate-200 text-slate-500 border border-slate-200'
                                  }`}
                                >
                                  -
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                                <span className="font-bold text-slate-800">{getP4DisplayInfo(item.question, template).uiLabel}:</span>
                                <input
                                  type="text"
                                  value={item.studentText}
                                  onChange={e => handleOverrideP4(item.question, { studentText: e.target.value })}
                                  className="w-24 min-h-[38px] sm:min-h-0 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-bold"
                                />
                                <span className="text-[11px] text-slate-500">(Đ/a: {item.correctText})</span>
                              </div>
                              <div className="flex items-center gap-1.5 sm:gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOverrideP4(item.question, { forceIsCorrect: true })}
                                  className={`min-h-[38px] sm:min-h-[28px] px-3 sm:px-2.5 py-0.5 rounded-lg sm:rounded text-xs sm:text-[11px] font-bold ${
                                    item.isCorrect
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                                  }`}
                                >
                                  Đúng
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOverrideP4(item.question, { forceIsCorrect: false })}
                                  className={`min-h-[38px] sm:min-h-[28px] px-3 sm:px-2.5 py-0.5 rounded-lg sm:rounded text-xs sm:text-[11px] font-bold ${
                                    !item.isCorrect
                                      ? 'bg-rose-600 text-white'
                                      : 'bg-slate-100 text-slate-600 border border-slate-200'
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

        {/* FOOTER */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2">
          <div className="flex items-center justify-between sm:justify-start gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleReset}
              disabled={!hasChanges}
              className="min-h-[40px] sm:min-h-[36px] px-3 py-2 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 border border-slate-300 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Khôi phục ban đầu</span>
            </button>

            {hasNavigation && (
              <div className="flex items-center gap-1.5 sm:hidden">
                <button
                  type="button"
                  onClick={() => void handleNavigate('prev')}
                  disabled={!onPrev}
                  className="min-h-[40px] px-3 py-2 bg-white hover:bg-slate-100 disabled:opacity-35 text-slate-700 border border-slate-300 text-xs font-bold rounded-xl inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Trước</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleNavigate('next')}
                  disabled={!onNext}
                  className="min-h-[40px] px-3 py-2 bg-white hover:bg-slate-100 disabled:opacity-35 text-slate-700 border border-slate-300 text-xs font-bold rounded-xl inline-flex items-center gap-1"
                >
                  <span>Tiếp</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:flex-wrap">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl transition"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>Lưu Kết Quả</span>
            </button>
            {onNext && (
              <button
                type="button"
                onClick={handleSaveAndNext}
                className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[36px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
              >
                <Save className="w-4 h-4 shrink-0" />
                <span>Lưu &amp; Bài tiếp</span>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
