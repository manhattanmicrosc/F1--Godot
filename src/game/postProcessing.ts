import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { QualityPreset, WeatherPreset } from './types';

/**
 * Single-pass depth-based Contact Ambient Occlusion shader.
 * Reads the DepthTexture already written by RenderPass (zero extra scene draw pass)
 * to darken tire-to-asphalt, under-wing, diffuser, and kerb/barrier crevices.
 */
const ContactAOShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.DepthTexture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uCameraNear: { value: 0.14 },
    uCameraFar: { value: 6200.0 },
    uIntensity: { value: 0.55 },
    uRadiusPx: { value: 7.5 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uIntensity;
    uniform float uRadiusPx;
    varying vec2 vUv;

    float readLinearDepth(vec2 coord) {
      float fragCoordZ = texture2D(tDepth, coord).x;
      float viewZ = perspectiveDepthToViewZ(fragCoordZ, uCameraNear, uCameraFar);
      return -viewZ;
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float centerDepth = readLinearDepth(vUv);

      // Skip skybox and distant terrain cleanly so hills never band or darken
      if (centerDepth > 58.0 || centerDepth <= uCameraNear + 0.01) {
        gl_FragColor = base;
        return;
      }

      // Scale screen radius inversely with distance so contact crease stays physically tight
      float distFade = 1.0 - smoothstep(14.0, 56.0, centerDepth);
      vec2 texel = (1.0 / uResolution) * (uRadiusPx * clamp(9.0 / max(centerDepth, 2.2), 0.35, 1.55));

      // Interleaved gradient noise rotates the 8-tap kernel per pixel to kill banding
      float angle = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float s = sin(angle);
      float c = cos(angle);
      mat2 rot = mat2(c, -s, s, c);

      vec2 taps[8];
      taps[0] = vec2( 0.92,  0.12);
      taps[1] = vec2(-0.88, -0.18);
      taps[2] = vec2( 0.14,  0.94);
      taps[3] = vec2(-0.22, -0.90);
      taps[4] = vec2( 0.42,  0.40);
      taps[5] = vec2(-0.44,  0.38);
      taps[6] = vec2( 0.38, -0.46);
      taps[7] = vec2(-0.40, -0.42);

      float occ = 0.0;
      float bias = 0.012 + centerDepth * 0.0018;
      float maxRange = 1.15 + centerDepth * 0.04;

      for (int i = 0; i < 8; i++) {
        vec2 offset = (rot * taps[i]) * texel;
        float sampleDepth = readLinearDepth(clamp(vUv + offset, 0.001, 0.999));
        float diff = centerDepth - sampleDepth;
        if (diff > bias && diff < maxRange) {
          float w = 1.0 - smoothstep(bias, maxRange, diff);
          occ += w;
        }
      }

      occ = (occ / 8.0) * uIntensity * distFade;
      float factor = clamp(1.0 - occ, 0.56, 1.0);
      gl_FragColor = vec4(base.rgb * factor, base.a);
    }
  `,
};

/**
 * Modular WebGL post-processing pipeline:
 * RenderPass (HDR half-float + DepthTexture) -> Contact AO -> UnrealBloomPass -> OutputPass (ACES) -> SMAAPass.
 */
export class PostProcessingPipeline {
  private composer: EffectComposer;
  private renderTarget: THREE.WebGLRenderTarget;
  private depthTexture1: THREE.DepthTexture;
  private depthTexture2: THREE.DepthTexture;
  private renderPass: RenderPass;
  private aoPass: ShaderPass;
  private bloomPass: UnrealBloomPass;
  private outputPass: OutputPass;
  private smaaPass: SMAAPass;
  private enabled = true;
  private width: number;
  private height: number;
  private pixelRatio: number;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    quality: QualityPreset
  ) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = renderer.getPixelRatio();

    const rtW = Math.max(1, Math.floor(this.width * this.pixelRatio));
    const rtH = Math.max(1, Math.floor(this.height * this.pixelRatio));

    this.depthTexture1 = new THREE.DepthTexture(rtW, rtH);
    this.depthTexture1.type = THREE.UnsignedIntType;

    this.depthTexture2 = new THREE.DepthTexture(rtW, rtH);
    this.depthTexture2.type = THREE.UnsignedIntType;

    this.renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      samples: 0,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: this.depthTexture1,
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    // Guarantee renderTarget2 owns a separate DepthTexture so reading readBuffer.depthTexture never triggers a feedback loop
    this.composer.renderTarget2.depthTexture = this.depthTexture2;
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.aoPass = new ShaderPass(ContactAOShader);
    this.aoPass.uniforms.tDepth.value = this.depthTexture1;
    this.aoPass.uniforms.uResolution.value.set(rtW, rtH);
    this.aoPass.uniforms.uCameraNear.value = camera.near;
    this.aoPass.uniforms.uCameraFar.value = camera.far;
    const origAoRender = this.aoPass.render.bind(this.aoPass);
    this.aoPass.render = (r, writeBuffer, readBuffer, deltaTime, maskActive) => {
      if (readBuffer?.depthTexture) {
        this.aoPass.uniforms.tDepth.value = readBuffer.depthTexture;
      }
      origAoRender(r, writeBuffer, readBuffer, deltaTime, maskActive);
    };
    this.composer.addPass(this.aoPass);

    // Half-resolution subtle bloom target: high threshold so sky & golden reflections NEVER wash out
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(this.width * 0.5)), Math.max(1, Math.floor(this.height * 0.5))),
      0.11, // strength (was 0.26)
      0.28, // radius (was 0.42)
      1.22  // high threshold so only LEDs, brake discs & sparks bloom
    );
    this.composer.addPass(this.bloomPass);

    // OutputPass applies ACESFilmicToneMapping + SRGB conversion after HDR bloom
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // Crisp SMAA edge anti-aliasing for halo, front wings, and trackside catch fences
    this.smaaPass = new SMAAPass();
    this.smaaPass.setSize(rtW, rtH);
    this.composer.addPass(this.smaaPass);

    this.setQuality(quality);
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public setQuality(quality: QualityPreset, enabledOverride?: boolean): void {
    this.enabled = enabledOverride !== undefined ? enabledOverride : quality !== 'low';
    this.aoPass.enabled = quality === 'high';
    this.smaaPass.enabled = quality === 'high';
    // Keep bloom very lightweight & off on low/medium for Intel HD 5500 clarity
    this.bloomPass.enabled = quality === 'high';
  }

  public applyWeather(preset: WeatherPreset): void {
    if (preset === 'golden') {
      this.bloomPass.strength = 0.09;
      this.bloomPass.radius = 0.24;
      this.bloomPass.threshold = 1.32;
      this.aoPass.uniforms.uIntensity.value = 0.52;
    } else if (preset === 'rain') {
      this.bloomPass.strength = 0.14;
      this.bloomPass.radius = 0.30;
      this.bloomPass.threshold = 1.18;
      this.aoPass.uniforms.uIntensity.value = 0.48;
    } else if (preset === 'overcast') {
      this.bloomPass.strength = 0.08;
      this.bloomPass.radius = 0.22;
      this.bloomPass.threshold = 1.36;
      this.aoPass.uniforms.uIntensity.value = 0.56;
    } else {
      this.bloomPass.strength = 0.10;
      this.bloomPass.radius = 0.25;
      this.bloomPass.threshold = 1.28;
      this.aoPass.uniforms.uIntensity.value = 0.50;
    }
  }

  public setCamera(camera: THREE.PerspectiveCamera): void {
    this.renderPass.camera = camera;
    this.aoPass.uniforms.uCameraNear.value = camera.near;
    this.aoPass.uniforms.uCameraFar.value = camera.far;
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = pixelRatio;

    const rtW = Math.max(1, Math.floor(this.width * this.pixelRatio));
    const rtH = Math.max(1, Math.floor(this.height * this.pixelRatio));

    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);
    this.aoPass.uniforms.uResolution.value.set(rtW, rtH);
    this.bloomPass.resolution.set(
      Math.max(1, Math.floor(this.width * 0.5)),
      Math.max(1, Math.floor(this.height * 0.5))
    );
    this.smaaPass.setSize(rtW, rtH);
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.aoPass.dispose();
    this.outputPass.dispose();
    this.smaaPass.dispose();
    this.depthTexture1.dispose();
    this.depthTexture2.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
  }
}
