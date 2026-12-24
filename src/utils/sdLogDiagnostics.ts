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
  stageVaeMs?: number;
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
  stageVaeMs?: number;
  lastLogAgeMs?: number;
  lastPollHttpStatus?: number;
}

export interface SdLogFrozenTimings {
  stageTeMs: number;
  stageDitMs: number;
  stageVaeMs: number;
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
  totalElapsedMs?: number | null
): { stageTeMs: number; stageDitMs: number; stageVaeMs: number } {
  const safeTe = Number.isFinite(teMs) && teMs > 0 ? teMs : 0;
  const safeDit = Number.isFinite(ditMs) && ditMs > 0 ? ditMs : 0;
  const safeVae = Number.isFinite(vaeMs) && vaeMs > 0 ? vaeMs : 0;

  if (
    typeof totalElapsedMs !== 'number' ||
    !Number.isFinite(totalElapsedMs) ||
    totalElapsedMs <= 0
  ) {
    return { stageTeMs: safeTe, stageDitMs: safeDit, stageVaeMs: safeVae };
  }

  const cap = Math.max(0, totalElapsedMs);
  const cappedTe = Math.min(safeTe, cap);
  const cappedVae = Math.min(safeVae, Math.max(0, cap - cappedTe));
  const cappedDit = Math.min(safeDit, Math.max(0, cap - cappedTe - cappedVae));
  return {
    stageTeMs: cappedTe,
    stageDitMs: cappedDit,
    stageVaeMs: cappedVae,
  };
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
  effVaeMs: number;
  timingQuick: string;
  statusLine: string;
} {
  const isRunning = Boolean(input.generating && input.runStatus === 'running');
  const prog = input.progress;
  const snap = input.snap;
  const frozen = input.frozenTimings;

  let stateText: string;
  if (isRunning) {
    stateText = '실행 중';
  } else if (input.runStatus === 'done') {
    stateText = '완료';
  } else if (input.runStatus === 'cancelled') {
    stateText = '중단';
  } else if (input.runStatus === 'error') {
    stateText = '실패';
  } else if (input.hasCompletedResult || snap?.stage === 'done') {
    stateText = '완료';
  } else {
    stateText = '대기 중';
  }

  const stageName = isRunning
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
        : stageName === 'vae_decode' || stageName === 'tiling'
          ? 'VAE'
          : stageName === 'upscale'
            ? '업스케일'
            : stageName === 'encoding'
              ? '인코딩'
              : stageName === 'done'
                ? '완료'
                : stageName === 'cancelled'
                  ? '중단'
                  : stageName === 'error'
                    ? '실패'
                    : stageName === 'idle'
                      ? ''
                      : stageName;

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
  const rawVaeMs = isRunning
    ? prog?.stageVaeMs || snap?.stageVaeMs || 0
    : input.runStatus === 'idle'
      ? 0
      : frozen?.stageVaeMs || prog?.stageVaeMs || snap?.stageVaeMs || 0;

  const clamped = isRunning
    ? { stageTeMs: rawTeMs, stageDitMs: rawDitMs, stageVaeMs: rawVaeMs }
    : clampStageTimingsToTotal(rawTeMs, rawDitMs, rawVaeMs, input.completedElapsedMs);

  const effTeMs = clamped.stageTeMs;
  const effDitMs = clamped.stageDitMs;
  const effVaeMs = clamped.stageVaeMs;

  const stageMs = isRunning
    ? (typeof prog?.stageElapsedMs === 'number' && prog.stageElapsedMs > 0
        ? prog.stageElapsedMs
        : undefined) ??
      (effDitMs > 0 ? effDitMs : undefined) ??
      (typeof snap?.stageElapsedMs === 'number' && snap.stageElapsedMs > 0
        ? snap.stageElapsedMs
        : undefined) ??
      (prog?.elapsedMs || input.liveTickMs || 0)
    : 0;

  const timingQuick =
    !isRunning && (effTeMs > 0 || effDitMs > 0 || effVaeMs > 0)
      ? `TE ${(effTeMs / 1000).toFixed(1)}s · DiT ${(effDitMs / 1000).toFixed(1)}s · VAE ${(effVaeMs / 1000).toFixed(1)}s`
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
    effVaeMs,
    timingQuick,
    statusLine,
  };
}
