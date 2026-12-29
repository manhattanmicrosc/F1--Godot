import * as THREE from 'three';
import { TeamInfo, TireCompound, TrackDefinition } from './types';

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2d(xi, yi);
  const b = hash2d(xi + 1, yi);
  const c = hash2d(xi, yi + 1);
  const d = hash2d(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureColorTexture(tex: THREE.CanvasTexture, maxAnisotropy: number): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function configureDataTexture(tex: THREE.CanvasTexture, maxAnisotropy: number): THREE.CanvasTexture {
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createAsphaltTextures(
  baseHex: string,
  maxAnisotropy: number
): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const ctx = colCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;

  const baseColor = new THREE.Color(baseHex);
  const br = Math.round(baseColor.r * 255);
  const bg = Math.round(baseColor.g * 255);
  const bb = Math.round(baseColor.b * 255);

  const img = ctx.createImageData(w, h);
  const bImg = bCtx.createImageData(w, h);
  const rImg = rCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const u = x / w;

      const fine = hash2d(x * 1.13, y * 1.17) - 0.5;
      const med = smoothNoise(x * 0.14, y * 0.14) - 0.5;
      const macro = smoothNoise(x * 0.028, y * 0.028) - 0.5;
      const fleck = hash2d(x * 2.31, y * 2.71) > 0.992 ? 6 : 0;
      const streak = (hash2d(x * 0.38, Math.floor(y / 22) * 0.13) - 0.5) * 0.3;

      const distCenter = Math.abs(u - 0.5);
      const track1 = Math.exp(-Math.pow((u - 0.34) / 0.115, 2));
      const track2 = Math.exp(-Math.pow((u - 0.66) / 0.115, 2));
      const centerGroove = Math.exp(-Math.pow(distCenter / 0.28, 2)) * 0.22;
      const rubber = Math.min(1, (track1 + track2) * 0.88 + centerGroove);

      const edgeZone = u < 0.12 || u > 0.88;
      const marbleDot = edgeZone && hash2d(x * 0.87, y * 0.93) > 0.93 ? -12 : 0;
      const edgeDust = edgeZone ? 4 * (1 - Math.min(u, 1 - u) / 0.12) : 0;
      const seam = Math.abs(u - 0.5) < 0.003 ? -6 : 0;

      // Sleek race-grade Formula 1 tarmac: subtle aggregate instead of coarse gravel
      const grain = fine * 7 + med * 7 + macro * 9 + streak * 4 + fleck;
      const rubberDarken = rubber * 30;

      img.data[idx] = Math.max(12, Math.min(240, br + grain - rubberDarken + marbleDot + edgeDust + seam));
      img.data[idx + 1] = Math.max(12, Math.min(240, bg + grain - rubberDarken + marbleDot + edgeDust + seam));
      img.data[idx + 2] = Math.max(12, Math.min(240, bb + grain - rubberDarken + marbleDot + edgeDust * 0.7 + seam));
      img.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 128 + fine * 22 + med * 18 + macro * 10 - rubber * 12));
      bImg.data[idx] = bv;
      bImg.data[idx + 1] = bv;
      bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;

      // Slightly smoother rubberized tracks so wet sheen and golden reflections follow the racing groove
      const rv = Math.max(84, Math.min(244, 212 - rubber * 88 + fine * 8 + edgeDust * 1.4));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  for (let i = 0; i < 42; i++) {
    const lx = w * (0.19 + hash2d(i, 7) * 0.62);
    ctx.fillStyle = `rgba(8,10,14,${0.05 + hash2d(i, 4) * 0.11})`;
    ctx.fillRect(lx, 0, 2.0 + hash2d(i, 2) * 5.0, h);
  }

  ctx.strokeStyle = 'rgba(18,20,24,0.18)';
  ctx.lineWidth = 1.0;
  for (let i = 0; i < 3; i++) {
    const sx = hash2d(i, 41) * w * 0.72 + w * 0.14;
    const sy = hash2d(i, 53) * h;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + (hash2d(i, 19) - 0.5) * 40, sy + 28, sx + (hash2d(i, 23) - 0.5) * 32, sy + 64);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 0, w * 0.022, h);
  ctx.fillRect(w * 0.978, 0, w * 0.022, h);

  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(w * 0.022, 0, w * 0.025, h);
  ctx.fillRect(w * 0.953, 0, w * 0.025, h);

  ctx.fillStyle = 'rgba(28,31,36,0.22)';
  for (let y = 0; y < h; y += 12) {
    if (hash2d(y, 13) > 0.58) ctx.fillRect(w * 0.02, y, w * 0.029, 2 + hash2d(y, 7) * 3);
    if (hash2d(y, 29) > 0.58) ctx.fillRect(w * 0.951, y, w * 0.029, 2 + hash2d(y, 11) * 3);
  }

  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.fillRect(w * 0.496, 0, w * 0.008, h);

  // Subtle tangent-space Sobel normal map for smooth high-grip F1 tarmac
  const normCanvas = document.createElement('canvas');
  normCanvas.width = w;
  normCanvas.height = h;
  const nCtx = normCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(w, h);
  const strength = 0.85;
  const sampleH = (sx: number, sy: number) => {
    const cx = ((sx % w) + w) % w;
    const cy = ((sy % h) + h) % h;
    return bImg.data[(cy * w + cx) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hL = sampleH(x - 1, y);
      const hR = sampleH(x + 1, y);
      const hD = sampleH(x, y - 1);
      const hU = sampleH(x, y + 1);
      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * w + x) * 4;
      nImg.data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const map = new THREE.CanvasTexture(colCanvas);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  configureColorTexture(map, maxAnisotropy);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  configureDataTexture(bumpMap, maxAnisotropy);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  configureDataTexture(normalMap, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  configureDataTexture(roughnessMap, maxAnisotropy);

  return { map, bumpMap, normalMap, roughnessMap };
}

export function createKerbTexture(
  primary: string,
  secondary: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const stripes = 4;
  const sh = h / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? primary : secondary;
    ctx.fillRect(0, i * sh, w, sh);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, i * sh, w, 2);
  }

  for (let y = 0; y < h; y += 8) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y, w, 2.5);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, y + 2.5, w, 2);
  }

  const innerGrad = ctx.createLinearGradient(0, 0, w * 0.45, 0);
  innerGrad.addColorStop(0, 'rgba(18,20,22,0.42)');
  innerGrad.addColorStop(1, 'rgba(18,20,22,0)');
  ctx.fillStyle = innerGrad;
  ctx.fillRect(0, 0, w * 0.45, h);

  for (let i = 0; i < 650; i++) {
    const px = hash2d(i, 3) * w;
    const py = hash2d(i, 9) * h;
    ctx.fillStyle =
      hash2d(i, 21) > 0.72
        ? 'rgba(180,175,165,0.16)'
        : `rgba(18,20,24,${0.10 + hash2d(i, 19) * 0.16})`;
    ctx.fillRect(px, py, 2 + hash2d(i, 5) * 4, 2 + hash2d(i, 11) * 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return configureColorTexture(tex, maxAnisotropy);
}

export function createGroundTexture(
  def: TrackDefinition,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const c1 = new THREE.Color(def.groundColor);
  const c2 = new THREE.Color(def.groundColorAlt);
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      let t: number;
      if (def.environmentType === 'harbour') {
        const bx = Math.floor(x / 32);
        const by = Math.floor(y / 16);
        const mortar = x % 32 < 2 || y % 16 < 2 ? -0.22 : 0;
        t = ((bx + by) % 2 === 0 ? 0.35 : 0.12) + mortar;
      } else {
        const mowerStripe = Math.floor(x / 32) % 2 === 0 ? 0.36 : 0.04;
        const patch = (smoothNoise(x * 0.05, y * 0.05) - 0.5) * 0.42;
        const blade = (hash2d(x * 0.8, y * 0.8) - 0.5) * 0.24;
        t = mowerStripe + patch + blade;
      }
      t = Math.max(0, Math.min(1, t));

      const soilTint = def.environmentType !== 'harbour' && hash2d(x * 1.4, y * 1.4) > 0.94 ? 14 : 0;
      img.data[idx] = Math.max(0, Math.min(255, Math.round((c1.r * (1 - t) + c2.r * t) * 255) + soilTint));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round((c1.g * (1 - t) + c2.g * t) * 255)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round((c1.b * (1 - t) + c2.b * t) * 255) - soilTint * 0.4));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(64, 64);
  return configureColorTexture(tex, maxAnisotropy);
}

export function createGravelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9c8a6c';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const rake = Math.sin((x / size) * Math.PI * 16) * 14;
      const bedNoise = (smoothNoise(x * 0.14, y * 0.14) - 0.5) * 22;
      const fine = (hash2d(x, y) - 0.5) * 28;
      img.data[idx] = Math.max(60, Math.min(235, 166 + rake + bedNoise + fine));
      img.data[idx + 1] = Math.max(55, Math.min(220, 148 + rake * 0.92 + bedNoise + fine));
      img.data[idx + 2] = Math.max(45, Math.min(198, 118 + rake * 0.78 + bedNoise + fine));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const stonePalette = [
    '#d2c2a3', '#c4b18e', '#b5a07d', '#9e8c72',
    '#8b7c67', '#dfd2b8', '#a89f90', '#b89674',
  ];
  for (let i = 0; i < 2400; i++) {
    const px = hash2d(i * 1.13, 3.7) * size;
    const py = hash2d(i * 2.17, 9.1) * size;
    const rx = 1.6 + hash2d(i, 15.3) * 3.1;
    const ry = 1.4 + hash2d(i, 21.7) * 2.4;
    const rot = hash2d(i, 5.1) * Math.PI;

    ctx.fillStyle = 'rgba(42,34,24,0.44)';
    ctx.beginPath();
    ctx.ellipse(px + 0.9, py + 1.1, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = stonePalette[Math.floor(hash2d(i, 11.9) * stonePalette.length)];
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,248,232,0.28)';
    ctx.beginPath();
    ctx.ellipse(px - rx * 0.25, py - ry * 0.25, rx * 0.42, ry * 0.36, rot, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return configureColorTexture(tex, maxAnisotropy);
}

export function createConcreteTexture(
  baseHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = new THREE.Color(baseHex);
  const br = Math.round(c.r * 255);
  const bg = Math.round(c.g * 255);
  const bb = Math.round(c.b * 255);

  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n1 = (smoothNoise(x * 0.06, y * 0.06) - 0.5) * 26;
      const n2 = (hash2d(x, y) - 0.5) * 18;
      const streak = (smoothNoise(x * 0.12, y * 0.015) - 0.5) * 14;
      const v = n1 + n2 + streak;
      img.data[idx] = Math.max(15, Math.min(245, br + v));
      img.data[idx + 1] = Math.max(15, Math.min(245, bg + v));
      img.data[idx + 2] = Math.max(15, Math.min(245, bb + v));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size / 2 - 2);
  ctx.strokeRect(1, size / 2 + 1, size - 2, size / 2 - 2);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.stroke();

  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (const px of [24, 104, 152, 232]) {
    for (const py of [24, 104, 152, 232]) {
      ctx.beginPath();
      ctx.arc(px, py, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return configureColorTexture(tex, maxAnisotropy);
}

export function createCarbonTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const c = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const b = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const r = roughCanvas.getContext('2d')!;

  c.fillStyle = '#12151b';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#484848';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#686868';
  r.fillRect(0, 0, size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const phase = ((x / cell) + (y / cell)) % 4;
      const isWarp = phase < 2;
      if (isWarp) {
        const g = c.createLinearGradient(x, y, x + cell, y);
        g.addColorStop(0, '#0e1116');
        g.addColorStop(0.5, '#252b36');
        g.addColorStop(1, '#0e1116');
        c.fillStyle = g;
        c.fillRect(x, y, cell, cell);
        b.fillStyle = '#dcdcdc';
        b.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        r.fillStyle = '#565656';
        r.fillRect(x, y, cell, cell);
      } else {
        const g = c.createLinearGradient(x, y, x, y + cell);
        g.addColorStop(0, '#0b0e12');
        g.addColorStop(0.5, '#1b202a');
        g.addColorStop(1, '#0b0e12');
        c.fillStyle = g;
        c.fillRect(x, y, cell, cell);
        b.fillStyle = '#6a6a6a';
        b.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        r.fillStyle = '#787878';
        r.fillRect(x, y, cell, cell);
      }
    }
  }

  // Generate crisp tangent-space normal map from carbon twill weave heightfield
  const bData = b.getImageData(0, 0, size, size).data;
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const strength = 2.1;
  const sampleH = (sx: number, sy: number) => {
    const cx = ((sx % size) + size) % size;
    const cy = ((sy % size) + size) % size;
    return bData[(cy * size + cx) * 4] / 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sampleH(x - 1, y) - sampleH(x + 1, y)) * strength;
      const dy = (sampleH(x, y - 1) - sampleH(x, y + 1)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(14, 14);
  configureColorTexture(map, maxAnisotropy);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(14, 14);
  configureDataTexture(bumpMap, maxAnisotropy);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(14, 14);
  configureDataTexture(normalMap, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(14, 14);
  configureDataTexture(roughnessMap, maxAnisotropy);

  return { map, bumpMap, normalMap, roughnessMap };
}

export function createCarbonTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return createCarbonTextures(maxAnisotropy).map;
}

export function createBrakeDiscTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#2c313b';
  ctx.fillRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(cx, cy, 38, cx, cy, 124);
  grad.addColorStop(0, '#161920');
  grad.addColorStop(0.32, '#2d323d');
  grad.addColorStop(0.68, '#3f4654');
  grad.addColorStop(0.95, '#282c36');
  grad.addColorStop(1, '#12141a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 128, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1.5;
  for (let r = 56; r <= 116; r += 8) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = '#090b0f';
  for (let i = 0; i < 24; i++) {
    const baseAngle = (i / 24) * Math.PI * 2;
    for (let j = 0; j < 4; j++) {
      const r = 64 + j * 14;
      const a = baseAngle + j * 0.06;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  return configureColorTexture(tex, maxAnisotropy);
}

export function createCatchFenceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(190,200,215,0.68)';
  ctx.lineWidth = 2;

  for (let i = 0; i < size; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(220,228,240,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 42);
  ctx.lineTo(size, 42);
  ctx.moveTo(0, 86);
  ctx.lineTo(size, 86);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 2);
  return configureColorTexture(tex, maxAnisotropy);
}

export function createSponsorBannerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0e1117';
  ctx.fillRect(0, 0, w, h);

  const labels = ['APEX GP', 'ZERO TIRE', 'CARBON LAB', 'VELOCITY'];
  const colors = ['#b91c1c', '#ca8a04', '#0284c7', '#0f766e'];
  const seg = w / labels.length;

  for (let i = 0; i < labels.length; i++) {
    const x = i * seg;
    ctx.fillStyle = colors[i];
    ctx.fillRect(x, 0, seg - 4, 8);
    ctx.fillRect(x, h - 8, seg - 4, 8);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '900 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[i], x + seg / 2, h / 2);
    ctx.fillStyle = '#252b37';
    ctx.fillRect(x + seg - 4, 0, 4, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return configureColorTexture(tex, maxAnisotropy);
}

export function createCrowdTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const rng = mulberry32(7731);
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181c26';
  ctx.fillRect(0, 0, w, h);

  const palette = ['#dc2626', '#facc15', '#f8fafc', '#2563eb', '#f97316', '#94a3b8', '#0f172a', '#10b981'];
  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    ctx.fillStyle = row % 2 === 0 ? '#232938' : '#1b202c';
    ctx.fillRect(0, y, w, 16);
    for (let col = 0; col < 64; col++) {
      if (rng() > 0.24) {
        const color = palette[Math.floor(rng() * palette.length)];
        ctx.fillStyle = color;
        ctx.fillRect(col * 8 + 1, y + 4, 6, 9);
      }
    }
  }

  ctx.fillStyle = '#475569';
  ctx.fillRect(120, 0, 10, h);
  ctx.fillRect(382, 0, 10, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  return configureColorTexture(tex, maxAnisotropy);
}

export function createTireTreadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const rng = mulberry32(442026);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#17181c';
  ctx.fillRect(0, 0, 512, 128);

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#0e0f12');
  grad.addColorStop(0.16, '#21232a');
  grad.addColorStop(0.5, '#17191e');
  grad.addColorStop(0.84, '#24272f');
  grad.addColorStop(1, '#0e0f12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fillRect(118, 0, 2, 128);
  ctx.fillRect(392, 0, 2, 128);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  for (let y = 16; y < 128; y += 32) {
    ctx.fillRect(156, y, 4, 4);
    ctx.fillRect(352, y, 4, 4);
  }

  for (let i = 0; i < 1600; i++) {
    const x = Math.floor(rng() * 512);
    const y = Math.floor(rng() * 128);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, y, 2, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return configureColorTexture(tex, maxAnisotropy);
}

export function createTireSidewallTexture(
  compound: TireCompound,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#141519';
  ctx.fillRect(0, 0, size, size);

  const ring = ctx.createRadialGradient(cx, cy, 88, cx, cy, 254);
  ring.addColorStop(0, '#0c0d11');
  ring.addColorStop(0.55, '#1e2027');
  ring.addColorStop(0.86, '#15171d');
  ring.addColorStop(1, '#0b0c0f');
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, 256, 0, Math.PI * 2);
  ctx.fill();

  const stripeColor =
    compound === 'soft'
      ? '#ef233c'
      : compound === 'medium'
      ? '#facc15'
      : compound === 'inter'
      ? '#22c55e'
      : compound === 'wet'
      ? '#38bdf8'
      : '#e5e7eb';

  ctx.strokeStyle = stripeColor;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, 198, -0.78, 0.78);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 198, Math.PI - 0.78, Math.PI + 0.78);
  ctx.stroke();

  ctx.strokeStyle = stripeColor;
  ctx.lineWidth = 4;
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#101217';
  ctx.beginPath();
  ctx.arc(cx, cy, 148, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#333b49';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112);
    ctx.lineTo(cx + Math.cos(a) * 144, cy + Math.sin(a) * 144);
    ctx.stroke();
  }

  ctx.fillStyle = stripeColor;
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    compound === 'soft'
      ? 'SOFT · C5'
      : compound === 'medium'
      ? 'MED · C3'
      : compound === 'inter'
      ? 'INTER · WET'
      : compound === 'wet'
      ? 'FULL WET'
      : 'HARD · C1',
    cx,
    cy - 172
  );
  ctx.fillStyle = '#d1d5db';
  ctx.font = '700 28px sans-serif';
  ctx.fillText('P-ZERO', cx, cy + 174);

  const tex = new THREE.CanvasTexture(canvas);
  return configureColorTexture(tex, maxAnisotropy);
}

export function createTeamLiveryTexture(
  team: TeamInfo,
  driverNumber: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(0.5, 0.5);
  const vw = 1024;
  const vh = 512;

  ctx.fillStyle = team.primaryColor;
  ctx.fillRect(0, 0, vw, vh);

  const carbonFade = ctx.createLinearGradient(0, vh * 0.56, 0, vh);
  carbonFade.addColorStop(0, 'rgba(14,16,21,0)');
  carbonFade.addColorStop(0.48, 'rgba(14,16,21,0.78)');
  carbonFade.addColorStop(1, '#0d0f14');
  ctx.fillStyle = carbonFade;
  ctx.fillRect(0, vh * 0.56, vw, vh * 0.44);

  ctx.fillStyle = team.secondaryColor;
  ctx.beginPath();
  ctx.moveTo(vw * 0.48, 0);
  ctx.lineTo(vw * 0.78, 0);
  ctx.lineTo(vw * 0.56, vh);
  ctx.lineTo(vw * 0.26, vh);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = team.accentColor;
  ctx.beginPath();
  ctx.moveTo(0, vh * 0.62);
  ctx.lineTo(vw, vh * 0.34);
  ctx.lineTo(vw, vh * 0.4);
  ctx.lineTo(0, vh * 0.68);
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(0, vh * 0.71);
  ctx.lineTo(vw, vh * 0.43);
  ctx.lineTo(vw, vh * 0.45);
  ctx.lineTo(0, vh * 0.73);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  for (let i = 0; i < 8; i++) {
    const gx = 160 + i * 44;
    ctx.save();
    ctx.translate(gx, 86);
    ctx.rotate(-0.36);
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(0, 0, 12, 62);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(-2, 0, 2, 62);
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.font = 'bold 84px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(team.shortName, 84, 244);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('AERO · HYBRID · 2026', 88, 304);

  ctx.fillStyle = team.accentColor;
  ctx.font = '900 148px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(driverNumber), vw - 76, 232);

  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(vw * 0.34, 0);
  ctx.lineTo(vw * 0.31, vh);
  ctx.stroke();

  ctx.fillStyle = 'rgba(220,230,245,0.45)';
  for (let y = 32; y < vh; y += 52) {
    const rx = vw * 0.34 - (y / vh) * (vw * 0.03) - 10;
    ctx.beginPath();
    ctx.arc(rx, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  return configureColorTexture(tex, maxAnisotropy);
}

export function createBrakeBoardTexture(label: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#14171a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 68px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  return configureColorTexture(tex, maxAnisotropy);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Soft underbody floor ambient occlusion
  ctx.save();
  ctx.scale(1, h / w);
  const bodyGrad = ctx.createRadialGradient(w / 2, w / 2 + 4, 8, w / 2, w / 2 + 4, w * 0.44);
  bodyGrad.addColorStop(0, 'rgba(0,0,0,0.88)');
  bodyGrad.addColorStop(0.42, 'rgba(0,0,0,0.56)');
  bodyGrad.addColorStop(0.74, 'rgba(0,0,0,0.18)');
  bodyGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, w, w);
  ctx.restore();

  // Four subtle grounded tire contact shadow lobes
  const tireSpots: Array<[number, number, number, number]> = [
    [w * 0.18, h * 0.25, 18, 22],
    [w * 0.82, h * 0.25, 18, 22],
    [w * 0.17, h * 0.78, 21, 24],
    [w * 0.83, h * 0.78, 21, 24],
  ];
  for (const [cx, cy, rx, ry] of tireSpots) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const tg = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    tg.addColorStop(0, 'rgba(0,0,0,0.72)');
    tg.addColorStop(0.55, 'rgba(0,0,0,0.34)');
    tg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createStartFinishTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const cols = 16;
  const rows = 4;
  const cw = w / cols;
  const ch = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f1f5f9' : '#111418';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  return configureColorTexture(tex, maxAnisotropy);
}

export function createAlcantaraTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = hash2d(x, y);
      const v = 18 + Math.round(n * 16);
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // Subtle micro-perforation pattern for motorsport suede grip feel
  ctx.fillStyle = 'rgba(5,6,8,0.55)';
  for (let y = 4; y < size; y += 8) {
    const off = ((y / 8) % 2) * 4;
    for (let x = off; x < size; x += 8) {
      ctx.beginPath();
      ctx.arc(x, y, 1.05, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return configureColorTexture(tex, maxAnisotropy);
}

export class SteeringWheelScreen {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor(maxAnisotropy: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    configureColorTexture(this.texture, maxAnisotropy);
    this.update(1, 0, 0.25, false, false);
  }

  update(
    gear: number,
    speedKmh: number,
    rpmRatio: number,
    drs: boolean,
    pit: boolean,
    ersCharge = 0.8,
    redlineFlash = false,
    deltaMs: number | null = null
  ): void {
    const spd = Math.round(Math.abs(speedKmh));
    const clampedRpm = Math.min(1, Math.max(0, rpmRatio));
    const leds = Math.floor(clampedRpm * 12);
    const ersPct = Math.round(Math.min(1, Math.max(0, ersCharge)) * 100);
    const flash = clampedRpm >= 0.95 && redlineFlash;
    const dKey = deltaMs === null ? 'n' : Math.round(deltaMs / 20);
    const key = `${gear}|${spd}|${leds}|${drs ? 1 : 0}|${pit ? 1 : 0}|${ersPct}|${flash ? 1 : 0}|${dKey}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    // Deep recessed OLED panel backing
    ctx.fillStyle = '#06080c';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle glass screen inset border
    ctx.strokeStyle = flash ? '#60a5fa' : '#1e2430';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 248);

    // Top 12-LED RPM shift bar synced 1:1 with HUD speedometer (4 green / 4 red / 4 blue)
    ctx.fillStyle = '#0e1118';
    ctx.fillRect(14, 14, 484, 38);
    for (let i = 0; i < 12; i++) {
      const lit = clampedRpm >= (i + 1) / 12;
      const on = flash ? true : lit;
      const cx = 36 + i * 40;
      const cy = 33;
      const baseColor = flash
        ? (i % 2 === 0 ? '#60a5fa' : '#ef4444')
        : i < 4
          ? '#22c55e'
          : i < 8
            ? '#ef4444'
            : '#60a5fa';
      ctx.fillStyle = on ? baseColor : '#1d232f';
      ctx.beginPath();
      ctx.arc(cx, cy, 10.5, 0, Math.PI * 2);
      ctx.fill();
      if (on) {
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
        ctx.beginPath();
        ctx.arc(cx - 2.4, cy - 2.4, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Thin divider rule below shift lights
    ctx.fillStyle = '#232936';
    ctx.fillRect(18, 60, 476, 2);

    if (pit) {
      ctx.fillStyle = '#d97706';
      ctx.fillRect(22, 74, 468, 158);
      ctx.fillStyle = '#090b0f';
      ctx.font = 'bold 78px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PIT LIM', 256, 156);
    } else {
      // Left telemetry column (DRS + Bias)
      ctx.fillStyle = drs ? '#16c964' : '#151922';
      ctx.fillRect(22, 82, 118, 52);
      ctx.strokeStyle = drs ? '#4ade80' : '#2a3242';
      ctx.lineWidth = 2;
      ctx.strokeRect(22, 82, 118, 52);
      ctx.fillStyle = drs ? '#05150c' : '#64748b';
      ctx.font = 'bold 28px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(drs ? 'DRS ON' : 'DRS', 81, 109);

      ctx.fillStyle = '#11151d';
      ctx.fillRect(22, 148, 118, 44);
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('MODE', 81, 162);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 20px monospace';
      ctx.fillText('RACE', 81, 181);

      // Right telemetry column (LIVE ERS battery bar + percentage)
      ctx.fillStyle = '#11151d';
      ctx.fillRect(372, 82, 118, 52);
      ctx.strokeStyle = ersPct < 20 ? '#ef4444' : '#2a3242';
      ctx.lineWidth = 2;
      ctx.strokeRect(372, 82, 118, 52);
      ctx.fillStyle = ersPct < 20 ? '#ef4444' : ersPct > 60 ? '#22c55e' : '#eab308';
      const barW = Math.max(4, Math.round(108 * (ersPct / 100)));
      ctx.fillRect(377, 87, barW, 42);
      ctx.fillStyle = '#07111a';
      ctx.font = 'bold 22px monospace';
      ctx.fillText(`ERS ${ersPct}`, 431, 109);

      ctx.fillStyle = '#11151d';
      ctx.fillRect(372, 148, 118, 44);
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('DELTA', 431, 162);
      if (deltaMs === null) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 20px monospace';
        ctx.fillText('--.--', 431, 181);
      } else {
        const dSec = deltaMs / 1000;
        ctx.fillStyle = deltaMs <= 0 ? '#22c55e' : '#ef4444';
        ctx.font = 'bold 20px monospace';
        ctx.fillText(`${dSec > 0 ? '+' : ''}${dSec.toFixed(2)}`, 431, 181);
      }

      // Center large Gear + Speed readout
      ctx.fillStyle = flash ? '#93c5fd' : '#f8fafc';
      ctx.font = 'bold 124px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const gStr = gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear);
      ctx.fillText(gStr, 256, 134);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 34px monospace';
      ctx.fillText(`${spd}`, 226, 206);
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 18px monospace';
      ctx.fillText('KM/H', 302, 208);

      // Bottom subtle status strip
      ctx.fillStyle = '#12161f';
      ctx.fillRect(22, 224, 468, 18);
      ctx.fillStyle = '#eab308';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('STRAT 3', 82, 234);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('DIFF 50%', 256, 234);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`SOC ${ersPct}%`, 430, 234);
    }

    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

export function createBarrierTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5c6168';
  ctx.fillRect(0, h * 0.72, w, h * 0.28);

  const railGrad = ctx.createLinearGradient(0, 0, 0, h * 0.74);
  railGrad.addColorStop(0, '#9aa3ad');
  railGrad.addColorStop(0.10, '#dde4ec');
  railGrad.addColorStop(0.24, '#5a636e');
  railGrad.addColorStop(0.38, '#cfd7df');
  railGrad.addColorStop(0.50, '#78828d');
  railGrad.addColorStop(0.66, '#d8dfe6');
  railGrad.addColorStop(0.84, '#4e5660');
  railGrad.addColorStop(1, '#32373d');
  ctx.fillStyle = railGrad;
  ctx.fillRect(0, 0, w, h * 0.74);

  for (let i = 0; i < 600; i++) {
    const px = hash2d(i, 17) * w;
    const py = hash2d(i, 29) * h;
    ctx.fillStyle = hash2d(i, 5) > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(20,24,28,0.09)';
    ctx.fillRect(px, py, 3 + hash2d(i, 13) * 8, 1.5);
  }

  for (const px of [0, 64, 128, 192]) {
    ctx.fillStyle = 'rgba(25,29,34,0.52)';
    ctx.fillRect(px, 0, 4, h);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(px + 4, 0, 2, h * 0.74);
    ctx.fillStyle = '#2c3138';
    ctx.fillRect(px + 10, h * 0.14, 3, 3);
    ctx.fillRect(px + 10, h * 0.44, 3, 3);
    ctx.fillRect(px + 10, h * 0.62, 3, 3);
  }

  for (let i = 0; i < 7; i++) {
    const sx = hash2d(i, 71) * w * 0.8;
    const sy = h * (0.28 + hash2d(i, 37) * 0.28);
    ctx.fillStyle = 'rgba(20,22,24,0.22)';
    ctx.fillRect(sx, sy, 22 + hash2d(i, 43) * 32, 3);
  }

  const ao = ctx.createLinearGradient(0, h * 0.80, 0, h);
  ao.addColorStop(0, 'rgba(0,0,0,0)');
  ao.addColorStop(1, 'rgba(0,0,0,0.48)');
  ctx.fillStyle = ao;
  ctx.fillRect(0, h * 0.80, w, h * 0.20);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return configureColorTexture(tex, maxAnisotropy);
}

export function createChevronTexture(direction: 'left' | 'right', maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#111418';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 14;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  const drawArrow = (cx: number) => {
    ctx.beginPath();
    if (direction === 'left') {
      ctx.moveTo(cx + 18, 12);
      ctx.lineTo(cx - 12, 32);
      ctx.lineTo(cx + 18, 52);
    } else {
      ctx.moveTo(cx - 18, 12);
      ctx.lineTo(cx + 12, 32);
      ctx.lineTo(cx - 18, 52);
    }
    ctx.stroke();
  };
  drawArrow(40);
  drawArrow(88);

  const tex = new THREE.CanvasTexture(canvas);
  return configureColorTexture(tex, maxAnisotropy);
}

export function createTecproTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.24);
  topGrad.addColorStop(0, '#cfd6de');
  topGrad.addColorStop(0.5, '#68717d');
  topGrad.addColorStop(1, '#bcc5ce');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, h * 0.24);

  const blockH = h * 0.66;
  ctx.fillStyle = '#c81010';
  ctx.fillRect(0, h * 0.24, w / 2, blockH);
  ctx.fillStyle = '#e8ecf1';
  ctx.fillRect(w / 2, h * 0.24, w / 2, blockH);

  const moldGrad = ctx.createLinearGradient(0, h * 0.24, 0, h * 0.90);
  moldGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
  moldGrad.addColorStop(0.18, 'rgba(255,255,255,0.04)');
  moldGrad.addColorStop(0.75, 'rgba(0,0,0,0.08)');
  moldGrad.addColorStop(1, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = moldGrad;
  ctx.fillRect(0, h * 0.24, w, blockH);

  ctx.fillStyle = '#4e545c';
  ctx.fillRect(0, h * 0.90, w, h * 0.10);

  for (let i = 0; i < 4; i++) {
    const bx = i * (w / 4);
    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    ctx.fillRect(bx, h * 0.24, i % 2 === 0 ? 4 : 2, blockH);
    ctx.fillStyle = 'rgba(18,20,24,0.68)';
    ctx.fillRect(bx, h * 0.56, w / 4, 4);
  }

  for (let i = 0; i < 160; i++) {
    const px = hash2d(i, 31) * w;
    const py = h * (0.30 + hash2d(i, 47) * 0.56);
    ctx.fillStyle = 'rgba(16,18,22,0.16)';
    ctx.fillRect(px, py, 3 + hash2d(i, 59) * 9, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return configureColorTexture(tex, maxAnisotropy);
}
