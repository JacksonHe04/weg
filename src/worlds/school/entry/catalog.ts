import {
  GUGA_PRESETS,
  type GugaAccessoryId,
  type GugaPresetId,
} from '../../../classroom/gugaAppearance';

export type AvatarSpecies = 'guga' | 'frog' | 'dafeiyu';

export interface AvatarSpeciesOption {
  id: AvatarSpecies;
  label: string;
}

export interface GugaColorOption {
  id: GugaPresetId;
  label: string;
  swatch: string;
  defaultAccessories: readonly GugaAccessoryId[];
}

export interface AccessoryOption {
  id: GugaAccessoryId;
  label: string;
}

export interface ParsedAvatarSelection {
  species: AvatarSpecies;
  gugaPreset: GugaPresetId;
  accessories: GugaAccessoryId[];
  /** True when user explicitly customized accessories (including stripping preset defaults). */
  customAccessories: boolean;
}

export const AVATAR_SPECIES_OPTIONS: readonly AvatarSpeciesOption[] = [
  { id: 'guga', label: '肥咕嘎' },
  { id: 'frog', label: '奶蛙' },
  { id: 'dafeiyu', label: '大肥鱼' },
];

export const GUGA_COLOR_OPTIONS: readonly GugaColorOption[] = [
  {
    id: 'helper-black',
    label: '经典黑',
    swatch: '#262930',
    defaultAccessories: GUGA_PRESETS['helper-black'].accessories,
  },
  {
    id: 'researcher-blue',
    label: '海盐蓝',
    swatch: '#5ba8f0',
    defaultAccessories: GUGA_PRESETS['researcher-blue'].accessories,
  },
  {
    id: 'engineer-green',
    label: '草木绿',
    swatch: '#4db85c',
    defaultAccessories: GUGA_PRESETS['engineer-green'].accessories,
  },
  {
    id: 'agent-pink',
    label: '蜜桃粉',
    swatch: '#f092a8',
    defaultAccessories: GUGA_PRESETS['agent-pink'].accessories,
  },
  {
    id: 'student-butter',
    label: '奶黄色',
    swatch: '#f4cb64',
    defaultAccessories: GUGA_PRESETS['student-butter'].accessories,
  },
  {
    id: 'student-lavender',
    label: '香芋紫',
    swatch: '#a48be8',
    defaultAccessories: GUGA_PRESETS['student-lavender'].accessories,
  },
];

export const ACCESSORY_OPTIONS: readonly AccessoryOption[] = [
  { id: 'glasses', label: '眼镜' },
  { id: 'headphones', label: '耳机' },
  { id: 'tie', label: '领带' },
  { id: 'backpack', label: '书包' },
];

const VALID_ACCESSORY_IDS = new Set<GugaAccessoryId>(['glasses', 'headphones', 'tie', 'backpack']);
const VALID_GUGA_PRESETS = new Set<GugaPresetId>(Object.keys(GUGA_PRESETS) as GugaPresetId[]);

export const DEFAULT_AVATAR_VALUE = 'helper-black';

function normalizeAccessories(list: readonly string[]): GugaAccessoryId[] {
  const seen = new Set<GugaAccessoryId>();
  const out: GugaAccessoryId[] = [];
  for (const item of list) {
    const id = item.trim() as GugaAccessoryId;
    if (VALID_ACCESSORY_IDS.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function sameAccessorySet(a: readonly GugaAccessoryId[], b: readonly GugaAccessoryId[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((item) => setA.has(item));
}

/**
 * Parses an `EntryProfile.avatar` value into a structured selection.
 * Supports:
 * - 'frog'
 * - 'dafeiyu'
 * - 'helper-black' (default) and all existing GugaPresetIds
 * - optional '+glasses,backpack' or '+none' suffix for FatGuga accessory customization
 */
export function parseAvatarSelection(raw?: string | null): ParsedAvatarSelection {
  const trimmed = (raw ?? '').trim().toLowerCase();
  if (trimmed === 'frog' || trimmed === 'naiwa') {
    return { species: 'frog', gugaPreset: 'helper-black', accessories: [], customAccessories: false };
  }
  if (trimmed === 'dafeiyu' || trimmed === 'fish') {
    return { species: 'dafeiyu', gugaPreset: 'helper-black', accessories: [], customAccessories: false };
  }
  if (!trimmed || trimmed === 'guga' || trimmed === 'fatguga') {
    return {
      species: 'guga',
      gugaPreset: 'helper-black',
      accessories: [...GUGA_PRESETS['helper-black'].accessories],
      customAccessories: false,
    };
  }

  const normalized = trimmed.startsWith('guga:') ? trimmed.slice('guga:'.length) : trimmed;
  const plusIdx = normalized.indexOf('+');
  const baseId = (plusIdx >= 0 ? normalized.slice(0, plusIdx) : normalized) as GugaPresetId;
  const accPart = plusIdx >= 0 ? normalized.slice(plusIdx + 1) : null;

  const gugaPreset: GugaPresetId = VALID_GUGA_PRESETS.has(baseId) ? baseId : 'helper-black';
  const defaults = GUGA_PRESETS[gugaPreset].accessories;

  if (accPart === null) {
    return {
      species: 'guga',
      gugaPreset,
      accessories: [...defaults],
      customAccessories: false,
    };
  }

  const parsedAcc = accPart === '' || accPart === 'none' ? [] : normalizeAccessories(accPart.split(','));
  return {
    species: 'guga',
    gugaPreset,
    accessories: parsedAcc,
    customAccessories: !sameAccessorySet(parsedAcc, defaults),
  };
}

/**
 * Serializes a structured selection back into the canonical `EntryProfile.avatar` string.
 */
export function formatAvatarSelection(selection: ParsedAvatarSelection): string {
  if (selection.species === 'frog') return 'frog';
  if (selection.species === 'dafeiyu') return 'dafeiyu';

  const preset = GUGA_PRESETS[selection.gugaPreset] ? selection.gugaPreset : 'helper-black';
  const defaults = GUGA_PRESETS[preset].accessories;
  const acc = normalizeAccessories(selection.accessories);

  if (sameAccessorySet(acc, defaults)) {
    return preset;
  }
  return acc.length === 0 ? `${preset}+none` : `${preset}+${acc.join(',')}`;
}

export function getSelectionLabel(selection: ParsedAvatarSelection): string {
  if (selection.species === 'frog') return '奶蛙';
  if (selection.species === 'dafeiyu') return '大肥鱼';
  return GUGA_PRESETS[selection.gugaPreset]?.label ?? '肥咕嘎';
}
