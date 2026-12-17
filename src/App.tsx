import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Cpu,
  Dices,
  Download,
  FolderPlus,
  Image as ImageIcon,
  Images,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  RonaEngineStatusSnapshot,
  RonaGalleryItem,
  RonaImageBackendInfo,
  RonaImageProgress,
  RonaLoraInput,
  RonaSdModelSummary,
  RonaSdStudioSnapshot,
  RonaTagSuggestion,
} from './rona-sdk';
import planaRibbonIcon from './assets/lana-ribbon-plana.png';

type StudioTab = 'generate' | 'presets_lora' | 'engine';

interface PromptPreset {
  id: string;
  name: string;
  prefix: string;
  negative: string;
  builtin?: boolean;
}

const DEFAULT_PRESETS: PromptPreset[] = [
  {
    id: 'illustrious-hq',
    name: '애니 고화질 (Illustrious/NoobAI)',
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

const RESOLUTION_PRESETS = [
  { label: '1:1 (1024)', w: 1024, h: 1024 },
  { label: '세로 (832×1216)', w: 832, h: 1216 },
  { label: '가로 (1216×832)', w: 1216, h: 832 },
  { label: '모바일 빠른세로 (512×768)', w: 512, h: 768 },
  { label: '모바일 정방형 (768×768)', w: 768, h: 768 },
];

const SAMPLERS = ['euler_a', 'euler', 'dpm++2m', 'dpm++2s_a', 'heun', 'lcm'];
const SCHEDULERS = ['discrete', 'karras', 'exponential', 'sgm_uniform', 'simple'];
const TRI_STATES = [
  { id: 'default', label: '기본' },
  { id: 'on', label: '켬' },
  { id: 'off', label: '끔' },
] as const;

function summarizeBackendBadge(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  const head = clean.split('·')[0]?.trim() || clean;
  if (/^hexagon|htp/i.test(head)) {
    const htpMatch = head.match(/\((HTP[^)]+)\)/i);
    if (htpMatch?.[1]) return `Hexagon NPU · ${htpMatch[1]}`;
    return 'Hexagon NPU (HTP)';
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
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(timer);
  }, [active, startedAt]);

  const wallMs = startedAt !== null ? Math.max(0, nowMs - startedAt) : 0;
  const effectiveMs =
    typeof reportedElapsedMs === 'number' && reportedElapsedMs > wallMs
      ? reportedElapsedMs
      : wallMs;
  return <>{`${(effectiveMs / 1000).toFixed(1)}s`}</>;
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

function resolveLanaProgressPresentation(
  progress: RonaImageProgress | null,
  startedAt: number | null
): {
  phaseLabel: string;
  stageBadge: string;
  percent: number;
} {
  const rawPhase = (progress?.phase || '').trim();
  const elapsedSec =
    typeof progress?.elapsedMs === 'number' && progress.elapsedMs > 0
      ? progress.elapsedMs / 1000
      : startedAt !== null
        ? Math.max(0, (Date.now() - startedAt) / 1000)
        : 0;
  const isTeStage = /TE 인코딩|텍스트 인코더|프롬프트 인코딩|참조 이미지 조건|conditioning/i.test(rawPhase);
  const isVaeStage =
    !isTeStage && /vae|타일|최종.*png|이미지 복원|업스케일/i.test(rawPhase);
  const hasSteps =
    typeof progress?.totalSteps === 'number' &&
    progress.totalSteps > 0 &&
    typeof progress?.step === 'number' &&
    progress.step >= 0;
  const isDitStage =
    !isTeStage &&
    !isVaeStage &&
    (/샘플링|sampling/i.test(rawPhase) || (hasSteps && (progress?.step ?? 0) > 0));

  const rawPct = typeof progress?.percent === 'number' ? progress.percent : undefined;

  if (isVaeStage) {
    const tileMatch = rawPhase.match(/(\d+)\s*\/\s*(\d+)/);
    const tileRatio =
      tileMatch && Number(tileMatch[2]) > 0
        ? Math.min(1, Number(tileMatch[1]) / Number(tileMatch[2]))
        : null;
    const computedVaePct =
      rawPct !== undefined && rawPct >= 85 && rawPct < 100
        ? rawPct
        : tileRatio !== null
          ? 86 + Math.round(tileRatio * 12)
          : 86 + Math.min(12, Math.round(12 * (1 - Math.exp(-elapsedSec / 18))));
    return {
      phaseLabel: rawPhase || 'VAE 디코딩 중 · 이미지 복원...',
      stageBadge: tileMatch ? `VAE ${tileMatch[1]}/${tileMatch[2]}` : 'VAE 디코딩',
      percent: Math.min(99, Math.max(86, computedVaePct)),
    };
  }

  if (isDitStage) {
    const step = progress?.step ?? 0;
    const total = Math.max(1, progress?.totalSteps ?? 1);
    const mappedStepPct = 25 + Math.round((Math.min(step, total) / total) * 60);
    const pct =
      rawPct !== undefined && rawPct >= 25 && rawPct <= 85
        ? rawPct
        : mappedStepPct;
    return {
      phaseLabel: rawPhase || `DiT 샘플링 중 (${step}/${total})`,
      stageBadge: hasSteps ? `DiT ${step}/${total}` : 'DiT 샘플링',
      percent: Math.min(85, Math.max(25, pct)),
    };
  }

  if (isTeStage) {
    const tePct =
      rawPct !== undefined && rawPct >= 10 && rawPct <= 24
        ? rawPct
        : 10 + Math.min(14, Math.round(14 * (1 - Math.exp(-elapsedSec / 35))));
    return {
      phaseLabel: rawPhase || 'TE 인코딩 중 · 텍스트 인코더 연산...',
      stageBadge: 'TE 인코딩',
      percent: Math.min(24, Math.max(10, tePct)),
    };
  }

  const prepPct =
    rawPct !== undefined && rawPct > 0 && rawPct < 100
      ? Math.min(9, rawPct)
      : Math.min(9, 3 + Math.floor(elapsedSec / 3));
  return {
    phaseLabel: rawPhase || 'SD 엔진 준비 중...',
    stageBadge: '엔진 준비',
    percent: Math.max(3, prepPct),
  };
}

export const App: React.FC = () => {
  const [tab, setTab] = useState<StudioTab>('generate');
  const [studio, setStudio] = useState<RonaSdStudioSnapshot | null>(null);
  const [engineStatus, setEngineStatus] = useState<RonaEngineStatusSnapshot | null>(null);
  const [backends, setBackends] = useState<RonaImageBackendInfo[]>([]);
  const [recentGallery, setRecentGallery] = useState<RonaGalleryItem[]>([]);

  // Generation Inputs
  const [prompt, setPrompt] = useState('masterpiece, best quality, 1girl, solo, soft smile, detailed eyes');
  const [negativePrompt, setNegativePrompt] = useState(
    'lowres, bad anatomy, bad hands, worst quality, low quality, blurry'
  );
  const [width, setWidth] = useState(832);
  const [height, setHeight] = useState(1216);
  const [steps, setSteps] = useState(24);
  const [cfgScale, setCfgScale] = useState(6.0);
  const [sampler, setSampler] = useState('euler_a');
  const [scheduler, setScheduler] = useState('karras');
  const [seed, setSeed] = useState(-1);
  const [initImage, setInitImage] = useState<string>('');
  const [denoise, setDenoise] = useState(0.65);

  // Tag Autocomplete & Prompt Refine
  const [tagSuggestions, setTagSuggestions] = useState<RonaTagSuggestion[]>([]);
  const [refining, setRefining] = useState(false);

  // Presets & LoRA
  const [presets, setPresets] = useState<PromptPreset[]>(DEFAULT_PRESETS);
  const [newPresetName, setNewPresetName] = useState('');
  const [editingLoraTriggerKey, setEditingLoraTriggerKey] = useState<string | null>(null);
  const [loraTriggerDraft, setLoraTriggerDraft] = useState('');

  // Model Picker Sheet
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [addingModelKind, setAddingModelKind] = useState<'checkpoint' | 'dit'>('checkpoint');
  const [newModelName, setNewModelName] = useState('');
  const [newModelPath, setNewModelPath] = useState('');
  const [newVaePath, setNewVaePath] = useState('');
  const [newT5Path, setNewT5Path] = useState('');
  const [newClipLPath, setNewClipLPath] = useState('');

  // Active Generation Progress & Elapsed Timing (isolated in LiveElapsedText to avoid root re-renders)
  const [generating, setGenerating] = useState(false);
  const [genStartedAt, setGenStartedAt] = useState<number | null>(null);
  const [progress, setProgress] = useState<RonaImageProgress | null>(null);
  const [latestResult, setLatestResult] = useState<{
    dataUrl: string;
    seed: number;
    model: string;
    backend: string;
    elapsedMs: number;
    timingSummary?: string;
  } | null>(null);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const loraSyncTimerRef = useRef<number | null>(null);
  const pendingLorasRef = useRef<RonaLoraInput[] | null>(null);

  const loadStudioAll = useCallback(async (hydrateInputs = false) => {
    if (!window.rona) return;
    try {
      const [info, snap, st, bks, gal, savedPresets, savedDraft] = await Promise.all([
        window.rona.info.get(),
        window.rona.images.getStudioState(),
        window.rona.models.getStatus(),
        window.rona.images.listBackends(),
        window.rona.gallery.list({ limit: 12 }),
        window.rona.storage.get<PromptPreset[]>('lana_presets_v1'),
        window.rona.storage.get<{ prompt?: string; negativePrompt?: string }>('lana_draft_v1'),
      ]);
      document.documentElement.classList.toggle('dark', info.theme === 'dark');
      setStudio(snap);
      setEngineStatus(st);
      setBackends(bks || []);
      setRecentGallery(gal || []);
      if (Array.isArray(savedPresets) && savedPresets.length > 0) {
        const customOnly = savedPresets.filter((p) => !p.builtin);
        setPresets([...DEFAULT_PRESETS, ...customOnly]);
      }
      if (hydrateInputs && snap) {
        setWidth(snap.width || 832);
        setHeight(snap.height || 1216);
        setSteps(snap.steps || 24);
        setCfgScale(snap.cfgScale ?? 6.0);
        setSampler(snap.sampler || 'euler_a');
        setScheduler(snap.scheduler || 'karras');
        setSeed(snap.seed ?? -1);
        if (snap.negativePrompt) setNegativePrompt(snap.negativePrompt);
        if (savedDraft?.prompt) setPrompt(savedDraft.prompt);
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lana 스튜디오 상태를 불러오지 못했습니다.',
      });
    }
  }, []);

  useEffect(() => {
    void loadStudioAll(true);
    if (!window.rona) return;
    return window.rona.ui.onThemeChange((theme) => {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    });
  }, [loadStudioAll]);

  // Korean Danbooru tag autocomplete for last comma-separated token
  useEffect(() => {
    if (!window.rona) return;
    const lastSeg = (prompt.split(',').pop() || '').trim();
    if (lastSeg.length < 2) {
      setTagSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void window.rona.images
        .searchTags(lastSeg, 10)
        .then((res) => {
          if (!cancelled) setTagSuggestions(res || []);
        })
        .catch(() => undefined);
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [prompt]);

  const commitParamPatch = useCallback(async (patch: Record<string, unknown>) => {
    if (!window.rona) return;
    try {
      const next = await window.rona.images.updateStudioState(patch);
      setStudio(next);
    } catch {
      // Non-fatal sync
    }
  }, []);

  const selectedModel: RonaSdModelSummary | null = useMemo(() => {
    if (!studio) return null;
    return (
      studio.models.find((m) => m.id === studio.selectedModelId) ||
      studio.models[0] ||
      null
    );
  }, [studio]);

  const vaultLoras = useMemo(
    () => (studio?.vaultFiles || []).filter((f) => f.category === 'loras'),
    [studio]
  );

  const handleApplyTagSuggestion = (tag: string) => {
    const parts = prompt.split(',');
    parts[parts.length - 1] = ` ${tag}`;
    const next = `${parts.join(',').replace(/^\s+/, '')}, `;
    setPrompt(next);
    setTagSuggestions([]);
  };

  const handleAiRefinePrompt = async () => {
    if (!window.rona || !prompt.trim()) return;
    setRefining(true);
    try {
      const res = await window.rona.llm.chat({
        system:
          'Convert the user image description into a concise comma-separated English Stable Diffusion / Danbooru tag list. Return ONLY comma-separated tags with no markdown.',
        messages: [{ role: 'user', content: prompt }],
      });
      if (res.text.trim()) {
        setPrompt(res.text.trim());
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'AI 태그 변환 실패',
      });
    } finally {
      setRefining(false);
    }
  };

  const handleGenerate = async () => {
    if (!window.rona || !prompt.trim()) return;
    const startTs = Date.now();
    setNotice(null);
    setGenStartedAt(startTs);
    setGenerating(true);
    setProgress({ phase: 'SD 엔진 준비 중...', percent: 3 });

    if (loraSyncTimerRef.current !== null) {
      window.clearTimeout(loraSyncTimerRef.current);
      loraSyncTimerRef.current = null;
    }
    const effectiveLoras = pendingLorasRef.current ?? studio?.activeLoras;
    if (pendingLorasRef.current) {
      pendingLorasRef.current = null;
      void commitParamPatch({ activeLoras: effectiveLoras });
    }
    void window.rona.storage.set('lana_draft_v1', { prompt, negativePrompt }).catch(() => undefined);

    try {
      const res = await window.rona.images.generate({
        prompt,
        negativePrompt,
        backend: (studio?.imageBackend as 'sd') || 'sd',
        modelId: selectedModel?.id,
        width,
        height,
        steps,
        cfgScale,
        seed,
        sampler,
        scheduler,
        loras: effectiveLoras,
        initImageDataUrl: initImage || undefined,
        denoisingStrength: initImage ? denoise : undefined,
        saveToGallery: true,
        onProgress: (p) => {
          setProgress(p);
        },
      });
      const finalElapsed = res.elapsedMs || Date.now() - startTs;
      setLatestResult({
        dataUrl: res.dataUrl,
        seed: res.seed,
        model: res.model,
        backend: res.backend,
        elapsedMs: finalElapsed,
        timingSummary: res.timingSummary,
      });
      const [gal, st] = await Promise.all([
        window.rona.gallery.list({ limit: 12 }),
        window.rona.models.getStatus(),
      ]);
      setRecentGallery(gal || []);
      setEngineStatus(st);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('Abort')) {
        setNotice({ kind: 'error', text: msg });
      }
    } finally {
      setGenerating(false);
      setGenStartedAt(null);
      setProgress(null);
    }
  };

  const handleCancelGenerate = async () => {
    await window.rona?.images.cancel();
    setGenerating(false);
    setGenStartedAt(null);
    setProgress(null);
  };

  const handleToggleLora = async (loraFile: { name: string; path: string }) => {
    if (!studio) return;
    const cleanName = loraFile.name.replace(/\.(safetensors|ckpt|pt|bin|gguf)$/i, '');
    const existing = studio.activeLoras.find(
      (l) => l.path === loraFile.path || l.name === cleanName
    );
    const meta =
      studio.loraMetadata[loraFile.path] ||
      studio.loraMetadata[loraFile.name] ||
      studio.loraMetadata[cleanName];
    const nextLoras: RonaLoraInput[] = existing
      ? studio.activeLoras.filter((l) => l !== existing)
      : [
          ...studio.activeLoras,
          {
            id: `lora-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: cleanName,
            path: loraFile.path,
            weight: meta?.preferredWeight ?? 0.8,
            enabled: true,
          },
        ];
    pendingLorasRef.current = null;
    setStudio((prev) => (prev ? { ...prev, activeLoras: nextLoras } : prev));
    await commitParamPatch({ activeLoras: nextLoras });
  };

  const flushPendingLoraSync = useCallback(() => {
    if (loraSyncTimerRef.current !== null) {
      window.clearTimeout(loraSyncTimerRef.current);
      loraSyncTimerRef.current = null;
    }
    if (pendingLorasRef.current) {
      const toCommit = pendingLorasRef.current;
      pendingLorasRef.current = null;
      void commitParamPatch({ activeLoras: toCommit });
    }
  }, [commitParamPatch]);

  const handleUpdateLoraWeight = (idx: number, weight: number) => {
    setStudio((prev) => {
      if (!prev) return prev;
      const nextLoras = prev.activeLoras.map((l, i) => (i === idx ? { ...l, weight } : l));
      pendingLorasRef.current = nextLoras;
      return { ...prev, activeLoras: nextLoras };
    });
    if (loraSyncTimerRef.current !== null) {
      window.clearTimeout(loraSyncTimerRef.current);
    }
    loraSyncTimerRef.current = window.setTimeout(() => {
      loraSyncTimerRef.current = null;
      if (pendingLorasRef.current) {
        const toCommit = pendingLorasRef.current;
        pendingLorasRef.current = null;
        void commitParamPatch({ activeLoras: toCommit });
      }
    }, 180);
  };

  const handlePickVaultFileForSlot = async (
    category: 'checkpoints' | 'loras' | 'vae' | 'encoders',
    setter?: (path: string, name: string) => void
  ) => {
    if (!window.rona) return;
    try {
      const res = await window.rona.models.pickSdFile({
        category,
        multiple: category === 'loras',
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

  const formatSeconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

  return (
    <div className="min-h-full bg-slate-50 dark:bg-[#0B0C0F] text-slate-900 dark:text-slate-100 overflow-y-auto">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* Lana Ribbon Header */}
        <header
          className={`rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#131620] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
            generating ? '' : 'shadow-sm'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <LanaRibbonMark />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight">
                  Lana <span className="text-[#29B6F6] dark:text-[#F472B6]">Studio</span>
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#29B6F6]/15 text-[#0284C7] dark:text-[#F472B6] dark:bg-[#F472B6]/15">
                  OTA v1.0.1
                </span>
              </div>
              <p
                className="text-[11px] text-slate-500 dark:text-slate-400 truncate"
                title={engineStatus?.sdActiveBackend || undefined}
              >
                {engineStatus?.sdRunning
                  ? `엔진 가동 중 (${summarizeBackendBadge(engineStatus.sdActiveBackend) || 'OpenCL/Vulkan'})${
                      engineStatus.sdLoadedModel ? ` · ${engineStatus.sdLoadedModel}` : ''
                    }`
                  : `내장 SD OpenCL/Vulkan 엔진 대기 중${
                      engineStatus?.freeRamGB ? ` · 여유 RAM ${engineStatus.freeRamGB.toFixed(1)}GB` : ''
                    }`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={generating}
              onClick={() => {
                if (!generating) setModelPickerOpen(true);
              }}
              className={`h-9 px-3 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-100/80 dark:bg-white/[0.05] text-xs font-semibold flex items-center gap-1.5 max-w-[190px] ${
                generating ? 'opacity-80 cursor-default' : ''
              }`}
            >
              <Cpu className="w-3.5 h-3.5 text-[var(--kora-accent)] shrink-0" />
              <span className="truncate">
                {studio?.imageBackend !== 'sd'
                  ? studio?.imageBackend?.toUpperCase()
                  : selectedModel?.name || '모델 선택'}
              </span>
              {!generating && <ChevronDown className="w-3.5 h-3.5 opacity-65 shrink-0" />}
            </button>

            {!generating && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    void window.rona?.models.openModelHub({ tab: 'huggingface', mode: 'image' })
                  }
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/12 text-xs font-semibold flex items-center gap-1"
                  title="모델 허브 열기"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                  <span className="hidden sm:inline">허브</span>
                </button>

                <button
                  type="button"
                  onClick={() => void window.rona?.gallery.open()}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/12 text-xs font-semibold flex items-center gap-1"
                  title="통합 갤러리 열기"
                >
                  <Images className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
                  <span className="hidden sm:inline">갤러리</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* 3-Tab Studio Switcher */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-[#131620] border border-slate-200/80 dark:border-white/10">
          {(
            [
              { id: 'generate', label: '생성 스튜디오', icon: Sparkles },
              { id: 'presets_lora', label: `프리셋 · LoRA (${studio?.activeLoras.length || 0})`, icon: Layers },
              { id: 'engine', label: '엔진 · 고급', icon: Sliders },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                tab === id
                  ? 'bg-white dark:bg-[#1E2333] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {notice && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs flex items-center justify-between gap-2 border ${
              notice.kind === 'error'
                ? 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-200'
                : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ==================== TAB 1: GENERATE ==================== */}
        {tab === 'generate' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Prompt & Sampling Controls */}
            <div className="lg:col-span-7 space-y-4">
              <section className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#131620] p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold">긍정 프롬프트 (한국어 태그 자동완성)</label>
                  <button
                    type="button"
                    disabled={refining}
                    onClick={() => void handleAiRefinePrompt()}
                    className="h-7 px-2.5 rounded-lg bg-sky-500/12 text-sky-600 dark:text-sky-300 text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50"
                  >
                    {refining ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Wand2 className="w-3 h-3" />
                    )}
                    <span>AI 태그 정제</span>
                  </button>
                </div>

                <textarea
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="태그 또는 한국어 묘사를 입력하세요 (예: 은발, 푸른 눈, cinematic lighting)..."
                  className="w-full rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] p-3 text-xs leading-relaxed"
                />

                {tagSuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {tagSuggestions.map((s) => (
                      <button
                        key={s.tag}
                        type="button"
                        onClick={() => handleApplyTagSuggestion(s.tag)}
                        className="px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 text-[11px] flex items-center gap-1.5"
                      >
                        <span className="font-mono font-semibold text-sky-700 dark:text-sky-300">
                          {s.tag}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 truncate max-w-[130px]">
                          {s.ko}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block">
                    부정 프롬프트 (Negative)
                  </label>
                  <textarea
                    rows={2}
                    value={negativePrompt}
                    onChange={(e) => {
                      setNegativePrompt(e.target.value);
                      void commitParamPatch({ negativePrompt: e.target.value });
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] p-2.5 text-xs"
                  />
                </div>
              </section>

              {/* Resolution, Sampler, Steps, CFG, Seed */}
              <section className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#131620] p-4 space-y-3.5 shadow-sm">
                <div className="flex flex-wrap gap-1.5">
                  {RESOLUTION_PRESETS.map((r) => {
                    const active = width === r.w && height === r.h;
                    return (
                      <button
                        key={r.label}
                        type="button"
                        onClick={() => {
                          setWidth(r.w);
                          setHeight(r.h);
                          void commitParamPatch({ width: r.w, height: r.h });
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border ${
                          active
                            ? 'border-[#29B6F6] bg-[#29B6F6]/15 text-[#0284C7] dark:text-[#7DD3FC]'
                            : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {r.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">가로 (W)</label>
                    <input
                      type="number"
                      step={64}
                      value={width}
                      onChange={(e) => setWidth(Number(e.target.value) || 512)}
                      onBlur={() => void commitParamPatch({ width })}
                      className="w-full h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-2.5"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">세로 (H)</label>
                    <input
                      type="number"
                      step={64}
                      value={height}
                      onChange={(e) => setHeight(Number(e.target.value) || 512)}
                      onBlur={() => void commitParamPatch({ height })}
                      className="w-full h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-2.5"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">스텝 (Steps)</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={steps}
                      onChange={(e) => setSteps(Number(e.target.value) || 20)}
                      onBlur={() => void commitParamPatch({ steps })}
                      className="w-full h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-2.5"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">CFG Scale</label>
                    <input
                      type="number"
                      step={0.5}
                      value={cfgScale}
                      onChange={(e) => setCfgScale(Number(e.target.value) || 1)}
                      onBlur={() => void commitParamPatch({ cfgScale })}
                      className="w-full h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-2.5"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">샘플러</label>
                    <select
                      value={sampler}
                      onChange={(e) => {
                        setSampler(e.target.value);
                        void commitParamPatch({ sampler: e.target.value });
                      }}
                      className="w-full h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-2.5"
                    >
                      {SAMPLERS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">스케줄러</label>
                    <select
                      value={scheduler}
                      onChange={(e) => {
                        setScheduler(e.target.value);
                        void commitParamPatch({ scheduler: e.target.value });
                      }}
                      className="w-full h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-2.5"
                    >
                      {SCHEDULERS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">시드 (-1 랜덤)</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={seed}
                        onChange={(e) => setSeed(Number(e.target.value))}
                        onBlur={() => void commitParamPatch({ seed })}
                        className="flex-1 min-w-0 h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-2.5 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setSeed(-1);
                          void commitParamPatch({ seed: -1 });
                        }}
                        className="h-9 w-9 rounded-xl border border-slate-200 dark:border-white/12 flex items-center justify-center shrink-0"
                        title="랜덤 시드"
                      >
                        <Dices className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* img2img Reference Image Picker */}
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      void window.rona?.gallery
                        .pick({ title: 'img2img 원본 이미지 선택' })
                        .then((picked) => {
                          if (picked?.dataUrl) setInitImage(picked.dataUrl);
                        })
                    }
                    className="h-8 px-3 rounded-xl border border-slate-200 dark:border-white/12 flex items-center gap-1.5 font-semibold"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-sky-500" />
                    <span>{initImage ? 'img2img 이미지 변경' : 'img2img 참조 이미지 선택'}</span>
                  </button>
                  {initImage && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-500">Denoise {denoise}</span>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={denoise}
                        style={buildSliderProgressStyle(denoise, 0.1, 1)}
                        onChange={(e) => setDenoise(Number(e.target.value))}
                        className="lana-range-slider w-24"
                      />
                      <button
                        type="button"
                        onClick={() => setInitImage('')}
                        className="text-rose-500 text-[11px] font-semibold"
                      >
                        해제
                      </button>
                    </div>
                  )}
                </div>

                {/* Primary Generate / Cancel Action */}
                {generating ? (
                  <button
                    type="button"
                    onClick={() => void handleCancelGenerate()}
                    className="w-full h-12 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span className="tabular-nums">
                      생성 중단 (
                      <LiveElapsedText
                        active={generating}
                        startedAt={genStartedAt}
                        reportedElapsedMs={progress?.elapsedMs}
                      />
                      )
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#29B6F6] to-[#EC4899] hover:opacity-95 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Lana 이미지 생성하기</span>
                  </button>
                )}
              </section>
            </div>

            {/* Right: Output Preview Stage, Timing Ribbon & Recent Filmstrip */}
            <div className="lg:col-span-5 space-y-4">
              <section className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#131620] p-4 space-y-3 shadow-sm">
                <div className="aspect-[3/4] w-full rounded-xl bg-slate-100 dark:bg-[#0B0D14] border border-slate-200/70 dark:border-white/10 overflow-hidden flex flex-col items-center justify-center relative">
                  {generating && progress?.previewDataUrl ? (
                    <img
                      src={progress.previewDataUrl}
                      alt="Diffusion Preview"
                      className="w-full h-full object-contain opacity-90"
                    />
                  ) : latestResult?.dataUrl ? (
                    <img
                      src={latestResult.dataUrl}
                      alt="Generated Result"
                      className="w-full h-full object-contain"
                    />
                  ) : recentGallery[0]?.dataUrl ? (
                    <img
                      src={recentGallery[0].dataUrl}
                      alt="Latest Gallery"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="text-center space-y-2.5 p-6 text-slate-400">
                      <LanaRibbonMark className="w-20 h-20 mx-auto" />
                      <p className="text-xs">프롬프트를 입력하고 이미지를 생성해 보세요</p>
                    </div>
                  )}

                  {generating && (() => {
                    const liveProg = resolveLanaProgressPresentation(progress, genStartedAt);
                    return (
                      <div className="absolute inset-x-3 bottom-3 rounded-xl bg-slate-950/95 border border-white/15 p-3 text-white space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                          <span className="truncate">{liveProg.phaseLabel}</span>
                          <span className="shrink-0 whitespace-nowrap">
                            {`${liveProg.percent}% · ${liveProg.stageBadge} · `}
                            <LiveElapsedText
                              active={generating}
                              startedAt={genStartedAt}
                              reportedElapsedMs={progress?.elapsedMs}
                            />
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                          <div
                            className="h-full bg-[var(--kora-accent)] transition-[width] duration-200"
                            style={{ width: `${Math.min(99, Math.max(4, liveProg.percent))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Elapsed Time & Stage Timing Summary Badge (hidden while actively generating) */}
                {!generating && latestResult && (
                  <div className="rounded-xl bg-slate-100/90 dark:bg-white/[0.04] px-3 py-2 text-[11px] space-y-1">
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="flex items-center gap-1.5 text-[var(--kora-accent-text)]">
                        <Clock className="w-3.5 h-3.5" />
                        총 소요 시간: {formatSeconds(latestResult.elapsedMs)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSeed(latestResult.seed);
                          void commitParamPatch({ seed: latestResult.seed });
                          void window.rona?.ui.toast(`시드 ${latestResult.seed} 고정됨`);
                        }}
                        className="font-mono text-slate-600 dark:text-slate-300 hover:underline"
                      >
                        Seed {latestResult.seed} 고정
                      </button>
                    </div>
                    {(latestResult.timingSummary ||
                      engineStatus?.sdTimingSummary ||
                      engineStatus?.sdActiveBackend) && (
                      <details className="pt-0.5 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                        <summary className="cursor-pointer select-none font-semibold hover:text-[var(--kora-accent-text)]">
                          상세 타이밍 · 엔진 정보
                        </summary>
                        <div className="mt-1 space-y-0.5 break-words">
                          {engineStatus?.sdActiveBackend && (
                            <p className="font-semibold text-[var(--kora-accent-text)]">
                              {engineStatus.sdActiveBackend}
                            </p>
                          )}
                          {(latestResult.timingSummary || engineStatus?.sdTimingSummary) && (
                            <p>단계별: {latestResult.timingSummary || engineStatus?.sdTimingSummary}</p>
                          )}
                        </div>
                      </details>
                    )}
                  </div>
                )}

                {/* Recent Gallery Strip (collapsed/hidden during active generation) */}
                {!generating && recentGallery.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>최근 생성 보관함</span>
                      <button
                        type="button"
                        onClick={() => void window.rona?.gallery.open()}
                        className="text-[var(--kora-accent-text)] font-semibold"
                      >
                        갤러리에서 보기
                      </button>
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {recentGallery.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() =>
                            setLatestResult({
                              dataUrl: g.dataUrl,
                              seed: g.seed ?? -1,
                              model: g.model || '',
                              backend: g.backend || 'sd',
                              elapsedMs: 0,
                            })
                          }
                          className="w-14 h-14 rounded-xl overflow-hidden border border-slate-200 dark:border-white/12 shrink-0"
                        >
                          <img src={g.dataUrl} alt="" className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: PRESETS & LORA ==================== */}
        {tab === 'presets_lora' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Quality / Style Prompt Presets */}
            <section className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#131620] p-4 space-y-3.5 shadow-sm">
              <div>
                <h2 className="text-sm font-bold">프롬프트 프리셋</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  화풍·품질 선행 태그와 부정 프롬프트를 원탭으로 적용하거나 저장합니다.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder="현재 프롬프트를 새 프리셋으로 저장..."
                  className="flex-1 h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newPresetName.trim()) return;
                    const created: PromptPreset = {
                      id: `preset-${Date.now()}`,
                      name: newPresetName.trim(),
                      prefix: prompt,
                      negative: negativePrompt,
                    };
                    const next = [...presets, created];
                    setPresets(next);
                    setNewPresetName('');
                    void window.rona?.storage.set('lana_presets_v1', next);
                  }}
                  className="h-9 px-3.5 rounded-xl bg-sky-500 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>저장</span>
                </button>
              </div>

              <div className="space-y-2">
                {presets.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{p.name}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPrompt((cur) =>
                              cur.includes(p.prefix) ? cur : `${p.prefix}, ${cur}`
                            );
                            if (p.negative) {
                              setNegativePrompt(p.negative);
                              void commitParamPatch({ negativePrompt: p.negative });
                            }
                            setTab('generate');
                          }}
                          className="h-7 px-2.5 rounded-lg bg-sky-500 text-white text-[11px] font-semibold"
                        >
                          적용
                        </button>
                        {!p.builtin && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = presets.filter((x) => x.id !== p.id);
                              setPresets(next);
                              void window.rona?.storage.set('lana_presets_v1', next);
                            }}
                            className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-500 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 line-clamp-2">
                      {p.prefix}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* LoRA Vault Manager (`rona_vault/sd_models/loras/`) */}
            <section className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#131620] p-4 space-y-3.5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold">LoRA 보관함 · 가중치 · 트리거</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    rona_vault/sd_models/loras 격리 보관함 연동
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePickVaultFileForSlot('loras')}
                  className="h-9 px-3 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-ink)] text-xs font-semibold flex items-center gap-1"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>LoRA 추가</span>
                </button>
              </div>

              {/* Active LoRAs Weight Sliders */}
              {studio?.activeLoras && studio.activeLoras.length > 0 && (
                <div className="space-y-2 pb-2 border-b border-slate-200 dark:border-white/10">
                  <p className="text-[11px] font-bold text-[var(--kora-accent-text)]">활성 LoRA 스택</p>
                  {studio.activeLoras.map((l, idx) => (
                    <div
                      key={l.id || `${l.name}-${idx}`}
                      className="rounded-xl bg-[var(--kora-accent-soft)] border border-[var(--kora-border-hover)] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold truncate">{l.name}</span>
                        <span className="font-mono font-bold text-[var(--kora-accent-text)]">
                          {l.weight.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={2}
                        step={0.05}
                        value={Math.min(2, Math.max(-1, l.weight))}
                        style={buildSliderProgressStyle(l.weight, -1, 2)}
                        onChange={(e) => handleUpdateLoraWeight(idx, Number(e.target.value))}
                        onPointerUp={() => flushPendingLoraSync()}
                        onTouchEnd={() => flushPendingLoraSync()}
                        onKeyUp={() => flushPendingLoraSync()}
                        onBlur={() => flushPendingLoraSync()}
                        className="lana-range-slider w-full"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Vault LoRA List */}
              {vaultLoras.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  보관함에 등록된 LoRA(.safetensors)가 없습니다. [LoRA 추가] 또는 [허브]에서 내려받으세요.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {vaultLoras.map((lf) => {
                    const cleanName = lf.name.replace(/\.(safetensors|ckpt|pt|bin|gguf)$/i, '');
                    const isActive = studio?.activeLoras.some(
                      (a) => a.path === lf.path || a.name === cleanName
                    );
                    const meta =
                      studio?.loraMetadata[lf.path] ||
                      studio?.loraMetadata[lf.name] ||
                      studio?.loraMetadata[cleanName];
                    const triggers = meta?.triggerWords || [];

                    return (
                      <div
                        key={lf.path}
                        className="rounded-xl border border-slate-200/80 dark:border-white/10 p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{cleanName}</p>
                            <p className="text-[10.5px] text-slate-500">
                              {(lf.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                              {meta?.baseModel ? ` · ${meta.baseModel}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLoraTriggerKey(lf.name);
                                setLoraTriggerDraft(triggers.join(', '));
                              }}
                              className="h-7 px-2 rounded-lg border border-slate-200 dark:border-white/12 text-[11px]"
                            >
                              트리거 편집
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleLora(lf)}
                              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold ${
                                isActive
                                  ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-ink)]'
                                  : 'bg-slate-200/80 dark:bg-white/10'
                              }`}
                            >
                              {isActive ? '사용중' : '선택'}
                            </button>
                          </div>
                        </div>

                        {triggers.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {triggers.map((tw) => (
                              <button
                                key={tw}
                                type="button"
                                onClick={() => {
                                  setPrompt((cur) => (cur.includes(tw) ? cur : `${cur}, ${tw}`));
                                  void window.rona?.ui.toast(`트리거 "${tw}" 추가됨`);
                                }}
                                className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-[10.5px] font-mono"
                              >
                                + {tw}
                              </button>
                            ))}
                          </div>
                        )}

                        {editingLoraTriggerKey === lf.name && (
                          <div className="flex items-center gap-1.5 pt-1">
                            <input
                              type="text"
                              value={loraTriggerDraft}
                              onChange={(e) => setLoraTriggerDraft(e.target.value)}
                              placeholder="쉼표로 구분된 트리거 태그..."
                              className="flex-1 h-8 rounded-lg border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-2 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const words = loraTriggerDraft
                                  .split(',')
                                  .map((w) => w.trim())
                                  .filter(Boolean);
                                void window.rona?.models
                                  .saveLoraMeta(lf.name, { triggerWords: words })
                                  .then(() => {
                                    setEditingLoraTriggerKey(null);
                                    return loadStudioAll(false);
                                  });
                              }}
                              className="h-8 px-2.5 rounded-lg bg-[var(--kora-accent)] text-[var(--kora-accent-ink)] text-[11px] font-semibold"
                            >
                              저장
                            </button>
                          </div>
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
          <section className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#131620] p-5 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">이미지 백엔드 & 내장 SD(Hexagon NPU/OpenCL/Vulkan) 가속</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  네이티브 Hexagon NPU · OpenCL · Vulkan 엔진 및 메모리 오프로딩 정책을 제어합니다.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void window.rona?.images.testBackend().then((res) =>
                      setNotice({
                        kind: res.ok ? 'info' : 'error',
                        text: res.message || (res.ok ? '백엔드 연결 정상' : '연결 실패'),
                      })
                    )
                  }
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/12 text-xs font-semibold flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>백엔드 점검</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void window.rona?.models.stopSdEngine().then(() => {
                      setNotice({ kind: 'info', text: '로컬 SD 엔진을 메모리에서 해제했습니다.' });
                      return loadStudioAll(false);
                    })
                  }
                  className="h-9 px-3 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs font-semibold"
                >
                  SD 엔진 언로드
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {backends.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => void commitParamPatch({ imageBackend: b.id })}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    studio?.imageBackend === b.id
                      ? 'border-[#29B6F6] bg-[#29B6F6]/12'
                      : 'border-slate-200 dark:border-white/10'
                  }`}
                >
                  <div className="text-xs font-bold">{b.name}</div>
                  <div className="text-[10.5px] text-slate-500">
                    {b.kind === 'local' ? '온디바이스 네이티브' : '원격 API'}
                  </div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-white/10 text-xs">
              <div className="space-y-1">
                <label className="font-semibold block">네이티브 가속 백엔드</label>
                <select
                  value={studio?.backendAccelerator || 'auto'}
                  onChange={(e) => void commitParamPatch({ backendAccelerator: e.target.value })}
                  className="w-full h-10 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-3"
                >
                  <option value="auto">자동 선택 (Hexagon NPU / Adreno OpenCL / Vulkan)</option>
                  <option value="hexagon">Hexagon NPU 우선 (HTP · OpenCL 폴백)</option>
                  <option value="opencl">OpenCL 우선 (Adreno GPU)</option>
                  <option value="vulkan">Vulkan 우선</option>
                  <option value="cpu">CPU 안전 모드</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold block">VRAM 예산 상한 (MB, 0 = 자동)</label>
                <input
                  type="number"
                  step={256}
                  value={studio?.vramBudgetMb || 0}
                  onChange={(e) =>
                    void commitParamPatch({ vramBudgetMb: Number(e.target.value) || 0 })
                  }
                  className="w-full h-10 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-3"
                />
              </div>
            </div>

            {studio?.hasHexagon !== false &&
              ['auto', 'default', 'hexagon', 'npu'].includes((studio?.backendAccelerator || 'auto').toLowerCase()) && (() => {
                const availableHtp =
                  studio?.detectedHtpDevices && studio.detectedHtpDevices.length > 0
                    ? studio.detectedHtpDevices
                    : ['HTP0', 'HTP1', 'HTP2', 'HTP3'];
                const selectedTokens = (studio?.hexagonDevices || '')
                  .toUpperCase()
                  .split(/[,&+\s]+/)
                  .filter((t) => /^HTP[0-3]$/.test(t));
                const activeHtp = selectedTokens.length > 0 ? selectedTokens : [availableHtp[0] || 'HTP0'];
                const toggleHtp = (dev: string) => {
                  const has = activeHtp.includes(dev);
                  const next = has
                    ? activeHtp.filter((d) => d !== dev)
                    : [...activeHtp, dev].sort();
                  const finalList = next.length > 0 ? next : [availableHtp[0] || 'HTP0'];
                  void commitParamPatch({ hexagonDevices: finalList.join(',') });
                };
                return (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-white/10 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">Hexagon NPU 장치 (HTP0~HTP3)</span>
                      <span className="text-[10.5px] text-slate-500">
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
                            onClick={() => toggleHtp(dev)}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
                              isSel
                                ? 'bg-[#29B6F6] border-[#29B6F6] text-white'
                                : 'border-slate-200 dark:border-white/12 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {dev}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      안전 기본값은 HTP0 단일 세션이며, 멀티 HTP 또는 HTP 초기화 실패 시 HTP0 → Adreno OpenCL로 자동 폴백됩니다.
                    </p>
                  </div>
                );
              })()}

            <div className="space-y-2 pt-1">
              {(
                [
                  { key: 'vaeTiling', label: 'VAE 타일링 (고해상도 OOM 방지)' },
                  { key: 'flashAttn', label: 'Flash Attention 가속' },
                  { key: 'offloadParamsToCpu', label: '가중치 CPU 오프로딩' },
                  { key: 'keepClipOnCpu', label: '텍스트 인코더(CLIP/T5) CPU 유지' },
                  { key: 'keepVaeOnCpu', label: 'VAE 디코더 CPU 유지' },
                ] as const
              ).map((item) => {
                const curVal = (studio?.[item.key] as string) || 'default';
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-white/5 last:border-0"
                  >
                    <span className="text-xs font-medium">{item.label}</span>
                    <div className="inline-flex rounded-xl p-0.5 bg-slate-200/70 dark:bg-white/10">
                      {TRI_STATES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => void commitParamPatch({ [item.key]: t.id })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                            curVal === t.id
                              ? 'bg-[#29B6F6] text-white'
                              : 'text-slate-600 dark:text-slate-300'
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
          </section>
        )}
      </div>

      {/* Model Picker & Vault Registration Sheet */}
      {modelPickerOpen && (
        <div
          className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 ${
            generating ? 'bg-black/80' : 'bg-black/65 backdrop-blur-sm'
          }`}
        >
          <div className="w-full sm:max-w-lg max-h-[86dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141720] border border-slate-200 dark:border-white/12 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Lana 로컬 SD 모델 선택 · 등록</h2>
              <button type="button" onClick={() => setModelPickerOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {(studio?.models || []).map((m) => {
                const isSel = m.id === selectedModel?.id && studio?.imageBackend === 'sd';
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                      isSel
                        ? 'border-[#29B6F6] bg-[#29B6F6]/10'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{m.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {m.kind.toUpperCase()} {m.weightType ? `· ${m.weightType}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void window.rona?.models.selectSdModel(m.id).then((snap) => {
                            setStudio(snap);
                            setModelPickerOpen(false);
                          })
                        }
                        className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1 ${
                          isSel
                            ? 'bg-[#29B6F6] text-white'
                            : 'border border-slate-200 dark:border-white/12'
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
                        className="h-8 w-8 rounded-lg text-slate-400 hover:text-rose-500 flex items-center justify-center"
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
              <p className="font-bold">기기에서 새 모델 추가 (rona_vault/sd_models 격리)</p>
              <div className="grid grid-cols-2 gap-2">
                {(['checkpoint', 'dit'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setAddingModelKind(k)}
                    className={`h-9 rounded-xl border font-semibold ${
                      addingModelKind === k
                        ? 'border-[#29B6F6] bg-[#29B6F6]/15 text-[#0284C7] dark:text-sky-300'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {k === 'checkpoint' ? '단일 Checkpoint (SD1.5/SDXL)' : '분리형 DiT (Flux/SD3/Qwen)'}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={newModelName}
                onChange={(e) => setNewModelName(e.target.value)}
                placeholder="표시할 모델 이름 (비워두면 파일명 사용)"
                className="w-full h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-3"
              />

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={newModelPath}
                  placeholder="메인 모델 파일 (.safetensors / .gguf)"
                  className="flex-1 h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-3 font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() =>
                    void handlePickVaultFileForSlot('checkpoints', (p, n) => {
                      setNewModelPath(p);
                      if (!newModelName) setNewModelName(n.replace(/\.(safetensors|gguf|ckpt)$/i, ''));
                    })
                  }
                  className="h-9 px-3 rounded-xl bg-slate-200 dark:bg-white/10 font-semibold shrink-0"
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
                  className="flex-1 h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-3 font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => void handlePickVaultFileForSlot('vae', (p) => setNewVaePath(p))}
                  className="h-9 px-3 rounded-xl bg-slate-200 dark:bg-white/10 font-semibold shrink-0"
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
                      className="flex-1 h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-3 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void handlePickVaultFileForSlot('encoders', (p) => setNewT5Path(p))
                      }
                      className="h-9 px-3 rounded-xl bg-slate-200 dark:bg-white/10 font-semibold shrink-0"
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
                      className="flex-1 h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0F1219] px-3 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void handlePickVaultFileForSlot('encoders', (p) => setNewClipLPath(p))
                      }
                      className="h-9 px-3 rounded-xl bg-slate-200 dark:bg-white/10 font-semibold shrink-0"
                    >
                      CLIP-L
                    </button>
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={() => void handleSaveNewSdModel()}
                className="w-full h-10 rounded-xl bg-[#29B6F6] hover:bg-[#0284C7] text-white font-bold"
              >
                모델 등록 및 활성화
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
