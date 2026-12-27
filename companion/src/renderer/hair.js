import * as THREE from 'three';

// Loose hair hangs from its roots and swings; the hair swept back to the knot stays put, and the knot itself gives a little.
// Three weights on strings (left, right, front) are simulated here, and the graphics card bends every strand to follow them.
const V3 = THREE.Vector3, TIE = new V3(0, 1.578, -0.168), MID = new V3(0, 1.615, -0.055);
const HANG = [[0.085, 1.60, 0.0], [-0.085, 1.60, 0.0], [0, 1.70, 0.05]].map(p => new V3(...p)), LENGTH = 0.15, DOWN = new V3(0, -1, 0);

const BEND = `
attribute vec3 strandRoot; attribute vec4 strand; // looseness here, which weight it follows, its own rhythm, 1 for the knot
uniform vec3 hairSwing[4]; uniform float hairTime;
vec3 bendBy( vec3 v, vec3 r ) { float a = length( r ); if ( a < 1e-4 ) return v; vec3 k = r / a; return v * cos( a ) + cross( k, v ) * sin( a ) + k * dot( k, v ) * ( 1.0 - cos( a ) ); }
vec3 strandTurn() {
  vec3 swing = hairSwing[ int( strand.y + 0.5 ) ] * ( 0.75 + 0.5 * fract( strand.z * 7.3 ) );
  vec2 air = vec2( sin( hairTime * 1.3 + strand.z * 40.0 ), sin( hairTime * 1.7 + strand.z * 71.0 ) ) * 0.035;
  return strand.x * ( swing + vec3( air.x, 0.0, air.y ) * ( 1.0 - strand.w ) );
}`;
const PLACE = `
{ vec3 from = transformed; transformed = strandRoot + bendBy( transformed - strandRoot, strandTurn() );
  // Hair can lift away from the face but not swing through it.
  vec3 away = normalize( ( from - vec3( ${MID.toArray().map(x => x.toFixed(3)).join(', ')} ) ) * vec3( 1.0, 0.25, 1.0 ) );
  transformed -= away * min( 0.0, dot( transformed - from, away ) ) * 0.92 * ( 1.0 - strand.w ); }`;

export class Hair {
  static of(root) { let m = []; root.traverse(o => { if (o.isMesh && /^hair/.test(o.material.name)) m.push(o); }); return m.length ? new Hair(m) : null; }
  constructor(meshes) {
    this.uniforms = { hairSwing: { value: [0, 1, 2, 3].map(() => new V3()) }, hairTime: { value: 0 } };
    strands(meshes[0].geometry);
    for (const m of meshes) { m.material = this.bend(m.material, true); }
    const s = meshes[0], old = s.material;
    s.customDepthMaterial = this.bend(new THREE.MeshDepthMaterial({ map: old.map, alphaTest: old.alphaTest, side: THREE.DoubleSide }), false);
    this.ends = HANG.map(() => ({ x: new V3(), v: new V3() })); this.knot = { x: new V3(), v: new V3() }; this.ready = false;
  }
  bend(material, lit) {
    const before = material.onBeforeCompile;
    material.onBeforeCompile = (s, r) => {
      before?.call(material, s, r); Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BEND}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLACE}`);
      if (!lit) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'if ( vMapUv.x > 0.375 ) discard;\n#include <map_fragment>'); // thin strands would cast dashes, not shadows
      if (lit) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = bendBy( objectNormal, strandTurn() );');
    };
    material.customProgramCacheKey = () => `hair-${lit}`; material.needsUpdate = true; return material;
  }
  // head: where the head joint is, turn: how far it has turned from rest, rest: where the joint was at rest.
  update(dt, head, turn, rest) {
    const at = p => p.clone().sub(rest).applyQuaternion(turn).add(head), back = turn.clone().invert(), n = Math.max(1, Math.ceil(dt / 0.009)), h = dt / n;
    this.uniforms.hairTime.value += dt;
    this.ends.forEach((e, i) => {
      const top = at(HANG[i]), hang = DOWN.clone().applyQuaternion(turn).multiplyScalar(0.3).add(DOWN).normalize().multiplyScalar(LENGTH).add(top);
      e.top ??= top.clone(); if (!this.ready || e.top.distanceTo(top) > 0.5) { e.x.copy(hang); e.v.set(0, 0, 0); e.top.copy(top); }
      for (let k = 1; k <= n; k++) {
        const a = e.top.clone().lerp(top, k / n), g = hang.clone().sub(top).add(a);
        e.v.addScaledVector(g.sub(e.x), 105 * h).multiplyScalar(Math.exp(-4.2 * h)); const was = e.x.clone(); e.x.addScaledVector(e.v, h);
        e.x.sub(a).normalize().multiplyScalar(LENGTH).add(a); e.v.copy(e.x).sub(was).divideScalar(h || 1);
      }
      e.top.copy(top);
      const d = e.x.clone().sub(top).applyQuaternion(back).normalize(), axis = new V3().crossVectors(DOWN, d), a = Math.atan2(axis.length(), DOWN.dot(d));
      this.uniforms.hairSwing.value[i].copy(axis.normalize().multiplyScalar(Math.min(a, 1.5)));
    });
    // The knot is heavy and held at the back, so it only nods on its tie.
    const tie = at(TIE.clone().add(new V3(0, 0.012, -0.045))), k = this.knot;
    if (!this.ready || k.x.distanceTo(tie) > 0.5) { k.x.copy(tie); k.v.set(0, 0, 0); k.top = tie.clone(); }
    for (let j = 1; j <= n; j++) { const a = k.top.clone().lerp(tie, j / n); k.v.addScaledVector(a.sub(k.x), 620 * h).multiplyScalar(Math.exp(-13 * h)); k.x.addScaledVector(k.v, h); }
    k.top.copy(tie);
    const off = k.x.clone().sub(tie).applyQuaternion(back).clampLength(0, 0.012);
    this.uniforms.hairSwing.value[3].crossVectors(new V3(0, 0, -1), off).multiplyScalar(1 / 0.045);
    this.ready = true;
  }
}

// Finds each strand in the mesh, and works out where it is rooted and how freely each point of it can move.
function strands(geo) {
  const P = geo.attributes.position, uv = geo.attributes.uv, idx = geo.index.array, up = new Int32Array(P.count).map((_, i) => i);
  const find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < idx.length; i += 3) { up[find(idx[i + 1])] = find(idx[i]); up[find(idx[i + 2])] = find(idx[i]); }
  const groups = new Map(); for (let i = 0; i < P.count; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
  const roots = new Float32Array(P.count * 3), info = new Float32Array(P.count * 4), p = new V3(); let n = 0, loose = 0;
  const end = (g, v) => { const c = new V3(); let k = 0; for (const i of g) if (Math.abs(uv.getY(i) - v) < 0.002) { c.add(p.fromBufferAttribute(P, i)); k++; } return c.divideScalar(k || 1); };
  for (const g of groups.values()) {
    let top = -9, low = 9; for (const i of g) { top = Math.max(top, uv.getY(i)); low = Math.min(low, uv.getY(i)); }
    const root = end(g, low), tip = end(g, top), rhythm = (n++ * 0.618034) % 1; let free = 0, follow = 2, knot = 0;
    if (root.distanceTo(TIE) < 0.03) { const len = root.distanceTo(tip); follow = tip.x > 0 ? 0 : 1; free = len > 0.1 ? 0.16 : 0; root.copy(TIE); } // the tail, resting on her shoulder
    else if (tip.distanceTo(TIE) < 0.045) free = 0; // swept back
    else { const side = Math.abs(root.x) > 0.045, len = root.distanceTo(tip); follow = side || len > 0.2 ? (tip.x > 0 ? 0 : 1) : 2; free = tip.z > 0.025 && tip.y > 1.53 ? 0.15 : len > 0.2 ? 0.2 : side ? Math.min(1, len / 0.13) : 0.45; loose++; } // the fringe stays out of her eyes, and long hair rests on her shoulders
    for (const i of g) {
      const t = (uv.getY(i) - low) / (top - low || 1); // 0 at the root, 1 at the tip
      roots.set([root.x, root.y, root.z], i * 3);
      info.set([knot ? free : free * t * (1.6 - 0.6 * t), follow, rhythm, knot], i * 4);
    }
  }
  geo.setAttribute('strandRoot', new THREE.BufferAttribute(roots, 3)); geo.setAttribute('strand', new THREE.BufferAttribute(info, 4));
  geo.userData.strands = { all: n, loose };
}
