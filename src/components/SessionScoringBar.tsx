import React, { useEffect, useState } from 'react';
import { Sliders, CheckCircle2, AlertTriangle } from 'lucide-react';
import { ExamTemplate, Language, SessionScoringConfig } from '../types';
import { calculateTemplateMaxScore } from '../services/omr';

interface SessionScoringBarProps {
  language: Language;
  sessionName: string;
  template: ExamTemplate;
  scoring: SessionScoringConfig;
  examCodesCount: number;
  onChangeScoring: (next: SessionScoringConfig) => void;
  className?: string;
}

export const SessionScoringBar: React.FC<SessionScoringBarProps> = ({
  language,
  sessionName,
  template,
  scoring,
  examCodesCount,
  onChangeScoring,
  className = ''
}) => {
  const isVi = language === 'vi';

  const [p1Draft, setP1Draft] = useState(String(scoring.p1ScoreEach));
  const [p2Draft, setP2Draft] = useState(String(scoring.p2ScoreEach));
  const [p3Draft, setP3Draft] = useState(String(scoring.p3ScoreEach));
  const [p4Draft, setP4Draft] = useState(String(scoring.p4ScoreEach));

  useEffect(() => {
    setP1Draft(String(scoring.p1ScoreEach));
  }, [scoring.p1ScoreEach, template.id, sessionName]);

  useEffect(() => {
    setP2Draft(String(scoring.p2ScoreEach));
  }, [scoring.p2ScoreEach, template.id, sessionName]);

  useEffect(() => {
    setP3Draft(String(scoring.p3ScoreEach));
  }, [scoring.p3ScoreEach, template.id, sessionName]);

  useEffect(() => {
    setP4Draft(String(scoring.p4ScoreEach));
  }, [scoring.p4ScoreEach, template.id, sessionName]);

  const handleNumberInput = (
    raw: string,
    setDraft: (v: string) => void,
    field: 'p1ScoreEach' | 'p2ScoreEach' | 'p3ScoreEach' | 'p4ScoreEach'
  ) => {
    setDraft(raw);
    const normalized = raw.replace(',', '.').trim();
    if (normalized === '' || normalized.endsWith('.')) return;
    const parsed = Number(normalized);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 10) {
      onChangeScoring({
        ...scoring,
        [field]: Math.round(parsed * 1000) / 1000
      });
    }
  };

  const handleBlurNormalize = (
    draft: string,
    setDraft: (v: string) => void,
    field: 'p1ScoreEach' | 'p2ScoreEach' | 'p3ScoreEach' | 'p4ScoreEach'
  ) => {
    const parsed = Number(draft.replace(',', '.').trim());
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10 || draft.trim() === '') {
      setDraft(String(scoring[field]));
      return;
    }
    const clean = Math.round(parsed * 1000) / 1000;
    setDraft(String(clean));
    if (clean !== scoring[field]) {
      onChangeScoring({
        ...scoring,
        [field]: clean
      });
    }
  };

  const maxScore = calculateTemplateMaxScore(template, scoring);
  const isTenScale = Math.abs(maxScore - 10) < 0.005;

  const p1Count = template.p1Count || 0;
  const p2Count = template.p2Count || 0;
  const p3Count = template.p3Count || 0;
  const p4Count = template.p4Count || 0;
  const isP4Bubbles =
    template.p4Mode === 'bubbles' ||
    Boolean(template.learnedConfig?.p4BubbleCoords?.length);

  return (
    <div className={`rounded-xl border border-indigo-200 bg-white p-3 space-y-2.5 shadow-xs ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sliders className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span className="text-[11px] font-bold text-slate-800">
            {isVi
              ? `Thang điểm mẫu "${template.name}" của đợt "${sessionName}":`
              : `Scoring for "${template.name}" in "${sessionName}":`}
          </span>
          <span className="text-[11px] text-indigo-700 font-semibold">
            {isVi
              ? `(Chỉnh 1 lần — tự động áp dụng cả ${examCodesCount} mã đề)`
              : `(Set once — applies to all ${examCodesCount} codes)`}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold border tabular-nums ${
            isTenScale
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-300'
          }`}
          title={
            isTenScale
              ? 'Tổng điểm tối đa các phần đúng chuẩn thang 10'
              : 'Tổng điểm tối đa các phần hiện khác 10.00đ'
          }
        >
          {isTenScale ? (
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
          ) : (
            <AlertTriangle className="w-3 h-3 text-amber-600" />
          )}
          <span>
            {isVi ? 'Tổng thang điểm:' : 'Max total:'} {maxScore.toFixed(2)}đ
            {!isTenScale && (isVi ? ' (khác 10đ)' : ' (≠ 10)')}
          </span>
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
        {/* Part I */}
        {p1Count > 0 && (
          <div className="p-2 rounded-lg bg-indigo-50/60 border border-indigo-200/80 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-indigo-950 truncate">
                Phần I ({p1Count} câu TN)
              </div>
              <div className="text-[10px] text-indigo-700 font-medium tabular-nums">
                Tối đa {(p1Count * scoring.p1ScoreEach).toFixed(2)}đ
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <input
                type="number"
                step={0.05}
                min={0}
                max={10}
                value={p1Draft}
                onChange={e => handleNumberInput(e.target.value, setP1Draft, 'p1ScoreEach')}
                onBlur={() => handleBlurNormalize(p1Draft, setP1Draft, 'p1ScoreEach')}
                className="w-16 min-h-[40px] sm:min-h-0 bg-white border border-indigo-300 text-slate-900 text-xs font-extrabold px-1.5 py-1 rounded-md text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                aria-label="Điểm mỗi câu Phần I"
              />
              <span className="text-[10px] font-bold text-slate-600">đ/câu</span>
            </div>
          </div>
        )}

        {/* Part II */}
        {p2Count > 0 && (
          <div className="p-2 rounded-lg bg-purple-50/60 border border-purple-200/80 flex flex-wrap items-center justify-between gap-1.5">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-purple-950 truncate">
                Phần II ({p2Count} câu Đ/S)
              </div>
              <div className="text-[10px] text-purple-700 font-medium tabular-nums">
                Tối đa{' '}
                {(
                  p2Count *
                  (scoring.p2Mode === 'ladder' ? 1.0 : 4 * scoring.p2ScoreEach)
                ).toFixed(2)}
                đ
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <select
                value={scoring.p2Mode}
                onChange={e =>
                  onChangeScoring({
                    ...scoring,
                    p2Mode: e.target.value === 'ladder' ? 'ladder' : 'equal'
                  })
                }
                className="min-h-[40px] sm:min-h-0 bg-white border border-purple-300 text-slate-900 text-[11px] font-bold px-1.5 py-1 rounded-md focus:outline-none focus:ring-2 focus:ring-purple-500"
                aria-label="Cách tính điểm Phần II"
              >
                <option value="equal">Đều/ý</option>
                <option value="ladder">Bậc thang BGD</option>
              </select>
              {scoring.p2Mode === 'equal' && (
                <>
                  <input
                    type="number"
                    step={0.05}
                    min={0}
                    max={10}
                    value={p2Draft}
                    onChange={e => handleNumberInput(e.target.value, setP2Draft, 'p2ScoreEach')}
                    onBlur={() => handleBlurNormalize(p2Draft, setP2Draft, 'p2ScoreEach')}
                    className="w-14 min-h-[40px] sm:min-h-0 bg-white border border-purple-300 text-slate-900 text-xs font-extrabold px-1 py-1 rounded-md text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-purple-500"
                    aria-label="Điểm mỗi ý Phần II"
                  />
                  <span className="text-[10px] font-bold text-slate-600">đ/ý</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Part III */}
        {p3Count > 0 && (
          <div className="p-2 rounded-lg bg-amber-50/60 border border-amber-200/80 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-950 truncate">
                Phần III ({p3Count} cặp)
              </div>
              <div className="text-[10px] text-amber-700 font-medium tabular-nums">
                Tối đa {(p3Count * scoring.p3ScoreEach).toFixed(2)}đ
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <input
                type="number"
                step={0.05}
                min={0}
                max={10}
                value={p3Draft}
                onChange={e => handleNumberInput(e.target.value, setP3Draft, 'p3ScoreEach')}
                onBlur={() => handleBlurNormalize(p3Draft, setP3Draft, 'p3ScoreEach')}
                className="w-16 min-h-[40px] sm:min-h-0 bg-white border border-amber-300 text-slate-900 text-xs font-extrabold px-1.5 py-1 rounded-md text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500"
                aria-label="Điểm mỗi cặp Phần III"
              />
              <span className="text-[10px] font-bold text-slate-600">đ/cặp</span>
            </div>
          </div>
        )}

        {/* Part IV */}
        {p4Count > 0 && (
          <div className="p-2 rounded-lg bg-emerald-50/60 border border-emerald-200/80 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-emerald-950 truncate">
                Phần IV ({p4Count} {isP4Bubbles ? 'ý' : 'câu'})
              </div>
              <div className="text-[10px] text-emerald-700 font-medium tabular-nums">
                Tối đa {(p4Count * scoring.p4ScoreEach).toFixed(2)}đ
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <input
                type="number"
                step={0.05}
                min={0}
                max={10}
                value={p4Draft}
                onChange={e => handleNumberInput(e.target.value, setP4Draft, 'p4ScoreEach')}
                onBlur={() => handleBlurNormalize(p4Draft, setP4Draft, 'p4ScoreEach')}
                className="w-16 min-h-[40px] sm:min-h-0 bg-white border border-emerald-300 text-slate-900 text-xs font-extrabold px-1.5 py-1 rounded-md text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                aria-label="Điểm mỗi câu Phần IV"
              />
              <span className="text-[10px] font-bold text-slate-600">
                {isP4Bubbles ? 'đ/ý' : 'đ/câu'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
