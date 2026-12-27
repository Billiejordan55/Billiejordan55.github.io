import * as THREE from 'three';
import { SKY, skyDome, skyLight, json, unpack, swap } from './places.js';
import { LEVEL } from './quality.js';
import { loadHorses, Horse } from './horse.js';
import { calm } from './calm.js';
import { ground, bank, wood, deep, onBridge, onJetty, inTavern, noise, SIDE, WATER, ROADS, TREES, BOULDERS, BLOCKS, FLOOR, HITCHED, TAVERN, COTTAGES, GROVE, RUIN, STONES } from './land.js';

// The adventure world: the village of Hollowmere with its tavern, and the woods, hills and water round it. land.js says where everything is, adventure/village.py builds and lights the buildings,
// and the ground, trees, grass and water are made here. The sun stands still: there is no day and night. Horses are in horse.js.
const RAD = Math.PI / 180, SUN = new THREE.Vector3(Math.sin(139 * RAD) * Math.cos(42.9 * RAD), Math.sin(42.9 * RAD), -Math.cos(139 * RAD) * Math.cos(42.9 * RAD)); // where the sun is in sky.webp
const SUNLIGHT = new THREE.Color(1, 0.87, 0.68), SUN_POWER = 5.2, SKY_POWER = 1.5; // keep these in step with village.py, which bakes with them
const HALF = 172, NEAR = 50, REACH = LEVEL.small ? 20 : 30, SMALL = LEVEL.small; // the ground pictures cover ±HALF, the baked light on it ±NEAR, live shadows REACH
const LAYER = { grass: 0, dirt: 1, forest: 2, rock: 3, cobble: 4, stone: 8, bark: 16, meadow: 17, plain: 18, cliff: 19 };
const smooth = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp, v = value => ({ value });
export { FLOOR };

const LAYERS = 20;
// The surfaces come as one sheet, four across and five down, and go to the graphics card as a stack that repeats without seams.
async function stack(url, colour, renderer) {
  const im = new Image(); im.src = url; await im.decode(); const n = im.width / 4, c = document.createElement('canvas'); c.width = n; c.height = n * 5; const x = c.getContext('2d', { willReadFrequently: true }), all = new Uint8Array(n * n * 4 * LAYERS);
  for (let col = 0; col < 4; col++) { x.drawImage(im, -col * n, 0); for (let row = 0; row < 5; row++) all.set(x.getImageData(0, row * n, n, n).data, (row * 4 + col) * n * n * 4); if (col < 3) await new Promise(r => setTimeout(r)); }
  const t = new THREE.DataArrayTexture(all, n, n, LAYERS); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; if (colour) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(SMALL ? 4 : 8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
  t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t; // the copy in memory is not needed once the card has it
}
const picture = async (url, colour) => { const t = await new THREE.TextureLoader().loadAsync(url); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

// ---- maps of the whole land ----
// marks: how much road, cobble and wood there is (red, green, blue), and how open to the sky it is between the trees (alpha). high: how high the ground is.
function survey() {
  const n = SMALL ? 384 : 640, cell = 2 * HALF / n, marks = new Uint8Array(n * n * 4), high = new Uint16Array(n * n), road = new Float32Array(n * n).fill(99), at = i => -HALF + (i + 0.5) * cell, cellOf = x => clamp(Math.floor((x + HALF) / cell), 0, n - 1);
  for (const line of ROADS) for (let s = 0; s < line.length - 1; s++) {
    const [a, b] = line[s], [c, d] = line[s + 1], u = c - a, w = d - b, l = u * u + w * w;
    for (let j = cellOf(Math.min(b, d) - 5); j <= cellOf(Math.max(b, d) + 5); j++) for (let i = cellOf(Math.min(a, c) - 5); i <= cellOf(Math.max(a, c) + 5); i++) { const x = at(i), z = at(j), t = clamp(((x - a) * u + (z - b) * w) / l, 0, 1), far = Math.hypot(x - a - u * t, z - b - w * t), k = j * n + i; if (far < road[k]) road[k] = far; }
  }
  const open = new Float32Array(n * n).fill(1);
  for (const t of TREES) { const r = (t.kind === 'pine' ? 2.6 : 3.8) * t.s, ox = t.x - SUN.x / SUN.y * 3.2 * t.s, oz = t.z - SUN.z / SUN.y * 3.2 * t.s; if (Math.max(Math.abs(ox), Math.abs(oz)) > HALF) continue; for (let j = cellOf(oz - r * 1.4); j <= cellOf(oz + r * 1.4); j++) for (let i = cellOf(ox - r * 1.4); i <= cellOf(ox + r * 1.4); i++) { const d = Math.hypot(at(i) - ox, at(j) - oz) / r; open[j * n + i] *= 1 - 0.82 * (1 - smooth(d, 0.55, 1.3)); } }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = at(i), z = at(j), h = bank(x, z), r = Math.hypot(x, z + 3), wobble = 0.55 * noise(x / 3.1, z / 3.1) + 0.3 * noise(x / 1.1, z / 1.1); high[k] = THREE.DataUtils.toHalfFloat(h);
    let dirt = 1 - smooth(road[k] + wobble, 0.9, 2.1); dirt = Math.max(dirt, (1 - smooth(r + 2.6 * wobble, 8, 15)) * 0.9, 0.9 * (1 - smooth(h - WATER, 0.25, 0.9)) * smooth(h - WATER, -2, 0.1) * (z > 10 ? 1 : 0), 0.7 * (1 - smooth(Math.hypot(x - RUIN.x, z - RUIN.z) + 2 * wobble, 4, 8)), 0.6 * (1 - smooth(Math.hypot(x - GROVE.x, z - GROVE.z) + 3 * wobble, 2, 6)));
    marks[k * 4] = dirt * 255; marks[k * 4 + 1] = 255 * Math.max(1 - smooth(Math.hypot(x - 0.6, (z + 4.5) * 0.8) + 1.6 * wobble, 5.8, 8.4), Math.abs(x - 1) < 2.2 + 0.4 * wobble && z < 0 && z > -13 ? 0.95 : 0); marks[k * 4 + 2] = 255 * wood(x, z); marks[k * 4 + 3] = 255 * open[k];
  }
  // Trodden earth round everything built, and no grass inside it.
  for (const [id, b] of Object.entries(BLOCKS)) if (!/^(tree|rock|water|fence|parapet|bench|sign)/.test(id)) { const m = 0.5; for (let j = cellOf(b[2] - m); j <= cellOf(b[3] + m); j++) for (let i = cellOf(b[0] - m); i <= cellOf(b[1] + m); i++) marks[(j * n + i) * 4] = Math.max(marks[(j * n + i) * 4], 235); }
  for (const [x0, x1, z0, z1] of [[...TAVERN.x, ...TAVERN.z], [14, 24, -15, -8], [-22, -14.5, -14.5, -8.5]]) for (let j = cellOf(z0); j <= cellOf(z1); j++) for (let i = cellOf(x0); i <= cellOf(x1); i++) marks[(j * n + i) * 4] = 255;
  const tex = (data, format, type) => { const t = new THREE.DataTexture(data, n, n, format, type); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  return { marks: tex(marks, THREE.RGBAFormat, THREE.UnsignedByteType), high: tex(high, THREE.RedFormat, THREE.HalfFloatType) };
}

// ---- how things are lit and drawn ----
const LAND = /* glsl */`
  uniform sampler2D markMap, highMap; uniform float time; uniform vec3 player;
  vec2 onMap( vec2 p ) { return p / ${(2 * HALF).toFixed(1)} + 0.5; }
  float hash( vec2 p ) { vec3 q = fract( p.xyx * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
  float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + 1.0 ), f.x ), f.y ); }`;
const HAZE = /* glsl */`{ vec3 way = vWorld - cameraPosition; float gone = length( way ); gl_FragColor.rgb = mix( gl_FragColor.rgb, hazeColour * ( 0.8 + 0.4 * max( dot( way / gone, sunDir ), 0.0 ) ), 1.0 - exp( - pow( gone / 700.0, 1.4 ) ) ); }`;
// Whatever stands between the camera and the one it follows melts into a fine screen of dots, so the camera never has to keep out of anywhere.
const MELT = /* glsl */`
  uniform vec3 subject; uniform float melting, closeness;
  float speck() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ); }
  void melt( vec3 p, float room ) { vec3 w = subject - cameraPosition; float t = dot( p - cameraPosition, w ) / dot( w, w ); if ( t < 0.0 || t > 0.93 ) return; float d = length( p - cameraPosition - w * t ); room *= mix( 1.0, closeness, smoothstep( 0.4, 0.55, t ) ); if ( smoothstep( room, room * 0.8, d ) * melting * smoothstep( 0.93, 0.86, t ) > speck() * 0.98 ) discard; }`;
// Live sunlight is dimmed by the shade that was worked out beforehand, and lamps that follow people leave the scenery alone.
const LIGHTS = swap(swap(THREE.ShaderChunk.lights_fragment_begin, 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunSeen;'), '( NUM_POINT_LIGHTS > 0 )', '( 0 > 1 )');
const lit = f => swap(swap(f, '#include <lights_fragment_begin>', LIGHTS), '#include <opaque_fragment>', `#include <opaque_fragment>\n${HAZE}`);

function groundMaterial(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vUpward;'), '#include <begin_vertex>', '#include <begin_vertex>\nvWorld = position; vUpward = normal;');
    let f = swap(s.fragmentShader, '#include <common>', `#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray surfaces, bumps; uniform sampler2D groundLight, groundSun; uniform vec3 sunDir, hazeColour; varying vec3 vWorld, vUpward; ${LAND}\nfloat sunSeen, rough, around; vec3 groundUp;`);
    f = swap(f, '#include <map_fragment>', `
      vec2 p = vWorld.xz; if ( p.x > -6.98 && p.x < 6.98 && p.y > -21.98 && p.y < -13.02 ) discard;
      vec4 marks = texture2D( markMap, onMap( p ) ); float away = length( vWorld - cameraPosition ), fine = smoothstep( 60.0, 12.0, away ), outside = smoothstep( ${(HALF - 14).toFixed(1)}, ${HALF.toFixed(1)}, max( abs( p.x ), abs( p.y ) ) );
      marks = mix( marks, vec4( 0.0, 0.0, 0.35, 0.8 ), outside ); float big = vn( p * 0.021 + 3.0 ), mid = vn( p * 0.13 ), steep = smoothstep( 0.86, 0.70, normalize( vUpward ).y + 0.10 * ( mid - 0.5 ) );
      vec2 a = p / 2.7, b = mat2( 0.8, 0.6, -0.6, 0.8 ) * p / 9.7;
      vec3 grass = mix( texture( surfaces, vec3( b, ${LAYER.grass}.0 ) ).rgb, texture( surfaces, vec3( a, ${LAYER.grass}.0 ) ).rgb, 0.35 + 0.4 * fine ), meadow = texture( surfaces, vec3( a * 0.8, ${LAYER.meadow}.0 ) ).rgb, dirt = mix( texture( surfaces, vec3( b * 1.7, ${LAYER.dirt}.0 ) ).rgb, texture( surfaces, vec3( a, ${LAYER.dirt}.0 ) ).rgb, 0.6 ), forest = texture( surfaces, vec3( a * 0.9, ${LAYER.forest}.0 ) ).rgb, stones = texture( surfaces, vec3( p / 2.5, ${LAYER.cobble}.0 ) ).rgb, cliff = texture( surfaces, vec3( b * 1.6, ${LAYER.cliff}.0 ) ).rgb;
      grass *= vec3( 0.92, 0.98, 0.72 ); grass = mix( grass, meadow * vec3( 0.88, 0.95, 0.65 ), smoothstep( 0.45, 0.85, mid * 0.5 + big * 0.6 ) * 0.7 ) * ( 0.78 + 0.5 * big );
      float lum = dot( dirt, vec3( 0.4 ) ), wF = smoothstep( 0.25, 0.75, marks.b + 0.5 * ( mid - 0.5 ) ), wD = smoothstep( 0.32, 0.68, marks.r + 0.55 * ( lum - 0.35 ) + 0.18 * ( vn( p * 2.3 ) - 0.5 ) ), wC = smoothstep( 0.40, 0.60, marks.g + 0.5 * ( dot( stones, vec3( 0.33 ) ) - 0.33 ) );
      vec3 col = mix( grass, forest * vec3( 0.9, 0.85, 0.75 ), wF * 0.85 ); col = mix( col, cliff, steep ); col = mix( col, dirt * ( 0.75 + 0.4 * mid ), wD ); col = mix( col, stones * 0.95, wC );
      float wet = smoothstep( ${(WATER + 0.35).toFixed(2)}, ${(WATER + 0.02).toFixed(2)}, vWorld.y ) * step( 10.0, p.y ); col *= 1.0 - 0.5 * wet; diffuseColor.rgb = col;
      vec3 n1 = texture( bumps, vec3( a, wD > 0.5 ? ${LAYER.dirt}.0 : ${LAYER.grass}.0 ) ).rgb, n2 = texture( bumps, vec3( p / 2.5, ${LAYER.cobble}.0 ) ).rgb; vec3 nn = mix( n1, n2, wC ); rough = mix( nn.z, 0.95, 0.5 * ( 1.0 - wC ) ) * ( 1.0 - 0.6 * wet ); vec2 tilt = ( nn.xy - 0.5 ) * mix( 1.1, 1.5, wC ) * fine;
      groundUp = normalize( normalize( vUpward ) + vec3( tilt.x, 0.0, - tilt.y ) );
      float inside = smoothstep( ${NEAR.toFixed(1)}, ${(NEAR - 8).toFixed(1)}, max( abs( p.x ), abs( p.y ) ) ), close = smoothstep( ${REACH.toFixed(1)}, ${(REACH * 0.75).toFixed(1)}, length( p - player.xz ) ); vec2 g = p / ${(2 * NEAR).toFixed(1)} + 0.5; g.y = 1.0 - g.y;
      sunSeen = mix( 1.0, texture2D( groundSun, g ).r, inside ) * mix( marks.a, 1.0, close ); around = inside;`);
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = rough;'); f = swap(f, '#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( groundUp, 0.0 ) ).xyz );');
    f = swap(f, '#include <lights_fragment_maps>', `#include <lights_fragment_maps>\nvec3 baked = texture2D( groundLight, g ).rgb * ${(4 * Math.PI).toFixed(4)}; irradiance = mix( skyFill * ( 0.6 + 0.4 * groundUp.y ), baked, around ) * ( 0.45 + 0.55 * marks.a );`);
    s.fragmentShader = lit(swap(f, 'vec3 groundUp;', 'vec3 groundUp; uniform vec3 skyFill;'));
  };
  return m;
}
function land(u) {
  const lines = [], step = SMALL ? 2 : 1, inner = 170; for (let x = -inner; x <= inner; x += step) lines.push(x); let x = inner, d = step; const outer = []; while (x < 760) { d *= 1.1; x += d; outer.push(x); } const all = [...outer.map(q => -q).reverse(), ...lines, ...outer], n = all.length, p = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), index = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0; for (const z of all) for (const x of all) { p[k++] = x; p[k++] = bank(x, z); p[k++] = z; }
  k = 0; const h = (i, j) => p[(clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)) * 3 + 1], up = new THREE.Vector3();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), c = Math.max(0, j - 1), e = Math.min(n - 1, j + 1); up.set((h(a, j) - h(b, j)) / (all[b] - all[a]), 1, (h(i, c) - h(i, e)) / (all[e] - all[c])).normalize().toArray(nor, k); k += 3; }
  k = 0; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; index[k++] = a; index[k++] = b; index[k++] = a + 1; index[k++] = a + 1; index[k++] = b; index[k++] = b + 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(index, 1)); const m = new THREE.Mesh(g, groundMaterial(u)); m.receiveShadow = true; m.name = 'land'; m.frustumCulled = false; return m;
}

// ---- the buildings ----
function village(u, d) {
  const g = unpack({ ...d, uv: d.light, surface: null }), bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), q = new Uint16Array(bytes(d.tile).buffer), t = new Float32Array(q.length); for (let i = 0; i < q.length; i++) t[i] = d.tileLo[i % 2] + q[i] / 65535 * d.tileSize[i % 2]; g.setAttribute('tile', new THREE.BufferAttribute(t, 2));
  const sp = bytes(d.surface), four = new Uint8Array(sp.length * 2); for (let i = 0; i < sp.length / 2; i++) { four[i * 4] = sp[i * 2]; four[i * 4 + 1] = sp[i * 2 + 1]; } g.setAttribute('kind', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(four, 4), 2, 0, false)); g.setAttribute('tint', new THREE.BufferAttribute(bytes(d.tint), 4, true));
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nattribute vec2 tile, kind; attribute vec4 tint; varying vec2 vTile, vBaked; varying vec3 vTint, vWorld, vFace; flat varying vec2 vKind;'), '#include <begin_vertex>', '#include <begin_vertex>\nvTile = tile; vKind = kind; vTint = tint.rgb * 1.7; vWorld = position; vBaked = uv; vFace = normal;');
    let f = swap(s.fragmentShader, '#include <common>', `#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray surfaces, bumps; uniform sampler2D villageLight, villageSun; uniform vec3 sunDir, hazeColour; uniform vec4 open; uniform float roofOpen, time; varying vec2 vTile, vBaked; varying vec3 vTint, vWorld, vFace; flat varying vec2 vKind; ${MELT}\nuniform vec3 skyFill; float sunSeen, rough, bare; vec3 facing;`);
    f = swap(f, '#include <map_fragment>', `
      float part = vKind.y, gone_ = part < 0.5 ? 0.0 : part < 1.5 ? roofOpen : part < 2.5 ? open.x : part < 3.5 ? open.y : part < 4.5 ? open.z : open.w; if ( gone_ > 0.001 && gone_ > speck() * 0.99 ) discard; melt( vWorld, 0.62 );
      float layer = min( vKind.x, ${LAYER.plain}.0 + ( vKind.x > 18.5 && vKind.x < 19.5 ? 1.0 : 0.0 ) ); vec3 paint = layer > 17.5 && layer < 18.5 ? vec3( 1.0 ) : texture( surfaces, vec3( vTile.x, - vTile.y, layer ) ).rgb, bump = texture( bumps, vec3( vTile.x, - vTile.y, layer ) ).rgb;
      if ( layer > 5.5 && layer < 6.5 ) paint = paint * 1.9 + vec3( 0.03, 0.02, 0.012 ); diffuseColor.rgb = min( paint * vTint + vec3( 0.02, 0.015, 0.01 ), vec3( 0.92 ) ); rough = layer > 17.5 && layer < 18.5 ? 0.55 : bump.z; bool glass = vKind.x > 20.5; if ( glass ) rough = 0.08;
      vec3 up = normalize( vFace ) * ( gl_FrontFacing ? 1.0 : -1.0 ); vec3 dx = dFdx( vWorld ), dy = dFdy( vWorld ); vec2 tx = dFdx( vTile ), ty = dFdy( vTile ); vec3 ax = cross( dy, up ), ay = cross( up, dx ), T = ax * tx.x + ay * ty.x, B = ax * tx.y + ay * ty.y; float size = max( dot( T, T ), dot( B, B ) ); vec2 tilt = ( bump.xy - 0.5 ) * 2.0 * ( layer > 17.5 && layer < 18.5 ? 0.0 : 1.15 );
      facing = size > 0.0 ? normalize( up + ( T * tilt.x + B * tilt.y ) * inversesqrt( size ) ) : up; sunSeen = texture2D( villageSun, vBaked ).r; sunSeen = smoothstep( 0.02, 0.9, sunSeen );
      // The thin timbers on the outside got next to no baked light, so they take the sky's and the sun's directly. Those inside the tavern keep theirs.
      bare = ( layer > 5.5 && layer < 6.5 || layer > 15.5 && layer < 16.5 ) && ! ( vWorld.x > -6.95 && vWorld.x < 6.95 && vWorld.z > -21.95 && vWorld.z < -13.05 ) ? 1.0 : 0.0; sunSeen = max( sunSeen, 0.8 * bare );`);
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = rough;'); f = swap(f, '#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( facing, 0.0 ) ).xyz );');
    f = swap(f, '#include <lights_fragment_maps>', `#include <lights_fragment_maps>\nvec3 baked = texture2D( villageLight, vBaked ).rgb; irradiance = baked * ${(4 * Math.PI).toFixed(4)} * ( 0.72 + 0.28 * dot( facing, normalize( vFace + vec3( 0.0, 0.7, 0.0 ) ) ) ); irradiance = max( irradiance, skyFill * bare * ( 0.4 + 0.2 * facing.y ) ); radiance *= min( 1.0, dot( baked, vec3( 1.2 ) ) );`);
    f = swap(f, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif ( vKind.x > 19.5 && vKind.x < 20.5 ) totalEmissiveRadiance += vTint * vTint * ( 3.2 + 0.5 * sin( time * 9.0 + vWorld.x * 3.0 ) + 0.4 * sin( time * 13.7 + vWorld.z * 5.0 ) );');
    s.fragmentShader = lit(f);
  };
  const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'village'; mesh.frustumCulled = false; return mesh;
}

// ---- trees ----
const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;
function growTree(kind, seed) { // trunk and branches as tubes, foliage as cards that each carry a painted twig. leafy: 0 bark, 1 leaves
  const r = random(seed), p = [], n = [], uv = [], leafy = [], index = [], V = (x, y, z) => new THREE.Vector3(x, y, z), X = V(), Y = V();
  const limb = (pts, r0, r1, sides) => { const base = p.length / 3; pts.forEach((q, i) => { const d = (pts[i + 1] ?? q).clone().sub(pts[i - 1] ?? q).normalize(); X.set(1, 0, 0.3).cross(d).normalize(); Y.crossVectors(d, X); const t = i / (pts.length - 1), w = (r0 + (r1 - r0) * t) * (i === 0 && r0 > 0.15 ? 1.5 : 1); for (let k = 0; k <= sides; k++) { const a = k / sides * 6.2832, o = X.clone().multiplyScalar(Math.cos(a)).addScaledVector(Y, Math.sin(a)); p.push(q.x + o.x * w, q.y + o.y * w, q.z + o.z * w); n.push(o.x, o.y, o.z); uv.push(k / sides * (r0 > 0.15 ? 2 : 1), q.y * 0.55); leafy.push(0); } }); for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sides; k++) { const a = base + i * (sides + 1) + k, b = a + sides + 1; index.push(a, a + 1, b, a + 1, b + 1, b); } };
  const card = (at, along, across, w, h, mid, shade) => { const b = p.length / 3, face = V().crossVectors(across, along).normalize(); for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { const q = at.clone().addScaledVector(across, s * w / 2).addScaledVector(along, t * h); p.push(q.x, q.y, q.z); const o = q.clone().sub(mid).normalize().addScaledVector(face, 0.15).normalize(); n.push(o.x, o.y, o.z); uv.push((kind === 'oak' ? 0 : 0.5) + (s + 1) / 4 * 0.98 + 0.005, t * 0.98 + 0.01); leafy.push(shade); } index.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  if (kind === 'oak') {
    const tall = 3.1 + 0.8 * r(), lean = V((r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7), trunk = [0, 0.35, 0.7, 1].map(t => V(lean.x * t * t + (r() - 0.5) * 0.12, tall * t - 0.25, lean.z * t * t + (r() - 0.5) * 0.12)); limb(trunk, 0.27, 0.19, 9); const top = trunk[3], mid = V(top.x, tall + 1.9, top.z), blobs = [];
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.2832 * 2.4 + r(), out = i === 6 ? 0.3 : 1.5 + 0.9 * r(), up = i === 6 ? 3.3 : 0.9 + 2.0 * r(), from = i % 2 ? trunk[2].clone().lerp(top, 0.6) : top, to = V(from.x + Math.cos(a) * out, from.y + up, from.z + Math.sin(a) * out), bend = from.clone().lerp(to, 0.5).add(V(0, -0.15 - 0.2 * r(), 0)); limb([from, bend, to], 0.12, 0.035, 6); blobs.push([to, 1.15 + 0.45 * r()]); }
    blobs.push([mid.clone(), 1.6]);
    for (const [c, size] of blobs) { const many = Math.round(17 * size); for (let i = 0; i < many; i++) { const y = 1 - 2 * (i + 0.5) / many, a = i * 2.39996 + r(), ring = Math.sqrt(1 - y * y), d = V(ring * Math.cos(a), y * 0.8, ring * Math.sin(a)), at = c.clone().addScaledVector(d, size * (0.35 + 0.35 * r())), along = d.clone().add(V((r() - 0.5) * 1.3, 0.25 + (r() - 0.5) * 1.1, (r() - 0.5) * 1.3)).normalize(), across = V(r() - 0.5, r() - 0.5, r() - 0.5).cross(along).normalize(), s = 1.05 + 0.45 * r(); card(at, along, across, s, s, mid, 0.72 + 0.28 * clamp(at.distanceTo(mid) / 2.6 + (at.y - mid.y) * 0.12, 0, 1)); } }
  } else {
    const tall = 9.5 + 1.5 * r(), top = V((r() - 0.5) * 0.3, tall, (r() - 0.5) * 0.3); limb([V(0, -0.25, 0), top.clone().multiplyScalar(0.5), top], 0.2, 0.02, 8); const mid = V(0, tall * 0.35, 0), rows = 15;
    for (let j = 0; j < rows; j++) { const t = j / (rows - 1), y = 1.3 + (tall - 1.7) * t, long = 2.6 * (1 - t) ** 0.85 + 0.42, many = Math.round(9 - 4 * t); for (let i = 0; i < many; i++) { const a = (i + r() * 0.5) / many * 6.2832 + j * 1.7, d = V(Math.cos(a), -0.30 + 0.5 * t + (r() - 0.5) * 0.16, Math.sin(a)).normalize(), side = V(-Math.sin(a), 0, Math.cos(a)), at = V(top.x * y / tall, y, top.z * y / tall); card(at, d, side.clone().add(V(0, (r() - 0.5) * 0.5, 0)).normalize(), long * 0.78, long, mid, 0.62 + 0.38 * r()); if (i % 2) card(at.clone().add(V(0, 0.1, 0)), d.clone().add(V(0, 0.18, 0)).normalize(), side.clone().multiplyScalar(0.55).add(V(0, 0.8, 0)).normalize(), long * 0.6, long * 0.9, mid, 0.62 + 0.3 * r()); } }
    card(V(top.x, tall - 0.9, top.z), V(0, 1, 0), V(1, 0, 0), 0.6, 1.3, mid, 1); card(V(top.x, tall - 0.9, top.z), V(0, 1, 0), V(0, 0, 1), 0.6, 1.3, mid, 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('leafy', new THREE.Float32BufferAttribute(leafy, 1)); g.setIndex(index); g.userData.tall = kind === 'oak' ? 8.6 : 11.4; return g;
}
const TREE_PAINT = `float shade_ = vLeafy; if ( vLeafy > 0.3 ) { vec4 l = texture2D( leafMap, vUv_ ); if ( l.a < cut_ ) discard; diffuseColor.rgb = l.rgb * vLeafy * vTone; } else diffuseColor.rgb = texture( surfaces, vec3( vUv_, ${LAYER.bark}.0 ) ).rgb * 0.7;`;
function treeMaterial(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  const sway = 'float a = time * 1.1 + instanceMatrix[ 3 ].x * 0.7 + instanceMatrix[ 3 ].z; float loose = step( 0.3, leafy ); transformed += vec3( sin( a ), 0.0, cos( a * 0.8 ) ) * 0.0035 * position.y * position.y * 0.35 + loose * 0.035 * vec3( sin( time * 2.3 + position.x * 3.0 + position.y * 5.0 ), sin( time * 2.9 + position.z * 4.0 ), cos( time * 2.1 + position.y * 4.0 ) );';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(swap(swap(s.vertexShader, '#include <common>', `#include <common>\nattribute float leafy; varying float vLeafy; varying vec2 vUv_; varying vec3 vWorld, vTone; ${LAND}`), '#include <begin_vertex>', `#include <begin_vertex>\nvLeafy = leafy; vUv_ = uv; ${sway} vTone = mix( vec3( 0.95, 0.92, 0.8 ), vec3( 1.25, 1.12, 0.85 ), hash( instanceMatrix[ 3 ].xz ) );`), '#include <project_vertex>', '#include <project_vertex>\nvWorld = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;');
    let f = swap(s.fragmentShader, '#include <common>', `#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray surfaces; uniform sampler2D leafMap; uniform vec3 sunDir, sunLight, hazeColour, skyFill; varying float vLeafy; varying vec2 vUv_; varying vec3 vWorld, vTone; ${MELT}\nfloat sunSeen = 1.0;`);
    f = swap(f, '#include <map_fragment>', `melt( vWorld, 0.9 ); float cut_ = 0.42; ${TREE_PAINT}`); f = swap(f, '#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ), nonPerturbedNormal = normal;');
    f = swap(f, '#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance = skyFill * ( 0.62 + 0.38 * dot( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz, normal ) ) * mix( 0.8, 1.0, vLeafy );');
    f = swap(f, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif ( vLeafy > 0.3 ) { vec3 sunView = ( viewMatrix * vec4( sunDir, 0.0 ) ).xyz; totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.2, 1.25, 0.5 ) * sunLight * ( 0.035 + 0.13 * pow( max( dot( normalize( - vViewPosition ), sunView ), 0.0 ), 3.0 ) ); }');
    s.fragmentShader = lit(f);
  };
  // The same cut-out leaves and sway for the shadow.
  const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  shadow.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = swap(swap(s.vertexShader, '#include <common>', `#include <common>\nattribute float leafy; varying float vLeafy; varying vec2 vUv_; ${LAND}`), '#include <begin_vertex>', `#include <begin_vertex>\nvLeafy = leafy; vUv_ = uv; ${sway}`); s.fragmentShader = swap(swap(s.fragmentShader, '#include <common>', '#include <common>\nuniform sampler2D leafMap; varying float vLeafy; varying vec2 vUv_;'), '#include <map_fragment>', 'if ( vLeafy > 0.3 && texture2D( leafMap, vUv_ ).a < 0.4 ) discard;'); };
  return { m, shadow };
}
// A picture of each tree from the side, taken once, stands in for it far away.
function portrait(renderer, g, u) {
  const size = SMALL ? 256 : 512, wide = g.userData.tall, t = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 }), s = new THREE.Scene(), c = new THREE.OrthographicCamera(-wide / 2, wide / 2, wide - 0.2, -0.2, 0.1, 60); c.position.set(0, 0, 30);
  const m = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: 'attribute float leafy; varying float vLeafy; varying vec2 vUv_; varying vec3 vN; void main() { vLeafy = leafy; vUv_ = uv; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray surfaces; uniform sampler2D leafMap; varying float vLeafy; varying vec2 vUv_; varying vec3 vN; void main() { vec4 diffuseColor = vec4( 1.0 ); vec3 vTone = vec3( 1.0 ); float cut_ = 0.4; ${TREE_PAINT} gl_FragColor = vec4( sqrt( diffuseColor.rgb * ( 0.72 + 0.28 * vN.y ) ), 1.0 ); }` });
  s.add(new THREE.Mesh(g, m)); const was = renderer.getRenderTarget(), old = renderer.getClearColor(new THREE.Color()).clone(), a = renderer.getClearAlpha(); renderer.setRenderTarget(t); renderer.setClearColor(new THREE.Color(0.35, 0.42, 0.2), 0); renderer.clear(); renderer.render(s, c); renderer.setRenderTarget(was); renderer.setClearColor(old, a); m.dispose(); return t;
}
function woods(u, renderer) {
  const kinds = [['oak', 11], ['oak', 29], ['pine', 5], ['pine', 17]], group = new THREE.Group(), { m, shadow } = treeMaterial(u), most = SMALL ? 14 : 60, near = SMALL ? 26 : 46, o = new THREE.Object3D(); group.name = 'woods';
  const sets = kinds.map(([kind, seed], k) => { const g = growTree(kind, seed), list = TREES.filter((t, i) => t.kind === kind && i % 2 === k % 2), close = new THREE.InstancedMesh(g, m, most), t = portrait(renderer, g, u); close.customDepthMaterial = shadow; close.castShadow = close.receiveShadow = true; close.frustumCulled = false; close.count = 0;
    const card = new THREE.InstancedBufferGeometry(); card.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); card.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); card.setIndex([0, 1, 2, 0, 2, 3]); card.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(t => [t.x, bank(t.x, t.z), t.z, t.s])), 4)); card.instanceCount = list.length;
    const mat = new THREE.ShaderMaterial({ uniforms: { ...u, tree: v(t.texture), wide: v(g.userData.tall), near: v(near) }, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: `attribute vec4 at; uniform float wide, near; varying vec2 vUv_; varying vec3 vWorld, vTone, vSide; varying float vOpen; ${LAND} void main() { vUv_ = uv; vec3 to = cameraPosition - at.xyz; to.y = 0.0; to = normalize( to ); vec3 side = vec3( to.z, 0.0, - to.x ); vSide = side; vec3 p = at.xyz + side * position.x * wide * at.w * ( hash( at.xz + 2.0 ) > 0.5 ? 1.0 : -1.0 ) + vec3( 0.0, position.y * wide * at.w - 0.2 * at.w, 0.0 );
        if ( length( at.xz - player.xz ) < near ) p.y = -900.0; vWorld = p; vTone = mix( vec3( 0.95, 0.92, 0.8 ), vec3( 1.25, 1.12, 0.85 ), hash( at.xz ) ); vOpen = hash( at.xz + 5.0 ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: `uniform sampler2D tree; uniform vec3 sunDir, sunLight, skyFill, hazeColour; varying vec2 vUv_; varying vec3 vWorld, vTone, vSide; varying float vOpen; ${MELT} void main() { vec4 c = texture2D( tree, vUv_ ); if ( c.a < 0.38 ) discard; melt( vWorld, 1.2 ); vec3 face = cross( vSide, vec3( 0.0, 1.0, 0.0 ) ); face = face * sign( dot( face, cameraPosition - vWorld ) ); vec3 n = normalize( vSide * ( vUv_.x - 0.5 ) * 1.7 + vec3( 0.0, ( vUv_.y - 0.45 ) * 1.4, 0.0 ) + face * 0.75 ); vec3 col = c.rgb / max( c.a, 0.3 ); col *= col * vTone;
        gl_FragColor = vec4( col * ( sunLight * 0.3183 * ( max( dot( n, sunDir ), 0.0 ) * 0.85 + 0.06 ) + skyFill * 0.3183 * ( 0.6 + 0.4 * n.y ) ), 1.0 ); ${HAZE}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    mat.userData.maps = [t.texture]; const far = new THREE.Mesh(card, mat); far.frustumCulled = false; group.add(close, far); return { list, close }; });
  let last = null;
  const refresh = at => { if (last && Math.hypot(at.x - last.x, at.z - last.z) < 2.5) return; last = { x: at.x, z: at.z }; u.player.value.set(at.x, 0, at.z); // which trees stand near enough to be drawn whole
    for (const { list, close } of sets) { let n = 0; for (const t of list) { const d = Math.hypot(t.x - at.x, t.z - at.z); if (d >= near || n >= most) continue; o.position.set(t.x, bank(t.x, t.z), t.z); o.rotation.y = t.turn; o.scale.setScalar(t.s); o.updateMatrix(); close.setMatrixAt(n++, o.matrix); } close.count = n; close.instanceMatrix.needsUpdate = true; } };
  return { group, refresh };
}
function boulders(u) {
  const g = new THREE.IcosahedronGeometry(1, SMALL ? 2 : 3), p = g.attributes.position, q = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); const k = 0.82 + 0.22 * noise(q.x * 1.6 + 5, q.y * 1.6 + q.z * 1.3) + 0.1 * noise(q.x * 4 + q.y, q.z * 4); q.multiplyScalar(k); q.y *= 0.68; p.setXYZ(i, q.x, q.y, q.z); } g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 }); m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vWorld, vUpward;'), '#include <project_vertex>', '#include <project_vertex>\nvWorld = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz; vUpward = mat3( instanceMatrix ) * objectNormal;');
    let f = swap(s.fragmentShader, '#include <common>', `#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray surfaces; uniform vec3 sunDir, hazeColour, skyFill; varying vec3 vWorld, vUpward; ${LAND}\nfloat sunSeen;`); f = swap(f, '#include <map_fragment>', `vec3 w = pow( abs( normalize( vUpward ) ), vec3( 4.0 ) ); w /= w.x + w.y + w.z; diffuseColor.rgb = texture( surfaces, vec3( vWorld.zy / 1.6, ${LAYER.rock}.0 ) ).rgb * w.x + texture( surfaces, vec3( vWorld.xz / 1.6, ${LAYER.rock}.0 ) ).rgb * w.y + texture( surfaces, vec3( vWorld.xy / 1.6, ${LAYER.rock}.0 ) ).rgb * w.z; sunSeen = texture2D( markMap, onMap( vWorld.xz ) ).a;`);
    f = swap(f, '#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance = skyFill * ( 0.55 + 0.45 * normalize( vUpward ).y );'); s.fragmentShader = lit(f); };
  const mesh = new THREE.InstancedMesh(g, m, BOULDERS.length), o = new THREE.Object3D(); BOULDERS.forEach((t, i) => { o.position.set(t.x, bank(t.x, t.z) + t.s * 0.12, t.z); o.rotation.set(0, t.turn, 0.15); o.scale.set(t.s, t.s * (0.8 + 0.3 * Math.sin(t.turn * 5)), t.s * 0.85); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); }); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'boulders'; return mesh;
}

// ---- grass ----
// A square of tufts that always lies round the player: each tuft that falls behind comes back in front. Wild flowers stand among them.
function grass(u) {
  const many = SMALL ? 7000 : 30000, span = SMALL ? 26 : 44, blades = SMALL ? 5 : 6, p = [], t = [], index = [], r = random(5);
  for (let b = 0; b < blades; b++) { const a = r() * 6.28, lean = 0.10 + 0.32 * r(), tall = 0.5 + 0.5 * r(), x0 = (r() - 0.5) * 0.20, z0 = (r() - 0.5) * 0.20, w = SMALL ? 0.017 : 0.0115, n = p.length / 3; for (let k = 0; k <= 2; k++) { const y = k / 2, out = lean * y * y; for (const s of k === 2 ? [0] : [-1, 1]) { p.push(x0 + Math.cos(a) * out - Math.sin(a) * w * s * (1 - 0.35 * y), tall * y, z0 + Math.sin(a) * out + Math.cos(a) * w * s * (1 - 0.35 * y)); t.push(y, r(), 0); } } index.push(n, n + 1, n + 3, n, n + 3, n + 2, n + 2, n + 3, n + 4); }
  // The last part of each tuft is a flower, which only some of them show.
  const n = p.length / 3; for (let k = 0; k < 5; k++) { const a = k / 5 * 6.2832; p.push(Math.cos(a) * 0.028, 0.86 + 0.01 * (k % 2), Math.sin(a) * 0.028); t.push(1, 0, 1); } index.push(n, n + 2, n + 1, n, n + 3, n + 2, n, n + 4, n + 3);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('blade', new THREE.Float32BufferAttribute(t, 3)); g.setIndex(index); g.setAttribute('spot', new THREE.InstancedBufferAttribute(Float32Array.from({ length: many * 4 }, () => r()), 4)); g.instanceCount = many;
  const m = new THREE.ShaderMaterial({ uniforms: { ...u, ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights) }, lights: true, side: THREE.DoubleSide, toneMapped: false,
    vertexShader: `attribute vec3 blade; attribute vec4 spot; varying vec3 vCol, vWorld; varying float vShade; uniform sampler2D groundSun; uniform vec3 sunDir, sunLight, skyFill; uniform vec3 lawn; uniform vec4 feet[ 6 ]; ${LAND}\n#include <common>\n#include <shadowmap_pars_vertex>
      void main() {
        vec2 q = spot.xy * ${span.toFixed(1)}; q += ${span.toFixed(1)} * floor( ( lawn.xz - q ) / ${span.toFixed(1)} + 0.5 ); vec4 marks = texture2D( markMap, onMap( q ) ); float high = texture2D( highMap, onMap( q ) ).r, patchy = vn( q * 0.35 ), big = vn( q * 0.021 + 3.0 );
        float tall = ( 1.0 - smoothstep( 0.28, 0.5, marks.r ) ) * ( 1.0 - smoothstep( 0.2, 0.5, marks.g ) ) * ( 1.0 - 0.75 * smoothstep( 0.3, 0.8, marks.b ) ) * smoothstep( ${(WATER + 0.5).toFixed(2)}, ${(WATER + 0.9).toFixed(2)}, high ) * smoothstep( ${(span * 0.5).toFixed(1)}, ${(span * 0.36).toFixed(1)}, length( q - lawn.xz ) );
        float home = smoothstep( 40.0, 28.0, length( q + vec2( 0.0, 2.0 ) ) ); tall *= mix( 0.20, 0.42, patchy * patchy ) * ( 0.7 + 0.6 * spot.z ) * mix( 1.0, 0.55, home ); float a = spot.w * 6.2832; vec3 p = position; p.xz = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) ) * p.xz; p.xz *= 0.75 + tall;
        float flower = step( 0.93 - 0.05 * smoothstep( 0.55, 0.8, vn( q * 0.11 + 7.0 ) ), spot.z ) * step( 0.12, tall ); if ( blade.z > 0.5 ) p *= flower * vec3( 1.25, 1.0, 1.25 );
        vec3 at = vec3( q.x + p.x, high + p.y * tall - 0.02, q.y + p.z ); if ( tall < 0.02 ) at.y = -900.0; float gust = sin( time * 1.5 + q.x * 0.35 + q.y * 0.22 ) + 0.5 * sin( time * 3.7 + q.x * 1.3 + spot.w * 9.0 ); at.xz += blade.x * blade.x * tall * vec2( 0.16, 0.10 ) * ( gust + 0.6 );
        for ( int i = 0; i < 6; i ++ ) { vec2 d = at.xz - feet[ i ].xy; float l = length( d ), k = blade.x * smoothstep( feet[ i ].w, feet[ i ].w * 0.3, l ); at.xz += d / max( l, 0.01 ) * k * 0.14; at.y -= k * tall * 0.7; }
        vec3 green = mix( vec3( 0.075, 0.125, 0.018 ), vec3( 0.15, 0.17, 0.035 ), smoothstep( 0.3, 0.8, big * 0.6 + vn( q * 0.13 ) * 0.5 ) ) * ( 0.75 + 0.5 * spot.z ); green = mix( green, vec3( 0.24, 0.20, 0.07 ), 0.3 * step( 0.8, blade.y ) ); vCol = green * mix( 0.45, 1.35, blade.x );
        if ( blade.z > 0.5 ) vCol = spot.w < 0.35 ? vec3( 0.80, 0.78, 0.70 ) : spot.w < 0.65 ? vec3( 0.75, 0.50, 0.04 ) : spot.w < 0.85 ? vec3( 0.32, 0.20, 0.62 ) : vec3( 0.62, 0.06, 0.05 );
        vec2 gs = q / ${(2 * NEAR).toFixed(1)} + 0.5; gs.y = 1.0 - gs.y; vShade = mix( 1.0, texture2D( groundSun, gs ).r, smoothstep( ${NEAR.toFixed(1)}, ${(NEAR - 8).toFixed(1)}, max( abs( q.x ), abs( q.y ) ) ) ); vWorld = at; vec3 to = normalize( at - cameraPosition );
        vec4 worldPosition = vec4( at, 1.0 ); vec3 transformedNormal = vec3( 0.0, 1.0, 0.0 ); vec4 mvPosition = viewMatrix * worldPosition; gl_Position = projectionMatrix * mvPosition; transformedNormal = ( viewMatrix * vec4( transformedNormal, 0.0 ) ).xyz;
        #include <shadowmap_vertex>
      }`,
    fragmentShader: `#include <common>\n#include <packing>\n#include <lights_pars_begin>\n#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\nvarying vec3 vCol, vWorld; varying float vShade; uniform vec3 sunDir, sunLight, skyFill, hazeColour;
      void main() { float s = getShadowMask() * vShade; vec3 to = normalize( vWorld - cameraPosition ); float through = pow( max( dot( to, sunDir ), 0.0 ), 3.0 ); gl_FragColor = vec4( vCol * ( sunLight * s * 0.3183 * ( 0.72 + 1.1 * through ) + skyFill * 0.3183 * 0.85 ), 1.0 ); ${HAZE}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'grass'; for (const k in u) m.uniforms[k] = u[k]; return mesh;
}

// ---- water, fire and smoke ----
function water(u) {
  const p = [], index = [], step = 4, id = new Map(), at = (x, z) => { const k = `${x},${z}`; if (!id.has(k)) { id.set(k, p.length / 3); p.push(x, WATER, z); } return id.get(k); };
  for (let z = 12; z < 100; z += step) for (let x = -124; x < 420; x += step) { let low = 9; for (const a of [0, 0.5, 1]) for (const b of [0, 0.5, 1]) low = Math.min(low, bank(x + a * step, z + b * step)); if (low < WATER + 0.25) { const a = at(x, z), b = at(x + step, z), c = at(x + step, z + step), d = at(x, z + step); index.push(a, d, b, b, d, c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, toneMapped: false, vertexShader: 'varying vec3 vWorld; void main() { vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `varying vec3 vWorld; uniform vec3 sunLight, skyFill, hazeColour; ${SKY}${LAND}
      vec2 ripple( vec2 p, float e ) { float h = vn( p ), x = vn( p + vec2( e, 0.0 ) ), y = vn( p + vec2( 0.0, e ) ); return vec2( x - h, y - h ) / e; }
      void main() {
        vec2 p = vWorld.xz; vec3 V = cameraPosition - vWorld; float away = length( V ); V /= away; float flow = smoothstep( -62.0, -50.0, p.x ), depth = ${WATER.toFixed(2)} - texture2D( highMap, onMap( p ) ).r; depth = mix( depth, 1.4, smoothstep( ${(HALF - 4).toFixed(1)}, ${HALF.toFixed(1)}, abs( p.x ) ) );
        vec2 run = vec2( time * 0.55 * flow, 0.0 ); vec2 s = ( ripple( p * 2.1 - run * 2.0 + vec2( 0.3, 0.5 ) * time, 0.35 ) * 0.10 + ripple( p * 5.3 - run * 4.5 - vec2( 0.4, 0.2 ) * time, 0.35 ) * 0.06 * smoothstep( 40.0, 8.0, away ) + ripple( p * 0.45 + time * 0.1, 0.4 ) * 0.05 ) * smoothstep( 160.0, 30.0, away );
        vec3 N = normalize( vec3( - s.x, 1.0, - s.y ) ), R = reflect( - V, N ); R.y = abs( R.y ) + 0.02; float fres = 0.02 + 0.98 * pow( 1.0 - max( dot( N, V ), 0.0 ), 5.0 ); vec3 H = normalize( V + sunDir ); float glint = pow( max( dot( N, H ), 0.0 ), 420.0 );
        // The far bank stands dark in the water near the horizon.
        vec3 sky = mix( vec3( 0.05, 0.085, 0.03 ) * skyFill, skyOnly( normalize( R ), 2.0 ), smoothstep( 0.03, 0.22, R.y + 0.06 * ( vn( p * 0.3 ) - 0.5 ) ) );
        vec3 deepc = mix( vec3( 0.10, 0.105, 0.05 ), vec3( 0.018, 0.045, 0.040 ), smoothstep( 0.1, 1.3, depth ) ) * ( skyFill * 0.45 + sunLight * 0.12 ); float edge = smoothstep( 0.12, 0.0, depth + 0.05 * sin( time * 1.3 + p.x * 2.0 ) ) * smoothstep( 0.35, 0.7, vn( p * 3.0 - run * 3.0 ) );
        vec3 c = mix( deepc, sky, fres ) + sunLight * glint * 0.9; c = mix( c, skyFill * 0.5, edge * 0.5 ); gl_FragColor = vec4( c, clamp( 1.0 - exp( - max( depth, 0.0 ) * 3.6 ) + fres * step( 0.0, depth ) + edge * 0.4, 0.0, 1.0 ) * smoothstep( -0.03, 0.02, depth ) ); ${HAZE}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
  mesh.renderOrder = 1; mesh.name = 'water'; mesh.frustumCulled = false; return mesh;
}
function flames(u, list) { // [x, y, z, how tall]. The big ones are three sheets that lean together, the candles one
  const at = list.flatMap(([x, y, z, h], i) => h > 0.2 ? [[-0.22, 0.85], [0.18, 0.8], [0, 1]].map(([o, k], j) => [x + (j - 1) * 0.03, y, z + o * h, h * k, i + j * 0.31]) : [[x, y, z, h, i]]), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at.flatMap(a => a.slice(0, 4))), 4)); g.setAttribute('which', new THREE.InstancedBufferAttribute(new Float32Array(at.map(a => a[4])), 1)); g.instanceCount = at.length;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    vertexShader: `attribute vec4 at; attribute float which; varying vec2 q; varying float n, big; void main() { n = which; q = position.xy; big = step( 0.2, at.w ); vec3 side = normalize( vec3( viewMatrix[ 0 ][ 0 ], 0.0, viewMatrix[ 2 ][ 0 ] ) ); vec3 p = at.xyz + side * position.x * at.w * mix( 0.24, 0.5, big ) + vec3( 0.0, position.y * at.w * mix( 1.2, 1.0, big ), 0.0 ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
    fragmentShader: `varying vec2 q; varying float n, big; ${LAND} float tongues( vec2 p ) { return vn( p ) * 0.55 + vn( p * 2.1 + 5.0 ) * 0.3 + vn( p * 4.3 + 9.0 ) * 0.15; }
      void main() { float t = time * mix( 0.9, 1.9, big ) + n * 17.0; vec2 p = q; p.x += ( tongues( vec2( q.x * 1.6 + n * 9.0, q.y * 2.2 - t ) ) - 0.5 ) * mix( 0.35, 0.95, big ) * q.y; float body = 1.0 - abs( p.x ) / ( 0.62 * pow( 1.0 - q.y, 0.75 ) * smoothstep( -0.10, 0.16, q.y ) + 1e-3 ), f = body * 0.95 + ( tongues( vec2( p.x * 2.6 + n * 4.0, q.y * 2.6 - t * 1.25 ) ) - 0.62 ) * ( 0.9 + 1.6 * q.y ) * mix( 0.3, 1.0, big ), a = smoothstep( 0.0, 0.55, f ); if ( a < 0.004 ) discard;
        vec3 c = mix( vec3( 1.0, 0.13, 0.01 ), vec3( 1.0, 0.44, 0.08 ), smoothstep( 0.05, 0.6, f ) ); c = mix( c, vec3( 1.0, 0.70, 0.30 ), smoothstep( 0.5, 1.0, f ) ); gl_FragColor = vec4( c * a * 2.6 * smoothstep( 0.0, 0.10, q.y + 0.02 ), 1.0 );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.name = 'flames'; return mesh;
}
function smoke(u) {
  const from = [[-6.3, 10.6, -17.6], [-20.5, 5.9, -13.7], ...COTTAGES.slice(0, 5).filter((_, i) => i % 2 === 0).map(c => { const turned = /x/.test(c.face), w = turned ? c.d : c.w, d = turned ? c.w : c.d, s = c.face === 'x' ? [-0.2, -w / 2 * 0.62] : c.face === '-x' ? [0.2, w / 2 * 0.62] : [w / 2 * 0.62, -0.2]; return [c.x + s[0], 2.55 + d / 2 + 1.6, c.z + s[1]]; })], each = 9, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(from.flatMap(f => Array.from({ length: each }, (_, i) => [...f, i / each]).flat())), 4)); g.instanceCount = from.length * each;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, toneMapped: false, vertexShader: `attribute vec4 at; varying vec2 q; varying float life; ${LAND} void main() { q = position.xy; life = fract( time * 0.055 + at.w ); float k = 0.18 + life * 1.0; vec3 c = at.xyz + vec3( life * life * 2.6 + 0.2 * sin( life * 9.0 + at.x ), life * 4.2, life * 1.1 ); vec3 r = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] ), t = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] ); gl_Position = projectionMatrix * viewMatrix * vec4( c + ( r * q.x + t * q.y ) * k, 1.0 ); }`,
    fragmentShader: `varying vec2 q; varying float life; uniform vec3 skyFill; ${LAND} void main() { float a = smoothstep( 1.0, 0.1, length( q ) ) * ( 0.5 + vn( q * 2.0 + life * 5.0 ) ) * 0.20 * smoothstep( 0.0, 0.08, life ) * ( 1.0 - life ); gl_FragColor = vec4( skyFill * 0.42, a );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); m.frustumCulled = false; m.renderOrder = 4; m.name = 'smoke'; return m;
}

export async function build({ renderer, base, scene, camera }) {
  const end = SMALL ? '-phone' : '', [kit, run, data, surfaces, bumps, sky, leaves, villageLight, villageSun, groundLight, groundSun] = await Promise.all([loadHorses(base), json(`${base}run.json`), json(`${base}village.json`), stack(`${base}surfaces${end}.webp`, true, renderer), stack(`${base}surfaces-bumps${end}.webp`, false, renderer), picture(`${base}sky.webp`, true), picture(`${base}leaves.webp`, true), picture(`${base}village-light.webp`, true), picture(`${base}village-sun.webp`), picture(`${base}ground-light.webp`, true), picture(`${base}ground-sun.webp`)]);
  sky.wrapS = THREE.RepeatWrapping; for (const t of [villageLight, villageSun]) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } for (const t of [groundLight, groundSun]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const { marks, high } = survey(), u = { time: v(40), markMap: v(marks), highMap: v(high), surfaces: v(surfaces), bumps: v(bumps), leafMap: v(leaves), villageLight: v(villageLight), villageSun: v(villageSun), groundLight: v(groundLight), groundSun: v(groundSun), player: v(new THREE.Vector3()), lawn: v(new THREE.Vector3()), subject: v(new THREE.Vector3(0, 1.1, 0)), closeness: v(1), melting: v(1), open: v(new THREE.Vector4()), roofOpen: v(0),
    skyMap: v(sky), skyFit: v(new THREE.Vector2(0.54, SKY_POWER)), sunDir: v(SUN), sunGlow: v(new THREE.Vector3(1.5, 1.3, 1)), sunLight: v(new THREE.Vector3(SUNLIGHT.r, SUNLIGHT.g, SUNLIGHT.b).multiplyScalar(SUN_POWER)), skyFill: v(new THREE.Vector3(1.05, 1.28, 1.5)), hazeColour: v(new THREE.Vector3(0.52, 0.71, 0.92)), feet: v(Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0.3))) };
  const group = new THREE.Group(); group.name = 'adventure'; const trees = woods(u, renderer), dome = skyDome(u, 'uniform vec3 hazeColour;', 'mix( skyAt( d, 0.0 ), hazeColour, 0.75 * smoothstep( 0.13, -0.01, d.y ) )');
  const sun = new THREE.DirectionalLight(SUNLIGHT, SUN_POWER), size = SMALL ? 1024 : 2048; sun.castShadow = true; sun.shadow.mapSize.setScalar(size); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2; Object.assign(sun.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 1, far: 130 });
  // Lamps for people inside the tavern. The rooms themselves have their lamplight baked in.
  const fire = new THREE.PointLight('#ff8f45', 0, 9, 1.4), wheel = new THREE.PointLight('#ffb879', 0, 9, 1.3), bar = new THREE.PointLight('#ffb27a', 0, 8, 1.3); fire.position.set(-5.2, 1.0, -17.6); wheel.position.set(1, 2.5, -15.4); bar.position.set(-1.2, 2.5, -19.2);
  group.add(land(u), village(u, data), trees.group, boulders(u), grass(u), water(u), flames(u, data.flames), smoke(u), dome, sun, sun.target, fire, wheel, bar);
  const below = new THREE.Mesh(new THREE.CircleGeometry(40, 32).rotateX(-Math.PI / 2).translate(0, -1.4, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.24, 0.11) })), environment = skyLight(renderer, dome, [below]);
  for (const name of ['land', 'village']) { const m = group.getObjectByName(name).material; m.envMap = environment; m.envMapIntensity = 1; }
  const texel = 2 * REACH / size, side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN).normalize(), up = new THREE.Vector3().crossVectors(SUN, side), middle = new THREE.Vector3(), at = new THREE.Vector3(); let indoors = 0;
  // Two of them saddled and waiting at the rail. On a computer two more graze in the paddock.
  const horse = (spot, name, coat, ridden, seed) => { const h = new Horse(kit, { name, coat, ridden, ground, seed }); h.place(spot.x, spot.z, spot.turn * Math.PI / 180); h.update(0.001); group.add(h.root); return h; };
  const horses = [horse(HITCHED[0], 'Bramble', 'bay', true, 1), horse(HITCHED[1], 'Ash', 'grey', true, 2)], loose = SMALL ? [] : [horse({ x: 33, z: -21, turn: 60 }, 'Juniper', 'chestnut', false, 3), horse({ x: 40, z: -25, turn: 200 }, 'Soot', 'black', false, 4)]; for (const h of loose) h.grazing = 1;
  // Textures only the shaders know of, listed so that leaving throws them away.
  group.getObjectByName('land').material.userData.maps = [marks, high, surfaces, bumps, sky, leaves, villageLight, villageSun, groundLight, groundSun, kit.coat, kit.bumps, kit.strands, ...(trees.maps ?? [])];
  const made = { group, environment, light: 1, exposure: 1, background: null, floor: FLOOR, uniforms: u, indoors: 0, horses, loose, run,
    // Whether the part of the tavern at p has melted away for a camera at c. The same rule as below.
    gone(p, c) { if (!inTavern(p.x, p.z, 0.6) || !this.indoors) return false; const T = TAVERN, o = u.open.value, i = 0.5; return p.y > 2.9 && u.roofOpen.value > 0.5 || p.z > T.z[1] - i && o.x > 0.5 || p.z < T.z[0] + i && o.y > 0.5 || p.x < T.x[0] + i && o.z > 0.5 || p.x > T.x[1] - i && o.w > 0.5; },
    // subject: { x, y, z } of the one the camera follows, whom nothing may hide. feet: up to six [x, z, reach] that press the grass down.
    // seated: by the fire, what is near them stays whole, such as the table and its candle.
    watch(subject, feet = [], seated = false) { this.subject = subject; u.closeness.value = seated ? 0.25 : 1; feet.forEach((f, i) => { if (i < 6) u.feet.value[i].set(f[0], f[1], 0, f[2]); }); for (let i = feet.length; i < 6; i++) u.feet.value[i].w = 0.001; },
    update(dt, hips) {
      const s = this.subject ?? { x: hips.x, y: ground(hips.x, hips.z), z: hips.z }, ease = k => 1 - Math.exp(-dt * k); u.time.value = (u.time.value + dt * (calm.matches ? 0.3 : 1)) % 3600; const t = u.time.value;
      u.subject.value.set(s.x, s.y + 1.1, s.z); trees.refresh(s); u.lawn.value.set(s.x, 0, s.z); u.player.value.set(s.x, 0, s.z);
      // Shadows follow the player in whole steps, so their edges don't shimmer.
      middle.set(s.x, s.y, s.z); const a = Math.round(middle.dot(side) / texel) * texel - middle.dot(side), b = Math.round(middle.dot(up) / texel) * texel - middle.dot(up); middle.addScaledVector(side, a).addScaledVector(up, b); sun.target.position.copy(middle); sun.position.copy(middle).addScaledVector(SUN, 60);
      const inside = inTavern(s.x, s.z), c = at.setFromMatrixPosition(camera.matrixWorld), k = ease(9), o = u.open.value, want = (on, was) => was + ((on ? 1 : 0) - was) * k; indoors += ((inside ? 1 : 0) - indoors) * ease(4); this.indoors = indoors;
      const T = TAVERN, high = inside && c.y > 2.75; u.roofOpen.value = want(high, u.roofOpen.value); o.x = want(inside && c.z > T.z[1] - 0.45, o.x); o.y = want(inside && c.z < T.z[0] + 0.45, o.y); o.z = want(inside && c.x < T.x[0] + 0.45, o.z); o.w = want(inside && c.x > T.x[1] - 0.45, o.w);
      const f = 1 + 0.10 * Math.sin(t * 11) + 0.08 * Math.sin(t * 17.3 + 1) + 0.07 * Math.sin(t * 5.1); fire.intensity = 9 * indoors * f; wheel.intensity = bar.intensity = 7 * indoors;
      scene.environmentIntensity = 1 - 0.78 * indoors; renderer.toneMappingExposure = this.exposure * (1 + 0.32 * indoors);
    } };
  return made;
}
