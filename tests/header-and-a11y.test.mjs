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

describe('Batch 19: Lana Studio header card layout & accessibility labels', () => {
  it('removes duplicate gallery button and arranges 3 equal-width 44px buttons in the header card', () => {
    const appSrc = readNorm('src/App.tsx');
    const headerStart = appSrc.indexOf('<header');
    const headerEnd = appSrc.indexOf('</header>', headerStart);
    assert.ok(headerStart > 0 && headerEnd > headerStart, 'Header block must exist');
    const header = appSrc.slice(headerStart, headerEnd);

    assert.equal(
      header.includes('window.rona?.gallery.open()'),
      false,
      'Duplicate gallery button must be removed from header'
    );
    assert.equal(
      header.includes('통합 갤러리 열기'),
      false,
      'Duplicate gallery tooltip must be removed from header'
    );
    assert.ok(header.includes('grid grid-cols-3 gap-2 w-full'));
    assert.ok(header.includes('min-h-[44px]'));
    assert.ok(header.includes('whitespace-nowrap'));
    assert.ok(header.includes('>모델 설정<'));
    assert.ok(header.includes('>모델 허브<'));
    assert.ok(header.includes('>이미지 검색<'));

    // Tab-invariant header: model selector must NOT be conditionally injected inside <header>
    assert.equal(
      header.includes('header-image-model-btn'),
      false,
      'Conditional image model button must not reside inside <header> (prevents +52px tab shift)'
    );
    assert.equal(
      header.includes("tab !== 'generate'"),
      false,
      '<header> must not branch on studio tab state'
    );
    const tabSwitcherIdx = appSrc.indexOf('<SlidingSegmentedTrack<StudioTab>');
    const modelBarIdx = appSrc.indexOf('data-testid="tab-body-image-model-bar"');
    assert.ok(
      tabSwitcherIdx > headerEnd && modelBarIdx > tabSwitcherIdx,
      'Non-generate tab model bar must sit below the 3-tab switcher in the body'
    );
  });

  it('provides explicit aria-label attributes for prompt textareas/inputs and sampler/scheduler/server selects', () => {
    const appSrc = readNorm('src/App.tsx');
    const composerSrc = readNorm('src/components/LanaPromptComposer.tsx');
    const samplingSrc = readNorm('src/components/LanaSamplingCard.tsx');

    assert.ok(composerSrc.includes('aria-label="긍정 프롬프트"'));
    assert.ok(composerSrc.includes('aria-label="부정 프롬프트"'));
    assert.ok(composerSrc.includes('aria-label="프롬프트 접두사"'));
    assert.ok(composerSrc.includes('aria-label="새 접두사 이름"'));

    assert.ok(samplingSrc.includes('aria-label="샘플러"'));
    assert.ok(samplingSrc.includes('aria-label="스케줄러"'));
    assert.ok(samplingSrc.includes('aria-label="img2img Denoise 강도"'));

    assert.ok(appSrc.includes('aria-label="PC 서버 메인 모델 선택"'));
    assert.ok(appSrc.includes('aria-label="PC 서버 LoRA 선택"'));
    assert.ok(appSrc.includes('aria-label="네이티브 가속 엔진"'));
  });

  it('bumps manifest.json and package.json to v1.1.53', () => {
    const manifest = JSON.parse(readNorm('manifest.json'));
    const pkg = JSON.parse(readNorm('package.json'));
    assert.equal(manifest.version, '1.1.53');
    assert.equal(pkg.version, '1.1.53');
  });
});
