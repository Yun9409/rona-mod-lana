import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildStageTimingBadges,
  clampStageTimingsToTotal,
  computeHiresFixTargetSize,
  generateBatchSeeds,
  normalizeHiresFixStepsInput,
  resolveHiresFixSteps,
  resolvePreviewAspectRatio,
  resolveSdLogDiagnosticsView,
  shouldPollSdLogsLive,
} from '../src/utils/sdLogDiagnostics.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');

describe('Lana batch seed uniqueness, Hires.fix sizing, SD log diag guards & preview aspect', () => {
  it('generates 3 distinct positive seeds (1..2147483647) for 3-image batch when seed=-1', () => {
    const seeds = generateBatchSeeds(-1, 3, 123456);
    assert.equal(seeds.length, 3);
    assert.equal(new Set(seeds).size, 3);
    for (const s of seeds) {
      assert.equal(Number.isInteger(s), true);
      assert.ok(s >= 1 && s <= 2147483647, `seed out of range: ${s}`);
      assert.notEqual(s, 123456);
    }
  });

  it('never repeats seeds even if RNG returns identical values', () => {
    const seeds = generateBatchSeeds(-1, 3, 500, () => 0.25);
    assert.equal(seeds.length, 3);
    assert.equal(new Set(seeds).size, 3);
    for (const s of seeds) {
      assert.ok(s >= 1 && s <= 2147483647);
    }
  });

  it('computes Hires.fix 1.5x and 2x target resolutions rounded to multiples of 64', () => {
    assert.deepEqual(computeHiresFixTargetSize(832, 1216, 1.5), { width: 1280, height: 1856 });
    assert.deepEqual(computeHiresFixTargetSize(832, 1216, 2), { width: 1664, height: 2432 });
    assert.deepEqual(computeHiresFixTargetSize(1216, 832, 1.5), { width: 1856, height: 1280 });
  });

  it('immediately marks SD log diagnostics as 완료/실패/중단 and stops polling even if warm daemon reports alive=true', () => {
    const warmSnap = {
      alive: true,
      exitCode: 0,
      stage: 'sampling',
      stageElapsedMs: 140000,
      stageTeMs: 2500,
      stageDitMs: 115600,
      stageVaeMs: 4200,
      lastLogAgeMs: 1200,
      lastPollHttpStatus: 200,
    };

    // Completed run: status must be '완료', live polling must be OFF, DiT must not exceed total (97.7s)
    assert.equal(shouldPollSdLogsLive(true, 'live', false, 'done'), false);
    const doneView = resolveSdLogDiagnosticsView({
      runStatus: 'done',
      generating: false,
      progress: null,
      snap: warmSnap,
      frozenTimings: { stageTeMs: 2500, stageDitMs: 115600, stageVaeMs: 4200 },
      liveTickMs: 50000,
      completedElapsedMs: 97700,
      hasCompletedResult: true,
    });
    assert.equal(doneView.stateText, '완료');
    assert.equal(doneView.isRunning, false);
    assert.equal(doneView.stageMs, 0);
    assert.ok(doneView.effDitMs <= 97700, `DiT ${doneView.effDitMs} exceeded total 97700`);
    assert.ok(
      doneView.effTeMs + doneView.effDitMs + doneView.effVaeMs <= 97700,
      'sum of stages must not exceed total elapsed time'
    );
    assert.ok(!doneView.statusLine.includes('실행 중'));

    // Cancelled & error states
    assert.equal(shouldPollSdLogsLive(true, 'live', false, 'cancelled'), false);
    const cancelView = resolveSdLogDiagnosticsView({
      runStatus: 'cancelled',
      generating: false,
      progress: null,
      snap: warmSnap,
      liveTickMs: 0,
    });
    assert.equal(cancelView.stateText, '중단');

    const errorView = resolveSdLogDiagnosticsView({
      runStatus: 'error',
      generating: false,
      progress: null,
      snap: warmSnap,
      liveTickMs: 0,
    });
    assert.equal(errorView.stateText, '실패');

    // Re-entering screen with warm daemon (idle, generating=false) never shows '실행 중'
    const idleView = resolveSdLogDiagnosticsView({
      runStatus: 'idle',
      generating: false,
      progress: null,
      snap: warmSnap,
      liveTickMs: 0,
      hasCompletedResult: false,
    });
    assert.equal(idleView.stateText, '대기 중');
    assert.equal(idleView.effDitMs, 0);
    assert.ok(!idleView.statusLine.includes('실행 중'));

    // Active run polls live and shows '실행 중'
    assert.equal(shouldPollSdLogsLive(true, 'live', true, 'running'), true);
    const activeView = resolveSdLogDiagnosticsView({
      runStatus: 'running',
      generating: true,
      progress: { stage: 'sampling', stageElapsedMs: 12000, stageDitMs: 12000 },
      snap: null,
      liveTickMs: 12000,
    });
    assert.equal(activeView.stateText, '실행 중');
    assert.equal(activeView.isRunning, true);
  });

  it('clamps DiT / TE / VAE stage timings cleanly below total elapsed time', () => {
    const clamped = clampStageTimingsToTotal(3000, 115600, 4000, 97700);
    assert.equal(clamped.stageTeMs, 3000);
    assert.equal(clamped.stageVaeMs, 4000);
    assert.equal(clamped.stageDitMs, 90700);
    assert.equal(clamped.stageTeMs + clamped.stageDitMs + clamped.stageVaeMs, 97700);
  });

  it('matches preview card aspect ratio to landscape, square, and portrait outputs', () => {
    assert.deepEqual(resolvePreviewAspectRatio({ width: 1216, height: 832 }), {
      ratioW: 1216,
      ratioH: 832,
    });
    assert.deepEqual(resolvePreviewAspectRatio({ width: 1344, height: 768 }), {
      ratioW: 1344,
      ratioH: 768,
    });
    assert.deepEqual(resolvePreviewAspectRatio(null, { width: 1024, height: 1024 }), {
      ratioW: 1024,
      ratioH: 1024,
    });
    assert.deepEqual(resolvePreviewAspectRatio({ width: 400, height: 2000 }), {
      ratioW: 9,
      ratioH: 16,
    });
  });

  it('defaults Hires.fix steps to 0 (auto) with turbo/normal split and manual override priority', () => {
    assert.equal(normalizeHiresFixStepsInput(undefined), 0);
    assert.equal(normalizeHiresFixStepsInput(null), 0);
    assert.equal(normalizeHiresFixStepsInput(0), 0);
    assert.equal(normalizeHiresFixStepsInput(-3), 0);

    // Turbo / lightning models (steps <= 8): keep base steps (min 2)
    assert.equal(resolveHiresFixSteps(0, 4), 4);
    assert.equal(resolveHiresFixSteps(undefined, 4), 4);
    assert.equal(resolveHiresFixSteps(0, 1), 2);
    assert.equal(resolveHiresFixSteps(0, 8), 8);

    // Normal models (steps > 8): Math.max(4, Math.round(steps * 0.5))
    assert.equal(resolveHiresFixSteps(0, 9), 5);
    assert.equal(resolveHiresFixSteps(0, 20), 10);
    assert.equal(resolveHiresFixSteps(0, 24), 12);
    assert.equal(resolveHiresFixSteps(0, 30), 15);

    // Manual positive input always takes precedence
    assert.equal(resolveHiresFixSteps(12, 4), 12);
    assert.equal(resolveHiresFixSteps(6, 20), 6);
  });

  it('orders Hires.fix above Auto Upscale and shows auto step preview in LanaSamplingCard', () => {
    const samplingSrc = readFileSync(
      path.join(repoRoot, 'src', 'components', 'LanaSamplingCard.tsx'),
      'utf8'
    );
    const hiresIdx = samplingSrc.indexOf('data-testid="generate-hires-fix-box"');
    const upscaleIdx = samplingSrc.indexOf('data-testid="generate-auto-upscale-box"');
    assert.ok(hiresIdx > 0 && upscaleIdx > 0, 'both Hires.fix and Auto Upscale boxes must exist');
    assert.ok(hiresIdx < upscaleIdx, 'Hires.fix box must appear above Auto Upscale box');
    assert.ok(samplingSrc.includes('fallbackOnEmpty={0}'));
    assert.ok(samplingSrc.includes('자동 (${resolvedHiresStepPreview}스텝 적용)'));
  });

  it('supports 5-stage SD log labels, executed-only timing badges, and immediate error reflection', () => {
    const stages = [
      ['conditioning', 'TE'],
      ['sampling', 'DiT'],
      ['hires_fix', 'Hires'],
      ['vae_decode', 'VAE'],
      ['upscale', 'Upscale'],
    ];
    for (const [stage, expectedLabel] of stages) {
      const view = resolveSdLogDiagnosticsView({
        runStatus: 'running',
        generating: true,
        progress: { stage, stageElapsedMs: 3200 },
        snap: null,
        liveTickMs: 3200,
      });
      assert.equal(view.stageLabel, expectedLabel, `stage ${stage} -> ${expectedLabel}`);
      assert.equal(view.stateText, '실행 중');
    }

    // Omit unused stages (Hires & Upscale = 0)
    const threeStageBadges = buildStageTimingBadges({
      stageTeMs: 1200,
      stageDitMs: 5000,
      stageHiresMs: 0,
      stageVaeMs: 1500,
      stageUpscaleMs: 0,
    });
    assert.deepEqual(
      threeStageBadges.map((b) => b.text),
      ['TE 1.2s', 'DiT 5.0s', 'VAE 1.5s']
    );

    // Include all 5 stages when executed
    const fiveStageView = resolveSdLogDiagnosticsView({
      runStatus: 'done',
      generating: false,
      progress: null,
      snap: {
        stage: 'ready',
        stageTeMs: 1200,
        stageDitMs: 5000,
        stageHiresMs: 3400,
        stageVaeMs: 1500,
        stageUpscaleMs: 2100,
      },
      liveTickMs: 0,
      completedElapsedMs: 15000,
      hasCompletedResult: true,
    });
    assert.deepEqual(
      fiveStageView.timingBadges.map((b) => b.text),
      ['TE 1.2s', 'DiT 5.0s', 'Hires 3.4s', 'VAE 1.5s', 'Upscale 2.1s']
    );
    assert.equal(
      fiveStageView.timingQuick,
      'TE 1.2s · DiT 5.0s · Hires 3.4s · VAE 1.5s · Upscale 2.1s'
    );

    // Native error immediately flips stateText to '실패' and halts elapsed counter
    const nativeErrView = resolveSdLogDiagnosticsView({
      runStatus: 'running',
      generating: true,
      progress: { stage: 'hires_fix', stageElapsedMs: 4000 },
      snap: { alive: true, stage: 'error', stageElapsedMs: 0 },
      liveTickMs: 9000,
    });
    assert.equal(nativeErrView.stateText, '실패');
    assert.equal(nativeErrView.stageLabel, '실패');
    assert.equal(nativeErrView.isRunning, false);
    assert.equal(nativeErrView.stageMs, 0);
  });

  it('contains no forbidden UI words in modified Lana components', () => {
    const forbidden = ['공식', '호환', '호환판', '완전판', '최종', '완전', '완벽', '초고도', '원본 기준'];
    const samplingSrc = readFileSync(
      path.join(repoRoot, 'src', 'components', 'LanaSamplingCard.tsx'),
      'utf8'
    );
    const diagSrc = readFileSync(
      path.join(repoRoot, 'src', 'utils', 'sdLogDiagnostics.ts'),
      'utf8'
    );
    for (const word of forbidden) {
      assert.equal(samplingSrc.includes(word), false, `forbidden word found in LanaSamplingCard.tsx: ${word}`);
      assert.equal(diagSrc.includes(word), false, `forbidden word found in sdLogDiagnostics.ts: ${word}`);
    }
  });
});
