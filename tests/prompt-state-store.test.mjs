import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_LANA_PREFIX_PRESETS,
  addPrefixPreset,
  deletePrefixPreset,
  loadLastPrefixState,
  loadLegacyPresetsMigratedFlag,
  loadLocalPerModelPrompts,
  loadLocalPrefixPresets,
  mergePerModelPromptMaps,
  mergePrefixPresets,
  migrateLegacyPresetsToPrefixPresets,
  normalizePrefixPresetList,
  resolveModelPromptKey,
  resolveModelSwitchTargetState,
  resolveRestoredModelPromptState,
  saveLastPrefixState,
  saveLegacyPresetsMigratedFlag,
  saveLocalPerModelPrompts,
  saveLocalPrefixPresets,
  updatePrefixPreset,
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

describe('Lana 프롬프트 접두사 프리셋 · 긍정/부정 분리 저장 · 모델별 개별 저장/복원', () => {
  it('기본 프리셋이 0건([])이며 빈 저장소 병합 시 기본 칩을 주입하지 않는다', () => {
    assert.deepEqual(DEFAULT_LANA_PREFIX_PRESETS, []);
    assert.deepEqual(mergePrefixPresets([], []), []);
    assert.deepEqual(mergePrefixPresets(null, null), []);
    // 구버전 빈 "none" 칩은 고정 토글 칩과 중복되지 않도록 정규화 시 제거됨
    assert.deepEqual(
      normalizePrefixPresetList([{ id: 'none', label: '사용 안 함', prefix: '' }]),
      []
    );
  });

  it('사용자 프리셋 추가·수정·마지막 1개 삭제([]) 후 재진입해도 정확히 보존된다', () => {
    const ls = createMemoryStorage();
    const initial = mergePrefixPresets([], loadLocalPrefixPresets(ls));
    assert.deepEqual(initial, []);

    // 1) 긍정·부정 접두사 포함 프리셋 추가
    const added = addPrefixPreset(
      initial,
      '수채화',
      'watercolor, soft pastel',
      'harsh shadow, 3d render',
      1000
    );
    assert.ok(added);
    assert.equal(added.created.label, '수채화');
    assert.equal(added.created.prefix, 'watercolor, soft pastel');
    assert.equal(added.created.negativePrefix, 'harsh shadow, 3d render');
    saveLocalPrefixPresets(added.nextPresets, ls);

    // 2) 재진입 복원 확인
    const reloaded = loadLocalPrefixPresets(ls);
    assert.equal(reloaded.length, 1);
    assert.equal(reloaded[0].label, '수채화');
    assert.equal(reloaded[0].negativePrefix, 'harsh shadow, 3d render');

    // 3) 기존 프리셋 수정
    const edited = updatePrefixPreset(reloaded, added.created.id, {
      label: '수채화 V2',
      prefix: 'watercolor, dreamy light',
      negativePrefix: 'lowres, worst quality',
    });
    assert.ok(edited);
    saveLocalPrefixPresets(edited.nextPresets, ls);
    const reloadedAfterEdit = loadLocalPrefixPresets(ls);
    assert.equal(reloadedAfterEdit.length, 1);
    assert.equal(reloadedAfterEdit[0].label, '수채화 V2');
    assert.equal(reloadedAfterEdit[0].prefix, 'watercolor, dreamy light');
    assert.equal(reloadedAfterEdit[0].negativePrefix, 'lowres, worst quality');

    // 4) 마지막 남은 사용자 프리셋 1개도 삭제해 빈 배열 [] 저장 가능
    const afterDel = deletePrefixPreset(reloadedAfterEdit, added.created.id);
    assert.deepEqual(afterDel, []);
    saveLocalPrefixPresets(afterDel, ls);
    assert.deepEqual(loadLocalPrefixPresets(ls), []);
    assert.deepEqual(mergePrefixPresets([], loadLocalPrefixPresets(ls)), []);
  });

  it('구 lana_presets_v1의 커스텀(builtin !== true) 항목만 1회 무손실 마이그레이션한다', () => {
    const ls = createMemoryStorage();
    assert.equal(loadLegacyPresetsMigratedFlag(ls), false);

    const legacy = [
      {
        id: 'illustrious-hq',
        name: '애니 고화질',
        prefix: 'masterpiece',
        negative: 'lowres',
        builtin: true,
      },
      {
        id: 'preset-custom-1',
        name: '유화 커스텀',
        prefix: 'oil painting, canvas texture',
        negative: 'plastic, anime',
      },
    ];
    const migrated = migrateLegacyPresetsToPrefixPresets(legacy, []);
    assert.equal(migrated.migratedCount, 1);
    assert.deepEqual(migrated.nextPresets, [
      {
        id: 'preset-custom-1',
        label: '유화 커스텀',
        prefix: 'oil painting, canvas texture',
        negativePrefix: 'plastic, anime',
      },
    ]);

    saveLegacyPresetsMigratedFlag(ls);
    assert.equal(loadLegacyPresetsMigratedFlag(ls), true);

    // 중복 호출 시 동일 항목이 중복 누적되지 않음
    const second = migrateLegacyPresetsToPrefixPresets(legacy, migrated.nextPresets);
    assert.equal(second.migratedCount, 0);
    assert.equal(second.nextPresets.length, 1);
  });

  it('라나 닫기·재진입·앱 재시작 후에도 긍정·부정 접두사와 긍정·부정 본문이 분리 보존된다', () => {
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
        negativePrompt: 'bad hands, extra fingers',
        promptPrefixId: 'prefix-user-1',
        promptPrefixText: 'masterpiece, best quality, absurdres',
        promptNegativePrefixText: 'lowres, worst quality',
      },
      10_000
    );
    saveLocalPerModelPrompts(map1, ls);
    saveLastPrefixState(
      {
        modelKey: key,
        promptPrefixId: 'prefix-user-1',
        promptPrefixText: 'masterpiece, best quality, absurdres',
        promptNegativePrefixText: 'lowres, worst quality',
        updatedAt: 10_000,
      },
      ls
    );

    const reloadedMap = loadLocalPerModelPrompts(ls);
    const restored = resolveRestoredModelPromptState({
      modelKey: key,
      perModelMap: reloadedMap,
      snapshot: {
        prompt: '',
        negativePrompt: '',
        promptPrefixId: '',
        promptPrefixText: '',
        promptNegativePrefixText: '',
      },
      lastPrefixFallback: loadLastPrefixState(ls),
    });

    assert.equal(restored.fromSavedModel, true);
    assert.equal(restored.promptPrefixId, 'prefix-user-1');
    assert.equal(restored.promptPrefixText, 'masterpiece, best quality, absurdres');
    assert.equal(restored.promptNegativePrefixText, 'lowres, worst quality');
    assert.equal(restored.prompt, '1girl, silver hair, night sky');
    assert.equal(restored.negativePrompt, 'bad hands, extra fingers');
  });

  it('모델 A와 모델 B의 긍정/부정 프롬프트·긍정/부정 접두사가 모델별로 독립 저장·복원된다', () => {
    const ls = createMemoryStorage();
    const modelA = resolveModelPromptKey({
      imageBackend: 'server',
      serverSelectedModelId: 'checkpoints:anime-xl.safetensors',
    });
    const modelB = resolveModelPromptKey({
      imageBackend: 'server',
      serverSelectedModelId: 'diffusion_models:flux-dev.gguf',
    });

    let map = upsertModelPromptState(
      {},
      modelA,
      {
        prompt: '1girl, blue dress, anime style',
        negativePrompt: 'bad anatomy, blurry',
        promptPrefixId: 'preset-a',
        promptPrefixText: 'masterpiece, best quality, anime illustration',
        promptNegativePrefixText: 'lowres, worst quality',
      },
      1000
    );
    map = upsertModelPromptState(
      map,
      modelB,
      {
        prompt: 'editorial fashion photo of a woman in Seoul rain',
        negativePrompt: 'cartoon, oversaturated',
        promptPrefixId: 'preset-b',
        promptPrefixText: 'photorealistic, raw photo, 8k uhd',
        promptNegativePrefixText: 'cgi, illustration',
      },
      2000
    );
    saveLocalPerModelPrompts(map, ls);

    const persisted = mergePerModelPromptMaps(loadLocalPerModelPrompts(ls), null);
    const restoredA = resolveRestoredModelPromptState({
      modelKey: modelA,
      perModelMap: persisted,
      snapshot: {
        prompt: '',
        negativePrompt: '',
        promptPrefixId: '',
        promptPrefixText: '',
        promptNegativePrefixText: '',
      },
    });
    assert.equal(restoredA.prompt, '1girl, blue dress, anime style');
    assert.equal(restoredA.negativePrompt, 'bad anatomy, blurry');
    assert.equal(restoredA.promptPrefixId, 'preset-a');
    assert.equal(restoredA.promptPrefixText, 'masterpiece, best quality, anime illustration');
    assert.equal(restoredA.promptNegativePrefixText, 'lowres, worst quality');

    const restoredB = resolveRestoredModelPromptState({
      modelKey: modelB,
      perModelMap: persisted,
      snapshot: {
        prompt: '',
        negativePrompt: '',
        promptPrefixId: '',
        promptPrefixText: '',
        promptNegativePrefixText: '',
      },
    });
    assert.equal(restoredB.prompt, 'editorial fashion photo of a woman in Seoul rain');
    assert.equal(restoredB.negativePrompt, 'cartoon, oversaturated');
    assert.equal(restoredB.promptPrefixId, 'preset-b');
    assert.equal(restoredB.promptPrefixText, 'photorealistic, raw photo, 8k uhd');
    assert.equal(restoredB.promptNegativePrefixText, 'cgi, illustration');
  });

  it('모델 전환 시 본문 프롬프트는 공유·유지하고 신규 모델은 긍정/부정 접두사 빈칸·네거티브 초기화로 격리한다', () => {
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
        promptPrefixId: 'preset-a',
        promptPrefixText: 'masterpiece, best quality, anime illustration',
        promptNegativePrefixText: 'lowres, worst quality',
        negativePrompt: 'bad hands',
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
        negativePrompt: 'bad hands',
        promptPrefixId: 'preset-a',
        promptPrefixText: 'masterpiece, best quality, anime illustration',
        promptNegativePrefixText: 'lowres, worst quality',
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
    assert.equal(toNew.promptNegativePrefixText, '');
    assert.equal(toNew.negativePrompt, '');
    assert.equal(toNew.savedSettingSet, undefined);

    // 2) 신규 모델에서 본문 프롬프트 수정 후 모델 A 복귀
    const backToA = resolveModelSwitchTargetState({
      targetKey: modelAKey,
      currentPrompt: '1girl holding umbrella in neon rain, updated shared prompt',
      perModelSettings,
      perModelPrompts,
    });
    assert.equal(backToA.hasSavedHistory, true);
    assert.equal(backToA.prompt, '1girl holding umbrella in neon rain, updated shared prompt');
    assert.equal(backToA.promptPrefixId, 'preset-a');
    assert.equal(backToA.promptPrefixText, 'masterpiece, best quality, anime illustration');
    assert.equal(backToA.promptNegativePrefixText, 'lowres, worst quality');
    assert.equal(backToA.negativePrompt, 'bad hands');
    assert.equal(backToA.savedSettingSet?.steps, 28);

    // 3) 초기 복원 시 다른 모델의 lastPrefixFallback이 신규 모델로 누출되지 않아야 함
    const restoredNew = resolveRestoredModelPromptState({
      modelKey: newModelKey,
      perModelMap: perModelPrompts,
      snapshot: {
        prompt: 'shared',
        negativePrompt: '',
        promptPrefixId: '',
        promptPrefixText: '',
        promptNegativePrefixText: '',
      },
      lastPrefixFallback: {
        modelKey: '',
        promptPrefixId: 'preset-a',
        promptPrefixText: 'masterpiece, anime',
        promptNegativePrefixText: 'lowres',
        updatedAt: 9999,
      },
    });
    assert.equal(restoredNew.fromSavedModel, false);
    assert.equal(restoredNew.promptPrefixId, '');
    assert.equal(restoredNew.promptPrefixText, '');
    assert.equal(restoredNew.promptNegativePrefixText, '');
  });
});
