import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  X,
  Search,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Layers,
  ShieldCheck,
  FileSpreadsheet,
  Smartphone,
  Download
} from 'lucide-react';
import { ExamTemplate } from '../types';
import { TabType } from './NavigationTabs';
import {
  APP_GUIDE_UPDATED_AT,
  APP_GUIDE_VERSION,
  GUIDE_CHANGELOG,
  GUIDE_FEATURES,
  GUIDE_WORKFLOW_STEPS,
  buildLiveTemplateGuideLines
} from '../data/userGuide';
import { downloadSampleAnswerKeyExcel } from '../services/answerKeyImport';

interface UserGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTemplate?: ExamTemplate | null;
  templatesCount: number;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  onNavigateTab: (tab: TabType) => void;
}

type GuideSection = 'workflow' | 'features' | 'changelog';

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  isOpen,
  onClose,
  activeTemplate,
  templatesCount,
  isSuperAdmin,
  isAdmin,
  onNavigateTab
}) => {
  const [section, setSection] = useState<GuideSection>('workflow');
  const [searchQuery, setSearchQuery] = useState('');

  const liveTemplateInfo = useMemo(
    () => buildLiveTemplateGuideLines(activeTemplate),
    [activeTemplate]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredWorkflow = useMemo(() => {
    if (!normalizedQuery) return GUIDE_WORKFLOW_STEPS;
    return GUIDE_WORKFLOW_STEPS.filter(
      step =>
        step.title.toLowerCase().includes(normalizedQuery) ||
        step.summary.toLowerCase().includes(normalizedQuery) ||
        step.tips.some(t => t.toLowerCase().includes(normalizedQuery))
    );
  }, [normalizedQuery]);

  const filteredFeatures = useMemo(() => {
    const visible = GUIDE_FEATURES.filter(f => !f.adminOnly || isAdmin || isSuperAdmin);
    if (!normalizedQuery) return visible;
    return visible.filter(
      f =>
        f.title.toLowerCase().includes(normalizedQuery) ||
        f.summary.toLowerCase().includes(normalizedQuery) ||
        f.actions.some(a => a.toLowerCase().includes(normalizedQuery)) ||
        (f.superAdminNote || '').toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery, isAdmin, isSuperAdmin]);

  if (!isOpen) return null;

  const roleLabel = isSuperAdmin
    ? 'Super Admin'
    : isAdmin
    ? 'Admin'
    : 'Giáo viên';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[92dvh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/40 flex items-center justify-center shrink-0">
              <BookOpen className="w-4.5 h-4.5 text-indigo-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
                  Hướng Dẫn Sử Dụng &amp; Quy Trình Chấm Thi
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-bold">
                  v{APP_GUIDE_VERSION} • Tự đồng bộ
                </span>
              </div>
              <p className="text-[11px] text-slate-300 truncate">
                Vai trò đang xem: <strong className="text-white">{roleLabel}</strong> • Cập nhật {APP_GUIDE_UPDATED_AT} • {templatesCount} mẫu phiếu
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center transition shrink-0"
            title="Đóng hướng dẫn"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-nav & Search */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setSection('workflow')}
              className={`px-3 py-1.5 rounded-lg transition whitespace-nowrap ${
                section === 'workflow' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Quy trình 6 bước
            </button>
            <button
              type="button"
              onClick={() => setSection('features')}
              className={`px-3 py-1.5 rounded-lg transition whitespace-nowrap ${
                section === 'features' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Các chức năng
            </button>
            <button
              type="button"
              onClick={() => setSection('changelog')}
              className={`px-3 py-1.5 rounded-lg transition whitespace-nowrap ${
                section === 'changelog' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cập nhật mới
            </button>
          </div>

          {section !== 'changelog' && (
            <div className="relative w-full sm:w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Tìm nhanh (VD: SBD, ZIP, Excel)..."
                className="w-full min-h-[36px] pl-8 pr-3 py-1 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4 text-xs bg-white">
          {/* Live Active Template Reference Card (always reflects live template edits & sequential numbering) */}
          {activeTemplate && section !== 'changelog' && (
            <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-extrabold text-indigo-950 truncate">
                      Mẫu phiếu đang chọn: {activeTemplate.name}
                    </div>
                    <div className="text-[11px] text-indigo-800">
                      Tự động cập nhật thứ tự câu số nguyên tăng dần &amp; định dạng file Excel mẫu
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void downloadSampleAnswerKeyExcel(activeTemplate, ['101', '102', '103'])}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải Excel mẫu đúng mẫu này</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {liveTemplateInfo.rows.map(row => (
                  <div
                    key={row.part}
                    className={`p-2 rounded-xl border text-[11px] ${row.colorClass}`}
                  >
                    <div className="font-extrabold">{row.part}</div>
                    <div className="font-bold mt-0.5">{row.range}</div>
                    <div className="opacity-85">{row.detail}</div>
                    <div className="font-mono text-[10px] mt-1 opacity-90">{row.excelFormat}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* WORKFLOW TAB */}
          {section === 'workflow' && (
            <div className="space-y-3">
              {filteredWorkflow.length === 0 ? (
                <div className="text-center py-8 text-slate-500">Không tìm thấy bước phù hợp với từ khóa.</div>
              ) : (
                filteredWorkflow.map(step => (
                  <div
                    key={step.id}
                    className="p-3.5 sm:p-4 rounded-2xl border border-slate-200 bg-slate-50/50 hover:border-indigo-300 transition space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                          {step.order}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-extrabold text-slate-900 text-sm">
                            {step.title}
                          </h3>
                          <p className="text-slate-600 mt-0.5 leading-relaxed">
                            {step.summary}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {step.deviceHint && (
                          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-semibold text-slate-600">
                            <Smartphone className="w-3 h-3 text-slate-400" />
                            <span>{step.deviceHint}</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateTab(step.tab);
                            onClose();
                          }}
                          className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition"
                        >
                          <span>Mở ngay</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <ul className="space-y-1 pl-9 text-[11px] text-slate-700">
                      {step.tips.map((tip, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
          )}

          {/* FEATURES TAB */}
          {section === 'features' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredFeatures.length === 0 ? (
                <div className="col-span-full text-center py-8 text-slate-500">
                  Không tìm thấy chức năng phù hợp.
                </div>
              ) : (
                filteredFeatures.map(feat => (
                  <div
                    key={feat.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-white hover:border-indigo-300 shadow-2xs flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-indigo-600 shrink-0" />
                        <h3 className="font-extrabold text-slate-900 text-sm truncate">
                          {feat.title}
                        </h3>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                          {feat.badge}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onNavigateTab(feat.id);
                          onClose();
                        }}
                        className="text-[11px] font-bold text-indigo-600 hover:underline shrink-0"
                      >
                        Đi tới →
                      </button>
                    </div>
                    <p className="text-slate-600 leading-relaxed">{feat.summary}</p>
                    <ul className="space-y-1 text-[11px] text-slate-700 pt-1">
                      {feat.actions.map((act, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>
                    {feat.superAdminNote && isSuperAdmin && (
                      <div className="mt-1 p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                        <span>{feat.superAdminNote}</span>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* CHANGELOG TAB */}
          {section === 'changelog' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Tài liệu hướng dẫn này gắn trực tiếp với cấu hình ứng dụng và mẫu phiếu hiện tại. Mỗi khi cập nhật chức năng mới hoặc thay đổi tên/cấu trúc mẫu phiếu, hướng dẫn sẽ tự động hiển thị phiên bản và quy tắc mới nhất.
                </span>
              </div>

              {GUIDE_CHANGELOG.map(log => (
                <div
                  key={log.version}
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[11px] font-extrabold">
                        v{log.version}
                      </span>
                      <h3 className="font-extrabold text-slate-900 text-sm">{log.title}</h3>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500">{log.date}</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-700 pl-1">
                    {log.items.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px] text-slate-500 shrink-0">
          <span>Bấm biểu tượng <strong>?</strong> trên thanh trên cùng bất cứ lúc nào để mở lại hướng dẫn.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg font-bold text-xs transition"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
