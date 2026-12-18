import type {
  RonaLoraInput,
  RonaLoraMetadataEntry,
  RonaOntologyRecommendedPreset,
  RonaServerModelItem,
} from '../rona-sdk';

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

export interface LanaOntologyAdvisoryItem {
  code: string;
  severity: 'warn' | 'info';
  title: string;
  detail?: string;
}

export interface LanaRecommendedApplyPatch {
  steps?: number;
  cfgScale?: number;
  sampler?: string;
  scheduler?: string;
  flowShift?: number;
  distilledGuidance?: number;
  vaeTiling?: 'on';
  vaeTileSize?: number;
  vaeTileOverlap?: number;
  summaryText: string;
}

export interface LanaOntologyEvaluation {
  architectureLabel?: string;
  hasTurboLora: boolean;
  advisories: LanaOntologyAdvisoryItem[];
  recommendedApply: LanaRecommendedApplyPatch | null;
}

const LOW_VRAM_THRESHOLD_MB = 8704;
const LARGE_TEXT_ENCODER_BYTES = 4_600_000_000;
const TURBO_LORA_FALLBACK_RE =
  /(?:^|[^a-z0-9])(dmd2|8-?steps?|8step|4-?steps?|4step|turbo|lightning|hyper-?sd|lcm)(?:$|[^a-z0-9])/i;
const FOUR_STEP_RE = /(?:^|[^a-z0-9])(4-?steps?|4step)(?:$|[^a-z0-9])/i;

function matchServerLoraItem(
  lora: RonaLoraInput,
  serverLoras: RonaServerModelItem[]
): RonaServerModelItem | undefined {
  const rawPath = (lora.path || '').trim();
  const rawId = (lora.id || '').trim();
  const rawName = (lora.name || '').trim();
  return (
    serverLoras.find((m) => m.id === rawPath || m.id === rawId) ||
    serverLoras.find(
      (m) =>
        normalizeModelMatchKey(m.displayName) === normalizeModelMatchKey(rawName) ||
        normalizeModelMatchKey(m.filename) === normalizeModelMatchKey(rawName)
    )
  );
}

/**
 * PC 서버 온톨로지 메타데이터를 바탕으로 모바일·PC 공용 안내/경고와
 * 사용자가 직접 눌러 반영할 권장값 패치를 계산한다(자동 덮어쓰기 금지).
 */
export function evaluateServerOntologyGuidance(input: {
  mainModel?: RonaServerModelItem | null;
  activeLoras: RonaLoraInput[];
  serverLoras: RonaServerModelItem[];
  selectedVae?: RonaServerModelItem | null;
  selectedEncoders: Array<RonaServerModelItem | null | undefined>;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  vaeTiling?: string;
  keepClipOnCpu?: string;
  keepVaeOnCpu?: string;
  vramTotalMb?: number;
}): LanaOntologyEvaluation {
  const {
    mainModel,
    activeLoras,
    serverLoras,
    selectedVae,
    selectedEncoders,
    steps,
    cfgScale,
    sampler,
    scheduler,
    vaeTiling,
    keepClipOnCpu,
    keepVaeOnCpu,
    vramTotalMb = 0,
  } = input;

  if (!mainModel) {
    return { hasTurboLora: false, advisories: [], recommendedApply: null };
  }

  const mainOnto = mainModel.ontology;
  const mainArch = mainOnto?.architecture;
  const mainArchLabel = mainOnto?.architectureLabel;
  const mainVariant =
    mainOnto?.variant ||
    inferModelVariantTag({
      name: mainModel.displayName,
      fileName: mainModel.filename,
      filePath: mainModel.relativePath,
    });

  const advisories: LanaOntologyAdvisoryItem[] = [];
  const push = (item: LanaOntologyAdvisoryItem) => {
    if (advisories.some((a) => a.code === item.code)) return;
    advisories.push(item);
  };

  let mergedPreset: RonaOntologyRecommendedPreset | undefined = mainOnto?.recommendedPreset
    ? { ...mainOnto.recommendedPreset }
    : undefined;

  const enabledLoras = filterEnabledPayloadLoras(activeLoras);
  const resolvedLoras = enabledLoras.map((l) => {
    const serverItem = matchServerLoraItem(l, serverLoras);
    const onto = serverItem?.ontology;
    const text = `${serverItem?.relativePath || ''} ${serverItem?.filename || ''} ${l.name || ''}`;
    const isTurbo = Boolean(onto?.roleTags?.includes('turbo')) || TURBO_LORA_FALLBACK_RE.test(text);
    const fallbackPreset: RonaOntologyRecommendedPreset | undefined = isTurbo
      ? {
          steps: FOUR_STEP_RE.test(text) ? 4 : 8,
          cfg_scale: 1.5,
          cfg_range: [1.0, 2.0],
          sampler: 'euler',
          scheduler: 'simple',
        }
      : undefined;
    return {
      input: l,
      serverItem,
      onto,
      isTurbo,
      preset: onto?.recommendedPreset || fallbackPreset,
      variant:
        onto?.variant ||
        inferModelVariantTag({
          name: serverItem?.displayName || l.name,
          fileName: serverItem?.filename,
          filePath: serverItem?.relativePath || l.path,
        }),
    };
  });

  const turboLoras = resolvedLoras.filter((l) => l.isTurbo);
  const regularLoras = resolvedLoras.filter((l) => !l.isTurbo);

  if (turboLoras.length > 0) {
    const turboPreset = turboLoras[0].preset;
    if (turboPreset) {
      mergedPreset = { ...(mergedPreset || {}), ...turboPreset };
    }
    const recSteps = turboPreset?.steps ?? 8;
    const cfgRange = turboPreset?.cfg_range
      ? `${turboPreset.cfg_range[0]}~${turboPreset.cfg_range[1]}`
      : String(turboPreset?.cfg_scale ?? 1.5);
    const needsAdjust = steps > recSteps + 4 || cfgScale > 2.5;
    push({
      code: 'turbo_lora',
      severity: needsAdjust ? 'warn' : 'info',
      title: `터보 LoRA 감지: 권장 스텝 ${recSteps} · CFG ${cfgRange}`,
      detail: `${turboLoras.map((l) => l.serverItem?.displayName || l.input.name).join(', ')} 조합에서는 스텝 ${recSteps} · CFG ${cfgRange} · ${turboPreset?.sampler || 'euler'} / ${turboPreset?.scheduler || 'simple'} 설정을 권장합니다.`,
    });

    if (regularLoras.length > 0 && cfgScale > 2.5) {
      push({
        code: 'turbo_regular_cfg',
        severity: 'warn',
        title: `일반 LoRA ${regularLoras.length}개 병용 시 CFG가 높습니다 (${cfgScale})`,
        detail: `터보 LoRA와 일반 LoRA를 함께 쓸 때는 CFG를 ${cfgRange} 범위로 낮춰 과포화를 방지해 주세요.`,
      });
    }
  }

  // 아키텍처 / 변형 불일치 주의
  for (const item of resolvedLoras) {
    const label = item.serverItem?.displayName || item.input.name;
    if (mainArch && item.onto?.architecture && mainArch !== item.onto.architecture) {
      push({
        code: `arch_mismatch:${label}`,
        severity: 'warn',
        title: `LoRA 아키텍처 불일치 주의: ${label}`,
        detail: `메인 모델(${mainArchLabel || mainArch})과 LoRA(${item.onto.architectureLabel || item.onto.architecture})의 계열이 다릅니다.`,
      });
    }
    if (mainVariant && item.variant && mainVariant !== item.variant) {
      push({
        code: `variant_mismatch:${label}`,
        severity: 'warn',
        title: `LoRA 변형(${item.variant.toUpperCase()}) 불일치 주의: ${label}`,
        detail: `메인 모델(${mainVariant.toUpperCase()})과 LoRA(${item.variant.toUpperCase()}) 변형이 다릅니다.`,
      });
    }
  }

  // DiT 필수 동반 자산 안내
  const encoders = selectedEncoders.filter((e): e is RonaServerModelItem => Boolean(e));
  if (mainModel.category === 'diffusion_models' && mainOnto?.requiredAssets?.length) {
    if (mainOnto.requiredAssets.includes('Vae') && !selectedVae) {
      push({
        code: 'missing_vae',
        severity: 'info',
        title: `${mainArchLabel || 'DiT'} 모델에는 별도 VAE 지정을 권장합니다`,
      });
    }
    if (mainOnto.requiredAssets.includes('TextEncoder') && encoders.length === 0) {
      push({
        code: 'missing_encoder',
        severity: 'info',
        title: `${mainArchLabel || 'DiT'} 모델에는 텍스트 인코더 지정을 권장합니다`,
      });
    }
  }

  // 8GB 이하 VRAM + 대용량 텍스트 인코더 / MOSS 계열
  const isLowVram = vramTotalMb > 0 && vramTotalMb <= LOW_VRAM_THRESHOLD_MB;
  const hasLargeEncoder =
    encoders.some((e) => Boolean(e.ontology?.isLargeTextEncoder) || e.sizeBytes >= LARGE_TEXT_ENCODER_BYTES) ||
    mainArch === 'moss' ||
    mainArch === 'wan22' ||
    mainModel.sizeBytes >= LARGE_TEXT_ENCODER_BYTES;

  let wantVaeTiling = false;
  if (isLowVram && hasLargeEncoder) {
    if (vaeTiling !== 'on') {
      wantVaeTiling = true;
      push({
        code: 'low_vram_vae_tiling',
        severity: 'warn',
        title: '8GB 이하 VRAM 환경에서는 VAE 타일링을 권장합니다',
        detail:
          '타일 크기 512 · 겹침 0.125 적용 시 메모리 부족 오류를 줄일 수 있으며, 필요 시 텍스트 인코더·VAE CPU 유지 옵션도 함께 사용해 보세요.',
      });
    } else if (keepClipOnCpu !== 'on' && keepVaeOnCpu !== 'on') {
      push({
        code: 'low_vram_cpu_tip',
        severity: 'info',
        title: '8GB VRAM 여유가 부족하면 인코더·VAE CPU 유지를 고려해 보세요',
      });
    }
  }

  // 적용할 수 있는 권장값 패치 계산(현재 값과 다를 때만 활성화)
  const applyParts: string[] = [];
  const patch: LanaRecommendedApplyPatch = { summaryText: '' };
  if (mergedPreset) {
    if (typeof mergedPreset.steps === 'number' && mergedPreset.steps !== steps) {
      patch.steps = mergedPreset.steps;
      applyParts.push(`스텝 ${mergedPreset.steps}`);
    }
    if (typeof mergedPreset.cfg_scale === 'number' && Math.abs(mergedPreset.cfg_scale - cfgScale) >= 0.2) {
      patch.cfgScale = mergedPreset.cfg_scale;
      applyParts.push(`CFG ${mergedPreset.cfg_scale}`);
    }
    if (mergedPreset.sampler && mergedPreset.sampler !== sampler) {
      patch.sampler = mergedPreset.sampler;
      applyParts.push(mergedPreset.sampler);
    }
    if (mergedPreset.scheduler && mergedPreset.scheduler !== scheduler) {
      patch.scheduler = mergedPreset.scheduler;
      applyParts.push(mergedPreset.scheduler);
    }
    if (typeof mergedPreset.flow_shift === 'number') {
      patch.flowShift = mergedPreset.flow_shift;
    }
    if (typeof mergedPreset.distilled_guidance === 'number') {
      patch.distilledGuidance = mergedPreset.distilled_guidance;
    }
  }
  if (wantVaeTiling) {
    patch.vaeTiling = 'on';
    patch.vaeTileSize = 512;
    patch.vaeTileOverlap = 0.125;
    applyParts.push('VAE 타일링');
  }

  const hasApply =
    patch.steps !== undefined ||
    patch.cfgScale !== undefined ||
    patch.sampler !== undefined ||
    patch.scheduler !== undefined ||
    patch.vaeTiling !== undefined;
  patch.summaryText = applyParts.join(' · ');

  return {
    architectureLabel: mainArchLabel,
    hasTurboLora: turboLoras.length > 0,
    advisories,
    recommendedApply: hasApply ? patch : null,
  };
}
