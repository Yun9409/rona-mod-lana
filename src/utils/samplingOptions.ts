export interface SamplingOption {
  value: string;
  label: string;
  shortLabel?: string;
  sdcppNative: boolean;
  remoteSupported: boolean;
}

/**
 * Exact 1:1 mirror of KORA `SDCPP_SUPPORTED_SAMPLERS` + `default` (22 entries).
 */
export const SDCPP_SAMPLER_OPTIONS: SamplingOption[] = [
  { value: 'default', label: '기본값 (모델 자동 선택)', shortLabel: '기본값', sdcppNative: true, remoteSupported: true },
  { value: 'euler_a', label: 'euler_a · Euler a (범용/애니 권장)', shortLabel: 'euler_a', sdcppNative: true, remoteSupported: true },
  { value: 'euler', label: 'euler · Euler (MOSS/Flux 2/Z-Image/Qwen)', shortLabel: 'euler', sdcppNative: true, remoteSupported: true },
  { value: 'heun', label: 'heun · Heun', shortLabel: 'heun', sdcppNative: true, remoteSupported: true },
  { value: 'dpm2', label: 'dpm2 · DPM2', shortLabel: 'dpm2', sdcppNative: true, remoteSupported: true },
  { value: 'dpm++2s_a', label: 'dpm++2s_a · DPM++ 2S Ancestral', shortLabel: 'dpm++2s_a', sdcppNative: true, remoteSupported: true },
  { value: 'dpm++2m', label: 'dpm++2m · DPM++ 2M', shortLabel: 'dpm++2m', sdcppNative: true, remoteSupported: true },
  { value: 'dpm++2mv2', label: 'dpm++2mv2 · DPM++ 2M v2', shortLabel: 'dpm++2mv2', sdcppNative: true, remoteSupported: true },
  { value: 'dpm++2m_sde', label: 'dpm++2m_sde · DPM++ 2M SDE', shortLabel: 'dpm++2m_sde', sdcppNative: true, remoteSupported: true },
  { value: 'dpm++2m_sde_bt', label: 'dpm++2m_sde_bt · DPM++ 2M SDE BT', shortLabel: 'dpm++2m_sde_bt', sdcppNative: true, remoteSupported: false },
  { value: 'res_multistep', label: 'res_multistep · RES Multistep (DiT/Flux 2/MOSS)', shortLabel: 'res_multistep', sdcppNative: true, remoteSupported: true },
  { value: 'res_2s', label: 'res_2s · RES 2S (고정밀 DiT)', shortLabel: 'res_2s', sdcppNative: true, remoteSupported: true },
  { value: 'er_sde', label: 'er_sde · ER-SDE (Anima/최신 Flow)', shortLabel: 'er_sde', sdcppNative: true, remoteSupported: true },
  { value: 'euler_cfg_pp', label: 'euler_cfg_pp · Euler CFG++', shortLabel: 'euler_cfg_pp', sdcppNative: true, remoteSupported: true },
  { value: 'euler_a_cfg_pp', label: 'euler_a_cfg_pp · Euler a CFG++', shortLabel: 'euler_a_cfg_pp', sdcppNative: true, remoteSupported: true },
  { value: 'euler_ge', label: 'euler_ge · Euler GE', shortLabel: 'euler_ge', sdcppNative: true, remoteSupported: false },
  { value: 'ipndm', label: 'ipndm · iPNDM', shortLabel: 'ipndm', sdcppNative: true, remoteSupported: true },
  { value: 'ipndm_v', label: 'ipndm_v · iPNDM-v', shortLabel: 'ipndm_v', sdcppNative: true, remoteSupported: true },
  { value: 'lcm', label: 'lcm · LCM (4~8 스텝 고속)', shortLabel: 'lcm', sdcppNative: true, remoteSupported: true },
  { value: 'tcd', label: 'tcd · TCD (고속 증류 모델)', shortLabel: 'tcd', sdcppNative: true, remoteSupported: true },
  { value: 'ddim_trailing', label: 'ddim_trailing · DDIM Trailing', shortLabel: 'ddim_trailing', sdcppNative: true, remoteSupported: true },
  { value: 'lms', label: 'lms · LMS', shortLabel: 'lms', sdcppNative: true, remoteSupported: true },
];

/**
 * Exact 1:1 mirror of remote samplers in KORA `ALL_IMAGE_SAMPLERS` not in `SDCPP_SUPPORTED_SAMPLERS` (5 entries).
 */
export const REMOTE_EXTRA_SAMPLER_OPTIONS: SamplingOption[] = [
  { value: 'dpm++3m_sde', label: 'dpm++3m_sde · DPM++ 3M SDE', shortLabel: 'dpm++3m_sde', sdcppNative: false, remoteSupported: true },
  { value: 'dpm++_sde', label: 'dpm++_sde · DPM++ SDE', shortLabel: 'dpm++_sde', sdcppNative: false, remoteSupported: true },
  { value: 'ddim', label: 'ddim · DDIM', shortLabel: 'ddim', sdcppNative: false, remoteSupported: true },
  { value: 'uni_pc', label: 'uni_pc · UniPC', shortLabel: 'uni_pc', sdcppNative: false, remoteSupported: true },
  { value: 'uni_pc_bh2', label: 'uni_pc_bh2 · UniPC BH2', shortLabel: 'uni_pc_bh2', sdcppNative: false, remoteSupported: true },
];

/**
 * Exact 1:1 mirror of KORA `SDCPP_SUPPORTED_SCHEDULERS` + `default` (19 entries).
 */
export const SDCPP_SCHEDULER_OPTIONS: SamplingOption[] = [
  { value: 'default', label: '기본값 (모델 권장 자동)', shortLabel: '기본값', sdcppNative: true, remoteSupported: true },
  { value: 'karras', label: 'karras · Karras (SDXL/Illustrious/NAI)', shortLabel: 'karras', sdcppNative: true, remoteSupported: true },
  { value: 'simple', label: 'simple · Simple (FLUX/Z-Image/MOSS)', shortLabel: 'simple', sdcppNative: true, remoteSupported: true },
  { value: 'beta', label: 'beta · Beta (DiT/세부 묘사 강화)', shortLabel: 'beta', sdcppNative: true, remoteSupported: true },
  { value: 'sgm_uniform', label: 'sgm_uniform · SGM Uniform (Turbo/Lightning)', shortLabel: 'sgm_uniform', sdcppNative: true, remoteSupported: true },
  { value: 'discrete', label: 'discrete · Discrete', shortLabel: 'discrete', sdcppNative: true, remoteSupported: true },
  { value: 'normal', label: 'normal · Normal', shortLabel: 'normal', sdcppNative: true, remoteSupported: false },
  { value: 'exponential', label: 'exponential · Exponential', shortLabel: 'exponential', sdcppNative: true, remoteSupported: true },
  { value: 'ays', label: 'ays · AYS (Align Your Steps)', shortLabel: 'ays', sdcppNative: true, remoteSupported: true },
  { value: 'gits', label: 'gits · GITS', shortLabel: 'gits', sdcppNative: true, remoteSupported: true },
  { value: 'smoothstep', label: 'smoothstep · Smoothstep', shortLabel: 'smoothstep', sdcppNative: true, remoteSupported: false },
  { value: 'kl_optimal', label: 'kl_optimal · KL Optimal', shortLabel: 'kl_optimal', sdcppNative: true, remoteSupported: true },
  { value: 'lcm', label: 'lcm · LCM', shortLabel: 'lcm', sdcppNative: true, remoteSupported: true },
  { value: 'bong_tangent', label: 'bong_tangent · Bong Tangent (Anima/최신 DiT)', shortLabel: 'bong_tangent', sdcppNative: true, remoteSupported: true },
  { value: 'ltx2', label: 'ltx2 · LTX-2', shortLabel: 'ltx2', sdcppNative: true, remoteSupported: false },
  { value: 'logit_normal', label: 'logit_normal · Logit Normal', shortLabel: 'logit_normal', sdcppNative: true, remoteSupported: false },
  { value: 'flux2', label: 'flux2 · FLUX 2', shortLabel: 'flux2', sdcppNative: true, remoteSupported: true },
  { value: 'flux', label: 'flux · FLUX', shortLabel: 'flux', sdcppNative: true, remoteSupported: true },
  { value: 'llada_image', label: 'llada_image · LLaDA Image', shortLabel: 'llada_image', sdcppNative: true, remoteSupported: false },
];

/**
 * Exact 1:1 mirror of remote schedulers in KORA `ALL_IMAGE_SCHEDULERS` not in `SDCPP_SUPPORTED_SCHEDULERS` (3 entries).
 */
export const REMOTE_EXTRA_SCHEDULER_OPTIONS: SamplingOption[] = [
  { value: 'polyexponential', label: 'polyexponential · Polyexponential (NovelAI/Forge)', shortLabel: 'polyexponential', sdcppNative: false, remoteSupported: true },
  { value: 'ddim_uniform', label: 'ddim_uniform · DDIM Uniform (Forge/ComfyUI)', shortLabel: 'ddim_uniform', sdcppNative: false, remoteSupported: true },
  { value: 'native', label: 'native · Native (NovelAI V5 기본)', shortLabel: 'native', sdcppNative: false, remoteSupported: true },
];

function appendPreservedOption(options: SamplingOption[], currentValue?: string): SamplingOption[] {
  const clean = (currentValue || '').trim();
  if (!clean) return options;
  if (options.some((o) => o.value === clean)) return options;
  return [
    ...options,
    {
      value: clean,
      label: `${clean} (다른 백엔드 설정값)`,
      shortLabel: clean,
      sdcppNative: false,
      remoteSupported: false,
    },
  ];
}

export function getSamplerOptionsForBackend(
  backend?: string,
  currentValue?: string
): SamplingOption[] {
  const isLocalSd = !backend || backend === 'sd' || backend === 'server';
  const base = isLocalSd
    ? SDCPP_SAMPLER_OPTIONS
    : [
        ...SDCPP_SAMPLER_OPTIONS.filter((o) => o.remoteSupported),
        ...REMOTE_EXTRA_SAMPLER_OPTIONS,
      ];
  return appendPreservedOption(base, currentValue);
}

export function getSchedulerOptionsForBackend(
  backend?: string,
  currentValue?: string
): SamplingOption[] {
  const isLocalSd = !backend || backend === 'sd' || backend === 'server';
  const base = isLocalSd
    ? SDCPP_SCHEDULER_OPTIONS
    : [
        ...SDCPP_SCHEDULER_OPTIONS.filter((o) => o.remoteSupported),
        ...REMOTE_EXTRA_SCHEDULER_OPTIONS,
      ];
  return appendPreservedOption(base, currentValue);
}
