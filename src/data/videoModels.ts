import type {
  RonaVideoExecutionMode,
  RonaVideoRecommendedModel,
} from '../rona-sdk';

export const VIDEO_SPEC_WARNING_STORAGE_KEY = 'lana_video_spec_warning_enabled_v1';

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

export const VIDEO_MODEL_CATALOG: Record<RonaVideoExecutionMode, ReadonlyArray<VideoModelOption>> = {
  local: [
    {
      id: 'neodragon',
      label: 'Neodragon',
      shortSubLabel: 'LiteRT · 320×512',
      requirementGuide:
        '공개 LiteRT(.tflite) 변환본으로 폰 로컬 CPU에서 320×512 영상을 직접 생성합니다. 이미지→영상(I2V)은 12개 필수 파일(약 4.3GB), 텍스트→영상(T2V)은 SSD1B 4개 파일이 추가로 필요합니다.',
      isHighSpecWarning: false,
      defaultHubQuery: 'litert-community/Neo_Dragon',
    },
    {
      id: 'wan22_5b',
      label: 'Wan 2.2 5B',
      shortSubLabel: 'TI2V · 로컬 권장',
      requirementGuide:
        '모바일 로컬 권장 시작점입니다. GGUF 모델과 VAE·UMT5 인코더를 함께 배치하면 바로 생성할 수 있습니다.',
      isHighSpecWarning: false,
      defaultHubQuery: 'Wan2.2-TI2V-5B-GGUF',
    },
    {
      id: 'wan22_14b',
      label: 'Wan 2.2 14B',
      shortSubLabel: 'A14B MoE',
      requirementGuide:
        '대용량 고사양 모델입니다. 폰 단독 실행보다 PC 서버나 스트리밍 환경을 권장합니다.',
      isHighSpecWarning: true,
      specWarningTitle: 'Wan 2.2 14B 대용량·고사양 주의',
      specWarningDetail:
        '14B MoE 모델은 메모리와 저장 공간을 크게 차지해 모바일 단독 실행 시 중단될 수 있습니다. PC 서버나 스트리밍 사용을 권장합니다.',
      defaultHubQuery: 'Wan2.2-I2V-A14B-GGUF',
    },
    {
      id: 'minimax_h3',
      label: 'MiniMax-H3',
      shortSubLabel: '영상+오디오',
      requirementGuide:
        'Qwen3-VL-32B 텍스트 인코더와 Visual·Audio VAE를 포함한 초대용량 모델입니다. 모바일 로컬은 실험적이며 PC 서버나 외부 API 병행을 권장합니다.',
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
    title: 'Neodragon (LiteRT 모바일)',
    searchQuery: 'litert-community/Neo_Dragon',
    taskBadge: 'T2V+I2V',
    pipelineTags: ['text-to-video', 'image-to-video'],
    envBadge: '폰 로컬 즉시 실행',
    envTier: 'mobile_local',
    isGguf: false,
    approxSizeLabel: '약 4.3GB(I2V) · T2V +8.5GB · .tflite',
    summary:
      '안드로이드 폰 로컬에서 320×512 영상을 바로 생성할 수 있는 공개 LiteRT(.tflite) 변환 세트입니다.',
    specCaution:
      'LiteRT CPU 안전 실행으로 동작하며, 이미지→영상(I2V)은 12개 필수 파일(약 4.3GB), 텍스트→영상(T2V)은 SSD1B 4개 파일이 추가로 필요합니다.',
  },
  {
    id: 'neodragon-official-bf16',
    repoId: 'Qualcomm-AI-Research/Neodragon',
    modelKey: 'neodragon',
    title: 'Neodragon 공식 원본',
    searchQuery: 'Qualcomm-AI-Research/Neodragon',
    taskBadge: 'T2V+I2V',
    pipelineTags: ['text-to-video', 'image-to-video'],
    envBadge: '공식 원본 · BF16',
    envTier: 'pc_high_spec',
    isGguf: false,
    approxSizeLabel: '4.95B · BF16 원본 가중치',
    summary:
      'Qualcomm AI Research가 공개한 Neodragon 공식 원본 모델(BF16)로, PC 추론이나 NPU/LiteRT 변환 기준입니다.',
    specCaution:
      '모바일 폰에서 바로 실행하려면 위의 litert-community/Neo_Dragon (.tflite) 세트를 내려받아 주세요.',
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
    approxSizeLabel: '약 3.5~6GB · GGUF',
    summary:
      '텍스트와 이미지 기반 영상 생성을 모두 지원하는 5B GGUF로 모바일 로컬 시작에 가장 적합합니다.',
    specCaution:
      'Q4 양자화 기준 약 4GB 전후이며 VAE와 텍스트 인코더 용량이 추가로 필요합니다.',
  },
  {
    id: 'wan22-5b-sdcpp-gguf',
    repoId: 'isfs/wan-2.2-5b-ti2v-gguf-stable-diffusion-cpp',
    modelKey: 'wan22_5b',
    title: 'Wan 2.2 5B TI2V 호환판',
    searchQuery: 'wan-2.2-5b-ti2v-gguf-stable-diffusion-cpp',
    taskBadge: 'T2V+I2V',
    pipelineTags: ['text-to-video', 'image-to-video'],
    envBadge: '폰 로컬',
    envTier: 'mobile_local',
    isGguf: true,
    approxSizeLabel: '약 3.5~5.5GB · GGUF',
    summary: '로컬 확산 엔진 연동에 맞춰 정리된 Wan 2.2 5B TI2V GGUF 저장소입니다.',
    specCaution: '모바일 실행 시 여유 RAM 12GB 이상과 충분한 저장 공간을 권장합니다.',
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
    approxSizeLabel: '약 9~18GB+ · GGUF',
    summary: '고화질 이미지 기반 영상 생성용 14B MoE 모델입니다.',
    specCaution:
      '대용량 고사양 모델로 폰 단독 실행 시 메모리 부족 위험이 커 PC 서버나 스트리밍을 권장합니다.',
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
      'Qwen3-VL-32B 텍스트 인코더와 Visual·Audio VAE가 포함되어 모바일 로컬은 실험적이며 PC 서버나 외부 API 병행을 권장합니다.',
  },
];

export function resolveVideoModelBadges(
  option: VideoModelOption,
  mode: RonaVideoExecutionMode,
  detectedModels: ReadonlyArray<string>
): VideoModelStatusBadge[] {
  if (mode === 'external_api') {
    return [{ text: '미연결', tone: 'slate' }];
  }
  const installed = detectedModels.includes(option.id);
  const badges: VideoModelStatusBadge[] = [
    installed
      ? { text: '설치됨', tone: 'emerald' }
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
  currentPreset?: string
): string {
  const options = VIDEO_MODEL_CATALOG[mode] || [];
  if (options.length === 0) return '';
  if (currentPreset && options.some((opt) => opt.id === currentPreset && detectedModels.includes(opt.id))) {
    return currentPreset;
  }
  const firstInstalled = options.find((opt) => detectedModels.includes(opt.id));
  if (firstInstalled) {
    return firstInstalled.id;
  }
  if (currentPreset && options.some((opt) => opt.id === currentPreset)) {
    return currentPreset;
  }
  return options[0].id;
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
