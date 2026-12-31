import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Plus, Trash2, Wand2, X } from 'lucide-react';
import type { RonaTagSuggestion } from '../rona-sdk';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  addPrefixPreset,
  deletePrefixPreset,
  type LanaPrefixPreset,
} from '../utils/promptStateStore';

export interface LanaPromptDraftValues {
  prompt: string;
  negativePrompt: string;
  promptPrefixId: string;
  promptPrefixText: string;
}

export interface LanaPromptComposerProps {
  externalPrompt: string;
  externalNegativePrompt: string;
  externalPrefixId: string;
  externalPrefixText: string;
  cfgScale?: number;
  syncVersion: number;
  prefixPresets: LanaPrefixPreset[];
  cardSurfaceCls: string;
  inputSurfaceCls: string;
  onDraftChange: (
    next: LanaPromptDraftValues,
    changedField: 'prompt' | 'negativePrompt' | 'prefix'
  ) => void;
  onCommitPromptField: (
    next: LanaPromptDraftValues,
    patch: Partial<LanaPromptDraftValues>
  ) => void;
  onPersistPrefixPresets: (nextPresets: LanaPrefixPreset[]) => void;
  onNoticeError: (text: string) => void;
}

export const LanaPromptComposer: React.FC<LanaPromptComposerProps> = React.memo(
  ({
    externalPrompt,
    externalNegativePrompt,
    externalPrefixId,
    externalPrefixText,
    cfgScale,
    syncVersion,
    prefixPresets,
    cardSurfaceCls,
    inputSurfaceCls,
    onDraftChange,
    onCommitPromptField,
    onPersistPrefixPresets,
    onNoticeError,
  }) => {
    const [prompt, setPrompt] = useState(externalPrompt);
    const [negativePrompt, setNegativePrompt] = useState(externalNegativePrompt);
    const [promptPrefixId, setPromptPrefixId] = useState(externalPrefixId);
    const [promptPrefixText, setPromptPrefixText] = useState(externalPrefixText);
    const [prefixPresetSaveOpen, setPrefixPresetSaveOpen] = useState(false);
    const [prefixPresetDraftLabel, setPrefixPresetDraftLabel] = useState('');
    const [tagSuggestions, setTagSuggestions] = useState<RonaTagSuggestion[]>([]);
    const [refining, setRefining] = useState(false);

    const lastSyncVersionRef = useRef(syncVersion);
    useEffect(() => {
      if (lastSyncVersionRef.current !== syncVersion) {
        lastSyncVersionRef.current = syncVersion;
        setPrompt(externalPrompt);
        setNegativePrompt(externalNegativePrompt);
        setPromptPrefixId(externalPrefixId);
        setPromptPrefixText(externalPrefixText);
      }
    }, [
      syncVersion,
      externalPrompt,
      externalNegativePrompt,
      externalPrefixId,
      externalPrefixText,
    ]);

    const debouncedPrompt = useDebouncedValue(prompt, 100);
    const lastTagToken = useMemo(() => {
      const lastSeg = (debouncedPrompt.split(',').pop() || '').trim();
      return lastSeg.length >= 2 ? lastSeg : '';
    }, [debouncedPrompt]);

    // Korean Danbooru tag autocomplete for last comma-separated token (debounced 100ms + memoized)
    useEffect(() => {
      if (!window.rona || !lastTagToken) {
        setTagSuggestions((prev) => (prev.length === 0 ? prev : []));
        return;
      }
      let cancelled = false;
      void window.rona.images
        .searchTags(lastTagToken, 10)
        .then((res) => {
          if (!cancelled) setTagSuggestions(res || []);
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, [lastTagToken]);

    const visibleTagSuggestions = useMemo(() => {
      if (tagSuggestions.length === 0) return [];
      const seen = new Set<string>();
      return tagSuggestions.filter((item) => {
        if (!item?.tag || seen.has(item.tag)) return false;
        seen.add(item.tag);
        return true;
      });
    }, [tagSuggestions]);

    const handleApplyTagSuggestion = useCallback(
      (tag: string) => {
        const parts = prompt.split(',');
        parts[parts.length - 1] = ` ${tag}`;
        const nextPrompt = `${parts.join(',').replace(/^\s+/, '')}, `;
        setPrompt(nextPrompt);
        setTagSuggestions([]);
        onDraftChange(
          {
            prompt: nextPrompt,
            negativePrompt,
            promptPrefixId,
            promptPrefixText,
          },
          'prompt'
        );
      },
      [prompt, negativePrompt, promptPrefixId, promptPrefixText, onDraftChange]
    );

    const handleAiRefinePrompt = useCallback(async () => {
      if (!window.rona || !prompt.trim()) return;
      setRefining(true);
      try {
        const res = await window.rona.llm.chat({
          system:
            'Convert the user image description into a concise comma-separated English Stable Diffusion / Danbooru tag list. Return ONLY comma-separated tags with no markdown.',
          messages: [{ role: 'user', content: prompt }],
        });
        if (res.text.trim()) {
          const refined = res.text.trim();
          setPrompt(refined);
          onCommitPromptField(
            {
              prompt: refined,
              negativePrompt,
              promptPrefixId,
              promptPrefixText,
            },
            { prompt: refined }
          );
        }
      } catch (err) {
        onNoticeError(err instanceof Error ? err.message : 'AI 태그 변환 실패');
      } finally {
        setRefining(false);
      }
    }, [
      prompt,
      negativePrompt,
      promptPrefixId,
      promptPrefixText,
      onCommitPromptField,
      onNoticeError,
    ]);

    const handleSavePrefixPreset = useCallback(() => {
      const res = addPrefixPreset(prefixPresets, prefixPresetDraftLabel, promptPrefixText);
      if (!res) return;
      onPersistPrefixPresets(res.nextPresets);
      setPromptPrefixId(res.created.id);
      setPromptPrefixText(res.created.prefix);
      onCommitPromptField(
        {
          prompt,
          negativePrompt,
          promptPrefixId: res.created.id,
          promptPrefixText: res.created.prefix,
        },
        {
          promptPrefixId: res.created.id,
          promptPrefixText: res.created.prefix,
        }
      );
      setPrefixPresetDraftLabel('');
      setPrefixPresetSaveOpen(false);
    }, [
      prefixPresets,
      prefixPresetDraftLabel,
      promptPrefixText,
      prompt,
      negativePrompt,
      onPersistPrefixPresets,
      onCommitPromptField,
    ]);

    return (
      <section className={`${cardSurfaceCls} p-4 space-y-3 shadow-sm`}>
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-bold">긍정 프롬프트</label>
          <button
            type="button"
            disabled={refining}
            onClick={() => void handleAiRefinePrompt()}
            className="h-7 px-2.5 rounded-lg bg-[#29B6F6]/14 hover:bg-[#29B6F6]/22 text-[#0EA5E9] border border-[#29B6F6]/35 dark:bg-[#F472B6]/15 dark:hover:bg-[#F472B6]/25 dark:text-[#F472B6] dark:border-[#F472B6]/35 text-[12px] font-semibold flex items-center gap-1 disabled:opacity-50 transition-colors"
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
          aria-label="긍정 프롬프트"
          value={prompt}
          onChange={(e) => {
            const nextVal = e.target.value;
            setPrompt(nextVal);
            onDraftChange(
              {
                prompt: nextVal,
                negativePrompt,
                promptPrefixId,
                promptPrefixText,
              },
              'prompt'
            );
          }}
          onBlur={() => {
            onCommitPromptField(
              {
                prompt,
                negativePrompt,
                promptPrefixId,
                promptPrefixText,
              },
              { prompt }
            );
          }}
          placeholder="태그나 장면을 입력하세요 · 예: 은발, 푸른 눈, 따뜻한 햇살"
          className={`w-full p-3 text-xs leading-relaxed ${inputSurfaceCls}`}
        />

        {visibleTagSuggestions.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {visibleTagSuggestions.map((s) => (
              <button
                key={s.tag}
                type="button"
                onClick={() => handleApplyTagSuggestion(s.tag)}
                className="h-8 w-full min-w-0 px-2.5 rounded-lg bg-[#29B6F6]/12 hover:bg-[#29B6F6]/20 border border-[#29B6F6]/35 dark:bg-[#F472B6]/15 dark:hover:bg-[#F472B6]/25 dark:border-[#F472B6]/35 text-[12px] flex items-center justify-between gap-1.5 transition-colors"
              >
                <span className="font-mono font-semibold text-[#0EA5E9] dark:text-[#F472B6] truncate">
                  {s.tag}
                </span>
                <span className="text-slate-500 dark:text-slate-400 truncate text-[12px] shrink-0 max-w-[45%]">
                  {s.ko}
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block">
            부정 프롬프트
          </label>
          <textarea
            rows={2}
            aria-label="부정 프롬프트"
            value={negativePrompt}
            onChange={(e) => {
              const nextVal = e.target.value;
              setNegativePrompt(nextVal);
              onDraftChange(
                {
                  prompt,
                  negativePrompt: nextVal,
                  promptPrefixId,
                  promptPrefixText,
                },
                'negativePrompt'
              );
            }}
            onBlur={() => {
              onCommitPromptField(
                {
                  prompt,
                  negativePrompt,
                  promptPrefixId,
                  promptPrefixText,
                },
                { negativePrompt }
              );
            }}
            className={`w-full p-2.5 text-xs ${inputSurfaceCls}`}
          />
          {typeof cfgScale === 'number' && Number.isFinite(cfgScale) && cfgScale <= 1.0 && (
            <p
              data-testid="negative-prompt-cfg-hint"
              className="text-[12px] text-amber-600 dark:text-amber-400 pt-0.5"
            >
              CFG 1.0 이하에서는 부정 프롬프트가 반영되지 않습니다
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[12px] font-semibold text-slate-600 dark:text-slate-300 block">
              프롬프트 접두사
            </label>
            <span className="text-[12px] text-[var(--kora-text-muted)]">
              선택한 칩이 프롬프트 앞에 자동 결합됩니다
            </span>
          </div>

          {/* 프리픽스 칩 선택·삭제 바 */}
          <div className="flex flex-wrap gap-1.5" data-testid="prefix-preset-bar">
            {prefixPresets.map((preset) => {
              const isActive =
                promptPrefixId === preset.id ||
                (promptPrefixText.trim() === preset.prefix.trim() &&
                  (preset.prefix.trim() !== '' || promptPrefixId === preset.id));
              return (
                <div
                  key={preset.id}
                  className={`inline-flex items-center rounded-lg border text-[12px] transition-colors max-w-full ${
                    isActive
                      ? 'border-[#29B6F6] bg-[#29B6F6]/15 text-[#0284C7] dark:border-[#F472B6] dark:bg-[#F472B6]/18 dark:text-[#F472B6] font-semibold'
                      : 'border-slate-200/90 dark:border-white/12 bg-[#FFFFFF] dark:bg-[#0F1117] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setPromptPrefixId(preset.id);
                      setPromptPrefixText(preset.prefix);
                      onCommitPromptField(
                        {
                          prompt,
                          negativePrompt,
                          promptPrefixId: preset.id,
                          promptPrefixText: preset.prefix,
                        },
                        {
                          promptPrefixId: preset.id,
                          promptPrefixText: preset.prefix,
                        }
                      );
                    }}
                    className="h-7 px-2.5 text-left truncate max-w-[160px]"
                    title={preset.prefix || '접두사 없음'}
                  >
                    {preset.label}
                  </button>
                  {prefixPresets.length > 1 && (
                    <button
                      type="button"
                      title="접두사 프리셋 삭제"
                      aria-label={`${preset.label} 접두사 프리셋 삭제`}
                      onClick={() => {
                        const nextList = deletePrefixPreset(prefixPresets, preset.id);
                        onPersistPrefixPresets(nextList);
                        if (promptPrefixId === preset.id) {
                          const nextId = promptPrefixText.trim() ? 'custom' : '';
                          setPromptPrefixId(nextId);
                          onDraftChange(
                            {
                              prompt,
                              negativePrompt,
                              promptPrefixId: nextId,
                              promptPrefixText,
                            },
                            'prefix'
                          );
                        }
                      }}
                      className="h-7 w-6 shrink-0 flex items-center justify-center text-slate-400 hover:text-[#FB7185] transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* 접두사 입력칸 + 바로 옆 접두사 저장·비우기 버튼 */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
            <input
              type="text"
              aria-label="프롬프트 접두사"
              value={promptPrefixText}
              placeholder="예: masterpiece, best quality — 비워 두면 접두사 없이 생성"
              onChange={(e) => {
                const nextVal = e.target.value;
                const matched = prefixPresets.find(
                  (p) =>
                    p.prefix.trim() === nextVal.trim() &&
                    (nextVal.trim() !== '' || p.id === 'none')
                );
                const nextId = matched ? matched.id : nextVal.trim() ? 'custom' : '';
                setPromptPrefixText(nextVal);
                setPromptPrefixId(nextId);
                onDraftChange(
                  {
                    prompt,
                    negativePrompt,
                    promptPrefixId: nextId,
                    promptPrefixText: nextVal,
                  },
                  'prefix'
                );
              }}
              onBlur={() => {
                const nextId = promptPrefixText.trim() ? promptPrefixId || 'custom' : '';
                onCommitPromptField(
                  {
                    prompt,
                    negativePrompt,
                    promptPrefixId: nextId,
                    promptPrefixText,
                  },
                  {
                    promptPrefixId: nextId,
                    promptPrefixText,
                  }
                );
              }}
              className={`flex-1 min-w-[180px] h-8 px-2.5 text-xs font-mono ${inputSurfaceCls}`}
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="prefix-preset-add-toggle"
                onClick={() => {
                  setPrefixPresetDraftLabel('');
                  setPrefixPresetSaveOpen((prev) => !prev);
                }}
                className="h-8 px-2.5 rounded-lg bg-[#29B6F6]/14 hover:bg-[#29B6F6]/22 text-[#0284C7] border border-[#29B6F6]/30 dark:bg-[#F472B6]/15 dark:hover:bg-[#F472B6]/25 dark:text-[#F472B6] dark:border-[#F472B6]/30 text-[12px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3 h-3 shrink-0" />
                <span>접두사 저장</span>
              </button>
              {promptPrefixText.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPromptPrefixId('');
                    setPromptPrefixText('');
                    onCommitPromptField(
                      {
                        prompt,
                        negativePrompt,
                        promptPrefixId: '',
                        promptPrefixText: '',
                      },
                      { promptPrefixId: '', promptPrefixText: '' }
                    );
                  }}
                  className="h-8 px-2.5 rounded-lg border border-slate-200/90 dark:border-white/12 bg-white/80 dark:bg-white/[0.04] text-[12px] text-[var(--kora-text-muted)] hover:text-[#FB7185] hover:border-[#FB7185]/40 font-medium transition-colors whitespace-nowrap"
                >
                  비우기
                </button>
              )}
            </div>
          </div>

          {prefixPresetSaveOpen && (
            <div
              data-testid="prefix-preset-save-form"
              className="flex items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-white/10"
            >
              <input
                type="text"
                aria-label="새 접두사 이름"
                value={prefixPresetDraftLabel}
                onChange={(e) => setPrefixPresetDraftLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSavePrefixPreset();
                  }
                }}
                placeholder="새 접두사 이름 · 예: 실사 인물, 수채화"
                className={`flex-1 min-w-0 h-8 px-2.5 text-xs ${inputSurfaceCls}`}
              />
              <button
                type="button"
                onClick={handleSavePrefixPreset}
                className="h-8 px-3 rounded-lg bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-ink)] text-xs font-semibold shrink-0"
              >
                저장
              </button>
              <button
                type="button"
                onClick={() => setPrefixPresetSaveOpen(false)}
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center justify-center shrink-0"
                aria-label="취소"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }
);
