import { ExamTemplate } from '../types';
import { TabType } from '../components/NavigationTabs';
import { ROOT_ADMIN_EMAIL } from '../services/memberService';
import {
  formatTemplateRangeSummary,
  getTemplateQuestionPlan
} from '../services/questionNumbering';

/**
 * Single source of truth for the in-app User Guide & Workflow documentation.
 * NOTE FOR FUTURE UPDATES: Whenever a feature, tab, scoring rule, or export format
 * changes in the app, update APP_GUIDE_VERSION, GUIDE_CHANGELOG, and the relevant
 * section below — the Guide modal updates automatically from this manifest plus
 * live template/role state.
 */
export const APP_GUIDE_VERSION = '2.6';
export const APP_GUIDE_UPDATED_AT = '25/12/2026';

export interface GuideWorkflowStep {
  id: string;
  order: number;
  title: string;
  tab: TabType;
  summary: string;
  tips: string[];
  deviceHint?: string;
}

export interface GuideFeatureDoc {
  id: TabType;
  title: string;
  badge: string;
  summary: string;
  actions: string[];
  adminOnly?: boolean;
  superAdminNote?: string;
}

export interface GuideChangelogEntry {
  version: string;
  date: string;
  title: string;
  items: string[];
}

export const GUIDE_WORKFLOW_STEPS: GuideWorkflowStep[] = [
  {
    id: 'step_session',
    order: 1,
    title: 'Chọn Đợt Chấm & Mẫu Phiếu',
    tab: 'scanner',
    summary:
      'Tạo đợt chấm mới (tên đợt, năm học, học kỳ, môn học) và gắn đúng mẫu phiếu in cho học sinh.',
    tips: [
      'Mỗi đợt chấm cố định 1 mẫu phiếu để tránh nhầm thang điểm; nếu cần đổi mẫu hãy bấm "Sửa đợt chấm".',
      'Khi có nhiều lớp cùng thi một đề, dùng chung một đợt chấm rồi chọn từng lớp ở bước 2.'
    ],
    deviceHint: 'Máy tính hoặc Điện thoại'
  },
  {
    id: 'step_answer_keys',
    order: 2,
    title: 'Cài Đặt & Nhập Đáp Án Chuẩn',
    tab: 'answerKeys',
    summary:
      'Thiết lập đáp án cho tất cả mã đề trước khi mở khóa nhập lớp. Hỗ trợ 3 cách nhập nhanh: Excel/CSV, Ảnh chụp đề đáp án, hoặc dán văn bản.',
    tips: [
      'Bấm "Tải Excel mẫu" để nhận đúng file đáp án đã tô màu theo từng phần, kẻ khung rõ ràng và đánh số câu liên tục tăng dần.',
      'Thứ tự câu luôn tăng dần (ví dụ mẫu 12 TN + 2 Đ/S + 1 GN + 1 ĐK: Phần I là Câu 1–12, Phần II là Câu 13–14, Phần III là Câu 15, Phần IV là Câu 16).',
      'Cài đặt thang điểm từng phần ngay trên thanh cấu hình phía trên — tự động áp dụng đồng đều cho mọi mã đề.'
    ],
    deviceHint: 'Nên làm trên Máy tính'
  },
  {
    id: 'step_roster',
    order: 3,
    title: 'Nhập Danh Sách Lớp (Tùy chọn)',
    tab: 'history',
    summary:
      'Nhập danh sách học sinh từ Excel/CSV (SBD, Họ tên, Lớp) để ứng dụng tự động điền tên học sinh theo Số báo danh khi chấm.',
    tips: [
      'Học sinh nào quét có SBD trùng danh sách lớp sẽ tự động hiển thị đúng Họ tên.',
      'Nếu là bài kiểm tra thường xuyên không tô SBD, bạn có thể tắt công tắc "Nhận diện SBD" ở Bước 3.'
    ],
    deviceHint: 'Nên làm trên Máy tính'
  },
  {
    id: 'step_scan',
    order: 4,
    title: 'Soi Camera / Chụp / Tải PDF Chấm Bài',
    tab: 'scanner',
    summary:
      'Chọn lớp ở Bước 2 rồi quét trực tiếp qua Camera, chụp ảnh nét bằng điện thoại, tải file PDF/ảnh từ máy hoặc mở thẳng từ Google Drive.',
    tips: [
      'Giữ 4 ô vuông đen ở góc phiếu nằm gọn trong khung, đủ ánh sáng và tránh bóng tay.',
      'Nếu học sinh tô bút chì nhạt, kéo "Độ nhạy" lên 70%–85% (chế độ Bút chì mờ).',
      'Các bài nghi ngờ tô mờ, tô trùng hoặc thiếu mã đề/SBD sẽ được lưu thêm ảnh gốc sạch để phúc khảo luôn sắc nét.'
    ],
    deviceHint: 'Quét tốt nhất trên Điện thoại / Máy scan'
  },
  {
    id: 'step_review',
    order: 5,
    title: 'Lọc Bài Nghi Ngờ & Phúc Khảo',
    tab: 'history',
    summary:
      'Vào Sổ Điểm, dùng bộ lọc nhanh (Tất cả / Lỗi / Tô mờ / Trùng SBD) để kiểm tra lại bài cần rà soát và phúc khảo từng câu trực tiếp trên ảnh gốc rõ nét.',
    tips: [
      'Sau khi chỉnh đáp án và bấm Lưu trong màn hình Phúc khảo, app tự quay lại đúng ảnh minh chứng bài vừa sửa để bạn dễ rà tiếp bài sau.',
      'Dùng nút "Bài trước / Bài tiếp" trên ảnh minh chứng để duyệt nhanh cả lớp.'
    ],
    deviceHint: 'Tốt nhất trên Máy tính'
  },
  {
    id: 'step_export',
    order: 6,
    title: 'Xuất Bảng Điểm Excel, ZIP & Xem Phổ Điểm',
    tab: 'analytics',
    summary:
      'Xuất file Excel điểm lớp, tải gói ZIP (tự động chia thư mục theo từng lớp và đặt tên ảnh theo SBD + Họ tên + Mã đề + Điểm), và xem thống kê phổ điểm.',
    tips: [
      'Khi hoàn thành xong kỳ thi, dùng mục "Lưu trữ" để dọn ảnh nặng và giữ sổ điểm gọn nhẹ.',
      'Dữ liệu điểm và đợt chấm tự động đồng bộ lên Cloud và Google Drive khi bạn đã đăng nhập.'
    ],
    deviceHint: 'Tốt nhất trên Máy tính'
  }
];

export const GUIDE_FEATURES: GuideFeatureDoc[] = [
  {
    id: 'scanner',
    title: 'Soi Chấm',
    badge: 'Chấm chính',
    summary: 'Thiết lập Đợt chấm / Lớp, điều chỉnh công tắc Nhận diện SBD & Độ nhạy, soi camera trực tiếp, chụp ảnh, tải file ảnh/PDF hoặc mở từ Google Drive.',
    actions: [
      'Chuyển tab không làm tự thu gọn thanh Bước 1–3; bạn chủ động bấm "Thu gọn" khi cần mở rộng khung soi.',
      'Chấm xong 1 lớp bấm "Kết thúc chấm" để lưu riêng và chuyển nhanh sang lớp tiếp theo.',
      'Tự động bắt nét, đọc mã đề, SBD và lưu kèm ảnh minh chứng.'
    ]
  },
  {
    id: 'history',
    title: 'Sổ Điểm',
    badge: 'Rà soát & Xuất',
    summary: 'Quản lý toàn bộ bài đã chấm theo đợt và lớp, lọc nhanh bài lỗi / tô mờ / trùng SBD, nhập danh sách lớp Excel/CSV và xuất bảng điểm / gói ZIP.',
    actions: [
      'Bấm vào bài để mở Ảnh minh chứng, sau đó bấm "Phúc khảo / Chấm lại bài này" để sửa trực tiếp.',
      'Khi xuất ZIP, hệ thống tự chia thư mục `Lop_<TenLop>/` và đặt tên ảnh dễ tìm.',
      'Trên điện thoại các nút phụ được gom vào menu "Khác ▾" cho gọn tay.'
    ]
  },
  {
    id: 'analytics',
    title: 'Phổ Điểm',
    badge: 'Thống kê',
    summary: 'Theo dõi điểm trung bình, cao nhất, thấp nhất, tỷ lệ đạt, phân bố mức điểm và tỷ lệ đúng/sai từng câu để rút kinh nghiệm giảng dạy.',
    actions: [
      'Lọc theo đợt chấm hoặc lớp cụ thể để so sánh kết quả.',
      'Nhận diện nhanh các câu học sinh sai nhiều nhất.'
    ]
  },
  {
    id: 'templates',
    title: 'Mẫu Phiếu',
    badge: 'Quản lý mẫu',
    summary: 'Xem, sao chép (Ctrl+V vào Word), tải ảnh PNG, tải file Excel đáp án mẫu đúng cấu trúc từng mẫu phiếu, chỉnh độ nhạy camera hoặc tự tạo/căn tọa độ mẫu mới.',
    actions: [
      'Nút "Đ/A Mẫu" trên từng thẻ tải ngay đúng file đáp án Excel có màu & kẻ khung cho mẫu đó.',
      'Cho phép tạo mẫu phiếu tùy chỉnh và kéo-thả căn tọa độ từng vùng ô tô.'
    ],
    superAdminNote: `Chỉ Super Admin (${ROOT_ADMIN_EMAIL}) có nút "Sửa tên & TT" để đổi tên, nhãn, khối lớp và mô tả của mọi mẫu phiếu (tự đồng bộ cho toàn bộ giáo viên).`
  },
  {
    id: 'answerKeys',
    title: 'Đáp Án',
    badge: 'Mã đề',
    summary: 'Quản lý đa mã đề cho từng đợt chấm, số thứ tự câu tăng dần liên tục qua các phần I → IV, và nhập đáp án nhanh từ Excel, Ảnh chụp hoặc Văn bản.',
    actions: [
      'File Excel mẫu có màu phân biệt từng phần (P1 Xanh dương, P2 Xanh lá, P3 Vàng hổ phách, P4 Tím) và kẻ khung đậm giữa các phần.',
      'Hỗ trợ cả kiểu đánh số liên tục (13a, 15.1, 16.1) lẫn kiểu cũ (1a, 1) khi nhập lại từ Excel.',
      'Mỗi thay đổi đều được tự động lưu ngay lập tức.'
    ]
  },
  {
    id: 'members',
    title: 'Thành Viên',
    badge: 'Phân quyền',
    summary: 'Quản lý danh sách giáo viên được phép sử dụng, thời hạn sử dụng (ngày bắt đầu – kết thúc), khóa/mở khóa và xem nhật ký thao tác Admin.',
    actions: [
      'Hỗ trợ thêm nhanh thành viên, gia hạn hàng loạt và cảnh báo tài khoản sắp hết hạn.',
      'Nhật ký thao tác Admin ghi lại lịch sử thêm, gia hạn, khóa, đổi quyền và xóa (không thể sửa/xóa).'
    ],
    adminOnly: true
  },
  {
    id: 'security',
    title: 'Bảo Mật',
    badge: '2FA',
    summary: 'Thiết lập mã PIN bảo mật 2 lớp (2FA) và quản lý khóa phiên đăng nhập trên 1 thiết bị để bảo vệ dữ liệu chấm thi.',
    actions: [
      'Có thể bật/tắt 2FA bất kỳ lúc nào ngay trong tab này.',
      'Khi đăng nhập thiết bị mới, hệ thống tự đảm bảo tính toàn vẹn dữ liệu đồng bộ.'
    ]
  }
];

export const GUIDE_CHANGELOG: GuideChangelogEntry[] = [
  {
    version: '2.6',
    date: '25/12/2026',
    title: 'Excel đáp án có màu & khung, đánh số câu liên tục, sửa mẫu phiếu & hướng dẫn động',
    items: [
      'File Excel đáp án mẫu được tô màu phân tách từng phần (I–IV), kẻ khung rõ ràng, đóng băng dòng tiêu đề và tải đúng theo mẫu phiếu đang chọn.',
      'Thứ tự câu luôn đảm bảo số nguyên tăng dần liên tục (ví dụ: Phần I Câu 1–12, Phần II Câu 13–14, Phần III Câu 15, Phần IV Câu 16) trên cả giao diện, phúc khảo và Excel.',
      `Bổ sung quyền cho Super Admin (${ROOT_ADMIN_EMAIL}) sửa tên, nhãn, khối lớp và mô tả của tất cả mẫu phiếu (đồng bộ Cloud cho mọi giáo viên).`,
      'Thêm trung tâm Hướng dẫn sử dụng động tự cập nhật theo mẫu phiếu đang dùng và vai trò tài khoản.'
    ]
  },
  {
    version: '2.5',
    date: '25/12/2026',
    title: 'Giao diện PC 1 hàng siêu gọn & giữ nguyên trạng thái Bước 1–3',
    items: [
      'Gom thanh điều hướng Soi Chấm → Bảo Mật lên cùng hàng trên cùng của banner PC và bỏ các nút thừa (Đám mây, 2FA, VI).',
      'Thu gọn tối đa chiều cao khu vực Bước 1 → Bước 3 trên PC và sửa lỗi tự thu gọn khi chuyển qua lại giữa các tab.'
    ]
  },
  {
    version: '2.4',
    date: '25/12/2026',
    title: 'Nhập đáp án từ Excel/Ảnh, danh sách lớp SBD & ZIP chia thư mục',
    items: [
      'Thêm nhập đáp án nhanh từ file Excel/CSV hoặc ảnh chụp đề đáp án bằng AI.',
      'Hỗ trợ nhập danh sách lớp từ Excel/CSV để tự điền tên học sinh theo SBD.',
      'Lưu xong khi phúc khảo sẽ quay lại đúng ảnh minh chứng đang mở; tải ZIP tự chia thư mục theo lớp.'
    ]
  }
];

export function buildLiveTemplateGuideLines(template?: ExamTemplate | null): {
  summary: string;
  rows: Array<{ part: string; range: string; detail: string; excelFormat: string; colorClass: string }>;
} {
  if (!template) {
    return { summary: 'Chưa chọn mẫu phiếu', rows: [] };
  }
  const plan = getTemplateQuestionPlan(template);
  const rows: Array<{ part: string; range: string; detail: string; excelFormat: string; colorClass: string }> = [];

  if (plan.p1Count > 0) {
    rows.push({
      part: 'Phần I (Trắc nghiệm)',
      range: `Câu ${plan.p1Start} – ${plan.p1End}`,
      detail: `${plan.p1Count} câu (A, B, C, D)`,
      excelFormat: `P1 | ${plan.p1Start}..${plan.p1End}`,
      colorClass: 'bg-blue-50 border-blue-200 text-blue-900'
    });
  }
  if (plan.p2Count > 0) {
    const r = plan.p2Start === plan.p2End ? `Câu ${plan.p2Start}` : `Câu ${plan.p2Start} – ${plan.p2End}`;
    rows.push({
      part: 'Phần II (Đúng / Sai)',
      range: r,
      detail: `${plan.p2Count} câu (mỗi câu 4 ý a, b, c, d)`,
      excelFormat: `P2 | ${plan.p2Start}a..${plan.p2End}d`,
      colorClass: 'bg-emerald-50 border-emerald-200 text-emerald-900'
    });
  }
  if (plan.p3Count > 0) {
    const r = plan.p3Start === plan.p3End ? `Câu ${plan.p3Start}` : `Câu ${plan.p3Start} – ${plan.p3End}`;
    rows.push({
      part: 'Phần III (Ghép nối)',
      range: r,
      detail: plan.p3Grouped
        ? `${plan.p3QuestionCount} câu (${plan.p3Count} ý tô A–D)`
        : `${plan.p3Count} cặp (tô A–D)`,
      excelFormat: plan.p3Grouped
        ? `P3 | ${plan.p3Start}.1..${plan.p3End}.4`
        : `P3 | ${plan.p3Start}..${plan.p3End}`,
      colorClass: 'bg-amber-50 border-amber-200 text-amber-900'
    });
  }
  if (plan.p4Count > 0) {
    const r = plan.p4Start === plan.p4End ? `Câu ${plan.p4Start}` : `Câu ${plan.p4Start} – ${plan.p4End}`;
    rows.push({
      part: 'Phần IV (Điền khuyết)',
      range: r,
      detail: plan.isP4Bubbles
        ? `${plan.p4Count} ý tô A–D`
        : `${plan.p4Count} câu trả lời ngắn`,
      excelFormat: plan.p4Grouped
        ? `P4 | ${plan.p4Start}.1..${plan.p4End}.4`
        : `P4 | ${plan.p4Start}..${plan.p4End}`,
      colorClass: 'bg-violet-50 border-violet-200 text-violet-900'
    });
  }

  return {
    summary: formatTemplateRangeSummary(template),
    rows
  };
}
