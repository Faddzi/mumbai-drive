import * as THREE from 'three';

// Volumetric light: soft cones of light in the air under street lamps and in front of the headlights,
// strongest in rain and at night. (Sun shafts in the daytime are a screen effect, see post.js.)

function beamMaterial(color, strength) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
varying float vAlong; varying vec3 vN, vV, vW;
void main() { vAlong = uv.y; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vN = normalize(normalMatrix * normal); vec4 mv = viewMatrix * w; vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
uniform vec3 uColor; uniform float uStrength, uTime; varying float vAlong; varying vec3 vN, vV, vW;
float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);  // soft sides
  float fall = pow(vAlong, 1.4);                                   // bright at the lamp, fading away from it
  float dust = 0.85 + 0.15 * sin(vW.y * 3.0 + uTime * 0.7 + vW.x * 2.0) * sin(vW.z * 2.3 - uTime * 0.5);
  float a = edge * fall * dust * uStrength;
  gl_FragColor = vec4(uColor * a, 1.0);
}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
}

// one merged mesh per city chunk, built from the street lamp positions
export function lampBeams(map, height = 7.85) {
  const geos = [];
  for (const [x, z] of map.lampSpots || []) {
    const g = new THREE.ConeGeometry(3.2, height - 0.2, 14, 1, true);
    g.translate(x, (height - 0.2) / 2, z);
    geos.push(g);
  }
  const mat = beamMaterial(0xffc98a, 0);
  const group = new THREE.Group(); group.visible = false;
  if (geos.length) map.chunked(geos, mat, m => { m.renderOrder = 2; }, group);
  map.group.add(group);
  return { group, mat };
}

// two beams in front of the car, following the headlights
export function headBeams(model, spec) {
  const W = spec.W || 1.5, front = model.userData.dims ? model.userData.dims.front : 1.8;
  const mat = beamMaterial(0xfff1d6, 0);
  const group = new THREE.Group();
  for (const sx of [1, -1]) {
    const g = new THREE.ConeGeometry(2.6, 16, 16, 1, true);
    g.translate(0, -8, 0); g.rotateX(-Math.PI / 2); // apex at the lamp, opening forward (+z)
    const m = new THREE.Mesh(g, mat);
    m.position.set(sx * (W / 2 - 0.3), 0.68, front - 0.05); m.rotation.x = 0.05;
    m.renderOrder = 2; group.add(m);
  }
  group.visible = false;
  model.add(group);
  return { group, mat };
}
