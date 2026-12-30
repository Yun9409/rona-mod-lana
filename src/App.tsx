import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellOff,
  Check,
  ChevronDown,
  Clock,
  Cpu,
  Dices,
  Download,
  Edit3,
  ExternalLink,
  Film,
  Globe,
  GripVertical,
  Images,
  Info,
  Layers,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  RonaBridgeImageGenerationSnapshot,
  RonaEngineStatusSnapshot,
  RonaGallerySearchHit,
  RonaImageBackendInfo,
  RonaImageGenerateRequest,
  RonaImageProgress,
  RonaServerModelsCatalog,
  RonaServerStatusSnapshot,
  RonaLoraInput,
  RonaLoraMetadataEntry,
  RonaSdLastRunLog,
  RonaSdLogsSnapshot,
  RonaSdModelSummary,
  RonaSdStudioSnapshot,
  RonaVideoBackendCapability,
  RonaVideoExecutionMode,
  RonaVideoGenerateResponse,
  RonaVideoInputMode,
  RonaVideoProgress,
  RonaVideoRecommendedModel,
} from './rona-sdk';
import { NumericInput, normalizeNumericDraftInput } from './components/NumericInput';
import {
  resolveLocalTaeDecodeState,
  resolveResultSeedBarState,
} from './utils/seedControl';
import type { VideoFramingState } from './components/VideoFramingControl';

const INITIAL_VIDEO_FRAMING: VideoFramingState = {
  fitMode: 'contain_pad',
  zoom: 1,
  panX: 0,
  panY: 0,
  padColor: '#000000',
  sourceWidth: 0,
  sourceHeight: 0,
};
import {
  DEFAULT_RECOMMENDED_VIDEO_MODELS,
  VIDEO_MODEL_CATALOG,
  VIDEO_SPEC_WARNING_STORAGE_KEY,
  buildVideoPresetOverrideKey,
  computeExpectedVideoSchedule,
  computeNeodragonReverseCroppedSize,
  formatVideoMetadataSummary,
  loadLocalVideoSpecWarningPref,
  loadVideoManualOverrides,
  mergeVideoPresetWithOverrides,
  resolveInitialVideoSpecWarningPref,
  resolvePreferredVideoModelPreset,
  resolveVerifiedVideoPreset,
  resolveVideoModelBadges,
  resolveVideoModelHubQuery,
  resolveVideoModelInstallInfo,
  sanitizeVideoBannerError,
  saveLocalVideoSpecWarningPref,
  saveVideoManualOverrides,
  type VideoManualOverrideFields,
} from './data/videoModels';
import { useDebouncedValue } from './hooks/useDebouncedValue';
import { useLongPressReorder } from './hooks/useLongPressReorder';
import {
  LanaPromptComposer,
  type LanaPromptDraftValues,
} from './components/LanaPromptComposer';
import { LanaSamplingCard } from './components/LanaSamplingCard';
import {
  formatSdDiagBackendHeader,
  generateBatchSeeds,
  normalizeBackendDisplayLabel,
  normalizeHiresFixStepsInput,
  normalizeMutuallyExclusiveEnhancement,
  resolveExclusiveEnhancementToggle,
  resolveHiresUpscaleModeFromSnapshot,
  resolveImageModelDefaultPreset,
  resolveLanaProgressPresentation,
  resolvePreviewAspectRatio,
  resolveSdLogDiagnosticsView,
  resolveServerDisconnectedSubError,
  shouldPollSdLogsLive,
  summarizeBackendBadge,
  toHiresFixUpscalerValue,
  type HiresUpscaleMode,
  type LanaRunStatus,
  type SdLogFrozenTimings,
} from './utils/sdLogDiagnostics';
import {
  buildLocalLoraMetaKeys,
  computeDynamicLoraSliderBounds,
  evaluateServerOntologyGuidance,
  filterEnabledPayloadLoras,
  inferModelVariantTag,
  insertAllPromptTriggers,
  isPromptTriggerIncluded,
  normalizeHtpDevices,
  normalizeLoraTriggerWords,
  normalizeModelMatchKey,
  normalizeModelVariantTag,
  resolveLoraDisplayName,
  resolveLoraMetadata,
  resolveServerPayloadLoras,
  stepLoraWeight,
  stripModelFileExtension,
  toggleHtpDeviceSelection,
  togglePromptTrigger,
  type ModelVariantTag,
} from './utils/loraHelpers';
import {
  getSamplerOptionsForBackend,
  getSchedulerOptionsForBackend,
} from './utils/samplingOptions';
import {
  DEFAULT_LANA_PREFIX_PRESETS,
  LANA_LAST_PREFIX_KEY,
  LANA_PER_MODEL_PROMPTS_KEY,
  LANA_PREFIX_PRESETS_KEY,
  loadLastPrefixState,
  loadLocalPerModelPrompts,
  loadLocalPrefixPresets,
  mergePerModelPromptMaps,
  mergePrefixPresets,
  resolveModelPromptKey,
  resolveModelSwitchTargetState,
  resolveRestoredModelPromptState,
  saveLastPrefixState,
  saveLocalPerModelPrompts,
  saveLocalPrefixPresets,
  upsertModelPromptState,
  type LanaLastPrefixState,
  type LanaPerModelPromptState,
  type LanaPrefixPreset,
} from './utils/promptStateStore';
import {
  SD_DIM_STEP,
  applyAspectRatioPreset,
  computeLinkedDimensions,
  detectAspectRatioPreset,
  type AspectRatioPresetId,
} from './utils/aspectRatio';
import aronaRibbonIcon from './assets/lana-ribbon-arona.png';
import planaRibbonIcon from './assets/lana-ribbon-plana.png';
import moduleManifest from '../manifest.json';

const LazyLanaPromptPresetsCard = React.lazy(
  () => import('./components/LanaPromptPresetsCard')
);

type StudioTab = 'generate' | 'presets_lora' | 'engine';
type StudioMode = 'image' | 'video';

// 영상 모드 잠정 중단·아카이브 플래그 (향후 재활성화 시 true로 전환)
export const VIDEO_MODE_ENABLED = false;

const LazyVideoFramingControl = VIDEO_MODE_ENABLED
  ? React.lazy(() =>
      import('./components/VideoFramingControl').then((m) => ({
        default: m.VideoFramingControl,
      }))
    )
  : null;
const LazyVideoFramingLivePreview = VIDEO_MODE_ENABLED
  ? React.lazy(() =>
      import('./components/VideoFramingControl').then((m) => ({
        default: m.VideoFramingLivePreview,
      }))
    )
  : null;
const LazyVideoModelRecommendations = VIDEO_MODE_ENABLED
  ? React.lazy(() =>
      import('./components/VideoModelRecommendations').then((m) => ({
        default: m.VideoModelRecommendations,
      }))
    )
  : null;

const ONTOLOGY_ADVICE_STORAGE_KEY = 'lana_ontology_advice_enabled_v1';

const VIDEO_ASPECT_PRESETS = [
  { id: '16:9', label: '16:9', width: 832, height: 480 },
  { id: '9:16', label: '9:16', width: 480, height: 832 },
  { id: '1:1', label: '1:1', width: 640, height: 640 },
  { id: '4:3', label: '4:3', width: 768, height: 576 },
  { id: '3:4', label: '3:4', width: 576, height: 768 },
] as const;

interface PromptPreset {
  id: string;
  name: string;
  prefix: string;
  suffix?: string;
  negative: string;
  builtin?: boolean;
}

const DEFAULT_PRESETS: PromptPreset[] = [
  {
    id: 'illustrious-hq',
    name: '애니 고화질 · Illustrious',
    prefix: 'masterpiece, best quality, newest, absurdres, highres, very aesthetic',
    negative: 'lowres, bad anatomy, bad hands, text, error, worst quality, low quality, jpeg artifacts, blurry',
    builtin: true,
  },
  {
    id: 'cinematic-light',
    name: '시네마틱 라이팅',
    prefix: 'masterpiece, best quality, cinematic lighting, volumetric lighting, detailed background, depth of field',
    negative: 'lowres, worst quality, low quality, flat lighting, watermark, signature',
    builtin: true,
  },
  {
    id: 'clean-portrait',
    name: '선명한 캐릭터 포트레이트',
    prefix: 'masterpiece, best quality, solo, upper body, expressive eyes, intricate details',
    negative: 'lowres, bad hands, extra digits, deformed, blurry',
    builtin: true,
  },
];

const LANA_MIN_DIM = 64;
const LANA_MAX_DIM = 4096;

function getWaitingEngineLabel(accelerator?: string): string {
  const acc = (accelerator || 'auto').toLowerCase();
  if (acc === 'hexagon' || acc === 'npu') return '로컬 이미지 엔진 대기 중 · Hexagon NPU';
  if (acc === 'opencl') return '로컬 이미지 엔진 대기 중 · OpenCL';
  if (acc === 'vulkan') return '로컬 이미지 엔진 대기 중 · Vulkan';
  if (acc === 'cpu') return '로컬 이미지 엔진 대기 중 · CPU';
  return '로컬 이미지 엔진 대기 중';
}

const TRI_STATES = [
  { id: 'default', label: '기본' },
  { id: 'on', label: '켬' },
  { id: 'off', label: '끔' },
] as const;

const LORA_EXT_META_STORAGE_KEY = 'lana_lora_meta_ext_v1';
const PER_MODEL_SETTINGS_STORAGE_KEY = 'lana_per_model_settings_v1';
const STUDIO_PERSIST_STORAGE_KEY = 'lana_studio_persist_v1';

interface LanaStudioPersistMirror {
  imageBackend?: 'sd' | 'server';
  selectedModelId?: string;
  serverSelectedModelId?: string;
  serverSelectedVaeId?: string;
  serverSelectedClipLId?: string;
  serverSelectedClipGId?: string;
  serverSelectedT5xxlId?: string;
  serverSelectedLlmEncoderId?: string;
  localUpscalerModel?: string;
  serverUpscalerModel?: string;
  autoUpscale?: boolean;
  autoUpscaleScale?: 2 | 4;
  hiresFixEnabled?: boolean;
  hiresFixScale?: 1.5 | 2;
  hiresFixDenoise?: number;
  hiresFixSteps?: number;
  hiresUpscaleMode?: HiresUpscaleMode;
  updatedAt?: string;
}

interface LanaPerModelSettingSet {
  prompt?: string;
  promptPrefixId: string;
  promptPrefixText: string;
  activeLoras: RonaLoraInput[];
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  negativePrompt: string;
  hiresFixEnabled?: boolean;
  hiresFixScale?: 1.5 | 2;
  hiresFixDenoise?: number;
  hiresFixSteps?: number;
  hiresUpscaleMode?: HiresUpscaleMode;
  updatedAt: string;
}

function resolveActiveModelSettingsKey(snap?: RonaSdStudioSnapshot | null): string {
  if (!snap) return '';
  return resolveModelPromptKey(snap);
}

function toEpochMs(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const parsed = Date.parse(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function normalizeHostWorkStateToLanaSet(
  raw: Record<string, unknown> | null | undefined,
  fallbackSnap: RonaSdStudioSnapshot
): LanaPerModelSettingSet | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawLoras = Array.isArray(raw.loras)
    ? raw.loras
    : Array.isArray(raw.activeLoras)
      ? raw.activeLoras
      : fallbackSnap.activeLoras;
  const activeLoras: RonaLoraInput[] = Array.isArray(rawLoras)
    ? rawLoras
        .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
        .map((l) => ({
          id: typeof l.id === 'string' ? l.id : String(l.name || l.path || ''),
          name: typeof l.name === 'string' ? l.name : '',
          ...(typeof l.path === 'string' && l.path
            ? { path: l.path }
            : typeof l.filePath === 'string' && l.filePath
              ? { path: l.filePath }
              : {}),
          weight: typeof l.weight === 'number' && Number.isFinite(l.weight) ? l.weight : 0.8,
          enabled: l.enabled !== false,
        }))
        .filter((l) => Boolean(l.id))
    : [];
  const hiresObj =
    raw.hiresFix && typeof raw.hiresFix === 'object'
      ? (raw.hiresFix as Record<string, unknown>)
      : null;
  const hiresEnabled =
    typeof raw.hiresFixEnabled === 'boolean'
      ? raw.hiresFixEnabled
      : hiresObj?.enabled === 'on';
  const hiresScaleRaw =
    raw.hiresFixScale !== undefined ? raw.hiresFixScale : hiresObj?.scale;
  const hiresDenoiseRaw =
    typeof raw.hiresFixDenoise === 'number'
      ? raw.hiresFixDenoise
      : typeof hiresObj?.denoisingStrength === 'number'
        ? hiresObj.denoisingStrength
        : undefined;
  const hiresStepsRaw =
    typeof raw.hiresFixSteps === 'number'
      ? raw.hiresFixSteps
      : typeof hiresObj?.steps === 'number'
        ? hiresObj.steps
        : undefined;
  const hiresUpscalerRaw =
    typeof raw.hiresUpscaleMode === 'string'
      ? raw.hiresUpscaleMode
      : typeof hiresObj?.upscaler === 'string'
        ? hiresObj.upscaler
        : '';
  const hiresUpscaleMode: HiresUpscaleMode =
    /^(esrgan|model)$/i.test(hiresUpscalerRaw.trim()) ? 'esrgan' : 'latent';
  return {
    prompt: typeof raw.prompt === 'string' ? raw.prompt : fallbackSnap.prompt || '',
    promptPrefixId: typeof raw.promptPrefixId === 'string' ? raw.promptPrefixId : '',
    promptPrefixText: typeof raw.promptPrefixText === 'string' ? raw.promptPrefixText : '',
    activeLoras,
    width:
      typeof raw.width === 'number' && Number.isFinite(raw.width)
        ? raw.width
        : fallbackSnap.width || 832,
    height:
      typeof raw.height === 'number' && Number.isFinite(raw.height)
        ? raw.height
        : fallbackSnap.height || 1216,
    steps:
      typeof raw.steps === 'number' && Number.isFinite(raw.steps)
        ? raw.steps
        : fallbackSnap.steps || 24,
    cfgScale:
      typeof raw.cfgScale === 'number' && Number.isFinite(raw.cfgScale)
        ? raw.cfgScale
        : fallbackSnap.cfgScale || 6.0,
    sampler:
      typeof raw.sampler === 'string' && raw.sampler
        ? raw.sampler
        : fallbackSnap.sampler || 'default',
    scheduler:
      typeof raw.scheduler === 'string' && raw.scheduler
        ? raw.scheduler
        : fallbackSnap.scheduler || 'default',
    negativePrompt:
      typeof raw.negativePrompt === 'string'
        ? raw.negativePrompt
        : fallbackSnap.negativePrompt || '',
    hiresFixEnabled: Boolean(hiresEnabled),
    hiresFixScale: hiresScaleRaw === 2 ? 2 : 1.5,
    hiresFixDenoise:
      typeof hiresDenoiseRaw === 'number' && Number.isFinite(hiresDenoiseRaw)
        ? Math.min(0.65, Math.max(0.15, hiresDenoiseRaw))
        : 0.35,
    hiresFixSteps: normalizeHiresFixStepsInput(hiresStepsRaw),
    hiresUpscaleMode,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
        ? raw.updatedAt.trim()
        : new Date().toISOString(),
  };
}

function buildPerModelSettingSetFromSnap(snap: RonaSdStudioSnapshot): LanaPerModelSettingSet {
  return {
    prompt: typeof snap.prompt === 'string' ? snap.prompt : '',
    promptPrefixId: typeof snap.promptPrefixId === 'string' ? snap.promptPrefixId : '',
    promptPrefixText: typeof snap.promptPrefixText === 'string' ? snap.promptPrefixText : '',
    activeLoras: Array.isArray(snap.activeLoras)
      ? snap.activeLoras.map((l) => ({ ...l }))
      : [],
    width: typeof snap.width === 'number' && Number.isFinite(snap.width) ? snap.width : 832,
    height: typeof snap.height === 'number' && Number.isFinite(snap.height) ? snap.height : 1216,
    steps: typeof snap.steps === 'number' && Number.isFinite(snap.steps) ? snap.steps : 24,
    cfgScale: typeof snap.cfgScale === 'number' && Number.isFinite(snap.cfgScale) ? snap.cfgScale : 6.0,
    sampler: typeof snap.sampler === 'string' && snap.sampler ? snap.sampler : 'default',
    scheduler: typeof snap.scheduler === 'string' && snap.scheduler ? snap.scheduler : 'default',
    negativePrompt: typeof snap.negativePrompt === 'string' ? snap.negativePrompt : '',
    hiresFixEnabled: Boolean(snap.hiresFixEnabled),
    hiresFixScale: snap.hiresFixScale === 2 ? 2 : 1.5,
    hiresFixDenoise:
      typeof snap.hiresFixDenoise === 'number' && Number.isFinite(snap.hiresFixDenoise)
        ? Math.min(0.65, Math.max(0.15, snap.hiresFixDenoise))
        : 0.35,
    hiresFixSteps: normalizeHiresFixStepsInput(snap.hiresFixSteps),
    hiresUpscaleMode: resolveHiresUpscaleModeFromSnapshot(snap),
    updatedAt: new Date().toISOString(),
  };
}

function buildSliderProgressStyle(value: number, min: number, max: number): React.CSSProperties {
  const span = max - min;
  const clamped = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  const pct = span > 0 ? ((clamped - min) / span) * 100 : 0;
  return {
    '--lana-slider-progress': `${pct.toFixed(2)}%`,
  } as React.CSSProperties;
}

const LiveElapsedText: React.FC<{
  active: boolean;
  startedAt: number | null;
  reportedElapsedMs?: number;
}> = React.memo(({ active, startedAt, reportedElapsedMs }) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!active || startedAt === null) return;
    let timer: number | null = null;
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const start = () => {
      if (document.visibilityState === 'hidden') return;
      setNowMs(Date.now());
      if (timer === null) {
        timer = window.setInterval(() => {
          setNowMs(Date.now());
        }, 500);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stop();
      else start();
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [active, startedAt]);

  const wallMs = startedAt !== null ? Math.max(0, nowMs - startedAt) : 0;
  const effectiveMs =
    typeof reportedElapsedMs === 'number' && reportedElapsedMs > wallMs
      ? reportedElapsedMs
      : wallMs;
  return <>{`총 ${(effectiveMs / 1000).toFixed(1)}초`}</>;
});

const LanaRibbonMark: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <img
    src={planaRibbonIcon}
    alt=""
    draggable={false}
    aria-hidden="true"
    className={`${className} shrink-0 object-contain select-none`}
  />
);

const LanaSdLogViewer: React.FC<{
  progress: (RonaImageProgress | RonaVideoProgress) | null;
  generating: boolean;
  runStatus: LanaRunStatus;
  runId: number;
  completedElapsedMs?: number | null;
  hasCompletedResult?: boolean;
  defaultOpen?: boolean;
  title?: string;
  hideCollapsedStatus?: boolean;
}> = React.memo(
  ({
    progress,
    generating,
    runStatus,
    runId,
    completedElapsedMs,
    hasCompletedResult,
    defaultOpen = false,
    title = '엔진 진단 로그',
    hideCollapsedStatus = false,
  }) => {
    const [open, setOpen] = useState(Boolean(defaultOpen));
    useEffect(() => {
      if (defaultOpen) setOpen(true);
    }, [defaultOpen]);
    const [mode, setMode] = useState<'live' | 'last'>('live');
    const [snap, setSnap] = useState<RonaSdLogsSnapshot | null>(null);
    const [lastRun, setLastRun] = useState<RonaSdLastRunLog | null>(null);
    const [copied, setCopied] = useState(false);
    const [capturedTimings, setCapturedTimings] = useState<SdLogFrozenTimings | null>(null);
    const [frozenTimings, setFrozenTimings] = useState<SdLogFrozenTimings | null>(null);
    const prevRunIdRef = useRef(runId);
    const prevGeneratingRef = useRef(generating);
    const latestRunTimingsRef = useRef<SdLogFrozenTimings>({
      stageTeMs: 0,
      stageDitMs: 0,
      stageHiresMs: 0,
      stageVaeMs: 0,
      stageUpscaleMs: 0,
    });
    const runEpochRef = useRef(0);
    const terminalRef = useRef(false);

    const isActivelyRunning = Boolean(generating && runStatus === 'running');
    terminalRef.current = !isActivelyRunning && runStatus !== 'idle';

    // Reset cached diagnostics & DiT timings immediately when a new run starts
    useEffect(() => {
      if (runId !== prevRunIdRef.current) {
        prevRunIdRef.current = runId;
        runEpochRef.current += 1;
        latestRunTimingsRef.current = {
          stageTeMs: 0,
          stageDitMs: 0,
          stageHiresMs: 0,
          stageVaeMs: 0,
          stageUpscaleMs: 0,
        };
        setCapturedTimings(null);
        setFrozenTimings(null);
        setSnap(null);
      }
    }, [runId]);

    // Capture live stage timings monotonically during an active run (never let Auto Upscale zero out VAE)
    useEffect(() => {
      if (!isActivelyRunning) return;
      const p = progress as (RonaImageProgress | RonaVideoProgress) & {
        stageHiresMs?: number;
        hiresMs?: number;
        stageUpscaleMs?: number;
        upscaleMs?: number;
      } | null;
      const prev = latestRunTimingsRef.current;
      const te = Math.max(prev.stageTeMs || 0, typeof p?.stageTeMs === 'number' && p.stageTeMs > 0 ? p.stageTeMs : 0);
      const dit = Math.max(prev.stageDitMs || 0, typeof p?.stageDitMs === 'number' && p.stageDitMs > 0 ? p.stageDitMs : 0);
      const rawHires = typeof p?.stageHiresMs === 'number' && p.stageHiresMs > 0 ? p.stageHiresMs : (typeof p?.hiresMs === 'number' && p.hiresMs > 0 ? p.hiresMs : 0);
      const hires = Math.max(prev.stageHiresMs || 0, rawHires);
      const vae = Math.max(prev.stageVaeMs || 0, typeof p?.stageVaeMs === 'number' && p.stageVaeMs > 0 ? p.stageVaeMs : 0);
      const rawUpscale = typeof p?.stageUpscaleMs === 'number' && p.stageUpscaleMs > 0 ? p.stageUpscaleMs : (typeof p?.upscaleMs === 'number' && p.upscaleMs > 0 ? p.upscaleMs : 0);
      const upscale = Math.max(prev.stageUpscaleMs || 0, rawUpscale);
      if (
        te !== prev.stageTeMs ||
        dit !== prev.stageDitMs ||
        hires !== (prev.stageHiresMs || 0) ||
        vae !== prev.stageVaeMs ||
        upscale !== (prev.stageUpscaleMs || 0)
      ) {
        const nextCaptured: SdLogFrozenTimings = {
          stageTeMs: te,
          stageDitMs: dit,
          stageHiresMs: hires,
          stageVaeMs: vae,
          stageUpscaleMs: upscale,
        };
        latestRunTimingsRef.current = nextCaptured;
        setCapturedTimings(nextCaptured);
      }
    }, [isActivelyRunning, progress]);

    // Freeze timings immediately upon transition from running -> done / error / cancelled
    useEffect(() => {
      if (prevGeneratingRef.current && !isActivelyRunning) {
        const snapshotEpoch = runEpochRef.current;
        const captured = { ...latestRunTimingsRef.current };
        setFrozenTimings(captured);
        // One-shot log text refresh ONLY if user has panel open; never let it flip status back to running
        if (open) {
          window.rona?.models
            .getSdLogs?.({ includeLogs: true, maxLogLines: 140 })
            .then((s) => {
              if (!s || runEpochRef.current !== snapshotEpoch) return;
              setSnap(s);
              const sHires = s.stageHiresMs || s.hiresMs || 0;
              const sUpscale = s.stageUpscaleMs || s.upscaleMs || 0;
              setFrozenTimings((prev) => ({
                stageTeMs: Math.max(prev?.stageTeMs || 0, latestRunTimingsRef.current.stageTeMs || 0, s.stageTeMs || 0),
                stageDitMs: Math.max(prev?.stageDitMs || 0, latestRunTimingsRef.current.stageDitMs || 0, s.stageDitMs || 0),
                stageHiresMs: Math.max(prev?.stageHiresMs || 0, latestRunTimingsRef.current.stageHiresMs || 0, sHires),
                stageVaeMs: Math.max(prev?.stageVaeMs || 0, latestRunTimingsRef.current.stageVaeMs || 0, s.stageVaeMs || 0),
                stageUpscaleMs: Math.max(prev?.stageUpscaleMs || 0, latestRunTimingsRef.current.stageUpscaleMs || 0, sUpscale),
              }));
            })
            .catch(() => undefined);
        }
      }
      prevGeneratingRef.current = isActivelyRunning;
    }, [isActivelyRunning, open]);

    useEffect(() => {
      if (!open) return;
      const reg = window.rona?.navigation?.registerBackHandler;
      if (!reg) return;
      return reg(() => {
        setOpen(false);
        return true;
      });
    }, [open]);

    useEffect(() => {
      if (!open || mode !== 'live') return;
      const shouldPoll = shouldPollSdLogsLive(open, mode, generating, runStatus);
      const snapshotEpoch = runEpochRef.current;
      let active = true;
      let timer: number | null = null;
      const poll = () => {
        window.rona?.models
          .getSdLogs?.({ includeLogs: true, maxLogLines: 140 })
          .then((s) => {
            if (!active || !s || runEpochRef.current !== snapshotEpoch) return;
            // Guard: if client already transitioned to terminal state, ignore late running poll snapshots
            if (shouldPoll && terminalRef.current) return;
            setSnap(s);
            if (!terminalRef.current) {
              const sHires = s.stageHiresMs || s.hiresMs || 0;
              const sUpscale = s.stageUpscaleMs || s.upscaleMs || 0;
              const nextMerged: SdLogFrozenTimings = {
                stageTeMs: Math.max(latestRunTimingsRef.current.stageTeMs, s.stageTeMs || 0),
                stageDitMs: Math.max(latestRunTimingsRef.current.stageDitMs, s.stageDitMs || 0),
                stageHiresMs: Math.max(latestRunTimingsRef.current.stageHiresMs || 0, sHires),
                stageVaeMs: Math.max(latestRunTimingsRef.current.stageVaeMs, s.stageVaeMs || 0),
                stageUpscaleMs: Math.max(latestRunTimingsRef.current.stageUpscaleMs || 0, sUpscale),
              };
              latestRunTimingsRef.current = nextMerged;
              setCapturedTimings(nextMerged);
            }
          })
          .catch(() => undefined);
      };
      const stop = () => {
        if (timer !== null) {
          window.clearInterval(timer);
          timer = null;
        }
      };
      if (!shouldPoll) {
        // Single one-shot read when viewing logs after completion (no polling interval!)
        poll();
        return () => {
          active = false;
        };
      }
      const start = () => {
        if (document.visibilityState === 'hidden') return;
        poll();
        if (timer === null) {
          timer = window.setInterval(poll, 1200);
        }
      };
      const onVisibility = () => {
        if (document.visibilityState === 'hidden') stop();
        else start();
      };
      start();
      document.addEventListener('visibilitychange', onVisibility);
      return () => {
        active = false;
        document.removeEventListener('visibilitychange', onVisibility);
        stop();
      };
    }, [open, mode, generating, runStatus, runId]);

    useEffect(() => {
      if (!open) {
        setLastRun(null);
      }
    }, [open]);

    useEffect(() => {
      if (!open || mode !== 'last' || lastRun !== null) return;
      const reader = window.rona?.models.readLastSdLog;
      if (!reader) {
        setLastRun({ ok: false, exists: false, path: '', content: '' });
        return;
      }
      let cancelled = false;
      reader()
        .then((r) => {
          if (!cancelled) setLastRun(r);
        })
        .catch(() => {
          if (!cancelled) setLastRun({ ok: false, exists: false, path: '', content: '' });
        });
      return () => {
        cancelled = true;
      };
    }, [open, mode, lastRun]);

    const openLast = useCallback(() => {
      setMode('last');
      setOpen(true);
      const reader = window.rona?.models.readLastSdLog;
      if (!reader) {
        setLastRun({ ok: false, exists: false, path: '', content: '' });
        return;
      }
      reader()
        .then((r) => setLastRun(r))
        .catch(() => setLastRun({ ok: false, exists: false, path: '', content: '' }));
    }, []);

    const buildText = (s: RonaSdLogsSnapshot | null, lr: RonaSdLastRunLog | null, m: 'live' | 'last') => {
      const out: string[] = [];
      if (s) {
        const sTe = Math.max(s.stageTeMs || 0, frozenTimings?.stageTeMs || 0, latestRunTimingsRef.current.stageTeMs || 0);
        const sDit = Math.max(s.stageDitMs || 0, frozenTimings?.stageDitMs || 0, latestRunTimingsRef.current.stageDitMs || 0);
        const sHires = Math.max(s.stageHiresMs || s.hiresMs || 0, frozenTimings?.stageHiresMs || 0, latestRunTimingsRef.current.stageHiresMs || 0);
        const sVae = Math.max(s.stageVaeMs || 0, frozenTimings?.stageVaeMs || 0, latestRunTimingsRef.current.stageVaeMs || 0);
        const sUpscale = Math.max(s.stageUpscaleMs || s.upscaleMs || 0, frozenTimings?.stageUpscaleMs || 0, latestRunTimingsRef.current.stageUpscaleMs || 0);
        const timingFields = [
          `TE=${sTe}ms`,
          `DiT=${sDit}ms`,
          ...(sHires > 0 ? [`Hires=${sHires}ms`] : []),
          `VAE=${sVae}ms`,
          ...(sUpscale > 0 ? [`Upscale=${sUpscale}ms`] : []),
        ].join(' ');
        const pollInfo =
          s.lastPollHttpStatus !== undefined || s.lastPollError
            ? `poll=HTTP ${s.lastPollHttpStatus} ${s.lastPollError || ''}`.trim()
            : 'poll=-';
        out.push(
          `backend=${s.backendKind} ${s.backend}`.trim(),
          `cli=${s.cliArgsSummary}`,
          `alive=${s.alive} exit=${s.exitCode} stage=${s.stage} stageElapsedMs=${s.stageElapsedMs}`,
          `lastLogAgeMs=${s.lastLogAgeMs} ${pollInfo}`.trim(),
          `timing ${timingFields}`
        );
        if (s.fallbackReason) out.push(`fallback=${s.fallbackReason}`);
        if (s.crashReason) out.push(`crash=${s.crashReason}`);
      }
      if (m === 'last' && lr) out.push(`--- ${lr.path} ---`, lr.content);
      else if (s) out.push('--- logs ---', s.fullLogs || s.recentLogs || s.logTail || '');
      return out.join('\n');
    };

    const handleCopy = async () => {
      let s = snap;
      let lr = lastRun;
      try {
        if (mode === 'live') {
          s = (await window.rona?.models.getSdLogs?.({ includeLogs: true, maxLogLines: 160 })) ?? s;
        } else if (!lr) {
          lr = (await window.rona?.models.readLastSdLog?.()) ?? null;
        }
      } catch {
        // use cached snapshot
      }
      const text = buildText(s, lr, mode);
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
        } catch {
          // ignore
        }
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
      void window.rona?.ui.toast('SD 로그를 복사했습니다.').catch(() => undefined);
    };

    const [liveTickMs, setLiveTickMs] = useState(0);
    useEffect(() => {
      if (!isActivelyRunning) {
        setLiveTickMs(0);
        return;
      }
      const startTs = Date.now();
      let timer: number | null = null;
      const stop = () => {
        if (timer !== null) {
          window.clearInterval(timer);
          timer = null;
        }
      };
      const start = () => {
        if (document.visibilityState === 'hidden') return;
        setLiveTickMs(Date.now() - startTs);
        if (timer === null) {
          timer = window.setInterval(() => setLiveTickMs(Date.now() - startTs), 500);
        }
      };
      const onVisibility = () => {
        if (document.visibilityState === 'hidden') stop();
        else start();
      };
      start();
      document.addEventListener('visibilitychange', onVisibility);
      return () => {
        document.removeEventListener('visibilitychange', onVisibility);
        stop();
      };
    }, [isActivelyRunning, runId]);

    const diag = resolveSdLogDiagnosticsView({
      runStatus,
      generating,
      progress,
      snap,
      frozenTimings: frozenTimings ?? capturedTimings,
      liveTickMs,
      completedElapsedMs,
      hasCompletedResult,
    });
    const statusLine = diag.statusLine;
    const btnCls =
      'h-8 w-full px-2 rounded-lg border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-[12px] font-semibold flex items-center justify-center whitespace-nowrap min-w-0 transition-colors';

    return (
      <details
        className="rounded-xl bg-[#FFFFFF] dark:bg-[#0F1117] border border-slate-200/70 dark:border-white/10 px-3 py-2 text-[12px] font-mono text-slate-500 dark:text-slate-400"
        open={open}
        onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      >
        <summary className="cursor-pointer select-none font-semibold flex items-center justify-between gap-2 min-w-0 hover:text-[#0EA5E9] dark:hover:text-[#F472B6]">
          <span className="shrink-0">
            {title}
            {!hideCollapsedStatus && diag.isRunning ? ' · 생성 중' : ''}
          </span>
          {(!hideCollapsedStatus || open) && statusLine && (
            <span className="min-w-0 truncate text-[12px] opacity-80">{statusLine}</span>
          )}
        </summary>
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMode('live');
                setOpen(true);
              }}
              className={btnCls}
            >
              <span className="truncate">실시간 로그</span>
            </button>
            <button type="button" onClick={() => void handleCopy()} className={btnCls}>
              <span className="truncate">{copied ? '복사됨' : '로그 복사'}</span>
            </button>
            <button type="button" onClick={openLast} className={btnCls}>
              <span className="truncate">직전 로그</span>
            </button>
          </div>
          {open && (
            <div className="space-y-1.5">
              {mode === 'live' && snap && (
                <div className="space-y-0.5 break-words">
                  <div className="font-semibold text-[#0EA5E9] dark:text-[#F472B6]">
                    {formatSdDiagBackendHeader(snap.backendKind, snap.backend)}
                  </div>
                  {snap.cliArgsSummary && <div>{snap.cliArgsSummary}</div>}
                  {(diag.timingBadges.length > 0 || (diag.isRunning && diag.stageLabel)) && (
                    <div
                      data-testid="sd-log-timing-badges"
                      className="flex flex-wrap items-center gap-1 pt-0.5"
                    >
                      {diag.isRunning && diag.stageLabel && (
                        <span className="px-1.5 py-0.5 rounded-md bg-[#29B6F6]/15 text-[#0284C7] dark:bg-[#F472B6]/18 dark:text-[#F472B6] font-semibold">
                          {diag.stageLabel} {(diag.stageMs / 1000).toFixed(1)}s
                        </span>
                      )}
                      {diag.timingBadges.map((badge) => (
                        <span
                          key={badge.key}
                          className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300"
                        >
                          {badge.text}
                        </span>
                      ))}
                    </div>
                  )}
                  {(snap.crashReason || snap.fallbackReason || snap.lastPollError) && (
                    <div className="text-amber-600 dark:text-amber-300">
                      {snap.crashReason || snap.fallbackReason || snap.lastPollError}
                    </div>
                  )}
                </div>
              )}
              {mode === 'last' && lastRun?.path && <div className="opacity-70 break-all">{lastRun.path}</div>}
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-900/[0.05] dark:bg-black/30 p-2 text-[12px] leading-snug">
                {mode === 'live'
                  ? snap?.fullLogs || snap?.recentLogs || (window.rona?.models.getSdLogs ? '로그 대기 중...' : '호스트 앱을 업데이트해야 로그를 볼 수 있습니다')
                  : lastRun
                    ? lastRun.exists
                      ? lastRun.content
                      : '저장된 직전 로그가 없습니다'
                    : '불러오는 중...'}
              </pre>
            </div>
          )}
        </div>
      </details>
    );
  }
);

export const App: React.FC = () => {
  const [tab, setTab] = useState<StudioTab>('generate');
  const [studioMode, setStudioMode] = useState<StudioMode>('image');
  const activeStudioMode: StudioMode = VIDEO_MODE_ENABLED ? studioMode : 'image';
  const [studio, setStudio] = useState<RonaSdStudioSnapshot | null>(null);
  const [isDesktopHost, setIsDesktopHost] = useState<boolean>(false);
  const [engineStatus, setEngineStatus] = useState<RonaEngineStatusSnapshot | null>(null);
  const [backends, setBackends] = useState<RonaImageBackendInfo[]>([]);
  const [serverModels, setServerModels] = useState<RonaServerModelsCatalog | null>(null);
  const [serverStatus, setServerStatus] = useState<RonaServerStatusSnapshot | null>(null);
  const [loadingServerModels, setLoadingServerModels] = useState(false);
  const [serverLoraPick, setServerLoraPick] = useState('');
  const [ontologyAdviceEnabled, setOntologyAdviceEnabled] = useState(true);
  const [ontologyAdviceSaving, setOntologyAdviceSaving] = useState(false);

  // PC Server Checkpoint GGUF Quantization & INT8 Dequantization State
  const [pcConvertPanelOpen, setPcConvertPanelOpen] = useState(false);
  const [pcConvertGrade, setPcConvertGrade] = useState<'q8_0' | 'q6_K' | 'q4_K_M' | 'q4_0'>('q8_0');
  const [pcConvertDeleteSource, setPcConvertDeleteSource] = useState(false);
  const [pcConvertStarting, setPcConvertStarting] = useState(false);
  const [pcConvertJob, setPcConvertJob] = useState<{
    id: string;
    status: string;
    stage: string;
    stageLabel: string;
    percent: number;
    message: string;
    weightType: string;
    sourceDisplayName: string;
    sourceFileName: string;
    usedInt8Preprocess: boolean;
    outputModelId: string;
    outputFileName: string;
    sourceDeleted: boolean;
    error: string | null;
  } | null>(null);
  const handledPcConvertDoneRef = useRef<string>('');

  // Unified Video Mode State (local / server / external_api, T2V & I2V)
  const [videoExecMode, setVideoExecMode] = useState<RonaVideoExecutionMode>('local');
  const [videoInputMode, setVideoInputMode] = useState<RonaVideoInputMode>('t2v');
  const [videoModelPreset, setVideoModelPreset] = useState<string>('neodragon');
  const [videoPrompt, setVideoPrompt] = useState('');
  const [videoNegativePrompt, setVideoNegativePrompt] = useState(
    'lowres, blurry, flicker, watermark, distorted motion'
  );
  const [videoWidth, setVideoWidth] = useState(512);
  const [videoHeight, setVideoHeight] = useState(320);
  const [videoDurationSec, setVideoDurationSec] = useState(1);
  const [videoFps, setVideoFps] = useState(8);
  const [videoSteps, setVideoSteps] = useState(3);
  const [videoCfgScale, setVideoCfgScale] = useState(1.0);
  const [videoSeed, setVideoSeed] = useState(-1);
  const [videoManualOverrides, setVideoManualOverrides] = useState<
    Record<string, VideoManualOverrideFields>
  >(() => (VIDEO_MODE_ENABLED ? loadVideoManualOverrides() : {}));
  const [videoInputModeManual, setVideoInputModeManual] = useState(false);
  const [installingVideoBundleKey, setInstallingVideoBundleKey] = useState<string | null>(null);
  const prevVideoInstalledSetRef = useRef<Set<string>>(new Set());
  const [videoInitImage, setVideoInitImage] = useState('');
  const [videoFraming, setVideoFraming] = useState<VideoFramingState>(INITIAL_VIDEO_FRAMING);
  const [videoExternalUrl, setVideoExternalUrl] = useState('');
  const [videoExternalModel, setVideoExternalModel] = useState('');
  const [videoCapabilities, setVideoCapabilities] = useState<RonaVideoBackendCapability[]>([]);
  const [videoCapsReady, setVideoCapsReady] = useState(false);
  const [inlineDownloadModelKey, setInlineDownloadModelKey] = useState<string | null>(null);
  const videoDownloadListRef = useRef<HTMLDivElement | null>(null);
  const [videoRecommendedModels, setVideoRecommendedModels] = useState<
    RonaVideoRecommendedModel[]
  >([...DEFAULT_RECOMMENDED_VIDEO_MODELS]);
  const [videoSpecWarningEnabled, setVideoSpecWarningEnabled] = useState<boolean>(
    () => (VIDEO_MODE_ENABLED ? loadLocalVideoSpecWarningPref() ?? true : true)
  );
  const [videoSubmitting, setVideoSubmitting] = useState(false);
  const [videoGenStartedAt, setVideoGenStartedAt] = useState(0);
  const [videoProgress, setVideoProgress] = useState<RonaVideoProgress | null>(null);
  const [videoResult, setVideoResult] = useState<RonaVideoGenerateResponse | null>(null);
  const [videoSaving, setVideoSaving] = useState(false);
  const videoWidthCommitRef = useRef<(() => number) | null>(null);
  const videoHeightCommitRef = useRef<(() => number) | null>(null);
  const videoDurationCommitRef = useRef<(() => number) | null>(null);
  const videoFpsCommitRef = useRef<(() => number) | null>(null);
  const videoStepsCommitRef = useRef<(() => number) | null>(null);
  const videoCfgCommitRef = useRef<(() => number) | null>(null);
  const videoSeedCommitRef = useRef<(() => number) | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);
  const [videoStatusNotice, setVideoStatusNotice] = useState<{
    tone: 'info' | 'warning';
    text: string;
  } | null>(null);

  // Image Search Modal
  const [imageSearchOpen, setImageSearchOpen] = useState(false);
  const [imageSearchQuery, setImageSearchQuery] = useState('');
  const [imageSearchBusy, setImageSearchBusy] = useState(false);
  const [imageSearchResults, setImageSearchResults] = useState<RonaGallerySearchHit[]>([]);
  const [imageSearchHint, setImageSearchHint] = useState<string>('');

  // Generation Inputs
  const [prompt, setPrompt] = useState('masterpiece, best quality, 1girl, solo, soft smile, detailed eyes');
  const [negativePrompt, setNegativePrompt] = useState(
    'lowres, bad anatomy, bad hands, worst quality, low quality, blurry'
  );
  const [promptPrefixId, setPromptPrefixId] = useState<string>('');
  const [promptPrefixText, setPromptPrefixText] = useState<string>('');
  const [promptSuffixText, setPromptSuffixText] = useState<string>('');
  const promptSuffixRef = useRef<string>('');
  promptSuffixRef.current = promptSuffixText;
  const [promptSyncVersion, setPromptSyncVersion] = useState(0);
  const [prefixPresets, setPrefixPresets] = useState<LanaPrefixPreset[]>(() => {
    const local = loadLocalPrefixPresets();
    return local.length > 0 ? local : DEFAULT_LANA_PREFIX_PRESETS.map((p) => ({ ...p }));
  });
  const [width, setWidth] = useState(832);
  const [height, setHeight] = useState(1216);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioPresetId>(() =>
    detectAspectRatioPreset(832, 1216)
  );
  const [steps, setSteps] = useState(24);
  const [cfgScale, setCfgScale] = useState(6.0);
  const [sampler, setSampler] = useState('euler_a');
  const [scheduler, setScheduler] = useState('karras');
  const [seed, setSeed] = useState(-1);
  const [clipSkip, setClipSkip] = useState<number>(-1);
  const [vaeTileSize, setVaeTileSize] = useState<number>(0);
  const [autoUpscale, setAutoUpscale] = useState<boolean>(false);
  const [autoUpscaleScale, setAutoUpscaleScale] = useState<2 | 4>(2);
  const [hiresFixEnabled, setHiresFixEnabled] = useState<boolean>(false);
  const [hiresFixScale, setHiresFixScale] = useState<1.5 | 2>(1.5);
  const [hiresFixDenoise, setHiresFixDenoise] = useState<number>(0.35);
  const [hiresFixSteps, setHiresFixSteps] = useState<number>(0);
  const [hiresUpscaleMode, setHiresUpscaleMode] = useState<HiresUpscaleMode>('latent');
  const [hiresUpscalerModel, setHiresUpscalerModel] = useState<string>('');
  const [hiresTileSize, setHiresTileSize] = useState<number>(128);
  const [sageAttentionEnabled, setSageAttentionEnabled] = useState<boolean>(true);
  const [sageAttentionMode, setSageAttentionMode] = useState<string>('sage');
  const [sageAttentionBusy, setSageAttentionBusy] = useState<boolean>(false);
  const [restartingLocalEngine, setRestartingLocalEngine] = useState<boolean>(false);
  const [upscalerActionBusy, setUpscalerActionBusy] = useState<string | null>(null);
  const [appliedFlowShift, setAppliedFlowShift] = useState<number | undefined>(undefined);
  const [appliedDistilledGuidance, setAppliedDistilledGuidance] = useState<number | undefined>(undefined);
  const [initImage, setInitImage] = useState<string>('');
  const [denoise, setDenoise] = useState(0.65);

  // Presets & LoRA
  const [presets, setPresets] = useState<PromptPreset[]>(DEFAULT_PRESETS);
  const [loraPickerOpen, setLoraPickerOpen] = useState(false);
  const [newLoraInput, setNewLoraInput] = useState('');
  const [newLoraWeightInput, setNewLoraWeightInput] = useState('1.0');
  const [loraExtMetaMap, setLoraExtMetaMap] = useState<Record<string, RonaLoraMetadataEntry>>({});
  const [loraWeightDrafts, setLoraWeightDrafts] = useState<Record<string, number>>({});
  const loraWeightDraftsRef = useRef<Record<string, number>>({});
  loraWeightDraftsRef.current = loraWeightDrafts;

  const [editingLoraMetaId, setEditingLoraMetaId] = useState<string | null>(null);
  const [editLoraDisplayName, setEditLoraDisplayName] = useState('');
  const [editLoraTriggersText, setEditLoraTriggersText] = useState('');
  const [editLoraRecStrength, setEditLoraRecStrength] = useState('');
  const [editLoraBaseModel, setEditLoraBaseModel] = useState('');
  const [editLoraVariant, setEditLoraVariant] = useState<'' | ModelVariantTag>('');
  const [editLoraSourceUrl, setEditLoraSourceUrl] = useState('');
  const [editLoraNotes, setEditLoraNotes] = useState('');

  // Model Picker Sheet
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelPickerSearch, setModelPickerSearch] = useState('');
  const [loraPickerSearch, setLoraPickerSearch] = useState('');
  const debouncedModelPickerSearch = useDebouncedValue(modelPickerSearch, 100);
  const debouncedLoraPickerSearch = useDebouncedValue(loraPickerSearch, 100);
  const [addingModelKind, setAddingModelKind] = useState<'checkpoint' | 'dit'>('checkpoint');
  const [newModelName, setNewModelName] = useState('');
  const [newModelPath, setNewModelPath] = useState('');
  const [newVaePath, setNewVaePath] = useState('');
  const [newT5Path, setNewT5Path] = useState('');
  const [newClipLPath, setNewClipLPath] = useState('');

  // Active Generation Progress & Elapsed Timing (isolated in LiveElapsedText to avoid root re-renders)
  const [generating, setGenerating] = useState(false);
  const [genRunStatus, setGenRunStatus] = useState<LanaRunStatus>('idle');
  const [genRunId, setGenRunId] = useState<number>(0);
  const [videoRunStatus, setVideoRunStatus] = useState<LanaRunStatus>('idle');
  const [videoRunId, setVideoRunId] = useState<number>(0);
  const [genStartedAt, setGenStartedAt] = useState<number | null>(null);
  const [progress, setProgress] = useState<RonaImageProgress | null>(null);
  const highWaterPercentRef = useRef<number>(0);
  const activeRunHiresFixRef = useRef<boolean>(false);
  const activeGenStartTsRef = useRef<number>(0);
  const detachedPollTimerRef = useRef<number | null>(null);
  const detachedPollCleanupRef = useRef<(() => void) | null>(null);
  const detachedPollSeqRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const loadStudioSeqRef = useRef<number>(0);
  const consumedLaunchPayloadRef = useRef<boolean>(false);
  const localGeneratingRef = useRef<boolean>(false);
  const legacyPerModelMigratedRef = useRef<boolean>(false);
  const [batchCount, setBatchCount] = useState<number>(1);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    completed: number;
  } | null>(null);
  const [previewNaturalSize, setPreviewNaturalSize] = useState<{
    src: string;
    width: number;
    height: number;
  } | null>(null);
  const [latestResult, setLatestResult] = useState<{
    id?: string;
    dataUrl: string;
    seed: number;
    wasRandomSeed?: boolean;
    model: string;
    backend: string;
    accelerator?: string;
    elapsedMs: number;
    width?: number;
    height?: number;
    timingSummary?: string;
  } | null>(null);
  const [recentResults, setRecentResults] = useState<
    Array<{
      id: string;
      dataUrl: string;
      seed: number;
      wasRandomSeed?: boolean;
      model: string;
      backend: string;
      elapsedMs: number;
      width?: number;
      height?: number;
      timingSummary?: string;
    }>
  >([]);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [studioDiagViewerOpen, setStudioDiagViewerOpen] = useState(false);

  const studioRef = useRef<RonaSdStudioSnapshot | null>(null);
  studioRef.current = studio;

  const lanaTabHistoryRef = useRef<StudioTab[]>(['generate']);
  const switchStudioTab = useCallback((next: StudioTab) => {
    const live = latestPromptValuesRef.current;
    setPrompt(live.prompt);
    setNegativePrompt(live.negativePrompt);
    setPromptPrefixId(live.promptPrefixId);
    setPromptPrefixText(live.promptPrefixText);
    setTab((prev) => {
      if (prev !== next) {
        const stack = lanaTabHistoryRef.current;
        if (next === 'generate') {
          lanaTabHistoryRef.current = ['generate'];
        } else if (stack[stack.length - 1] !== next) {
          lanaTabHistoryRef.current = [...stack.slice(-6), next];
        }
      }
      return next;
    });
  }, []);

  const lanaBackStateRef = useRef({
    imageSearchOpen: false,
    modelPickerOpen: false,
    loraPickerOpen: false,
    editingLoraMeta: false,
    tab: 'generate' as StudioTab,
  });
  lanaBackStateRef.current = {
    imageSearchOpen,
    modelPickerOpen,
    loraPickerOpen,
    editingLoraMeta: Boolean(editingLoraMetaId),
    tab,
  };

  useEffect(() => {
    const reg = window.rona?.navigation?.registerBackHandler;
    if (!reg) return;
    return reg(() => {
      const s = lanaBackStateRef.current;
      if (s.imageSearchOpen) {
        setImageSearchOpen(false);
        return true;
      }
      if (s.modelPickerOpen) {
        setModelPickerOpen(false);
        return true;
      }
      if (s.editingLoraMeta) {
        setEditingLoraMetaId(null);
        return true;
      }
      if (s.loraPickerOpen) {
        setLoraPickerOpen(false);
        return true;
      }
      if (s.tab !== 'generate') {
        const stack = lanaTabHistoryRef.current;
        if (stack.length > 1) {
          const nextStack = stack.slice(0, -1);
          lanaTabHistoryRef.current = nextStack;
          setTab(nextStack[nextStack.length - 1] || 'generate');
        } else {
          lanaTabHistoryRef.current = ['generate'];
          setTab('generate');
        }
        return true;
      }
      return false;
    });
  }, []);

  const widthCommitRef = useRef<(() => number) | null>(null);
  const heightCommitRef = useRef<(() => number) | null>(null);
  const stepsCommitRef = useRef<(() => number) | null>(null);
  const cfgCommitRef = useRef<(() => number) | null>(null);
  const seedCommitRef = useRef<(() => number) | null>(null);
  const hiresStepsCommitRef = useRef<(() => number) | null>(null);
  const batchCountCommitRef = useRef<(() => number) | null>(null);
  const lastGeneratedSeedRef = useRef<number | null>(null);
  const cancelRequestedRef = useRef(false);
  const promptSaveTimerRef = useRef<number | null>(null);
  const negativePromptSaveTimerRef = useRef<number | null>(null);
  const prefixSaveTimerRef = useRef<number | null>(null);
  const persistPromptTimerRef = useRef<number | null>(null);
  const perModelSettingsRef = useRef<Record<string, LanaPerModelSettingSet>>({});
  const perModelPromptsRef = useRef<Record<string, LanaPerModelPromptState>>(
    loadLocalPerModelPrompts()
  );
  const latestPromptValuesRef = useRef({
    prompt,
    negativePrompt,
    promptPrefixId,
    promptPrefixText,
  });

  const persistCurrentModelPromptState = useCallback(
    (
      override?: Partial<{
        prompt: string;
        negativePrompt: string;
        promptPrefixId: string;
        promptPrefixText: string;
      }>,
      explicitModelKey?: string
    ) => {
      const modelKey = (explicitModelKey || resolveActiveModelSettingsKey(studioRef.current)).trim();
      const merged = {
        ...latestPromptValuesRef.current,
        ...(override || {}),
      };
      latestPromptValuesRef.current = merged;
      const now = Date.now();
      if (modelKey) {
        const nextPromptsMap = upsertModelPromptState(
          perModelPromptsRef.current,
          modelKey,
          merged,
          now
        );
        perModelPromptsRef.current = nextPromptsMap;
        saveLocalPerModelPrompts(nextPromptsMap);
        void window.rona?.storage
          .set(LANA_PER_MODEL_PROMPTS_KEY, nextPromptsMap)
          .catch(() => undefined);
        const existingSet = perModelSettingsRef.current[modelKey];
        const nextSet: LanaPerModelSettingSet = {
          ...(existingSet || buildPerModelSettingSetFromSnap(studioRef.current || ({} as RonaSdStudioSnapshot))),
          prompt: merged.prompt,
          negativePrompt: merged.negativePrompt,
          promptPrefixId: merged.promptPrefixId,
          promptPrefixText: merged.promptPrefixText,
          updatedAt: new Date(now).toISOString(),
        };
        perModelSettingsRef.current = {
          ...perModelSettingsRef.current,
          [modelKey]: nextSet,
        };
        void window.rona?.storage
          .set(PER_MODEL_SETTINGS_STORAGE_KEY, perModelSettingsRef.current)
          .catch(() => undefined);
        void window.rona?.images
          .updateStudioState({
            sdPerModelSettings: { [modelKey]: nextSet },
          })
          .catch(() => undefined);
      }
      const lastPrefix: LanaLastPrefixState = {
        modelKey,
        promptPrefixId: merged.promptPrefixId,
        promptPrefixText: merged.promptPrefixText,
        updatedAt: now,
      };
      saveLastPrefixState(lastPrefix);
      void window.rona?.storage.set(LANA_LAST_PREFIX_KEY, lastPrefix).catch(() => undefined);
    },
    []
  );

  const persistPrefixPresets = useCallback((nextPresets: LanaPrefixPreset[]) => {
    setPrefixPresets(nextPresets);
    saveLocalPrefixPresets(nextPresets);
    void window.rona?.storage.set(LANA_PREFIX_PRESETS_KEY, nextPresets).catch(() => undefined);
    void window.rona?.images
      .updateStudioState({ promptPrefixPresets: nextPresets })
      .catch(() => undefined);
  }, []);

  const savePerModelSettingSet = useCallback(
    (modelKey: string, setVal: LanaPerModelSettingSet) => {
      const cleanKey = (modelKey || '').trim();
      if (!cleanKey) return;
      const entryPayload: LanaPerModelSettingSet = {
        ...setVal,
        activeLoras: Array.isArray(setVal.activeLoras)
          ? setVal.activeLoras.map((l) => ({ ...l }))
          : [],
        updatedAt: new Date().toISOString(),
      };
      const nextMap: Record<string, LanaPerModelSettingSet> = {
        ...perModelSettingsRef.current,
        [cleanKey]: entryPayload,
      };
      perModelSettingsRef.current = nextMap;
      void window.rona?.storage
        .set(PER_MODEL_SETTINGS_STORAGE_KEY, nextMap)
        .catch(() => undefined);
      void window.rona?.images
        .updateStudioState({
          sdPerModelSettings: { [cleanKey]: entryPayload },
        })
        .catch(() => undefined);
      if (
        typeof setVal.prompt === 'string' ||
        typeof setVal.negativePrompt === 'string' ||
        typeof setVal.promptPrefixText === 'string'
      ) {
        const nextPromptsMap = upsertModelPromptState(perModelPromptsRef.current, cleanKey, {
          prompt:
            typeof setVal.prompt === 'string'
              ? setVal.prompt
              : perModelPromptsRef.current[cleanKey]?.prompt ?? latestPromptValuesRef.current.prompt,
          negativePrompt: setVal.negativePrompt ?? '',
          promptPrefixId: setVal.promptPrefixId ?? '',
          promptPrefixText: setVal.promptPrefixText ?? '',
        });
        perModelPromptsRef.current = nextPromptsMap;
        saveLocalPerModelPrompts(nextPromptsMap);
        void window.rona?.storage
          .set(LANA_PER_MODEL_PROMPTS_KEY, nextPromptsMap)
          .catch(() => undefined);
      }
    },
    []
  );

  const hydrateStudioInputs = useCallback((snap: RonaSdStudioSnapshot) => {
    if (promptSaveTimerRef.current !== null) {
      window.clearTimeout(promptSaveTimerRef.current);
      promptSaveTimerRef.current = null;
    }
    if (negativePromptSaveTimerRef.current !== null) {
      window.clearTimeout(negativePromptSaveTimerRef.current);
      negativePromptSaveTimerRef.current = null;
    }
    if (prefixSaveTimerRef.current !== null) {
      window.clearTimeout(prefixSaveTimerRef.current);
      prefixSaveTimerRef.current = null;
    }
    if (persistPromptTimerRef.current !== null) {
      window.clearTimeout(persistPromptTimerRef.current);
      persistPromptTimerRef.current = null;
    }
    const nextW = snap.width || 832;
    const nextH = snap.height || 1216;
    setWidth(nextW);
    setHeight(nextH);
    setAspectRatio(detectAspectRatioPreset(nextW, nextH));
    setSteps(snap.steps || 24);
    setCfgScale(snap.cfgScale ?? 6.0);
    setSampler(snap.sampler || 'default');
    setScheduler(snap.scheduler || 'default');
    setSeed(snap.seed ?? -1);
    setClipSkip(typeof snap.clipSkip === 'number' && Number.isFinite(snap.clipSkip) ? snap.clipSkip : -1);
    setVaeTileSize(
      typeof snap.vaeTileSize === 'number' && Number.isFinite(snap.vaeTileSize) && snap.vaeTileSize >= 64
        ? snap.vaeTileSize
        : 0
    );
    const normEnh = normalizeMutuallyExclusiveEnhancement(
      Boolean(snap.hiresFixEnabled),
      Boolean(snap.autoUpscale)
    );
    setAutoUpscale(normEnh.autoUpscale);
    setAutoUpscaleScale(snap.autoUpscaleScale === 4 ? 4 : 2);
    setHiresFixEnabled(normEnh.hiresFixEnabled);
    setHiresFixScale(snap.hiresFixScale === 2 ? 2 : 1.5);
    setHiresFixDenoise(
      typeof snap.hiresFixDenoise === 'number' && Number.isFinite(snap.hiresFixDenoise)
        ? Math.min(0.65, Math.max(0.15, snap.hiresFixDenoise))
        : 0.35
    );
    setHiresFixSteps(normalizeHiresFixStepsInput(snap.hiresFixSteps));
    setHiresUpscaleMode(resolveHiresUpscaleModeFromSnapshot(snap));
    setHiresUpscalerModel(typeof snap.hiresUpscalerModel === 'string' ? snap.hiresUpscalerModel : '');
    setHiresTileSize(
      typeof snap.hiresTileSize === 'number' && Number.isFinite(snap.hiresTileSize) && snap.hiresTileSize >= 32
        ? Math.round(snap.hiresTileSize)
        : 128
    );
    if (typeof snap.sageAttentionEnabled === 'boolean') {
      setSageAttentionEnabled(snap.sageAttentionEnabled);
    }
    if (typeof snap.sageAttentionMode === 'string' && snap.sageAttentionMode.trim()) {
      setSageAttentionMode(snap.sageAttentionMode.trim());
    }
    const nextPrompt =
      typeof snap.prompt === 'string' ? snap.prompt : latestPromptValuesRef.current.prompt;
    const nextPrefixId = typeof snap.promptPrefixId === 'string' ? snap.promptPrefixId : '';
    const nextPrefixText = typeof snap.promptPrefixText === 'string' ? snap.promptPrefixText : '';
    const nextSuffixText = typeof snap.promptSuffixText === 'string' ? snap.promptSuffixText : '';
    const nextNeg =
      typeof snap.negativePrompt === 'string'
        ? snap.negativePrompt
        : latestPromptValuesRef.current.negativePrompt;
    latestPromptValuesRef.current = {
      prompt: nextPrompt,
      negativePrompt: nextNeg,
      promptPrefixId: nextPrefixId,
      promptPrefixText: nextPrefixText,
    };
    setPrompt(nextPrompt);
    setPromptPrefixId(nextPrefixId);
    setPromptPrefixText(nextPrefixText);
    promptSuffixRef.current = nextSuffixText;
    setPromptSuffixText(nextSuffixText);
    setNegativePrompt(nextNeg);
    setPromptSyncVersion((v) => v + 1);
    if (typeof snap.denoisingStrength === 'number' && Number.isFinite(snap.denoisingStrength)) {
      setDenoise(snap.denoisingStrength);
    }
  }, []);

  const schedulePromptSave = useCallback((nextPrompt: string) => {
    if (promptSaveTimerRef.current !== null) {
      window.clearTimeout(promptSaveTimerRef.current);
    }
    promptSaveTimerRef.current = window.setTimeout(() => {
      promptSaveTimerRef.current = null;
      void window.rona?.images.updateStudioState({ prompt: nextPrompt }).catch(() => undefined);
    }, 250);
  }, []);

  const scheduleNegativePromptSave = useCallback((nextNegativePrompt: string) => {
    if (negativePromptSaveTimerRef.current !== null) {
      window.clearTimeout(negativePromptSaveTimerRef.current);
    }
    negativePromptSaveTimerRef.current = window.setTimeout(() => {
      negativePromptSaveTimerRef.current = null;
      void window.rona?.images
        .updateStudioState({ negativePrompt: nextNegativePrompt })
        .catch(() => undefined);
    }, 250);
  }, []);

  const schedulePrefixHostSave = useCallback((nextPrefixId: string, nextPrefixText: string) => {
    if (prefixSaveTimerRef.current !== null) {
      window.clearTimeout(prefixSaveTimerRef.current);
    }
    prefixSaveTimerRef.current = window.setTimeout(() => {
      prefixSaveTimerRef.current = null;
      void window.rona?.images
        .updateStudioState({
          promptPrefixId: nextPrefixId,
          promptPrefixText: nextPrefixText,
        })
        .catch(() => undefined);
    }, 250);
  }, []);

  const schedulePersistModelPromptState = useCallback(() => {
    if (persistPromptTimerRef.current !== null) {
      window.clearTimeout(persistPromptTimerRef.current);
    }
    persistPromptTimerRef.current = window.setTimeout(() => {
      persistPromptTimerRef.current = null;
      persistCurrentModelPromptState(latestPromptValuesRef.current);
    }, 150);
  }, [persistCurrentModelPromptState]);

  const clearPendingPromptSave = useCallback(() => {
    if (promptSaveTimerRef.current !== null) {
      window.clearTimeout(promptSaveTimerRef.current);
      promptSaveTimerRef.current = null;
    }
    if (negativePromptSaveTimerRef.current !== null) {
      window.clearTimeout(negativePromptSaveTimerRef.current);
      negativePromptSaveTimerRef.current = null;
    }
    if (prefixSaveTimerRef.current !== null) {
      window.clearTimeout(prefixSaveTimerRef.current);
      prefixSaveTimerRef.current = null;
    }
    if (persistPromptTimerRef.current !== null) {
      window.clearTimeout(persistPromptTimerRef.current);
      persistPromptTimerRef.current = null;
    }
  }, []);

  const mutatingStudioRef = useRef(0);
  const studioPersistRef = useRef<LanaStudioPersistMirror>({});

  const saveStudioPersistMirror = useCallback((nextSnap: RonaSdStudioSnapshot) => {
    const isServer = nextSnap.imageBackend === 'server';
    const prev = studioPersistRef.current;
    const next: LanaStudioPersistMirror = {
      ...prev,
      imageBackend: isServer ? 'server' : 'sd',
      selectedModelId: nextSnap.selectedModelId || prev.selectedModelId || '',
      serverSelectedModelId:
        typeof nextSnap.serverSelectedModelId === 'string'
          ? nextSnap.serverSelectedModelId
          : prev.serverSelectedModelId || '',
      serverSelectedVaeId:
        typeof nextSnap.serverSelectedVaeId === 'string'
          ? nextSnap.serverSelectedVaeId
          : prev.serverSelectedVaeId || '',
      serverSelectedClipLId:
        typeof nextSnap.serverSelectedClipLId === 'string'
          ? nextSnap.serverSelectedClipLId
          : prev.serverSelectedClipLId || '',
      serverSelectedClipGId:
        typeof nextSnap.serverSelectedClipGId === 'string'
          ? nextSnap.serverSelectedClipGId
          : prev.serverSelectedClipGId || '',
      serverSelectedT5xxlId:
        typeof nextSnap.serverSelectedT5xxlId === 'string'
          ? nextSnap.serverSelectedT5xxlId
          : prev.serverSelectedT5xxlId || '',
      serverSelectedLlmEncoderId:
        typeof nextSnap.serverSelectedLlmEncoderId === 'string'
          ? nextSnap.serverSelectedLlmEncoderId
          : prev.serverSelectedLlmEncoderId || '',
      ...(isServer
        ? {
            serverUpscalerModel:
              typeof nextSnap.hiresUpscalerModel === 'string' ? nextSnap.hiresUpscalerModel : '',
          }
        : {
            localUpscalerModel:
              typeof nextSnap.hiresUpscalerModel === 'string' ? nextSnap.hiresUpscalerModel : '',
          }),
      ...normalizeMutuallyExclusiveEnhancement(
        Boolean(nextSnap.hiresFixEnabled),
        Boolean(nextSnap.autoUpscale)
      ),
      autoUpscaleScale: nextSnap.autoUpscaleScale === 4 ? 4 : 2,
      hiresFixScale: nextSnap.hiresFixScale === 2 ? 2 : 1.5,
      hiresFixDenoise:
        typeof nextSnap.hiresFixDenoise === 'number' && Number.isFinite(nextSnap.hiresFixDenoise)
          ? Math.min(0.65, Math.max(0.15, nextSnap.hiresFixDenoise))
          : 0.35,
      hiresFixSteps: normalizeHiresFixStepsInput(nextSnap.hiresFixSteps),
      hiresUpscaleMode: resolveHiresUpscaleModeFromSnapshot(nextSnap),
      updatedAt: new Date().toISOString(),
    };
    studioPersistRef.current = next;
    void window.rona?.storage.set(STUDIO_PERSIST_STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const applyRecoveredGenerationResult = useCallback(
    (res: NonNullable<RonaBridgeImageGenerationSnapshot['result']>, fallbackPrompt?: string) => {
      if (!res?.dataUrl) return;
      if (typeof res.seed === 'number' && Number.isFinite(res.seed) && res.seed > 0) {
        lastGeneratedSeedRef.current = Math.floor(res.seed);
      }
      const entryId = res.galleryItemId || `lana-res-${Date.now()}-${res.seed}`;
      const normalized = {
        id: entryId,
        dataUrl: res.dataUrl,
        seed: res.seed,
        model: res.model,
        backend: res.backend,
        elapsedMs: res.elapsedMs,
        ...(typeof res.width === 'number' ? { width: res.width } : {}),
        ...(typeof res.height === 'number' ? { height: res.height } : {}),
        ...(res.timingSummary ? { timingSummary: res.timingSummary } : {}),
        prompt: fallbackPrompt,
      };
      setLatestResult((prev) => (prev && prev.id === entryId ? prev : normalized));
      setRecentResults((prev) => {
        if (prev.some((x) => x.id === entryId || x.dataUrl === res.dataUrl)) return prev;
        return [normalized, ...prev].slice(0, 20);
      });
    },
    []
  );

  const stopDetachedGenPoll = useCallback(() => {
    detachedPollSeqRef.current += 1;
    if (detachedPollCleanupRef.current) {
      const cleanup = detachedPollCleanupRef.current;
      detachedPollCleanupRef.current = null;
      cleanup();
    }
    if (detachedPollTimerRef.current !== null) {
      window.clearInterval(detachedPollTimerRef.current);
      detachedPollTimerRef.current = null;
    }
  }, []);

  const applyDetachedProgress = useCallback(
    (activeGen: RonaBridgeImageGenerationSnapshot) => {
      const startTs =
        typeof activeGen.startedAt === 'number' && activeGen.startedAt > 0
          ? activeGen.startedAt
          : activeGenStartTsRef.current || Date.now();
      activeGenStartTsRef.current = startTs;
      setGenStartedAt(startTs);
      setGenRunStatus('running');
      setGenerating(true);
      if (typeof activeGen.batchTotal === 'number' && activeGen.batchTotal > 1) {
        setBatchProgress({
          current: typeof activeGen.batchIndex === 'number' && activeGen.batchIndex >= 1 ? activeGen.batchIndex : 1,
          total: activeGen.batchTotal,
          completed: typeof activeGen.batchCompleted === 'number' ? activeGen.batchCompleted : 0,
        });
      }
      const rawProg = (activeGen.progress || {}) as unknown as RonaImageProgress;
      const resolved = resolveLanaProgressPresentation(rawProg, startTs, {
        hiresFixEnabled: activeRunHiresFixRef.current,
        highWaterPercent: highWaterPercentRef.current,
      });
      highWaterPercentRef.current = resolved.percent;
      setProgress((prev) => ({
        ...prev,
        ...rawProg,
        phase: resolved.phaseLabel || activeGen.label || '이미지 생성 중...',
        step: resolved.step,
        totalSteps: resolved.totalSteps || rawProg.totalSteps,
        percent: resolved.percent,
        previewDataUrl: rawProg.previewDataUrl ?? prev?.previewDataUrl,
      }));
      if (activeGen.result?.dataUrl) {
        applyRecoveredGenerationResult(activeGen.result, activeGen.prompt);
      }
    },
    [applyRecoveredGenerationResult]
  );

  const reconcileActiveGenerationState = useCallback(
    (candidate: RonaBridgeImageGenerationSnapshot | null | undefined) => {
      if (localGeneratingRef.current) return;
      if (!candidate) return;
      if (candidate.active) {
        applyDetachedProgress(candidate);
        if (detachedPollTimerRef.current !== null || detachedPollCleanupRef.current !== null) return;
        const pollSeq = ++detachedPollSeqRef.current;
        let pollInFlight = false;
        const poll = () => {
          if (!isMountedRef.current || localGeneratingRef.current || pollSeq !== detachedPollSeqRef.current) {
            stopDetachedGenPoll();
            return;
          }
          if (document.visibilityState === 'hidden') return;
          if (pollInFlight) return;
          pollInFlight = true;
          void window.rona?.images
            .getGenerationState?.()
            .then((latest) => {
              if (!isMountedRef.current || localGeneratingRef.current || pollSeq !== detachedPollSeqRef.current) {
                return;
              }
              if (!latest || !latest.active) {
                stopDetachedGenPoll();
                highWaterPercentRef.current = 0;
                activeRunHiresFixRef.current = false;
                setGenerating(false);
                setGenStartedAt(null);
                setProgress(null);
                setBatchProgress(null);
                if (latest?.result?.dataUrl) {
                  applyRecoveredGenerationResult(latest.result, latest.prompt);
                  setGenRunStatus(latest.error ? 'cancelled' : 'done');
                } else if (latest?.error) {
                  const isCancel = /중단|abort|cancel/i.test(latest.error);
                  setGenRunStatus(isCancel ? 'cancelled' : 'error');
                  if (!isCancel) {
                    setNotice({ kind: 'error', text: latest.error });
                  }
                } else {
                  setGenRunStatus('done');
                }
                return;
              }
              applyDetachedProgress(latest);
            })
            .catch(() => undefined)
            .finally(() => {
              pollInFlight = false;
            });
        };
        const stop = () => {
          if (detachedPollTimerRef.current !== null) {
            window.clearInterval(detachedPollTimerRef.current);
            detachedPollTimerRef.current = null;
          }
        };
        const start = (runImmediately = false) => {
          if (!isMountedRef.current || localGeneratingRef.current || pollSeq !== detachedPollSeqRef.current) {
            stopDetachedGenPoll();
            return;
          }
          if (document.visibilityState === 'hidden') return;
          if (runImmediately) poll();
          if (detachedPollTimerRef.current === null && pollSeq === detachedPollSeqRef.current) {
            detachedPollTimerRef.current = window.setInterval(poll, 1200);
          }
        };
        const onVisibility = () => {
          if (document.visibilityState === 'hidden') stop();
          else start(true);
        };
        detachedPollCleanupRef.current = () => {
          document.removeEventListener('visibilitychange', onVisibility);
          stop();
        };
        document.addEventListener('visibilitychange', onVisibility);
        start(false);
        return;
      }
      if (
        candidate.result?.dataUrl &&
        typeof candidate.finishedAt === 'number' &&
        Date.now() - candidate.finishedAt < 120_000
      ) {
        applyRecoveredGenerationResult(candidate.result, candidate.prompt);
      }
    },
    [applyDetachedProgress, applyRecoveredGenerationResult, stopDetachedGenPoll]
  );

  const loadStudioAll = useCallback(
    async (hydrateInputs = false) => {
      if (!window.rona) return;
      if (
        !hydrateInputs &&
        (mutatingStudioRef.current > 0 ||
          promptSaveTimerRef.current !== null ||
          negativePromptSaveTimerRef.current !== null ||
          prefixSaveTimerRef.current !== null ||
          persistPromptTimerRef.current !== null)
      ) {
        return;
      }
      const loadSeq = ++loadStudioSeqRef.current;
      const pickSettled = <T,>(res: PromiseSettledResult<T>, fallback: T): T =>
        res.status === 'fulfilled' ? res.value : fallback;
      try {
        // 1단계: 서버/환경 정보, 현재 생성 상태, 스튜디오 상태를 우선 복원 (지연·실패 호출과 격리)
        const [infoRes, liveActiveGenRes, rawSnapRes] = await Promise.allSettled([
          window.rona.info.get(),
          window.rona.images.getGenerationState?.() ?? Promise.resolve(null),
          window.rona.images.getStudioState(),
        ]);
        if (!isMountedRef.current || loadSeq !== loadStudioSeqRef.current) return;
        const info = pickSettled(infoRes, null);
        const liveActiveGen = pickSettled(liveActiveGenRes, null);
        const rawSnap = pickSettled(rawSnapRes, null);

        if (info?.theme) {
          document.documentElement.classList.toggle('dark', info.theme === 'dark');
        }
        if (info?.palette === 'arona' || info?.palette === 'plana') {
          document.documentElement.dataset.palette = info.palette;
        }
        const detectedDesktop = Boolean(
          info?.isDesktop || rawSnap?.isDesktop || (info?.platform && info.platform !== 'android')
        );
        if (info || rawSnap) {
          setIsDesktopHost(detectedDesktop);
        }

        // 진행 중인 생성 작업이 감지되면 모델·LoRA 목록 조회를 기다리지 않고 즉시 상태를 복원합니다.
        const earlyActiveGen =
          liveActiveGen?.active
            ? liveActiveGen
            : rawSnap?.activeGeneration?.active
              ? rawSnap.activeGeneration
              : null;
        if (earlyActiveGen) {
          reconcileActiveGenerationState(earlyActiveGen);
        }

        // 2단계: 모델 상태·백엔드·로컬 저장소 등 부가 데이터를 Promise.allSettled로 개별 격리 조회
        const [
          stRes,
          bksRes,
          savedPresetsRes,
          savedDraftRes,
          savedLoraExtRes,
          savedPerModelMapRes,
          savedStudioPersistRes,
          savedPrefixPresetsRes,
          savedPerModelPromptsRes,
          savedLastPrefixRes,
          savedOntologyPrefRes,
          savedVideoSpecWarningPrefRes,
          videoCapsRes,
        ] = await Promise.allSettled([
          window.rona.models.getStatus(),
          window.rona.images.listBackends(),
          window.rona.storage.get<PromptPreset[]>('lana_presets_v1'),
          window.rona.storage.get<{ prompt?: string; negativePrompt?: string }>('lana_draft_v1'),
          window.rona.storage.get<Record<string, RonaLoraMetadataEntry>>(LORA_EXT_META_STORAGE_KEY),
          window.rona.storage.get<Record<string, LanaPerModelSettingSet>>(PER_MODEL_SETTINGS_STORAGE_KEY),
          window.rona.storage.get<LanaStudioPersistMirror>(STUDIO_PERSIST_STORAGE_KEY),
          window.rona.storage.get<LanaPrefixPreset[]>(LANA_PREFIX_PRESETS_KEY),
          window.rona.storage.get<Record<string, LanaPerModelPromptState>>(LANA_PER_MODEL_PROMPTS_KEY),
          window.rona.storage.get<LanaLastPrefixState>(LANA_LAST_PREFIX_KEY),
          window.rona.storage.get<boolean>(ONTOLOGY_ADVICE_STORAGE_KEY),
          VIDEO_MODE_ENABLED
            ? window.rona.storage.get<boolean>(VIDEO_SPEC_WARNING_STORAGE_KEY)
            : Promise.resolve(null),
          VIDEO_MODE_ENABLED
            ? window.rona.videos?.getCapabilities?.() ?? Promise.resolve(null)
            : Promise.resolve(null),
        ]);
        const st = pickSettled(stRes, null);
        const bks = pickSettled(bksRes, null);
        const savedPresets = pickSettled(savedPresetsRes, null);
        const savedDraft = pickSettled(savedDraftRes, null);
        const savedLoraExt = pickSettled(savedLoraExtRes, null);
        const savedPerModelMap = pickSettled(savedPerModelMapRes, null);
        const savedStudioPersist = pickSettled(savedStudioPersistRes, null);
        const savedPrefixPresets = pickSettled(savedPrefixPresetsRes, null);
        const savedPerModelPrompts = pickSettled(savedPerModelPromptsRes, null);
        const savedLastPrefix = pickSettled(savedLastPrefixRes, null);
        const savedOntologyPref = pickSettled(savedOntologyPrefRes, null);
        const savedVideoSpecWarningPref = pickSettled(savedVideoSpecWarningPrefRes, null);
        const videoCaps = pickSettled(videoCapsRes, null);

        if (savedStudioPersist && typeof savedStudioPersist === 'object') {
          studioPersistRef.current = savedStudioPersist;
        }
        let snap = rawSnap;
        const nextServerIntegrationEnabled = detectedDesktop
          ? true
          : snap?.serverIntegrationEnabled !== false;
        // PC 데스크톱에서는 빈 안드로이드 로컬 보관함('sd') 대신 기본 PC(CUDA) 모드로 자동 전환합니다.
        if (detectedDesktop && snap && snap.imageBackend === 'sd') {
          snap = await window.rona.images
            .updateStudioState({ imageBackend: 'server', desktopImageTarget: 'local_cuda' })
            .catch(() => ({ ...snap!, imageBackend: 'server', desktopImageTarget: 'local_cuda' as const }));
        }
        // Reconcile if host lost saved server/upscaler choices on cold start while Lana storage preserved them
        if (hydrateInputs && snap && savedStudioPersist && typeof savedStudioPersist === 'object') {
          const restorePatch: Record<string, unknown> = {};
          const hostLooksResetToDefault =
            nextServerIntegrationEnabled &&
            snap.imageBackend === 'sd' &&
            !snap.serverSelectedModelId &&
            !snap.serverSelectedVaeId &&
            savedStudioPersist.imageBackend === 'server';
          if (hostLooksResetToDefault) {
            restorePatch.imageBackend = 'server';
          }
          if (!snap.serverSelectedModelId && savedStudioPersist.serverSelectedModelId) {
            restorePatch.serverSelectedModelId = savedStudioPersist.serverSelectedModelId;
          }
          if (!snap.serverSelectedVaeId && savedStudioPersist.serverSelectedVaeId) {
            restorePatch.serverSelectedVaeId = savedStudioPersist.serverSelectedVaeId;
          }
          if (!snap.serverSelectedClipLId && savedStudioPersist.serverSelectedClipLId) {
            restorePatch.serverSelectedClipLId = savedStudioPersist.serverSelectedClipLId;
          }
          if (!snap.serverSelectedClipGId && savedStudioPersist.serverSelectedClipGId) {
            restorePatch.serverSelectedClipGId = savedStudioPersist.serverSelectedClipGId;
          }
          if (!snap.serverSelectedT5xxlId && savedStudioPersist.serverSelectedT5xxlId) {
            restorePatch.serverSelectedT5xxlId = savedStudioPersist.serverSelectedT5xxlId;
          }
          if (!snap.serverSelectedLlmEncoderId && savedStudioPersist.serverSelectedLlmEncoderId) {
            restorePatch.serverSelectedLlmEncoderId = savedStudioPersist.serverSelectedLlmEncoderId;
          }
          const effectiveServer =
            nextServerIntegrationEnabled &&
            (restorePatch.imageBackend ?? snap.imageBackend) === 'server';
          const fallbackUpscaler = effectiveServer
            ? savedStudioPersist.serverUpscalerModel
            : savedStudioPersist.localUpscalerModel;
          if (!snap.hiresUpscalerModel && fallbackUpscaler) {
            restorePatch.hiresUpscalerModel = fallbackUpscaler;
          }
          if (Object.keys(restorePatch).length > 0) {
            snap = await window.rona.images.updateStudioState(restorePatch).catch(() => snap);
          }
        }
        if (snap) {
          saveStudioPersistMirror(snap);
          setStudio(snap);
        }
        if (snap) {
          const normInitEnh = normalizeMutuallyExclusiveEnhancement(
            Boolean(snap.hiresFixEnabled),
            Boolean(snap.autoUpscale)
          );
          setAutoUpscale(normInitEnh.autoUpscale);
          setAutoUpscaleScale(snap.autoUpscaleScale === 4 ? 4 : 2);
          setHiresFixEnabled(normInitEnh.hiresFixEnabled);
          setHiresFixScale(snap.hiresFixScale === 2 ? 2 : 1.5);
          setHiresFixDenoise(
            typeof snap.hiresFixDenoise === 'number' && Number.isFinite(snap.hiresFixDenoise)
              ? Math.min(0.65, Math.max(0.15, snap.hiresFixDenoise))
              : 0.35
          );
          setHiresFixSteps(normalizeHiresFixStepsInput(snap.hiresFixSteps));
          setHiresUpscaleMode(resolveHiresUpscaleModeFromSnapshot(snap));
          setHiresUpscalerModel(typeof snap.hiresUpscalerModel === 'string' ? snap.hiresUpscalerModel : '');
          setHiresTileSize(
            typeof snap.hiresTileSize === 'number' && Number.isFinite(snap.hiresTileSize) && snap.hiresTileSize >= 32
              ? Math.round(snap.hiresTileSize)
              : 128
          );
          if (typeof snap.sageAttentionEnabled === 'boolean') {
            setSageAttentionEnabled(snap.sageAttentionEnabled);
          }
          if (typeof snap.sageAttentionMode === 'string' && snap.sageAttentionMode.trim()) {
            setSageAttentionMode(snap.sageAttentionMode.trim());
          }
        }
        if (nextServerIntegrationEnabled) {
          if (snap?.serverModels) setServerModels(snap.serverModels);
          if (snap?.serverStatus) setServerStatus(snap.serverStatus);
        } else {
          setServerModels(null);
          setServerStatus(null);
        }
        if (typeof snap?.ontologyAdviceEnabled === 'boolean') {
          setOntologyAdviceEnabled(snap.ontologyAdviceEnabled);
        } else if (typeof snap?.serverStatus?.ontologyAdviceEnabled === 'boolean') {
          setOntologyAdviceEnabled(snap.serverStatus.ontologyAdviceEnabled);
        } else if (typeof savedOntologyPref === 'boolean') {
          setOntologyAdviceEnabled(savedOntologyPref);
        } else {
          setOntologyAdviceEnabled(true);
        }
        if (VIDEO_MODE_ENABLED) {
          const initialSpecWarning = resolveInitialVideoSpecWarningPref(savedVideoSpecWarningPref);
          setVideoSpecWarningEnabled(initialSpecWarning);
          saveLocalVideoSpecWarningPref(initialSpecWarning);
          if (videoCaps?.backends && Array.isArray(videoCaps.backends)) {
            setVideoCapabilities(videoCaps.backends);
            const localCap = videoCaps.backends.find((b) => b.mode === 'local');
            const localDetected = localCap?.detectedModels || [];
            const prevInstalled = prevVideoInstalledSetRef.current;
            const newlyInstalled = localDetected.find((k) => !prevInstalled.has(k));
            prevVideoInstalledSetRef.current = new Set(localDetected);
            setVideoModelPreset((prev) =>
              newlyInstalled
                ? newlyInstalled
                : resolvePreferredVideoModelPreset('local', localDetected, prev, localCap)
            );
          }
          setVideoCapsReady(true);
          if (Array.isArray(videoCaps?.recommendedModels) && videoCaps.recommendedModels.length > 0) {
            setVideoRecommendedModels(videoCaps.recommendedModels);
          }
        }
        if (st) setEngineStatus(st);
        if (Array.isArray(bks)) setBackends(bks);
        if (savedLoraExt && typeof savedLoraExt === 'object' && !Array.isArray(savedLoraExt)) {
          setLoraExtMetaMap(savedLoraExt);
        }
        // 단일 저장소(host settings.sdStudio.sdPerModelSettings)를 우선 복원하고, 구 로컬 저장소 항목만 1회 병합 이관합니다.
        const mergedPerModel: Record<string, LanaPerModelSettingSet> = {};
        if (snap?.sdPerModelSettings && typeof snap.sdPerModelSettings === 'object') {
          for (const [rawKey, rawVal] of Object.entries(snap.sdPerModelSettings)) {
            const normKey = rawKey.startsWith('server:') || rawKey.startsWith('local:')
              ? rawKey
              : `local:${rawKey}`;
            const normalized = normalizeHostWorkStateToLanaSet(rawVal, snap);
            if (!normalized) continue;
            const prev = mergedPerModel[normKey];
            if (!prev || toEpochMs(normalized.updatedAt) >= toEpochMs(prev.updatedAt)) {
              mergedPerModel[normKey] = normalized;
            }
          }
        }
        const legacyMigrationPatch: Record<string, LanaPerModelSettingSet> = {};
        if (savedPerModelMap && typeof savedPerModelMap === 'object' && !Array.isArray(savedPerModelMap)) {
          for (const [rawKey, val] of Object.entries(savedPerModelMap)) {
            if (!val || typeof val !== 'object') continue;
            const normKey = rawKey.startsWith('server:') || rawKey.startsWith('local:')
              ? rawKey
              : `local:${rawKey}`;
            const existingHost = mergedPerModel[normKey];
            if (!existingHost || toEpochMs(val.updatedAt) > toEpochMs(existingHost.updatedAt)) {
              mergedPerModel[normKey] = val;
              legacyMigrationPatch[normKey] = val;
            }
          }
        }
        perModelSettingsRef.current = mergedPerModel;
        if (hydrateInputs && !legacyPerModelMigratedRef.current && Object.keys(legacyMigrationPatch).length > 0) {
          legacyPerModelMigratedRef.current = true;
          void window.rona.images
            .updateStudioState({ sdPerModelSettings: legacyMigrationPatch })
            .catch(() => undefined);
        }
        // 기존 호스트 설정(imgPromptPrefixPresets)과 Lana 저장소 프리픽스 프리셋을 손실 없이 병합 복원합니다.
        const mergedPrefixPresets = mergePrefixPresets(
          snap?.promptPrefixPresets,
          savedPrefixPresets || loadLocalPrefixPresets()
        );
        setPrefixPresets(mergedPrefixPresets);
        saveLocalPrefixPresets(mergedPrefixPresets);

        // 모델별 프롬프트/접두사 맵 복원 (localStorage + rona.storage + 기존 perModelSettings 병합)
        let mergedPromptsMap = mergePerModelPromptMaps(
          loadLocalPerModelPrompts(),
          savedPerModelPrompts
        );
        if (savedPerModelMap && typeof savedPerModelMap === 'object' && !Array.isArray(savedPerModelMap)) {
          mergedPromptsMap = mergePerModelPromptMaps(mergedPromptsMap, savedPerModelMap);
        }
        perModelPromptsRef.current = mergedPromptsMap;
        saveLocalPerModelPrompts(mergedPromptsMap);

        if (Array.isArray(savedPresets) && savedPresets.length > 0) {
          const customOnly = savedPresets.filter((p) => !p.builtin);
          setPresets([...DEFAULT_PRESETS, ...customOnly]);
        }
        if (hydrateInputs && snap) {
          const activeKey = resolveActiveModelSettingsKey(snap);
          const storedForActive = activeKey ? perModelSettingsRef.current[activeKey] : undefined;
          const restoredPrompts = resolveRestoredModelPromptState({
            modelKey: activeKey,
            perModelMap: perModelPromptsRef.current,
            snapshot: snap,
            lastPrefixFallback: savedLastPrefix || loadLastPrefixState(),
            legacyDraft: savedDraft,
          });
          const mergedSnap: RonaSdStudioSnapshot = {
            ...snap,
            ...(storedForActive
              ? {
                  activeLoras: storedForActive.activeLoras.map((l) => ({ ...l })),
                  width: storedForActive.width,
                  height: storedForActive.height,
                  steps: storedForActive.steps,
                  cfgScale: storedForActive.cfgScale,
                  sampler: storedForActive.sampler,
                  scheduler: storedForActive.scheduler,
                }
              : {}),
            prompt: restoredPrompts.prompt,
            negativePrompt: restoredPrompts.negativePrompt,
            promptPrefixId: restoredPrompts.promptPrefixId,
            promptPrefixText: restoredPrompts.promptPrefixText,
          };
          setStudio(mergedSnap);
          hydrateStudioInputs(mergedSnap);
          latestPromptValuesRef.current = {
            prompt: restoredPrompts.prompt,
            negativePrompt: restoredPrompts.negativePrompt,
            promptPrefixId: restoredPrompts.promptPrefixId,
            promptPrefixText: restoredPrompts.promptPrefixText,
          };
          // 복원된 프롬프트·접두사가 호스트 스냅샷과 다르면 호스트 설정에도 즉시 동기화해 재진입 시 초기화 방지
          if (
            restoredPrompts.prompt !== (snap.prompt || '') ||
            restoredPrompts.negativePrompt !== (snap.negativePrompt || '') ||
            restoredPrompts.promptPrefixId !== (snap.promptPrefixId || '') ||
            restoredPrompts.promptPrefixText !== (snap.promptPrefixText || '')
          ) {
            void window.rona.images
              .updateStudioState({
                prompt: restoredPrompts.prompt,
                negativePrompt: restoredPrompts.negativePrompt,
                promptPrefixId: restoredPrompts.promptPrefixId,
                promptPrefixText: restoredPrompts.promptPrefixText,
              })
              .catch(() => undefined);
          }
          if (activeKey && !restoredPrompts.fromSavedModel) {
            savePerModelSettingSet(activeKey, buildPerModelSettingSetFromSnap(mergedSnap));
          }
        }
        const rawLaunch = info?.launchPayload as
          | {
              action?: string;
              prompt?: string;
              negativePrompt?: string;
              seed?: number;
              initImageDataUrl?: string;
            }
          | undefined;
        if (
          rawLaunch &&
          typeof rawLaunch === 'object' &&
          !consumedLaunchPayloadRef.current &&
          (rawLaunch.action === 'remix' ||
            typeof rawLaunch.prompt === 'string' ||
            typeof rawLaunch.initImageDataUrl === 'string')
        ) {
          consumedLaunchPayloadRef.current = true;
          const nextPrompt =
            typeof rawLaunch.prompt === 'string'
              ? rawLaunch.prompt
              : latestPromptValuesRef.current.prompt;
          const nextNeg =
            typeof rawLaunch.negativePrompt === 'string'
              ? rawLaunch.negativePrompt
              : latestPromptValuesRef.current.negativePrompt;
          latestPromptValuesRef.current = {
            ...latestPromptValuesRef.current,
            prompt: nextPrompt,
            negativePrompt: nextNeg,
          };
          setPrompt(nextPrompt);
          setNegativePrompt(nextNeg);
          setPromptSyncVersion((v) => v + 1);
          if (typeof rawLaunch.seed === 'number' && Number.isFinite(rawLaunch.seed)) {
            setSeed(Math.trunc(rawLaunch.seed));
          }
          if (typeof rawLaunch.initImageDataUrl === 'string' && rawLaunch.initImageDataUrl.trim()) {
            setInitImage(rawLaunch.initImageDataUrl);
          }
          setTab('generate');
          void window.rona.images
            .updateStudioState({
              prompt: nextPrompt,
              negativePrompt: nextNeg,
              ...(typeof rawLaunch.seed === 'number' && Number.isFinite(rawLaunch.seed)
                ? { seed: Math.trunc(rawLaunch.seed) }
                : {}),
            })
            .catch(() => undefined);
          setNotice({ kind: 'info', text: '갤러리 이미지의 리믹스 설정을 불러왔습니다.' });
        }
        const preferredActiveGen =
          liveActiveGen?.active
            ? liveActiveGen
            : snap?.activeGeneration?.active
              ? snap.activeGeneration
              : liveActiveGen || snap?.activeGeneration || null;
        reconcileActiveGenerationState(preferredActiveGen);
      } catch (err) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Lana 스튜디오 상태를 불러오지 못했습니다.',
        });
      }
    },
    [hydrateStudioInputs, reconcileActiveGenerationState, savePerModelSettingSet, saveStudioPersistMirror]
  );

  useEffect(() => {
    isMountedRef.current = true;
    void loadStudioAll(true);
    if (!window.rona) return () => { isMountedRef.current = false; };
    const unsubTheme = window.rona.ui.onThemeChange((theme, palette) => {
      document.documentElement.classList.toggle('dark', theme === 'dark');
      if (palette === 'arona' || palette === 'plana') {
        document.documentElement.dataset.palette = palette;
      }
    });
    return () => {
      isMountedRef.current = false;
      stopDetachedGenPoll();
      unsubTheme?.();
    };
  }, [loadStudioAll, stopDetachedGenPoll]);

  // Pick up Model Hub renames (main model / LoRA display names) when returning to Lana.
  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      if (generating || document.visibilityState === 'hidden') return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadStudioAll(false), 250);
    };
    const flushPromptOnHide = () => {
      clearPendingPromptSave();
      const cur = latestPromptValuesRef.current;
      persistCurrentModelPromptState(cur);
      void window.rona?.images
        .updateStudioState({
          prompt: cur.prompt,
          negativePrompt: cur.negativePrompt,
          promptPrefixId: cur.promptPrefixId,
          promptPrefixText: cur.promptPrefixText,
        })
        .catch(() => undefined);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPromptOnHide();
      } else {
        refresh();
      }
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushPromptOnHide);
    window.addEventListener('beforeunload', flushPromptOnHide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushPromptOnHide);
      window.removeEventListener('beforeunload', flushPromptOnHide);
      flushPromptOnHide();
    };
  }, [clearPendingPromptSave, generating, loadStudioAll, persistCurrentModelPromptState]);

  useEffect(() => {
    if (modelPickerOpen || loraPickerOpen) void loadStudioAll(false);
  }, [modelPickerOpen, loraPickerOpen, loadStudioAll]);

  const commitParamPatch = useCallback(
    async (patch: Record<string, unknown>) => {
      if (!window.rona) return;
      mutatingStudioRef.current += 1;
      try {
        const next = await window.rona.images.updateStudioState(patch);
        const mergedNext: RonaSdStudioSnapshot =
          typeof patch.hexagonDevices === 'string' && !next.hexagonDevices && !next.selectedModelId
            ? { ...next, hexagonDevices: patch.hexagonDevices }
            : next;
        setStudio(mergedNext);
        if (typeof mergedNext.sageAttentionEnabled === 'boolean') {
          setSageAttentionEnabled(mergedNext.sageAttentionEnabled);
        }
        if (typeof mergedNext.sageAttentionMode === 'string' && mergedNext.sageAttentionMode.trim()) {
          setSageAttentionMode(mergedNext.sageAttentionMode.trim());
        }
        saveStudioPersistMirror(mergedNext);
        if (isDesktopHost || mergedNext.serverIntegrationEnabled !== false) {
          if (mergedNext.serverModels) setServerModels(mergedNext.serverModels);
          if (mergedNext.serverStatus) setServerStatus(mergedNext.serverStatus);
        } else {
          setServerModels(null);
          setServerStatus(null);
        }
        if ('imageBackend' in patch) {
          // 모드 전환(로컬 <-> 서버) 시 본문 프롬프트는 공유 유지하고 대상 모델의 프리픽스·네거티브·고정값만 격리 복원합니다.
          const sharedPrompt =
            typeof patch.prompt === 'string' ? patch.prompt : latestPromptValuesRef.current.prompt;
          const prevKey = resolveActiveModelSettingsKey(studioRef.current);
          if (prevKey) {
            persistCurrentModelPromptState(latestPromptValuesRef.current, prevKey);
          }
          const targetKey = resolveActiveModelSettingsKey(mergedNext);
          const legacyBareKey =
            mergedNext.imageBackend !== 'server' ? (mergedNext.selectedModelId || '').trim() : '';
          const resolvedTarget = resolveModelSwitchTargetState({
            targetKey,
            legacyBareKey,
            currentPrompt: sharedPrompt,
            perModelSettings: perModelSettingsRef.current,
            perModelPrompts: perModelPromptsRef.current,
            defaultNegativePrompt: '',
          });
          const savedSet = resolvedTarget.savedSettingSet;
          const hydratedTarget: RonaSdStudioSnapshot = {
            ...mergedNext,
            ...(typeof patch.seed === 'number' && Number.isFinite(patch.seed)
              ? { seed: patch.seed }
              : {}),
            ...(savedSet
              ? {
                  activeLoras: savedSet.activeLoras,
                  width: savedSet.width,
                  height: savedSet.height,
                  steps: savedSet.steps,
                  cfgScale: savedSet.cfgScale,
                  sampler: savedSet.sampler,
                  scheduler: savedSet.scheduler,
                  ...(typeof savedSet.hiresFixEnabled === 'boolean'
                    ? { hiresFixEnabled: savedSet.hiresFixEnabled }
                    : {}),
                  ...(savedSet.hiresFixScale !== undefined
                    ? { hiresFixScale: savedSet.hiresFixScale }
                    : {}),
                  ...(typeof savedSet.hiresFixDenoise === 'number'
                    ? { hiresFixDenoise: savedSet.hiresFixDenoise }
                    : {}),
                  ...(typeof savedSet.hiresFixSteps === 'number'
                    ? { hiresFixSteps: savedSet.hiresFixSteps }
                    : { hiresFixSteps: 0 }),
                }
              : resolvedTarget.hasSavedHistory
                ? {}
                : { activeLoras: [], hiresFixEnabled: false, hiresFixSteps: 0 }),
            prompt: sharedPrompt,
            negativePrompt: resolvedTarget.negativePrompt,
            promptPrefixId: resolvedTarget.promptPrefixId,
            promptPrefixText: resolvedTarget.promptPrefixText,
          };
          setStudio(hydratedTarget);
          setHiresUpscalerModel(
            typeof hydratedTarget.hiresUpscalerModel === 'string'
              ? hydratedTarget.hiresUpscalerModel
              : ''
          );
          hydrateStudioInputs(hydratedTarget);
          latestPromptValuesRef.current = {
            prompt: sharedPrompt,
            negativePrompt: resolvedTarget.negativePrompt,
            promptPrefixId: resolvedTarget.promptPrefixId,
            promptPrefixText: resolvedTarget.promptPrefixText,
          };
          if (
            sharedPrompt !== (mergedNext.prompt || '') ||
            resolvedTarget.negativePrompt !== (mergedNext.negativePrompt || '') ||
            resolvedTarget.promptPrefixId !== (mergedNext.promptPrefixId || '') ||
            resolvedTarget.promptPrefixText !== (mergedNext.promptPrefixText || '')
          ) {
            void window.rona.images
              .updateStudioState({
                prompt: sharedPrompt,
                negativePrompt: resolvedTarget.negativePrompt,
                promptPrefixId: resolvedTarget.promptPrefixId,
                promptPrefixText: resolvedTarget.promptPrefixText,
                ...(!resolvedTarget.hasSavedHistory ? { activeLoras: [] } : {}),
              })
              .catch(() => undefined);
          }
        }
        const activeKey = resolveActiveModelSettingsKey(mergedNext);
        if (activeKey && !('serverSelectedModelId' in patch) && !('imageBackend' in patch)) {
          savePerModelSettingSet(activeKey, buildPerModelSettingSetFromSnap(mergedNext));
        }
      } catch {
        // Non-fatal sync
      } finally {
        mutatingStudioRef.current = Math.max(0, mutatingStudioRef.current - 1);
      }
    },
    [hydrateStudioInputs, persistCurrentModelPromptState, savePerModelSettingSet, saveStudioPersistMirror]
  );

  const serverIntegrationEnabled = isDesktopHost ? true : studio?.serverIntegrationEnabled !== false;
  const effectiveImageBackend =
    !serverIntegrationEnabled && studio?.imageBackend === 'server'
      ? 'sd'
      : studio?.imageBackend || 'sd';
  const serverBackendActive = serverIntegrationEnabled && effectiveImageBackend === 'server';

  useEffect(() => {
    if (!serverIntegrationEnabled && videoExecMode === 'server') {
      setVideoExecMode('local');
    }
  }, [serverIntegrationEnabled, videoExecMode]);

  const refreshServerCatalog = useCallback(async (rescan = false) => {
    if (!window.rona || !serverIntegrationEnabled) return;
    setLoadingServerModels(true);
    try {
      const [cat, st] = await Promise.allSettled([
        window.rona.models.listServerModels?.({ rescan }) ?? Promise.resolve(null),
        window.rona.models.getServerStatus?.() ?? Promise.resolve(null),
      ]);
      if (cat.status === 'fulfilled' && cat.value) {
        setServerModels(cat.value);
      } else if (cat.status === 'rejected') {
        setServerModels(null);
      }
      if (st.status === 'fulfilled' && st.value) {
        setServerStatus(st.value);
      } else if (st.status === 'rejected') {
        setServerStatus({
          ok: false,
          reachable: false,
          baseUrl: '',
          state: 'IDLE',
          stateLabel: '연결 안 됨',
          error: st.reason instanceof Error ? st.reason.message : '서버 상태를 확인할 수 없습니다.',
        });
      }
      if (rescan && cat.status === 'rejected') {
        setNotice({
          kind: 'error',
          text:
            cat.reason instanceof Error
              ? cat.reason.message
              : '연결된 서버에서 모델 목록을 불러오지 못했습니다.',
        });
      }
    } finally {
      setLoadingServerModels(false);
    }
  }, [serverIntegrationEnabled]);

  const handleRestartLocalEngine = useCallback(async () => {
    if (!window.rona || restartingLocalEngine) return;
    if (typeof window.rona.models.restartLocalServer !== 'function') {
      setNotice({
        kind: 'error',
        text: '호스트 앱에서 로컬 엔진 재시작 기능을 지원하지 않습니다. 앱을 최신 버전으로 업데이트해 주세요.',
      });
      return;
    }
    setRestartingLocalEngine(true);
    try {
      const res = await window.rona.models.restartLocalServer();
      if (!res?.ok) {
        setNotice({
          kind: 'error',
          text: res?.error || '로컬 엔진을 다시 시작하지 못했습니다.',
        });
      } else {
        void window.rona.ui.toast('로컬 엔진을 다시 시작했습니다.').catch(() => undefined);
        await refreshServerCatalog(false);
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : '로컬 엔진을 다시 시작하지 못했습니다.',
      });
    } finally {
      setRestartingLocalEngine(false);
    }
  }, [restartingLocalEngine, refreshServerCatalog]);

  const handleSelectSageAttentionMode = useCallback(
    async (nextMode: 'sage' | 'sage2' | 'sage2++' | 'int8' | 'off') => {
      if (!window.rona || sageAttentionBusy) return;
      setSageAttentionBusy(true);
      const prevEnabled = sageAttentionEnabled;
      const prevMode = sageAttentionMode;
      const nextEnabled = nextMode !== 'off';
      setSageAttentionEnabled(nextEnabled);
      setSageAttentionMode(nextMode);
      try {
        const updated = await window.rona.images.updateStudioState({
          sageAttentionMode: nextMode,
          sageAttentionEnabled: nextEnabled,
        });
        if (updated) {
          setStudio(updated);
          if (typeof updated.sageAttentionEnabled === 'boolean') {
            setSageAttentionEnabled(updated.sageAttentionEnabled);
          }
          if (typeof updated.sageAttentionMode === 'string' && updated.sageAttentionMode.trim()) {
            setSageAttentionMode(updated.sageAttentionMode.trim());
          }
        }
        void window.rona.ui
          .toast(
            nextMode === 'off'
              ? '어텐션 가속을 껐습니다.'
              : `어텐션 가속을 ${nextMode}로 설정했습니다.`
          )
          .catch(() => undefined);
      } catch (err) {
        setSageAttentionEnabled(prevEnabled);
        setSageAttentionMode(prevMode);
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : '어텐션 가속 설정을 변경하지 못했습니다.',
        });
      } finally {
        setSageAttentionBusy(false);
      }
    },
    [sageAttentionBusy, sageAttentionEnabled, sageAttentionMode]
  );

  const handleSwitchDesktopTarget = useCallback(
    async (target: 'local_cuda' | 'mobile_node') => {
      if (generating) return;
      setStudio((prev) =>
        prev ? { ...prev, imageBackend: 'server', desktopImageTarget: target } : prev
      );
      await commitParamPatch({ imageBackend: 'server', desktopImageTarget: target });
      const nextBackends = await window.rona?.images.listBackends().catch(() => null);
      if (Array.isArray(nextBackends)) setBackends(nextBackends);
      void refreshServerCatalog(false);
    },
    [commitParamPatch, generating, refreshServerCatalog]
  );

  useEffect(() => {
    if (serverIntegrationEnabled && serverBackendActive) void refreshServerCatalog(false);
  }, [serverIntegrationEnabled, serverBackendActive, refreshServerCatalog]);

  const selectedModel: RonaSdModelSummary | null = useMemo(() => {
    if (!studio) return null;
    return (
      studio.models.find((m) => m.id === studio.selectedModelId) ||
      studio.models[0] ||
      null
    );
  }, [studio]);

  const localTaeState = useMemo(
    () =>
      resolveLocalTaeDecodeState({
        serverBackendActive,
        selectedModel,
        snapshot: studio,
      }),
    [serverBackendActive, selectedModel, studio]
  );

  const loadedModelDisplayName = useMemo(() => {
    const raw = (engineStatus?.sdLoadedModel || '').trim();
    if (!raw) return '';
    const rawKey = normalizeModelMatchKey(raw);
    const matched = (studio?.models || []).find((m) => {
      const keys = [m.name, m.originalFileName, m.checkpointPath, m.ditModelPath]
        .map((v) => normalizeModelMatchKey(v))
        .filter(Boolean);
      return (rawKey && keys.includes(rawKey)) || m.name.trim().toLowerCase() === raw.toLowerCase();
    });
    return matched?.name || raw;
  }, [engineStatus?.sdLoadedModel, studio?.models]);

  const vaultLoras = useMemo<RonaSdStudioSnapshot['vaultFiles']>(() => {
    if (serverBackendActive) {
      const serverList = (serverModels?.models || studio?.serverModels?.models || []).filter(
        (m) => m.category === 'loras'
      );
      return serverList.map((m) => ({
        path: m.id,
        name: m.relativePath || m.filename,
        sizeBytes: m.sizeBytes,
        category: 'loras',
        displayName: m.displayName,
      }));
    }
    return (studio?.vaultFiles || []).filter((f) => f.category === 'loras');
  }, [serverBackendActive, studio, serverModels]);

  const activeLoras = useMemo(() => studio?.activeLoras || [], [studio]);
  const enabledLoraCount = useMemo(
    () => activeLoras.filter((l) => l.enabled !== false).length,
    [activeLoras]
  );

  const samplerOptions = useMemo(
    () => getSamplerOptionsForBackend(effectiveImageBackend, sampler),
    [effectiveImageBackend, sampler]
  );

  const schedulerOptions = useMemo(
    () => getSchedulerOptionsForBackend(effectiveImageBackend, scheduler),
    [effectiveImageBackend, scheduler]
  );

  const updateActiveLoras = useCallback(
    (nextLoras: RonaLoraInput[]) => {
      setStudio((prev) => (prev ? { ...prev, activeLoras: nextLoras } : prev));
      void commitParamPatch({ activeLoras: nextLoras });
    },
    [commitParamPatch]
  );

  const flushLoraWeightDraft = useCallback(
    (loraId?: string): RonaLoraInput[] | null => {
      const drafts = loraWeightDraftsRef.current;
      const keys = loraId ? (loraId in drafts ? [loraId] : []) : Object.keys(drafts);
      if (keys.length === 0) return null;
      const curLoras = studioRef.current?.activeLoras || [];
      let changed = false;
      const nextLoras = curLoras.map((item, i) => {
        const key = item.id || `${item.name}-${i}`;
        if (
          keys.includes(key) &&
          typeof drafts[key] === 'number' &&
          Number.isFinite(drafts[key]) &&
          drafts[key] !== item.weight
        ) {
          changed = true;
          return { ...item, weight: drafts[key] };
        }
        return item;
      });
      setLoraWeightDrafts((prev) => {
        const copy = { ...prev };
        for (const k of keys) delete copy[k];
        return copy;
      });
      if (changed) {
        updateActiveLoras(nextLoras);
        return nextLoras;
      }
      return null;
    },
    [updateActiveLoras]
  );

  const loraDragReorder = useLongPressReorder(activeLoras, updateActiveLoras, {
    delayMs: 280,
    moveThresholdPx: 8,
  });

  const handlePromptDraftChange = useCallback(
    (next: LanaPromptDraftValues, changedField: 'prompt' | 'negativePrompt' | 'prefix') => {
      latestPromptValuesRef.current = next;
      schedulePersistModelPromptState();
      if (changedField === 'prompt') {
        schedulePromptSave(next.prompt);
      } else if (changedField === 'negativePrompt') {
        scheduleNegativePromptSave(next.negativePrompt);
      } else {
        schedulePrefixHostSave(next.promptPrefixId, next.promptPrefixText);
      }
    },
    [
      schedulePersistModelPromptState,
      schedulePromptSave,
      scheduleNegativePromptSave,
      schedulePrefixHostSave,
    ]
  );

  const handleCommitPromptField = useCallback(
    (next: LanaPromptDraftValues, patch: Partial<LanaPromptDraftValues>) => {
      clearPendingPromptSave();
      latestPromptValuesRef.current = next;
      setPrompt(next.prompt);
      setNegativePrompt(next.negativePrompt);
      setPromptPrefixId(next.promptPrefixId);
      setPromptPrefixText(next.promptPrefixText);
      persistCurrentModelPromptState(next);
      void commitParamPatch(patch);
    },
    [clearPendingPromptSave, persistCurrentModelPromptState, commitParamPatch]
  );

  const handlePromptNoticeError = useCallback((text: string) => {
    setNotice({ kind: 'error', text });
  }, []);

  const handleChangeSteps = useCallback(
    (next: number) => {
      setSteps(next);
      void commitParamPatch({ steps: next });
    },
    [commitParamPatch]
  );

  const handleChangeCfgScale = useCallback(
    (next: number) => {
      setCfgScale(next);
      void commitParamPatch({ cfgScale: next });
    },
    [commitParamPatch]
  );

  const handleChangeSampler = useCallback(
    (next: string) => {
      setSampler(next);
      void commitParamPatch({ sampler: next });
    },
    [commitParamPatch]
  );

  const handleChangeScheduler = useCallback(
    (next: string) => {
      setScheduler(next);
      void commitParamPatch({ scheduler: next });
    },
    [commitParamPatch]
  );

  const handleChangeSeed = useCallback(
    (next: number) => {
      setSeed(next);
      void commitParamPatch({ seed: next });
    },
    [commitParamPatch]
  );

  const handleChangeAutoUpscale = useCallback(
    (next: boolean) => {
      const resolved = resolveExclusiveEnhancementToggle('upscale', next, {
        hiresFixEnabled,
        autoUpscale,
      });
      setAutoUpscale(resolved.autoUpscale);
      setHiresFixEnabled(resolved.hiresFixEnabled);
      void commitParamPatch({
        autoUpscale: resolved.autoUpscale,
        hiresFixEnabled: resolved.hiresFixEnabled,
      });
      if (resolved.notice) {
        void window.rona?.ui.toast(resolved.notice).catch(() => undefined);
      }
    },
    [commitParamPatch, hiresFixEnabled, autoUpscale]
  );

  const handleChangeAutoUpscaleScale = useCallback(
    (next: 2 | 4) => {
      setAutoUpscaleScale(next);
      void commitParamPatch({ autoUpscaleScale: next });
    },
    [commitParamPatch]
  );

  const handleChangeHiresFixEnabled = useCallback(
    (next: boolean) => {
      const resolved = resolveExclusiveEnhancementToggle('hires', next, {
        hiresFixEnabled,
        autoUpscale,
      });
      setHiresFixEnabled(resolved.hiresFixEnabled);
      setAutoUpscale(resolved.autoUpscale);
      void commitParamPatch({
        hiresFixEnabled: resolved.hiresFixEnabled,
        autoUpscale: resolved.autoUpscale,
      });
      if (resolved.notice) {
        void window.rona?.ui.toast(resolved.notice).catch(() => undefined);
      }
    },
    [commitParamPatch, hiresFixEnabled, autoUpscale]
  );

  const handleChangeHiresFixScale = useCallback(
    (next: 1.5 | 2) => {
      setHiresFixScale(next);
      void commitParamPatch({ hiresFixScale: next });
    },
    [commitParamPatch]
  );

  const handleChangeHiresFixDenoise = useCallback(
    (next: number) => {
      const clamped = Math.round(Math.min(0.65, Math.max(0.15, next)) * 100) / 100;
      setHiresFixDenoise(clamped);
      void commitParamPatch({ hiresFixDenoise: clamped });
    },
    [commitParamPatch]
  );

  const handleChangeHiresFixSteps = useCallback(
    (next: number) => {
      const norm = Math.min(60, normalizeHiresFixStepsInput(next));
      setHiresFixSteps(norm);
      void commitParamPatch({ hiresFixSteps: norm });
    },
    [commitParamPatch]
  );

  const handleChangeHiresUpscaleMode = useCallback(
    (next: HiresUpscaleMode) => {
      setHiresUpscaleMode(next);
      void commitParamPatch({
        hiresUpscaleMode: next,
        hiresFixUpscaler: toHiresFixUpscalerValue(next),
      });
    },
    [commitParamPatch]
  );

  const handlePickInitImage = useCallback(() => {
    void window.rona?.gallery
      .pick({ title: 'img2img 원본 이미지 선택' })
      .then((picked) => {
        if (picked?.dataUrl) setInitImage(picked.dataUrl);
      });
  }, []);

  const handleClearInitImage = useCallback(() => {
    setInitImage('');
  }, []);

  const handleSavePromptPreset = useCallback((name: string, suffixInput = '') => {
    const live = latestPromptValuesRef.current;
    const savedPrefix = live.promptPrefixText.trim() || live.prompt.trim();
    const savedSuffix = suffixInput.trim() || promptSuffixRef.current.trim();
    const created: PromptPreset = {
      id: `preset-${Date.now()}`,
      name,
      prefix: savedPrefix,
      ...(savedSuffix ? { suffix: savedSuffix } : {}),
      negative: live.negativePrompt,
    };
    setPresets((prev) => {
      const next = [...prev, created];
      void window.rona?.storage.set('lana_presets_v1', next);
      return next;
    });
  }, []);

  const handleApplyPromptPreset = useCallback(
    (p: PromptPreset) => {
      const live = latestPromptValuesRef.current;
      const isCurrentlyActive =
        (Boolean(live.promptPrefixId) && live.promptPrefixId === p.id) ||
        (Boolean(p.prefix.trim()) &&
          live.promptPrefixText.trim() === p.prefix.trim() &&
          (promptSuffixRef.current.trim() || '') === (p.suffix?.trim() || ''));

      if (isCurrentlyActive) {
        const clearedDraft: LanaPromptDraftValues = {
          prompt: live.prompt,
          negativePrompt: live.negativePrompt,
          promptPrefixId: 'none',
          promptPrefixText: '',
        };
        latestPromptValuesRef.current = clearedDraft;
        setPromptPrefixId('none');
        setPromptPrefixText('');
        promptSuffixRef.current = '';
        setPromptSuffixText('');
        setPromptSyncVersion((v) => v + 1);
        persistCurrentModelPromptState(clearedDraft);
        void commitParamPatch({
          promptPrefixId: 'none',
          promptPrefixText: '',
          promptSuffixText: '',
        });
        return;
      }

      const nextNeg = p.negative || live.negativePrompt;
      const nextSuffix = (p.suffix || '').trim();
      const nextDraft: LanaPromptDraftValues = {
        prompt: live.prompt,
        negativePrompt: nextNeg,
        promptPrefixId: p.id,
        promptPrefixText: p.prefix,
      };
      latestPromptValuesRef.current = nextDraft;
      setPromptPrefixId(p.id);
      setPromptPrefixText(p.prefix);
      promptSuffixRef.current = nextSuffix;
      setPromptSuffixText(nextSuffix);
      if (p.negative) setNegativePrompt(p.negative);
      setPromptSyncVersion((v) => v + 1);
      persistCurrentModelPromptState(nextDraft);
      void commitParamPatch({
        promptPrefixId: p.id,
        promptPrefixText: p.prefix,
        promptSuffixText: nextSuffix,
        negativePrompt: nextNeg,
      });
      setTab('generate');
    },
    [commitParamPatch, persistCurrentModelPromptState]
  );

  const handleDeletePromptPreset = useCallback((id: string) => {
    setPresets((prev) => {
      const next = prev.filter((x) => x.id !== id);
      void window.rona?.storage.set('lana_presets_v1', next);
      return next;
    });
  }, []);

  const handleSelectAspectRatio = useCallback(
    (nextRatio: AspectRatioPresetId) => {
      setAspectRatio(nextRatio);
      if (nextRatio === 'free') return;
      const curW = widthCommitRef.current ? widthCommitRef.current() : width;
      const curH = heightCommitRef.current ? heightCommitRef.current() : height;
      const { width: nextW, height: nextH } = applyAspectRatioPreset(
        nextRatio,
        curW,
        curH,
        LANA_MIN_DIM,
        LANA_MAX_DIM,
        SD_DIM_STEP
      );
      setWidth(nextW);
      setHeight(nextH);
      void commitParamPatch({ width: nextW, height: nextH });
    },
    [commitParamPatch, height, width]
  );

  const handleCommitWidth = useCallback(
    (nextW: number) => {
      const { width: resolvedW, height: resolvedH } = computeLinkedDimensions(
        'width',
        nextW,
        aspectRatio,
        width,
        height,
        LANA_MIN_DIM,
        LANA_MAX_DIM,
        SD_DIM_STEP
      );
      setWidth(resolvedW);
      setHeight(resolvedH);
      void commitParamPatch({ width: resolvedW, height: resolvedH });
    },
    [aspectRatio, commitParamPatch, height, width]
  );

  const handleCommitHeight = useCallback(
    (nextH: number) => {
      const { width: resolvedW, height: resolvedH } = computeLinkedDimensions(
        'height',
        nextH,
        aspectRatio,
        width,
        height,
        LANA_MIN_DIM,
        LANA_MAX_DIM,
        SD_DIM_STEP
      );
      setWidth(resolvedW);
      setHeight(resolvedH);
      void commitParamPatch({ width: resolvedW, height: resolvedH });
    },
    [aspectRatio, commitParamPatch, height, width]
  );

  const buildCurrentWorkState = useCallback(() => {
    clearPendingPromptSave();
    const rawCommittedWidth = widthCommitRef.current ? widthCommitRef.current() : width;
    const rawCommittedHeight = heightCommitRef.current ? heightCommitRef.current() : height;
    let committedWidth = rawCommittedWidth;
    let committedHeight = rawCommittedHeight;
    if (aspectRatio !== 'free') {
      if (rawCommittedWidth !== width) {
        const linked = computeLinkedDimensions(
          'width',
          rawCommittedWidth,
          aspectRatio,
          width,
          height,
          LANA_MIN_DIM,
          LANA_MAX_DIM,
          SD_DIM_STEP
        );
        committedWidth = linked.width;
        committedHeight = linked.height;
      } else if (rawCommittedHeight !== height) {
        const linked = computeLinkedDimensions(
          'height',
          rawCommittedHeight,
          aspectRatio,
          width,
          height,
          LANA_MIN_DIM,
          LANA_MAX_DIM,
          SD_DIM_STEP
        );
        committedWidth = linked.width;
        committedHeight = linked.height;
      }
    }
    const committedSteps = stepsCommitRef.current ? stepsCommitRef.current() : steps;
    const committedCfg = cfgCommitRef.current ? cfgCommitRef.current() : cfgScale;
    const committedSeed = seedCommitRef.current ? seedCommitRef.current() : seed;
    const committedHiresSteps = hiresStepsCommitRef.current ? hiresStepsCommitRef.current() : hiresFixSteps;
    const flushedLoras = flushLoraWeightDraft();
    const effectiveLoras = flushedLoras ?? studioRef.current?.activeLoras ?? [];
    const livePrompts = latestPromptValuesRef.current;
    return {
      prompt: livePrompts.prompt,
      negativePrompt: livePrompts.negativePrompt,
      promptPrefixId: livePrompts.promptPrefixId,
      promptPrefixText: livePrompts.promptPrefixText,
      width: committedWidth,
      height: committedHeight,
      steps: committedSteps,
      cfgScale: committedCfg,
      sampler,
      scheduler,
      seed: committedSeed,
      clipSkip,
      vaeTileSize: vaeTileSize >= 64 ? vaeTileSize : 0,
      denoisingStrength: denoise,
      hiresFixEnabled,
      hiresFixScale,
      hiresFixDenoise,
      hiresFixSteps: committedHiresSteps,
      hiresUpscaleMode,
      hiresFixUpscaler: toHiresFixUpscalerValue(hiresUpscaleMode),
      autoUpscale,
      autoUpscaleScale,
      hiresUpscalerModel,
      hiresTileSize,
      activeLoras: effectiveLoras,
    };
  }, [
    clearPendingPromptSave,
    aspectRatio,
    width,
    height,
    steps,
    cfgScale,
    seed,
    hiresFixEnabled,
    hiresFixScale,
    hiresFixDenoise,
    hiresFixSteps,
    hiresUpscaleMode,
    autoUpscale,
    autoUpscaleScale,
    hiresUpscalerModel,
    hiresTileSize,
    flushLoraWeightDraft,
    sampler,
    scheduler,
    clipSkip,
    vaeTileSize,
    denoise,
  ]);

  const handleSwitchBackendSource = useCallback(
    async (target: 'sd' | 'server') => {
      if (generating) return;
      if (!serverIntegrationEnabled && target === 'server') return;
      const workState = buildCurrentWorkState();
      const sharedPrompt = workState.prompt;
      const preservedSeed = workState.seed;
      if (preservedSeed !== seed) {
        setSeed(preservedSeed);
      }
      const prevSnap = studioRef.current;
      const prevKey = resolveActiveModelSettingsKey(prevSnap);
      if (prevKey) {
        persistCurrentModelPromptState(
          {
            prompt: sharedPrompt,
            negativePrompt: workState.negativePrompt,
            promptPrefixId: workState.promptPrefixId,
            promptPrefixText: workState.promptPrefixText,
          },
          prevKey
        );
        savePerModelSettingSet(prevKey, {
          prompt: sharedPrompt,
          promptPrefixId: workState.promptPrefixId,
          promptPrefixText: workState.promptPrefixText,
          activeLoras: workState.activeLoras,
          width: workState.width,
          height: workState.height,
          steps: workState.steps,
          cfgScale: workState.cfgScale,
          sampler: workState.sampler,
          scheduler: workState.scheduler,
          negativePrompt: workState.negativePrompt,
          hiresFixEnabled: workState.hiresFixEnabled,
          hiresFixScale: workState.hiresFixScale,
          hiresFixDenoise: workState.hiresFixDenoise,
          hiresFixSteps: workState.hiresFixSteps,
          hiresUpscaleMode: workState.hiresUpscaleMode,
          updatedAt: new Date().toISOString(),
        });
      }
      const targetKey = resolveModelPromptKey({
        imageBackend: target,
        selectedModelId: prevSnap?.selectedModelId,
        serverSelectedModelId: prevSnap?.serverSelectedModelId,
        sdModelName: prevSnap?.sdModelName,
      });
      const legacyBareKey = target === 'sd' ? (prevSnap?.selectedModelId || '').trim() : '';
      const resolvedTarget = resolveModelSwitchTargetState({
        targetKey,
        legacyBareKey,
        currentPrompt: sharedPrompt,
        perModelSettings: perModelSettingsRef.current,
        perModelPrompts: perModelPromptsRef.current,
        defaultNegativePrompt: '',
      });
      const savedTarget = resolvedTarget.savedSettingSet;
      setLoraWeightDrafts({});
      setStudio((prev) =>
        prev ? { ...prev, imageBackend: target, seed: preservedSeed } : prev
      );
      const modePatch: Record<string, unknown> = {
        imageBackend: target,
        seed: preservedSeed,
        prompt: sharedPrompt,
        promptPrefixId: resolvedTarget.promptPrefixId,
        promptPrefixText: resolvedTarget.promptPrefixText,
        negativePrompt: resolvedTarget.negativePrompt,
        ...(savedTarget
          ? {
              activeLoras: savedTarget.activeLoras,
              width: savedTarget.width,
              height: savedTarget.height,
              steps: savedTarget.steps,
              cfgScale: savedTarget.cfgScale,
              sampler: savedTarget.sampler,
              scheduler: savedTarget.scheduler,
              ...(typeof savedTarget.hiresFixEnabled === 'boolean'
                ? { hiresFixEnabled: savedTarget.hiresFixEnabled }
                : {}),
              ...(savedTarget.hiresFixScale !== undefined
                ? { hiresFixScale: savedTarget.hiresFixScale }
                : {}),
              ...(typeof savedTarget.hiresFixDenoise === 'number'
                ? { hiresFixDenoise: savedTarget.hiresFixDenoise }
                : {}),
              ...(typeof savedTarget.hiresFixSteps === 'number'
                ? { hiresFixSteps: savedTarget.hiresFixSteps }
                : { hiresFixSteps: 0 }),
              ...(savedTarget.hiresUpscaleMode
                ? {
                    hiresUpscaleMode: savedTarget.hiresUpscaleMode,
                    hiresFixUpscaler: toHiresFixUpscalerValue(savedTarget.hiresUpscaleMode),
                  }
                : {}),
            }
          : {
              activeLoras: [],
              hiresFixEnabled: false,
              hiresFixSteps: 0,
            }),
      };
      await commitParamPatch(modePatch);
      if (target === 'server' && serverIntegrationEnabled) {
        void refreshServerCatalog(false);
      }
    },
    [
      buildCurrentWorkState,
      commitParamPatch,
      generating,
      persistCurrentModelPromptState,
      refreshServerCatalog,
      savePerModelSettingSet,
      seed,
      serverIntegrationEnabled,
    ]
  );

  const handleSelectSdModel = useCallback(
    async (modelId: string) => {
      if (!window.rona) return;
      try {
        const workState = buildCurrentWorkState();
        const sharedPrompt = workState.prompt;
        const preservedSeed = workState.seed;
        if (preservedSeed !== seed) {
          setSeed(preservedSeed);
        }
        const prevKey = resolveActiveModelSettingsKey(studioRef.current);
        if (prevKey) {
          persistCurrentModelPromptState(
            {
              prompt: sharedPrompt,
              negativePrompt: workState.negativePrompt,
              promptPrefixId: workState.promptPrefixId,
              promptPrefixText: workState.promptPrefixText,
            },
            prevKey
          );
          savePerModelSettingSet(prevKey, {
            prompt: sharedPrompt,
            promptPrefixId: workState.promptPrefixId,
            promptPrefixText: workState.promptPrefixText,
            activeLoras: workState.activeLoras,
            width: workState.width,
            height: workState.height,
            steps: workState.steps,
            cfgScale: workState.cfgScale,
            sampler: workState.sampler,
            scheduler: workState.scheduler,
            negativePrompt: workState.negativePrompt,
            hiresFixEnabled: workState.hiresFixEnabled,
            hiresFixScale: workState.hiresFixScale,
            hiresFixDenoise: workState.hiresFixDenoise,
            hiresFixSteps: workState.hiresFixSteps,
            hiresUpscaleMode: workState.hiresUpscaleMode,
            updatedAt: new Date().toISOString(),
          });
        }
        setLoraWeightDrafts({});
        const snap = await window.rona.models.selectSdModel(modelId, workState);
        const targetKey = `local:${modelId}`;
        const resolvedTarget = resolveModelSwitchTargetState({
          targetKey,
          legacyBareKey: modelId,
          currentPrompt: sharedPrompt,
          perModelSettings: perModelSettingsRef.current,
          perModelPrompts: perModelPromptsRef.current,
          defaultNegativePrompt: typeof snap.negativePrompt === 'string' ? snap.negativePrompt : '',
        });
        const savedTarget = resolvedTarget.savedSettingSet;
        if (resolvedTarget.hasSavedHistory) {
          const syncPayload: Record<string, unknown> = {
            prompt: sharedPrompt,
            negativePrompt: resolvedTarget.negativePrompt,
            promptPrefixId: resolvedTarget.promptPrefixId,
            promptPrefixText: resolvedTarget.promptPrefixText,
            seed: preservedSeed,
            ...(savedTarget
              ? {
                  activeLoras: savedTarget.activeLoras,
                  width: savedTarget.width,
                  height: savedTarget.height,
                  steps: savedTarget.steps,
                  cfgScale: savedTarget.cfgScale,
                  sampler: savedTarget.sampler,
                  scheduler: savedTarget.scheduler,
                  ...(typeof savedTarget.hiresFixEnabled === 'boolean'
                    ? { hiresFixEnabled: savedTarget.hiresFixEnabled }
                    : {}),
                  ...(savedTarget.hiresFixScale !== undefined
                    ? { hiresFixScale: savedTarget.hiresFixScale }
                    : {}),
                  ...(typeof savedTarget.hiresFixDenoise === 'number'
                    ? { hiresFixDenoise: savedTarget.hiresFixDenoise }
                    : {}),
                  ...(typeof savedTarget.hiresFixSteps === 'number'
                    ? { hiresFixSteps: savedTarget.hiresFixSteps }
                    : { hiresFixSteps: 0 }),
                  ...(savedTarget.hiresUpscaleMode
                    ? {
                        hiresUpscaleMode: savedTarget.hiresUpscaleMode,
                        hiresFixUpscaler: toHiresFixUpscalerValue(savedTarget.hiresUpscaleMode),
                      }
                    : {}),
                }
              : { hiresFixSteps: 0 }),
          };
          const syncedSnap = await window.rona.images
            .updateStudioState(syncPayload)
            .catch(() => ({
              ...snap,
              ...(savedTarget
                ? {
                    activeLoras: savedTarget.activeLoras,
                    width: savedTarget.width,
                    height: savedTarget.height,
                    steps: savedTarget.steps,
                    cfgScale: savedTarget.cfgScale,
                    sampler: savedTarget.sampler,
                    scheduler: savedTarget.scheduler,
                    ...(typeof savedTarget.hiresFixEnabled === 'boolean'
                      ? { hiresFixEnabled: savedTarget.hiresFixEnabled }
                      : {}),
                    ...(savedTarget.hiresFixScale !== undefined
                      ? { hiresFixScale: savedTarget.hiresFixScale }
                      : {}),
                    ...(typeof savedTarget.hiresFixDenoise === 'number'
                      ? { hiresFixDenoise: savedTarget.hiresFixDenoise }
                      : {}),
                    ...(typeof savedTarget.hiresFixSteps === 'number'
                      ? { hiresFixSteps: savedTarget.hiresFixSteps }
                      : { hiresFixSteps: 0 }),
                  }
                : { hiresFixSteps: 0 }),
              seed: preservedSeed,
              prompt: sharedPrompt,
              negativePrompt: resolvedTarget.negativePrompt,
              promptPrefixId: resolvedTarget.promptPrefixId,
              promptPrefixText: resolvedTarget.promptPrefixText,
            }));
          const preservedSnap: RonaSdStudioSnapshot = {
            ...syncedSnap,
            prompt: sharedPrompt,
            seed: preservedSeed,
          };
          setStudio(preservedSnap);
          hydrateStudioInputs(preservedSnap);
        } else {
          // Brand-new local model with no saved history: share current main prompt,
          // initialize prefix to blank (''), activeLoras to [], and clean negative prompt.
          const cleanNewNeg = resolvedTarget.negativePrompt;
          const needsCleanSync =
            snap.prompt !== sharedPrompt ||
            snap.seed !== preservedSeed ||
            Boolean(snap.promptPrefixId) ||
            Boolean(snap.promptPrefixText) ||
            (Array.isArray(snap.activeLoras) && snap.activeLoras.length > 0);
          const cleanPatch: Record<string, unknown> = {
            prompt: sharedPrompt,
            promptPrefixId: '',
            promptPrefixText: '',
            negativePrompt: cleanNewNeg,
            activeLoras: [],
            hiresFixEnabled: false,
            hiresFixSteps: 0,
            seed: preservedSeed,
          };
          const syncedBaseSnap = needsCleanSync
            ? await window.rona.images
                .updateStudioState(cleanPatch)
                .catch(() => ({
                  ...snap,
                  prompt: sharedPrompt,
                  promptPrefixId: '',
                  promptPrefixText: '',
                  negativePrompt: cleanNewNeg,
                  activeLoras: [],
                  hiresFixEnabled: false,
                  hiresFixSteps: 0,
                  seed: preservedSeed,
                }))
            : snap;
          const preservedSnap: RonaSdStudioSnapshot = {
            ...syncedBaseSnap,
            prompt: sharedPrompt,
            promptPrefixId: '',
            promptPrefixText: '',
            negativePrompt: cleanNewNeg,
            activeLoras: [],
            hiresFixEnabled: false,
            hiresFixSteps: 0,
            seed: preservedSeed,
          };
          setStudio(preservedSnap);
          if (preservedSnap) {
            setAutoUpscale(Boolean(preservedSnap.autoUpscale));
            setAutoUpscaleScale(preservedSnap.autoUpscaleScale === 4 ? 4 : 2);
            setHiresUpscalerModel(
              typeof preservedSnap.hiresUpscalerModel === 'string'
                ? preservedSnap.hiresUpscalerModel
                : ''
            );
            setHiresTileSize(
              typeof preservedSnap.hiresTileSize === 'number' &&
                Number.isFinite(preservedSnap.hiresTileSize) &&
                preservedSnap.hiresTileSize >= 32
                ? Math.round(preservedSnap.hiresTileSize)
                : 128
            );
          }
          hydrateStudioInputs(preservedSnap);
          savePerModelSettingSet(targetKey, buildPerModelSettingSetFromSnap(preservedSnap));
        }
        setModelPickerOpen(false);
      } catch (err) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : '모델 전환에 실패했습니다.',
        });
      }
    },
    [
      buildCurrentWorkState,
      hydrateStudioInputs,
      persistCurrentModelPromptState,
      savePerModelSettingSet,
      seed,
    ]
  );

  const handleSelectServerSdModel = useCallback(
    async (nextServerModelId: string) => {
      if (!window.rona) return;
      const cleanNext = (nextServerModelId || '').trim();
      const prevServerId = (studioRef.current?.serverSelectedModelId || '').trim();
      const workState = buildCurrentWorkState();
      const sharedPrompt = workState.prompt;
      const preservedSeed = workState.seed;
      if (preservedSeed !== seed) {
        setSeed(preservedSeed);
      }
      if (prevServerId && prevServerId !== cleanNext) {
        const prevKey = `server:${prevServerId}`;
        persistCurrentModelPromptState(
          {
            prompt: sharedPrompt,
            negativePrompt: workState.negativePrompt,
            promptPrefixId: workState.promptPrefixId,
            promptPrefixText: workState.promptPrefixText,
          },
          prevKey
        );
        savePerModelSettingSet(prevKey, {
          prompt: sharedPrompt,
          promptPrefixId: workState.promptPrefixId,
          promptPrefixText: workState.promptPrefixText,
          activeLoras: workState.activeLoras,
          width: workState.width,
          height: workState.height,
          steps: workState.steps,
          cfgScale: workState.cfgScale,
          sampler: workState.sampler,
          scheduler: workState.scheduler,
          negativePrompt: workState.negativePrompt,
          hiresFixEnabled: workState.hiresFixEnabled,
          hiresFixScale: workState.hiresFixScale,
          hiresFixDenoise: workState.hiresFixDenoise,
          hiresFixSteps: workState.hiresFixSteps,
          hiresUpscaleMode: workState.hiresUpscaleMode,
          updatedAt: new Date().toISOString(),
        });
      }
      setLoraWeightDrafts({});
      const targetKey = cleanNext ? `server:${cleanNext}` : '';
      const resolvedTarget = resolveModelSwitchTargetState({
        targetKey,
        currentPrompt: sharedPrompt,
        perModelSettings: perModelSettingsRef.current,
        perModelPrompts: perModelPromptsRef.current,
        defaultNegativePrompt: '',
      });
      const savedTarget = resolvedTarget.savedSettingSet;
      try {
        const patch: Record<string, unknown> = {
          serverSelectedModelId: cleanNext,
          seed: preservedSeed,
          prompt: sharedPrompt,
          promptPrefixId: resolvedTarget.promptPrefixId,
          promptPrefixText: resolvedTarget.promptPrefixText,
          negativePrompt: resolvedTarget.negativePrompt,
          ...(savedTarget
            ? {
                activeLoras: savedTarget.activeLoras,
                width: savedTarget.width,
                height: savedTarget.height,
                steps: savedTarget.steps,
                cfgScale: savedTarget.cfgScale,
                sampler: savedTarget.sampler,
                scheduler: savedTarget.scheduler,
                ...(typeof savedTarget.hiresFixEnabled === 'boolean'
                  ? { hiresFixEnabled: savedTarget.hiresFixEnabled }
                  : {}),
                ...(savedTarget.hiresFixScale !== undefined
                  ? { hiresFixScale: savedTarget.hiresFixScale }
                  : {}),
                ...(typeof savedTarget.hiresFixDenoise === 'number'
                  ? { hiresFixDenoise: savedTarget.hiresFixDenoise }
                  : {}),
                ...(typeof savedTarget.hiresFixSteps === 'number'
                  ? { hiresFixSteps: savedTarget.hiresFixSteps }
                  : { hiresFixSteps: 0 }),
                ...(savedTarget.hiresUpscaleMode
                  ? {
                      hiresUpscaleMode: savedTarget.hiresUpscaleMode,
                      hiresFixUpscaler: toHiresFixUpscalerValue(savedTarget.hiresUpscaleMode),
                    }
                  : {}),
              }
            : {
                activeLoras: [],
                hiresFixEnabled: false,
                hiresFixSteps: 0,
              }),
        };
        const nextSnap = await window.rona.images.updateStudioState(patch);
        const preservedSnap: RonaSdStudioSnapshot = {
          ...nextSnap,
          prompt: sharedPrompt,
          promptPrefixId: resolvedTarget.promptPrefixId,
          promptPrefixText: resolvedTarget.promptPrefixText,
          negativePrompt: resolvedTarget.negativePrompt,
          ...(resolvedTarget.hasSavedHistory
            ? {}
            : { activeLoras: [], hiresFixEnabled: false, hiresFixSteps: 0 }),
          seed: preservedSeed,
        };
        setStudio(preservedSnap);
        saveStudioPersistMirror(preservedSnap);
        hydrateStudioInputs(preservedSnap);
        if (targetKey && !resolvedTarget.hasSavedHistory) {
          savePerModelSettingSet(targetKey, buildPerModelSettingSetFromSnap(preservedSnap));
        }
      } catch (err) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : '서버 모델 전환에 실패했습니다.',
        });
      }
    },
    [
      buildCurrentWorkState,
      hydrateStudioInputs,
      persistCurrentModelPromptState,
      savePerModelSettingSet,
      saveStudioPersistMirror,
      seed,
    ]
  );

  const handleOpenModelConfig = useCallback(
    async (targetModelId?: string) => {
      if (!window.rona) return;
      const workState = buildCurrentWorkState();
      await commitParamPatch(workState);
      if (typeof window.rona.models.openSdModelConfig === 'function') {
        try {
          const curSnap = studioRef.current;
          const isSrv = serverIntegrationEnabled && curSnap?.imageBackend === 'server';
          const resolvedServerId = (targetModelId || curSnap?.serverSelectedModelId || '').trim();
          const matchedServerItem = isSrv
            ? (serverModels?.models || curSnap?.serverModels?.models || []).find(
                (m) => m.id === resolvedServerId
              )
            : undefined;
          const updatedSnap = await window.rona.models.openSdModelConfig(
            isSrv
              ? {
                  modelId: resolvedServerId || undefined,
                  isServerModel: true,
                  serverModelName: matchedServerItem?.displayName || resolvedServerId || undefined,
                  serverModelCategory: matchedServerItem?.category,
                }
              : {
                  modelId: targetModelId || selectedModel?.id || curSnap?.selectedModelId,
                }
          );
          if (updatedSnap) {
            setStudio(updatedSnap);
            hydrateStudioInputs(updatedSnap);
          }
          setModelPickerOpen(false);
          return;
        } catch (err) {
          setNotice({
            kind: 'error',
            text: err instanceof Error ? err.message : '모델 설정 모달을 열지 못했습니다.',
          });
          return;
        }
      }
      setModelPickerOpen(false);
      setTab('engine');
    },
    [buildCurrentWorkState, commitParamPatch, hydrateStudioInputs, selectedModel?.id, serverModels?.models]
  );

  const handlePickLocalUpscaler = useCallback(async () => {
    if (!window.rona?.models?.pickSdFile) return;
    setUpscalerActionBusy('pick');
    try {
      const res = await window.rona.models.pickSdFile({
        category: 'upscalers',
        multiple: true,
      });
      const picked = res?.picked || [];
      if (picked.length > 0) {
        const valid = picked.filter((f) => /\.(pth|safetensors|gguf)$/i.test(f.name || f.path));
        if (valid.length === 0) {
          setNotice({
            kind: 'error',
            text: '업스케일러는 .pth, .safetensors, .gguf 파일만 등록할 수 있습니다.',
          });
        } else {
          setNotice({
            kind: 'info',
            text: `업스케일러 ${valid.length}개를 보관함에 등록했습니다.`,
          });
          await loadStudioAll(false);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && !/취소|cancel/i.test(msg)) {
        setNotice({ kind: 'error', text: msg });
      }
    } finally {
      setUpscalerActionBusy(null);
    }
  }, [loadStudioAll]);

  const handleOpenUpscalerHub = useCallback(() => {
    void window.rona?.models.openModelHub({
      tab: 'huggingface',
      mode: 'upscaler',
      hfFilter: 'upscaler',
      civitaiType: 'Upscaler',
      query: 'RealESRGAN',
    });
  }, []);

  const handleInstallRecommendedUpscaler = useCallback(
    async (specId: 'realesrgan-x4plus' | 'realesrgan-x4plus-anime-6b', fallbackQuery: string) => {
      if (!window.rona?.models) return;
      if (typeof window.rona.models.downloadUpscaler !== 'function') {
        void window.rona.models.openModelHub({
          tab: 'huggingface',
          mode: 'upscaler',
          hfFilter: 'upscaler',
          civitaiType: 'Upscaler',
          query: fallbackQuery,
        });
        return;
      }
      setUpscalerActionBusy(specId);
      try {
        const res = await window.rona.models.downloadUpscaler({ id: specId });
        setNotice({
          kind: res?.ok ? 'info' : 'error',
          text: res?.message || '업스케일러 다운로드 요청을 처리했습니다.',
        });
        if (res?.alreadyInstalled) {
          await loadStudioAll(false);
        }
      } catch (err) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : '업스케일러 다운로드를 시작하지 못했습니다.',
        });
      } finally {
        setUpscalerActionBusy(null);
      }
    },
    [loadStudioAll]
  );

  const sanitizeUpscalerStem = useCallback((raw?: string | null): string => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (/^(none|null|off|disabled|default|esrgan|model|lanczos|nearest|bilinear|bicubic|latent(\s*\(.*\))?)$/i.test(trimmed)) {
      return '';
    }
    const base = trimmed.split(/[\\/]/).pop() || '';
    const stem = base.replace(/\.(pth|safetensors|gguf|ckpt|pt|bin|sft)$/i, '').trim();
    if (!stem || /[\\/]/.test(stem) || /\.[a-z0-9]{2,12}$/i.test(stem)) return '';
    if (/^(?:diffusion_pytorch_model|pytorch_model|model|unet|vae|ae|taesd|clip[_-]?[lg]?|t5[_-]?xxl|lora|adapter_model)(?:[._-].*)?$/i.test(stem)) {
      return '';
    }
    return stem;
  }, []);

  const localUpscalers = useMemo(
    () =>
      (studio?.vaultFiles || []).filter(
        (f) => f.category === 'upscalers' && Boolean(sanitizeUpscalerStem(f.name))
      ),
    [studio?.vaultFiles, sanitizeUpscalerStem]
  );

  const remoteUpscalers = useMemo(
    () =>
      Array.isArray(studio?.remoteUpscalers)
        ? studio.remoteUpscalers
            .map((r) => sanitizeUpscalerStem(r))
            .filter(Boolean)
        : [],
    [studio?.remoteUpscalers, sanitizeUpscalerStem]
  );

  const activeUpscalerSummary = useMemo(() => {
    const stripExt = (raw: string) => raw.replace(/\.(pth|safetensors|gguf|pt|bin)$/i, '');
    const selectedRaw = hiresUpscalerModel.trim();
    if (selectedRaw) {
      const matchedLocal = localUpscalers.find(
        (u) =>
          u.name.toLowerCase() === selectedRaw.toLowerCase() ||
          u.path.toLowerCase() === selectedRaw.toLowerCase() ||
          stripExt(u.name).toLowerCase() === stripExt(selectedRaw).toLowerCase()
      );
      const label = matchedLocal
        ? matchedLocal.displayName || stripExt(matchedLocal.name)
        : stripExt(selectedRaw);
      return `선택 · ${label}`;
    }
    const isRemoteBackend =
      effectiveImageBackend === 'forge' ||
      effectiveImageBackend === 'server' ||
      effectiveImageBackend === 'custom_api';
    if (isRemoteBackend && remoteUpscalers.length > 0) {
      return `자동 · ${stripExt(remoteUpscalers[0])}`;
    }
    if (localUpscalers.length > 0) {
      const first = localUpscalers[0];
      return `자동 · ${first.displayName || stripExt(first.name)}`;
    }
    if (remoteUpscalers.length > 0) {
      return `자동 · ${stripExt(remoteUpscalers[0])}`;
    }
    return '기본 제공 · 설정에서 ESRGAN 추가 가능';
  }, [hiresUpscalerModel, localUpscalers, remoteUpscalers, effectiveImageBackend]);

  const hiresUpscaleMethodSummary = useMemo(() => {
    if (hiresUpscaleMode !== 'esrgan') {
      return '잠재 공간 보간';
    }
    const stripExt = (raw: string) => raw.replace(/\.(pth|safetensors|gguf|pt|bin)$/i, '');
    const selectedRaw = hiresUpscalerModel.trim();
    if (selectedRaw && selectedRaw.toLowerCase() !== 'default') {
      const matchedLocal = localUpscalers.find(
        (u) =>
          u.name.toLowerCase() === selectedRaw.toLowerCase() ||
          u.path.toLowerCase() === selectedRaw.toLowerCase() ||
          stripExt(u.name).toLowerCase() === stripExt(selectedRaw).toLowerCase()
      );
      if (matchedLocal) {
        return `ESRGAN · ${matchedLocal.displayName || stripExt(matchedLocal.name)}`;
      }
      const matchedRemote = remoteUpscalers.find(
        (r) =>
          r.toLowerCase() === selectedRaw.toLowerCase() ||
          stripExt(r).toLowerCase() === stripExt(selectedRaw).toLowerCase()
      );
      if (matchedRemote) {
        return `ESRGAN · ${stripExt(matchedRemote)}`;
      }
      if (localUpscalers.length > 0 || remoteUpscalers.length > 0) {
        return `ESRGAN · ${stripExt(selectedRaw)}`;
      }
      return '잠재 공간 보간';
    }
    if (effectiveImageBackend === 'server' && remoteUpscalers.length > 0) {
      return `ESRGAN · ${stripExt(remoteUpscalers[0])}`;
    }
    if (localUpscalers.length > 0) {
      const first = localUpscalers[0];
      return `ESRGAN · ${first.displayName || stripExt(first.name)}`;
    }
    if (remoteUpscalers.length > 0) {
      return `ESRGAN · ${stripExt(remoteUpscalers[0])}`;
    }
    return '잠재 공간 보간';
  }, [hiresUpscaleMode, hiresUpscalerModel, localUpscalers, remoteUpscalers, effectiveImageBackend]);

  const RECOMMENDED_LANA_UPSCALERS: ReadonlyArray<{
    id: 'realesrgan-x4plus' | 'realesrgan-x4plus-anime-6b';
    name: string;
    fileName: string;
    meta: string;
  }> = [
    {
      id: 'realesrgan-x4plus',
      name: 'RealESRGAN_x4plus',
      fileName: 'RealESRGAN_x4plus.pth',
      meta: '4× · 64MB · 실사·범용',
    },
    {
      id: 'realesrgan-x4plus-anime-6b',
      name: 'RealESRGAN_x4plus_anime_6B',
      fileName: 'RealESRGAN_x4plus_anime_6B.pth',
      meta: '4× · 17MB · 일러스트',
    },
  ];

  const handleGenerate = async () => {
    if (localGeneratingRef.current) return;
    if (!window.rona || !latestPromptValuesRef.current.prompt.trim()) return;
    const workState = buildCurrentWorkState();
    persistCurrentModelPromptState({
      prompt: workState.prompt,
      negativePrompt: workState.negativePrompt,
      promptPrefixId: workState.promptPrefixId,
      promptPrefixText: workState.promptPrefixText,
    });
    const rawBatchCount = batchCountCommitRef.current ? batchCountCommitRef.current() : batchCount;
    const effectiveBatchCount = Math.max(1, Math.min(20, Math.round(Number(rawBatchCount) || 1)));
    if (effectiveBatchCount !== batchCount) {
      setBatchCount(effectiveBatchCount);
    }
    const wasRandomSeedRequest = workState.seed < 0;
    const startTs = Date.now();
    let activeBatchIdx = 1;
    cancelRequestedRef.current = false;
    const explicitBatchSeeds = generateBatchSeeds(
      workState.seed,
      effectiveBatchCount,
      lastGeneratedSeedRef.current
    );
    if (explicitBatchSeeds.length > 0) {
      lastGeneratedSeedRef.current = explicitBatchSeeds[explicitBatchSeeds.length - 1];
    }
    stopDetachedGenPoll();
    localGeneratingRef.current = true;
    setNotice(null);
    setStudioDiagViewerOpen(false);
    highWaterPercentRef.current = 0;
    activeRunHiresFixRef.current = Boolean(workState.hiresFixEnabled);
    activeGenStartTsRef.current = startTs;
    setGenStartedAt(startTs);
    setGenRunId((prev) => prev + 1);
    setGenRunStatus('running');
    setGenerating(true);
    setBatchProgress(
      effectiveBatchCount > 1 ? { current: 1, total: effectiveBatchCount, completed: 0 } : null
    );
    setProgress({
      phase: serverBackendActive ? '이미지 모델 로드 중...' : 'SD 엔진 준비 중...',
      percent: 0,
      ...(effectiveBatchCount > 1 ? { batchIndex: 1, batchTotal: effectiveBatchCount } : {}),
    });

    const reqBackend =
      (effectiveImageBackend as RonaImageGenerateRequest['backend']) || 'sd';
    const payloadLoras =
      reqBackend === 'server'
        ? resolveServerPayloadLoras(workState.activeLoras, serverLoraModels)
        : filterEnabledPayloadLoras(workState.activeLoras);

    void window.rona.storage
      .set('lana_draft_v1', { prompt: workState.prompt, negativePrompt: workState.negativePrompt })
      .catch(() => undefined);

    const pushCompletedResult = (item: {
      id?: string;
      dataUrl: string;
      seed: number;
      wasRandomSeed?: boolean;
      model: string;
      backend: string;
      elapsedMs: number;
      width?: number;
      height?: number;
      timingSummary?: string;
    }) => {
      if (!item.dataUrl) return;
      if (typeof item.seed === 'number' && Number.isFinite(item.seed) && item.seed > 0) {
        lastGeneratedSeedRef.current = Math.floor(item.seed);
      }
      const entryId = item.id || `lana-res-${Date.now()}-${item.seed}`;
      const normalized = {
        ...item,
        id: entryId,
        wasRandomSeed: item.wasRandomSeed ?? wasRandomSeedRequest,
      };
      setLatestResult(normalized);
      setRecentResults((prev) => {
        const deduped = prev.filter(
          (x) => x.id !== entryId && (item.id ? x.id !== item.id : x.dataUrl !== item.dataUrl)
        );
        return [normalized, ...deduped].slice(0, 20);
      });
    };

    let terminalRunStatus: LanaRunStatus = 'done';
    try {
      const res = await window.rona.images.generate({
        prompt: workState.prompt,
        negativePrompt: workState.negativePrompt,
        promptPrefixId: workState.promptPrefixId,
        promptPrefixText: workState.promptPrefixText,
        promptSuffixText: promptSuffixRef.current,
        backend: reqBackend,
        modelId: selectedModel?.id,
        ...(reqBackend === 'server'
          ? {
              serverModelId: studio?.serverSelectedModelId || undefined,
              serverVaeId: studio?.serverSelectedVaeId || undefined,
              serverClipLId: studio?.serverSelectedClipLId || undefined,
              serverClipGId: studio?.serverSelectedClipGId || undefined,
              serverT5xxlId: studio?.serverSelectedT5xxlId || undefined,
              serverLlmEncoderId: studio?.serverSelectedLlmEncoderId || undefined,
            }
          : {}),
        width: workState.width,
        height: workState.height,
        steps: workState.steps,
        cfgScale: workState.cfgScale,
        seed: workState.seed,
        batchSeeds: explicitBatchSeeds,
        sampler: workState.sampler,
        scheduler: workState.scheduler,
        clipSkip: workState.clipSkip,
        ...(reqBackend === 'server' && typeof appliedFlowShift === 'number'
          ? { flowShift: appliedFlowShift }
          : {}),
        ...(reqBackend === 'server' && typeof appliedDistilledGuidance === 'number'
          ? { distilledGuidance: appliedDistilledGuidance }
          : {}),
        vaeTileSize: workState.vaeTileSize >= 64 ? workState.vaeTileSize : undefined,
        hiresFixEnabled: workState.hiresFixEnabled,
        hiresFixScale: workState.hiresFixScale,
        hiresFixDenoise: workState.hiresFixDenoise,
        hiresFixSteps: workState.hiresFixSteps,
        hiresUpscaleMode: workState.hiresUpscaleMode,
        hiresFixUpscaler: workState.hiresFixUpscaler,
        autoUpscale: workState.autoUpscale,
        autoUpscaleScale: workState.autoUpscaleScale,
        hiresUpscalerModel: workState.hiresUpscalerModel,
        hiresTileSize: workState.hiresTileSize,
        loras: payloadLoras,
        initImageDataUrl: initImage || undefined,
        denoisingStrength: initImage ? denoise : undefined,
        batchCount: effectiveBatchCount,
        saveToGallery: true,
        onProgress: (p) => {
          const nextBatchIdx =
            typeof p.batchIndex === 'number' && p.batchIndex >= 1 ? p.batchIndex : activeBatchIdx;
          const nextBatchTotal =
            typeof p.batchTotal === 'number' && p.batchTotal > 1
              ? p.batchTotal
              : effectiveBatchCount;
          const batchAdvanced = nextBatchIdx !== activeBatchIdx;
          if (batchAdvanced) {
            activeBatchIdx = nextBatchIdx;
            highWaterPercentRef.current = 0;
            activeGenStartTsRef.current = Date.now();
            setGenStartedAt(activeGenStartTsRef.current);
          }
          if (nextBatchTotal > 1) {
            setBatchProgress((prev) => ({
              current: nextBatchIdx,
              total: nextBatchTotal,
              completed: p.completedImage
                ? Math.max(prev?.completed ?? 0, p.completedImage.batchIndex)
                : prev?.completed ?? 0,
            }));
          }
          if (p.completedImage?.dataUrl) {
            pushCompletedResult({
              id: p.completedImage.galleryItemId,
              dataUrl: p.completedImage.dataUrl,
              seed: p.completedImage.seed,
              model: p.completedImage.model,
              backend: p.completedImage.backend,
              elapsedMs: p.completedImage.elapsedMs,
              width: p.completedImage.width,
              height: p.completedImage.height,
              timingSummary: p.completedImage.timingSummary,
            });
          }
          const resolvedProg = resolveLanaProgressPresentation(p, activeGenStartTsRef.current, {
            hiresFixEnabled: activeRunHiresFixRef.current,
            highWaterPercent: highWaterPercentRef.current,
            expectedSteps: workState.steps,
          });
          highWaterPercentRef.current = resolvedProg.percent;
          setProgress((prev) => {
            const basePrev = batchAdvanced ? null : prev;
            const mergedTeMs = Math.max(basePrev?.stageTeMs || 0, p.stageTeMs || 0);
            const mergedDitMs = Math.max(basePrev?.stageDitMs || 0, p.stageDitMs || 0);
            const mergedHiresMs = Math.max(
              basePrev?.stageHiresMs || basePrev?.hiresMs || 0,
              p.stageHiresMs || p.hiresMs || 0
            );
            const mergedVaeMs = Math.max(basePrev?.stageVaeMs || 0, p.stageVaeMs || 0);
            const mergedUpscaleMs = Math.max(
              basePrev?.stageUpscaleMs || basePrev?.upscaleMs || 0,
              p.stageUpscaleMs || p.upscaleMs || 0
            );
            return {
              ...p,
              phase: resolvedProg.phaseLabel,
              step: resolvedProg.step,
              totalSteps: resolvedProg.totalSteps || p.totalSteps,
              percent: resolvedProg.percent,
              ...(mergedTeMs > 0 ? { stageTeMs: mergedTeMs } : {}),
              ...(mergedDitMs > 0 ? { stageDitMs: mergedDitMs } : {}),
              ...(mergedHiresMs > 0
                ? { stageHiresMs: mergedHiresMs, hiresMs: mergedHiresMs }
                : {}),
              ...(mergedVaeMs > 0 ? { stageVaeMs: mergedVaeMs } : {}),
              ...(mergedUpscaleMs > 0
                ? { stageUpscaleMs: mergedUpscaleMs, upscaleMs: mergedUpscaleMs }
                : {}),
              previewDataUrl: batchAdvanced
                ? p.previewDataUrl
                : p.previewDataUrl ?? prev?.previewDataUrl,
            };
          });
        },
      });
      const finalElapsed = res.elapsedMs || Date.now() - startTs;
      pushCompletedResult({
        id: res.galleryItemId,
        dataUrl: res.dataUrl,
        seed: res.seed,
        model: res.model,
        backend: res.backend,
        elapsedMs: finalElapsed,
        width: res.width ?? workState.width,
        height: res.height ?? workState.height,
        timingSummary: res.timingSummary,
      });
      const resolvedTotal = res.batchTotal ?? effectiveBatchCount;
      const resolvedDone = res.batchCompleted ?? 1;
      if (res.cancelled || cancelRequestedRef.current) {
        terminalRunStatus = 'cancelled';
        if (resolvedDone > 0) {
          setNotice({
            kind: 'info',
            text: `${resolvedDone} / ${resolvedTotal}장 갤러리 저장 후 남은 생성을 중단했습니다.`,
          });
        }
      } else {
        terminalRunStatus = 'done';
        if (resolvedTotal > 1) {
          setNotice({
            kind: 'info',
            text: `${resolvedDone}장 연속 생성이 완료되었습니다.`,
          });
        }
      }
      const st = await window.rona.models.getStatus();
      setEngineStatus(st);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isAbort =
        cancelRequestedRef.current ||
        (err instanceof DOMException && err.name === 'AbortError') ||
        /abort|중단/i.test(msg);
      terminalRunStatus = isAbort ? 'cancelled' : 'error';
      if (!isAbort) {
        setNotice({ kind: 'error', text: msg });
      }
    } finally {
      localGeneratingRef.current = false;
      cancelRequestedRef.current = false;
      highWaterPercentRef.current = 0;
      activeRunHiresFixRef.current = false;
      setGenRunStatus(terminalRunStatus);
      setGenerating(false);
      setGenStartedAt(null);
      setProgress(null);
      setBatchProgress(null);
    }
  };

  const handleCancelGenerate = async () => {
    cancelRequestedRef.current = true;
    setProgress((prev) => (prev ? { ...prev, phase: '생성 중단 중...' } : prev));
    await window.rona?.images.cancel();
  };

  const handleAddLoraToStack = (
    nameOrPath: string,
    weightVal?: number,
    explicitPath?: string,
    options?: { useRecommendedIfDefault?: boolean }
  ) => {
    const clean = nameOrPath.trim();
    const resolvedPath = (explicitPath || clean).trim();
    if (!clean && !resolvedPath) return;

    const fallbackName = clean
      ? stripModelFileExtension(clean)
      : stripModelFileExtension(resolvedPath);
    const meta = resolveLoraMetadata(
      { name: fallbackName, path: resolvedPath },
      studio?.loraMetadata,
      loraExtMetaMap
    );
    const displayName = resolveLoraDisplayName(
      { name: fallbackName, path: resolvedPath },
      meta,
      activeLoras
    );

    const recStrength = meta?.preferredWeight;
    const useRec =
      (weightVal === undefined || options?.useRecommendedIfDefault) &&
      typeof recStrength === 'number' &&
      Number.isFinite(recStrength);
    const w = useRec
      ? recStrength
      : typeof weightVal === 'number' && Number.isFinite(weightVal)
        ? weightVal
        : 1;

    const newItem: RonaLoraInput = {
      id: `lora-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: displayName,
      path: resolvedPath || clean,
      weight: w,
      enabled: true,
    };
    updateActiveLoras([...activeLoras, newItem]);
  };

  const handleSaveLoraEditorMeta = async (
    lora: RonaLoraInput,
    idx: number,
    existingMeta: RonaLoraMetadataEntry | null
  ) => {
    if (!window.rona) return;
    const words = normalizeLoraTriggerWords(editLoraTriggersText);
    const parsedRec = editLoraRecStrength.trim() ? Number(editLoraRecStrength.trim()) : NaN;
    const validRec = Number.isFinite(parsedRec) ? parsedRec : undefined;
    const cleanBase = editLoraBaseModel.trim() || undefined;
    const cleanVariant = editLoraVariant || undefined;
    const cleanDisplayName = editLoraDisplayName.trim() || undefined;
    const cleanSourceUrl = editLoraSourceUrl.trim() || undefined;
    const cleanNotes = editLoraNotes.trim() || undefined;

    const nextEntry: RonaLoraMetadataEntry = {
      triggerWords: words,
      ...(validRec !== undefined ? { preferredWeight: validRec } : {}),
      ...(cleanBase ? { baseModel: cleanBase } : {}),
      ...(cleanVariant ? { modelVariant: cleanVariant } : {}),
      ...(cleanDisplayName ? { displayName: cleanDisplayName } : {}),
      ...(cleanSourceUrl ? { sourceUrl: cleanSourceUrl } : {}),
      ...(cleanNotes ? { notes: cleanNotes } : {}),
    };

    const metaKey = lora.path || lora.name;
    const nextExtMap = { ...loraExtMetaMap };
    const localKeys = buildLocalLoraMetaKeys({
      id: lora.id,
      name: cleanDisplayName || lora.name,
      path: lora.path,
    });
    for (const k of localKeys) {
      nextExtMap[k] = nextEntry;
    }
    setLoraExtMetaMap(nextExtMap);

    try {
      await Promise.all([
        window.rona.models.saveLoraMeta(metaKey, {
          triggerWords: words,
          preferredWeight: validRec,
          baseModel: cleanBase,
          modelVariant: cleanVariant,
          displayName: cleanDisplayName ?? existingMeta?.displayName,
          sourceUrl: cleanSourceUrl ?? existingMeta?.sourceUrl,
          notes: cleanNotes ?? existingMeta?.notes,
        }),
        window.rona.storage.set(LORA_EXT_META_STORAGE_KEY, nextExtMap),
      ]);

      if (cleanDisplayName && cleanDisplayName !== lora.name) {
        const nextLoras = activeLoras.map((item, i) =>
          i === idx ? { ...item, name: cleanDisplayName } : item
        );
        updateActiveLoras(nextLoras);
      }

      setEditingLoraMetaId(null);
      await loadStudioAll(false);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'LoRA 메타데이터 저장 실패',
      });
    }
  };

  const handlePickVaultFileForSlot = async (
    category: 'checkpoints' | 'vae' | 'encoders',
    setter?: (path: string, name: string) => void
  ) => {
    if (!window.rona) return;
    try {
      const res = await window.rona.models.pickSdFile({
        category,
        multiple: false,
      });
      const first = res.picked?.[0];
      if (first && setter) {
        setter(first.path, first.name);
      }
      await loadStudioAll(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('취소')) setNotice({ kind: 'error', text: msg });
    }
  };

  const handleSaveNewSdModel = async () => {
    if (!window.rona || !newModelPath.trim()) {
      setNotice({ kind: 'error', text: '체크포인트 또는 DiT 모델 파일을 먼저 선택해 주세요.' });
      return;
    }
    try {
      const snap = await window.rona.models.saveSdModel({
        name:
          newModelName.trim() ||
          newModelPath.split(/[\\/]/).pop()?.replace(/\.(safetensors|gguf|ckpt)$/i, '') ||
          'Lana SD 모델',
        kind: addingModelKind,
        ...(addingModelKind === 'dit'
          ? { ditModelPath: newModelPath.trim() }
          : { checkpointPath: newModelPath.trim() }),
        ...(newVaePath ? { vaePath: newVaePath } : {}),
        ...(newT5Path ? { t5xxlPath: newT5Path } : {}),
        ...(newClipLPath ? { clipLPath: newClipLPath } : {}),
      });
      setStudio(snap);
      hydrateStudioInputs(snap);
      setNewModelName('');
      setNewModelPath('');
      setNewVaePath('');
      setNewT5Path('');
      setNewClipLPath('');
      setModelPickerOpen(false);
      setNotice({ kind: 'info', text: '새 로컬 SD 모델을 등록하고 활성화했습니다.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : '모델 등록 실패' });
    }
  };

  const handleRunImageSearch = async () => {
    const q = imageSearchQuery.trim();
    if (!q) {
      setImageSearchResults([]);
      setImageSearchHint('찾고 싶은 장면이나 분위기를 입력해 주세요.');
      return;
    }
    if (!window.rona?.gallery?.search) {
      setImageSearchHint('현재 앱 버전에서는 이미지 검색을 지원하지 않습니다.');
      return;
    }
    setImageSearchBusy(true);
    setImageSearchHint('');
    try {
      const res = await window.rona.gallery.search({ query: q, limit: 24 });
      const hits = res.hits || [];
      setImageSearchResults(hits);
      if (hits.length === 0) {
        setImageSearchHint(res.message || '일치하는 이미지를 찾지 못했습니다.');
      } else if (res.usedEmbedding) {
        setImageSearchHint(`유사 이미지 ${hits.length}장을 찾았습니다.`);
      } else {
        setImageSearchHint(`검색 결과 ${hits.length}장을 찾았습니다.`);
      }
    } catch (err) {
      setImageSearchResults([]);
      setImageSearchHint(
        err instanceof Error ? err.message : '이미지 검색 중 문제가 발생했습니다.'
      );
    } finally {
      setImageSearchBusy(false);
    }
  };

  const serverCatalogModels = useMemo(
    () => serverModels?.models || studio?.serverModels?.models || [],
    [serverModels?.models, studio?.serverModels?.models]
  );
  const serverMainModels = useMemo(
    () =>
      serverCatalogModels.filter(
        (m) => m.category === 'checkpoints' || m.category === 'diffusion_models'
      ),
    [serverCatalogModels]
  );
  const serverLoraModels = useMemo(
    () => serverCatalogModels.filter((m) => m.category === 'loras'),
    [serverCatalogModels]
  );
  const serverVaeModels = useMemo(
    () => serverCatalogModels.filter((m) => m.category === 'vae'),
    [serverCatalogModels]
  );
  const serverEncoderModels = useMemo(
    () =>
      serverCatalogModels.filter(
        (m) => m.category === 'text_encoders' || String(m.category) === 'encoders'
      ),
    [serverCatalogModels]
  );
  const serverUpscalerModels = useMemo(
    () =>
      serverCatalogModels.filter((m) =>
        String(m.category || '').toLowerCase().includes('upscal')
      ),
    [serverCatalogModels]
  );
  const serverUpscalerNames = useMemo(() => {
    const names = new Set<string>();
    for (const m of serverUpscalerModels) {
      const n = sanitizeUpscalerStem(m.filename || m.displayName || m.id || '');
      if (n) names.add(n);
    }
    for (const n of remoteUpscalers) {
      const clean = sanitizeUpscalerStem(n);
      if (clean) names.add(clean);
    }
    return Array.from(names);
  }, [serverUpscalerModels, remoteUpscalers, sanitizeUpscalerStem]);

  const hasValidEsrganUpscaler = useMemo(() => {
    if (effectiveImageBackend === 'server') return serverUpscalerNames.length > 0;
    if (localUpscalers.length > 0) return true;
    if (effectiveImageBackend !== 'sd' && remoteUpscalers.length > 0) return true;
    return false;
  }, [effectiveImageBackend, serverUpscalerNames.length, localUpscalers.length, remoteUpscalers.length]);

  useEffect(() => {
    if (!hasValidEsrganUpscaler && hiresUpscaleMode === 'esrgan') {
      setHiresUpscaleMode('latent');
    }
  }, [hasValidEsrganUpscaler, hiresUpscaleMode]);
  const isServerConnected = Boolean(serverStatus?.reachable) || serverCatalogModels.length > 0;
  const serverSelectedMain = useMemo(
    () => serverMainModels.find((m) => m.id === studio?.serverSelectedModelId),
    [serverMainModels, studio?.serverSelectedModelId]
  );
  const serverSelectedMainConvertible = useMemo(() => {
    const fn = (serverSelectedMain?.filename || '').trim().toLowerCase();
    return Boolean(fn && !fn.endsWith('.gguf') && /\.(safetensors|sft|ckpt|pt|pth|bin)$/i.test(fn));
  }, [serverSelectedMain?.filename]);

  // Poll PC server GGUF quantization conversion status while running
  useEffect(() => {
    if (!pcConvertJob || (pcConvertJob.status !== 'queued' && pcConvertJob.status !== 'running')) {
      return;
    }
    let cancelled = false;
    let pollInFlight = false;
    const poll = async () => {
      if (cancelled || pollInFlight || !window.rona?.models?.getSdConvertStatus) return;
      if (document.visibilityState === 'hidden') return;
      pollInFlight = true;
      try {
        const res = await window.rona.models.getSdConvertStatus({ jobId: pcConvertJob.id });
        if (cancelled || !res?.ok) return;
        const raw = (res.job || res.active || res.latest) as Record<string, unknown> | null;
        if (!raw) return;
        const nextJob = {
          id: String(raw.id || pcConvertJob.id),
          status: String(raw.status || ''),
          stage: String(raw.stage || ''),
          stageLabel: String(raw.stageLabel || ''),
          percent: typeof raw.percent === 'number' ? raw.percent : 0,
          message: String(raw.message || ''),
          weightType: String(raw.weightType || pcConvertJob.weightType),
          sourceDisplayName: String(raw.sourceDisplayName || pcConvertJob.sourceDisplayName),
          sourceFileName: String(raw.sourceFileName || pcConvertJob.sourceFileName),
          usedInt8Preprocess: Boolean(raw.usedInt8Preprocess),
          outputModelId: String(raw.outputModelId || ''),
          outputFileName: String(raw.outputFileName || ''),
          sourceDeleted: Boolean(raw.sourceDeleted),
          error: typeof raw.error === 'string' && raw.error ? raw.error : null,
        };
        setPcConvertJob(nextJob);
        if (
          nextJob.status !== 'queued' &&
          nextJob.status !== 'running' &&
          handledPcConvertDoneRef.current !== nextJob.id
        ) {
          handledPcConvertDoneRef.current = nextJob.id;
          if (nextJob.status === 'done') {
            await refreshServerCatalog(false);
            if (nextJob.outputModelId) {
              await handleSelectServerSdModel(nextJob.outputModelId);
            }
            const okMsg = `GGUF(${nextJob.weightType}) 변환 완료: ${nextJob.outputFileName}${
              nextJob.sourceDeleted ? ' (원본 정리됨)' : ''
            }`;
            setNotice({ kind: 'info', text: okMsg });
            void window.rona?.ui?.toast?.(okMsg, { tone: 'success' }).catch(() => undefined);
          } else if (nextJob.status === 'cancelled') {
            const cMsg = 'GGUF 양자화 변환을 취소했습니다.';
            setNotice({ kind: 'info', text: cMsg });
            void window.rona?.ui?.toast?.(cMsg, { tone: 'info' }).catch(() => undefined);
          } else if (nextJob.status === 'error') {
            const eMsg = nextJob.error || 'GGUF 양자화 변환 중 오류가 발생했습니다.';
            setNotice({ kind: 'error', text: eMsg });
            void window.rona?.ui?.toast?.(eMsg, { tone: 'error' }).catch(() => undefined);
          }
        }
      } catch {
        // Ignore transient poll errors
      } finally {
        pollInFlight = false;
      }
    };
    let timer: number | null = null;
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const start = (runImmediately = false) => {
      if (cancelled || document.visibilityState === 'hidden') return;
      if (runImmediately) void poll();
      if (timer === null) {
        timer = window.setInterval(() => {
          void poll();
        }, 1200);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stop();
      else start(true);
    };
    start(false);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [handleSelectServerSdModel, pcConvertJob, refreshServerCatalog]);

  const handleStartPcServerModelConvert = useCallback(async () => {
    if (!window.rona?.models?.convertSdModel || !serverSelectedMain) return;
    setPcConvertStarting(true);
    try {
      const res = await window.rona.models.convertSdModel({
        modelId: serverSelectedMain.id,
        weightType: pcConvertGrade,
        deleteSource: pcConvertDeleteSource,
        async: true,
        target: 'server',
      });
      if (!res?.ok || !res.job) {
        throw new Error('GGUF 양자화 변환을 시작하지 못했습니다.');
      }
      const raw = res.job;
      setPcConvertJob({
        id: String(raw.id || res.jobId || ''),
        status: String(raw.status || 'running'),
        stage: String(raw.stage || 'queued'),
        stageLabel: String(raw.stageLabel || '변환 준비 중'),
        percent: typeof raw.percent === 'number' ? raw.percent : 0,
        message: String(raw.message || ''),
        weightType: String(raw.weightType || pcConvertGrade),
        sourceDisplayName: String(raw.sourceDisplayName || serverSelectedMain.displayName),
        sourceFileName: String(raw.sourceFileName || serverSelectedMain.filename),
        usedInt8Preprocess: Boolean(raw.usedInt8Preprocess),
        outputModelId: String(raw.outputModelId || ''),
        outputFileName: String(raw.outputFileName || ''),
        sourceDeleted: Boolean(raw.sourceDeleted),
        error: typeof raw.error === 'string' && raw.error ? raw.error : null,
      });
      setPcConvertPanelOpen(false);
      void window.rona?.ui
        ?.toast?.(`${serverSelectedMain.displayName} ${pcConvertGrade} GGUF 변환을 시작했습니다.`, {
          tone: 'info',
        })
        .catch(() => undefined);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GGUF 양자화 변환 시작에 실패했습니다.';
      setNotice({ kind: 'error', text: msg });
      void window.rona?.ui?.toast?.(msg, { tone: 'error' }).catch(() => undefined);
    } finally {
      setPcConvertStarting(false);
    }
  }, [pcConvertDeleteSource, pcConvertGrade, serverSelectedMain]);

  const handleCancelPcServerModelConvert = useCallback(async () => {
    if (!window.rona?.models?.cancelSdConvert) return;
    await window.rona.models
      .cancelSdConvert({ jobId: pcConvertJob?.id })
      .catch(() => undefined);
  }, [pcConvertJob?.id]);
  const serverSelectedVae = useMemo(
    () => serverVaeModels.find((m) => m.id === studio?.serverSelectedVaeId),
    [serverVaeModels, studio?.serverSelectedVaeId]
  );
  const serverSelectedEncoders = useMemo(
    () =>
      [
        studio?.serverSelectedClipLId,
        studio?.serverSelectedClipGId,
        studio?.serverSelectedT5xxlId,
        studio?.serverSelectedLlmEncoderId,
      ]
        .map((id) => (id ? serverEncoderModels.find((m) => m.id === id) : undefined))
        .filter((m): m is (typeof serverEncoderModels)[number] => Boolean(m)),
    [
      studio?.serverSelectedClipLId,
      studio?.serverSelectedClipGId,
      studio?.serverSelectedT5xxlId,
      studio?.serverSelectedLlmEncoderId,
      serverEncoderModels,
    ]
  );

  const filteredVaultLoras = useMemo(() => {
    if (!loraPickerOpen) return [];
    const q = debouncedLoraPickerSearch.trim().toLowerCase();
    if (!q) return vaultLoras;
    return vaultLoras.filter((lf) => {
      const ref = { name: stripModelFileExtension(lf.name), path: lf.path, fileName: lf.name };
      const hm = resolveLoraMetadata(ref, studio?.loraMetadata, loraExtMetaMap);
      const dn = resolveLoraDisplayName(ref, hm, activeLoras, lf.displayName);
      const vt =
        normalizeModelVariantTag(hm?.modelVariant || lf.modelVariant) ||
        inferModelVariantTag({
          baseModel: hm?.baseModel,
          name: ref.name,
          filePath: lf.path,
          fileName: lf.name,
        });
      return `${dn} ${lf.name} ${lf.path} ${hm?.baseModel || ''} ${vt || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [
    loraPickerOpen,
    vaultLoras,
    debouncedLoraPickerSearch,
    studio?.loraMetadata,
    loraExtMetaMap,
    activeLoras,
  ]);

  const filteredLocalModels = useMemo(() => {
    if (!modelPickerOpen) return [];
    const models = studio?.models || [];
    const q = debouncedModelPickerSearch.trim().toLowerCase();
    if (!q) return models;
    return models.filter((m) => {
      const mv =
        normalizeModelVariantTag(m.modelVariant) ||
        inferModelVariantTag({
          name: m.name,
          filePath: m.ditModelPath || m.checkpointPath,
          tags: m.tags,
        });
      return `${m.name} ${mv || ''} ${(m.tags || []).join(' ')} ${m.originalFileName || ''} ${m.checkpointPath || ''} ${m.ditModelPath || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [modelPickerOpen, studio?.models, debouncedModelPickerSearch]);

  const serverOntologyGuidance = useMemo(
    () =>
      serverBackendActive && ontologyAdviceEnabled
        ? evaluateServerOntologyGuidance({
            mainModel: serverSelectedMain,
            activeLoras,
            serverLoras: serverLoraModels,
            selectedVae: serverSelectedVae,
            selectedEncoders: serverSelectedEncoders,
            steps,
            cfgScale,
            sampler,
            scheduler,
            vaeTiling: studio?.vaeTiling,
            keepClipOnCpu: studio?.keepClipOnCpu,
            keepVaeOnCpu: studio?.keepVaeOnCpu,
            vramTotalMb: serverStatus?.gpu?.vramTotalMb,
          })
        : { hasTurboLora: false, advisories: [], recommendedApply: null },
    [
      serverBackendActive,
      ontologyAdviceEnabled,
      studio?.vaeTiling,
      studio?.keepClipOnCpu,
      studio?.keepVaeOnCpu,
      serverSelectedMain,
      activeLoras,
      serverLoraModels,
      serverSelectedVae,
      studio?.serverSelectedClipLId,
      studio?.serverSelectedClipGId,
      studio?.serverSelectedT5xxlId,
      studio?.serverSelectedLlmEncoderId,
      serverEncoderModels,
      steps,
      cfgScale,
      sampler,
      scheduler,
      serverStatus?.gpu?.vramTotalMb,
    ]
  );

  const handleToggleOntologyAdvice = useCallback(async (nextEnabled: boolean) => {
    setOntologyAdviceEnabled(nextEnabled);
    setOntologyAdviceSaving(true);
    try {
      await window.rona?.storage.set(ONTOLOGY_ADVICE_STORAGE_KEY, nextEnabled).catch(() => undefined);
      const updated = await window.rona?.images
        .updateStudioState({ ontologyAdviceEnabled: nextEnabled })
        .catch(() => null);
      if (updated) {
        setStudio(updated);
        if (updated.serverStatus) setServerStatus(updated.serverStatus);
      }
      void window.rona?.ui
        .toast(
          nextEnabled
            ? '권장 설정 알림을 켰습니다.'
            : '권장 설정 알림을 껐습니다. 엔진 설정에서 다시 켤 수 있습니다.'
        )
        .catch(() => undefined);
    } finally {
      setOntologyAdviceSaving(false);
    }
  }, []);

  const handleToggleVideoSpecWarning = useCallback(async (nextEnabled: boolean) => {
    setVideoSpecWarningEnabled(nextEnabled);
    saveLocalVideoSpecWarningPref(nextEnabled);
    await window.rona?.storage.set(VIDEO_SPEC_WARNING_STORAGE_KEY, nextEnabled).catch(() => undefined);
    void window.rona?.ui
      .toast(
        nextEnabled
          ? '영상 사양 경고를 켰습니다.'
          : '영상 사양 경고를 껐습니다. 영상 설정에서 다시 켤 수 있습니다.'
      )
      .catch(() => undefined);
  }, []);

  const handleFindVideoModelInHub = useCallback((item: RonaVideoRecommendedModel) => {
    void window.rona?.models.openModelHub({
      tab: 'huggingface',
      mode: 'video',
      hfFilter: 'video',
      query: item.searchQuery,
    });
  }, []);

  const handleInstallVideoModelBundle = useCallback(
    async (modelKey: string, optionalGroup?: 't2v_first_frame' | 'high_noise') => {
      if (installingVideoBundleKey) return;
      setInstallingVideoBundleKey(modelKey);
      try {
        const installer = window.rona?.videos?.installModelBundle;
        if (!installer) {
          const fallbackOpt = (VIDEO_MODEL_CATALOG[videoExecMode] || []).find(
            (m) => m.id === modelKey
          );
          void window.rona?.models.openModelHub({
            tab: 'huggingface',
            mode: 'video',
            hfFilter: 'video',
            query: fallbackOpt
              ? resolveVideoModelHubQuery(fallbackOpt, videoRecommendedModels)
              : modelKey,
          });
          return;
        }
        const res = await installer({ modelKey, ...(optionalGroup ? { optionalGroup } : {}) });
        if (res?.message) {
          setVideoStatusNotice({
            tone: res.ok ? 'info' : 'warning',
            text: res.message,
          });
          void window.rona?.ui
            .toast(res.message, { tone: res.ok ? 'success' : 'info' })
            .catch(() => undefined);
        }
        const refreshed = await window.rona?.videos?.getCapabilities?.().catch(() => null);
        if (refreshed?.backends && Array.isArray(refreshed.backends)) {
          setVideoCapabilities(refreshed.backends);
        }
        setVideoCapsReady(true);
      } catch (err) {
        setVideoStatusNotice({
          tone: 'warning',
          text: sanitizeVideoBannerError(err instanceof Error ? err.message : ''),
        });
      } finally {
        setInstallingVideoBundleKey(null);
      }
    },
    [installingVideoBundleKey, videoExecMode, videoRecommendedModels]
  );

  const handleSelectVideoExecMode = useCallback(
    (nextMode: RonaVideoExecutionMode) => {
      if (!serverIntegrationEnabled && nextMode === 'server') return;
      setVideoExecMode(nextMode);
      const nextCap = videoCapabilities.find((b) => b.mode === nextMode);
      const nextDetected = nextCap?.detectedModels || [];
      setVideoModelPreset((prev) =>
        resolvePreferredVideoModelPreset(nextMode, nextDetected, prev, nextCap)
      );
      setVideoStatusNotice(null);
    },
    [serverIntegrationEnabled, videoCapabilities]
  );

  const applyVideoReferenceImage = useCallback(
    (dataUrl: string, dims: { width: number; height: number }) => {
      const cleanUrl = (dataUrl || '').trim();
      if (!cleanUrl) {
        setVideoStatusNotice({
          tone: 'warning',
          text: '선택한 참조 이미지를 불러올 수 없습니다. 다른 이미지를 선택해 주세요.',
        });
        return;
      }
      setVideoInitImage(cleanUrl);
      setVideoResult(null);
      setVideoStatusNotice(null);
      setVideoFraming((prev) => {
        const next: VideoFramingState = {
          ...prev,
          sourceWidth: dims.width,
          sourceHeight: dims.height,
          panX: 0,
          panY: 0,
          zoom: 1,
        };
        const isFixedResolutionModel = videoModelPreset === 'neodragon';
        if (
          VIDEO_MODE_ENABLED &&
          !isFixedResolutionModel &&
          next.fitMode === 'match_source' &&
          dims.width > 0 &&
          dims.height > 0
        ) {
          void import('./components/VideoFramingControl').then((m) => {
            const matched = m.computeMatchedVideoDimensions(dims.width, dims.height);
            setVideoWidth(matched.width);
            setVideoHeight(matched.height);
          });
        }
        return next;
      });
    },
    [videoModelPreset]
  );

  const handlePickVideoReferenceImage = useCallback(async () => {
    if (!window.rona?.gallery?.pick) {
      setVideoStatusNotice({
        tone: 'warning',
        text: '갤러리 선택 기능을 사용할 수 없습니다. 기기 파일 열기를 이용해 주세요.',
      });
      return;
    }
    let picked: Awaited<ReturnType<NonNullable<typeof window.rona>['gallery']['pick']>> = null;
    try {
      picked = await window.rona.gallery.pick({ title: '영상 참조 이미지 선택' });
    } catch (err) {
      setVideoStatusNotice({
        tone: 'warning',
        text:
          err instanceof Error && err.message
            ? `갤러리에서 이미지를 불러오지 못했습니다: ${err.message}`
            : '갤러리에서 이미지를 불러오지 못했습니다. 다시 시도해 주세요.',
      });
      return;
    }
    if (!picked) return;
    const candidateUrl = (picked.dataUrl || picked.thumbnailDataUrl || '').trim();
    if (!candidateUrl) {
      setVideoStatusNotice({
        tone: 'warning',
        text: '선택한 이미지 데이터를 불러오지 못했습니다. 다른 이미지나 기기 파일을 선택해 주세요.',
      });
      return;
    }
    const srcW = picked.width || 0;
    const srcH = picked.height || 0;
    if (srcW > 0 && srcH > 0) {
      applyVideoReferenceImage(candidateUrl, { width: srcW, height: srcH });
      return;
    }
    const img = new Image();
    if (/^https?:\/\//i.test(candidateUrl)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      applyVideoReferenceImage(candidateUrl, {
        width: img.naturalWidth || 0,
        height: img.naturalHeight || 0,
      });
    };
    img.onerror = () => {
      setVideoStatusNotice({
        tone: 'warning',
        text: '선택한 이미지를 표시할 수 없습니다. 기기 파일 열기로 PNG 또는 JPG 이미지를 선택해 주세요.',
      });
    };
    img.src = candidateUrl;
  }, [applyVideoReferenceImage]);

  const activeVideoCapability = useMemo<RonaVideoBackendCapability>(() => {
    const found = videoCapabilities.find((b) => b.mode === videoExecMode);
    if (found) return found;
    if (videoExecMode === 'local') {
      return {
        mode: 'local',
        label: '로컬 엔진',
        ready: false,
        status: 'model_missing',
        message: '설치된 로컬 영상 모델이 없습니다. 아래 추천 모델을 모델허브에서 찾아 준비할 수 있습니다.',
        detectedModels: [],
      };
    }
    if (videoExecMode === 'server') {
      const reachable = Boolean(serverStatus?.reachable);
      return {
        mode: 'server',
        label: 'PC 서버',
        ready: false,
        status: reachable ? 'preparing' : 'not_connected',
        message: reachable
          ? 'PC 서버는 연결되어 있으나 영상 생성 엔진이 아직 준비 중입니다.'
          : 'PC 서버에 연결되어 있지 않습니다. 설정에서 PC 서버를 먼저 연결해 주세요.',
        detectedModels: [],
      };
    }
    return {
      mode: 'external_api',
      label: '외부 API',
      ready: false,
      status: 'not_connected',
      message: '외부 영상 생성 API가 아직 연결되지 않았습니다.',
      detectedModels: [],
    };
  }, [videoCapabilities, videoExecMode, serverStatus?.reachable]);

  const activeVideoModels = useMemo(
    () => VIDEO_MODEL_CATALOG[videoExecMode] || [],
    [videoExecMode]
  );

  const selectedVideoModelOption = useMemo(
    () => activeVideoModels.find((m) => m.id === videoModelPreset) || activeVideoModels[0],
    [activeVideoModels, videoModelPreset]
  );

  const selectedVideoInstallInfo = useMemo(
    () =>
      selectedVideoModelOption
        ? resolveVideoModelInstallInfo(
            selectedVideoModelOption.id,
            videoExecMode,
            activeVideoCapability
          )
        : null,
    [activeVideoCapability, selectedVideoModelOption, videoExecMode]
  );

  const selectedVideoVerifiedPreset = useMemo(
    () =>
      resolveVerifiedVideoPreset(
        selectedVideoModelOption?.id || videoModelPreset || 'neodragon',
        videoExecMode,
        activeVideoCapability
      ),
    [activeVideoCapability, selectedVideoModelOption?.id, videoExecMode, videoModelPreset]
  );

  const activeVideoOverrideKey = buildVideoPresetOverrideKey(
    videoExecMode,
    selectedVideoModelOption?.id || videoModelPreset || 'neodragon'
  );
  const hasVideoManualOverrides = Boolean(
    videoManualOverrides[activeVideoOverrideKey] &&
      Object.keys(videoManualOverrides[activeVideoOverrideKey]).length > 0
  );

  // Automatically apply verified safe defaults whenever the selected video model or mode changes,
  // preserving only fields the user explicitly overrode for that model.
  useEffect(() => {
    if (!VIDEO_MODE_ENABLED) return;
    const modelId = selectedVideoModelOption?.id || videoModelPreset;
    if (!modelId) return;
    const key = buildVideoPresetOverrideKey(videoExecMode, modelId);
    const merged = mergeVideoPresetWithOverrides(
      selectedVideoVerifiedPreset,
      videoManualOverrides[key]
    );
    setVideoWidth(merged.width);
    setVideoHeight(merged.height);
    setVideoDurationSec(merged.durationSec);
    setVideoFps(merged.fps);
    setVideoSteps(merged.steps);
    setVideoCfgScale(merged.cfgScale);

    if (
      !videoInputModeManual &&
      modelId === 'neodragon' &&
      selectedVideoInstallInfo?.i2vReady &&
      !selectedVideoInstallInfo?.t2vReady
    ) {
      setVideoInputMode('i2v');
    }
  }, [
    selectedVideoInstallInfo?.i2vReady,
    selectedVideoInstallInfo?.t2vReady,
    selectedVideoModelOption?.id,
    selectedVideoVerifiedPreset,
    videoExecMode,
    videoInputModeManual,
    videoManualOverrides,
    videoModelPreset,
  ]);

  const recordVideoManualOverride = useCallback(
    (patch: VideoManualOverrideFields) => {
      const modelId = selectedVideoModelOption?.id || videoModelPreset || 'neodragon';
      const key = buildVideoPresetOverrideKey(videoExecMode, modelId);
      setVideoManualOverrides((prev) => {
        const next = {
          ...prev,
          [key]: {
            ...(prev[key] || {}),
            ...patch,
          },
        };
        saveVideoManualOverrides(next);
        return next;
      });
    },
    [selectedVideoModelOption?.id, videoExecMode, videoModelPreset]
  );

  const handleRestoreVideoDefaults = useCallback(() => {
    const modelId = selectedVideoModelOption?.id || videoModelPreset || 'neodragon';
    const key = buildVideoPresetOverrideKey(videoExecMode, modelId);
    setVideoManualOverrides((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      saveVideoManualOverrides(next);
      return next;
    });
    setVideoWidth(selectedVideoVerifiedPreset.width);
    setVideoHeight(selectedVideoVerifiedPreset.height);
    setVideoDurationSec(selectedVideoVerifiedPreset.durationSec);
    setVideoFps(selectedVideoVerifiedPreset.fps);
    setVideoSteps(selectedVideoVerifiedPreset.steps);
    setVideoCfgScale(selectedVideoVerifiedPreset.cfgScale);
    if (selectedVideoVerifiedPreset.recommendedInputMode) {
      setVideoInputMode(selectedVideoVerifiedPreset.recommendedInputMode);
      setVideoInputModeManual(false);
    }
    void window.rona?.ui
      .toast(`${selectedVideoModelOption?.label || '모델'} 검증 기본값을 복원했습니다.`)
      .catch(() => undefined);
  }, [selectedVideoModelOption, selectedVideoVerifiedPreset, videoExecMode, videoModelPreset]);

  const handleRestoreImageDefaults = useCallback(async () => {
    const targetName =
      serverBackendActive
        ? `${serverSelectedMain?.displayName || ''} ${serverSelectedMain?.filename || ''}`
        : `${selectedModel?.name || ''} ${selectedModel?.checkpointPath || ''} ${selectedModel?.ditModelPath || ''}`;
    const nextPreset = resolveImageModelDefaultPreset(targetName);
    setWidth(nextPreset.width);
    setHeight(nextPreset.height);
    setAspectRatio(detectAspectRatioPreset(nextPreset.width, nextPreset.height));
    setSteps(nextPreset.steps);
    setCfgScale(nextPreset.cfgScale);
    setSampler(nextPreset.sampler);
    setScheduler(nextPreset.scheduler);
    setClipSkip(nextPreset.clipSkip);
    setHiresFixSteps(0);
    await commitParamPatch({
      width: nextPreset.width,
      height: nextPreset.height,
      steps: nextPreset.steps,
      cfgScale: nextPreset.cfgScale,
      sampler: nextPreset.sampler,
      scheduler: nextPreset.scheduler,
      clipSkip: nextPreset.clipSkip,
      hiresFixSteps: 0,
    });
    void window.rona?.ui.toast('현재 이미지 모델의 검증 기본값을 복원했습니다.').catch(() => undefined);
  }, [commitParamPatch, selectedModel, serverBackendActive, serverSelectedMain]);

  const detectedVideoModels = activeVideoCapability.detectedModels || [];
  const selectedModelMissingOrPartial =
    videoCapsReady &&
    (videoExecMode === 'local' || videoExecMode === 'server') &&
    Boolean(selectedVideoInstallInfo) &&
    selectedVideoInstallInfo?.state !== 'installed';
  const inlineTargetDownloadModels = useMemo(() => {
    const targetKey = inlineDownloadModelKey || (selectedModelMissingOrPartial ? selectedVideoModelOption?.id : null);
    if (!targetKey) return [];
    return videoRecommendedModels.filter((m) => m.modelKey === targetKey);
  }, [inlineDownloadModelKey, selectedModelMissingOrPartial, selectedVideoModelOption?.id, videoRecommendedModels]);
  const shouldShowVideoRecommendations =
    videoCapsReady &&
    (videoExecMode === 'local' || videoExecMode === 'server') &&
    (detectedVideoModels.length === 0 || Boolean(inlineDownloadModelKey));
  const activeVideoSpecWarning = useMemo(() => {
    if (!videoSpecWarningEnabled || !selectedVideoModelOption) return null;
    if (selectedVideoModelOption.isHighSpecWarning) {
      return {
        title: selectedVideoModelOption.specWarningTitle || '고사양 · 대용량 주의',
        detail: selectedVideoModelOption.specWarningDetail || selectedVideoModelOption.requirementGuide,
      };
    }
    if (videoExecMode === 'local') {
      return {
        title: '모바일 영상 생성 사양 · 용량 안내',
        detail:
          '로컬 영상 모델은 5B GGUF 기준 약 4GB 이상의 저장 공간과 여유 RAM이 필요합니다. Wan 2.2 14B와 MiniMax-H3는 대용량 모델이므로 PC 서버나 외부 API 병행을 권장합니다.',
      };
    }
    return null;
  }, [selectedVideoModelOption, videoExecMode, videoSpecWarningEnabled]);

  const handleGenerateVideo = useCallback(async () => {
    if (!VIDEO_MODE_ENABLED || videoSubmitting) return;
    if (
      videoExecMode !== 'external_api' &&
      videoCapsReady &&
      selectedVideoModelOption &&
      selectedVideoInstallInfo &&
      selectedVideoInstallInfo.state !== 'installed'
    ) {
      const matchingCards = videoRecommendedModels.filter(
        (m) => m.modelKey === selectedVideoModelOption.id
      );
      if (matchingCards.length > 0) {
        setInlineDownloadModelKey(selectedVideoModelOption.id);
        setVideoStatusNotice({
          tone: 'info',
          text:
            selectedVideoInstallInfo.state === 'partial'
              ? `${selectedVideoModelOption.label} 구성품이 일부 누락되어 있습니다. 아래에서 누락 파일을 내려받은 뒤 바로 생성해 주세요.`
              : `${selectedVideoModelOption.label} 모델이 아직 설치되지 않았습니다. 아래에서 바로 내려받거나 모델허브에서 설치해 주세요.`,
        });
        window.setTimeout(() => {
          videoDownloadListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 60);
      } else {
        void window.rona?.models.openModelHub({
          tab: 'huggingface',
          mode: 'video',
          hfFilter: 'video',
          query: resolveVideoModelHubQuery(selectedVideoModelOption, videoRecommendedModels),
        });
      }
      return;
    }
    const cleanPrompt = videoPrompt.trim();
    if (videoInputMode === 't2v' && !cleanPrompt) {
      setVideoStatusNotice({
        tone: 'warning',
        text: '영상 프롬프트를 입력해 주세요.',
      });
      return;
    }
    if (videoInputMode === 'i2v' && !videoInitImage) {
      setVideoStatusNotice({
        tone: 'warning',
        text: '이미지 기반 영상 생성을 위해 참조 이미지를 먼저 선택해 주세요.',
      });
      return;
    }
    const committedWidth = videoWidthCommitRef.current ? videoWidthCommitRef.current() : videoWidth;
    const committedHeight = videoHeightCommitRef.current ? videoHeightCommitRef.current() : videoHeight;
    const committedDurationSec = videoDurationCommitRef.current
      ? videoDurationCommitRef.current()
      : videoDurationSec;
    const committedFps = videoFpsCommitRef.current ? videoFpsCommitRef.current() : videoFps;
    const committedSteps = videoStepsCommitRef.current ? videoStepsCommitRef.current() : videoSteps;
    const committedCfgScale = videoCfgCommitRef.current ? videoCfgCommitRef.current() : videoCfgScale;
    const committedSeed = videoSeedCommitRef.current ? videoSeedCommitRef.current() : videoSeed;

    const controller = new AbortController();
    videoAbortRef.current = controller;
    const startedAt = Date.now();
    setVideoGenStartedAt(startedAt);
    setVideoRunId((prev) => prev + 1);
    setVideoRunStatus('running');
    setStudioDiagViewerOpen(false);
    setVideoSubmitting(true);
    setVideoProgress({ phase: '영상 엔진 준비 중…', percent: 2, elapsedMs: 0 });
    setVideoStatusNotice(null);
    let nextVideoRunStatus: LanaRunStatus = 'done';
    try {
      let effectiveInitImage = videoInitImage;
      let effectiveWidth = committedWidth;
      let effectiveHeight = committedHeight;
      const isNeodragonLocalI2v =
        videoExecMode === 'local' &&
        (selectedVideoModelOption?.id || videoModelPreset) === 'neodragon' &&
        videoInputMode === 'i2v';
      if (videoInputMode === 'i2v' && videoInitImage) {
        if (isNeodragonLocalI2v && videoFraming.fitMode !== 'crop_frame') {
          // Pass original unpadded image so NeodragonVideoEngine pads internally and reverse-crops back
          // to the exact original aspect ratio without baking black pillarbox/letterbox bars.
          effectiveInitImage = videoInitImage;
          effectiveWidth = 512;
          effectiveHeight = 320;
        } else if (VIDEO_MODE_ENABLED) {
          setVideoProgress({ phase: '참조 이미지 프레이밍 적용 중…', percent: 4, elapsedMs: Date.now() - startedAt });
          const { renderFramedInitImage } = await import('./components/VideoFramingControl');
          const framed = await renderFramedInitImage(
            videoInitImage,
            committedWidth,
            committedHeight,
            videoFraming
          );
          effectiveInitImage = framed.dataUrl;
          effectiveWidth = framed.width;
          effectiveHeight = framed.height;
        }
      }

      const effectiveFps = selectedVideoVerifiedPreset.fixedFps
        ? selectedVideoVerifiedPreset.fps
        : committedFps;
      const activeModelId = selectedVideoModelOption?.id || videoModelPreset || 'neodragon';
      const scheduled = computeExpectedVideoSchedule(activeModelId, committedDurationSec, effectiveFps);
      if (activeModelId === 'neodragon') {
        setVideoProgress({
          phase: 'Neodragon 엔진 준비 중…',
          percent: 3,
          elapsedMs: Date.now() - startedAt,
          chunkIndex: 0,
          totalChunks: scheduled.chunks,
          framesDone: 0,
          targetFrames: scheduled.frames,
        });
      }

      const res = await window.rona?.videos?.generate({
        mode: videoExecMode,
        inputMode: videoInputMode,
        prompt: cleanPrompt,
        negativePrompt:
          selectedVideoVerifiedPreset.fixedCfg ? undefined : videoNegativePrompt.trim() || undefined,
        modelPreset: videoModelPreset || undefined,
        width: effectiveWidth,
        height: effectiveHeight,
        durationSec: committedDurationSec,
        fps: effectiveFps,
        ...(activeModelId === 'neodragon' ? { targetFrames: scheduled.frames } : {}),
        steps: selectedVideoVerifiedPreset.fixedSteps ? selectedVideoVerifiedPreset.steps : committedSteps,
        cfgScale: selectedVideoVerifiedPreset.fixedCfg
          ? selectedVideoVerifiedPreset.cfgScale
          : committedCfgScale,
        seed: committedSeed,
        signal: controller.signal,
        onProgress: (p) => {
          setVideoProgress(p);
        },
        ...(videoInputMode === 'i2v'
          ? {
              initImageDataUrl: effectiveInitImage,
              framing: {
                fitMode: videoFraming.fitMode,
                padColor: videoFraming.padColor,
                panX: videoFraming.panX,
                panY: videoFraming.panY,
                zoom: videoFraming.zoom,
                sourceWidth: videoFraming.sourceWidth,
                sourceHeight: videoFraming.sourceHeight,
              },
            }
          : {}),
        ...(videoExecMode === 'external_api'
          ? {
              externalApi: {
                endpointUrl: videoExternalUrl.trim() || undefined,
                model: videoExternalModel.trim() || undefined,
              },
            }
          : {}),
      });
      if (!res) {
        nextVideoRunStatus = 'error';
        setVideoStatusNotice({
          tone: 'warning',
          text: activeVideoCapability.message,
        });
        return;
      }
      if (res.ok && res.videoUrl) {
        nextVideoRunStatus = 'done';
        setVideoResult(res);
        const metaSummary = formatVideoMetadataSummary(res);
        const doneText = metaSummary
          ? `영상 생성 완료 · ${metaSummary}`
          : res.message || '영상 생성이 완료되었습니다.';
        setVideoStatusNotice({
          tone: 'info',
          text: doneText,
        });
        void window.rona?.ui.toast(doneText, { tone: 'success' });
      } else {
        nextVideoRunStatus = res.status === 'cancelled' ? 'cancelled' : res.ok ? 'done' : 'error';
        setVideoStatusNotice({
          tone: res.ok ? 'info' : 'warning',
          text: sanitizeVideoBannerError(res.message || activeVideoCapability.message),
        });
      }
    } catch (err) {
      const isAbort =
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError');
      nextVideoRunStatus = isAbort ? 'cancelled' : 'error';
      setVideoStatusNotice({
        tone: isAbort ? 'info' : 'warning',
        text: isAbort
          ? '영상 생성을 중단했습니다.'
          : sanitizeVideoBannerError(
              err instanceof Error ? err.message : activeVideoCapability.message
            ),
      });
    } finally {
      setVideoRunStatus(nextVideoRunStatus);
      if (videoAbortRef.current === controller) {
        videoAbortRef.current = null;
      }
      setVideoSubmitting(false);
      setVideoProgress(null);
    }
  }, [
    activeVideoCapability.message,
    selectedVideoInstallInfo,
    selectedVideoModelOption,
    selectedVideoVerifiedPreset.cfgScale,
    selectedVideoVerifiedPreset.fixedCfg,
    selectedVideoVerifiedPreset.fixedFps,
    selectedVideoVerifiedPreset.fixedSteps,
    selectedVideoVerifiedPreset.fps,
    selectedVideoVerifiedPreset.steps,
    videoCapsReady,
    videoCfgScale,
    videoDurationSec,
    videoExecMode,
    videoExternalModel,
    videoExternalUrl,
    videoFps,
    videoFraming,
    videoHeight,
    videoInitImage,
    videoInputMode,
    videoRecommendedModels,
    videoModelPreset,
    videoNegativePrompt,
    videoPrompt,
    videoSeed,
    videoSteps,
    videoSubmitting,
    videoWidth,
  ]);

  const handleCancelVideo = useCallback(async () => {
    videoAbortRef.current?.abort();
    await window.rona?.videos?.cancel?.().catch(() => undefined);
    setVideoStatusNotice({ tone: 'info', text: '영상 생성을 중단하고 있습니다…' });
  }, []);

  const handleSaveVideo = useCallback(async () => {
    if (!videoResult?.videoUrl || videoSaving) return;
    setVideoSaving(true);
    try {
      const mimeType =
        videoResult.mimeType ||
        (videoResult.videoUrl.includes('.webm') ? 'video/webm' : 'video/mp4');
      const ext = mimeType.includes('webm') ? 'webm' : 'mp4';
      const fileName = videoResult.fileName || `lana-video-${Date.now()}.${ext}`;
      if (window.rona?.gallery?.save) {
        await window.rona.gallery.save({
          dataUrl: videoResult.videoUrl,
          mediaType: 'video',
          nativePath: videoResult.nativePath,
          mimeType,
          fileName,
          prompt: videoPrompt.trim(),
          model: videoResult.model,
          backend: videoResult.mode,
          seed: videoResult.seed,
        });
      } else {
        const a = document.createElement('a');
        a.href = videoResult.videoUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      void window.rona?.ui.toast('영상을 기기에 저장했습니다.', { tone: 'success' });
    } catch (err) {
      void window.rona?.ui.toast(
        err instanceof Error ? err.message : '영상 저장에 실패했습니다.',
        { tone: 'error' }
      );
    } finally {
      setVideoSaving(false);
    }
  }, [videoPrompt, videoResult, videoSaving]);

  useEffect(() => {
    setAppliedFlowShift(undefined);
    setAppliedDistilledGuidance(undefined);
  }, [studio?.serverSelectedModelId]);

  const handleApplyOntologyRecommendation = useCallback(async () => {
    const rec = serverOntologyGuidance.recommendedApply;
    if (!rec) return;
    const patch: Record<string, unknown> = {};
    if (typeof rec.steps === 'number') {
      setSteps(rec.steps);
      patch.steps = rec.steps;
    }
    if (typeof rec.cfgScale === 'number') {
      setCfgScale(rec.cfgScale);
      patch.cfgScale = rec.cfgScale;
    }
    if (rec.sampler) {
      setSampler(rec.sampler);
      patch.sampler = rec.sampler;
    }
    if (rec.scheduler) {
      setScheduler(rec.scheduler);
      patch.scheduler = rec.scheduler;
    }
    if (rec.vaeTiling === 'on') {
      patch.vaeTiling = 'on';
      if (typeof rec.vaeTileSize === 'number') {
        setVaeTileSize(rec.vaeTileSize);
        patch.vaeTileSize = rec.vaeTileSize;
      }
      if (typeof rec.vaeTileOverlap === 'number') {
        patch.vaeTileOverlap = rec.vaeTileOverlap;
      }
    }
    setAppliedFlowShift(rec.flowShift);
    setAppliedDistilledGuidance(rec.distilledGuidance);
    if (Object.keys(patch).length > 0) {
      await commitParamPatch(patch);
    }
    setNotice({
      kind: 'info',
      text: `권장값을 적용했습니다: ${rec.summaryText || '설정 갱신됨'}`,
    });
  }, [serverOntologyGuidance.recommendedApply, commitParamPatch]);

  const isServerMode = serverBackendActive;
  const desktopImageTarget: 'local_cuda' | 'mobile_node' =
    studio?.desktopImageTarget === 'mobile_node' ? 'mobile_node' : 'local_cuda';
  const isDesktopCudaActive = isDesktopHost && isServerMode && desktopImageTarget === 'local_cuda';
  const isDesktopMobileActive = isDesktopHost && isServerMode && desktopImageTarget === 'mobile_node';
  const showHexagonControls =
    (isDesktopHost && isDesktopMobileActive) ||
    (!isDesktopHost && !isServerMode && studio?.hasHexagon !== false);
  const showCudaBackendUi = isDesktopCudaActive || (!isDesktopHost && isServerMode);

  const activeGeneratingPhaseLabel = progress?.phase?.trim() || '이미지 생성 준비 중';
  const serverSubtitle = serverStatus?.reachable
    ? isDesktopCudaActive
      ? `PC GPU · ${serverStatus.gpu?.deviceName || 'GPU'} · ${generating ? activeGeneratingPhaseLabel : serverStatus.stateLabel || '대기 중'}`
      : isDesktopMobileActive
        ? `모바일 기기 · ${serverStatus.gpu?.deviceName || '모바일 노드'} · ${generating ? activeGeneratingPhaseLabel : serverStatus.stateLabel || '대기 중'}`
        : `PC 서버 · ${serverStatus.gpu?.deviceName || 'GPU'} · ${generating ? activeGeneratingPhaseLabel : serverStatus.stateLabel || '대기 중'}`
    : generating
      ? isDesktopCudaActive
        ? `PC GPU · ${activeGeneratingPhaseLabel}`
        : isDesktopMobileActive
          ? `모바일 기기 · ${activeGeneratingPhaseLabel}`
          : `PC 서버 · ${activeGeneratingPhaseLabel}`
      : serverStatus
        ? isDesktopMobileActive
          ? '모바일 노드가 연결되지 않았습니다'
          : 'PC 서버가 연결되지 않았습니다'
        : isDesktopCudaActive
          ? 'PC GPU 엔진 준비 중'
          : '서버 연결 대기 중';

  const renderBackendSourceToggle = (testIdPrefix: string, compact = false) => {
    if (!isDesktopHost && !serverIntegrationEnabled) return null;
    const trackCls = compact
      ? 'kora-segmented-track inline-flex items-center gap-1 p-1 rounded-xl shrink-0 whitespace-nowrap'
      : 'kora-segmented-track inline-flex items-center gap-1 p-1 rounded-xl shrink-0 whitespace-nowrap';
    const btnSizeCls = compact ? 'h-8 px-2.5' : 'h-9 px-3';
    if (isDesktopHost) {
      return (
        <div
          role="tablist"
          aria-label="실행 기기 전환"
          data-testid={`${testIdPrefix}-backend-toggle`}
          className={trackCls}
        >
          <button
            type="button"
            role="tab"
            aria-selected={isDesktopCudaActive}
            disabled={generating}
            data-testid={`${testIdPrefix}-toggle-pc-cuda`}
            onClick={() => void handleSwitchDesktopTarget('local_cuda')}
            className={`${btnSizeCls} rounded-[8px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors disabled:opacity-60 ${
              isDesktopCudaActive
                ? 'kora-segmented-thumb text-[var(--kora-text)]'
                : 'text-[var(--kora-text-secondary)] hover:text-[var(--kora-text)]'
            }`}
          >
            <Server className="w-3.5 h-3.5 shrink-0" />
            <span>PC GPU</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isDesktopMobileActive}
            disabled={generating}
            data-testid={`${testIdPrefix}-toggle-mobile-node`}
            onClick={() => void handleSwitchDesktopTarget('mobile_node')}
            className={`${btnSizeCls} rounded-[8px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors disabled:opacity-60 ${
              isDesktopMobileActive
                ? 'kora-segmented-thumb text-[var(--kora-text)]'
                : 'text-[var(--kora-text-secondary)] hover:text-[var(--kora-text)]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5 shrink-0" />
            <span>모바일 기기</span>
          </button>
        </div>
      );
    }
    return (
      <div
        role="tablist"
        aria-label="실행 대상 전환"
        data-testid={`${testIdPrefix}-backend-toggle`}
        className={trackCls}
      >
        <button
          type="button"
          role="tab"
          aria-selected={!isServerMode}
          disabled={generating}
          data-testid={`${testIdPrefix}-toggle-local`}
          onClick={() => void handleSwitchBackendSource('sd')}
          className={`${btnSizeCls} rounded-[8px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors disabled:opacity-60 ${
            !isServerMode
              ? 'kora-segmented-thumb text-[var(--kora-text)]'
              : 'text-[var(--kora-text-secondary)] hover:text-[var(--kora-text)]'
          }`}
        >
          <Cpu className="w-3.5 h-3.5 shrink-0" />
          <span>이 기기</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isServerMode}
          disabled={generating}
          data-testid={`${testIdPrefix}-toggle-server`}
          onClick={() => void handleSwitchBackendSource('server')}
          className={`${btnSizeCls} rounded-[8px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors disabled:opacity-60 ${
            isServerMode
              ? 'kora-segmented-thumb text-[var(--kora-text)]'
              : 'text-[var(--kora-text-secondary)] hover:text-[var(--kora-text)]'
          }`}
        >
          <Server className="w-3.5 h-3.5 shrink-0" />
          <span>PC 서버</span>
        </button>
      </div>
    );
  };

  const renderServerDisconnectedBanner = (testId = 'server-disconnected-banner') => {
    const isDesktopLocal = isDesktopHost && !isDesktopMobileActive;
    const bannerTitle = isDesktopLocal
      ? '로컬 엔진 연결 확인 중입니다. 잠시 후 다시 시도하거나 로컬 엔진 재시작을 눌러 주세요.'
      : isDesktopMobileActive
        ? '모바일 노드가 연결되지 않았습니다 · 홈 > 로컬 엔진 · 기기 연동에서 모바일 기기를 연결하세요'
        : 'PC 서버가 연결되지 않았습니다 · 홈 > 서버 · 기기 연동에서 연결하세요';
    const subError = resolveServerDisconnectedSubError(bannerTitle, serverStatus?.error);
    return (
      <div
        data-testid={testId}
        className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0"
      >
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 break-words leading-snug">
              {bannerTitle}
            </p>
            {subError && (
              <p className="text-xs text-amber-800/80 dark:text-amber-300/80 break-words">
                {subError}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isDesktopLocal && (
            <button
              type="button"
              disabled={restartingLocalEngine}
              data-testid="lana-restart-local-engine-btn"
              onClick={() => void handleRestartLocalEngine()}
              className="min-h-[36px] px-3 rounded-lg bg-[#29B6F6] dark:bg-[#F472B6] text-[#090D16] dark:text-[#1A0914] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-opacity disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${restartingLocalEngine ? 'animate-spin' : ''}`} />
              <span>로컬 엔진 재시작</span>
            </button>
          )}
          <button
            type="button"
            disabled={loadingServerModels || restartingLocalEngine}
            data-testid={`${testId}-refresh`}
            onClick={() => void refreshServerCatalog(false)}
            className="min-h-[36px] px-3 rounded-lg border border-amber-500/40 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingServerModels ? 'animate-spin' : ''}`} />
            <span>새로고침</span>
          </button>
        </div>
      </div>
    );
  };

  const renderServerModelsSection = () => {
    const selectCls = `w-full min-w-0 min-h-[44px] px-3.5 py-2.5 text-xs truncate ${inputSurfaceCls}`;
    const btnCls =
      'min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1 transition-colors disabled:opacity-60 whitespace-nowrap';
    const gpu = serverStatus?.gpu;
    const vramText =
      gpu && gpu.vramTotalMb > 0
        ? `VRAM ${(gpu.vramFreeMb / 1024).toFixed(1)} / ${(gpu.vramTotalMb / 1024).toFixed(1)}GB`
        : '';
    const sectionTitle = isDesktopCudaActive
      ? 'PC GPU 모델'
      : isDesktopMobileActive
        ? '모바일 기기 모델'
        : 'PC 서버 모델';

    if (!isServerConnected) {
      return (
        <div data-testid="server-models-section" className={`${cardSurfaceCls} p-3.5 space-y-2.5`}>
          <div className="flex items-center justify-between gap-2 min-w-0">
            <p className="text-xs font-bold truncate">{sectionTitle}</p>
            <span
              className={`px-2 py-0.5 rounded-full text-[12px] font-semibold shrink-0 whitespace-nowrap ${
                generating
                  ? 'bg-[#29B6F6]/15 text-[#0284C7] dark:bg-[#F472B6]/18 dark:text-[#F472B6]'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {generating ? '생성 진행 중' : loadingServerModels ? '확인 중' : '연결 안 됨'}
            </span>
          </div>
          {generating ? (
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 py-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#29B6F6] dark:text-[#F472B6]" />
              <span className="truncate">{activeGeneratingPhaseLabel}</span>
            </div>
          ) : loadingServerModels ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#29B6F6] dark:text-[#F472B6]" />
              <span>모델 목록을 불러오는 중...</span>
            </div>
          ) : (
            renderServerDisconnectedBanner('server-models-disconnected')
          )}
        </div>
      );
    }

    const encoderField = (
      label: string,
      key:
        | 'serverSelectedClipLId'
        | 'serverSelectedClipGId'
        | 'serverSelectedT5xxlId'
        | 'serverSelectedLlmEncoderId'
    ) => (
      <label className="min-w-0 space-y-1 block">
        <span className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">{label}</span>
        <select
          value={(studio?.[key] as string | undefined) || ''}
          onChange={(e) => void commitParamPatch({ [key]: e.target.value })}
          className={selectCls}
        >
          <option value="">사용 안 함</option>
          {serverEncoderModels.map((m) => (
            <option key={m.id} value={m.id}>
              {m.displayName}
            </option>
          ))}
        </select>
      </label>
    );
    return (
      <div data-testid="server-models-section" className={`${cardSurfaceCls} p-3.5 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold truncate">{sectionTitle}</p>
            <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
              {gpu ? [gpu.deviceName, vramText].filter(Boolean).join(' · ') : serverSubtitle}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={loadingServerModels}
              onClick={() => void refreshServerCatalog(false)}
              className={btnCls}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingServerModels ? 'animate-spin' : ''}`} />
              <span>새로고침</span>
            </button>
            <button
              type="button"
              disabled={loadingServerModels}
              onClick={() => void refreshServerCatalog(true)}
              className={btnCls}
            >
              <span>폴더 재스캔</span>
            </button>
          </div>
        </div>

        <label className="block min-w-0 space-y-1">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">메인 모델</span>
            {serverOntologyGuidance.architectureLabel && (
              <span className="px-2 py-0.5 rounded-full text-[12px] font-semibold bg-[#29B6F6]/15 text-[#0EA5E9] border border-[#29B6F6]/30 dark:bg-[#F472B6]/15 dark:text-[#F472B6] dark:border-[#F472B6]/30 truncate max-w-[60%]">
                {serverOntologyGuidance.architectureLabel}
              </span>
            )}
          </div>
          <select
            data-testid="server-main-model-select"
            value={studio?.serverSelectedModelId || ''}
            onChange={(e) => void handleSelectServerSdModel(e.target.value)}
            className={selectCls}
          >
            <option value="">모델을 선택하세요</option>
            {serverMainModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName}
              </option>
            ))}
          </select>
        </label>

        {serverSelectedMainConvertible && !isDesktopMobileActive && (
          <div
            data-testid="server-gguf-convert-box"
            className="rounded-xl border border-violet-500/30 bg-violet-500/[0.06] p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-violet-700 dark:text-violet-300 truncate">
                  GGUF 양자화 변환 (VRAM 절감 · INT8 자동 역양자화)
                </p>
                <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
                  선택한 .safetensors 모델을 원하는 등급의 GGUF로 변환해 즉시 실행합니다.
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(
                  pcConvertJob && (pcConvertJob.status === 'queued' || pcConvertJob.status === 'running')
                )}
                onClick={() => setPcConvertPanelOpen((v) => !v)}
                className="min-h-[34px] px-2.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 text-violet-700 dark:text-violet-200 text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{pcConvertPanelOpen ? '접기' : 'GGUF 변환'}</span>
              </button>
            </div>

            {pcConvertPanelOpen && (
              <div className="space-y-2 pt-1.5 border-t border-violet-500/20">
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'q8_0', label: 'Q8_0', desc: '고화질 권장 · 약 5~6GB' },
                      { id: 'q6_K', label: 'Q6_K', desc: '화질·용량 균형 · 약 4.5GB' },
                      { id: 'q4_K_M', label: 'Q4_K_M', desc: '저VRAM · 약 3~3.5GB' },
                      { id: 'q4_0', label: 'Q4_0', desc: '모바일 공용 · 약 3~3.5GB' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPcConvertGrade(opt.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                        pcConvertGrade === opt.id
                          ? 'bg-violet-500/20 border-violet-500 text-violet-800 dark:text-violet-200'
                          : 'border-slate-200/80 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <p className="text-[12px] font-mono font-bold">{opt.label}</p>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
                        {opt.desc}
                      </p>
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-2 text-[12px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={pcConvertDeleteSource}
                    onChange={(e) => setPcConvertDeleteSource(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 accent-violet-500"
                  />
                  <span>변환 완료 후 원본 파일 삭제 (해제 시 원본 보관)</span>
                </label>

                <button
                  type="button"
                  disabled={pcConvertStarting}
                  onClick={() => void handleStartPcServerModelConvert()}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {pcConvertStarting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{pcConvertGrade} GGUF 변환 시작</span>
                </button>
              </div>
            )}
          </div>
        )}

        {pcConvertJob && (pcConvertJob.status === 'queued' || pcConvertJob.status === 'running') && (
          <div
            data-testid="server-gguf-convert-progress"
            className="rounded-xl border border-violet-500/40 bg-violet-500/10 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold truncate flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-500 shrink-0" />
                  <span className="truncate">
                    {pcConvertJob.weightType} GGUF 변환 중 · {pcConvertJob.sourceDisplayName}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-1 mt-1 text-[12px]">
                  <span
                    className={`px-1.5 py-0.5 rounded font-semibold ${
                      pcConvertJob.stage === 'dequantizing'
                        ? 'bg-violet-500 text-white'
                        : pcConvertJob.usedInt8Preprocess
                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-500/15 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    역양자화 전처리 중
                  </span>
                  <span className="text-slate-400">→</span>
                  <span
                    className={`px-1.5 py-0.5 rounded font-semibold ${
                      pcConvertJob.stage === 'quantizing' ||
                      pcConvertJob.stage === 'verifying' ||
                      pcConvertJob.stage === 'rescanning'
                        ? 'bg-violet-500 text-white'
                        : 'bg-slate-500/15 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    GGUF 양자화 변환 중
                  </span>
                  <span className="text-slate-400">→</span>
                  <span className="px-1.5 py-0.5 rounded font-semibold bg-slate-500/15 text-slate-500 dark:text-slate-400">
                    완료
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[12px] font-mono font-semibold tabular-nums text-violet-700 dark:text-violet-200">
                  {pcConvertJob.percent}%
                </span>
                <button
                  type="button"
                  onClick={() => void handleCancelPcServerModelConvert()}
                  className="min-h-[30px] px-2.5 rounded-lg bg-rose-500 text-white text-[12px] font-semibold inline-flex items-center gap-1"
                >
                  <Square className="w-3 h-3" />
                  <span>취소</span>
                </button>
              </div>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-[#1E2430] overflow-hidden">
              <div
                className="h-full bg-violet-500 transition-[width] duration-200"
                style={{ width: `${Math.max(4, pcConvertJob.percent)}%` }}
              />
            </div>
            {pcConvertJob.message && (
              <p className="text-[12px] font-mono text-slate-600 dark:text-slate-300 break-words">
                {pcConvertJob.message}
              </p>
            )}
          </div>
        )}

        <div className="space-y-1">
          <span className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">LoRA 추가</span>
          <div className="flex items-center gap-1.5 min-w-0">
            <select
              data-testid="server-lora-select"
              value={serverLoraPick}
              onChange={(e) => setServerLoraPick(e.target.value)}
              className={selectCls}
            >
              <option value="">LoRA를 선택하세요</option>
              {serverLoraModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.relativePath && m.relativePath !== m.filename
                    ? `${m.displayName} (${m.relativePath})`
                    : m.displayName}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!serverLoraPick}
              onClick={() => {
                const item = serverLoraModels.find((m) => m.id === serverLoraPick);
                if (!item) return;
                handleAddLoraToStack(item.displayName, 1, item.id);
                setServerLoraPick('');
              }}
              className={`${btnCls} shrink-0`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>추가</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="block min-w-0 space-y-1">
            <span className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">VAE</span>
            <select
              data-testid="server-vae-select"
              value={studio?.serverSelectedVaeId || ''}
              onChange={(e) => void commitParamPatch({ serverSelectedVaeId: e.target.value })}
              className={selectCls}
            >
              <option value="">자동 / 기본</option>
              {serverVaeModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </label>

          <label className="block min-w-0 space-y-1">
            <span className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">업스케일러</span>
            <select
              data-testid="server-upscaler-select"
              value={hiresUpscalerModel}
              onChange={(e) => {
                const next = e.target.value;
                setHiresUpscalerModel(next);
                void commitParamPatch({ hiresUpscalerModel: next });
              }}
              className={selectCls}
            >
              <option value="">자동 / 기본값</option>
              {serverUpscalerNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {encoderField('CLIP-L', 'serverSelectedClipLId')}
          {encoderField('CLIP-G', 'serverSelectedClipGId')}
          {encoderField('T5-XXL', 'serverSelectedT5xxlId')}
          {encoderField('LLM 인코더', 'serverSelectedLlmEncoderId')}
        </div>

        <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold truncate">권장 설정 알림 끄기</p>
            <p className="text-[12px] text-slate-500 dark:text-slate-400 break-words">
              {ontologyAdviceEnabled
                ? '모델과 LoRA 조합에 맞는 권장 설정 안내를 표시합니다.'
                : '권장 설정 안내와 서버 경고를 표시하지 않습니다.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!ontologyAdviceEnabled}
            aria-label="권장 설정 알림 끄기"
            disabled={ontologyAdviceSaving}
            onClick={() => void handleToggleOntologyAdvice(!ontologyAdviceEnabled)}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 disabled:opacity-60 ${
              !ontologyAdviceEnabled
                ? 'bg-[#29B6F6] dark:bg-[#F472B6]'
                : 'bg-slate-300 dark:bg-white/20'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                !ontologyAdviceEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {serverCatalogModels.length === 0 && (
          <p className="text-[12px] text-slate-500 dark:text-slate-400">
            모델 목록이 비어 있습니다. 서버가 켜져 있는지 확인하고 폴더 재스캔을 눌러 주세요.
          </p>
        )}
      </div>
    );
  };

  const formatSeconds = (ms: number) => `총 ${(ms / 1000).toFixed(1)}초`;

  const inputSurfaceCls =
    'rounded-xl border border-[var(--kora-border-strong)] bg-[var(--kora-bg)] text-[var(--kora-text)] focus:outline-none focus:border-[var(--kora-accent)] transition-colors';

  const cardSurfaceCls = 'kora-surface rounded-[22px]';

  return (
    <div className="min-h-full bg-[var(--kora-bg)] text-[var(--kora-text)] overflow-y-auto">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* Lana Ribbon Header (Title icon strictly preserved) */}
        <header
          className={`${cardSurfaceCls} min-h-14 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5`}
        >
          <div className="flex items-center justify-between gap-2.5 min-w-0 w-full sm:w-auto sm:flex-1">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <LanaRibbonMark />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="text-base sm:text-lg font-semibold tracking-tight truncate">
                    Lana <span className="text-[var(--kora-accent-text)]">Studio</span>
                  </h1>
                  <span className="px-2 py-0.5 rounded-lg text-[12px] font-mono font-medium tabular-nums bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] shrink-0">
                    v{moduleManifest.version}
                  </span>
                </div>
                <p
                  className="text-[12px] text-[var(--kora-text-muted)] truncate tabular-nums"
                  title={
                    engineStatus?.sdActiveBackend
                      ? normalizeBackendDisplayLabel(engineStatus.sdActiveBackend)
                      : undefined
                  }
                >
                  {activeStudioMode === 'video'
                    ? `영상 모드 · ${activeVideoCapability.label}`
                    : isServerMode
                    ? serverSubtitle
                    : engineStatus?.sdRunning
                    ? `엔진 실행 중 · ${summarizeBackendBadge(engineStatus.sdActiveBackend) || '로컬 가속'}${
                        engineStatus.sdLoadedModel ? ` · ${loadedModelDisplayName}` : ''
                      }`
                    : `${getWaitingEngineLabel(studio?.backendAccelerator)}${
                        engineStatus?.freeRamGB ? ` · 여유 RAM ${engineStatus.freeRamGB.toFixed(1)}GB` : ''
                      }`}
                </p>
              </div>
            </div>

            {VIDEO_MODE_ENABLED && (
              <div
                role="tablist"
                aria-label="이미지 및 영상 모드 전환"
                className="kora-segmented-track grid grid-cols-2 p-1 rounded-xl shrink-0"
              >
                {(
                  [
                    { id: 'image', label: '이미지' },
                    { id: 'video', label: '영상' },
                  ] as const
                ).map((item) => {
                  const active = activeStudioMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setStudioMode(item.id);
                        if (item.id === 'video') {
                          setTab('generate');
                          setModelPickerOpen(false);
                          void window.rona?.videos
                            ?.getCapabilities?.()
                            .then((res) => {
                              if (res?.backends) {
                                setVideoCapabilities(res.backends);
                                const cap = res.backends.find((b) => b.mode === videoExecMode);
                                setVideoModelPreset((prev) =>
                                  resolvePreferredVideoModelPreset(
                                    videoExecMode,
                                    cap?.detectedModels || [],
                                    prev
                                  )
                                );
                              }
                              if (
                                Array.isArray(res?.recommendedModels) &&
                                res.recommendedModels.length > 0
                              ) {
                                setVideoRecommendedModels(res.recommendedModels);
                              }
                              setVideoCapsReady(true);
                            })
                            .catch(() => {
                              setVideoCapsReady(true);
                            });
                        }
                      }}
                      className={`h-7 px-3 rounded-[8px] text-xs whitespace-nowrap transition-colors ${
                        active
                          ? 'kora-segmented-thumb text-[var(--kora-text)] font-semibold'
                          : 'text-[var(--kora-text-secondary)] hover:text-[var(--kora-text)] font-medium'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0 shrink-0">
            {activeStudioMode === 'video' ? (
              <div className="relative flex items-center min-w-0 flex-1 sm:flex-initial sm:max-w-[210px]">
                <Film className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0 pointer-events-none absolute left-2.5" />
                <select
                  aria-label="영상 모델 선택"
                  data-testid="header-video-model-select"
                  disabled={videoSubmitting}
                  value={selectedVideoModelOption?.id || ''}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setVideoModelPreset(nextId);
                    const nextInfo = resolveVideoModelInstallInfo(
                      nextId,
                      videoExecMode,
                      activeVideoCapability
                    );
                    setInlineDownloadModelKey(
                      videoExecMode !== 'external_api' && videoCapsReady && nextInfo.state !== 'installed'
                        ? nextId
                        : null
                    );
                  }}
                  className="w-full h-9 pl-7 pr-7 rounded-xl border border-[#29B6F6]/45 dark:border-[#F472B6]/45 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#0EA5E9] dark:hover:border-[#F472B6] text-xs font-semibold text-slate-900 dark:text-slate-100 truncate appearance-none cursor-pointer disabled:opacity-80 transition-colors"
                >
                  {activeVideoModels.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 opacity-65 shrink-0 pointer-events-none absolute right-2.5" />
              </div>
            ) : tab !== 'generate' ? (
              <button
                type="button"
                disabled={generating}
                data-testid="header-image-model-btn"
                onClick={() => {
                  if (!generating) setModelPickerOpen(true);
                }}
                className={`h-9 px-2.5 rounded-xl border border-[#29B6F6]/45 dark:border-[#F472B6]/45 bg-[#FFFFFF] dark:bg-[#0F1117] text-xs font-semibold flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial sm:max-w-[200px] transition-colors ${
                  generating ? 'opacity-80 cursor-default' : 'hover:border-[#0EA5E9] dark:hover:border-[#F472B6]'
                }`}
              >
                <Cpu className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                <span className="min-w-0 flex-1 text-left truncate">
                  {isServerMode
                    ? serverSelectedMain?.displayName || 'PC 서버 모델 선택'
                    : effectiveImageBackend !== 'sd'
                    ? effectiveImageBackend.toUpperCase()
                    : selectedModel?.name || '모델 선택'}
                </span>
                {effectiveImageBackend === 'sd' &&
                  selectedModel &&
                  (() => {
                    const sv =
                      normalizeModelVariantTag(selectedModel.modelVariant) ||
                      inferModelVariantTag({
                        name: selectedModel.name,
                        filePath: selectedModel.ditModelPath || selectedModel.checkpointPath,
                        tags: selectedModel.tags,
                      });
                    return sv ? (
                      <span
                        className={`px-1 py-0.2 rounded text-[12px] font-mono font-bold uppercase shrink-0 ${
                          sv === 'sft'
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {sv}
                      </span>
                    ) : null;
                  })()}
                {!generating && <ChevronDown className="w-3.5 h-3.5 opacity-65 shrink-0" />}
              </button>
            ) : null}

            {!(activeStudioMode === 'video' ? videoSubmitting : generating) && (
              <>
                {activeStudioMode === 'image' && (
                  <button
                    type="button"
                    onClick={() => void handleOpenModelConfig()}
                    className="h-9 px-2.5 rounded-xl border border-[#29B6F6]/40 dark:border-[#F472B6]/40 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#0EA5E9] dark:hover:border-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition-colors"
                    title="모델 설정"
                  >
                    <Sliders className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                    <span>모델 설정</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    void window.rona?.models.openModelHub(
                      activeStudioMode === 'video'
                        ? { tab: 'huggingface', mode: 'video', hfFilter: 'video' }
                        : { tab: 'huggingface', mode: 'image' }
                    )
                  }
                  className="h-9 w-9 sm:w-auto sm:px-2.5 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1 shrink-0 transition-colors"
                  title="모델 허브 열기"
                  aria-label="모델 허브"
                >
                  <Download className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                  <span className="hidden sm:inline">허브</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setImageSearchOpen(true);
                    setImageSearchHint('');
                  }}
                  className="h-9 w-9 sm:w-auto sm:px-2.5 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1 shrink-0 transition-colors"
                  title="이미지 검색"
                  aria-label="이미지 검색"
                >
                  <Search className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                  <span className="hidden sm:inline">검색</span>
                </button>

                <button
                  type="button"
                  onClick={() => void window.rona?.gallery.open()}
                  className="h-9 w-9 sm:w-auto sm:px-2.5 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1 shrink-0 transition-colors"
                  title="통합 갤러리 열기"
                  aria-label="갤러리"
                >
                  <Images className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                  <span className="hidden sm:inline">갤러리</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* 3-Tab Studio Switcher */}
        <div className="kora-segmented-track grid grid-cols-3 gap-1 p-1 rounded-xl">
          {(
            [
              { id: 'generate', label: '생성', icon: Sparkles },
              {
                id: 'presets_lora',
                label:
                  activeLoras.length > 0
                    ? `프리셋·LoRA ${enabledLoraCount}/${activeLoras.length}`
                    : '프리셋 · LoRA',
                icon: Layers,
              },
              { id: 'engine', label: '엔진 · 설정', icon: Sliders },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => switchStudioTab(id)}
              className={`h-9 px-2 rounded-[8px] text-xs flex items-center justify-center gap-1.5 min-w-0 tabular-nums transition-colors ${
                tab === id
                  ? 'kora-segmented-thumb text-[var(--kora-text)] font-semibold'
                  : 'text-[var(--kora-text-secondary)] hover:text-[var(--kora-text)] font-medium'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {notice && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs flex items-center justify-between gap-2 border ${
              notice.kind === 'error'
                ? 'bg-[#FB7185]/14 border-[#FB7185]/35 text-[#E11D48] dark:text-[#FB7185]'
                : 'bg-[#29B6F6]/12 border-[#29B6F6]/35 text-[#0EA5E9] dark:bg-[#F472B6]/14 dark:border-[#F472B6]/35 dark:text-[#F472B6]'
            }`}
          >
            <span className="min-w-0 flex-1 break-words">{notice.text}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {notice.kind === 'error' && (
                <button
                  type="button"
                  data-testid="notice-open-diag-logs"
                  onClick={() => {
                    setStudioDiagViewerOpen(true);
                    if (tab !== 'generate') switchStudioTab('generate');
                  }}
                  className="px-2 py-1 rounded-lg border border-current/35 bg-white/60 dark:bg-black/25 text-[12px] font-semibold whitespace-nowrap hover:bg-white/90 dark:hover:bg-black/40 transition-colors"
                >
                  진단 로그 보기
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setStudioDiagViewerOpen(false);
                  if (genRunStatus === 'error') setGenRunStatus('idle');
                  if (videoRunStatus === 'error') setVideoRunStatus('idle');
                }}
                className="shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {activeStudioMode === 'image' &&
          isServerMode &&
          ontologyAdviceEnabled &&
          (serverOntologyGuidance.advisories.length > 0 || serverOntologyGuidance.recommendedApply) && (
            <div
              className={`rounded-2xl px-3.5 py-3 border space-y-2 min-w-0 ${
                serverOntologyGuidance.advisories.some((a) => a.severity === 'warn')
                  ? 'bg-amber-500/10 border-amber-500/35 text-amber-900 dark:text-amber-200'
                  : 'bg-[#29B6F6]/10 border-[#29B6F6]/30 text-slate-800 dark:bg-[#F472B6]/10 dark:border-[#F472B6]/30 dark:text-slate-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  {serverOntologyGuidance.advisories.some((a) => a.severity === 'warn') ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  ) : (
                    <Info className="w-4 h-4 text-[#0EA5E9] dark:text-[#F472B6] shrink-0" />
                  )}
                  <span className="text-xs font-bold">권장 설정 안내</span>
                  {serverOntologyGuidance.architectureLabel && (
                    <span className="px-2 py-0.5 rounded-full text-[12px] font-semibold bg-white/70 dark:bg-black/30 border border-current/15 truncate max-w-[160px]">
                      {serverOntologyGuidance.architectureLabel}
                    </span>
                  )}
                  {serverOntologyGuidance.hasTurboLora && (
                    <span className="px-2 py-0.5 rounded-full text-[12px] font-semibold bg-amber-500/20 text-amber-800 dark:text-amber-300 shrink-0">
                      터보 LoRA
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {serverOntologyGuidance.recommendedApply && (
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => void handleApplyOntologyRecommendation()}
                      className="h-9 px-3 rounded-xl bg-[#29B6F6] hover:bg-[#0EA5E9] text-white dark:bg-[#F472B6] dark:hover:bg-[#EC4899] dark:text-[#1F0714] text-xs font-bold shrink-0 whitespace-nowrap transition-colors disabled:opacity-60"
                    >
                      권장값 적용
                    </button>
                  )}
                </div>
              </div>
              {serverOntologyGuidance.advisories.length > 0 && (
                <ul className="space-y-1.5 text-xs min-w-0">
                  {serverOntologyGuidance.advisories.map((adv) => (
                    <li key={adv.code} className="min-w-0 leading-relaxed break-words">
                      <span className="font-semibold">{adv.title}</span>
                      {adv.detail && (
                        <p className="text-[12px] opacity-85 mt-0.5 break-words">{adv.detail}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {serverOntologyGuidance.recommendedApply?.summaryText && (
                <p className="text-[12px] opacity-80 break-words">
                  적용 예정: {serverOntologyGuidance.recommendedApply.summaryText} · 직접 변경한 값은 유지됩니다
                </p>
              )}
              <div className="pt-1.5 border-t border-current/15 flex items-center justify-between gap-2 min-w-0">
                <span className="text-[12px] font-semibold inline-flex items-center gap-1.5 min-w-0 truncate">
                  <BellOff className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  <span className="truncate">권장 설정 알림 끄기</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!ontologyAdviceEnabled}
                  aria-label="권장 설정 알림 끄기"
                  disabled={ontologyAdviceSaving}
                  onClick={() => void handleToggleOntologyAdvice(false)}
                  className="w-10 h-6 rounded-full bg-slate-300/90 dark:bg-white/20 p-0.5 transition-colors shrink-0 disabled:opacity-60"
                >
                  <div className="w-5 h-5 rounded-full bg-white shadow-sm translate-x-0 transition-transform" />
                </button>
              </div>
            </div>
          )}

        {/* ==================== TAB 1: GENERATE ==================== */}
        {tab === 'generate' && (
          <div className="space-y-4">
            {activeStudioMode === 'image' && (
              <section
                data-testid="generate-model-bar"
                className={`${cardSurfaceCls} p-3 space-y-2.5 shadow-sm`}
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  {(isDesktopHost || serverIntegrationEnabled) && (
                    <div className="flex items-center justify-between gap-2 shrink-0 w-full sm:w-auto">
                      <div className="shrink-0">
                        {renderBackendSourceToggle('generate', true)}
                      </div>
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => setModelPickerOpen(true)}
                        className="sm:hidden h-10 px-3 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-xs font-semibold shrink-0 whitespace-nowrap transition-colors disabled:opacity-60"
                      >
                        모델 목록
                      </button>
                    </div>
                  )}
                  <div className="min-w-0 flex-1 flex items-center gap-1.5">
                    {isServerMode ? (
                      <select
                        aria-label="연결된 서버 모델 선택"
                        data-testid="generate-server-model-select"
                        disabled={generating || !isServerConnected}
                        value={studio?.serverSelectedModelId || ''}
                        onChange={(e) => void handleSelectServerSdModel(e.target.value)}
                        className={`flex-1 min-w-0 h-10 px-2.5 text-xs font-semibold truncate disabled:opacity-60 ${inputSurfaceCls}`}
                      >
                        <option value="">
                          {generating
                            ? activeGeneratingPhaseLabel
                            : isServerConnected
                              ? serverMainModels.length > 0
                                ? '서버 모델 선택'
                                : '서버 모델 없음'
                              : '서버 연결 안 됨'}
                        </option>
                        {serverMainModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        aria-label="기기 보관함 모델 선택"
                        data-testid="generate-local-model-select"
                        disabled={generating}
                        value={selectedModel?.id || ''}
                        onChange={(e) => {
                          if (e.target.value) void handleSelectSdModel(e.target.value);
                        }}
                        className={`flex-1 min-w-0 h-10 px-2.5 text-xs font-semibold truncate disabled:opacity-60 ${inputSurfaceCls}`}
                      >
                        <option value="">
                          {(studio?.models || []).length > 0 ? '기기 모델 선택' : '등록된 모델 없음'}
                        </option>
                        {(studio?.models || []).map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => setModelPickerOpen(true)}
                      className={`${
                        isDesktopHost || serverIntegrationEnabled ? 'hidden sm:inline-flex' : 'inline-flex'
                      } items-center justify-center h-10 px-3 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-xs font-semibold shrink-0 whitespace-nowrap transition-colors disabled:opacity-60`}
                    >
                      모델 목록
                    </button>
                  </div>
                </div>

                {isServerMode ? (
                  isServerConnected ? (
                    <div className="flex items-center justify-between gap-2 text-[12px] text-slate-500 dark:text-slate-400 min-w-0">
                      <span className="truncate">
                        {serverStatus?.gpu?.deviceName || '연결된 서버'} · 모델 {serverMainModels.length} · VAE{' '}
                        {serverVaeModels.length} · 인코더 {serverEncoderModels.length} · LoRA {serverLoraModels.length} · 업스케일러{' '}
                        {serverUpscalerNames.length}
                      </span>
                      <button
                        type="button"
                        disabled={loadingServerModels}
                        onClick={() => void refreshServerCatalog(false)}
                        className="text-[12px] font-semibold text-[#0EA5E9] dark:text-[#F472B6] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingServerModels ? 'animate-spin' : ''}`} />
                        <span>새로고침</span>
                      </button>
                    </div>
                  ) : generating ? (
                    <div
                      data-testid="generate-server-busy-status"
                      className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 py-1 min-w-0"
                    >
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                      <span className="truncate">{activeGeneratingPhaseLabel}</span>
                    </div>
                  ) : loadingServerModels ? (
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-1">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#29B6F6] dark:text-[#F472B6]" />
                      <span>서버 목록 불러오는 중...</span>
                    </div>
                  ) : (
                    renderServerDisconnectedBanner('generate-server-disconnected')
                  )
                ) : (
                  <div className="flex items-center justify-between gap-2 text-[12px] text-slate-500 dark:text-slate-400 min-w-0">
                    <span className="truncate">
                      기기 보관함 · 모델 {(studio?.models || []).length} · LoRA{' '}
                      {(studio?.vaultFiles || []).filter((f) => f.category === 'loras').length} · 업스케일러{' '}
                      {localUpscalers.length}
                    </span>
                    {effectiveImageBackend === 'sd' &&
                      selectedModel &&
                      (() => {
                        const sv =
                          normalizeModelVariantTag(selectedModel.modelVariant) ||
                          inferModelVariantTag({
                            name: selectedModel.name,
                            filePath: selectedModel.ditModelPath || selectedModel.checkpointPath,
                            tags: selectedModel.tags,
                          });
                        return sv ? (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[12px] font-mono font-bold uppercase shrink-0 ${
                              sv === 'sft'
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            {sv}
                          </span>
                        ) : null;
                      })()}
                  </div>
                )}
              </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Top on mobile / Right on desktop: 1:1 Empty Preview Box, Live Preview & Primary Generate Action */}
            <div className="order-first lg:order-last lg:col-span-5 space-y-4">
              <section className={`${cardSurfaceCls} p-4 space-y-3 shadow-sm`}>
                {activeStudioMode === 'video' ? (
                  videoResult?.videoUrl && !videoSubmitting ? (
                    <div className="space-y-2.5 min-w-0" data-testid="video-result-player">
                      <div
                        style={
                          videoResult.width && videoResult.height
                            ? { aspectRatio: `${videoResult.width} / ${videoResult.height}` }
                            : undefined
                        }
                        className="w-full max-h-[340px] mx-auto rounded-xl overflow-hidden border border-[#29B6F6]/40 dark:border-[#F472B6]/40 bg-black flex items-center justify-center"
                      >
                        <video
                          key={videoResult.videoUrl}
                          src={videoResult.videoUrl}
                          controls
                          playsInline
                          loop
                          className="w-full h-full max-h-[340px] object-contain"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] min-w-0">
                        <span
                          data-testid="video-result-metadata"
                          className="font-mono text-slate-500 dark:text-slate-400 break-words tabular-nums min-w-0"
                        >
                          {formatVideoMetadataSummary(videoResult)}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {videoInputMode === 'i2v' && videoInitImage && (
                            <button
                              type="button"
                              onClick={() => setVideoResult(null)}
                              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/12 text-[12px] font-semibold hover:border-[#29B6F6] dark:hover:border-[#F472B6]"
                            >
                              구도 편집
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={videoSaving}
                            onClick={() => void handleSaveVideo()}
                            className="h-8 px-3 rounded-lg bg-[#29B6F6] dark:bg-[#F472B6] text-white dark:text-[#1F0714] text-[12px] font-bold inline-flex items-center gap-1 disabled:opacity-60"
                          >
                            <Download className="w-3.5 h-3.5 shrink-0" />
                            <span>{videoSaving ? '저장 중…' : '영상 저장'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : videoInputMode === 'i2v' && videoInitImage ? (
                    <div className="space-y-2.5 min-w-0">
                      {(() => {
                        const isNeo = (selectedVideoModelOption?.id || videoModelPreset) === 'neodragon';
                        const previewDims =
                          isNeo && videoFraming.fitMode !== 'crop_frame'
                            ? computeNeodragonReverseCroppedSize(
                                videoFraming.sourceWidth,
                                videoFraming.sourceHeight
                              )
                            : { width: videoWidth, height: videoHeight };
                        return LazyVideoFramingLivePreview ? (
                          <React.Suspense fallback={null}>
                            <LazyVideoFramingLivePreview
                              imageDataUrl={videoInitImage}
                              outputWidth={previewDims.width}
                              outputHeight={previewDims.height}
                              framing={videoFraming}
                              reverseCropAuto={isNeo}
                              onChangeFraming={setVideoFraming}
                            />
                          </React.Suspense>
                        ) : null;
                      })()}
                      {videoSubmitting && (
                        <div className="w-full rounded-xl bg-[#FFFFFF] dark:bg-[#0F1117] border border-[#29B6F6]/35 dark:border-[#F472B6]/35 p-3 space-y-1.5">
                          {typeof videoProgress?.totalChunks === 'number' &&
                            typeof videoProgress?.targetFrames === 'number' && (
                              <div className="flex items-center justify-between gap-2 text-[12px] font-mono tabular-nums min-w-0">
                                <span className="truncate font-semibold text-[#0EA5E9] dark:text-[#F472B6]">
                                  {`청크 ${videoProgress.chunkIndex ?? 0}/${videoProgress.totalChunks} · ${videoProgress.framesDone ?? 0}/${videoProgress.targetFrames}프레임`}
                                </span>
                                <span className="shrink-0 whitespace-nowrap flex items-center gap-1.5">
                                  <span>{`${Math.round(videoProgress?.percent ?? 5)}%`}</span>
                                  <span className="px-1.5 py-0.5 rounded-md bg-[#29B6F6]/15 text-[#0EA5E9] dark:bg-[#F472B6]/15 dark:text-[#F472B6] font-bold">
                                    경과{' '}
                                    <LiveElapsedText
                                      active={videoSubmitting}
                                      startedAt={videoGenStartedAt}
                                      reportedElapsedMs={videoProgress?.elapsedMs}
                                    />
                                  </span>
                                </span>
                              </div>
                            )}
                          <div className="flex items-center justify-between gap-2 text-[12px] font-mono tabular-nums min-w-0">
                            <span
                              className={`truncate ${
                                typeof videoProgress?.totalChunks === 'number'
                                  ? 'text-[12px] text-slate-500 dark:text-slate-400'
                                  : 'font-semibold text-[#0EA5E9] dark:text-[#F472B6]'
                              }`}
                            >
                              {videoProgress?.phase || '영상 생성 중…'}
                            </span>
                            {typeof videoProgress?.totalChunks !== 'number' && (
                              <span className="shrink-0 whitespace-nowrap flex items-center gap-1.5">
                                <span>{`${Math.round(videoProgress?.percent ?? 5)}%`}</span>
                                <span className="px-1.5 py-0.5 rounded-md bg-[#29B6F6]/15 text-[#0EA5E9] dark:bg-[#F472B6]/15 dark:text-[#F472B6] font-bold">
                                  <LiveElapsedText
                                    active={videoSubmitting}
                                    startedAt={videoGenStartedAt}
                                    reportedElapsedMs={videoProgress?.elapsedMs}
                                  />
                                </span>
                              </span>
                            )}
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#29B6F6] dark:bg-[#F472B6] transition-[width] duration-200"
                              style={{ width: `${Math.min(99, Math.max(4, Math.round(videoProgress?.percent ?? 5)))}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-3 py-2">
                      <button
                        type="button"
                        disabled={videoSubmitting}
                        onClick={() => {
                          if (videoSubmitting) return;
                          if (videoInputMode === 'i2v') {
                            void handlePickVideoReferenceImage();
                          } else {
                            void window.rona?.gallery.open();
                          }
                        }}
                        aria-label={videoInputMode === 'i2v' ? '참조 이미지 선택' : '통합 갤러리 열기'}
                        title={
                          videoSubmitting
                            ? undefined
                            : videoInputMode === 'i2v'
                              ? '탭하여 참조 이미지 선택'
                              : '탭하여 통합 갤러리로 이동'
                        }
                        className="aspect-square w-full max-w-[232px] sm:max-w-[256px] mx-auto rounded-[22px] bg-[var(--kora-bg)] border border-[var(--kora-border-strong)] hover:border-[var(--kora-accent)] p-4 flex flex-col items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)] cursor-pointer disabled:opacity-90"
                      >
                        <img
                          src={aronaRibbonIcon}
                          alt="Lana Studio (Arona)"
                          draggable={false}
                          className="block dark:hidden w-36 h-36 sm:w-40 sm:h-40 object-contain select-none"
                        />
                        <img
                          src={planaRibbonIcon}
                          alt="Lana Studio (Plana)"
                          draggable={false}
                          className="hidden dark:block w-36 h-36 sm:w-40 sm:h-40 object-contain select-none"
                        />
                        <span className="text-[12px] font-semibold text-[#0EA5E9] dark:text-[#F472B6] flex items-center gap-1">
                          <Film className="w-3 h-3 shrink-0" />
                          <span>
                            {videoInputMode === 'i2v'
                              ? '참조 이미지를 선택해 주세요'
                              : `${activeVideoCapability.label} · ${
                                  activeVideoCapability.status === 'ready'
                                    ? '준비됨'
                                    : activeVideoCapability.status === 'preparing'
                                      ? '준비 중'
                                      : activeVideoCapability.status === 'model_missing'
                                        ? '미설치'
                                        : '미연결'
                                }`}
                          </span>
                        </span>
                      </button>

                      {videoSubmitting && (
                        <div className="w-full rounded-xl bg-[#FFFFFF] dark:bg-[#0F1117] border border-[#29B6F6]/35 dark:border-[#F472B6]/35 p-3 space-y-1.5">
                          {typeof videoProgress?.totalChunks === 'number' &&
                            typeof videoProgress?.targetFrames === 'number' && (
                              <div className="flex items-center justify-between gap-2 text-[12px] font-mono tabular-nums min-w-0">
                                <span className="truncate font-semibold text-[#0EA5E9] dark:text-[#F472B6]">
                                  {`청크 ${videoProgress.chunkIndex ?? 0}/${videoProgress.totalChunks} · ${videoProgress.framesDone ?? 0}/${videoProgress.targetFrames}프레임`}
                                </span>
                                <span className="shrink-0 whitespace-nowrap flex items-center gap-1.5">
                                  <span>{`${Math.round(videoProgress?.percent ?? 5)}%`}</span>
                                  <span className="px-1.5 py-0.5 rounded-md bg-[#29B6F6]/15 text-[#0EA5E9] dark:bg-[#F472B6]/15 dark:text-[#F472B6] font-bold">
                                    경과{' '}
                                    <LiveElapsedText
                                      active={videoSubmitting}
                                      startedAt={videoGenStartedAt}
                                      reportedElapsedMs={videoProgress?.elapsedMs}
                                    />
                                  </span>
                                </span>
                              </div>
                            )}
                          <div className="flex items-center justify-between gap-2 text-[12px] font-mono tabular-nums min-w-0">
                            <span
                              className={`truncate ${
                                typeof videoProgress?.totalChunks === 'number'
                                  ? 'text-[12px] text-slate-500 dark:text-slate-400'
                                  : 'font-semibold text-[#0EA5E9] dark:text-[#F472B6]'
                              }`}
                            >
                              {videoProgress?.phase || '영상 생성 중…'}
                            </span>
                            {typeof videoProgress?.totalChunks !== 'number' && (
                              <span className="shrink-0 whitespace-nowrap flex items-center gap-1.5">
                                <span>{`${Math.round(videoProgress?.percent ?? 5)}%`}</span>
                                <span className="px-1.5 py-0.5 rounded-md bg-[#29B6F6]/15 text-[#0EA5E9] dark:bg-[#F472B6]/15 dark:text-[#F472B6] font-bold">
                                  <LiveElapsedText
                                    active={videoSubmitting}
                                    startedAt={videoGenStartedAt}
                                    reportedElapsedMs={videoProgress?.elapsedMs}
                                  />
                                </span>
                              </span>
                            )}
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#29B6F6] dark:bg-[#F472B6] transition-[width] duration-200"
                              style={{ width: `${Math.min(99, Math.max(4, Math.round(videoProgress?.percent ?? 5)))}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                ) : (generating && progress?.previewDataUrl) || latestResult?.dataUrl ? (
                  (() => {
                    const activePreviewSrc =
                      generating && progress?.previewDataUrl
                        ? progress.previewDataUrl
                        : latestResult?.dataUrl || '';
                    const matchedNatural =
                      previewNaturalSize && previewNaturalSize.src === activePreviewSrc
                        ? previewNaturalSize
                        : null;
                    const previewRatio = resolvePreviewAspectRatio(
                      matchedNatural,
                      !generating && latestResult
                        ? { width: latestResult.width, height: latestResult.height }
                        : null,
                      { width, height }
                    );
                    return (
                  <div
                    role={!generating ? 'button' : undefined}
                    tabIndex={!generating ? 0 : undefined}
                    onClick={!generating ? () => void window.rona?.gallery.open() : undefined}
                    onKeyDown={(e) => {
                      if (!generating && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        void window.rona?.gallery.open();
                      }
                    }}
                    title={!generating ? '탭하여 통합 갤러리 열기' : undefined}
                    style={{ aspectRatio: `${previewRatio.ratioW} / ${previewRatio.ratioH}` }}
                    className={`w-full max-h-[72vh] ${
                      generating ? 'min-h-[180px]' : ''
                    } rounded-xl bg-[#FFFFFF] dark:bg-[#0F1117] border border-slate-200/80 dark:border-white/10 overflow-hidden flex flex-col items-center justify-center relative ${
                      !generating ? 'cursor-pointer group' : ''
                    }`}
                  >
                    {generating && progress?.previewDataUrl ? (
                      <img
                        src={progress.previewDataUrl}
                        alt="Diffusion Preview"
                        onLoad={(e) => {
                          const nw = e.currentTarget.naturalWidth;
                          const nh = e.currentTarget.naturalHeight;
                          if (nw > 0 && nh > 0) {
                            setPreviewNaturalSize((prev) =>
                              prev?.src === activePreviewSrc && prev.width === nw && prev.height === nh
                                ? prev
                                : { src: activePreviewSrc, width: nw, height: nh }
                            );
                          }
                        }}
                        className="w-full h-full object-contain opacity-90"
                      />
                    ) : (
                      <img
                        src={latestResult?.dataUrl}
                        alt="Generated Result"
                        onLoad={(e) => {
                          const nw = e.currentTarget.naturalWidth;
                          const nh = e.currentTarget.naturalHeight;
                          if (nw > 0 && nh > 0) {
                            setPreviewNaturalSize((prev) =>
                              prev?.src === activePreviewSrc && prev.width === nw && prev.height === nh
                                ? prev
                                : { src: activePreviewSrc, width: nw, height: nh }
                            );
                          }
                        }}
                        className="w-full h-full object-contain"
                      />
                    )}

                    {!generating && latestResult?.dataUrl && (
                      <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/75 border border-white/15 text-[12px] font-semibold text-white flex items-center gap-1 opacity-90 group-hover:opacity-100">
                        <Images className="w-3 h-3 text-[#38BDF8] dark:text-[#F472B6]" />
                        갤러리 열기
                      </span>
                    )}

                    {generating && (() => {
                      const liveProg = resolveLanaProgressPresentation(progress, genStartedAt, {
                        hiresFixEnabled: activeRunHiresFixRef.current,
                        highWaterPercent: highWaterPercentRef.current,
                      });
                      return (
                        <div className="absolute inset-x-3 bottom-3 rounded-xl bg-[#0F1117]/95 border border-white/15 p-3 text-[#F1F5F9] space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[12px] font-mono tabular-nums">
                            <span className="truncate flex items-center gap-1.5">
                              {batchProgress && batchProgress.total > 1 && (
                                <span className="px-1.5 py-0.5 rounded-md bg-[#29B6F6]/25 text-[#38BDF8] dark:bg-[#F472B6]/25 dark:text-[#F472B6] font-bold shrink-0">
                                  {batchProgress.current} / {batchProgress.total}장 생성 중
                                </span>
                              )}
                              <span className="truncate">{liveProg.phaseLabel}</span>
                            </span>
                            <span className="shrink-0 whitespace-nowrap flex items-center gap-1.5">
                              <span>{`${liveProg.percent}% · ${liveProg.stageBadge}`}</span>
                              <span className="px-1.5 py-0.5 rounded-md bg-[#29B6F6]/20 text-[#38BDF8] dark:bg-[#F472B6]/20 dark:text-[#F472B6] font-bold">
                                <LiveElapsedText
                                  active={generating}
                                  startedAt={genStartedAt}
                                  reportedElapsedMs={progress?.elapsedMs}
                                />
                              </span>
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                            <div
                              className="h-full bg-[#29B6F6] dark:bg-[#F472B6] transition-[width] duration-200"
                              style={{ width: `${Math.min(100, Math.max(0, liveProg.percent))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                    );
                  })()
                ) : (
                  <div className="flex flex-col items-center gap-3 py-2">
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => {
                        if (!generating) void window.rona?.gallery.open();
                      }}
                      aria-label="통합 갤러리 열기"
                      title={generating ? undefined : '탭하여 통합 갤러리로 이동'}
                      className={`aspect-square w-full max-w-[232px] sm:max-w-[256px] mx-auto rounded-[22px] bg-[var(--kora-bg)] border border-[var(--kora-border-strong)] p-4 flex flex-col items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)] ${
                        generating
                          ? 'cursor-default opacity-90'
                          : 'hover:border-[#0EA5E9] dark:hover:border-[#F472B6] cursor-pointer'
                      }`}
                    >
                      <img
                        src={aronaRibbonIcon}
                        alt="Lana Studio (Arona)"
                        draggable={false}
                        className="block dark:hidden w-36 h-36 sm:w-40 sm:h-40 object-contain select-none"
                      />
                      <img
                        src={planaRibbonIcon}
                        alt="Lana Studio (Plana)"
                        draggable={false}
                        className="hidden dark:block w-36 h-36 sm:w-40 sm:h-40 object-contain select-none"
                      />
                      <span className="text-[12px] font-semibold text-[#0EA5E9] dark:text-[#F472B6] flex items-center gap-1">
                        <Images className="w-3 h-3" />
                        탭하여 통합 갤러리 열기
                      </span>
                    </button>

                    {generating && (() => {
                      const liveProg = resolveLanaProgressPresentation(progress, genStartedAt, {
                        hiresFixEnabled: activeRunHiresFixRef.current,
                        highWaterPercent: highWaterPercentRef.current,
                      });
                      return (
                        <div className="w-full rounded-xl bg-[#FFFFFF] dark:bg-[#0F1117] border border-[#29B6F6]/35 dark:border-[#F472B6]/35 p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[12px] font-mono tabular-nums">
                            <span className="truncate flex items-center gap-1.5 font-semibold text-[#0EA5E9] dark:text-[#F472B6]">
                              {batchProgress && batchProgress.total > 1 && (
                                <span className="px-1.5 py-0.5 rounded-md bg-[#29B6F6]/15 dark:bg-[#F472B6]/15 font-bold shrink-0">
                                  {batchProgress.current} / {batchProgress.total}장 생성 중
                                </span>
                              )}
                              <span className="truncate">{liveProg.phaseLabel}</span>
                            </span>
                            <span className="shrink-0 whitespace-nowrap flex items-center gap-1.5">
                              <span>{`${liveProg.percent}% · ${liveProg.stageBadge}`}</span>
                              <span className="px-1.5 py-0.5 rounded-md bg-[#29B6F6]/15 text-[#0EA5E9] dark:bg-[#F472B6]/15 dark:text-[#F472B6] font-bold">
                                <LiveElapsedText
                                  active={generating}
                                  startedAt={genStartedAt}
                                  reportedElapsedMs={progress?.elapsedMs}
                                />
                              </span>
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#29B6F6] dark:bg-[#F472B6] transition-[width] duration-200"
                              style={{ width: `${Math.min(100, Math.max(0, liveProg.percent))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Recent Generated Strip */}
                {activeStudioMode === 'image' && recentResults.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                        최근 생성 {recentResults.length}장
                      </span>
                      <button
                        type="button"
                        onClick={() => void window.rona?.gallery.open()}
                        className="font-semibold text-[#0EA5E9] dark:text-[#F472B6] hover:underline"
                      >
                        갤러리 전체 보기
                      </button>
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {recentResults.map((item, idx) => {
                        const isSelected = latestResult?.dataUrl === item.dataUrl;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setLatestResult(item)}
                            className={`relative w-14 h-16 rounded-lg overflow-hidden shrink-0 border transition-[border-color,opacity] bg-[var(--kora-bg)] ${
                              isSelected
                                ? 'border-[#29B6F6] dark:border-[#F472B6] ring-2 ring-[#29B6F6]/30 dark:ring-[#F472B6]/30'
                                : 'border-slate-200/80 dark:border-white/10 opacity-85 hover:opacity-100'
                            }`}
                            title={`시드 ${item.seed}`}
                          >
                            <img
                              src={item.dataUrl}
                              alt={`생성 이미지 ${recentResults.length - idx}`}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/70 text-[12px] font-mono text-white tabular-nums">
                              #{recentResults.length - idx}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Engine diagnostics viewer: hidden during normal studio flow; shown only on error or when explicitly opened from an error banner */}
                {((activeStudioMode === 'video' ? videoRunStatus : genRunStatus) === 'error' ||
                  studioDiagViewerOpen) && (
                  <LanaSdLogViewer
                    defaultOpen
                    title="엔진 진단 로그"
                    progress={activeStudioMode === 'video' ? videoProgress : progress}
                    generating={activeStudioMode === 'video' ? videoSubmitting : generating}
                    runStatus={activeStudioMode === 'video' ? videoRunStatus : genRunStatus}
                    runId={activeStudioMode === 'video' ? videoRunId : genRunId}
                    completedElapsedMs={
                      activeStudioMode === 'video'
                        ? videoResult?.elapsedMs ?? null
                        : latestResult?.elapsedMs ?? null
                    }
                    hasCompletedResult={
                      activeStudioMode === 'video'
                        ? Boolean(videoResult?.videoUrl)
                        : Boolean(latestResult?.dataUrl)
                    }
                  />
                )}

                {/* Elapsed Time & Stage Timing Summary Badge (hidden while actively generating) */}
                {activeStudioMode === 'image' && !generating && latestResult && (() => {
                  const seedBar = resolveResultSeedBarState(
                    seed,
                    latestResult.seed,
                    latestResult.wasRandomSeed
                  );
                  return (
                    <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#0F1117] border border-slate-200/70 dark:border-white/10 px-3 py-2 text-[12px] space-y-1">
                      <div className="flex items-center justify-between gap-2 font-semibold flex-wrap">
                        <span className="flex items-center gap-1.5 text-[#0EA5E9] dark:text-[#F472B6] tabular-nums">
                          <Clock className="w-3.5 h-3.5" />
                          완료 시간: {formatSeconds(latestResult.elapsedMs)}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-slate-600 dark:text-slate-300 select-text">
                            <span>Seed {latestResult.seed}</span>
                            {seedBar.badgeText && (
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[12px] font-sans font-semibold ${
                                  seedBar.isPinned
                                    ? 'bg-[#29B6F6]/15 text-[#0284C7] dark:bg-[#F472B6]/15 dark:text-[#F472B6]'
                                    : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300'
                                }`}
                              >
                                {seedBar.badgeText}
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setSeed(seedBar.nextSeed);
                              void commitParamPatch({ seed: seedBar.nextSeed });
                              void window.rona?.ui.toast(seedBar.toastMessage);
                            }}
                            className={`h-7 px-2.5 rounded-lg border text-[12px] font-semibold transition-colors ${
                              seedBar.isPinned
                                ? 'border-[#29B6F6]/50 bg-[#29B6F6]/10 text-[#0284C7] hover:bg-[#29B6F6]/20 dark:border-[#F472B6]/50 dark:bg-[#F472B6]/15 dark:text-[#F472B6] dark:hover:bg-[#F472B6]/25'
                                : 'border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:border-[#29B6F6] dark:hover:border-[#F472B6]'
                            }`}
                          >
                            {seedBar.buttonLabel}
                          </button>
                        </div>
                      </div>
                      {(latestResult.timingSummary ||
                        engineStatus?.sdTimingSummary ||
                        latestResult.accelerator ||
                        engineStatus?.sdActiveBackend) && (
                        <details className="pt-0.5 font-mono text-[12px] text-slate-500 dark:text-slate-400">
                          <summary className="cursor-pointer select-none font-semibold hover:text-[#0EA5E9] dark:hover:text-[#F472B6]">
                            상세 타이밍 · 엔진 정보
                          </summary>
                          <div className="mt-1 space-y-0.5 break-words">
                            {(latestResult.accelerator || engineStatus?.sdActiveBackend) && (
                              <p className="font-semibold text-[#0EA5E9] dark:text-[#F472B6]">
                                {normalizeBackendDisplayLabel(
                                  latestResult.accelerator || engineStatus?.sdActiveBackend
                                )}
                              </p>
                            )}
                            {(latestResult.timingSummary || engineStatus?.sdTimingSummary) && (
                              <p>
                                단계별:{' '}
                                {normalizeBackendDisplayLabel(
                                  latestResult.timingSummary || engineStatus?.sdTimingSummary
                                )}
                              </p>
                            )}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })()}

              </section>

              {/* Primary Generate / Cancel Action (between Preview/SD Logs and Positive Prompt) */}
              {activeStudioMode === 'video' ? (
                videoSubmitting ? (
                  <button
                    type="button"
                    onClick={() => void handleCancelVideo()}
                    className="w-full h-12 rounded-2xl bg-[#FB7185] hover:bg-[#F43F5E] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md transition-colors"
                  >
                    <Square className="w-4 h-4 fill-current shrink-0" />
                    <span className="tabular-nums">
                      영상 생성 중단 (
                      <LiveElapsedText
                        active={videoSubmitting}
                        startedAt={videoGenStartedAt}
                        reportedElapsedMs={videoProgress?.elapsedMs}
                      />
                      )
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleGenerateVideo()}
                    className="w-full h-11 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-ink)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.985]"
                  >
                    <Film className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>Lana 영상 생성하기</span>
                  </button>
                )
              ) : generating ? (
                <button
                  type="button"
                  onClick={() => void handleCancelGenerate()}
                  className="w-full h-11 rounded-xl bg-[#FB7185] hover:bg-[#F43F5E] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.985]"
                >
                  <Square className="w-4 h-4 fill-current shrink-0" />
                  <span className="tabular-nums">
                    {batchProgress && batchProgress.total > 1
                      ? `생성 중단 · ${batchProgress.current} / ${batchProgress.total}장 · `
                      : '생성 중단 · '}
                    <LiveElapsedText
                      active={generating}
                      startedAt={genStartedAt}
                      reportedElapsedMs={progress?.elapsedMs}
                    />
                  </span>
                </button>
              ) : (
                <div className="space-y-2">
                  <div className="kora-surface rounded-[16px] px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-[var(--kora-text)] block">
                        연속 생성 장수
                      </span>
                      <span className="text-[12px] text-[var(--kora-text-muted)] block truncate tabular-nums">
                        {batchCount > 1
                          ? seed >= 0
                            ? `고정 시드 ${seed}부터 순차 증가`
                            : '매 장마다 새 랜덤 시드 적용'
                          : '1장씩 순차 생성 · 최대 20장'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label="생성 장수 줄이기"
                        disabled={batchCount <= 1}
                        onClick={() => setBatchCount((prev) => Math.max(1, prev - 1))}
                        className="h-8 w-8 rounded-xl border border-[var(--kora-border-strong)] bg-[var(--kora-bg)] hover:border-[var(--kora-accent)] disabled:opacity-40 flex items-center justify-center transition-colors"
                      >
                        <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                      <NumericInput
                        min={1}
                        max={20}
                        fallbackOnEmpty={1}
                        commitOnBlurOnly
                        commitRef={batchCountCommitRef}
                        ariaLabel="연속 생성 장수"
                        value={batchCount}
                        onChange={(next) =>
                          setBatchCount(Math.max(1, Math.min(20, Math.round(next))))
                        }
                        className={`w-14 h-8 px-2 text-center text-xs font-mono font-semibold tabular-nums ${inputSurfaceCls}`}
                      />
                      <button
                        type="button"
                        aria-label="생성 장수 늘리기"
                        disabled={batchCount >= 20}
                        onClick={() => setBatchCount((prev) => Math.min(20, prev + 1))}
                        className="h-8 w-8 rounded-xl border border-[var(--kora-border-strong)] bg-[var(--kora-bg)] hover:border-[var(--kora-accent)] disabled:opacity-40 flex items-center justify-center transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                      <span className="text-xs font-medium text-[var(--kora-text-muted)] pl-0.5">
                        장
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    className="w-full h-11 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-ink)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.985]"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span className="tabular-nums">
                      {batchCount > 1
                        ? `Lana 이미지 ${batchCount}장 연속 생성하기`
                        : 'Lana 이미지 생성하기'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Bottom on mobile / Left on desktop: Prompt & Sampling Controls */}
            <div className="order-last lg:order-first lg:col-span-7 space-y-4">
              {activeStudioMode === 'video' ? (
                <>
                  {videoStatusNotice && (
                    <div
                      className={`rounded-2xl px-3.5 py-2.5 border text-xs flex items-start justify-between gap-2 min-w-0 ${
                        videoStatusNotice.tone === 'warning'
                          ? 'bg-amber-500/10 border-amber-500/35 text-amber-900 dark:text-amber-200'
                          : 'bg-[#29B6F6]/10 border-[#29B6F6]/30 text-slate-800 dark:bg-[#F472B6]/10 dark:border-[#F472B6]/30 dark:text-slate-100'
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <Info className="w-4 h-4 shrink-0 mt-0.5" />
                        <span className="min-w-0 flex-1 break-words leading-relaxed">
                          {videoStatusNotice.text}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setVideoStatusNotice(null);
                          setStudioDiagViewerOpen(false);
                          if (videoRunStatus === 'error') setVideoRunStatus('idle');
                        }}
                        className="shrink-0 opacity-75 hover:opacity-100"
                        aria-label="안내 닫기"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Video Prompt */}
                  <section className={`${cardSurfaceCls} p-4 space-y-3 shadow-sm`}>
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold">긍정 프롬프트</label>
                      <span className="text-[12px] text-slate-500 dark:text-slate-400">
                        {videoInputMode === 'i2v' ? '이미지 움직임 묘사' : '장면과 움직임 묘사'}
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={videoPrompt}
                      onChange={(e) => setVideoPrompt(e.target.value)}
                      placeholder={
                        videoInputMode === 'i2v'
                          ? '참조 이미지에서 일어날 움직임과 카메라 연출을 입력하세요...'
                          : '생성할 영상의 장면, 움직임, 카메라 구도를 입력하세요...'
                      }
                      className={`w-full p-3 text-xs leading-relaxed ${inputSurfaceCls}`}
                    />
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block">
                          부정 프롬프트
                        </label>
                        {selectedVideoVerifiedPreset.fixedCfg && (
                          <span className="text-[12px] text-slate-400 dark:text-slate-500">
                            증류 모델 미사용
                          </span>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        disabled={Boolean(selectedVideoVerifiedPreset.fixedCfg)}
                        value={videoNegativePrompt}
                        onChange={(e) => setVideoNegativePrompt(e.target.value)}
                        placeholder={
                          selectedVideoVerifiedPreset.fixedCfg
                            ? '현재 선택한 증류 모델은 부정 프롬프트를 사용하지 않습니다.'
                            : undefined
                        }
                        className={`w-full p-2.5 text-xs disabled:opacity-55 disabled:cursor-not-allowed ${inputSurfaceCls}`}
                      />
                    </div>
                  </section>

                  {/* Unified Execution Mode (Local / PC Server / External API) & Input Mode (T2V / I2V) */}
                  <section className={`${cardSurfaceCls} p-4 space-y-3.5 shadow-sm`}>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="text-xs font-bold truncate">실행 모드</span>
                        {videoCapsReady && activeVideoCapability.status !== 'model_missing' && (
                          <span className="px-2 py-0.5 rounded-full text-[12px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0 whitespace-nowrap">
                            {activeVideoCapability.status === 'ready'
                              ? '준비됨'
                              : activeVideoCapability.status === 'preparing'
                                ? '준비 중'
                                : '미연결'}
                          </span>
                        )}
                      </div>
                      <div className={`grid ${serverIntegrationEnabled ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5`}>
                        {(
                          [
                            { id: 'local', label: '로컬 엔진', icon: Cpu },
                            ...(serverIntegrationEnabled
                              ? ([{ id: 'server', label: 'PC 서버', icon: Server }] as const)
                              : []),
                            { id: 'external_api', label: '외부 API', icon: Globe },
                          ] as const
                        ).map(({ id, label, icon: Icon }) => {
                          const active = videoExecMode === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => handleSelectVideoExecMode(id)}
                              className={`h-9 px-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors ${
                                active
                                  ? 'border-[#29B6F6] bg-[#29B6F6]/15 text-[#0EA5E9] dark:border-[#F472B6] dark:bg-[#F472B6]/18 dark:text-[#F472B6]'
                                  : 'border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Target model presets for chosen mode */}
                      <div
                        className={`grid gap-1.5 min-w-0 ${
                          activeVideoModels.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                        }`}
                        data-testid="video-model-grid"
                      >
                        {activeVideoModels.map((preset) => {
                          const active = selectedVideoModelOption?.id === preset.id;
                          const badges = resolveVideoModelBadges(
                            preset,
                            videoExecMode,
                            detectedVideoModels,
                            activeVideoCapability
                          );
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              data-testid={`video-model-chip-${preset.id}`}
                              onClick={() => {
                                setVideoModelPreset(preset.id);
                                const nextInfo = resolveVideoModelInstallInfo(
                                  preset.id,
                                  videoExecMode,
                                  activeVideoCapability
                                );
                                setInlineDownloadModelKey(
                                  videoExecMode !== 'external_api' &&
                                    videoCapsReady &&
                                    nextInfo.state !== 'installed'
                                    ? preset.id
                                    : null
                                );
                              }}
                              className={`p-2.5 rounded-xl border text-left min-w-0 flex flex-col justify-between gap-1.5 transition-colors ${
                                active
                                  ? 'border-[#29B6F6] bg-[#29B6F6]/12 text-slate-900 dark:border-[#F472B6] dark:bg-[#F472B6]/14 dark:text-slate-100'
                                  : 'border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <div className="min-w-0">
                                <span className="text-xs font-bold block truncate">
                                  {preset.label}
                                </span>
                                <span className="text-[12px] text-slate-500 dark:text-slate-400 block truncate mt-0.5">
                                  {preset.shortSubLabel}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1 min-w-0">
                                {badges.map((badge) => (
                                  <span
                                    key={badge.text}
                                    className={`px-1.5 py-0.5 rounded-md text-[12px] font-semibold whitespace-nowrap ${
                                      badge.tone === 'emerald'
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        : badge.tone === 'amber'
                                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                          : badge.tone === 'rose'
                                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                            : 'bg-slate-500/12 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {badge.text}
                                  </span>
                                ))}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {selectedVideoModelOption && (
                        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#0F1117] border border-slate-200/80 dark:border-white/10 px-3 py-2.5 space-y-2 text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed break-words min-w-0">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {selectedVideoModelOption.label} 안내
                              </p>
                              {videoCapsReady && videoExecMode !== 'external_api' && selectedVideoInstallInfo && (
                                <span
                                  data-testid="selected-video-model-status-badge"
                                  className={`px-1.5 py-0.5 rounded-md text-[12px] font-semibold shrink-0 whitespace-nowrap ${
                                    selectedVideoInstallInfo.state === 'installed'
                                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                      : selectedVideoInstallInfo.state === 'partial'
                                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                        : 'bg-slate-500/12 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {selectedVideoInstallInfo.state === 'installed'
                                    ? '설치됨'
                                    : selectedVideoInstallInfo.state === 'partial'
                                      ? `일부 누락 ${selectedVideoInstallInfo.installedRequiredCount}/${selectedVideoInstallInfo.totalRequiredCount}`
                                      : '미설치'}
                                </span>
                              )}
                            </div>
                            <p className="break-words">{selectedVideoModelOption.requirementGuide}</p>
                            <p className="text-[12px] text-slate-500 dark:text-slate-400 break-words">
                              기본 설정: {selectedVideoVerifiedPreset.summaryLabel}
                            </p>
                            {selectedVideoInstallInfo?.state === 'partial' &&
                              selectedVideoInstallInfo.missingComponents.length > 0 && (
                                <p
                                  data-testid="selected-video-missing-list"
                                  className="text-[12px] text-amber-700 dark:text-amber-300 break-words"
                                >
                                  누락 구성품: {selectedVideoInstallInfo.missingComponents.slice(0, 4).join(', ')}
                                  {selectedVideoInstallInfo.missingComponents.length > 4
                                    ? ` 외 ${selectedVideoInstallInfo.missingComponents.length - 4}개`
                                    : ''}
                                </p>
                              )}
                          </div>

                          {videoExecMode === 'local' &&
                            selectedVideoInstallInfo &&
                            selectedVideoInstallInfo.state === 'partial' && (
                              <button
                                type="button"
                                data-testid="video-download-missing-btn"
                                disabled={installingVideoBundleKey === selectedVideoModelOption.id}
                                onClick={() =>
                                  void handleInstallVideoModelBundle(selectedVideoModelOption.id)
                                }
                                className="h-9 w-full px-3 rounded-xl bg-[#29B6F6] hover:bg-[#0EA5E9] text-white dark:bg-[#F472B6] dark:hover:bg-[#EC4899] dark:text-[#1F0714] text-xs font-semibold flex items-center justify-center gap-1.5 min-w-0 transition-colors disabled:opacity-65"
                              >
                                <Download className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {installingVideoBundleKey === selectedVideoModelOption.id
                                    ? '누락 구성품 대기열 추가 중…'
                                    : `누락 구성품 ${selectedVideoInstallInfo.missingComponents.length}개 받기`}
                                </span>
                              </button>
                            )}

                          {videoExecMode === 'local' &&
                            selectedVideoModelOption.id === 'neodragon' &&
                            selectedVideoInstallInfo?.state === 'installed' &&
                            videoInputMode === 't2v' &&
                            !selectedVideoInstallInfo.t2vReady && (
                              <button
                                type="button"
                                data-testid="video-download-neodragon-t2v-btn"
                                disabled={installingVideoBundleKey === 'neodragon'}
                                onClick={() =>
                                  void handleInstallVideoModelBundle('neodragon', 't2v_first_frame')
                                }
                                className="h-9 w-full px-3 rounded-xl border border-[#29B6F6]/45 bg-[#29B6F6]/12 hover:bg-[#29B6F6]/20 text-[#0284C7] dark:border-[#F472B6]/45 dark:bg-[#F472B6]/14 dark:hover:bg-[#F472B6]/24 dark:text-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1.5 min-w-0 transition-colors disabled:opacity-65"
                              >
                                <Download className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  T2V 첫 프레임 구성품 4개 받기
                                </span>
                              </button>
                            )}

                          {videoExecMode !== 'external_api' &&
                            selectedVideoInstallInfo?.state === 'not_installed' && (
                              <div
                                className={`grid gap-1.5 min-w-0 ${
                                  videoExecMode === 'local' &&
                                  selectedVideoInstallInfo.directBundleDownloadable
                                    ? 'grid-cols-2'
                                    : 'grid-cols-1'
                                }`}
                              >
                                {videoExecMode === 'local' &&
                                  selectedVideoInstallInfo.directBundleDownloadable && (
                                    <button
                                      type="button"
                                      data-testid="selected-video-model-bundle-btn"
                                      disabled={
                                        installingVideoBundleKey === selectedVideoModelOption.id
                                      }
                                      onClick={() =>
                                        void handleInstallVideoModelBundle(
                                          selectedVideoModelOption.id
                                        )
                                      }
                                      className="h-9 w-full px-2.5 rounded-xl bg-[#29B6F6] hover:bg-[#0EA5E9] text-white dark:bg-[#F472B6] dark:hover:bg-[#EC4899] dark:text-[#1F0714] text-xs font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors disabled:opacity-65"
                                    >
                                      <Download className="w-3.5 h-3.5 shrink-0" />
                                      <span className="truncate">필수 묶음 받기</span>
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  data-testid="selected-video-model-find-btn"
                                  onClick={() =>
                                    void window.rona?.models.openModelHub({
                                      tab: 'huggingface',
                                      mode: 'video',
                                      hfFilter: 'video',
                                      query: resolveVideoModelHubQuery(
                                        selectedVideoModelOption,
                                        videoRecommendedModels
                                      ),
                                    })
                                  }
                                  className="h-9 w-full px-2.5 rounded-xl border border-[#29B6F6]/45 bg-[#29B6F6]/12 hover:bg-[#29B6F6]/20 text-[#0284C7] dark:border-[#F472B6]/45 dark:bg-[#F472B6]/14 dark:hover:bg-[#F472B6]/24 dark:text-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors"
                                >
                                  <Search className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">모델허브에서 찾기</span>
                                </button>
                              </div>
                            )}
                        </div>
                      )}

                      {activeVideoSpecWarning && (
                        <div
                          data-testid="video-spec-warning-banner"
                          className="rounded-xl px-3 py-2.5 border bg-amber-500/10 border-amber-500/35 text-amber-900 dark:text-amber-200 space-y-1.5 min-w-0"
                        >
                          <div className="flex items-start justify-between gap-2 min-w-0">
                            <div className="flex items-start gap-1.5 min-w-0 flex-1">
                              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <p className="text-xs font-bold break-words">
                                  {activeVideoSpecWarning.title}
                                </p>
                                <p className="text-[12px] leading-relaxed opacity-90 break-words">
                                  {activeVideoSpecWarning.detail}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              data-testid="video-spec-warning-dismiss"
                              onClick={() => void handleToggleVideoSpecWarning(false)}
                              className="h-7 px-2 rounded-lg border border-amber-500/35 bg-white/70 dark:bg-black/25 text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap hover:bg-white dark:hover:bg-black/40 transition-colors"
                            >
                              <BellOff className="w-3 h-3 shrink-0" />
                              <span>알림 끄기</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {shouldShowVideoRecommendations && LazyVideoModelRecommendations && (
                        <div ref={videoDownloadListRef}>
                          <React.Suspense fallback={null}>
                            <LazyVideoModelRecommendations
                              models={
                                inlineDownloadModelKey && inlineTargetDownloadModels.length > 0
                                  ? inlineTargetDownloadModels
                                  : videoRecommendedModels
                              }
                              headingOverride={
                                inlineDownloadModelKey && selectedVideoModelOption
                                  ? `${selectedVideoModelOption.label} 다운로드`
                                  : undefined
                              }
                              execMode={videoExecMode}
                              capability={activeVideoCapability}
                              specWarningEnabled={videoSpecWarningEnabled}
                              installingModelKey={installingVideoBundleKey}
                              onFindInModelHub={handleFindVideoModelInHub}
                              onInstallBundle={(item) =>
                                void handleInstallVideoModelBundle(item.modelKey)
                              }
                            />
                          </React.Suspense>
                        </div>
                      )}

                      {videoExecMode === 'external_api' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                          <div className="space-y-1">
                            <label className="text-[12px] text-slate-500 dark:text-slate-400 block">
                              외부 API 주소
                            </label>
                            <input
                              type="url"
                              value={videoExternalUrl}
                              onChange={(e) => setVideoExternalUrl(e.target.value)}
                              placeholder="연결할 영상 API 주소"
                              className={`w-full h-9 px-2.5 font-mono text-xs ${inputSurfaceCls}`}
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[12px] text-slate-500 dark:text-slate-400 block">
                              모델 이름
                            </label>
                            <input
                              type="text"
                              value={videoExternalModel}
                              onChange={(e) => setVideoExternalModel(e.target.value)}
                              placeholder="사용할 모델명"
                              className={`w-full h-9 px-2.5 text-xs ${inputSurfaceCls}`}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* T2V / I2V Input Mode Toggle */}
                    <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
                      <span className="text-xs font-bold block">생성 방식</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: 't2v', label: '텍스트 → 영상' },
                            { id: 'i2v', label: '이미지 → 영상' },
                          ] as const
                        ).map((opt) => {
                          const active = videoInputMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setVideoInputMode(opt.id);
                                setVideoInputModeManual(true);
                              }}
                              className={`h-9 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center transition-colors ${
                                active
                                  ? 'border-[#29B6F6] bg-[#29B6F6]/15 text-[#0EA5E9] dark:border-[#F472B6] dark:bg-[#F472B6]/18 dark:text-[#F472B6]'
                                  : 'border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {videoInputMode === 'i2v' && (() => {
                        const isNeo = (selectedVideoModelOption?.id || videoModelPreset) === 'neodragon';
                        const reverseCropAuto = isNeo && videoFraming.fitMode !== 'crop_frame';
                        const effectiveOutDims =
                          reverseCropAuto && videoFraming.sourceWidth > 0 && videoFraming.sourceHeight > 0
                            ? computeNeodragonReverseCroppedSize(
                                videoFraming.sourceWidth,
                                videoFraming.sourceHeight
                              )
                            : { width: videoWidth, height: videoHeight };
                        return LazyVideoFramingControl ? (
                          <React.Suspense fallback={null}>
                            <LazyVideoFramingControl
                              imageDataUrl={videoInitImage}
                              outputWidth={effectiveOutDims.width}
                              outputHeight={effectiveOutDims.height}
                              internalWidth={isNeo ? 512 : undefined}
                              internalHeight={isNeo ? 320 : undefined}
                              reverseCropAuto={reverseCropAuto}
                              framing={videoFraming}
                              onPickFromGallery={() => void handlePickVideoReferenceImage()}
                              onSelectImageDataUrl={applyVideoReferenceImage}
                              onClearImage={() => {
                                setVideoInitImage('');
                                setVideoResult(null);
                                setVideoFraming(INITIAL_VIDEO_FRAMING);
                              }}
                              onChangeFraming={setVideoFraming}
                              onApplyMatchedDimensions={(dims) => {
                                if (!selectedVideoVerifiedPreset.fixedResolution) {
                                  setVideoWidth(dims.width);
                                  setVideoHeight(dims.height);
                                }
                              }}
                              onError={(msg) =>
                                setVideoStatusNotice({
                                  tone: 'warning',
                                  text: msg,
                                })
                              }
                            />
                          </React.Suspense>
                        ) : null;
                      })()}
                    </div>
                  </section>

                  {/* Video Output Resolution, Duration, FPS, Steps, CFG, Seed */}
                  <section className={`${cardSurfaceCls} p-4 space-y-3.5 shadow-sm`}>
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <span
                          data-testid="video-preset-status-label"
                          className="text-[12px] font-semibold text-[#0EA5E9] dark:text-[#F472B6] block truncate"
                        >
                          {hasVideoManualOverrides
                            ? '사용자 설정 적용 중'
                            : `검증 기본값 적용됨 · ${selectedVideoModelOption?.label || ''}`}
                        </span>
                        {selectedVideoVerifiedPreset.fixedResolution && (
                          <span className="text-[12px] text-slate-500 dark:text-slate-400 block break-words">
                            내부 512×320 고정 · I2V는 원본 비율로 자동 역크롭되어 검은 여백 없이 출력됩니다.
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        data-testid="video-restore-defaults-btn"
                        onClick={handleRestoreVideoDefaults}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap transition-colors"
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" />
                        <span>기본값 복원</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {VIDEO_ASPECT_PRESETS.map((r) => {
                        const active = videoWidth === r.width && videoHeight === r.height;
                        const lockedRes = Boolean(selectedVideoVerifiedPreset.fixedResolution);
                        return (
                          <button
                            key={r.id}
                            type="button"
                            disabled={lockedRes}
                            onClick={() => {
                              setVideoWidth(r.width);
                              setVideoHeight(r.height);
                              recordVideoManualOverride({ width: r.width, height: r.height });
                              if (videoFraming.fitMode === 'match_source') {
                                setVideoFraming((prev) => ({ ...prev, fitMode: 'contain_pad' }));
                              }
                            }}
                            className={`h-8 w-full rounded-xl text-[12px] font-semibold border flex items-center justify-center transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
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
                          min={256}
                          max={1280}
                          roundMultiple={(selectedVideoModelOption?.id || videoModelPreset) === 'minimax_h3' ? 32 : 16}
                          fallbackOnEmpty={selectedVideoVerifiedPreset.width}
                          commitOnBlurOnly
                          commitRef={videoWidthCommitRef}
                          disabled={Boolean(selectedVideoVerifiedPreset.fixedResolution)}
                          ariaLabel="영상 가로"
                          value={videoWidth}
                          onChange={(val) => {
                            setVideoWidth(val);
                            recordVideoManualOverride({ width: val });
                          }}
                          className={`w-full h-9 px-2.5 disabled:opacity-55 ${inputSurfaceCls}`}
                        />
                      </div>
                      <div>
                        <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">세로</label>
                        <NumericInput
                          min={256}
                          max={1280}
                          roundMultiple={(selectedVideoModelOption?.id || videoModelPreset) === 'minimax_h3' ? 32 : 16}
                          fallbackOnEmpty={selectedVideoVerifiedPreset.height}
                          commitOnBlurOnly
                          commitRef={videoHeightCommitRef}
                          disabled={Boolean(selectedVideoVerifiedPreset.fixedResolution)}
                          ariaLabel="영상 세로"
                          value={videoHeight}
                          onChange={(val) => {
                            setVideoHeight(val);
                            recordVideoManualOverride({ height: val });
                          }}
                          className={`w-full h-9 px-2.5 disabled:opacity-55 ${inputSurfaceCls}`}
                        />
                      </div>
                      <div>
                        <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">길이 · 초</label>
                        <NumericInput
                          min={1}
                          max={300}
                          fallbackOnEmpty={selectedVideoVerifiedPreset.durationSec}
                          commitOnBlurOnly
                          commitRef={videoDurationCommitRef}
                          ariaLabel="영상 길이"
                          value={videoDurationSec}
                          onChange={(val) => {
                            setVideoDurationSec(val);
                            recordVideoManualOverride({ durationSec: val });
                          }}
                          className={`w-full h-9 px-2.5 ${inputSurfaceCls}`}
                        />
                      </div>
                      <div>
                        <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">
                          FPS{selectedVideoVerifiedPreset.fixedFps ? ' · 고정' : ''}
                        </label>
                        <NumericInput
                          min={1}
                          max={(selectedVideoModelOption?.id || videoModelPreset) === 'neodragon' ? 240 : 60}
                          fallbackOnEmpty={selectedVideoVerifiedPreset.fps}
                          commitOnBlurOnly
                          commitRef={videoFpsCommitRef}
                          disabled={Boolean(selectedVideoVerifiedPreset.fixedFps)}
                          ariaLabel="FPS"
                          value={selectedVideoVerifiedPreset.fixedFps ? selectedVideoVerifiedPreset.fps : videoFps}
                          onChange={(val) => {
                            setVideoFps(val);
                            recordVideoManualOverride({ fps: val });
                          }}
                          className={`w-full h-9 px-2.5 disabled:opacity-55 ${inputSurfaceCls}`}
                        />
                      </div>
                    </div>

                    {(() => {
                      const activeModelId = selectedVideoModelOption?.id || videoModelPreset || 'neodragon';
                      const sched = computeExpectedVideoSchedule(
                        activeModelId,
                        videoDurationSec,
                        selectedVideoVerifiedPreset.fixedFps ? selectedVideoVerifiedPreset.fps : videoFps
                      );
                      const showLongNotice =
                        videoSpecWarningEnabled &&
                        activeModelId === 'neodragon' &&
                        (sched.frames > 60 || (sched.chunks ?? 1) > 7);
                      return (
                        <div className="space-y-1 min-w-0">
                          <p
                            data-testid="video-expected-schedule"
                            className="text-[12px] font-mono text-slate-500 dark:text-slate-400 break-words tabular-nums"
                          >
                            실제 생성 예정: {sched.frames}프레임
                            {typeof sched.chunks === 'number' ? ` · ${sched.chunks}청크` : ''} · 재생{' '}
                            {sched.playbackSec.toFixed(1)}초 · {sched.effectiveFps}fps
                          </p>
                          {showLongNotice && (
                            <p
                              data-testid="video-long-duration-notice"
                              className="text-[12px] text-amber-600 dark:text-amber-400 break-words leading-snug"
                            >
                              긴 영상·고프레임 설정입니다. 청크별 스트리밍 저장으로 메모리는 일정하게 유지되지만 생성 시간이 길어질 수 있습니다. (하단 사양 경고 끄기로 숨김 가능)
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-3 gap-2.5 text-xs">
                      <div>
                        <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">
                          {selectedVideoVerifiedPreset.fixedSteps ? '단계 · 고정' : '스텝'}
                        </label>
                        <NumericInput
                          min={1}
                          max={100}
                          fallbackOnEmpty={selectedVideoVerifiedPreset.steps}
                          placeholder={String(selectedVideoVerifiedPreset.steps)}
                          allowEmptyDisplay={(selectedVideoModelOption?.id || videoModelPreset) === 'neodragon'}
                          commitOnBlurOnly
                          commitRef={videoStepsCommitRef}
                          disabled={Boolean(selectedVideoVerifiedPreset.fixedSteps)}
                          ariaLabel="영상 스텝"
                          value={selectedVideoVerifiedPreset.fixedSteps ? selectedVideoVerifiedPreset.steps : videoSteps}
                          onChange={(val) => {
                            setVideoSteps(val);
                            recordVideoManualOverride({ steps: val });
                          }}
                          className={`w-full h-9 px-2.5 placeholder:text-slate-400 dark:placeholder:text-slate-500 disabled:opacity-55 ${inputSurfaceCls}`}
                        />
                        {selectedVideoVerifiedPreset.fixedSteps && (
                          <span className="text-[12px] text-slate-400 dark:text-slate-500 block mt-0.5 leading-tight">
                            고정 3단계 · 단계당 1회 추론
                          </span>
                        )}
                      </div>
                      <div>
                        <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">
                          CFG{selectedVideoVerifiedPreset.fixedCfg ? ' · 고정' : ''}
                        </label>
                        <NumericInput
                          min={1}
                          max={20}
                          allowFloat
                          fallbackOnEmpty={selectedVideoVerifiedPreset.cfgScale}
                          placeholder={String(selectedVideoVerifiedPreset.cfgScale)}
                          allowEmptyDisplay={(selectedVideoModelOption?.id || videoModelPreset) === 'neodragon'}
                          commitOnBlurOnly
                          commitRef={videoCfgCommitRef}
                          disabled={Boolean(selectedVideoVerifiedPreset.fixedCfg)}
                          ariaLabel="영상 CFG"
                          value={selectedVideoVerifiedPreset.fixedCfg ? selectedVideoVerifiedPreset.cfgScale : videoCfgScale}
                          onChange={(val) => {
                            setVideoCfgScale(val);
                            recordVideoManualOverride({ cfgScale: val });
                          }}
                          className={`w-full h-9 px-2.5 placeholder:text-slate-400 dark:placeholder:text-slate-500 disabled:opacity-55 ${inputSurfaceCls}`}
                        />
                        {selectedVideoVerifiedPreset.fixedCfg && (
                          <span className="text-[12px] text-slate-400 dark:text-slate-500 block mt-0.5 leading-tight">
                            CFG 1.0 고정
                          </span>
                        )}
                      </div>
                      <div>
                        <label className="text-[12px] text-slate-500 dark:text-slate-400 block mb-1">시드</label>
                        <div className="flex items-center gap-1">
                          <NumericInput
                            allowMinusOne
                            min={-1}
                            fallbackOnEmpty={-1}
                            commitOnBlurOnly
                            commitRef={videoSeedCommitRef}
                            placeholder="-1 랜덤"
                            ariaLabel="영상 시드"
                            value={videoSeed}
                            onChange={setVideoSeed}
                            className={`flex-1 min-w-0 h-9 px-2 font-mono ${inputSurfaceCls}`}
                          />
                          <button
                            type="button"
                            onClick={() => setVideoSeed(-1)}
                            className="h-9 w-9 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] flex items-center justify-center shrink-0 transition-colors"
                            title="랜덤 시드"
                          >
                            <Dices className="w-4 h-4 text-[#29B6F6] dark:text-[#F472B6]" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3 min-w-0">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold truncate">사양 경고 끄기</p>
                        <p className="text-[12px] text-slate-500 dark:text-slate-400 break-words">
                          {videoSpecWarningEnabled
                            ? '고사양·대용량 경고와 추천 모델 용량 주의를 표시합니다.'
                            : '사양·용량 경고 알림을 숨깁니다. 모델 상태 배지는 유지됩니다.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        data-testid="video-spec-warning-switch"
                        aria-checked={!videoSpecWarningEnabled}
                        aria-label="사양 경고 끄기"
                        onClick={() => void handleToggleVideoSpecWarning(!videoSpecWarningEnabled)}
                        className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                          !videoSpecWarningEnabled
                            ? 'bg-[#29B6F6] dark:bg-[#F472B6]'
                            : 'bg-slate-300 dark:bg-white/20'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                            !videoSpecWarningEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </section>
                </>
              ) : (
                <>
                  <LanaPromptComposer
                    externalPrompt={prompt}
                    externalNegativePrompt={negativePrompt}
                    externalPrefixId={promptPrefixId}
                    externalPrefixText={promptPrefixText}
                    cfgScale={cfgScale}
                    syncVersion={promptSyncVersion}
                    prefixPresets={prefixPresets}
                    cardSurfaceCls={cardSurfaceCls}
                    inputSurfaceCls={inputSurfaceCls}
                    onDraftChange={handlePromptDraftChange}
                    onCommitPromptField={handleCommitPromptField}
                    onPersistPrefixPresets={persistPrefixPresets}
                    onNoticeError={handlePromptNoticeError}
                  />

                  {/* Resolution, Sampler, Steps, CFG, Seed */}
                  <LanaSamplingCard
                    cardSurfaceCls={cardSurfaceCls}
                    inputSurfaceCls={inputSurfaceCls}
                    minDim={LANA_MIN_DIM}
                    maxDim={LANA_MAX_DIM}
                    aspectRatio={aspectRatio}
                    width={width}
                    height={height}
                    steps={steps}
                    cfgScale={cfgScale}
                    sampler={sampler}
                    scheduler={scheduler}
                    seed={seed}
                    samplerOptions={samplerOptions}
                    schedulerOptions={schedulerOptions}
                    autoUpscale={autoUpscale}
                    autoUpscaleScale={autoUpscaleScale}
                    activeUpscalerSummary={activeUpscalerSummary}
                    hiresFixEnabled={hiresFixEnabled}
                    hiresFixScale={hiresFixScale}
                    hiresFixDenoise={hiresFixDenoise}
                    hiresFixSteps={hiresFixSteps}
                    hiresUpscaleMode={hasValidEsrganUpscaler ? hiresUpscaleMode : 'latent'}
                    hiresUpscaleMethodSummary={
                      hasValidEsrganUpscaler ? hiresUpscaleMethodSummary : '잠재 공간 보간'
                    }
                    hasValidEsrganUpscaler={hasValidEsrganUpscaler}
                    showMobileHires2xHint={
                      !isDesktopHost &&
                      !isServerMode &&
                      width * height >= 800000 &&
                      hiresFixEnabled &&
                      hiresFixScale === 2
                    }
                    showSageAttention={isDesktopCudaActive || (!isDesktopHost && isServerMode)}
                    sageAttentionEnabled={sageAttentionEnabled}
                    sageAttentionMode={sageAttentionMode}
                    sageAttentionBusy={sageAttentionBusy}
                    sageAttentionDisabled={!isServerConnected || loadingServerModels}
                    onChangeSageAttentionMode={(nextMode) => void handleSelectSageAttentionMode(nextMode)}
                    initImage={initImage}
                    denoise={denoise}
                    widthCommitRef={widthCommitRef}
                    heightCommitRef={heightCommitRef}
                    stepsCommitRef={stepsCommitRef}
                    cfgCommitRef={cfgCommitRef}
                    seedCommitRef={seedCommitRef}
                    hiresStepsCommitRef={hiresStepsCommitRef}
                    onRestoreDefaults={handleRestoreImageDefaults}
                    onSelectAspectRatio={handleSelectAspectRatio}
                    onCommitWidth={handleCommitWidth}
                    onCommitHeight={handleCommitHeight}
                    onChangeSteps={handleChangeSteps}
                    onChangeCfgScale={handleChangeCfgScale}
                    onChangeSampler={handleChangeSampler}
                    onChangeScheduler={handleChangeScheduler}
                    onChangeSeed={handleChangeSeed}
                    onChangeAutoUpscale={handleChangeAutoUpscale}
                    onChangeAutoUpscaleScale={handleChangeAutoUpscaleScale}
                    onChangeHiresFixEnabled={handleChangeHiresFixEnabled}
                    onChangeHiresFixScale={handleChangeHiresFixScale}
                    onChangeHiresFixDenoise={handleChangeHiresFixDenoise}
                    onChangeHiresFixSteps={handleChangeHiresFixSteps}
                    onChangeHiresUpscaleMode={handleChangeHiresUpscaleMode}
                    onPickInitImage={handlePickInitImage}
                    onChangeDenoise={setDenoise}
                    onClearInitImage={handleClearInitImage}
                  />
                </>
              )}
            </div>
          </div>
          </div>
        )}

        {/* ==================== TAB 2: PRESETS & LORA ==================== */}
        {tab === 'presets_lora' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Quality / Style Prompt Presets (Lazy + React.memo) */}
            <Suspense fallback={<section className={`${cardSurfaceCls} p-4 h-40 shadow-sm`} />}>
              <LazyLanaPromptPresetsCard
                presets={presets}
                activePresetId={promptPrefixId}
                activePrefixText={promptPrefixText}
                activeSuffixText={promptSuffixText}
                cardSurfaceCls={cardSurfaceCls}
                inputSurfaceCls={inputSurfaceCls}
                onSavePreset={handleSavePromptPreset}
                onApplyPreset={handleApplyPromptPreset}
                onDeletePreset={handleDeletePromptPreset}
              />
            </Suspense>

            {/* LoRA Stack Manager (Model Hub + Add Picker, Unlimited Weights, Long-Press Reorder) */}
            <section className={`${cardSurfaceCls} p-4 space-y-3.5 shadow-sm`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold">LoRA 스택 · 가중치 · 트리거</h2>
                  <p className="text-[12px] text-slate-500 dark:text-slate-400">
                    ON/OFF · 무제한 강도(±0.5) · 길게 눌러 순서 변경
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void window.rona?.models.openModelHub({ tab: 'manage', mode: 'lora' })
                    }
                    className="h-8 px-2.5 rounded-xl border border-[#29B6F6]/45 dark:border-[#F472B6]/45 bg-[#FFFFFF] dark:bg-[#0F1117] text-[#0EA5E9] dark:text-[#F472B6] text-[12px] font-semibold flex items-center gap-1 transition-colors"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>모델 허브</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLoraPickerOpen((v) => !v)}
                    className="h-8 px-2.5 rounded-xl bg-[#29B6F6] hover:bg-[#38BDF8] text-white dark:bg-[#F472B6] dark:hover:bg-[#E879F9] dark:text-[#1F0714] text-[12px] font-semibold flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>추가</span>
                  </button>
                </div>
              </div>

              {/* Collapsible Vault & Manual LoRA Picker */}
              {loraPickerOpen && (
                <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#0F1117] border border-[#29B6F6]/40 dark:border-[#F472B6]/40 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-bold">
                      {isServerMode ? '연결된 서버 LoRA에서 선택하여 추가' : '로컬 보관함 LoRA에서 선택하여 추가'}
                    </span>
                    {!isServerMode && (
                      <button
                        type="button"
                        onClick={() =>
                          void window.rona?.models.openModelHub({ tab: 'manage', mode: 'lora' })
                        }
                        className="text-[12px] font-semibold text-[#0EA5E9] dark:text-[#F472B6] hover:underline"
                      >
                        새 LoRA 파일 등록/다운로드 →
                      </button>
                    )}
                  </div>

                  {isServerMode && !isServerConnected ? (
                    renderServerDisconnectedBanner('lora-server-disconnected')
                  ) : vaultLoras.length > 0 ? (
                    <div className="space-y-1.5">
                    <input
                      type="text"
                      value={loraPickerSearch}
                      onChange={(e) => setLoraPickerSearch(e.target.value)}
                      placeholder="LoRA 표시명 · 원본 파일명 · 베이스 모델 검색..."
                      className={`w-full h-8 px-2.5 text-[12px] ${inputSurfaceCls}`}
                    />
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                      {filteredVaultLoras.map((lf) => {
                        const fallbackName = stripModelFileExtension(lf.name);
                        const fMeta = resolveLoraMetadata(
                          { name: fallbackName, path: lf.path, fileName: lf.name },
                          studio?.loraMetadata,
                          loraExtMetaMap
                        );
                        const displayName = resolveLoraDisplayName(
                          { name: fallbackName, path: lf.path, fileName: lf.name },
                          fMeta,
                          activeLoras,
                          lf.displayName
                        );
                        const fVariant =
                          normalizeModelVariantTag(fMeta?.modelVariant || lf.modelVariant) ||
                          inferModelVariantTag({
                            baseModel: fMeta?.baseModel,
                            name: fallbackName,
                            filePath: lf.path,
                            fileName: lf.name,
                          });
                        const recStrength = fMeta?.preferredWeight;
                        const alreadyAdded = activeLoras.some((l) => {
                          const lp = (l.path || '').trim().toLowerCase();
                          if (lp && lp === lf.path.trim().toLowerCase()) return true;
                          if (serverBackendActive && lp.startsWith('loras:')) return false;
                          return (
                            normalizeModelMatchKey(l.name) === normalizeModelMatchKey(displayName) ||
                            normalizeModelMatchKey(l.name) === normalizeModelMatchKey(fallbackName)
                          );
                        });
                        return (
                          <button
                            key={lf.path}
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() =>
                              handleAddLoraToStack(displayName, undefined, lf.path, {
                                useRecommendedIfDefault: true,
                              })
                            }
                            className={`w-full text-left rounded-xl px-2.5 py-2 border flex items-center justify-between gap-2 transition-colors ${
                              alreadyAdded
                                ? 'bg-[#29B6F6]/10 border-[#29B6F6]/35 dark:bg-[#F472B6]/10 dark:border-[#F472B6]/35 opacity-75 cursor-default'
                                : 'bg-[#F4F9FD] dark:bg-[#181B24] border-slate-200 dark:border-white/10 hover:border-[#29B6F6] dark:hover:border-[#F472B6]'
                            }`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-xs font-mono font-semibold truncate">{displayName}</p>
                              {normalizeModelMatchKey(displayName) !== normalizeModelMatchKey(lf.name) && (
                                <p className="text-[12px] font-mono text-slate-400 truncate">{lf.name}</p>
                              )}
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[12px] font-semibold ${
                                    fMeta?.baseModel
                                      ? 'bg-[#29B6F6]/15 text-[#0EA5E9] dark:bg-[#F472B6]/18 dark:text-[#F472B6]'
                                      : 'bg-slate-500/12 text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {fMeta?.baseModel || '베이스 모델 미지정'}
                                </span>
                                {fVariant && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[12px] font-mono font-bold uppercase ${
                                      fVariant === 'sft'
                                        ? 'bg-amber-500/18 text-amber-700 dark:text-amber-300'
                                        : 'bg-sky-500/18 text-sky-700 dark:text-sky-300'
                                    }`}
                                  >
                                    {fVariant}
                                  </span>
                                )}
                                <span className="text-[12px] text-slate-500 dark:text-slate-400">
                                  {(lf.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                                </span>
                                {typeof recStrength === 'number' && (
                                  <span className="text-[12px] font-mono text-[#0EA5E9] dark:text-[#E879F9]">
                                    추천 {recStrength}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span
                              className={`px-2 py-1 rounded-lg text-[12px] font-semibold shrink-0 ${
                                alreadyAdded
                                  ? 'text-[#0EA5E9] dark:text-[#F472B6]'
                                  : 'bg-[#29B6F6] text-white dark:bg-[#F472B6] dark:text-[#1F0714]'
                              }`}
                            >
                              {alreadyAdded ? '추가됨' : '추가'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    </div>
                  ) : (
                    <p className="text-[12px] text-slate-500 dark:text-slate-400 py-1">
                      {isServerMode
                        ? '연결된 서버에 등록된 LoRA가 없습니다. 서버 폴더 재스캔을 실행하거나 LoRA 파일을 추가해 주세요.'
                        : '로컬 보관함에 등록된 LoRA가 없습니다. [모델 허브]에서 LoRA를 다운로드하거나 등록해 주세요.'}
                    </p>
                  )}

                  {/* Optional manual / remote server LoRA input */}
                  <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newLoraInput}
                      onChange={(e) => setNewLoraInput(e.target.value)}
                      placeholder="서버 LoRA 이름 또는 파일 경로 직접 입력"
                      className={`flex-1 min-w-0 h-8 px-2.5 text-xs font-mono ${inputSurfaceCls}`}
                    />
                    <input
                      type="text"
                      inputMode="text"
                      value={newLoraWeightInput}
                      onChange={(e) => {
                        const clean = normalizeNumericDraftInput(e.target.value, true);
                        if (
                          clean === '' ||
                          clean === '-' ||
                          clean === '.' ||
                          clean === '-.' ||
                          /^-?\d*\.?\d*$/.test(clean)
                        ) {
                          setNewLoraWeightInput(clean);
                        }
                      }}
                      placeholder="1.0"
                      aria-label="새 LoRA 강도"
                      className={`w-16 h-8 px-2 text-xs font-mono text-right shrink-0 ${inputSurfaceCls}`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmedW = newLoraWeightInput.trim();
                        const parsedW = Number(trimmedW);
                        const useRec = trimmedW === '' || trimmedW === '1' || trimmedW === '1.0';
                        handleAddLoraToStack(
                          newLoraInput,
                          Number.isFinite(parsedW) ? parsedW : 1,
                          newLoraInput,
                          { useRecommendedIfDefault: useRec }
                        );
                        setNewLoraInput('');
                        setNewLoraWeightInput('1.0');
                      }}
                      className="h-8 px-2.5 rounded-xl bg-[#29B6F6] hover:bg-[#38BDF8] text-white dark:bg-[#F472B6] dark:hover:bg-[#E879F9] dark:text-[#1F0714] text-xs font-semibold shrink-0 transition-colors"
                    >
                      추가
                    </button>
                  </div>
                </div>
              )}

              {/* Active LoRA Stack Cards */}
              {activeLoras.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center">
                  활성 스택에 추가된 LoRA가 없습니다. [추가]로 보관함 LoRA를 선택하거나 [모델 허브]에서 등록해 주세요.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {activeLoras.map((l, idx) => {
                    const loraKey = l.id || `${l.name}-${idx}`;
                    const enabled = l.enabled !== false;
                    const isDragging = loraDragReorder.draggingIndex === idx;
                    const dropPos = loraDragReorder.getDropIndicatorPosition(idx);
                    const meta = resolveLoraMetadata(
                      { id: l.id, name: l.name, path: l.path },
                      studio?.loraMetadata,
                      loraExtMetaMap
                    );
                    const vaultLf = vaultLoras.find(
                      (v) => l.path && v.path.trim().toLowerCase() === l.path.trim().toLowerCase()
                    );
                    const displayName = resolveLoraDisplayName(
                      { id: l.id, name: l.name, path: l.path },
                      meta,
                      activeLoras,
                      vaultLf?.displayName
                    );
                    const loraVariant =
                      normalizeModelVariantTag(meta?.modelVariant || vaultLf?.modelVariant) ||
                      inferModelVariantTag({
                        baseModel: meta?.baseModel,
                        name: l.name,
                        filePath: l.path,
                      });
                    const triggers = meta?.triggerWords || [];
                    const recStrength = meta?.preferredWeight;
                    const sourceUrl =
                      meta?.sourceUrl && /^https?:\/\//i.test(meta.sourceUrl) ? meta.sourceUrl : undefined;
                    const isEditingMeta = editingLoraMetaId === loraKey;
                    const effectiveWeight =
                      typeof loraWeightDrafts[loraKey] === 'number'
                        ? loraWeightDrafts[loraKey]
                        : l.weight;
                    const sliderBounds = computeDynamicLoraSliderBounds(effectiveWeight);

                    return (
                      <div key={loraKey} className="space-y-1">
                        {dropPos === 'top' && (
                          <div className="h-1 rounded-full bg-[#29B6F6] dark:bg-[#F472B6] shadow-sm" />
                        )}
                        <div
                          ref={(el) => loraDragReorder.registerItemRef(idx, el)}
                          {...loraDragReorder.getItemDragProps(idx)}
                          style={
                            isDragging
                              ? {
                                  transform: `translate3d(0, ${loraDragReorder.dragOffsetY}px, 0)`,
                                  transition: 'none',
                                }
                              : undefined
                          }
                          className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                            isDragging
                              ? 'relative z-30 scale-[1.02] shadow-xl ring-2 ring-[#29B6F6]/70 dark:ring-[#F472B6]/70 border-[#29B6F6] dark:border-[#F472B6] bg-[#FFFFFF] dark:bg-[#202431] select-none'
                              : enabled
                                ? 'bg-[#FFFFFF] dark:bg-[#0F1117] border-[#29B6F6]/45 dark:border-[#F472B6]/45'
                                : 'bg-[#FFFFFF]/65 dark:bg-[#0F1117]/65 border-slate-200/70 dark:border-white/10 opacity-75'
                          }`}
                        >
                          {/* Top Row: Grip + ON/OFF Switch + Display Name & Permanent BaseModel Badge + Stack Trash */}
                          <div className="flex items-center gap-2">
                            <GripVertical
                              className="w-3.5 h-3.5 text-slate-400 shrink-0 touch-none"
                              aria-hidden="true"
                            />
                            <button
                              type="button"
                              role="switch"
                              aria-checked={enabled}
                              aria-label={`${displayName} ON/OFF`}
                              onClick={() => {
                                const next = activeLoras.map((item, i) =>
                                  i === idx ? { ...item, enabled: !enabled } : item
                                );
                                updateActiveLoras(next);
                              }}
                              className={`w-10 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                                enabled
                                  ? 'bg-[#29B6F6] dark:bg-[#F472B6]'
                                  : 'bg-slate-300 dark:bg-white/20'
                              }`}
                            >
                              <div
                                className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                                  enabled ? 'translate-x-4' : 'translate-x-0'
                                }`}
                              />
                            </button>
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[12px] font-mono font-bold shrink-0 ${
                                enabled
                                  ? 'bg-[#29B6F6]/15 text-[#0EA5E9] dark:bg-[#F472B6]/18 dark:text-[#F472B6]'
                                  : 'bg-slate-500/15 text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {enabled ? 'ON' : 'OFF'}
                            </span>

                            <div className="flex-1 min-w-0 space-y-0.5">
                              <span
                                className={`block text-xs font-mono font-semibold truncate ${
                                  enabled
                                    ? 'text-[#1E293B] dark:text-[#F1F5F9]'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                                title={l.path || displayName}
                              >
                                {displayName}
                              </span>
                              {l.path &&
                                normalizeModelMatchKey(displayName) !==
                                  normalizeModelMatchKey(vaultLf?.name || l.path) && (
                                  <span className="block text-[12px] font-mono text-slate-400 truncate">
                                    {vaultLf?.name || l.path.split(/[\\/]/).pop()}
                                  </span>
                                )}
                              <div className="flex items-center gap-1 flex-wrap">
                                <span
                                  className={`inline-block px-1.5 py-0.5 rounded text-[12px] font-semibold ${
                                    meta?.baseModel
                                      ? 'bg-[#29B6F6]/15 text-[#0EA5E9] dark:bg-[#F472B6]/18 dark:text-[#F472B6]'
                                      : 'bg-slate-500/12 text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {meta?.baseModel || '베이스 모델 미지정'}
                                </span>
                                {loraVariant && (
                                  <span
                                    className={`inline-block px-1.5 py-0.5 rounded text-[12px] font-mono font-bold uppercase ${
                                      loraVariant === 'sft'
                                        ? 'bg-amber-500/18 text-amber-700 dark:text-amber-300'
                                        : 'bg-sky-500/18 text-sky-700 dark:text-sky-300'
                                    }`}
                                  >
                                    {loraVariant}
                                  </span>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                const next = activeLoras.filter((_, i) => i !== idx);
                                updateActiveLoras(next);
                              }}
                              className="text-slate-400 hover:text-[#FB7185] p-1 shrink-0 transition-colors"
                              aria-label={`${displayName} 스택에서 빼기`}
                              title="스택에서 빼기"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Weight Control Row: - (0.5) / Dynamic Slider (0-write drag) / + (0.5) / Unlimited NumericInput */}
                          <div className="flex items-center gap-2" data-no-drag="true">
                            <button
                              type="button"
                              onClick={() => {
                                const nextVal = stepLoraWeight(effectiveWeight, -0.5);
                                setLoraWeightDrafts((prev) => {
                                  if (!(loraKey in prev)) return prev;
                                  const copy = { ...prev };
                                  delete copy[loraKey];
                                  return copy;
                                });
                                const next = activeLoras.map((item, i) =>
                                  i === idx ? { ...item, weight: nextVal } : item
                                );
                                updateActiveLoras(next);
                              }}
                              aria-label={`${displayName} 강도 0.5 감소`}
                              className="w-7 h-7 rounded-lg border border-slate-200 dark:border-white/12 bg-[#F4F9FD] dark:bg-[#181B24] hover:border-[#29B6F6] dark:hover:border-[#F472B6] flex items-center justify-center text-xs font-bold shrink-0 transition-colors"
                            >
                              -
                            </button>
                            <input
                              type="range"
                              min={sliderBounds.min}
                              max={sliderBounds.max}
                              step={sliderBounds.step}
                              value={Math.min(
                                sliderBounds.max,
                                Math.max(sliderBounds.min, effectiveWeight)
                              )}
                              style={buildSliderProgressStyle(
                                effectiveWeight,
                                sliderBounds.min,
                                sliderBounds.max
                              )}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                setLoraWeightDrafts((prev) => ({ ...prev, [loraKey]: v }));
                              }}
                              onPointerUp={() => void flushLoraWeightDraft(loraKey)}
                              onTouchEnd={() => void flushLoraWeightDraft(loraKey)}
                              onKeyUp={() => void flushLoraWeightDraft(loraKey)}
                              onBlur={() => void flushLoraWeightDraft(loraKey)}
                              className="lana-range-slider flex-1 min-w-0"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const nextVal = stepLoraWeight(effectiveWeight, 0.5);
                                setLoraWeightDrafts((prev) => {
                                  if (!(loraKey in prev)) return prev;
                                  const copy = { ...prev };
                                  delete copy[loraKey];
                                  return copy;
                                });
                                const next = activeLoras.map((item, i) =>
                                  i === idx ? { ...item, weight: nextVal } : item
                                );
                                updateActiveLoras(next);
                              }}
                              aria-label={`${displayName} 강도 0.5 증가`}
                              className="w-7 h-7 rounded-lg border border-slate-200 dark:border-white/12 bg-[#F4F9FD] dark:bg-[#181B24] hover:border-[#29B6F6] dark:hover:border-[#F472B6] flex items-center justify-center text-xs font-bold shrink-0 transition-colors"
                            >
                              +
                            </button>
                            <NumericInput
                              value={effectiveWeight}
                              allowFloat
                              allowNegative
                              fallbackOnEmpty={1}
                              onChange={(v) => {
                                setLoraWeightDrafts((prev) => {
                                  if (!(loraKey in prev)) return prev;
                                  const copy = { ...prev };
                                  delete copy[loraKey];
                                  return copy;
                                });
                                const next = activeLoras.map((item, i) =>
                                  i === idx ? { ...item, weight: v } : item
                                );
                                updateActiveLoras(next);
                              }}
                              className={`w-20 h-8 px-2 text-xs font-mono text-right shrink-0 ${inputSurfaceCls}`}
                              ariaLabel={`${displayName} 강도`}
                            />
                          </div>

                          {/* Trigger Words, Recommended Strength & Source Link */}
                          <div
                            className="pt-1.5 border-t border-slate-200/70 dark:border-white/10 space-y-1.5"
                            data-no-drag="true"
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[12px] font-bold text-slate-500 dark:text-slate-400">
                                  트리거워드
                                </span>
                                {typeof recStrength === 'number' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = activeLoras.map((item, i) =>
                                        i === idx ? { ...item, weight: recStrength } : item
                                      );
                                      updateActiveLoras(next);
                                    }}
                                    className={`px-1.5 py-0.5 rounded-md text-[12px] font-mono font-semibold border transition-colors ${
                                      Math.abs(effectiveWeight - recStrength) < 0.001
                                        ? 'bg-[#29B6F6] border-[#29B6F6] text-white dark:bg-[#F472B6] dark:border-[#F472B6] dark:text-[#1F0714]'
                                        : 'border-[#29B6F6]/40 text-[#0EA5E9] dark:border-[#F472B6]/40 dark:text-[#F472B6]'
                                    }`}
                                    title="탭하여 추천 강도 적용"
                                  >
                                    추천 강도 {recStrength}
                                  </button>
                                )}
                                {sourceUrl && (
                                  <a
                                    href={sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#0EA5E9] dark:text-[#F472B6] hover:underline"
                                    title="원본 모델 페이지 열기"
                                  >
                                    <ExternalLink className="w-2.5 h-2.5" />
                                    출처
                                  </a>
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                                {triggers.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextPrompt = insertAllPromptTriggers(
                                        latestPromptValuesRef.current.prompt,
                                        triggers
                                      );
                                      latestPromptValuesRef.current = {
                                        ...latestPromptValuesRef.current,
                                        prompt: nextPrompt,
                                      };
                                      setPrompt(nextPrompt);
                                      setPromptSyncVersion((v) => v + 1);
                                      persistCurrentModelPromptState({ prompt: nextPrompt });
                                      schedulePromptSave(nextPrompt);
                                    }}
                                    className="h-6 px-2 rounded-lg border border-[#29B6F6]/40 dark:border-[#F472B6]/40 text-[12px] font-semibold text-[#0EA5E9] dark:text-[#F472B6] hover:bg-[#29B6F6]/10 dark:hover:bg-[#F472B6]/10 transition-colors"
                                  >
                                    전체 삽입
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditingMeta) {
                                      setEditingLoraMetaId(null);
                                      return;
                                    }
                                    setEditingLoraMetaId(loraKey);
                                    setEditLoraDisplayName(displayName);
                                    setEditLoraTriggersText(triggers.join(', '));
                                    setEditLoraRecStrength(
                                      typeof recStrength === 'number' ? String(recStrength) : ''
                                    );
                                    setEditLoraBaseModel(meta?.baseModel || '');
                                    setEditLoraVariant(normalizeModelVariantTag(meta?.modelVariant) || '');
                                    setEditLoraSourceUrl(meta?.sourceUrl || '');
                                    setEditLoraNotes(meta?.notes || '');
                                  }}
                                  className="h-6 px-2 rounded-lg border border-slate-200 dark:border-white/12 text-[12px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#29B6F6] dark:hover:border-[#F472B6] inline-flex items-center gap-1 transition-colors"
                                >
                                  <Edit3 className="w-2.5 h-2.5" />
                                  트리거/정보 편집
                                </button>
                              </div>
                            </div>

                            {triggers.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {triggers.map((tw) => {
                                  const active = isPromptTriggerIncluded(prompt, tw);
                                  return (
                                    <button
                                      key={tw}
                                      type="button"
                                      onClick={() => {
                                        const nextPrompt = togglePromptTrigger(
                                          latestPromptValuesRef.current.prompt,
                                          tw
                                        );
                                        latestPromptValuesRef.current = {
                                          ...latestPromptValuesRef.current,
                                          prompt: nextPrompt,
                                        };
                                        setPrompt(nextPrompt);
                                        setPromptSyncVersion((v) => v + 1);
                                        persistCurrentModelPromptState({ prompt: nextPrompt });
                                        schedulePromptSave(nextPrompt);
                                      }}
                                      className={`px-2 py-0.5 rounded-lg text-[12px] font-mono border transition-colors ${
                                        active
                                          ? 'bg-[#29B6F6] border-[#29B6F6] text-white dark:bg-[#F472B6] dark:border-[#F472B6] dark:text-[#1F0714] font-semibold'
                                          : 'bg-[#F4F9FD] dark:bg-[#181B24] border-slate-200 dark:border-white/12 text-[#1E293B] dark:text-[#F1F5F9] hover:border-[#29B6F6] dark:hover:border-[#F472B6]'
                                      }`}
                                      title={
                                        active
                                          ? '탭하여 긍정 프롬프트에서 제거'
                                          : '탭하여 긍정 프롬프트에 삽입'
                                      }
                                    >
                                      {active ? '✓ ' : '+ '}
                                      {tw}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              !isEditingMeta && (
                                <p className="text-[12px] text-slate-400 dark:text-slate-500">
                                  저장된 트리거워드가 없습니다. [트리거/정보 편집]으로 직접 등록할 수 있습니다.
                                </p>
                              )
                            )}

                            {meta?.notes && !isEditingMeta && (
                              <p className="text-[12px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                                {meta.notes}
                              </p>
                            )}

                            {isEditingMeta && (
                              <div className="rounded-xl bg-[#F4F9FD] dark:bg-[#181B24] border border-[#29B6F6]/40 dark:border-[#F472B6]/40 p-2.5 space-y-2">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                      표시 이름
                                    </label>
                                    <input
                                      type="text"
                                      value={editLoraDisplayName}
                                      onChange={(e) => setEditLoraDisplayName(e.target.value)}
                                      placeholder="사용자 지정 LoRA 이름"
                                      className={`w-full h-8 px-2 text-[12px] ${inputSurfaceCls}`}
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                      베이스 모델 태그
                                    </label>
                                    <input
                                      type="text"
                                      value={editLoraBaseModel}
                                      onChange={(e) => setEditLoraBaseModel(e.target.value)}
                                      placeholder="예: Illustrious, Pony, Flux.1 D"
                                      className={`w-full h-8 px-2 text-[12px] font-mono ${inputSurfaceCls}`}
                                    />
                                    <div className="grid grid-cols-3 gap-1 mt-1">
                                      {(
                                        [
                                          { id: '', label: '자동' },
                                          { id: 'base', label: 'base' },
                                          { id: 'sft', label: 'sft' },
                                        ] as const
                                      ).map((opt) => (
                                        <button
                                          key={opt.id || 'auto'}
                                          type="button"
                                          onClick={() => setEditLoraVariant(opt.id)}
                                          className={`h-6 rounded-md text-[12px] font-mono font-semibold border transition-colors ${
                                            editLoraVariant === opt.id
                                              ? opt.id === 'sft'
                                                ? 'bg-amber-500 border-amber-500 text-white'
                                                : opt.id === 'base'
                                                  ? 'bg-sky-500 border-sky-500 text-white'
                                                  : 'bg-slate-700 border-slate-700 text-white dark:bg-white/20 dark:border-white/30'
                                              : 'border-slate-200 dark:border-white/12 text-slate-600 dark:text-slate-300'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                    트리거워드
                                  </label>
                                  <input
                                    type="text"
                                    value={editLoraTriggersText}
                                    onChange={(e) => setEditLoraTriggersText(e.target.value)}
                                    placeholder="쉼표로 구분해 입력 · 예: trigger_word, outfit"
                                    className={`w-full h-8 px-2 text-[12px] font-mono ${inputSurfaceCls}`}
                                  />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                      추천 강도
                                    </label>
                                    <input
                                      type="text"
                                      inputMode="text"
                                      value={editLoraRecStrength}
                                      onChange={(e) => {
                                        const clean = normalizeNumericDraftInput(e.target.value, true);
                                        if (
                                          clean === '' ||
                                          clean === '-' ||
                                          clean === '.' ||
                                          clean === '-.' ||
                                          /^-?\d*\.?\d*$/.test(clean)
                                        ) {
                                          setEditLoraRecStrength(clean);
                                        }
                                      }}
                                      placeholder="예: 0.8"
                                      className={`w-full h-8 px-2 text-[12px] font-mono ${inputSurfaceCls}`}
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                      출처 링크
                                    </label>
                                    <input
                                      type="url"
                                      value={editLoraSourceUrl}
                                      onChange={(e) => setEditLoraSourceUrl(e.target.value)}
                                      placeholder="https://civitai.com/models/..."
                                      className={`w-full h-8 px-2 text-[12px] font-mono ${inputSurfaceCls}`}
                                    />
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                    메모
                                  </label>
                                  <input
                                    type="text"
                                    value={editLoraNotes}
                                    onChange={(e) => setEditLoraNotes(e.target.value)}
                                    placeholder="권장 스텝/사용 팁"
                                    className={`w-full h-8 px-2 text-[12px] ${inputSurfaceCls}`}
                                  />
                                </div>
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingLoraMetaId(null)}
                                    className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-white/12 text-[12px] font-semibold"
                                  >
                                    취소
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveLoraEditorMeta(l, idx, meta)}
                                    className="h-7 px-2.5 rounded-lg bg-[#29B6F6] hover:bg-[#38BDF8] text-white dark:bg-[#F472B6] dark:hover:bg-[#E879F9] dark:text-[#1F0714] text-[12px] font-semibold transition-colors"
                                  >
                                    저장
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                        {dropPos === 'bottom' && (
                          <div className="h-1 rounded-full bg-[#29B6F6] dark:bg-[#F472B6] shadow-sm" />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ==================== TAB 3: ENGINE & HARDWARE ==================== */}
        {tab === 'engine' && (
          <div className="space-y-4">
          <section className={`${cardSurfaceCls} p-5 space-y-4 shadow-sm`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <h2 className="text-sm font-bold">이미지 엔진 · 가속 설정</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {serverIntegrationEnabled
                    ? '기기 보관함과 PC 서버 모델을 관리하고 엔진 세부 설정을 조정합니다.'
                    : '기기 보관함 모델을 관리하고 엔진 세부 설정을 조정합니다.'}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void window.rona?.images.testBackend().then((res) =>
                      setNotice({
                        kind: res.ok ? 'info' : 'error',
                        text: res.message || (res.ok ? '엔진 연결 정상' : '연결 실패'),
                      })
                    )
                  }
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6]" />
                  <span>엔진 점검</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void window.rona?.models.stopSdEngine().then(() => {
                      setNotice({
                        kind: 'info',
                        text:
                          isServerMode
                            ? '서버 엔진을 해제했습니다.'
                            : '로컬 SD 엔진을 메모리에서 해제했습니다.',
                      });
                      return loadStudioAll(false);
                    })
                  }
                  className="h-9 px-3 rounded-xl bg-[#FB7185]/15 hover:bg-[#FB7185]/25 text-[#E11D48] dark:text-[#FB7185] text-xs font-semibold flex items-center justify-center transition-colors"
                >
                  SD 엔진 언로드
                </button>
              </div>
            </div>

            {/* 2-Segment Device Source Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              {(isDesktopHost || serverIntegrationEnabled) && (
                <div className="shrink-0">{renderBackendSourceToggle('engine')}</div>
              )}
              <span className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
                {isDesktopCudaActive
                  ? isServerConnected
                    ? `PC GPU 사용 중 · ${serverStatus?.gpu?.deviceName || 'NVIDIA GPU'}`
                    : '로컬 엔진 연결 확인 중'
                  : isDesktopMobileActive
                    ? isServerConnected
                      ? `모바일 노드 사용 중 · ${serverStatus?.gpu?.deviceName || '연결됨'}`
                      : '모바일 노드 미연결 · 홈 > 로컬 엔진 · 기기 연동'
                    : isServerMode
                      ? isServerConnected
                        ? `PC 서버 사용 중 · ${serverStatus?.gpu?.deviceName || '연결됨'}`
                        : 'PC 서버 미연결 · 홈 > 서버 · 기기 연동'
                      : `기기 보관함 사용 중 · 모델 ${(studio?.models || []).length}개`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {backends
                .filter(
                  (b) =>
                    !(isDesktopHost && b.id === 'sd') &&
                    !(!serverIntegrationEnabled && b.id === 'server')
                )
                .map((b) => {
                  const displayName =
                    b.id === 'server'
                      ? isDesktopCudaActive
                        ? 'PC GPU'
                        : isDesktopMobileActive
                          ? '모바일 기기'
                          : 'PC 서버'
                      : b.id === 'sd'
                        ? '이 기기'
                        : b.name;
                  const displayDesc =
                    b.id === 'server'
                      ? isDesktopCudaActive
                        ? '로컬 PC GPU'
                        : isDesktopMobileActive
                          ? '연결된 모바일 노드'
                          : '연결된 PC GPU'
                      : b.kind === 'local'
                        ? '온디바이스 네이티브'
                        : '외부 API';
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => void commitParamPatch({ imageBackend: b.id })}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        effectiveImageBackend === b.id
                          ? 'border-[#29B6F6] bg-[#29B6F6]/12 text-[#0EA5E9] dark:border-[#F472B6] dark:bg-[#F472B6]/15 dark:text-[#F472B6]'
                          : 'border-slate-200 dark:border-white/10 bg-[#FFFFFF] dark:bg-[#0F1117]'
                      }`}
                    >
                      <div className="text-xs font-bold">{displayName}</div>
                      <div className="text-[12px] text-slate-500 dark:text-slate-400">
                        {displayDesc}
                      </div>
                    </button>
                  );
                })}
            </div>

            {isServerMode && renderServerModelsSection()}

            {/* Full Backend-Matched Sampler & Scheduler Pill Selectors */}
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-white/10">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">샘플러</span>
                  <span className="text-[12px] font-mono text-slate-500 dark:text-slate-400">
                    {isServerMode
                      ? `PC 서버 · ${samplerOptions.length}개`
                      : effectiveImageBackend === 'sd'
                      ? `로컬 SD · ${samplerOptions.length}개`
                      : `${effectiveImageBackend} · ${samplerOptions.length}개`}
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                  {samplerOptions.map((sp) => {
                    const active = sampler === sp.value;
                    return (
                      <button
                        key={sp.value}
                        type="button"
                        title={sp.label}
                        onClick={() => {
                          setSampler(sp.value);
                          void commitParamPatch({ sampler: sp.value });
                        }}
                        className={`h-8 w-full px-1.5 rounded-xl text-[12px] font-mono font-semibold border flex items-center justify-center whitespace-nowrap min-w-0 transition-colors ${
                          active
                            ? 'bg-[#29B6F6] border-[#29B6F6] text-white dark:bg-[#F472B6] dark:border-[#F472B6] dark:text-[#1F0714]'
                            : 'border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] text-slate-600 dark:text-slate-300 hover:border-[#29B6F6] dark:hover:border-[#F472B6]'
                        }`}
                      >
                        <span className="truncate">{sp.shortLabel || sp.value}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">스케줄러</span>
                  <span className="text-[12px] font-mono text-slate-500 dark:text-slate-400">
                    {isServerMode
                      ? `PC 서버 · ${schedulerOptions.length}개`
                      : effectiveImageBackend === 'sd'
                      ? `로컬 SD · ${schedulerOptions.length}개`
                      : `${effectiveImageBackend} · ${schedulerOptions.length}개`}
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                  {schedulerOptions.map((sc) => {
                    const active = scheduler === sc.value;
                    return (
                      <button
                        key={sc.value}
                        type="button"
                        title={sc.label}
                        onClick={() => {
                          setScheduler(sc.value);
                          void commitParamPatch({ scheduler: sc.value });
                        }}
                        className={`h-8 w-full px-1.5 rounded-xl text-[12px] font-mono font-semibold border flex items-center justify-center whitespace-nowrap min-w-0 transition-colors ${
                          active
                            ? 'bg-[#29B6F6] border-[#29B6F6] text-white dark:bg-[#F472B6] dark:border-[#F472B6] dark:text-[#1F0714]'
                            : 'border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] text-slate-600 dark:text-slate-300 hover:border-[#29B6F6] dark:hover:border-[#F472B6]'
                        }`}
                      >
                        <span className="truncate">{sc.shortLabel || sc.value}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-white/10 text-xs">
              <div className="space-y-1">
                <label className="font-semibold block">네이티브 가속 엔진</label>
                {showCudaBackendUi ? (
                  <select
                    value={
                      ['cuda', 'vulkan', 'cpu'].includes((studio?.backendAccelerator || '').toLowerCase())
                        ? studio?.backendAccelerator
                        : 'cuda'
                    }
                    onChange={(e) => void commitParamPatch({ backendAccelerator: e.target.value })}
                    className={`w-full h-10 px-3 ${inputSurfaceCls}`}
                  >
                    <option value="cuda">
                      CUDA · {serverStatus?.gpu?.deviceName || 'PC GPU 가속'}
                    </option>
                    <option value="vulkan">Vulkan GPU</option>
                    <option value="cpu">CPU 모드</option>
                  </select>
                ) : (
                  <select
                    value={studio?.backendAccelerator || 'auto'}
                    onChange={(e) => void commitParamPatch({ backendAccelerator: e.target.value })}
                    className={`w-full h-10 px-3 ${inputSurfaceCls}`}
                  >
                    <option value="auto">자동 가속 선택</option>
                    <option value="hexagon">Hexagon NPU 우선</option>
                    <option value="opencl">Adreno OpenCL 우선</option>
                    <option value="vulkan">Vulkan 우선</option>
                    <option value="cpu">CPU 안전 모드</option>
                  </select>
                )}
              </div>

              <div className="space-y-1">
                <label className="font-semibold block">CLIP Skip</label>
                <NumericInput
                  allowMinusOne
                  min={1}
                  max={12}
                  fallbackOnEmpty={-1}
                  commitOnBlurOnly
                  placeholder="-1 기본"
                  ariaLabel="CLIP Skip"
                  value={clipSkip}
                  onChange={(next) => {
                    setClipSkip(next);
                    void commitParamPatch({ clipSkip: next });
                  }}
                  className={`w-full h-10 px-3 ${inputSurfaceCls}`}
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold block">VAE 타일 크기</label>
                <NumericInput
                  min={0}
                  max={2048}
                  fallbackOnEmpty={0}
                  commitOnBlurOnly
                  placeholder="자동"
                  ariaLabel="VAE 타일 크기"
                  value={vaeTileSize}
                  onChange={(next) => {
                    const norm = next > 0 && next < 64 ? 64 : next;
                    setVaeTileSize(norm);
                    void commitParamPatch({ vaeTileSize: norm >= 64 ? norm : 0 });
                  }}
                  className={`w-full h-10 px-3 ${inputSurfaceCls}`}
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="font-semibold block">VRAM 예산 상한</label>
                <NumericInput
                  min={0}
                  max={65536}
                  fallbackOnEmpty={0}
                  commitOnBlurOnly
                  placeholder="자동"
                  ariaLabel="VRAM 예산 상한"
                  value={studio?.vramBudgetMb || 0}
                  onChange={(next) => void commitParamPatch({ vramBudgetMb: next })}
                  className={`w-full h-10 px-3 ${inputSurfaceCls}`}
                />
              </div>
            </div>

            {showHexagonControls &&
              ['auto', 'default', 'hexagon', 'npu'].includes((studio?.backendAccelerator || 'auto').toLowerCase()) && (() => {
                const { available: availableHtp, selected: activeHtp } = normalizeHtpDevices(
                  studio?.detectedHtpDevices,
                  studio?.hexagonDevices
                );
                const toggleHtp = (dev: string) => {
                  const finalList = toggleHtpDeviceSelection(availableHtp, activeHtp, dev);
                  const joined = finalList.join(',');
                  setStudio((prev) => (prev ? { ...prev, hexagonDevices: joined } : prev));
                  void commitParamPatch({ hexagonDevices: joined });
                };
                return (
                  <div className="space-y-1.5 pt-2 border-t border-[var(--kora-border)] text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--kora-text)]">Hexagon NPU 장치</span>
                      <span className="text-[12px] text-[var(--kora-text-muted)]">
                        {studio?.detectedHtpDevices?.length
                          ? `감지됨: ${studio.detectedHtpDevices.join(', ')}`
                          : '기본: HTP0'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {availableHtp.map((dev) => {
                        const isSel = activeHtp.includes(dev);
                        return (
                          <button
                            key={dev}
                            type="button"
                            aria-pressed={isSel}
                            onClick={() => toggleHtp(dev)}
                            className={`min-h-[42px] px-3 py-1.5 rounded-xl text-[12px] font-semibold whitespace-nowrap transition-colors ${
                              isSel
                                ? 'kora-btn-primary border border-[var(--kora-accent)]'
                                : 'kora-btn-glass text-[var(--kora-text-secondary)]'
                            }`}
                          >
                            {dev}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[12px] text-[var(--kora-text-muted)]">
                      단일 CDSP 모바일 기기에서는 HTP0 단일 세션이 자동 적용되며, 멀티 CDSP/초기화 실패 시 HTP0 → Adreno OpenCL로 자동 폴백됩니다.
                    </p>
                  </div>
                );
              })()}

            <div className="space-y-2 pt-1">
              {localTaeState.available && (
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--kora-border)]">
                  <div className="space-y-0.5">
                    <span className="text-xs font-medium text-[var(--kora-text)] block">TAE 디코딩 방식</span>
                    <span className="text-[12px] text-[var(--kora-text-muted)] block">
                      고속 디코딩은 전체 VAE 대신 경량 TAE로 결과 이미지를 빠르게 복원합니다.
                    </span>
                  </div>
                  <div className="inline-flex shrink-0 rounded-xl p-0.5 kora-segmented-track">
                    {(
                      [
                        { id: 'preview_only', label: '미리보기 전용' },
                        { id: 'fast_decode', label: '고속 디코딩' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setStudio((prev) => (prev ? { ...prev, taeDecodeMode: opt.id } : prev));
                          void commitParamPatch({ taeDecodeMode: opt.id });
                        }}
                        className={`min-h-[42px] px-3 py-1 rounded-lg text-[12px] font-semibold whitespace-nowrap transition-colors ${
                          localTaeState.mode === opt.id
                            ? 'kora-btn-primary'
                            : 'text-[var(--kora-text-secondary)] hover:bg-[var(--kora-surface-3)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {(
                [
                  { key: 'vaeTiling', label: 'VAE 타일링' },
                  { key: 'flashAttn', label: 'Flash Attention 가속' },
                  { key: 'offloadParamsToCpu', label: '가중치 CPU 오프로딩' },
                  { key: 'keepClipOnCpu', label: '텍스트 인코더 CPU 유지' },
                  { key: 'keepVaeOnCpu', label: 'VAE 디코더 CPU 유지' },
                ] as const
              ).map((item) => {
                const curVal = (studio?.[item.key] as string) || 'default';
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--kora-border)] last:border-0"
                  >
                    <span className="text-xs font-medium text-[var(--kora-text)]">{item.label}</span>
                    <div className="inline-flex rounded-xl p-0.5 kora-segmented-track">
                      {TRI_STATES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => void commitParamPatch({ [item.key]: t.id })}
                          className={`min-h-[42px] px-3 py-1 rounded-lg text-[12px] font-semibold whitespace-nowrap transition-colors ${
                            curVal === t.id
                              ? 'kora-btn-primary'
                              : 'text-[var(--kora-text-secondary)] hover:bg-[var(--kora-surface-3)]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <LanaSdLogViewer
              title="엔진 진단 로그"
              hideCollapsedStatus
              progress={progress}
              generating={generating}
              runStatus={genRunStatus}
              runId={genRunId}
              completedElapsedMs={latestResult?.elapsedMs ?? null}
              hasCompletedResult={Boolean(latestResult?.dataUrl)}
            />
          </section>

          {/* Upscaler Section Card */}
          <section
            data-testid="engine-upscaler-card"
            className={`${cardSurfaceCls} p-4 sm:p-5 space-y-3.5 shadow-sm`}
          >
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-4 h-4 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                  <h2 className="text-sm font-bold truncate">업스케일러</h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                  Auto Upscale에 사용할 ESRGAN 모델, 기본 배율 및 타일 크기를 설정합니다.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-lg text-[12px] font-mono font-semibold shrink-0 whitespace-nowrap bg-[#29B6F6]/12 text-[#0284C7] dark:bg-[#F472B6]/15 dark:text-[#F472B6]">
                {isServerMode
                  ? !isServerConnected
                    ? '연결 안 됨'
                    : serverUpscalerNames.length > 0
                      ? `서버 ${serverUpscalerNames.length}개`
                      : '기본 폴백'
                  : localUpscalers.length > 0
                    ? `로컬 ESRGAN ${localUpscalers.length}개`
                    : remoteUpscalers.length > 0 && effectiveImageBackend !== 'sd'
                      ? `원격 ${remoteUpscalers.length}개`
                      : '기본 폴백'}
              </span>
            </div>

            {isServerMode && !isServerConnected ? (
              renderServerDisconnectedBanner('engine-upscaler-disconnected')
            ) : (
              <div className="space-y-1 text-xs">
                <label htmlFor="lana-upscaler-select" className="font-semibold block">
                  {isServerMode ? '서버 업스케일러 모델' : '기기 업스케일러 모델'}
                </label>
                <select
                  id="lana-upscaler-select"
                  data-testid="engine-upscaler-select"
                  value={hiresUpscalerModel}
                  onChange={(e) => {
                    const next = e.target.value;
                    setHiresUpscalerModel(next);
                    void commitParamPatch({ hiresUpscalerModel: next });
                  }}
                  className={`w-full h-10 px-3 ${inputSurfaceCls}`}
                >
                  <option value="">자동</option>
                  {isServerMode ? (
                    serverUpscalerNames.length > 0 && (
                      <optgroup label="연결된 서버 업스케일러">
                        {serverUpscalerNames.map((name) => (
                          <option key={`server:${name}`} value={name}>
                            {name}
                          </option>
                        ))}
                      </optgroup>
                    )
                  ) : (
                    <>
                      {localUpscalers.length > 0 && (
                        <optgroup label="기기 보관함 업스케일러">
                          {localUpscalers.map((u) => {
                            const pureStem = sanitizeUpscalerStem(u.name);
                            const cleanLabel = u.displayName || pureStem;
                            return (
                              <option key={u.path} value={pureStem}>
                                {cleanLabel}
                              </option>
                            );
                          })}
                        </optgroup>
                      )}
                      {effectiveImageBackend !== 'sd' && remoteUpscalers.length > 0 && (
                        <optgroup label="원격 API 업스케일러">
                          {remoteUpscalers.map((name) => (
                            <option key={`remote:${name}`} value={name}>
                              {name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  )}
                </select>
              </div>
            )}

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-200/60 dark:border-white/5">
                <span className="text-xs font-medium">기본 배율</span>
                <div
                  data-testid="engine-upscaler-scale-group"
                  className="inline-flex rounded-xl p-0.5 bg-[#FFFFFF] dark:bg-[#0F1117] border border-slate-200/80 dark:border-white/10 shrink-0"
                >
                  {([2, 4] as const).map((sc) => {
                    const active = autoUpscaleScale === sc;
                    return (
                      <button
                        key={sc}
                        type="button"
                        data-testid={`engine-upscale-x${sc}`}
                        aria-pressed={active}
                        onClick={() => {
                          setAutoUpscaleScale(sc);
                          void commitParamPatch({ autoUpscaleScale: sc });
                        }}
                        className={`px-3 py-1 rounded-lg text-[12px] font-bold transition-colors whitespace-nowrap ${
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
              </div>

              <div className="flex items-center justify-between gap-2 py-1.5">
                <div className="min-w-0">
                  <span className="text-xs font-medium block">업스케일 타일 크기</span>
                  <span className="text-[12px] text-slate-500 dark:text-slate-400">
                    메모리가 부족하면 128 권장
                  </span>
                </div>
                <div
                  data-testid="engine-upscaler-tile-group"
                  className="inline-flex rounded-xl p-0.5 bg-[#FFFFFF] dark:bg-[#0F1117] border border-slate-200/80 dark:border-white/10 shrink-0"
                >
                  {([128, 192, 256] as const).map((tile) => {
                    const active = hiresTileSize === tile;
                    return (
                      <button
                        key={tile}
                        type="button"
                        data-testid={`engine-upscale-tile-${tile}`}
                        aria-pressed={active}
                        onClick={() => {
                          setHiresTileSize(tile);
                          void commitParamPatch({ hiresTileSize: tile });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[12px] font-mono font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#29B6F6] text-white dark:bg-[#F472B6] dark:text-[#1F0714]'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {tile === 128 ? '128 기본' : String(tile)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {!isServerMode && localUpscalers.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-300/80 dark:border-white/15 bg-[#FFFFFF]/70 dark:bg-[#0F1117]/70 p-3 space-y-2.5 min-w-0">
                <p className="text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                  등록된 ESRGAN 모델이 없어 현재는 기본 리샘플링 업스케일이 적용됩니다. 추천 모델을 설치하면 초해상도 업스케일이 활성화됩니다.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {RECOMMENDED_LANA_UPSCALERS.map((rec) => {
                    const busy = upscalerActionBusy === rec.id;
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        disabled={Boolean(upscalerActionBusy)}
                        data-testid={`engine-upscaler-rec-${rec.id}`}
                        onClick={() => void handleInstallRecommendedUpscaler(rec.id, rec.name)}
                        className="rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#141821] hover:border-[#29B6F6] dark:hover:border-[#F472B6] px-3 py-2 text-left transition-colors disabled:opacity-60 min-w-0"
                      >
                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          <span className="text-[12px] font-bold truncate">{rec.name}</span>
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                          ) : (
                            <Download className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                          )}
                        </div>
                        <span className="text-[12px] text-slate-500 dark:text-slate-400 block truncate mt-0.5">
                          {rec.meta}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-[1.45fr_1fr] sm:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                data-testid="engine-upscaler-hub-btn"
                onClick={handleOpenUpscalerHub}
                className="h-9 px-2 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-[12px] sm:text-[12px] font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                <span className="truncate">모델 허브에서 Upscaler 받기</span>
              </button>
              <button
                type="button"
                disabled={Boolean(upscalerActionBusy)}
                data-testid="engine-upscaler-pick-btn"
                onClick={() => void handlePickLocalUpscaler()}
                className="h-9 px-2 rounded-xl border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-[12px] sm:text-[12px] font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                <span className="truncate">로컬 파일 등록</span>
              </button>
            </div>
          </section>
          </div>
        )}
      </div>

      {/* Model Picker & Vault Registration Sheet */}
      {modelPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/55 dark:bg-black/85">
          <div className="w-full sm:max-w-lg max-h-[86dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#FFFFFF] dark:bg-[#0F1218] border border-slate-200 dark:border-white/12 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold truncate">
                {isServerMode ? 'Lana 서버 모델 선택' : 'Lana 로컬 SD 모델 선택 · 등록'}
              </h2>
              <button type="button" onClick={() => setModelPickerOpen(false)} className="shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>

            {renderBackendSourceToggle('picker')}

            {isServerMode ? (
              renderServerModelsSection()
            ) : (
              <>
            <div className="space-y-2">
              <input
                type="text"
                value={modelPickerSearch}
                onChange={(e) => setModelPickerSearch(e.target.value)}
                placeholder="모델 표시명 · 원본 파일명 검색..."
                className={`w-full h-9 px-3 text-xs ${inputSurfaceCls}`}
              />
              {filteredLocalModels.map((m) => {
                const isSel = m.id === selectedModel?.id && effectiveImageBackend === 'sd';
                const mVariant =
                  normalizeModelVariantTag(m.modelVariant) ||
                  inferModelVariantTag({
                    name: m.name,
                    filePath: m.ditModelPath || m.checkpointPath,
                    tags: m.tags,
                  });
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3 flex items-center justify-between gap-2 transition-colors ${
                      isSel
                        ? 'border-[#29B6F6] bg-[#29B6F6]/10 dark:border-[#F472B6] dark:bg-[#F472B6]/12'
                        : 'border-slate-200 dark:border-white/10 bg-[#F4F9FD] dark:bg-[#181B24]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{m.name}</p>
                      {m.originalFileName &&
                        normalizeModelMatchKey(m.originalFileName) !== normalizeModelMatchKey(m.name) && (
                          <p className="text-[12px] font-mono text-slate-400 truncate">{m.originalFileName}</p>
                        )}
                      <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                        <span className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
                          {m.kind.toUpperCase()} {m.weightType ? `· ${m.weightType}` : ''}
                        </span>
                        {mVariant && (
                          <span
                            className={`px-1.5 py-0.2 rounded text-[12px] font-mono font-bold uppercase ${
                              mVariant === 'sft'
                                ? 'bg-amber-500/18 text-amber-700 dark:text-amber-300'
                                : 'bg-sky-500/18 text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            {mVariant}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleOpenModelConfig(m.id)}
                        className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-slate-500 dark:text-slate-300 flex items-center justify-center transition-colors"
                        title="모델 설정"
                      >
                        <Sliders className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSelectSdModel(m.id)}
                        className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors ${
                          isSel
                            ? 'bg-[#29B6F6] text-white dark:bg-[#F472B6] dark:text-[#1F0714]'
                            : 'border border-slate-200 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117]'
                        }`}
                      >
                        {isSel && <Check className="w-3.5 h-3.5" />}
                        <span>{isSel ? '선택됨' : '선택'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void window.rona?.models.deleteSdModel(m.id, false).then(setStudio)
                        }
                        className="h-8 w-8 rounded-lg text-slate-400 hover:text-[#FB7185] flex items-center justify-center"
                        title="목록에서 제거"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Register New Local Checkpoint / DiT from Vault */}
            <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5 text-xs">
              <p className="font-bold">기기에서 새 모델 추가</p>
              <div className="grid grid-cols-2 gap-2">
                {(['checkpoint', 'dit'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setAddingModelKind(k)}
                    className={`h-9 rounded-xl border font-semibold transition-colors ${
                      addingModelKind === k
                        ? 'border-[#29B6F6] bg-[#29B6F6]/15 text-[#0EA5E9] dark:border-[#F472B6] dark:bg-[#F472B6]/15 dark:text-[#F472B6]'
                        : 'border-slate-200 dark:border-white/10 bg-[#F4F9FD] dark:bg-[#181B24]'
                    }`}
                  >
                    {k === 'checkpoint' ? '단일 체크포인트' : '분리형 DiT'}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={newModelName}
                onChange={(e) => setNewModelName(e.target.value)}
                placeholder="표시할 모델 이름 · 비워 두면 파일명 사용"
                className={`w-full h-9 px-3 ${inputSurfaceCls}`}
              />

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={newModelPath}
                  placeholder="메인 모델 파일 · safetensors / gguf"
                  className={`flex-1 min-w-0 h-9 px-3 font-mono text-[12px] ${inputSurfaceCls}`}
                />
                <button
                  type="button"
                  onClick={() =>
                    void handlePickVaultFileForSlot('checkpoints', (p, n) => {
                      setNewModelPath(p);
                      if (!newModelName) setNewModelName(n.replace(/\.(safetensors|gguf|ckpt)$/i, ''));
                    })
                  }
                  className="h-9 px-3 rounded-xl bg-[#F4F9FD] dark:bg-[#181B24] border border-slate-200 dark:border-white/12 font-semibold shrink-0"
                >
                  파일 선택
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={newVaePath}
                  placeholder="선택: 외부 VAE 파일"
                  className={`flex-1 min-w-0 h-9 px-3 font-mono text-[12px] ${inputSurfaceCls}`}
                />
                <button
                  type="button"
                  onClick={() => void handlePickVaultFileForSlot('vae', (p) => setNewVaePath(p))}
                  className="h-9 px-3 rounded-xl bg-[#F4F9FD] dark:bg-[#181B24] border border-slate-200 dark:border-white/12 font-semibold shrink-0"
                >
                  VAE
                </button>
              </div>

              {addingModelKind === 'dit' && (
                <>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={newT5Path}
                      placeholder="선택: T5XXL / LLM 인코더"
                      className={`flex-1 min-w-0 h-9 px-3 font-mono text-[12px] ${inputSurfaceCls}`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void handlePickVaultFileForSlot('encoders', (p) => setNewT5Path(p))
                      }
                      className="h-9 px-3 rounded-xl bg-[#F4F9FD] dark:bg-[#181B24] border border-slate-200 dark:border-white/12 font-semibold shrink-0"
                    >
                      T5/LLM
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={newClipLPath}
                      placeholder="선택: CLIP-L 인코더"
                      className={`flex-1 min-w-0 h-9 px-3 font-mono text-[12px] ${inputSurfaceCls}`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void handlePickVaultFileForSlot('encoders', (p) => setNewClipLPath(p))
                      }
                      className="h-9 px-3 rounded-xl bg-[#F4F9FD] dark:bg-[#181B24] border border-slate-200 dark:border-white/12 font-semibold shrink-0"
                    >
                      CLIP-L
                    </button>
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={() => void handleSaveNewSdModel()}
                className="w-full h-10 rounded-xl bg-[#29B6F6] hover:bg-[#38BDF8] text-white dark:bg-[#F472B6] dark:hover:bg-[#E879F9] dark:text-[#1F0714] font-bold transition-colors"
              >
                모델 등록 및 활성화
              </button>
            </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Image Search Modal */}
      {imageSearchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setImageSearchOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[85dvh] rounded-t-[24px] sm:rounded-[24px] bg-[var(--kora-surface-modal)] border border-[var(--kora-border-strong)] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Search className="w-4 h-4 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
                <h2 className="text-sm font-bold truncate">이미지 검색</h2>
              </div>
              <button
                type="button"
                onClick={() => setImageSearchOpen(false)}
                aria-label="닫기"
                className="h-8 w-8 rounded-xl border border-slate-200 dark:border-white/12 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleRunImageSearch();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={imageSearchQuery}
                  onChange={(e) => setImageSearchQuery(e.target.value)}
                  placeholder="예: 노을 지는 바다, 웃고 있는 캐릭터"
                  className={`flex-1 min-w-0 h-10 px-3 text-xs ${inputSurfaceCls}`}
                />
                <button
                  type="submit"
                  disabled={imageSearchBusy}
                  className="h-10 px-4 rounded-xl bg-[#29B6F6] hover:bg-[#38BDF8] text-white dark:bg-[#F472B6] dark:hover:bg-[#E879F9] dark:text-[#1F0714] text-xs font-bold shrink-0 disabled:opacity-50 flex items-center gap-1.5 transition-colors"
                >
                  {imageSearchBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>검색</span>
                </button>
              </form>

              {imageSearchHint && (
                <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
                  {imageSearchHint}
                </p>
              )}

              {imageSearchResults.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {imageSearchResults.map((hit) => (
                    <button
                      key={hit.item.id}
                      type="button"
                      onClick={() => {
                        setLatestResult({
                          dataUrl: hit.item.dataUrl,
                          seed: hit.item.seed ?? -1,
                          model: hit.item.model || '',
                          backend: hit.item.backend || 'sd',
                          elapsedMs: 0,
                        });
                        setImageSearchOpen(false);
                      }}
                      className="group relative aspect-square rounded-xl overflow-hidden border border-slate-200 dark:border-white/12 hover:border-[#29B6F6] dark:hover:border-[#F472B6] bg-[#F4F9FD] dark:bg-[#0F1117] transition-colors"
                    >
                      <img
                        src={hit.item.thumbnailDataUrl || hit.item.dataUrl}
                        alt={hit.item.prompt || '검색 결과 이미지'}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                      {typeof hit.score === 'number' && hit.score > 0 && (
                        <span className="absolute right-1.5 bottom-1.5 px-1.5 py-0.5 rounded-md bg-black/70 text-[12px] font-semibold text-white tabular-nums">
                          {Math.round(hit.score * 100)}%
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setImageSearchOpen(false);
                  void window.rona?.gallery.open();
                }}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/12 text-xs font-semibold flex items-center gap-1.5"
              >
                <Images className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6]" />
                <span>전체 갤러리 열기</span>
              </button>
              <button
                type="button"
                onClick={() => setImageSearchOpen(false)}
                className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-white/10 text-xs font-semibold"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
