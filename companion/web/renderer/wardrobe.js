import * as THREE from 'three';
import { skin } from './skin.js';

// Her other clothes. The jacket she arrives in is part of her model; everything else is loaded when she first puts it on, and is made by wardrobe/build.py.
// `file` is the shape and `look` its colours, so two outfits can share a shape. Prices and names for the store are in web/goods.js.
const SNEAKERS = { color: '#ffffff' }, BOOTS = { color: '#ffffff', rough: 0.5 };
export const OUTFITS = {
  brocade: { name: 'Brocade jacket' },
  crop_shorts: { name: 'Crop top and shorts', file: 'crop', look: { crop: { color: '#efe9df' }, shorts: { color: '#6f93b8', weft: '#d6dde2', thread: '#c79a5a' }, sneakers: SNEAKERS } },
  tee_jeans: { name: 'T-shirt and jeans', file: 'tee', look: { tee: { color: '#dcdbd6' }, jeans: { color: '#33496b', weft: '#a9b4c0', thread: '#b98a4a' }, sneakers: SNEAKERS } },
  lounge: { name: 'Sweatshirt and joggers', file: 'lounge', look: { sweater: { color: '#8d8f94', fabric: 'jersey' }, joggers: { color: '#7f8186' }, sneakers: SNEAKERS } },
  sweater: { name: 'Knit sweater', file: 'sweater', look: { sweater: { color: '#d9cbb4' }, jeans: { color: '#1b1d24', weft: '#3a3d46', thread: '#22242b', wear: 0.4 }, boots: BOOTS } },
  bomber: { name: 'Neon bomber', file: 'bomber', look: { bomber: { color: '#262a36', trim: '#12141a', glow: '#ff2f8e', zip: true }, jeans: { color: '#15161b', weft: '#33353d', thread: '#1c1d23', wear: 0.3 }, boots: BOOTS } },
  dress: { name: 'Evening dress', file: 'dress', look: { dress: { color: '#0f4a3d' }, liner: { color: '#0f4a3d' }, heels: BOOTS } },
  reward_crop_top: { name: 'Striped crop top', file: 'crop', look: { crop: { color: '#15161b', stripe: '#ff2f8e', every: 0.045, wide: 0.12 }, shorts: { color: '#1b1d24', weft: '#3a3d46', thread: '#22242b', wear: 0.4 }, sneakers: SNEAKERS } },
  traveller: { name: 'Travelling clothes', file: 'traveller', look: { breeches: { color: '#6b5640' }, gaiters: { color: '#4b2d1a' }, tunic: { color: '#cfc3a6' }, jerkin: { color: '#5a3a24', weft: '#8a6442', wear: 0.5, coat: 0.1, laced: [1.06, 1.268] }, belt: { color: '#2a180e', buckle: 1.018 }, cowl: { color: '#33452f' }, boots: { color: '#a8764e', rough: 0.55 } } },
};
export const FIRST = 'brocade';
// The user's own character wears the same cut in other colours, over what they came in.
const YOURS = { traveller: { breeches: { color: '#54463a' }, gaiters: { color: '#2f1e14' }, tunic: { color: '#8f8a78' }, jerkin: { color: '#3a2a1e', weft: '#6a4e36', wear: 0.5, coat: 0.1, laced: [1.06, 1.30] }, belt: { color: '#5b3820', buckle: 1.018 }, cowl: { color: '#5a2420' } } };
const HERS = /^(brocade|buttons|trousers|hands)$/; // the parts of her model that another outfit replaces

// ---- cloth ----
// How big one repeat of each fabric is, in metres, and how it takes the light. `band` is what the finished edges are: a stitched fold or a ribbed strip.
const FABRIC = {
  jersey: { size: 0.04, bump: 0.55, sheen: 0.5, band: 'rib' }, rib: { size: 0.04, bump: 0.9, sheen: 0.45, band: 'fold' }, knit: { size: 0.06, bump: 1.2, sheen: 0.7, band: 'rib' }, denim: { size: 0.03, bump: 0.7, sheen: 0.12, band: 'fold', felled: 1 },
  leather: { size: 0.05, bump: 0.7, sheen: 0, band: 'fold', coat: 0.35 }, nylon: { size: 0.04, bump: 0.5, sheen: 0.1, band: 'rib' }, satin: { size: 0.04, bump: 0.3, sheen: 0.6, band: 'fold' },
};
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error(`three.js changed: ${from}`); return text.replace(from, to); };
function cloth(kind, pics, o = {}) {
  const f = FABRIC[kind], m = new THREE.MeshPhysicalMaterial({ map: pics.map, normalMap: pics.normal, normalScale: new THREE.Vector2(f.bump, -f.bump), side: THREE.DoubleSide, roughness: 1, metalness: 0, specularIntensity: f.coat ? 0.8 : 0.35, envMapIntensity: 0.9,
    sheen: f.sheen, sheenRoughness: 0.5, sheenColor: new THREE.Color(o.color ?? '#fff').lerp(new THREE.Color('#fff'), 0.45), clearcoat: o.coat ?? f.coat ?? 0, clearcoatRoughness: 0.45 });
  const C = c => ({ value: new THREE.Color(c) });
  const u = { tint: C(o.color ?? '#ffffff'), weft: C(o.weft ?? o.color ?? '#ffffff'), thread: C(o.thread ?? o.color ?? '#ffffff'), trimTint: C(o.trim ?? o.color ?? '#ffffff'), glow: C(o.glow ?? '#000000'), stripe: C(o.stripe ?? '#000000'), stripes: { value: new THREE.Vector2(o.stripe ? o.every ?? 0.03 : 0, o.wide ?? 0.35) }, wear: { value: o.wear ?? (f.felled ? 1 : 0) }, zip: { value: o.zip ? 1 : 0 }, buckle: { value: o.buckle ?? -1 }, laced: { value: new THREE.Vector2(...(o.laced ?? [0, 0])) } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nattribute vec2 edge; varying vec2 vEdge; varying vec2 vCloth; varying vec3 vCut;'), '#include <uv_vertex>', '#include <uv_vertex>\nvEdge = edge; vCloth = uv; vCut = position;');
    let g = swap(s.fragmentShader, '#include <common>', `#include <common>
      varying vec2 vEdge; varying vec2 vCloth; varying vec3 vCut; uniform vec3 tint, weft, thread, trimTint, glow, stripe; uniform vec2 stripes; uniform float wear, zip, buckle; uniform vec2 laced; float clothRough; float clothHigh; float clothGlow; float clothMetal;
      float line( float d, float w ) { float a = fwidth( d ) * 0.7 + 1e-6; return 1.0 - smoothstep( w - a, w + a, abs( d ) ); }
      float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
      float blot( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      float seg( vec2 p, vec2 a, vec2 b ) { vec2 q = p - a, d = b - a; return length( q - d * clamp( dot( q, d ) / dot( d, d ), 0.0, 1.0 ) ); }
      // How far a point is from the pocket edges and the fly, measured on the flat pattern. x: the sewn edge, y: inside a back pocket.
      vec2 pockets( vec3 p, vec3 n ) {
        vec2 q = vec2( abs( p.x ), p.y ); float d = 1.0, inside = 0.0;
        if ( p.z > 0.0 ) { vec2 c = vec2( 0.158, 1.028 ); float r = length( ( q - c ) * vec2( 1.0, 1.05 ) ); if ( q.x < 0.150 ) d = abs( r - 0.078 ); if ( q.y > 0.935 ) d = min( d, max( abs( p.x ), 0.0 ) ); if ( p.x > 0.0 ) d = min( d, p.y > 0.950 ? abs( p.x - 0.026 ) : abs( length( ( vec2( p.x, p.y ) - vec2( 0.0, 0.950 ) ) * vec2( 1.0, 1.0 ) ) - 0.026 ) ); else if ( q.y <= 0.935 ) d = min( d, abs( p.x ) ); if ( p.x > 0.0 && q.y <= 0.935 ) d = min( d, abs( p.x ) ); }
        else { vec2 c = q - vec2( 0.078, 0.925 ); float low = -0.062 - 0.014 * ( 1.0 - abs( c.x ) / 0.056 ); float box = max( abs( c.x ) - 0.056 + ( 0.05 - c.y ) * 0.06, max( c.y - 0.062, low - c.y ) ); d = min( abs( box ), abs( p.x ) ); d = min( d, abs( p.y - 0.997 - 0.35 * abs( p.x ) * 0.5 ) ); inside = step( box, 0.0 ); }
        return vec2( d, inside );
      }
      vec3 dent( vec3 p, vec3 n, float h, float face ) { vec3 x = dFdx( p ), y = dFdy( p ), a = cross( y, n ), b = cross( n, x ); float d = dot( x, a ) * face; if ( abs( d ) < 1e-14 ) return n; vec3 g = sign( d ) * ( dFdx( h ) * a + dFdy( h ) * b ); return normalize( abs( d ) * n - g ); }`);
    g = swap(g, '#include <map_fragment>', `
      vec4 weave = texture2D( map, vMapUv ); float t = vEdge.x * 4.0, seam = vEdge.y * 0.06; clothRough = weave.g; clothHigh = 0.0; clothGlow = 0.0;
      vec3 body = ${kind === 'denim' ? 'mix( weft, tint, weave.b )' : 'tint'};
      if ( stripes.x > 0.0 ) { float q = abs( fract( vCut.y / stripes.x ) - 0.5 ) * 2.0, a = fwidth( vCut.y / stripes.x ) * 2.0; body = mix( body, stripe, 1.0 - smoothstep( stripes.y - a, stripes.y + a, q ) ); }
      float band = 1.0 - smoothstep( 0.98, 1.0, t ); body = mix( body, trimTint, band );
      float near = 1.0 - smoothstep( 0.0002, 0.0007, fwidth( vCloth.x ) + fwidth( vCloth.y ) ); // fine stitches only where there are pixels to draw them
      float stitchUp = 0.0;
      ${f.band === 'rib' ? `float ribs = 0.5 + 0.5 * cos( vCloth.x * 6.2832 / 0.0032 ); clothHigh += band * ribs * 0.0005 * near; body *= mix( 1.0, 0.72 + 0.28 * mix( 0.6, ribs, near ), band ); clothHigh -= 0.0009 * exp( - pow( ( t - 1.0 ) / 0.07, 2.0 ) ); body *= 1.0 - 0.30 * exp( - pow( ( t - 1.0 ) / 0.06, 2.0 ) );`
        : `float dash = smoothstep( 0.12, 0.22, abs( fract( ( vCloth.x + vCloth.y ) / 0.0030 ) - 0.5 ) ); stitchUp = line( t - 0.86, 0.030 ) * mix( 0.7, 1.0 - dash * 0.9, near ); clothHigh += band * 0.0005 - 0.0006 * line( t - 0.86, 0.06 ) + 0.0004 * blot( vec2( ( vCloth.x + vCloth.y ) * 160.0, t * 3.0 ) ) * band; body *= 1.0 - 0.22 * exp( - pow( ( t - 1.02 ) / 0.07, 2.0 ) );`}
      float open_ = smoothstep( 1.0, 1.15, t );
      ${f.felled ? 'vec2 cut_ = pockets( vCut, vec3( 0.0 ) ); seam = min( seam, vCut.y < 0.70 ? 1.0 : cut_.x ); clothHigh += open_ * cut_.y * 0.0010;' : ''}
      ${f.felled ? `float dash2 = smoothstep( 0.12, 0.22, abs( fract( vCloth.y / 0.0030 ) - 0.5 ) ); stitchUp = max( stitchUp, open_ * max( line( seam - 0.0030, 0.00055 ), line( seam - 0.0085, 0.00055 ) ) * mix( 0.7, 1.0 - dash2 * 0.9, near ) ); clothHigh += open_ * ( 0.0007 * ( 1.0 - smoothstep( 0.0095, 0.0110, seam ) ) + 0.0006 * ( blot( vec2( vCloth.y * 140.0, 1.0 ) ) - 0.5 ) * exp( - seam / 0.012 ) );` : ''}
      clothHigh -= open_ * 0.0008 * exp( - pow( seam / 0.0014, 2.0 ) ); body *= 1.0 - 0.38 * open_ * exp( - pow( seam / 0.0013, 2.0 ) );
      float pale = wear * ( 0.55 * exp( - pow( ( t - 0.02 ) / 0.10, 2.0 ) ) + 0.35 * exp( - pow( ( t - 1.0 ) / 0.10, 2.0 ) ) + 0.30 * open_ * exp( - pow( ( seam - 0.010 ) / 0.0022, 2.0 ) ) ) * ( 0.4 + 0.6 * blot( vCloth * 220.0 ) ) + wear * 0.55 * ( blot( vCloth * vec2( 9.0, 5.0 ) ) * 0.6 + blot( vCloth * vec2( 31.0, 17.0 ) ) * 0.4 - 0.42 );
      body = mix( body, weft, clamp( pale, 0.0, 0.7 ) ) * ( 1.0 + min( 0.0, pale ) );
      body = mix( body * weave.r * 1.1, thread * ( 0.75 + 0.25 * near ), clamp( stitchUp, 0.0, 1.0 ) ); clothHigh += stitchUp * 0.0004;
      clothGlow = line( t - 1.12, 0.05 );
      clothMetal = 0.0;
      ${f.felled ? `{ float loops = 1.0; vec2 w = vec2( abs( vCut.x ), vCut.y - 1.026 ); loops = min( abs( w.x - 0.072 ), vCut.z < 0.0 ? w.x : 1.0 ) - 0.0055; if ( t < 1.25 && vCut.y > 0.95 && loops < 0.0045 ) { float on = smoothstep( 0.0006, 0.0, loops ); clothHigh += on * 0.0022; body *= 1.0 - 0.45 * smoothstep( 0.0040, 0.0, loops ) * ( 1.0 - on ); body = mix( body, thread, on * line( loops + 0.0022, 0.0004 ) * 0.7 ); }
      float button = length( vec2( vCut.x, vCut.y - 1.028 ) ) - 0.0085; if ( vCut.z > 0.0 && button < 0.0 ) { body = vec3( 0.62, 0.47, 0.28 ); clothMetal = 1.0; clothRough = 0.34; clothHigh += 0.0022 * sqrt( clamp( - button / 0.0085, 0.0, 1.0 ) ) - 0.0007 * line( button + 0.0035, 0.0006 ); } }` : ''}
      if ( zip > 0.5 && vCut.z > 0.0 && abs( vCut.x ) < 0.016 ) { float x = abs( vCut.x ), tooth = step( 0.5, fract( vCut.y / 0.0034 + step( 0.0, vCut.x ) * 0.5 ) ); float teeth = 1.0 - smoothstep( 0.0034, 0.0040, x ); body = mix( body, mix( vec3( 0.03 ), vec3( 0.62, 0.62, 0.66 ), tooth ), teeth ); clothMetal = max( clothMetal, teeth * tooth ); clothRough = mix( clothRough, 0.32, teeth ); clothHigh += teeth * tooth * 0.0010 - 0.0012 * line( x - 0.0050, 0.0008 ) - 0.0008 * line( x - 0.0135, 0.0006 ); body *= 1.0 - 0.5 * line( x - 0.0050, 0.0008 ); }
      if ( vCut.z > 0.0 && vCut.y > laced.x && vCut.y < laced.y && abs( vCut.x ) < 0.034 ) { // a front laced through two rows of eyelets
        float x = abs( vCut.x ), k = ( vCut.y - laced.x ) / 0.030, up = abs( fract( k ) - 0.5 ) * 2.0, cord = min( abs( x - 0.022 * up ), abs( x - 0.022 * ( 1.0 - up ) ) ), on = smoothstep( 0.0024, 0.0014, cord ) * step( x, 0.023 ), slit = smoothstep( 0.0050, 0.0030, x ), eye = length( vec2( x - 0.022, ( fract( k * 1.0 + 0.5 ) - 0.5 ) * 0.030 ) );
        body *= 1.0 - 0.75 * slit; clothHigh -= slit * 0.0015; body = mix( body, vec3( 0.52, 0.40, 0.24 ), max( on, smoothstep( 0.0040, 0.0032, eye ) ) ); clothHigh += on * 0.0016;
      }
      if ( buckle > 0.0 && vCut.z > 0.0 ) { vec2 q = abs( vec2( vCut.x, vCut.y - buckle ) ) - vec2( 0.026, 0.021 ); float frame_ = abs( max( q.x, q.y ) + 0.003 ), pin = max( abs( vCut.y - buckle ) - 0.0022, max( vCut.x - 0.026, - 0.004 - vCut.x ) ), on = max( smoothstep( 0.0042, 0.0034, frame_ ), smoothstep( 0.0004, -0.0004, pin ) ); body = mix( body, vec3( 0.55, 0.40, 0.20 ), on ); clothMetal = max( clothMetal, on ); clothRough = mix( clothRough, 0.32, on ); clothHigh += on * 0.002; }
      if ( ! gl_FrontFacing ) body *= 0.45;
      diffuseColor.rgb = body;`);
    g = swap(g, '#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( clothRough, 0.08, 1.0 );');
    g = swap(g, '#include <metalnessmap_fragment>', 'float metalnessFactor = clothMetal;');
    g = swap(g, '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = dent( - vViewPosition, normal, clothHigh, faceDirection );');
    g = swap(g, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow * clothGlow * 1.6;');
    s.fragmentShader = g;
  };
  m.customProgramCacheKey = () => `cloth-${kind}`; return m;
}

// ---- wearing it ----
const TYPES = { uint8: Uint8Array, int8: Int8Array, uint16: Uint16Array, uint32: Uint32Array };
export class Wardrobe {
  /** @param model her loaded model, already dressed by look.js */
  // shapes: where the clothes cut to this body are, when that isn't beside the pictures. you: man or woman, when the model is the user's own character
  constructor(model, renderer, { base = 'wardrobe/', shapes = base, you = null } = {}) {
    this.you = you; this.model = model; this.base = base; this.shapes = shapes; this.sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy()); this.files = new Map(); this.pics = new Map(); this.worn = FIRST; this.asked = 0; this.on = []; this.hers = [];
    model.traverse(o => { if (o.isSkinnedMesh && o.material.name === (you ? 'body' : 'skin')) this.face = o; if (o.isMesh && HERS.test(o.material.name)) this.hers.push(o); if (o.isMesh && o.material.name === 'hands') this.body = o; });
    this.whole = { skin: this.face.geometry.index, hands: this.body?.geometry.index }; // the parts of her that show beside the jacket
    if (you) { // their own shoes turn to dark leather under tall boots
      const m = this.face.material, on = m.userData.shoes = { value: 0 }; m.onBeforeCompile = s => { s.uniforms.shoes = on; s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nvarying float vFoot;'), '#include <begin_vertex>', '#include <begin_vertex>\nvFoot = position.y;'); s.fragmentShader = swap(swap(s.fragmentShader, '#include <common>', '#include <common>\nuniform float shoes; varying float vFoot;'), '#include <map_fragment>', '#include <map_fragment>\n{ float g = dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.105, 0.052, 0.028 ) * ( 0.35 + 3.0 * g ), shoes * step( vFoot, 0.2 ) ); }'); };
    }
  }
  picture(name, colour = false) {
    if (!this.pics.has(name)) this.pics.set(name, new THREE.TextureLoader().loadAsync(`${this.base}${name}.webp`).then(t => { t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.sharp; if (colour) t.colorSpace = THREE.SRGBColorSpace; return t; }).catch(e => { this.pics.delete(name); throw e; }));
    return this.pics.get(name);
  }
  shape(file) {
    if (!this.files.has(file)) this.files.set(file, fetch(`${this.shapes}${file}.json`).then(r => { if (!r.ok) throw new Error(`${file}: ${r.status}`); return r.json(); }).then(j => this.read(j)).catch(e => { this.files.delete(file); throw e; }));
    return this.files.get(file);
  }
  read(j) {
    const raw = atob(j.data), all = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) all[i] = raw.charCodeAt(i);
    const get = ([at, n, type]) => new TYPES[type](all.buffer, at, n), bones = j.bones.map(n => this.face.skeleton.bones.findIndex(b => b.name === n));
    const shown = j.shown && Object.fromEntries(Object.entries(j.shown).map(([k, v]) => [k, new THREE.BufferAttribute(get(v), 1)]));
    const parts = j.parts.map(p => {
      const g = new THREE.BufferGeometry(), P = get(p.position), n = P.length / 3, pos = new Float32Array(n * 3), U = get(p.uv), uv = new Float32Array(n * 2), J = get(p.joints).map(i => bones[i]);
      for (let i = 0; i < n * 3; i++) pos[i] = p.at[i % 3] + P[i] / 65535 * p.size; for (let i = 0; i < n * 2; i++) uv[i] = p.uvAt[i % 2] + U[i] / 65535 * p.uvSize;
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(get(p.normal), 4, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(get(p.weights), 4, true));
      if (p.edge) g.setAttribute('edge', new THREE.BufferAttribute(get(p.edge), 2, true));
      if (p.color) { const c = get(p.color), f = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) f[i * 3 + k] = c[i * 4 + k] / 255 * p.colorSize; g.setAttribute('color', new THREE.BufferAttribute(f, 3)); }
      g.setIndex(new THREE.BufferAttribute(get(p.index), 1)); return { name: p.name, fabric: p.fabric, marks: p.marks, geometry: g };
    });
    return Object.assign(parts, { shown, covers: j.covers });
  }
  // Leaves out the faces of the user's own clothes that lie under something else.
  cover(faces) {
    this.face.material.userData.shoes.value = faces ? 1 : 0;
    const g = this.face.geometry, all = this.whole.skin; if (!faces) { g.setIndex(all); return; }
    const under = new Set(faces), left = []; for (let i = 0; i < all.count / 3; i++) if (!under.has(i)) left.push(all.getX(i * 3), all.getX(i * 3 + 1), all.getX(i * 3 + 2)); g.setIndex(left);
  }
  async material(part, look) {
    if (part.fabric === 'skin') { const [map, normalMap] = await Promise.all([this.picture(part.name, true), this.picture(`${part.name}_normal`)]), m = skin({ map, normalMap }); m.vertexColors = true; return m; }
    if (part.fabric === 'shoe') { const [map, normalMap] = await Promise.all([this.picture(part.name, true), this.picture(`${part.name}_normal`)]); return new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(1, -1), roughness: look?.rough ?? 0.6, color: look?.color ?? '#ffffff', side: THREE.DoubleSide }); }
    const kind = look?.fabric ?? part.fabric, [map, normal] = await Promise.all([this.picture(kind), this.picture(`${kind}_normal`)]), r = 1 / FABRIC[kind].size; map.repeat.set(r, r); normal.repeat.set(r, r); return cloth(kind, { map, normal }, { ...look, ...part.marks }); // marks: heights that differ on another body
  }
  /** Changes her clothes. Everything is ready before anything is swapped, so one outfit is replaced by the next within a single frame. False if a later choice overtook this one. */
  async wear(id) {
    const o = this.you ? YOURS[id] ? { file: `${id}-${this.you}`, look: YOURS[id] } : {} : OUTFITS[id] ?? OUTFITS[FIRST], ask = ++this.asked; let next = [], covers = null, shown = null;
    if (o.file) {
      const parts = await this.shape(o.file); ({ covers, shown } = parts); const made = await Promise.all(parts.map(p => this.material(p, o.look[p.name])));
      next = parts.map((p, i) => { const s = new THREE.SkinnedMesh(p.geometry, made[i]); s.name = `worn-${p.name}`; s.frustumCulled = false; s.castShadow = s.receiveShadow = true; return s; });
    }
    if (o.file && this.ready) await this.ready(next); // the graphics card gets it first, so that changing doesn't stop the picture
    if (ask !== this.asked) { next.forEach(s => s.material.dispose()); return false; }
    for (const s of this.on) { s.removeFromParent(); s.material.dispose(); }
    for (const s of next) { this.face.parent.add(s); s.bind(this.face.skeleton, this.face.bindMatrix); }
    // A body with bare skin of its own keeps it: the outfit says which faces are in sight. Otherwise the outfit brings the skin.
    for (const h of this.hers) h.visible = !o.file || (!!shown && h === this.body);
    if (this.you) this.cover(covers);
    else { this.face.geometry.setIndex((this.face.material.userData.whole ? null : shown?.skin) ?? this.whole.skin); this.body?.geometry.setIndex(shown?.hands ?? this.whole.hands); }
    if (this.small) for (const f of this.files.keys()) if (f !== o.file) { this.files.get(f).then(ps => ps.forEach(p => p.geometry.dispose()), () => {}); this.files.delete(f); } // phones keep one at a time
    this.on = next; this.worn = o.file ? id : FIRST; return true;
  }
}
