import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  clampStageTimingsToTotal,
  computeHiresFixTargetSize,
  generateBatchSeeds,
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

  it('contains no forbidden UI words in modified Lana components', () => {
    const forbidden = ['공식', '호환판', '완전판', '최종', '완벽', '초고도', '원본 기준'];
    const samplingSrc = readFileSync(
      path.join(repoRoot, 'src', 'components', 'LanaSamplingCard.tsx'),
      'utf8'
    );
    for (const word of forbidden) {
      assert.equal(samplingSrc.includes(word), false, `forbidden word found in LanaSamplingCard.tsx: ${word}`);
    }
  });
});
