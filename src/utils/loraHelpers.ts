import type { RonaLoraInput, RonaLoraMetadataEntry, RonaServerModelItem } from '../rona-sdk';

export interface LoraRef {
  id?: string;
  name?: string;
  path?: string;
  fileName?: string;
}

export type ModelVariantTag = 'base' | 'sft';

export function normalizeModelVariantTag(raw?: string | null): ModelVariantTag | undefined {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'base' || clean === 'sft') return clean;
  return undefined;
}

export function inferModelVariantTag(hints: {
  explicitVariant?: string | null;
  baseModel?: string;
  name?: string;
  filePath?: string;
  fileName?: string;
  tags?: string[];
}): ModelVariantTag | undefined {
  const explicit = normalizeModelVariantTag(hints.explicitVariant);
  if (explicit) return explicit;

  if (Array.isArray(hints.tags) && hints.tags.length > 0) {
    const tagSet = new Set(hints.tags.map((t) => String(t || '').trim().toLowerCase()));
    const tagHasBase = tagSet.has('base');
    const tagHasSft = tagSet.has('sft');
    if (tagHasBase !== tagHasSft) return tagHasSft ? 'sft' : 'base';
  }

  const stripExt = (raw?: string): string => {
    const base = String(raw || '').trim().split(/[\\/]/).pop() || '';
    return base.replace(/\.(safetensors|sft|gguf|ckpt|pt|pth|bin|mnn|json|onnx)$/i, '');
  };

  const parts = [
    stripExt(hints.filePath),
    stripExt(hints.fileName),
    String(hints.name || '').replace(/\.(safetensors|sft|gguf|ckpt|pt|pth|bin)$/i, ''),
    String(hints.baseModel || '').replace(/\bbase_model\s*:/gi, ' '),
  ]
    .filter(Boolean)
    .join(' ');

  if (!parts.trim()) return undefined;
  const hasSft = /(?:^|[\s._\-/(\[])sft(?:$|[\s._\-/)\]]|v?\d)/i.test(parts);
  const hasBase = /(?:^|[\s._\-/(\[])base(?:$|[\s._\-/)\]]|v?\d)/i.test(parts);
  if (hasSft && hasBase) return undefined;
  if (hasSft) return 'sft';
  if (hasBase) return 'base';
  return undefined;
}

export function stripModelFileExtension(nameOrPath: string): string {
  const base = nameOrPath.split(/[\\/]/).pop() || nameOrPath;
  return base.replace(/\.(safetensors|gguf|ckpt|pt|pth|bin|mnn|json|onnx)$/i, '').trim() || base;
}

export function normalizeModelMatchKey(raw?: string): string {
  if (!raw) return '';
  let s = raw.trim();
  const slashIdx = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
  if (slashIdx >= 0) s = s.slice(slashIdx + 1);
  s = s.replace(/\s*\[[0-9a-f]{6,16}\]\s*$/i, '');
  s = s.replace(/\.(safetensors|gguf|ckpt|pt|pth|bin|mnn)$/i, '');
  return s.trim().toLowerCase();
}

export function normalizeLoraTriggerWords(input?: string | string[]): string[] {
  if (!input) return [];
  const rawParts = Array.isArray(input)
    ? input.flatMap((entry) => String(entry || '').split(/[,\n]/))
    : String(input).split(/[,\n]/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of rawParts) {
    const clean = part.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function buildLocalLoraMetaKeys(ref: LoraRef): string[] {
  const keys: string[] = [];
  const fileKey = normalizeModelMatchKey(ref.path || ref.fileName);
  if (fileKey) keys.push(`file:${fileKey}`);
  const nameKey = normalizeModelMatchKey(ref.name);
  if (nameKey) keys.push(`name:${nameKey}`);
  const idClean = (ref.id || '').trim();
  if (idClean) keys.push(`id:${idClean}`);
  return Array.from(new Set(keys));
}

function lookupMetadataEntry(
  ref: LoraRef,
  map?: Record<string, RonaLoraMetadataEntry>
): RonaLoraMetadataEntry | null {
  if (!map) return null;
  const idClean = (ref.id || '').trim();
  const fileKey = normalizeModelMatchKey(ref.path || ref.fileName);
  const nameKey = normalizeModelMatchKey(ref.name);
  const rawPath = (ref.path || '').trim();
  const rawFileName = (ref.fileName || '').trim();
  const rawName = (ref.name || '').trim();
  const lookupOrder = [
    fileKey ? `file:${fileKey}` : '',
    nameKey ? `name:${nameKey}` : '',
    idClean ? `id:${idClean}` : '',
    fileKey,
    nameKey,
    rawPath,
    rawFileName,
    rawName,
  ].filter(Boolean);

  for (const key of lookupOrder) {
    const hit = map[key];
    if (hit && typeof hit === 'object') {
      return hit;
    }
  }
  return null;
}

/**
 * 호스트 메타데이터(hostMap)와 모듈 로컬 편집 메타데이터(localExtMap)를 병합한다.
 * - 사용자 편집 항목(triggerWords, preferredWeight, baseModel, notes, sourceUrl): localExtMap 우선
 * - 보관함·파일 식별 항목(modelVariant, displayName): hostMap 우선
 */
export function resolveLoraMetadata(
  ref: LoraRef,
  hostMap?: Record<string, RonaLoraMetadataEntry>,
  localExtMap?: Record<string, RonaLoraMetadataEntry>
): RonaLoraMetadataEntry | null {
  const hostHit = lookupMetadataEntry(ref, hostMap);
  const localHit = lookupMetadataEntry(ref, localExtMap);
  if (!hostHit && !localHit) return null;

  const triggerWords = normalizeLoraTriggerWords(
    localHit?.triggerWords?.length ? localHit.triggerWords : hostHit?.triggerWords
  );
  const rawRec = localHit?.preferredWeight ?? hostHit?.preferredWeight;
  const preferredWeight =
    typeof rawRec === 'number' && Number.isFinite(rawRec) ? rawRec : undefined;
  const baseModel =
    (typeof localHit?.baseModel === 'string' && localHit.baseModel.trim()) ||
    (typeof hostHit?.baseModel === 'string' && hostHit.baseModel.trim()) ||
    undefined;
  const modelVariant =
    normalizeModelVariantTag(hostHit?.modelVariant) ||
    normalizeModelVariantTag(localHit?.modelVariant) ||
    undefined;
  const displayName =
    (typeof hostHit?.displayName === 'string' && hostHit.displayName.trim()) ||
    (typeof localHit?.displayName === 'string' && localHit.displayName.trim()) ||
    undefined;
  const notes =
    (typeof localHit?.notes === 'string' && localHit.notes.trim()) ||
    (typeof hostHit?.notes === 'string' && hostHit.notes.trim()) ||
    undefined;
  const sourceUrl =
    (typeof localHit?.sourceUrl === 'string' && localHit.sourceUrl.trim()) ||
    (typeof hostHit?.sourceUrl === 'string' && hostHit.sourceUrl.trim()) ||
    undefined;

  return {
    triggerWords,
    ...(preferredWeight !== undefined ? { preferredWeight } : {}),
    ...(baseModel ? { baseModel } : {}),
    ...(modelVariant ? { modelVariant } : {}),
    ...(displayName ? { displayName } : {}),
    ...(notes ? { notes } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
  };
}

export function resolveLoraDisplayName(
  ref: LoraRef,
  meta: RonaLoraMetadataEntry | null | undefined,
  activeLoras?: RonaLoraInput[],
  vaultDisplayName?: string
): string {
  if (meta?.displayName?.trim()) return meta.displayName.trim();
  if (vaultDisplayName?.trim()) return vaultDisplayName.trim();
  const refPathKey = normalizeModelMatchKey(ref.path || ref.fileName);
  if (refPathKey && Array.isArray(activeLoras)) {
    const matched = activeLoras.find(
      (l) => l.path && normalizeModelMatchKey(l.path) === refPathKey && l.name?.trim()
    );
    if (matched?.name?.trim()) return matched.name.trim();
  }
  if (ref.name?.trim()) return ref.name.trim();
  return stripModelFileExtension(ref.path || ref.fileName || '') || 'LoRA';
}

export function computeDynamicLoraSliderBounds(weight: number): {
  min: number;
  max: number;
  step: number;
} {
  const absVal = Number.isFinite(weight) ? Math.abs(weight) : 0;
  if (absVal <= 2) return { min: -2, max: 2, step: 0.05 };
  if (absVal <= 5) return { min: -5, max: 5, step: 0.1 };
  if (absVal <= 10) return { min: -10, max: 10, step: 0.1 };
  if (absVal <= 20) return { min: -20, max: 20, step: 0.1 };
  const limit = Math.ceil((absVal + 1) / 10) * 10;
  return { min: -limit, max: limit, step: limit > 50 ? 0.5 : 0.1 };
}

export function stepLoraWeight(weight: number, delta: number): number {
  const base = Number.isFinite(weight) ? weight : 0;
  return Number((base + delta).toFixed(2));
}

export function isPromptTriggerIncluded(prompt: string, trigger: string): boolean {
  const cleanTrigger = trigger.trim().toLowerCase();
  if (!cleanTrigger) return false;
  return prompt
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .some((part) => part === cleanTrigger);
}

export function togglePromptTrigger(prompt: string, trigger: string): string {
  const cleanTrigger = trigger.trim();
  if (!cleanTrigger) return prompt;
  const parts = prompt
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const lowerTarget = cleanTrigger.toLowerCase();
  const has = parts.some((p) => p.toLowerCase() === lowerTarget);
  if (has) {
    return parts.filter((p) => p.toLowerCase() !== lowerTarget).join(', ');
  }
  return [...parts, cleanTrigger].join(', ');
}

export function insertAllPromptTriggers(prompt: string, triggers: string[]): string {
  const normalized = normalizeLoraTriggerWords(triggers);
  if (normalized.length === 0) return prompt;
  const parts = prompt
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const seen = new Set(parts.map((p) => p.toLowerCase()));
  for (const t of normalized) {
    const key = t.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      parts.push(t);
    }
  }
  return parts.join(', ');
}

export function filterEnabledPayloadLoras(loras?: RonaLoraInput[]): RonaLoraInput[] {
  if (!Array.isArray(loras)) return [];
  return loras.filter((l) => l.enabled !== false);
}

function normalizeRelLookupKey(raw?: string): string {
  return String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^(?:\.\/)+/, '')
    .replace(/\/+/g, '/')
    .replace(/\/+$/, '')
    .toLowerCase();
}

/**
 * Server 모드 이미지 생성 요청용 LoRA 페이로드를 정규화한다.
 * - ON 상태(enabled !== false)만 순서와 가중치(음수·소수점 포함) 그대로 유지
 * - PC 서버 카탈로그(serverLoras)에 매칭되면 서버 모델 ID(loras:...)와 상대경로를 명시
 * - 카탈로그에 없는 항목도 조용히 버리지 않고 그대로 전달해 서버가 해석·경고할 수 있게 한다.
 */
export function resolveServerPayloadLoras(
  loras?: RonaLoraInput[],
  serverLoras?: RonaServerModelItem[]
): RonaLoraInput[] {
  const enabled = filterEnabledPayloadLoras(loras);
  const catalog = Array.isArray(serverLoras) ? serverLoras : [];
  return enabled.map((item) => {
    const rawPath = (item.path || '').trim();
    const rawId = (item.id || '').trim();
    const rawName = (item.name || '').trim();
    const weight = Number.isFinite(Number(item.weight)) ? Number(item.weight) : 1;

    let matched: RonaServerModelItem | undefined;
    if (catalog.length > 0) {
      matched =
        catalog.find((m) => m.id === rawPath || m.id === rawId) ||
        (() => {
          const normPath = normalizeRelLookupKey(rawPath);
          if (!normPath) return undefined;
          const byRel = catalog.find((m) => normalizeRelLookupKey(m.relativePath) === normPath);
          if (byRel) return byRel;
          const base = normPath.split('/').pop() || normPath;
          const byFile = catalog.filter((m) => m.filename.toLowerCase() === base);
          return byFile.length === 1 ? byFile[0] : undefined;
        })() ||
        (() => {
          const nameKey = normalizeModelMatchKey(rawName);
          if (!nameKey) return undefined;
          const byName = catalog.filter(
            (m) =>
              normalizeModelMatchKey(m.displayName) === nameKey ||
              normalizeModelMatchKey(m.filename) === nameKey
          );
          return byName.length === 1 ? byName[0] : undefined;
        })();
    }

    if (matched) {
      return {
        id: matched.id,
        name: matched.relativePath || matched.filename || rawName || matched.displayName,
        path: matched.id,
        weight,
        enabled: true,
      };
    }

    return {
      ...(rawId ? { id: rawId } : {}),
      name: rawName || stripModelFileExtension(rawPath) || 'LoRA',
      path: rawPath || (rawId.startsWith('loras:') ? rawId : rawName) || undefined,
      weight,
      enabled: true,
    };
  });
}

export function normalizeHtpDevices(
  detected?: string[],
  rawSelected?: string
): { available: string[]; selected: string[] } {
  const cleanDetected = Array.from(
    new Set(
      (detected || [])
        .map((d) => String(d || '').trim().toUpperCase())
        .filter((d) => /^HTP[0-3]$/.test(d))
    )
  ).sort();
  const available = cleanDetected.length > 0 ? cleanDetected : ['HTP0', 'HTP1', 'HTP2', 'HTP3'];

  const tokens = Array.from(
    new Set(
      String(rawSelected || '')
        .toUpperCase()
        .split(/[,&+\s]+/)
        .filter((t) => /^HTP[0-3]$/.test(t) && available.includes(t))
    )
  );
  const selected = tokens.length > 0 ? tokens : [available[0] || 'HTP0'];
  return { available, selected };
}

export function toggleHtpDeviceSelection(
  available: string[],
  current: string[],
  target: string
): string[] {
  const cleanTarget = target.trim().toUpperCase();
  if (!/^HTP[0-3]$/.test(cleanTarget) || !available.includes(cleanTarget)) {
    return current;
  }
  const has = current.includes(cleanTarget);
  if (has) {
    const remaining = current.filter((d) => d !== cleanTarget);
    return remaining.length > 0 ? remaining : current;
  }
  return Array.from(new Set([...current, cleanTarget])).sort();
}
