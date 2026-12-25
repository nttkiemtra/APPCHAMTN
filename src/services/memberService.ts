import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { AdminAuditAction, AdminAuditLog, AppMember, MemberAuthStatus } from '../types';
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
  const signedInUser = auth.currentUser;
  const signedInEmail = signedInUser?.email?.trim().toLowerCase() || '';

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

  const readOwnMemberDoc = async (): Promise<AppMember | null> => {
    const ownDocRef = doc(db, path, emailToDocId(signedInEmail));
    try {
      const directSnap = await getDoc(ownDocRef);
      if (directSnap.exists()) {
        return directSnap.data() as AppMember;
      }
    } catch (err: any) {
      const msg = String(err?.code || err?.message || '').toLowerCase();
      // Right after mobile popup login, the ID token may still be propagating to Firestore.
      // Force one token refresh and retry once before falling back.
      if (msg.includes('permission-denied') || msg.includes('unauthenticated')) {
        try {
          await signedInUser?.getIdToken(true);
          const retrySnap = await getDoc(ownDocRef);
          if (retrySnap.exists()) {
            return retrySnap.data() as AppMember;
          }
        } catch {
          // Fall through to query fallback below
        }
      }
    }

    const ownSnap = await getDocs(query(collection(db, path), where('email', '==', signedInEmail)));
    let matched: AppMember | null = null;
    ownSnap.forEach(docSnap => {
      if (!matched) matched = docSnap.data() as AppMember;
    });
    return matched;
  };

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
      const byIdMap = new Map<string, AppMember>();
      const ownMember = await readOwnMemberDoc();
      if (ownMember) {
        byIdMap.set(ownMember.id || emailToDocId(ownMember.email), ownMember);
      }

      // Active delegated admins (role === 'admin' & status === 'active') can view ALL members
      // and manage all teacher accounts across the organization.
      if (ownMember && ownMember.role === 'admin' && ownMember.status === 'active') {
        const loadAllMembers = async () => {
          const allSnap = await getDocs(query(collection(db, path)));
          allSnap.forEach(docSnap => {
            const m = docSnap.data() as AppMember;
            byIdMap.set(m.id || docSnap.id, m);
          });
        };
        try {
          await loadAllMembers();
        } catch (adminListErr: any) {
          const errMsg = String(adminListErr?.code || adminListErr?.message || '').toLowerCase();
          if (errMsg.includes('permission-denied') || errMsg.includes('unauthenticated')) {
            try {
              await signedInUser?.getIdToken(true);
              await loadAllMembers();
            } catch (retryErr) {
              console.warn('Delegated admin full member list retry note:', retryErr);
            }
          } else {
            console.warn('Delegated admin full member list fetch note:', adminListErr);
          }
        }
      }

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
          `Không đủ quyền trên Cloud Firestore: Chỉ Quản trị viên tối cao (${ROOT_ADMIN_EMAIL}) mới có quyền cấp/sửa hoặc khóa tài khoản Quản trị viên khác.`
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
 * Performs a surgical field-level update (extend / lock / role change) via Firestore updateDoc
 * so immutable fields like email and addedBy are never accidentally mutated.
 */
export async function updateMemberFieldsOnCloud(
  member: AppMember,
  patch: Partial<Pick<AppMember, 'displayName' | 'role' | 'startDate' | 'endDate' | 'status' | 'notes'>>
): Promise<AppMember> {
  const updatedAt = new Date().toISOString();
  const cleanPatch: Record<string, any> = { updatedAt };
  if (patch.displayName !== undefined) cleanPatch.displayName = patch.displayName.trim();
  if (patch.role !== undefined) cleanPatch.role = patch.role;
  if (patch.startDate !== undefined) cleanPatch.startDate = patch.startDate;
  if (patch.endDate !== undefined) cleanPatch.endDate = patch.endDate;
  if (patch.status !== undefined) cleanPatch.status = patch.status;
  if (patch.notes !== undefined) cleanPatch.notes = patch.notes.trim();

  if (auth.currentUser) {
    try {
      await updateDoc(doc(db, 'members', member.id), cleanPatch);
    } catch (err: any) {
      const code = String(err?.code || '').toLowerCase();
      const msg = String(err?.message || err?.code || '');
      if (code === 'not-found' || msg.includes('No document to update')) {
        // Fallback for seeded root admin doc that hasn't been written to Firestore yet
        await saveMemberToCloud({ ...member, ...cleanPatch } as AppMember);
      } else if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED')) {
        throw new Error(
          `Không đủ quyền trên Cloud Firestore: Chỉ Quản trị viên tối cao (${ROOT_ADMIN_EMAIL}) mới có quyền cấp/sửa hoặc khóa tài khoản Quản trị viên khác.`
        );
      } else {
        throw new Error(`Không thể cập nhật thành viên lên đám mây: ${err?.message || err}`);
      }
    }
  }

  const mergedMember: AppMember = {
    ...member,
    ...cleanPatch
  };

  const scopedCacheKey = getMemberCacheKey(auth.currentUser?.email);
  if (scopedCacheKey) {
    try {
      const cached = localStorage.getItem(scopedCacheKey);
      let list: AppMember[] = cached ? JSON.parse(cached) : [...DEFAULT_MEMBERS];
      const idx = list.findIndex(m => m.id === member.id || m.email.toLowerCase() === member.email.toLowerCase());
      if (idx >= 0) {
        list[idx] = mergedMember;
      } else {
        list.push(mergedMember);
      }
      localStorage.setItem(scopedCacheKey, JSON.stringify(list));
    } catch (e) {
      console.warn(e);
    }
  }

  return mergedMember;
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
          ? `Không đủ quyền xóa thành viên này trên Cloud (chỉ Quản trị viên tối cao ${ROOT_ADMIN_EMAIL} mới được xóa tài khoản Quản trị viên khác).`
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

const ADMIN_LOGS_COLLECTION = 'adminLogs';

function clampAuditStr(val: string | undefined | null, maxLen: number): string {
  const s = (val || '').trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

/**
 * Best-effort immutable audit log entry for admin member management actions.
 * Never blocks or fails the primary admin action if logging encounters a transient error.
 */
export async function logAdminAction(params: {
  action: AdminAuditAction;
  actorName?: string | null;
  targetEmail: string;
  targetName: string;
  summary: string;
}): Promise<void> {
  const signedInUser = auth.currentUser;
  const actorEmail = signedInUser?.email?.trim().toLowerCase() || '';
  if (!signedInUser || !actorEmail) return;

  const logId = `LOG_${Date.now()}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const entry: AdminAuditLog = {
    id: logId,
    action: params.action,
    actorEmail: clampAuditStr(actorEmail, 256),
    actorName: clampAuditStr(params.actorName || signedInUser.displayName || actorEmail, 128),
    targetEmail: clampAuditStr(params.targetEmail.toLowerCase(), 256),
    targetName: clampAuditStr(params.targetName || params.targetEmail, 128),
    summary: clampAuditStr(params.summary, 512),
    createdAt: new Date().toISOString()
  };

  try {
    await setDoc(doc(db, ADMIN_LOGS_COLLECTION, logId), entry);
  } catch (err) {
    console.warn('Admin audit log write note:', err);
  }
}

/**
 * Fetches recent immutable admin audit log entries (strictly bounded to keep Firestore reads low).
 */
export async function fetchAdminLogsFromCloud(maxItems: number = 40): Promise<AdminAuditLog[]> {
  const signedInUser = auth.currentUser;
  if (!signedInUser) return [];

  const capped = Math.max(1, Math.min(100, Math.floor(maxItems)));
  const q = query(
    collection(db, ADMIN_LOGS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(capped)
  );
  const snap = await getDocs(q);
  const logs: AdminAuditLog[] = [];
  snap.forEach(docSnap => {
    const data = docSnap.data() as AdminAuditLog;
    if (data && data.id && data.action && data.createdAt) {
      logs.push(data);
    }
  });
  return logs;
}

