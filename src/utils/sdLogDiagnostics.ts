export type LanaRunStatus = 'idle' | 'running' | 'done' | 'error' | 'cancelled';

export const LANA_SEED_MIN = 1;
export const LANA_SEED_MAX = 2147483647;

function nextRandomUnit(rng?: () => number): number {
  if (typeof rng === 'function') {
    const v = rng();
    if (Number.isFinite(v)) return Math.min(0.9999999999, Math.max(0, v));
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return Math.random();
}

/**
 * Generate explicit positive seeds (1..2147483647) for batch generation.
 * When baseSeed < 0, every image in the batch gets a distinct random positive seed
 * guaranteed not to repeat `previousSeed` or any prior image in the batch.
 */
export function generateBatchSeeds(
  baseSeed: number,
  count: number,
  previousSeed?: number | null,
  rng?: () => number
): number[] {
  const safeCount = Math.max(1, Math.min(20, Math.round(Number(count) || 1)));
  const seeds: number[] = [];
  const used = new Set<number>();
  if (
    typeof previousSeed === 'number' &&
    Number.isFinite(previousSeed) &&
    previousSeed >= LANA_SEED_MIN
  ) {
    used.add(Math.floor(previousSeed));
  }

  if (Number.isFinite(baseSeed) && baseSeed >= 0) {
    const start = Math.floor(baseSeed);
    for (let i = 0; i < safeCount; i++) {
      let candidate = Math.min(LANA_SEED_MAX, start + i);
      while (used.has(candidate)) {
        candidate = candidate >= LANA_SEED_MAX ? LANA_SEED_MIN : candidate + 1;
      }
      used.add(candidate);
      seeds.push(candidate);
    }
    return seeds;
  }

  const span = LANA_SEED_MAX - LANA_SEED_MIN + 1;
  for (let i = 0; i < safeCount; i++) {
    let candidate = LANA_SEED_MIN + Math.floor(nextRandomUnit(rng) * span);
    let guard = 0;
    while (used.has(candidate) && guard < 16) {
      candidate = LANA_SEED_MIN + Math.floor(nextRandomUnit(rng) * span);
      guard += 1;
    }
    while (used.has(candidate)) {
      candidate = candidate >= LANA_SEED_MAX ? LANA_SEED_MIN : candidate + 1;
    }
    used.add(candidate);
    seeds.push(candidate);
  }
  return seeds;
}

export function computeHiresFixTargetSize(
  baseWidth: number,
  baseHeight: number,
  scale: 1.5 | 2
): { width: number; height: number } {
  const factor = scale === 2 ? 2 : 1.5;
  const safeW = Number.isFinite(baseWidth) && baseWidth > 0 ? baseWidth : 832;
  const safeH = Number.isFinite(baseHeight) && baseHeight > 0 ? baseHeight : 1216;
  const snap64 = (v: number) => Math.min(4096, Math.max(64, Math.round(v / 64) * 64));
  return {
    width: snap64(safeW * factor),
    height: snap64(safeH * factor),
  };
}

export function normalizeHiresFixStepsInput(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(100, Math.max(1, Math.round(n)));
}

export type HiresUpscaleMode = 'latent' | 'esrgan';
export const DEFAULT_HIRES_LATENT_UPSCALER = 'Latent (bicubic antialiased)';

export function resolveHiresUpscaleModeFromSnapshot(snap?: {
  hiresUpscaleMode?: unknown;
  hiresFixUpscaler?: unknown;
} | null): HiresUpscaleMode {
  const rawMode =
    typeof snap?.hiresUpscaleMode === 'string' ? snap.hiresUpscaleMode.trim().toLowerCase() : '';
  if (rawMode === 'esrgan' || rawMode === 'model') return 'esrgan';
  if (rawMode === 'latent') return 'latent';
  const rawUp =
    typeof snap?.hiresFixUpscaler === 'string' ? snap.hiresFixUpscaler.trim().toLowerCase() : '';
  if (rawUp === 'esrgan' || rawUp === 'model') return 'esrgan';
  return 'latent';
}

export function toHiresFixUpscalerValue(mode: HiresUpscaleMode): string {
  return mode === 'esrgan' ? 'esrgan' : DEFAULT_HIRES_LATENT_UPSCALER;
}

export function normalizeBackendDisplayLabel(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  return clean
    .replace(/Hexagon\s*NPU\s*\([^)]*\)/gi, 'Hexagon NPU')
    .replace(/Hexagon\s*HTP(?:\s*\([^)]*\))?/gi, 'Hexagon NPU')
    .trim();
}

/**
 * Deduplicates diagnostic log header tokens so `CUDA CUDA` renders as `CUDA`.
 */
export function formatSdDiagBackendHeader(backendKind?: string | null, backend?: string | null): string {
  const kind = String(backendKind || '').trim();
  const back = String(backend || '').trim();
  if (!kind) return back;
  if (!back) return kind;
  if (kind.toLowerCase() === back.toLowerCase()) return kind;
  return `${kind} ${back}`;
}

/**
 * Returns the banner secondary error string only when it adds new information beyond `title`.
 */
export function resolveServerDisconnectedSubError(
  title: string,
  error?: string | null
): string | null {
  const cleanErr = String(error || '').replace(/\s+/g, ' ').trim();
  if (!cleanErr) return null;
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim();
  if (!cleanTitle) return cleanErr;
  if (cleanErr === cleanTitle || cleanTitle.includes(cleanErr)) return null;
  return cleanErr;
}

export function summarizeBackendBadge(raw?: string): string {
  const clean = normalizeBackendDisplayLabel(raw);
  if (!clean) return '';
  const head = clean.split('·')[0]?.trim() || clean;
  if (/^hexagon|htp/i.test(head)) {
    return 'Hexagon NPU';
  }
  if (/^opencl/i.test(head)) {
    const adrenoMatch = head.match(/Adreno(?:\(TM\))?\s*([0-9A-Za-z]+)/i);
    if (adrenoMatch?.[1]) return `OpenCL · Adreno ${adrenoMatch[1]}`;
    if (/adreno/i.test(head)) return 'OpenCL · Adreno';
    return 'OpenCL GPU';
  }
  if (/^vulkan/i.test(head)) return 'Vulkan GPU';
  if (/^cpu$/i.test(head)) return 'CPU';
  return head.length > 26 ? `${head.slice(0, 24)}…` : head;
}

export function resolveHiresFixSteps(configuredSteps: unknown, baseSteps: number): number {
  const normalized = normalizeHiresFixStepsInput(configuredSteps);
  if (normalized > 0) {
    return normalized;
  }
  const safeBase = Number.isFinite(baseSteps) && baseSteps > 0 ? Math.round(baseSteps) : 20;
  if (safeBase <= 8) {
    return Math.max(2, Math.ceil(safeBase * 0.5));
  }
  return Math.max(4, Math.round(safeBase * 0.5));
}

export function resolvePreviewAspectRatio(
  naturalSize?: { width: number; height: number } | null,
  resultSize?: { width?: number; height?: number } | null,
  fallbackSize?: { width: number; height: number } | null
): { ratioW: number; ratioH: number } {
  const pick = (w?: number, h?: number) =>
    typeof w === 'number' && typeof h === 'number' && Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0
      ? { w, h }
      : null;

  const chosen =
    pick(naturalSize?.width, naturalSize?.height) ||
    pick(resultSize?.width, resultSize?.height) ||
    pick(fallbackSize?.width, fallbackSize?.height) ||
    { w: 3, h: 4 };

  const minRatio = 9 / 16;
  const maxRatio = 21 / 9;
  const rawRatio = chosen.w / chosen.h;
  if (rawRatio < minRatio) {
    return { ratioW: 9, ratioH: 16 };
  }
  if (rawRatio > maxRatio) {
    return { ratioW: 21, ratioH: 9 };
  }
  return { ratioW: Math.round(chosen.w), ratioH: Math.round(chosen.h) };
}

export interface SdLogProgressLike {
  phase?: string;
  step?: number;
  totalSteps?: number;
  percent?: number;
  previewDataUrl?: string;
  stage?: string;
  stageElapsedMs?: number;
  elapsedMs?: number;
  stageTeMs?: number;
  stageDitMs?: number;
  stageHiresMs?: number;
  hiresMs?: number;
  stageVaeMs?: number;
  stageUpscaleMs?: number;
  upscaleMs?: number;
  lastLogAgeMs?: number;
  httpStatus?: number;
  alive?: boolean;
  exitCode?: number;
}

export interface SdLogSnapLike {
  alive?: boolean;
  exitCode?: number;
  stage?: string;
  stageElapsedMs?: number;
  stageTeMs?: number;
  stageDitMs?: number;
  stageHiresMs?: number;
  hiresMs?: number;
  stageVaeMs?: number;
  stageUpscaleMs?: number;
  upscaleMs?: number;
  lastLogAgeMs?: number;
  lastPollHttpStatus?: number;
  fullLogs?: string;
  recentLogs?: string;
  logTail?: string;
}

const SD_RUN_START_LINE_RE = /generate_image|generating\s+image\s*:/i;
const TENSOR_LOADING_SPEED_RE = /(?:\d\s*|[(\s-])(?:K|M|G|T)?B\s*\/\s*s(?![A-Za-z])/i;
const TENSOR_LOADING_HINT_RE = /loading\s+tensors|model\s+tensors|loading\s+model\s+from/i;
const STEP_RATIO_RE = /(\d+)\s*\/\s*(\d+)/;
const VAE_TAKING_SEC_RE = /decode_first_stage\s+completed,\s*taking\s*([\d.]+)\s*s/i;
const VAE_KV_MS_RE = /\bVAE\s*=\s*([\d.]+)\s*ms\b/i;

/**
 * Slice cumulative sd-server ring buffer logs strictly after the LAST
 * `generate_image` or `generating image:` line so previous run step counts
 * (e.g. 51/54, 54/54) can never contaminate the current generation.
 */
export function sliceSdServerCurrentRunLogs(rawLogs?: string | null): string {
  if (!rawLogs || typeof rawLogs !== 'string') return '';
  const lines = rawLogs.split(/\r?\n/);
  let lastStartIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (SD_RUN_START_LINE_RE.test(lines[i])) {
      lastStartIdx = i;
    }
  }
  if (lastStartIdx < 0) {
    return rawLogs;
  }
  return lines.slice(lastStartIdx).join('\n');
}

/**
 * Returns true if the text is a tensor/weight loading progress bar
 * (e.g. `426/426 - 2.63GB/s`, `120/426 - 850 MB/s`) that must NEVER be
 * parsed as DiT or Hires.fix sampling steps.
 */
export function isTensorLoadingProgressLine(text?: string | null): boolean {
  if (!text || typeof text !== 'string') return false;
  return TENSOR_LOADING_SPEED_RE.test(text) || TENSOR_LOADING_HINT_RE.test(text);
}

export interface ParsedSdLogProgress {
  step: number;
  total: number;
  stage: 'dit' | 'hires' | null;
  vaeMs: number;
}

/**
 * Parse sampling step progress and completed VAE timing from sd-server logs.
 * Strictly slices after the last `generate_image` / `generating image:` line,
 * excludes MB/s & GB/s tensor-loading bars, and clamps current <= total.
 */
export function parseSdLogProgressFromRingBuffer(
  rawLogs?: string | null,
  options?: { expectedTotal?: number }
): ParsedSdLogProgress {
  const scoped = sliceSdServerCurrentRunLogs(rawLogs);
  if (!scoped) {
    return { step: 0, total: 0, stage: null, vaeMs: 0 };
  }
  const lines = scoped.split(/\r?\n/);
  let inHires = false;
  let lastStep = 0;
  let lastTotal = 0;
  let lastStage: 'dit' | 'hires' | null = null;
  let vaeMs = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const vaeSecMatch = line.match(VAE_TAKING_SEC_RE);
    if (vaeSecMatch) {
      const sec = Number(vaeSecMatch[1]);
      if (Number.isFinite(sec) && sec > 0) {
        vaeMs = Math.max(vaeMs, Math.round(sec * 1000));
      }
    }
    const vaeKvMatch = line.match(VAE_KV_MS_RE);
    if (vaeKvMatch) {
      const ms = Number(vaeKvMatch[1]);
      if (Number.isFinite(ms) && ms > 0) {
        vaeMs = Math.max(vaeMs, Math.round(ms));
      }
    }

    if (isTensorLoadingProgressLine(line)) {
      continue;
    }

    if (
      /hires[._\s-]?fix|2nd\s+pass|second\s+pass|hires\s+pass|hires\s+sampling/i.test(line)
    ) {
      inHires = true;
      lastStep = 0;
      lastTotal = 0;
      lastStage = 'hires';
      continue;
    }

    if (/\b(?:vae|tile|tiling)\b/i.test(line)) {
      continue;
    }

    const m = line.match(STEP_RATIO_RE);
    if (!m) continue;
    const rawCur = Number(m[1]);
    const rawTot = Number(m[2]);
    if (!Number.isFinite(rawCur) || !Number.isFinite(rawTot) || rawTot <= 0 || rawTot > 250) {
      continue;
    }
    if (
      typeof options?.expectedTotal === 'number' &&
      options.expectedTotal > 0 &&
      !inHires &&
      rawTot > Math.max(60, options.expectedTotal * 4) &&
      !/s\/it|it\/s|step|sampling|denois/i.test(line)
    ) {
      continue;
    }
    const clampedCur = Math.min(Math.max(0, Math.round(rawCur)), Math.round(rawTot));
    lastStep = clampedCur;
    lastTotal = Math.round(rawTot);
    lastStage = inHires ? 'hires' : 'dit';
  }

  return {
    step: lastStep,
    total: lastTotal,
    stage: lastStage,
    vaeMs,
  };
}

export interface EnhancementToggleState {
  hiresFixEnabled: boolean;
  autoUpscale: boolean;
}

export function normalizeMutuallyExclusiveEnhancement(
  hiresFixEnabled: boolean,
  autoUpscale: boolean
): EnhancementToggleState {
  if (hiresFixEnabled && autoUpscale) {
    return { hiresFixEnabled: true, autoUpscale: false };
  }
  return { hiresFixEnabled: Boolean(hiresFixEnabled), autoUpscale: Boolean(autoUpscale) };
}

export function resolveExclusiveEnhancementToggle(
  target: 'hires' | 'upscale',
  nextEnabled: boolean,
  current: EnhancementToggleState
): EnhancementToggleState & { turnedOffOther: boolean; notice: string | null } {
  if (target === 'hires') {
    const turnedOffOther = Boolean(nextEnabled && current.autoUpscale);
    return {
      hiresFixEnabled: nextEnabled,
      autoUpscale: nextEnabled ? false : current.autoUpscale,
      turnedOffOther,
      notice: turnedOffOther
        ? 'Hires.fix를 켜서 Auto Upscale을 자동으로 껐습니다.'
        : null,
    };
  }
  const turnedOffOther = Boolean(nextEnabled && current.hiresFixEnabled);
  return {
    hiresFixEnabled: nextEnabled ? false : current.hiresFixEnabled,
    autoUpscale: nextEnabled,
    turnedOffOther,
    notice: turnedOffOther
      ? 'Auto Upscale을 켜서 Hires.fix를 자동으로 껐습니다.'
      : null,
  };
}

export interface LanaProgressPresentation {
  phaseLabel: string;
  stageBadge: string;
  percent: number;
  stageKey: 'prep' | 'te' | 'dit' | 'hires' | 'vae' | 'upscale' | 'done';
  step: number;
  totalSteps: number;
}

function sanitizeClampedPhaseRatio(
  rawPhase: string,
  clampedStep: number,
  totalSteps: number
): string {
  if (!rawPhase || totalSteps <= 0) return rawPhase;
  return rawPhase.replace(STEP_RATIO_RE, (_full, rawA: string, rawB: string) => {
    const a = Number(rawA);
    const b = Number(rawB);
    if (Number.isFinite(a) && Number.isFinite(b) && b > 0 && a > b) {
      return `${Math.min(clampedStep, b)}/${b}`;
    }
    return `${rawA}/${rawB}`;
  });
}

function computeBoundedStepPercent(
  clampedStep: number,
  total: number,
  rangeStart: number,
  rangeEnd: number,
  rawPct?: number
): number {
  const span = rangeEnd - rangeStart;
  const safeTotal = Math.max(1, total);
  const stepFloor = rangeStart + Math.round((clampedStep / safeTotal) * span);
  const nextStepCeil =
    clampedStep >= safeTotal
      ? rangeEnd
      : Math.max(
          stepFloor,
          rangeStart + Math.round(((clampedStep + 0.85) / safeTotal) * span)
        );
  if (
    typeof rawPct === 'number' &&
    Number.isFinite(rawPct) &&
    rawPct >= stepFloor &&
    rawPct <= nextStepCeil
  ) {
    return Math.min(rangeEnd, Math.max(rangeStart, Math.round(rawPct)));
  }
  return Math.min(rangeEnd, Math.max(rangeStart, stepFloor));
}

/**
 * Resolve progress bar label, stage badge, and monotonic percentage.
 * - Excludes MB/s & GB/s tensor-loading bars from step parsing.
 * - Clamps current <= total always (prevents DiT 426/4 and 85% jumps).
 * - When Hires.fix is enabled, separates stages into:
 *   TE (0~10%) -> DiT (10~45%) -> Hires.fix (45~90%) -> VAE (90~100%).
 * - Respects highWaterPercent (caller resets to 0 on each new generation start).
 */
export function resolveLanaProgressPresentation(
  progress: SdLogProgressLike | null,
  startedAt: number | null,
  options?: {
    hiresFixEnabled?: boolean;
    highWaterPercent?: number;
    rawLogs?: string | null;
    expectedSteps?: number;
  }
): LanaProgressPresentation {
  const highWaterFloor =
    typeof options?.highWaterPercent === 'number' && Number.isFinite(options.highWaterPercent)
      ? Math.min(99, Math.max(0, Math.round(options.highWaterPercent)))
      : 0;
  const applyHighWater = (pct: number, allowHundred = false): number => {
    const cap = allowHundred ? 100 : 99;
    const bounded = Math.min(cap, Math.max(0, Math.round(pct)));
    if (allowHundred && bounded >= 100) return 100;
    return Math.min(cap, Math.max(highWaterFloor, bounded));
  };

  if (!progress) {
    return {
      phaseLabel: 'SD 엔진 준비 중...',
      stageBadge: '엔진 준비',
      percent: highWaterFloor,
      stageKey: 'prep',
      step: 0,
      totalSteps: 0,
    };
  }

  const rawPhase = (progress.phase || '').trim();
  const stageName = (progress.stage || '').trim().toLowerCase();
  const isTensorSpeedPhase = isTensorLoadingProgressLine(rawPhase);
  const elapsedSec =
    typeof progress.elapsedMs === 'number' && progress.elapsedMs > 0
      ? progress.elapsedMs / 1000
      : startedAt !== null
        ? Math.max(0, (Date.now() - startedAt) / 1000)
        : 0;
  const rawPct =
    typeof progress.percent === 'number' && Number.isFinite(progress.percent)
      ? progress.percent
      : undefined;

  const logParsed = options?.rawLogs
    ? parseSdLogProgressFromRingBuffer(options.rawLogs, {
        expectedTotal: options.expectedSteps,
      })
    : { step: 0, total: 0, stage: null, vaeMs: 0 };

  const isHiresStage =
    !isTensorSpeedPhase &&
    (stageName === 'hires_fix' ||
      stageName === 'hires' ||
      /Hires\.fix/i.test(rawPhase) ||
      logParsed.stage === 'hires');
  const hiresMode = Boolean(options?.hiresFixEnabled || isHiresStage);

  const isDoneStage = stageName === 'done' || (!isTensorSpeedPhase && rawPct === 100 && !isHiresStage);
  const isUpscaleStage =
    !isTensorSpeedPhase &&
    !isHiresStage &&
    (stageName === 'upscale' ||
      stageName === 'upscaling' ||
      /업스케일|upscal/i.test(rawPhase));
  const isVaeStage =
    !isTensorSpeedPhase &&
    !isHiresStage &&
    !isUpscaleStage &&
    (stageName === 'vae_decode' ||
      stageName === 'tiling' ||
      stageName === 'encoding' ||
      /vae|타일|png|이미지 복원/i.test(rawPhase));
  const isTeStage =
    !isTensorSpeedPhase &&
    !isHiresStage &&
    !isVaeStage &&
    !isUpscaleStage &&
    (stageName === 'conditioning' ||
      /TE 인코딩|텍스트 인코더|프롬프트 인코딩|참조 이미지 조건|conditioning/i.test(rawPhase));
  const isPrepStage =
    isTensorSpeedPhase ||
    stageName === 'loading' ||
    stageName === 'preparing' ||
    stageName === 'queued' ||
    stageName === 'waiting' ||
    /LLM\s*종료|이미지\s*모델\s*로드|SD 엔진 준비|모델 가중치/i.test(rawPhase);

  const canParseStepsFromPhase =
    !isTensorSpeedPhase && !isTeStage && !isVaeStage && !isUpscaleStage && !isPrepStage;
  const rawStepMatch = canParseStepsFromPhase ? rawPhase.match(STEP_RATIO_RE) : null;
  const parsedStepFromPhase = rawStepMatch ? Number(rawStepMatch[1]) : 0;
  const parsedTotalFromPhase = rawStepMatch ? Number(rawStepMatch[2]) : 0;

  const effectiveTotalSteps =
    typeof progress.totalSteps === 'number' && progress.totalSteps > 0
      ? Math.round(progress.totalSteps)
      : parsedTotalFromPhase > 0 && parsedTotalFromPhase <= 250
        ? Math.round(parsedTotalFromPhase)
        : logParsed.total > 0
          ? logParsed.total
          : 0;

  const rawCandidateStep = isTensorSpeedPhase
    ? 0
    : typeof progress.step === 'number' && progress.step > 0
      ? Math.round(progress.step)
      : parsedStepFromPhase > 0
        ? Math.round(parsedStepFromPhase)
        : logParsed.step > 0
          ? logParsed.step
          : typeof progress.step === 'number'
            ? Math.max(0, Math.round(progress.step))
            : 0;

  const effectiveStep =
    effectiveTotalSteps > 0
      ? Math.min(Math.max(0, rawCandidateStep), effectiveTotalSteps)
      : Math.max(0, rawCandidateStep);
  const hasSteps = effectiveTotalSteps > 0;

  if (isDoneStage) {
    return {
      phaseLabel: rawPhase || '이미지 생성 완료',
      stageBadge: '완료',
      percent: 100,
      stageKey: 'done',
      step: effectiveStep,
      totalSteps: effectiveTotalSteps,
    };
  }

  if (isTensorSpeedPhase) {
    const loadPct = hiresMode
      ? Math.min(4, Math.max(0, rawPct !== undefined ? Math.round(rawPct * 0.04) : 2))
      : Math.min(8, Math.max(0, rawPct !== undefined ? Math.min(8, rawPct) : 4));
    return {
      phaseLabel: '모델 가중치 로드 중...',
      stageBadge: '모델 로드',
      percent: applyHighWater(loadPct),
      stageKey: 'prep',
      step: 0,
      totalSteps: effectiveTotalSteps,
    };
  }

  if (/메모리\s*정리/.test(rawPhase)) {
    return {
      phaseLabel: rawPhase,
      stageBadge: '메모리 정리',
      percent: applyHighWater(rawPct ?? 97),
      stageKey: 'vae',
      step: effectiveStep,
      totalSteps: effectiveTotalSteps,
    };
  }

  // Hires.fix stage (45~90%)
  if (isHiresStage) {
    const cleanPhase = sanitizeClampedPhaseRatio(rawPhase, effectiveStep, effectiveTotalSteps);
    const hasExplicitHiresPhase = /Hires\.fix/i.test(cleanPhase);
    if (/Hires\.fix\s*확대/i.test(cleanPhase) && effectiveStep === 0) {
      return {
        phaseLabel: cleanPhase,
        stageBadge: 'Hires.fix 확대',
        percent: applyHighWater(
          rawPct !== undefined && rawPct >= 45 && rawPct <= 52 ? rawPct : 46
        ),
        stageKey: 'hires',
        step: 0,
        totalSteps: effectiveTotalSteps,
      };
    }
    const hiresPct = hasSteps
      ? computeBoundedStepPercent(effectiveStep, effectiveTotalSteps, 45, 90, rawPct)
      : rawPct !== undefined && rawPct > 45 && rawPct <= 90
        ? rawPct
        : Math.min(89, Math.max(45, 45 + Math.round(44 * (1 - Math.exp(-elapsedSec / 25)))));
    return {
      phaseLabel: hasExplicitHiresPhase
        ? cleanPhase
        : hasSteps
          ? `Hires.fix (${effectiveStep}/${effectiveTotalSteps})`
          : 'Hires.fix 적용 중...',
      stageBadge: hasSteps ? `Hires.fix ${effectiveStep}/${effectiveTotalSteps}` : 'Hires.fix',
      percent: applyHighWater(hiresPct),
      stageKey: 'hires',
      step: effectiveStep,
      totalSteps: effectiveTotalSteps,
    };
  }

  // VAE / Upscale stage (Hires mode: 90~100%, Single mode: 86~99%)
  if (isVaeStage || isUpscaleStage) {
    const vaeMin = hiresMode ? 90 : 86;
    const tileMatch = rawPhase.match(STEP_RATIO_RE);
    const tileCur = tileMatch ? Number(tileMatch[1]) : 0;
    const tileTot = tileMatch ? Number(tileMatch[2]) : 0;
    const clampedTileCur = tileTot > 0 ? Math.min(tileCur, tileTot) : 0;
    const tileRatio = tileTot > 0 ? Math.min(1, clampedTileCur / tileTot) : null;
    const vaeSpan = 99 - vaeMin;
    const computedVaePct =
      rawPct !== undefined && rawPct >= vaeMin && rawPct <= 100
        ? rawPct
        : tileRatio !== null
          ? vaeMin + Math.round(tileRatio * vaeSpan)
          : vaeMin + Math.min(vaeSpan, Math.round(vaeSpan * (1 - Math.exp(-elapsedSec / 16))));
    const allowDone = rawPct === 100;
    return {
      phaseLabel:
        rawPhase || (isUpscaleStage ? 'Auto Upscale 적용 중...' : 'VAE 디코딩 중 · 이미지 복원...'),
      stageBadge: isUpscaleStage
        ? 'Upscale'
        : tileTot > 0
          ? `VAE ${clampedTileCur}/${tileTot}`
          : 'VAE 디코딩',
      percent: applyHighWater(Math.max(vaeMin, computedVaePct), allowDone),
      stageKey: isUpscaleStage ? 'upscale' : 'vae',
      step: effectiveStep,
      totalSteps: effectiveTotalSteps,
    };
  }

  // TE stage (Hires mode: 0~10%, Single mode: 10~24%)
  if (isTeStage) {
    if (hiresMode) {
      const tePct =
        rawPct !== undefined && rawPct >= 0 && rawPct <= 10
          ? rawPct
          : Math.min(10, Math.max(2, 2 + Math.round(8 * (1 - Math.exp(-elapsedSec / 25)))));
      return {
        phaseLabel: rawPhase || 'TE 인코딩 중 · 텍스트 인코더 연산...',
        stageBadge: 'TE 인코딩',
        percent: applyHighWater(tePct),
        stageKey: 'te',
        step: 0,
        totalSteps: effectiveTotalSteps,
      };
    }
    const tePct =
      rawPct !== undefined && rawPct >= 10 && rawPct <= 24
        ? rawPct
        : 10 + Math.min(14, Math.round(14 * (1 - Math.exp(-elapsedSec / 35))));
    return {
      phaseLabel: rawPhase || 'TE 인코딩 중 · 텍스트 인코더 연산...',
      stageBadge: 'TE 인코딩',
      percent: applyHighWater(tePct),
      stageKey: 'te',
      step: 0,
      totalSteps: effectiveTotalSteps,
    };
  }

  // DiT sampling stage (Hires mode: 10~45%, Single mode: 25~85%)
  const isDitStage =
    !isPrepStage &&
    (stageName === 'sampling' ||
      stageName === 'generating' ||
      /샘플링|sampling/i.test(rawPhase) ||
      (hasSteps && effectiveStep > 0) ||
      Boolean(progress.previewDataUrl));

  if (isDitStage) {
    const cleanPhase = sanitizeClampedPhaseRatio(rawPhase, effectiveStep, effectiveTotalSteps);
    const ditMin = hiresMode ? 10 : 25;
    const ditMax = hiresMode ? 45 : 85;
    const pct = hasSteps
      ? computeBoundedStepPercent(effectiveStep, effectiveTotalSteps, ditMin, ditMax, rawPct)
      : Math.min(
          ditMax,
          Math.max(ditMin, rawPct !== undefined && rawPct >= ditMin && rawPct <= ditMax ? rawPct : ditMin)
        );
    return {
      phaseLabel:
        cleanPhase ||
        (hasSteps
          ? `DiT 샘플링 중 (${effectiveStep}/${effectiveTotalSteps})`
          : 'DiT 샘플링 중...'),
      stageBadge: hasSteps ? `DiT ${effectiveStep}/${effectiveTotalSteps}` : 'DiT 샘플링',
      percent: applyHighWater(pct),
      stageKey: 'dit',
      step: effectiveStep,
      totalSteps: effectiveTotalSteps,
    };
  }

  if (/LLM\s*종료/.test(rawPhase)) {
    return {
      phaseLabel: rawPhase,
      stageBadge: 'LLM 종료',
      percent: applyHighWater(hiresMode ? Math.min(4, rawPct ?? 3) : (rawPct ?? 6)),
      stageKey: 'prep',
      step: 0,
      totalSteps: effectiveTotalSteps,
    };
  }
  if (/이미지\s*모델\s*로드/.test(rawPhase)) {
    return {
      phaseLabel: rawPhase,
      stageBadge: '모델 로드',
      percent: applyHighWater(
        rawPct === 0 ? 0 : hiresMode ? Math.min(5, rawPct ?? 4) : Math.min(9, rawPct ?? 6)
      ),
      stageKey: 'prep',
      step: 0,
      totalSteps: effectiveTotalSteps,
    };
  }

  const prepCap = hiresMode ? 5 : 9;
  const prepPct =
    rawPct === 0
      ? 0
      : rawPct !== undefined && rawPct > 0 && rawPct < 100
        ? Math.min(prepCap, rawPct)
        : elapsedSec < 1
          ? 0
          : Math.min(prepCap, Math.floor(elapsedSec / 3));
  return {
    phaseLabel: rawPhase || 'SD 엔진 준비 중...',
    stageBadge: '엔진 준비',
    percent: applyHighWater(prepPct),
    stageKey: 'prep',
    step: 0,
    totalSteps: effectiveTotalSteps,
  };
}

export interface SdLogFrozenTimings {
  stageTeMs: number;
  stageDitMs: number;
  stageHiresMs?: number;
  stageVaeMs: number;
  stageUpscaleMs?: number;
}

export interface SdStageTimingBadge {
  key: 'te' | 'dit' | 'hires' | 'vae' | 'upscale';
  label: 'TE' | 'DiT' | 'Hires' | 'VAE' | 'Upscale';
  ms: number;
  text: string;
}

export function buildStageTimingBadges(timings: {
  stageTeMs?: number;
  stageDitMs?: number;
  stageHiresMs?: number;
  stageVaeMs?: number;
  stageUpscaleMs?: number;
}): SdStageTimingBadge[] {
  const entries: Array<{
    key: SdStageTimingBadge['key'];
    label: SdStageTimingBadge['label'];
    ms: number;
  }> = [
    { key: 'te', label: 'TE', ms: Number(timings.stageTeMs) || 0 },
    { key: 'dit', label: 'DiT', ms: Number(timings.stageDitMs) || 0 },
    { key: 'hires', label: 'Hires', ms: Number(timings.stageHiresMs) || 0 },
    { key: 'vae', label: 'VAE', ms: Number(timings.stageVaeMs) || 0 },
    { key: 'upscale', label: 'Upscale', ms: Number(timings.stageUpscaleMs) || 0 },
  ];
  return entries
    .filter((entry) => Number.isFinite(entry.ms) && entry.ms > 0)
    .map((entry) => ({
      ...entry,
      text: `${entry.label} ${(entry.ms / 1000).toFixed(1)}s`,
    }));
}

export function shouldPollSdLogsLive(
  open: boolean,
  mode: 'live' | 'last',
  generating: boolean,
  runStatus: LanaRunStatus
): boolean {
  return Boolean(open && mode === 'live' && generating && runStatus === 'running');
}

export function clampStageTimingsToTotal(
  teMs: number,
  ditMs: number,
  vaeMs: number,
  totalElapsedMs?: number | null,
  hiresMs = 0,
  upscaleMs = 0
): {
  stageTeMs: number;
  stageDitMs: number;
  stageHiresMs: number;
  stageVaeMs: number;
  stageUpscaleMs: number;
} {
  const safeTe = Number.isFinite(teMs) && teMs > 0 ? teMs : 0;
  const safeDit = Number.isFinite(ditMs) && ditMs > 0 ? ditMs : 0;
  const safeHires = Number.isFinite(hiresMs) && hiresMs > 0 ? hiresMs : 0;
  const safeVae = Number.isFinite(vaeMs) && vaeMs > 0 ? vaeMs : 0;
  const safeUpscale = Number.isFinite(upscaleMs) && upscaleMs > 0 ? upscaleMs : 0;

  if (
    typeof totalElapsedMs !== 'number' ||
    !Number.isFinite(totalElapsedMs) ||
    totalElapsedMs <= 0
  ) {
    return {
      stageTeMs: safeTe,
      stageDitMs: safeDit,
      stageHiresMs: safeHires,
      stageVaeMs: safeVae,
      stageUpscaleMs: safeUpscale,
    };
  }

  const cap = Math.max(0, totalElapsedMs);
  const cappedTe = Math.min(safeTe, cap);
  const cappedVae = Math.min(safeVae, Math.max(0, cap - cappedTe));
  const cappedHires = Math.min(safeHires, Math.max(0, cap - cappedTe - cappedVae));
  const cappedUpscale = Math.min(
    safeUpscale,
    Math.max(0, cap - cappedTe - cappedVae - cappedHires)
  );
  const cappedDit = Math.min(
    safeDit,
    Math.max(0, cap - cappedTe - cappedVae - cappedHires - cappedUpscale)
  );
  return {
    stageTeMs: cappedTe,
    stageDitMs: cappedDit,
    stageHiresMs: cappedHires,
    stageVaeMs: cappedVae,
    stageUpscaleMs: cappedUpscale,
  };
}

function readStageMetricMs(primary?: number, alias?: number): number {
  if (typeof primary === 'number' && Number.isFinite(primary) && primary > 0) return primary;
  if (typeof alias === 'number' && Number.isFinite(alias) && alias > 0) return alias;
  return 0;
}

export function resolveSdLogDiagnosticsView(input: {
  runStatus: LanaRunStatus;
  generating: boolean;
  progress: SdLogProgressLike | null;
  snap: SdLogSnapLike | null;
  frozenTimings?: SdLogFrozenTimings | null;
  liveTickMs: number;
  completedElapsedMs?: number | null;
  hasCompletedResult?: boolean;
}): {
  isRunning: boolean;
  stateText: string;
  stageLabel: string;
  stageMs: number;
  effTeMs: number;
  effDitMs: number;
  effHiresMs: number;
  effVaeMs: number;
  effUpscaleMs: number;
  timingBadges: SdStageTimingBadge[];
  timingQuick: string;
  statusLine: string;
} {
  const prog = input.progress;
  const snap = input.snap;
  const frozen = input.frozenTimings;
  const nativeReportedError =
    Boolean(input.generating && input.runStatus === 'running') &&
    (snap?.stage === 'error' || prog?.stage === 'error');
  const isRunning = Boolean(input.generating && input.runStatus === 'running' && !nativeReportedError);

  let stateText: string;
  if (nativeReportedError || input.runStatus === 'error') {
    stateText = '실패';
  } else if (isRunning) {
    stateText = '실행 중';
  } else if (input.runStatus === 'done') {
    stateText = '완료';
  } else if (input.runStatus === 'cancelled') {
    stateText = '중단';
  } else if (input.hasCompletedResult || snap?.stage === 'done') {
    stateText = '완료';
  } else {
    stateText = '대기 중';
  }

  const stageName = nativeReportedError
    ? 'error'
    : isRunning
      ? prog?.stage || snap?.stage || ''
      : input.runStatus === 'done'
        ? 'done'
        : input.runStatus === 'cancelled'
          ? 'cancelled'
          : input.runStatus === 'error'
            ? 'error'
            : '';

  const stageLabel =
    stageName === 'conditioning'
      ? 'TE'
      : stageName === 'sampling' || stageName === 'generating'
        ? 'DiT'
        : stageName === 'hires_fix' || stageName === 'hires'
          ? 'Hires'
          : stageName === 'vae_decode' || stageName === 'tiling'
            ? 'VAE'
            : stageName === 'upscale' || stageName === 'upscaling'
              ? 'Upscale'
              : stageName === 'loading'
                ? '로딩'
                : stageName === 'encoding'
                  ? '인코딩'
                  : stageName === 'done' || stageName === 'ready'
                    ? '완료'
                    : stageName === 'cancelled'
                      ? '중단'
                      : stageName === 'error'
                        ? '실패'
                        : stageName === 'idle'
                          ? ''
                          : stageName;

  const progHiresMs = readStageMetricMs(prog?.stageHiresMs, prog?.hiresMs);
  const snapHiresMs = readStageMetricMs(snap?.stageHiresMs, snap?.hiresMs);
  const progUpscaleMs = readStageMetricMs(prog?.stageUpscaleMs, prog?.upscaleMs);
  const snapUpscaleMs = readStageMetricMs(snap?.stageUpscaleMs, snap?.upscaleMs);
  const snapRawLogs = snap?.fullLogs || snap?.recentLogs || snap?.logTail || '';
  const logDerivedVaeMs =
    input.runStatus === 'idle' ? 0 : parseSdLogProgressFromRingBuffer(snapRawLogs).vaeMs;

  const rawTeMs =
    input.runStatus === 'idle' && !isRunning
      ? 0
      : Math.max(frozen?.stageTeMs || 0, prog?.stageTeMs || 0, snap?.stageTeMs || 0);
  const rawDitMs =
    input.runStatus === 'idle' && !isRunning
      ? 0
      : Math.max(frozen?.stageDitMs || 0, prog?.stageDitMs || 0, snap?.stageDitMs || 0);
  const rawHiresMs =
    input.runStatus === 'idle' && !isRunning
      ? 0
      : Math.max(frozen?.stageHiresMs || 0, progHiresMs, snapHiresMs);
  // Preserve completed VAE duration even when Auto Upscale runs afterward and reports 0ms
  const rawVaeMs =
    input.runStatus === 'idle' && !isRunning
      ? 0
      : Math.max(
          frozen?.stageVaeMs || 0,
          prog?.stageVaeMs || 0,
          snap?.stageVaeMs || 0,
          logDerivedVaeMs
        );
  const rawUpscaleMs =
    input.runStatus === 'idle' && !isRunning
      ? 0
      : Math.max(frozen?.stageUpscaleMs || 0, progUpscaleMs, snapUpscaleMs);

  const clamped = isRunning
    ? {
        stageTeMs: rawTeMs,
        stageDitMs: rawDitMs,
        stageHiresMs: rawHiresMs,
        stageVaeMs: rawVaeMs,
        stageUpscaleMs: rawUpscaleMs,
      }
    : clampStageTimingsToTotal(
        rawTeMs,
        rawDitMs,
        rawVaeMs,
        input.completedElapsedMs,
        rawHiresMs,
        rawUpscaleMs
      );

  const effTeMs = clamped.stageTeMs;
  const effDitMs = clamped.stageDitMs;
  const effHiresMs = clamped.stageHiresMs;
  const effVaeMs = clamped.stageVaeMs;
  const effUpscaleMs = clamped.stageUpscaleMs;

  const stageMs = isRunning
    ? (typeof prog?.stageElapsedMs === 'number' && prog.stageElapsedMs > 0
        ? prog.stageElapsedMs
        : undefined) ??
      (typeof snap?.stageElapsedMs === 'number' && snap.stageElapsedMs > 0
        ? snap.stageElapsedMs
        : undefined) ??
      (stageName === 'sampling' && effDitMs > 0 ? effDitMs : undefined) ??
      (stageName === 'hires_fix' && effHiresMs > 0 ? effHiresMs : undefined) ??
      (stageName === 'upscale' && effUpscaleMs > 0 ? effUpscaleMs : undefined) ??
      (prog?.elapsedMs || input.liveTickMs || 0)
    : 0;

  const timingBadges = buildStageTimingBadges({
    stageTeMs: effTeMs,
    stageDitMs: effDitMs,
    stageHiresMs: effHiresMs,
    stageVaeMs: effVaeMs,
    stageUpscaleMs: effUpscaleMs,
  });

  const timingQuick =
    !isRunning && timingBadges.length > 0
      ? timingBadges.map((b) => b.text).join(' · ')
      : '';

  const statusLine = [
    stateText,
    timingQuick || (isRunning && stageLabel ? `${stageLabel} ${(stageMs / 1000).toFixed(1)}s` : ''),
  ]
    .filter(Boolean)
    .join(' · ');

  return {
    isRunning,
    stateText,
    stageLabel,
    stageMs,
    effTeMs,
    effDitMs,
    effHiresMs,
    effVaeMs,
    effUpscaleMs,
    timingBadges,
    timingQuick,
    statusLine,
  };
}

export interface LanaImageModelDefaultPreset {
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  clipSkip: number;
}

export function resolveImageModelDefaultPreset(targetName: string): LanaImageModelDefaultPreset {
  const low = String(targetName || '').toLowerCase();
  const norm = low.replace(/[_\-./\\]+/g, ' ');
  const hasKlein = /\bklein\b/.test(norm);
  const hasQwen = /\bqwen\b/.test(norm);
  const hasMoss = /\bmoss\b/.test(norm);
  const hasAnima = /\banima\b/.test(norm);
  const hasTurbo = /\bturbo\b/.test(norm);
  const hasMossFast =
    /\b(?:fast|4step|turbo)\b/.test(norm) || /\b4\s+step\b/.test(norm);

  if (hasKlein) {
    return {
      width: 1024,
      height: 1024,
      steps: 4,
      cfgScale: 1,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    };
  }
  if (hasQwen && hasTurbo) {
    return {
      width: 1024,
      height: 1024,
      steps: 8,
      cfgScale: 1,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    };
  }
  if (hasMoss && hasMossFast) {
    return {
      width: 1024,
      height: 1024,
      steps: 4,
      cfgScale: 1,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    };
  }
  if (hasMoss) {
    return {
      width: 1024,
      height: 1024,
      steps: 25,
      cfgScale: 3.5,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    };
  }
  if (hasAnima && hasTurbo) {
    return {
      width: 832,
      height: 1216,
      steps: 10,
      cfgScale: 1.5,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    };
  }
  if (/z[-_.]?image/i.test(low)) {
    return {
      width: 768,
      height: 1024,
      steps: 8,
      cfgScale: 1.0,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    };
  }
  if (/flux.*schnell/i.test(low)) {
    return {
      width: 1024,
      height: 1024,
      steps: 4,
      cfgScale: 1.0,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    };
  }
  if (/flux/i.test(low)) {
    return {
      width: 1024,
      height: 1024,
      steps: 20,
      cfgScale: 1.0,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    };
  }
  if (/sd1\.?5|v1-5/i.test(low)) {
    return {
      width: 512,
      height: 512,
      steps: 25,
      cfgScale: 7.0,
      sampler: 'euler_a',
      scheduler: 'karras',
      clipSkip: 2,
    };
  }
  return {
    width: 832,
    height: 1216,
    steps: 24,
    cfgScale: 6.0,
    sampler: 'euler_a',
    scheduler: 'karras',
    clipSkip: 2,
  };
}
