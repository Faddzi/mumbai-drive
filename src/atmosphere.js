import * as THREE from 'three';

// Time of day (afternoon / night) and weather (dry / monsoon rain).
export class Atmosphere {
  constructor({ scene, renderer, sky, sun, hemi, map, car, model, HQ, bloom }) {
    Object.assign(this, { scene, renderer, sky, sun, hemi, map, car, model, HQ, bloom });
    this.dayEnv = scene.environment;
    // headlight beam
    this.head = new THREE.SpotLight(0xfff1d6, 0, 70, 0.5, 0.55, 1.2);
    this.head.position.set(0, 0.8, 1.9);
    this.head.target.position.set(0, 0, 18);
    model.add(this.head, this.head.target);
    this.headMats = model.userData.headMats || [];
    // rain: short line streaks in a box that follows the camera
    const N = HQ ? 7000 : 2000;
    this.rainBox = 60;
    const pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * this.rainBox, y = Math.random() * 30, z = (Math.random() - 0.5) * this.rainBox;
      pos.set([x, y, z, x + 0.03, y - 0.6, z], i * 6);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaab4c0, transparent: true, opacity: 0.35 }));
    this.rain.frustumCulled = false; this.rain.visible = false;
    scene.add(this.rain);
    this.state = { time: 'day', weather: 'dry' };
  }

  apply(time, weather) {
    this.state = { time, weather };
    const night = time === 'night', wet = weather === 'rain';
    const s = this.scene, m = this.map.mats;
    this.sky.visible = !night;
    s.background = night ? new THREE.Color(wet ? 0x0b0e14 : 0x0a1024) : null;
    s.fog.color.setHex(night ? (wet ? 0x10131a : 0x121826) : (wet ? 0xa9afb4 : 0xd6d0c2));
    s.fog.near = night ? 40 : (wet ? 60 : 180);
    s.fog.far = night ? 380 : (wet ? 320 : (this.HQ ? 750 : 450));
    s.environmentIntensity = night ? 0.05 : (wet ? 0.12 : 0.2);
    this.sun.intensity = night ? 0.35 : (wet ? 1.0 : 3.2);
    this.sun.color.setHex(night ? 0x9fb4ff : (wet ? 0xd8dde2 : 0xffdcae));
    this.hemi.intensity = night ? 0.18 : (wet ? 0.9 : 0.45);
    this.renderer.toneMappingExposure = night ? 1.0 : (wet ? 0.8 : 0.72);
    for (const k of ['facade', 'shop']) {
      m[k].emissive.setHex(night ? 0xffffff : 0x000000);
      m[k].emissiveIntensity = k === 'facade' ? 0.9 : 0.8;
    }
    if (m.lampHead) { m.lampHead.emissive.setHex(night ? 0xffd9a0 : 0x000000); m.lampHead.emissiveIntensity = 4; }
    if (this.map.lightPools) this.map.lightPools.visible = night;
    // wet roads are darker and shinier
    // (surfaces with procedural roughness maps get wet in their shader: see gfx/enhance.js "puddles")
    if (!m.asphalt.userData.gfx) {
      m.asphalt.roughness = wet ? 0.28 : 0.92; m.asphalt.metalness = wet ? 0.15 : 0;
      m.asphalt.color.setHex(wet ? 0x8a8a8a : 0xffffff);
      m.pave.roughness = wet ? 0.45 : 0.95; m.pave.color.setHex(wet ? 0x9a9a9a : 0xffffff);
    }
    if (this.map.lightPools) this.map.lightPools.material.opacity = wet ? 0.8 : 0.55;
    this.rain.visible = wet;
    // strength of live reflections (only when the reflection camera is on)
    if (m.asphalt.envMap) {
      const k = night ? 1.6 : 1;
      m.asphalt.envMapIntensity = (wet ? 0.6 : 0.3) * k;
      m.pave.envMapIntensity = (wet ? 0.4 : 0.3) * k;
      const paint = this.model.userData.paint, glass = this.model.userData.glass;
      paint.envMapIntensity = 0.35 * k; glass.envMapIntensity = 0.5 * k;
    }
    this.wet = wet; // grip and braking in the wet are handled in condition.js
    if (this.bloom) { this.bloom.enabled = night; this.bloom.strength = 0.75; this.bloom.threshold = 0.6; }
  }

  setModel(model) {
    this.model = model;
    model.add(this.head, this.head.target);
    this.headMats = model.userData.headMats || [];
    if (this.state) this.apply(this.state.time, this.state.weather);
  }

  // headOn: 0..1 (broken headlights give less light)
  update(dt, camera, headOn) {
    this.head.intensity = headOn ? (this.state.time === 'night' ? 260 : 60) * headOn : 0;
    for (const mt of this.headMats) { mt.emissive.setHex(headOn ? 0xfff3d0 : 0x443d30); mt.emissiveIntensity = headOn ? 3 : 1; }
    if (this.rain.visible) {
      const p = this.rain.geometry.attributes.position, a = p.array, B = this.rainBox, fall = 22 * dt;
      this.rain.position.set(Math.round(camera.position.x / B) * B, camera.position.y - 12, Math.round(camera.position.z / B) * B);
      const cx = camera.position.x - this.rain.position.x, cz = camera.position.z - this.rain.position.z;
      for (let i = 0; i < a.length; i += 6) {
        a[i + 1] -= fall; a[i + 4] -= fall;
        if (a[i + 4] < -2) { a[i + 1] += 32; a[i + 4] += 32; }
        // keep drops around the camera
        let dx = a[i] - cx, dz = a[i + 2] - cz;
        if (dx > B / 2) { a[i] -= B; a[i + 3] -= B; } else if (dx < -B / 2) { a[i] += B; a[i + 3] += B; }
        if (dz > B / 2) { a[i + 2] -= B; a[i + 5] -= B; } else if (dz < -B / 2) { a[i + 2] += B; a[i + 5] += B; }
      }
      p.needsUpdate = true;
    }
  }
}
