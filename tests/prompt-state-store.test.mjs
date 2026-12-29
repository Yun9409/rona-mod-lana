import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_LANA_PREFIX_PRESETS,
  addPrefixPreset,
  deletePrefixPreset,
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
} from '../src/utils/promptStateStore.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(String(k), String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe('Lana 프롬프트 접두사 프리셋 · 영구 저장 · 모델별 프롬프트 개별 저장/복원', () => {
  it('기존 RONA-AI 호스트에 저장된 프리픽스 프리셋을 유지하고 추가·삭제 후 재진입해도 보존된다', () => {
    const ls = createMemoryStorage();
    const hostPresets = [
      ...DEFAULT_LANA_PREFIX_PRESETS,
      { id: 'user-oil', label: '유화', prefix: 'oil painting, textured brushwork, dramatic light' },
    ];
    const merged = mergePrefixPresets(hostPresets, loadLocalPrefixPresets(ls));
    assert.ok(merged.some((p) => p.id === 'user-oil' && p.label === '유화'));

    // 새 프리셋 추가
    const added = addPrefixPreset(merged, '수채화', 'watercolor, soft pastel, dreamy lighting', 1000);
    assert.ok(added);
    saveLocalPrefixPresets(added.nextPresets, ls);

    // 재진입 시뮬레이션
    const reloaded = loadLocalPrefixPresets(ls);
    assert.ok(reloaded.some((p) => p.label === '수채화' && p.prefix.includes('watercolor')));

    // 삭제 후 보존 확인
    const afterDel = deletePrefixPreset(reloaded, added.created.id);
    saveLocalPrefixPresets(afterDel, ls);
    assert.equal(
      loadLocalPrefixPresets(ls).some((p) => p.id === added.created.id),
      false
    );
    assert.ok(loadLocalPrefixPresets(ls).some((p) => p.id === 'user-oil'));
  });

  it('라나 닫기·재진입·앱 재시작 후에도 마지막 프롬프트 접두사와 활성 프리셋이 빈 값으로 초기화되지 않는다', () => {
    const ls = createMemoryStorage();
    const key = resolveModelPromptKey({
      imageBackend: 'server',
      serverSelectedModelId: 'checkpoints:illustrious-v2.safetensors',
    });

    const map1 = upsertModelPromptState(
      {},
      key,
      {
        prompt: '1girl, silver hair, night sky',
        negativePrompt: 'lowres, bad hands',
        promptPrefixId: 'anime2d',
        promptPrefixText: 'masterpiece, best quality, absurdres, anime illustration',
      },
      10_000
    );
    saveLocalPerModelPrompts(map1, ls);
    saveLastPrefixState(
      {
        modelKey: key,
        promptPrefixId: 'anime2d',
        promptPrefixText: 'masterpiece, best quality, absurdres, anime illustration',
        updatedAt: 10_000,
      },
      ls
    );

    // 라나 재진입 시 호스트 스냅샷이 빈 접두사를 돌려주더라도 저장된 접두사가 그대로 복원됨
    const reloadedMap = loadLocalPerModelPrompts(ls);
    const restored = resolveRestoredModelPromptState({
      modelKey: key,
      perModelMap: reloadedMap,
      snapshot: {
        prompt: '',
        negativePrompt: '',
        promptPrefixId: '',
        promptPrefixText: '',
      },
      lastPrefixFallback: loadLastPrefixState(ls),
    });

    assert.equal(restored.fromSavedModel, true);
    assert.equal(restored.promptPrefixId, 'anime2d');
    assert.equal(
      restored.promptPrefixText,
      'masterpiece, best quality, absurdres, anime illustration'
    );
    assert.equal(restored.prompt, '1girl, silver hair, night sky');
    assert.equal(restored.negativePrompt, 'lowres, bad hands');
  });

  it('⑥ 모델 A와 모델 B의 긍정/부정 프롬프트·접두사·활성 프리셋이 모델별로 독립 저장·복원된다', () => {
    const ls = createMemoryStorage();
    const modelA = resolveModelPromptKey({
      imageBackend: 'server',
      serverSelectedModelId: 'checkpoints:anime-xl.safetensors',
    });
    const modelB = resolveModelPromptKey({
      imageBackend: 'server',
      serverSelectedModelId: 'diffusion_models:flux-dev.gguf',
    });

    // 모델 A 작성 후 저장
    let map = upsertModelPromptState(
      {},
      modelA,
      {
        prompt: '1girl, blue dress, anime style',
        negativePrompt: 'bad anatomy, blurry',
        promptPrefixId: 'anime2d',
        promptPrefixText: 'masterpiece, best quality, anime illustration',
      },
      1000
    );
    // 모델 B로 전환 후 모델 B 전용 프롬프트·접두사 작성
    map = upsertModelPromptState(
      map,
      modelB,
      {
        prompt: 'editorial fashion photo of a woman in Seoul rain',
        negativePrompt: 'cartoon, oversaturated',
        promptPrefixId: 'photoreal',
        promptPrefixText: 'photorealistic, raw photo, 8k uhd',
      },
      2000
    );
    saveLocalPerModelPrompts(map, ls);

    // 앱 재시작 후 모델 A로 돌아왔을 때 모델 A의 프롬프트·접두사 복원
    const persisted = mergePerModelPromptMaps(loadLocalPerModelPrompts(ls), null);
    const restoredA = resolveRestoredModelPromptState({
      modelKey: modelA,
      perModelMap: persisted,
      snapshot: { prompt: '', negativePrompt: '', promptPrefixId: '', promptPrefixText: '' },
    });
    assert.equal(restoredA.prompt, '1girl, blue dress, anime style');
    assert.equal(restoredA.negativePrompt, 'bad anatomy, blurry');
    assert.equal(restoredA.promptPrefixId, 'anime2d');
    assert.equal(restoredA.promptPrefixText, 'masterpiece, best quality, anime illustration');

    // 다시 모델 B로 전환했을 때 모델 B의 프롬프트·접두사 복원
    const restoredB = resolveRestoredModelPromptState({
      modelKey: modelB,
      perModelMap: persisted,
      snapshot: { prompt: '', negativePrompt: '', promptPrefixId: '', promptPrefixText: '' },
    });
    assert.equal(restoredB.prompt, 'editorial fashion photo of a woman in Seoul rain');
    assert.equal(restoredB.negativePrompt, 'cartoon, oversaturated');
    assert.equal(restoredB.promptPrefixId, 'photoreal');
    assert.equal(restoredB.promptPrefixText, 'photorealistic, raw photo, 8k uhd');
  });

  it('Batch 6: 모델 전환 시 본문 프롬프트는 공유·유지하고 신규 모델은 프리픽스 빈칸·네거티브 초기화로 격리한다', () => {
    const modelAKey = resolveModelPromptKey({
      imageBackend: 'server',
      serverSelectedModelId: 'checkpoints:anime-xl.safetensors',
    });
    const newModelKey = resolveModelPromptKey({
      imageBackend: 'server',
      serverSelectedModelId: 'diffusion_models:brand-new-dit.gguf',
    });

    const perModelSettings = {
      [modelAKey]: {
        promptPrefixId: 'anime2d',
        promptPrefixText: 'masterpiece, best quality, anime illustration',
        negativePrompt: 'lowres, bad hands',
        activeLoras: [{ id: 'lora-1', name: 'Detailer', weight: 0.8, enabled: true }],
        width: 832,
        height: 1216,
        steps: 28,
        cfgScale: 6.5,
      },
    };
    const perModelPrompts = upsertModelPromptState(
      {},
      modelAKey,
      {
        prompt: 'old prompt A',
        negativePrompt: 'lowres, bad hands',
        promptPrefixId: 'anime2d',
        promptPrefixText: 'masterpiece, best quality, anime illustration',
      },
      1000
    );

    // 1) 모델 A -> 저장 이력 없는 신규 모델 전환
    const toNew = resolveModelSwitchTargetState({
      targetKey: newModelKey,
      currentPrompt: '1girl under starry sky, shared body prompt',
      perModelSettings,
      perModelPrompts,
      defaultNegativePrompt: '',
    });
    assert.equal(toNew.hasSavedHistory, false);
    assert.equal(toNew.prompt, '1girl under starry sky, shared body prompt');
    assert.equal(toNew.promptPrefixId, '');
    assert.equal(toNew.promptPrefixText, '');
    assert.equal(toNew.negativePrompt, '');
    assert.equal(toNew.savedSettingSet, undefined);

    // 2) 신규 모델에서 본문 프롬프트 수정 후 모델 A 복귀 -> 수정된 본문 공유 + 모델 A 고정값 복원
    const backToA = resolveModelSwitchTargetState({
      targetKey: modelAKey,
      currentPrompt: '1girl holding umbrella in neon rain, updated shared prompt',
      perModelSettings,
      perModelPrompts,
    });
    assert.equal(backToA.hasSavedHistory, true);
    assert.equal(backToA.prompt, '1girl holding umbrella in neon rain, updated shared prompt');
    assert.equal(backToA.promptPrefixId, 'anime2d');
    assert.equal(backToA.promptPrefixText, 'masterpiece, best quality, anime illustration');
    assert.equal(backToA.negativePrompt, 'lowres, bad hands');
    assert.equal(backToA.savedSettingSet?.steps, 28);

    // 3) 초기 복원 시 다른 모델의 lastPrefixFallback이 신규 모델로 누출되지 않아야 함
    const restoredNew = resolveRestoredModelPromptState({
      modelKey: newModelKey,
      perModelMap: perModelPrompts,
      snapshot: { prompt: 'shared', negativePrompt: '', promptPrefixId: '', promptPrefixText: '' },
      lastPrefixFallback: {
        modelKey: '',
        promptPrefixId: 'anime2d',
        promptPrefixText: 'masterpiece, anime',
        updatedAt: 9999,
      },
    });
    assert.equal(restoredNew.fromSavedModel, false);
    assert.equal(restoredNew.promptPrefixId, '');
    assert.equal(restoredNew.promptPrefixText, '');
  });
});
