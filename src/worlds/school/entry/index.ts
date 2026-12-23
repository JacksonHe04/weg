import { avatarCredits } from '../avatarAssets';
import css from './entry.css?inline';
import type { GugaAccessoryId, GugaPresetId } from '../characters/gugaAppearance';
import {
  ACCESSORY_OPTIONS,
  AVATAR_SPECIES_OPTIONS,
  DEFAULT_AVATAR_VALUE,
  formatAvatarSelection,
  GUGA_COLOR_OPTIONS,
  getSelectionLabel,
  parseAvatarSelection,
  type AvatarSpecies,
  type ParsedAvatarSelection,
} from './catalog';
import type { AvatarPreviewHandle, AvatarPreviewStatus } from './preview3d';
import {
  AVATAR_CHANGED_EVENT,
  ENTRY_YEAR_MAX,
  ENTRY_YEAR_MIN,
  GRAD_YEAR_MAX,
  NAME_MAX_LENGTH,
  readEntryProfile,
  validateEntryProfile,
  WEG_SOURCES,
  writeEntryProfile,
  type EntryProfile,
} from '../../../platform/entry/profile';

export type { EntryProfile };
export { readEntryProfile };

export interface EntryHandle {
  setReady(): void;
  destroy(): void;
}

const STYLE_ELEMENT_ID = 'weg-entry-style';

function ensureStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = css;
  document.head.appendChild(style);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Mounts the full-screen transparent first-entry form + interactive 3D avatar showcase.
 * Parent owns the blurred 2022.06.04 17:45 campus frame underneath and the post-submit waiting handoff.
 */
export function mountEntry(
  container: HTMLElement,
  onSubmit: (profile: EntryProfile) => void,
): EntryHandle {
  ensureStyles();

  const existing = readEntryProfile();
  let selection: ParsedAvatarSelection = parseAvatarSelection(existing?.avatar ?? DEFAULT_AVATAR_VALUE);
  let selectedSource = existing?.source ?? '';
  let gradManuallyEdited = Boolean(existing && existing.graduationYear !== existing.entryYear + 3);
  let ready = false;
  let submitted = false;
  let destroyed = false;

  const root = el('div', 'weg-entry');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'weg-entry-heading');

  const shell = el('div', 'weg-entry-shell');

  // --- Left column: minimal profile form ---
  const panel = el('section', 'weg-entry-panel');

  const brand = el('div', 'weg-entry-brand');
  const brandLeft = el('span', 'weg-entry-brand-left');
  brandLeft.innerHTML =
    '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14"/><path d="M17 2a14 14 0 0 0 0 28A12 15 0 0 1 17 2Z" fill="currentColor"/></svg><span>无限月读 · WEG</span>';
  const readyBadge = el('span', 'weg-entry-ready');
  readyBadge.dataset.ready = 'false';
  const readyDot = el('span', 'weg-entry-ready-dot');
  readyDot.setAttribute('aria-hidden', 'true');
  const serialMode =
    document.documentElement.hasAttribute('data-serial') || document.documentElement.hasAttribute('data-qq');
  const readyText = el('span', undefined, serialMode ? '选好后进入校园' : '校园准备中');
  readyBadge.append(readyDot, readyText);
  brand.append(brandLeft, readyBadge);

  const heading = el('h1', 'weg-entry-title', '进入校园');
  heading.id = 'weg-entry-heading';

  const form = el('form', 'weg-entry-form');
  form.noValidate = true;

  // Name
  const nameField = el('div', 'weg-entry-field');
  const nameLabel = el('label', undefined, '名字');
  nameLabel.htmlFor = 'weg-entry-name';
  const nameInput = el('input', 'weg-entry-input');
  nameInput.id = 'weg-entry-name';
  nameInput.name = 'name';
  nameInput.type = 'text';
  nameInput.maxLength = NAME_MAX_LENGTH;
  nameInput.setAttribute('autocomplete', 'nickname');
  nameInput.required = true;
  if (existing?.name) nameInput.value = existing.name;
  nameField.append(nameLabel, nameInput);

  // Entry year & graduation year
  const yearsRow = el('div', 'weg-entry-years');
  const entryYearField = el('div', 'weg-entry-field');
  const entryYearLabel = el('label', undefined, '高中入学年份');
  entryYearLabel.htmlFor = 'weg-entry-start-year';
  const entryYearInput = el('input', 'weg-entry-input');
  entryYearInput.id = 'weg-entry-start-year';
  entryYearInput.name = 'entryYear';
  entryYearInput.type = 'number';
  entryYearInput.inputMode = 'numeric';
  entryYearInput.min = String(ENTRY_YEAR_MIN);
  entryYearInput.max = String(ENTRY_YEAR_MAX);
  entryYearInput.required = true;
  entryYearInput.placeholder = '如 2019';
  if (existing?.entryYear) entryYearInput.value = String(existing.entryYear);
  entryYearField.append(entryYearLabel, entryYearInput);

  const gradYearField = el('div', 'weg-entry-field');
  const gradYearLabel = el('label', undefined, '毕业年份');
  gradYearLabel.htmlFor = 'weg-entry-grad-year';
  const gradYearInput = el('input', 'weg-entry-input');
  gradYearInput.id = 'weg-entry-grad-year';
  gradYearInput.name = 'graduationYear';
  gradYearInput.type = 'number';
  gradYearInput.inputMode = 'numeric';
  gradYearInput.min = String(ENTRY_YEAR_MIN);
  gradYearInput.max = String(GRAD_YEAR_MAX);
  gradYearInput.required = true;
  gradYearInput.placeholder = '如 2022';
  if (existing?.graduationYear) gradYearInput.value = String(existing.graduationYear);
  gradYearField.append(gradYearLabel, gradYearInput);
  yearsRow.append(entryYearField, gradYearField);

  // Source radio chip group
  const sourceField = el('div', 'weg-entry-field');
  const sourceLabel = el('span', 'weg-entry-label', '从哪里知道 WEG');
  sourceLabel.id = 'weg-entry-source-label';
  const sourceGrid = el('div', 'weg-entry-sources');
  sourceGrid.setAttribute('role', 'radiogroup');
  sourceGrid.setAttribute('aria-labelledby', 'weg-entry-source-label');

  const sourceButtons: HTMLButtonElement[] = WEG_SOURCES.map((sourceName) => {
    const btn = el('button', 'weg-entry-chip', sourceName);
    btn.type = 'button';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', selectedSource === sourceName ? 'true' : 'false');
    btn.addEventListener('click', () => {
      selectedSource = sourceName;
      syncSourceButtons();
      clearError();
    });
    sourceGrid.appendChild(btn);
    return btn;
  });
  sourceField.append(sourceLabel, sourceGrid);

  const errorEl = el('p', 'weg-entry-error');
  errorEl.setAttribute('role', 'alert');
  errorEl.setAttribute('aria-live', 'polite');

  const submitBtn = el('button', 'weg-entry-submit', '进入世界');
  submitBtn.type = 'submit';

  form.append(nameField, yearsRow, sourceField, errorEl, submitBtn);
  panel.append(brand, heading, form);

  // --- Right column (top on mobile portrait): interactive 3D avatar showcase ---
  const showcase = el('section', 'weg-entry-showcase');
  showcase.setAttribute('aria-label', '选择形象');

  const stage = el('div', 'weg-entry-stage');
  const dragHint = el('div', 'weg-entry-hint', '拖拽旋转形象');
  dragHint.dataset.hidden = 'false';

  const statusOverlay = el('div', 'weg-entry-stage-status');
  statusOverlay.hidden = true;
  const spinner = el('div', 'weg-entry-spinner');
  spinner.setAttribute('aria-hidden', 'true');
  const statusMsg = el('span');
  const retryBtn = el('button', 'weg-entry-retry', '重试');
  retryBtn.type = 'button';
  retryBtn.hidden = true;
  statusOverlay.append(spinner, statusMsg, retryBtn);
  stage.append(dragHint, statusOverlay);

  const picker = el('div', 'weg-entry-picker');

  const speciesTabs = el('div', 'weg-entry-tabs');
  speciesTabs.setAttribute('role', 'radiogroup');
  speciesTabs.setAttribute('aria-label', '选择角色');
  const speciesButtons = new Map<AvatarSpecies, HTMLButtonElement>();
  for (const option of AVATAR_SPECIES_OPTIONS) {
    const tab = el('button', 'weg-entry-tab', option.label);
    tab.type = 'button';
    tab.setAttribute('role', 'radio');
    tab.addEventListener('click', () => {
      if (selection.species === option.id) return;
      selection = {
        ...selection,
        species: option.id,
      };
      syncAvatarControls();
    });
    speciesButtons.set(option.id, tab);
    speciesTabs.appendChild(tab);
  }

  const gugaOpts = el('div', 'weg-entry-guga-opts');

  const swatchesRow = el('div', 'weg-entry-swatches');
  swatchesRow.setAttribute('role', 'radiogroup');
  swatchesRow.setAttribute('aria-label', '肥咕嘎配色');
  const swatchButtons = new Map<GugaPresetId, HTMLButtonElement>();
  for (const colorOpt of GUGA_COLOR_OPTIONS) {
    const btn = el('button', 'weg-entry-swatch');
    btn.type = 'button';
    btn.title = colorOpt.label;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', colorOpt.label);
    btn.style.setProperty('--swatch', colorOpt.swatch);
    btn.addEventListener('click', () => {
      selection = {
        species: 'guga',
        gugaPreset: colorOpt.id,
        accessories: [...colorOpt.defaultAccessories],
        customAccessories: false,
      };
      syncAvatarControls();
    });
    swatchButtons.set(colorOpt.id, btn);
    swatchesRow.appendChild(btn);
  }

  const accRow = el('div', 'weg-entry-accs');
  accRow.setAttribute('role', 'group');
  accRow.setAttribute('aria-label', '配饰');
  const accButtons = new Map<GugaAccessoryId, HTMLButtonElement>();
  for (const accOpt of ACCESSORY_OPTIONS) {
    const btn = el('button', 'weg-entry-acc', accOpt.label);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      const has = selection.accessories.includes(accOpt.id);
      const nextAccessories = has
        ? selection.accessories.filter((a) => a !== accOpt.id)
        : [...selection.accessories, accOpt.id];
      selection = {
        ...selection,
        species: 'guga',
        accessories: nextAccessories,
        customAccessories: true,
      };
      syncAvatarControls();
    });
    accButtons.set(accOpt.id, btn);
    accRow.appendChild(btn);
  }

  gugaOpts.append(swatchesRow, accRow);
  const avatarMeta = el('div', 'weg-entry-meta-line');
  picker.append(speciesTabs, gugaOpts, avatarMeta);
  showcase.append(stage, picker);

  shell.append(panel, showcase);
  root.appendChild(shell);
  container.appendChild(root);

  // --- Mount 3D preview lazily so the form is interactive without waiting for Three.js ---
  let preview: AvatarPreviewHandle | null = null;
  let previewLoading = false;

  function applyPreviewStatus(status: AvatarPreviewStatus) {
    if (destroyed) return;
    if (status.state === 'loading') {
      statusOverlay.hidden = false;
      spinner.hidden = false;
      retryBtn.hidden = true;
      statusMsg.textContent = '正在加载形象';
    } else if (status.state === 'error') {
      statusOverlay.hidden = false;
      spinner.hidden = true;
      retryBtn.hidden = false;
      statusMsg.textContent = status.message ?? '形象加载失败';
    } else {
      statusOverlay.hidden = true;
    }
  }

  async function mountPreview() {
    if (destroyed || preview || previewLoading) return;
    previewLoading = true;
    applyPreviewStatus({ state: 'loading' });
    try {
      let mod: typeof import('./preview3d') | undefined;
      let lastErr: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (destroyed) return;
        try {
          mod = await import('./preview3d');
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < 2) await new Promise((resolve) => window.setTimeout(resolve, 500 * (attempt + 1)));
        }
      }
      if (!mod) throw lastErr ?? new Error('Preview module unavailable');
      if (destroyed) return;
      const handle = mod.createAvatarPreview(stage, {
        initialAvatar: formatAvatarSelection(selection),
        onStatus: applyPreviewStatus,
        onInteract() {
          dragHint.dataset.hidden = 'true';
        },
      });
      if (destroyed) {
        handle.dispose();
        return;
      }
      preview = handle;
      preview.setAvatar(formatAvatarSelection(selection));
    } catch {
      applyPreviewStatus({ state: 'error', message: '3D 预览暂未加载，仍可直接选角并进入校园' });
    } finally {
      previewLoading = false;
    }
  }

  void mountPreview();

  retryBtn.addEventListener('click', () => {
    if (preview) preview.retry();
    else void mountPreview();
  });

  // --- Sync helpers ---
  function clearError() {
    errorEl.textContent = '';
    nameInput.removeAttribute('aria-invalid');
    entryYearInput.removeAttribute('aria-invalid');
    gradYearInput.removeAttribute('aria-invalid');
  }

  function showError(field: string, message: string) {
    errorEl.textContent = message;
    if (field === 'name') {
      nameInput.setAttribute('aria-invalid', 'true');
      nameInput.focus();
    } else if (field === 'entryYear') {
      entryYearInput.setAttribute('aria-invalid', 'true');
      entryYearInput.focus();
    } else if (field === 'graduationYear') {
      gradYearInput.setAttribute('aria-invalid', 'true');
      gradYearInput.focus();
    } else if (field === 'source') {
      sourceButtons[0]?.focus();
    }
  }

  function syncSourceButtons() {
    for (const btn of sourceButtons) {
      btn.setAttribute('aria-checked', btn.textContent === selectedSource ? 'true' : 'false');
    }
  }

  function syncAvatarControls() {
    for (const [id, btn] of speciesButtons) {
      btn.setAttribute('aria-checked', selection.species === id ? 'true' : 'false');
    }
    const isGuga = selection.species === 'guga';
    gugaOpts.hidden = !isGuga;
    for (const [id, btn] of swatchButtons) {
      btn.setAttribute('aria-checked', isGuga && selection.gugaPreset === id ? 'true' : 'false');
    }
    for (const [id, btn] of accButtons) {
      btn.setAttribute('aria-pressed', isGuga && selection.accessories.includes(id) ? 'true' : 'false');
    }
    avatarMeta.textContent = getSelectionLabel(selection);
    if (!isGuga) {
      const credit = el('a', 'weg-entry-credit', '模型署名与许可');
      credit.href = avatarCredits;
      credit.target = '_blank';
      credit.rel = 'noopener noreferrer';
      avatarMeta.replaceChildren(credit);
    }
    const formatted = formatAvatarSelection(selection);
    preview?.setAvatar(formatted);
  }

  function wireRadioKeys(buttons: HTMLButtonElement[], columns = 0) {
    buttons.forEach((btn, idx) => {
      btn.addEventListener('keydown', (e) => {
        let next = -1;
        if (e.key === 'ArrowRight') next = (idx + 1) % buttons.length;
        else if (e.key === 'ArrowLeft') next = (idx - 1 + buttons.length) % buttons.length;
        else if (e.key === 'ArrowDown' && columns > 0) next = Math.min(idx + columns, buttons.length - 1);
        else if (e.key === 'ArrowUp' && columns > 0) next = Math.max(idx - columns, 0);
        if (next >= 0 && next !== idx) {
          e.preventDefault();
          buttons[next].focus();
          buttons[next].click();
        }
      });
    });
  }

  wireRadioKeys(sourceButtons, 3);
  wireRadioKeys(Array.from(speciesButtons.values()));
  wireRadioKeys(Array.from(swatchButtons.values()));

  // Initial sync
  syncSourceButtons();
  syncAvatarControls();

  // Entry year -> auto-fill graduation year (+3) until user manually edits graduation year
  entryYearInput.addEventListener('input', () => {
    clearError();
    const raw = entryYearInput.value.trim();
    if (/^\d{4}$/.test(raw) && !gradManuallyEdited) {
      const yr = Number(raw);
      if (yr >= ENTRY_YEAR_MIN && yr <= ENTRY_YEAR_MAX) {
        gradYearInput.value = String(yr + 3);
      }
    }
  });

  gradYearInput.addEventListener('input', () => {
    clearError();
    gradManuallyEdited = gradYearInput.value !== '';
  });

  nameInput.addEventListener('input', clearError);

  // Mobile soft-keyboard visibility helper
  const onFocusIn = (e: FocusEvent) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (window.innerWidth <= 820 && (target === nameInput || target === entryYearInput || target === gradYearInput)) {
      window.setTimeout(() => {
        if (!destroyed) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 180);
    }
  };
  root.addEventListener('focusin', onFocusIn);

  // Submit handler (works both before and after setReady())
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (submitted || destroyed) return;

    const result = validateEntryProfile({
      name: nameInput.value,
      entryYear: entryYearInput.value,
      graduationYear: gradYearInput.value,
      source: selectedSource,
      avatar: formatAvatarSelection(selection),
    });

    if (result.error || !result.profile) {
      showError(result.error?.field ?? 'name', result.error?.message ?? '请检查填写内容');
      return;
    }

    submitted = true;
    clearError();
    writeEntryProfile(result.profile);
    try {
      window.dispatchEvent(new Event(AVATAR_CHANGED_EVENT));
    } catch {
      // Ignore event dispatch errors in restricted hosts.
    }

    submitBtn.disabled = true;
    submitBtn.textContent = ready ? '正在进入…' : '正在准备校园…';
    onSubmit(result.profile);
  });

  // Gentle initial focus on desktop only so mobile keyboard doesn't pop over the 3D avatar immediately.
  if (typeof window !== 'undefined' && window.innerWidth > 820 && !existing?.name) {
    queueMicrotask(() => {
      if (!destroyed && !submitted) nameInput.focus({ preventScroll: true });
    });
  }

  return {
    setReady() {
      if (destroyed) return;
      ready = true;
      readyBadge.dataset.ready = 'true';
      readyText.textContent = '已就绪';
      if (submitted) {
        submitBtn.textContent = '正在进入…';
      }
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.removeEventListener('focusin', onFocusIn);
      preview?.dispose();
      preview = null;
      root.remove();
    },
  };
}
