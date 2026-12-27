import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// Screen effects, by graphics level:
//   Low:   colour grade (with tone mapping, vignette, film grain)
//   High:  + sun shafts (volumetric light), bloom
//   Ultra: + ambient occlusion (GTAO), camera motion blur, multisampling

const QUAD_VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const LINEAR_DEPTH = /* glsl */`
uniform float cNear, cFar;
float linDepth(float d) { float z = d * 2.0 - 1.0; return 2.0 * cNear * cFar / (cFar + cNear - z * (cFar - cNear)); }`;

// Draws the scene into its own target (multisampled on High/Ultra) whose depth buffer later passes can read,
// then copies the colour into the composer's chain.
class ScenePass extends Pass {
  constructor(scene, camera, samples, shared) {
    super(); this.scene = scene; this.camera = camera; this.shared = shared; this.needsSwap = true;
    this.rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples });
    this.rt.depthTexture = new THREE.DepthTexture(innerWidth, innerHeight);
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: QUAD_VS,
      fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main() { gl_FragColor = texture2D(t, vUv); }', depthTest: false, depthWrite: false }));
  }
  setSize(w, h) { this.rt.setSize(w, h); }
  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, this.camera);
    this.shared.depth = this.rt.depthTexture;
    this.copy.material.uniforms.t.value = this.rt.texture;
    renderer.setRenderTarget(writeBuffer); this.copy.render(renderer);
  }
}

// Sun shafts: radial blur of the bright, open sky towards the sun's position on screen.
const GodRaysShader = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, sunUv: { value: new THREE.Vector2() }, strength: { value: 0 },
    color: { value: new THREE.Color(1, 0.86, 0.66) }, cNear: { value: 0.05 }, cFar: { value: 6000 }, aspect: { value: 1 } },
  vertexShader: QUAD_VS,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse, tDepth; uniform vec2 sunUv; uniform float strength, aspect; uniform vec3 color;
varying vec2 vUv;
${LINEAR_DEPTH}
float skyMask(vec2 uv) {
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  float far = step(2500.0, linDepth(texture2D(tDepth, uv).x));
  vec3 c = texture2D(tDiffuse, uv).rgb;
  vec2 d = (uv - sunUv) * vec2(aspect, 1.0);
  return far * (0.35 + dot(c, vec3(0.3, 0.59, 0.11))) * exp(-dot(d, d) * 6.0);
}
void main() {
  vec4 base = texture2D(tDiffuse, vUv);
  if (strength <= 0.0) { gl_FragColor = base; return; }
  vec2 delta = (vUv - sunUv) / float(SAMPLES) * 0.9;
  vec2 uv = vUv; float decay = 1.0, acc = 0.0;
  float jitter = fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453);
  uv -= delta * jitter;
  for (int i = 0; i < SAMPLES; i++) { uv -= delta; acc += skyMask(uv) * decay; decay *= 0.965; }
  acc /= float(SAMPLES);
  gl_FragColor = vec4(base.rgb + color * acc * strength, base.a);
}` };

// Camera motion blur: each pixel's world position (from depth) is projected with last frame's camera,
// and the image is smeared along that screen motion. The car itself (close to the camera) stays sharp.
const MotionBlurShader = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, invViewProj: { value: new THREE.Matrix4() }, prevViewProj: { value: new THREE.Matrix4() },
    strength: { value: 0 }, cNear: { value: 0.05 }, cFar: { value: 6000 }, keepSharp: { value: 9 } },
  vertexShader: QUAD_VS,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse, tDepth; uniform mat4 invViewProj, prevViewProj; uniform float strength, keepSharp;
varying vec2 vUv;
${LINEAR_DEPTH}
void main() {
  float d = texture2D(tDepth, vUv).x;
  vec4 base = texture2D(tDiffuse, vUv);
  float ld = linDepth(d);
  if (strength <= 0.0 || ld < keepSharp) { gl_FragColor = base; return; }
  vec4 ndc = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 world = invViewProj * ndc; world /= world.w;
  vec4 prev = prevViewProj * world; prev /= prev.w;
  vec2 vel = (ndc.xy - prev.xy) * 0.5 * strength;
  float l = length(vel); if (l > 0.04) vel *= 0.04 / l;
  vel *= smoothstep(keepSharp, keepSharp * 2.0, ld);
  vec3 acc = base.rgb; float w = 1.0;
  for (int i = 1; i < SAMPLES; i++) {
    vec2 uv = vUv - vel * (float(i) / float(SAMPLES - 1) - 0.5);
    acc += texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb; w += 1.0;
  }
  gl_FragColor = vec4(acc / w, base.a);
}` };

// Final pass: ACES tone mapping, then a film-style colour grade (lift / gamma / gain, saturation,
// contrast, warmth), vignette, film grain, and a hint of chromatic aberration at the edges on Ultra.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, toneMappingExposure: { value: 1 }, lift: { value: new THREE.Vector3() }, gamma: { value: new THREE.Vector3(1, 1, 1) },
    gain: { value: new THREE.Vector3(1, 1, 1) }, saturation: { value: 1 }, contrast: { value: 1 }, vignette: { value: 0.3 }, grain: { value: 0.03 },
    time: { value: 0 }, aberration: { value: 0 } },
  vertexShader: QUAD_VS,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse; uniform vec3 lift, gamma, gain; uniform float saturation, contrast, vignette, grain, time, aberration;
// (three.js adds its tone-mapping and colour-space functions to this shader when drawing to the screen)
varying vec2 vUv;
void main() {
  vec2 c = vUv - 0.5;
  vec4 col = texture2D(tDiffuse, vUv);
  if (aberration > 0.0) { vec2 o = c * aberration; col.r = texture2D(tDiffuse, vUv - o).r; col.b = texture2D(tDiffuse, vUv + o).b; }
  col.rgb = ACESFilmicToneMapping(col.rgb);
  col = sRGBTransferOETF(col);
  vec3 x = clamp(col.rgb, 0.0, 1.0);
  x = pow(max(x * gain + lift * (1.0 - x), 0.0), 1.0 / gamma);
  float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
  x = mix(vec3(l), x, saturation);
  x = (x - 0.5) * contrast + 0.5;
  x *= 1.0 - vignette * dot(c, c) * 1.6;
  float n = fract(sin(dot(vUv * (time + 1.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  x += n * grain;
  gl_FragColor = vec4(clamp(x, 0.0, 1.0), col.a);
}` };

// colour grades for each time of day / weather
const GRADES = {
  day: { lift: [0.0, 0.01, 0.025], gamma: [1.0, 1.0, 0.98], gain: [1.04, 1.0, 0.94], saturation: 1.1, contrast: 1.06 },
  rush: { lift: [0.02, 0.01, 0.0], gamma: [1.02, 1.0, 0.95], gain: [1.1, 1.0, 0.86], saturation: 1.12, contrast: 1.05 },
  night: { lift: [0.0, 0.012, 0.04], gamma: [0.98, 1.0, 1.04], gain: [1.02, 1.0, 1.04], saturation: 1.05, contrast: 1.12 },
  rain: { lift: [0.01, 0.02, 0.03], gamma: [0.98, 1.0, 1.02], gain: [0.96, 1.0, 1.03], saturation: 0.85, contrast: 1.04 },
};

export class Post {
  constructor(renderer, scene, camera, tier) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.tier = tier;
    const ultra = tier === 'ultra', high = tier !== 'low';
    const w = innerWidth, h = innerHeight;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    this.composer = new EffectComposer(renderer, rt);
    this.shared = {};
    // Low has no pass that needs depth, so it renders straight into the chain (no extra copy)
    this.composer.addPass(high ? new ScenePass(scene, camera, 4, this.shared) : new RenderPass(scene, camera));
    if (ultra) {
      this.ao = new GTAOPass(scene, camera, w, h);
      this.ao.output = GTAOPass.OUTPUT.Default;
      this.ao.blendIntensity = 0.85;
      this.ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.5, thickness: 2, scale: 1, samples: 12 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.composer.addPass(this.ao);
    }
    if (high) {
      this.rays = new ShaderPass(GodRaysShader); this.rays.material.defines = { SAMPLES: ultra ? 48 : 28 }; this.rays.material.depthTest = this.rays.material.depthWrite = false;
      this.composer.addPass(this.rays);
    }
    if (ultra) {
      this.blur = new ShaderPass(MotionBlurShader); this.blur.material.defines = { SAMPLES: 10 }; this.blur.material.depthTest = this.blur.material.depthWrite = false;
      this.composer.addPass(this.blur);
      this.prevVP = new THREE.Matrix4(); this.hasPrev = false; this.prevCam = new THREE.Vector3();
    }
    if (high) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.12, 0.5, 0.92);
      this.composer.addPass(this.bloom);
    }
    this.grade = new ShaderPass(GradeShader);
    this.grade.material.uniforms.aberration.value = ultra ? 0.004 : 0;
    this.grade.material.uniforms.grain.value = tier === 'low' ? 0.02 : 0.03;
    this.composer.addPass(this.grade);
    this.setGrade('day');
    this.composer.setPixelRatio(renderer.getPixelRatio()); this.composer.setSize(w, h);
    this.sunDir = new THREE.Vector3(0, 1, 0); this.raysOn = 0; this.blurOn = 1;
  }

  setGrade(mode) {
    const g = GRADES[mode] || GRADES.day, u = this.grade.material.uniforms;
    u.lift.value.fromArray(g.lift); u.gamma.value.fromArray(g.gamma); u.gain.value.fromArray(g.gain);
    u.saturation.value = g.saturation; u.contrast.value = g.contrast;
    u.vignette.value = mode === 'night' ? 0.45 : 0.3;
  }

  setSize(w, h) { this.composer.setSize(w, h); }

  render(dt, time) {
    const cam = this.camera, u = this.grade.material.uniforms;
    u.toneMappingExposure.value = this.renderer.toneMappingExposure; u.time.value = time % 100;
    if (this.rays) {
      const r = this.rays.material.uniforms, p = cam.position.clone().addScaledVector(this.sunDir, 3000).project(cam);
      const inFront = p.z < 1, onScreen = Math.max(0, 1 - Math.max(Math.abs(p.x), Math.abs(p.y) * 1.2) * 0.6);
      r.sunUv.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
      r.strength.value = inFront ? this.raysOn * onScreen : 0;
      r.aspect.value = cam.aspect; r.tDepth.value = this.shared.depth;
      r.cNear.value = cam.near; r.cFar.value = cam.far;
    }
    if (this.blur) {
      const b = this.blur.material.uniforms;
      cam.updateMatrixWorld();
      const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      const jumped = this.prevCam.distanceTo(cam.position) > 8; // teleports: no smear
      b.invViewProj.value.copy(vp).invert();
      b.prevViewProj.value.copy(this.hasPrev && !jumped ? this.prevVP : vp);
      // scale to a 1/60 s shutter, so slow phones/laptops don't get extra smear
      b.strength.value = this.blurOn * Math.min(1.2, (1 / 60) / Math.max(dt, 1 / 240)) * 0.9;
      b.tDepth.value = this.shared.depth; b.cNear.value = cam.near; b.cFar.value = cam.far;
      this.prevVP.copy(vp); this.prevCam.copy(cam.position); this.hasPrev = true;
    }
    this.composer.render(dt);
  }
}
