import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const releaseDir = path.join(rootDir, 'release');
const manifestPath = path.join(rootDir, 'manifest.json');

if (!fs.existsSync(manifestPath)) {
  throw new Error('manifest.json not found at module root.');
}
if (!fs.existsSync(distDir)) {
  throw new Error('dist/ directory not found. Run `npm run build` first.');
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
for (const key of ['id', 'name', 'version', 'entry', 'mode']) {
  if (!manifest[key] || typeof manifest[key] !== 'string') {
    throw new Error(`manifest.json missing required string field: "${key}"`);
  }
}

fs.copyFileSync(manifestPath, path.join(distDir, 'manifest.json'));
for (const iconName of ['icon.svg', 'icon.png', 'icon.webp']) {
  const srcIcon = path.join(rootDir, iconName);
  if (fs.existsSync(srcIcon)) {
    fs.copyFileSync(srcIcon, path.join(distDir, iconName));
  }
}

/** @type {Record<string, Uint8Array>} */
const zipEntries = {};

function walk(dir, relPrefix = '') {
  const items = fs.readdirSync(dir, { withFileTypes: true });
  for (const item of items) {
    if (item.name === '.DS_Store') continue;
    const abs = path.join(dir, item.name);
    const rel = relPrefix ? `${relPrefix}/${item.name}` : item.name;
    if (item.isDirectory()) {
      walk(abs, rel);
    } else if (item.isFile()) {
      zipEntries[rel] = new Uint8Array(fs.readFileSync(abs));
    }
  }
}

walk(distDir);

if (!zipEntries['manifest.json'] || !zipEntries[manifest.entry]) {
  throw new Error(`ZIP verification failed: manifest.json or ${manifest.entry} missing in dist/`);
}

fs.mkdirSync(releaseDir, { recursive: true });
const zipFileName = `${manifest.id}-v${manifest.version}.zip`;
const outZipPath = path.join(releaseDir, zipFileName);
const zippedBytes = zipSync(zipEntries, { level: 9 });
fs.writeFileSync(outZipPath, zippedBytes);

console.log(
  `[RONA Module ZIP] Built ${zipFileName} (${(zippedBytes.byteLength / 1024).toFixed(1)} KB, ${
    Object.keys(zipEntries).length
  } files) -> ${outZipPath}`
);
