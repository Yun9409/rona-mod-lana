export type LanaTaeDecodeMode = 'preview_only' | 'fast_decode';

export interface ResultSeedBarState {
  isPinned: boolean;
  badgeText: string;
  buttonLabel: string;
  nextSeed: number;
  toastMessage: string;
}

export function resolveResultSeedBarState(
  currentSeed: number,
  resultSeed: number,
  wasRandomSeed?: boolean
): ResultSeedBarState {
  const isPinned = currentSeed === resultSeed;
  return {
    isPinned,
    badgeText: isPinned ? '고정됨' : wasRandomSeed ? '랜덤' : '',
    buttonLabel: isPinned ? '고정 해제' : '이 시드 고정',
    nextSeed: isPinned ? -1 : resultSeed,
    toastMessage: isPinned ? '랜덤 시드(-1)로 전환됨' : `시드 ${resultSeed} 고정됨`,
  };
}

export function resolveLocalTaeDecodeState(options: {
  serverBackendActive: boolean;
  selectedModel?: { taePath?: string; taeDecodeMode?: string } | null;
  snapshot?: {
    hasTae?: boolean;
    taeAvailable?: boolean;
    taeDecodeMode?: string;
  } | null;
}): { available: boolean; mode: LanaTaeDecodeMode } {
  const { serverBackendActive, selectedModel, snapshot } = options;
  if (serverBackendActive) {
    return { available: false, mode: 'preview_only' };
  }
  const hasExplicitFlag =
    typeof snapshot?.hasTae === 'boolean' || typeof snapshot?.taeAvailable === 'boolean';
  const available = Boolean(
    selectedModel?.taePath?.trim() ||
      snapshot?.hasTae === true ||
      snapshot?.taeAvailable === true ||
      (!hasExplicitFlag && Boolean(snapshot?.taeDecodeMode))
  );
  const rawMode = snapshot?.taeDecodeMode ?? selectedModel?.taeDecodeMode;
  const mode: LanaTaeDecodeMode = rawMode === 'fast_decode' ? 'fast_decode' : 'preview_only';
  return { available, mode };
}
