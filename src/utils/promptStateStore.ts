export interface LanaPrefixPreset {
  id: string;
  label: string;
  prefix: string;
  negativePrefix?: string;
}

export interface LanaPerModelPromptState {
  prompt: string;
  negativePrompt: string;
  promptPrefixId: string;
  promptPrefixText: string;
  promptNegativePrefixText: string;
  updatedAt: number;
}

export interface LanaLastPrefixState {
  modelKey: string;
  promptPrefixId: string;
  promptPrefixText: string;
  promptNegativePrefixText: string;
  updatedAt: number;
}

export const LANA_PREFIX_PRESETS_KEY = 'lana_prefix_presets_v1';
export const LANA_LEGACY_PRESETS_MIGRATED_KEY = 'lana_legacy_presets_migrated_v1';
export const LANA_PER_MODEL_PROMPTS_KEY = 'lana_per_model_prompts_v1';
export const LANA_LAST_PREFIX_KEY = 'lana_last_prefix_state_v1';

export const DEFAULT_LANA_PREFIX_PRESETS: LanaPrefixPreset[] = [];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getSafeLocalStorage(custom?: StorageLike | null): StorageLike | null {
  if (custom) return custom;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // sandboxed srcdoc iframe can throw SecurityError
  }
  return null;
}

export function resolveModelPromptKey(opts?: {
  imageBackend?: string | null;
  selectedModelId?: string | null;
  serverSelectedModelId?: string | null;
  sdModelName?: string | null;
} | null): string {
  if (!opts) return 'local:__default__';
  if (opts.imageBackend === 'server') {
    const sid = (opts.serverSelectedModelId || '').trim();
    if (sid) return `server:${sid}`;
    const name = (opts.sdModelName || '').trim();
    return name ? `server:${name}` : 'server:__default__';
  }
  const lid = (opts.selectedModelId || '').trim();
  if (lid) return `local:${lid}`;
  const name = (opts.sdModelName || '').trim();
  return name ? `local:${name}` : 'local:__default__';
}

export function normalizePrefixPresetList(raw: unknown): LanaPrefixPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: LanaPrefixPreset[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
    const label = typeof rec.label === 'string' ? rec.label.trim() : '';
    const prefix = typeof rec.prefix === 'string' ? rec.prefix.trim() : '';
    const negativePrefix =
      typeof rec.negativePrefix === 'string' ? rec.negativePrefix.trim() : '';
    if (!id || !label || seen.has(id)) continue;
    // Skip legacy empty "none" sentinel chip now rendered as a fixed toggle chip in the UI
    if (id === 'none' && !prefix && !negativePrefix) continue;
    seen.add(id);
    out.push({
      id,
      label,
      prefix,
      ...(negativePrefix ? { negativePrefix } : {}),
    });
  }
  return out;
}

export function mergePrefixPresets(
  hostPresets?: LanaPrefixPreset[] | null,
  storedPresets?: LanaPrefixPreset[] | null
): LanaPrefixPreset[] {
  const normHost = normalizePrefixPresetList(hostPresets);
  const normStored = normalizePrefixPresetList(storedPresets);
  if (normHost.length === 0 && normStored.length === 0) {
    return [];
  }
  // 호스트(기존 RONA-AI 설정)와 Lana 저장소 중 사용자 저장본이 존재하면 호스트 우선 + 누락 항목 보존
  const base = normHost.length > 0 ? normHost : normStored;
  const secondary = normHost.length > 0 ? normStored : [];
  const byId = new Map<string, LanaPrefixPreset>();
  for (const p of base) byId.set(p.id, { ...p });
  for (const p of secondary) {
    const existing = byId.get(p.id);
    if (!existing) {
      byId.set(p.id, { ...p });
    } else if (!existing.negativePrefix && p.negativePrefix) {
      byId.set(p.id, { ...existing, negativePrefix: p.negativePrefix });
    }
  }
  return Array.from(byId.values());
}

export function migrateLegacyPresetsToPrefixPresets(
  legacyRaw: unknown,
  existingPresets: LanaPrefixPreset[]
): { nextPresets: LanaPrefixPreset[]; migratedCount: number } {
  const base = normalizePrefixPresetList(existingPresets);
  if (!Array.isArray(legacyRaw) || legacyRaw.length === 0) {
    return { nextPresets: base, migratedCount: 0 };
  }
  const byId = new Map<string, LanaPrefixPreset>();
  const signatures = new Set<string>();
  for (const p of base) {
    byId.set(p.id, { ...p });
    signatures.add(`${p.label}\0${p.prefix}\0${p.negativePrefix || ''}`);
  }
  let migratedCount = 0;
  for (let i = 0; i < legacyRaw.length; i++) {
    const item = legacyRaw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (rec.builtin === true) continue;
    const label =
      typeof rec.name === 'string' && rec.name.trim()
        ? rec.name.trim()
        : typeof rec.label === 'string'
          ? rec.label.trim()
          : '';
    if (!label) continue;
    const prefix = typeof rec.prefix === 'string' ? rec.prefix.trim() : '';
    const negativePrefix =
      typeof rec.negativePrefix === 'string'
        ? rec.negativePrefix.trim()
        : typeof rec.negative === 'string'
          ? rec.negative.trim()
          : '';
    const sig = `${label}\0${prefix}\0${negativePrefix}`;
    const rawId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `migrated-${i}`;
    if (byId.has(rawId) || signatures.has(sig)) continue;
    const converted: LanaPrefixPreset = {
      id: rawId,
      label,
      prefix,
      ...(negativePrefix ? { negativePrefix } : {}),
    };
    byId.set(converted.id, converted);
    signatures.add(sig);
    migratedCount += 1;
  }
  return {
    nextPresets: Array.from(byId.values()),
    migratedCount,
  };
}

export function loadLegacyPresetsMigratedFlag(storage?: StorageLike | null): boolean {
  const ls = getSafeLocalStorage(storage);
  if (!ls) return false;
  try {
    return ls.getItem(LANA_LEGACY_PRESETS_MIGRATED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveLegacyPresetsMigratedFlag(storage?: StorageLike | null): void {
  const ls = getSafeLocalStorage(storage);
  if (!ls) return;
  try {
    ls.setItem(LANA_LEGACY_PRESETS_MIGRATED_KEY, '1');
  } catch {
    // ignore
  }
}

export function addPrefixPreset(
  presets: LanaPrefixPreset[],
  label: string,
  prefix: string,
  negativePrefix = '',
  now = Date.now()
): { nextPresets: LanaPrefixPreset[]; created: LanaPrefixPreset } | null {
  const cleanLabel = label.trim();
  if (!cleanLabel) return null;
  const cleanPrefix = prefix.trim();
  const cleanNeg = negativePrefix.trim();
  const created: LanaPrefixPreset = {
    id: `prefix-${now}-${Math.random().toString(36).slice(2, 6)}`,
    label: cleanLabel,
    prefix: cleanPrefix,
    ...(cleanNeg ? { negativePrefix: cleanNeg } : {}),
  };
  return {
    nextPresets: [...presets, created],
    created,
  };
}

export function updatePrefixPreset(
  presets: LanaPrefixPreset[],
  id: string,
  patch: { label: string; prefix: string; negativePrefix?: string }
): { nextPresets: LanaPrefixPreset[]; updated: LanaPrefixPreset } | null {
  const cleanId = id.trim();
  const cleanLabel = patch.label.trim();
  if (!cleanId || !cleanLabel) return null;
  const idx = presets.findIndex((p) => p.id === cleanId);
  if (idx < 0) return null;
  const cleanPrefix = patch.prefix.trim();
  const cleanNeg = typeof patch.negativePrefix === 'string' ? patch.negativePrefix.trim() : '';
  const updated: LanaPrefixPreset = {
    id: cleanId,
    label: cleanLabel,
    prefix: cleanPrefix,
    ...(cleanNeg ? { negativePrefix: cleanNeg } : {}),
  };
  const nextPresets = presets.map((p, i) => (i === idx ? updated : p));
  return { nextPresets, updated };
}

export function deletePrefixPreset(
  presets: LanaPrefixPreset[],
  id: string
): LanaPrefixPreset[] {
  return presets.filter((p) => p.id !== id);
}

export function loadLocalPrefixPresets(storage?: StorageLike | null): LanaPrefixPreset[] {
  const ls = getSafeLocalStorage(storage);
  if (!ls) return [];
  try {
    const raw = ls.getItem(LANA_PREFIX_PRESETS_KEY);
    if (!raw) return [];
    return normalizePrefixPresetList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveLocalPrefixPresets(
  presets: LanaPrefixPreset[],
  storage?: StorageLike | null
): void {
  const ls = getSafeLocalStorage(storage);
  if (!ls) return;
  try {
    ls.setItem(LANA_PREFIX_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage quota errors
  }
}

function normalizePerModelPromptEntry(raw: unknown): LanaPerModelPromptState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const updatedAtRaw = obj.updatedAt;
  let updatedAt = 0;
  if (typeof updatedAtRaw === 'number' && Number.isFinite(updatedAtRaw) && updatedAtRaw > 0) {
    updatedAt = Math.round(updatedAtRaw);
  } else if (typeof updatedAtRaw === 'string' && updatedAtRaw.trim()) {
    const parsed = Date.parse(updatedAtRaw);
    if (Number.isFinite(parsed) && parsed > 0) updatedAt = parsed;
  }
  return {
    prompt: typeof obj.prompt === 'string' ? obj.prompt : '',
    negativePrompt: typeof obj.negativePrompt === 'string' ? obj.negativePrompt : '',
    promptPrefixId: typeof obj.promptPrefixId === 'string' ? obj.promptPrefixId : '',
    promptPrefixText: typeof obj.promptPrefixText === 'string' ? obj.promptPrefixText : '',
    promptNegativePrefixText:
      typeof obj.promptNegativePrefixText === 'string' ? obj.promptNegativePrefixText : '',
    updatedAt,
  };
}

export function loadLocalPerModelPrompts(
  storage?: StorageLike | null
): Record<string, LanaPerModelPromptState> {
  const ls = getSafeLocalStorage(storage);
  if (!ls) return {};
  try {
    const raw = ls.getItem(LANA_PER_MODEL_PROMPTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, LanaPerModelPromptState> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const norm = normalizePerModelPromptEntry(v);
      if (k.trim() && norm) out[k.trim()] = norm;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveLocalPerModelPrompts(
  map: Record<string, LanaPerModelPromptState>,
  storage?: StorageLike | null
): void {
  const ls = getSafeLocalStorage(storage);
  if (!ls) return;
  try {
    ls.setItem(LANA_PER_MODEL_PROMPTS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadLastPrefixState(storage?: StorageLike | null): LanaLastPrefixState | null {
  const ls = getSafeLocalStorage(storage);
  if (!ls) return null;
  try {
    const raw = ls.getItem(LANA_LAST_PREFIX_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LanaLastPrefixState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      modelKey: typeof parsed.modelKey === 'string' ? parsed.modelKey : '',
      promptPrefixId: typeof parsed.promptPrefixId === 'string' ? parsed.promptPrefixId : '',
      promptPrefixText: typeof parsed.promptPrefixText === 'string' ? parsed.promptPrefixText : '',
      promptNegativePrefixText:
        typeof parsed.promptNegativePrefixText === 'string'
          ? parsed.promptNegativePrefixText
          : '',
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : 0,
    };
  } catch {
    return null;
  }
}

export function saveLastPrefixState(
  state: LanaLastPrefixState,
  storage?: StorageLike | null
): void {
  const ls = getSafeLocalStorage(storage);
  if (!ls) return;
  try {
    ls.setItem(LANA_LAST_PREFIX_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function upsertModelPromptState(
  prevMap: Record<string, LanaPerModelPromptState>,
  modelKey: string,
  state: Omit<LanaPerModelPromptState, 'updatedAt'>,
  now = Date.now()
): Record<string, LanaPerModelPromptState> {
  const cleanKey = (modelKey || '').trim();
  if (!cleanKey) return prevMap;
  return {
    ...prevMap,
    [cleanKey]: {
      prompt: state.prompt,
      negativePrompt: state.negativePrompt,
      promptPrefixId: state.promptPrefixId,
      promptPrefixText: state.promptPrefixText,
      promptNegativePrefixText: state.promptNegativePrefixText,
      updatedAt: now,
    },
  };
}

export function mergePerModelPromptMaps(
  localMap: Record<string, LanaPerModelPromptState>,
  hostStorageMap?: Record<string, unknown> | null
): Record<string, LanaPerModelPromptState> {
  const merged: Record<string, LanaPerModelPromptState> = { ...localMap };
  if (hostStorageMap && typeof hostStorageMap === 'object' && !Array.isArray(hostStorageMap)) {
    for (const [k, raw] of Object.entries(hostStorageMap)) {
      const cleanKey = k.trim();
      if (!cleanKey) continue;
      const incoming = normalizePerModelPromptEntry(raw);
      if (!incoming) continue;
      const existing = merged[cleanKey];
      if (!existing || incoming.updatedAt > existing.updatedAt) {
        merged[cleanKey] = incoming;
      }
    }
  }
  return merged;
}

export function resolveRestoredModelPromptState(opts: {
  modelKey: string;
  perModelMap: Record<string, LanaPerModelPromptState>;
  snapshot?: {
    prompt?: string;
    negativePrompt?: string;
    promptPrefixId?: string;
    promptPrefixText?: string;
    promptNegativePrefixText?: string;
  } | null;
  lastPrefixFallback?: LanaLastPrefixState | null;
  legacyDraft?: { prompt?: string; negativePrompt?: string } | null;
}): {
  prompt: string;
  negativePrompt: string;
  promptPrefixId: string;
  promptPrefixText: string;
  promptNegativePrefixText: string;
  fromSavedModel: boolean;
} {
  const cleanKey = (opts.modelKey || '').trim();
  const saved = cleanKey ? opts.perModelMap[cleanKey] : undefined;
  const snap = opts.snapshot || {};

  if (saved) {
    const hasSavedUpdate = saved.updatedAt > 0;
    const resolvedPrefixText =
      saved.promptPrefixText !== '' || hasSavedUpdate
        ? saved.promptPrefixText
        : typeof snap.promptPrefixText === 'string'
          ? snap.promptPrefixText
          : '';
    const resolvedNegativePrefixText =
      saved.promptNegativePrefixText !== '' || hasSavedUpdate
        ? saved.promptNegativePrefixText
        : typeof snap.promptNegativePrefixText === 'string'
          ? snap.promptNegativePrefixText
          : '';
    const resolvedPrefixId =
      saved.promptPrefixText !== '' || saved.promptNegativePrefixText !== '' || hasSavedUpdate
        ? saved.promptPrefixId
        : typeof snap.promptPrefixId === 'string'
          ? snap.promptPrefixId
          : '';
    return {
      prompt: saved.prompt,
      negativePrompt: saved.negativePrompt,
      promptPrefixId: resolvedPrefixId,
      promptPrefixText: resolvedPrefixText,
      promptNegativePrefixText: resolvedNegativePrefixText,
      fromSavedModel: true,
    };
  }

  const snapPrefixText = typeof snap.promptPrefixText === 'string' ? snap.promptPrefixText : '';
  const snapNegPrefixText =
    typeof snap.promptNegativePrefixText === 'string' ? snap.promptNegativePrefixText : '';
  const snapPrefixId = typeof snap.promptPrefixId === 'string' ? snap.promptPrefixId : '';
  const fallbackMatchesModel =
    Boolean(cleanKey) &&
    Boolean(opts.lastPrefixFallback) &&
    opts.lastPrefixFallback!.modelKey === cleanKey;
  const canUseLastPrefix =
    !snapPrefixText &&
    !snapNegPrefixText &&
    fallbackMatchesModel &&
    Boolean(
      opts.lastPrefixFallback!.promptPrefixText ||
        opts.lastPrefixFallback!.promptNegativePrefixText
    );

  return {
    prompt:
      typeof snap.prompt === 'string' && snap.prompt
        ? snap.prompt
        : typeof opts.legacyDraft?.prompt === 'string'
          ? opts.legacyDraft.prompt
          : '',
    negativePrompt:
      typeof snap.negativePrompt === 'string'
        ? snap.negativePrompt
        : typeof opts.legacyDraft?.negativePrompt === 'string'
          ? opts.legacyDraft.negativePrompt
          : '',
    promptPrefixId: canUseLastPrefix
      ? opts.lastPrefixFallback!.promptPrefixId
      : snapPrefixId,
    promptPrefixText: canUseLastPrefix
      ? opts.lastPrefixFallback!.promptPrefixText
      : snapPrefixText,
    promptNegativePrefixText: canUseLastPrefix
      ? opts.lastPrefixFallback!.promptNegativePrefixText
      : snapNegPrefixText,
    fromSavedModel: false,
  };
}

export interface LanaModelSwitchTargetResolution<TSettingSet = Record<string, unknown>> {
  hasSavedHistory: boolean;
  prompt: string;
  promptPrefixId: string;
  promptPrefixText: string;
  promptNegativePrefixText: string;
  negativePrompt: string;
  savedSettingSet?: TSettingSet;
}

/**
 * Resolves model-switch state with strict per-model isolation:
 * 1) Keeps the user's current main prompt shared across all models (never overwrites).
 * 2) Restores saved per-model positive/negative prefixes, negative body & fixed params when history exists.
 * 3) Initializes brand-new models cleanly with empty prefixes (''), empty/arch-default negative, and no inherited LoRAs.
 */
export function resolveModelSwitchTargetState<
  TSettingSet extends {
    promptPrefixId?: string;
    promptPrefixText?: string;
    promptNegativePrefixText?: string;
    negativePrompt?: string;
  }
>(opts: {
  targetKey: string;
  legacyBareKey?: string;
  currentPrompt: string;
  perModelSettings: Record<string, TSettingSet>;
  perModelPrompts: Record<string, LanaPerModelPromptState>;
  defaultNegativePrompt?: string;
}): LanaModelSwitchTargetResolution<TSettingSet> {
  const cleanTarget = (opts.targetKey || '').trim();
  const bareKey = (opts.legacyBareKey || '').trim();
  const savedSet =
    (cleanTarget ? opts.perModelSettings[cleanTarget] : undefined) ??
    (bareKey ? opts.perModelSettings[bareKey] : undefined);
  const savedPrompt =
    (cleanTarget ? opts.perModelPrompts[cleanTarget] : undefined) ??
    (bareKey ? opts.perModelPrompts[bareKey] : undefined);

  if (savedSet || savedPrompt) {
    const promptPrefixId =
      typeof savedSet?.promptPrefixId === 'string'
        ? savedSet.promptPrefixId
        : typeof savedPrompt?.promptPrefixId === 'string'
          ? savedPrompt.promptPrefixId
          : '';
    const promptPrefixText =
      typeof savedSet?.promptPrefixText === 'string'
        ? savedSet.promptPrefixText
        : typeof savedPrompt?.promptPrefixText === 'string'
          ? savedPrompt.promptPrefixText
          : '';
    const promptNegativePrefixText =
      typeof savedSet?.promptNegativePrefixText === 'string'
        ? savedSet.promptNegativePrefixText
        : typeof savedPrompt?.promptNegativePrefixText === 'string'
          ? savedPrompt.promptNegativePrefixText
          : '';
    const negativePrompt =
      typeof savedSet?.negativePrompt === 'string'
        ? savedSet.negativePrompt
        : typeof savedPrompt?.negativePrompt === 'string'
          ? savedPrompt.negativePrompt
          : '';
    return {
      hasSavedHistory: true,
      prompt: opts.currentPrompt,
      promptPrefixId,
      promptPrefixText,
      promptNegativePrefixText,
      negativePrompt,
      savedSettingSet: savedSet,
    };
  }

  return {
    hasSavedHistory: false,
    prompt: opts.currentPrompt,
    promptPrefixId: '',
    promptPrefixText: '',
    promptNegativePrefixText: '',
    negativePrompt: typeof opts.defaultNegativePrompt === 'string' ? opts.defaultNegativePrompt : '',
  };
}
