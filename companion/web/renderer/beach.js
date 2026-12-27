import * as THREE from 'three';
import { SKY, skyDome, skyLight, bakedThings, pictures, json, unpack, shorts, swap } from './places.js';

// A beach a few minutes before sunset. The scenery comes from places/beach.py; the sun, the sea and the fire are worked out here.
// The sand is flat where people walk, the water is toward -z, and her log stands where the sofa stands at home, so sitting down works the same way.
const rad = v => v * Math.PI / 180, SUN = [rad(24), rad(4.2)], LIGHT = rad(8), FIRE = [1.95, -0.75], SEA = -0.2, SAND = 20;
const toSun = el => new THREE.Vector3(Math.sin(SUN[0]) * Math.cos(el), Math.sin(el), -Math.cos(SUN[0]) * Math.cos(el));
export const FLOOR = {
  bounds: [-8.6, 8.6, -5.4, 7.6],
  blocks: { log: [-1.65, 1.5, -2.85, -1.95], fire: [1.42, 2.48, -1.28, -0.22], shortLog: [2.7, 3.5, -1.1, 0.6], wood: [3.4, 4.2, -1.55, -1.05], thinLog: [-3.45, -1.85, 2.6, 3.45], basket: [-3.2, -2.65, -0.65, -0.15], lantern: [-1.75, -1.55, -1.1, -0.85], board: [-4.05, -3.45, -2.95, -2.6],
    palm1: [-5.4, -4.8, -3.3, -2.7], palm2: [-6.6, -6.0, -2.2, -1.6], palm3: [6.2, 6.8, -3.2, -2.6], palm4: [8.5, 9.1, 6.3, 6.9], palm5: [-9.5, -8.9, 5.7, 6.3], rocksRight: [6.4, 7.8, 4.4, 5.8], rocksLeft: [-8.6, -5.5, -5.4, -4.5] },
  seats: [{ id: 'log-left', x: 0.72, z: -1.8, turn: 0, high: 0.44, by: 'beside you on the driftwood log' }, { id: 'log-right', x: -0.72, z: -1.8, turn: 0, high: 0.44, by: 'beside you on the driftwood log' }, { id: 'short-log', x: 2.5, z: -0.12, turn: -76, high: 0.41, by: 'on the log across the fire' }],
};

const COMMON = /* glsl */`
  uniform float time; uniform sampler2D seaMap;
  float hash( vec2 p ) { vec3 q = fract( p.xyx * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
  float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + 1.0 ), f.x ), f.y ); }
  // Waves come in one after another. They bunch up and slow down as the water gets shallow. A whole number means a crest is here.
  float late( float x ) { return 0.45 * ( vn( vec2( x * 0.045, 3.0 ) ) - 0.5 ) + 0.10 * vn( vec2( x * 0.21, 9.0 ) ); }
  float beat( vec2 p ) { float d = max( - p.y - 8.6, 0.0 ); return 1.55 * log( 1.0 + d / 11.0 ) + time / 7.6 + late( p.x ); }
  float strength( float x, float n ) { return 0.35 + 0.65 * smoothstep( 0.22, 0.72, vn( vec2( x * 0.055 + n * 7.7, n * 3.1 ) ) ); }`;
// How high the water stands, and how much of it is foam: x height, y foam, z how far past the crest.
const WAVE = /* glsl */`
  vec3 wave( vec2 p ) {
    float d = max( - p.y - 8.6, 0.0 ), b = beat( p ), n = floor( b + 0.5 ), c = b - n, s = strength( p.x, n );
    float tall = s * ( 0.62 * smoothstep( 1.0, 15.0, d ) * smoothstep( 70.0, 17.0, d ) + 0.10 * smoothstep( 0.0, 3.0, d ) + 0.10 * smoothstep( 260.0, 60.0, d ) );
    float broke = smoothstep( 17.0, 11.5, d + 5.0 * ( 1.0 - s ) ), sharp = mix( 26.0, 90.0, smoothstep( 45.0, 13.0, d ) ), k = c < 0.0 ? c * mix( 1.0, 2.6, smoothstep( 40.0, 14.0, d ) ) : c;
    float h = tall * exp( - k * k * sharp ) * ( 1.0 - 0.45 * broke );
    h += 0.045 * sin( p.y * 0.42 + p.x * 0.11 + time * 0.8 ) * sin( p.x * 0.17 - time * 0.31 ) * smoothstep( 2.0, 20.0, d );
    float foam = broke * s * ( smoothstep( -0.085, -0.035, c ) * smoothstep( 0.42, 0.0, c ) ) * 1.25 + smoothstep( 6.0, 0.0, d ) * 0.30;
    return vec3( h, foam, c );
  }`;
// The thin sheet that runs up the sand after each wave: x how far it reaches (as z), y the furthest it got, z how long ago it came in.
const SWASH = /* glsl */`
  vec3 swash( float x ) {
    float b = time / 7.6 + late( x ), n = floor( b ), f = b - n, best = -9.0, front = -9.0;
    for ( int i = 0; i < 2; i ++ ) { float m = n - float( i ), far = 0.7 + 1.9 * strength( x, m ) + 0.45 * ( vn( vec2( x * 0.8, m * 5.0 ) ) - 0.5 ) + 0.12 * vn( vec2( x * 4.0, m ) ), g = f + float( i ), up = g < 0.30 ? sin( g / 0.30 * 1.5708 ) : cos( min( ( g - 0.30 ) / 0.75, 1.0 ) * 1.5708 );
      front = max( front, -8.75 + far * up ); if ( i == 1 || g > 0.30 ) best = max( best, -8.75 + far * ( g < 1.0 ? 1.0 : 1.0 - 0.15 * ( g - 1.0 ) ) ); }
    return vec3( front, max( best, front ), f );
  }`;

function sandMaterial(u, sand, grain) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0 }); Object.assign(u, { sandMap: { value: sand }, grainMap: { value: grain } });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vAt;'), '#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    let f = swap(s.fragmentShader, '#include <common>', `#include <common>\nvarying vec3 vAt; uniform sampler2D sandMap, grainMap; uniform vec4 feet[ 4 ]; uniform float skyGain;\n${SKY}${COMMON}${SWASH} vec3 sandShine, sandFoam; vec3 sandUp; float sandWet;`);
    f = swap(f, '#include <map_fragment>', `
      vec2 at = vAt.xz; float away = length( vAt - cameraPosition ), inside = smoothstep( 9.95, 8.6, max( abs( at.x ), abs( at.y ) ) );
      vec3 near = texture2D( sandMap, at / ${SAND.toFixed(1)} * vec2( 1.0, -1.0 ) + 0.5 ).rgb, g1 = texture2D( grainMap, at / 0.55 ).rgb, g2 = texture2D( grainMap, at / 7.3 + 0.31 ).rgb, g3 = texture2D( grainMap, at / 61.0 ).rgb;
      vec2 tilt = ( near.xy - 0.5 ) / 0.8 * inside; tilt += ( g2.yz - 0.5 ) * 0.22 + ( g1.yz - 0.5 ) * 0.42 * smoothstep( 9.0, 1.5, away ) + ( g3.yz - 0.5 ) * 0.16;
      float open = mix( 0.80, near.z, inside );
      vec3 sw = swash( at.x ); float edge = sw.x - at.y; // metres of water sheet still to go before its front
      sandWet = smoothstep( -5.55, -6.5, at.y + 0.7 * ( vn( at * 0.45 ) - 0.5 ) ); float film = smoothstep( 0.0, 0.05, edge ), fresh = smoothstep( -0.05, 0.25, sw.y - at.y );
      tilt *= mix( 1.0, 0.22, max( sandWet, fresh ) ); tilt *= 1.0 - 0.9 * film;
      diffuseColor.rgb = mix( vec3( 0.50, 0.385, 0.270 ), vec3( 0.40, 0.31, 0.225 ), g3.x ) * ( 0.42 + 1.15 * mix( 0.5, g1.x, smoothstep( 14.0, 2.0, away ) ) ) * ( 0.80 + 0.4 * g2.x ) * mix( 0.55, 1.12, open );
      diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.43, 0.40, 0.38 ), max( sandWet * 0.85, fresh ) );
      sandUp = normalize( normalize( vUpward ) + vec3( - tilt.x, 0.0, - tilt.y ) );
      for ( int i = 0; i < 4; i ++ ) { vec3 d = feet[ i ].xyz - vAt; float l2 = dot( d, d ), r = feet[ i ].w; diffuseColor.rgb *= 1.0 - clamp( ( 0.4 + 0.6 * max( d.y / sqrt( l2 ), 0.0 ) ) * r * r / ( l2 + r * r * 0.3 ), 0.0, 0.75 ); }
      // Wet sand and the sheet of water mirror the sky. A thread of foam rides the front, and thins out behind it.
      vec3 look = normalize( vAt - cameraPosition ); float shiny = max( film, max( fresh * 0.85, sandWet * 0.32 ) );
      vec2 rip = ( texture2D( seaMap, at * vec2( 0.5, 0.35 ) + vec2( 0.0, time * 0.10 ) ).rg - 0.5 ) * 0.10 * film; vec3 up = normalize( mix( sandUp, vec3( rip.x, 1.0, rip.y ), 0.55 + 0.45 * film ) );
      vec3 r = reflect( look, up ); r.y = abs( r.y ); float fres = 0.02 + 0.98 * pow( 1.0 - max( dot( - look, up ), 0.0 ), 5.0 ); sandShine = skyAt( normalize( r ), 2.0 + 3.0 * ( 1.0 - shiny ) ) * fres * shiny;
      float lace = texture2D( seaMap, at * 0.42 + vec2( 0.1 * sin( time * 0.2 ), - sw.x * 0.28 ) ).b, lace2 = texture2D( seaMap, at * 1.1 + 0.4 ).b, line = exp( - pow( max( edge, 0.0 ) / ( 0.05 + 0.09 * vn( at * 2.0 ) ), 2.0 ) ) * film;
      float froth = max( line * ( 0.55 + 0.6 * lace2 ), film * smoothstep( 0.95 - 0.62 * exp( - edge * 0.9 ) * ( 1.0 - 0.5 * sw.z ), 1.25, lace + 0.35 * lace2 ) ); froth = max( froth, 0.35 * smoothstep( 0.05, 0.0, abs( at.y - sw.y ) ) * step( 0.55, lace2 ) );
      sandFoam = vec3( clamp( froth, 0.0, 1.0 ) ); diffuseColor.rgb = mix( diffuseColor.rgb * mix( 1.0, 0.8, film ), vec3( 0.80 ), sandFoam.x ); sandShine *= 1.0 - sandFoam.x;`);
    f = swap(f, '#include <common>', '#include <common>\nvarying vec3 vUpward;'); s.vertexShader = swap(swap(s.vertexShader, 'varying vec3 vAt;', 'varying vec3 vAt; varying vec3 vUpward;'), 'vAt = position;', 'vAt = position; vUpward = normal;');
    f = swap(f, '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( ( viewMatrix * vec4( mix( sandUp, vec3( 0.0, 1.0, 0.0 ), sandFoam.x * 0.6 ), 0.0 ) ).xyz );');
    f = swap(f, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sandShine;');
    s.fragmentShader = f;
  };
  return m;
}

function sea(u) {
  // Rows of points close together where waves break, and further and further apart out to the horizon.
  const rows = [], cols = []; for (let z = -6.2; z > -1400; z -= z > -34 ? 0.16 : 0.16 + (-34 - z) * 0.055) rows.push(z); rows.push(-1400); for (let i = 0; i <= 150; i++) { const t = i / 75 - 1; cols.push(Math.sinh(t * 5) / Math.sinh(5) * 1500); }
  const p = [], index = [], n = cols.length; for (const z of rows) for (const x of cols) p.push(x, 0, z);
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(index);
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, toneMapped: false,
    vertexShader: `varying vec3 vAt; ${COMMON}${WAVE} void main() { vAt = position; vAt.y = ${SEA.toFixed(2)} + wave( position.xz ).x; gl_Position = projectionMatrix * viewMatrix * vec4( vAt, 1.0 ); }`,
    fragmentShader: `varying vec3 vAt; uniform float skyGain; uniform vec3 sunLight; ${SKY}${COMMON}${WAVE}
      void main() {
        vec2 p = vAt.xz; vec3 V = cameraPosition - vAt; float away = length( V ); V /= away; vec3 w = wave( p ); float e = 0.10 + away * 0.006, d = max( - p.y - 8.6, 0.0 );
        vec2 slope = vec2( wave( p + vec2( e, 0.0 ) ).x - w.x, wave( p + vec2( 0.0, e ) ).x - w.x ) / e;
        // Three sizes of ripple slide across each other. Far off they blur into roughness.
        float f1 = exp( - away / 26.0 ), f2 = exp( - away / 110.0 ), f3 = exp( - away / 700.0 );
        vec2 a = texture2D( seaMap, p / 2.6 + vec2( 0.021, 0.085 ) * time ).rg - 0.5, b = texture2D( seaMap, mat2( 0.8, 0.6, -0.6, 0.8 ) * p / 7.9 + vec2( -0.018, 0.045 ) * time ).rg - 0.5, c = texture2D( seaMap, mat2( 0.6, -0.8, 0.8, 0.6 ) * p / 47.0 + vec2( 0.006, 0.013 ) * time ).rg - 0.5;
        float calm = 0.35 + 0.65 * smoothstep( 1.0, 14.0, d ); slope += ( a * 0.55 * f1 + b * 0.62 * f2 + c * 0.50 * f3 ) * calm;
        float rough2 = 0.0011 + ( 0.0032 * ( 1.0 - f1 ) + 0.0042 * ( 1.0 - f2 ) + 0.0026 * ( 1.0 - f3 ) ) * calm;
        vec3 N = normalize( vec3( - slope.x, 1.0, - slope.y ) ); float nv = max( dot( N, V ), 0.0 ); N = normalize( N + V * max( 0.0, 0.03 - dot( N, V ) ) ); nv = max( dot( N, V ), 0.02 );
        float fres = 0.02 + 0.98 * pow( 1.0 - nv, 5.0 ) / ( 1.0 + 9.0 * sqrt( rough2 ) ); vec3 R = reflect( - V, N ); R.y = abs( R.y ) + sqrt( rough2 ) * 0.5; vec3 sky = skyOnly( normalize( R ), 1.5 + 34.0 * sqrt( rough2 ) );
        // The path of light under the sun: many small mirrors, each at its own angle.
        vec3 H = normalize( V + sunDir ); float t2 = ( 1.0 - H.y * H.y ) / ( H.y * H.y ), hn = max( dot( N, H ), 1e-3 ), tn = ( 1.0 - hn * hn ) / ( hn * hn ); float glint = exp( - tn / ( 2.0 * rough2 ) ) / ( 6.2832 * rough2 * hn * hn * hn * hn ) * ( 0.02 + 0.98 * pow( 1.0 - max( dot( V, H ), 0.0 ), 5.0 ) ) / ( 4.0 * max( nv, 0.12 ) );
        vec3 col = sky * fres + sunLight * min( glint * 0.05, 5.0 );
        // Colour from inside the water, and sunlight shining through the thin top of a wave.
        float through = pow( max( dot( - V, normalize( sunDir + vec3( 0.0, 0.15, 0.0 ) ) ), 0.0 ), 2.0 ) * smoothstep( 0.05, 0.42, w.x ) * smoothstep( 60.0, 14.0, d );
        vec3 body = mix( vec3( 0.030, 0.092, 0.092 ), vec3( 0.006, 0.030, 0.044 ), smoothstep( 2.0, 45.0, d ) ) * skyGain + vec3( 0.10, 0.42, 0.33 ) * through * 0.55; col += body * ( 1.0 - fres );
        float lace = texture2D( seaMap, p * 0.23 + vec2( 0.0, time * 0.02 ) ).b * 0.75 + texture2D( seaMap, p * 0.61 + vec2( time * 0.013, 0.3 ) ).b * 0.45 + ( vn( p * vec2( 1.2, 2.2 ) + time * 0.4 ) - 0.5 ) * 0.35;
        float foam = smoothstep( 1.0 - w.y, 1.45 - w.y * 0.95, lace + 0.12 ), front = smoothstep( 0.02, -0.05, w.z );
        vec3 white = vec3( 0.80 ) * ( skyGain * ( 0.75 + 0.35 * front * 0.0 ) + sunLight * 0.045 * ( 1.0 - 0.7 * front ) ) * ( 0.72 + 0.40 * lace ); col = mix( col, white, foam );
        // Haze gathers toward the horizon, so sea and sky meet softly.
        vec3 flat_ = normalize( vec3( - V.x, 0.012, - V.z ) ); col = mix( col, skyOnly( flat_, 3.0 ) * 0.92, 1.0 - exp( - away / 1500.0 ) );
        float bed = -0.035 * ( sqrt( ( p.y + 5.6 ) * ( p.y + 5.6 ) + 0.6 ) - ( p.y + 5.6 ) ), depth = vAt.y - bed; float alpha = max( 1.0 - exp( - max( depth, 0.0 ) * 5.0 ), max( foam * smoothstep( 0.0, 0.03, depth ), fres * smoothstep( 0.0, 0.05, depth ) ) );
        gl_FragColor = vec4( col, alpha );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.name = 'sea'; return mesh;
}

// Leaves and grass move with the wind, and glow when the sun is behind them.
function leafy(u, more, sway) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(swap(swap(s.vertexShader, '#include <common>', `#include <common>\nuniform float time; varying vec3 vTint; ${more}`), '#include <beginnormal_vertex>', '#include <beginnormal_vertex>'), '#include <begin_vertex>', `#include <begin_vertex>\n${sway}`);
    let f = swap(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vTint; uniform vec3 sunDir, sunLight;'); f = swap(f, '#include <map_fragment>', 'diffuseColor.rgb = vTint;');
    s.fragmentShader = swap(f, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nvec3 sunView = ( viewMatrix * vec4( sunDir, 0.0 ) ).xyz; totalEmissiveRadiance += vTint * vec3( 1.25, 1.3, 0.5 ) * sunLight * 0.05 * ( 0.35 + pow( max( dot( normalize( - vViewPosition ), sunView ), 0.0 ), 3.0 ) ) * ( 0.3 + abs( dot( normal, sunView ) ) );`);
  };
  return m;
}
const srgb = v => { const c = v / 255; return c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
function palms(u, data) {
  const group = new THREE.Group(), material = leafy(u, 'attribute vec4 tint; attribute float tone;', `vTint = tint.rgb * tone; float a = time * 1.1 + instanceMatrix[ 3 ].x * 0.7 + instanceMatrix[ 0 ].x * 3.0, far = tint.a * tint.a;
    transformed.y += far * 0.11 * ( sin( a ) + 0.5 * sin( a * 2.3 + tint.a * 4.0 ) ); transformed.z += far * 0.14 * sin( a * 0.8 + 1.0 ) + tint.a * 0.025 * sin( time * 5.0 + position.x * 9.0 );`);
  data.leaves.forEach((leaf, k) => {
    const g = unpack(leaf), here = data.fronds.filter(f => f[6] === k), t = g.attributes.tint.array; if (!here.length) return;
    g.setAttribute('tint', new THREE.BufferAttribute(Float32Array.from(t, (v, i) => i % 4 === 3 ? v / 255 : srgb(v)), 4)); g.setAttribute('tone', new THREE.InstancedBufferAttribute(new Float32Array(here.map(f => f[5])), 1));
    const m = new THREE.InstancedMesh(g, material, here.length), o = new THREE.Object3D(); here.forEach((f, i) => { o.position.set(f[0], f[1], f[2]); o.rotation.y = -f[3]; o.scale.setScalar(f[4]); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = true; m.frustumCulled = false; group.add(m);
  });
  return group;
}
function grass(u, spots) {
  const p = [], tint = [], index = []; let seed = 3; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let b = 0; b < 26; b++) {
    const a = r() * 6.28, lean = 0.12 + 0.5 * r(), tall = 0.45 + 0.55 * r(), x0 = (r() - 0.5) * 0.22, z0 = (r() - 0.5) * 0.22, w = 0.006 + 0.004 * r(), n = p.length / 3, dry = r();
    for (let k = 0; k <= 4; k++) { const t = k / 4, out = lean * t * t, y = tall * (t - 0.28 * lean * t * t), wide = w * (1 - t * 0.92); for (const s of [-1, 1]) { p.push(x0 + Math.cos(a) * out - Math.sin(a) * wide * s, y, z0 + Math.sin(a) * out + Math.cos(a) * wide * s); const c = 0.35 + 0.65 * t; tint.push((0.13 + 0.16 * dry) * c, (0.13 + 0.07 * dry) * c, 0.05 * c, t); } }
    for (let k = 0; k < 4; k++) { const i = n + k * 2; index.push(i, i + 1, i + 3, i, i + 3, i + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 4)); g.setIndex(index); g.computeVertexNormals(); g.attributes.normal.array.forEach((_, i, a) => { if (i % 3 === 1) a[i] = Math.abs(a[i]) + 0.6; });
  const m = new THREE.InstancedMesh(g, leafy(u, 'attribute vec4 tint;', 'vTint = tint.rgb; float a = time * 1.7 + instanceMatrix[ 3 ].x * 0.55 + instanceMatrix[ 3 ].z * 0.4; transformed.x += tint.a * tint.a * ( 0.05 + 0.07 * sin( a ) + 0.02 * sin( a * 3.1 + position.x * 20.0 ) ); transformed.z += tint.a * tint.a * 0.05 * sin( a * 0.7 );'), spots.length), o = new THREE.Object3D();
  spots.forEach(([x, y, z, s], i) => { o.position.set(x, y, z); o.rotation.y = x * 91.7; o.scale.set(s * 1.25, s, s * 1.25); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; return m;
}
// Three crossed sheets that turn to the camera, with flames climbing through them, and sparks above.
function fire(u) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 5; g.setAttribute('which', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3, 4]), 1));
  const flames = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    vertexShader: `attribute float which; varying vec2 q; varying float n; void main() { n = which; q = position.xy; float a = which * 2.4; vec3 c = vec3( ${FIRE[0]} + cos( a ) * 0.09 * step( 0.5, which ), 0.09, ${FIRE[1]} + sin( a ) * 0.09 * step( 0.5, which ) ), side = normalize( vec3( viewMatrix[ 0 ][ 0 ], 0.0, viewMatrix[ 2 ][ 0 ] ) );
      vec3 p = c + side * position.x * 0.26 + vec3( 0.0, position.y * ( 0.62 + 0.10 * sin( a * 3.0 ) ), 0.0 ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
    fragmentShader: `varying vec2 q; varying float n; ${COMMON}
      float tongues( vec2 p ) { return vn( p ) * 0.55 + vn( p * 2.1 + 5.0 ) * 0.3 + vn( p * 4.3 + 9.0 ) * 0.15; }
      void main() { float t = time * 1.9 + n * 17.0; vec2 p = q; p.x += ( tongues( vec2( q.x * 1.6 + n * 9.0, q.y * 2.2 - t ) ) - 0.5 ) * 0.95 * q.y; float body = 1.0 - abs( p.x ) / ( 0.62 * pow( 1.0 - q.y, 0.75 ) * smoothstep( -0.10, 0.16, q.y ) + 1e-3 );
        float f = body * 0.95 + ( tongues( vec2( p.x * 2.6 + n * 4.0, q.y * 2.6 - t * 1.25 ) ) - 0.62 ) * ( 0.9 + 1.6 * q.y ); float a = smoothstep( 0.0, 0.55, f ); if ( a < 0.004 ) discard;
        vec3 c = mix( vec3( 1.0, 0.10, 0.008 ), vec3( 1.0, 0.44, 0.08 ), smoothstep( 0.05, 0.6, f ) ); c = mix( c, vec3( 1.0, 0.78, 0.36 ), smoothstep( 0.5, 1.0, f ) ); gl_FragColor = vec4( c * a * 1.25 * smoothstep( 0.0, 0.10, q.y + 0.02 ), 1.0 );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
  flames.frustumCulled = false; flames.renderOrder = 3;
  const n = 26, s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => (i * 0.618034 * 7.3) % 1), 3));
  const sparks = new THREE.Points(s, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `uniform float time; varying float life; void main() { life = fract( time * ( 0.16 + 0.12 * position.x ) + position.y ); float n = floor( time * ( 0.16 + 0.12 * position.x ) + position.y ); vec3 p = vec3( ${FIRE[0]} + ( position.z - 0.5 ) * 0.2, 0.25, ${FIRE[1]} + ( position.x - 0.5 ) * 0.2 ); p.y += life * 1.7; p.x += sin( life * 7.0 + position.z * 40.0 + n ) * 0.10 * ( 0.3 + life ) + life * 0.25; p.z += cos( life * 6.0 + position.x * 40.0 + n * 2.0 ) * 0.10;
      gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); gl_PointSize = clamp( 9.0 / gl_Position.w, 1.0, 5.0 ) * ( 1.0 - life * 0.6 ); }`,
    fragmentShader: 'varying float life; void main() { float d = length( gl_PointCoord - 0.5 ); gl_FragColor = vec4( vec3( 1.0, 0.36, 0.06 ) * 3.0 * smoothstep( 0.5, 0.0, d ) * pow( 1.0 - life, 1.5 ), 1.0 );\n#include <colorspace_fragment>\n}' }));
  sparks.frustumCulled = false; sparks.renderOrder = 3; return [flames, sparks];
}

export async function build({ renderer, base }) {
  const get = pictures(base, renderer), [data, sky, sand, grain, water, map, normal, light] = await Promise.all([json(`${base}beach.json`), get('sky.webp', { colour: true }), get('sand.webp'), get('grain.webp', { tile: true }), get('sea.webp', { tile: true }), get('things.webp', { colour: true }), get('things-normal.webp'), get('things-light.webp', { colour: true, lod: false })]);
  sky.wrapS = THREE.RepeatWrapping; water.anisotropy = 4;
  const sunColour = new THREE.Color(1, 0.50, 0.20), u = { time: { value: 20 }, seaMap: { value: water }, skyMap: { value: sky }, skyFit: { value: new THREE.Vector2(0.54, 4) }, sunDir: { value: toSun(SUN[1]) }, sunGlow: { value: new THREE.Vector3(9, 5.2, 2.1) }, sunLight: { value: new THREE.Vector3(1, 0.50, 0.20).multiplyScalar(16) }, skyGain: { value: 0.42 },
    feet: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -9, 0, 0.1)) } };
  const group = new THREE.Group(); group.name = 'beach';

  const { x: xs, z: zs, lo, size } = data.land, ys = shorts(data.land.y), p = [], index = []; zs.forEach((z, j) => xs.forEach((x, i) => p.push(x, lo + ys[j * xs.length + i] / 65535 * size, z)));
  // Stored heights are rounded, so the flat part is made exactly flat for her feet.
  for (let i = 0; i < p.length; i += 3) if (p[i + 2] > -5 && p[i + 2] < 7.8 && Math.abs(p[i]) < 9.4) p[i + 1] = 0;
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) { const a = j * xs.length + i, b = a + xs.length; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const land = new THREE.BufferGeometry(); land.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); land.setIndex(index); land.computeVertexNormals();
  const ground = new THREE.Mesh(land, sandMaterial(u, sand, grain)); ground.receiveShadow = true; ground.name = 'sand';

  const things = bakedThings(unpack(data.things), { map, light, normal, top: 4 }), dome = skyDome(u);
  const sun = new THREE.DirectionalLight(sunColour, 16), glow = new THREE.PointLight('#ff8a3c', 5, 9, 1.8), soft = new THREE.DirectionalLight('#ffe9d6', 0.9);
  sun.position.copy(toSun(LIGHT)).multiplyScalar(40); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2.5; Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 8.5, bottom: -2.5, near: 5, far: 75 });
  glow.position.set(FIRE[0], 0.42, FIRE[1]); soft.position.set(-1.8, 1.7, 3.2);
  group.add(ground, sea(u), things, palms(u, data), grass(u, data.grass), dome, ...fire(u), sun, sun.target, soft, soft.target, glow);

  const bounce = new THREE.Mesh(new THREE.CircleGeometry(40, 32).rotateX(-Math.PI / 2).translate(0, -1.4, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.24, 0.165, 0.105) })), environment = skyLight(renderer, dome, [bounce]);
  const still = matchMedia('(prefers-reduced-motion: reduce)'), feet = [['LeftFoot', 0.09], ['RightFoot', 0.09], ['Hips', 0.17], ['LeftLeg', 0.08]], at = new THREE.Vector3();
  return { group, environment, light: 1, background: null, floor: FLOOR, uniforms: u,
    update(dt, _, body) {
      const t = u.time.value = (u.time.value + dt * (still.matches ? 0.25 : 1)) % 3600; glow.intensity = 5 + Math.sin(t * 11) * 0.5 + Math.sin(t * 17.3 + 1) * 0.45 + Math.sin(t * 5.1) * 0.4; glow.position.x = FIRE[0] + Math.sin(t * 7) * 0.02;
      if (body) feet.forEach(([n, r], i) => { at.setFromMatrixPosition(body.bones[n].matrixWorld); u.feet.value[i].set(at.x, at.y, at.z, r); });
    } };
}
