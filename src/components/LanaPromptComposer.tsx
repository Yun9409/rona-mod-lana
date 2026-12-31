import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Edit3, Loader2, Plus, Trash2, Wand2, X } from 'lucide-react';
import type { RonaTagSuggestion } from '../rona-sdk';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  addPrefixPreset,
  deletePrefixPreset,
  updatePrefixPreset,
  type LanaPrefixPreset,
} from '../utils/promptStateStore';

export interface LanaPromptDraftValues {
  prompt: string;
  negativePrompt: string;
  promptPrefixId: string;
  promptPrefixText: string;
  promptNegativePrefixText: string;
}

export interface LanaPromptComposerProps {
  externalPrompt: string;
  externalNegativePrompt: string;
  externalPrefixId: string;
  externalPrefixText: string;
  externalNegativePrefixText: string;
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

interface PrefixPresetEditorState {
  mode: 'add' | 'edit';
  id?: string;
  label: string;
  prefix: string;
  negativePrefix: string;
}

export const LanaPromptComposer: React.FC<LanaPromptComposerProps> = React.memo(
  ({
    externalPrompt,
    externalNegativePrompt,
    externalPrefixId,
    externalPrefixText,
    externalNegativePrefixText,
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
    const [promptNegativePrefixText, setPromptNegativePrefixText] = useState(
      externalNegativePrefixText
    );
    const [presetEditor, setPresetEditor] = useState<PrefixPresetEditorState | null>(null);
    const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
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
        setPromptNegativePrefixText(externalNegativePrefixText);
        setDeleteConfirmId(null);
      }
    }, [
      syncVersion,
      externalPrompt,
      externalNegativePrompt,
      externalPrefixId,
      externalPrefixText,
      externalNegativePrefixText,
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

    const resolveMatchingPrefixPresetId = useCallback(
      (posText: string, negText: string): string => {
        const cleanPos = posText.trim();
        const cleanNeg = negText.trim();
        if (!cleanPos && !cleanNeg) return '';
        const matched = prefixPresets.find(
          (p) => p.prefix.trim() === cleanPos && (p.negativePrefix || '').trim() === cleanNeg
        );
        return matched ? matched.id : 'custom';
      },
      [prefixPresets]
    );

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
            promptNegativePrefixText,
          },
          'prompt'
        );
      },
      [
        prompt,
        negativePrompt,
        promptPrefixId,
        promptPrefixText,
        promptNegativePrefixText,
        onDraftChange,
      ]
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
              promptNegativePrefixText,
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
      promptNegativePrefixText,
      onCommitPromptField,
      onNoticeError,
    ]);

    const handleClearPrefixes = useCallback(() => {
      setDeleteConfirmId(null);
      setPromptPrefixId('');
      setPromptPrefixText('');
      setPromptNegativePrefixText('');
      onCommitPromptField(
        {
          prompt,
          negativePrompt,
          promptPrefixId: '',
          promptPrefixText: '',
          promptNegativePrefixText: '',
        },
        {
          promptPrefixId: '',
          promptPrefixText: '',
          promptNegativePrefixText: '',
        }
      );
    }, [prompt, negativePrompt, onCommitPromptField]);

    const handleSubmitPresetEditor = useCallback(() => {
      if (!presetEditor) return;
      const cleanLabel = presetEditor.label.trim();
      if (!cleanLabel) return;

      if (presetEditor.mode === 'add') {
        const res = addPrefixPreset(
          prefixPresets,
          cleanLabel,
          presetEditor.prefix,
          presetEditor.negativePrefix
        );
        if (!res) return;
        const nextNegPrefix = res.created.negativePrefix || '';
        onPersistPrefixPresets(res.nextPresets);
        setDeleteConfirmId(null);
        setPromptPrefixId(res.created.id);
        setPromptPrefixText(res.created.prefix);
        setPromptNegativePrefixText(nextNegPrefix);
        onCommitPromptField(
          {
            prompt,
            negativePrompt,
            promptPrefixId: res.created.id,
            promptPrefixText: res.created.prefix,
            promptNegativePrefixText: nextNegPrefix,
          },
          {
            promptPrefixId: res.created.id,
            promptPrefixText: res.created.prefix,
            promptNegativePrefixText: nextNegPrefix,
          }
        );
        setPresetEditor(null);
        return;
      }

      if (presetEditor.mode === 'edit' && presetEditor.id) {
        const targetBefore = prefixPresets.find((p) => p.id === presetEditor.id);
        const wasActive =
          promptPrefixId === presetEditor.id ||
          Boolean(
            targetBefore &&
              (targetBefore.prefix.trim() || (targetBefore.negativePrefix || '').trim()) &&
              promptPrefixText.trim() === targetBefore.prefix.trim() &&
              promptNegativePrefixText.trim() === (targetBefore.negativePrefix || '').trim()
          );
        const res = updatePrefixPreset(prefixPresets, presetEditor.id, {
          label: cleanLabel,
          prefix: presetEditor.prefix,
          negativePrefix: presetEditor.negativePrefix,
        });
        if (!res) return;
        onPersistPrefixPresets(res.nextPresets);
        if (wasActive) {
          const nextNegPrefix = res.updated.negativePrefix || '';
          setPromptPrefixId(res.updated.id);
          setPromptPrefixText(res.updated.prefix);
          setPromptNegativePrefixText(nextNegPrefix);
          onCommitPromptField(
            {
              prompt,
              negativePrompt,
              promptPrefixId: res.updated.id,
              promptPrefixText: res.updated.prefix,
              promptNegativePrefixText: nextNegPrefix,
            },
            {
              promptPrefixId: res.updated.id,
              promptPrefixText: res.updated.prefix,
              promptNegativePrefixText: nextNegPrefix,
            }
          );
        }
        setPresetEditor(null);
      }
    }, [
      presetEditor,
      prefixPresets,
      promptPrefixId,
      promptPrefixText,
      promptNegativePrefixText,
      prompt,
      negativePrompt,
      onPersistPrefixPresets,
      onCommitPromptField,
    ]);

    const handleConfirmDeletePreset = useCallback(
      (targetId: string) => {
        const nextList = deletePrefixPreset(prefixPresets, targetId);
        onPersistPrefixPresets(nextList);
        setDeleteConfirmId(null);
        if (presetEditor?.id === targetId) {
          setPresetEditor(null);
        }
        if (promptPrefixId === targetId) {
          const nextId =
            promptPrefixText.trim() || promptNegativePrefixText.trim() ? 'custom' : '';
          setPromptPrefixId(nextId);
          onCommitPromptField(
            {
              prompt,
              negativePrompt,
              promptPrefixId: nextId,
              promptPrefixText,
              promptNegativePrefixText,
            },
            {
              promptPrefixId: nextId,
              promptPrefixText,
              promptNegativePrefixText,
            }
          );
        }
      },
      [
        prefixPresets,
        presetEditor,
        promptPrefixId,
        promptPrefixText,
        promptNegativePrefixText,
        prompt,
        negativePrompt,
        onPersistPrefixPresets,
        onCommitPromptField,
      ]
    );

    const isNoneActive =
      !promptPrefixText.trim() && !promptNegativePrefixText.trim();
    const hasAnyPrefixInput =
      promptPrefixText.length > 0 || promptNegativePrefixText.length > 0;

    const activeUserPreset = useMemo(() => {
      if (isNoneActive) return null;
      if (promptPrefixId) {
        const byId = prefixPresets.find((p) => p.id === promptPrefixId);
        if (byId) return byId;
      }
      const curPos = promptPrefixText.trim();
      const curNeg = promptNegativePrefixText.trim();
      return (
        prefixPresets.find((p) => {
          const pPos = p.prefix.trim();
          const pNeg = (p.negativePrefix || '').trim();
          return (Boolean(pPos) || Boolean(pNeg)) && pPos === curPos && pNeg === curNeg;
        }) || null
      );
    }, [isNoneActive, prefixPresets, promptPrefixId, promptPrefixText, promptNegativePrefixText]);

    const chipBaseCls =
      'w-full min-h-[42px] px-2.5 rounded-xl border text-[13px] font-medium truncate whitespace-nowrap transition-colors kora-press';
    const chipActiveCls =
      'border-[var(--kora-accent-border)] bg-[var(--kora-accent-soft)] text-[var(--kora-accent-text)] font-semibold';
    const chipInactiveCls =
      'border-[var(--kora-border)] bg-[var(--kora-surface-1)] text-[var(--kora-text-secondary)] hover:border-[var(--kora-border-hover)]';

    return (
      <section className={`${cardSurfaceCls} p-4 space-y-3.5 shadow-sm`}>
        <div className="flex items-center justify-between gap-2 min-w-0">
          <label className="text-[13px] font-bold text-[var(--kora-text)] truncate">
            긍정 프롬프트
          </label>
          <button
            type="button"
            disabled={refining}
            onClick={() => void handleAiRefinePrompt()}
            className="min-h-[42px] px-3 rounded-xl bg-[var(--kora-accent-soft)] hover:brightness-95 text-[var(--kora-accent-text)] border border-[var(--kora-accent-border)]/40 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50 transition-colors whitespace-nowrap kora-press"
          >
            {refining ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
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
                promptNegativePrefixText,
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
                promptNegativePrefixText,
              },
              { prompt }
            );
          }}
          placeholder="태그나 장면을 입력하세요 · 예: 은발, 푸른 눈, 따뜻한 햇살"
          className={`w-full p-3 text-[13px] leading-relaxed ${inputSurfaceCls}`}
        />

        {visibleTagSuggestions.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {visibleTagSuggestions.map((s) => (
              <button
                key={s.tag}
                type="button"
                onClick={() => handleApplyTagSuggestion(s.tag)}
                className="min-h-[42px] w-full min-w-0 px-2.5 rounded-xl bg-[var(--kora-accent-soft)] hover:brightness-95 border border-[var(--kora-accent-border)]/35 text-[12px] flex items-center justify-between gap-1.5 transition-colors kora-press"
              >
                <span className="font-mono font-semibold text-[var(--kora-accent-text)] truncate">
                  {s.tag}
                </span>
                <span className="text-[var(--kora-text-muted)] truncate text-[12px] shrink-0 max-w-[45%]">
                  {s.ko}
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-[13px] font-semibold text-[var(--kora-text-secondary)] block">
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
                  promptNegativePrefixText,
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
                  promptNegativePrefixText,
                },
                { negativePrompt }
              );
            }}
            className={`w-full p-3 text-[13px] ${inputSurfaceCls}`}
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

        {/* 통합 프롬프트 접두사 프리셋 구분 섹션 (중첩 박스 제거) */}
        <div
          data-testid="prefix-preset-section"
          className="border-t border-[var(--kora-border)] pt-3.5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="text-[13px] font-semibold text-[var(--kora-text)] block truncate">
                프롬프트 접두사 프리셋
              </span>
              <span className="text-[12px] text-[var(--kora-text-muted)] block">
                긍정·부정 접두사가 위쪽 프롬프트 앞에 각각 결합됩니다
              </span>
            </div>
            <button
              type="button"
              data-testid="prefix-preset-add-toggle"
              onClick={() => {
                setDeleteConfirmId(null);
                setPresetEditor((prev) =>
                  prev?.mode === 'add'
                    ? null
                    : {
                        mode: 'add',
                        label: '',
                        prefix: promptPrefixText,
                        negativePrefix: promptNegativePrefixText,
                      }
                );
              }}
              className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[13px] font-semibold text-[var(--kora-accent-text)] border-[var(--kora-accent-border)]/45 inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap kora-press"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>프리셋 저장</span>
            </button>
          </div>

          {/* 균등 그리드 칩 바: 고정 '사용 안 함' + 사용자 저장 프리셋 칩 */}
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" data-testid="prefix-preset-bar">
            <button
              type="button"
              data-testid="prefix-preset-none-chip"
              aria-pressed={isNoneActive}
              onClick={handleClearPrefixes}
              className={`${chipBaseCls} ${isNoneActive ? chipActiveCls : chipInactiveCls}`}
            >
              사용 안 함
            </button>

            {prefixPresets.map((preset) => {
              const presetPos = preset.prefix.trim();
              const presetNeg = (preset.negativePrefix || '').trim();
              const isActive = activeUserPreset?.id === preset.id;

              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`prefix-preset-chip-${preset.id}`}
                  aria-pressed={isActive}
                  onClick={() => {
                    setDeleteConfirmId(null);
                    if (isActive) {
                      handleClearPrefixes();
                      return;
                    }
                    const nextNeg = preset.negativePrefix || '';
                    setPromptPrefixId(preset.id);
                    setPromptPrefixText(preset.prefix);
                    setPromptNegativePrefixText(nextNeg);
                    onCommitPromptField(
                      {
                        prompt,
                        negativePrompt,
                        promptPrefixId: preset.id,
                        promptPrefixText: preset.prefix,
                        promptNegativePrefixText: nextNeg,
                      },
                      {
                        promptPrefixId: preset.id,
                        promptPrefixText: preset.prefix,
                        promptNegativePrefixText: nextNeg,
                      }
                    );
                  }}
                  title={
                    [
                      presetPos ? `긍정: ${presetPos}` : '',
                      presetNeg ? `부정: ${presetNeg}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || preset.label
                  }
                  className={`${chipBaseCls} ${isActive ? chipActiveCls : chipInactiveCls}`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {prefixPresets.length === 0 && (
            <p
              data-testid="prefix-preset-empty-hint"
              className="text-[12px] text-[var(--kora-text-muted)]"
            >
              저장된 프리셋이 없습니다. + 프리셋 저장으로 자주 쓰는 긍정·부정 접두사를 추가하세요.
            </p>
          )}

          {/* 선택 프리셋 관리 바 및 2단계 삭제 확인 */}
          {activeUserPreset && (
            deleteConfirmId === activeUserPreset.id ? (
              <div
                data-testid="prefix-preset-delete-confirm"
                className="rounded-xl border border-[var(--kora-danger)]/40 bg-[var(--kora-danger)]/10 p-3 space-y-2.5"
              >
                <p className="text-[12px] font-semibold text-[var(--kora-danger)]">
                  정말 삭제할까요? · {activeUserPreset.label}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="prefix-preset-delete-cancel"
                    onClick={() => setDeleteConfirmId(null)}
                    className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[13px] font-semibold whitespace-nowrap kora-press"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    data-testid="prefix-preset-delete-confirm-btn"
                    onClick={() => handleConfirmDeletePreset(activeUserPreset.id)}
                    className="min-h-[42px] px-3 rounded-xl border border-[var(--kora-danger)]/50 bg-[var(--kora-danger)]/18 hover:bg-[var(--kora-danger)]/26 text-[var(--kora-danger)] text-[13px] font-semibold whitespace-nowrap transition-colors kora-press"
                  >
                    삭제 확인
                  </button>
                </div>
              </div>
            ) : (
              <div
                data-testid="prefix-preset-selected-actions"
                className="grid grid-cols-2 gap-2"
              >
                <button
                  type="button"
                  data-testid="prefix-preset-edit-selected"
                  onClick={() => {
                    setDeleteConfirmId(null);
                    setPresetEditor({
                      mode: 'edit',
                      id: activeUserPreset.id,
                      label: activeUserPreset.label,
                      prefix: activeUserPreset.prefix,
                      negativePrefix: activeUserPreset.negativePrefix || '',
                    });
                  }}
                  className="min-h-[42px] px-3 rounded-xl kora-btn-glass text-[13px] font-semibold text-[var(--kora-text)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap kora-press"
                >
                  <Edit3 className="w-3.5 h-3.5 shrink-0" />
                  <span>선택 프리셋 수정</span>
                </button>
                <button
                  type="button"
                  data-testid="prefix-preset-delete-selected"
                  onClick={() => {
                    setPresetEditor(null);
                    setDeleteConfirmId(activeUserPreset.id);
                  }}
                  className="min-h-[42px] px-3 rounded-xl border border-[var(--kora-danger)]/40 bg-[var(--kora-danger)]/10 hover:bg-[var(--kora-danger)]/18 text-[var(--kora-danger)] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors kora-press"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>선택 프리셋 삭제</span>
                </button>
              </div>
            )
          )}

          {/* 분리된 긍정 접두사 / 부정 접두사 입력창 */}
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--kora-text-secondary)] block">
                긍정 접두사
              </label>
              <input
                type="text"
                aria-label="긍정 프롬프트 접두사"
                value={promptPrefixText}
                placeholder="예: masterpiece, best quality — 긍정 프롬프트 앞에 자동 결합"
                onChange={(e) => {
                  const nextVal = e.target.value;
                  const nextId = resolveMatchingPrefixPresetId(nextVal, promptNegativePrefixText);
                  setDeleteConfirmId(null);
                  setPromptPrefixText(nextVal);
                  setPromptPrefixId(nextId);
                  onDraftChange(
                    {
                      prompt,
                      negativePrompt,
                      promptPrefixId: nextId,
                      promptPrefixText: nextVal,
                      promptNegativePrefixText,
                    },
                    'prefix'
                  );
                }}
                onBlur={() => {
                  const nextId = resolveMatchingPrefixPresetId(
                    promptPrefixText,
                    promptNegativePrefixText
                  );
                  setPromptPrefixId(nextId);
                  onCommitPromptField(
                    {
                      prompt,
                      negativePrompt,
                      promptPrefixId: nextId,
                      promptPrefixText,
                      promptNegativePrefixText,
                    },
                    {
                      promptPrefixId: nextId,
                      promptPrefixText,
                      promptNegativePrefixText,
                    }
                  );
                }}
                className="kora-input w-full min-h-[44px] px-3.5 rounded-xl text-[13px] font-mono focus:outline-none focus:border-[var(--kora-accent-border)] transition-colors"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--kora-text-secondary)] block">
                부정 접두사
              </label>
              <input
                type="text"
                aria-label="부정 프롬프트 접두사"
                value={promptNegativePrefixText}
                placeholder="예: lowres, worst quality — 부정 프롬프트 앞에 자동 결합"
                onChange={(e) => {
                  const nextVal = e.target.value;
                  const nextId = resolveMatchingPrefixPresetId(promptPrefixText, nextVal);
                  setDeleteConfirmId(null);
                  setPromptNegativePrefixText(nextVal);
                  setPromptPrefixId(nextId);
                  onDraftChange(
                    {
                      prompt,
                      negativePrompt,
                      promptPrefixId: nextId,
                      promptPrefixText,
                      promptNegativePrefixText: nextVal,
                    },
                    'prefix'
                  );
                }}
                onBlur={() => {
                  const nextId = resolveMatchingPrefixPresetId(
                    promptPrefixText,
                    promptNegativePrefixText
                  );
                  setPromptPrefixId(nextId);
                  onCommitPromptField(
                    {
                      prompt,
                      negativePrompt,
                      promptPrefixId: nextId,
                      promptPrefixText,
                      promptNegativePrefixText,
                    },
                    {
                      promptPrefixId: nextId,
                      promptPrefixText,
                      promptNegativePrefixText,
                    }
                  );
                }}
                className="kora-input w-full min-h-[44px] px-3.5 rounded-xl text-[13px] font-mono focus:outline-none focus:border-[var(--kora-accent-border)] transition-colors"
              />
            </div>
          </div>

          {/* 고정 폭 접두사 비우기 액션 바 (타 버튼 폭 변형 없음) */}
          {hasAnyPrefixInput && (
            <div className="grid grid-cols-1" data-testid="prefix-preset-clear-row">
              <button
                type="button"
                data-testid="prefix-preset-clear-btn"
                onClick={handleClearPrefixes}
                className="min-h-[42px] px-3.5 rounded-xl kora-btn-glass text-[13px] font-semibold text-[var(--kora-text-secondary)] hover:text-[var(--kora-danger)] hover:border-[var(--kora-danger)]/45 inline-flex items-center justify-center transition-colors whitespace-nowrap kora-press"
              >
                접두사 비우기
              </button>
            </div>
          )}

          {/* 인라인 프리셋 추가·수정 폼 (2중 구조, 3중 중첩 없음) */}
          {presetEditor && (
            <div
              data-testid="prefix-preset-save-form"
              className="rounded-xl border border-[var(--kora-accent-border)]/40 bg-[var(--kora-surface-2)]/60 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-[var(--kora-accent-text)]">
                  {presetEditor.mode === 'edit' ? '프리셋 수정' : '새 프리셋 저장'}
                </span>
                <button
                  type="button"
                  onClick={() => setPresetEditor(null)}
                  className="touch-target w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-[var(--kora-text-muted)] hover:text-[var(--kora-text)] flex items-center justify-center transition-colors kora-press"
                  aria-label="취소"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  aria-label="프리셋 이름"
                  value={presetEditor.label}
                  onChange={(e) =>
                    setPresetEditor((prev) =>
                      prev ? { ...prev, label: e.target.value } : null
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSubmitPresetEditor();
                    }
                  }}
                  placeholder="프리셋 이름 · 예: 2D 애니, 실사 인물"
                  className="kora-input w-full min-h-[44px] px-3.5 rounded-xl text-[13px] focus:outline-none focus:border-[var(--kora-accent-border)] transition-colors"
                />

                <input
                  type="text"
                  aria-label="프리셋 긍정 접두사"
                  value={presetEditor.prefix}
                  onChange={(e) =>
                    setPresetEditor((prev) =>
                      prev ? { ...prev, prefix: e.target.value } : null
                    )
                  }
                  placeholder="긍정 접두사 · 예: masterpiece, best quality"
                  className="kora-input w-full min-h-[44px] px-3.5 rounded-xl text-[13px] font-mono focus:outline-none focus:border-[var(--kora-accent-border)] transition-colors"
                />

                <input
                  type="text"
                  aria-label="프리셋 부정 접두사"
                  value={presetEditor.negativePrefix}
                  onChange={(e) =>
                    setPresetEditor((prev) =>
                      prev ? { ...prev, negativePrefix: e.target.value } : null
                    )
                  }
                  placeholder="부정 접두사 · 예: lowres, worst quality"
                  className="kora-input w-full min-h-[44px] px-3.5 rounded-xl text-[13px] font-mono focus:outline-none focus:border-[var(--kora-accent-border)] transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setPresetEditor(null)}
                  className="min-h-[42px] px-3.5 rounded-xl kora-btn-glass text-[13px] font-semibold whitespace-nowrap kora-press"
                >
                  취소
                </button>
                <button
                  type="button"
                  data-testid="prefix-preset-form-submit"
                  disabled={!presetEditor.label.trim()}
                  onClick={handleSubmitPresetEditor}
                  className="min-h-[42px] px-3.5 rounded-xl kora-btn-primary text-[13px] font-semibold whitespace-nowrap disabled:opacity-50 kora-press"
                >
                  {presetEditor.mode === 'edit' ? '수정 저장' : '저장'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }
);
