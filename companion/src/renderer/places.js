import * as THREE from 'three';
import { setFloor } from './floor.js';
import { LEVEL, shrink } from './quality.js';

// Where the two of them are. Home is the apartment. The others are fetched when someone goes there and thrown away when they leave, because phones close pages that use too much memory.
// `about` and `card` (a picture, 1200 x 1500, from the page's folder) are for the screen where people choose where to start.
// place.id is 'home', 'beach', 'cafe' or 'adventure', and place.now is what the place's own file built. onPlace(fn) is told once a new place is showing.
export const PLACES = {
  home: { name: 'Apartment', about: 'Her place, high above a rainy neon city. The sofa, the kitchen, the games room and Ruby are all here.', card: 'select/home.webp' },
  beach: { name: 'Beach', about: 'A quiet beach a few minutes before sunset, with a small fire going.', card: 'select/beach.webp', load: () => import('./beach.js') },
  cafe: { name: 'Rooftop café', about: 'Coffee under strings of lights, while the city’s windows come on.', card: 'select/cafe.webp', load: () => import('./cafe.js') },
  adventure: { name: 'Hollowmere', about: 'A village, a tavern and open country to ride through.', card: 'select/adventure.webp', load: () => import('./adventure.js') },
};
export const place = { id: 'home', name: PLACES.home.name };
const told = new Set(); export const onPlace = f => { told.add(f); return () => told.delete(f); };

export class Places {
  // cover(true) hides the view while the scenery changes behind it, and cover(false) shows it again. Both may take a moment.
  constructor({ scene, renderer, camera, body, base = '', cover = async () => {}, atHome = [] }) {
    Object.assign(this, { scene, renderer, camera, body, base, cover, atHome }); this.going = null; this.wanted = 'home'; this.home = null; this.now = null; this.at = new THREE.Vector3();
  }
  // Resolves to whether they arrived. Asking for somewhere else on the way changes where they end up.
  async goTo(id) {
    if (!PLACES[id]) return false; this.wanted = id;
    this.going ??= (async () => {
      try { while (this.wanted !== place.id) if (!await this.move(this.wanted)) return; } finally { this.going = null; }
    })();
    await this.going; return place.id === id;
  }
  async move(id) {
    let next = null;
    try { if (id !== 'home') next = await this.build(id); }
    catch (e) { console.error(`${PLACES[id].name} could not be loaded.`, e); this.wanted = place.id; return false; }
    if (this.wanted !== id) { if (next) this.clear(next); return true; } // they changed their mind while it was loading
    await this.cover(true); this.leaveHome(id !== 'home');
    const was = this.now; this.now = place.now = next; const { scene, camera, renderer } = this;
    if (next) { next.group.visible = true; scene.environment = next.environment; scene.environmentIntensity = next.light; scene.background = next.background; scene.fog = null; camera.far = 1500; renderer.toneMappingExposure = next.exposure ?? 1; }
    camera.updateProjectionMatrix(); setFloor(next?.floor);
    Object.assign(place, { id, name: PLACES[id].name }); this.arrive(); for (const f of told) f(place);
    // The graphics card prepares her for the new light while the view is still covered.
    try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn('compile', e); }
    if (was) this.clear(was); await this.cover(false); return true;
  }
  async build(id) { const { build } = await PLACES[id].load(), made = await build({ ...this, base: `${this.base}${id}/` }); made.group.visible = false; this.scene.add(made.group); return made; }
  clear({ group, environment }) {
    this.scene.remove(group); const done = new Set([environment]);
    group.traverse(o => { o.geometry?.dispose(); o.shadow?.dispose?.(); if (o.isInstancedMesh) o.dispose(); if (!o.material) return; const m = o.material; for (const v of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map(u => u?.value), ...(m.userData.maps ?? [])]) if (v?.isTexture) done.add(v); m.dispose(); });
    for (const t of done) t.dispose();
  }
  // Puts away what belongs to the apartment, light included, or brings it all back.
  leaveHome(out) {
    const { scene, camera, renderer } = this; if (out === !!this.home) return;
    if (!out) { for (const o of this.home.hidden) o.visible = true; const { environment, environmentIntensity, background, fog, far, exposure } = this.home; Object.assign(scene, { environment, environmentIntensity, background, fog }); camera.far = far; renderer.toneMappingExposure = exposure; this.home = null; for (const f of this.atHome) f(true); return; }
    const { environment, environmentIntensity, background, fog } = scene;
    this.home = { environment, environmentIntensity, background, fog, far: camera.far, exposure: renderer.toneMappingExposure, hidden: scene.children.filter(o => o.visible && (o.isSpotLight || o.name === 'apartment' || o.userData.home === true)) };
    for (const o of this.home.hidden) o.visible = false; for (const f of this.atHome) f(false);
  }
  // She arrives on her feet, in the middle, facing the way she does at home.
  arrive() { const b = this.body; if (!b) return; b.relax(); for (let i = 0; i < 240; i++) b.update(1 / 30); } // eight seconds pass while the view is covered
  update(dt) { if (!this.now) return; const hips = this.body?.bones.Hips; if (hips) this.at.setFromMatrixPosition(hips.matrixWorld); this.now.update?.(dt, this.at, this.body); }
}

// ---- shared by the places ----
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
export const swap = (s, from, to) => { if (!s.includes(from)) throw new Error(`three.js changed: ${from}`); return s.replace(from, to); };
export async function json(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); }
export function pictures(base, renderer) {
  const loader = new THREE.TextureLoader(), sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return async (name, { colour = false, tile = false, lod = true, big = false } = {}) => { const t = await loader.loadAsync(base + name); if (LEVEL.small) shrink(t, big ? 2048 : 1024); if (colour) t.colorSpace = THREE.SRGBColorSpace; if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = sharp; if (!lod) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } return t; };
}
// Unpacks a mesh saved by places/kit.py.
export function unpack(d) {
  const g = new THREE.BufferGeometry(), q = new Uint16Array(bytes(d.position)), p = new Float32Array(q.length); for (let i = 0; i < q.length; i++) p[i] = d.lo[i % 3] + q[i] / 65535 * d.size[i % 3];
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(d.index)), 1));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(bytes(d.normal)), 4), 3, 0, true));
  if (d.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(d.uv)), 2, true));
  if (d.surface) { const s = new Uint8Array(bytes(d.surface)), four = new Uint8Array(s.length * 2); for (let i = 0; i < s.length / 2; i++) { four[i * 4] = s[i * 2]; four[i * 4 + 1] = s[i * 2 + 1]; } g.setAttribute('surface', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(four, 4), 2, 0, true)); }
  if (d.colour) g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(bytes(d.colour)), 4, true));
  return g;
}
export const shorts = s => new Uint16Array(bytes(s));

// A painted panorama, stored from straight up down to `low` (0.5 is the horizon), with its brightest value at `top`.
export const SKY = /* glsl */`
  uniform sampler2D skyMap; uniform vec2 skyFit; uniform vec3 sunDir, sunGlow;
  vec3 skyOnly( vec3 d, float soft ) { float v = 0.5 - asin( clamp( d.y, -1.0, 1.0 ) ) * 0.3183099; return textureLod( skyMap, vec2( atan( d.x, -d.z ) * 0.1591549 + 0.5, 1.0 - min( v / skyFit.x, 0.9995 ) ), soft ).rgb * skyFit.y; }
  vec3 skyAt( vec3 d, float soft ) { float c = dot( d, sunDir ); return skyOnly( d, soft ) + sunGlow * ( smoothstep( 0.99994, 0.99998, c ) * 9.0 + 0.35 * exp( ( c - 1.0 ) * 900.0 ) ); }`;
export function skyDome(uniforms, more = '', paint = 'skyAt( d, 0.0 )') {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), new THREE.ShaderMaterial({ uniforms, side: THREE.BackSide, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = ( projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ) ).xyww; }',
    fragmentShader: `varying vec3 vAt; ${SKY} ${more} void main() { vec3 d = normalize( vAt ); gl_FragColor = vec4( ${paint}, 1.0 );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
  m.frustumCulled = false; m.renderOrder = -1; m.name = 'sky'; return m;
}
// Turns the panorama into the light that falls on her from every side. `extra` adds things that glow nearby.
export function skyLight(renderer, dome, extra = []) {
  const s = new THREE.Scene(), gen = new THREE.PMREMGenerator(renderer); s.add(dome.clone(), ...extra); const t = gen.fromScene(s, 0.01, 0.1, 50).texture; gen.dispose(); return t;
}
// Things whose colour, bumps and received light were baked by kit.py. Live lights add to the baked light.
// What stands past z = `aside` melts away while the camera is out there looking back in, as the walls do at home, so nothing blocks the view and the camera stays free.
function melt(s, aside, at) {
  s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vStands;'), '#include <project_vertex>', `#include <project_vertex>\nvStands = ${at};`);
  s.fragmentShader = swap(swap(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vStands;'), '#include <map_fragment>', `
    { float back = smoothstep( ${(aside - 0.6).toFixed(2)}, ${aside.toFixed(2)}, cameraPosition.z ) * smoothstep( 0.0, 0.35, viewMatrix[ 2 ][ 2 ] ) * step( ${aside.toFixed(2)}, vStands.z ); if ( back > 0.0 && back > fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ) * 0.98 ) discard; }
    #include <map_fragment>`);
}
export function bakedThings(geometry, { map, light, normal, top, strength = 1, shine = 0.6, aside = null }) {
  const m = new THREE.MeshStandardMaterial({ map, lightMap: light, lightMapIntensity: top * strength * Math.PI, envMapIntensity: shine, roughness: 1, metalness: 1 });
  if (normal) { m.normalMap = normal; m.normalMapType = THREE.ObjectSpaceNormalMap; }
  m.onBeforeCompile = s => {
    if (aside !== null) melt(s, aside, 'position');
    s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nattribute vec2 surface; varying vec2 vSurface;'), '#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
    let f = swap(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec2 vSurface;'); f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;'); f = swap(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;');
    // The baked light already holds the sky's, so from the panorama only the reflections are kept.
    s.fragmentShader = swap(f, '#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('irradiance += getIBLIrradiance( geometryNormal );', ''));
  };
  const mesh = new THREE.Mesh(geometry, m); mesh.castShadow = mesh.receiveShadow = true; return mesh;
}
// Leaves and grass move with the wind, and glow when the sun is behind them.
export function leafy(u, more, sway, aside = null) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); if (aside !== null) melt(s, aside, '( instanceMatrix * vec4( position, 1.0 ) ).xyz');
    s.vertexShader = swap(swap(swap(s.vertexShader, '#include <common>', `#include <common>\nuniform float time; varying vec3 vTint; ${more}`), '#include <beginnormal_vertex>', '#include <beginnormal_vertex>'), '#include <begin_vertex>', `#include <begin_vertex>\n${sway}`);
    let f = swap(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vTint; uniform vec3 sunDir, sunLight;'); f = swap(f, '#include <map_fragment>', 'diffuseColor.rgb = vTint;');
    s.fragmentShader = swap(f, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nvec3 sunView = ( viewMatrix * vec4( sunDir, 0.0 ) ).xyz; totalEmissiveRadiance += vTint * vec3( 1.25, 1.3, 0.5 ) * sunLight * 0.05 * ( 0.35 + pow( max( dot( normalize( - vViewPosition ), sunView ), 0.0 ), 3.0 ) ) * ( 0.3 + abs( dot( normal, sunView ) ) );`);
  };
  return m;
}
