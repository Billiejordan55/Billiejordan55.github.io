import * as THREE from 'three';

// Light passes a little way into skin, so shadows soften and turn red at their edge instead of going straight to black.
const WRAP = 'void RE_Direct_Physical(';
function skin(m, wrap, pores) {
  const lit = THREE.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;',
    `float rawNL = dot( geometryNormal, directLight.direction ); vec3 wrapBy = vec3( ${wrap} );
     vec3 softNL = saturate( ( rawNL + wrapBy ) / ( ( 1.0 + wrapBy ) * ( 1.0 + wrapBy ) ) );
     vec3 irradiance = dotNL * directLight.color; vec3 skinIrradiance = softNL * directLight.color;`)
    .replace(/reflectedLight\.directDiffuse \+= irradiance \* BRDF_Lambert/g, 'reflectedLight.directDiffuse += skinIrradiance * BRDF_Lambert');
  if (!lit.includes(WRAP) || !lit.includes('skinIrradiance * BRDF_Lambert')) return m; // a different three.js: plain skin still works
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', lit);
    if (!pores) return;
    // Fine pores, and skin that is shinier on the nose, lips and forehead than on the cheeks.
    s.uniforms.poreMap = { value: poreTexture() };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D poreMap;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 pore = texture2D( poreMap, vMapUv * 26.0 ).xyz * 2.0 - 1.0;
        normal = normalize( normal + ( tbn[0] * pore.x + tbn[1] * pore.y ) * 0.16 );`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float redness = saturate( ( diffuseColor.r - diffuseColor.g * 1.45 ) * 3.2 );
        roughnessFactor -= redness * 0.10 + ( texture2D( poreMap, vMapUv * 9.0 ).z - 0.9 ) * 0.5;`);
  };
  return m;
}
let pores;
function poreTexture() {
  if (pores) return pores;
  const n = 256, h = new Float32Array(n * n), at = (x, y) => h[((y + n) % n) * n + (x + n) % n];
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1500; i++) {
    const cx = rnd() * n, cy = rnd() * n, r = 1.6 + rnd() * 2.4, d = 0.4 + rnd() * 0.6;
    for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const X = Math.floor(cx) + x, Y = Math.floor(cy) + y; h[((Y + n) % n) * n + (X + n) % n] -= d * Math.exp(-((X - cx) ** 2 + (Y - cy) ** 2) / (r * r)); }
  }
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * 0.9, (at(x, y - 1) - at(x, y + 1)) * 0.9, 1).normalize();
    px.set([v.x * 127 + 128, v.y * 127 + 128, v.z * 127 + 128, 255], (y * n + x) * 4);
  }
  pores = new THREE.DataTexture(px, n, n); pores.wrapS = pores.wrapT = THREE.RepeatWrapping; pores.magFilter = THREE.LinearFilter; pores.minFilter = THREE.LinearMipmapLinearFilter;
  pores.generateMipmaps = true; pores.anisotropy = 8; pores.needsUpdate = true; return pores;
}

const MADE = {
  skin: o => skin(new THREE.MeshPhysicalMaterial({ ...o, roughness: 0.5, specularIntensity: 0.7, color: '#f3e4dd', normalScale: new THREE.Vector2(0.7, 0.7) }), '0.26, 0.09, 0.05', true),
  hands: o => skin(new THREE.MeshPhysicalMaterial({ ...o, roughness: 0.55, specularIntensity: 0.6, color: '#f3e4dd' }), '0.26, 0.09, 0.05', false),
  eyes: o => new THREE.MeshPhysicalMaterial({ map: o.map, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03, color: '#d9d4d0', envMapIntensity: 1.4 }),
  hair: o => new THREE.MeshPhysicalMaterial({ map: o.map, vertexColors: true, envMapIntensity: 0.6, roughness: 0.5, anisotropy: 0.8, anisotropyRotation: Math.PI / 2, specularIntensity: 0.4, specularColor: new THREE.Color('#ffdcc0'), side: THREE.DoubleSide, alphaTest: 0.8 }),
  lashes: o => new THREE.MeshStandardMaterial({ map: o.map, color: '#0c0807', roughness: 0.9, side: THREE.DoubleSide, transparent: true, depthWrite: false, alphaTest: 0.02 }),
  brocade: o => new THREE.MeshPhysicalMaterial({ ...o, metalness: 1, roughness: 1, sheen: 0.25, sheenRoughness: 0.4, sheenColor: new THREE.Color('#5a3a22'), side: THREE.DoubleSide, envMapIntensity: 1.5 }),
  trousers: o => new THREE.MeshStandardMaterial({ ...o, roughness: 0.62 }),
  buttons: () => new THREE.MeshStandardMaterial({ color: '#b08a45', metalness: 1, roughness: 0.28 }),
};
export function dress(model, renderer) {
  const made = {}, soft = [], sharp = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  model.traverse(o => {
    if (!o.isMesh) return;
    const n = o.material.name, m = o.material; o.frustumCulled = false; o.receiveShadow = !/hair|lashes/.test(n); o.castShadow = !/eyes|lashes/.test(n);
    if (!made[n] && MADE[n]) {
      const maps = {}; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) { maps[k] = m[k]; m[k].anisotropy = sharp; }
      made[n] = Object.assign(MADE[n](maps), { name: n });
    }
    if (made[n]) o.material = made[n];
    if (n === 'hair') soft.push(o);
  });
  // A second, see-through pass gives the hair fine soft edges round the solid strands.
  for (const o of soft) {
    const s = o.clone(), m = o.material.clone(); Object.assign(m, { transparent: true, depthWrite: false, alphaTest: 0.02, name: 'hair-edges' });
    s.material = m; s.castShadow = false; s.renderOrder = 2; s.frustumCulled = false; o.parent.add(s); if (s.isSkinnedMesh) s.bind(o.skeleton, o.bindMatrix);
  }
}

// A dim, cool room with soft light from one side, and warm light behind her that catches the hair.
export function setTheScene(scene, renderer) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const room = new THREE.Scene(), panel = (color, power, w, h, x, y, z) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); room.add(p); };
  room.background = new THREE.Color('#0b0f12');
  panel('#cfe3ea', 7, 1.6, 2.6, -3, 1.6, 3); panel('#9fb8c4', 2.2, 2, 3, 4, 0.8, 2); panel('#ffb070', 9, 1.2, 3, 3.2, 1.5, -3); panel('#ffb070', 5, 1, 3, -3.4, 1.2, -2.6); panel('#54666e', 1.2, 8, 8, 0, 6, 0);
  const gen = new THREE.PMREMGenerator(renderer); scene.environment = gen.fromScene(room, 0.02).texture; scene.environmentIntensity = 0.55; gen.dispose();
  scene.background = new THREE.Color('#10161a'); scene.fog = new THREE.Fog('#141b1f', 5, 12);

  const spot = (color, power, from, to, angle, shadow, soft = 3.5) => {
    const l = new THREE.SpotLight(color, power, 0, angle, 0.8); l.position.set(...from); l.target.position.set(...to); scene.add(l, l.target);
    if (shadow) { l.castShadow = true; l.shadow.mapSize.set(soft > 3 ? 2048 : 1024, soft > 3 ? 2048 : 1024); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.016; l.shadow.camera.near = 1; l.shadow.camera.far = 8; l.shadow.radius = soft; }
  };
  spot('#e6eef0', 27, [-1.7, 2.3, 2.6], [0, 1.2, 0], 0.5, true); spot('#a3bcc6', 8, [2.4, 1.5, 2.4], [0, 1.2, 0], 0.6);
  spot('#ffbd85', 26, [1.5, 2.3, -2.0], [0, 1.4, 0], 0.55, true, 2); spot('#ffcfa3', 16, [-1.7, 2.1, -1.9], [0, 1.4, 0], 0.55, true, 2);

  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#2b373b'; g.fillRect(0, 0, 1024, 512);
  const glow = (x, y, rx, ry, color, a) => { g.save(); g.translate(x, y); g.scale(rx, ry); const f = g.createRadialGradient(0, 0, 0, 0, 0, 1); f.addColorStop(0, color); f.addColorStop(1, 'transparent'); g.globalAlpha = a; g.fillStyle = f; g.fillRect(-1, -1, 2, 2); g.restore(); };
  glow(300, 250, 260, 420, '#a9c0c0', 0.8); glow(790, 230, 200, 420, '#8fa9ad', 0.7); glow(520, 520, 620, 170, '#0a0e10', 0.8); g.filter = 'blur(5px)'; g.fillStyle = '#12191c'; for (const x of [405, 640, 905]) { g.globalAlpha = 0.55; g.fillRect(x, 0, 7, 512); } g.filter = 'none';
  const image = new THREE.CanvasTexture(c); image.colorSpace = THREE.SRGBColorSpace; image.wrapS = THREE.RepeatWrapping; image.repeat.set(3, 1); image.offset.set(0.02, 0);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 7, 96, 1, true), new THREE.MeshBasicMaterial({ map: image, fog: false, side: THREE.BackSide })); wall.position.set(0, 2.9, 0);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(5.6, 64), new THREE.MeshStandardMaterial({ color: '#14181a', roughness: 0.6 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(wall, floor);
}

// Lowers the sharpness a step when the graphics card can't keep up, and raises it again when there is room. Smooth motion matters more than extra pixels.
let slow = 0, quick = 0, wait = 2, cap = 9;
export function keepPace(renderer, dt) {
  if ((wait -= dt) > 0 || dt <= 0 || dt > 0.09) return; // still starting up, or the tab was hidden
  slow = dt > 1 / 45 ? slow + dt : Math.max(0, slow - dt * 2); quick = dt < 1 / 55 ? quick + dt : 0;
  const now = renderer.getPixelRatio(), most = Math.min(devicePixelRatio, 2, cap);
  if (slow > 1 && now > 0.75) { cap = Math.max(0.75, now * 0.85); renderer.setPixelRatio(cap); slow = quick = 0; wait = 1; }
  else if (quick > 60 && cap < 2) { cap = Math.min(2, cap * 1.1); quick = 0; wait = 1; renderer.setPixelRatio(Math.min(devicePixelRatio, cap)); }
  else if (now > most) renderer.setPixelRatio(most);
}
