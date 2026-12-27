import * as THREE from 'three';
import { GLSL_NOISE } from './noise.js';

// Shader add-ons for the city's materials (patched into three.js's standard shaders):
//  macro     world-space noise that tints surfaces, so tiled textures never repeat visibly
//  streaks   monsoon grime running down building walls
//  groundAO  darkening where walls meet the ground (cheap ambient occlusion)
//  puddles   in the rain, the roughness map's red channel fills with standing water
//  reflect   planar reflection of the street (wet roads mirror lights, cars and buildings)
//  sss       subsurface scattering: light shining through leaves and skin from behind

// Shared values the game changes each frame / with the weather.
export const GFX = {
  uWet: { value: 0 },
  uReflect: { value: 0 },
  tReflect: { value: null },
  reflMatrix: { value: new THREE.Matrix4() },
  uTime: { value: 0 },
};

export function enhance(mat, o = {}) {
  const key = JSON.stringify(o);
  const own = {
    uMacroScale: { value: o.macro ? o.macro[0] : 0.02 }, uMacroAmt: { value: o.macro ? o.macro[1] : 0 },
    uSss: { value: o.sss ? o.sss[0] : 0 }, uSssColor: { value: new THREE.Color(o.sss ? o.sss[1] : 0xffffff) },
    uAO: { value: o.groundAO || 0 },
  };
  mat.userData.gfx = own;
  mat.customProgramCacheKey = () => 'md' + key;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own, GFX);
    const usesRefl = !!o.reflect;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vMdWorld;
${usesRefl ? 'uniform mat4 reflMatrix; varying vec4 vMdReflUv;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vMdWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
${usesRefl ? 'vMdReflUv = reflMatrix * vec4(vMdWorld, 1.0);' : ''}`);
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vMdWorld;
uniform float uMacroScale, uMacroAmt, uSss, uAO, uWet, uReflect, uTime;
uniform vec3 uSssColor;
${usesRefl ? 'uniform sampler2D tReflect; varying vec4 vMdReflUv;' : ''}
${GLSL_NOISE}`);
    let afterMap = '';
    if (o.macro) afterMap += `
  { float n = md_fbm(vMdWorld.xz * uMacroScale + vMdWorld.y * 0.07);
    diffuseColor.rgb *= mix(1.0 - uMacroAmt, 1.0 + uMacroAmt, n); }`;
    if (o.streaks) afterMap += `
  { // dark streaks below ledges, stronger near the top of each storey band
    float s = md_vnoise(vec2((vMdWorld.x + vMdWorld.z) * 1.7, vMdWorld.y * 0.15));
    float band = fract(vMdWorld.y / 3.5);
    diffuseColor.rgb *= 1.0 - ${o.streaks.toFixed(2)} * smoothstep(0.45, 0.9, s) * (0.4 + 0.6 * band); }`;
    if (o.groundAO) afterMap += `
  diffuseColor.rgb *= mix(1.0 - uAO, 1.0, smoothstep(0.0, 1.6, vMdWorld.y));`;
    f = f.replace('#include <map_fragment>', '#include <map_fragment>' + afterMap);
    if (o.puddles) {
      f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  float mdPud = 0.0;
  #ifdef USE_ROUGHNESSMAP
    mdPud = smoothstep(0.15, 0.6, texture2D(roughnessMap, vRoughnessMapUv).r) * uWet;
  #endif
  // the whole surface darkens and gets glossier when wet; puddles become mirrors
  roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.5, uWet);
  roughnessFactor = mix(roughnessFactor, 0.03, mdPud);
  diffuseColor.rgb *= 1.0 - 0.3 * uWet - 0.35 * mdPud;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize(mix(normal, nonPerturbedNormal, mdPud * 0.9));
  // rain rings on the puddles
  if (mdPud > 0.05) {
    vec2 cell = floor(vMdWorld.xz * 2.0); float ph = md_hash(cell);
    float t = fract(uTime * 0.9 + ph); vec2 c = (cell + 0.5 + (vec2(md_hash(cell + 3.1), md_hash(cell + 7.7)) - 0.5) * 0.6) / 2.0;
    float d = length(vMdWorld.xz - c); float ring = sin((d - t * 0.35) * 60.0) * smoothstep(0.0, 0.05, t * 0.35 - d) * (1.0 - t);
    normal = normalize(normal + vec3(ring * 0.25) * mdPud);
  }`);
    }
    let beforeOut = '';
    if (usesRefl) beforeOut += `
  if (uReflect > 0.0) {
    vec3 mdV = normalize(vViewPosition);
    float fres = pow(1.0 - clamp(dot(normal, mdV), 0.0, 1.0), 5.0);
    float gloss = 1.0 - clamp(roughnessFactor, 0.0, 1.0);
    float k = uReflect * mix(0.06, 1.0, fres) * gloss * gloss;
    vec4 ruv = vMdReflUv; ruv.xy += normal.xy * 0.04 * ruv.w;
    vec3 refl = texture2DProj(tReflect, ruv).rgb;
    outgoingLight = mix(outgoingLight, refl, clamp(k, 0.0, 0.85));
  }`;
    if (o.sss) beforeOut += `
  #if NUM_DIR_LIGHTS > 0
  { vec3 L = directionalLights[0].direction, V = normalize(vViewPosition);
    float back = pow(clamp(dot(-V, L), 0.0, 1.0), 4.0);
    float wrap = clamp(dot(-normal, L) * 0.5 + 0.5, 0.0, 1.0);
    outgoingLight += diffuseColor.rgb * uSssColor * directionalLights[0].color * (back * 0.9 + wrap * 0.2) * uSss; }
  #endif`;
    f = f.replace('#include <opaque_fragment>', beforeOut + '\n#include <opaque_fragment>');
    sh.fragmentShader = f;
  };
  mat.needsUpdate = true;
  return mat;
}
