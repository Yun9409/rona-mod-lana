import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  resolveLocalTaeDecodeState,
  resolveResultSeedBarState,
} from '../src/utils/seedControl.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

describe('Lana result seed pin/unpin controls, TAE toggle & switch state sync', () => {
  it('separates read-only seed badge from pin/unpin pill button transitions', () => {
    const randomState = resolveResultSeedBarState(-1, 881234, true);
    assert.equal(randomState.isPinned, false);
    assert.equal(randomState.badgeText, '랜덤');
    assert.equal(randomState.buttonLabel, '이 시드 고정');
    assert.equal(randomState.nextSeed, 881234);
    assert.equal(randomState.toastMessage, '시드 881234 고정됨');

    const pinnedState = resolveResultSeedBarState(881234, 881234, true);
    assert.equal(pinnedState.isPinned, true);
    assert.equal(pinnedState.badgeText, '고정됨');
    assert.equal(pinnedState.buttonLabel, '고정 해제');
    assert.equal(pinnedState.nextSeed, -1);
    assert.equal(pinnedState.toastMessage, '랜덤 시드(-1)로 전환됨');

    const differentFixedState = resolveResultSeedBarState(42, 881234, false);
    assert.equal(differentFixedState.isPinned, false);
    assert.equal(differentFixedState.badgeText, '');
    assert.equal(differentFixedState.buttonLabel, '이 시드 고정');
    assert.equal(differentFixedState.nextSeed, 881234);
  });

  it('resolves local TAE availability and decode mode accurately', () => {
    assert.deepEqual(
      resolveLocalTaeDecodeState({
        serverBackendActive: false,
        selectedModel: { taePath: '/vault/vae/taef2.safetensors' },
        snapshot: { hasTae: true, taeDecodeMode: 'fast_decode' },
      }),
      { available: true, mode: 'fast_decode' }
    );

    assert.deepEqual(
      resolveLocalTaeDecodeState({
        serverBackendActive: false,
        selectedModel: {},
        snapshot: { hasTae: false, taeDecodeMode: 'preview_only' },
      }),
      { available: false, mode: 'preview_only' }
    );

    assert.deepEqual(
      resolveLocalTaeDecodeState({
        serverBackendActive: false,
        selectedModel: {},
        snapshot: { taeAvailable: true, taeDecodeMode: 'preview_only' },
      }),
      { available: true, mode: 'preview_only' }
    );

    assert.deepEqual(
      resolveLocalTaeDecodeState({
        serverBackendActive: true,
        selectedModel: { taePath: '/vault/vae/taef2.safetensors' },
        snapshot: { hasTae: true, taeDecodeMode: 'fast_decode' },
      }),
      { available: false, mode: 'preview_only' }
    );
  });

  it('keeps seed result bar split, removes duplicate commitParamPatch in handleGenerate, and syncs upscale payload', () => {
    const appSrc = readFileSync(path.join(repoRoot, 'src', 'App.tsx'), 'utf8');
    const seedCtrlSrc = readFileSync(
      path.join(repoRoot, 'src', 'utils', 'seedControl.ts'),
      'utf8'
    );

    // Old borderless plain-text button must be gone
    assert.equal(appSrc.includes('Seed {latestResult.seed} 고정'), false);
    assert.ok(appSrc.includes('resolveResultSeedBarState'));
    assert.ok(appSrc.includes('h-7 px-2.5 rounded-lg'));
    assert.ok(appSrc.includes('TAE 디코딩 방식'));
    assert.ok(appSrc.includes('미리보기 전용'));
    assert.ok(appSrc.includes('고속 디코딩'));

    // Duplicate commitParamPatch(workState) inside handleGenerate must be removed
    assert.equal(appSrc.includes('void commitParamPatch(workState);'), false);

    // Upscale fields included in generate payload
    assert.ok(appSrc.includes('autoUpscale: workState.autoUpscale'));
    assert.ok(appSrc.includes('autoUpscaleScale: workState.autoUpscaleScale'));
    assert.ok(appSrc.includes('hiresUpscalerModel: workState.hiresUpscalerModel'));
    assert.ok(appSrc.includes('hiresTileSize: workState.hiresTileSize'));

    // No forbidden marketing words in new/modified strings
    const forbidden = ['공식', '호환', '호환판', '완전판', '최종', '완전', '완벽', '초고도', '원본 기준'];
    for (const word of forbidden) {
      assert.equal(seedCtrlSrc.includes(word), false, `forbidden word in seedControl.ts: ${word}`);
    }
  });
});
