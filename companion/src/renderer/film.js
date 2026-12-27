import * as THREE from 'three';
import { LEVEL } from './quality.js';

// The camera's own character: soft contact shadows where surfaces meet, a glow round bright things, a background that falls out of focus
// when the lens is close to her, filmic colour and a little grain. Falls back to a plain picture on graphics cards that can't do it.
const VERT = 'varying vec2 at; void main() { at = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const DEPTH = `uniform sampler2D depth; uniform vec2 clip; uniform mat4 unproject;
float away( vec2 p ) { float z = texture2D( depth, p ).x; return clip.x * clip.y / ( clip.y - z * ( clip.y - clip.x ) ); } // metres from the lens
vec3 place( vec2 p ) { vec4 q = unproject * vec4( vec3( p, texture2D( depth, p ).x ) * 2.0 - 1.0, 1.0 ); return q.xyz / q.w; }
float noise( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }`;

const SHADE = `varying vec2 at; uniform float reach; uniform vec2 size; ${DEPTH}
void main() {
  vec3 p = place( at ); vec2 px = 1.0 / size; if ( - p.z > 14.0 ) { gl_FragColor = vec4( 1.0 ); return; }
  vec3 r = place( at + vec2( px.x, 0.0 ) ) - p, l = p - place( at - vec2( px.x, 0.0 ) ), u = place( at + vec2( 0.0, px.y ) ) - p, d = p - place( at - vec2( 0.0, px.y ) );
  vec3 n = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( u.z ) < abs( d.z ) ? u : d ) );
  float turn = noise( gl_FragCoord.xy ) * 6.2832, dark = 0.0;
  for ( int i = 0; i < ${LEVEL.folds}; i ++ ) {
    float k = ( float( i ) + 0.5 ) / ${LEVEL.folds}.0, a = turn + float( i ) * 2.39996; float wide = i % 2 == 0 ? 0.016 : 0.055; // creases of the face, and the larger folds and hair
    vec3 q = place( at + vec2( cos( a ), sin( a ) * size.x / size.y ) * sqrt( k ) * min( 0.12, wide * reach / - p.z ) ) - p; float far = length( q );
    dark += max( 0.0, dot( n, q ) / ( far + 1e-5 ) - 0.16 ) * smoothstep( wide * 2.0, wide * 0.4, far );
  }
  gl_FragColor = vec4( vec3( clamp( 1.0 - dark / ${LEVEL.folds}.0 * 2.3, 0.0, 1.0 ) ), 1.0 );
}`;
const BLUR = `varying vec2 at; uniform sampler2D map; uniform vec2 by; uniform float knee;
vec3 get( vec2 p ) { vec3 c = min( texture2D( map, p ).rgb, vec3( 12.0 ) ); float m = max( c.r, max( c.g, c.b ) ); return knee > 0.0 ? c * smoothstep( knee * 0.6, knee * 1.8, m ) : c; }
void main() { vec3 c = get( at ) * 0.196; c += ( get( at + by * 1.41 ) + get( at - by * 1.41 ) ) * 0.297; c += ( get( at + by * 3.29 ) + get( at - by * 3.29 ) ) * 0.0945; c += ( get( at + by * 5.18 ) + get( at - by * 5.18 ) ) * 0.0104; gl_FragColor = vec4( c, 1.0 ); }`;
// With CLEAR defined, everything but her is left see-through, and `ghost` (0 to 1) makes her a hologram.
const PRINT = `varying vec2 at; uniform sampler2D map, shade, glow1, glow2; uniform float ghost, fade; uniform vec2 size; uniform float sharpAt, blur, disc, time, exposure; uniform vec4 look; uniform vec3 use; ${DEPTH}
float loose( float z ) { return clamp( ( z - sharpAt - 0.28 ) / z * blur, 0.0, 1.0 ); } // only what lies behind her blurs
vec3 film( vec3 c ) { // three's ACES fit, with the brightest colours eased toward white rather than orange
  c *= exposure / 0.6; c = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 ) * c;
  c = ( c * ( c + 0.0245786 ) - 0.000090537 ) / ( c * ( 0.983729 * c + 0.4329510 ) + 0.238081 );
  return clamp( mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 ) * c, 0.0, 1.0 );
}
vec3 screenOf( vec3 c ) { return mix( c * 12.92, 1.055 * pow( max( c, 0.0 ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
void main() {
  vec3 c = texture2D( map, at ).rgb; float z = away( at ), own = loose( z ), b = own;
  #ifdef CLEAR
  float cover = clamp( texture2D( map, at ).a, 0.0, 1.0 ); c /= max( cover, 0.004 );
  #endif
  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) b = min( b, loose( away( at + vec2( float( x ), float( y ) ) * 1.5 / size ) ) ); // a fine hair keeps the pixels round it sharp
  if ( own > 0.02 ) {
    float turn = noise( gl_FragCoord.xy ) * 6.2832, sum = 1.0; vec3 all = c;
    for ( int i = 0; i < ${LEVEL.discs}; i ++ ) {
      float k = ( float( i ) + 0.5 ) / ${LEVEL.discs}.0, a = turn + float( i ) * 2.39996; vec2 p = at + vec2( cos( a ) * size.y / size.x, sin( a ) ) * sqrt( k ) * disc * own;
      float w = smoothstep( 0.0, 0.25, loose( away( p ) ) ); vec3 s = min( texture2D( map, p ).rgb, vec3( 6.0 ) ); w *= 1.0 + 0.5 * max( s.r, max( s.g, s.b ) ); all += s * w; sum += w; // bright points bloom into discs
    }
    all /= sum; c = mix( min( c, all ), all, b / own ); // beside a sharp edge keep the dark hair, but not the sharp lights behind it
  }
  float s = 0.0, t = 0.0; vec2 px = 2.0 / size; // smooths the contact shadows without crossing edges
  for ( int y = -1; y <= 2; y ++ ) for ( int x = -1; x <= 2; x ++ ) { vec2 p = at + ( vec2( float( x ), float( y ) ) - 0.5 ) * px; float w = 0.02 + exp( - abs( away( p ) - z ) * 60.0 ); s += texture2D( shade, p ).r * w; t += w; }
  float ao = mix( 1.0, mix( s / t, 1.0, b ), use.x ); c *= mix( vec3( ao ), vec3( 1.0 ), vec3( 0.32, 0.10, 0.06 ) ); // shadow in a crease of skin keeps a little red
  vec3 glow = ( texture2D( glow1, at ).rgb * 0.10 + texture2D( glow2, at ).rgb * 0.09 ) * use.y; c += glow;
  #ifndef CLEAR
  vec2 m = at - 0.5; c *= 1.0 - 0.42 * dot( m, m );
  #endif
  c = screenOf( film( c ) );
  c = mix( vec3( dot( c, vec3( 0.3, 0.6, 0.1 ) ) ), c, look.x ) * vec3( 1.0 + look.z, 1.0, 1.0 - look.z ); // photo styles: colour, contrast, warmth, lifted blacks
  c = clamp( ( c - 0.42 ) * look.y + 0.42, 0.0, 1.0 ) * ( 1.0 - look.w ) + look.w;
  float light = dot( c, vec3( 0.3, 0.6, 0.1 ) ), g = noise( gl_FragCoord.xy + fract( time * 7.13 ) * 517.0 ) + noise( gl_FragCoord.yx + fract( time * 3.71 ) * 331.0 ) - 1.0;
  c += g * 0.022 * use.z * ( 1.0 - light * 0.6 );
  #ifdef CLEAR
  float rim = 0.0, near = 0.0; vec2 one = size.y / 900.0 / size; // light along her outline, inside it and just past it
  for ( int i = 0; i < 12; i ++ ) { float a = float( i ) * 0.5236; vec2 d = vec2( cos( a ), sin( a ) ) * one; rim += 1.0 - texture2D( map, at + d * 3.0 ).a; near += texture2D( map, at + d * 6.0 ).a; }
  rim = clamp( rim / 12.0, 0.0, 1.0 ); near = clamp( near / 12.0, 0.0, 1.0 ) * ( 1.0 - cover );
  vec3 beam = vec3( 0.42, 0.86, 1.0 ); float line = 0.5 + 0.5 * sin( gl_FragCoord.y / size.y * 1450.0 ), sweep = exp( - pow( ( fract( at.y * 0.7 - time / 9.0 ) - 0.5 ) * 26.0, 2.0 ) );
  c = mix( c, vec3( dot( c, vec3( 0.3, 0.6, 0.1 ) ) ) * beam * 1.25, 0.30 * ghost ); c += beam * ( rim * 0.45 + sweep * 0.07 ) * ghost - line * 0.075 * ghost;
  float solid = cover * ( 1.0 - 0.22 * ghost - 0.10 * ghost * line ); vec3 halo = screenOf( film( glow ) ) * ( 1.0 - cover ) + beam * near * 0.22 * ghost;
  vec4 o = vec4( clamp( c, 0.0, 1.0 ) * solid + halo, 0.0 ); o.a = max( solid, max( o.r, max( o.g, o.b ) ) ); // the colour is already multiplied by how solid it is
  gl_FragColor = o * smoothstep( 0.0, max( fade, 0.0001 ), at.y );
  #else
  gl_FragColor = vec4( c, 1.0 );
  #endif
}`;

export class Film {
  constructor(renderer, { clear = false } = {}) {
    this.quality = { contact: LEVEL.contact, glow: true, blur: 1, grain: true, samples: LEVEL.samples }; // the settings screen may change these while running
    this.bright = 1;
    this.renderer = renderer; this.on = renderer.capabilities.isWebGL2 && !!(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    if (!this.on) return;
    const target = (o = {}) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.shot = target({ depthBuffer: true, samples: LEVEL.samples, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.shade = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }); this.a1 = target(); this.b1 = target(); this.a2 = target(); this.b2 = target();
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
    const v = value => ({ value }), eye = { depth: v(this.shot.depthTexture), clip: v(new THREE.Vector2()), unproject: v(new THREE.Matrix4()) }; this.eye = eye;
    this.shading = pass(SHADE, { ...eye, size: v(new THREE.Vector2()), reach: v(1) });
    this.blurring = pass(BLUR, { map: v(null), by: v(new THREE.Vector2()), knee: v(0) });
    this.print = pass(PRINT, { ...eye, map: v(this.shot.texture), shade: v(this.shade.texture), glow1: v(this.a1.texture), glow2: v(this.a2.texture), size: v(new THREE.Vector2()), sharpAt: v(1), blur: v(0), disc: v(0.02), look: v(new THREE.Vector4(1, 1, 0, 0)), time: v(0), exposure: v(1), use: v(new THREE.Vector3()), ghost: v(0), fade: v(0) }); if (clear) this.print.defines = { CLEAR: '' }; this.finish();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.flat = new THREE.Camera(); this.size = new THREE.Vector2(); this.was = '';
  }
  pass(material, to) { this.quad.material = material; this.renderer.setRenderTarget(to); this.renderer.render(this.quad, this.flat); }
  // The look of a photo. With nothing given, the everyday picture.
  finish({ sat = 1, con = 1, warm = 0, fade = 0, blur = 1, light = 1 } = {}) {
    if (!this.on) return; this.soft = blur; this.light = light;
    this.print.uniforms.look.value.set(sat, con, warm, fade); this.print.uniforms.disc.value = 0.02 * Math.max(1, blur * 0.8);
  }
  // focus: metres from the lens to her face
  render(scene, camera, focus = 2) {
    const r = this.renderer, q = this.quality; if (!this.on) { const was = r.toneMappingExposure; r.toneMappingExposure = was * this.bright; r.render(scene, camera); r.toneMappingExposure = was; return; }
    const { x: w, y: h } = r.getDrawingBufferSize(this.size), part = n => [Math.max(1, Math.round(w / n)), Math.max(1, Math.round(h / n))];
    if (this.was !== `${w}x${h}`) { this.was = `${w}x${h}`; this.shot.setSize(w, h); this.shade.setSize(...part(2)); for (const t of [this.a1, this.b1]) t.setSize(...part(4)); for (const t of [this.a2, this.b2]) t.setSize(...part(12)); }
    if (this.shot.samples !== q.samples) { this.shot.samples = q.samples; this.shot.dispose(); }
    r.setRenderTarget(this.shot); r.render(scene, camera);
    const p = this.print.uniforms; this.eye.clip.value.set(camera.near, camera.far); this.eye.unproject.value.copy(camera.projectionMatrixInverse);
    this.shading.uniforms.size.value.set(...part(2)); this.shading.uniforms.reach.value = camera.projectionMatrix.elements[0] / 2; if (q.contact) this.pass(this.shading, this.shade);
    const soften = (from, to, dx, dy, knee = 0) => { const u = this.blurring.uniforms; u.map.value = from.texture; u.by.value.set(dx / to.width, dy / to.height); u.knee.value = knee; this.pass(this.blurring, to); };
    if (q.glow) { soften(this.shot, this.b1, 1, 0, 0.9); soften(this.b1, this.a1, 0, 1); soften(this.a1, this.b2, 1, 0); soften(this.b2, this.a2, 0, 1); soften(this.a2, this.b2, 2.2, 0); soften(this.b2, this.a2, 0, 2.2); }
    p.use.value.set(+q.contact, +q.glow, +q.grain);
    p.size.value.set(w, h); p.sharpAt.value = focus; p.blur.value = Math.min(1.1, 1.0 / Math.max(0.3, focus)) * this.soft * q.blur * (this.deep ?? 1); p.time.value = (p.time.value + 0.0167) % 60; p.exposure.value = r.toneMappingExposure * this.light * this.bright;
    this.pass(this.print, null);
  }
}
