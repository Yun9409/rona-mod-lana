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
  isTensorLoadingProgressLine,
  normalizeHiresFixStepsInput,
  normalizeMutuallyExclusiveEnhancement,
  parseSdLogProgressFromRingBuffer,
  resolveExclusiveEnhancementToggle,
  resolveHiresFixSteps,
  resolveImageModelDefaultPreset,
  resolveLanaProgressPresentation,
  resolvePreviewAspectRatio,
  resolveSdLogDiagnosticsView,
  shouldPollSdLogsLive,
  sliceSdServerCurrentRunLogs,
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

    // Turbo / lightning models (steps <= 8): half steps (ceil, min 2)
    assert.equal(resolveHiresFixSteps(0, 4), 2);
    assert.equal(resolveHiresFixSteps(undefined, 4), 2);
    assert.equal(resolveHiresFixSteps(0, 6), 3);
    assert.equal(resolveHiresFixSteps(0, 1), 2);
    assert.equal(resolveHiresFixSteps(0, 8), 4);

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
    assert.ok(samplingSrc.includes('자동 · ${resolvedHiresStepPreview}스텝'));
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

  it('slices sd-server ring buffer strictly after last generate_image / generating image: and excludes MB/s & GB/s tensor bars', () => {
    const cumulativeRingLog = [
      '[INFO] generating image: 832x1216',
      '| 51/54 - 1.12s/it',
      '| 54/54 - 1.10s/it',
      '[INFO] decode_first_stage completed, taking 3.10s',
      '[INFO] generate_image: seed=42 steps=4',
      '| 426/426 - 2.63GB/s',
      '| 128/426 - 890 MB/s',
      '| 1/4 - 2.40s/it',
    ].join('\n');

    const sliced = sliceSdServerCurrentRunLogs(cumulativeRingLog);
    assert.ok(!sliced.includes('51/54'), 'previous run 51/54 must be excluded');
    assert.ok(!sliced.includes('54/54'), 'previous run 54/54 must be excluded');
    assert.ok(sliced.includes('generate_image: seed=42'));

    assert.equal(isTensorLoadingProgressLine('| 426/426 - 2.63GB/s'), true);
    assert.equal(isTensorLoadingProgressLine('| 128/426 - 890 MB/s'), true);
    assert.equal(isTensorLoadingProgressLine('| 1/4 - 2.40s/it'), false);

    const parsed = parseSdLogProgressFromRingBuffer(cumulativeRingLog, { expectedTotal: 4 });
    assert.equal(parsed.step, 1);
    assert.equal(parsed.total, 4);
    assert.equal(parsed.stage, 'dit');

    // Only tensor loading lines after generating image: must yield step=0 (never 426/4)
    const onlyTensorLoadLog = [
      '[INFO] generating image: old run',
      '| 54/54 - 1.05s/it',
      '[INFO] generating image: new run',
      '| 426/426 - 2.63GB/s',
    ].join('\n');
    const parsedLoading = parseSdLogProgressFromRingBuffer(onlyTensorLoadLog, { expectedTotal: 4 });
    assert.equal(parsedLoading.step, 0);
    assert.equal(parsedLoading.total, 0);
  });

  it('clamps current <= total, rejects 426/4 & 85% jumps, and resets high-water to 0% on new generation start', () => {
    // New run starts cleanly at 0%
    const freshStart = resolveLanaProgressPresentation(
      { phase: 'SD 엔진 준비 중...', percent: 0 },
      Date.now(),
      { hiresFixEnabled: false, highWaterPercent: 0 }
    );
    assert.equal(freshStart.percent, 0);

    // Tensor speed bar phase must never parse as DiT or jump to 85%
    const tensorBar = resolveLanaProgressPresentation(
      { phase: '426/426 - 2.63GB/s', step: 426, totalSteps: 4, percent: 85 },
      Date.now(),
      { hiresFixEnabled: false, highWaterPercent: 0 }
    );
    assert.equal(tensorBar.stageKey, 'prep');
    assert.equal(tensorBar.step, 0);
    assert.ok(tensorBar.percent < 15, `tensor bar jumped to ${tensorBar.percent}%`);
    assert.ok(!tensorBar.stageBadge.includes('426'), `badge leaked 426: ${tensorBar.stageBadge}`);

    // Unclamped step 426/4 with bogus phase string must clamp step <= total and never show 426/4
    const clampedDit = resolveLanaProgressPresentation(
      { phase: 'DiT 샘플링 중 (426/4)', step: 426, totalSteps: 4, stage: 'sampling' },
      Date.now(),
      { hiresFixEnabled: false, highWaterPercent: 0 }
    );
    assert.equal(clampedDit.step, 4);
    assert.equal(clampedDit.totalSteps, 4);
    assert.equal(clampedDit.stageBadge, 'DiT 4/4');
    assert.ok(!clampedDit.phaseLabel.includes('426/4'));

    // Bogus rawPct=85 while actually on step 1/4 must NOT jump to 85%
    const noEarly85Jump = resolveLanaProgressPresentation(
      { phase: 'DiT 샘플링 중 (1/4)', step: 1, totalSteps: 4, percent: 85, stage: 'sampling' },
      Date.now(),
      { hiresFixEnabled: false, highWaterPercent: 0 }
    );
    assert.equal(noEarly85Jump.stageBadge, 'DiT 1/4');
    assert.ok(noEarly85Jump.percent <= 50, `step 1/4 jumped prematurely to ${noEarly85Jump.percent}%`);
  });

  it('splits Hires.fix progress into TE(0~10%) -> DiT(10~45%) -> Hires.fix(45~90%) -> VAE(90~100%)', () => {
    const te = resolveLanaProgressPresentation(
      { phase: 'TE 인코딩 중...', stage: 'conditioning', elapsedMs: 4000 },
      null,
      { hiresFixEnabled: true, highWaterPercent: 0 }
    );
    assert.equal(te.stageBadge, 'TE 인코딩');
    assert.ok(te.percent >= 0 && te.percent <= 10, `TE percent out of 0~10%: ${te.percent}`);

    const ditMid = resolveLanaProgressPresentation(
      { phase: 'DiT 샘플링 중 (2/4)', stage: 'sampling', step: 2, totalSteps: 4 },
      null,
      { hiresFixEnabled: true, highWaterPercent: te.percent }
    );
    assert.equal(ditMid.stageBadge, 'DiT 2/4');
    assert.ok(ditMid.percent >= 10 && ditMid.percent <= 45, `DiT percent out of 10~45%: ${ditMid.percent}`);

    const ditEnd = resolveLanaProgressPresentation(
      { phase: 'DiT 샘플링 중 (4/4)', stage: 'sampling', step: 4, totalSteps: 4 },
      null,
      { hiresFixEnabled: true, highWaterPercent: ditMid.percent }
    );
    assert.equal(ditEnd.stageBadge, 'DiT 4/4');
    assert.equal(ditEnd.percent, 45);

    const hiresMid = resolveLanaProgressPresentation(
      { phase: 'Hires.fix 2단계 디퓨전 중 (2/4)', stage: 'hires_fix', step: 2, totalSteps: 4 },
      null,
      { hiresFixEnabled: true, highWaterPercent: ditEnd.percent }
    );
    assert.equal(hiresMid.stageBadge, 'Hires.fix 2/4');
    assert.ok(hiresMid.percent >= 45 && hiresMid.percent <= 90, `Hires percent out of 45~90%: ${hiresMid.percent}`);

    const hiresEnd = resolveLanaProgressPresentation(
      { phase: 'Hires.fix 2단계 디퓨전 중 (4/4)', stage: 'hires_fix', step: 4, totalSteps: 4 },
      null,
      { hiresFixEnabled: true, highWaterPercent: hiresMid.percent }
    );
    assert.equal(hiresEnd.stageBadge, 'Hires.fix 4/4');
    assert.equal(hiresEnd.percent, 90);

    const vaeMid = resolveLanaProgressPresentation(
      { phase: 'VAE 디코딩 중...', stage: 'vae_decode', elapsedMs: 2000 },
      null,
      { hiresFixEnabled: true, highWaterPercent: hiresEnd.percent }
    );
    assert.equal(vaeMid.stageBadge, 'VAE 디코딩');
    assert.ok(vaeMid.percent >= 90 && vaeMid.percent <= 100, `VAE percent out of 90~100%: ${vaeMid.percent}`);
  });

  it('enforces mutual exclusion between Hires.fix and Auto Upscale with short notice', () => {
    const turnOnHires = resolveExclusiveEnhancementToggle('hires', true, {
      hiresFixEnabled: false,
      autoUpscale: true,
    });
    assert.equal(turnOnHires.hiresFixEnabled, true);
    assert.equal(turnOnHires.autoUpscale, false);
    assert.equal(turnOnHires.turnedOffOther, true);
    assert.ok(turnOnHires.notice && turnOnHires.notice.includes('Auto Upscale'));

    const turnOnUpscale = resolveExclusiveEnhancementToggle('upscale', true, {
      hiresFixEnabled: true,
      autoUpscale: false,
    });
    assert.equal(turnOnUpscale.hiresFixEnabled, false);
    assert.equal(turnOnUpscale.autoUpscale, true);
    assert.equal(turnOnUpscale.turnedOffOther, true);
    assert.ok(turnOnUpscale.notice && turnOnUpscale.notice.includes('Hires.fix'));

    assert.deepEqual(normalizeMutuallyExclusiveEnhancement(true, true), {
      hiresFixEnabled: true,
      autoUpscale: false,
    });

    const samplingSrc = readFileSync(
      path.join(repoRoot, 'src', 'components', 'LanaSamplingCard.tsx'),
      'utf8'
    );
    assert.ok(samplingSrc.includes('data-testid="generate-hires-upscale-exclusive-note"'));
  });

  it('preserves completed VAE duration badge (e.g. VAE 2.7s) when Auto Upscale runs afterward with 0ms', () => {
    // During active Auto Upscale where incoming progress/snap reports stageVaeMs=0
    const duringUpscale = resolveSdLogDiagnosticsView({
      runStatus: 'running',
      generating: true,
      progress: { stage: 'upscale', stageElapsedMs: 1400, stageVaeMs: 0, stageUpscaleMs: 1400 },
      snap: { alive: true, stage: 'upscale', stageVaeMs: 0, stageUpscaleMs: 1400 },
      frozenTimings: { stageTeMs: 1200, stageDitMs: 8500, stageVaeMs: 2700, stageUpscaleMs: 0 },
      liveTickMs: 1400,
    });
    assert.equal(duringUpscale.effVaeMs, 2700);
    assert.ok(
      duringUpscale.timingBadges.some((b) => b.text === 'VAE 2.7s'),
      `expected VAE 2.7s badge during upscale, got ${JSON.stringify(duringUpscale.timingBadges)}`
    );

    // After completion when final snap still reports stageVaeMs=0
    const afterUpscaleDone = resolveSdLogDiagnosticsView({
      runStatus: 'done',
      generating: false,
      progress: null,
      snap: {
        stage: 'ready',
        stageTeMs: 1200,
        stageDitMs: 8500,
        stageVaeMs: 0,
        stageUpscaleMs: 2100,
        recentLogs: '[INFO] generate_image\n[INFO] decode_first_stage completed, taking 2.70s\n',
      },
      frozenTimings: { stageTeMs: 1200, stageDitMs: 8500, stageVaeMs: 2700, stageUpscaleMs: 2100 },
      liveTickMs: 0,
      completedElapsedMs: 15000,
      hasCompletedResult: true,
    });
    assert.equal(afterUpscaleDone.effVaeMs, 2700);
    assert.ok(afterUpscaleDone.timingBadges.some((b) => b.text === 'VAE 2.7s'));
    assert.ok(afterUpscaleDone.timingBadges.some((b) => b.text === 'Upscale 2.1s'));
    assert.ok(afterUpscaleDone.timingQuick.includes('VAE 2.7s'));
  });

  it('omits HTTP XXX, 최근 로그, and exit= noise from surface statusLine while keeping clipboard diagnostics intact', () => {
    const noisySnap = {
      alive: true,
      exitCode: 137,
      stage: 'sampling',
      stageElapsedMs: 12000,
      stageTeMs: 1800,
      stageDitMs: 9200,
      stageVaeMs: 1500,
      lastLogAgeMs: 2400,
      lastPollHttpStatus: 200,
    };

    for (const cfg of [
      { runStatus: 'idle', generating: false, progress: null },
      { runStatus: 'running', generating: true, progress: { stage: 'sampling', stageElapsedMs: 5000, lastLogAgeMs: 1100, httpStatus: 200 } },
      { runStatus: 'done', generating: false, progress: null, completedElapsedMs: 14000, hasCompletedResult: true },
      { runStatus: 'cancelled', generating: false, progress: null },
      { runStatus: 'error', generating: false, progress: null },
    ]) {
      const view = resolveSdLogDiagnosticsView({
        ...cfg,
        snap: noisySnap,
        liveTickMs: cfg.generating ? 5000 : 0,
      });
      assert.equal(/HTTP\s*\d*/i.test(view.statusLine), false, `statusLine leaked HTTP: ${view.statusLine}`);
      assert.equal(view.statusLine.includes('최근 로그'), false, `statusLine leaked 최근 로그: ${view.statusLine}`);
      assert.equal(/exit=/i.test(view.statusLine), false, `statusLine leaked exit=: ${view.statusLine}`);
    }

    const appSrc = readFileSync(path.join(repoRoot, 'src', 'App.tsx'), 'utf8');
    // Main studio renders LanaSdLogViewer strictly on error or when opened via error banner button
    assert.ok(appSrc.includes('data-testid="notice-open-diag-logs"'));
    assert.ok(appSrc.includes("activeStudioMode === 'video' ? videoRunStatus : genRunStatus) === 'error'"));
    // Engine tab passes hideCollapsedStatus so collapsed header only displays clean title
    assert.ok(appSrc.includes('hideCollapsedStatus'));
    assert.ok(appSrc.includes('title="엔진 진단 로그"'));
    // Clipboard buildText still keeps full diagnostic details for debugging
    assert.ok(appSrc.includes('poll=HTTP ${s.lastPollHttpStatus}'));
    assert.ok(appSrc.includes('exit=${s.exitCode}'));
    assert.ok(appSrc.includes('cli=${s.cliArgsSummary}'));
    assert.ok(appSrc.includes('timing ${timingFields}'));
  });

  it('restores up-to-date DiT model defaults and shows CFG <= 1.0 negative prompt notice', () => {
    assert.deepEqual(resolveImageModelDefaultPreset('FLUX.2 Klein 4B'), {
      width: 1024,
      height: 1024,
      steps: 4,
      cfgScale: 1,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    });
    assert.deepEqual(resolveImageModelDefaultPreset('Qwen-Image 2.1 Turbo'), {
      width: 1024,
      height: 1024,
      steps: 8,
      cfgScale: 1,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    });
    assert.deepEqual(resolveImageModelDefaultPreset('MOSS-Image-Fast'), {
      width: 1024,
      height: 1024,
      steps: 4,
      cfgScale: 1,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    });
    assert.deepEqual(resolveImageModelDefaultPreset('MOSS-Image 4-step'), {
      width: 1024,
      height: 1024,
      steps: 4,
      cfgScale: 1,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    });
    assert.deepEqual(resolveImageModelDefaultPreset('MOSS-Image Base'), {
      width: 1024,
      height: 1024,
      steps: 25,
      cfgScale: 3.5,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    });
    assert.deepEqual(resolveImageModelDefaultPreset('MOSS-Image SFT'), {
      width: 1024,
      height: 1024,
      steps: 25,
      cfgScale: 3.5,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    });
    assert.deepEqual(resolveImageModelDefaultPreset('Anima Turbo v1'), {
      width: 832,
      height: 1216,
      steps: 10,
      cfgScale: 1.5,
      sampler: 'euler',
      scheduler: 'simple',
      clipSkip: -1,
    });

    const composerSrc = readFileSync(
      path.join(repoRoot, 'src', 'components', 'LanaPromptComposer.tsx'),
      'utf8'
    );
    assert.ok(composerSrc.includes('CFG 1.0 이하에서는 부정 프롬프트가 반영되지 않습니다'));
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
    const composerSrc = readFileSync(
      path.join(repoRoot, 'src', 'components', 'LanaPromptComposer.tsx'),
      'utf8'
    );
    for (const word of forbidden) {
      assert.equal(samplingSrc.includes(word), false, `forbidden word found in LanaSamplingCard.tsx: ${word}`);
      assert.equal(diagSrc.includes(word), false, `forbidden word found in sdLogDiagnostics.ts: ${word}`);
      assert.equal(composerSrc.includes(word), false, `forbidden word found in LanaPromptComposer.tsx: ${word}`);
    }
  });

  it('removes legacy parenthetical UI labels and hides server controls when serverIntegrationEnabled is false', async () => {
    const appSrc = readFileSync(path.join(repoRoot, 'src', 'App.tsx'), 'utf8');
    const samplingSrc = readFileSync(
      path.join(repoRoot, 'src', 'components', 'LanaSamplingCard.tsx'),
      'utf8'
    );
    const composerSrc = readFileSync(
      path.join(repoRoot, 'src', 'components', 'LanaPromptComposer.tsx'),
      'utf8'
    );
    const samplingOptionsMod = await import('../src/utils/samplingOptions.ts');

    const bannedLabels = [
      '이 폰 (로컬)',
      '이 폰 (로컬 SD)',
      '로컬 온디바이스',
      'PC 서버 (CUDA)',
      '모바일 (폰)',
      'PC (CUDA)',
      '0 (자동)',
      '기본값 (자동)',
    ];
    for (const bad of bannedLabels) {
      assert.equal(appSrc.includes(bad), false, `banned label leaked in App.tsx: ${bad}`);
      assert.equal(samplingSrc.includes(bad), false, `banned label leaked in LanaSamplingCard.tsx: ${bad}`);
      assert.equal(composerSrc.includes(bad), false, `banned label leaked in LanaPromptComposer.tsx: ${bad}`);
    }

    for (const opt of [
      ...samplingOptionsMod.SDCPP_SAMPLER_OPTIONS,
      ...samplingOptionsMod.REMOTE_EXTRA_SAMPLER_OPTIONS,
      ...samplingOptionsMod.SDCPP_SCHEDULER_OPTIONS,
      ...samplingOptionsMod.REMOTE_EXTRA_SCHEDULER_OPTIONS,
      ...samplingOptionsMod.getSamplerOptionsForBackend('sd', 'custom_sampler_x'),
      ...samplingOptionsMod.getSchedulerOptionsForBackend('sd', 'custom_sched_x'),
    ]) {
      assert.equal(/[()]/.test(opt.label), false, `unexpected parens in sampling option: ${opt.label}`);
    }

    // Server toggle & polling guards when serverIntegrationEnabled is false
    assert.ok(
      appSrc.includes('const serverIntegrationEnabled = isDesktopHost ? true : studio?.serverIntegrationEnabled !== false;')
    );
    assert.ok(appSrc.includes('if (!window.rona || !serverIntegrationEnabled) return;'));
    assert.ok(appSrc.includes('if (!isDesktopHost && !serverIntegrationEnabled) return null;'));
    assert.ok(appSrc.includes("!(!serverIntegrationEnabled && b.id === 'server')"));
  });

  it('hides HTP detail from general backend badge/info and defaults Hires.fix to latent interpolation', async () => {
    const diagMod = await import('../src/utils/sdLogDiagnostics.ts');
    assert.equal(diagMod.summarizeBackendBadge('Hexagon NPU (HTP0)'), 'Hexagon NPU');
    assert.equal(diagMod.summarizeBackendBadge('Hexagon NPU (HTP0~3 풀로드)'), 'Hexagon NPU');
    assert.equal(diagMod.summarizeBackendBadge('Hexagon HTP'), 'Hexagon NPU');
    assert.equal(
      diagMod.normalizeBackendDisplayLabel('Hexagon NPU (HTP0) · VAE:CPU'),
      'Hexagon NPU · VAE:CPU'
    );

    assert.equal(diagMod.resolveHiresUpscaleModeFromSnapshot({}), 'latent');
    assert.equal(
      diagMod.resolveHiresUpscaleModeFromSnapshot({
        hiresFixUpscaler: 'Latent (bicubic antialiased)',
      }),
      'latent'
    );
    assert.equal(
      diagMod.resolveHiresUpscaleModeFromSnapshot({ hiresFixUpscaler: 'esrgan' }),
      'esrgan'
    );
    assert.equal(
      diagMod.toHiresFixUpscalerValue('latent'),
      'Latent (bicubic antialiased)'
    );
    assert.equal(diagMod.toHiresFixUpscalerValue('esrgan'), 'esrgan');

    const samplingSrc = readFileSync(
      path.join(repoRoot, 'src', 'components', 'LanaSamplingCard.tsx'),
      'utf8'
    );
    assert.ok(samplingSrc.includes('잠재 공간 고속'));
    assert.ok(samplingSrc.includes('ESRGAN 픽셀'));
    assert.ok(samplingSrc.includes('모바일 고해상도는 1.5× 또는 Auto Upscale ×2가 훨씬 빠릅니다.'));
  });
});
