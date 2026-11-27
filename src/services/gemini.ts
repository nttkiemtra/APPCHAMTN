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

export async function fetchClassScoreAnalysis(
  sessionName: string,
  className: string,
  subject: string,
  stats: ClassAnalytics
): Promise<AIAnalysisResult | null> {
  try {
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
          max: stats.max,
          min: stats.min,
          passRate: stats.passRate,
          excellent: stats.excellent,
          good: stats.good,
          fair: stats.fair,
          averageCount: stats.averageCount,
          weak: stats.weak,
        },
        questionsAudit
      })
    });

    if (!response.ok) {
      throw new Error(`Server returned ${response.status}`);
    }

    const data = await response.json();
    return data.analysis as AIAnalysisResult;
  } catch (error) {
    console.warn('AI Score analysis error:', error);
    return null;
  }
}

export async function fetchIndividualStudentFeedback(
  studentName: string,
  className: string,
  totalScore: number,
  examCode: string,
  incorrectQuestions: any[]
): Promise<StudentAIFeedback | null> {
  try {
    const response = await fetch('/api/student-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentName,
        className,
        totalScore,
        examCode,
        incorrectQuestions
      })
    });

    if (!response.ok) {
      throw new Error(`Server returned ${response.status}`);
    }

    const data = await response.json();
    return data.feedback as StudentAIFeedback;
  } catch (error) {
    console.warn('AI student feedback error:', error);
    return null;
  }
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
} | null> {
  try {
    const response = await fetch('/api/parse-answer-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText, p1Count, p2Count, p3Count, p4Count, p4Mode })
    });

    if (!response.ok) {
      throw new Error(`Server returned ${response.status}`);
    }

    const data = await response.json();
    return data.keys;
  } catch (error) {
    console.warn('AI parse key error:', error);
    return null;
  }
}
