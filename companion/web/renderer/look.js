import * as THREE from 'three';
import { skin, eyes, hair, watchLids, combStrands } from './skin.js';
import { buildRoom, neonGlow } from './room.js';
import { LEVEL } from './quality.js';

const MADE = {
  skin, hands: skin, eyes, hair,
  lashes: o => new THREE.MeshStandardMaterial({ map: o.map, color: '#0c0807', roughness: 0.9, side: THREE.DoubleSide, transparent: true, depthWrite: false, alphaTest: 0.02 }),
  teeth: o => new THREE.MeshPhysicalMaterial({ map: o.map ?? null, normalMap: o.normalMap ?? null, color: o.map ? '#f8e9d5' : '#8f8377', roughness: 0.4, specularIntensity: 0.15, envMapIntensity: 0.12 }), // a separate part on a MetaHuman; no shadow falls on them, because the lips' own turned them grey
  brocade: o => new THREE.MeshPhysicalMaterial({ ...o, normalScale: new THREE.Vector2(1, -1), metalness: 1, roughness: 1, sheen: 0.25, sheenRoughness: 0.4, sheenColor: new THREE.Color('#5a3a22'), side: THREE.DoubleSide, envMapIntensity: 1.5 }),
  trousers: o => new THREE.MeshStandardMaterial({ ...o, normalScale: new THREE.Vector2(1, -1), roughness: 0.62 }),
  buttons: () => new THREE.MeshStandardMaterial({ color: '#b08a45', metalness: 1, roughness: 0.28 }),
};
export function dress(model, renderer) {
  const made = {}, soft = [], eye = []; let face = null; const sharp = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  model.traverse(o => {
    if (!o.isMesh) return;
    const n = o.material.name, m = o.material; o.frustumCulled = false; o.receiveShadow = !/hair|lashes|teeth/.test(n); o.castShadow = !/eyes|lashes/.test(n);
    if (!made[n] && MADE[n]) {
      const maps = {}; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) { maps[k] = m[k]; m[k].anisotropy = sharp; }
      if (n === 'skin' && m.emissiveMap && m.aoMap) { maps.close = m.emissiveMap; maps.fine = m.aoMap; maps.close.anisotropy = maps.fine.anisotropy = sharp; } // the close-up pictures, see avatar/pack.py
      if (m.userData.opening) maps.opening = m.userData.opening; // where the lids are, for a model that says so
      if (m.userData.bounce) maps.bounce = m.userData.bounce; // light that her chest and clothes throw back up under the chin
      made[n] = Object.assign(MADE[n](maps), { name: n });
    }
    if (made[n]) o.material = made[n];
    if (n === 'hair') { combStrands(o.geometry); soft.push(o); }
    if (n === 'eyes') eye.push(o); if (n === 'skin') face = o;
  });
  for (const o of eye) watchLids(o, face);
  // Two more passes over the hair: soft see-through strands, then their depth alone, so that the camera's blur knows they are there.
  for (const o of soft) for (const [name, order, look] of [['hair-edges', 2, { transparent: true, depthWrite: false, alphaTest: 0.02 }], ['hair-depth', 3, { transparent: true, colorWrite: false, alphaTest: 0.45 }]].slice(0, LEVEL.name === 'low' ? 1 : 2)) {
    const s = o.clone(), m = hair(o.material, false); Object.assign(m, { alphaToCoverage: false, name }, look);
    s.material = m; s.castShadow = false; s.renderOrder = order; s.frustumCulled = false; o.parent.add(s); if (s.isSkinnedMesh) s.bind(o.skeleton, o.bindMatrix);
  }
}

// What her jacket, eyes and buttons reflect. Drawn once, and again if a phone has thrown it away in the background.
export function reflect(scene, renderer) {
  const room = new THREE.Scene(), panel = (color, power, w, h, x, y, z) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); room.add(p); };
  room.background = new THREE.Color('#0b0f12');
  panel('#cfe3ea', 7, 1.6, 2.6, -3, 1.6, 3); panel('#9fb8c4', 2.2, 2, 3, 4, 0.8, 2); panel('#ffb070', 9, 1.2, 3, 3.2, 1.5, -3); panel('#ffb070', 5, 1, 3, -3.4, 1.2, -2.6); panel('#54666e', 1.2, 8, 8, 0, 6, 0); panel('#ff2f7a', 5, 0.7, 2.4, 4, 0.6, -1.2); panel('#3f8fa3', 1.6, 6, 2.6, 0, 0.4, -4);
  const gen = new THREE.PMREMGenerator(renderer); scene.environment = gen.fromScene(room, 0.02).texture; scene.environmentIntensity = 0.55; gen.dispose();
}

// Her apartment, lit for her: dim and cool with soft light from one side, and warm light behind her that catches the hair.
export function setTheScene(scene, renderer, first) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; if (LEVEL.every > 1) renderer.shadowMap.autoUpdate = false;
  reflect(scene, renderer);
  scene.background = new THREE.Color('#0a0e11'); scene.fog = new THREE.Fog('#0f1519', 5, 14);

  const spot = (color, power, from, to, angle, shadow, soft = 3.5) => {
    const l = new THREE.SpotLight(color, power, 0, angle, 0.8); l.position.set(...from); l.target.position.set(...to); scene.add(l, l.target);
    if (shadow) { l.castShadow = true; l.shadow.mapSize.setScalar((soft > 3 ? 2048 : 1024) * LEVEL.shadow); l.userData.full = soft > 3 ? 2048 : 1024; l.shadow.bias = -0.0006; l.shadow.normalBias = 0.016; l.shadow.camera.near = 1; l.shadow.camera.far = 8; l.shadow.radius = soft; }
  };
  // The main light is close to eye level and near the front: from high up or far to the side it digs hard shadows under the brow, nose and jaw.
  spot('#f1ece8', 24, [-1.0, 1.95, 3.0], [0, 1.2, 0], 0.5, true); spot('#b9c6cc', 15, [2.0, 1.45, 2.6], [0, 1.2, 0], 0.6);
  spot('#ffbd85', 17, [1.5, 2.3, -2.0], [0, 1.4, 0], 0.55, true, 2); spot('#ffcfa3', 13, [-1.7, 2.1, -1.9], [0, 1.4, 0], 0.55, true, 2);

  buildRoom(scene, renderer, first); neonGlow.value = 0.3; // film.js adds the rest of the glow
}

// Lowers the sharpness a step when the graphics card can't keep up, and raises it again when there is room. Smooth motion matters more than extra pixels.
// Phones redraw the shadows only every few frames, see quality.js.
let slow = 0, quick = 0, wait = 2, cap = 9, count = 0;
export function keepPace(renderer, dt) {
  if (LEVEL.every > 1 && count++ % LEVEL.every === 0) renderer.shadowMap.needsUpdate = true;
  const top = keepPace.fine ?? Math.min(devicePixelRatio, keepPace.max), now = renderer.getPixelRatio(), beat = keepPace.fps ? 1 / keepPace.fps : 0; // a frame-rate limit isn't falling behind
  if (!keepPace.adapt) { cap = 9; if (Math.abs(now - top) > 0.001) renderer.setPixelRatio(top); return; }
  if ((wait -= dt) > 0 || dt <= 0 || dt > (LEVEL.small ? 0.25 : 0.09)) return; // still starting up, or the tab was hidden
  slow = dt > Math.max(LEVEL.slow, beat * 1.35) ? slow + dt : Math.max(0, slow - dt * 2); quick = dt < Math.max(1 / 55, beat * 1.15) ? quick + dt : 0;
  const most = Math.min(top, cap), least = Math.min(LEVEL.least, top);
  if (slow > 1 && now > least) { cap = Math.max(least, now * 0.85); renderer.setPixelRatio(cap); slow = quick = 0; wait = 1; }
  else if (quick > 60 && cap < top) { cap = Math.min(top, cap * 1.1); quick = 0; wait = 1; renderer.setPixelRatio(cap); }
  else if (now > most || (cap > top && now < top)) renderer.setPixelRatio(most);
  else if (slow > 3 && now <= least) { keepPace.ease?.(); slow = 0; wait = 2; } // as soft as it goes and still behind
}
// The sharpest picture allowed, whether to adapt, and a frame-rate limit (0 for none). The settings screen may change them, and sets `fine` to the exact sharpness the user chose.
Object.assign(keepPace, { max: LEVEL.ratio, adapt: true, fps: LEVEL.fps, ease: null, fine: null });
// Changes the size of the shadow pictures while running: 1 is as this device draws them, 0 is none.
export function shadowSize(scene, scale, renderer) {
  scene.traverse(o => {
    if (!o.isLight || !o.userData.full) return;
    o.castShadow = scale > 0; if (!scale) return;
    const n = Math.min(4096, o.userData.full * LEVEL.shadow * scale); if (o.shadow.mapSize.x !== n) { o.shadow.mapSize.set(n, n); o.shadow.map?.dispose(); o.shadow.map = null; }
  });
  if (renderer) renderer.shadowMap.needsUpdate = true;
}
