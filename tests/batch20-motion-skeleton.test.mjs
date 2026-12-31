import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readNorm(relPath) {
  return readFileSync(path.join(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

describe('Batch 20: Lana Studio 12-motion primitives, eased shimmer progress bars & skeleton replacement', () => {
  it('1) Defines shared motion CSS tokens, skeletons, shimmer & prefers-reduced-motion in src/index.css', () => {
    const css = readNorm('src/index.css');
    assert.ok(css.includes('--rona-ease-out: cubic-bezier(0.22, 1, 0.36, 1)'));
    assert.ok(css.includes('--rona-ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1)'));
    assert.ok(css.includes('.kora-skeleton'));
    assert.ok(css.includes('.rona-progress-shimmer'));
    assert.ok(css.includes('.rona-blur-up-img'));
    assert.ok(css.includes('.rona-scroll-fade-x'));
    assert.ok(css.includes('.rona-checkmark-path'));
    assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));

    const mainTsx = readNorm('src/main.tsx');
    assert.ok(mainTsx.includes("import './index.css'"));
  });

  it('2) Exports MarqueeText, CountUpNumber, TypewriterText, SlidingSegmentedTrack, BlurUpImage, AnimatedCheckmark & haptics', () => {
    const primitives = readNorm('src/components/MotionPrimitives.tsx');
    for (const sym of [
      'export const MarqueeText',
      'export const CountUpNumber',
      'export const TypewriterText',
      'export function SlidingSegmentedTrack',
      'export const BlurUpImage',
      'export const AnimatedCheckmark',
    ]) {
      assert.ok(primitives.includes(sym), `Missing primitive export: ${sym}`);
    }

    const haptics = readNorm('src/utils/haptics.ts');
    assert.ok(haptics.includes('export function triggerLightHaptic'));
    assert.ok(haptics.includes('export function triggerSuccessHaptic'));
    assert.ok(haptics.includes('export function prefersReducedMotion'));
  });

  it('3) Upgrades progress bars to duration-500 shimmer, interpolates percent/elapsed, applies SlidingSegmentedTrack/BlurUpImage/Checkmark & replaces 3 plain loading texts', () => {
    const appSrc = readNorm('src/App.tsx');

    // Progress bars use duration-500 + shimmer
    const shimmerBars = appSrc.match(/rona-progress-shimmer[^\n"]*duration-500/g) || [];
    assert.ok(shimmerBars.length >= 4, `expected >= 4 duration-500 shimmer progress bars, got ${shimmerBars.length}`);

    // Motion primitives integrated into App.tsx
    assert.ok(appSrc.includes('<CountUpNumber'));
    assert.ok(appSrc.includes('<TypewriterText text={liveProg.phaseLabel}'));
    assert.ok(appSrc.includes('<MarqueeText'));
    assert.ok(appSrc.includes('<SlidingSegmentedTrack<StudioTab>'));
    assert.ok(appSrc.includes("SlidingSegmentedTrack<'sd' | 'server'>"));
    assert.ok(appSrc.includes('rona-scroll-fade-x'));
    assert.ok(appSrc.includes('<BlurUpImage'));
    assert.ok(appSrc.includes('<AnimatedCheckmark'));
    assert.ok(appSrc.includes('triggerSuccessHaptic('));

    // 3 plain loading strings replaced with skeletons
    assert.equal(appSrc.includes(": '불러오는 중...'"), false);
    assert.equal(appSrc.includes('<span>모델 목록을 불러오는 중...</span>'), false);
    assert.equal(appSrc.includes('<span>서버 목록 불러오는 중...</span>'), false);
    assert.ok(appSrc.includes('<SkeletonRowList'));
  });

  it('4) Keeps package.json and manifest.json version synced (>= 1.1.50) and resolves modal button-name & contrast warnings', () => {
    const pkg = JSON.parse(readNorm('package.json'));
    const manifest = JSON.parse(readNorm('manifest.json'));
    assert.equal(pkg.version, manifest.version);
    assert.equal(pkg.version, '1.1.51');

    const appSrc = readNorm('src/App.tsx');
    const presetsSrc = readNorm('src/components/LanaPromptPresetsCard.tsx');
    const samplingSrc = readNorm('src/components/LanaSamplingCard.tsx');
    assert.ok(appSrc.includes('aria-label="모델 목록 닫기"'));
    assert.equal(presetsSrc.includes('text-slate-400 dark:text-slate-500'), false);
    assert.equal(samplingSrc.includes('text-slate-400 dark:text-slate-500'), false);
    assert.equal(appSrc.includes('text-slate-400 dark:text-slate-500'), false);
  });
});
