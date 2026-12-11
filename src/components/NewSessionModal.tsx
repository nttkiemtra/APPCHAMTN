import React, { useState } from 'react';
import { X, Layers } from 'lucide-react';
import { ExamTemplate, Language } from '../types';
import { appAlert } from '../services/dialogService';

interface NewSessionModalProps {
  language: Language;
  templates: ExamTemplate[];
  onClose: () => void;
  onCreateSession: (
    name: string,
    classes: string[],
    subject: string,
    templateId: string,
    defaultCode: string,
    openAnswerKeysAfter?: boolean,
    academicYear?: string,
    semester?: string
  ) => void;
}

export const NewSessionModal: React.FC<NewSessionModalProps> = ({
  language,
  templates,
  onClose,
  onCreateSession
}) => {
  const isVi = language === 'vi';
  const [academicYear, setAcademicYear] = useState('2026 - 2027');
  const [semester, setSemester] = useState('HK1');
  const [subject, setSubject] = useState('Tin học');
  const [name, setName] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    templates[0]?.id || 'tmpl_qm2025'
  );

  const submitSession = (openKeysAfter: boolean) => {
    if (!academicYear.trim()) {
      appAlert(isVi ? 'Vui lòng chọn hoặc nhập năm học.' : 'Please enter academic year.', 'warning');
      return;
    }
    if (!name.trim()) {
      appAlert(isVi ? 'Vui lòng nhập tên đợt chấm.' : 'Please enter session name.', 'warning');
      return;
    }
    onCreateSession(
      name.trim(),
      [],
      subject.trim() || 'Tin học',
      selectedTemplateId || templates[0]?.id || 'tmpl_qm2025',
      '101',
      openKeysAfter,
      academicYear.trim(),
      semester || 'HK1'
    );
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitSession(true);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[92dvh] overflow-y-auto flex flex-col">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-sm shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-800 truncate">
                {isVi ? 'Tạo Đợt Chấm Mới' : 'Create New Grading Session'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isVi
                  ? 'Chọn năm học, tên đợt & mẫu phiếu — tên lớp sẽ nhập khi bắt đầu chấm'
                  : 'Set session details & template — enter classes when starting to grade'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 rounded-xl shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8">
              <label className="block font-bold text-slate-700 mb-1.5">
                {isVi ? 'Năm học *:' : 'Academic Year *:'}
              </label>
              <input
                type="text"
                list="omr-academic-year-options"
                value={academicYear}
                onChange={e => setAcademicYear(e.target.value)}
                placeholder="VD: 2026 - 2027"
                className="w-full min-h-[42px] sm:min-h-[38px] bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold px-3 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
              <datalist id="omr-academic-year-options">
                <option value="2025 - 2026" />
                <option value="2026 - 2027" />
                <option value="2027 - 2028" />
                <option value="2028 - 2029" />
              </datalist>
            </div>

            <div className="sm:col-span-4">
              <label className="block font-bold text-slate-700 mb-1.5">
                {isVi ? 'Học kỳ:' : 'Semester:'}
              </label>
              <select
                value={semester}
                onChange={e => setSemester(e.target.value)}
                className="w-full min-h-[42px] sm:min-h-[38px] bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold px-2.5 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="HK1">Học kỳ 1 (HK1)</option>
                <option value="HK2">Học kỳ 2 (HK2)</option>
                <option value="Hè">Ôn tập / Hè</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 sm:gap-1.5 -mt-1.5">
            {['2025 - 2026', '2026 - 2027', '2027 - 2028'].map(yr => (
              <button
                key={yr}
                type="button"
                onClick={() => setAcademicYear(yr)}
                className={`min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                  academicYear.trim() === yr
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 hover:bg-indigo-50 text-slate-700 border-slate-200'
                }`}
              >
                NH {yr}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-7">
              <label className="block font-bold text-slate-700 mb-1.5">
                {isVi ? 'Tên đợt chấm *:' : 'Grading Session Name *:'}
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="VD: Giữa HK1, Thường xuyên 2..."
                autoFocus
                className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold px-3 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div className="sm:col-span-5">
              <label className="block font-bold text-slate-700 mb-1.5">
                {isVi ? 'Môn học:' : 'Subject:'}
              </label>
              <input
                type="text"
                list="omr-subject-options"
                value={subject}
                onChange={e => setSubject(e.target.value)}
                placeholder="VD: Tin học, Toán..."
                className="w-full bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold px-3 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <datalist id="omr-subject-options">
                <option value="Tin học" />
                <option value="Toán" />
                <option value="Khoa học tự nhiên" />
                <option value="Tiếng Anh" />
                <option value="Lịch sử và Địa lí" />
                <option value="Giáo dục công dân" />
                <option value="Công nghệ" />
              </datalist>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              {isVi ? 'Mẫu phiếu OMR gắn cho đợt này:' : 'OMR Sheet Template:'}
            </label>
            <select
              value={selectedTemplateId}
              onChange={e => setSelectedTemplateId(e.target.value)}
              className="w-full bg-emerald-50/60 border border-emerald-300 text-emerald-950 text-xs font-bold px-3 py-2.5 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {templates.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.p1Count} TN
                  {t.p2Count ? ` + ${t.p2Count} ĐS` : ''}
                  {t.p3Count ? ` + ${t.p3Count} GN` : ''}
                  {t.p4Count ? ` + ${t.p4Count} ĐK` : ''})
                </option>
              ))}
            </select>
          </div>

          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-[11px] leading-relaxed space-y-1">
            <div className="font-bold flex items-center gap-1.5 text-indigo-900">
              <span>⚡ Quy tắc chấm thống nhất:</span>
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
              <li>
                {isVi
                  ? 'Đợt chấm gắn liền với mẫu phiếu đã chọn. Sau khi tạo, hệ thống sẽ mở ngay bảng Đáp Án để Thầy/Cô thiết lập đáp án cho các mã đề.'
                  : 'Session binds to selected template. You will be routed to Answer Keys to configure exam codes.'}
              </li>
              <li>
                {isVi
                  ? 'Sau khi cài đặt xong đáp án, tính năng nhập lớp và chấm bài sẽ tự động mở khóa.'
                  : 'Class entry and scanning unlock automatically once answer keys are configured.'}
              </li>
            </ul>
          </div>

          <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 mt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-medium rounded-xl transition"
            >
              {isVi ? 'Hủy' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
            >
              <span>{isVi ? 'Tạo & Cài Đặt Đáp Án Ngay ➔' : 'Create & Configure Keys ➔'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
