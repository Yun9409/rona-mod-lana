import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readNorm(relPath) {
  return readFileSync(path.join(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

function collectSourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (/\.(tsx|ts|jsx|js)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Batch 22: Lana Studio native-feel CSS polish & v1.1.51+ scroll safety', () => {
  it('1) Applies global user-select: none, copy whitelist, ghost drag block, and overscroll-behavior: contain in src/index.css', () => {
    const css = readNorm('src/index.css');
    assert.match(
      css,
      /html,\s*body,\s*#root\s*\{[^}]*user-select:\s*none;[^}]*-webkit-user-select:\s*none;[^}]*-webkit-touch-callout:\s*none;/s
    );
    assert.match(
      css,
      /input,\s*textarea,\s*\[contenteditable="true"\],\s*pre,\s*code,\s*\.select-text,\s*\.kora-selectable\s*\{[^}]*user-select:\s*text;[^}]*-webkit-user-select:\s*text;[^}]*-webkit-touch-callout:\s*default;/s
    );
    assert.match(
      css,
      /img,\s*svg,\s*a\s*\{[^}]*-webkit-user-drag:\s*none;[^}]*user-drag:\s*none;/s
    );
    assert.match(css, /\.kora-glass-modal,[\s\S]*overscroll-behavior:\s*contain;/);
  });

  it('2) Uses bounded h-full overflow-y-auto root wrapper and forbids min-h-full + overflow-y-auto on the same element', () => {
    const appSrc = readNorm('src/App.tsx');
    assert.ok(
      appSrc.includes(
        'className="h-full bg-[var(--kora-bg)] text-[var(--kora-text)] overflow-y-auto overflow-x-hidden"'
      ),
      'Root wrapper in src/App.tsx must use h-full + overflow-y-auto + overflow-x-hidden'
    );

    const sameElementTrap =
      /className=(?:"[^"]*(?:min-h-full[^"]*overflow-y-auto|overflow-y-auto[^"]*min-h-full)[^"]*"|\{`[^`]*(?:min-h-full[^`]*overflow-y-auto|overflow-y-auto[^`]*min-h-full)[^`]*`\})/;
    for (const filePath of collectSourceFiles(path.join(ROOT, 'src'))) {
      const content = readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
      assert.equal(
        sameElementTrap.test(content),
        false,
        `Forbidden min-h-full + overflow-y-auto combination found in ${path.relative(ROOT, filePath)}`
      );
    }
  });

  it('3) Keeps package.json and manifest.json version synced (>= 1.1.51, current 1.1.57)', () => {
    const pkg = JSON.parse(readNorm('package.json'));
    const manifest = JSON.parse(readNorm('manifest.json'));
    assert.equal(pkg.version, '1.1.57');
    assert.equal(manifest.version, '1.1.57');
  });
});
