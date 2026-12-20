import React from 'react';
import { AlertTriangle, Check, Download, Search, Sparkles } from 'lucide-react';
import type {
  RonaVideoBackendCapability,
  RonaVideoExecutionMode,
  RonaVideoRecommendedModel,
} from '../rona-sdk';
import { resolveVideoModelInstallInfo } from '../data/videoModels';

interface VideoModelRecommendationsProps {
  models: ReadonlyArray<RonaVideoRecommendedModel>;
  execMode: RonaVideoExecutionMode;
  capability?: RonaVideoBackendCapability | null;
  specWarningEnabled: boolean;
  installingModelKey?: string | null;
  headingOverride?: string;
  onFindInModelHub: (item: RonaVideoRecommendedModel) => void;
  onInstallBundle?: (item: RonaVideoRecommendedModel) => void;
}

export const VideoModelRecommendations: React.FC<VideoModelRecommendationsProps> = ({
  models,
  execMode,
  capability,
  specWarningEnabled,
  installingModelKey,
  headingOverride,
  onFindInModelHub,
  onInstallBundle,
}) => {
  if (models.length === 0) return null;

  return (
    <div
      className="pt-2.5 border-t border-slate-200/70 dark:border-white/10 space-y-2.5 min-w-0"
      data-testid="video-model-recommendations"
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-[#29B6F6] dark:text-[#F472B6] shrink-0" />
            <span className="truncate">{headingOverride || '추천 영상 모델'}</span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words mt-0.5">
            {execMode === 'local'
              ? '필수 구성품이 모두 준비된 모델은 내려받은 직후 바로 생성할 수 있습니다.'
              : 'PC 서버에 감지된 영상 모델이 없습니다. 아래 공개 저장소를 모델허브에서 확인해 보세요.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
        {models.map((item) => {
          const isOfficialBf16 = item.id === 'neodragon-official-bf16';
          const installInfo = !isOfficialBf16
            ? resolveVideoModelInstallInfo(item.modelKey, execMode, capability)
            : null;
          const canOneClick =
            execMode === 'local' &&
            !isOfficialBf16 &&
            Boolean(onInstallBundle) &&
            (item.directBundleDownloadable ?? installInfo?.directBundleDownloadable);
          const busy = installingModelKey === item.modelKey;
          const state = installInfo?.state || 'not_installed';
          const missingCount = installInfo?.missingComponents.length || 0;

          return (
            <article
              key={item.id}
              data-testid={`video-rec-card-${item.id}`}
              className="rounded-xl border border-slate-200/90 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] p-3 flex flex-col justify-between gap-2.5 min-w-0"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </h4>
                    <p className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 break-all mt-0.5">
                      {item.repoId}
                    </p>
                  </div>
                  {installInfo && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0 whitespace-nowrap ${
                        state === 'installed'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : state === 'partial'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-slate-500/12 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {state === 'installed'
                        ? '설치됨'
                        : state === 'partial'
                          ? '일부 누락'
                          : '미설치'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1 min-w-0">
                  <span className="px-1.5 py-0.5 rounded-md bg-[#29B6F6]/14 text-[#0284C7] dark:bg-[#F472B6]/16 dark:text-[#F472B6] text-[10px] font-semibold whitespace-nowrap">
                    {item.taskBadge}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap ${
                      item.envTier === 'mobile_local'
                        ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {item.envBadge}
                  </span>
                  {item.isGguf && (
                    <span className="px-1.5 py-0.5 rounded-md bg-slate-500/12 text-slate-700 dark:text-slate-300 text-[10px] font-semibold whitespace-nowrap">
                      GGUF
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                  {item.summary}
                </p>

                {state === 'partial' && installInfo && installInfo.missingComponents.length > 0 && (
                  <p className="text-[10.5px] text-amber-700 dark:text-amber-300 break-words">
                    누락: {installInfo.missingComponents.slice(0, 3).join(', ')}
                    {installInfo.missingComponents.length > 3
                      ? ` 외 ${installInfo.missingComponents.length - 3}개`
                      : ''}
                  </p>
                )}

                {specWarningEnabled && (
                  <div
                    data-testid={`video-rec-caution-${item.id}`}
                    className="rounded-lg bg-amber-500/10 border border-amber-500/25 px-2.5 py-1.5 text-[10.5px] text-amber-900 dark:text-amber-200 leading-relaxed break-words flex items-start gap-1.5 min-w-0"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold block">{item.approxSizeLabel}</span>
                      <span>{item.specCaution}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className={`grid gap-1.5 min-w-0 ${canOneClick ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {canOneClick && (
                  <button
                    type="button"
                    disabled={state === 'installed' || busy}
                    data-testid={`video-rec-bundle-btn-${item.id}`}
                    onClick={() => onInstallBundle?.(item)}
                    className={`h-9 w-full px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors disabled:opacity-65 ${
                      state === 'installed'
                        ? 'border border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'bg-[#29B6F6] hover:bg-[#0EA5E9] text-white dark:bg-[#F472B6] dark:hover:bg-[#EC4899] dark:text-[#1F0714]'
                    }`}
                  >
                    {state === 'installed' ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">설치됨</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {busy
                            ? '추가 중…'
                            : state === 'partial'
                              ? missingCount > 0
                                ? `누락 ${missingCount}개 받기`
                                : '누락 받기'
                              : '필수 묶음 받기'}
                        </span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onFindInModelHub(item)}
                  className="h-9 w-full px-2.5 rounded-xl border border-[#29B6F6]/45 bg-[#29B6F6]/12 hover:bg-[#29B6F6]/20 text-[#0284C7] dark:border-[#F472B6]/45 dark:bg-[#F472B6]/14 dark:hover:bg-[#F472B6]/24 dark:text-[#F472B6] text-xs font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors"
                >
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">모델허브</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
