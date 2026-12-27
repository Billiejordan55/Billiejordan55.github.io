import * as THREE from 'three';
import { SKY, skyDome, skyLight, bakedThings, leafy, pictures, json, unpack, swap } from './places.js';
import { LEVEL } from './quality.js';
import { calm } from './calm.js';

// A rooftop café at dusk. The terrace, its light and the city come from places/cafe.py; the glass, the glowing bulbs, the candles and the leaves are drawn here.
// Her bench stands where the sofa stands at home, so sitting down works the same way.
const EDGE = [-5.2, 5.2, -4.1, 5.4], CITY = [26, -20.73]; // the terrace, and the painted band of city in degrees above and below the horizon
const ASIDE = 3.4; // the bar and the front trees stand past this
export const FLOOR = {
  bounds: [-5.1, 5.1, -4.0, 4.25],
  blocks: { bench: [-1.2, 1.2, -4.1, -1.9], sideTable: [1.2, 1.9, -2.42, -1.84], planters: [-5.2, 5.2, -4.1, -3.55], leftPlanter: [-5.2, -4.65, -2.9, -1.1], rightPlanter: [4.65, 5.2, 0.1, 1.9], wicker: [2.36, 3.1, -1.1, -0.34],
    table1: [-3.95, -2.75, -1.85, -0.35], table2: [2.95, 4.15, 0.45, 1.95], table3: [-4.05, -2.55, 1.7, 2.9], tree1: [-4.75, -4.15, -3.45, -2.85], tree2: [4.15, 4.75, -3.4, -2.8], tree3: [-4.8, -4.2, 3.6, 4.2], tree4: [4.25, 4.85, 2.7, 3.3], bar: [-3.1, 1.1, 4.1, 5.4] },
  seats: [{ id: 'bench-left', x: 0.64, z: -1.75, turn: 0, high: 0.44, by: 'beside you on the bench' }, { id: 'bench-right', x: -0.64, z: -1.75, turn: 0, high: 0.44, by: 'beside you on the bench' }, { id: 'wicker', x: 2.32, z: -0.51, turn: -62, high: 0.43, by: 'in the wicker chair facing you' }],
};

// The city band is far sharper than the whole sky, so it is laid over it.
const TOWN = /* glsl */`
  uniform sampler2D cityMap; uniform vec2 cityFit;
  vec3 town( vec3 d, float soft ) { float e = asin( clamp( d.y, -1.0, 1.0 ) ), v = ( e - cityFit.y ) / ( cityFit.x - cityFit.y ); vec3 c = skyOnly( d, max( soft - 1.5, 0.0 ) ); float k = smoothstep( 0.0, 0.03, v ) * smoothstep( 1.0, 0.95, v ); if ( k <= 0.0 ) return c;
    return mix( c, textureLod( cityMap, vec2( atan( d.x, -d.z ) * 0.1591549 + 0.5, clamp( v, 0.001, 0.999 ) ), soft ).rgb * skyFit.y, k ); }`;

function deckMaterial(u, map, light) {
  const m = new THREE.MeshStandardMaterial({ map, lightMap: light, lightMapIntensity: 4 * Math.PI, roughness: 0.62, metalness: 0, envMapIntensity: 0.5 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vAt;'), '#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    let f = swap(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vAt; uniform vec4 feet[ 4 ];');
    f = swap(f, '#include <map_fragment>', `#include <map_fragment>
      float open = 1.0; for ( int i = 0; i < 4; i ++ ) { vec3 d = feet[ i ].xyz - vAt; float l2 = dot( d, d ), r = feet[ i ].w; open *= 1.0 - clamp( ( 0.4 + 0.6 * max( d.y / sqrt( l2 ), 0.0 ) ) * r * r / ( l2 + r * r * 0.3 ), 0.0, 0.8 ); } diffuseColor.rgb *= open;`);
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( 0.80 - diffuseColor.g * 1.5, 0.42, 0.8 );');
    s.fragmentShader = swap(f, '#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('irradiance += getIBLIrradiance( geometryNormal );', ''));
  };
  return m;
}
// Clear panes between the posts, seen only by what they mirror.
function panes(u) {
  const parts = [], [x0, x1, z0] = EDGE, wall = (w, x, z, turn) => { const m = new THREE.PlaneGeometry(w, 0.94).rotateY(turn).translate(x, 0.57, z); parts.push(m); };
  wall(x1 - x0, 0, z0, 0); wall(3.4 - z0, x0, (3.4 + z0) / 2, Math.PI / 2); wall(3.4 - z0, x1, (3.4 + z0) / 2, -Math.PI / 2);
  const material = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: 'varying vec3 vAt, vOut; void main() { vAt = position; vOut = normal; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `varying vec3 vAt, vOut; ${SKY}${TOWN} void main() { vec3 d = normalize( vAt - cameraPosition ), n = normalize( vOut ); if ( dot( n, d ) > 0.0 ) n = - n; float f = 0.05 + 0.95 * pow( 1.0 - abs( dot( n, d ) ), 5.0 ); gl_FragColor = vec4( town( reflect( d, n ), 3.0 ) * f * 0.8, 1.0 );\n#include <colorspace_fragment>\n}` });
  return parts.map(g => { const m = new THREE.Mesh(g, material); m.renderOrder = 1; return m; });
}
// A soft round glow that always faces the camera. size and colour are per light; `flicker` makes them breathe.
function glows(u, spots, size, colour, flicker) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = spots.length; g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(spots.flat()), 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `attribute vec3 at; uniform float time; varying vec2 q; varying float k; void main() { q = position.xy; float n = at.x * 7.0 + at.z * 3.0; k = 1.0 - ${flicker.toFixed(2)} * ( 0.5 + 0.3 * sin( time * 9.0 + n ) + 0.2 * sin( time * 23.0 + n * 2.0 ) ); vec4 p = viewMatrix * vec4( at, 1.0 ); p.xy += position.xy * ${size.toFixed(3)}; p.z += 0.05; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec2 q; varying float k; void main() { float g = max( 0.0, 1.0 - length( q ) ); gl_FragColor = vec4( vec3( ${colour.join(', ')} ) * k * ( g * g * 0.22 + pow( g, 8.0 ) * 0.9 ), 1.0 );\n#include <colorspace_fragment>\n}` }));
  m.frustumCulled = false; m.renderOrder = 3; return m;
}
function flames(u, spots) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = spots.length; g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(spots.flat()), 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: 'attribute vec3 at; uniform float time; varying vec2 q; void main() { q = position.xy; float n = at.x * 7.0 + at.z * 3.0; vec4 p = viewMatrix * vec4( at, 1.0 ); vec3 up = mat3( viewMatrix ) * vec3( 0.0, 1.0, 0.0 ); p.xyz += vec3( position.x * 0.010, 0.0, 0.0 ) + up * position.y * 0.036 * ( 1.0 + 0.12 * sin( time * 8.0 + n ) ); p.x += position.y * position.y * 0.004 * sin( time * 5.0 + n ); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec2 q; void main() { float w = 0.75 * sqrt( max( q.y, 0.0 ) ) * ( 1.0 - q.y ) * 2.4, a = smoothstep( 1.0, 0.35, abs( q.x ) / max( w, 1e-3 ) ); vec3 c = mix( vec3( 1.0, 0.36, 0.06 ), vec3( 1.0, 0.72, 0.34 ), smoothstep( 0.9, 0.2, q.y ) ); gl_FragColor = vec4( c * a * 3.0 * smoothstep( 0.0, 0.25, q.y ), 1.0 );\n#include <colorspace_fragment>\n}' }));
  m.frustumCulled = false; m.renderOrder = 3; return m;
}
// Tufts of leaves, one shape placed many times. Kinds: 0 clipped green, 1 lavender, 2 olive.
function plants(u, list) {
  let seed = 5; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, group = new THREE.Group(), material = leafy(u, 'attribute vec4 tint; attribute float tone;', `vTint = tint.rgb * tone; float a = time * 1.3 + instanceMatrix[ 3 ].x * 1.7 + position.x * 9.0; transformed += vec3( sin( a ), 0.4 * sin( a * 1.7 ), cos( a * 0.8 ) ) * 0.007 * tint.a;`, ASIDE);
  const KIND = [{ n: 110, long: 0.055, wide: 0.021, r: 0.15, c: [0.085, 0.135, 0.045] }, { n: 90, long: 0.22, wide: 0.004, r: 0.10, c: [0.13, 0.17, 0.10], spike: true }, { n: 95, long: 0.062, wide: 0.0085, r: 0.21, c: [0.165, 0.185, 0.115] }];
  KIND.forEach((k, id) => {
    const p = [], n = [], tint = [], index = [], v = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), quad = (c, along, long, wide, colour, sway) => {
      side.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(along).normalize(); up.crossVectors(along, side); if (up.y < 0) up.negate(); up.addScaledVector(d, 0.8).normalize(); const i = p.length / 3;
      for (const [s, t] of [[-0.25, 0], [0.25, 0], [1, 0.45], [-1, 0.45], [0.12, 1], [-0.12, 1]]) { p.push(c.x + along.x * long * t + side.x * wide * s, c.y + along.y * long * t + side.y * wide * s, c.z + along.z * long * t + side.z * wide * s); n.push(up.x, up.y, up.z); tint.push(...colour, sway); }
      index.push(i, i + 1, i + 2, i, i + 2, i + 3, i + 3, i + 2, i + 4, i + 3, i + 4, i + 5); };
    for (let i = 0; i < k.n * (LEVEL.small ? 0.6 : 1); i++) {
      if (k.spike) { const a = r() * 6.28, o = r() * k.r; v.set(Math.cos(a) * o, -0.10, Math.sin(a) * o); d.set(Math.cos(a) * 0.35 * r(), 1, Math.sin(a) * 0.35 * r()).normalize(); const l = k.long * (0.7 + 0.6 * r()), shade = 0.6 + 0.6 * r(); quad(v, d.clone(), l, k.wide, k.c.map(c => c * shade), 0.6); if (i % 2) { v.addScaledVector(d, l); for (let q = 0; q < 2; q++) quad(v, d.clone(), 0.06, 0.008, [0.17 * shade, 0.095 * shade, 0.29 * shade], 1.2); } continue; }
      d.set(r() - 0.5, r() - 0.42, r() - 0.5).normalize(); const o = k.r * (0.35 + 0.65 * Math.sqrt(r())), shade = (0.35 + 0.75 * o / k.r) * (0.75 + 0.5 * r()); v.copy(d).multiplyScalar(o); quad(v, d.clone().add(side.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.6)).normalize(), k.long * (0.7 + 0.6 * r()) * (LEVEL.small ? 1.25 : 1), k.wide * (LEVEL.small ? 1.25 : 1), k.c.map(c => c * shade), 1);
    }
    const g = new THREE.BufferGeometry(), here = list.filter(l => l[6] === id); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 4)); g.setIndex(index); if (!here.length) return;
    g.setAttribute('tone', new THREE.InstancedBufferAttribute(new Float32Array(here.map(l => l[5])), 1)); const m = new THREE.InstancedMesh(g, material, here.length), o = new THREE.Object3D(); here.forEach((l, i) => { o.position.set(l[0], l[1], l[2]); o.rotation.y = l[4]; o.scale.setScalar(l[3]); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; group.add(m);
  });
  return group;
}

export async function build({ renderer, base }) {
  const get = pictures(base, renderer), [data, sky, city, map, normal, light, deck, deckLight] = await Promise.all([json(`${base}cafe.json`), get('sky.webp', { colour: true }), get('city.webp', { colour: true, big: true }), get('things.webp', { colour: true, big: true }), get('things-normal.webp'), get('things-light.webp', { colour: true, lod: false }), get('deck.webp', { colour: true }), get('deck-light.webp', { colour: true, lod: false })]);
  sky.wrapS = city.wrapS = THREE.RepeatWrapping;
  const u = { time: { value: 20 }, skyMap: { value: sky }, skyFit: { value: new THREE.Vector2(1, 4) }, cityMap: { value: city }, cityFit: { value: new THREE.Vector2(...CITY.map(v => v * Math.PI / 180)) }, sunDir: { value: new THREE.Vector3(-0.6, 0.12, -0.78).normalize() }, sunGlow: { value: new THREE.Vector3() }, sunLight: { value: new THREE.Vector3(1.6, 1.1, 1.0) },
    feet: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -9, 0, 0.1)) } };
  const group = new THREE.Group(); group.name = 'cafe'; const [x0, x1, z0, z1] = EDGE;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate(0, 0, (z0 + z1) / 2), deckMaterial(u, deck, deckLight)); floor.receiveShadow = true; floor.name = 'deck';
  const things = bakedThings(unpack(data.things), { map, light, normal, top: 4, shine: 0.9, aside: ASIDE }); things.castShadow = false; // its shadows are already in the baked light
  const tower = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.4, 31, z1 - z0 + 0.4).translate(0, -15.85, (z0 + z1) / 2), new THREE.MeshBasicMaterial({ color: '#1d1a1c', fog: false }));
  const dome = skyDome(u, TOWN, 'town( d, 0.0 )'), bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.030, 12, 10).scale(1, 1.25, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.9, 1.35), toneMapped: false }), data.bulbs.length), o = new THREE.Matrix4(); data.bulbs.forEach((b, i) => bulbs.setMatrixAt(i, o.makeTranslation(...b))); bulbs.frustumCulled = false; bulbs.name = 'bulbs';

  // Lamps that go where she goes, as at home: the bulbs overhead in front of her, more of them behind, and the last of the sky from one side.
  const lamps = [], lamp = (colour, power, from, to, angle, shadow) => { const l = new THREE.SpotLight(colour, power, 0, angle, 0.9, 2); l.userData = { from, to }; if (shadow) { l.castShadow = true; l.shadow.mapSize.setScalar(LEVEL.small ? 512 : 1024); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.016; l.shadow.camera.near = 0.6; l.shadow.camera.far = 8; l.shadow.radius = 4; } lamps.push(l); group.add(l, l.target); };
  lamp('#ffcb96', 17, [-1.3, 2.9, 2.3], [0, 1.1, 0], 0.62, true); lamp('#ffb56e', 17, [1.7, 2.7, -1.9], [0, 1.4, 0], 0.6); lamp('#ff9f9a', 9, [-2.1, 1.9, -2.0], [0, 1.4, 0], 0.6); lamp('#a9b4e6', 5, [2.6, 1.7, 2.3], [0, 1.3, 0], 0.6);
  group.add(floor, things, tower, dome, bulbs, glows(u, data.bulbs, 0.17, [1.0, 0.52, 0.20], 0), flames(u, data.candles), glows(u, data.candles.map(([x, y, z]) => [x, y + 0.03, z]), 0.16, [1.0, 0.45, 0.13], 0.35), plants(u, data.leaves), ...panes(u));

  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 8.6, 3.8) }), ball = new THREE.SphereGeometry(0.07, 8, 6), extra = data.bulbs.map(([x, y, z]) => { const m = new THREE.Mesh(ball, warm); m.position.set(x, y - 1.45, z); return m; }), under = new THREE.Mesh(new THREE.CircleGeometry(6, 32).rotateX(-Math.PI / 2).translate(0, -1.4, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.07, 0.045, 0.034) }));
  const environment = skyLight(renderer, dome, [...extra, under]), still = calm, feet = [['LeftFoot', 0.10], ['RightFoot', 0.10], ['Hips', 0.17], ['LeftLeg', 0.09]], at = new THREE.Vector3();
  return { group, environment, light: 0.9, exposure: 0.95, background: null, floor: FLOOR, uniforms: u,
    update(dt, hips, body) {
      u.time.value = (u.time.value + dt * (still.matches ? 0.25 : 1)) % 3600; for (const l of lamps) { const { from, to } = l.userData; l.position.set(from[0] + hips.x, from[1], from[2] + hips.z); l.target.position.set(to[0] + hips.x, to[1], to[2] + hips.z); }
      if (body) feet.forEach(([n, r], i) => { at.setFromMatrixPosition(body.bones[n].matrixWorld); u.feet.value[i].set(at.x, at.y, at.z, r); });
    } };
}
