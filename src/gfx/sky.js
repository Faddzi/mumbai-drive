import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

// Sky: a real HDRI photo of the sky (free CC0 image from Poly Haven, loaded by the player's browser)
// lights the city on clear days. If it can't be downloaded the game keeps its procedural sky:
// a physical sky shader plus a noise-based cloud layer, captured into a high-dynamic-range environment.

const HDRI = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/RES/kloofendal_48d_partly_cloudy_puresky_RES.hdr';

// procedural clouds on a dome inside the physical sky, plus stars at night
export function cloudDome(lowDetail) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCover: { value: 0.45 }, uDark: { value: 0 }, uNight: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 0.9, 0.75) } },
    vertexShader: /* glsl */`varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
uniform float uTime, uCover, uDark, uNight; uniform vec3 uSun, uSunCol; varying vec3 vDir;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < OCT; i++) { s += a * n2(p); p = p * 2.02 + 3.1; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  if (d.y < -0.02) discard;
  vec2 p = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.006, uTime * 0.002);
  float c = fbm(p);
  float cov = smoothstep(1.0 - uCover - 0.15, 1.0 - uCover + 0.25, c);
  // lit from the sun: bright silver edges towards the sun, grey undersides
  float toSun = max(dot(d, normalize(uSun)), 0.0);
  float thick = smoothstep(0.4, 1.0, c);
  vec3 col = mix(vec3(1.0), vec3(0.62, 0.64, 0.68), thick * 0.8);
  col = mix(col, col * 0.45, uDark);
  col += uSunCol * pow(toSun, 8.0) * (1.0 - thick) * 0.8;
  col *= mix(1.0, 0.06, uNight);
  float a = cov * smoothstep(-0.02, 0.12, d.y);
  // stars on clear night patches
  vec3 stars = vec3(0.0);
  if (uNight > 0.5) { vec2 sp = floor(d.xz / (d.y + 0.3) * 260.0); float s = step(0.9975, h(sp)); stars = vec3(s) * (1.0 - cov) * smoothstep(0.1, 0.4, d.y); }
  gl_FragColor = vec4(col * a + stars, max(a, length(stars)));
}`,
    defines: { OCT: lowDetail ? 3 : 5 },
    transparent: true, depthWrite: false, depthTest: true, side: THREE.BackSide, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4500, 32, 16), m);
  dome.renderOrder = -1; dome.frustumCulled = false;
  return dome;
}

// Load the HDRI; calls back with { texture, envMap, sunDir } or nothing if it couldn't be fetched.
export function loadHDRI(renderer, res, done) {
  const loader = new HDRLoader(); loader.setDataType(THREE.FloatType);
  loader.load(HDRI.replaceAll('RES', res), tex => {
    try {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const { width: w, height: h, data } = tex.image;
      // find the sun: the brightest pixel
      let best = -1, bi = 0, bj = 0;
      for (let j = 0; j < h / 2 + 2; j++) for (let i = 0; i < w; i++) {
        const k = (j * w + i) * 4, L = data[k] * 0.3 + data[k + 1] * 0.59 + data[k + 2] * 0.11;
        if (L > best) { best = L; bi = i; bj = j; }
      }
      // three.js equirect: u = atan(z, x) / 2pi + 0.5, v = asin(y) / pi + 0.5 (row 0 at the top once flipped)
      const u = (bi + 0.5) / w, v = tex.flipY ? 1 - (bj + 0.5) / h : (bj + 0.5) / h;
      const az = (u - 0.5) * Math.PI * 2, el = (v - 0.5) * Math.PI;
      const sunDir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
      const pm = new THREE.PMREMGenerator(renderer);
      const envMap = pm.fromEquirectangular(tex).texture; pm.dispose();
      done({ texture: tex, envMap, sunDir });
    } catch (e) { console.warn('HDRI', e); done(null); }
  }, undefined, () => done(null));
}

// Y rotation that turns the HDRI so its sun sits at the game's sun azimuth
// (three.js applies the inverse of scene.backgroundRotation when looking up the sky).
export function hdriRotation(hdrSun, gameSun) {
  return Math.atan2(hdrSun.z, hdrSun.x) - Math.atan2(gameSun.z, gameSun.x);
}
