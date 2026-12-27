import * as THREE from 'three';

// GPU point particles from a fixed pool: exhaust, tyre smoke, dust, rain splashes and spray, crash sparks.
// Each kind sets how a particle moves, grows and fades.
const KINDS = {
  exhaust: { grav: 0.6, drag: 1.8, grow: 1.6, color: [0.55, 0.55, 0.56], alpha: 0.22 },
  smoke: { grav: 0.5, drag: 1.2, grow: 2.6, color: [0.86, 0.86, 0.88], alpha: 0.5 },
  dust: { grav: -0.4, drag: 1.5, grow: 2.0, color: [0.55, 0.47, 0.37], alpha: 0.35 },
  splash: { grav: -9.8, drag: 0.5, grow: 0.3, color: [0.85, 0.9, 0.95], alpha: 0.5 },
  spray: { grav: -4, drag: 1.4, grow: 1.8, color: [0.78, 0.82, 0.86], alpha: 0.28 },
  spark: { grav: -9.8, drag: 0.3, grow: -0.1, color: [1.0, 0.65, 0.25], alpha: 1, glow: true },
  debris: { grav: -9.8, drag: 0.2, grow: 0, color: [0.12, 0.12, 0.13], alpha: 1 },
};

export class Particles {
  constructor(scene, max = 1000, additive = false) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.age = new Float32Array(max); this.size = new Float32Array(max);
    this.kind = new Array(max);
    this.col = new Float32Array(max * 4); this.sz = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.sz, 1).setUsage(THREE.DynamicDrawUsage));
    this.uLight = { value: 1 };
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: innerHeight * 0.5 }, uLight: this.uLight },
      vertexShader: /* glsl */`
attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vC;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / -mv.z, 0.0, 256.0); vC = aColor; }`,
      fragmentShader: /* glsl */`
uniform float uLight; varying vec4 vC;
void main() { float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.15, d) * vC.a; if (a < 0.01) discard;
  gl_FragColor = vec4(vC.rgb * ${additive ? '1.0' : 'uLight'}, a); }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 3;
    scene.add(this.points);
    addEventListener('resize', () => { m.uniforms.uScale.value = innerHeight * 0.5; });
  }

  emit(kind, x, y, z, vx, vy, vz, size, life) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = life; this.age[i] = 0; this.size[i] = size; this.kind[i] = KINDS[kind];
  }

  update(dt) {
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.copy(--n, i); i--; continue; }
      const k = this.kind[i], d = Math.exp(-k.drag * dt);
      this.v[i * 3] *= d; this.v[i * 3 + 2] *= d; this.v[i * 3 + 1] = this.v[i * 3 + 1] * d + k.grav * dt;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.p[i * 3 + 1] < 0.13 && k.grav < 0) { this.p[i * 3 + 1] = 0.13; this.v[i * 3 + 1] *= -0.3; this.v[i * 3] *= 0.6; this.v[i * 3 + 2] *= 0.6; }
      const t = this.age[i] / this.life[i];
      this.sz[i] = Math.max(0.02, this.size[i] * (1 + k.grow * t));
      const fade = k.glow ? 1 - t : Math.min(1, t * 6) * (1 - t);
      this.col[i * 4] = k.color[0]; this.col[i * 4 + 1] = k.color[1] * (k.glow ? 1 - t * 0.5 : 1); this.col[i * 4 + 2] = k.color[2] * (k.glow ? 1 - t : 1);
      this.col[i * 4 + 3] = k.alpha * fade;
    }
    this.n = n;
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const a of ['position', 'aColor', 'aSize']) { g.attributes[a].needsUpdate = true; g.attributes[a].clearUpdateRanges(); g.attributes[a].addUpdateRange(0, n * g.attributes[a].itemSize); }
  }

  // move particle `from` into slot `to` (keeps the live ones packed at the front)
  copy(from, to) {
    if (from === to) return;
    for (let c = 0; c < 3; c++) { this.p[to * 3 + c] = this.p[from * 3 + c]; this.v[to * 3 + c] = this.v[from * 3 + c]; }
    this.life[to] = this.life[from]; this.age[to] = this.age[from]; this.size[to] = this.size[from]; this.kind[to] = this.kind[from];
  }
}
