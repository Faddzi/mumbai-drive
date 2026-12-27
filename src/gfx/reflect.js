import * as THREE from 'three';
import { GFX } from './enhance.js';

// Planar reflection of the street: a second camera mirrored under the road surface renders the city
// into a texture (at reduced resolution) that wet roads and puddles blend in (see enhance.js "reflect").
// An oblique near plane clips everything below the road so nothing underground shows up.
export class PlanarReflection {
  constructor(renderer, scene, { y = 0.12, scale = 0.5, hide = [] } = {}) {
    Object.assign(this, { renderer, scene, y, scale, hide });
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.cam = new THREE.PerspectiveCamera();
    this.cam.matrixAutoUpdate = true;
    GFX.tReflect.value = this.rt.texture;
    this.setSize(innerWidth, innerHeight);
    this._v = { n: new THREE.Vector3(0, 1, 0), p: new THREE.Vector3(0, y, 0), cw: new THREE.Vector3(), rot: new THREE.Matrix4(), look: new THREE.Vector3(),
      target: new THREE.Vector3(), view: new THREE.Vector3(), plane: new THREE.Plane(), clip: new THREE.Vector4(), q: new THREE.Vector4() };
  }

  setSize(w, h) { const pr = this.renderer.getPixelRatio() * this.scale; this.rt.setSize(Math.max(64, Math.round(w * pr)), Math.max(64, Math.round(h * pr))); }

  update(camera) {
    const v = this._v, cam = this.cam;
    v.cw.setFromMatrixPosition(camera.matrixWorld);
    v.view.subVectors(v.p, v.cw);
    if (v.view.dot(v.n) > 0) return; // camera below the road
    v.view.reflect(v.n).negate().add(v.p);
    v.rot.extractRotation(camera.matrixWorld);
    v.look.set(0, 0, -1).applyMatrix4(v.rot).add(v.cw);
    v.target.subVectors(v.p, v.look).reflect(v.n).negate().add(v.p);
    cam.position.copy(v.view);
    cam.up.set(0, 1, 0).applyMatrix4(v.rot).reflect(v.n);
    cam.lookAt(v.target);
    cam.near = camera.near; cam.far = Math.min(camera.far, 600); cam.fov = camera.fov; cam.aspect = camera.aspect;
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    // texture matrix: world position -> reflection texture coordinates
    const tm = GFX.reflMatrix.value;
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    tm.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // oblique near plane at the road surface
    v.plane.setFromNormalAndCoplanarPoint(v.n, v.p).applyMatrix4(cam.matrixWorldInverse);
    v.clip.set(v.plane.normal.x, v.plane.normal.y, v.plane.normal.z, v.plane.constant);
    const e = cam.projectionMatrix.elements;
    v.q.set((Math.sign(v.clip.x) + e[8]) / e[0], (Math.sign(v.clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    v.clip.multiplyScalar(2 / v.clip.dot(v.q));
    e[2] = v.clip.x; e[6] = v.clip.y; e[10] = v.clip.z + 1 - 0.003; e[14] = v.clip.w;
    // render, with the road surfaces themselves hidden and shadows reused from the main view
    const r = this.renderer, prevRT = r.getRenderTarget(), prevShadow = r.shadowMap.autoUpdate, prevXr = r.xr.enabled;
    const shown = this.hide.filter(m => m.visible); shown.forEach(m => { m.visible = false; });
    r.shadowMap.autoUpdate = false; r.xr.enabled = false;
    r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, cam);
    r.setRenderTarget(prevRT); r.shadowMap.autoUpdate = prevShadow; r.xr.enabled = prevXr;
    shown.forEach(m => { m.visible = true; });
  }
}
