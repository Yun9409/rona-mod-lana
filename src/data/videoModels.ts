import type {
  RonaVideoBackendCapability,
  RonaVideoExecutionMode,
  RonaVideoModelDefaultPreset,
  RonaVideoModelInstallState,
  RonaVideoRecommendedModel,
} from '../rona-sdk';

export const VIDEO_SPEC_WARNING_STORAGE_KEY = 'lana_video_spec_warning_enabled_v1';
export const VIDEO_MANUAL_OVERRIDES_STORAGE_KEY = 'lana_video_manual_overrides_v1';

export type VideoModelId =
  | 'neodragon'
  | 'wan22_5b'
  | 'wan22_14b'
  | 'minimax_h3'
  | 'external_custom';

export interface VideoModelOption {
  id: VideoModelId;
  label: string;
  shortSubLabel: string;
  requirementGuide: string;
  isHighSpecWarning: boolean;
  specWarningTitle?: string;
  specWarningDetail?: string;
  defaultHubQuery?: string;
}

export interface VideoModelStatusBadge {
  text: string;
  tone: 'emerald' | 'amber' | 'slate' | 'rose';
}

export interface ResolvedVideoModelInstallInfo {
  state: RonaVideoModelInstallState;
  installedRequiredCount: number;
  totalRequiredCount: number;
  missingComponents: string[];
  missingOptionalComponents: string[];
  i2vReady?: boolean;
  t2vReady?: boolean;
  directBundleDownloadable: boolean;
}

export interface VideoParamValues {
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  steps: number;
  cfgScale: number;
  flowShift?: number;
  sampler?: string;
  scheduler?: string;
  vaeTiling?: boolean;
  fixedResolution?: boolean;
  fixedSteps?: boolean;
  fixedCfg?: boolean;
  fixedFps?: boolean;
  recommendedInputMode?: 'i2v' | 't2v';
  summaryLabel: string;
}

export type VideoManualOverrideFields = Partial<
  Pick<VideoParamValues, 'width' | 'height' | 'durationSec' | 'fps' | 'steps' | 'cfgScale'>
>;

export const VIDEO_MODEL_VERIFIED_PRESETS: Record<VideoModelId, RonaVideoModelDefaultPreset> = {
  neodragon: {
    width: 512,
    height: 320,
    durationSec: 1,
    fps: 8,
    videoFrames: 9,
    steps: 3,
    cfgScale: 1.0,
    flowShift: 1.0,
    sampler: 'pyramid_flow',
    scheduler: 'discrete',
    vaeTiling: false,
    fixedResolution: true,
    fixedSteps: false,
    fixedCfg: false,
    recommendedInputMode: 'i2v',
    summaryLabel: '512×320 · 9프레임 · 8fps · 기본 3스텝 · CFG 1',
  },
  wan22_5b: {
    width: 512,
    height: 320,
    serverWidth: 832,
    serverHeight: 480,
    durationSec: 2,
    fps: 16,
    videoFrames: 17,
    steps: 16,
    cfgScale: 5.0,
    flowShift: 3.0,
    sampler: 'euler',
    scheduler: 'discrete',
    vaeTiling: true,
    vaeTileSize: 384,
    summaryLabel: '512×320 · 16fps · 16스텝 · CFG 5.0',
  },
  wan22_14b: {
    width: 640,
    height: 384,
    serverWidth: 832,
    serverHeight: 480,
    durationSec: 2,
    fps: 16,
    videoFrames: 17,
    steps: 20,
    cfgScale: 5.0,
    flowShift: 5.0,
    sampler: 'euler',
    scheduler: 'discrete',
    vaeTiling: true,
    vaeTileSize: 512,
    summaryLabel: '640×384 · 16fps · 20스텝 · CFG 5.0',
  },
  minimax_h3: {
    width: 640,
    height: 384,
    serverWidth: 832,
    serverHeight: 480,
    durationSec: 2,
    fps: 24,
    videoFrames: 56,
    steps: 20,
    cfgScale: 1.0,
    flowShift: 12.0,
    sampler: 'euler',
    scheduler: 'discrete',
    vaeTiling: true,
    vaeTileSize: 512,
    fixedFps: true,
    fixedCfg: true,
    summaryLabel: '640×384 · 24fps · 56프레임 · 20스텝 · CFG 1.0',
  },
  external_custom: {
    width: 832,
    height: 480,
    durationSec: 4,
    fps: 24,
    steps: 20,
    cfgScale: 5.0,
    sampler: 'euler',
    scheduler: 'discrete',
    vaeTiling: false,
    summaryLabel: '832×480 · 24fps · 20스텝 · CFG 5.0',
  },
};

export const VIDEO_MODEL_CATALOG: Record<RonaVideoExecutionMode, ReadonlyArray<VideoModelOption>> = {
  local: [
    {
      id: 'neodragon',
      label: 'Neodragon',
      shortSubLabel: 'LiteRT · 512×320',
      requirementGuide:
        '공개 LiteRT 묶음으로 폰 로컬 CPU에서 512×320 영상을 바로 생성합니다. 이미지→영상은 12개 필수 파일 약 4.3GB, 텍스트→영상은 SSD1B 4개 파일이 추가로 필요합니다.',
      isHighSpecWarning: false,
      defaultHubQuery: 'litert-community/Neo_Dragon',
    },
    {
      id: 'wan22_5b',
      label: 'Wan 2.2 5B',
      shortSubLabel: 'TI2V · 로컬 권장',
      requirementGuide:
        '모바일 로컬 권장 시작점입니다. 기본 모델 GGUF, Wan 2.2 VAE, UMT5 인코더 3종이 함께 설치되면 기본값으로 바로 생성할 수 있습니다.',
      isHighSpecWarning: false,
      defaultHubQuery: 'Wan2.2-TI2V-5B-GGUF',
    },
    {
      id: 'wan22_14b',
      label: 'Wan 2.2 14B',
      shortSubLabel: 'A14B MoE',
      requirementGuide:
        '대용량 고사양 모델입니다. 폰 단독 실행보다 PC 서버 환경을 권장합니다.',
      isHighSpecWarning: true,
      specWarningTitle: 'Wan 2.2 14B 대용량·고사양 주의',
      specWarningDetail:
        '14B MoE 모델은 메모리와 저장 공간을 크게 차지해 모바일 단독 실행 시 중단될 수 있습니다. PC 서버 사용을 권장합니다.',
      defaultHubQuery: 'Wan2.2-I2V-A14B-GGUF',
    },
    {
      id: 'minimax_h3',
      label: 'MiniMax-H3',
      shortSubLabel: '영상+오디오',
      requirementGuide:
        'Qwen3-VL-32B 텍스트 인코더와 Visual·Audio VAE가 함께 필요한 초대용량 모델입니다. PC 서버나 외부 API 병행을 권장합니다.',
      isHighSpecWarning: true,
      specWarningTitle: 'MiniMax-H3 초대용량·모바일 실험적 주의',
      specWarningDetail:
        'Qwen3-VL-32B 텍스트 인코더와 Visual·Audio VAE가 함께 필요해 기기 단독 실행은 메모리 한계를 넘을 수 있습니다. PC 서버 또는 외부 API 병행을 권장합니다.',
      defaultHubQuery: 'MiniMax-H3',
    },
  ],
  server: [
    {
      id: 'wan22_5b',
      label: 'Wan 2.2 5B',
      shortSubLabel: 'TI2V · 경량 시작',
      requirementGuide:
        'PC 서버에서 비교적 가볍게 시작할 수 있는 5B TI2V 모델입니다.',
      isHighSpecWarning: false,
      defaultHubQuery: 'Wan2.2-TI2V-5B-GGUF',
    },
    {
      id: 'wan22_14b',
      label: 'Wan 2.2 14B',
      shortSubLabel: 'A14B MoE · 고화질',
      requirementGuide:
        '고화질 I2V용 14B MoE 모델입니다. PC GPU VRAM 여유가 충분할 때 권장합니다.',
      isHighSpecWarning: true,
      specWarningTitle: 'Wan 2.2 14B 고사양 VRAM 주의',
      specWarningDetail:
        '14B MoE 가중치와 인코더를 함께 적재하므로 PC 서버의 VRAM과 저장 공간 여유를 확인해 주세요.',
      defaultHubQuery: 'Wan2.2-I2V-A14B-GGUF',
    },
    {
      id: 'minimax_h3',
      label: 'MiniMax-H3',
      shortSubLabel: '영상+오디오',
      requirementGuide:
        '영상과 오디오를 함께 생성하는 초대용량 모델입니다. 고사양 PC 서버나 외부 API 병행을 권장합니다.',
      isHighSpecWarning: true,
      specWarningTitle: 'MiniMax-H3 초대용량 리소스 주의',
      specWarningDetail:
        'Qwen3-VL-32B 텍스트 인코더와 Visual·Audio VAE가 포함돼 대용량 저장 공간과 고사양 GPU가 필요합니다.',
      defaultHubQuery: 'MiniMax-H3',
    },
  ],
  external_api: [
    {
      id: 'external_custom',
      label: '외부 영상 API',
      shortSubLabel: '직접 연결',
      requirementGuide:
        '외부 영상 생성 API 주소와 모델명을 연결하면 기기 사양 부담 없이 생성할 수 있습니다.',
      isHighSpecWarning: false,
    },
  ],
};

/**
 * 호스트 브릿지가 recommendedModels를 제공하지 않는 구버전 환경용 기본 폴백 목록.
 * 최신 호스트에서는 window.rona.videos.getCapabilities().recommendedModels를 단일 소스로 사용합니다.
 */
export const DEFAULT_RECOMMENDED_VIDEO_MODELS: ReadonlyArray<RonaVideoRecommendedModel> = [
  {
    id: 'neodragon-litert-tflite',
    repoId: 'litert-community/Neo_Dragon',
    modelKey: 'neodragon',
    title: 'Neodragon LiteRT 모바일',
    searchQuery: 'litert-community/Neo_Dragon',
    taskBadge: 'T2V+I2V',
    pipelineTags: ['text-to-video', 'image-to-video'],
    envBadge: '폰 로컬 즉시 실행',
    envTier: 'mobile_local',
    isGguf: false,
    approxSizeLabel: 'I2V 약 4.3GB · T2V +8.5GB',
    summary:
      '안드로이드 폰 로컬에서 512×320 영상을 바로 생성할 수 있는 공개 LiteRT 변환 묶음입니다.',
    specCaution:
      'LiteRT CPU 안전 실행으로 동작하며, 이미지→영상은 12개 필수 파일 약 4.3GB, 텍스트→영상은 SSD1B 4개 파일이 추가로 필요합니다.',
    directBundleDownloadable: true,
    defaultPreset: VIDEO_MODEL_VERIFIED_PRESETS.neodragon,
  },
  {
    id: 'neodragon-official-bf16',
    repoId: 'Qualcomm-AI-Research/Neodragon',
    modelKey: 'neodragon',
    title: 'Neodragon BF16 원본',
    searchQuery: 'Qualcomm-AI-Research/Neodragon',
    taskBadge: 'T2V+I2V',
    pipelineTags: ['text-to-video', 'image-to-video'],
    envBadge: '원본 · BF16',
    envTier: 'pc_high_spec',
    isGguf: false,
    approxSizeLabel: '4.95B · BF16 가중치',
    summary:
      'Qualcomm AI Research가 공개한 Neodragon BF16 가중치로, PC 추론이나 모델 변환에 쓰입니다.',
    specCaution:
      '모바일 폰에서 바로 실행하려면 위의 litert-community/Neo_Dragon 묶음을 내려받아 주세요.',
    directBundleDownloadable: false,
  },
  {
    id: 'wan22-ti2v-5b-gguf',
    repoId: 'QuantStack/Wan2.2-TI2V-5B-GGUF',
    modelKey: 'wan22_5b',
    title: 'Wan 2.2 TI2V 5B',
    searchQuery: 'Wan2.2-TI2V-5B-GGUF',
    taskBadge: 'T2V+I2V',
    pipelineTags: ['text-to-video', 'image-to-video'],
    envBadge: '폰 로컬 1순위',
    envTier: 'mobile_local',
    isGguf: true,
    approxSizeLabel: '약 8.0GB · 기본 모델+VAE+UMT5',
    summary:
      '텍스트와 이미지 기반 영상 생성을 모두 지원하는 5B GGUF 묶음으로 모바일 로컬 시작에 적합합니다.',
    specCaution:
      '기본 모델 GGUF, Wan 2.2 VAE, UMT5 인코더가 함께 설치되어야 정상 동작합니다.',
    directBundleDownloadable: true,
    defaultPreset: VIDEO_MODEL_VERIFIED_PRESETS.wan22_5b,
  },
  {
    id: 'wan22-5b-sdcpp-gguf',
    repoId: 'unsloth/Wan2.2-TI2V-5B-GGUF',
    modelKey: 'wan22_5b',
    title: 'Wan 2.2 TI2V 5B Unsloth',
    searchQuery: 'unsloth/Wan2.2-TI2V-5B-GGUF',
    taskBadge: 'T2V+I2V',
    pipelineTags: ['text-to-video', 'image-to-video'],
    envBadge: '폰 로컬',
    envTier: 'mobile_local',
    isGguf: true,
    approxSizeLabel: '약 3.5~5.5GB · GGUF',
    summary: 'Unsloth가 공개한 Wan 2.2 5B TI2V GGUF 양자화 저장소입니다.',
    specCaution: '모바일 실행 시 여유 RAM 12GB 이상과 충분한 저장 공간을 권장합니다.',
    directBundleDownloadable: true,
    defaultPreset: VIDEO_MODEL_VERIFIED_PRESETS.wan22_5b,
  },
  {
    id: 'wan22-i2v-a14b-gguf',
    repoId: 'QuantStack/Wan2.2-I2V-A14B-GGUF',
    modelKey: 'wan22_14b',
    title: 'Wan 2.2 I2V A14B MoE',
    searchQuery: 'Wan2.2-I2V-A14B-GGUF',
    taskBadge: 'I2V',
    pipelineTags: ['image-to-video'],
    envBadge: 'PC 서버·고사양',
    envTier: 'pc_high_spec',
    isGguf: true,
    approxSizeLabel: '약 12.6GB+ · 기본 모델+VAE+UMT5',
    summary: '고화질 이미지 기반 영상 생성용 14B MoE 모델입니다.',
    specCaution:
      '대용량 고사양 모델로 폰 단독 실행 시 메모리 부족 위험이 커 PC 서버 사용을 권장합니다.',
    directBundleDownloadable: true,
    defaultPreset: VIDEO_MODEL_VERIFIED_PRESETS.wan22_14b,
  },
  {
    id: 'minimax-h3',
    repoId: 'MiniMaxAI/MiniMax-H3',
    modelKey: 'minimax_h3',
    title: 'MiniMax-H3',
    searchQuery: 'MiniMax-H3',
    taskBadge: '영상+오디오',
    pipelineTags: ['text-to-video', 'image-to-video'],
    envBadge: 'PC 서버·고사양',
    envTier: 'pc_high_spec',
    isGguf: false,
    approxSizeLabel: '초대용량 · 32B 인코더 포함',
    summary: '영상과 오디오를 함께 생성하는 통합 모델입니다.',
    specCaution:
      'Qwen3-VL-32B 텍스트 인코더와 Visual·Audio VAE가 포함되어 PC 서버나 외부 API 병행을 권장합니다.',
    directBundleDownloadable: false,
    defaultPreset: VIDEO_MODEL_VERIFIED_PRESETS.minimax_h3,
  },
];

export function resolveVideoModelInstallInfo(
  modelKey: string,
  mode: RonaVideoExecutionMode,
  capability?: RonaVideoBackendCapability | null
): ResolvedVideoModelInstallInfo {
  if (mode === 'external_api') {
    return {
      state: 'not_installed',
      installedRequiredCount: 0,
      totalRequiredCount: 0,
      missingComponents: [],
      missingOptionalComponents: [],
      directBundleDownloadable: false,
    };
  }
  const avail = capability?.availableModels?.find(
    (m) => m.id === modelKey || m.modelKey === modelKey
  );
  if (avail) {
    const missing = Array.isArray(avail.missingComponents) ? avail.missingComponents : [];
    const missingOpt = Array.isArray(avail.missingOptionalComponents)
      ? avail.missingOptionalComponents
      : [];
    let state: RonaVideoModelInstallState;
    if (avail.installState) {
      state = avail.installState;
    } else if (avail.ready && missing.length === 0) {
      state = 'installed';
    } else if (
      (typeof avail.installedRequiredCount === 'number' && avail.installedRequiredCount > 0) ||
      (!avail.ready && missing.length > 0)
    ) {
      state = 'partial';
    } else {
      state = 'not_installed';
    }
    return {
      state,
      installedRequiredCount: avail.installedRequiredCount ?? (state === 'installed' ? 1 : 0),
      totalRequiredCount: avail.totalRequiredCount ?? (state === 'installed' ? 1 : missing.length),
      missingComponents: missing,
      missingOptionalComponents: missingOpt,
      i2vReady: avail.i2vReady,
      t2vReady: avail.t2vReady,
      directBundleDownloadable:
        typeof avail.directBundleDownloadable === 'boolean'
          ? avail.directBundleDownloadable
          : modelKey === 'neodragon' || modelKey === 'wan22_5b' || modelKey === 'wan22_14b',
    };
  }
  const detected = capability?.detectedModels || [];
  const isReady = detected.includes(modelKey);
  return {
    state: isReady ? 'installed' : 'not_installed',
    installedRequiredCount: isReady ? 1 : 0,
    totalRequiredCount: 1,
    missingComponents: [],
    missingOptionalComponents: [],
    directBundleDownloadable:
      modelKey === 'neodragon' || modelKey === 'wan22_5b' || modelKey === 'wan22_14b',
  };
}

export function resolveVideoModelBadges(
  option: VideoModelOption,
  mode: RonaVideoExecutionMode,
  detectedModels: ReadonlyArray<string>,
  capability?: RonaVideoBackendCapability | null
): VideoModelStatusBadge[] {
  if (mode === 'external_api') {
    return [{ text: '미연결', tone: 'slate' }];
  }
  const info = capability
    ? resolveVideoModelInstallInfo(option.id, mode, capability)
    : {
        state: detectedModels.includes(option.id)
          ? ('installed' as const)
          : ('not_installed' as const),
        installedRequiredCount: 0,
        totalRequiredCount: 0,
        missingComponents: [],
        missingOptionalComponents: [],
        directBundleDownloadable: false,
      };
  const badges: VideoModelStatusBadge[] = [
    info.state === 'installed'
      ? { text: '설치됨', tone: 'emerald' }
      : info.state === 'partial'
        ? { text: '일부 누락', tone: 'amber' }
        : { text: '미설치', tone: 'slate' },
  ];
  if (option.isHighSpecWarning) {
    badges.push({ text: '고사양 주의', tone: 'rose' });
  }
  return badges;
}

export function resolvePreferredVideoModelPreset(
  mode: RonaVideoExecutionMode,
  detectedModels: ReadonlyArray<string>,
  currentPreset?: string,
  capability?: RonaVideoBackendCapability | null
): string {
  const options = VIDEO_MODEL_CATALOG[mode] || [];
  if (options.length === 0) return '';
  const isInstalled = (id: string) =>
    capability
      ? resolveVideoModelInstallInfo(id, mode, capability).state === 'installed'
      : detectedModels.includes(id);
  const isPartial = (id: string) =>
    capability ? resolveVideoModelInstallInfo(id, mode, capability).state === 'partial' : false;

  if (currentPreset && options.some((opt) => opt.id === currentPreset && isInstalled(opt.id))) {
    return currentPreset;
  }
  const firstInstalled = options.find((opt) => isInstalled(opt.id));
  if (firstInstalled) {
    return firstInstalled.id;
  }
  if (currentPreset && options.some((opt) => opt.id === currentPreset)) {
    return currentPreset;
  }
  const firstPartial = options.find((opt) => isPartial(opt.id));
  if (firstPartial) {
    return firstPartial.id;
  }
  return options[0].id;
}

export function resolveVerifiedVideoPreset(
  modelKey: string,
  mode: RonaVideoExecutionMode,
  capability?: RonaVideoBackendCapability | null
): VideoParamValues {
  const availPreset = capability?.availableModels?.find(
    (m) => m.id === modelKey || m.modelKey === modelKey
  )?.defaultPreset;
  const fallback =
    VIDEO_MODEL_VERIFIED_PRESETS[(modelKey as VideoModelId) || 'neodragon'] ||
    VIDEO_MODEL_VERIFIED_PRESETS.wan22_5b;
  const src = availPreset || fallback;
  const isNeodragon = (modelKey || '').trim().toLowerCase() === 'neodragon';
  const useServerDims = mode === 'server' && src.serverWidth && src.serverHeight;
  return {
    width: useServerDims ? src.serverWidth! : src.width,
    height: useServerDims ? src.serverHeight! : src.height,
    durationSec: src.durationSec ?? 2,
    fps: src.fps ?? 16,
    steps: src.steps,
    cfgScale: src.cfgScale,
    flowShift: src.flowShift,
    sampler: src.sampler,
    scheduler: src.scheduler,
    vaeTiling: src.vaeTiling,
    fixedResolution: src.fixedResolution,
    fixedSteps: isNeodragon ? false : src.fixedSteps,
    fixedCfg: isNeodragon ? false : src.fixedCfg,
    fixedFps: src.fixedFps,
    recommendedInputMode: src.recommendedInputMode,
    summaryLabel: useServerDims
      ? `${src.serverWidth}×${src.serverHeight} · ${src.fps ?? 16}fps · ${src.steps}스텝 · CFG ${src.cfgScale}`
      : isNeodragon
        ? '512×320 · 9프레임 · 8fps · 기본 3스텝 · CFG 1'
        : src.summaryLabel,
  };
}

export function buildVideoPresetOverrideKey(
  mode: RonaVideoExecutionMode,
  modelKey: string
): string {
  return `${mode}:${modelKey}`;
}

export function loadVideoManualOverrides(): Record<string, VideoManualOverrideFields> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(VIDEO_MANUAL_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, VideoManualOverrideFields>)
      : {};
  } catch {
    return {};
  }
}

export function saveVideoManualOverrides(
  map: Record<string, VideoManualOverrideFields>
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(VIDEO_MANUAL_OVERRIDES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function mergeVideoPresetWithOverrides(
  verified: VideoParamValues,
  overrides?: VideoManualOverrideFields | null
): VideoParamValues {
  if (!overrides) return { ...verified };
  return {
    ...verified,
    width:
      !verified.fixedResolution && typeof overrides.width === 'number' && overrides.width >= 256
        ? overrides.width
        : verified.width,
    height:
      !verified.fixedResolution && typeof overrides.height === 'number' && overrides.height >= 256
        ? overrides.height
        : verified.height,
    durationSec:
      typeof overrides.durationSec === 'number' && overrides.durationSec >= 1
        ? overrides.durationSec
        : verified.durationSec,
    fps:
      !verified.fixedFps && typeof overrides.fps === 'number' && overrides.fps >= 4
        ? overrides.fps
        : verified.fps,
    steps:
      !verified.fixedSteps && typeof overrides.steps === 'number' && overrides.steps >= 1
        ? overrides.steps
        : verified.steps,
    cfgScale:
      !verified.fixedCfg && typeof overrides.cfgScale === 'number' && overrides.cfgScale >= 1
        ? overrides.cfgScale
        : verified.cfgScale,
  };
}

export interface ExpectedVideoSchedule {
  frames: number;
  chunks?: number;
  effectiveFps: number;
  playbackSec: number;
}

export function computeExpectedVideoSchedule(
  modelKey: string,
  durationSec: number,
  fps: number
): ExpectedVideoSchedule {
  const key = (modelKey || '').trim().toLowerCase();
  const safeDur = Math.max(1, Number.isFinite(durationSec) ? durationSec : 1);
  if (key === 'neodragon') {
    const effFps = Math.max(1, Math.min(240, Math.round(Number.isFinite(fps) ? fps : 8)));
    const frames = Math.max(1, Math.round(safeDur * effFps));
    const chunks = frames <= 9 ? 1 : 1 + Math.ceil((frames - 9) / 8);
    return {
      frames,
      chunks,
      effectiveFps: effFps,
      playbackSec: Number((frames / effFps).toFixed(1)),
    };
  }
  if (key === 'minimax_h3') {
    const effFps = 24;
    const rawFrames = Math.round(Math.min(15, safeDur) * effFps);
    const k = Math.max(1, Math.min(7, Math.round((Math.max(22, rawFrames) - 5) / 17)));
    const frames = 17 * k + 5;
    return {
      frames,
      effectiveFps: effFps,
      playbackSec: Number((frames / effFps).toFixed(1)),
    };
  }
  const effFps = Math.max(4, Math.min(60, Math.round(Number.isFinite(fps) ? fps : 16)));
  const rawFrames = Math.max(5, Math.round(safeDur * effFps) + 1);
  const frames = Math.max(5, Math.floor((rawFrames - 1) / 4) * 4 + 1);
  return {
    frames,
    effectiveFps: effFps,
    playbackSec: Number((frames / effFps).toFixed(1)),
  };
}

export function computeNeodragonReverseCroppedSize(
  srcWidth: number,
  srcHeight: number
): { width: number; height: number } {
  if (srcWidth <= 0 || srcHeight <= 0) {
    return { width: 512, height: 320 };
  }
  const scale = Math.min(512 / srcWidth, 320 / srcHeight);
  const rawW = Math.max(16, Math.min(512, Math.round(srcWidth * scale)));
  const rawH = Math.max(16, Math.min(320, Math.round(srcHeight * scale)));
  if (rawW >= 511 && rawH >= 319) {
    return { width: 512, height: 320 };
  }
  return {
    width: Math.max(16, rawW & ~1),
    height: Math.max(16, rawH & ~1),
  };
}

export function formatVideoMetadataSummary(res: {
  width?: number;
  height?: number;
  internalWidth?: number;
  internalHeight?: number;
  fps?: number;
  frameCount?: number;
  durationSec?: number;
  elapsedMs?: number;
}): string {
  const parts: string[] = [];
  if (res.width && res.height) {
    if (
      res.internalWidth &&
      res.internalHeight &&
      (res.internalWidth !== res.width || res.internalHeight !== res.height)
    ) {
      parts.push(`${res.width}×${res.height} (내부 ${res.internalWidth}×${res.internalHeight})`);
    } else {
      parts.push(`${res.width}×${res.height}`);
    }
  }
  if (res.fps && res.fps > 0) parts.push(`${res.fps}fps`);
  if (res.frameCount && res.frameCount > 0) parts.push(`${res.frameCount}프레임`);
  const dur =
    typeof res.durationSec === 'number' && res.durationSec > 0
      ? res.durationSec
      : res.frameCount && res.fps
        ? res.frameCount / res.fps
        : 0;
  if (dur > 0) parts.push(`재생 ${dur.toFixed(1)}초`);
  const base = parts.join(' · ');
  if (typeof res.elapsedMs === 'number' && res.elapsedMs > 0) {
    const genText = `생성 ${(res.elapsedMs / 1000).toFixed(1)}초`;
    return base ? `${base} (${genText})` : genText;
  }
  return base;
}

export function sanitizeVideoBannerError(raw: string | undefined | null): string {
  const text = (raw || '').trim();
  if (!text) return '영상 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
  if (
    /com\.korastudio\.|java\.lang\.|android\.|dalvik\.|\$ClipBpeTokenizer|\$T5SentencePieceTokenizer|^[A-Za-z0-9_.]+\$[A-Za-z0-9_$]+$/i.test(
      text
    )
  ) {
    if (/tokenizer|vocab|merges/i.test(text)) {
      return '프롬프트 토크나이저 초기화에 실패했습니다. 모델 구성품을 확인한 뒤 다시 시도해 주세요.';
    }
    return '로컬 영상 엔진 처리 중 내부 오류가 발생했습니다. 구성품을 확인한 뒤 다시 시도해 주세요.';
  }
  return text;
}

export function resolveVideoModelHubQuery(
  option: VideoModelOption,
  recommendedModels: ReadonlyArray<RonaVideoRecommendedModel>
): string {
  const rec = recommendedModels.find((m) => m.modelKey === option.id);
  if (rec?.searchQuery) return rec.searchQuery;
  return option.defaultHubQuery || option.label;
}

export function loadLocalVideoSpecWarningPref(): boolean | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(VIDEO_SPEC_WARNING_STORAGE_KEY);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return null;
  } catch {
    return null;
  }
}

export function saveLocalVideoSpecWarningPref(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(VIDEO_SPEC_WARNING_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export function resolveInitialVideoSpecWarningPref(
  bridgeValue: boolean | null | undefined
): boolean {
  if (typeof bridgeValue === 'boolean') return bridgeValue;
  const localVal = loadLocalVideoSpecWarningPref();
  if (typeof localVal === 'boolean') return localVal;
  return true;
}
