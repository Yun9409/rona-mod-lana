import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';

export interface LanaPromptPresetItem {
  id: string;
  name: string;
  prefix: string;
  suffix?: string;
  negative: string;
  builtin?: boolean;
}

export interface LanaPromptPresetsCardProps {
  presets: LanaPromptPresetItem[];
  activePresetId?: string;
  activePrefixText?: string;
  activeSuffixText?: string;
  cardSurfaceCls: string;
  inputSurfaceCls: string;
  onSavePreset: (name: string, suffix?: string) => void;
  onApplyPreset: (preset: LanaPromptPresetItem) => void;
  onDeletePreset: (id: string) => void;
}

const LanaPromptPresetsCard: React.FC<LanaPromptPresetsCardProps> = React.memo(
  ({
    presets,
    activePresetId = '',
    activePrefixText = '',
    activeSuffixText = '',
    cardSurfaceCls,
    inputSurfaceCls,
    onSavePreset,
    onApplyPreset,
    onDeletePreset,
  }) => {
    const [newPresetName, setNewPresetName] = useState('');
    const [newPresetSuffix, setNewPresetSuffix] = useState('');

    return (
      <section data-testid="lana-prompt-presets-card" className={`${cardSurfaceCls} p-4 space-y-3.5 shadow-sm`}>
        <div>
          <h2 className="text-sm font-bold">프롬프트 프리셋</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            화풍·품질 접두/접미 태그와 네거티브 프롬프트를 원탭으로 적용·해제하거나 저장합니다. (Lana · 에셋 스튜디오 · 채팅 장면 생성 공통 적용)
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              placeholder="현재 접두·네거티브를 새 프리셋 이름으로 저장..."
              className={`w-full sm:flex-1 min-w-0 min-h-[44px] px-3.5 py-2.5 text-xs ${inputSurfaceCls}`}
            />
            <button
              type="button"
              onClick={() => {
                const trimmed = newPresetName.trim();
                if (!trimmed) return;
                onSavePreset(trimmed, newPresetSuffix.trim());
                setNewPresetName('');
                setNewPresetSuffix('');
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#29B6F6] hover:bg-[#38BDF8] text-white dark:bg-[#F472B6] dark:hover:bg-[#E879F9] dark:text-[#1F0714] text-xs font-semibold flex items-center justify-center gap-1 shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>저장</span>
            </button>
          </div>
          <input
            type="text"
            value={newPresetSuffix}
            onChange={(e) => setNewPresetSuffix(e.target.value)}
            placeholder="선택: 접미 태그 (예: soft lighting, detailed eyes, clean finish)"
            className={`w-full min-h-[44px] px-3.5 py-2.5 text-xs ${inputSurfaceCls}`}
          />
        </div>

        {(activePrefixText.trim() || activeSuffixText.trim()) && (
          <div className="rounded-xl border border-[#29B6F6]/35 dark:border-[#F472B6]/35 bg-[#29B6F6]/[0.06] dark:bg-[#F472B6]/[0.08] px-3 py-2 space-y-1">
            <span className="block text-[12px] font-bold text-[#0284C7] dark:text-[#F472B6]">
              현재 활성 프리픽스 프리셋 적용 중
            </span>
            {activePrefixText.trim() && (
              <p className="text-[12px] font-mono text-slate-600 dark:text-slate-300 line-clamp-2">
                접두: {activePrefixText}
              </p>
            )}
            {activeSuffixText.trim() && (
              <p className="text-[12px] font-mono text-slate-600 dark:text-slate-300 line-clamp-1">
                접미: {activeSuffixText}
              </p>
            )}
          </div>
        )}

        <div className="space-y-2">
          {presets.map((p) => {
            const isActive =
              Boolean(activePresetId && activePresetId === p.id) ||
              (Boolean(p.prefix.trim()) &&
                activePrefixText.trim() === p.prefix.trim() &&
                (activeSuffixText.trim() || '') === (p.suffix?.trim() || ''));
            return (
              <div
                key={p.id}
                data-testid={`lana-preset-item-${p.id}`}
                className={`rounded-xl border p-3 space-y-1.5 transition-colors ${
                  isActive
                    ? 'border-[#29B6F6] dark:border-[#F472B6] bg-[#29B6F6]/[0.07] dark:bg-[#F472B6]/[0.09]'
                    : 'border-slate-200/80 dark:border-white/10 bg-[#FFFFFF] dark:bg-[#0F1117]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-bold truncate">{p.name}</span>
                    {isActive && (
                      <span className="px-1.5 py-0.5 rounded-md text-[12px] font-semibold bg-[#29B6F6]/18 text-[#0284C7] dark:bg-[#F472B6]/20 dark:text-[#F472B6] shrink-0">
                        적용 중
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`lana-preset-apply-${p.id}`}
                      onClick={() => onApplyPreset(p)}
                      className={`min-h-[34px] px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1 transition-colors ${
                        isActive
                          ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                          : 'bg-[#29B6F6] hover:bg-[#38BDF8] text-white dark:bg-[#F472B6] dark:hover:bg-[#E879F9] dark:text-[#1F0714]'
                      }`}
                    >
                      {isActive && <Check className="w-3 h-3" />}
                      <span>{isActive ? '해제' : '적용'}</span>
                    </button>
                    {!p.builtin && (
                      <button
                        type="button"
                        aria-label={`${p.name} 프리셋 삭제`}
                        onClick={() => onDeletePreset(p.id)}
                        className="h-8 w-8 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[#FB7185] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {p.prefix && (
                  <p className="text-[12px] font-mono text-slate-600 dark:text-slate-300 line-clamp-2">
                    접두: {p.prefix}
                  </p>
                )}
                {p.suffix && (
                  <p className="text-[12px] font-mono text-slate-600 dark:text-slate-300 line-clamp-1">
                    접미: {p.suffix}
                  </p>
                )}
                {p.negative && (
                  <p className="text-[12px] font-mono text-slate-600 dark:text-slate-300 line-clamp-1">
                    네거티브: {p.negative}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  }
);

export default LanaPromptPresetsCard;
