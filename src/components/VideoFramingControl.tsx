import React, { useRef, useState } from 'react';
import {
  Crop,
  Image as ImageIcon,
  Maximize2,
  Move,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import type { RonaVideoFramingConfig, RonaVideoFramingMode } from '../rona-sdk';

export interface VideoFramingState extends RonaVideoFramingConfig {
  fitMode: RonaVideoFramingMode;
  padColor: string;
  panX: number;
  panY: number;
  zoom: number;
  sourceWidth: number;
  sourceHeight: number;
}

export const DEFAULT_VIDEO_FRAMING: VideoFramingState = {
  fitMode: 'contain_pad',
  padColor: '#000000',
  panX: 0,
  panY: 0,
  zoom: 1,
  sourceWidth: 0,
  sourceHeight: 0,
};

const PAD_COLOR_OPTIONS = [
  { id: '#000000', label: '검정' },
  { id: '#181B24', label: '다크' },
  { id: '#FFFFFF', label: '흰색' },
] as const;

/** 참조 이미지 비율에 맞춰 16의 배수 출력 해상도를 계산합니다. */
export function computeMatchedVideoDimensions(
  sourceWidth: number,
  sourceHeight: number,
  targetLongEdge = 832
): { width: number; height: number } {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { width: 832, height: 480 };
  }
  const round16 = (v: number) => Math.max(256, Math.min(1280, Math.round(v / 16) * 16));
  const ratio = sourceWidth / sourceHeight;
  if (ratio >= 1) {
    const width = round16(targetLongEdge);
    const height = round16(width / ratio);
    return { width, height };
  }
  const height = round16(targetLongEdge);
  const width = round16(height * ratio);
  return { width, height };
}

/**
 * 선택한 I2V 3종 프레이밍(여백 포함 / 이동·확대 크롭 / 원본 비율 맞춤)을
 * 실제 출력 해상도의 캔버스 이미지(PNG data URL)로 렌더링합니다.
 */
export async function renderFramedInitImage(
  imageDataUrl: string,
  targetWidth: number,
  targetHeight: number,
  framing: VideoFramingState
): Promise<{ dataUrl: string; width: number; height: number }> {
  const safeW = Math.max(256, Math.round((targetWidth || 832) / 16) * 16);
  const safeH = Math.max(256, Math.round((targetHeight || 480) / 16) * 16);
  if (typeof document === 'undefined' || !imageDataUrl) {
    return { dataUrl: imageDataUrl, width: safeW, height: safeH };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    if (/^https?:\/\//i.test(imageDataUrl)) {
      el.crossOrigin = 'anonymous';
    }
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(new Error('참조 이미지를 불러오지 못했습니다. PNG, JPG 또는 WebP 이미지를 다시 선택해 주세요.'));
    el.src = imageDataUrl;
  });

  const srcW = img.naturalWidth || framing.sourceWidth || 0;
  const srcH = img.naturalHeight || framing.sourceHeight || 0;
  if (srcW <= 0 || srcH <= 0) {
    throw new Error('참조 이미지 크기를 확인할 수 없습니다. 다른 이미지를 선택해 주세요.');
  }

  let outW = safeW;
  let outH = safeH;
  if (framing.fitMode === 'match_source') {
    const matched = computeMatchedVideoDimensions(srcW, srcH, Math.max(safeW, safeH));
    outW = matched.width;
    outH = matched.height;
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: imageDataUrl, width: outW, height: outH };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (framing.fitMode === 'contain_pad') {
    ctx.fillStyle = framing.padColor || '#000000';
    ctx.fillRect(0, 0, outW, outH);
    const scale = Math.min(outW / srcW, outH / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const dx = (outW - drawW) / 2;
    const dy = (outH - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);
  } else if (framing.fitMode === 'crop_frame') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, outW, outH);
    const baseScale = Math.max(outW / srcW, outH / srcH);
    const zoom = clamp(framing.zoom || 1, 1, 3);
    const effScale = baseScale * zoom;
    const drawW = srcW * effScale;
    const drawH = srcH * effScale;
    // Matches CSS object-position: (50 - pan * 50)% and transform-origin
    const anchorX = clamp(0.5 - (framing.panX || 0) * 0.5, 0, 1);
    const anchorY = clamp(0.5 - (framing.panY || 0) * 0.5, 0, 1);
    const dx = (outW - drawW) * anchorX;
    const dy = (outH - drawH) * anchorY;
    ctx.drawImage(img, dx, dy, drawW, drawH);
  } else {
    // match_source: output canvas already matches source aspect ratio (16-aligned)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);
  }

  try {
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width: outW,
      height: outH,
    };
  } catch {
    if (imageDataUrl.startsWith('data:image/')) {
      return { dataUrl: imageDataUrl, width: outW, height: outH };
    }
    throw new Error('참조 이미지를 변환하지 못했습니다. 기기 파일로 다시 선택해 주세요.');
  }
}

const MAX_INIT_IMAGE_EDGE = 2048;
const IMAGE_FILE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;

export async function readAndNormalizeImageFile(
  file: File
): Promise<{ dataUrl: string; width: number; height: number }> {
  const mime = (file.type || '').toLowerCase();
  if (mime && !mime.startsWith('image/') && !IMAGE_FILE_EXT_RE.test(file.name || '')) {
    throw new Error('이미지 파일만 선택할 수 있습니다.');
  }
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('선택한 이미지 파일을 읽지 못했습니다.'));
        return;
      }
      resolve(result);
    };
    reader.onerror = () =>
      reject(new Error('이미지 파일을 읽는 중 오류가 발생했습니다. 파일 접근 권한을 확인해 주세요.'));
    reader.onabort = () => reject(new Error('이미지 파일 읽기가 중단되었습니다.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(new Error('지원하지 않는 이미지 형식이거나 파일이 손상되었습니다. PNG, JPG 또는 WebP 이미지를 선택해 주세요.'));
    el.src = rawDataUrl;
  });

  const natW = img.naturalWidth || 0;
  const natH = img.naturalHeight || 0;
  if (natW <= 0 || natH <= 0) {
    throw new Error('이미지 크기를 확인할 수 없습니다. 다른 이미지를 선택해 주세요.');
  }

  if (natW <= MAX_INIT_IMAGE_EDGE && natH <= MAX_INIT_IMAGE_EDGE && rawDataUrl.startsWith('data:image/')) {
    return { dataUrl: rawDataUrl, width: natW, height: natH };
  }

  const scale = Math.min(1, MAX_INIT_IMAGE_EDGE / Math.max(natW, natH));
  const outW = Math.max(1, Math.round(natW * scale));
  const outH = Math.max(1, Math.round(natH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: rawDataUrl, width: natW, height: natH };
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, outW, outH);
  try {
    const usePng = mime === 'image/png' || mime === 'image/webp';
    const dataUrl = usePng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92);
    return { dataUrl, width: outW, height: outH };
  } catch {
    return { dataUrl: rawDataUrl, width: natW, height: natH };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function formatRatioBadge(w: number, h: number): string {
  if (w <= 0 || h <= 0) return '';
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const g = gcd(Math.round(w), Math.round(h)) || 1;
  const rw = Math.round(w / g);
  const rh = Math.round(h / g);
  if (rw <= 24 && rh <= 24) return `${rw}:${rh}`;
  return `${(w / h).toFixed(2)}:1`;
}

interface VideoFramingPreviewProps {
  imageDataUrl: string;
  outputWidth: number;
  outputHeight: number;
  framing: VideoFramingState;
  reverseCropAuto?: boolean;
  onChangeFraming: (next: VideoFramingState) => void;
}

export const VideoFramingLivePreview: React.FC<VideoFramingPreviewProps> = ({
  imageDataUrl,
  outputWidth,
  outputHeight,
  framing,
  reverseCropAuto = false,
  onChangeFraming,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    basePanX: number;
    basePanY: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  const safeW = Math.max(16, outputWidth || 832);
  const safeH = Math.max(16, outputHeight || 480);
  const isCrop = framing.fitMode === 'crop_frame';
  const isAutoReverseCrop = reverseCropAuto && !isCrop;
  const isPad = framing.fitMode === 'contain_pad' && !isAutoReverseCrop;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isCrop) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      basePanX: framing.panX,
      basePanY: framing.panY,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const box = containerRef.current;
    if (!drag || !box || !isCrop || drag.pointerId !== e.pointerId) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = ((e.clientX - drag.startX) / rect.width) * 2;
    const dy = ((e.clientY - drag.startY) / rect.height) * 2;
    onChangeFraming({
      ...framing,
      panX: Number(clamp(drag.basePanX + dx, -1, 1).toFixed(2)),
      panY: Number(clamp(drag.basePanY + dy, -1, 1).toFixed(2)),
    });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  };

  const modeBadge = isAutoReverseCrop
    ? '원본 비율 유지 · 여백 자동 제거'
    : isPad
      ? '여백 포함'
      : isCrop
        ? `크롭 · ${framing.zoom.toFixed(2)}x`
        : '원본 비율 맞춤';

  const posX = 50 - framing.panX * 50;
  const posY = 50 - framing.panY * 50;

  return (
    <div className="space-y-2 min-w-0">
      <div className="flex items-center justify-between gap-2 text-[12px] min-w-0">
        <span className="font-semibold text-[#0EA5E9] dark:text-[#F472B6] truncate">
          실시간 구도 미리보기 · {modeBadge}
        </span>
        <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
          {safeW}×{safeH} ({formatRatioBadge(safeW, safeH)})
        </span>
      </div>

      <div className="w-full rounded-xl bg-slate-900/[0.06] dark:bg-black/40 p-2 flex items-center justify-center">
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          style={{
            aspectRatio: `${safeW} / ${safeH}`,
            width: safeH > safeW ? 'auto' : '100%',
            height: safeH > safeW ? '300px' : 'auto',
            maxWidth: '100%',
            maxHeight: '300px',
            backgroundColor: isPad ? framing.padColor : '#0F1117',
          }}
          className={`relative mx-auto rounded-lg overflow-hidden border border-[var(--kora-accent)]/45 select-none ${
            isCrop ? (dragging ? 'cursor-grabbing touch-none' : 'cursor-grab touch-none') : ''
          }`}
        >
          {isPad ? (
            <img
              src={imageDataUrl}
              alt="참조 이미지 여백 포함 미리보기"
              draggable={false}
              className="w-full h-full object-contain"
            />
          ) : isCrop ? (
            <img
              src={imageDataUrl}
              alt="참조 이미지 크롭 미리보기"
              draggable={false}
              style={{
                objectPosition: `${clamp(posX, 0, 100)}% ${clamp(posY, 0, 100)}%`,
                transform: `scale(${clamp(framing.zoom, 1, 3)})`,
                transformOrigin: `${clamp(posX, 0, 100)}% ${clamp(posY, 0, 100)}%`,
              }}
              className="w-full h-full object-cover transition-transform duration-75"
            />
          ) : (
            <img
              src={imageDataUrl}
              alt="참조 이미지 원본 비율 미리보기"
              draggable={false}
              className="w-full h-full object-contain"
            />
          )}

          {isCrop && (
            <>
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-35">
                <div className="border-r border-b border-white/60" />
                <div className="border-r border-b border-white/60" />
                <div className="border-b border-white/60" />
                <div className="border-r border-b border-white/60" />
                <div className="border-r border-b border-white/60" />
                <div className="border-b border-white/60" />
                <div className="border-r border-white/60" />
                <div className="border-r border-white/60" />
                <div />
              </div>
              <span className="pointer-events-none absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-black/70 text-[12px] font-semibold text-white flex items-center gap-1">
                <Move className="w-3 h-3" />
                드래그해 위치 조정
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface VideoFramingControlProps {
  imageDataUrl: string;
  outputWidth: number;
  outputHeight: number;
  internalWidth?: number;
  internalHeight?: number;
  reverseCropAuto?: boolean;
  framing: VideoFramingState;
  onPickFromGallery: () => void;
  onSelectImageDataUrl: (dataUrl: string, dims: { width: number; height: number }) => void;
  onClearImage: () => void;
  onChangeFraming: (next: VideoFramingState) => void;
  onApplyMatchedDimensions: (dims: { width: number; height: number }) => void;
  onError?: (message: string) => void;
}

export const VideoFramingControl: React.FC<VideoFramingControlProps> = ({
  imageDataUrl,
  outputWidth,
  outputHeight,
  internalWidth,
  internalHeight,
  reverseCropAuto = false,
  framing,
  onPickFromGallery,
  onSelectImageDataUrl,
  onClearImage,
  onChangeFraming,
  onApplyMatchedDimensions,
  onError,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleSelectedFile = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      const normalized = await readAndNormalizeImageFile(file);
      onSelectImageDataUrl(normalized.dataUrl, {
        width: normalized.width,
        height: normalized.height,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : '참조 이미지를 불러오지 못했습니다. 다른 이미지를 선택해 주세요.';
      onError?.(msg);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    void handleSelectedFile(file).finally(() => {
      try {
        input.value = '';
      } catch {
        // Ignore
      }
    });
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      void handleSelectedFile(file);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleSelectedFile(file);
          return;
        }
      }
    }
  };

  const handleSelectFitMode = (fitMode: RonaVideoFramingMode) => {
    const next: VideoFramingState = {
      ...framing,
      fitMode,
    };
    onChangeFraming(next);
    if (!reverseCropAuto && fitMode === 'match_source' && framing.sourceWidth > 0 && framing.sourceHeight > 0) {
      onApplyMatchedDimensions(
        computeMatchedVideoDimensions(framing.sourceWidth, framing.sourceHeight)
      );
    }
  };

  const framingModes: Array<{
    id: RonaVideoFramingMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'contain_pad', label: '여백 포함', icon: Maximize2 },
    { id: 'crop_frame', label: '이동·확대', icon: Crop },
    { id: 'match_source', label: '비율 맞춤', icon: ImageIcon },
  ];

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      onPaste={handlePaste}
      data-testid="video-framing-control"
      className={`rounded-xl border bg-[#FFFFFF] dark:bg-[#0F1117] p-3 space-y-3 min-w-0 transition-colors ${
        dragOver
          ? 'border-[#29B6F6] dark:border-[#F472B6] ring-2 ring-[#29B6F6]/25 dark:ring-[#F472B6]/25'
          : 'border-slate-200/80 dark:border-white/10'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <p className="text-xs font-bold truncate">참조 이미지 프레이밍</p>
          <p className="text-[12px] text-slate-500 dark:text-slate-400">
            원본 이미지가 임의로 잘리지 않도록 구도를 선택하세요.
          </p>
        </div>
        {imageDataUrl && (
          <button
            type="button"
            onClick={onClearImage}
            className="h-8 px-2.5 rounded-lg text-[12px] font-semibold text-[#FB7185] hover:bg-[#FB7185]/10 inline-flex items-center gap-1 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            제거
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onPickFromGallery}
          className="h-9 px-3 rounded-xl border border-[#29B6F6]/45 dark:border-[#F472B6]/45 bg-[#F4F9FD] dark:bg-[#181B24] hover:border-[#0EA5E9] dark:hover:border-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1.5 min-w-0 transition-colors"
        >
          <ImageIcon className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
          <span className="truncate">{imageDataUrl ? '갤러리에서 변경' : '갤러리에서 선택'}</span>
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/12 bg-[#F4F9FD] dark:bg-[#181B24] hover:border-[#29B6F6] dark:hover:border-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1.5 min-w-0 transition-colors"
        >
          <Upload className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
          <span className="truncate">기기 파일 열기</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          data-testid="video-init-file-input"
          onChange={handleFileChange}
          className="sr-only"
        />
      </div>

      {imageDataUrl && (
        <div className="space-y-3 pt-1">
          {framing.sourceWidth > 0 && framing.sourceHeight > 0 && (
            <div className="flex items-center justify-between gap-2 text-[12px] text-slate-500 dark:text-slate-400">
              <span>원본 크기</span>
              <span className="font-mono tabular-nums">
                {framing.sourceWidth}×{framing.sourceHeight} ({formatRatioBadge(framing.sourceWidth, framing.sourceHeight)})
              </span>
            </div>
          )}

          {/* 3 Framing Modes */}
          <div className="grid grid-cols-3 gap-1.5">
            {framingModes.map(({ id, label, icon: Icon }) => {
              const active = framing.fitMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectFitMode(id)}
                  className={`h-9 px-2 rounded-xl border text-[12px] font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors ${
                    active
                      ? 'border-[#29B6F6] bg-[#29B6F6]/15 text-[#0EA5E9] dark:border-[#F472B6] dark:bg-[#F472B6]/18 dark:text-[#F472B6]'
                      : 'border-slate-200 dark:border-white/12 bg-[#F4F9FD] dark:bg-[#181B24] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>

          {framing.fitMode === 'contain_pad' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="text-slate-500 dark:text-slate-400 break-words">
                  {reverseCropAuto
                    ? `내부 추론 ${internalWidth ?? 512}×${internalHeight ?? 320} → 생성 후 역크롭 출력 ${outputWidth}×${outputHeight} (${formatRatioBadge(outputWidth, outputHeight)})로 여백 없이 저장됩니다.`
                    : '원본 비율을 유지하고 남는 영역을 여백으로 채웁니다.'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {PAD_COLOR_OPTIONS.map((opt) => {
                  const active = framing.padColor === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeFraming({ ...framing, padColor: opt.id })}
                      className={`h-8 px-2 rounded-lg border text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? 'border-[#29B6F6] bg-[#29B6F6]/14 text-[#0EA5E9] dark:border-[#F472B6] dark:bg-[#F472B6]/16 dark:text-[#F472B6]'
                          : 'border-slate-200 dark:border-white/12 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-slate-400/50 shrink-0"
                        style={{ backgroundColor: opt.id }}
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {framing.fitMode === 'crop_frame' && (
            <div className="space-y-2 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  확대 배율 ({framing.zoom.toFixed(2)}x)
                </span>
                <button
                  type="button"
                  onClick={() => onChangeFraming({ ...framing, panX: 0, panY: 0, zoom: 1 })}
                  className="h-7 px-2 rounded-lg border border-slate-200 dark:border-white/12 text-[12px] font-semibold inline-flex items-center gap-1 hover:border-[#29B6F6] dark:hover:border-[#F472B6]"
                >
                  <RotateCcw className="w-3 h-3" />
                  초기화
                </button>
              </div>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={framing.zoom}
                aria-label="확대 배율"
                style={
                  {
                    '--lana-slider-progress': `${Math.round(((clamp(framing.zoom, 1, 3) - 1) / 2) * 100)}%`,
                  } as React.CSSProperties
                }
                onChange={(e) =>
                  onChangeFraming({ ...framing, zoom: Number(e.target.value) })
                }
                className="lana-range-slider w-full"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[12px] text-slate-500 dark:text-slate-400">
                    <span>좌우 이동</span>
                    <span className="font-mono tabular-nums">{Math.round(framing.panX * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={framing.panX}
                    aria-label="좌우 이동"
                    style={
                      {
                        '--lana-slider-progress': `${Math.round(((clamp(framing.panX, -1, 1) + 1) / 2) * 100)}%`,
                      } as React.CSSProperties
                    }
                    onChange={(e) =>
                      onChangeFraming({ ...framing, panX: Number(e.target.value) })
                    }
                    className="lana-range-slider w-full"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[12px] text-slate-500 dark:text-slate-400">
                    <span>상하 이동</span>
                    <span className="font-mono tabular-nums">{Math.round(framing.panY * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={framing.panY}
                    aria-label="상하 이동"
                    style={
                      {
                        '--lana-slider-progress': `${Math.round(((clamp(framing.panY, -1, 1) + 1) / 2) * 100)}%`,
                      } as React.CSSProperties
                    }
                    onChange={(e) =>
                      onChangeFraming({ ...framing, panY: Number(e.target.value) })
                    }
                    className="lana-range-slider w-full"
                  />
                </div>
              </div>
            </div>
          )}

          {framing.fitMode === 'match_source' && (
            <div className="rounded-lg bg-[#29B6F6]/10 dark:bg-[#F472B6]/10 border border-[#29B6F6]/30 dark:border-[#F472B6]/30 px-3 py-2 text-[12px] flex items-center justify-between gap-2 min-w-0">
              <span className="min-w-0 break-words">
                {reverseCropAuto
                  ? `내부 추론 ${internalWidth ?? 512}×${internalHeight ?? 320} → 역크롭 출력 ${outputWidth}×${outputHeight} (${formatRatioBadge(outputWidth, outputHeight)})로 참조 이미지 비율을 유지합니다.`
                  : `출력 영상 비율을 참조 이미지에 자동으로 맞췄습니다 (${outputWidth}×${outputHeight} · ${formatRatioBadge(outputWidth, outputHeight)}).`}
              </span>
              {!reverseCropAuto && framing.sourceWidth > 0 && framing.sourceHeight > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onApplyMatchedDimensions(
                      computeMatchedVideoDimensions(framing.sourceWidth, framing.sourceHeight)
                    )
                  }
                  className="h-7 px-2 rounded-lg border border-current/25 text-[12px] font-semibold shrink-0 whitespace-nowrap"
                >
                  다시 맞춤
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
