import { calm } from './calm.js';
import * as THREE from 'three';
import { arcades } from './arcades.js';
import { LEVEL, shrink } from './quality.js';

// Mira's apartment. The shapes and their light are baked by room/build.py, so drawing it costs little more than a picture.
// Metres: x to her left, y up, z the way she faces. Keep ROOM and SEAT in step with room/build.py.
export const ROOM = { minX: -4, maxX: 4, minZ: -3.6, maxZ: 4.8, minY: 0, maxY: 3 };
// The other rooms are baked by room/rooms.py, and a doorway joins each to this one. All of them share these axes.
// box: [min x, max x, min z, max z]. window: glass along the front wall, from one x to the other. deep: how far what stands against each wall reaches into the room, so that it dissolves with the wall. glow: what its floor mirrors, as [wall, where it is, colour, strength, lines along it].
export const ROOMS = {
  living: { name: 'Living room', box: [-4, 4, -3.6, 4.8], window: [-4, 4] },
  kitchen: { name: 'Kitchen', box: [-4, 4, 4.92, 8.6], deep: [,,, 0.85], glow: [['z', 8.5, [1, 0.62, 0.32], 7, [[-3.9, 1.6, -2.05, 1.6], [-0.63, 1.6, 0.53, 1.6], [-1.65, 1.71, -1.05, 1.71]]], ['z', 4.98, [0.08, 0.75, 1], 2, [[1.75, 0.05, 1.75, 2.2], [2.85, 0.05, 2.85, 2.2]]]] },
  bedroom: { name: 'Bedroom', box: [-8.2, -4.12, -3.6, 4.3], window: [-8.2, -4.12], deep: [0.66, 0.6], glow: [['x', -8.15, [1, 0.2, 0.3], 6, [[-2.8, 1.45, 0.1, 1.45]]], ['x', -7.7, [1, 0.62, 0.32], 5, [[1.3, 2.43, 4.1, 2.43]]]] },
  games: { name: 'Games room', box: [4.12, 8.6, -0.44, 4.8], deep: [0.95, 0.92], glow: [['x', 8.54, [0.7, 0.16, 0.8], 7, [[0.3, 2.3, 0.75, 1.88], [0.75, 1.88, 1.2, 2.3], [1.2, 2.3, 1.65, 1.88], [1.65, 1.88, 2.1, 2.3]]], ['x', 7.8, [0.4, 0.5, 0.9], 4, [[2.95, 0.1, 2.95, 1.8], [4.55, 0.1, 4.55, 1.8]]], ['z', 4.76, [1, 0.62, 0.32], 3, [[5.05, 1.73, 5.65, 1.73]]]] },
  balcony: { name: 'Balcony', box: [4.12, 8.6, -3.6, -0.56], deep: [0.8, 0.8, 0.85, 1], air: true },
};
export const BOUNDS = [-8.2, 8.6, -3.6, 8.6];
// Which room a place on the floor is in, or null. In a doorway it is the nearer one.
export function roomAt(x, z) { let best = null, near = 0.15; for (const id in ROOMS) { const [a, b, c, d] = ROOMS[id].box, far = Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - z, 0, z - d)); if (far < near) { near = far; best = id; if (!far) break; } } return best; }
export const SEAT = { x: 0, y: 0.44, front: -1.9, back: -2.45 };
// How strong the drawn glow round the neon is. Turn it down where a bloom pass adds its own: neonGlow.value = 0.3.
export const neonGlow = { value: 1 };
// What each room in the store does to the apartment: the light inside, the city outside, and the light on her edges.
const MOODS = {
  dawn: { inside: [1, 1, 1], city: [1, 1, 1], rim: null },
  ember: { inside: [1.3, 0.86, 0.6], city: [1.5, 0.8, 0.52], rim: '#ff9a55' },
  rose: { inside: [1.25, 0.78, 0.98], city: [1.4, 0.72, 0.98], rim: '#ff9fb4' },
  city: { inside: [0.72, 0.86, 1.4], city: [0.66, 0.88, 1.6], rim: '#ff5fa8' },
  golden: { inside: [1.75, 1.18, 0.6], city: [2.1, 1.2, 0.55], rim: '#ffc061' },
  jade: { inside: [0.6, 1.2, 0.86], city: [0.5, 1.3, 0.9], rim: '#7dffc0' },
  violet: { inside: [0.98, 0.6, 1.7], city: [0.95, 0.55, 1.9], rim: '#b06bff' },
  blackout: { inside: [0.2, 0.27, 0.4], city: [1, 1.05, 1.2], rim: '#8fc4ff' },
};
export const LIGHTS = Object.keys(MOODS);

// Everything the shaders share. `body` holds spheres that darken what they come near: her feet, knees and hips, three for the user’s character, then five for Ruby.
const shared = {
  time: { value: 0 }, cityFar: { value: null }, cityNear: { value: null }, inside: { value: new THREE.Color(1, 1, 1) }, outside: { value: new THREE.Color(1, 1, 1) },
  body: { value: Array.from({ length: 13 }, () => new THREE.Vector4(0, -9, 0, 0.1)) },
};
// Darkens the room round something else that stands in it: up to five [x, y, z, size].
export const touchRoom = list => list.forEach((v, i) => shared.body.value[8 + i]?.set(...v));
const CITY = /* glsl */`
  uniform sampler2D cityFar, cityNear; uniform vec3 outside; uniform float time;
  // The view from a point in the room: the near towers stand 45 m away, so they slide against the far ones as the camera moves.
  vec2 panorama( vec3 d ) { return vec2( atan( d.x, -d.z ) * 0.31831 + 0.5, asin( clamp( d.y, -0.7, 0.7 ) ) * 0.63662 + 0.5 ); }
  vec3 city( vec3 from, vec3 d, float soft ) {
    vec3 far = textureLod( cityFar, panorama( normalize( d ) ), soft ).rgb;
    vec2 p = panorama( normalize( d * 45.0 + from - vec3( 0.0, 1.5, 0.0 ) ) );
    vec4 near = textureLod( cityNear, p, soft );
    // One sign in the street stutters now and then.
    float dip = step( 0.93, fract( sin( floor( time * 9.0 ) * 12.9898 ) * 43758.5 ) ) * step( 0.55, fract( time * 0.071 ) ) * step( 0.68, p.x ) * step( p.x, 0.8 );
    return mix( far, near.rgb * ( 1.0 - 0.45 * dip ), near.a ) * outside;
  }`;
// The camera may go anywhere. A side of a room dissolves, with whatever is fixed to it, when it comes between the camera and whoever the view is of. `gap` says how far each side has gone: left, right, back (toward -z), front, and `lid` the ceiling.
const OPEN = /* glsl */`
  uniform vec4 gap, rim; uniform float lid, lamp;
  float gone( vec3 p ) {
    vec4 k = gap * vec4( step( p.x, rim.x ), step( rim.y, p.x ), step( p.z, rim.z ), step( rim.w, p.z ) );
    return max( max( max( k.x, k.y ), max( k.z, k.w ) ), max( lid * step( 2.7, p.y ), lamp * step( 1.8, p.y ) * step( abs( p.x - 6.45 ), 0.2 ) * step( abs( p.z - 2.05 ), 0.8 ) ) );
  }
  void dissolve( vec3 p ) { if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) < gone( p ) ) discard; }`;
// The lamp over the pool table goes too while a game is seen from above.
const lamp = { value: 0 }; let noLamp = false; export const hideLamp = on => { noLamp = on; };
const sides = Object.fromEntries(Object.entries(ROOMS).map(([id, { box: [a, b, c, d], deep = [] }]) => [id, { gap: { value: new THREE.Vector4() }, lid: { value: 0 }, lamp, rim: { value: id === 'living' ? new THREE.Vector4(-3.38, 3.5, -3.12, 4.05) : new THREE.Vector4(a + (deep[0] ?? 0.55), b - (deep[1] ?? 0.55), c + (deep[2] ?? 0.55), d - (deep[3] ?? 0.7)) } }]));
// Who the view is of: a function that gives { x, z }. Without one it is her.
let watched = null; export const watchRoom = f => { watched = f; };
const ramp = THREE.MathUtils.smoothstep;
// How far a wall at `at` is open, for a camera at c and somebody at p, both measured along the axis that crosses it.
export function between(at, c, p) { const past = p <= at ? c - at : at - c; return ramp(past, -0.3, 0); }
// ease: how much of the way to go now, so that walking through a door doesn't make the walls jump.
export function openSides(c, p, ease = 1) {
  lamp.value += (noLamp - lamp.value) * ease;
  const apart = ramp(Math.hypot(c.x - p.x, c.z - p.z), 0.5, 1.1); // through somebody's own eyes there is nothing in between
  for (const id in ROOMS) {
    const [a, b, d, e] = ROOMS[id].box, s = sides[id], v = s.gap.value;
    [['x', a, 'x'], ['y', b, 'x'], ['z', d, 'z'], ['w', e, 'z']].forEach(([k, at, along]) => { v[k] += (between(at, c[along], p[along]) * apart - v[k]) * ease; });
    s.lid.value += (ramp(c.y, 2.6, 2.95) - s.lid.value) * ease;
  }
}
// The same answer as gone(), for clicks: 0 where the room is solid, 1 where it has dissolved.
export function goneAt(p) {
  let id = roomAt(p.x, p.z); if (!id) { let near = Infinity; for (const k in ROOMS) { const [a, b, c, d] = ROOMS[k].box, far = Math.hypot(Math.max(a - p.x, 0, p.x - b), Math.max(c - p.z, 0, p.z - d)); if (far < near) { near = far; id = k; } } }
  const { gap: { value: o }, rim: { value: e }, lid } = sides[id];
  return Math.max(p.x <= e.x ? o.x : 0, p.x >= e.y ? o.y : 0, p.z <= e.z ? o.z : 0, p.z >= e.w ? o.w : 0, p.y > 2.7 ? lid.value : 0, p.y > 1.8 && Math.abs(p.x - 6.45) < 0.2 && Math.abs(p.z - 2.05) < 0.8 ? lamp.value : 0);
}
const TOUCH = /* glsl */`
  uniform vec4 body[ 13 ];
  float touched( vec3 p, vec3 n ) {
    float open = 1.0;
    for ( int i = 0; i < 13; i ++ ) { vec3 d = body[ i ].xyz - p; float l2 = dot( d, d ), r = body[ i ].w; open *= 1.0 - clamp( ( 0.35 + 0.65 * max( dot( n, d ) / sqrt( l2 ), 0.0 ) ) * r * r / ( l2 + r * r * 0.25 ), 0.0, 0.8 ); }
    return open;
  }`;
// What a polished surface mirrors: the window with its city, the amber strip and ring on one side, the pink neon on the other.
const MIRROR = /* glsl */`
  float bar( vec2 p, vec2 a, vec2 b, float w ) { vec2 q = p - a, e = b - a; float l = length( q - e * clamp( dot( q, e ) / dot( e, e ), 0.0, 1.0 ) ); return w * w / ( l * l + w * w ); }
  vec3 mirrored( vec3 p, vec3 r, float rough ) {
    vec3 c = vec3( 0.0 );
    if ( r.z < -0.01 ) {
      float t = ( -3.55 - p.z ) / r.z; vec3 q = p + r * t; float blur = 0.03 + rough * t * 0.16;
      float frame = smoothstep( -blur, blur, q.y - 0.27 ) * smoothstep( -blur, blur, 2.72 - q.y ) * smoothstep( -blur, blur, 3.05 - abs( q.x + 0.1 ) );
      frame *= 1.0 - 0.9 * ( smoothstep( 0.035 + blur, 0.0, abs( q.x + 2.25 ) ) + smoothstep( 0.035 + blur, 0.0, abs( q.x - 1.62 ) ) ) * min( 1.0, 0.05 / blur );
      c += city( q, r, 4.0 + rough * 4.0 ) * frame * 1.5;
    }
    if ( r.x > 0.01 ) { float t = ( 3.94 - p.x ) / r.x; vec2 q = ( p + r * t ).zy; float w = 0.02 + rough * t * 0.07, k = 0.02 / w;
      c += vec3( 1.0, 0.07, 0.34 ) * 7.0 * k * ( bar( q, vec2( -1.45, 1.25 ), vec2( -1.45, 2.45 ), w ) + bar( q, vec2( -0.85, 1.25 ), vec2( -0.85, 2.3 ), w ) + bar( q, vec2( -1.45, 1.25 ), vec2( -0.85, 1.25 ), w ) ); }
    if ( r.x < -0.01 ) { float t = ( -3.86 - p.x ) / r.x; vec2 q = ( p + r * t ).zy; float w = 0.02 + rough * t * 0.07, k = 0.02 / w, l = length( q - vec2( -1.0, 1.62 ) ) - 0.46;
      c += vec3( 1.0, 0.42, 0.11 ) * 6.0 * k * ( w * w / ( l * l + w * w ) + bar( q, vec2( -3.1, 2.87 ), vec2( 1.65, 2.87 ), w ) ); }
    return c;
  }`;
const num = v => Number(v).toFixed(3), BAR = MIRROR.slice(0, MIRROR.indexOf('vec3 mirrored'));
// The same for another room, from its window and its lights.
function mirrorOf({ window: w, air, box: [, , z0], glow = [] }) {
  let c = ''; if (air) c += 'if ( r.z < -0.01 ) c += city( p, r, 3.0 + rough * 4.0 ) * 0.8 * smoothstep( 0.0, 0.1, -r.z );';
  if (w) c += `if ( r.z < -0.01 ) { float t = ( ${num(z0 + 0.05)} - p.z ) / r.z; vec3 q = p + r * t; float blur = 0.03 + rough * t * 0.16; c += city( q, r, 4.0 + rough * 4.0 ) * smoothstep( -blur, blur, q.y - 0.27 ) * smoothstep( -blur, blur, 2.72 - q.y ) * smoothstep( -blur, blur, q.x - ${num(w[0] + 0.7)} ) * smoothstep( -blur, blur, ${num(w[1] - 0.6)} - q.x ) * 1.5; }`;
  for (const [axis, at, tint, power, lines] of glow) c += `{ float t = ( ${num(at)} - p.${axis} ) / ( abs( r.${axis} ) < 1e-4 ? 1e-4 : r.${axis} ); if ( t > 0.0 && t < 20.0 ) { vec2 q = ( p + r * t ).${axis === 'x' ? 'zy' : 'xy'}; float w = 0.02 + rough * t * 0.07; c += vec3( ${tint.map(num).join()} ) * ${num(power)} * 0.02 / w * ( ${lines.map(l => `bar( q, vec2( ${num(l[0])}, ${num(l[1])} ), vec2( ${num(l[2])}, ${num(l[3])} ), w )`).join(' + ')} ); } }`;
  return `${BAR} vec3 mirrored( vec3 p, vec3 r, float rough ) { vec3 c = vec3( 0.0 ); ${c} return c; }`;
}
const WORLD = /* glsl */`varying vec3 vAt; varying vec3 vOut;`;
// `key` keeps three.js from sharing one program between rooms whose shaders differ.
const use = (m, own, key, change) => { m.onBeforeCompile = s => { Object.assign(s.uniforms, shared, own); change(s); }; m.customProgramCacheKey = () => key; return m; };
const swap = (s, from, to) => { if (!s.includes(from)) throw new Error(`room shader: ${from}`); return s.replace(from, to); };
const addWorld = s => { s.vertexShader = swap(swap(s.vertexShader, '#include <common>', `#include <common>\n${WORLD}`), '#include <project_vertex>', '#include <project_vertex>\n vAt = position; vOut = normal;'); };

function bakedMaterial(map, id, mirror) {
  return use(new THREE.MeshBasicMaterial({ map, fog: false, dithering: true }), sides[id], `baked ${id}`, s => {
    addWorld(s); s.vertexShader = swap(s.vertexShader, '#include <common>', '#include <common>\nattribute float gloss; varying float vGloss;').replace('vOut = normal;', 'vOut = normal; vGloss = gloss;');
    s.fragmentShader = swap(swap(s.fragmentShader, '#include <common>', `#include <common>\n${WORLD} varying float vGloss; uniform vec3 inside;\n${CITY}${OPEN}${TOUCH}${mirror}`), '#include <map_fragment>', `dissolve( vAt );\n#include <map_fragment>
      vec3 n = normalize( vOut ), look = normalize( vAt - cameraPosition ); diffuseColor.rgb *= 2.0 * inside * touched( vAt, n );
      if ( vGloss > 0.02 ) { float edge = pow( 1.0 - clamp( -dot( n, look ), 0.0, 1.0 ), 5.0 ); diffuseColor.rgb += mirrored( vAt, reflect( look, n ), 0.8 ) * vGloss * ( 0.05 + 0.6 * edge ); }`);
  });
}
// The floor also takes the live lights that follow her look, so her real shadow falls on it.
function floorMaterial(map, gloss, id, mirror) {
  return use(new THREE.MeshLambertMaterial({ map, fog: false, dithering: true }), { floorGloss: { value: gloss } }, `floor ${id}`, s => {
    addWorld(s);
    s.fragmentShader = swap(swap(swap(s.fragmentShader, '#include <common>', `#include <common>\n${WORLD} uniform vec3 inside; uniform sampler2D floorGloss;\n${CITY}${TOUCH}${mirror}`),
      '#include <map_fragment>', '#include <map_fragment>\n vec3 baked = diffuseColor.rgb * 2.0 * inside; diffuseColor.rgb = baked * 0.9;'),
      '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float open = touched( vAt, vec3( 0.0, 1.0, 0.0 ) ); vec3 look = normalize( vAt - cameraPosition ); float shine = texture2D( floorGloss, vMapUv ).r, edge = pow( 1.0 - clamp( -look.y, 0.0, 1.0 ), 5.0 );
        // Each board sits at a slightly different angle, which breaks up the reflection.
        float board = floor( vAt.x / 0.19 ); vec3 r = reflect( look, normalize( vec3( ( fract( sin( board * 91.7 ) * 437.5 ) - 0.5 ) * 0.02, 1.0, 0.0 ) ) );
        totalEmissiveRadiance += baked * open + mirrored( vAt, r, 0.35 + 0.5 * ( 1.0 - shine ) ) * shine * ( 0.07 + 0.75 * edge ) * mix( 0.5, 1.0, open );`);
  });
}

// Rain on the window. Still beads and running drops each bend the view; between them the wet glass blurs it.
const GLASS = /* glsl */`
  varying vec3 vAt; uniform vec3 inside; ${CITY}${OPEN}
  vec3 rand( vec2 p ) { vec3 q = fract( p.xyx * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yxz + 33.33 ); return fract( ( q.xxy + q.yzz ) * q.zyx ); }
  // Each layer returns how far a drop bends the view (xy) and how much clear water is there (z).
  vec3 beads( vec2 p, float size, float amount ) {
    vec2 g = p / size, id = floor( g ), f = fract( g ) - 0.5; vec3 h = rand( id );
    float life = fract( time * ( 0.02 + 0.05 * h.x ) + h.y ), r = ( 0.12 + 0.26 * h.z ) * smoothstep( 0.0, 0.1, life ) * smoothstep( 1.0, 0.75, life ) * step( h.x, amount );
    vec2 d = f - ( h.xy - 0.5 ) * 0.45; d.y *= 0.86; float l = length( d ), m = smoothstep( r, r * 0.72, l ) * step( 0.001, r ); return vec3( d / max( r, 0.001 ) * m, m );
  }
  vec3 runners( vec2 p, float wide, float seed ) {
    float tall = wide * 7.0, col = floor( p.x / wide ); vec3 c = rand( vec2( col, seed ) );
    float y = p.y / tall + c.x * 9.0, t = time * ( 0.03 + 0.05 * c.y ); vec2 id = vec2( col, floor( y + t ) ); vec3 h = rand( id + seed );
    float fy = fract( y + t ), fx = fract( p.x / wide ) - 0.5;
    // A drop hangs, then lets go: its place in the cell swings slowly down and quickly back as the cell itself moves.
    float hang = 0.28 + 0.2 * sin( time * ( 0.35 + 0.5 * h.x ) + h.y * 6.28 + 0.6 * sin( time * 0.9 + h.z * 6.28 ) );
    float way = ( h.x - 0.5 ) * 0.5 + 0.09 * sin( p.y * 23.0 + h.y * 40.0 ) * sin( p.y * 9.0 + h.z * 20.0 );
    float on = step( 0.5, h.z ), size = 0.17 + 0.12 * h.y;
    vec2 d = vec2( fx - way, ( fy - hang ) * tall / wide ); d.y *= d.y > 0.0 ? 0.62 : 1.0; float drop = smoothstep( size, size * 0.7, length( d ) ) * on;
    float above = smoothstep( 0.0, 0.03, fy - hang ) * smoothstep( 1.0, 0.45, fy ), trail = smoothstep( size * 0.62, size * 0.3, abs( fx - way ) ) * above * on;
    // Little beads are left behind along the trail.
    float bead = fract( p.y / wide * 2.3 + h.x ) - 0.5; vec2 b = vec2( ( fx - way ) * 2.3, bead ); float left = smoothstep( 0.24, 0.14, length( b ) ) * above * on * step( 0.3, rand( vec2( floor( p.y / wide * 2.3 + h.x ), col ) ).x );
    return vec3( d / size * drop + b * 3.0 * left * ( 1.0 - drop ), max( max( drop, left ), trail * 0.3 ) );
  }
  void main() {
    dissolve( vAt ); vec2 p = vAt.xy; vec3 d = normalize( vAt - cameraPosition ); if ( d.z > -0.02 ) d.z = -0.02;
    float dist = length( vAt - cameraPosition ), fine = smoothstep( 7.5, 2.5, dist );
    vec3 a = runners( p, 0.062, 1.0 ), b = runners( p + 0.37, 0.036, 7.0 ), c = beads( p, 0.021, 0.42 ) * fine, e = beads( p + 0.13, 0.043, 0.2 );
    vec2 bend = a.xy; float wet = a.z; if ( b.z > wet ) { bend = b.xy; wet = b.z; } if ( e.z > wet ) { bend = e.xy; wet = e.z; } if ( c.z > wet ) { bend = c.xy; wet = c.z; }
    // A drop shows the whole street upside down, so its colour comes from the opposite side.
    vec3 through = city( vAt, normalize( d - vec3( bend * vec2( 0.55, 0.5 ), 0.0 ) ), 2.2 );
    float mist = 0.55 + 0.45 * smoothstep( 1.6, 0.2, p.y );
    vec3 col = city( vAt, d, 1.9 + mist * 1.7 );
    col = mix( col * 1.05, through * 1.55, wet );
    col += outside * vec3( 0.75, 0.9, 1.0 ) * 0.07 * pow( max( 0.0, dot( normalize( vec3( bend, 0.7 ) ), normalize( vec3( -0.35, 0.75, 0.6 ) ) ) ), 14.0 ) * wet;
    // The lit room, faintly mirrored in the glass.
    float back = clamp( 1.0 + d.z, 0.0, 1.0 ); col += inside * ( vec3( 0.010, 0.008, 0.007 ) + vec3( 0.05, 0.03, 0.02 ) * back * back );
    gl_FragColor = vec4( col, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
// Rain falling outside, seen as fine streaks that catch the light.
const RAIN = /* glsl */`
  varying vec3 vAt; uniform float time; uniform vec3 outside; ${OPEN}
  float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
  float streaks( vec2 p, float w, float h, float speed ) { p.x += p.y * 0.05; float col = floor( p.x / w ), y = p.y / h + time * speed * ( 0.8 + 0.4 * hash( vec2( col, 3.0 ) ) ) + hash( vec2( col, 9.0 ) ) * 7.0; float k = hash( vec2( col, floor( y ) ) ), x = abs( fract( p.x / w ) - 0.5 ), f = fract( y ); return smoothstep( 0.16, 0.0, x ) * smoothstep( 0.0, 0.15, f ) * smoothstep( 0.5, 0.15, f ) * step( 0.72, k ); }
  void main() { dissolve( vAt ); vec3 d = normalize( vAt - cameraPosition ); vec2 p = vec2( d.x, d.y ) / max( -d.z, 0.1 );
    float s = streaks( p, 0.006, 0.16, 5.0 ) * 0.6 + streaks( p + 0.3, 0.012, 0.3, 4.0 ); gl_FragColor = vec4( vec3( 0.55, 0.75, 0.85 ) * outside * s * 0.03, 1.0 );
    #include <colorspace_fragment>
  }`;

// The city all the way round, for when the camera is outside. The half behind the apartment mirrors the half in front.
const SKY = /* glsl */`
  varying vec3 vAt; ${CITY}
  void main() { vec3 d = normalize( vAt ); float up = asin( clamp( d.y, -1.0, 1.0 ) ); d.z = -abs( d.z ); vec3 col = city( clamp( cameraPosition, -12.0, 12.0 ) * vec3( 1.0, 1.0, 0.0 ), d, 1.2 );
    col = mix( col, vec3( 0.010, 0.024, 0.036 ) * outside, smoothstep( 0.35, 0.69, up ) ); col = mix( col, vec3( 0.045, 0.022, 0.018 ) * outside, smoothstep( 0.1, 0.69, -up ) );
    gl_FragColor = vec4( col * 0.8, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
function buildShapes(data, map, floorMap, gloss, id) {
  const mirror = id === 'living' ? MIRROR : mirrorOf(ROOMS[id]), [x0, x1, z0, z1] = ROOMS[id].box;
  const g = new THREE.BufferGeometry(), q = new Uint16Array(bytes(data.position)), p = new Float32Array(q.length), n4 = new Int8Array(bytes(data.normal)), count = q.length / 3, normal = new Int8Array(count * 4), shine = new Uint8Array(count);
  for (let i = 0; i < q.length; i++) p[i] = data.lo[i % 3] + q[i] / 65535 * data.size[i % 3];
  for (let i = 0; i < count; i++) { for (let k = 0; k < 3; k++) normal[i * 4 + k] = n4[i * 4 + k]; shine[i] = n4[i * 4 + 3] * 2; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(data.uv)), 2, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(data.index)), 1));
  const packed = new THREE.InterleavedBuffer(normal, 4); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(packed, 3, 0, true)); g.setAttribute('gloss', new THREE.BufferAttribute(shine, 1, true));
  const shell = new THREE.Mesh(g, bakedMaterial(map, id, mirror)); shell.name = id === 'living' ? 'room' : id;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), floorMaterial(floorMap, gloss, id, mirror)); floor.receiveShadow = true; floor.name = 'floor';

  const tubes = new THREE.BufferGeometry(); tubes.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bytes(data.glow.position)), 3)); tubes.setAttribute('color', new THREE.BufferAttribute(new Float32Array(bytes(data.glow.color)), 3)); tubes.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(data.glow.index)), 1));
  // The middle of a tube is almost white, and its colour shows in the glow round it.
  const neon = new THREE.Mesh(tubes, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })); use(neon.material, sides[id], `neon ${id}`, s => { addWorld(s); s.fragmentShader = swap(swap(s.fragmentShader, '#include <common>', `#include <common>\n${WORLD}${OPEN}`), '#include <color_fragment>', '#include <color_fragment>\n dissolve( vAt ); diffuseColor.rgb = diffuseColor.rgb * 2.4 + 0.22;'); });
  return [shell, floor, neon, halos(data.halos, id)];
}
// A soft glow round each tube and lamp: flat strips that always turn to face the camera.
function halos(list, id) {
  const pos = [], a = [], b = [], col = [], size = [], index = [];
  for (const h of list) for (let i = 0; i < Math.max(1, h.line.length - 1); i++) {
    const p = h.line[i], q = h.line[i + 1] ?? p, n = pos.length / 3, wide = h.r > 0.05 ? h.r * 4.2 : 0.05 + h.r * 13;
    for (const [s, t] of [[0, -1], [0, 1], [1, 1], [1, -1]]) { pos.push(s, t, 0); a.push(...p); b.push(...q); col.push(...h.colour); size.push(wide); }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry(); g.setIndex(index); for (const [k, v, n] of [['position', pos, 3], ['from', a, 3], ['to', b, 3], ['tint', col, 3], ['wide', size, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
  const m = new THREE.ShaderMaterial({ uniforms: { neonGlow, ...sides[id] }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 from, to, tint; attribute float wide; varying vec3 vTint, vA, vB, vP, vAt; varying float vWide;
      void main() { vec3 a = ( viewMatrix * vec4( from, 1.0 ) ).xyz, b = ( viewMatrix * vec4( to, 1.0 ) ).xyz; vec2 e = b.xy - a.xy; float l = length( e ); e = l > 1e-4 ? e / l : vec2( 1.0, 0.0 );
        vec3 p = mix( a, b, position.x ); p.xy += e * ( position.x * 2.0 - 1.0 ) * wide + vec2( -e.y, e.x ) * position.y * wide; p.z += 0.03; vP = p; vA = a; vB = b; vAt = mix( from, to, position.x ); vTint = tint; vWide = wide; gl_Position = projectionMatrix * vec4( p, 1.0 ); }`,
    fragmentShader: `varying vec3 vTint, vA, vB, vP, vAt; varying float vWide; uniform float neonGlow; ${OPEN}
      void main() { vec2 q = vP.xy - vA.xy, e = vB.xy - vA.xy; float t = dot( q, e ) / max( dot( e, e ), 1e-6 ), l = length( q - e * clamp( t, 0.0, 1.0 ) ) / vWide; if ( dot( e, e ) > 1e-6 && ( t < 0.0 || t > 1.0 ) ) discard;
        float g = max( 0.0, 1.0 - l ); gl_FragColor = vec4( vTint * neonGlow * ( g * g * 0.16 + pow( g, 6.0 ) * 0.3 ) * ( 1.0 - gone( vAt ) ), 1.0 ); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 1; return mesh;
}

const BONES = [['LeftFoot', 0.10], ['RightFoot', 0.10], ['LeftLeg', 0.09], ['RightLeg', 0.09], ['Hips', 0.17]];
// Someone else in the room, whose feet and hips darken the floor as hers do. Null for nobody.
export function alsoHere(bones) { also = bones; if (!bones) for (let i = 5; i < 8; i++) shared.body.value[i].set(0, -9, 0, 0.1); }
let also = null; const ALSO = [['LeftFoot', 0.11], ['RightFoot', 0.11], ['Hips', 0.17]];
// onRoom(fn) is told the id of each further room as it appears, and at once of those already there.
const told = new Set(), there = []; export const onRoom = f => { told.add(f); there.forEach(id => f(id)); };
// Adds the apartment. It fills in once its files arrive; until then she stands in the dark, so nothing else has to wait.
export function buildRoom(scene, renderer, first = null, base = 'room/') {
  const group = new THREE.Group(); group.name = 'apartment'; scene.add(group);
  const loader = new THREE.TextureLoader(), sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy()), load = async (name, colour = true, most = 0) => { const t = await loader.loadAsync(base + name); if (most && LEVEL.small) shrink(t, most); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = sharp; return t; };
  const glass = (shader, z, more, id = 'living', [a, b] = ROOMS[id].window, y = 1.5, tall = 2.6) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(b - a, tall).translate((a + b) / 2, y, z), new THREE.ShaderMaterial({ uniforms: { ...shared, ...sides[id] }, vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }', fragmentShader: shader, ...more })); m.name = 'window'; return m; };
  // Her bones and the clock are read just before drawing, so the app has nothing to call each frame.
  let bones = null, lights = null, last = -1e9, machines = null; const at = new THREE.Vector3(), still = calm;
  const prepare = (renderer_, scene_, camera) => {
    shared.time.value = still.matches ? 40 : performance.now() / 1000 % 3600;
    if (!bones) { const f = BONES.map(([n]) => scene.getObjectByName(n)); if (f.every(Boolean)) bones = f; }
    bones?.forEach((b, i) => { at.setFromMatrixPosition(b.matrixWorld); shared.body.value[i].set(at.x, at.y, at.z, BONES[i][1]); });
    if (also) ALSO.forEach(([n, r], i) => { at.setFromMatrixPosition(also[n].matrixWorld); shared.body.value[5 + i].set(at.x, at.y, at.z, r); });
    const of = watched?.() ?? shared.body.value[4]; const now = performance.now(), dt = now - last; last = now; openSides(camera.position, of, dt > 1000 ? 1 : 1 - Math.exp(-dt * 0.009)); machines?.tick(shared.time.value, goneAt);
    // Her lights go where she goes, so she looks as good on the sofa as in the middle of the room.
    if (!bones) return; const hips = shared.body.value[4];
    if (!lights) { lights = []; scene.traverse(o => { if (o.isSpotLight) { o.userData.home = o.position.clone(); lights.push([o, o.position.clone(), o.target.position.clone()]); } }); }
    for (const [l, from, to] of lights) { l.position.set(from.x + hips.x, from.y, from.z + hips.z); l.target.position.set(to.x + hips.x, to.y, to.z + hips.z); }
  };
  const ready = (async () => {
    const [data, map, floor, gloss, far, near] = await Promise.all([fetch(`${base}room.json`).then(r => { if (!r.ok) throw new Error(`room.json: ${r.status}`); return r.json(); }), load('room.webp'), load('floor.webp'), load('floor-gloss.webp', false), load('city-far.webp'), load('city-near.webp')]);
    shared.cityFar.value = far; shared.cityNear.value = near;
    const parts = buildShapes(data, map, floor, gloss, 'living'), pane = glass(GLASS, ROOM.minZ), rain = glass(RAIN, ROOM.minZ + 0.002, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    parts[0].onBeforeRender = prepare; parts[0].renderOrder = -1; parts[0].frustumCulled = false;
    const sky = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.ShaderMaterial({ uniforms: shared, side: THREE.BackSide, depthWrite: false, fragmentShader: SKY,
      vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = ( projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ) ).xyww; }' })); sky.frustumCulled = false; sky.renderOrder = 1; sky.name = 'sky'; // last of the solid things, so it only fills gaps
    group.add(...parts, pane, rain, sky); others(); return true;
  })().catch(e => { console.error('The apartment could not be loaded.', e); return false; });
  // The other rooms follow one at a time, once the living room is up and `first` (her own download) is done, so they don't slow it. Until then their doorways show the city.
  const others = async () => {
    await Promise.resolve(first).catch(() => {});
    for (const id of ['kitchen', 'games', 'balcony', 'bedroom']) try {
      const [data, map, floor, gloss] = await Promise.all([fetch(`${base}${id}.json`).then(r => { if (!r.ok) throw new Error(`${id}.json: ${r.status}`); return r.json(); }), load(`${id}.webp`, true, 1280), load(`${id}-floor.webp`, true, 768), load(`${id}-gloss.webp`, false)]);
      const { window: w, air, box } = ROOMS[id], falling = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }, add = buildShapes(data, map, floor, gloss, id);
      if (w) add.push(glass(GLASS, ROOM.minZ, {}, id), glass(RAIN, ROOM.minZ + 0.002, falling, id)); if (air) add.push(glass(RAIN, box[2] - 0.35, falling, id, [box[0] - 0.4, box[1] + 0.6], 1.2, 4.4));
      if (id === 'games') { machines = arcades(box[1] - 0.04); add.push(machines.group); }
      group.add(...add); there.push(id); for (const f of told) f(id);
    } catch (e) { console.error(`The ${ROOMS[id].name.toLowerCase()} could not be loaded.`, e); }
  };
  return { group, ready };
}
// Changes the apartment's mood. `scene` may still be loading.
export function setRoom(scene, id) {
  const m = MOODS[id] ?? MOODS.dawn; shared.inside.value.setRGB(...m.inside); shared.outside.value.setRGB(...m.city);
  scene.traverse(o => { if (o.isSpotLight && (o.userData.home ?? o.position).z < 0) { o.userData.first ??= o.color.clone(); if (m.rim) o.color.set(m.rim); else o.color.copy(o.userData.first); } });
}
