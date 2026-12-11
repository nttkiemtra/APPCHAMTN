import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Sparkles,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Lightbulb,
  Award,
  RefreshCw,
  Users
} from 'lucide-react';
import { ClassAnalytics, ExamSession, GradedRecord, Language } from '../types';
import { AIAnalysisResult, fetchClassScoreAnalysis } from '../services/gemini';
import { appAlert } from '../services/dialogService';

interface AnalyticsTabProps {
  language: Language;
  records: GradedRecord[];
  activeSession?: ExamSession;
}

export const AnalyticsTab: React.FC<AnalyticsTabProps> = ({
  language,
  records,
  activeSession
}) => {
  const isVi = language === 'vi';
  const [selectedClass, setSelectedClass] = useState<string>('ALL');

  const allSessionRecords = activeSession
    ? records.filter(r => r.sessionId === activeSession.id)
    : [];
  const availableClasses = Array.from(
    new Set(allSessionRecords.map(r => r.className).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'vi'));

  const effectiveSelectedClass =
    selectedClass !== 'ALL' && availableClasses.includes(selectedClass) ? selectedClass : 'ALL';

  const sessionRecords = allSessionRecords.filter(
    r => effectiveSelectedClass === 'ALL' || r.className === effectiveSelectedClass
  );
  const displayClassLabel =
    effectiveSelectedClass !== 'ALL'
      ? `Lớp ${effectiveSelectedClass}`
      : availableClasses.length > 1
        ? `${availableClasses.length} lớp (${availableClasses.join(', ')})`
        : availableClasses[0]
          ? `Lớp ${availableClasses[0]}`
          : activeSession?.className
            ? `Lớp ${activeSession.className}`
            : 'Chưa có lớp';

  // Compute analytics
  const total = sessionRecords.length;
  let sumScore = 0;
  let max = 0;
  let min = total > 0 ? 10 : 0;
  let excellent = 0;
  let good = 0;
  let fair = 0;
  let averageCount = 0;
  let weak = 0;

  const distributionBuckets = [
    { range: '0 - <2', count: 0 },
    { range: '2 - <4', count: 0 },
    { range: '4 - <5', count: 0 },
    { range: '5 - <6.5', count: 0 },
    { range: '6.5 - <8', count: 0 },
    { range: '8 - <9', count: 0 },
    { range: '9 - 10', count: 0 },
  ];

  // Question audit accumulator across Parts I, II, III, IV
  const qStatsMap: Record<
    string,
    { question: number; part: string; label: string; correct: number; total: number }
  > = {};

  sessionRecords.forEach(r => {
    const s = r.totalScore;
    sumScore += s;
    if (s > max) max = s;
    if (s < min) min = s;

    if (s >= 9.0) excellent++;
    else if (s >= 8.0) good++;
    else if (s >= 6.5) fair++;
    else if (s >= 5.0) averageCount++;
    else weak++;

    if (s < 2) distributionBuckets[0].count++;
    else if (s < 4) distributionBuckets[1].count++;
    else if (s < 5) distributionBuckets[2].count++;
    else if (s < 6.5) distributionBuckets[3].count++;
    else if (s < 8) distributionBuckets[4].count++;
    else if (s < 9) distributionBuckets[5].count++;
    else distributionBuckets[6].count++;

    // Part I Question analysis
    (r.breakdownP1 || []).forEach(p1 => {
      const k = `p1_${p1.question}`;
      if (!qStatsMap[k]) {
        qStatsMap[k] = {
          question: p1.question,
          part: 'Phần I',
          label: `P.I · Câu ${p1.question}`,
          correct: 0,
          total: 0
        };
      }
      qStatsMap[k].total++;
      if (p1.isCorrect) qStatsMap[k].correct++;
    });

    // Part II Question analysis (count sub-items a, b, c, d accuracy)
    (r.breakdownP2 || []).forEach(p2 => {
      const k = `p2_${p2.question}`;
      if (!qStatsMap[k]) {
        qStatsMap[k] = {
          question: p2.question,
          part: 'Phần II',
          label: `P.II · Câu ${p2.question}`,
          correct: 0,
          total: 0
        };
      }
      qStatsMap[k].total += 4;
      qStatsMap[k].correct += Math.max(0, Math.min(4, p2.correctCount || 0));
    });

    // Part III Matching analysis
    (r.breakdownP3 || []).forEach(p3 => {
      const k = `p3_${p3.item}`;
      if (!qStatsMap[k]) {
        qStatsMap[k] = {
          question: p3.item,
          part: 'Phần III',
          label: `P.III · Cặp ${p3.item}`,
          correct: 0,
          total: 0
        };
      }
      qStatsMap[k].total++;
      if (p3.isCorrect) qStatsMap[k].correct++;
    });

    // Part IV Fill-in analysis
    (r.breakdownP4 || []).forEach(p4 => {
      const k = `p4_${p4.question}`;
      if (!qStatsMap[k]) {
        qStatsMap[k] = {
          question: p4.question,
          part: 'Phần IV',
          label: `P.IV · Câu ${p4.question}`,
          correct: 0,
          total: 0
        };
      }
      qStatsMap[k].total++;
      if (p4.isCorrect) qStatsMap[k].correct++;
    });
  });

  const average = total > 0 ? Number((sumScore / total).toFixed(2)) : 0;
  const passRate = total > 0 ? Number((((total - weak) / total) * 100).toFixed(1)) : 0;

  const questionStats = Object.entries(qStatsMap)
    .map(([key, data]) => {
      const correctPercent = Math.round((data.correct / Math.max(1, data.total)) * 100);
      return {
        key,
        question: data.question,
        part: data.part,
        label: data.label,
        correctPercent,
        wrongCount: Math.max(0, data.total - data.correct)
      };
    })
    .sort((a, b) => a.correctPercent - b.correctPercent);

  const statsObj: ClassAnalytics = {
    total,
    average,
    max,
    min,
    passRate,
    excellent,
    good,
    fair,
    averageCount,
    weak,
    distribution: distributionBuckets,
    questionStats
  };

  // Gemini AI Analysis State
  const [aiAnalysis, setAiAnalysis] = useState<AIAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  useEffect(() => {
    setAiAnalysis(null);
  }, [activeSession?.id, effectiveSelectedClass]);

  const runAiAnalysis = async () => {
    if (!activeSession || total === 0) {
      appAlert(
        isVi
          ? 'Vui lòng chấm ít nhất 1 bài thi trước khi phân tích phổ điểm.'
          : 'Please grade at least 1 exam before running AI analysis.',
        'warning'
      );
      return;
    }
    setIsAnalyzing(true);
    const result = await fetchClassScoreAnalysis(activeSession.name, displayClassLabel, activeSession.subject, statsObj);
    setAiAnalysis(result);
    setIsAnalyzing(false);
  };

  if (!activeSession) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-10 sm:p-12 text-center text-slate-500 text-xs space-y-2.5">
        <BarChart3 className="w-12 h-12 text-slate-300 mx-auto" />
        <p className="font-bold text-slate-700 text-sm">
          {isVi ? 'Chưa có đợt chấm nào để phân tích phổ điểm.' : 'No grading session selected.'}
        </p>
        <p className="max-w-md mx-auto text-slate-600">
          {isVi
            ? 'Hãy tạo đợt chấm mới ở tab "Soi Chấm" và chấm bài để xem biểu đồ phân tích.'
            : 'Create a new grading session in the Scanner tab to view analytics.'}
        </p>
      </div>
    );
  }

  const maxDistCount = Math.max(...distributionBuckets.map(b => b.count), 1);

  return (
    <div className="space-y-6">
      {/* HEADER BAR */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-800">
              {isVi ? 'Phân Tích Phổ Điểm & Đánh Giá Năng Lực' : 'Grade Analytics & Insights'}
            </h2>
            <span className="bg-indigo-100 text-indigo-800 text-xs px-2.5 py-0.5 rounded-lg font-bold">
              {displayClassLabel}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isVi
              ? `Đợt: ${activeSession.name} • Biểu đồ phổ điểm, độ khó từng câu và nhận xét sư phạm tự động.`
              : 'Score distribution histogram, item difficulty metrics, and automated AI pedagogical insights.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full md:w-auto">
          {availableClasses.length > 0 && (
            <select
              value={effectiveSelectedClass}
              onChange={e => setSelectedClass(e.target.value)}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] text-xs font-bold px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-full truncate"
            >
              <option value="ALL">Tất cả lớp trong đợt ({allSessionRecords.length} bài)</option>
              {availableClasses.map(cls => {
                const cnt = allSessionRecords.filter(r => r.className === cls).length;
                return (
                  <option key={cls} value={cls}>
                    Lớp {cls} ({cnt} bài)
                  </option>
                );
              })}
            </select>
          )}

          <button
            onClick={runAiAnalysis}
            disabled={isAnalyzing || total === 0}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50 text-white font-extrabold rounded-xl text-xs shadow-md transition flex items-center justify-center gap-2 flex-shrink-0 whitespace-nowrap"
          >
            {isAnalyzing ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 text-amber-300" />
            )}
            <span>{isAnalyzing ? 'Đang phân tích...' : (isVi ? 'Phân Tích Bằng Gemini AI' : 'Run Gemini AI Analysis')}</span>
          </button>
        </div>
      </div>

      {total > 0 ? (
        <>
          {/* STATS OVERVIEW CARDS */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
              <span className="text-[11px] font-semibold text-slate-500 block">Điểm trung bình (ĐTB)</span>
              <div className="text-2xl font-black text-indigo-700 mt-1">{average.toFixed(2)}</div>
              <span className="text-[10px] text-slate-400">Trên thang điểm 10</span>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
              <span className="text-[11px] font-semibold text-slate-500 block">Tỉ lệ đạt (≥ 5.0đ)</span>
              <div className="text-2xl font-black text-emerald-600 mt-1">{passRate}%</div>
              <span className="text-[10px] text-slate-400">{total - weak}/{total} học sinh</span>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
              <span className="text-[11px] font-semibold text-slate-500 block">Điểm cao nhất</span>
              <div className="text-2xl font-black text-blue-600 mt-1">{max.toFixed(2)}</div>
              <span className="text-[10px] text-slate-400">Thấp nhất: {min.toFixed(2)}đ</span>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
              <span className="text-[11px] font-semibold text-slate-500 block">Số bài thi đã chấm</span>
              <div className="text-2xl font-black text-slate-800 mt-1">{total}</div>
              <span className="text-[10px] text-slate-400">{displayClassLabel}</span>
            </div>
          </div>

          {/* DISTRIBUTION HISTOGRAM & CLASSIFICATION */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* SCORE HISTOGRAM */}
            <div className="lg:col-span-8 bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs sm:text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-indigo-600" />
                  <span>Biểu Đồ Phổ Điểm — {displayClassLabel}</span>
                </h3>
                <span className="text-xs text-slate-500 font-medium">{total} học sinh</span>
              </div>

              {/* Horizontal Bars */}
              <div className="space-y-2.5 pt-2">
                {distributionBuckets.map((bucket, i) => {
                  const pct = Math.round((bucket.count / total) * 100);
                  const barWidth = Math.max(4, Math.round((bucket.count / maxDistCount) * 100));
                  return (
                    <div key={i} className="flex items-center gap-3 text-xs">
                      <span className="w-16 font-semibold text-slate-600 text-right">{bucket.range}đ</span>
                      <div className="flex-1 bg-slate-100 rounded-lg h-6 overflow-hidden relative flex items-center">
                        <div
                          className={`h-full rounded-lg transition-all duration-500 ${
                            i >= 5 ? 'bg-emerald-500' : i >= 3 ? 'bg-indigo-500' : 'bg-rose-500'
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                        <span className="absolute left-2.5 text-[11px] font-bold text-slate-800 drop-shadow-sm">
                          {bucket.count > 0 ? `${bucket.count} HS (${pct}%)` : '0'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* CLASSIFICATION BREAKDOWN */}
            <div className="lg:col-span-4 bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col justify-between space-y-3">
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-500" />
                <span>Xếp Loại Học Lực</span>
              </h3>

              <div className="space-y-2 text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex justify-between items-center">
                  <span className="font-bold text-emerald-900">Xuất sắc (9.0 - 10)</span>
                  <span className="font-extrabold text-emerald-700">{excellent} HS ({Math.round((excellent / total) * 100)}%)</span>
                </div>
                <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 flex justify-between items-center">
                  <span className="font-bold text-blue-900">Giỏi (8.0 - 8.9)</span>
                  <span className="font-extrabold text-blue-700">{good} HS ({Math.round((good / total) * 100)}%)</span>
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 flex justify-between items-center">
                  <span className="font-bold text-indigo-900">Khá (6.5 - 7.9)</span>
                  <span className="font-extrabold text-indigo-700">{fair} HS ({Math.round((fair / total) * 100)}%)</span>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex justify-between items-center">
                  <span className="font-bold text-amber-900">Trung bình (5.0 - 6.4)</span>
                  <span className="font-extrabold text-amber-700">{averageCount} HS ({Math.round((averageCount / total) * 100)}%)</span>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex justify-between items-center">
                  <span className="font-bold text-rose-900">Chưa đạt (&lt; 5.0)</span>
                  <span className="font-extrabold text-rose-700">{weak} HS ({Math.round((weak / total) * 100)}%)</span>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 text-center pt-2 border-t border-slate-100">
                Chuẩn đánh giá năng lực theo Thông tư Bộ GD&ĐT
              </div>
            </div>
          </div>

          {/* QUESTION DIFFICULTY / ITEM ANALYSIS TABLE */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>Phân Tích Độ Khó &amp; Các Câu Học Sinh Hay Mắc Lỗi Nhất</span>
              </h3>
              <span className="text-[11px] text-slate-500">Xếp theo tỉ lệ làm đúng tăng dần</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 pt-1">
              {questionStats.map(item => (
                <div
                  key={item.key}
                  className={`p-2.5 rounded-xl border text-xs text-center transition ${
                    item.correctPercent < 50
                      ? 'bg-rose-50/80 border-rose-200 text-rose-900'
                      : item.correctPercent < 75
                      ? 'bg-amber-50/80 border-amber-200 text-amber-900'
                      : 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <div className="font-bold">{item.label}</div>
                  <div className="text-base font-black mt-0.5 tabular-nums">{item.correctPercent}%</div>
                  <div className="text-[10px] opacity-80">
                    {item.wrongCount} {item.part === 'Phần II' ? 'ý sai' : 'em sai'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* GEMINI AI PEDAGOGICAL INSIGHTS CARD */}
          {aiAnalysis && (
            <div className="bg-gradient-to-br from-indigo-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-5 sm:p-6 shadow-md border border-indigo-700/50 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-700/60 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-black shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-white">
                      Báo Cáo Sư Phạm Tự Động Từ Gemini AI
                    </h3>
                    <p className="text-[11px] text-indigo-300">
                      Mô hình Gemini • Phân tích chuyên sâu cho {displayClassLabel}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                  {aiAnalysis.difficultyAssessment || 'Độ phân hóa tốt'}
                </span>
              </div>

              {/* General Summary */}
              <div className="p-3.5 bg-white/10 rounded-xl border border-white/10 text-xs leading-relaxed text-indigo-100">
                <strong className="text-white block mb-1">Đánh giá tổng quan chất lượng bài làm:</strong>
                {aiAnalysis.generalSummary}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {/* Identified Weaknesses */}
                <div className="bg-rose-950/40 border border-rose-800/40 rounded-xl p-3.5 space-y-2">
                  <div className="font-bold text-rose-300 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-rose-400" />
                    <span>Các lỗ hổng kiến thức học sinh hay nhầm lẫn:</span>
                  </div>
                  <ul className="space-y-1.5 text-rose-100 pl-4 list-disc">
                    {aiAnalysis.topWeaknesses?.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>

                {/* Recommended Teaching Actions */}
                <div className="bg-emerald-950/40 border border-emerald-800/40 rounded-xl p-3.5 space-y-2">
                  <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                    <Lightbulb className="w-4 h-4 text-emerald-400" />
                    <span>Hành động sư phạm khuyến nghị cho tiết dạy tới:</span>
                  </div>
                  <ul className="space-y-1.5 text-emerald-100 pl-4 list-disc">
                    {aiAnalysis.teachingRecommendations?.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Student Encouragement */}
              <div className="p-3 bg-amber-500/15 border border-amber-400/30 rounded-xl text-xs text-amber-200">
                <strong className="text-amber-300">Lời nhắn động viên gửi học sinh: </strong>
                {aiAnalysis.studentEncouragement}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-12 text-center text-slate-400 text-xs space-y-2">
          <BarChart3 className="w-12 h-12 text-slate-300 mx-auto" />
          <p className="font-semibold text-slate-600">Chưa có bài thi nào được chấm trong đợt này để phân tích phổ điểm.</p>
          <p>Thầy/Cô hãy chuyển sang tab "Soi Camera & Chấm Bài" để chấm bài trước nhé.</p>
        </div>
      )}
    </div>
  );
};
