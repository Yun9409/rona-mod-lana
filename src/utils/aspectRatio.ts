export type AspectRatioPresetId =
  | '1:1'
  | '1:2'
  | '2:1'
  | '2:3'
  | '3:2'
  | '3:4'
  | '4:3'
  | '9:16'
  | '16:9'
  | 'free';

export interface AspectRatioPreset {
  id: AspectRatioPresetId;
  label: string;
  rw: number;
  rh: number;
}

export const ASPECT_RATIO_PRESETS: readonly AspectRatioPreset[] = [
  { id: '1:1', label: '1:1', rw: 1, rh: 1 },
  { id: '1:2', label: '1:2', rw: 1, rh: 2 },
  { id: '2:1', label: '2:1', rw: 2, rh: 1 },
  { id: '2:3', label: '2:3', rw: 2, rh: 3 },
  { id: '3:2', label: '3:2', rw: 3, rh: 2 },
  { id: '3:4', label: '3:4', rw: 3, rh: 4 },
  { id: '4:3', label: '4:3', rw: 4, rh: 3 },
  { id: '9:16', label: '9:16', rw: 9, rh: 16 },
  { id: '16:9', label: '16:9', rw: 16, rh: 9 },
  { id: 'free', label: '자유', rw: 0, rh: 0 },
] as const;

export const SD_DIM_STEP = 16;

export function clampSnapDimension(
  value: number,
  minDim: number,
  maxDim: number,
  step = SD_DIM_STEP
): number {
  const safe = Number.isFinite(value) ? value : minDim;
  const snapped = Math.round(safe / step) * step;
  return Math.min(maxDim, Math.max(minDim, snapped));
}

export function detectAspectRatioPreset(width: number, height: number): AspectRatioPresetId {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 'free';
  }
  const actual = width / height;
  let bestId: AspectRatioPresetId = 'free';
  let bestRelErr = 0.02;
  for (const p of ASPECT_RATIO_PRESETS) {
    if (p.id === 'free' || p.rw <= 0 || p.rh <= 0) continue;
    const target = p.rw / p.rh;
    const relErr = Math.abs(actual - target) / target;
    if (relErr <= bestRelErr) {
      bestRelErr = relErr;
      bestId = p.id;
    }
  }
  return bestId;
}

export function applyAspectRatioPreset(
  presetId: AspectRatioPresetId,
  curWidth: number,
  curHeight: number,
  minDim: number,
  maxDim: number,
  step = SD_DIM_STEP
): { width: number; height: number } {
  const preset = ASPECT_RATIO_PRESETS.find((p) => p.id === presetId);
  if (!preset || preset.id === 'free' || preset.rw <= 0 || preset.rh <= 0) {
    return { width: curWidth, height: curHeight };
  }
  const baseLong = Math.max(curWidth || minDim, curHeight || minDim);
  const longRatio = Math.max(preset.rw, preset.rh);
  const shortRatio = Math.min(preset.rw, preset.rh);
  const minLongRequired = Math.ceil((minDim * longRatio) / shortRatio);
  const effectiveLong = clampSnapDimension(
    Math.max(baseLong, minLongRequired),
    minDim,
    maxDim,
    step
  );

  if (preset.rw >= preset.rh) {
    const nextW = effectiveLong;
    const nextH = clampSnapDimension((nextW * preset.rh) / preset.rw, minDim, maxDim, step);
    return { width: nextW, height: nextH };
  }
  const nextH = effectiveLong;
  const nextW = clampSnapDimension((nextH * preset.rw) / preset.rh, minDim, maxDim, step);
  return { width: nextW, height: nextH };
}

export function computeLinkedDimensions(
  changedAxis: 'width' | 'height',
  nextValue: number,
  presetId: AspectRatioPresetId,
  curWidth: number,
  curHeight: number,
  minDim: number,
  maxDim: number,
  step = SD_DIM_STEP
): { width: number; height: number } {
  const preset = ASPECT_RATIO_PRESETS.find((p) => p.id === presetId);
  if (changedAxis === 'width') {
    const w = clampSnapDimension(nextValue, minDim, maxDim, step);
    if (!preset || preset.id === 'free' || preset.rw <= 0 || preset.rh <= 0) {
      return { width: w, height: curHeight };
    }
    const rawH = (w * preset.rh) / preset.rw;
    const h = clampSnapDimension(rawH, minDim, maxDim, step);
    if (rawH < minDim || rawH > maxDim) {
      const adjustedW = clampSnapDimension((h * preset.rw) / preset.rh, minDim, maxDim, step);
      return { width: adjustedW, height: h };
    }
    return { width: w, height: h };
  }

  const h = clampSnapDimension(nextValue, minDim, maxDim, step);
  if (!preset || preset.id === 'free' || preset.rw <= 0 || preset.rh <= 0) {
    return { width: curWidth, height: h };
  }
  const rawW = (h * preset.rw) / preset.rh;
  const w = clampSnapDimension(rawW, minDim, maxDim, step);
  if (rawW < minDim || rawW > maxDim) {
    const adjustedH = clampSnapDimension((w * preset.rh) / preset.rw, minDim, maxDim, step);
    return { width: w, height: adjustedH };
  }
  return { width: w, height: h };
}
