import * as THREE from 'three';

// How light behaves on her skin, eyes and hair. Each function takes the pictures from the model and returns a three.js material.
const LIGHT = THREE.ShaderChunk.lights_physical_pars_fragment;
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error(`three.js changed: ${from}`); return text.replace(from, to); };

// ---- skin ----
// Light passes a little way into skin. Red travels furthest, so it sees a smoother surface and creeps past the edge of shadows; blue stays put and shows every pore.
// Lights behind her only graze the face; the loose hair that would block most of that is too fine to cast it, so it is held back here.
const SKIN_LIGHT = swap(LIGHT, 'vec3 irradiance = dotNL * directLight.color;', `vec3 irradiance = dotNL * directLight.color;
  float graze = mix( 0.22, 1.0, smoothstep( -0.85, 0.0, dot( directLight.direction, geometryViewDir ) ) ); irradiance *= graze;
  vec3 seen = vec3( dot( normalize( mix( geometryNormal, skinSmooth, 0.85 ) ), directLight.direction ), dot( normalize( mix( geometryNormal, skinSmooth, 0.55 ) ), directLight.direction ), dot( normalize( mix( geometryNormal, skinSmooth, 0.30 ) ), directLight.direction ) );
  vec3 creep = mix( vec3( 0.30, 0.11, 0.06 ), vec3( 0.10, 0.08, 0.07 ), skinInside );
  vec3 skinIrradiance = saturate( ( seen + creep ) / ( ( 1.0 + creep ) * ( 1.0 + creep ) ) ) * directLight.color * graze;`)
  .replace(/reflectedLight\.directDiffuse \+= irradiance \* BRDF_Lambert/g, 'reflectedLight.directDiffuse += skinIrradiance * BRDF_Lambert');

export function skin(o) {
  const face = !!o.close, m = new THREE.MeshPhysicalMaterial({
    map: o.map, normalMap: o.normalMap, normalScale: new THREE.Vector2(0.75, -0.75), color: new THREE.Color(1.03, 1.0, 1.0), roughness: 0.55, specularIntensity: 0.6,
    clearcoat: 0.09, clearcoatRoughness: 0.34, sheen: 0.12, sheenRoughness: 0.45, sheenColor: new THREE.Color('#ffd9c4'), // skin oil, and the fine down that catches light at the edges
  });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { poreMap: { value: poreTexture() }, closeMap: { value: o.close ?? null }, fineMap: { value: o.fine ?? null } });
    let f = s.fragmentShader;
    f = swap(f, '#include <common>', `#include <common>
      uniform sampler2D poreMap, closeMap, fineMap; vec3 skinSmooth; vec3 skinFine; float skinNear; float skinInside = 0.0;`);
    // The close-up pictures cover the front of the face, and fade into the base picture round it.
    f = swap(f, '#include <map_fragment>', `#include <map_fragment>
      skinFine = vec3( texture2D( poreMap, vMapUv * ${face ? '30.0' : '18.0'} ).xy * 2.0 - 1.0, 0.0 ); skinFine.z = 0.5 - 0.18 * length( skinFine.xy ); skinFine.xy *= 0.5; skinNear = 0.0;
      ${face ? `vec2 at = ( vMapUv * 2048.0 - vec2( 655.0, 389.0 ) ) / 738.0; vec2 rim = min( at, 1.0 - at ); skinNear = smoothstep( 0.0, 0.10, min( rim.x, rim.y ) );
      vec3 closeUp = texture2D( closeMap, at ).rgb, fineUp = texture2D( fineMap, at ).rgb;
      diffuseColor.rgb = mix( diffuseColor.rgb, diffuse * closeUp, skinNear ); skinFine = mix( skinFine, vec3( fineUp.xy * 2.0 - 1.0, fineUp.z ), skinNear );
      if ( vMapUv.x < 0.225 && vMapUv.y > 0.59 ) { // Teeth are ivory whatever the light. The blurred picture tells a gap between teeth from the gum round them.
        float pale = smoothstep( 0.07, 0.17, texture2D( map, vMapUv, 2.5 ).g ), tone = dot( diffuseColor.rgb, vec3( 0.25, 0.6, 0.15 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb * vec3( 3.2, 2.0, 2.0 ) + vec3( 0.05, 0.012, 0.014 ), vec3( 1.08, 1.0, 0.88 ) * ( 0.10 + tone * 0.95 ), pale ); skinFine = vec3( 0.0, 0.0, 0.2 ); skinInside = 1.0; } // inside the mouth: wet, and red enough to survive the dark` : ''}`);
    f = swap(f, '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor + ( skinFine.z - 0.5 ) * 0.75, 0.24, 0.9 );');
    f = swap(f, '#include <normal_fragment_maps>', `skinSmooth = normal;
      #include <normal_fragment_maps>
      skinSmooth = normalize( mix( skinSmooth, normal, 0.6 ) );
      normal = normalize( normal + ( tbn[ 0 ] * skinFine.x - tbn[ 1 ] * skinFine.y ) * ${face ? '0.55' : '0.4'} );`);
    f = swap(f, '#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nclearcoatNormal = normal;');
    f = swap(f, '#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 1.0 - 0.92 * skinInside; clearcoatSpecularIndirect *= 1.0 - 0.92 * skinInside; sheenSpecularIndirect *= 1.0 - skinInside;'); // no room to reflect in there
    s.fragmentShader = swap(f, '#include <lights_physical_pars_fragment>', SKIN_LIGHT);
  };
  m.customProgramCacheKey = () => `skin-${face}`; return m;
}
// The skin of a face from the character creator (maker.js). Its pictures hold only how skin varies, so every colour here can change while you watch.
// The first square of the layout is the face; everything past it (ears' backs, neck, chest) is plain skin with pores.
export function madeSkin(o, colours) {
  const m = new THREE.MeshPhysicalMaterial({ map: o.map, normalMap: o.fine, roughness: 0.52, specularIntensity: 0.6, clearcoat: 0.09, clearcoatRoughness: 0.34, sheen: 0.10, sheenRoughness: 0.45, sheenColor: new THREE.Color('#ffd9c4') });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, colours, { poreMap: { value: poreTexture() }, marks: { value: o.marks } });
    s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vRest;'), '#include <uv_vertex>', '#include <uv_vertex>\nvRest = position;');
    let f = s.fragmentShader;
    f = swap(f, '#include <common>', `#include <common>
      uniform sampler2D poreMap, marks; uniform vec3 tone, lipTone, browTone, lidTone, cheekTone; uniform vec4 browShape; uniform float freckles, gloss, liner, contrast, tied, lipstick; varying vec3 vRest;
      vec3 skinSmooth; vec3 skinFine; const float skinInside = 0.0; float lipsHere;
      float dab( vec2 p, vec2 c, vec2 r ) { p.x = abs( p.x - 0.5 ); vec2 d = ( p - vec2( 0.5 - c.x, c.y ) ) / r; return exp( - dot( d, d ) ); }`);
    f = swap(f, '#include <map_fragment>', `
      vec2 at = vMapUv; float onFace = step( at.x, 1.0 ) * step( at.y, 1.0 ) * step( 0.0, at.y );
      // Brows, in the photograph itself: x lifts them, y arches them, z thickens, w is how dense they are. The picture is read from a little further down or up.
      float bx = clamp( ( abs( at.x - 0.5 ) - 0.038 ) / 0.265, 0.0, 1.0 ), browZone = smoothstep( 0.755, 0.785, at.y ) * smoothstep( 0.865, 0.830, at.y ) * smoothstep( 0.335, 0.295, abs( at.x - 0.5 ) );
      float mid = 0.800 + 0.008 * smoothstep( 0.0, 0.7, bx ); vec2 b = at; b.y += browZone * ( 0.0085 * ( 1.0 - smoothstep( 0.0, 0.45, bx ) ) - 0.004 * smoothstep( 0.55, 1.0, bx ) ); b.y -= browZone * ( browShape.x + browShape.y * ( 1.0 - pow( ( bx - 0.55 ) / 0.55, 2.0 ) ) ); b.y = mix( b.y, mid + ( b.y - mid ) / browShape.z, browZone );
      vec3 vary = mix( vec3( 1.0 ), texture2D( map, b ).rgb * 2.0, onFace ); float shade = dot( vary, vec3( 0.35, 0.5, 0.15 ) );
      vec3 mark = texture2D( marks, at ).rgb * onFace; lipsHere = mark.r; float brow = browZone * smoothstep( 0.62, 0.22, shade ); vary = mix( vary, 1.0 + ( vary - 1.0 ) * contrast, 1.0 - max( brow, lipsHere ) );
      vec3 c = tone * vary;
      c *= mix( vec3( 1.0 ), vec3( 0.62, 0.43, 0.33 ), mark.b * freckles );
      c = mix( c, c * cheekTone, 0.9 * onFace * dab( at, vec2( 0.265, 0.625 ), vec2( 0.10, 0.075 ) ) );
      float lid = dab( at, vec2( 0.352, 0.738 ), vec2( 0.075, 0.026 ) ) * onFace; c = mix( c, c * lidTone, lid );
      float edge = onFace * dab( at, vec2( 0.350, 0.7205 ), vec2( 0.064, 0.0065 ) ); c *= 1.0 - liner * 0.85 * smoothstep( 0.25, 0.75, edge );
      c = mix( c, lipTone * mix( 1.0, min( shade * 1.5, 1.35 ), 0.75 ), lipsHere * lipstick );
      c = mix( c, mix( tone, browTone, clamp( browShape.w, 0.0, 1.0 ) ) * ( 0.55 + 1.2 * shade ), brow * 0.6 );
      // Under the hair the scalp takes the hair's colour, so that a parting doesn't look bald. The line runs as in maker/strands.py.
      vec3 up = normalize( vRest - vec3( 0.0, 1.615, -0.055 ) ); float turn = atan( abs( up.x ), up.z ) / 3.14159;
      float line = turn < 0.34 ? mix( 0.74, 0.46, smoothstep( 0.10, 0.34, turn ) ) : turn < 0.5 ? mix( 0.46, 0.05, ( turn - 0.34 ) / 0.16 ) : mix( 0.05, -0.62, smoothstep( 0.5, 0.85, turn ) ); line -= tied * 0.16 * smoothstep( 0.10, 0.20, turn ) * smoothstep( 0.48, 0.36, turn );
      c = mix( c, browTone, 0.9 * smoothstep( line - 0.07, line + 0.07, up.y + 0.05 * ( texture2D( poreMap, vMapUv * vec2( 34.0, 3.0 ) ).x - 0.5 ) ) );
      diffuseColor.rgb *= c;
      vec3 far = vec3( texture2D( poreMap, vMapUv * 26.0 ).xy * 2.0 - 1.0, 0.0 ); far.z = 0.5 - 0.18 * length( far.xy ); far.xy *= 0.35;
      vec3 near_ = texture2D( normalMap, at ).rgb; skinFine = mix( far, vec3( near_.xy * 2.0 - 1.0, near_.z ), onFace );`);
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( roughness + ( skinFine.z - 0.5 ) * 0.75 - lipsHere * gloss * 0.30, 0.16, 0.9 );');
    f = swap(f, '#include <normal_fragment_maps>', 'skinSmooth = normal; normal = normalize( normal + tbn[ 0 ] * skinFine.x + tbn[ 1 ] * skinFine.y );');
    f = swap(f, '#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nclearcoatNormal = normal;');
    s.fragmentShader = swap(f, '#include <lights_physical_pars_fragment>', SKIN_LIGHT);
  };
  m.customProgramCacheKey = () => 'made-skin'; return m;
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

// ---- eyes ----
// The iris sits behind a clear dome, so it shifts as you look round her. The lids shade the white, and a line of moisture lies along the lower one.
export function eyes(o) {
  const m = new THREE.MeshPhysicalMaterial({ map: o.map, roughness: 0.42, specularIntensity: 0.5, clearcoat: 1, clearcoatRoughness: 0.035, color: '#e2dcd8', envMapIntensity: 0.55 });
  m.userData.lids = { eyeTurn: { value: new THREE.Matrix3() }, eyeAt: { value: new THREE.Vector3() }, eyeShut: { value: 0 }, eyeLids: { value: new THREE.Vector2(0.46, -0.40) }, eyeTear: { value: 0.9 } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, m.userData.lids);
    let f = s.fragmentShader;
    f = swap(f, '#include <common>', '#include <common>\nuniform mat3 eyeTurn; uniform vec3 eyeAt; uniform float eyeShut; uniform vec2 eyeLids; uniform float eyeTear; float eyeShade; float eyeWet; float eyeIris;');
    f = swap(f, '#include <map_fragment>', `
      vec3 eyeP = - vViewPosition, eX = dFdx( eyeP ), eY = dFdy( eyeP ); vec2 uX = dFdx( vMapUv ), uY = dFdy( vMapUv ); vec3 eyeN = normalize( vNormal );
      vec3 pX = cross( eyeN, eX ), pY = cross( eY, eyeN ); vec3 eT = pY * uX.x + pX * uY.x, eB = pY * uX.y + pX * uY.y; float eS = inversesqrt( max( max( dot( eT, eT ), dot( eB, eB ) ), 1e-20 ) );
      vec3 eyeV = normalize( vViewPosition ), bent = refract( - eyeV, eyeN, 0.727 );
      vec2 polar = vMapUv - 0.5; float out_ = length( polar ); eyeIris = 1.0 - smoothstep( 0.066, 0.082, out_ );
      vec2 slip = vec2( dot( bent, eT ), dot( bent, eB ) ) * eS / max( 0.35, - dot( bent, eyeN ) ); // how far the ray moves sideways on its way down to the iris
      vec2 irisUv = vMapUv + slip * 0.030 * ( 1.0 - smoothstep( 0.03, 0.080, out_ ) );
      diffuseColor *= texture2D( map, irisUv );
      // Where this point is, seen from the head: x outward, y up, z forward, in eyeball radii.
      vec3 place = eyeTurn * ( eyeP - eyeAt );
      float top = mix( eyeLids.x, -0.30, eyeShut ) - 0.35 * place.x * place.x, low = mix( eyeLids.y, -0.44, eyeShut ) + 0.25 * place.x * place.x;
      eyeShade = 1.0 - 0.72 * smoothstep( top - 0.34, top + 0.04, place.y ); eyeShade *= 1.0 - 0.42 * smoothstep( low + 0.20, low - 0.02, place.y );
      eyeShade *= 1.0 - 0.60 * smoothstep( 0.42, 0.86, abs( place.x ) );
      eyeWet = smoothstep( low + 0.075, low + 0.02, place.y ) * smoothstep( low - 0.12, low - 0.03, place.y );
      diffuseColor.rgb *= mix( vec3( 1.0, 0.86, 0.80 ), vec3( 1.0 ), eyeShade ) * mix( 0.45, 1.0, eyeShade );`);
    f = swap(f, '#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nclearcoatNormal = normalize( clearcoatNormal + transpose( eyeTurn )[ 1 ] * eyeTear * eyeWet );');
    f = swap(f, '#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= eyeShade; reflectedLight.directDiffuse *= mix( 0.55, 1.0, eyeShade ) * mix( 1.0, 1.35, eyeIris ); clearcoatSpecularIndirect *= mix( 0.12, 1.0, eyeShade * eyeShade ) * ( 1.0 - eyeWet );`);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'eyes'; return m;
}
// Tells the eye material where its lids are, just before each eye is drawn.
export function watchLids(mesh, face) {
  const side = mesh.geometry.attributes.position; let x = 0; for (let i = 0; i < side.count; i++) x += side.getX(i); const S = x > 0 ? 'Left' : 'Right';
  mesh.geometry.computeBoundingBox(); const size = mesh.geometry.boundingBox.getSize(new THREE.Vector3()).x / 2;
  const own = mesh.material = mesh.material.clone(), lids = own.userData.lids = { eyeTurn: { value: new THREE.Matrix3() }, eyeAt: { value: new THREE.Vector3() }, eyeShut: { value: 0 }, eyeLids: { value: new THREE.Vector2(0.46, -0.40) }, eyeTear: { value: 0.9 } };
  own.onBeforeCompile = eyes({ map: null }).onBeforeCompile; own.customProgramCacheKey = () => 'eyes';
  const inner = own.onBeforeCompile; own.onBeforeCompile = s => { inner(s); Object.assign(s.uniforms, lids); };
  const eye = mesh.skeleton.bones.find(b => b.name === `${S}Eye`), head = mesh.skeleton.bones.find(b => b.name === 'Head'), a = new THREE.Matrix4(), rest = new THREE.Matrix4();
  // The bones' own axes don't matter: what counts is how far the head has turned from its rest pose.
  rest.copy(mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(head)]);
  mesh.onBeforeRender = (r, scene, camera) => {
    a.multiplyMatrices(camera.matrixWorldInverse, head.matrixWorld).multiply(rest);
    lids.eyeTurn.value.setFromMatrix4(a).transpose().multiplyScalar(1 / size);
    if (S === 'Right') { const e = lids.eyeTurn.value.elements; e[0] *= -1; e[3] *= -1; e[6] *= -1; }
    lids.eyeAt.value.setFromMatrixPosition(eye.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    lids.eyeShut.value = face?.morphTargetInfluences[face.morphTargetDictionary[`eyeBlink${S}`]] ?? 0;
  };
}

// ---- hair ----
// Each strand is a tiny tinted glass rod: one pale gleam off its surface, a second coloured one from inside, and a glow when the light is behind it.
const HAIR_LIGHT = swap(LIGHT, 'void RE_Direct_Physical(', `
void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 L = directLight.direction, H = normalize( L + geometryViewDir ), T = hairAlong; float facing = dot( geometryNormal, L ), soft = saturate( ( facing + 0.35 ) / 1.35 );
  vec3 t1 = normalize( T + geometryNormal * ( hairShift - 0.10 ) ), t2 = normalize( T + geometryNormal * ( hairShift + 0.14 ) );
  float d1 = dot( t1, H ), d2 = dot( t2, H ), dl = dot( T, L );
  float gleam = pow( sqrt( max( 0.0, 1.0 - d1 * d1 ) ), 140.0 ) * smoothstep( -1.0, 0.0, d1 ), tinted = pow( sqrt( max( 0.0, 1.0 - d2 * d2 ) ), 26.0 ) * smoothstep( -1.0, 0.0, d2 );
  float through = pow( saturate( - dot( geometryViewDir, L ) ), 5.0 ) * sqrt( max( 0.0, 1.0 - dl * dl ) );
  vec3 base = material.diffuseContribution, bright = sqrt( base ); bright = mix( bright, vec3( dot( bright, vec3( 0.3, 0.6, 0.1 ) ) ), 0.45 );
  vec3 light = mix( directLight.color, vec3( dot( directLight.color, vec3( 0.3, 0.6, 0.1 ) ) ), 0.4 );
  reflectedLight.directDiffuse += light * base * RECIPROCAL_PI * mix( soft, sqrt( max( 0.0, 1.0 - dl * dl ) ) * soft, 0.6 ) * 1.3;
  reflectedLight.directSpecular += light * soft * ( vec3( 0.040, 0.036, 0.032 ) * gleam * hairSpark + bright * 0.10 * tinted ) * HAIR_SHINE + light * bright * base * through * 0.9;
}
void RE_Direct_Physical(`).replace('#define RE_Direct RE_Direct_Physical', '#define RE_Direct RE_Direct_Hair').replace('#define RE_Direct\t\t\t\tRE_Direct_Physical', '#define RE_Direct RE_Direct_Hair').replace(/#define\s+RE_Direct\s+RE_Direct_Physical/, '#define RE_Direct RE_Direct_Hair');

// HAIR_SHINE is how bright the gleam is.
// Dense hair is drawn solid. Thin locks (the right part of the hair picture) are only ever blended, or they break up into dark dashes.
export function hair(o, solid = true) {
  const m = new THREE.MeshPhysicalMaterial({ map: o.map, vertexColors: true, roughness: 0.62, specularIntensity: 0.25, envMapIntensity: 0.3, side: THREE.DoubleSide, alphaTest: 0.38, alphaToCoverage: true, color: new THREE.Color(0.74, 0.70, 0.68) });
  m.defines = { ...m.defines, HAIR_SHINE: o.fine ? '0.45' : '1.0', ...(o.fine && { HAIR_FINE: '' }) }; if (o.fine) m.specularIntensity = 0.12; // the creator's hair: single hairs stay out of the solid pass
  m.onBeforeCompile = s => {
    s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nattribute vec3 hairDir; varying vec3 vHairDir;'), '#include <skinnormal_vertex>', `#include <skinnormal_vertex>
      #ifdef USE_SKINNING
        vHairDir = normalMatrix * ( skinMatrix * vec4( hairDir, 0.0 ) ).xyz;
      #else
        vHairDir = normalMatrix * hairDir;
      #endif`);
    let f = swap(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vHairDir; vec3 hairAlong; float hairShift; float hairSpark;');
    f = swap(f, '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = nonPerturbedNormal = normalize( vNormal );'); // both sides of a strand are lit as one head of hair
    f = swap(f, '#include <map_fragment>', `
      #ifdef HAIR_FINE
        if ( vMapUv.x > 0.625 ) discard;
      #endif
      #include <map_fragment>
      float strandTone = dot( sampledDiffuseColor.rgb, vec3( ${o.fine ? '0.6' : '4.0'} ) ); hairAlong = normalize( vHairDir ); hairShift = ( fract( strandTone * 1.7 ) - 0.5 ) * 0.16; hairSpark = 0.4 + 1.2 * saturate( strandTone );`);
    s.fragmentShader = swap(f, '#include <lights_physical_pars_fragment>', HAIR_LIGHT);
  };
  return m;
}
const SKULL = new THREE.Vector3(0, 1.615, -0.055), KNOT = new THREE.Vector3(0, 1.684, -0.18), HEART = new THREE.Vector3();
// Which way each strand runs, worked out once from how the hair picture is laid along it.
export function combStrands(geo) {
  if (geo.attributes.hairDir) return;
  const P = geo.attributes.position, uv = geo.attributes.uv, idx = geo.index.array, D = new Float32Array(P.count * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    const [p, q, r] = [idx[i], idx[i + 1], idx[i + 2]]; a.fromBufferAttribute(P, p); b.fromBufferAttribute(P, q).sub(a); c.fromBufferAttribute(P, r).sub(a);
    const u1 = uv.getX(q) - uv.getX(p), v1 = uv.getY(q) - uv.getY(p), u2 = uv.getX(r) - uv.getX(p), v2 = uv.getY(r) - uv.getY(p), d = u1 * v2 - u2 * v1; if (Math.abs(d) < 1e-12) continue;
    c.multiplyScalar(u1).addScaledVector(b, -u2).multiplyScalar(Math.sign(d)).normalize(); for (const k of [p, q, r]) { D[k * 3] += c.x; D[k * 3 + 1] += c.y; D[k * 3 + 2] += c.z; }
  }
  for (let i = 0; i < P.count; i++) { 
    a.fromArray(D, i * 3).normalize().toArray(D, i * 3);
    // Light the hair as a rounded mass rather than as flat ribbons: lean every normal outward from the middle of the head, or of the knot.
    b.fromBufferAttribute(P, i); const knot = 1 - THREE.MathUtils.smoothstep(b.distanceTo(KNOT), 0.050, 0.064); b.sub(HEART.lerpVectors(SKULL, KNOT, knot)).normalize(); c.fromBufferAttribute(geo.attributes.normal, i); if (c.dot(b) < 0) c.negate();
    c.multiplyScalar(geo.userData.locks ?? 0.35).add(b); c.addScaledVector(a, -c.dot(a)).normalize(); geo.attributes.normal.setXYZ(i, c.x, c.y, c.z);
  }
  geo.setAttribute('hairDir', new THREE.BufferAttribute(D, 3));
}
