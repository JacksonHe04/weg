export interface EntryProfile {
  name: string;
  entryYear: number;
  graduationYear: number;
  source: string;
  avatar: string;
}

export const ENTRY_PROFILE_STORAGE_KEY = 'weg.entry.profile.v1';
export const AVATAR_CHANGED_EVENT = 'weg:avatar-changed';

export const ENTRY_YEAR_MIN = 1970;
export const ENTRY_YEAR_MAX = 2035;
export const GRAD_YEAR_MAX = 2042;
export const NAME_MAX_LENGTH = 24;

export const WEG_SOURCES = [
  'QQ空间',
  '朋友圈',
  '同学朋友',
  '青中表白墙',
  '抖音',
  '小红书',
  'B站',
  '搜索',
  '其他',
] as const;

export type WegSource = (typeof WEG_SOURCES)[number];

export interface EntryValidationError {
  field: 'name' | 'entryYear' | 'graduationYear' | 'source' | 'avatar';
  message: string;
}

function isValidYear(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/**
 * Reads the persisted first-entry profile from shared same-origin localStorage.
 * Returns null if missing, unreadable, or invalid.
 */
export function readEntryProfile(): EntryProfile | null {
  try {
    const raw = window.localStorage.getItem(ENTRY_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EntryProfile> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
    const source = typeof parsed.source === 'string' ? parsed.source.trim() : '';
    const avatar = typeof parsed.avatar === 'string' ? parsed.avatar.trim() : '';
    const entryYear = typeof parsed.entryYear === 'number' ? parsed.entryYear : Number(parsed.entryYear);
    const graduationYear =
      typeof parsed.graduationYear === 'number' ? parsed.graduationYear : Number(parsed.graduationYear);

    if (!name || name.length > NAME_MAX_LENGTH) return null;
    if (!isValidYear(entryYear, ENTRY_YEAR_MIN, ENTRY_YEAR_MAX)) return null;
    if (!isValidYear(graduationYear, entryYear, GRAD_YEAR_MAX)) return null;
    if (!source) return null;
    if (!avatar) return null;

    return {
      name,
      entryYear,
      graduationYear,
      source,
      avatar,
    };
  } catch {
    return null;
  }
}

/**
 * Persists the validated entry profile to localStorage so parent and school iframe share it.
 */
export function writeEntryProfile(profile: EntryProfile): boolean {
  try {
    window.localStorage.setItem(ENTRY_PROFILE_STORAGE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates raw form fields into a normalized EntryProfile or returns the first field error.
 */
export function validateEntryProfile(input: {
  name: string;
  entryYear: string;
  graduationYear: string;
  source: string;
  avatar: string;
}): { profile?: EntryProfile; error?: EntryValidationError } {
  const name = input.name.trim();
  if (!name) {
    return { error: { field: 'name', message: '请填写名字' } };
  }
  if (name.length > NAME_MAX_LENGTH) {
    return { error: { field: 'name', message: `名字最多 ${NAME_MAX_LENGTH} 个字` } };
  }

  const entryStr = input.entryYear.trim();
  const entryYear = Number(entryStr);
  if (!/^\d{4}$/.test(entryStr) || !isValidYear(entryYear, ENTRY_YEAR_MIN, ENTRY_YEAR_MAX)) {
    return { error: { field: 'entryYear', message: '请填写有效的高中入学年份' } };
  }

  const gradStr = input.graduationYear.trim();
  const graduationYear = Number(gradStr);
  if (!/^\d{4}$/.test(gradStr) || !isValidYear(graduationYear, ENTRY_YEAR_MIN, GRAD_YEAR_MAX)) {
    return { error: { field: 'graduationYear', message: '请填写有效的毕业年份' } };
  }
  if (graduationYear < entryYear) {
    return { error: { field: 'graduationYear', message: '毕业年份不能早于入学年份' } };
  }
  if (graduationYear - entryYear > 10) {
    return { error: { field: 'graduationYear', message: '请核对毕业年份' } };
  }

  const source = input.source.trim();
  if (!source) {
    return { error: { field: 'source', message: '请选择从哪里知道 WEG' } };
  }

  const avatar = input.avatar.trim() || 'helper-black';
  return {
    profile: { name, entryYear, graduationYear, source, avatar },
  };
}
