import { ClassAnalytics } from '../types';

export interface AIAnalysisResult {
  generalSummary: string;
  topWeaknesses: string[];
  teachingRecommendations: string[];
  studentEncouragement: string;
  difficultyAssessment: string;
}

export interface StudentAIFeedback {
  evaluation: string;
  strength: string;
  improvement: string;
  message: string;
}

async function readApiError(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (body && typeof body.error === 'string' && body.error.trim()) {
      return body.error.trim();
    }
  } catch {
    // Fallback to HTTP status text
  }
  return `Không thể kết nối dịch vụ AI (mã lỗi ${response.status}).`;
}

export async function fetchClassScoreAnalysis(
  sessionName: string,
  className: string,
  subject: string,
  stats: ClassAnalytics
): Promise<AIAnalysisResult> {
  const questionsAudit = stats.questionStats.filter(q => q.correctPercent < 60).slice(0, 8);
  const response = await fetch('/api/analyze-scores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionName,
      className,
      subject,
      stats: {
        total: stats.total,
        average: stats.average,
        averagePercent: stats.averagePercent,
        max: stats.max,
        min: stats.min,
        passRate: stats.passRate,
        maxScore: stats.maxScore ?? 10,
        passThreshold: stats.passThreshold,
        includedPartsLabel: stats.includedPartsLabel,
        excellent: stats.excellent,
        good: stats.good,
        fair: stats.fair,
        averageCount: stats.averageCount,
        weak: stats.weak,
      },
      questionsAudit,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.success || !data?.analysis) {
    throw new Error(data?.error || 'Gemini AI không trả về dữ liệu phân tích hợp lệ.');
  }
  return data.analysis as AIAnalysisResult;
}

export async function fetchIndividualStudentFeedback(
  studentName: string,
  className: string,
  totalScore: number,
  examCode: string,
  incorrectQuestions: any[],
  maxScore: number = 10
): Promise<StudentAIFeedback> {
  const response = await fetch('/api/student-feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      studentName,
      className,
      totalScore,
      maxScore,
      examCode,
      incorrectQuestions,
    }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.success || !data?.feedback) {
    throw new Error(data?.error || 'Gemini AI không trả về nhận xét hợp lệ.');
  }
  return data.feedback as StudentAIFeedback;
}

export async function parseAnswerKeyFromRawText(
  rawText: string,
  p1Count: number = 12,
  p2Count: number = 4,
  p3Count: number = 0,
  p4Count: number = 0,
  p4Mode: 'bubbles' | 'text' = 'text'
): Promise<{
  p1: Record<string, string>;
  p2: Record<string, Record<string, string>>;
  p3?: Record<string, string>;
  p4?: Record<string, string>;
}> {
  const response = await fetch('/api/parse-answer-key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rawText, p1Count, p2Count, p3Count, p4Count, p4Mode }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.success || !data?.keys) {
    throw new Error(data?.error || 'Không trích xuất được đáp án từ văn bản.');
  }
  return data.keys;
}

export async function parseAnswerKeyFromImage(
  imageDataUrl: string,
  p1Count: number = 12,
  p2Count: number = 4,
  p3Count: number = 0,
  p4Count: number = 0,
  p4Mode: 'bubbles' | 'text' = 'text'
): Promise<{
  keys: {
    p1: Record<string, string>;
    p2: Record<string, Record<string, string>>;
    p3?: Record<string, string>;
    p4?: Record<string, string>;
  };
  detectedExamCode?: string;
}> {
  const response = await fetch('/api/parse-answer-key-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageDataUrl, p1Count, p2Count, p3Count, p4Count, p4Mode }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const data = await response.json();
  if (!data?.success || !data?.keys) {
    throw new Error(data?.error || 'Không nhận diện được đáp án từ ảnh chụp.');
  }
  return {
    keys: data.keys,
    detectedExamCode: typeof data.detectedExamCode === 'string' && data.detectedExamCode.trim()
      ? data.detectedExamCode.trim()
      : undefined,
  };
}

