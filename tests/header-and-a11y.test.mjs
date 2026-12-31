import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readNorm(relPath) {
  return readFileSync(path.join(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

describe('Lana Studio header layout, accessibility labels, LoRA-only tab & unified prefix preset composer', () => {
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

  it('dedicates second tab exclusively to LoRA, removes LanaPromptPresetsCard and suffix prompt handling', () => {
    assert.equal(
      existsSync(path.join(ROOT, 'src/components/LanaPromptPresetsCard.tsx')),
      false,
      'Unused LanaPromptPresetsCard.tsx must be deleted'
    );

    const appSrc = readNorm('src/App.tsx');
    assert.equal(appSrc.includes('LanaPromptPresetsCard'), false);
    assert.equal(appSrc.includes('DEFAULT_PRESETS'), false);
    assert.equal(appSrc.includes('promptSuffixText'), false);
    assert.equal(appSrc.includes('promptSuffixRef'), false);

    // LoRA-only tab label
    assert.ok(appSrc.includes('`LoRA ${enabledLoraCount}/${activeLoras.length}`'));
    assert.ok(appSrc.includes(": 'LoRA',"));
    assert.equal(appSrc.includes('프리셋·LoRA'), false);
    assert.equal(appSrc.includes('프리셋 · LoRA'), false);

    // Full-width LoRA tab body (no 2-col presets+LoRA grid)
    const tab2Start = appSrc.indexOf("{tab === 'presets_lora' && (");
    assert.ok(tab2Start > 0);
    const tab2Snippet = appSrc.slice(tab2Start, tab2Start + 260);
    assert.equal(tab2Snippet.includes('lg:grid-cols-2'), false);
    assert.ok(tab2Snippet.includes('w-full space-y-4'));

    // images.generate sends promptPrefixText + promptNegativePrefixText and never promptSuffixText
    const genStart = appSrc.indexOf('window.rona.images.generate({');
    const genEnd = appSrc.indexOf('backend: reqBackend', genStart);
    assert.ok(genStart > 0 && genEnd > genStart);
    const genPayload = appSrc.slice(genStart, genEnd);
    assert.ok(genPayload.includes('promptPrefixText: workState.promptPrefixText'));
    assert.ok(genPayload.includes('promptNegativePrefixText: workState.promptNegativePrefixText'));
    assert.equal(genPayload.includes('promptSuffixText'), false);
  });

  it('provides explicit aria-label attributes, separated positive/negative prefix inputs, edit/delete chips, and design guardrails', () => {
    const appSrc = readNorm('src/App.tsx');
    const composerSrc = readNorm('src/components/LanaPromptComposer.tsx');
    const samplingSrc = readNorm('src/components/LanaSamplingCard.tsx');

    assert.ok(composerSrc.includes('aria-label="긍정 프롬프트"'));
    assert.ok(composerSrc.includes('aria-label="부정 프롬프트"'));
    assert.ok(composerSrc.includes('aria-label="긍정 프롬프트 접두사"'));
    assert.ok(composerSrc.includes('aria-label="부정 프롬프트 접두사"'));
    assert.ok(composerSrc.includes('aria-label="프리셋 이름"'));
    assert.ok(composerSrc.includes('aria-label="프리셋 긍정 접두사"'));
    assert.ok(composerSrc.includes('aria-label="프리셋 부정 접두사"'));

    // Fixed "사용 안 함" chip, slim h-8/h-9 LanaSamplingCard-aligned density, flat divider, 2-step delete & no duplicate clear button
    assert.ok(composerSrc.includes('data-testid="prefix-preset-none-chip"'));
    assert.ok(composerSrc.includes('사용 안 함'));
    assert.ok(composerSrc.includes('data-testid="prefix-preset-empty-hint"'));
    assert.ok(
      composerSrc.includes('className="border-t border-[var(--kora-border)] pt-3 space-y-2.5"'),
      'prefix-preset-section must be a flat compact divider inside the outer card'
    );
    assert.equal(
      composerSrc.includes('rounded-2xl border border-[var(--kora-border)] bg-[var(--kora-surface-2)]'),
      false,
      'Nested 2nd/3rd layer preset card container must be removed'
    );
    assert.ok(
      composerSrc.includes('className="grid grid-cols-3 sm:grid-cols-4 gap-1.5" data-testid="prefix-preset-bar"'),
      'prefix-preset-bar must use uniform row-major grid-cols-3 sm:grid-cols-4 gap-1.5'
    );
    assert.ok(composerSrc.includes("'h-8 w-full px-2.5 rounded-xl border text-[12px] font-semibold truncate whitespace-nowrap transition-colors kora-press'"));
    assert.ok(composerSrc.includes('h-8 px-2.5 rounded-lg kora-btn-glass text-[12px] font-semibold'));
    assert.ok(composerSrc.includes('<span>수정</span>'));
    assert.ok(composerSrc.includes('<span>삭제</span>'));
    assert.ok(composerSrc.includes('deleteConfirmId'));
    assert.ok(composerSrc.includes('정말 삭제할까요?'));
    assert.ok(composerSrc.includes('삭제 확인'));
    assert.ok(composerSrc.includes('수정 저장'));
    assert.equal(composerSrc.includes('prefix-preset-clear-btn'), false, 'Duplicate clear button must be removed');
    assert.equal(composerSrc.includes('접두사 비우기'), false, 'Duplicate clear button label must be removed');
    assert.equal(composerSrc.includes('접미'), false);
    assert.equal(composerSrc.includes('promptSuffix'), false);

    // Input & design guardrails: slim h-9 .kora-input matching LanaSamplingCard, no standalone white/F8FAFC, no tiny fonts
    assert.ok(composerSrc.includes('kora-input w-full h-9 px-3 rounded-xl text-[12px]'));
    assert.equal(/#(?:F8FAFC|FFFFFF)\b/i.test(composerSrc), false);
    assert.equal(/\btext-white\b/.test(composerSrc), false);
    assert.equal(/\btext-\[(?:8|9|10|11)px\]/.test(composerSrc), false);

    assert.ok(samplingSrc.includes('aria-label="샘플러"'));
    assert.ok(samplingSrc.includes('aria-label="스케줄러"'));
    assert.ok(samplingSrc.includes('aria-label="img2img Denoise 강도"'));

    assert.ok(appSrc.includes('aria-label="PC 서버 메인 모델 선택"'));
    assert.ok(appSrc.includes('aria-label="PC 서버 LoRA 선택"'));
    assert.ok(appSrc.includes('aria-label="네이티브 가속 엔진"'));
  });

  it('bumps manifest.json and package.json to v1.1.58', () => {
    const manifest = JSON.parse(readNorm('manifest.json'));
    const pkg = JSON.parse(readNorm('package.json'));
    assert.equal(manifest.version, '1.1.58');
    assert.equal(pkg.version, '1.1.58');
  });
});
