import React, { useState } from 'react';
import {
  Users,
  UserPlus,
  Calendar,
  Clock,
  ShieldCheck,
  ShieldAlert,
  Search,
  CheckCircle,
  AlertTriangle,
  Lock,
  Unlock,
  Trash2,
  RefreshCw,
  Sparkles,
  Info,
  CalendarPlus,
  UserCheck,
  History,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { AdminAuditAction, AdminAuditLog, AppMember, Language, UserProfile } from '../types';
import {
  ROOT_ADMIN_EMAIL,
  getTodayDateString,
  addOneYearDateString,
  addDaysToDateString,
  calculateDaysRemaining,
  saveMemberToCloud,
  updateMemberFieldsOnCloud,
  deleteMemberFromCloud,
  emailToDocId,
  logAdminAction,
  fetchAdminLogsFromCloud
} from '../services/memberService';
import { appAlert, appConfirm, appToast } from '../services/dialogService';

interface MembersTabProps {
  members: AppMember[];
  onMembersChange: (newMembers: AppMember[]) => void;
  onRefreshMembers?: () => Promise<AppMember[]>;
  currentUserProfile: UserProfile | null;
  language: Language;
}

export const MembersTab: React.FC<MembersTabProps> = ({
  members,
  onMembersChange,
  onRefreshMembers,
  currentUserProfile,
  language
}) => {
  const isVi = language === 'vi';
  const isRootAdminCurrentUser =
    currentUserProfile?.email?.toLowerCase() === ROOT_ADMIN_EMAIL;
  const isAdmin =
    isRootAdminCurrentUser ||
    currentUserProfile?.role === 'admin';
  const canManageMember = (m: AppMember) => {
    const isTargetRoot = m.email.toLowerCase() === ROOT_ADMIN_EMAIL;
    if (isTargetRoot) return false;
    if (isRootAdminCurrentUser) return true;
    return isAdmin && m.role !== 'admin';
  };

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'user'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expiring' | 'expired' | 'locked' | 'expired_or_locked'>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [extendingMember, setExtendingMember] = useState<AppMember | null>(null);

  // New Member Form
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'user' | 'admin'>('user');
  const [newStartDate, setNewStartDate] = useState(getTodayDateString());
  const [newEndDate, setNewEndDate] = useState(addOneYearDateString());
  const [endDateTouched, setEndDateTouched] = useState(false);
  const [newNotes, setNewNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Extend Modal Form
  const [extendEndDate, setExtendEndDate] = useState('');

  // Basic immutable Admin Audit Log (lazily loaded on expand to keep Firestore read quota low)
  const [isLogsOpen, setIsLogsOpen] = useState(false);
  const [adminLogs, setAdminLogs] = useState<AdminAuditLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);

  const loadAdminLogs = async () => {
    if (!isAdmin) return;
    setIsLoadingLogs(true);
    setLogsError(null);
    try {
      const items = await fetchAdminLogsFromCloud(40);
      setAdminLogs(items);
    } catch (err: any) {
      setLogsError(err?.message || 'Không thể tải nhật ký thao tác Admin.');
    } finally {
      setIsLoadingLogs(false);
    }
  };

  const handleToggleLogs = () => {
    const nextOpen = !isLogsOpen;
    setIsLogsOpen(nextOpen);
    if (nextOpen && adminLogs.length === 0 && !isLoadingLogs) {
      void loadAdminLogs();
    }
  };

  const recordAudit = (
    action: AdminAuditAction,
    targetEmail: string,
    targetName: string,
    summary: string
  ) => {
    void logAdminAction({
      action,
      actorName: currentUserProfile?.displayName || currentUserProfile?.email,
      targetEmail,
      targetName,
      summary
    }).then(() => {
      if (isLogsOpen) {
        void loadAdminLogs();
      }
    });
  };

  const getAuditBadge = (action: AdminAuditAction) => {
    switch (action) {
      case 'add_member':
        return { label: 'Thêm mới', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
      case 'extend_member':
        return { label: 'Gia hạn', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
      case 'lock_member':
        return { label: 'Khóa', cls: 'bg-amber-100 text-amber-900 border-amber-200' };
      case 'unlock_member':
        return { label: 'Mở khóa', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
      case 'change_role':
        return { label: 'Đổi quyền', cls: 'bg-sky-100 text-sky-800 border-sky-200' };
      case 'delete_member':
        return { label: 'Xóa', cls: 'bg-rose-100 text-rose-800 border-rose-200' };
      default:
        return { label: action, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
    }
  };

  const handleRefreshMembersClick = async () => {
    if (!onRefreshMembers || isRefreshing) return;
    setIsRefreshing(true);
    try {
      const latest = await onRefreshMembers();
      appToast(`Đã cập nhật danh sách thành viên (${latest.length} tài khoản).`, 'success');
    } catch (err: any) {
      appAlert(err?.message || 'Không thể tải lại danh sách thành viên từ Cloud.', 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Open Add Modal with fresh defaults
  const handleOpenAddModal = () => {
    setNewEmail('');
    setNewName('');
    setNewRole('user');
    const today = getTodayDateString();
    setNewStartDate(today);
    setNewEndDate(addOneYearDateString(today));
    setEndDateTouched(false);
    setNewNotes('');
    setFormError(null);
    setIsAddModalOpen(true);
  };

  // Submit Add Member
  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const email = newEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      setFormError('Vui lòng nhập địa chỉ Gmail hợp lệ (VD: giaovien@gmail.com)');
      return;
    }

    if (!newName.trim()) {
      setFormError('Vui lòng nhập Họ và tên giáo viên');
      return;
    }

    // Check if email already exists
    if (members.some(m => m.email.toLowerCase() === email)) {
      setFormError(`Tài khoản Gmail ${email} đã tồn tại trong danh sách!`);
      return;
    }

    setIsSaving(true);
    try {
      const effectiveRole: 'admin' | 'user' = isRootAdminCurrentUser ? newRole : 'user';
      const newMember: AppMember = {
        id: emailToDocId(email),
        email,
        displayName: newName.trim(),
        role: effectiveRole,
        startDate: newStartDate,
        endDate: newEndDate,
        status: 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        notes: newNotes.trim() || undefined,
        addedBy: currentUserProfile?.email || ROOT_ADMIN_EMAIL
      };

      await saveMemberToCloud(newMember);
      recordAudit(
        'add_member',
        newMember.email,
        newMember.displayName,
        `Thêm ${newMember.role === 'admin' ? 'Admin' : 'Giáo viên'} (${newMember.startDate} → ${newMember.endDate})`
      );

      const updated = [newMember, ...members];
      onMembersChange(updated);
      setIsAddModalOpen(false);
      appToast(`Đã thêm giáo viên ${newMember.displayName} (${newMember.email}).`, 'success');
    } catch (err: any) {
      setFormError(err.message || 'Lỗi khi lưu thành viên');
    } finally {
      setIsSaving(false);
    }
  };

  // Open Extend Modal
  const handleOpenExtendModal = (m: AppMember) => {
    setExtendingMember(m);
    // Default extend by +1 year from today or from current end date
    setExtendEndDate(addDaysToDateString(m.endDate, 365));
  };

  // Submit Extension
  const handleApplyExtension = async () => {
    if (!extendingMember || !extendEndDate) return;

    setIsSaving(true);
    try {
      const updatedMember = await updateMemberFieldsOnCloud(extendingMember, {
        endDate: extendEndDate,
        status: 'active' // re-activate if expired or locked due to expiration
      });
      recordAudit(
        'extend_member',
        updatedMember.email,
        updatedMember.displayName,
        `Gia hạn từ ${extendingMember.endDate} → ${extendEndDate}`
      );

      const updatedList = members.map(m => (m.id === updatedMember.id ? updatedMember : m));
      onMembersChange(updatedList);
      setExtendingMember(null);
      appToast(`Đã gia hạn cho ${updatedMember.displayName} đến ${extendEndDate}.`, 'success');
    } catch (err: any) {
      console.warn('Lỗi khi gia hạn:', err);
      appAlert(err?.message || 'Không thể gia hạn tài khoản lúc này. Vui lòng thử lại.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Quick preset extension
  const handleQuickAddDays = (days: number) => {
    if (!extendingMember) return;
    const newEnd = addDaysToDateString(extendingMember.endDate, days);
    setExtendEndDate(newEnd);
  };

  // Toggle Member Status (Active <-> Locked)
  const handleToggleLock = async (member: AppMember) => {
    if (member.email.toLowerCase() === ROOT_ADMIN_EMAIL) {
      appAlert('Không thể khóa tài khoản Quản trị viên tối cao (nttkiemtra@gmail.com)!', 'warning');
      return;
    }
    if (!canManageMember(member)) {
      appAlert('Chỉ Quản trị viên tối cao mới có quyền khóa/mở khóa tài khoản Quản trị viên khác.', 'warning');
      return;
    }

    const newStatus = member.status === 'active' ? 'locked' : 'active';
    const confirmed = await appConfirm({
      title: newStatus === 'locked' ? 'Khóa quyền truy cập?' : 'Mở khóa quyền truy cập?',
      message:
        newStatus === 'locked'
          ? `Xác nhận tạm khóa quyền truy cập của ${member.displayName} (${member.email})?`
          : `Mở khóa quyền truy cập cho ${member.displayName} (${member.email})?`,
      confirmLabel: newStatus === 'locked' ? 'Khóa tài khoản' : 'Mở khóa',
      cancelLabel: 'Hủy',
      tone: newStatus === 'locked' ? 'warning' : 'primary'
    });
    if (!confirmed) return;

    try {
      const updatedMember = await updateMemberFieldsOnCloud(member, {
        status: newStatus
      });
      recordAudit(
        newStatus === 'locked' ? 'lock_member' : 'unlock_member',
        updatedMember.email,
        updatedMember.displayName,
        newStatus === 'locked' ? 'Tạm khóa quyền truy cập' : 'Mở khóa quyền truy cập'
      );
      onMembersChange(members.map(m => (m.id === updatedMember.id ? updatedMember : m)));
      appToast(
        newStatus === 'locked'
          ? `Đã khóa tài khoản ${member.displayName}.`
          : `Đã mở khóa tài khoản ${member.displayName}.`,
        'info'
      );
    } catch (err: any) {
      console.warn('Lỗi khóa/mở khóa thành viên:', err);
      appAlert(err?.message || 'Không thể cập nhật trạng thái thành viên trên Cloud.', 'error');
    }
  };

  // Toggle Role (Admin <-> User)
  const handleToggleRole = async (member: AppMember) => {
    if (member.email.toLowerCase() === ROOT_ADMIN_EMAIL) {
      appAlert('Không thể thay đổi quyền của Quản trị viên tối cao (nttkiemtra@gmail.com)!', 'warning');
      return;
    }
    if (!isRootAdminCurrentUser) {
      appAlert('Chỉ Quản trị viên tối cao mới có quyền cấp hoặc hạ quyền Quản trị viên.', 'warning');
      return;
    }

    const nextRole = member.role === 'admin' ? 'user' : 'admin';
    const roleLabel = nextRole === 'admin' ? 'Quản Trị Viên' : 'Giáo Viên (Người dùng)';

    const confirmed = await appConfirm({
      title: 'Thay đổi vai trò thành viên',
      message: `Chuyển vai trò của ${member.displayName} thành "${roleLabel}"?`,
      confirmLabel: 'Xác nhận',
      cancelLabel: 'Hủy',
      tone: 'primary'
    });
    if (!confirmed) return;

    try {
      const updatedMember = await updateMemberFieldsOnCloud(member, {
        role: nextRole
      });
      recordAudit(
        'change_role',
        updatedMember.email,
        updatedMember.displayName,
        `Chuyển vai trò thành ${roleLabel}`
      );
      onMembersChange(members.map(m => (m.id === updatedMember.id ? updatedMember : m)));
      appToast(`Đã chuyển vai trò ${member.displayName} thành ${roleLabel}.`, 'success');
    } catch (err: any) {
      console.warn('Lỗi đổi quyền thành viên:', err);
      appAlert(err?.message || 'Không thể thay đổi vai trò thành viên trên Cloud.', 'error');
    }
  };

  // Delete Member
  const handleDelete = async (member: AppMember) => {
    if (member.email.toLowerCase() === ROOT_ADMIN_EMAIL) {
      appAlert('Không thể xóa Quản trị viên tối cao (nttkiemtra@gmail.com)!', 'warning');
      return;
    }
    if (!canManageMember(member)) {
      appAlert('Chỉ Quản trị viên tối cao mới có quyền xóa tài khoản Quản trị viên khác.', 'warning');
      return;
    }

    const confirmed = await appConfirm({
      title: 'Xóa thành viên khỏi danh sách?',
      message: `Xác nhận xóa tài khoản ${member.displayName} (${member.email}) khỏi danh sách? Người này sẽ không còn quyền đăng nhập.`,
      confirmLabel: 'Xóa thành viên',
      cancelLabel: 'Hủy',
      tone: 'danger'
    });
    if (!confirmed) return;

    try {
      const success = await deleteMemberFromCloud(member.id, member.email);
      if (success) {
        recordAudit(
          'delete_member',
          member.email,
          member.displayName,
          `Xóa thành viên (${member.role === 'admin' ? 'Admin' : 'Giáo viên'}) khỏi whitelist`
        );
        onMembersChange(members.filter(m => m.id !== member.id));
        appToast(`Đã xóa ${member.displayName} khỏi danh sách.`, 'info');
      }
    } catch (err: any) {
      console.warn('Lỗi xóa thành viên:', err);
      appAlert(err?.message || 'Không thể xóa thành viên khỏi Cloud. Vui lòng thử lại.', 'error');
    }
  };

  // Computed metrics
  const totalCount = members.length;
  const activeCount = members.filter(m => {
    const d = calculateDaysRemaining(m.endDate);
    return m.status === 'active' && d >= 0;
  }).length;

  const expiringCount = members.filter(m => {
    const d = calculateDaysRemaining(m.endDate);
    return m.status === 'active' && d >= 0 && d <= 10;
  }).length;

  const expiredOrLockedCount = members.filter(m => {
    const d = calculateDaysRemaining(m.endDate);
    return m.status === 'locked' || d < 0;
  }).length;

  // Filtered members list
  const filteredMembers = members.filter(m => {
    const matchesSearch =
      m.displayName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (m.notes && m.notes.toLowerCase().includes(searchTerm.toLowerCase()));

    if (!matchesSearch) return false;

    if (roleFilter !== 'all' && m.role !== roleFilter) return false;

    const daysRemaining = calculateDaysRemaining(m.endDate);
    if (statusFilter === 'active') {
      return m.status === 'active' && daysRemaining >= 0;
    }
    if (statusFilter === 'expiring') {
      return m.status === 'active' && daysRemaining >= 0 && daysRemaining <= 10;
    }
    if (statusFilter === 'expired') {
      return daysRemaining < 0;
    }
    if (statusFilter === 'locked') {
      return m.status === 'locked';
    }
    if (statusFilter === 'expired_or_locked') {
      return m.status === 'locked' || daysRemaining < 0;
    }

    return true;
  });

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Banner & Title */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-200 shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <h2 className="text-base sm:text-lg font-bold text-slate-800 tracking-tight">
                {isVi ? 'Quản Lý Thành Viên & Phân Quyền Giáo Viên' : 'Member & Teacher Management'}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1.5">
              Chỉ những Gmail được thêm vào danh sách mới có thể đăng nhập và sử dụng hệ thống OMR.
              Quản trị viên tối cao: <span className="font-bold text-indigo-700">{ROOT_ADMIN_EMAIL}</span>.
            </p>
          </div>

          {isAdmin ? (
            <div className="flex items-center gap-2 shrink-0">
              {onRefreshMembers && (
                <button
                  type="button"
                  onClick={handleRefreshMembersClick}
                  disabled={isRefreshing}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl transition"
                  title="Tải lại danh sách thành viên mới nhất từ Cloud"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{isVi ? 'Làm mới' : 'Refresh'}</span>
                </button>
              )}
              <button
                onClick={handleOpenAddModal}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition shrink-0 active:scale-95"
              >
                <UserPlus className="w-4 h-4" />
                <span>{isVi ? 'Thêm Giáo Viên Mới' : 'Add Teacher'}</span>
              </button>
            </div>
          ) : (
            <div className="px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs font-semibold flex items-center gap-1.5 self-start sm:self-center">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>Chế độ xem giáo viên</span>
            </div>
          )}
        </div>

        {/* 4 Quick Stat Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 mt-4 pt-4 border-t border-slate-100">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500 font-semibold">Tổng thành viên</span>
              <Users className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-xl font-black text-slate-800 mt-1">{totalCount}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Whitelist đã cấp phép</div>
          </div>

          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-emerald-800 font-semibold">Đang hoạt động</span>
              <CheckCircle className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-black text-emerald-700 mt-1">{activeCount}</div>
            <div className="text-[10px] text-emerald-700/80 mt-0.5">Trong hạn sử dụng</div>
          </div>

          <div
            onClick={() => setStatusFilter(statusFilter === 'expiring' ? 'all' : 'expiring')}
            className={`border rounded-xl p-3 cursor-pointer transition ${
              statusFilter === 'expiring'
                ? 'bg-amber-100 border-amber-400 ring-2 ring-amber-400/30'
                : expiringCount > 0
                ? 'bg-amber-50 border-amber-200 hover:bg-amber-100/70'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-amber-800 font-semibold">Sắp hết hạn (≤ 10 ngày)</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-xl font-black text-amber-700 mt-1">{expiringCount}</div>
            <div className="text-[10px] text-amber-700/80 mt-0.5">Cần nhắc hoặc gia hạn</div>
          </div>

          <div
            onClick={() =>
              setStatusFilter(statusFilter === 'expired_or_locked' ? 'all' : 'expired_or_locked')
            }
            className={`border rounded-xl p-3 cursor-pointer transition ${
              statusFilter === 'expired_or_locked'
                ? 'bg-rose-100 border-rose-400 ring-2 ring-rose-400/30'
                : expiredOrLockedCount > 0
                ? 'bg-rose-50 border-rose-200 hover:bg-rose-100/70'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-rose-800 font-semibold">Hết hạn / Đang khóa</span>
              <Lock className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-xl font-black text-rose-700 mt-1">{expiredOrLockedCount}</div>
            <div className="text-[10px] text-rose-700/80 mt-0.5">Tự động khóa truy cập</div>
          </div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={isVi ? 'Tìm kiếm theo tên, Gmail, ghi chú...' : 'Search members...'}
            className="w-full min-h-[42px] sm:min-h-[36px] pl-9 pr-10 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 text-xs font-bold rounded-lg"
              title="Xóa từ khóa tìm kiếm"
            >
              ✕
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
          {/* Role selector */}
          <select
            value={roleFilter}
            onChange={e => setRoleFilter(e.target.value as any)}
            className="min-h-[42px] sm:min-h-[36px] bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 min-w-0 truncate"
          >
            <option value="all">Tất cả vai trò</option>
            <option value="admin">Quản trị viên</option>
            <option value="user">Giáo viên</option>
          </select>

          {/* Status selector */}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as any)}
            className="min-h-[42px] sm:min-h-[36px] bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 min-w-0 truncate"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang hoạt động</option>
            <option value="expiring">Sắp hết hạn (≤10 ngày)</option>
            <option value="expired_or_locked">Hết hạn / Đang khóa</option>
            <option value="expired">Đã hết hạn</option>
            <option value="locked">Đang bị khóa</option>
          </select>
        </div>
      </div>

      {/* Member List: Mobile Cards (md:hidden) + Desktop Table (hidden md:block) */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        {/* MOBILE CARD VIEW */}
        <div className="md:hidden divide-y divide-slate-200">
          {filteredMembers.length === 0 ? (
            <div className="py-10 px-4 text-center text-slate-400 text-xs">
              Không tìm thấy thành viên nào phù hợp với bộ lọc.
            </div>
          ) : (
            filteredMembers.map(member => {
              const isRoot = member.email.toLowerCase() === ROOT_ADMIN_EMAIL;
              const isCurrentUser =
                currentUserProfile?.email?.toLowerCase() === member.email.toLowerCase();
              const daysRemaining = calculateDaysRemaining(member.endDate);
              const isExpired = daysRemaining < 0;
              const isExpiringSoon = daysRemaining >= 0 && daysRemaining <= 10;
              const isLocked = member.status === 'locked';

              return (
                <div
                  key={member.id}
                  className={`p-3.5 space-y-2.5 ${isCurrentUser ? 'bg-indigo-50/40' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center shrink-0 border border-indigo-200">
                        {member.displayName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900 text-xs truncate">
                            {member.displayName}
                          </span>
                          {isCurrentUser && (
                            <span className="text-[9px] bg-indigo-100 text-indigo-800 border border-indigo-200 px-1.5 py-0.5 rounded font-bold">
                              Bạn
                            </span>
                          )}
                          {isRoot && (
                            <span className="text-[9px] bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded font-bold">
                              Super Admin
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono truncate">
                          {member.email}
                        </div>
                        {member.notes && (
                          <div className="text-[10px] text-slate-400 italic mt-0.5">
                            {member.notes}
                          </div>
                        )}
                      </div>
                    </div>

                    {isLocked ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 shrink-0">
                        <Lock className="w-3 h-3" />
                        Đã Khóa
                      </span>
                    ) : isExpired ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 shrink-0">
                        <AlertTriangle className="w-3 h-3" />
                        Hết Hạn
                      </span>
                    ) : isExpiringSoon ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                        <AlertTriangle className="w-3 h-3" />
                        Sắp hết hạn
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                        <CheckCircle className="w-3 h-3" />
                        Hoạt động
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 px-2.5 py-2 rounded-xl border border-slate-100">
                    <div>
                      {member.role === 'admin' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                          <ShieldCheck className="w-3 h-3" />
                          Quản Trị Viên
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <UserCheck className="w-3 h-3" />
                          Giáo Viên
                        </span>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-slate-600 text-[10px]">
                        {member.startDate} → <strong className="text-slate-900">{member.endDate}</strong>
                      </div>
                      <div className="text-[10px] font-semibold">
                        {isExpired ? (
                          <span className="text-rose-600">Hết hạn ({Math.abs(daysRemaining)} ngày trước)</span>
                        ) : isExpiringSoon ? (
                          <span className="text-amber-700">Còn {daysRemaining} ngày</span>
                        ) : (
                          <span className="text-emerald-700">Còn {daysRemaining} ngày</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isAdmin && (canManageMember(member) || (isRootAdminCurrentUser && isRoot)) && (
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-end gap-2 pt-1">
                      {(canManageMember(member) || isRootAdminCurrentUser) && (
                        <button
                          onClick={() => handleOpenExtendModal(member)}
                          className="px-2.5 py-2 min-h-[42px] bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs"
                        >
                          <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
                          <span>Gia hạn</span>
                        </button>
                      )}

                      {!isRoot && isRootAdminCurrentUser && (
                        <button
                          onClick={() => handleToggleRole(member)}
                          className="px-2.5 py-2 min-h-[42px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold border border-slate-200 transition flex items-center justify-center gap-1.5"
                        >
                          {member.role === 'admin' ? (
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          )}
                          <span>{member.role === 'admin' ? 'Hạ quyền' : 'Cấp Admin'}</span>
                        </button>
                      )}

                      {canManageMember(member) && (
                        <div className="col-span-2 sm:col-span-1 flex items-center gap-2">
                          <button
                            onClick={() => handleToggleLock(member)}
                            className={`flex-1 px-2.5 py-2 min-h-[42px] rounded-xl text-xs font-semibold border transition flex items-center justify-center gap-1.5 ${
                              isLocked
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                            }`}
                          >
                            {isLocked ? (
                              <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            )}
                            <span>{isLocked ? 'Mở khóa' : 'Khóa'}</span>
                          </button>

                          <button
                            onClick={() => handleDelete(member)}
                            className="p-2 min-h-[42px] min-w-[42px] bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl transition flex items-center justify-center shrink-0"
                            title="Xóa khỏi danh sách"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* DESKTOP TABLE VIEW */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wider border-b border-slate-200 font-bold">
              <tr>
                <th className="py-3 px-4">Giáo Viên / Thành Viên</th>
                <th className="py-3 px-3">Vai Trò</th>
                <th className="py-3 px-3">Hạn Sử Dụng (1 Năm)</th>
                <th className="py-3 px-3">Trạng Thái</th>
                {isAdmin && <th className="py-3 px-4 text-right">Thao Tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} className="py-10 text-center text-slate-400 text-xs">
                    Không tìm thấy thành viên nào phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredMembers.map(member => {
                  const isRoot = member.email.toLowerCase() === ROOT_ADMIN_EMAIL;
                  const isCurrentUser =
                    currentUserProfile?.email?.toLowerCase() === member.email.toLowerCase();
                  const daysRemaining = calculateDaysRemaining(member.endDate);
                  const isExpired = daysRemaining < 0;
                  const isExpiringSoon = daysRemaining >= 0 && daysRemaining <= 10;
                  const isLocked = member.status === 'locked';

                  return (
                    <tr
                      key={member.id}
                      className={`hover:bg-slate-50 transition ${
                        isCurrentUser ? 'bg-indigo-50/40' : ''
                      }`}
                    >
                      {/* Name & Email */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center shrink-0 border border-indigo-200">
                            {member.displayName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900">
                                {member.displayName}
                              </span>
                              {isCurrentUser && (
                                <span className="text-[9px] bg-indigo-100 text-indigo-800 border border-indigo-200 px-1.5 py-0.2 rounded font-bold">
                                  Bạn
                                </span>
                              )}
                              {isRoot && (
                                <span className="text-[9px] bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded font-bold">
                                  Super Admin
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {member.email}
                            </div>
                            {member.notes && (
                              <div className="text-[10px] text-slate-400 italic mt-0.5">
                                {member.notes}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Role Badge */}
                      <td className="py-3 px-3">
                        {member.role === 'admin' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                            <ShieldCheck className="w-3 h-3 text-indigo-600" />
                            Quản Trị Viên
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <UserCheck className="w-3 h-3 text-emerald-600" />
                            Giáo Viên
                          </span>
                        )}
                      </td>

                      {/* Dates & Countdown */}
                      <td className="py-3 px-3">
                        <div className="space-y-0.5">
                          <div className="text-[11px] text-slate-600 flex items-center gap-1 font-mono">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>{member.startDate}</span>
                            <span className="text-slate-400">→</span>
                            <span className="font-bold text-slate-900">{member.endDate}</span>
                          </div>

                          <div className="flex items-center gap-1 text-[10px]">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {isExpired ? (
                              <span className="text-rose-600 font-bold">
                                Đã hết hạn ({Math.abs(daysRemaining)} ngày trước)
                              </span>
                            ) : isExpiringSoon ? (
                              <span className="text-amber-700 font-bold">
                                Còn {daysRemaining} ngày (Sắp hết hạn!)
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">
                                Còn {daysRemaining} ngày sử dụng
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Status badge */}
                      <td className="py-3 px-3">
                        {isLocked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            <Lock className="w-3 h-3 text-rose-600" />
                            Đã Khóa
                          </span>
                        ) : isExpired ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            Hết Hạn (Tự Khóa)
                          </span>
                        ) : isExpiringSoon ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            <AlertTriangle className="w-3 h-3 text-amber-600" />
                            Sắp Hết Hạn
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle className="w-3 h-3 text-emerald-600" />
                            Đang Hoạt Động
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      {isAdmin && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            {(canManageMember(member) || isRootAdminCurrentUser) && (
                              <button
                                onClick={() => handleOpenExtendModal(member)}
                                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold transition flex items-center gap-1 shadow-xs"
                                title="Gia hạn thời gian sử dụng"
                              >
                                <CalendarPlus className="w-3 h-3" />
                                <span>Gia hạn</span>
                              </button>
                            )}

                            {!isRoot && isRootAdminCurrentUser && (
                              <button
                                onClick={() => handleToggleRole(member)}
                                className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg border border-slate-200 transition"
                                title={
                                  member.role === 'admin'
                                    ? 'Hạ quyền xuống Giáo viên'
                                    : 'Cấp quyền Quản trị viên'
                                }
                              >
                                {member.role === 'admin' ? (
                                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                                ) : (
                                  <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                                )}
                              </button>
                            )}

                            {canManageMember(member) && (
                              <>
                                {/* Lock / Unlock Toggle */}
                                <button
                                  onClick={() => handleToggleLock(member)}
                                  className={`p-1.5 rounded-lg border transition ${
                                    isLocked
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200'
                                  }`}
                                  title={isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
                                >
                                  {isLocked ? (
                                    <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                                  )}
                                </button>

                                {/* Delete */}
                                <button
                                  onClick={() => handleDelete(member)}
                                  className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-lg transition"
                                  title="Xóa khỏi danh sách"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collapsible Basic Admin Activity Log */}
      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-4 py-3 flex items-center justify-between gap-2 bg-slate-50/70">
            <button
              type="button"
              onClick={handleToggleLogs}
              className="flex items-center gap-2 text-left min-w-0 flex-1"
            >
              <History className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                {isVi ? 'Nhật ký thao tác Admin' : 'Admin Activity Log'}
              </span>
              {adminLogs.length > 0 && (
                <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                  ({adminLogs.length})
                </span>
              )}
              {isLogsOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
              )}
            </button>
            {isLogsOpen && (
              <button
                type="button"
                onClick={() => void loadAdminLogs()}
                disabled={isLoadingLogs}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 disabled:opacity-50 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLogs ? 'animate-spin' : ''}`} />
                <span>{isVi ? 'Làm mới' : 'Refresh'}</span>
              </button>
            )}
          </div>

          {isLogsOpen && (
            <div className="border-t border-slate-200">
              {logsError && (
                <div className="p-3 text-xs text-rose-700 bg-rose-50 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{logsError}</span>
                </div>
              )}
              {isLoadingLogs && adminLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {isVi ? 'Đang tải nhật ký thao tác...' : 'Loading activity log...'}
                </div>
              ) : adminLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {isVi
                    ? 'Chưa có thao tác quản trị nào được ghi nhận.'
                    : 'No admin actions recorded yet.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {adminLogs.map(log => {
                    const badge = getAuditBadge(log.action);
                    const timeStr = new Date(log.createdAt).toLocaleString('vi-VN');
                    return (
                      <div key={log.id} className="px-4 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                            {timeStr}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 text-slate-700">
                          <span className="font-bold text-slate-900">{log.targetName}</span>{' '}
                          <span className="text-slate-500 font-mono text-[11px]">({log.targetEmail})</span>
                          <span className="text-slate-400"> — </span>
                          <span>{log.summary}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono shrink-0">
                          bởi {log.actorEmail}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Info notice box */}
      <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-3.5 text-xs text-slate-600 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-slate-800">
            Quy định phân quyền &amp; Hạn sử dụng:
          </p>
          <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-600">
            <li>
              Khi thêm mới, giáo viên mặc định được cấp hạn dùng <strong>1 năm</strong> tính từ ngày tạo.
            </li>
            <li>
              Khi còn <strong>≤ 10 ngày</strong> trước khi hết hạn, hệ thống tự động hiển thị biểu ngữ cảnh báo màu cam để thầy/cô chủ động liên hệ Quản trị viên.
            </li>
            <li>
              Nếu hết hạn mà chưa được gia hạn, tài khoản sẽ <strong>tự động khóa</strong> và hiển thị thông báo liên hệ <strong>{ROOT_ADMIN_EMAIL}</strong>.
            </li>
            <li>
              Quản trị viên có toàn quyền gia hạn thêm thời gian sử dụng bất kỳ lúc nào (+1 năm, +6 tháng, hoặc ngày tùy chọn).
            </li>
          </ul>
        </div>
      </div>

      {/* MODAL: Thêm Giáo Viên Mới */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-indigo-100 text-indigo-600 rounded-lg">
                  <UserPlus className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                  Thêm Giáo Viên Vào Hệ Thống
                </h3>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 text-sm shrink-0"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="mt-3 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCreateMember} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Địa Chỉ Gmail <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={e => setNewEmail(e.target.value)}
                  placeholder="giaovien@gmail.com"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <span className="text-[10px] text-slate-500 mt-0.5 block">
                  Chỉ Gmail này mới được phép đăng nhập Google vào ứng dụng.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Họ và Tên Giáo Viên <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="Cô Nguyễn Thị Lan"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Vai Trò &amp; Quyền Hạn
                </label>
                <select
                  value={isRootAdminCurrentUser ? newRole : 'user'}
                  disabled={!isRootAdminCurrentUser}
                  onChange={e => setNewRole(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-70"
                >
                  <option value="user">Giáo viên (Sử dụng chấm bài, xem sổ điểm, xuất Excel/ZIP)</option>
                  {isRootAdminCurrentUser && (
                    <option value="admin">Quản trị viên (Toàn quyền quản lý giáo viên &amp; gia hạn)</option>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Ngày Bắt Đầu
                  </label>
                  <input
                    type="date"
                    value={newStartDate}
                    onChange={e => {
                      const val = e.target.value;
                      setNewStartDate(val);
                      if (!endDateTouched && val) {
                        setNewEndDate(addOneYearDateString(val));
                      }
                    }}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Hết Hạn (Mặc định +1 năm)
                  </label>
                  <input
                    type="date"
                    value={newEndDate}
                    onChange={e => {
                      setEndDateTouched(true);
                      setNewEndDate(e.target.value);
                    }}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ghi Chú / Tổ Bộ Môn
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={e => setNewNotes(e.target.value)}
                  placeholder="Tổ Tin học - Khối 9"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  Hủy Bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-1.5"
                >
                  {isSaving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                  <span>{isSaving ? 'Đang lưu...' : 'Lưu Giáo Viên'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Gia Hạn Sử Dụng */}
      {extendingMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1.5 bg-emerald-100 text-emerald-600 rounded-lg shrink-0">
                  <CalendarPlus className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-slate-800 text-sm sm:text-base truncate">
                  Gia Hạn Thời Gian Sử Dụng
                </h3>
              </div>
              <button
                onClick={() => setExtendingMember(null)}
                className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 text-sm shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs font-bold text-slate-900">{extendingMember.displayName}</div>
                <div className="text-[11px] text-slate-500 font-mono">{extendingMember.email}</div>
                <div className="mt-2 text-[11px] flex items-center justify-between">
                  <span className="text-slate-500">Hạn hiện tại:</span>
                  <span className="font-bold text-slate-900 font-mono">{extendingMember.endDate}</span>
                </div>
              </div>

              {/* Quick Preset Buttons */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tăng nhanh thời hạn:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickAddDays(365)}
                    className="min-h-[40px] sm:min-h-0 py-1.5 px-2 bg-indigo-50 hover:bg-indigo-600 border border-indigo-200 hover:border-indigo-600 text-indigo-700 hover:text-white rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold transition"
                  >
                    + 1 Năm
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAddDays(180)}
                    className="min-h-[40px] sm:min-h-0 py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold transition"
                  >
                    + 6 Tháng
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAddDays(90)}
                    className="min-h-[40px] sm:min-h-0 py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold transition"
                  >
                    + 3 Tháng
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAddDays(30)}
                    className="min-h-[40px] sm:min-h-0 py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold transition"
                  >
                    + 30 Ngày
                  </button>
                </div>
              </div>

              {/* Exact Date Picker */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ngày hết hạn mới:
                </label>
                <input
                  type="date"
                  value={extendEndDate}
                  onChange={e => setExtendEndDate(e.target.value)}
                  className="w-full min-h-[42px] sm:min-h-[38px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                />
              </div>

              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>
                  Sau khi gia hạn, tài khoản sẽ tự động chuyển sang trạng thái <strong>Đang Hoạt Động</strong>.
                </span>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setExtendingMember(null)}
                  className="min-h-[42px] sm:min-h-[36px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={isSaving || !extendEndDate}
                  onClick={handleApplyExtension}
                  className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[36px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-1.5"
                >
                  {isSaving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                  <span>{isSaving ? 'Đang cập nhật...' : 'Xác Nhận Gia Hạn'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
