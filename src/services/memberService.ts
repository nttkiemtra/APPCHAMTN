import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { AppMember, MemberAuthStatus } from '../types';
import { appAlert } from './dialogService';

export const ROOT_ADMIN_EMAIL = 'nttkiemtra@gmail.com';
export const SUPPORT_CONTACT_EMAIL = 'huuchauntt@gmail.com';

/**
 * Returns current date formatted as YYYY-MM-DD
 */
export function getTodayDateString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Calculates a date 1 year from the given date (default today) in YYYY-MM-DD
 */
export function addOneYearDateString(fromTodayStr?: string): string {
  const d = fromTodayStr ? new Date(fromTodayStr + 'T00:00:00') : new Date();
  d.setFullYear(d.getFullYear() + 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Adds N days to an existing date string (or from today if the date is in the past)
 */
export function addDaysToDateString(currentEndDateStr: string, daysToAdd: number): string {
  const now = new Date();
  const currentEnd = new Date(currentEndDateStr + 'T23:59:59');
  
  // If already expired, extend from today; otherwise extend from current end date
  const baseDate = currentEnd.getTime() < now.getTime() ? now : currentEnd;
  const targetDate = new Date(baseDate.getTime() + daysToAdd * 24 * 60 * 60 * 1000);

  const year = targetDate.getFullYear();
  const month = String(targetDate.getMonth() + 1).padStart(2, '0');
  const day = String(targetDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Calculates remaining days until expiration (end of day).
 * Negative means expired.
 */
export function calculateDaysRemaining(endDateStr: string): number {
  if (!endDateStr) return -1;
  const target = new Date(endDateStr + 'T23:59:59').getTime();
  const now = new Date().getTime();
  const diffMs = target - now;
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Default Seed Members list
 */
export const DEFAULT_MEMBERS: AppMember[] = [
  {
    id: 'nttkiemtra_gmail_com',
    email: ROOT_ADMIN_EMAIL,
    displayName: 'Thầy Trần Hữu Châu (Quản Trị Viên)',
    role: 'admin',
    startDate: '2026-01-01',
    endDate: '2036-12-31',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    notes: 'Quản trị viên hệ thống (Toàn quyền quản lý thành viên & gia hạn)'
  }
];

const LOCAL_STORAGE_MEMBERS_KEY = 'omr_members_whitelist';

/**
 * Normalizes email to doc id (replaces @ and . with _)
 */
export function emailToDocId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-zA-Z0-9]/g, '_');
}

function getMemberCacheKey(email?: string | null): string | null {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return null;
  return `${LOCAL_STORAGE_MEMBERS_KEY}_${emailToDocId(clean)}`;
}

/**
 * Fetches members from Firestore collection /members with per-Gmail localStorage cache fallback
 */
export async function fetchMembersFromCloud(): Promise<AppMember[]> {
  const path = 'members';
  const signedInEmail = auth.currentUser?.email?.trim().toLowerCase() || '';

  // Unauthenticated guests only see default public metadata (no cached private member lists)
  if (!signedInEmail) {
    return [...DEFAULT_MEMBERS];
  }

  const scopedCacheKey = getMemberCacheKey(signedInEmail);
  let membersList: AppMember[] = [];
  try {
    const cached = scopedCacheKey ? localStorage.getItem(scopedCacheKey) : null;
    if (cached) {
      membersList = JSON.parse(cached);
    }
  } catch (e) {
    console.warn('Local member cache read note:', e);
  }

  try {
    if (signedInEmail === ROOT_ADMIN_EMAIL) {
      const q = query(collection(db, path));
      const snapshot = await getDocs(q);
      if (!snapshot.empty) {
        const cloudMembers: AppMember[] = [];
        snapshot.forEach(docSnap => {
          cloudMembers.push(docSnap.data() as AppMember);
        });
        membersList = cloudMembers;
      } else {
        for (const m of DEFAULT_MEMBERS) {
          await setDoc(doc(db, 'members', m.id), m, { merge: true });
        }
        membersList = [...DEFAULT_MEMBERS];
      }
    } else {
      // Signed-in teacher/delegated admin: query Firestore cleanly using allowed list filters
      const byIdMap = new Map<string, AppMember>();
      const ownQuery = query(collection(db, path), where('email', '==', signedInEmail));
      const ownSnap = await getDocs(ownQuery);
      ownSnap.forEach(docSnap => {
        const m = docSnap.data() as AppMember;
        byIdMap.set(m.id, m);
      });
      const addedSnap = await getDocs(
        query(collection(db, path), where('addedBy', '==', signedInEmail))
      );
      addedSnap.forEach(docSnap => {
        const m = docSnap.data() as AppMember;
        byIdMap.set(m.id, m);
      });
      membersList = Array.from(byIdMap.values());
    }
  } catch (err) {
    console.warn('Cloud member fetch note (falling back to local cache):', err);
    if (membersList.length === 0) {
      membersList = [...DEFAULT_MEMBERS];
    }
  }

  // Ensure ROOT_ADMIN_EMAIL is always present in list and is admin
  const hasRoot = membersList.some(m => m.email.toLowerCase() === ROOT_ADMIN_EMAIL);
  if (!hasRoot) {
    membersList.unshift(DEFAULT_MEMBERS[0]);
  }

  // Update per-Gmail localStorage cache and remove any legacy unscoped cache
  try {
    if (scopedCacheKey) {
      localStorage.setItem(scopedCacheKey, JSON.stringify(membersList));
    }
    localStorage.removeItem(LOCAL_STORAGE_MEMBERS_KEY);
  } catch (e) {
    console.warn(e);
  }

  return membersList;
}

/**
 * Saves or updates a member in Cloud Firestore & per-Gmail localStorage cache
 */
export async function saveMemberToCloud(member: AppMember): Promise<void> {
  const cleanMember: Record<string, any> = {
    ...member,
    id: member.id,
    email: member.email.trim().toLowerCase(),
    displayName: member.displayName.trim(),
    ...(member.addedBy ? { addedBy: member.addedBy.trim().toLowerCase() } : {}),
    updatedAt: new Date().toISOString()
  };
  Object.keys(cleanMember).forEach(k => {
    if (cleanMember[k] === undefined) delete cleanMember[k];
  });

  if (auth.currentUser) {
    try {
      await setDoc(doc(db, 'members', member.id), cleanMember, { merge: true });
    } catch (err: any) {
      const msg = String(err?.message || err?.code || '');
      if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED')) {
        throw new Error(
          `Không đủ quyền trên Cloud Firestore: Chỉ Quản trị viên tối cao (${ROOT_ADMIN_EMAIL}) mới có quyền cấp/sửa vai trò Quản trị viên hoặc chỉnh sửa thành viên do người khác tạo.`
        );
      }
      throw new Error(`Không thể lưu thành viên lên đám mây: ${err?.message || err}`);
    }
  }

  // Update per-Gmail local cache only after Cloud write succeeds
  const scopedCacheKey = getMemberCacheKey(auth.currentUser?.email);
  if (!scopedCacheKey) return;
  try {
    const cached = localStorage.getItem(scopedCacheKey);
    let list: AppMember[] = cached ? JSON.parse(cached) : [...DEFAULT_MEMBERS];
    const idx = list.findIndex(m => m.id === member.id || m.email.toLowerCase() === member.email.toLowerCase());
    if (idx >= 0) {
      list[idx] = cleanMember as AppMember;
    } else {
      list.push(cleanMember as AppMember);
    }
    localStorage.setItem(scopedCacheKey, JSON.stringify(list));
  } catch (e) {
    console.warn(e);
  }
}

/**
 * Deletes a member from Cloud Firestore & per-Gmail localStorage cache
 */
export async function deleteMemberFromCloud(memberId: string, memberEmail: string): Promise<boolean> {
  if (memberEmail.toLowerCase() === ROOT_ADMIN_EMAIL) {
    appAlert('Không thể xóa Quản trị viên tối cao (nttkiemtra@gmail.com)!', 'warning');
    return false;
  }

  if (auth.currentUser) {
    try {
      await deleteDoc(doc(db, 'members', memberId));
    } catch (err: any) {
      const msg = String(err?.message || err?.code || '');
      appAlert(
        msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED')
          ? `Không đủ quyền xóa thành viên này trên Cloud (chỉ Quản trị viên tối cao ${ROOT_ADMIN_EMAIL} hoặc người trực tiếp thêm mới được xóa).`
          : `Không thể xóa thành viên trên đám mây: ${err?.message || err}`,
        'error'
      );
      return false;
    }
  }

  // Update per-Gmail local cache
  const scopedCacheKey = getMemberCacheKey(auth.currentUser?.email);
  if (scopedCacheKey) {
    try {
      const cached = localStorage.getItem(scopedCacheKey);
      if (cached) {
        const list: AppMember[] = JSON.parse(cached);
        const filtered = list.filter(m => m.id !== memberId && m.email.toLowerCase() !== memberEmail.toLowerCase());
        localStorage.setItem(scopedCacheKey, JSON.stringify(filtered));
      }
    } catch (e) {
      console.warn(e);
    }
  }

  return true;
}

/**
 * Validates whether an email is permitted to log in and use app features.
 * Checks whitelist, locked state, and expiration date (including <= 10 days warning).
 */
export function checkMemberAccess(
  email: string | null | undefined,
  membersList: AppMember[]
): MemberAuthStatus {
  if (!email || !email.trim()) {
    return {
      isWhitelisted: false,
      isExpired: false,
      daysRemaining: 0,
      isExpiringSoon: false,
      isLocked: false,
      member: null,
      message: 'Vui lòng đăng nhập với tài khoản Google để tiếp tục.'
    };
  }

  const normEmail = email.trim().toLowerCase();

  // Root Admin is always granted full access
  if (normEmail === ROOT_ADMIN_EMAIL) {
    const adminRecord = membersList.find(m => m.email.toLowerCase() === ROOT_ADMIN_EMAIL) || DEFAULT_MEMBERS[0];
    return {
      isWhitelisted: true,
      isExpired: false,
      daysRemaining: 3650,
      isExpiringSoon: false,
      isLocked: false,
      member: {
        ...adminRecord,
        role: 'admin'
      }
    };
  }

  // Find member in whitelist
  const matched = membersList.find(m => m.email.toLowerCase() === normEmail);

  if (!matched) {
    return {
      isWhitelisted: false,
      isExpired: false,
      daysRemaining: 0,
      isExpiringSoon: false,
      isLocked: false,
      member: null,
      message: `Tài khoản (${normEmail}) chưa được cấp phép sử dụng chức năng chấm bài. Vui lòng đăng nhập bằng Gmail đã được cấp phép hoặc liên hệ ${SUPPORT_CONTACT_EMAIL} để được cấp quyền.`
    };
  }

  // Check if member is manually locked
  if (matched.status === 'locked') {
    return {
      isWhitelisted: true,
      isExpired: false,
      daysRemaining: 0,
      isExpiringSoon: false,
      isLocked: true,
      member: matched,
      message: `Tài khoản (${normEmail}) đang bị tạm khóa. Vui lòng liên hệ ${SUPPORT_CONTACT_EMAIL} để được hỗ trợ mở lại.`
    };
  }

  // Check expiration date
  const daysRemaining = calculateDaysRemaining(matched.endDate);

  if (daysRemaining < 0) {
    return {
      isWhitelisted: true,
      isExpired: true,
      daysRemaining,
      isExpiringSoon: false,
      isLocked: true,
      member: matched,
      message: `Tài khoản đã hết hạn sử dụng vào ngày ${matched.endDate}. Vui lòng liên hệ ${SUPPORT_CONTACT_EMAIL} để được gia hạn sử dụng.`
    };
  }

  const isExpiringSoon = daysRemaining <= 10;

  return {
    isWhitelisted: true,
    isExpired: false,
    daysRemaining,
    isExpiringSoon,
    isLocked: false,
    member: matched,
    message: isExpiringSoon
      ? `Thông báo: Tài khoản của Thầy/Cô sẽ hết hạn sau ${daysRemaining} ngày (ngày ${matched.endDate}). Vui lòng liên hệ ${SUPPORT_CONTACT_EMAIL} để được gia hạn.`
      : undefined
  };
}
