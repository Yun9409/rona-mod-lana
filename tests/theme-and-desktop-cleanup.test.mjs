import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function readNorm(relPath) {
  return readFileSync(path.join(repoRoot, relPath), 'utf8').replace(/\r\n/g, '\n');
}

describe('Lana 4-theme accent unification & desktop mobile_node removal', () => {
  it('defines unified 4-theme accent tokens in src/styles.css', () => {
    const css = readNorm('src/styles.css');
    assert.match(css, /--kora-accent:\s*#29b6f6;/);
    assert.match(css, /--kora-accent:\s*#ec4899;/);
    assert.match(css, /--kora-accent:\s*#38bdf8;/);
    assert.match(css, /--kora-accent-border:\s*rgba\(56,\s*189,\s*248,\s*0\.35\);/);
    assert.match(css, /--kora-accent:\s*#f472b6;/);
    assert.match(css, /--kora-accent-border:\s*rgba\(244,\s*114,\s*182,\s*0\.38\);/);
    assert.match(css, /\.kora-input:focus/);
    assert.match(css, /input\[type="range"\]\.lana-range-slider/);

    const pkg = JSON.parse(readNorm('package.json'));
    const lock = JSON.parse(readNorm('package-lock.json'));
    assert.equal(lock.version, pkg.version);
    assert.equal(lock.packages[''].version, pkg.version);
  });

  it('removes desktop mobile_node switcher/copy and hardcoded #29B6F6 / #F472B6 / violet / sky controls', () => {
    const files = [
      'src/App.tsx',
      'src/components/LanaSamplingCard.tsx',
      'src/components/VideoFramingControl.tsx',
      'src/components/VideoModelRecommendations.tsx',
    ];
    for (const rel of files) {
      const src = readNorm(rel);
      assert.equal(src.includes('isDesktopMobileActive'), false, `${rel} must not contain isDesktopMobileActive`);
      assert.equal(src.includes('handleSwitchDesktopTarget'), false, `${rel} must not contain handleSwitchDesktopTarget`);
      assert.equal(src.includes('모바일 노드'), false, `${rel} must not contain 모바일 노드`);
      assert.equal(src.includes('bg-[#29B6F6]'), false, `${rel} must not hardcode bg-[#29B6F6]`);
      assert.equal(src.includes('dark:bg-[#F472B6]'), false, `${rel} must not hardcode dark:bg-[#F472B6]`);
      assert.equal(src.includes('accent-violet-500'), false, `${rel} must not hardcode accent-violet-500`);
      assert.equal(src.includes('bg-violet-600'), false, `${rel} must not hardcode bg-violet-600`);
      assert.equal(src.includes('bg-violet-500'), false, `${rel} must not hardcode bg-violet-500`);
      assert.equal(src.includes('bg-sky-500'), false, `${rel} must not hardcode bg-sky-500`);
    }
  });
});
