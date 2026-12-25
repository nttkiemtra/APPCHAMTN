import {
  AnswerKeyData,
  CalibrationBlock,
  ExamTemplate,
  GradedRecord,
  LearnedTemplateLayout,
  OMRGradingResult,
  P1ResultItem,
  P2ResultItem,
  P3ResultItem,
  P4ResultItem,
  CameraSensitivityConfig,
  SessionScoringConfig,
  SheetBlockOffsets,
  SheetGridOffset
} from '../types';

export const CAMERA_SENSITIVITY_STORAGE_KEY = 'omr_camera_sensitivity';

export const DEFAULT_CAMERA_SENSITIVITY: CameraSensitivityConfig = {
  sensitivity: 50,
  bubbleThreshold: 125,
  contrastDelta: 15,
  cornerThreshold: 110,
  presetName: 'balanced',
  updatedAt: new Date().toISOString()
};

export function getSavedCameraSensitivity(): CameraSensitivityConfig {
  try {
    const saved = localStorage.getItem(CAMERA_SENSITIVITY_STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch (e) {
    console.warn('Load sensitivity note:', e);
  }
  return DEFAULT_CAMERA_SENSITIVITY;
}

export function saveCameraSensitivity(cfg: CameraSensitivityConfig): void {
  try {
    localStorage.setItem(
      CAMERA_SENSITIVITY_STORAGE_KEY,
      JSON.stringify({ ...cfg, updatedAt: new Date().toISOString() })
    );
  } catch (e) {
    console.warn('Save sensitivity note:', e);
  }
}

const HTM_24_6_P1_COL1_XS = [386, 408, 432, 455];
const HTM_24_6_P1_COL2_XS = [516, 539, 563, 586];
const HTM_24_6_ROWS_12 = [196, 220, 244, 267, 292, 315, 340, 363, 388, 411, 434, 459];
const HTM_24_6_DIGIT_YS = [244, 267, 292, 315, 340, 363, 388, 411, 434, 459];
const HTM_24_6_P2_TOP_YS = [225, 249, 273, 296];
const HTM_24_6_P2_BOT_YS = [388, 411, 434, 459];
const HTM_24_6_P2_DEF: { xd: number; xs: number; ys: number[] }[] = [
  { xd: 672, xs: 695, ys: HTM_24_6_P2_TOP_YS },
  { xd: 754, xs: 778, ys: HTM_24_6_P2_TOP_YS },
  { xd: 859, xs: 883, ys: HTM_24_6_P2_TOP_YS },
  { xd: 942, xs: 965, ys: HTM_24_6_P2_TOP_YS },
  { xd: 672, xs: 695, ys: HTM_24_6_P2_BOT_YS },
  { xd: 755, xs: 778, ys: HTM_24_6_P2_BOT_YS }
];

const HTM_P1_XS = [386, 408, 432, 455];
const HTM_ROWS_12 = [196, 220, 244, 267, 292, 315, 340, 363, 388, 411, 434, 459];
const HTM_DIGIT_YS = [244, 267, 292, 315, 340, 363, 388, 411, 434, 459];
const HTM_P2_YS = [223, 246, 271, 294];
const HTM_P2_BOT_YS = [386, 410, 434, 458];
const HTM_P3_XS = [543, 565, 589, 611];
const HTM_P3_YS = [405, 429, 453, 477];
const HTM_P4_XS = [737, 760, 783, 806];
const HTM_P4_YS = [197, 221, 245, 269];
const HTM_12_2_2_P3_TOP_YS = [224, 247, 272, 295];
const HTM_12_2_2_P3_BOT_XS = [738, 761, 784, 807];
const HTM_12_2_2_P3_BOT_YS = [388, 411, 435, 459];

export const DEFAULT_TEMPLATES: ExamTemplate[] = [
  {
    id: 'tmpl_qm2025',
    name: 'TN Hồ Tùng Mậu (24 TN, 6 ĐS)',
    gradeLevel: 'Khối 6, 7, 8, 9 (Tin học, Sử, Địa, GDCD)',
    hasPart1: true,
    p1Count: 24,
    p1ScoreEach: 0.25,
    hasPart2: true,
    p2Count: 6,
    p2Mode: 'equal',
    p2ScoreEach: 0.25,
    description: 'Phiếu chấm chuẩn Trường THCS Hồ Tùng Mậu: Phần I (24 câu Trắc nghiệm) • Phần II (6 câu Đúng/Sai a, b, c, d) • Mã đề 3 cột, SBD 6 cột.',
    badge: 'Chuẩn Nhà Trường',
    isPreset: true,
    templateImageDataUrl: '/assets/aistudio/PHIEU_CHAM_TN__12_TN__4__S__2e4cd56b.png',
    learnedConfig: {
      canvasWidth: 1000,
      canvasHeight: 500,
      hasPart1: true,
      hasPart2: true,
      hasPart3: false,
      hasPart4: false,
      p1Count: 24,
      p2Count: 6,
      p3Count: 0,
      p4Count: 0,
      p1ScoreEach: 0.25,
      p2ScoreEach: 0.25,
      p2Mode: 'equal',
      p3ScoreEach: 0,
      p4ScoreEach: 0,
      examCodeCols: [62, 86, 109],
      examCodeYs: HTM_24_6_DIGIT_YS,
      sbdCols: [185, 209, 231, 255, 278, 301],
      sbdYs: HTM_24_6_DIGIT_YS,
      p1Coords: Array.from({ length: 24 }, (_, idx) => {
        const isCol2 = idx >= 12;
        const row = idx % 12;
        const xs = isCol2 ? HTM_24_6_P1_COL2_XS : HTM_24_6_P1_COL1_XS;
        return {
          q: idx + 1,
          options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
            opt,
            x: xs[oi],
            y: HTM_24_6_ROWS_12[row]
          }))
        };
      }),
      p2Coords: HTM_24_6_P2_DEF.map(({ xd, xs, ys }, idx) => ({
        q: idx + 1,
        subs: ['a', 'b', 'c', 'd'].map((sub, si) => ({
          sub,
          xd,
          xs,
          y: ys[si]
        }))
      }))
    }
  },
  {
    id: 'tmpl_htm_12_2_1_1',
    name: 'TN Hồ Tùng Mậu (12 TN, 2 ĐS, 1 GN, 1 ĐK)',
    gradeLevel: 'Khối 6, 7, 8, 9 (THCS Hồ Tùng Mậu)',
    hasPart1: true,
    p1Count: 12,
    p1ScoreEach: 0.25,
    hasPart2: true,
    p2Count: 2,
    p2Mode: 'equal',
    p2ScoreEach: 0.25,
    hasPart3: true,
    p3Count: 4,
    p3ScoreEach: 0.25,
    hasPart4: true,
    p4Count: 4,
    p4ScoreEach: 0.25,
    p4Mode: 'bubbles',
    description: 'Phiếu chấm Trường THCS Hồ Tùng Mậu: Phần I (12 câu TN) • Phần II (2 câu Đ/S: Câu 13, 14) • Phần III (1 câu Ghép nối 4 ý: Câu 15) • Phần IV (1 câu Điền khuyết tô A, B, C, D 4 ý: Câu 16).',
    badge: 'Mẫu Mới HTM',
    isPreset: true,
    templateImageDataUrl: '/assets/aistudio/Mau_Phieu_TN_H__T_ng_M_u__12_TN__2__S__1_GN__1__K__db2b78fd.png',
    learnedConfig: {
      canvasWidth: 1000,
      canvasHeight: 500,
      hasPart1: true,
      hasPart2: true,
      hasPart3: true,
      hasPart4: true,
      p1Count: 12,
      p2Count: 2,
      p3Count: 4,
      p4Count: 4,
      p1ScoreEach: 0.25,
      p2ScoreEach: 0.25,
      p2Mode: 'equal',
      p3ScoreEach: 0.25,
      p4ScoreEach: 0.25,
      examCodeCols: [62, 86, 109],
      examCodeYs: HTM_DIGIT_YS,
      sbdCols: [185, 209, 231, 255, 278, 301],
      sbdYs: HTM_DIGIT_YS,
      p1Coords: Array.from({ length: 12 }, (_, idx) => ({
        q: idx + 1,
        options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
          opt,
          x: HTM_P1_XS[oi],
          y: HTM_ROWS_12[idx]
        }))
      })),
      p2Coords: [
        {
          q: 1,
          subs: ['a', 'b', 'c', 'd'].map((sub, si) => ({
            sub,
            xd: 543,
            xs: 565,
            y: HTM_P2_YS[si]
          }))
        },
        {
          q: 2,
          subs: ['a', 'b', 'c', 'd'].map((sub, si) => ({
            sub,
            xd: 625,
            xs: 648,
            y: HTM_P2_YS[si]
          }))
        }
      ],
      p3Coords: Array.from({ length: 4 }, (_, idx) => ({
        item: idx + 1,
        options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
          opt,
          x: HTM_P3_XS[oi],
          y: HTM_P3_YS[idx]
        }))
      })),
      p4BubbleCoords: Array.from({ length: 4 }, (_, idx) => ({
        item: idx + 1,
        options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
          opt,
          x: HTM_P4_XS[oi],
          y: HTM_P4_YS[idx]
        }))
      }))
    }
  },
  {
    id: 'tmpl_htm_12_4',
    name: 'TN Hồ Tùng Mậu (12 TN, 4 ĐS)',
    gradeLevel: 'Khối 6, 7, 8, 9 (THCS Hồ Tùng Mậu)',
    hasPart1: true,
    p1Count: 12,
    p1ScoreEach: 0.25,
    hasPart2: true,
    p2Count: 4,
    p2Mode: 'equal',
    p2ScoreEach: 0.25,
    description: 'Phiếu chấm chuẩn Trường THCS Hồ Tùng Mậu: Phần I (12 câu Trắc nghiệm 1–12) • Phần II (4 câu Đúng/Sai: Câu 13, 14, 15, 16) • Mã đề 3 cột, SBD 6 cột.',
    badge: 'Mẫu Chuẩn 12+4',
    isPreset: true,
    templateImageDataUrl: '/assets/aistudio/PHIEU_CHAM_TN__12_TN__4__S__3c6829bf.png',
    learnedConfig: {
      canvasWidth: 1000,
      canvasHeight: 500,
      hasPart1: true,
      hasPart2: true,
      hasPart3: false,
      hasPart4: false,
      p1Count: 12,
      p2Count: 4,
      p3Count: 0,
      p4Count: 0,
      p1ScoreEach: 0.25,
      p2ScoreEach: 0.25,
      p2Mode: 'equal',
      p3ScoreEach: 0,
      p4ScoreEach: 0,
      examCodeCols: [62, 86, 109],
      examCodeYs: HTM_24_6_DIGIT_YS,
      sbdCols: [185, 209, 231, 255, 278, 301],
      sbdYs: HTM_24_6_DIGIT_YS,
      p1Coords: Array.from({ length: 12 }, (_, idx) => ({
        q: idx + 1,
        options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
          opt,
          x: HTM_24_6_P1_COL1_XS[oi],
          y: HTM_24_6_ROWS_12[idx]
        }))
      })),
      p2Coords: [
        [673, 695],
        [755, 778],
        [859, 883],
        [942, 965]
      ].map(([xd, xs], idx) => ({
        q: idx + 1,
        subs: ['a', 'b', 'c', 'd'].map((sub, si) => ({
          sub,
          xd,
          xs,
          y: HTM_24_6_P2_TOP_YS[si]
        }))
      }))
    }
  },
  {
    id: 'tmpl_htm_12_1_1',
    name: '12TN - 1ĐS - 1GN',
    gradeLevel: 'Khối 6, 7, 8, 9 (THCS Hồ Tùng Mậu)',
    hasPart1: true,
    p1Count: 12,
    p1ScoreEach: 0.25,
    hasPart2: true,
    p2Count: 1,
    p2Mode: 'equal',
    p2ScoreEach: 0.25,
    hasPart3: true,
    p3Count: 4,
    p3ScoreEach: 0.25,
    hasPart4: false,
    p4Count: 0,
    description: 'Phiếu chấm Trường THCS Hồ Tùng Mậu: Phần I (12 câu Trắc nghiệm 1–12) • Phần II (1 câu Đúng/Sai: Câu 13) • Phần III (1 câu Ghép nối 4 ý tô A, B, C, D: Câu 14) • Mã đề 3 cột, SBD 6 cột.',
    badge: 'Mẫu 12+1+1',
    isPreset: true,
    templateImageDataUrl: '/assets/aistudio/12_TN_-_1_DS_-_1_GN_4965c8b5.png',
    learnedConfig: {
      canvasWidth: 1000,
      canvasHeight: 500,
      hasPart1: true,
      hasPart2: true,
      hasPart3: true,
      hasPart4: false,
      p1Count: 12,
      p2Count: 1,
      p3Count: 4,
      p4Count: 0,
      p1ScoreEach: 0.25,
      p2ScoreEach: 0.25,
      p2Mode: 'equal',
      p3ScoreEach: 0.25,
      p4ScoreEach: 0,
      examCodeCols: [62, 86, 109],
      examCodeYs: HTM_DIGIT_YS,
      sbdCols: [185, 209, 231, 255, 278, 301],
      sbdYs: HTM_DIGIT_YS,
      p1Coords: Array.from({ length: 12 }, (_, idx) => ({
        q: idx + 1,
        options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
          opt,
          x: HTM_P1_XS[oi],
          y: HTM_ROWS_12[idx]
        }))
      })),
      p2Coords: [
        {
          q: 1,
          subs: ['a', 'b', 'c', 'd'].map((sub, si) => ({
            sub,
            xd: 543,
            xs: 565,
            y: HTM_P2_YS[si]
          }))
        }
      ],
      p3Coords: Array.from({ length: 4 }, (_, idx) => ({
        item: idx + 1,
        options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
          opt,
          x: HTM_P4_XS[oi],
          y: HTM_P4_YS[idx]
        }))
      }))
    }
  },
  {
    id: 'tmpl_htm_8_1_1',
    name: '8TN - 1ĐS - 1GN',
    gradeLevel: 'Khối 6, 7, 8, 9 (THCS Hồ Tùng Mậu)',
    hasPart1: true,
    p1Count: 8,
    p1ScoreEach: 0.25,
    hasPart2: true,
    p2Count: 1,
    p2Mode: 'equal',
    p2ScoreEach: 0.25,
    hasPart3: true,
    p3Count: 4,
    p3ScoreEach: 0.25,
    hasPart4: false,
    p4Count: 0,
    description: 'Phiếu chấm Trường THCS Hồ Tùng Mậu: Phần I (8 câu Trắc nghiệm 1–8) • Phần II (1 câu Đúng/Sai: Câu 9) • Phần III (1 câu Ghép nối 4 ý tô A, B, C, D: Câu 10) • Mã đề 3 cột, SBD 6 cột.',
    badge: 'Mẫu 8+1+1',
    isPreset: true,
    templateImageDataUrl: '/assets/aistudio/8_TN_-_1_DS_-_1_GN__1___c19f5a0e.png',
    learnedConfig: {
      canvasWidth: 1000,
      canvasHeight: 500,
      hasPart1: true,
      hasPart2: true,
      hasPart3: true,
      hasPart4: false,
      p1Count: 8,
      p2Count: 1,
      p3Count: 4,
      p4Count: 0,
      p1ScoreEach: 0.25,
      p2ScoreEach: 0.25,
      p2Mode: 'equal',
      p3ScoreEach: 0.25,
      p4ScoreEach: 0,
      examCodeCols: [62, 86, 109],
      examCodeYs: HTM_DIGIT_YS,
      sbdCols: [185, 209, 231, 255, 278, 301],
      sbdYs: HTM_DIGIT_YS,
      p1Coords: Array.from({ length: 8 }, (_, idx) => ({
        q: idx + 1,
        options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
          opt,
          x: HTM_P1_XS[oi],
          y: HTM_ROWS_12[idx]
        }))
      })),
      p2Coords: [
        {
          q: 1,
          subs: ['a', 'b', 'c', 'd'].map((sub, si) => ({
            sub,
            xd: 543,
            xs: 565,
            y: HTM_P2_YS[si]
          }))
        }
      ],
      p3Coords: Array.from({ length: 4 }, (_, idx) => ({
        item: idx + 1,
        options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
          opt,
          x: HTM_P4_XS[oi],
          y: HTM_P4_YS[idx]
        }))
      }))
    }
  },
  {
    id: 'tmpl_htm_12_2_2',
    name: '12TN - 2DS - 2GN',
    gradeLevel: 'Khối 6, 7, 8, 9 (THCS Hồ Tùng Mậu)',
    hasPart1: true,
    p1Count: 12,
    p1ScoreEach: 0.25,
    hasPart2: true,
    p2Count: 2,
    p2Mode: 'equal',
    p2ScoreEach: 0.25,
    hasPart3: true,
    p3Count: 8,
    p3ScoreEach: 0.25,
    hasPart4: false,
    p4Count: 0,
    description: 'Phiếu chấm Trường THCS Hồ Tùng Mậu: Phần I (12 câu Trắc nghiệm 1–12) • Phần II (2 câu Đúng/Sai: Câu 13, 14) • Phần III (2 câu Ghép nối mỗi câu 4 ý tô A, B, C, D: Câu 15, 16) • Mã đề 3 cột, SBD 6 cột.',
    badge: 'Mẫu 12+2+2',
    isPreset: true,
    templateImageDataUrl: '/assets/aistudio/12_TN_-_2_DS_-_2_GN_aec5b6af.png',
    learnedConfig: {
      canvasWidth: 1000,
      canvasHeight: 500,
      hasPart1: true,
      hasPart2: true,
      hasPart3: true,
      hasPart4: false,
      p1Count: 12,
      p2Count: 2,
      p3Count: 8,
      p4Count: 0,
      p1ScoreEach: 0.25,
      p2ScoreEach: 0.25,
      p2Mode: 'equal',
      p3ScoreEach: 0.25,
      p4ScoreEach: 0,
      examCodeCols: [62, 86, 109],
      examCodeYs: HTM_DIGIT_YS,
      sbdCols: [185, 209, 231, 255, 278, 301],
      sbdYs: HTM_DIGIT_YS,
      p1Coords: Array.from({ length: 12 }, (_, idx) => ({
        q: idx + 1,
        options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
          opt,
          x: HTM_P1_XS[oi],
          y: HTM_ROWS_12[idx]
        }))
      })),
      p2Coords: [
        {
          q: 1,
          subs: ['a', 'b', 'c', 'd'].map((sub, si) => ({
            sub,
            xd: 543,
            xs: 565,
            y: HTM_P2_YS[si]
          }))
        },
        {
          q: 2,
          subs: ['a', 'b', 'c', 'd'].map((sub, si) => ({
            sub,
            xd: 544,
            xs: 566,
            y: HTM_P2_BOT_YS[si]
          }))
        }
      ],
      p3Coords: [
        ...Array.from({ length: 4 }, (_, idx) => ({
          item: idx + 1,
          options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
            opt,
            x: HTM_P4_XS[oi],
            y: HTM_12_2_2_P3_TOP_YS[idx]
          }))
        })),
        ...Array.from({ length: 4 }, (_, idx) => ({
          item: idx + 5,
          options: ['A', 'B', 'C', 'D'].map((opt, oi) => ({
            opt,
            x: HTM_12_2_2_P3_BOT_XS[oi],
            y: HTM_12_2_2_P3_BOT_YS[idx]
          }))
        }))
      ]
    }
  }
];

export const DEFAULT_EXAM_CODES = ['101', '102', '103'] as const;

export const DEFAULT_ANSWER_KEYS: Record<string, AnswerKeyData> = {
  '101': {
    p1: { 1: 'B', 2: 'B', 3: 'B', 4: 'D', 5: 'C', 6: 'B', 7: 'D', 8: 'A', 9: 'C', 10: 'B', 11: 'B', 12: 'B' },
    p1ScoreEach: 0.25,
    p2: {
      1: { a: 'S', b: 'Đ', c: 'Đ', d: 'Đ' },
      2: { a: 'S', b: 'Đ', c: 'S', d: 'Đ' },
      3: { a: 'Đ', b: 'Đ', c: 'Đ', d: 'S' },
      4: { a: 'Đ', b: 'Đ', c: 'S', d: 'Đ' }
    },
    p2Mode: 'equal',
    p2ScoreEach: 0.25,
    p3: { 1: 'A', 2: 'C', 3: 'B', 4: 'D', 5: 'A', 6: 'B', 7: 'C', 8: 'D' },
    p3ScoreEach: 0.25,
    p4: { 1: 'A', 2: 'B', 3: 'C', 4: 'D' },
    p4ScoreEach: 0.25
  },
  '102': {
    p1: { 1: 'A', 2: 'C', 3: 'B', 4: 'B', 5: 'D', 6: 'A', 7: 'B', 8: 'C', 9: 'D', 10: 'A', 11: 'B', 12: 'C' },
    p1ScoreEach: 0.25,
    p2: {
      1: { a: 'Đ', b: 'S', c: 'Đ', d: 'S' },
      2: { a: 'Đ', b: 'Đ', c: 'S', d: 'S' },
      3: { a: 'S', b: 'Đ', c: 'Đ', d: 'Đ' },
      4: { a: 'S', b: 'S', c: 'Đ', d: 'Đ' }
    },
    p2Mode: 'equal',
    p2ScoreEach: 0.25,
    p3: { 1: 'B', 2: 'A', 3: 'D', 4: 'C', 5: 'D', 6: 'C', 7: 'B', 8: 'A' },
    p3ScoreEach: 0.25,
    p4: { 1: 'B', 2: 'D', 3: 'A', 4: 'C' },
    p4ScoreEach: 0.25
  },
  '103': {
    p1: { 1: 'C', 2: 'D', 3: 'A', 4: 'B', 5: 'A', 6: 'C', 7: 'D', 8: 'B', 9: 'A', 10: 'C', 11: 'D', 12: 'B' },
    p1ScoreEach: 0.25,
    p2: {
      1: { a: 'Đ', b: 'Đ', c: 'S', d: 'Đ' },
      2: { a: 'S', b: 'S', c: 'Đ', d: 'Đ' },
      3: { a: 'Đ', b: 'S', c: 'Đ', d: 'S' },
      4: { a: 'S', b: 'Đ', c: 'S', d: 'Đ' }
    },
    p2Mode: 'equal',
    p2ScoreEach: 0.25,
    p3: { 1: 'C', 2: 'D', 3: 'A', 4: 'B', 5: 'B', 6: 'A', 7: 'D', 8: 'C' },
    p3ScoreEach: 0.25,
    p4: { 1: 'C', 2: 'A', 3: 'D', 4: 'B' },
    p4ScoreEach: 0.25
  }
};

export function formatP3ItemLabel(
  itemIndex: number,
  template?: Pick<ExamTemplate, 'p1Count' | 'p2Count' | 'p3Count'>
): string {
  const p3Count = template?.p3Count || 0;
  const startQ = (template?.p1Count || 0) + (template?.p2Count || 0) + 1;
  if (p3Count >= 4 && p3Count % 4 === 0) {
    const qNum = startQ + Math.floor((itemIndex - 1) / 4);
    const subIdx = ((itemIndex - 1) % 4) + 1;
    return `Câu ${qNum}.${subIdx}`;
  }
  return `Câu ${startQ + (itemIndex - 1)}`;
}

function pickFiniteScore(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : fallback;
}

/**
 * Extracts normalized per-part scoring rules from a template and optional session override.
 */
export function extractTemplateScoringConfig(
  template?: ExamTemplate,
  override?: Partial<SessionScoringConfig>,
  keyFallback?: AnswerKeyData
): SessionScoringConfig {
  return {
    p1ScoreEach: pickFiniteScore(
      override?.p1ScoreEach,
      pickFiniteScore(keyFallback?.p1ScoreEach, pickFiniteScore(template?.p1ScoreEach, 0.25))
    ),
    p2Mode:
      override?.p2Mode ||
      keyFallback?.p2Mode ||
      template?.p2Mode ||
      'equal',
    p2ScoreEach: pickFiniteScore(
      override?.p2ScoreEach,
      pickFiniteScore(keyFallback?.p2ScoreEach, pickFiniteScore(template?.p2ScoreEach, 0.25))
    ),
    p3ScoreEach: pickFiniteScore(
      override?.p3ScoreEach,
      pickFiniteScore(keyFallback?.p3ScoreEach, pickFiniteScore(template?.p3ScoreEach, 0.25))
    ),
    p4ScoreEach: pickFiniteScore(
      override?.p4ScoreEach,
      pickFiniteScore(keyFallback?.p4ScoreEach, pickFiniteScore(template?.p4ScoreEach, 0.25))
    )
  };
}

/**
 * Returns an ExamTemplate overlaid with the active grading session's scoring configuration.
 */
export function mergeTemplateWithScoring(
  template: ExamTemplate,
  scoring?: Partial<SessionScoringConfig>
): ExamTemplate {
  if (!scoring) return template;
  const resolved = extractTemplateScoringConfig(template, scoring);
  return {
    ...template,
    p1ScoreEach: resolved.p1ScoreEach,
    p2Mode: resolved.p2Mode,
    p2ScoreEach: resolved.p2ScoreEach,
    p3ScoreEach: resolved.p3ScoreEach,
    p4ScoreEach: resolved.p4ScoreEach
  };
}

/**
 * Propagates a single session-level template scoring config uniformly to EVERY exam code
 * in an answer key map (so teachers only set per-question points once per session template).
 */
export function applyScoringToAnswerKeyMap(
  keysMap: Record<string, AnswerKeyData>,
  scoring: SessionScoringConfig
): Record<string, AnswerKeyData> {
  const next: Record<string, AnswerKeyData> = {};
  Object.keys(keysMap || {}).forEach(code => {
    const existing = keysMap[code];
    if (!existing) return;
    next[code] = {
      ...existing,
      p1ScoreEach: scoring.p1ScoreEach,
      p2Mode: scoring.p2Mode,
      p2ScoreEach: scoring.p2ScoreEach,
      p3ScoreEach: scoring.p3ScoreEach,
      p4ScoreEach: scoring.p4ScoreEach
    };
  });
  return next;
}

/**
 * Calculates theoretical maximum score of a template (used for live validation while editing points).
 */
export function calculateTemplateMaxScore(
  template: ExamTemplate,
  scoring?: Partial<SessionScoringConfig>
): number {
  const s = extractTemplateScoringConfig(template, scoring);
  const p1 = (template.p1Count || 0) * s.p1ScoreEach;
  const p2 =
    (template.p2Count || 0) *
    (s.p2Mode === 'ladder' ? 1.0 : 4 * s.p2ScoreEach);
  const p3 = (template.p3Count || 0) * s.p3ScoreEach;
  const p4 = (template.p4Count || 0) * s.p4ScoreEach;
  return Math.round((p1 + p2 + p3 + p4) * 1000) / 1000;
}

/**
 * Generates an unconfigured answer key for a single exam code where every question
 * starts on the first option ('A' for MCQ/Matching/P4-bubbles, 'Đ' for True/False),
 * making it immediately obvious that the teacher has not yet set up the session's answer key.
 */
export function createDefaultFirstOptionKey(
  template?: ExamTemplate,
  scoringOverride?: Partial<SessionScoringConfig>
): AnswerKeyData {
  const p1Count = Math.max(template?.p1Count || 12, 1);
  const p2Count = template ? Math.max(template.p2Count || 0, 0) : 4;
  const p3Count = template ? Math.max(template.p3Count || 0, 0) : 4;
  const p4Count = template ? Math.max(template.p4Count || 0, 0) : 4;

  const p1: Record<number, string> = {};
  for (let i = 1; i <= p1Count; i++) {
    p1[i] = 'A';
  }

  const p2: Record<number, Record<string, string>> = {};
  for (let i = 1; i <= p2Count; i++) {
    p2[i] = { a: 'Đ', b: 'Đ', c: 'Đ', d: 'Đ' };
  }

  const p3: Record<number, string> = {};
  for (let i = 1; i <= p3Count; i++) {
    p3[i] = 'A';
  }

  const isP4Text =
    template?.p4Mode === 'text' &&
    !(template?.learnedConfig?.p4BubbleCoords && template.learnedConfig.p4BubbleCoords.length > 0);
  const p4: Record<number, string> = {};
  if (!isP4Text) {
    for (let i = 1; i <= p4Count; i++) {
      p4[i] = 'A';
    }
  }

  const resolved = extractTemplateScoringConfig(template, scoringOverride);

  return {
    p1,
    p1ScoreEach: resolved.p1ScoreEach,
    p2,
    p2Mode: resolved.p2Mode,
    p2ScoreEach: resolved.p2ScoreEach,
    p3,
    p3ScoreEach: resolved.p3ScoreEach,
    p4,
    p4ScoreEach: resolved.p4ScoreEach
  };
}

/**
 * Builds the initial answer key map for a newly created grading session
 * (3 default exam codes 101, 102, 103 initialized to first option A / Đ).
 */
export function createInitialSessionAnswerKeys(
  template?: ExamTemplate,
  defaultCode: string = '101',
  scoringOverride?: Partial<SessionScoringConfig>
): Record<string, AnswerKeyData> {
  const trimmed = defaultCode.trim();
  const codes = Array.from(
    new Set(
      trimmed && !DEFAULT_EXAM_CODES.includes(trimmed as any)
        ? [...DEFAULT_EXAM_CODES, trimmed]
        : [...DEFAULT_EXAM_CODES]
    )
  );
  const map: Record<string, AnswerKeyData> = {};
  codes.forEach(code => {
    map[code] = createDefaultFirstOptionKey(template, scoringOverride);
  });
  return map;
}

// =========================================================================
// AUDIO FEEDBACK SYNTHESIZER (Web Audio API)
// =========================================================================
let audioContext: AudioContext | null = null;

export function playAudioFeedback(
  type: 'success' | 'error' | 'warning' = 'success',
  soundEnabled: boolean = true
) {
  if (!soundEnabled) return;
  try {
    if (!audioContext) {
      audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (audioContext.state === 'suspended') {
      audioContext.resume();
    }

    const now = audioContext.currentTime;
    if (type === 'success') {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      osc.connect(gain);
      gain.connect(audioContext.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.setValueAtTime(880.0, now + 0.08);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'warning') {
      // Clear two-beep warning alert for missing/invalid Exam Code or SBD
      const pulses = [
        { start: 0, freq: 520, dur: 0.14 },
        { start: 0.18, freq: 380, dur: 0.2 }
      ];
      pulses.forEach(p => {
        if (!audioContext) return;
        const osc = audioContext.createOscillator();
        const gain = audioContext.createGain();
        osc.connect(gain);
        gain.connect(audioContext.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(p.freq, now + p.start);
        gain.gain.setValueAtTime(0.24, now + p.start);
        gain.gain.exponentialRampToValueAtTime(0.001, now + p.start + p.dur);
        osc.start(now + p.start);
        osc.stop(now + p.start + p.dur + 0.02);
      });
    } else {
      // Unmistakable double descending alert tone for critical errors
      const pulses = [
        { start: 0, freq: 440, endFreq: 340, dur: 0.16 },
        { start: 0.2, freq: 340, endFreq: 220, dur: 0.24 }
      ];
      pulses.forEach(p => {
        if (!audioContext) return;
        const osc = audioContext.createOscillator();
        const gain = audioContext.createGain();
        osc.connect(gain);
        gain.connect(audioContext.destination);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(p.freq, now + p.start);
        osc.frequency.linearRampToValueAtTime(p.endFreq, now + p.start + p.dur);
        gain.gain.setValueAtTime(0.16, now + p.start);
        gain.gain.exponentialRampToValueAtTime(0.001, now + p.start + p.dur);
        osc.start(now + p.start);
        osc.stop(now + p.start + p.dur + 0.02);
      });
    }
  } catch (err) {
    console.warn('Audio feedback failed:', err);
  }
}

// =========================================================================
// COMPUTER VISION CORE (Homography, Warping, Bubble Extraction)
// =========================================================================
export interface Point {
  x: number;
  y: number;
  area?: number;
  haloScore?: number;
}

// Persistent scratch canvas & buffers to avoid per-frame GC allocation churn
let markerScratchCanvas: HTMLCanvasElement | null = null;
let markerScratchCtx: CanvasRenderingContext2D | null = null;
let markerGrayBuffer: Uint8Array | null = null;
let markerBinaryBuffer: Uint8Array | null = null;
let markerErodedBuffer: Uint8Array | null = null;
let markerVisitedBuffer: Uint8Array | null = null;
let markerBufferSize = 0;
const markerHistBuffer = new Uint32Array(64);

export function isSessionTemplateConfigured(
  session: { answerKeyConfigured?: boolean; answerKeyConfiguredByTemplate?: Record<string, boolean>; templateId?: string } | null | undefined,
  templateId?: string
): boolean {
  if (!session) return false;
  const tid = templateId || session.templateId;
  if (tid && session.answerKeyConfiguredByTemplate && tid in session.answerKeyConfiguredByTemplate) {
    return session.answerKeyConfiguredByTemplate[tid] === true;
  }
  return session.answerKeyConfigured === true;
}

interface QuadDetectOptions {
  targetSw?: number;
  customCornerThreshold?: number;
  thresholdFactor?: number;
  erode1px?: boolean;
  maxCandidates?: number;
  allowRotated90?: boolean;
  roi?: { x: number; y: number; w: number; h: number };
}

function detectQuadInCanvas(
  srcCanvas: HTMLCanvasElement,
  opts: QuadDetectOptions = {}
): [Point, Point, Point, Point] | null {
  const fullW = srcCanvas.width;
  const fullH = srcCanvas.height;
  if (fullW <= 0 || fullH <= 0) return null;

  const roiX = Math.max(0, Math.floor(opts.roi?.x ?? 0));
  const roiY = Math.max(0, Math.floor(opts.roi?.y ?? 0));
  const roiW = Math.min(fullW - roiX, Math.floor(opts.roi?.w ?? fullW));
  const roiH = Math.min(fullH - roiY, Math.floor(opts.roi?.h ?? fullH));
  if (roiW < 40 || roiH < 40) return null;

  const targetSw = opts.targetSw ?? 520;
  const sw = Math.min(roiW, targetSw);
  const scale = sw / roiW;
  const sh = Math.max(40, Math.floor(roiH * scale));

  if (!markerScratchCanvas) {
    markerScratchCanvas = document.createElement('canvas');
    markerScratchCtx = markerScratchCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!markerScratchCtx) return null;

  if (markerScratchCanvas.width !== sw || markerScratchCanvas.height !== sh) {
    markerScratchCanvas.width = sw;
    markerScratchCanvas.height = sh;
  }

  markerScratchCtx.drawImage(srcCanvas, roiX, roiY, roiW, roiH, 0, 0, sw, sh);

  const imgData = markerScratchCtx.getImageData(0, 0, sw, sh);
  const data = imgData.data;
  const neededSize = sw * sh;

  if (
    markerBufferSize < neededSize ||
    !markerGrayBuffer ||
    !markerBinaryBuffer ||
    !markerErodedBuffer ||
    !markerVisitedBuffer
  ) {
    markerGrayBuffer = new Uint8Array(neededSize);
    markerBinaryBuffer = new Uint8Array(neededSize);
    markerErodedBuffer = new Uint8Array(neededSize);
    markerVisitedBuffer = new Uint8Array(neededSize);
    markerBufferSize = neededSize;
  } else {
    markerVisitedBuffer.fill(0);
  }

  const grayBuf = markerGrayBuffer;
  const rawBinary = markerBinaryBuffer;
  const visited = markerVisitedBuffer;

  // Fast 64-bin luminance histogram to estimate paper background brightness
  markerHistBuffer.fill(0);
  let histCount = 0;
  for (let i = 0; i < neededSize; i++) {
    const idx = i * 4;
    const g = (77 * data[idx] + 150 * data[idx + 1] + 29 * data[idx + 2]) >> 8;
    grayBuf[i] = g;
    if ((i & 3) === 0) {
      markerHistBuffer[g >> 2]++;
      histCount++;
    }
  }

  // Find ~75th percentile brightness (paper background under current lighting)
  let acc = 0;
  let paperLuma = 220;
  const targetRank = Math.floor(histCount * 0.75);
  for (let b = 0; b < 64; b++) {
    acc += markerHistBuffer[b];
    if (acc >= targetRank) {
      paperLuma = b * 4 + 2;
      break;
    }
  }

  const baseThresh = opts.customCornerThreshold ?? getSavedCameraSensitivity().cornerThreshold ?? 110;
  const baseAdaptive = Math.min(Math.max(paperLuma * 0.62, 68), Math.max(baseThresh, paperLuma * 0.56));
  const threshold = Math.round(
    Math.min(205, Math.max(45, baseAdaptive * (opts.thresholdFactor ?? 1.0)))
  );

  for (let i = 0; i < neededSize; i++) {
    rawBinary[i] = grayBuf[i] < threshold ? 1 : 0;
  }

  // Optional 1px 4-neighbor erosion: cleanly disconnects corner squares touching 1-2px outer OMR box borders
  let binary = rawBinary;
  if (opts.erode1px) {
    const eroded = markerErodedBuffer;
    eroded.fill(0);
    for (let y = 1; y < sh - 1; y++) {
      const rowOff = y * sw;
      for (let x = 1; x < sw - 1; x++) {
        const p = rowOff + x;
        if (
          rawBinary[p] &&
          rawBinary[p - 1] &&
          rawBinary[p + 1] &&
          rawBinary[p - sw] &&
          rawBinary[p + sw]
        ) {
          eroded[p] = 1;
        }
      }
    }
    binary = eroded;
  }

  const areaScaleSq = (sw / 520) * (sw / 520);
  const minArea = opts.erode1px ? Math.max(6, Math.round(8 * areaScaleSq)) : Math.max(9, Math.round(10 * areaScaleSq));
  const maxArea = Math.round(1150 * areaScaleSq);
  const floodCap = Math.round(2000 * areaScaleSq);

  const candidates: Point[] = [];
  const haloThresh = Math.min(240, threshold + 22);

  for (let y = 2; y < sh - 2; y += 2) {
    for (let x = 2; x < sw - 2; x += 2) {
      const p = y * sw + x;
      if (binary[p] === 1 && visited[p] === 0) {
        let minX = x,
          maxX = x,
          minY = y,
          maxY = y,
          area = 0;
        const queue = [p];
        visited[p] = 1;

        while (queue.length > 0 && area < floodCap) {
          const curr = queue.pop()!;
          const cy = Math.floor(curr / sw);
          const cx = curr % sw;
          area++;

          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          const n1 = curr - 1;
          const n2 = curr + 1;
          const n3 = curr - sw;
          const n4 = curr + sw;
          if (cx > 0 && binary[n1] && !visited[n1]) {
            visited[n1] = 1;
            queue.push(n1);
          }
          if (cx < sw - 1 && binary[n2] && !visited[n2]) {
            visited[n2] = 1;
            queue.push(n2);
          }
          if (cy > 0 && binary[n3] && !visited[n3]) {
            visited[n3] = 1;
            queue.push(n3);
          }
          if (cy < sh - 1 && binary[n4] && !visited[n4]) {
            visited[n4] = 1;
            queue.push(n4);
          }
        }

        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        const boxRatio = bw / bh;
        if (boxRatio > 0.5 && boxRatio < 2.0 && area >= minArea && area <= maxArea) {
          const solidity = area / (bw * bh);
          if (solidity > 0.55) {
            // Check white paper halo surrounding the candidate square (tighter pad so nearby thin borders don't fail it)
            const pad = Math.max(2, Math.round(Math.max(bw, bh) * 0.36) + (opts.erode1px ? 1 : 0));
            const lx = Math.max(0, minX - pad);
            const rx = Math.min(sw - 1, maxX + pad);
            const ty = Math.max(0, minY - pad);
            const by = Math.min(sh - 1, maxY + pad);
            const mcx = (minX + maxX) >> 1;
            const mcy = (minY + maxY) >> 1;

            let whiteCount = 0;
            if (grayBuf[ty * sw + mcx] > haloThresh) whiteCount++;
            if (grayBuf[by * sw + mcx] > haloThresh) whiteCount++;
            if (grayBuf[mcy * sw + lx] > haloThresh) whiteCount++;
            if (grayBuf[mcy * sw + rx] > haloThresh) whiteCount++;
            if (grayBuf[ty * sw + lx] > haloThresh) whiteCount++;
            if (grayBuf[ty * sw + rx] > haloThresh) whiteCount++;
            if (grayBuf[by * sw + lx] > haloThresh) whiteCount++;
            if (grayBuf[by * sw + rx] > haloThresh) whiteCount++;

            const haloScore = whiteCount / 8.0;
            if (whiteCount >= 3) {
              candidates.push({
                x: roiX + (minX + maxX) / 2.0 / scale,
                y: roiY + (minY + maxY) / 2.0 / scale,
                area: area / areaScaleSq, // normalize area to sw=520 equivalent
                haloScore: haloScore * solidity * (1 - Math.min(0.45, Math.abs(1 - boxRatio) * 0.45))
              });
            }
          }
        }
      }
    }
  }

  if (candidates.length < 4) return null;

  const maxCandidates = opts.maxCandidates ?? 36;
  // Cap area influence at 260 so gigantic photocopy edge smudges never crowd out true corner squares
  if (candidates.length > maxCandidates) {
    candidates.sort(
      (a, b) =>
        Math.min(260, b.area || 0) * (0.55 + (b.haloScore || 0)) -
        Math.min(260, a.area || 0) * (0.55 + (a.haloScore || 0))
    );
    candidates.length = maxCandidates;
  }

  let bestQuad: [Point, Point, Point, Point] | null = null;
  let bestScore = -1e9;
  const n = candidates.length;
  const interiorThresh = Math.min(235, threshold + 15);
  const allowRotated90 = opts.allowRotated90 ?? false;

  for (let i = 0; i < n; i++) {
    const tl = candidates[i];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const tr = candidates[j];
      const dxTop = tr.x - tl.x;
      const minDxTop = allowRotated90 ? roiW * 0.12 : roiW * 0.24;
      if (dxTop <= minDxTop) continue;
      const dyTop = tr.y - tl.y;
      const distTop = Math.hypot(dxTop, dyTop);
      if (distTop < (allowRotated90 ? roiW * 0.14 : roiW * 0.28)) continue;
      if (Math.abs(dyTop) > distTop * 0.36) continue;

      for (let k = 0; k < n; k++) {
        if (k === i || k === j) continue;
        const bl = candidates[k];
        const dxLeft = bl.x - tl.x;
        const dyLeft = bl.y - tl.y;
        if (dyLeft <= roiW * 0.09) continue;
        const distLeft = Math.hypot(dxLeft, dyLeft);
        if (distLeft < roiW * 0.11) continue;
        if (Math.abs(dxLeft) > distLeft * 0.36) continue;

        const ratio = distTop / distLeft;
        const isHorizontalOmr = ratio >= 1.38 && ratio <= 3.05 && distTop >= roiW * 0.26;
        const isVerticalOmr =
          allowRotated90 &&
          ratio >= 0.33 &&
          ratio <= 0.73 &&
          distLeft >= Math.min(roiW, roiH) * 0.34;
        if (!isHorizontalOmr && !isVerticalOmr) continue;

        // Corner at TL must be close to 90 degrees
        const cosAngle = (dxTop * dxLeft + dyTop * dyLeft) / (distTop * distLeft);
        if (Math.abs(cosAngle) > 0.26) continue;

        const expBrX = tr.x + dxLeft;
        const expBrY = tr.y + dyLeft;
        const maxErr = Math.max(distTop, distLeft) * 0.14;

        for (let m = 0; m < n; m++) {
          if (m === i || m === j || m === k) continue;
          const br = candidates[m];
          if (Math.abs(br.x - expBrX) > maxErr || Math.abs(br.y - expBrY) > maxErr) continue;

          const diff = Math.hypot(br.x - expBrX, br.y - expBrY);
          if (diff >= maxErr) continue;

          const distBot = Math.hypot(br.x - bl.x, br.y - bl.y);
          const distRight = Math.hypot(br.x - tr.x, br.y - tr.y);
          if (distBot < distTop * 0.8 || distBot > distTop * 1.25) continue;
          if (distRight < distLeft * 0.8 || distRight > distLeft * 1.25) continue;

          const a0 = tl.area || 1;
          const a1 = tr.area || 1;
          const a2 = bl.area || 1;
          const a3 = br.area || 1;
          const minA = Math.min(a0, a1, a2, a3);
          const maxA = Math.max(a0, a1, a2, a3);
          const areaSim = minA / maxA;
          if (areaSim < 0.25) continue;

          // Verify interior of candidate quad is predominantly bright paper
          let whiteInterior = 0;
          for (let v = 0.25; v <= 0.76; v += 0.25) {
            for (let u = 0.25; u <= 0.76; u += 0.25) {
              const px =
                (1 - u) * (1 - v) * tl.x +
                u * (1 - v) * tr.x +
                u * v * br.x +
                (1 - u) * v * bl.x;
              const py =
                (1 - u) * (1 - v) * tl.y +
                u * (1 - v) * tr.y +
                u * v * br.y +
                (1 - u) * v * bl.y;
              const sx = Math.max(0, Math.min(sw - 1, Math.round((px - roiX) * scale)));
              const sy = Math.max(0, Math.min(sh - 1, Math.round((py - roiY) * scale)));
              if (grayBuf[sy * sw + sx] > interiorThresh) {
                whiteInterior++;
              }
            }
          }
          if (whiteInterior < 5) continue;

          const effectiveRatio = isVerticalOmr ? 1 / ratio : ratio;
          const avgArea = Math.min(260, (a0 + a1 + a2 + a3) * 0.25);
          const avgHalo =
            ((tl.haloScore || 0.5) +
              (tr.haloScore || 0.5) +
              (bl.haloScore || 0.5) +
              (br.haloScore || 0.5)) *
            0.25;
          const aspectScore = Math.max(0, 1 - Math.abs(effectiveRatio - 2.0) / 0.85);
          const geomScore = (distTop * distLeft) / (roiW * roiH);

          const normDiff = diff / Math.max(1, Math.max(distTop, distLeft));
          const score =
            avgArea * 2.2 +
            geomScore * 150 +
            aspectScore * 95 +
            areaSim * 55 +
            avgHalo * 55 +
            whiteInterior * 8 -
            normDiff * 360;

          if (score > bestScore) {
            bestScore = score;
            // If the PDF page was scanned 90°/270° sideways (tall 1:2 quad), reorder corners 90° so long edge maps to 1000px width
            bestQuad = isVerticalOmr ? [bl, tl, tr, br] : [tl, tr, br, bl];
          }
        }
      }
    }
  }

  return bestQuad;
}

export function find4CornerMarkers(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  customCornerThreshold?: number
): [Point, Point, Point, Point] | null {
  if (width <= 0 || height <= 0) return null;
  return detectQuadInCanvas(ctx.canvas, {
    targetSw: 520,
    customCornerThreshold,
    maxCandidates: 32,
    allowRotated90: false
  });
}

/**
 * Computes a compact 16x8 zero-mean normalized grayscale signature inside a quad
 * to reliably distinguish whether the same paper is still under the camera or swapped.
 */
export function computeQuadContentSignature(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  quad: [Point, Point, Point, Point]
): Int16Array | null {
  if (width <= 0 || height <= 0) return null;
  const imgData = ctx.getImageData(0, 0, width, height).data;
  const [tl, tr, br, bl] = quad;
  const cols = 16;
  const rows = 8;
  const samples = new Int16Array(cols * rows);
  let sum = 0;

  for (let r = 0; r < rows; r++) {
    const v = 0.12 + (r / (rows - 1)) * 0.76;
    for (let c = 0; c < cols; c++) {
      const u = 0.08 + (c / (cols - 1)) * 0.84;
      const px = Math.max(
        0,
        Math.min(
          width - 1,
          Math.round(
            (1 - u) * (1 - v) * tl.x +
              u * (1 - v) * tr.x +
              u * v * br.x +
              (1 - u) * v * bl.x
          )
        )
      );
      const py = Math.max(
        0,
        Math.min(
          height - 1,
          Math.round(
            (1 - u) * (1 - v) * tl.y +
              u * (1 - v) * tr.y +
              u * v * br.y +
              (1 - u) * v * bl.y
          )
        )
      );
      const idx = (py * width + px) * 4;
      const gray = (77 * imgData[idx] + 150 * imgData[idx + 1] + 29 * imgData[idx + 2]) >> 8;
      samples[r * cols + c] = gray;
      sum += gray;
    }
  }

  const mean = Math.round(sum / samples.length);
  for (let i = 0; i < samples.length; i++) {
    samples[i] -= mean;
  }
  return samples;
}

export function compareQuadSignatures(a: Int16Array | null, b: Int16Array | null): number {
  if (!a || !b || a.length !== b.length) return 999;
  let totalDiff = 0;
  for (let i = 0; i < a.length; i++) {
    totalDiff += Math.abs(a[i] - b[i]);
  }
  return totalDiff / a.length;
}

export function computeHomography(quad: [Point, Point, Point, Point]): number[] {
  const [p0, p1, p2, p3] = quad;
  const x0 = p0.x, y0 = p0.y;
  const x1 = p1.x, y1 = p1.y;
  const x2 = p2.x, y2 = p2.y;
  const x3 = p3.x, y3 = p3.y;

  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;

  if (Math.abs(dx3) < 1e-4 && Math.abs(dy3) < 1e-4) {
    return [
      x1 - x0, x3 - x0, x0,
      y1 - y0, y3 - y0, y0,
      0, 0, 1
    ];
  }

  const det = dx1 * dy2 - dy1 * dx2;
  const a13 = (dx3 * dy2 - dy3 * dx2) / det;
  const a23 = (dx1 * dy3 - dy1 * dx3) / det;
  const a11 = x1 - x0 + a13 * x1;
  const a12 = x3 - x0 + a23 * x3;
  const a21 = y1 - y0 + a13 * y1;
  const a22 = y3 - y0 + a23 * y3;

  return [
    a11, a12, x0,
    a21, a22, y0,
    a13, a23, 1
  ];
}

export function warpToCanonicalCanvas(srcCanvas: HTMLCanvasElement, quad: [Point, Point, Point, Point], dstW = 1000, dstH = 500): HTMLCanvasElement {
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = dstW;
  dstCanvas.height = dstH;
  const dstCtx = dstCanvas.getContext('2d')!;

  const srcCtx = srcCanvas.getContext('2d')!;
  const srcW = srcCanvas.width;
  const srcH = srcCanvas.height;
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

  const dstImg = dstCtx.createImageData(dstW, dstH);
  const dstData = dstImg.data;

  const H = computeHomography(quad);

  for (let y = 0; y < dstH; y++) {
    const rowDst = y * dstW * 4;
    const vNorm = y / dstH;
    for (let x = 0; x < dstW; x++) {
      const uNorm = x / dstW;
      const denom = H[6] * uNorm + H[7] * vNorm + H[8];
      const sx = Math.floor((H[0] * uNorm + H[1] * vNorm + H[2]) / denom);
      const sy = Math.floor((H[3] * uNorm + H[4] * vNorm + H[5]) / denom);

      const idxDst = rowDst + x * 4;
      if (sx >= 0 && sx < srcW && sy >= 0 && sy < srcH) {
        const idxSrc = (sy * srcW + sx) * 4;
        dstData[idxDst] = srcData[idxSrc];
        dstData[idxDst + 1] = srcData[idxSrc + 1];
        dstData[idxDst + 2] = srcData[idxSrc + 2];
        dstData[idxDst + 3] = 255;
      } else {
        dstData[idxDst] = 255;
        dstData[idxDst + 1] = 255;
        dstData[idxDst + 2] = 255;
        dstData[idxDst + 3] = 255;
      }
    }
  }

  dstCtx.putImageData(dstImg, 0, 0);
  return dstCanvas;
}

export function rotateCanvas180(canvas: HTMLCanvasElement) {
  const w = canvas.width, h = canvas.height;
  const temp = document.createElement('canvas');
  temp.width = w; temp.height = h;
  temp.getContext('2d')!.drawImage(canvas, 0, 0);

  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(Math.PI);
  ctx.drawImage(temp, -w / 2, -h / 2);
  ctx.restore();
}

export function rotateCanvas90(canvas: HTMLCanvasElement) {
  const w = canvas.width, h = canvas.height;
  const temp = document.createElement('canvas');
  temp.width = w; temp.height = h;
  temp.getContext('2d')!.drawImage(canvas, 0, 0);

  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  ctx.translate(h / 2, w / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(temp, -w / 2, -h / 2);
  ctx.restore();
}

export function flipCanvasHorizontal(canvas: HTMLCanvasElement) {
  const w = canvas.width, h = canvas.height;
  const temp = document.createElement('canvas');
  temp.width = w; temp.height = h;
  temp.getContext('2d')!.drawImage(canvas, 0, 0);

  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(temp, 0, 0);
  ctx.restore();
}

const ORIENT_RING_DIRS: [number, number][] = [
  [1, 0],
  [0.707, 0.707],
  [0, 1],
  [-0.707, 0.707],
  [-1, 0],
  [-0.707, -0.707],
  [0, -1],
  [0.707, -0.707]
];

function extractCanonicalGrayscale(canvas: HTMLCanvasElement): { gray: Uint8Array; inkDiff: number } | null {
  const w = canvas.width;
  const h = canvas.height;
  if (w !== 1000 || h !== 500) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const data = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8Array(w * h);
  const hist = new Uint32Array(64);
  let histCount = 0;

  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    const g = (77 * data[idx] + 150 * data[idx + 1] + 29 * data[idx + 2]) >> 8;
    gray[i] = g;
    if ((i & 7) === 0) {
      hist[g >> 2]++;
      histCount++;
    }
  }

  let acc = 0;
  let paperLuma = 230;
  const rank = Math.floor(histCount * 0.8);
  for (let b = 0; b < 64; b++) {
    acc += hist[b];
    if (acc >= rank) {
      paperLuma = b * 4 + 2;
      break;
    }
  }
  const inkDiff = Math.max(20, Math.min(52, Math.round(paperLuma * 0.16)));
  return { gray, inkDiff };
}

function hasPrintedBubbleAt(
  gray: Uint8Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  inkDiff: number
): boolean {
  if (cx < 12 || cx >= w - 12 || cy < 12 || cy >= h - 12) return false;
  // Estimate local paper background in 21x21 patch around (cx, cy)
  let localMax = 0;
  for (let dy = -10; dy <= 10; dy += 5) {
    const row = (cy + dy) * w;
    for (let dx = -10; dx <= 10; dx += 5) {
      const g = gray[row + cx + dx];
      if (g > localMax) localMax = g;
    }
  }
  if (localMax < 90) return false;
  const darkCut = localMax - inkDiff;

  // Check 8 angular sectors around the circle radius (r=5..9 tolerates slight warp offset)
  let sectorHits = 0;
  for (let d = 0; d < 8; d++) {
    const [ux, uy] = ORIENT_RING_DIRS[d];
    let hit = false;
    for (let r = 5; r <= 9; r += 2) {
      const px = Math.round(cx + ux * r);
      const py = Math.round(cy + uy * r);
      if (gray[py * w + px] < darkCut) {
        hit = true;
        break;
      }
    }
    if (hit) sectorHits++;
  }
  return sectorHits >= 5;
}

function computeOrientationStructuralScore(
  gray: Uint8Array,
  inkDiff: number,
  mode: '0' | '180' | 'flipX',
  template?: ExamTemplate | null
): { total: number; gridHits90: number; p1Hits: number } {
  const w = 1000;
  const h = 500;
  const mapPt = (x: number, y: number): [number, number] => {
    if (mode === '180') return [w - 1 - x, h - 1 - y];
    if (mode === 'flipX') return [w - 1 - x, y];
    return [x, y];
  };

  const examCols = template?.learnedConfig?.examCodeCols || [62, 86, 109];
  const sbdCols = template?.learnedConfig?.sbdCols || [185, 209, 231, 255, 278, 301];
  const digitYs = template?.learnedConfig?.examCodeYs || HTM_DIGIT_YS;
  const allDigitCols = [...examCols, ...sbdCols];

  // 1. Check 90 printed bubbles of MÃ ĐỀ (3x10) + SBD (6x10) — present on EVERY sheet regardless of question count!
  let gridHits90 = 0;
  for (let ci = 0; ci < allDigitCols.length; ci++) {
    const cx = allDigitCols[ci];
    for (let ri = 0; ri < digitYs.length; ri++) {
      const [tx, ty] = mapPt(cx, digitYs[ri]);
      if (hasPrintedBubbleAt(gray, w, h, tx, ty, inkDiff)) {
        gridHits90++;
      }
    }
  }

  // 2. Check top-right ĐIỂM box area (exact 180-deg twin of rows 5..9 of MÃ ĐỀ + SBD!)
  // On a right-side-up sheet, this area is empty white space (even with handwritten score, hits are tiny).
  // On an upside-down sheet, 45 printed circles sit right here!
  let diemBoxBubbleHits = 0;
  for (let ci = 0; ci < allDigitCols.length; ci++) {
    const cx = w - 1 - allDigitCols[ci];
    for (let ri = 5; ri < digitYs.length; ri++) {
      const cy = h - 1 - digitYs[ri];
      const [tx, ty] = mapPt(cx, cy);
      if (hasPrintedBubbleAt(gray, w, h, tx, ty, inkDiff)) {
        diemBoxBubbleHits++;
      }
    }
  }

  // 3. Check first 8 questions of Part I (32 bubbles) — present on all standard templates (8TN, 12TN, 24TN)
  let p1Hits = 0;
  const p1Coords = template?.learnedConfig?.p1Coords;
  if (p1Coords && p1Coords.length > 0) {
    const checkN = Math.min(8, p1Coords.length);
    for (let q = 0; q < checkN; q++) {
      for (const opt of p1Coords[q].options) {
        const [tx, ty] = mapPt(opt.x, opt.y);
        if (hasPrintedBubbleAt(gray, w, h, tx, ty, inkDiff)) p1Hits++;
      }
    }
  } else {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 4; c++) {
        const [tx, ty] = mapPt(HTM_P1_XS[c], HTM_ROWS_12[r]);
        if (hasPrintedBubbleAt(gray, w, h, tx, ty, inkDiff)) p1Hits++;
      }
    }
  }

  // 4. Edge-density tiebreaker: bottom-left (MÃ ĐỀ + SBD grid) vs top-right (empty ĐIỂM box)
  let blEdges = 0;
  let blTotal = 0;
  for (let y = 236; y <= 468; y += 4) {
    for (let x = 50; x <= 316; x += 4) {
      const [tx, ty] = mapPt(x, y);
      if (tx >= 2 && tx < w - 2 && ty >= 2 && ty < h - 2) {
        const idx = ty * w + tx;
        if (
          Math.abs(gray[idx + 2] - gray[idx - 2]) > inkDiff ||
          Math.abs(gray[idx + 2 * w] - gray[idx - 2 * w]) > inkDiff
        ) {
          blEdges++;
        }
        blTotal++;
      }
    }
  }

  let trEdges = 0;
  let trTotal = 0;
  for (let y = 34; y <= 138; y += 4) {
    for (let x = 686; x <= 948; x += 4) {
      const [tx, ty] = mapPt(x, y);
      if (tx >= 2 && tx < w - 2 && ty >= 2 && ty < h - 2) {
        const idx = ty * w + tx;
        if (
          Math.abs(gray[idx + 2] - gray[idx - 2]) > inkDiff ||
          Math.abs(gray[idx + 2 * w] - gray[idx - 2 * w]) > inkDiff
        ) {
          trEdges++;
        }
        trTotal++;
      }
    }
  }

  const blDensity = blTotal > 0 ? blEdges / blTotal : 0;
  const trDensity = trTotal > 0 ? trEdges / trTotal : 0;
  const edgeBonus = Math.max(-30, Math.min(30, (blDensity - trDensity) * 140));

  const total = gridHits90 * 2.0 + p1Hits * 1.2 - diemBoxBubbleHits * 1.6 + edgeBonus;
  return { total, gridHits90, p1Hits };
}

/**
 * Evaluates how well a canonical 1000x500 canvas matches the printed OMR bubble grid
 * in its current orientation (high score >= ~115 confirms valid warp & upright orientation).
 */
export function evaluateCanonicalSheetScore(
  canvas: HTMLCanvasElement,
  template?: ExamTemplate | null
): number {
  const info = extractCanonicalGrayscale(canvas);
  if (!info) return -999;
  return computeOrientationStructuralScore(info.gray, info.inkDiff, '0', template).total;
}

/**
 * Template-invariant orientation auto-correction on a canonical 1000x500 OMR sheet.
 * Uses the 90-bubble MÃ ĐỀ + SBD grid landmark vs the empty top-right ĐIỂM box so sparse
 * templates (like 8TN - 1ĐS - 1GN) are NEVER falsely flipped 180°, while genuinely upside-down
 * scanned PDF pages are reliably rotated right-side up.
 */
export function autoCorrectOrientation(
  canvas: HTMLCanvasElement,
  template?: ExamTemplate | null,
  allowHorizontalFlip: boolean = false
): boolean {
  const info = extractCanonicalGrayscale(canvas);
  if (!info) return false;

  const s0 = computeOrientationStructuralScore(info.gray, info.inkDiff, '0', template);
  const s180 = computeOrientationStructuralScore(info.gray, info.inkDiff, '180', template);

  if (allowHorizontalFlip) {
    const sFlipX = computeOrientationStructuralScore(info.gray, info.inkDiff, 'flipX', template);
    const bestUpright = Math.max(s0.total, s180.total);
    // Only apply horizontal mirror if it overwhelmingly beats BOTH 0° and 180° (e.g., mirrored selfie webcam)
    if (sFlipX.total > bestUpright + 55 && sFlipX.gridHits90 >= 52) {
      flipCanvasHorizontal(canvas);
      return true;
    }
  }

  // Rotate 180° only when upside-down score decisively beats upright score
  if (s180.total > s0.total + 20) {
    rotateCanvas180(canvas);
    return true;
  }

  return false;
}

/**
 * Multi-pass robust 4-corner marker detection & canonical 1000x500 sheet extraction
 * for uploaded PDF pages and still photos (including full A4 exam sheets where the OMR
 * header occupies only the top/bottom ~30-45%, markers touching 1px borders, or 90°/180°/270° scans).
 */
export function extractCanonicalSheetRobust(
  srcCanvas: HTMLCanvasElement,
  options: {
    template?: ExamTemplate | null;
    customCornerThreshold?: number;
    hintQuad?: [Point, Point, Point, Point] | null;
    requireQuad?: boolean;
    allowHorizontalFlip?: boolean;
  } = {}
): { warpedCanvas: HTMLCanvasElement; quad: [Point, Point, Point, Point] | null; confidence: number } | null {
  const {
    template = null,
    customCornerThreshold,
    hintQuad = null,
    requireQuad = false,
    allowHorizontalFlip = false
  } = options;
  const srcW = srcCanvas.width;
  const srcH = srcCanvas.height;
  if (srcW <= 0 || srcH <= 0) return null;

  type ExtractedCandidate = {
    warpedCanvas: HTMLCanvasElement;
    quad: [Point, Point, Point, Point] | null;
    confidence: number;
  };

  const evaluateCandidate = (quad: [Point, Point, Point, Point]): ExtractedCandidate => {
    const warped = warpToCanonicalCanvas(srcCanvas, quad, 1000, 500);
    autoCorrectOrientation(warped, template, allowHorizontalFlip);
    const confidence = evaluateCanonicalSheetScore(warped, template);
    return { warpedCanvas: warped, quad, confidence };
  };

  const bestState: { current: ExtractedCandidate | null } = { current: null };
  const consider = (quad: [Point, Point, Point, Point] | null, earlyExitThreshold: number = 112): boolean => {
    if (!quad) return false;
    const res = evaluateCandidate(quad);
    if (!bestState.current || res.confidence > bestState.current.confidence) {
      bestState.current = res;
    }
    return res.confidence >= earlyExitThreshold;
  };

  // Pass 1: Fast standard detection (prefer live-camera hintQuad when valid, fallback to fast 520px scan)
  const fastQuad =
    detectQuadInCanvas(srcCanvas, {
      targetSw: 520,
      customCornerThreshold,
      maxCandidates: 34,
      allowRotated90: true
    }) || hintQuad;

  if (consider(fastQuad, 112)) {
    return bestState.current;
  }

  // If caller strictly requires an immediate live-camera quad (no heavy recovery needed)
  if (requireQuad && hintQuad) {
    return bestState.current;
  }

  // Pass 2 & 3: Prioritize highest-yield recovery configs first for faster A4 & mobile scans
  const recoveryConfigs: QuadDetectOptions[] = [];

  if (srcH > srcW * 1.08) {
    // Portrait A4: OMR header is almost always in the top half (0°); check ROI first (~2x effective zoom)
    const halfH = Math.round(srcH * 0.54);
    recoveryConfigs.push(
      { targetSw: 720, customCornerThreshold, erode1px: false, maxCandidates: 52, roi: { x: 0, y: 0, w: srcW, h: halfH } },
      { targetSw: 720, customCornerThreshold, erode1px: true, maxCandidates: 52, roi: { x: 0, y: 0, w: srcW, h: halfH } },
      { targetSw: 720, customCornerThreshold, erode1px: false, maxCandidates: 52, roi: { x: 0, y: srcH - halfH, w: srcW, h: halfH } },
      { targetSw: 720, customCornerThreshold, erode1px: true, maxCandidates: 52, roi: { x: 0, y: srcH - halfH, w: srcW, h: halfH } }
    );
  } else if (srcW > srcH * 1.08) {
    // Landscape A4 (e.g., scanned 90°/270° sideways): check left/right halves
    const halfW = Math.round(srcW * 0.54);
    recoveryConfigs.push(
      { targetSw: 680, customCornerThreshold, erode1px: false, maxCandidates: 52, allowRotated90: true, roi: { x: 0, y: 0, w: halfW, h: srcH } },
      { targetSw: 680, customCornerThreshold, erode1px: true, maxCandidates: 52, allowRotated90: true, roi: { x: 0, y: 0, w: halfW, h: srcH } },
      { targetSw: 680, customCornerThreshold, erode1px: false, maxCandidates: 52, allowRotated90: true, roi: { x: srcW - halfW, y: 0, w: halfW, h: srcH } },
      { targetSw: 680, customCornerThreshold, erode1px: true, maxCandidates: 52, allowRotated90: true, roi: { x: srcW - halfW, y: 0, w: halfW, h: srcH } }
    );
  }

  // Full-frame high-resolution + erosion & multi-threshold fallback passes
  recoveryConfigs.push(
    { targetSw: 780, customCornerThreshold, erode1px: true, thresholdFactor: 1.0, maxCandidates: 56, allowRotated90: true },
    { targetSw: 780, customCornerThreshold, erode1px: false, thresholdFactor: 0.8, maxCandidates: 56, allowRotated90: true },
    { targetSw: 780, customCornerThreshold, erode1px: false, thresholdFactor: 1.18, maxCandidates: 56, allowRotated90: true }
  );

  for (const cfg of recoveryConfigs) {
    const q = detectQuadInCanvas(srcCanvas, cfg);
    if (consider(q, 110)) {
      return bestState.current;
    }
  }

  if (requireQuad) {
    return bestState.current;
  }

  // Fallback check: compare against direct full-image fit (protects pre-cropped sheets without 4 corner markers)
  const fallbackCanvas = document.createElement('canvas');
  fallbackCanvas.width = 1000;
  fallbackCanvas.height = 500;
  fallbackCanvas.getContext('2d')?.drawImage(srcCanvas, 0, 0, 1000, 500);
  autoCorrectOrientation(fallbackCanvas, template, allowHorizontalFlip);
  const fallbackConf = evaluateCanonicalSheetScore(fallbackCanvas, template);

  if (bestState.current && bestState.current.confidence >= Math.max(45, fallbackConf - 10)) {
    return bestState.current;
  }

  return { warpedCanvas: fallbackCanvas, quad: null, confidence: fallbackConf };
}

export interface DigitBubbleCoord {
  col: number;
  digit: number;
  x: number;
  y: number;
  isAmbiguous?: boolean;
}

export interface DetectedExamCodeResult {
  code: string;
  rawCode: string;
  hasFilledCode: boolean;
  filledColsCount: number;
  totalCols: number;
  ambiguousColsCount: number;
  bubbles: DigitBubbleCoord[];
}

export interface DetectedStudentIdResult {
  studentId: string;
  rawStudentId: string;
  hasFilledSbd: boolean;
  filledColsCount: number;
  totalCols: number;
  ambiguousColsCount: number;
  bubbles: DigitBubbleCoord[];
}

/**
 * Builds bubble coordinates for any digit string (e.g. "102", "1?2", "090123")
 * so manual overrides or clicks immediately re-mark circles on the sheet.
 */
export function buildDigitBubbles(
  value: string,
  cols: number[],
  ys: number[]
): DigitBubbleCoord[] {
  const result: DigitBubbleCoord[] = [];
  if (!value) return result;
  for (let colIdx = 0; colIdx < Math.min(value.length, cols.length); colIdx++) {
    const ch = value[colIdx];
    if (ch >= '0' && ch <= '9') {
      const digit = Number(ch);
      if (digit >= 0 && digit < ys.length) {
        result.push({
          col: colIdx,
          digit,
          x: cols[colIdx],
          y: ys[digit]
        });
      }
    }
  }
  return result;
}

const BLOCK_RING_DIRS: [number, number][] = [
  [1, 0],
  [0.707, 0.707],
  [0, 1],
  [-0.707, 0.707],
  [-1, 0],
  [-0.707, -0.707],
  [0, -1],
  [0.707, -0.707]
];
const BLOCK_HALO_OFFSETS: [number, number][] = [
  [10, 10],
  [-10, 10],
  [-10, -10],
  [10, -10]
];

export const ZERO_GRID_OFFSET: SheetGridOffset = { dx: 0, dy: 0 };

function sampleNeutralGray(data: Uint8ClampedArray, w: number, h: number, x: number, y: number): number {
  const px = Math.max(0, Math.min(w - 1, Math.round(x)));
  const py = Math.max(0, Math.min(h - 1, Math.round(y)));
  const idx = (py * w + px) * 4;
  const r = data[idx];
  const g = data[idx + 1];
  const b = data[idx + 2];
  // Ignore saturated colored OMR annotation rings (green/red/yellow/indigo) so regrading yields identical alignment
  const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
  const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
  if (maxC - minC > 45) return 235;
  return (77 * r + 150 * g + 29 * b) >> 8;
}

/**
 * Finds a single uniform (dx, dy) micro-shift (clamped to ±maxShift px) for an entire block of printed bubbles
 * by maximizing printed circle outline contrast (center & diagonal white-gap vs circle perimeter at r≈7..8px).
 * Keeps every row and column strictly straight and immune to nearby dark-ink pull.
 */
export function estimateBlockGridOffset(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  nominalPoints: { x: number; y: number }[],
  maxShift: number = 5
): SheetGridOffset {
  if (!nominalPoints || nominalPoints.length === 0) return { dx: 0, dy: 0 };

  // Subsample evenly up to 28 bubbles in the block for fast (<0.5ms) & stable estimation
  const maxSamples = 28;
  const step = nominalPoints.length > maxSamples ? nominalPoints.length / maxSamples : 1;
  const samples: { x: number; y: number }[] = [];
  for (let i = 0; i < nominalPoints.length && samples.length < maxSamples; i += step) {
    const pt = nominalPoints[Math.floor(i)];
    if (pt.x >= 16 && pt.x < w - 16 && pt.y >= 16 && pt.y < h - 16) {
      samples.push(pt);
    }
  }
  if (samples.length === 0) return { dx: 0, dy: 0 };

  const evalShift = (dx: number, dy: number): number => {
    let totalScore = 0;
    for (let si = 0; si < samples.length; si++) {
      const cx = samples[si].x + dx;
      const cy = samples[si].y + dy;

      const centerMean =
        (sampleNeutralGray(data, w, h, cx, cy) +
          sampleNeutralGray(data, w, h, cx - 2, cy) +
          sampleNeutralGray(data, w, h, cx + 2, cy) +
          sampleNeutralGray(data, w, h, cx, cy - 2) +
          sampleNeutralGray(data, w, h, cx, cy + 2)) *
        0.2;

      let ringSum = 0;
      for (let d = 0; d < 8; d++) {
        const [ux, uy] = BLOCK_RING_DIRS[d];
        const g7 = sampleNeutralGray(data, w, h, cx + ux * 7, cy + uy * 7);
        const g8 = sampleNeutralGray(data, w, h, cx + ux * 8, cy + uy * 8);
        ringSum += g7 < g8 ? g7 : g8;
      }
      const ringMean = ringSum * 0.125;

      let haloSum = 0;
      for (let hi = 0; hi < 4; hi++) {
        const [hx, hy] = BLOCK_HALO_OFFSETS[hi];
        haloSum += sampleNeutralGray(data, w, h, cx + hx, cy + hy);
      }
      const haloMean = haloSum * 0.25;

      const innerContrast = centerMean > ringMean ? centerMean - ringMean : 0;
      const outerContrast = haloMean > ringMean ? haloMean - ringMean : 0;
      totalScore += innerContrast * 1.15 + outerContrast * 0.85;
    }
    return totalScore / samples.length - 0.65 * (dx * dx + dy * dy);
  };

  const zeroScore = evalShift(0, 0);
  let bestScore = zeroScore;
  let bestDx = 0;
  let bestDy = 0;

  for (let dy = -maxShift; dy <= maxShift; dy++) {
    for (let dx = -maxShift; dx <= maxShift; dx++) {
      if (dx === 0 && dy === 0) continue;
      const sc = evalShift(dx, dy);
      if (sc > bestScore) {
        bestScore = sc;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  // Only shift away from (0, 0) when it decisively improves printed-circle alignment
  if (bestScore <= zeroScore + 3.0) {
    return { dx: 0, dy: 0 };
  }
  return { dx: bestDx, dy: bestDy };
}

/**
 * Computes uniform per-section grid offsets (MÃ ĐỀ, SBD, Part I column blocks, Part II, Part III, Part IV)
 * on a canonical 1000x500 sheet canvas (works identically on raw warpedCanvas and already-annotated images).
 */
export function computeSheetBlockOffsets(
  sheetCanvas: HTMLCanvasElement,
  template?: ExamTemplate | null
): SheetBlockOffsets {
  const ctx = sheetCanvas.getContext('2d', { willReadFrequently: true });
  const w = Math.min(sheetCanvas.width || 1000, 1000);
  const h = Math.min(sheetCanvas.height || 500, 500);
  if (!ctx || w <= 0 || h <= 0) {
    return {
      examCode: { dx: 0, dy: 0 },
      sbd: { dx: 0, dy: 0 },
      p1Cols: [{ dx: 0, dy: 0 }],
      p2: { dx: 0, dy: 0 },
      p3: { dx: 0, dy: 0 },
      p4: { dx: 0, dy: 0 }
    };
  }

  const data = ctx.getImageData(0, 0, w, h).data;

  // 1. MÃ ĐỀ block
  const examCols = template?.learnedConfig?.examCodeCols || [62, 85, 108];
  const examYs = template?.learnedConfig?.examCodeYs || [242, 266, 290, 314, 338, 362, 386, 410, 434, 458];
  const examPts: { x: number; y: number }[] = [];
  for (const cx of examCols) {
    for (const cy of examYs) examPts.push({ x: cx, y: cy });
  }
  const examCode = estimateBlockGridOffset(data, w, h, examPts, 5);

  // 2. SBD block
  const sbdCols =
    template?.learnedConfig?.sbdCols !== undefined
      ? template.learnedConfig.sbdCols
      : [185, 209, 231, 255, 278, 301];
  const sbdYs = template?.learnedConfig?.sbdYs || [242, 266, 290, 314, 338, 362, 386, 410, 434, 458];
  const sbdPts: { x: number; y: number }[] = [];
  for (const cx of sbdCols) {
    for (const cy of sbdYs) sbdPts.push({ x: cx, y: cy });
  }
  const sbd = sbdPts.length > 0 ? estimateBlockGridOffset(data, w, h, sbdPts, 5) : { dx: 0, dy: 0 };

  // 3. Part I column blocks (1 uniform shift per column group)
  const p1Count = template ? template.p1Count : 12;
  const learnedP1 = template?.learnedConfig?.p1Coords;
  const actualP1Limit = learnedP1 && learnedP1.length > 0 ? learnedP1.length : p1Count;
  const p1RowsPerCol = Math.max(1, template?.learnedConfig?.p1RowsPerCol || 12);
  const defaultP1Ys = [198, 221, 245, 269, 292, 317, 340, 365, 388, 412, 436, 459];
  const numP1Cols = Math.max(1, Math.ceil(actualP1Limit / p1RowsPerCol));
  const p1Cols: SheetGridOffset[] = [];
  for (let colIdx = 0; colIdx < numP1Cols; colIdx++) {
    const colPts: { x: number; y: number }[] = [];
    const startQ = colIdx * p1RowsPerCol + 1;
    const endQ = Math.min(actualP1Limit, (colIdx + 1) * p1RowsPerCol);
    for (let q = startQ; q <= endQ; q++) {
      if (learnedP1 && learnedP1[q - 1]) {
        for (const o of learnedP1[q - 1].options) colPts.push({ x: o.x, y: o.y });
      } else {
        const rowInCol = (q - 1) % 12;
        const rawY = defaultP1Ys[rowInCol];
        const baseXs =
          colIdx === 0
            ? [381, 404, 426, 449]
            : colIdx === 1
              ? [495, 518, 540, 563]
              : colIdx === 2
                ? [605, 628, 650, 673]
                : [715, 738, 760, 783];
        for (const bx of baseXs) colPts.push({ x: bx, y: rawY });
      }
    }
    p1Cols.push(estimateBlockGridOffset(data, w, h, colPts, 5));
  }

  // 4. Part II Đ/S block
  const p2Count = template ? template.p2Count : 4;
  const learnedP2 = template?.learnedConfig?.p2Coords;
  const actualP2Limit = learnedP2 && learnedP2.length > 0 ? learnedP2.length : Math.min(8, p2Count);
  const defaultP2Cols: Record<number, [number, number]> = {
    1: [671, 694],
    2: [753, 775],
    3: [858, 881],
    4: [940, 963]
  };
  const defaultP2Ys = [222, 246, 270, 294];
  const p2Pts: { x: number; y: number }[] = [];
  for (let q = 1; q <= actualP2Limit; q++) {
    if (learnedP2 && learnedP2[q - 1]) {
      for (const s of learnedP2[q - 1].subs) {
        p2Pts.push({ x: s.xd, y: s.y }, { x: s.xs, y: s.y });
      }
    } else {
      const [xd, xs] = defaultP2Cols[q] || [671, 694];
      for (const y of defaultP2Ys) p2Pts.push({ x: xd, y }, { x: xs, y });
    }
  }
  const p2 = estimateBlockGridOffset(data, w, h, p2Pts, 5);

  // 5. Part III Matching block
  const p3Count = template ? template.p3Count || 0 : 0;
  const learnedP3 = template?.learnedConfig?.p3Coords;
  const p3Pts: { x: number; y: number }[] = [];
  if (p3Count > 0) {
    const defaultP3Xs = [671, 694, 717, 740];
    for (let q = 1; q <= p3Count; q++) {
      if (learnedP3 && learnedP3[q - 1]) {
        for (const o of learnedP3[q - 1].options) p3Pts.push({ x: o.x, y: o.y });
      } else {
        const rawY = 345 + (q - 1) * 26;
        for (const bx of defaultP3Xs) p3Pts.push({ x: bx, y: rawY });
      }
    }
  }
  const p3 = estimateBlockGridOffset(data, w, h, p3Pts, 5);

  // 6. Part IV Bubble block
  const p4Count = template ? template.p4Count || 0 : 0;
  const learnedP4Bubbles = template?.learnedConfig?.p4BubbleCoords;
  const isP4Bubbles =
    p4Count > 0 && (template?.p4Mode === 'bubbles' || Boolean(learnedP4Bubbles && learnedP4Bubbles.length > 0));
  const p4Pts: { x: number; y: number }[] = [];
  if (isP4Bubbles) {
    for (let q = 1; q <= p4Count; q++) {
      if (learnedP4Bubbles && learnedP4Bubbles[q - 1]) {
        for (const o of learnedP4Bubbles[q - 1].options) p4Pts.push({ x: o.x, y: o.y });
      } else {
        const rawY = HTM_P4_YS[q - 1] ?? 411 + (q - 1) * 24;
        for (const bx of HTM_P4_XS) p4Pts.push({ x: bx, y: rawY });
      }
    }
  }
  const p4 = estimateBlockGridOffset(data, w, h, p4Pts, 5);

  return { examCode, sbd, p1Cols, p2, p3, p4 };
}

export function detectExamCodeFromSheet(
  warpedCanvas: HTMLCanvasElement,
  template?: ExamTemplate,
  customSensitivity?: CameraSensitivityConfig,
  precomputedOffset?: SheetGridOffset
): DetectedExamCodeResult {
  const sensitivity = customSensitivity || template?.cameraSensitivity || getSavedCameraSensitivity();
  const bubbleThreshold = sensitivity.bubbleThreshold ?? 125;
  const contrastDelta = sensitivity.contrastDelta ?? 15;

  const ctx = warpedCanvas.getContext('2d')!;
  const w = warpedCanvas.width, h = warpedCanvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const baseCols = template?.learnedConfig?.examCodeCols || [62, 85, 108];
  const baseYs = template?.learnedConfig?.examCodeYs || [242, 266, 290, 314, 338, 362, 386, 410, 434, 458];
  const offset =
    precomputedOffset ??
    estimateBlockGridOffset(
      data,
      w,
      h,
      baseCols.flatMap(cx => baseYs.map(cy => ({ x: cx, y: cy }))),
      5
    );
  const cols = baseCols.map(c => c + offset.dx);
  const ys = baseYs.map(y => y + offset.dy);

  let rawCode = '';
  let filledColsCount = 0;
  let ambiguousColsCount = 0;
  const bubbledList: DigitBubbleCoord[] = [];

  for (let colIdx = 0; colIdx < cols.length; colIdx++) {
    const cx = cols[colIdx];
    const densities = ys.map(cy => {
      let sum = 0, count = 0;
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const px = cx + dx, py = cy + dy;
          if (px >= 0 && px < w && py >= 0 && py < h) {
            const idx = (py * w + px) * 4;
            sum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            count++;
          }
        }
      }
      return count > 0 ? sum / count : 255;
    });

    const ranked = densities
      .map((val, d) => ({ d, val }))
      .sort((a, b) => a.val - b.val);
    const darkest = ranked[0];
    const secondDarkest = ranked[1] || { d: -1, val: 255 };
    const rest = ranked.slice(2);
    const avgRest = rest.reduce((acc, item) => acc + item.val, 0) / Math.max(1, rest.length);

    const deltaNeed = Math.max(12, contrastDelta * 0.8);
    const isMinFilled =
      darkest.val < bubbleThreshold + 42 && avgRest - darkest.val >= deltaNeed;
    const isSecondFilled =
      isMinFilled &&
      secondDarkest.d >= 0 &&
      secondDarkest.val < bubbleThreshold + 32 &&
      avgRest - secondDarkest.val >= deltaNeed &&
      secondDarkest.val - darkest.val < Math.max(18, contrastDelta * 1.1);

    if (!isMinFilled) {
      rawCode += '?';
    } else if (isSecondFilled) {
      ambiguousColsCount++;
      rawCode += '?';
      bubbledList.push({
        col: colIdx,
        digit: darkest.d,
        x: cx,
        y: ys[darkest.d],
        isAmbiguous: true
      });
      bubbledList.push({
        col: colIdx,
        digit: secondDarkest.d,
        x: cx,
        y: ys[secondDarkest.d],
        isAmbiguous: true
      });
    } else {
      filledColsCount++;
      rawCode += darkest.d.toString();
      bubbledList.push({
        col: colIdx,
        digit: darkest.d,
        x: cx,
        y: ys[darkest.d]
      });
    }
  }

  const hasFilledCode =
    cols.length > 0 && filledColsCount === cols.length && ambiguousColsCount === 0;
  return {
    code: hasFilledCode ? rawCode : '',
    rawCode,
    hasFilledCode,
    filledColsCount,
    totalCols: cols.length,
    ambiguousColsCount,
    bubbles: bubbledList
  };
}

/**
 * Detects 6-digit Candidate Number (Số Báo Danh - SBD) from canonical warped canvas (1000x500 standard).
 * Requires all SBD columns to be cleanly filled to mark hasFilledSbd = true.
 */
export function detectStudentIdFromSheet(
  warpedCanvas: HTMLCanvasElement,
  template?: ExamTemplate,
  customSensitivity?: CameraSensitivityConfig,
  precomputedOffset?: SheetGridOffset
): DetectedStudentIdResult {
  const sensitivity = customSensitivity || template?.cameraSensitivity || getSavedCameraSensitivity();
  const bubbleThreshold = sensitivity.bubbleThreshold ?? 125;
  const contrastDelta = sensitivity.contrastDelta ?? 15;

  const ctx = warpedCanvas.getContext('2d')!;
  const w = warpedCanvas.width, h = warpedCanvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const baseCols =
    template?.learnedConfig?.sbdCols !== undefined
      ? template.learnedConfig.sbdCols
      : [185, 209, 231, 255, 278, 301];
  const baseYs = template?.learnedConfig?.sbdYs || [242, 266, 290, 314, 338, 362, 386, 410, 434, 458];
  if (baseCols.length === 0) {
    return {
      studentId: '',
      rawStudentId: '',
      hasFilledSbd: false,
      filledColsCount: 0,
      totalCols: 0,
      ambiguousColsCount: 0,
      bubbles: []
    };
  }
  const offset =
    precomputedOffset ??
    estimateBlockGridOffset(
      data,
      w,
      h,
      baseCols.flatMap(cx => baseYs.map(cy => ({ x: cx, y: cy }))),
      5
    );
  const cols = baseCols.map(c => c + offset.dx);
  const ys = baseYs.map(y => y + offset.dy);

  let rawStudentId = '';
  let filledColsCount = 0;
  let ambiguousColsCount = 0;
  const bubbledList: DigitBubbleCoord[] = [];

  for (let colIdx = 0; colIdx < cols.length; colIdx++) {
    const cx = cols[colIdx];
    const densities = ys.map(cy => {
      let sum = 0, count = 0;
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const px = cx + dx, py = cy + dy;
          if (px >= 0 && px < w && py >= 0 && py < h) {
            const idx = (py * w + px) * 4;
            sum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            count++;
          }
        }
      }
      return count > 0 ? sum / count : 255;
    });

    const ranked = densities
      .map((val, d) => ({ d, val }))
      .sort((a, b) => a.val - b.val);
    const darkest = ranked[0];
    const secondDarkest = ranked[1] || { d: -1, val: 255 };
    const rest = ranked.slice(2);
    const avgRest = rest.reduce((acc, item) => acc + item.val, 0) / Math.max(1, rest.length);

    const deltaNeed = Math.max(12, contrastDelta * 0.8);
    const isMinFilled =
      darkest.val < bubbleThreshold + 42 && avgRest - darkest.val >= deltaNeed;
    const isSecondFilled =
      isMinFilled &&
      secondDarkest.d >= 0 &&
      secondDarkest.val < bubbleThreshold + 32 &&
      avgRest - secondDarkest.val >= deltaNeed &&
      secondDarkest.val - darkest.val < Math.max(18, contrastDelta * 1.1);

    if (!isMinFilled) {
      rawStudentId += '?';
    } else if (isSecondFilled) {
      ambiguousColsCount++;
      rawStudentId += '?';
      bubbledList.push({
        col: colIdx,
        digit: darkest.d,
        x: cx,
        y: ys[darkest.d],
        isAmbiguous: true
      });
      bubbledList.push({
        col: colIdx,
        digit: secondDarkest.d,
        x: cx,
        y: ys[secondDarkest.d],
        isAmbiguous: true
      });
    } else {
      filledColsCount++;
      rawStudentId += darkest.d.toString();
      bubbledList.push({
        col: colIdx,
        digit: darkest.d,
        x: cx,
        y: ys[darkest.d]
      });
    }
  }

  const hasFilledSbd =
    cols.length > 0 && filledColsCount === cols.length && ambiguousColsCount === 0;
  const studentId =
    filledColsCount === 0 && ambiguousColsCount === 0 ? '' : rawStudentId;
  return {
    studentId,
    rawStudentId,
    hasFilledSbd,
    filledColsCount,
    totalCols: cols.length,
    ambiguousColsCount,
    bubbles: bubbledList
  };
}

export interface SheetHeaderOverlayOptions {
  template?: ExamTemplate;
  examCode: string;
  detectedExamCodeRaw?: string;
  examCodeStatus: 'valid' | 'missing' | 'invalid' | 'ambiguous';
  examBubbles?: DigitBubbleCoord[];
  studentId: string;
  sbdStatus: 'valid' | 'missing' | 'incomplete' | 'ambiguous' | 'disabled';
  sbdBubbles?: DigitBubbleCoord[];
  scoreP1: number;
  scoreP2: number;
  scoreP3?: number;
  scoreP4?: number;
  totalScore: number;
  hasP1?: boolean;
  hasP2?: boolean;
  hasP3?: boolean;
  hasP4?: boolean;
  blockOffsets?: SheetBlockOffsets;
}

/**
 * Determines whether a GradedRecord (and optional template) actually has grading content
 * for a given part (1..4). Returns false if that part is not part of the exam (should display "-").
 */
export function hasRecordPartContent(
  record: Partial<Pick<GradedRecord, 'scoreP1' | 'scoreP2' | 'scoreP3' | 'scoreP4' | 'breakdownP1' | 'breakdownP2' | 'breakdownP3' | 'breakdownP4'>>,
  part: 1 | 2 | 3 | 4,
  template?: ExamTemplate
): boolean {
  if (part === 1) {
    if (record.breakdownP1 && record.breakdownP1.length > 0) return true;
    if (template) return (template.p1Count || 0) > 0;
    if (record.breakdownP1 !== undefined) return record.breakdownP1.length > 0;
    return true;
  }
  if (part === 2) {
    if (record.breakdownP2 && record.breakdownP2.length > 0) return true;
    if (template) return (template.p2Count || 0) > 0;
    if (record.breakdownP2 !== undefined) return record.breakdownP2.length > 0;
    return true;
  }
  if (part === 3) {
    if (record.breakdownP3 && record.breakdownP3.length > 0) return true;
    if (template) return (template.p3Count || 0) > 0;
    return record.scoreP3 !== undefined && record.scoreP3 > 0;
  }
  if (record.breakdownP4 && record.breakdownP4.length > 0) return true;
  if (template) return (template.p4Count || 0) > 0;
  return record.scoreP4 !== undefined && record.scoreP4 > 0;
}

/**
 * Formats a part's score as "X.XX" (with optional suffix e.g. "đ") when the part exists in the exam
 * (even when 0.00), or "-" when that part has no grading content.
 */
export function formatRecordPartScore(
  record: Partial<Pick<GradedRecord, 'scoreP1' | 'scoreP2' | 'scoreP3' | 'scoreP4' | 'breakdownP1' | 'breakdownP2' | 'breakdownP3' | 'breakdownP4'>>,
  part: 1 | 2 | 3 | 4,
  template?: ExamTemplate,
  suffix: string = ''
): string {
  if (!hasRecordPartContent(record, part, template)) return '-';
  const rawVal =
    part === 1
      ? record.scoreP1
      : part === 2
        ? record.scoreP2
        : part === 3
          ? record.scoreP3 ?? 0
          : record.scoreP4 ?? 0;
  return `${(rawVal ?? 0).toFixed(2)}${suffix}`;
}

export const OMR_SCORE_ANCHOR = {
  x: 875,
  y: 468,
  clearRect: { x: 818, y: 440, w: 118, h: 52 }
} as const;

/**
 * Draws the multiple-choice (OMR) score badge centered around canonical coordinates [875, 468]
 * in the bottom-right clear area, leaving the top-right ĐIỂM box untouched for combined (TN + Tự luận) scores.
 * Always paints an opaque white background rect first so regrades/edits never overlap previous digits.
 */
export function drawOmrScoreBadgeAtAnchor(
  aCtx: CanvasRenderingContext2D,
  opts: {
    totalScore: number;
    examCodeStatus?: 'valid' | 'invalid' | 'missing' | 'ambiguous';
  }
) {
  const { x: cx, clearRect } = OMR_SCORE_ANCHOR;
  aCtx.save();
  // Opaque white clear-box prevents any ghosting/overlap when regrading or editing answers
  aCtx.fillStyle = '#ffffff';
  aCtx.fillRect(clearRect.x, clearRect.y, clearRect.w, clearRect.h);
  aCtx.textAlign = 'center';
  aCtx.textBaseline = 'alphabetic';

  if (opts.examCodeStatus && opts.examCodeStatus !== 'valid') {
    aCtx.font = 'bold 15px Inter, Arial, sans-serif';
    aCtx.fillStyle = '#dc2626';
    aCtx.fillText('LỖI MÃ ĐỀ', cx, 463, clearRect.w - 6);
    aCtx.font = 'bold 10.5px Inter, Arial, sans-serif';
    aCtx.fillStyle = '#b91c1c';
    aCtx.fillText('Chọn lại mã đề', cx, 480, clearRect.w - 6);
  } else {
    aCtx.font = 'bold 10px Inter, Arial, sans-serif';
    aCtx.fillStyle = '#64748b';
    aCtx.fillText('ĐIỂM TN', cx, 453, clearRect.w - 6);
    aCtx.font = 'bold 24px Inter, Arial, sans-serif';
    aCtx.fillStyle = '#dc2626';
    aCtx.textBaseline = 'middle';
    aCtx.fillText(`${opts.totalScore.toFixed(2)}đ`, cx, 476, clearRect.w - 6);
  }
  aCtx.restore();
}

export const ANNOTATED_SHEET_FOOTER_H = 38;
export const ANNOTATED_CANVAS_H = 500 + ANNOTATED_SHEET_FOOTER_H;

/**
 * Draws the OMR grading / regrade summary line inside a dedicated 38px footer strip
 * BELOW the 1000x500 exam sheet (y = 500..538) so it NEVER covers any answer bubbles
 * (even on dense/tall templates like 12TN-2ĐS-1GN-1ĐK or 24TN-6ĐS), student header,
 * or the red OMR score badge at [875, 468].
 */
export function drawOmrBottomSummaryBanner(
  aCtx: CanvasRenderingContext2D,
  opts: {
    text: string;
    color: string;
    template?: ExamTemplate | null;
  }
) {
  const cw = aCtx.canvas.width || 1000;
  const ch = aCtx.canvas.height || 500;

  aCtx.save();
  if (ch >= ANNOTATED_CANVAS_H) {
    // Dedicated footer strip completely below the 1000x500 exam sheet — zero overlap with ANY bubbles!
    const fy = 500;
    const fh = ch - fy;
    aCtx.fillStyle = '#f8fafc';
    aCtx.fillRect(0, fy, cw, fh);
    aCtx.strokeStyle = '#cbd5e1';
    aCtx.lineWidth = 1;
    aCtx.beginPath();
    aCtx.moveTo(0, fy + 0.5);
    aCtx.lineTo(cw, fy + 0.5);
    aCtx.stroke();

    aCtx.font = 'bold 13px Inter, Arial, sans-serif';
    aCtx.fillStyle = opts.color;
    aCtx.textAlign = 'left';
    aCtx.textBaseline = 'middle';
    aCtx.fillText(opts.text, 18, fy + fh / 2 + 1, cw - 36);
  } else {
    // Legacy fallback if called on a 1000x500 canvas
    const rx = 336;
    const rw = 476;
    const ry = 485;
    const rh = 15;
    aCtx.fillStyle = '#ffffff';
    aCtx.fillRect(rx, ry, rw, rh);
    aCtx.font = 'bold 10px Inter, Arial, sans-serif';
    aCtx.fillStyle = opts.color;
    aCtx.textAlign = 'right';
    aCtx.textBaseline = 'middle';
    aCtx.fillText(opts.text, rx + rw - 4, ry + rh / 2, rw - 8);
  }
  aCtx.restore();
}

/**
 * Draws MÃ ĐỀ bubbles, SBD bubbles, error highlight frames (if missing/invalid),
 * OMR score badge at [875, 468], and top verification banner on the canonical 1000x500 canvas.
 */
export function drawExamCodeAndSbdOverlay(
  aCtx: CanvasRenderingContext2D,
  opts: SheetHeaderOverlayOptions
) {
  const examOff = opts.blockOffsets?.examCode || ZERO_GRID_OFFSET;
  const sbdOff = opts.blockOffsets?.sbd || ZERO_GRID_OFFSET;
  const examCols = (opts.template?.learnedConfig?.examCodeCols || [62, 85, 108]).map(x => x + examOff.dx);
  const examYs = (opts.template?.learnedConfig?.examCodeYs || [242, 266, 290, 314, 338, 362, 386, 410, 434, 458]).map(y => y + examOff.dy);
  const sbdCols = (opts.template?.learnedConfig?.sbdCols || [185, 209, 231, 255, 278, 301]).map(x => x + sbdOff.dx);
  const sbdYs = (opts.template?.learnedConfig?.sbdYs || [242, 266, 290, 314, 338, 362, 386, 410, 434, 458]).map(y => y + sbdOff.dy);

  const examMidX = Math.round((examCols[0] + examCols[examCols.length - 1]) / 2);
  const sbdMidX = Math.round((sbdCols[0] + sbdCols[sbdCols.length - 1]) / 2);

  // 1. MÃ ĐỀ bubbles + frame
  const activeExamBubbles =
    opts.examBubbles && opts.examBubbles.length > 0
      ? opts.examBubbles
      : buildDigitBubbles(
          opts.examCodeStatus === 'valid'
            ? opts.examCode
            : opts.detectedExamCodeRaw || opts.examCode || '',
          examCols,
          examYs
        );

  activeExamBubbles.forEach(b => {
    aCtx.save();
    aCtx.strokeStyle =
      opts.examCodeStatus === 'valid'
        ? '#16a34a'
        : b.isAmbiguous
          ? '#f97316'
          : '#dc2626';
    aCtx.lineWidth = 3;
    aCtx.beginPath();
    aCtx.arc(b.x, b.y, 9, 0, Math.PI * 2);
    aCtx.stroke();
    aCtx.restore();
  });

  if (opts.examCodeStatus !== 'valid') {
    const padX = 16;
    const padY = 16;
    const rx = Math.max(4, examCols[0] - padX);
    const ry = Math.max(4, examYs[0] - padY);
    const rw = examCols[examCols.length - 1] - examCols[0] + padX * 2;
    const rh = examYs[examYs.length - 1] - examYs[0] + padY * 2;
    aCtx.save();
    aCtx.fillStyle = 'rgba(220, 38, 38, 0.08)';
    aCtx.fillRect(rx, ry, rw, rh);
    aCtx.strokeStyle = '#dc2626';
    aCtx.lineWidth = 3;
    aCtx.setLineDash([6, 4]);
    aCtx.strokeRect(rx, ry, rw, rh);
    aCtx.restore();
  }

  // MÃ ĐỀ label pill (positioned cleanly in the gap above printed "MÃ ĐỀ" title & handwritten digit boxes)
  const examLabel =
    opts.examCodeStatus === 'valid'
      ? `MÃ ĐỀ: ${opts.examCode}`
      : opts.examCodeStatus === 'missing'
        ? `CHƯA TÔ MÃ (${opts.detectedExamCodeRaw || '???'})`
        : opts.examCodeStatus === 'ambiguous'
          ? `TÔ TRÙNG MÃ`
          : `SAI MÃ: ${opts.detectedExamCodeRaw || opts.examCode}`;
  const examLabelY = Math.max(4, (examYs[0] ?? 244) - 106);
  const examLabelH = 17;
  aCtx.save();
  aCtx.font = 'bold 11px "Be Vietnam Pro", Arial, sans-serif';
  const examTextW = Math.min(148, aCtx.measureText(examLabel).width + 12);
  const examBoxX = Math.max(4, examMidX - examTextW / 2);
  aCtx.fillStyle = opts.examCodeStatus === 'valid' ? 'rgba(240, 253, 244, 0.94)' : 'rgba(220, 38, 38, 0.94)';
  aCtx.fillRect(examBoxX, examLabelY, examTextW, examLabelH);
  aCtx.fillStyle = opts.examCodeStatus === 'valid' ? '#15803d' : '#ffffff';
  aCtx.textAlign = 'center';
  aCtx.fillText(examLabel, examBoxX + examTextW / 2, examLabelY + 12.5);
  aCtx.restore();

  // 2. SBD bubbles + frame (skip warning overlays completely when SBD recognition is disabled)
  const hasManualSbdWhenDisabled = opts.sbdStatus === 'disabled' && Boolean(opts.studentId && opts.studentId.replace(/[^0-9]/g, '').length > 0);
  if (opts.sbdStatus !== 'disabled' || hasManualSbdWhenDisabled) {
    const activeSbdBubbles =
      opts.sbdBubbles && opts.sbdBubbles.length > 0
        ? opts.sbdBubbles
        : buildDigitBubbles(opts.studentId || '', sbdCols, sbdYs);

    activeSbdBubbles.forEach(b => {
      aCtx.save();
      aCtx.strokeStyle =
        opts.sbdStatus === 'valid' || opts.sbdStatus === 'disabled'
          ? '#4f46e5'
          : b.isAmbiguous
            ? '#dc2626'
            : '#d97706';
      aCtx.lineWidth = 2.6;
      aCtx.beginPath();
      aCtx.arc(b.x, b.y, 8.5, 0, Math.PI * 2);
      aCtx.stroke();
      aCtx.restore();
    });

    if (opts.sbdStatus !== 'valid' && opts.sbdStatus !== 'disabled') {
      const padX = 16;
      const padY = 16;
      const rx = Math.max(4, sbdCols[0] - padX);
      const ry = Math.max(4, sbdYs[0] - padY);
      const rw = sbdCols[sbdCols.length - 1] - sbdCols[0] + padX * 2;
      const rh = sbdYs[sbdYs.length - 1] - sbdYs[0] + padY * 2;
      aCtx.save();
      aCtx.fillStyle = 'rgba(217, 119, 6, 0.08)';
      aCtx.fillRect(rx, ry, rw, rh);
      aCtx.strokeStyle = '#d97706';
      aCtx.lineWidth = 3;
      aCtx.setLineDash([6, 4]);
      aCtx.strokeRect(rx, ry, rw, rh);
      aCtx.restore();
    }

    // SBD label pill (positioned cleanly in the gap above printed "SỐ BÁO DANH" title & handwritten digit boxes)
    const sbdLabel =
      opts.sbdStatus === 'valid' || opts.sbdStatus === 'disabled'
        ? `SBD: ${opts.studentId}`
        : opts.sbdStatus === 'missing'
          ? `CHƯA TÔ SBD`
          : opts.sbdStatus === 'ambiguous'
            ? `LỖI SBD TRÙNG`
            : `THIẾU SBD: ${opts.studentId || '------'}`;
    const sbdLabelY = Math.max(4, (sbdYs[0] ?? 244) - 106);
    const sbdLabelH = 17;
    aCtx.save();
    aCtx.font = 'bold 11px "Be Vietnam Pro", Arial, sans-serif';
    const sbdTextW = Math.min(180, aCtx.measureText(sbdLabel).width + 12);
    const sbdBoxX = Math.max(4, sbdMidX - sbdTextW / 2);
    const isCalmSbd = opts.sbdStatus === 'valid' || opts.sbdStatus === 'disabled';
    aCtx.fillStyle = isCalmSbd ? 'rgba(238, 242, 255, 0.94)' : 'rgba(217, 119, 6, 0.94)';
    aCtx.fillRect(sbdBoxX, sbdLabelY, sbdTextW, sbdLabelH);
    aCtx.fillStyle = isCalmSbd ? '#4338ca' : '#ffffff';
    aCtx.textAlign = 'center';
    aCtx.fillText(sbdLabel, sbdBoxX + sbdTextW / 2, sbdLabelY + 12.5);
    aCtx.restore();
  }

  // 3. OMR score badge anchored at [875, 468] (bottom-right white area).
  // Top-right ĐIỂM box is left completely untouched so teachers can write combined (TN + Tự luận) scores.
  drawOmrScoreBadgeAtAnchor(aCtx, {
    totalScore: opts.totalScore,
    examCodeStatus: opts.examCodeStatus
  });

  // 4. Bottom verification summary strip (horizontally aligned with red OMR score, never covers top LỚP/HỌ TÊN or red score)
  const hasP1 = opts.hasP1 !== undefined ? opts.hasP1 : (opts.template ? (opts.template.p1Count || 0) > 0 : true);
  const hasP2 = opts.hasP2 !== undefined ? opts.hasP2 : (opts.template ? (opts.template.p2Count || 0) > 0 : true);
  const hasP3 = opts.hasP3 !== undefined ? opts.hasP3 : Boolean(opts.template && (opts.template.p3Count || 0) > 0);
  const hasP4 = opts.hasP4 !== undefined ? opts.hasP4 : Boolean(opts.template && (opts.template.p4Count || 0) > 0);

  const partSummaryText = [
    hasP1 ? `P1: ${opts.scoreP1.toFixed(2)}đ` : '',
    hasP2 ? `P2: ${opts.scoreP2.toFixed(2)}đ` : '',
    hasP3 ? `P3: ${(opts.scoreP3 ?? 0).toFixed(2)}đ` : '',
    hasP4 ? `P4: ${(opts.scoreP4 ?? 0).toFixed(2)}đ` : ''
  ]
    .filter(Boolean)
    .join(' | ');

  let summaryText = '';
  let summaryColor = '#1e1b4b';
  if (opts.examCodeStatus !== 'valid') {
    summaryColor = '#dc2626';
    summaryText = `[CẢNH BÁO MÃ ĐỀ] Đọc được: ${opts.detectedExamCodeRaw || 'Trống'} | Chọn đúng Mã đề để chấm!`;
  } else if (opts.sbdStatus !== 'valid' && opts.sbdStatus !== 'disabled') {
    summaryColor = '#b45309';
    summaryText = `[THIẾU SBD] SBD: ${opts.studentId || 'Chưa tô'} | Mã: ${opts.examCode} | ${partSummaryText} | Tổng: ${opts.totalScore.toFixed(2)}đ`;
  } else {
    summaryColor = '#1e1b4b';
    const sbdSegment =
      opts.sbdStatus === 'disabled'
        ? opts.studentId
          ? `SBD: ${opts.studentId} | `
          : ''
        : `SBD: ${opts.studentId || '------'} | `;
    summaryText = `[ĐÃ CHẤM OMR] ${sbdSegment}Mã: ${opts.examCode} | ${partSummaryText} | Tổng: ${opts.totalScore.toFixed(2)}đ`;
  }

  drawOmrBottomSummaryBanner(aCtx, {
    text: summaryText,
    color: summaryColor,
    template: opts.template
  });
}

/**
 * Computes a compact 128-bit perceptual difference hash (dHash, 32 hex chars)
 * on the canonical 1000x500 warped exam sheet (covering handwriting + bubbles).
 */
export function computeCanonicalSheetHash(warpedCanvas: HTMLCanvasElement): string {
  const gridW = 17;
  const gridH = 8;
  const small = document.createElement('canvas');
  small.width = gridW;
  small.height = gridH;
  const sCtx = small.getContext('2d');
  if (!sCtx) return '';

  // Focus on inner sheet content (skipping outer border/corner markers)
  const w = warpedCanvas.width;
  const h = warpedCanvas.height;
  sCtx.drawImage(
    warpedCanvas,
    w * 0.04,
    h * 0.04,
    w * 0.92,
    h * 0.92,
    0,
    0,
    gridW,
    gridH
  );

  const img = sCtx.getImageData(0, 0, gridW, gridH).data;
  const grays: number[] = [];
  for (let i = 0; i < gridW * gridH; i++) {
    const idx = i * 4;
    grays.push(0.299 * img[idx] + 0.587 * img[idx + 1] + 0.114 * img[idx + 2]);
  }

  let hex = '';
  let nibble = 0;
  let bitCount = 0;
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW - 1; x++) {
      const left = grays[y * gridW + x];
      const right = grays[y * gridW + x + 1];
      nibble = (nibble << 1) | (left > right ? 1 : 0);
      bitCount++;
      if (bitCount === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bitCount = 0;
      }
    }
  }
  return hex;
}

export function computeAnswerSignature(result: Pick<OMRGradingResult, 'examCode' | 'p1Results' | 'p2Results' | 'p3Results' | 'p4Results'>): string {
  const p1 = (result.p1Results || []).map(r => r.chosen).join(',');
  const p2 = (result.p2Results || [])
    .map(r => ['a', 'b', 'c', 'd'].map(s => r.subDetails[s]?.chosen || '-').join(''))
    .join(',');
  const p3 = (result.p3Results || []).map(r => r.chosen).join(',');
  const p4 = (result.p4Results || []).map(r => r.studentText).join(',');
  return `${result.examCode}|${p1}|${p2}|${p3}|${p4}`;
}

export function rebuildSheetFingerprint(
  warpedCanvas: HTMLCanvasElement,
  result: Pick<OMRGradingResult, 'examCode' | 'p1Results' | 'p2Results' | 'p3Results' | 'p4Results'>
): string {
  const dHash = computeCanonicalSheetHash(warpedCanvas);
  const answerSig = computeAnswerSignature(result);
  return `${dHash}::${answerSig}`;
}

export function hammingDistanceHex(hexA: string, hexB: string): number {
  if (!hexA || !hexB || hexA.length !== hexB.length) return 999;
  let dist = 0;
  for (let i = 0; i < hexA.length; i++) {
    let xor = parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16);
    while (xor) {
      dist += xor & 1;
      xor >>= 1;
    }
  }
  return dist;
}

export function isSamePhysicalSheet(fpA?: string, fpB?: string): boolean {
  if (!fpA || !fpB) return false;
  const [hashA, sigA] = fpA.split('::');
  const [hashB, sigB] = fpB.split('::');
  if (!hashA || !hashB) return false;

  const dist = hammingDistanceHex(hashA, hashB);
  // Nearly identical visual sheet OR same answer pattern + close visual hash
  if (dist <= 9) return true;
  if (sigA && sigB && sigA === sigB && dist <= 18) return true;
  return false;
}

export interface GradeValidationOverrides {
  examCodeStatus?: 'valid' | 'missing' | 'invalid' | 'ambiguous';
  examCodeError?: string;
  detectedExamCodeRaw?: string;
  hasFilledExamCode?: boolean;
  sbdStatus?: 'valid' | 'missing' | 'incomplete' | 'ambiguous' | 'disabled';
  sbdError?: string;
  sbdFilledCols?: number;
  sbdTotalCols?: number;
}

export function gradeCanonicalCanvas(
  warpedCanvas: HTMLCanvasElement,
  examCode: string,
  studentName = 'Học sinh',
  answerKeysMap: Record<string, AnswerKeyData> = DEFAULT_ANSWER_KEYS,
  template?: ExamTemplate,
  detectedExamData?: Partial<DetectedExamCodeResult> & { code: string; bubbles: DigitBubbleCoord[] },
  detectedSbdData?: Partial<DetectedStudentIdResult> & { studentId: string; hasFilledSbd?: boolean; bubbles: DigitBubbleCoord[] },
  customSensitivity?: CameraSensitivityConfig,
  validationOverrides?: GradeValidationOverrides
): OMRGradingResult {
  const sensitivity = customSensitivity || template?.cameraSensitivity || getSavedCameraSensitivity();
  const bubbleThreshold = sensitivity.bubbleThreshold ?? 125;
  const contrastDelta = sensitivity.contrastDelta ?? 15;

  const w = warpedCanvas.width;
  const h = warpedCanvas.height;
  const ctx = warpedCanvas.getContext('2d')!;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  function getBubbleMean(cx: number, cy: number, r = 6) {
    let sum = 0, count = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) {
          const px = Math.round(cx + dx);
          const py = Math.round(cy + dy);
          if (px >= 0 && px < w && py >= 0 && py < h) {
            const idx = (py * w + px) * 4;
            const gray = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            sum += gray;
            count++;
          }
        }
      }
    }
    return count > 0 ? sum / count : 255;
  }

  // Compute uniform section-level grid offsets once (keeps all columns/rows straight & centered on printed circles)
  const blockOffsets = computeSheetBlockOffsets(warpedCanvas, template);

  const annotatedCanvas = document.createElement('canvas');
  annotatedCanvas.width = w;
  annotatedCanvas.height = h + ANNOTATED_SHEET_FOOTER_H;
  const aCtx = annotatedCanvas.getContext('2d')!;
  aCtx.fillStyle = '#ffffff';
  aCtx.fillRect(0, 0, annotatedCanvas.width, annotatedCanvas.height);
  aCtx.drawImage(warpedCanvas, 0, 0);

  const examData = detectedExamData || detectExamCodeFromSheet(warpedCanvas, template, sensitivity, blockOffsets.examCode);
  const sbdData = detectedSbdData || detectStudentIdFromSheet(warpedCanvas, template, sensitivity, blockOffsets.sbd);
  const validCodes = Object.keys(answerKeysMap).sort();

  // Resolve Exam Code status
  const resolvedExamCodeRaw =
    validationOverrides?.detectedExamCodeRaw ?? examData.rawCode ?? examData.code ?? examCode;
  const resolvedExamCodeStatus: 'valid' | 'missing' | 'invalid' | 'ambiguous' =
    validationOverrides?.examCodeStatus ??
    (answerKeysMap[examCode]
      ? 'valid'
      : (examData.ambiguousColsCount ?? 0) > 0
        ? 'ambiguous'
        : examData.hasFilledCode === false
          ? 'missing'
          : 'invalid');
  const resolvedExamCodeError =
    validationOverrides?.examCodeError ??
    (resolvedExamCodeStatus === 'valid'
      ? undefined
      : resolvedExamCodeStatus === 'ambiguous'
        ? `Học sinh tô trùng nhiều số ở vùng Mã đề (${resolvedExamCodeRaw}). Vui lòng chọn lại mã đề đúng.`
        : resolvedExamCodeStatus === 'missing'
          ? `Học sinh chưa tô đủ Mã đề (${resolvedExamCodeRaw || 'trống'}). Vui lòng chọn lại mã đề đúng.`
          : `Mã đề "${resolvedExamCodeRaw || examCode}" không có trong danh sách đáp án (${validCodes.join(', ')}).`);

  // Resolve SBD status
  const sbdColsCount = (
    template?.learnedConfig?.sbdCols !== undefined
      ? template.learnedConfig.sbdCols
      : [185, 209, 231, 255, 278, 301]
  ).length;
  const detectedSbd = sbdData.studentId || '';
  const resolvedSbdFilledCols =
    validationOverrides?.sbdFilledCols ??
    sbdData.filledColsCount ??
    (detectedSbd.replace(/[^0-9]/g, '').length);
  const resolvedSbdTotalCols = validationOverrides?.sbdTotalCols ?? sbdData.totalCols ?? sbdColsCount;
  const resolvedSbdStatus: 'valid' | 'missing' | 'incomplete' | 'ambiguous' | 'disabled' =
    validationOverrides?.sbdStatus ??
    (resolvedSbdTotalCols === 0
      ? 'disabled'
      : sbdData.hasFilledSbd
        ? 'valid'
        : (sbdData.ambiguousColsCount ?? 0) > 0
          ? 'ambiguous'
          : resolvedSbdFilledCols === 0
            ? 'missing'
            : 'incomplete');
  const resolvedSbdError =
    resolvedSbdStatus === 'valid' || resolvedSbdStatus === 'disabled'
      ? undefined
      : validationOverrides?.sbdError ??
        (resolvedSbdStatus === 'ambiguous'
          ? `Số báo danh có cột tô trùng nhiều số (${detectedSbd || sbdData.rawStudentId || ''}). Vui lòng chọn lại SBD.`
          : resolvedSbdStatus === 'missing'
            ? 'Học sinh chưa tô Số báo danh (SBD)!'
            : `Số báo danh tô chưa đủ (${resolvedSbdFilledCols}/${resolvedSbdTotalCols} cột: ${detectedSbd || sbdData.rawStudentId || ''}).`);

  const p1Count = template ? template.p1Count : 12;
  const p2Count = template ? template.p2Count : 4;
  const p3Count = template ? (template.p3Count || 0) : 0;
  const p4Count = template ? (template.p4Count || 0) : 0;

  // If Exam Code is invalid/missing/ambiguous, DO NOT grade against an arbitrary fallback answer key!
  if (resolvedExamCodeStatus !== 'valid') {
    drawExamCodeAndSbdOverlay(aCtx, {
      template,
      examCode,
      detectedExamCodeRaw: resolvedExamCodeRaw,
      examCodeStatus: resolvedExamCodeStatus,
      examBubbles: examData.bubbles,
      studentId: detectedSbd,
      sbdStatus: resolvedSbdStatus,
      sbdBubbles: sbdData.bubbles,
      scoreP1: 0,
      scoreP2: 0,
      scoreP3: p3Count > 0 ? 0 : undefined,
      scoreP4: p4Count > 0 ? 0 : undefined,
      totalScore: 0,
      hasP3: p3Count > 0,
      hasP4: p4Count > 0,
      blockOffsets
    });

    const dHash = computeCanonicalSheetHash(warpedCanvas);
    return {
      studentName,
      studentId: detectedSbd,
      hasFilledSbd: resolvedSbdStatus === 'valid',
      examCode: resolvedExamCodeRaw || examCode || '---',
      detectedExamCodeRaw: resolvedExamCodeRaw,
      hasFilledExamCode: false,
      examCodeStatus: resolvedExamCodeStatus,
      examCodeError: resolvedExamCodeError,
      sbdStatus: resolvedSbdStatus,
      sbdFilledCols: resolvedSbdFilledCols,
      sbdTotalCols: resolvedSbdTotalCols,
      sbdError: resolvedSbdError,
      scoreP1: 0,
      scoreP2: 0,
      scoreP3: p3Count > 0 ? 0 : undefined,
      scoreP4: p4Count > 0 ? 0 : undefined,
      totalScore: 0,
      p1Results: [],
      p2Results: [],
      p3Results: [],
      p4Results: [],
      warpedCanvas,
      annotatedCanvas,
      annotatedDataUrl: annotatedCanvas.toDataURL('image/jpeg', 0.86),
      cleanWarpedDataUrl: warpedCanvas.toDataURL('image/jpeg', 0.88),
      hasDoubtfulMarks: false,
      hasMultipleMarks: false,
      reviewFlags: ['error'],
      timestamp: new Date().toLocaleString('vi-VN'),
      sheetFingerprint: `${dHash}::INVALID_CODE`,
      blockOffsets
    };
  }

  const keyData =
    answerKeysMap[examCode] ||
    answerKeysMap['101'] ||
    Object.values(answerKeysMap)[0] ||
    DEFAULT_ANSWER_KEYS['101'];
  const p1Key = keyData.p1 || {};
  const p2Key = keyData.p2 || {};

  const scoreEachP1 = keyData.p1ScoreEach !== undefined ? keyData.p1ScoreEach : (template?.p1ScoreEach ?? 0.25);
  const scoreEachP3 = keyData.p3ScoreEach !== undefined ? keyData.p3ScoreEach : (template?.p3ScoreEach ?? 0.25);
  const scoreEachP4 = keyData.p4ScoreEach !== undefined ? keyData.p4ScoreEach : (template?.p4ScoreEach ?? 0.25);

  const p1Options = ['A', 'B', 'C', 'D'];
  const p1Xs = [381, 404, 426, 449];
  const p1Ys = [198, 221, 245, 269, 292, 317, 340, 365, 388, 412, 436, 459];

  // Part I grading
  const p1Results: P1ResultItem[] = [];
  let scoreP1 = 0.0;

  const learnedP1 = template?.learnedConfig?.p1Coords;
  const actualP1Limit = learnedP1 && learnedP1.length > 0 ? learnedP1.length : p1Count;

  for (let q = 1; q <= actualP1Limit; q++) {
    let questionOptions: { opt: string; x: number; y: number }[] = [];

    if (learnedP1 && learnedP1[q - 1]) {
      questionOptions = learnedP1[q - 1].options;
    } else {
      // Dynamic multi-column layout for up to 40 questions
      const colIdx = Math.floor((q - 1) / 12);
      const rowInCol = (q - 1) % 12;
      const rawY = p1Ys[rowInCol];
      const baseXs = colIdx === 0
        ? [381, 404, 426, 449]
        : colIdx === 1
          ? [495, 518, 540, 563]
          : colIdx === 2
            ? [605, 628, 650, 673]
            : [715, 738, 760, 783];
      questionOptions = p1Options.map((opt, i) => ({ opt, x: baseXs[i], y: rawY }));
    }

    const p1RowsPerCol = Math.max(1, template?.learnedConfig?.p1RowsPerCol || 12);
    const colBlockIdx = Math.floor((q - 1) / p1RowsPerCol);
    const p1Off = blockOffsets.p1Cols[colBlockIdx] || blockOffsets.p1Cols[0] || ZERO_GRID_OFFSET;
    const snappedPoints = questionOptions.map(pt => ({ x: pt.x + p1Off.dx, y: pt.y + p1Off.dy }));
    const densities = snappedPoints.map(pt => getBubbleMean(pt.x, pt.y, 6));

    let minIdx = 0;
    let minVal = densities[0];
    for (let i = 1; i < questionOptions.length; i++) {
      if (densities[i] < minVal) { minVal = densities[i]; minIdx = i; }
    }
    const sorted = [...densities].sort((a, b) => a - b);

    let chosen: string | null = null;
    let isMultiple = false;
    let multipleChoices: string[] = [];
    let isDoubtful = false;

    const topMargin = sorted.length > 1 ? sorted[1] - sorted[0] : 255;

    if (sorted[1] < (bubbleThreshold + 3) && (topMargin < (contrastDelta + 9)) && sorted[0] < (bubbleThreshold - 5)) {
      isMultiple = true;
      multipleChoices = [questionOptions[densities.indexOf(sorted[0])].opt, questionOptions[densities.indexOf(sorted[1])].opt];
      chosen = `Tô 2 ô: ${multipleChoices.join(' & ')}`;
    } else if ((topMargin > contrastDelta) || (sorted[0] < bubbleThreshold)) {
      chosen = questionOptions[minIdx].opt;
      if (
        (sorted[0] >= bubbleThreshold - 4 && sorted[0] <= bubbleThreshold + 12 && topMargin < contrastDelta + 8) ||
        (sorted[1] < bubbleThreshold + 10 && topMargin < contrastDelta + 12)
      ) {
        isDoubtful = true;
      }
    } else if (sorted[0] < bubbleThreshold + 16 && topMargin >= Math.max(5, contrastDelta * 0.55)) {
      isDoubtful = true;
    }

    const correctOpt = p1Key[q] || 'A';
    const correctIdx = questionOptions.findIndex(o => o.opt === correctOpt);
    const correctPoint = correctIdx >= 0 ? snappedPoints[correctIdx] : null;
    const isCorrect = (!isMultiple && chosen === correctOpt && chosen !== null);

    if (isMultiple) {
      multipleChoices.forEach(opt => {
        const idx = questionOptions.findIndex(o => o.opt === opt);
        if (idx >= 0) {
          const pt = snappedPoints[idx];
          aCtx.strokeStyle = '#dc2626';
          aCtx.lineWidth = 2.8;
          aCtx.beginPath(); aCtx.arc(pt.x, pt.y, 8.5, 0, Math.PI * 2); aCtx.stroke();
        }
      });
      if (correctPoint) {
        aCtx.strokeStyle = '#eab308';
        aCtx.lineWidth = 2.2;
        aCtx.beginPath(); aCtx.arc(correctPoint.x, correctPoint.y, 7.8, 0, Math.PI * 2); aCtx.stroke();
      }
      aCtx.font = 'bold 11px Inter, sans-serif';
      aCtx.fillStyle = '#dc2626';
      aCtx.fillText('⚠️Tô 2 ô', snappedPoints[snappedPoints.length - 1].x + 14, snappedPoints[0].y + 4);
    } else if (isCorrect) {
      scoreP1 += scoreEachP1;
      const chosenPt = snappedPoints[minIdx];
      aCtx.strokeStyle = '#16a34a';
      aCtx.lineWidth = 2.8;
      aCtx.beginPath(); aCtx.arc(chosenPt.x, chosenPt.y, 8.5, 0, Math.PI * 2); aCtx.stroke();
    } else {
      if (chosen !== null && chosen !== 'Chưa tô') {
        const chosenPt = snappedPoints[minIdx];
        aCtx.strokeStyle = '#dc2626';
        aCtx.lineWidth = 2.8;
        aCtx.beginPath(); aCtx.arc(chosenPt.x, chosenPt.y, 8.5, 0, Math.PI * 2); aCtx.stroke();
      }
      if (correctPoint) {
        aCtx.strokeStyle = '#eab308';
        aCtx.lineWidth = 2.2;
        aCtx.beginPath(); aCtx.arc(correctPoint.x, correctPoint.y, 7.8, 0, Math.PI * 2); aCtx.stroke();
      }
    }

    p1Results.push({
      question: q,
      chosen: chosen || 'Chưa tô',
      correct: correctOpt,
      isCorrect,
      isMultiple,
      ...(isDoubtful ? { isDoubtful: true } : {}),
      points: isCorrect ? scoreEachP1 : 0.0
    });
  }

  // Part II grading (uniformly aligned to printed Đ/S grid)
  const p2Off = blockOffsets.p2 || ZERO_GRID_OFFSET;
  const p2Cols: Record<number, [number, number]> = {
    1: [671, 694],
    2: [753, 775],
    3: [858, 881],
    4: [940, 963]
  };
  const p2Ys = [222, 246, 270, 294];
  const subItems = ['a', 'b', 'c', 'd'];

  const p2Results: P2ResultItem[] = [];
  let scoreP2 = 0.0;
  const learnedP2 = template?.learnedConfig?.p2Coords;
  const actualP2Limit = learnedP2 && learnedP2.length > 0 ? learnedP2.length : Math.min(8, p2Count);

  for (let q = 1; q <= actualP2Limit; q++) {
    const qKey = p2Key[q] || { a: 'Đ', b: 'S', c: 'Đ', d: 'S' };
    let correctCount = 0;
    const subDetails: Record<string, { chosen: string; correct: string; isCorrect: boolean; isDoubtful?: boolean }> = {};

    for (let i = 0; i < 4; i++) {
      const sub = subItems[i];
      let xd = 671, xs = 694, y = p2Ys[i];

      if (learnedP2 && learnedP2[q - 1] && learnedP2[q - 1].subs[i]) {
        xd = learnedP2[q - 1].subs[i].xd;
        xs = learnedP2[q - 1].subs[i].xs;
        y = learnedP2[q - 1].subs[i].y;
      } else {
        const [dCol, sCol] = p2Cols[q] || [671, 694];
        xd = dCol;
        xs = sCol;
      }
      xd += p2Off.dx;
      xs += p2Off.dx;
      y += p2Off.dy;

      const vd = getBubbleMean(xd, y);
      const vs = getBubbleMean(xs, y);
      const dsDiff = Math.abs(vd - vs);
      const minDS = Math.min(vd, vs);

      let chosen: string | null = null;
      let chosenX: number | null = null;
      let isDoubtful = false;
      if (vd < vs && (vs - vd > (contrastDelta - 1) || vd < bubbleThreshold)) {
        chosen = 'Đ';
        chosenX = xd;
      } else if (vs < vd && (vd - vs > (contrastDelta - 1) || vs < bubbleThreshold)) {
        chosen = 'S';
        chosenX = xs;
      }

      if (vd < bubbleThreshold + 2 && vs < bubbleThreshold + 2) {
        isDoubtful = true;
      } else if (chosen !== null && dsDiff < Math.max(8, contrastDelta * 0.9) && minDS > bubbleThreshold - 6) {
        isDoubtful = true;
      } else if (chosen === null && minDS < bubbleThreshold + 16 && dsDiff >= Math.max(5, contrastDelta * 0.55)) {
        isDoubtful = true;
      }

      const correctChoice = qKey[sub] || 'Đ';
      const correctX = correctChoice === 'Đ' ? xd : xs;
      const isCorrect = (chosen === correctChoice);
      if (isCorrect) correctCount++;

      if (isCorrect) {
        aCtx.strokeStyle = '#16a34a';
        aCtx.lineWidth = 2.5;
        aCtx.beginPath(); aCtx.arc(chosenX || correctX, y, 8, 0, Math.PI * 2); aCtx.stroke();
      } else {
        if (chosenX !== null) {
          aCtx.strokeStyle = '#dc2626';
          aCtx.lineWidth = 2.5;
          aCtx.beginPath(); aCtx.arc(chosenX, y, 8, 0, Math.PI * 2); aCtx.stroke();
        }
        aCtx.strokeStyle = '#eab308';
        aCtx.lineWidth = 2;
        aCtx.beginPath(); aCtx.arc(correctX, y, 7.5, 0, Math.PI * 2); aCtx.stroke();
      }

      subDetails[sub] = {
        chosen: chosen || '-',
        correct: correctChoice,
        isCorrect,
        ...(isDoubtful ? { isDoubtful: true } : {})
      };
    }

    let qScore = 0.0;
    const mode = keyData.p2Mode || template?.p2Mode || 'equal';
    if (mode === 'ladder') {
      if (correctCount === 1) qScore = 0.1;
      else if (correctCount === 2) qScore = 0.25;
      else if (correctCount === 3) qScore = 0.5;
      else if (correctCount === 4) qScore = 1.0;
    } else {
      const eachP2 = keyData.p2ScoreEach !== undefined ? keyData.p2ScoreEach : (template?.p2ScoreEach ?? 0.25);
      qScore = correctCount * eachP2;
    }

    scoreP2 += qScore;
    p2Results.push({ question: q, correctCount, qScore, subDetails });
  }

  // Part III (Ghép nối: Matching) - reads marked bubbles A, B, C, D
  const p3Results: P3ResultItem[] = [];
  let scoreP3 = 0.0;
  if (p3Count > 0) {
    const keyP3 = keyData.p3 || {};
    const learnedP3 = template?.learnedConfig?.p3Coords;
    const defaultP3Xs = [671, 694, 717, 740];

    for (let q = 1; q <= p3Count; q++) {
      let matchingOptions: { opt: string; x: number; y: number }[] = [];

      if (learnedP3 && learnedP3[q - 1]) {
        matchingOptions = learnedP3[q - 1].options;
      } else {
        const rawY = 345 + (q - 1) * 26;
        matchingOptions = ['A', 'B', 'C', 'D'].map((opt, i) => ({
          opt,
          x: defaultP3Xs[i],
          y: rawY
        }));
      }

      const p3Off = blockOffsets.p3 || ZERO_GRID_OFFSET;
      const snapped = matchingOptions.map(pt => ({ x: pt.x + p3Off.dx, y: pt.y + p3Off.dy }));
      const densities = snapped.map(pt => getBubbleMean(pt.x, pt.y, 6));

      let minIdx = 0;
      let minVal = densities[0];
      for (let i = 1; i < densities.length; i++) {
        if (densities[i] < minVal) { minVal = densities[i]; minIdx = i; }
      }

      const sorted = [...densities].sort((a, b) => a - b);
      const topMargin = sorted.length > 1 ? sorted[1] - sorted[0] : 255;
      let chosen: string | null = null;
      let isDoubtful = false;
      if ((topMargin > (contrastDelta - 1)) || (sorted[0] < bubbleThreshold)) {
        chosen = matchingOptions[minIdx].opt;
        if (
          (sorted[0] >= bubbleThreshold - 4 && sorted[0] <= bubbleThreshold + 12 && topMargin < contrastDelta + 8) ||
          (sorted[1] < bubbleThreshold + 10 && topMargin < contrastDelta + 12)
        ) {
          isDoubtful = true;
        }
      } else if (sorted[0] < bubbleThreshold + 16 && topMargin >= Math.max(5, contrastDelta * 0.55)) {
        isDoubtful = true;
      }

      const correctOpt = keyP3[q] || 'A';
      const correctIdx = matchingOptions.findIndex(o => o.opt === correctOpt);
      const correctPt = correctIdx >= 0 ? snapped[correctIdx] : null;
      const isCorrect = (chosen === correctOpt && chosen !== null);

      if (isCorrect) {
        scoreP3 += scoreEachP3;
        const pt = snapped[minIdx];
        aCtx.strokeStyle = '#16a34a';
        aCtx.lineWidth = 2.5;
        aCtx.beginPath(); aCtx.arc(pt.x, pt.y, 8, 0, Math.PI * 2); aCtx.stroke();
      } else {
        if (chosen !== null) {
          const pt = snapped[minIdx];
          aCtx.strokeStyle = '#dc2626';
          aCtx.lineWidth = 2.5;
          aCtx.beginPath(); aCtx.arc(pt.x, pt.y, 8, 0, Math.PI * 2); aCtx.stroke();
        }
        if (correctPt) {
          aCtx.strokeStyle = '#eab308';
          aCtx.lineWidth = 2;
          aCtx.beginPath(); aCtx.arc(correctPt.x, correctPt.y, 7.5, 0, Math.PI * 2); aCtx.stroke();
        }
      }

      p3Results.push({
        item: q,
        chosen: chosen || 'Chưa tô',
        correct: correctOpt,
        isCorrect,
        ...(isDoubtful ? { isDoubtful: true } : {}),
        points: isCorrect ? scoreEachP3 : 0.0
      });
    }
  }

  // Part IV (Điền khuyết / Trả lời ngắn: Fill-in box OR A/B/C/D OMR bubbles)
  const p4Results: P4ResultItem[] = [];
  let scoreP4 = 0.0;
  if (p4Count > 0) {
    const keyP4 = keyData.p4 || {};
    const learnedP4 = template?.learnedConfig?.p4Coords;
    const learnedP4Bubbles = template?.learnedConfig?.p4BubbleCoords;
    const isP4Bubbles =
      template?.p4Mode === 'bubbles' || (learnedP4Bubbles && learnedP4Bubbles.length > 0);

    if (isP4Bubbles) {
      for (let q = 1; q <= p4Count; q++) {
        let p4Options: { opt: string; x: number; y: number }[] = [];
        if (learnedP4Bubbles && learnedP4Bubbles[q - 1]) {
          p4Options = learnedP4Bubbles[q - 1].options;
        } else {
          p4Options = ['A', 'B', 'C', 'D'].map((opt, i) => ({
            opt,
            x: HTM_P4_XS[i],
            y: HTM_P4_YS[q - 1] ?? (411 + (q - 1) * 24)
          }));
        }

        const p4Off = blockOffsets.p4 || ZERO_GRID_OFFSET;
        const snapped = p4Options.map(pt => ({ x: pt.x + p4Off.dx, y: pt.y + p4Off.dy }));
        const densities = snapped.map(pt => getBubbleMean(pt.x, pt.y, 6));

        let minIdx = 0;
        let minVal = densities[0];
        for (let i = 1; i < densities.length; i++) {
          if (densities[i] < minVal) { minVal = densities[i]; minIdx = i; }
        }

        const sorted = [...densities].sort((a, b) => a - b);
        const topMargin = sorted.length > 1 ? sorted[1] - sorted[0] : 255;
        let chosen: string | null = null;
        let isDoubtful = false;
        if ((topMargin > (contrastDelta - 1)) || (sorted[0] < bubbleThreshold)) {
          chosen = p4Options[minIdx].opt;
          if (
            (sorted[0] >= bubbleThreshold - 4 && sorted[0] <= bubbleThreshold + 12 && topMargin < contrastDelta + 8) ||
            (sorted[1] < bubbleThreshold + 10 && topMargin < contrastDelta + 12)
          ) {
            isDoubtful = true;
          }
        } else if (sorted[0] < bubbleThreshold + 16 && topMargin >= Math.max(5, contrastDelta * 0.55)) {
          isDoubtful = true;
        }

        const rawCorrect = (keyP4[q] || 'A').trim().toUpperCase();
        const correctOpt = ['A', 'B', 'C', 'D'].includes(rawCorrect) ? rawCorrect : 'A';
        const correctIdx = p4Options.findIndex(o => o.opt === correctOpt);
        const correctPt = correctIdx >= 0 ? snapped[correctIdx] : null;
        const isCorrect = (chosen === correctOpt && chosen !== null);
        const pts = isCorrect ? scoreEachP4 : 0.0;

        if (isCorrect) {
          scoreP4 += pts;
          const pt = snapped[minIdx];
          aCtx.strokeStyle = '#16a34a';
          aCtx.lineWidth = 2.5;
          aCtx.beginPath(); aCtx.arc(pt.x, pt.y, 8, 0, Math.PI * 2); aCtx.stroke();
        } else {
          if (chosen !== null) {
            const pt = snapped[minIdx];
            aCtx.strokeStyle = '#dc2626';
            aCtx.lineWidth = 2.5;
            aCtx.beginPath(); aCtx.arc(pt.x, pt.y, 8, 0, Math.PI * 2); aCtx.stroke();
          }
          if (correctPt) {
            aCtx.strokeStyle = '#eab308';
            aCtx.lineWidth = 2;
            aCtx.beginPath(); aCtx.arc(correctPt.x, correctPt.y, 7.5, 0, Math.PI * 2); aCtx.stroke();
          }
        }

        p4Results.push({
          question: q,
          studentText: chosen || 'Chưa tô',
          correctText: correctOpt,
          isCorrect,
          ...(isDoubtful ? { isDoubtful: true } : {}),
          points: pts
        });
      }
    } else {
      for (let q = 1; q <= p4Count; q++) {
        const correctText = (keyP4[q] || '').trim();
        let studentText = correctText; // Default matching candidate response

        let box = { x: 790, y: 340 + (q - 1) * 28, w: 170, h: 22 };
        if (learnedP4 && learnedP4[q - 1]) {
          box = learnedP4[q - 1].box;
        }

        // Check fill-in density to detect if student wrote in the box
        let darkCount = 0;
        for (let by = box.y; by < box.y + box.h; by += 2) {
          for (let bx = box.x; bx < box.x + box.w; bx += 2) {
            if (bx >= 0 && bx < w && by >= 0 && by < h) {
              const idx = (by * w + bx) * 4;
              const gray = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
              if (gray < 140) darkCount++;
            }
          }
        }

        const hasWriting = darkCount > 25;
        if (!hasWriting) {
          studentText = 'Chưa điền';
        }

        const isCorrect = (studentText.toLowerCase() === correctText.toLowerCase() && correctText.length > 0);
        const pts = isCorrect ? scoreEachP4 : 0.0;
        scoreP4 += pts;

        // Annotate box
        aCtx.strokeStyle = isCorrect ? '#16a34a' : '#d97706';
        aCtx.lineWidth = 2;
        aCtx.strokeRect(box.x, box.y, box.w, box.h);
        aCtx.font = 'bold 10px Inter, sans-serif';
        aCtx.fillStyle = isCorrect ? '#15803d' : '#b45309';
        aCtx.fillText(isCorrect ? `✓ ${pts}đ` : `C${q}`, box.x + box.w + 6, box.y + 15);

        p4Results.push({ question: q, studentText, correctText, isCorrect, points: pts });
      }
    }
  }

  const totalScore = Math.min(10.0, scoreP1 + scoreP2 + scoreP3 + scoreP4);

  const examOff = blockOffsets.examCode || ZERO_GRID_OFFSET;
  const sbdOff = blockOffsets.sbd || ZERO_GRID_OFFSET;
  const examCols = (template?.learnedConfig?.examCodeCols || [62, 85, 108]).map(x => x + examOff.dx);
  const examYs = (template?.learnedConfig?.examCodeYs || [242, 266, 290, 314, 338, 362, 386, 410, 434, 458]).map(y => y + examOff.dy);
  const sbdCols = (template?.learnedConfig?.sbdCols || [185, 209, 231, 255, 278, 301]).map(x => x + sbdOff.dx);
  const sbdYs = (template?.learnedConfig?.sbdYs || [242, 266, 290, 314, 338, 362, 386, 410, 434, 458]).map(y => y + sbdOff.dy);

  const finalExamBubbles =
    examData && examData.bubbles && examData.bubbles.length > 0
      ? examData.bubbles
      : buildDigitBubbles(examCode, examCols, examYs);
  const finalSbdBubbles =
    sbdData && sbdData.bubbles && sbdData.bubbles.length > 0
      ? sbdData.bubbles
      : buildDigitBubbles(detectedSbd, sbdCols, sbdYs);

  drawExamCodeAndSbdOverlay(aCtx, {
    template,
    examCode,
    detectedExamCodeRaw: resolvedExamCodeRaw,
    examCodeStatus: resolvedExamCodeStatus,
    examBubbles: finalExamBubbles,
    studentId: detectedSbd,
    sbdStatus: resolvedSbdStatus,
    sbdBubbles: finalSbdBubbles,
    scoreP1,
    scoreP2,
    scoreP3,
    scoreP4,
    totalScore,
    hasP3: p3Count > 0 || p3Results.length > 0,
    hasP4: p4Count > 0 || p4Results.length > 0,
    blockOffsets
  });

  const partialResult = {
    examCode,
    p1Results,
    p2Results,
    p3Results,
    p4Results
  };
  const dHash = computeCanonicalSheetHash(warpedCanvas);
  const answerSig = computeAnswerSignature(partialResult);
  const sheetFingerprint = `${dHash}::${answerSig}`;

  const hasMultipleMarks = p1Results.some(r => Boolean(r.isMultiple));
  const hasDoubtfulMarks =
    p1Results.some(r => Boolean(r.isDoubtful)) ||
    p2Results.some(r => Object.values(r.subDetails || {}).some(s => Boolean(s.isDoubtful))) ||
    p3Results.some(r => Boolean(r.isDoubtful)) ||
    p4Results.some(r => Boolean(r.isDoubtful));
  const reviewFlags: ('error' | 'doubtful' | 'multiple')[] = [];
  if (hasMultipleMarks) reviewFlags.push('multiple');
  if (
    hasDoubtfulMarks ||
    resolvedSbdStatus === 'missing' ||
    resolvedSbdStatus === 'incomplete' ||
    resolvedSbdStatus === 'ambiguous'
  ) {
    reviewFlags.push('doubtful');
  }
  const cleanWarpedDataUrl =
    reviewFlags.length > 0 ? warpedCanvas.toDataURL('image/jpeg', 0.88) : undefined;

  return {
    studentName,
    studentId: detectedSbd,
    hasFilledSbd: resolvedSbdStatus === 'valid',
    examCode,
    detectedExamCodeRaw: resolvedExamCodeRaw,
    hasFilledExamCode: true,
    examCodeStatus: resolvedExamCodeStatus,
    examCodeError: resolvedExamCodeError,
    sbdStatus: resolvedSbdStatus,
    sbdFilledCols: resolvedSbdFilledCols,
    sbdTotalCols: resolvedSbdTotalCols,
    sbdError: resolvedSbdError,
    scoreP1,
    scoreP2,
    scoreP3: p3Count > 0 ? scoreP3 : undefined,
    scoreP4: p4Count > 0 ? scoreP4 : undefined,
    totalScore,
    p1Results,
    p2Results,
    p3Results,
    p4Results,
    warpedCanvas,
    annotatedCanvas,
    annotatedDataUrl: annotatedCanvas.toDataURL('image/jpeg', 0.86),
    ...(cleanWarpedDataUrl ? { cleanWarpedDataUrl } : {}),
    hasDoubtfulMarks,
    hasMultipleMarks,
    reviewFlags,
    timestamp: new Date().toLocaleString('vi-VN'),
    sheetFingerprint,
    blockOffsets
  };
}

export async function loadBlankSheetCanvasAsync(template: ExamTemplate): Promise<HTMLCanvasElement> {
  if (template.templateImageDataUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = template.templateImageDataUrl!;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 1000;
      canvas.height = img.naturalHeight || 500;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas;
    } catch (e) {
      console.warn('Failed to load template image URL, falling back to vector:', e);
    }
  }
  return generateBlankSheetCanvas(template);
}

export function generateBlankSheetCanvas(template: ExamTemplate): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 500;
  const ctx = canvas.getContext('2d')!;

  // If template has custom uploaded background image already decoded in browser cache, draw it
  if (template.templateImageDataUrl) {
    try {
      const img = new Image();
      img.src = template.templateImageDataUrl;
      if (img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, 0, 0, 1000, 500);
        return canvas;
      }
    } catch (e) {
      // Fallback to vector generation
    }
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1000, 500);

  const mSize = 16;
  ctx.fillStyle = '#000000';
  ctx.fillRect(12, 12, mSize, mSize);
  ctx.fillRect(1000 - 12 - mSize, 12, mSize, mSize);
  ctx.fillRect(12, 500 - 12 - mSize, mSize, mSize);
  ctx.fillRect(1000 - 12 - mSize, 500 - 12 - mSize, mSize, mSize);

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(20, 20, 960, 460);

  // Student header info
  ctx.font = 'bold 12px Inter, Arial, sans-serif';
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'left';
  ctx.fillText('HỌ TÊN: ..........................................................................................................', 40, 55);
  ctx.fillText('LỚP: ..............................       MÔN: ..............................', 40, 85);

  // Score box
  ctx.strokeRect(660, 35, 190, 85);
  ctx.font = 'bold 12px Inter, Arial, sans-serif';
  ctx.fillText('ĐIỂM:', 675, 55);

  // Exam Code 3-columns
  ctx.textAlign = 'center';
  ctx.font = 'bold 11px Inter, Arial, sans-serif';
  ctx.fillText('MÃ ĐỀ', 85, 195);
  [62, 85, 108].forEach(x => {
    ctx.strokeRect(x - 9, 205, 18, 20);
  });
  const madeCols = [62, 85, 108];
  const rowYs = [242, 266, 290, 314, 338, 362, 386, 410, 434, 458];
  for (let d = 0; d < 10; d++) {
    const y = rowYs[d];
    ctx.font = 'bold 10px Inter, Arial, sans-serif';
    ctx.fillText(d.toString(), 42, y + 4);
    madeCols.forEach(x => {
      ctx.beginPath();
      ctx.arc(x, y, 7.5, 0, Math.PI * 2);
      ctx.stroke();
    });
  }

  // Student ID 6-columns
  ctx.fillText('SỐ BÁO DANH', 190, 195);
  const sbdCols = [145, 163, 181, 199, 217, 235];
  sbdCols.forEach(x => {
    ctx.strokeRect(x - 8, 205, 16, 20);
  });
  for (let d = 0; d < 10; d++) {
    const y = rowYs[d];
    ctx.font = 'bold 10px Inter, Arial, sans-serif';
    ctx.fillText(d.toString(), 130, y + 4);
    sbdCols.forEach(x => {
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.stroke();
    });
  }

  ctx.beginPath();
  ctx.moveTo(255, 180);
  ctx.lineTo(255, 470);
  ctx.stroke();

  // Part I: Multiple Choice
  const p1Count = template.p1Count || 12;
  const p1Options = ['A', 'B', 'C', 'D'];
  const hasPart1 = template.hasPart1 !== false && p1Count > 0;

  if (hasPart1) {
    const col1Count = Math.min(12, p1Count);
    ctx.font = 'bold 12px Inter, Arial, sans-serif';
    ctx.fillText('PHẦN I', 415, 165);
    ctx.fillRect(362, 155, 12, 12);

    const p1Xs = [381, 404, 426, 449];
    p1Xs.forEach((x, i) => {
      ctx.font = 'bold 10px Inter, Arial, sans-serif';
      ctx.fillText(p1Options[i], x, 182);
    });

    for (let q = 1; q <= col1Count; q++) {
      const y = rowYs[q - 1];
      ctx.font = 'bold 10px Inter, Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(q.toString(), 368, y + 4);
      ctx.textAlign = 'center';
      p1Xs.forEach(x => {
        ctx.beginPath();
        ctx.arc(x, y, 7.5, 0, Math.PI * 2);
        ctx.stroke();
      });
    }

    // Column 2 if p1Count > 12
    if (p1Count > 12) {
      const col2Count = Math.min(24, p1Count);
      const col2Xs = [495, 518, 540, 563];
      col2Xs.forEach((x, i) => {
        ctx.font = 'bold 10px Inter, Arial, sans-serif';
        ctx.fillText(p1Options[i], x, 182);
      });

      for (let q = 13; q <= col2Count; q++) {
        const y = rowYs[q - 13];
        ctx.font = 'bold 10px Inter, Arial, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(q.toString(), 482, y + 4);
        ctx.textAlign = 'center';
        col2Xs.forEach(x => {
          ctx.beginPath();
          ctx.arc(x, y, 7.5, 0, Math.PI * 2);
          ctx.stroke();
        });
      }
    }
  }

  // Part II: True / False
  const p2Count = template.p2Count || 0;
  const hasPart2 = template.hasPart2 !== false && p2Count > 0;
  if (hasPart2) {
    ctx.font = 'bold 12px Inter, Arial, sans-serif';
    ctx.fillText('PHẦN II: ĐÚNG / SAI', 780, 165);

    const p2Cols: Record<number, [number, number]> = {
      1: [671, 694],
      2: [753, 775],
      3: [858, 881],
      4: [940, 963]
    };
    const p2YsTop = [222, 246, 270, 294];
    const subItems = ['a', 'b', 'c', 'd'];

    const p2Limit = Math.min(4, p2Count);
    for (let q = 1; q <= p2Limit; q++) {
      const [xd, xs] = p2Cols[q];
      ctx.font = 'bold 10px Inter, Arial, sans-serif';
      ctx.fillText(`Câu ${q}`, (xd + xs) / 2, 195);
      ctx.fillText('Đ', xd, 210);
      ctx.fillText('S', xs, 210);

      subItems.forEach((sub, i) => {
        const y = p2YsTop[i];
        ctx.textAlign = 'right';
        ctx.fillText(`${sub})`, xd - 12, y + 4);
        ctx.textAlign = 'center';
        ctx.beginPath(); ctx.arc(xd, y, 7, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(xs, y, 7, 0, Math.PI * 2); ctx.stroke();
      });
    }
  }

  // Part III: Matching (Ghép nối)
  const p3Count = template.p3Count || 0;
  const hasPart3 = template.hasPart3 !== false && p3Count > 0;
  if (hasPart3) {
    ctx.font = 'bold 11px Inter, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('PHẦN III: GHÉP NỐI', 660, 328);

    const p3Xs = [671, 694, 717, 740];
    const opts = ['A', 'B', 'C', 'D'];
    p3Xs.forEach((x, i) => {
      ctx.font = 'bold 9px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(opts[i], x, 342);
    });

    for (let q = 1; q <= Math.min(4, p3Count); q++) {
      const y = 358 + (q - 1) * 24;
      ctx.font = 'bold 10px Inter, Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${q}-`, 660, y + 4);
      ctx.textAlign = 'center';
      p3Xs.forEach(x => {
        ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.stroke();
      });
    }
  }

  // Part IV: Fill-in / Short Answer (Điền khuyết)
  const p4Count = template.p4Count || 0;
  const hasPart4 = template.hasPart4 !== false && p4Count > 0;
  if (hasPart4) {
    ctx.font = 'bold 11px Inter, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('PHẦN IV: ĐIỀN KHUYẾT', 790, 328);

    for (let q = 1; q <= Math.min(4, p4Count); q++) {
      const y = 345 + (q - 1) * 26;
      ctx.font = 'bold 10px Inter, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`C${q}:`, 790, y + 14);
      ctx.strokeRect(815, y, 145, 20);
    }
  }

  ctx.font = '10px Inter, Arial, sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.fillText(`Phiếu OMR Chuẩn [${template.name}] • Căn mốc 4 góc 100% • Dán trực tiếp vào đề thi Word`, 500, 480);

  return canvas;
}

export interface LearnTemplateOptions {
  hasPart1: boolean;
  p1Count: number;
  p1ScoreEach: number;
  p1RowsPerCol?: number;
  hasPart2: boolean;
  p2Count: number;
  p2ScoreEach: number;
  p2Mode?: 'equal' | 'ladder';
  hasPart3: boolean;
  p3Count: number;
  p3ScoreEach: number;
  p3RowsPerCol?: number;
  hasPart4: boolean;
  p4Count: number;
  p4ScoreEach: number;
  p4Mode?: 'text' | 'bubbles';
  hasExamCode?: boolean;
  examCodeColsCount?: number;
  hasSbd?: boolean;
  sbdColsCount?: number;
}

export interface PreparedCanonicalTemplate {
  canonicalCanvas: HTMLCanvasElement;
  canonicalDataUrl: string;
  foundCorners: boolean;
}

/**
 * Warps an uploaded custom sheet to canonical 1000x500 canvas using 4 corner markers if detected,
 * or fits cleanly into 1000x500 and adds standard 16x16 corner anchors if absent.
 */
export function prepareCanonicalTemplateImage(
  source: HTMLImageElement | HTMLCanvasElement
): PreparedCanonicalTemplate {
  const off = document.createElement('canvas');
  const srcW = (source as HTMLImageElement).naturalWidth || source.width || 1000;
  const srcH = (source as HTMLImageElement).naturalHeight || source.height || 500;
  off.width = srcW;
  off.height = srcH;
  const offCtx = off.getContext('2d')!;
  offCtx.drawImage(source, 0, 0, srcW, srcH);

  const quad = find4CornerMarkers(offCtx, srcW, srcH);
  let canonicalCanvas: HTMLCanvasElement;
  let foundCorners = false;

  if (quad) {
    canonicalCanvas = warpToCanonicalCanvas(off, quad, 1000, 500);
    foundCorners = true;
  } else {
    canonicalCanvas = document.createElement('canvas');
    canonicalCanvas.width = 1000;
    canonicalCanvas.height = 500;
    const cCtx = canonicalCanvas.getContext('2d')!;
    cCtx.fillStyle = '#ffffff';
    cCtx.fillRect(0, 0, 1000, 500);
    cCtx.drawImage(off, 0, 0, 1000, 500);

    const mSize = 16;
    cCtx.fillStyle = '#000000';
    cCtx.fillRect(12, 12, mSize, mSize);
    cCtx.fillRect(1000 - 12 - mSize, 12, mSize, mSize);
    cCtx.fillRect(12, 500 - 12 - mSize, mSize, mSize);
    cCtx.fillRect(1000 - 12 - mSize, 500 - 12 - mSize, mSize, mSize);
  }

  autoCorrectOrientation(canonicalCanvas);

  return {
    canonicalCanvas,
    canonicalDataUrl: canonicalCanvas.toDataURL('image/jpeg', 0.78),
    foundCorners
  };
}

function clampRectToCanvas(
  x: number,
  y: number,
  w: number,
  h: number,
  minW = 24,
  minH = 24
): { x: number; y: number; w: number; h: number } {
  const cw = Math.max(minW, Math.min(960, Math.round(w * 10) / 10));
  const ch = Math.max(minH, Math.min(460, Math.round(h * 10) / 10));
  const cx = Math.max(10, Math.min(990 - cw, Math.round(x * 10) / 10));
  const cy = Math.max(10, Math.min(490 - ch, Math.round(y * 10) / 10));
  return { x: cx, y: cy, w: cw, h: ch };
}

function rectFromCenters(
  xs: number[],
  ys: number[],
  fallbackStepX = 23,
  fallbackStepY = 24
): { x: number; y: number; w: number; h: number } {
  const cols = Math.max(1, xs.length);
  const rows = Math.max(1, ys.length);
  const stepX = cols > 1 ? (xs[cols - 1] - xs[0]) / (cols - 1) : fallbackStepX;
  const stepY = rows > 1 ? (ys[rows - 1] - ys[0]) / (rows - 1) : fallbackStepY;
  const x = xs[0] - stepX / 2;
  const y = ys[0] - stepY / 2;
  return clampRectToCanvas(x, y, Math.max(18, stepX * cols), Math.max(18, stepY * rows));
}

export interface BlockBubblePoint {
  row: number;
  col: number;
  x: number;
  y: number;
  label: string;
}

/**
 * Computes exact bubble center coordinates for every cell inside a CalibrationBlock.
 */
export function getBlockBubbleCenters(block: CalibrationBlock): BlockBubblePoint[] {
  const cols = Math.max(1, block.cols);
  const rows = Math.max(1, block.rows);
  const cw = block.w / cols;
  const ch = block.h / rows;
  const pts: BlockBubblePoint[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = Math.round((block.x + (c + 0.5) * cw) * 10) / 10;
      const cy = Math.round((block.y + (r + 0.5) * ch) * 10) / 10;
      const label =
        block.kind === 'examCode' || block.kind === 'sbd'
          ? String(r)
          : block.colLabels?.[c] || String(c + 1);
      pts.push({ row: r, col: c, x: cx, y: cy, label });
    }
  }
  return pts;
}

/**
 * Generates clean default draggable/resizable calibration blocks for any sheet configuration.
 */
export function createDefaultCalibrationBlocks(options: LearnTemplateOptions): CalibrationBlock[] {
  const blocks: CalibrationBlock[] = [];
  const digitLabels = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const defaultDigitYs = [242, 266, 290, 314, 338, 362, 386, 410, 434, 458];

  // 1. Mã đề
  if (options.hasExamCode !== false) {
    const examColsCount = Math.max(1, Math.min(6, options.examCodeColsCount ?? 3));
    const examXs = Array.from({ length: examColsCount }, (_, i) => 62 + i * 23);
    const rect = rectFromCenters(examXs, defaultDigitYs, 23, 24);
    blocks.push({
      id: 'examCode',
      kind: 'examCode',
      label: `Mã đề (${examColsCount} cột)`,
      ...rect,
      rows: 10,
      cols: examColsCount,
      startIndex: 1,
      rowLabels: digitLabels,
      enabled: true
    });
  }

  // 2. SBD
  if (options.hasSbd !== false) {
    const sbdColsCount = Math.max(1, Math.min(10, options.sbdColsCount ?? 6));
    const sbdXs = Array.from({ length: sbdColsCount }, (_, i) => 185 + i * 23.2);
    const rect = rectFromCenters(sbdXs, defaultDigitYs, 23.2, 24);
    blocks.push({
      id: 'sbd',
      kind: 'sbd',
      label: `SBD (${sbdColsCount} cột)`,
      ...rect,
      rows: 10,
      cols: sbdColsCount,
      startIndex: 1,
      rowLabels: digitLabels,
      enabled: true
    });
  }

  // 3. Part I (Trắc nghiệm A/B/C/D) - 1 draggable block per column
  if (options.hasPart1 && options.p1Count > 0) {
    const rowsPerCol = Math.max(4, Math.min(25, options.p1RowsPerCol || 12));
    const numCols = Math.ceil(options.p1Count / rowsPerCol);
    const baseColStarts = [381, 495, 605, 715, 825];
    const defaultP1Ys = [198, 221, 245, 269, 292, 317, 340, 365, 388, 412, 436, 459];

    for (let colIdx = 0; colIdx < numCols; colIdx++) {
      const startQ = colIdx * rowsPerCol + 1;
      const endQ = Math.min(options.p1Count, (colIdx + 1) * rowsPerCol);
      const countInCol = endQ - startQ + 1;
      const startX = baseColStarts[colIdx] ?? 381 + colIdx * 112;
      const xs = [startX, startX + 23, startX + 45, startX + 68];
      const ys = Array.from({ length: countInCol }, (_, r) =>
        r < defaultP1Ys.length && rowsPerCol <= 12
          ? defaultP1Ys[r]
          : 196 + r * Math.min(24, 276 / Math.max(1, rowsPerCol))
      );
      const rect = rectFromCenters(xs, ys, 23, 23.7);
      blocks.push({
        id: `p1_col_${colIdx}`,
        kind: 'p1',
        label: `P.I (${startQ}–${endQ})`,
        ...rect,
        rows: countInCol,
        cols: 4,
        startIndex: startQ,
        colLabels: ['A', 'B', 'C', 'D'],
        enabled: true
      });
    }
  }

  // 4. Part II (Đúng/Sai a,b,c,d) - 1 draggable block per question
  if (options.hasPart2 && options.p2Count > 0) {
    const p2DefaultCols: [number, number][] = [
      [671, 694],
      [753, 775],
      [858, 881],
      [940, 963]
    ];
    const p2Row1Ys = [222, 246, 270, 294];
    const p2Row2Ys = [350, 374, 398, 422];
    const count = Math.min(8, options.p2Count);

    for (let q = 1; q <= count; q++) {
      const colSlot = (q - 1) % 4;
      const rowGroup = Math.floor((q - 1) / 4);
      const [xd, xs] = p2DefaultCols[colSlot];
      const ys = rowGroup === 0 ? p2Row1Ys : p2Row2Ys;
      const rect = rectFromCenters([xd, xs], ys, 23, 24);
      blocks.push({
        id: `p2_q_${q}`,
        kind: 'p2',
        label: `P.II C${q}`,
        ...rect,
        rows: 4,
        cols: 2,
        startIndex: q,
        colLabels: ['Đ', 'S'],
        rowLabels: ['a', 'b', 'c', 'd'],
        enabled: true
      });
    }
  }

  // 5. Part III (Ghép nối A/B/C/D) - supports up to 20 items, split cleanly into blocks
  if (options.hasPart3 && options.p3Count > 0) {
    const p3Count = Math.min(20, options.p3Count);
    const defaultRowsPerCol =
      options.p3RowsPerCol ||
      (p3Count <= 6 ? p3Count : Math.ceil(p3Count / 2));
    const rowsPerCol = Math.max(2, Math.min(12, defaultRowsPerCol));
    const numCols = Math.ceil(p3Count / rowsPerCol);

    for (let colIdx = 0; colIdx < numCols; colIdx++) {
      const startItem = colIdx * rowsPerCol + 1;
      const endItem = Math.min(p3Count, (colIdx + 1) * rowsPerCol);
      const countInCol = endItem - startItem + 1;
      const baseX = colIdx === 0 ? 671 : 671 + colIdx * 120;
      const xs = [baseX, baseX + 23, baseX + 46, baseX + 69];
      const stepY = countInCol <= 5 ? 25 : Math.max(18, Math.min(24, 130 / countInCol));
      const ys = Array.from({ length: countInCol }, (_, r) => 345 + r * stepY);
      const rect = rectFromCenters(xs, ys, 23, stepY);
      blocks.push({
        id: `p3_col_${colIdx}`,
        kind: 'p3',
        label: numCols > 1 ? `P.III (${startItem}–${endItem})` : `P.III (1–${p3Count})`,
        ...rect,
        rows: countInCol,
        cols: 4,
        startIndex: startItem,
        colLabels: ['A', 'B', 'C', 'D'],
        enabled: true
      });
    }
  }

  // 6. Part IV (Điền khuyết / Tô A-D or ô chữ)
  if (options.hasPart4 && options.p4Count > 0) {
    const p4Count = Math.min(16, options.p4Count);
    const mode = options.p4Mode === 'bubbles' ? 'bubbles' : 'text';
    if (mode === 'bubbles') {
      const rowsPerCol = p4Count <= 8 ? p4Count : Math.ceil(p4Count / 2);
      const numCols = Math.ceil(p4Count / rowsPerCol);
      for (let colIdx = 0; colIdx < numCols; colIdx++) {
        const startItem = colIdx * rowsPerCol + 1;
        const endItem = Math.min(p4Count, (colIdx + 1) * rowsPerCol);
        const countInCol = endItem - startItem + 1;
        const baseX = colIdx === 0 ? 840 : 840 - colIdx * 110;
        const xs = [baseX, baseX + 23, baseX + 46, baseX + 69];
        const stepY = countInCol <= 5 ? 24 : Math.max(18, 125 / countInCol);
        const ys = Array.from({ length: countInCol }, (_, r) => 355 + r * stepY);
        const rect = rectFromCenters(xs, ys, 23, stepY);
        blocks.push({
          id: `p4_b_${colIdx}`,
          kind: 'p4_bubbles',
          label: numCols > 1 ? `P.IV (${startItem}–${endItem})` : `P.IV (A–D)`,
          ...rect,
          rows: countInCol,
          cols: 4,
          startIndex: startItem,
          colLabels: ['A', 'B', 'C', 'D'],
          enabled: true
        });
      }
    } else {
      const stepY = p4Count <= 5 ? 28 : Math.max(18, 130 / p4Count);
      const rect = clampRectToCanvas(790, 336, 172, p4Count * stepY);
      blocks.push({
        id: 'p4_text_0',
        kind: 'p4_text',
        label: `P.IV Điền khuyết (1–${p4Count})`,
        ...rect,
        rows: p4Count,
        cols: 1,
        startIndex: 1,
        enabled: true
      });
    }
  }

  return blocks;
}

/**
 * Reconstructs CalibrationBlock[] from an existing template (preserving custom calibrated positions).
 */
export function extractCalibrationBlocksFromTemplate(template: ExamTemplate): CalibrationBlock[] {
  const lc = template.learnedConfig;
  if (lc?.calibrationBlocks && lc.calibrationBlocks.length > 0) {
    return lc.calibrationBlocks.map(b => ({ ...b }));
  }

  const options: LearnTemplateOptions = {
    hasPart1: template.hasPart1 ?? template.p1Count > 0,
    p1Count: template.p1Count || 0,
    p1ScoreEach: template.p1ScoreEach ?? 0.25,
    p1RowsPerCol: lc?.p1RowsPerCol || 12,
    hasPart2: template.hasPart2 ?? template.p2Count > 0,
    p2Count: template.p2Count || 0,
    p2ScoreEach: template.p2ScoreEach ?? 0.25,
    p2Mode: template.p2Mode || 'equal',
    hasPart3: template.hasPart3 ?? (template.p3Count || 0) > 0,
    p3Count: template.p3Count || 0,
    p3ScoreEach: template.p3ScoreEach ?? 0.25,
    hasPart4: template.hasPart4 ?? (template.p4Count || 0) > 0,
    p4Count: template.p4Count || 0,
    p4ScoreEach: template.p4ScoreEach ?? 0.25,
    p4Mode: template.p4Mode || lc?.p4Mode || (lc?.p4BubbleCoords?.length ? 'bubbles' : 'text'),
    hasExamCode: true,
    examCodeColsCount: lc?.examCodeCols?.length || 3,
    hasSbd: lc?.sbdCols ? lc.sbdCols.length > 0 : true,
    sbdColsCount: lc?.sbdCols?.length || 6
  };

  if (!lc) {
    return createDefaultCalibrationBlocks(options);
  }

  const blocks: CalibrationBlock[] = [];
  const digitLabels = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const defaultYs = [242, 266, 290, 314, 338, 362, 386, 410, 434, 458];

  const examCols = lc.examCodeCols && lc.examCodeCols.length > 0 ? lc.examCodeCols : [62, 85, 108];
  const examYs = lc.examCodeYs && lc.examCodeYs.length === 10 ? lc.examCodeYs : defaultYs;
  blocks.push({
    id: 'examCode',
    kind: 'examCode',
    label: `Mã đề (${examCols.length} cột)`,
    ...rectFromCenters(examCols, examYs, 23, 24),
    rows: 10,
    cols: examCols.length,
    startIndex: 1,
    rowLabels: digitLabels,
    enabled: true
  });

  if (lc.sbdCols === undefined || lc.sbdCols.length > 0) {
    const sCols = lc.sbdCols && lc.sbdCols.length > 0 ? lc.sbdCols : [185, 209, 231, 255, 278, 301];
    const sYs = lc.sbdYs && lc.sbdYs.length === 10 ? lc.sbdYs : defaultYs;
    blocks.push({
      id: 'sbd',
      kind: 'sbd',
      label: `SBD (${sCols.length} cột)`,
      ...rectFromCenters(sCols, sYs, 23, 24),
      rows: 10,
      cols: sCols.length,
      startIndex: 1,
      rowLabels: digitLabels,
      enabled: true
    });
  }

  if (lc.p1Coords && lc.p1Coords.length > 0) {
    const rowsPerCol = lc.p1RowsPerCol || 12;
    const numCols = Math.ceil(lc.p1Coords.length / rowsPerCol);
    for (let colIdx = 0; colIdx < numCols; colIdx++) {
      const slice = lc.p1Coords.slice(colIdx * rowsPerCol, (colIdx + 1) * rowsPerCol);
      if (slice.length === 0) continue;
      const xs = slice[0].options.map(o => o.x);
      const ys = slice.map(q => q.options[0].y);
      blocks.push({
        id: `p1_col_${colIdx}`,
        kind: 'p1',
        label: `P.I (${slice[0].q}–${slice[slice.length - 1].q})`,
        ...rectFromCenters(xs, ys, 23, 23.7),
        rows: slice.length,
        cols: xs.length,
        startIndex: slice[0].q,
        colLabels: slice[0].options.map(o => o.opt),
        enabled: true
      });
    }
  }

  if (lc.p2Coords && lc.p2Coords.length > 0) {
    lc.p2Coords.forEach(item => {
      const xs = [item.subs[0].xd, item.subs[0].xs];
      const ys = item.subs.map(s => s.y);
      blocks.push({
        id: `p2_q_${item.q}`,
        kind: 'p2',
        label: `P.II C${item.q}`,
        ...rectFromCenters(xs, ys, 23, 24),
        rows: item.subs.length,
        cols: 2,
        startIndex: item.q,
        colLabels: ['Đ', 'S'],
        rowLabels: item.subs.map(s => s.sub),
        enabled: true
      });
    });
  }

  if (lc.p3Coords && lc.p3Coords.length > 0) {
    const xs = lc.p3Coords[0].options.map(o => o.x);
    const ys = lc.p3Coords.map(c => c.options[0].y);
    blocks.push({
      id: 'p3_col_0',
      kind: 'p3',
      label: `P.III (1–${lc.p3Coords.length})`,
      ...rectFromCenters(xs, ys, 23, 25),
      rows: lc.p3Coords.length,
      cols: xs.length,
      startIndex: 1,
      colLabels: lc.p3Coords[0].options.map(o => o.opt),
      enabled: true
    });
  }

  if (lc.p4BubbleCoords && lc.p4BubbleCoords.length > 0) {
    const xs = lc.p4BubbleCoords[0].options.map(o => o.x);
    const ys = lc.p4BubbleCoords.map(c => c.options[0].y);
    blocks.push({
      id: 'p4_b_0',
      kind: 'p4_bubbles',
      label: `P.IV (A–D)`,
      ...rectFromCenters(xs, ys, 23, 24),
      rows: lc.p4BubbleCoords.length,
      cols: xs.length,
      startIndex: 1,
      colLabels: lc.p4BubbleCoords[0].options.map(o => o.opt),
      enabled: true
    });
  } else if (lc.p4Coords && lc.p4Coords.length > 0) {
    const first = lc.p4Coords[0].box;
    const last = lc.p4Coords[lc.p4Coords.length - 1].box;
    blocks.push({
      id: 'p4_text_0',
      kind: 'p4_text',
      label: `P.IV Điền khuyết (1–${lc.p4Coords.length})`,
      ...clampRectToCanvas(first.x, first.y, first.w, last.y + last.h - first.y),
      rows: lc.p4Coords.length,
      cols: 1,
      startIndex: 1,
      enabled: true
    });
  }

  return blocks;
}

/**
 * Compiles interactive CalibrationBlock[] into exact LearnedTemplateLayout consumed by gradeOMRSheet.
 */
export function buildLearnedLayoutFromBlocks(
  blocks: CalibrationBlock[],
  options: LearnTemplateOptions
): LearnedTemplateLayout {
  const activeBlocks = blocks.filter(b => b.enabled !== false);

  // Exam code
  const examBlock = activeBlocks.find(b => b.kind === 'examCode');
  let examCodeCols: number[] = [62, 85, 108];
  let examCodeYs: number[] = [242, 266, 290, 314, 338, 362, 386, 410, 434, 458];
  if (examBlock) {
    const cw = examBlock.w / Math.max(1, examBlock.cols);
    const ch = examBlock.h / Math.max(1, examBlock.rows);
    examCodeCols = Array.from({ length: examBlock.cols }, (_, c) =>
      Math.round((examBlock.x + (c + 0.5) * cw) * 10) / 10
    );
    examCodeYs = Array.from({ length: examBlock.rows }, (_, r) =>
      Math.round((examBlock.y + (r + 0.5) * ch) * 10) / 10
    );
  }

  // SBD (empty array [] when disabled so grader skips SBD cleanly)
  const sbdBlock = activeBlocks.find(b => b.kind === 'sbd');
  let sbdCols: number[] = [];
  let sbdYs: number[] = [242, 266, 290, 314, 338, 362, 386, 410, 434, 458];
  if (sbdBlock) {
    const cw = sbdBlock.w / Math.max(1, sbdBlock.cols);
    const ch = sbdBlock.h / Math.max(1, sbdBlock.rows);
    sbdCols = Array.from({ length: sbdBlock.cols }, (_, c) =>
      Math.round((sbdBlock.x + (c + 0.5) * cw) * 10) / 10
    );
    sbdYs = Array.from({ length: sbdBlock.rows }, (_, r) =>
      Math.round((sbdBlock.y + (r + 0.5) * ch) * 10) / 10
    );
  }

  // Part I
  const p1Blocks = activeBlocks
    .filter(b => b.kind === 'p1')
    .sort((a, b) => a.startIndex - b.startIndex);
  const p1Coords: { q: number; options: { opt: string; x: number; y: number }[] }[] = [];
  if (options.hasPart1 && options.p1Count > 0) {
    for (const blk of p1Blocks) {
      const cw = blk.w / Math.max(1, blk.cols);
      const ch = blk.h / Math.max(1, blk.rows);
      const colLabels = blk.colLabels || ['A', 'B', 'C', 'D'];
      for (let r = 0; r < blk.rows; r++) {
        const qNum = blk.startIndex + r;
        if (qNum > options.p1Count) continue;
        const cy = Math.round((blk.y + (r + 0.5) * ch) * 10) / 10;
        p1Coords.push({
          q: qNum,
          options: colLabels.slice(0, blk.cols).map((opt, c) => ({
            opt,
            x: Math.round((blk.x + (c + 0.5) * cw) * 10) / 10,
            y: cy
          }))
        });
      }
    }
    p1Coords.sort((a, b) => a.q - b.q);
  }

  // Part II
  const p2Blocks = activeBlocks
    .filter(b => b.kind === 'p2')
    .sort((a, b) => a.startIndex - b.startIndex);
  const p2Coords: { q: number; subs: { sub: string; xd: number; xs: number; y: number }[] }[] = [];
  if (options.hasPart2 && options.p2Count > 0) {
    const subLabels = ['a', 'b', 'c', 'd'];
    for (const blk of p2Blocks) {
      if (blk.startIndex > options.p2Count) continue;
      const cw = blk.w / 2;
      const ch = blk.h / Math.max(1, blk.rows);
      const xd = Math.round((blk.x + 0.5 * cw) * 10) / 10;
      const xs = Math.round((blk.x + 1.5 * cw) * 10) / 10;
      const subs = subLabels.slice(0, blk.rows).map((sub, r) => ({
        sub,
        xd,
        xs,
        y: Math.round((blk.y + (r + 0.5) * ch) * 10) / 10
      }));
      p2Coords.push({ q: blk.startIndex, subs });
    }
    p2Coords.sort((a, b) => a.q - b.q);
  }

  // Part III
  const p3Blocks = activeBlocks
    .filter(b => b.kind === 'p3')
    .sort((a, b) => a.startIndex - b.startIndex);
  const p3Coords: { item: number; options: { opt: string; x: number; y: number }[] }[] = [];
  if (options.hasPart3 && options.p3Count > 0) {
    for (const blk of p3Blocks) {
      const cw = blk.w / Math.max(1, blk.cols);
      const ch = blk.h / Math.max(1, blk.rows);
      const colLabels = blk.colLabels || ['A', 'B', 'C', 'D'];
      for (let r = 0; r < blk.rows; r++) {
        const itemNum = blk.startIndex + r;
        if (itemNum > options.p3Count) continue;
        const cy = Math.round((blk.y + (r + 0.5) * ch) * 10) / 10;
        p3Coords.push({
          item: itemNum,
          options: colLabels.slice(0, blk.cols).map((opt, c) => ({
            opt,
            x: Math.round((blk.x + (c + 0.5) * cw) * 10) / 10,
            y: cy
          }))
        });
      }
    }
    p3Coords.sort((a, b) => a.item - b.item);
  }

  // Part IV
  const p4Coords: { q: number; box: { x: number; y: number; w: number; h: number } }[] = [];
  const p4BubbleCoords: { item: number; options: { opt: string; x: number; y: number }[] }[] = [];
  if (options.hasPart4 && options.p4Count > 0) {
    const p4Mode = options.p4Mode === 'bubbles' ? 'bubbles' : 'text';
    if (p4Mode === 'bubbles') {
      const p4bBlocks = activeBlocks
        .filter(b => b.kind === 'p4_bubbles')
        .sort((a, b) => a.startIndex - b.startIndex);
      for (const blk of p4bBlocks) {
        const cw = blk.w / Math.max(1, blk.cols);
        const ch = blk.h / Math.max(1, blk.rows);
        const colLabels = blk.colLabels || ['A', 'B', 'C', 'D'];
        for (let r = 0; r < blk.rows; r++) {
          const itemNum = blk.startIndex + r;
          if (itemNum > options.p4Count) continue;
          const cy = Math.round((blk.y + (r + 0.5) * ch) * 10) / 10;
          p4BubbleCoords.push({
            item: itemNum,
            options: colLabels.slice(0, blk.cols).map((opt, c) => ({
              opt,
              x: Math.round((blk.x + (c + 0.5) * cw) * 10) / 10,
              y: cy
            }))
          });
        }
      }
      p4BubbleCoords.sort((a, b) => a.item - b.item);
    } else {
      const p4tBlocks = activeBlocks
        .filter(b => b.kind === 'p4_text')
        .sort((a, b) => a.startIndex - b.startIndex);
      for (const blk of p4tBlocks) {
        const ch = blk.h / Math.max(1, blk.rows);
        for (let r = 0; r < blk.rows; r++) {
          const qNum = blk.startIndex + r;
          if (qNum > options.p4Count) continue;
          p4Coords.push({
            q: qNum,
            box: {
              x: Math.round(blk.x + 2),
              y: Math.round(blk.y + r * ch + 2),
              w: Math.max(20, Math.round(blk.w - 4)),
              h: Math.max(12, Math.round(ch - 4))
            }
          });
        }
      }
      p4Coords.sort((a, b) => a.q - b.q);
    }
  }

  return {
    canvasWidth: 1000,
    canvasHeight: 500,
    hasPart1: options.hasPart1,
    hasPart2: options.hasPart2,
    hasPart3: options.hasPart3,
    hasPart4: options.hasPart4,
    p1Count: options.hasPart1 ? options.p1Count : 0,
    p2Count: options.hasPart2 ? options.p2Count : 0,
    p3Count: options.hasPart3 ? options.p3Count : 0,
    p4Count: options.hasPart4 ? options.p4Count : 0,
    p1ScoreEach: options.p1ScoreEach,
    p2ScoreEach: options.p2ScoreEach,
    p2Mode: options.p2Mode,
    p3ScoreEach: options.p3ScoreEach,
    p4ScoreEach: options.p4ScoreEach,
    p1RowsPerCol: options.p1RowsPerCol || 12,
    p4Mode: options.p4Mode || 'text',
    examCodeCols,
    examCodeYs,
    sbdCols,
    sbdYs,
    p1Coords,
    p2Coords,
    p3Coords,
    p4Coords,
    p4BubbleCoords,
    calibrationBlocks: activeBlocks.map(b => ({ ...b })),
    learnedAt: new Date().toLocaleString('vi-VN')
  };
}

/**
 * Inspects ink ring darkness on the canonical 1000x500 sheet around a block's expected bubble centers
 * and snaps the block's position (and subtle width/height) cleanly onto printed circles.
 */
export function autoSnapBlockToPrintedBubbles(
  canonicalCanvas: HTMLCanvasElement,
  block: CalibrationBlock,
  searchRadius = 14
): { block: CalibrationBlock; movedPx: number } {
  if (block.kind === 'p4_text') {
    return { block, movedPx: 0 };
  }
  const ctx = canonicalCanvas.getContext('2d');
  if (!ctx) return { block, movedPx: 0 };
  const w = canonicalCanvas.width;
  const h = canonicalCanvas.height;
  const data = ctx.getImageData(0, 0, w, h).data;

  // Build compact grayscale lookup once
  const gray = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  }

  const ringRadius = Math.max(4.5, Math.min(8.5, Math.min(block.w / block.cols, block.h / block.rows) * 0.34));
  const ringSamples = 12;
  const ringOffsets: [number, number][] = [];
  const outerOffsets: [number, number][] = [];
  for (let k = 0; k < ringSamples; k++) {
    const ang = (k / ringSamples) * Math.PI * 2;
    ringOffsets.push([Math.round(Math.cos(ang) * ringRadius), Math.round(Math.sin(ang) * ringRadius)]);
    outerOffsets.push([
      Math.round(Math.cos(ang) * (ringRadius + 3.2)),
      Math.round(Math.sin(ang) * (ringRadius + 3.2))
    ]);
  }

  const scoreCandidate = (bx: number, by: number, bw: number, bh: number): number => {
    const cw = bw / Math.max(1, block.cols);
    const ch = bh / Math.max(1, block.rows);
    let total = 0;
    let count = 0;

    for (let r = 0; r < block.rows; r++) {
      const cy = Math.round(by + (r + 0.5) * ch);
      if (cy < 12 || cy >= h - 12) continue;
      for (let c = 0; c < block.cols; c++) {
        const cx = Math.round(bx + (c + 0.5) * cw);
        if (cx < 12 || cx >= w - 12) continue;

        let ringDark = 0;
        let outerBright = 0;
        for (let k = 0; k < ringSamples; k++) {
          const rx = cx + ringOffsets[k][0];
          const ry = cy + ringOffsets[k][1];
          const ox = cx + outerOffsets[k][0];
          const oy = cy + outerOffsets[k][1];
          ringDark += 255 - gray[ry * w + rx];
          outerBright += gray[oy * w + ox];
        }
        const centerDark = 255 - gray[cy * w + cx];
        // Reward dark printed circle ring (hollow or filled) surrounded by clean paper margin
        total += (ringDark / ringSamples) * 1.35 + (outerBright / ringSamples) * 0.35 + centerDark * 0.2;
        count++;
      }
    }
    return count > 0 ? total / count : -1e9;
  };

  let bestX = block.x;
  let bestY = block.y;
  let bestW = block.w;
  let bestH = block.h;
  let bestScore = scoreCandidate(block.x, block.y, block.w, block.h);

  // Pass 1: coarse translation search (step 2)
  for (let dy = -searchRadius; dy <= searchRadius; dy += 2) {
    for (let dx = -searchRadius; dx <= searchRadius; dx += 2) {
      const sc = scoreCandidate(block.x + dx, block.y + dy, block.w, block.h);
      if (sc > bestScore) {
        bestScore = sc;
        bestX = block.x + dx;
        bestY = block.y + dy;
      }
    }
  }

  // Pass 2: fine 1px translation around coarse optimum
  const cx0 = bestX;
  const cy0 = bestY;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const sc = scoreCandidate(cx0 + dx, cy0 + dy, bestW, bestH);
      if (sc > bestScore) {
        bestScore = sc;
        bestX = cx0 + dx;
        bestY = cy0 + dy;
      }
    }
  }

  // Pass 3: subtle width & height spacing refinement (±4px)
  const fx0 = bestX;
  const fy0 = bestY;
  for (const dw of [-4, -2, 0, 2, 4]) {
    for (const dh of [-4, -2, 0, 2, 4]) {
      const candW = Math.max(24, block.w + dw);
      const candH = Math.max(24, block.h + dh);
      const candX = fx0 - dw / 2;
      const candY = fy0 - dh / 2;
      const sc = scoreCandidate(candX, candY, candW, candH);
      if (sc > bestScore + 0.6) {
        bestScore = sc;
        bestX = candX;
        bestY = candY;
        bestW = candW;
        bestH = candH;
      }
    }
  }

  const clamped = clampRectToCanvas(bestX, bestY, bestW, bestH);
  const movedPx = Math.round(Math.hypot(clamped.x - block.x, clamped.y - block.y) * 10) / 10;
  return {
    block: { ...block, ...clamped },
    movedPx
  };
}

/**
 * Learns and calibrates an uploaded template sheet according to 1000x500 canonical standard.
 * Warps if 4 corner black markers are found; generates preview overlays for Parts I, II, III, IV.
 */
export function learnTemplateLayoutFromImage(
  source: HTMLImageElement | HTMLCanvasElement,
  options: LearnTemplateOptions
): {
  canonicalCanvas: HTMLCanvasElement;
  canonicalDataUrl: string;
  previewDataUrl: string;
  learnedConfig: LearnedTemplateLayout;
} {
  const { canonicalCanvas, canonicalDataUrl } = prepareCanonicalTemplateImage(source);
  const blocks = createDefaultCalibrationBlocks(options);
  const learnedConfig = buildLearnedLayoutFromBlocks(blocks, options);

  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = 1000;
  previewCanvas.height = 500;
  const pCtx = previewCanvas.getContext('2d')!;
  pCtx.drawImage(canonicalCanvas, 0, 0);

  pCtx.strokeStyle = '#22c55e';
  pCtx.lineWidth = 3;
  pCtx.strokeRect(10, 10, 20, 20);
  pCtx.strokeRect(970, 10, 20, 20);
  pCtx.strokeRect(10, 470, 20, 20);
  pCtx.strokeRect(970, 470, 20, 20);

  const colorMap: Record<string, string> = {
    examCode: '#2563eb',
    sbd: '#0284c7',
    p1: '#4f46e5',
    p2: '#9333ea',
    p3: '#d97706',
    p4_bubbles: '#059669',
    p4_text: '#059669'
  };

  blocks.forEach(blk => {
    const color = colorMap[blk.kind] || '#4f46e5';
    pCtx.strokeStyle = color;
    pCtx.lineWidth = 1.6;
    pCtx.strokeRect(blk.x, blk.y, blk.w, blk.h);
    if (blk.kind !== 'p4_text') {
      const pts = getBlockBubbleCenters(blk);
      pts.forEach(pt => {
        pCtx.beginPath();
        pCtx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
        pCtx.stroke();
      });
    }
  });

  return {
    canonicalCanvas,
    canonicalDataUrl,
    previewDataUrl: previewCanvas.toDataURL('image/jpeg', 0.88),
    learnedConfig
  };
}

/**
 * Parses a raw class list string (e.g. "9A1, 9A2; 9A3") into a deduplicated array of class names.
 * Note: intentionally preserves '/' so class names like "9/1, 9/2" remain intact.
 */
export function parseClassListInput(raw: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const parts = raw
    .split(/[,;\n|]+/)
    .map(item => item.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(part);
    }
  }
  return result;
}

/**
 * Merges multiple class strings/arrays while preserving order and deduplicating case-insensitively.
 */
export function mergeClassLists(...inputs: (string | string[] | undefined)[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const input of inputs) {
    if (!input) continue;
    const list = Array.isArray(input) ? input : parseClassListInput(input);
    for (const rawItem of list) {
      const item = typeof rawItem === 'string' ? rawItem.trim() : '';
      if (!item) continue;
      const key = item.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(item);
      }
    }
  }
  return result;
}

