import fs from 'fs';
import path from 'path';

const distDir = path.resolve(process.cwd(), 'dist');
const rootPkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));

if (!fs.existsSync(distDir)) {
  console.error('[prepare-nwjs] dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

const nwPkg = {
  name: rootPkg.name || 'redline-gp',
  version: process.env.NW_VERSION || rootPkg.version || '1.0.0',
  main: 'index.html',
  'bg-color': '#090b0f',
  window: {
    title: 'Redline GP',
    icon: 'icon.png',
    width: 1280,
    height: 720,
    min_width: 960,
    min_height: 540,
    fullscreen: false,
    resizable: true,
    frame: true,
  },
  'chromium-args': [
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--enable-zero-copy',
    '--enable-accelerated-2d-canvas',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--disable-gpu-sandbox',
    '--js-flags=--max-old-space-size=2048',
  ].join(' '),
};

fs.writeFileSync(path.join(distDir, 'package.json'), `${JSON.stringify(nwPkg, null, 2)}\n`);
console.log('[prepare-nwjs] Wrote optimized NW.js config to dist/package.json');
