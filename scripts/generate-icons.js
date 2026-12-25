import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const iconsDir = path.join(rootDir, 'public', 'icons');
const logoSvg = fs.readFileSync(path.join(iconsDir, 'gra-logo.svg'), 'utf8');

function renderHtml(svg, size, padding = 0, bg = 'transparent') {
  const inner = size - padding * 2;
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: ${size}px; height: ${size}px; overflow: hidden; background: ${bg}; display: flex; align-items: center; justify-content: center; }
svg { width: ${inner}px; height: ${inner}px; display: block; }
</style></head>
<body>${svg}</body>
</html>`;
}

const targets = [
  { name: 'icon-512.png', size: 512, padding: 0, bg: 'transparent' },
  { name: 'icon-192.png', size: 192, padding: 0, bg: 'transparent' },
  { name: 'apple-touch-icon.png', size: 180, padding: 0, bg: '#042E20' },
  { name: 'icon-maskable-512.png', size: 512, padding: 56, bg: '#064531' }
];

const chrome = ['google-chrome', 'chromium', 'chromium-browser'].find((bin) => {
  try {
    execFileSync('which', [bin], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
});

if (!chrome) {
  console.error('No Chromium/Chrome binary found for icon rendering.');
  process.exit(1);
}

for (const t of targets) {
  const tmpHtml = path.join('/tmp', `gra-${t.name}.html`);
  const outPng = path.join(iconsDir, t.name);
  fs.writeFileSync(tmpHtml, renderHtml(logoSvg, t.size, t.padding, t.bg));
  execFileSync(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--window-size=${t.size},${t.size}`,
    '--default-background-color=00000000',
    `--screenshot=${outPng}`,
    `file://${tmpHtml}`
  ], { stdio: 'ignore' });
  fs.unlinkSync(tmpHtml);
  console.log(`Generated ${t.name} (${t.size}x${t.size})`);
}
