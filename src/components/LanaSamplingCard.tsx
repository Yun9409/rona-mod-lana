import React from 'react';
import { Dices, Image as ImageIcon, Layers, RotateCcw, Sparkles, Zap } from 'lucide-react';
import { NumericInput } from './NumericInput';
import {
  ASPECT_RATIO_PRESETS,
  SD_DIM_STEP,
  type AspectRatioPresetId,
} from '../utils/aspectRatio';
import {
  computeHiresFixTargetSize,
  resolveHiresFixSteps,
} from '../utils/sdLogDiagnostics';

export interface LanaSamplingOption {
  value: string;
  label: string;
}

export interface LanaSamplingCardProps {
  cardSurfaceCls: string;
  inputSurfaceCls: string;
  minDim: number;
  maxDim: number;
  aspectRatio: AspectRatioPresetId;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  seed: number;
  samplerOptions: LanaSamplingOption[];
  schedulerOptions: LanaSamplingOption[];
  autoUpscale: boolean;
  autoUpscaleScale: 2 | 4;
  activeUpscalerSummary: string;
  hiresFixEnabled: boolean;
  hiresFixScale: 1.5 | 2;
  hiresFixDenoise: number;
  hiresFixSteps: number;
  hiresUpscaleMode: 'latent' | 'esrgan';
  hiresUpscaleMethodSummary: string;
  hasValidEsrganUpscaler?: boolean;
  showMobileHires2xHint?: boolean;
  showSageAttention?: boolean;
  sageAttentionEnabled?: boolean;
  sageAttentionMode?: string;
  sageAttentionBusy?: boolean;
  sageAttentionDisabled?: boolean;
  onChangeSageAttention?: (next: boolean) => void;
  onChangeSageAttentionMode?: (mode: 'sage' | 'sage2' | 'sage2++' | 'int8' | 'off') => void;
  initImage: string;
  denoise: number;
  widthCommitRef: React.MutableRefObject<(() => number) | null>;
  heightCommitRef: React.MutableRefObject<(() => number) | null>;
  stepsCommitRef: React.MutableRefObject<(() => number) | null>;
  cfgCommitRef: React.MutableRefObject<(() => number) | null>;
  seedCommitRef: React.MutableRefObject<(() => number) | null>;
  hiresStepsCommitRef: React.MutableRefObject<(() => number) | null>;
  onRestoreDefaults: () => void | Promise<void>;
  onSelectAspectRatio: (ratio: AspectRatioPresetId) => void;
  onCommitWidth: (next: number) => void;
  onCommitHeight: (next: number) => void;
  onChangeSteps: (next: number) => void;
  onChangeCfgScale: (next: number) => void;
  onChangeSampler: (next: string) => void;
  onChangeScheduler: (next: string) => void;
  onChangeSeed: (next: number) => void;
  onChangeAutoUpscale: (next: boolean) => void;
  onChangeAutoUpscaleScale: (next: 2 | 4) => void;
  onChangeHiresFixEnabled: (next: boolean) => void;
  onChangeHiresFixScale: (next: 1.5 | 2) => void;
  onChangeHiresFixDenoise: (next: number) => void;
  onChangeHiresFixSteps: (next: number) => void;
  onChangeHiresUpscaleMode: (next: 'latent' | 'esrgan') => void;
  onPickInitImage: () => void;
  onChangeDenoise: (next: number) => void;
  onClearInitImage: () => void;
}

function buildDenoiseSliderStyle(value: number): React.CSSProperties {
  const clamped = Math.min(1, Math.max(0.1, Number.isFinite(value) ? value : 0.1));
  const pct = ((clamped - 0.1) / 0.9) * 100;
  return { '--lana-slider-progress': `${pct.toFixed(2)}%` } as React.CSSProperties;
}

function buildHiresDenoiseSliderStyle(value: number): React.CSSProperties {
  const clamped = Math.min(0.65, Math.max(0.15, Number.isFinite(value) ? value : 0.35));
  const pct = ((clamped - 0.15) / 0.5) * 100;
  return { '--lana-slider-progress': `${pct.toFixed(2)}%` } as React.CSSProperties;
}

export const LanaSamplingCard: React.FC<LanaSamplingCardProps> = React.memo(
  ({
    cardSurfaceCls,
    inputSurfaceCls,
    minDim,
    maxDim,
    aspectRatio,
    width,
    height,
    steps,
    cfgScale,
    sampler,
    scheduler,
    seed,
    samplerOptions,
    schedulerOptions,
    autoUpscale,
    autoUpscaleScale,
    activeUpscalerSummary,
    hiresFixEnabled,
    hiresFixScale,
    hiresFixDenoise,
    hiresFixSteps,
    hiresUpscaleMode,
    hiresUpscaleMethodSummary,
    hasValidEsrganUpscaler = false,
    showMobileHires2xHint,
    showSageAttention = false,
    sageAttentionEnabled = true,
    sageAttentionMode = 'sage',
    sageAttentionBusy = false,
    sageAttentionDisabled = false,
    onChangeSageAttention,
    onChangeSageAttentionMode,
    initImage,
    denoise,
    widthCommitRef,
    heightCommitRef,
    stepsCommitRef,
    cfgCommitRef,
    seedCommitRef,
    hiresStepsCommitRef,
    onRestoreDefaults,
    onSelectAspectRatio,
    onCommitWidth,
    onCommitHeight,
    onChangeSteps,
    onChangeCfgScale,
    onChangeSampler,
    onChangeScheduler,
    onChangeSeed,
    onChangeAutoUpscale,
    onChangeAutoUpscaleScale,
    onChangeHiresFixEnabled,
    onChangeHiresFixScale,
    onChangeHiresFixDenoise,
    onChangeHiresFixSteps,
    onChangeHiresUpscaleMode,
    onPickInitImage,
    onChangeDenoise,
    onClearInitImage,
  }) => {
    const hiresTarget = computeHiresFixTargetSize(width, height, hiresFixScale);
    const resolvedHiresStepPreview = resolveHiresFixSteps(hiresFixSteps, steps);
    return (
      <section className={`${cardSurfaceCls} p-4 space-y-3.5 shadow-sm`}>
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="text-[12px] font-semibold text-slate-500 dark:text-slate-400 truncate">
            해상도 · 샘플링 설정
          </span>
          <button
            type="button"
            data-testid="image-restore-defaults-btn"
            onClick={onRestoreDefaults}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3 h-3 shrink-0" />
            <span>기본값 복원</span>
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {ASPECT_RATIO_PRESETS.map((r) => {
            const active = aspectRatio === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => onSelectAspectRatio(r.id)}
                className={`h-8 w-full rounded-xl text-[12px] font-semibold border flex items-center justify-center transition-colors ${
                  active
                    ? 'border-[#29B6F6] bg-[#29B6F6]/15 text-[#0EA5E9] dark:border-[#F472B6] dark:bg-[#F472B6]/18 dark:text-[#F472B6]'
                    : 'border-slate-200 dark:border-white/10 bg-[#FFFFFF] dark:bg-[#0F1117] text-slate-600 dark:text-slate-300'
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div>
            <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">가로</label>
            <NumericInput
              min={minDim}
              max={maxDim}
              roundMultiple={SD_DIM_STEP}
              fallbackOnEmpty={512}
              commitOnBlurOnly
              commitRef={widthCommitRef}
              ariaLabel="가로"
              value={width}
              onChange={onCommitWidth}
              className={`w-full h-9 px-2.5 ${inputSurfaceCls}`}
            />
          </div>
          <div>
            <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">세로</label>
            <NumericInput
              min={minDim}
              max={maxDim}
              roundMultiple={SD_DIM_STEP}
              fallbackOnEmpty={512}
              commitOnBlurOnly
              commitRef={heightCommitRef}
              ariaLabel="세로"
              value={height}
              onChange={onCommitHeight}
              className={`w-full h-9 px-2.5 ${inputSurfaceCls}`}
            />
          </div>
          <div>
            <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">스텝</label>
            <NumericInput
              min={1}
              max={150}
              fallbackOnEmpty={20}
              commitOnBlurOnly
              commitRef={stepsCommitRef}
              ariaLabel="스텝"
              value={steps}
              onChange={onChangeSteps}
              className={`w-full h-9 px-2.5 ${inputSurfaceCls}`}
            />
          </div>
          <div>
            <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">CFG Scale</label>
            <NumericInput
              min={1}
              max={30}
              allowFloat
              fallbackOnEmpty={1}
              commitOnBlurOnly
              commitRef={cfgCommitRef}
              ariaLabel="CFG Scale"
              value={cfgScale}
              onChange={onChangeCfgScale}
              className={`w-full h-9 px-2.5 ${inputSurfaceCls}`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div>
            <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">샘플러</label>
            <select
              aria-label="샘플러"
              value={sampler}
              onChange={(e) => onChangeSampler(e.target.value)}
              className={`w-full h-9 px-2.5 ${inputSurfaceCls}`}
            >
              {samplerOptions.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">스케줄러</label>
            <select
              aria-label="스케줄러"
              value={scheduler}
              onChange={(e) => onChangeScheduler(e.target.value)}
              className={`w-full h-9 px-2.5 ${inputSurfaceCls}`}
            >
              {schedulerOptions.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">시드</label>
            <div className="flex items-center gap-1">
              <NumericInput
                allowMinusOne
                min={-1}
                fallbackOnEmpty={-1}
                commitOnBlurOnly
                commitRef={seedCommitRef}
                placeholder="-1 랜덤"
                ariaLabel="시드"
                value={seed}
                onChange={onChangeSeed}
                className={`flex-1 min-w-0 h-9 px-2.5 font-mono ${inputSurfaceCls}`}
              />
              <button
                type="button"
                onClick={() => onChangeSeed(-1)}
                className="h-9 w-9 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] flex items-center justify-center shrink-0 transition-colors"
                title="랜덤 시드"
              >
                <Dices className="w-4 h-4 text-[#29B6F6] dark:text-[#F472B6]" />
              </button>
            </div>
          </div>
        </div>

        {/* Hires.fix (2-stage diffusion) Toggle + Options */}
        <div
          data-testid="generate-hires-fix-box"
          className="rounded-xl border border-slate-200 dark:border-white/10 bg-[#FFFFFF] dark:bg-[#0F1117] px-3 py-2.5 space-y-2.5 min-w-0"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Layers className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
              <span className="text-xs font-bold truncate">Hires.fix 고해상도 보정</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {hiresFixEnabled && (
                <div
                  data-testid="generate-hires-scale-group"
                  className="inline-flex rounded-xl p-0.5 bg-[#F4F9FD] dark:bg-[#181B24] border border-slate-200/80 dark:border-white/10"
                >
                  {([1.5, 2] as const).map((sc) => {
                    const active = hiresFixScale === sc;
                    return (
                      <button
                        key={sc}
                        type="button"
                        data-testid={`generate-hires-scale-${sc}`}
                        aria-pressed={active}
                        onClick={() => onChangeHiresFixScale(sc)}
                        className={`h-6 px-2.5 rounded-lg text-[12px] font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#29B6F6] text-white dark:bg-[#F472B6] dark:text-[#1F0714]'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {sc}×
                      </button>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                role="switch"
                data-testid="generate-hires-fix-toggle"
                aria-checked={hiresFixEnabled}
                aria-label="Hires.fix 고해상도 보정"
                onClick={() => onChangeHiresFixEnabled(!hiresFixEnabled)}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                  hiresFixEnabled
                    ? 'bg-[#29B6F6] dark:bg-[#F472B6]'
                    : 'bg-slate-300 dark:bg-white/20'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                    hiresFixEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {hiresFixEnabled && (
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="text-slate-500 dark:text-slate-400">보간 방식</span>
                <div
                  data-testid="generate-hires-upscale-mode-group"
                  className="inline-flex rounded-xl p-0.5 bg-[#F4F9FD] dark:bg-[#181B24] border border-slate-200/80 dark:border-white/10"
                >
                  {(
                    hasValidEsrganUpscaler
                      ? ([
                          { id: 'latent', label: '잠재 공간 고속' },
                          { id: 'esrgan', label: 'ESRGAN 픽셀' },
                        ] as const)
                      : ([{ id: 'latent', label: '잠재 공간 고속' }] as const)
                  ).map((opt) => {
                    const effectiveMode = hasValidEsrganUpscaler ? hiresUpscaleMode : 'latent';
                    const active = effectiveMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`generate-hires-upscale-mode-${opt.id}`}
                        aria-pressed={active}
                        onClick={() => onChangeHiresUpscaleMode(opt.id)}
                        className={`h-6 px-2.5 rounded-lg text-[12px] font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#29B6F6] text-white dark:bg-[#F472B6] dark:text-[#1F0714]'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="text-slate-500 dark:text-slate-400">Denoise 강도</span>
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                      {hiresFixDenoise.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={0.65}
                    step={0.05}
                    aria-label="Hires.fix Denoise 강도"
                    value={hiresFixDenoise}
                    style={buildHiresDenoiseSliderStyle(hiresFixDenoise)}
                    onChange={(e) => onChangeHiresFixDenoise(Number(e.target.value))}
                    className="lana-range-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 text-[12px] mb-1">
                    <span className="text-slate-500 dark:text-slate-400">2단계 스텝</span>
                    <span
                      data-testid="generate-hires-steps-hint"
                      className="text-[12px] text-slate-600 dark:text-slate-300"
                    >
                      {hiresFixSteps === 0
                        ? `자동 · ${resolvedHiresStepPreview}스텝`
                        : '0=자동'}
                    </span>
                  </div>
                  <NumericInput
                    min={0}
                    max={60}
                    fallbackOnEmpty={0}
                    commitOnBlurOnly
                    commitRef={hiresStepsCommitRef}
                    placeholder="자동"
                    ariaLabel="Hires.fix 2단계 스텝"
                    value={hiresFixSteps}
                    onChange={onChangeHiresFixSteps}
                    className={`w-full h-8 px-2.5 ${inputSurfaceCls}`}
                  />
                </div>
              </div>
              <p
                data-testid="generate-hires-fix-summary"
                className="text-[12px] text-slate-500 dark:text-slate-400 truncate"
              >
                {`${width}×${height} → ${hiresTarget.width}×${hiresTarget.height} · ${hiresUpscaleMethodSummary}`}
              </p>
              {showMobileHires2xHint && (
                <p
                  data-testid="generate-hires-mobile-2x-hint"
                  className="text-[12px] text-amber-600 dark:text-amber-400 leading-snug"
                >
                  모바일 고해상도는 1.5× 또는 Auto Upscale ×2가 훨씬 빠릅니다.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Auto Upscale Toggle + x2 / x4 Scale Selector */}
        <div
          data-testid="generate-auto-upscale-box"
          className="rounded-xl border border-slate-200 dark:border-white/10 bg-[#FFFFFF] dark:bg-[#0F1117] px-3 py-2.5 space-y-1.5 min-w-0"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
              <span className="text-xs font-bold truncate">Auto Upscale</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {autoUpscale && (
                <div
                  data-testid="generate-upscale-scale-group"
                  className="inline-flex rounded-xl p-0.5 bg-[#F4F9FD] dark:bg-[#181B24] border border-slate-200/80 dark:border-white/10"
                >
                  {([2, 4] as const).map((sc) => {
                    const active = autoUpscaleScale === sc;
                    return (
                      <button
                        key={sc}
                        type="button"
                        data-testid={`generate-upscale-x${sc}`}
                        aria-pressed={active}
                        onClick={() => onChangeAutoUpscaleScale(sc)}
                        className={`h-6 px-2.5 rounded-lg text-[12px] font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#29B6F6] text-white dark:bg-[#F472B6] dark:text-[#1F0714]'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        ×{sc}
                      </button>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                role="switch"
                data-testid="generate-auto-upscale-toggle"
                aria-checked={autoUpscale}
                aria-label="Auto Upscale"
                onClick={() => onChangeAutoUpscale(!autoUpscale)}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                  autoUpscale
                    ? 'bg-[#29B6F6] dark:bg-[#F472B6]'
                    : 'bg-slate-300 dark:bg-white/20'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                    autoUpscale ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
          {autoUpscale && (
            <p
              data-testid="generate-auto-upscale-summary"
              className="text-[12px] text-slate-500 dark:text-slate-400 truncate"
            >
              {activeUpscalerSummary}
            </p>
          )}
        </div>

        <p
          data-testid="generate-hires-upscale-exclusive-note"
          className="text-xs text-slate-500 dark:text-slate-400 px-1"
        >
          Hires.fix와 Auto Upscale은 중복 확대를 막기 위해 하나만 켜집니다.
        </p>

        {showSageAttention && (onChangeSageAttentionMode || onChangeSageAttention) && (() => {
          const ATTN_OPTIONS: ReadonlyArray<{
            value: 'sage' | 'sage2' | 'sage2++' | 'int8' | 'off';
            label: string;
            shortLabel: string;
          }> = [
            { value: 'sage', label: 'SageAttention · sage', shortLabel: 'sage' },
            { value: 'sage2', label: 'SageAttention 2 · sage2', shortLabel: 'sage2' },
            { value: 'sage2++', label: 'SageAttention 2++ · sage2++', shortLabel: 'sage2++' },
            { value: 'int8', label: 'INT8 Attention · int8', shortLabel: 'int8' },
            { value: 'off', label: '사용 안 함 · off', shortLabel: 'off' },
          ];
          const rawMode = (sageAttentionMode || '').trim().toLowerCase();
          const currentMode: 'sage' | 'sage2' | 'sage2++' | 'int8' | 'off' =
            rawMode === 'sage' ||
            rawMode === 'sage2' ||
            rawMode === 'sage2++' ||
            rawMode === 'int8' ||
            rawMode === 'off'
              ? rawMode
              : sageAttentionEnabled
                ? 'sage'
                : 'off';
          const selectMode = (nextMode: 'sage' | 'sage2' | 'sage2++' | 'int8' | 'off') => {
            if (onChangeSageAttentionMode) {
              onChangeSageAttentionMode(nextMode);
            } else if (onChangeSageAttention) {
              onChangeSageAttention(nextMode !== 'off');
            }
          };
          return (
            <div
              data-testid="generate-sage-attention-box"
              className="rounded-xl border border-[var(--kora-border)] bg-[var(--kora-surface)] px-3 py-2.5 space-y-2 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Zap className="w-3.5 h-3.5 text-[var(--kora-accent)] shrink-0" />
                  <span className="text-xs font-bold text-[var(--kora-text)] truncate">어텐션 가속</span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-xs font-semibold shrink-0 whitespace-nowrap ${
                      currentMode !== 'off'
                        ? 'bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)]'
                        : 'bg-black/[0.06] dark:bg-white/10 text-[var(--kora-text-muted)]'
                    }`}
                  >
                    {currentMode !== 'off' ? `ON · ${currentMode}` : 'OFF'}
                  </span>
                </div>
                <select
                  aria-label="어텐션 가속"
                  data-testid="generate-sage-attention-select"
                  value={currentMode}
                  disabled={sageAttentionBusy || sageAttentionDisabled}
                  onChange={(e) => {
                    const v = e.target.value as 'sage' | 'sage2' | 'sage2++' | 'int8' | 'off';
                    selectMode(v);
                  }}
                  className="kora-input min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[var(--kora-text)] w-full sm:w-52 disabled:opacity-50"
                >
                  {ATTN_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {ATTN_OPTIONS.map((opt) => {
                  const selected = currentMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`generate-sage-attention-opt-${opt.value}`}
                      aria-pressed={selected}
                      disabled={sageAttentionBusy || sageAttentionDisabled}
                      onClick={() => selectMode(opt.value)}
                      className={`min-h-[42px] px-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50 ${
                        selected
                          ? 'kora-btn-primary'
                          : 'kora-btn-glass text-[var(--kora-text-secondary)]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[var(--kora-text-muted)]">
                PC GPU 어텐션 가속 설정과 양방향으로 연동됩니다.
              </p>
            </div>
          );
        })()}

        {/* img2img Reference Image Picker */}
        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={onPickInitImage}
            className="h-8 px-3 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] flex items-center gap-1.5 font-semibold transition-colors"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6]" />
            <span>{initImage ? 'img2img 이미지 변경' : 'img2img 참조 이미지 선택'}</span>
          </button>
          {initImage && (
            <div className="flex items-center gap-2">
              <span className="text-[12px] text-[var(--kora-text-muted)] tabular-nums">Denoise {Number(denoise).toFixed(2)}</span>
              <input
                type="range"
                aria-label="img2img Denoise 강도"
                min={0.1}
                max={1}
                step={0.05}
                value={denoise}
                style={buildDenoiseSliderStyle(denoise)}
                onChange={(e) => onChangeDenoise(Number(e.target.value))}
                className="lana-range-slider w-24"
              />
              <button
                type="button"
                onClick={onClearInitImage}
                className="text-[#FB7185] text-[12px] font-semibold hover:underline"
              >
                해제
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }
);
