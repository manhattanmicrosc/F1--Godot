import * as THREE from 'three';

/**
 * Zero-allocation 3D wet-track rooster-tail spray system (2 draw calls total):
 *   1. Sharp velocity-aligned water jets (THREE.LineSegments) with icy-white head -> cyan tail
 *   2. Expanding soft rooster-tail mist plumes (THREE.Points + lightweight ShaderMaterial)
 * Inspired by high-speed F1 wet races and tuned for integrated GPUs & NW.js.
 */
export class WetSpraySystem {
  readonly group = new THREE.Group();
  private readonly jetLines: THREE.LineSegments;
  private readonly mistPoints: THREE.Points;
  private readonly mistTex: THREE.CanvasTexture;

  // Water jet ring buffer
  private readonly maxJets: number;
  private readonly jx: Float32Array;
  private readonly jy: Float32Array;
  private readonly jz: Float32Array;
  private readonly jvx: Float32Array;
  private readonly jvy: Float32Array;
  private readonly jvz: Float32Array;
  private readonly jGroundY: Float32Array;
  private readonly jLife: Float32Array;
  private readonly jDecay: Float32Array;
  private readonly jPosArr: Float32Array;
  private readonly jColArr: Float32Array;
  private readonly jPosAttr: THREE.BufferAttribute;
  private readonly jColAttr: THREE.BufferAttribute;
  private jetWrite = 0;
  private jetActive = 0;

  // Expanding mist plume ring buffer
  private readonly maxMist: number;
  private readonly mx: Float32Array;
  private readonly my: Float32Array;
  private readonly mz: Float32Array;
  private readonly mvx: Float32Array;
  private readonly mvy: Float32Array;
  private readonly mvz: Float32Array;
  private readonly mSize: Float32Array;
  private readonly mGrow: Float32Array;
  private readonly mLife: Float32Array;
  private readonly mDecay: Float32Array;
  private readonly mPosArr: Float32Array;
  private readonly mSizeArr: Float32Array;
  private readonly mAlphaArr: Float32Array;
  private readonly mPosAttr: THREE.BufferAttribute;
  private readonly mSizeAttr: THREE.BufferAttribute;
  private readonly mAlphaAttr: THREE.BufferAttribute;
  private mistWrite = 0;
  private mistActive = 0;

  private readonly mistMat: THREE.ShaderMaterial;

  constructor(maxJets = 300, maxMist = 180) {
    this.maxJets = maxJets;
    this.maxMist = maxMist;

    // 1. Water jets (sharp velocity-aligned streaks)
    this.jx = new Float32Array(maxJets);
    this.jy = new Float32Array(maxJets);
    this.jz = new Float32Array(maxJets);
    this.jvx = new Float32Array(maxJets);
    this.jvy = new Float32Array(maxJets);
    this.jvz = new Float32Array(maxJets);
    this.jGroundY = new Float32Array(maxJets);
    this.jLife = new Float32Array(maxJets);
    this.jDecay = new Float32Array(maxJets);

    this.jPosArr = new Float32Array(maxJets * 6);
    this.jColArr = new Float32Array(maxJets * 6);
    this.jPosAttr = new THREE.BufferAttribute(this.jPosArr, 3);
    this.jColAttr = new THREE.BufferAttribute(this.jColArr, 3);
    this.jPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.jColAttr.setUsage(THREE.DynamicDrawUsage);

    const jetGeo = new THREE.BufferGeometry();
    jetGeo.setAttribute('position', this.jPosAttr);
    jetGeo.setAttribute('color', this.jColAttr);
    jetGeo.setDrawRange(0, 0);

    const jetMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.jetLines = new THREE.LineSegments(jetGeo, jetMat);
    this.jetLines.frustumCulled = false;
    this.jetLines.renderOrder = 3;

    // 2. Expanding rooster-tail mist plumes (soft radial puff texture)
    this.mistTex = WetSpraySystem.createMistTexture();
    this.mx = new Float32Array(maxMist);
    this.my = new Float32Array(maxMist);
    this.mz = new Float32Array(maxMist);
    this.mvx = new Float32Array(maxMist);
    this.mvy = new Float32Array(maxMist);
    this.mvz = new Float32Array(maxMist);
    this.mSize = new Float32Array(maxMist);
    this.mGrow = new Float32Array(maxMist);
    this.mLife = new Float32Array(maxMist);
    this.mDecay = new Float32Array(maxMist);

    this.mPosArr = new Float32Array(maxMist * 3);
    this.mSizeArr = new Float32Array(maxMist);
    this.mAlphaArr = new Float32Array(maxMist);
    this.mPosAttr = new THREE.BufferAttribute(this.mPosArr, 3);
    this.mSizeAttr = new THREE.BufferAttribute(this.mSizeArr, 1);
    this.mAlphaAttr = new THREE.BufferAttribute(this.mAlphaArr, 1);
    this.mPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.mSizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.mAlphaAttr.setUsage(THREE.DynamicDrawUsage);

    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', this.mPosAttr);
    mistGeo.setAttribute('aSize', this.mSizeAttr);
    mistGeo.setAttribute('aAlpha', this.mAlphaAttr);
    mistGeo.setDrawRange(0, 0);

    this.mistMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.mistTex },
        uTint: { value: new THREE.Color(185 / 255, 222 / 255, 250 / 255) },
        uScale: { value: 360.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        uniform float uScale;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = clamp((aSize * uScale) / max(1.0, -mvPos.z), 1.0, 220.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uTint;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float a = tex.a * vAlpha;
          if (a < 0.004) discard;
          // Slight sunlit highlight bias near center of each puff
          vec3 col = mix(uTint * 0.86, vec3(0.92, 0.97, 1.0), tex.r * 0.45);
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.mistPoints = new THREE.Points(mistGeo, this.mistMat);
    this.mistPoints.frustumCulled = false;
    this.mistPoints.renderOrder = 2;

    this.group.add(this.mistPoints);
    this.group.add(this.jetLines);
  }

  private static createMistTexture(): THREE.CanvasTexture {
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const half = size * 0.5;
    // Soft multi-lobe volumetric cloud puff (no harsh circular disc edge)
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.0, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.32, 'rgba(235,245,255,0.62)');
    g.addColorStop(0.68, 'rgba(195,220,245,0.22)');
    g.addColorStop(1.0, 'rgba(180,210,240,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  /** Updates screen-space point scale and subtle weather lighting tint. */
  setViewport(heightPx: number, isGolden: boolean): void {
    this.mistMat.uniforms.uScale.value = Math.max(200, heightPx * 0.55);
    if (isGolden) {
      this.mistMat.uniforms.uTint.value.setRGB(0.84, 0.87, 0.92);
    } else {
      this.mistMat.uniforms.uTint.value.setRGB(185 / 255, 222 / 255, 250 / 255);
    }
  }

  /**
   * Emits a synchronized rooster-tail burst behind a car's rear tires & diffuser:
   *   - 5 sharp water jets (reduced automatically for distant AI or damp drying tracks)
   *   - 2 expanding mist plumes
   */
  emitCarSpray(
    x: number,
    y: number,
    z: number,
    yaw: number,
    speedMs: number,
    wetness: number,
    isHero: boolean,
    allowMist: boolean
  ): void {
    const absSpd = Math.abs(speedMs);
    if (absSpd < 12 || wetness < 0.1) return;

    const speedRatio = Math.min(1, absSpd / 75);
    const wetScale = Math.min(1, Math.max(0.25, wetness));
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const rx = cosY;
    const rz = -sinY;
    const groundY = y + 0.02;

    // 1. Faster, sharper water jets fanning out from both rear wheels
    const jetCount = isHero ? (wetScale > 0.55 ? 5 : 3) : 2;
    for (let i = 0; i < jetCount; i++) {
      const side = i % 2 === 0 ? -0.78 : 0.78;
      const lateralJit = (Math.random() - 0.5) * 0.36;
      const backEject = (12 + Math.random() * 18) * (0.45 + 0.65 * speedRatio);
      const flare = side * (0.6 + Math.random() * 1.9) * (0.4 + 0.6 * speedRatio);
      const idx = this.jetWrite;
      this.jetWrite = (idx + 1) % this.maxJets;
      if (this.jLife[idx] <= 0) this.jetActive++;

      this.jx[idx] = x - sinY * 1.85 + rx * (side + lateralJit);
      this.jy[idx] = groundY + 0.05 + Math.random() * 0.08;
      this.jz[idx] = z - cosY * 1.85 + rz * (side + lateralJit);
      this.jvx[idx] = -sinY * backEject + rx * flare;
      this.jvy[idx] = (1.8 + Math.random() * 4.8) * (0.45 + 0.65 * speedRatio) * wetScale;
      this.jvz[idx] = -cosY * backEject + rz * flare;
      this.jGroundY[idx] = groundY;
      this.jLife[idx] = 1.0;
      this.jDecay[idx] = 3.1 + Math.random() * 0.9; // fast crisp ~0.26–0.32s life
    }

    // 2. Punchy expanding rooster-tail mist plumes behind diffuser
    if (!allowMist) return;
    const mistCount = isHero ? 2 : 1;
    for (let i = 0; i < mistCount; i++) {
      const sideSpread = (Math.random() - 0.5) * 1.25;
      const backSpeed = (5.5 + Math.random() * 6.5) * (0.4 + 0.65 * speedRatio);
      const idx = this.mistWrite;
      this.mistWrite = (idx + 1) % this.maxMist;
      if (this.mLife[idx] <= 0) this.mistActive++;

      this.mx[idx] = x - sinY * (2.0 + Math.random() * 0.55) + rx * sideSpread;
      this.my[idx] = groundY + 0.24 + Math.random() * 0.22;
      this.mz[idx] = z - cosY * (2.0 + Math.random() * 0.55) + rz * sideSpread;
      this.mvx[idx] = -sinY * backSpeed + rx * (sideSpread * 1.15);
      this.mvy[idx] = (1.1 + Math.random() * 2.2) * (0.45 + 0.65 * speedRatio);
      this.mvz[idx] = -cosY * backSpeed + rz * (sideSpread * 1.15);
      this.mSize[idx] = 0.85 + Math.random() * 0.55;
      this.mGrow[idx] = 3.8 + speedRatio * 2.2;
      this.mLife[idx] = 1.0;
      this.mDecay[idx] = 1.65 + Math.random() * 0.45; // smooth ~0.5–0.6s plume
    }
  }

  step(dt: number): void {
    // --- Step Layer 1: Water Jets ---
    if (this.jetActive > 0) {
      const jDrag = Math.pow(0.975, dt * 60);
      const jGravity = 18.5;
      const streakScale = 0.044;
      let out = 0;
      let alive = 0;

      for (let i = 0; i < this.maxJets; i++) {
        let l = this.jLife[i];
        if (l <= 0) continue;

        let x = this.jx[i];
        let y = this.jy[i];
        let z = this.jz[i];
        let vx = this.jvx[i];
        let vy = this.jvy[i];
        let vz = this.jvz[i];

        x += vx * dt;
        y += vy * dt;
        z += vz * dt;
        vy -= jGravity * dt;
        vx *= jDrag;
        vz *= jDrag;
        l -= this.jDecay[i] * dt;

        if (y <= this.jGroundY[i] || l <= 0) {
          this.jLife[i] = 0;
          continue;
        }

        this.jx[i] = x;
        this.jy[i] = y;
        this.jz[i] = z;
        this.jvx[i] = vx;
        this.jvy[i] = vy;
        this.jvz[i] = vz;
        this.jLife[i] = l;

        const pO = out * 6;
        this.jPosArr[pO] = x;
        this.jPosArr[pO + 1] = y;
        this.jPosArr[pO + 2] = z;
        this.jPosArr[pO + 3] = x - vx * streakScale;
        this.jPosArr[pO + 4] = y - vy * streakScale;
        this.jPosArr[pO + 5] = z - vz * streakScale;

        // Crisp icy-white head (225,245,255) -> translucent cool cyan tail
        const rH = (225 / 255) * l;
        const gH = (245 / 255) * l;
        const bH = l;
        this.jColArr[pO] = rH;
        this.jColArr[pO + 1] = gH;
        this.jColArr[pO + 2] = bH;
        this.jColArr[pO + 3] = rH * 0.22;
        this.jColArr[pO + 4] = gH * 0.30;
        this.jColArr[pO + 5] = bH * 0.42;

        out++;
        alive++;
      }

      this.jetActive = alive;
      this.jetLines.geometry.setDrawRange(0, out * 2);
      this.jPosAttr.needsUpdate = true;
      this.jColAttr.needsUpdate = true;
    } else if (this.jetLines.geometry.drawRange.count !== 0) {
      this.jetLines.geometry.setDrawRange(0, 0);
    }

    // --- Step Layer 2: Expanding Mist Plumes ---
    if (this.mistActive > 0) {
      const mDrag = Math.pow(0.95, dt * 60);
      let out = 0;
      let alive = 0;

      for (let i = 0; i < this.maxMist; i++) {
        let l = this.mLife[i];
        if (l <= 0) continue;

        let x = this.mx[i];
        let y = this.my[i];
        let z = this.mz[i];
        let vx = this.mvx[i];
        let vy = this.mvy[i];
        let vz = this.mvz[i];
        let sz = this.mSize[i];

        x += vx * dt;
        y += vy * dt;
        z += vz * dt;
        vx *= mDrag;
        vy = vy * mDrag + 0.9 * dt; // subtle warm-air vortex rise
        vz *= mDrag;
        sz += this.mGrow[i] * dt;
        l -= this.mDecay[i] * dt;

        if (l <= 0) {
          this.mLife[i] = 0;
          continue;
        }

        this.mx[i] = x;
        this.my[i] = y;
        this.mz[i] = z;
        this.mvx[i] = vx;
        this.mvy[i] = vy;
        this.mvz[i] = vz;
        this.mSize[i] = sz;
        this.mLife[i] = l;

        const pO = out * 3;
        this.mPosArr[pO] = x;
        this.mPosArr[pO + 1] = y;
        this.mPosArr[pO + 2] = z;
        this.mSizeArr[out] = sz;
        // Soft fade-in over first 12% of life so plumes never pop abruptly
        const fadeIn = Math.min(1, (1 - l) * 8.5);
        this.mAlphaArr[out] = l * 0.28 * fadeIn;

        out++;
        alive++;
      }

      this.mistActive = alive;
      this.mistPoints.geometry.setDrawRange(0, out);
      this.mPosAttr.needsUpdate = true;
      this.mSizeAttr.needsUpdate = true;
      this.mAlphaAttr.needsUpdate = true;
    } else if (this.mistPoints.geometry.drawRange.count !== 0) {
      this.mistPoints.geometry.setDrawRange(0, 0);
    }
  }

  clear(): void {
    this.jLife.fill(0);
    this.mLife.fill(0);
    this.jetActive = 0;
    this.mistActive = 0;
    this.jetWrite = 0;
    this.mistWrite = 0;
    this.jetLines.geometry.setDrawRange(0, 0);
    this.mistPoints.geometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.jetLines.geometry.dispose();
    (this.jetLines.material as THREE.Material).dispose();
    this.mistPoints.geometry.dispose();
    this.mistMat.dispose();
    this.mistTex.dispose();
  }
}
