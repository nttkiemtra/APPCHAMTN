import { ExamTemplate } from '../types';

export interface TemplateQuestionPlan {
  p1Count: number;
  p1Start: number;
  p1End: number;

  p2Count: number;
  p2Start: number;
  p2End: number;

  p3Count: number;
  p3Grouped: boolean; // true when p3Count >= 4 && p3Count % 4 === 0 (4 sub-items per question)
  p3QuestionCount: number;
  p3Start: number;
  p3End: number;

  p4Count: number;
  isP4Bubbles: boolean;
  p4Grouped: boolean; // true when bubble mode && p4Count >= 4 && p4Count % 4 === 0
  p4QuestionCount: number;
  p4Start: number;
  p4End: number;

  totalQuestions: number;
}

export type TemplatePartInput = Pick<
  ExamTemplate,
  'p1Count' | 'p2Count' | 'p3Count' | 'p4Count' | 'p4Mode' | 'learnedConfig'
>;

export function isTemplateP4Bubbles(template?: TemplatePartInput | null): boolean {
  if (!template) return false;
  return (
    template.p4Mode === 'bubbles' ||
    Boolean(template.learnedConfig?.p4BubbleCoords?.length)
  );
}

/**
 * Computes strictly increasing integer question numbers across Parts I → IV
 * while preserving internal 1-based storage indices inside AnswerKeyData and grading breakdowns.
 *
 * Example (`12 TN, 2 ĐS, 1 GN (4 ý), 1 ĐK (4 ý)`):
 *  - Phần I: Câu 1 – 12
 *  - Phần II: Câu 13 – 14 (13a–13d, 14a–14d)
 *  - Phần III: Câu 15 (15.1–15.4)
 *  - Phần IV: Câu 16 (16.1–16.4)
 */
export function getTemplateQuestionPlan(template?: TemplatePartInput | null): TemplateQuestionPlan {
  const p1Count = Math.max(0, template?.p1Count || 0);
  const p2Count = Math.max(0, template?.p2Count || 0);
  const p3Count = Math.max(0, template?.p3Count || 0);
  const p4Count = Math.max(0, template?.p4Count || 0);
  const isP4Bubbles = isTemplateP4Bubbles(template);

  const p1Start = 1;
  const p1End = p1Count;

  const p2Start = p1Count + 1;
  const p2End = p2Count > 0 ? p2Start + p2Count - 1 : p1End;

  const p3Grouped = p3Count >= 4 && p3Count % 4 === 0;
  const p3QuestionCount = p3Count > 0 ? (p3Grouped ? p3Count / 4 : p3Count) : 0;
  const p3Start = p1Count + p2Count + 1;
  const p3End = p3QuestionCount > 0 ? p3Start + p3QuestionCount - 1 : p3Start - 1;

  const p4Grouped = isP4Bubbles && p4Count >= 4 && p4Count % 4 === 0;
  const p4QuestionCount = p4Count > 0 ? (p4Grouped ? p4Count / 4 : p4Count) : 0;
  const p4Start = p1Count + p2Count + p3QuestionCount + 1;
  const p4End = p4QuestionCount > 0 ? p4Start + p4QuestionCount - 1 : p4Start - 1;

  return {
    p1Count,
    p1Start,
    p1End,
    p2Count,
    p2Start,
    p2End,
    p3Count,
    p3Grouped,
    p3QuestionCount,
    p3Start,
    p3End,
    p4Count,
    isP4Bubbles,
    p4Grouped,
    p4QuestionCount,
    p4Start,
    p4End,
    totalQuestions: p1Count + p2Count + p3QuestionCount + p4QuestionCount
  };
}

export function getP2DisplayQuestionNumber(
  internalQ: number,
  template?: TemplatePartInput | null
): number {
  const plan = getTemplateQuestionPlan(template);
  return plan.p2Start + (internalQ - 1);
}

export function getP3DisplayInfo(
  internalItem: number,
  template?: TemplatePartInput | null
): { qNum: number; subIdx: number | null; excelLabel: string; uiLabel: string } {
  const plan = getTemplateQuestionPlan(template);
  if (plan.p3Grouped) {
    const qNum = plan.p3Start + Math.floor((internalItem - 1) / 4);
    const subIdx = ((internalItem - 1) % 4) + 1;
    return {
      qNum,
      subIdx,
      excelLabel: `${qNum}.${subIdx}`,
      uiLabel: `Câu ${qNum}.${subIdx}`
    };
  }
  const qNum = plan.p3Start + (internalItem - 1);
  return {
    qNum,
    subIdx: null,
    excelLabel: `${qNum}`,
    uiLabel: `Câu ${qNum}`
  };
}

export function getP4DisplayInfo(
  internalItem: number,
  template?: TemplatePartInput | null
): { qNum: number; subIdx: number | null; excelLabel: string; uiLabel: string } {
  const plan = getTemplateQuestionPlan(template);
  if (plan.p4Grouped) {
    const qNum = plan.p4Start + Math.floor((internalItem - 1) / 4);
    const subIdx = ((internalItem - 1) % 4) + 1;
    return {
      qNum,
      subIdx,
      excelLabel: `${qNum}.${subIdx}`,
      uiLabel: `Câu ${qNum}.${subIdx}`
    };
  }
  const qNum = plan.p4Start + (internalItem - 1);
  return {
    qNum,
    subIdx: null,
    excelLabel: `${qNum}`,
    uiLabel: `Câu ${qNum}`
  };
}

export function formatTemplateRangeSummary(template?: TemplatePartInput | null): string {
  const plan = getTemplateQuestionPlan(template);
  const parts: string[] = [];
  if (plan.p1Count > 0) {
    parts.push(`P1: Câu ${plan.p1Start}–${plan.p1End} (${plan.p1Count} TN)`);
  }
  if (plan.p2Count > 0) {
    const range = plan.p2Start === plan.p2End ? `Câu ${plan.p2Start}` : `Câu ${plan.p2Start}–${plan.p2End}`;
    parts.push(`P2: ${range} (${plan.p2Count} Đ/S)`);
  }
  if (plan.p3Count > 0) {
    const range = plan.p3Start === plan.p3End ? `Câu ${plan.p3Start}` : `Câu ${plan.p3Start}–${plan.p3End}`;
    parts.push(
      `P3: ${range} (${plan.p3Grouped ? `${plan.p3QuestionCount} câu / ${plan.p3Count} ý GN` : `${plan.p3Count} cặp GN`})`
    );
  }
  if (plan.p4Count > 0) {
    const range = plan.p4Start === plan.p4End ? `Câu ${plan.p4Start}` : `Câu ${plan.p4Start}–${plan.p4End}`;
    parts.push(
      `P4: ${range} (${plan.isP4Bubbles ? `${plan.p4Count} ý ĐK tô A–D` : `${plan.p4Count} câu ĐK`})`
    );
  }
  return parts.join(' • ');
}

export function buildTemplateFileSlug(template: ExamTemplate): string {
  const asciiName = template.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return asciiName || template.id;
}
