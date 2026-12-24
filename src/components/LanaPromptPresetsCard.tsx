import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

export interface LanaPromptPresetItem {
  id: string;
  name: string;
  prefix: string;
  negative: string;
  builtin?: boolean;
}

export interface LanaPromptPresetsCardProps {
  presets: LanaPromptPresetItem[];
  cardSurfaceCls: string;
  inputSurfaceCls: string;
  onSavePreset: (name: string) => void;
  onApplyPreset: (preset: LanaPromptPresetItem) => void;
  onDeletePreset: (id: string) => void;
}

const LanaPromptPresetsCard: React.FC<LanaPromptPresetsCardProps> = React.memo(
  ({
    presets,
    cardSurfaceCls,
    inputSurfaceCls,
    onSavePreset,
    onApplyPreset,
    onDeletePreset,
  }) => {
    const [newPresetName, setNewPresetName] = useState('');

    return (
      <section className={`${cardSurfaceCls} p-4 space-y-3.5 shadow-sm`}>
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
            className={`flex-1 min-w-0 h-9 px-3 text-xs ${inputSurfaceCls}`}
          />
          <button
            type="button"
            onClick={() => {
              const trimmed = newPresetName.trim();
              if (!trimmed) return;
              onSavePreset(trimmed);
              setNewPresetName('');
            }}
            className="h-9 px-3.5 rounded-xl bg-[#29B6F6] hover:bg-[#38BDF8] text-white dark:bg-[#F472B6] dark:hover:bg-[#E879F9] dark:text-[#1F0714] text-xs font-semibold flex items-center gap-1 shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>저장</span>
          </button>
        </div>

        <div className="space-y-2">
          {presets.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-[#FFFFFF] dark:bg-[#0F1117] p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{p.name}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onApplyPreset(p)}
                    className="h-7 px-2.5 rounded-lg bg-[#29B6F6] hover:bg-[#38BDF8] text-white dark:bg-[#F472B6] dark:hover:bg-[#E879F9] dark:text-[#1F0714] text-[11px] font-semibold transition-colors"
                  >
                    적용
                  </button>
                  {!p.builtin && (
                    <button
                      type="button"
                      onClick={() => onDeletePreset(p.id)}
                      className="h-7 w-7 rounded-lg text-slate-400 hover:text-[#FB7185] flex items-center justify-center"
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
    );
  }
);

export default LanaPromptPresetsCard;
