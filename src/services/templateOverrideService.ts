import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc
} from 'firebase/firestore';
import { ExamTemplate } from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { ROOT_ADMIN_EMAIL } from './memberService';

export interface TemplateOverride {
  id: string;
  name: string;
  gradeLevel: string;
  badge: string;
  description: string;
  updatedAt: string;
  updatedBy: string;
}

const COLLECTION_NAME = 'templateOverrides';
export const TEMPLATE_OVERRIDES_STORAGE_KEY = 'omr_template_overrides_v1';

export const TEMPLATE_OVERRIDE_LIMITS = {
  idMax: 128,
  nameMax: 128,
  gradeLevelMax: 128,
  badgeMax: 48,
  descriptionMax: 512
} as const;

function clamp(val: string | undefined | null, maxLen: number): string {
  const s = (val ?? '').trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function loadLocalTemplateOverrides(): Record<string, TemplateOverride> {
  try {
    const raw = localStorage.getItem(TEMPLATE_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, TemplateOverride>;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveLocalTemplateOverrides(overrides: Record<string, TemplateOverride>): void {
  try {
    localStorage.setItem(TEMPLATE_OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // ignore storage quota errors
  }
}

export function applyTemplateOverrides(
  templates: ExamTemplate[],
  overrides: Record<string, TemplateOverride>
): ExamTemplate[] {
  if (!overrides || Object.keys(overrides).length === 0) return templates;
  return templates.map(tmpl => {
    const ov = overrides[tmpl.id];
    if (!ov) return tmpl;
    return {
      ...tmpl,
      name: ov.name || tmpl.name,
      gradeLevel: ov.gradeLevel !== undefined && ov.gradeLevel !== '' ? ov.gradeLevel : tmpl.gradeLevel,
      badge: ov.badge !== undefined && ov.badge !== '' ? ov.badge : tmpl.badge,
      description: ov.description !== undefined && ov.description !== '' ? ov.description : tmpl.description
    };
  });
}

export function isSuperAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === ROOT_ADMIN_EMAIL);
}

/**
 * Fetches Super Admin template name/metadata overrides from Firestore (bounded to 50 docs).
 * Falls back cleanly to cached local overrides when signed out or offline.
 */
export async function fetchTemplateOverridesFromCloud(): Promise<Record<string, TemplateOverride>> {
  const cached = loadLocalTemplateOverrides();
  const signedInUser = auth.currentUser;
  if (!signedInUser) return cached;

  try {
    const q = query(collection(db, COLLECTION_NAME), limit(50));
    const snap = await getDocs(q);
    const map: Record<string, TemplateOverride> = {};
    snap.forEach(docSnap => {
      const data = docSnap.data() as TemplateOverride;
      if (data && data.id && data.name) {
        map[data.id] = data;
      }
    });
    saveLocalTemplateOverrides(map);
    return map;
  } catch (error) {
    console.warn('Template overrides cloud read note:', error);
    return cached;
  }
}

/**
 * Saves a template name/metadata override. Only Super Admin (nttkiemtra@gmail.com) is permitted.
 */
export async function saveTemplateOverride(params: {
  id: string;
  name: string;
  gradeLevel: string;
  badge: string;
  description: string;
}): Promise<TemplateOverride> {
  const signedInUser = auth.currentUser;
  const email = signedInUser?.email?.trim().toLowerCase() || '';
  if (!signedInUser || !isSuperAdminEmail(email)) {
    throw new Error(`Chỉ Super Admin (${ROOT_ADMIN_EMAIL}) mới có quyền sửa tên và thông tin mẫu phiếu.`);
  }

  const cleanId = clamp(params.id, TEMPLATE_OVERRIDE_LIMITS.idMax);
  const cleanName = clamp(params.name, TEMPLATE_OVERRIDE_LIMITS.nameMax);
  if (!cleanId || !cleanName) {
    throw new Error('Tên mẫu phiếu không được để trống.');
  }

  const entry: TemplateOverride = {
    id: cleanId,
    name: cleanName,
    gradeLevel: clamp(params.gradeLevel, TEMPLATE_OVERRIDE_LIMITS.gradeLevelMax),
    badge: clamp(params.badge, TEMPLATE_OVERRIDE_LIMITS.badgeMax),
    description: clamp(params.description, TEMPLATE_OVERRIDE_LIMITS.descriptionMax),
    updatedAt: new Date().toISOString(),
    updatedBy: email
  };

  const path = `${COLLECTION_NAME}/${cleanId}`;
  try {
    await setDoc(doc(db, COLLECTION_NAME, cleanId), entry);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  const current = loadLocalTemplateOverrides();
  saveLocalTemplateOverrides({ ...current, [cleanId]: entry });
  return entry;
}

/**
 * Removes a template override so a preset template reverts to its built-in name/info.
 */
export async function deleteTemplateOverride(templateId: string): Promise<void> {
  const signedInUser = auth.currentUser;
  const email = signedInUser?.email?.trim().toLowerCase() || '';
  if (!signedInUser || !isSuperAdminEmail(email)) {
    throw new Error(`Chỉ Super Admin (${ROOT_ADMIN_EMAIL}) mới có quyền khôi phục mẫu phiếu mặc định.`);
  }

  const cleanId = clamp(templateId, TEMPLATE_OVERRIDE_LIMITS.idMax);
  const path = `${COLLECTION_NAME}/${cleanId}`;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  const current = loadLocalTemplateOverrides();
  if (current[cleanId]) {
    const next = { ...current };
    delete next[cleanId];
    saveLocalTemplateOverrides(next);
  }
}
