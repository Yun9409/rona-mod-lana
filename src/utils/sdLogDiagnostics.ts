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

export function resolveHiresFixSteps(configuredSteps: unknown, baseSteps: number): number {
  const normalized = normalizeHiresFixStepsInput(configuredSteps);
  if (normalized > 0) {
    return normalized;
  }
  const safeBase = Number.isFinite(baseSteps) && baseSteps > 0 ? Math.round(baseSteps) : 20;
  if (safeBase <= 8) {
    return Math.max(2, safeBase);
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

  const rawTeMs = isRunning
    ? prog?.stageTeMs || snap?.stageTeMs || 0
    : input.runStatus === 'idle'
      ? 0
      : frozen?.stageTeMs || prog?.stageTeMs || snap?.stageTeMs || 0;
  const rawDitMs = isRunning
    ? prog?.stageDitMs || snap?.stageDitMs || 0
    : input.runStatus === 'idle'
      ? 0
      : frozen?.stageDitMs || prog?.stageDitMs || snap?.stageDitMs || 0;
  const rawHiresMs = isRunning
    ? progHiresMs || snapHiresMs || 0
    : input.runStatus === 'idle'
      ? 0
      : frozen?.stageHiresMs || progHiresMs || snapHiresMs || 0;
  const rawVaeMs = isRunning
    ? prog?.stageVaeMs || snap?.stageVaeMs || 0
    : input.runStatus === 'idle'
      ? 0
      : frozen?.stageVaeMs || prog?.stageVaeMs || snap?.stageVaeMs || 0;
  const rawUpscaleMs = isRunning
    ? progUpscaleMs || snapUpscaleMs || 0
    : input.runStatus === 'idle'
      ? 0
      : frozen?.stageUpscaleMs || progUpscaleMs || snapUpscaleMs || 0;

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

  const ageMs = isRunning ? (snap?.lastLogAgeMs ?? prog?.lastLogAgeMs) : undefined;
  const http = snap?.lastPollHttpStatus ?? prog?.httpStatus;

  const statusLine = [
    stateText,
    timingQuick || (isRunning && stageLabel ? `${stageLabel} ${(stageMs / 1000).toFixed(1)}s` : ''),
    typeof ageMs === 'number' && ageMs >= 0 && isRunning
      ? `최근 로그 ${(ageMs / 1000).toFixed(1)}s 전`
      : '',
    http ? `HTTP ${http}` : '',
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
