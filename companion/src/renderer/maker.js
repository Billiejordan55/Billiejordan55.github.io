import * as THREE from 'three';
import { madeSkin, hair as hairMaterial, combStrands } from './skin.js';
import { layerHair } from './look.js';
import { SKINS, HAIRS, EYES, LIPS, START, grown, tidy } from '../looks.js';

// Characters people make themselves. The face is one head that every slider bends a little (web/maker/face.json, see maker/face.py); body and clothes are shared.
// A look is only a handful of numbers and colour names, so it is saved with the character and drawn afresh each time.

// ---- files ----
const KIND = { float32: Float32Array, uint16: Uint16Array, uint8: Uint8Array, int8: Int8Array, uint32: Uint32Array };
async function open(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const j = await r.json(), raw = atob(j.data), b = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i); delete j.data;
  const all = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(); j.get = ([at, n, kind]) => new KIND[kind](all, at, n); return j;
}
function movement(file, f) { // back from steps between neighbours to metres
  const on = file.get(f.at), b = file.get(f.by), n = on.length, by = new Float32Array(n * 3), k = f.size / 32767;
  for (let c = 0; c < 3; c++) for (let i = 0, was = 0, q = c * n; i < n; i++, q++) { was = (was + (b[q] | b[q + n * 3] << 8)) & 65535; by[i * 3 + c] = (was << 16 >> 16) * k; }
  return { on, by };
}
let kit = null; const styles = new Map();
/** Everything the creator's characters share. Fetched once. */
export function openKit(renderer, base = 'maker/', small = false) {
  return kit ??= (async () => {
    const pic = (n, colour) => new THREE.TextureLoader().loadAsync(`${base}${n}${small ? '-phone' : ''}.webp`).then(t => { if (colour) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; });
    const [face, marks, fine, strands, eye] = await Promise.all([open(`${base}face.json`), pic('marks'), pic('fine'), pic('strands', true), pic('iris', true)]);
    strands.flipY = false; strands.wrapS = THREE.RepeatWrapping; fine.wrapS = fine.wrapT = THREE.RepeatWrapping;
    for (const p of Object.values(face.pieces)) { for (const k of ['shape', 'moves']) for (const n in p[k]) p[k][n] = movement(face, p[k][n]); }
    return { base, small, face, marks, fine, strands, eye };
  })().catch(e => { kit = null; throw e; });
}
const style = (base, name) => { if (!styles.has(name)) styles.set(name, open(`${base}hair-${name}.json`).catch(e => { styles.delete(name); throw e; })); return styles.get(name); };

// These shapes come from people pulling the strongest face they could, and body.js asks for more than a face like that needs (its GAIN).
// How much of each is used, so that an ordinary smile looks like one.
const EASE = { mouthSmile: .45, cheekSquint: .35, eyeSquint: .15, browInnerUp: .6, browDown: .5, browOuterUp: .55, mouthFrown: .45, mouthDimple: .5, noseSneer: .5, mouthPucker: .6, mouthStretch: .75, eyeWide: .6, mouthShrugLower: .75 };
const DARK = new Set([EYES.brown]);
const AWAKE = .32; // the scanned faces rest with heavy lids, so these start a little more open
// ---- one character ----
const V3 = THREE.Vector3, linear = c => new THREE.Color(c), clamp = THREE.MathUtils.clamp;
const NEXT = Object.fromEntries(['Left', 'Right'].flatMap(s => [['UpLeg', 'Leg'], ['Leg', 'Foot'], ['Arm', 'ForeArm'], ['ForeArm', 'Hand']].map(([a, b]) => [s + a, s + b])));
const WIDER = { LeftUpLeg: 1, RightUpLeg: 1, LeftLeg: .7, RightLeg: .7, LeftArm: 1, RightArm: 1, LeftForeArm: .6, RightForeArm: .6 };
export class Made {
  /** @param model the shared body from maker/body.json, not yet dressed by look.js. Call this first, then dress(), then wear(). */
  constructor(kit, model, renderer) {
    this.kit = kit; this.model = model; this.renderer = renderer; this.look = null; this.locks = null; this.fitted = new WeakMap();
    const eyes = []; let hands = null; model.traverse(o => { if (!o.isSkinnedMesh) return; if (o.material.name === 'eyes') eyes.push(o); if (o.material.name === 'hands') hands = o; });
    this.eyes = eyes; this.skeleton = hands.skeleton; this.bind = hands.bindMatrix; this.root = hands.parent; const bones = this.skeleton.bones;
    this.bone = n => bones.find(b => b.name === n); this.rest = Object.fromEntries(bones.map((b, i) => [b.name, new V3().setFromMatrixPosition(this.skeleton.boneInverses[i].clone().invert())]));
    this.colours = { tone: { value: linear('#d9a686') }, lipTone: { value: linear('#a05a50') }, browTone: { value: linear('#2c1c13') }, lidTone: { value: new THREE.Color(1, 1, 1) }, cheekTone: { value: new THREE.Color(1, 1, 1) }, browShape: { value: new THREE.Vector4(0, 0, 1, .9) }, freckles: { value: 0 }, gloss: { value: 0 }, liner: { value: 0 }, contrast: { value: 1 }, tied: { value: 0 }, lipstick: { value: 0 } };
    const at = kit.face.bones.map(n => bones.findIndex(b => b.name === n)), mine = (m, name) => { m.name = name; m.userData.made = true; return m; };
    const plain = new THREE.DataTexture(new Uint8Array([188, 188, 188, 255]), 1, 1); plain.colorSpace = THREE.SRGBColorSpace; plain.needsUpdate = true; // until the photograph arrives
    const skin = mine(madeSkin({ map: plain, marks: kit.marks, fine: kit.fine }, this.colours), 'skin'), head = bones.findIndex(b => b.name === 'Head');
    const MATERIAL = { face: skin, neck: skin, mouth: mine(new THREE.MeshStandardMaterial({ color: '#4a1715', roughness: 0.45, side: THREE.DoubleSide }), 'inside'), sockets: mine(new THREE.MeshPhysicalMaterial({ color: '#b5675c', side: THREE.DoubleSide, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }), 'inside'), gums: mine(new THREE.MeshPhysicalMaterial({ color: '#8f3d3b', roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.25, envMapIntensity: 0.25 }), 'inside'),
      teeth: mine(new THREE.MeshPhysicalMaterial({ color: '#cfc4b0', roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.2, envMapIntensity: 0.3 }), 'inside'), lashes: mine(new THREE.MeshStandardMaterial({ map: lashPicture(), color: '#0c0807', roughness: 0.9, side: THREE.DoubleSide, transparent: true, depthWrite: false, alphaTest: 0.02 }), 'lashes') };
    this.parts = {};
    for (const [name, p] of Object.entries(kit.face.pieces)) {
      const g = new THREE.BufferGeometry(), get = k => kit.face.get(p[k]); g.setAttribute('position', new THREE.BufferAttribute(get('position').slice(), 3)); g.setIndex(new THREE.BufferAttribute(get('index'), 1));
      if (p.uv) g.setAttribute('uv', new THREE.BufferAttribute(get('uv'), 2)); else { const P = get('position'), uv = new Float32Array(p.n * 2); for (let i = 0; i < p.n; i++) uv.set([1.5 + P[i * 3] * 4, .5 + P[i * 3 + 1] * 4 % 1], i * 2); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
      const J = new Uint16Array(p.n * 4), W = new Float32Array(p.n * 4); if (p.joints) { const j = get('joints'), w = get('weights'); for (let i = 0; i < p.n * 4; i++) { J[i] = at[j[i]]; W[i] = w[i] / 255; } } else for (let i = 0; i < p.n; i++) { J[i * 4] = head; W[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
      if (p.normal) g.setAttribute('normal', new THREE.BufferAttribute(get('normal'), 3));
      const m = new THREE.SkinnedMesh(g, MATERIAL[name]); m.name = `made-${name}`; m.frustumCulled = false; m.castShadow = name === 'face' || name === 'neck'; m.receiveShadow = name !== 'lashes';
      const base = get('position'); this.parts[name] = { ...p, base, mesh: m, same: p.same && get('same'), lay: p.lay && get('lay'), laid: p.laid && get('laid') };
    }
    this.move(kit.face.mix);
    for (const { mesh } of Object.values(this.parts)) { this.root.add(mesh); mesh.bind(this.skeleton, this.bind); }
    this.face = this.parts.face.mesh; this.face.userData.shut = 0; // these lips already meet, see body.js
    this.eyeRest = eyes.map(o => { const p = o.geometry.attributes.position; o.geometry.computeBoundingBox(); const c = o.geometry.boundingBox.getCenter(new V3()), size = o.geometry.boundingBox.getSize(new V3()).x / 2; return { mesh: o, side: c.x > 0 ? 0 : 1, base: p.array.slice(), c, size }; });
    this.eyeRest.forEach(e => { e.mesh.geometry = e.mesh.geometry.clone(); });
    this.bone('Head').scale.setScalar(1.05); // the clothes make a small head look smaller
    this.shape({ ...START });
  }
  // The expressions, and speech as mixes of them.
  move(mix) {
    const names = [...new Set(Object.values(this.parts).flatMap(p => Object.keys(p.moves ?? {})))];
    for (const p of Object.values(this.parts)) {
      const have = p.moves && Object.keys(p.moves); if (!have?.length) continue;
      const flat = {}; for (const n of have) { const { on, by } = p.moves[n], a = flat[n] = new Float32Array(p.n * 3); for (let i = 0; i < on.length; i++) a.set(by.subarray(i * 3, i * 3 + 3), on[i] * 3); }
      const all = { ...flat }; for (const [n, m] of Object.entries(mix)) { let a = null; for (const [k, w] of Object.entries(m)) if (flat[k] && w) { a ??= new Float32Array(p.n * 3); const f = flat[k]; for (let i = 0; i < a.length; i++) a[i] += f[i] * w; } if (a) all[n] = a; }
      for (const s of ['Left', 'Right']) { const shut = all[`eyeBlink${s}`], wide = flat[`eyeWide${s}`]; if (shut && wide) for (let i = 0; i < shut.length; i++) shut[i] -= wide[i] * AWAKE; } // and still close all the way
      for (const n of have) { const ease = EASE[n.replace(/(Left|Right)$/, '')]; if (ease) for (let i = 0, a = all[n]; i < a.length; i++) a[i] *= ease; }
      const g = p.mesh.geometry, order = Object.keys(all); g.morphTargetsRelative = true; g.morphAttributes.position = order.map(n => Object.assign(new THREE.BufferAttribute(all[n], 3), { name: n }));
      p.mesh.updateMorphTargets(); p.mesh.morphTargetDictionary = Object.fromEntries(order.map((n, i) => [n, i])); p.mesh.morphTargetInfluences = order.map(() => 0); p.order = order;
    }
    this.names = names;
  }
  normals(p, P, out) { // smooth across the cuts in the picture's layout, and at the neck the same as the body beneath
    const idx = p.mesh.geometry.index.array, S = p.same, N = out ?? new Float32Array(P.length); N.fill(0);
    for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [idx[i], idx[i + 1], idx[i + 2]]) { const q = S[k] * 3; N[q] += x; N[q + 1] += y; N[q + 2] += z; } }
    for (let i = 0; i < p.n; i++) { const q = S[i] * 3; if (S[i] === i) { let l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1; for (let c = 0; c < 3; c++) N[q + c] /= l; const w = p.lay?.[i]; if (w > .5) { const t = Math.min(1, (w - .5) * 2.4); for (let c = 0; c < 3; c++) N[q + c] += (p.laid[q + c] - N[q + c]) * t; l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1; for (let c = 0; c < 3; c++) N[q + c] /= l; } } else { N[i * 3] = N[q]; N[i * 3 + 1] = N[q + 1]; N[i * 3 + 2] = N[q + 2]; } }
    return N;
  }
  // Bends the head to the sliders. Quick enough to follow a finger; `settle` also works out how light falls on every expression.
  shape(look, settle = true) {
    const { sliders, eyes, eyesBy } = this.kit.face, mix = look.start ? [[`start${look.start}`, 1]] : [], centre = eyes.at.map(a => new V3(...a));
    for (const n in sliders) if (look[n]) mix.push([n, look[n] > 0 ? look[n] * sliders[n][1] : -look[n] * sliders[n][0]]);
    for (const [n, w] of mix) eyesBy[n].forEach((e, i) => centre[i].addScaledVector(new V3(...e), w));
    // Lips meet at rest whatever the sliders did to them: the shape that closes a mouth makes up the difference.
    const F = this.parts.face, [up, low] = this.kit.face.lips, at = (f, i) => { const k = f ? f.on.indexOf(i) : -1; return k < 0 ? 0 : f.by[k * 3 + 1]; }; let gap = F.base[up * 3 + 1] - F.base[low * 3 + 1];
    for (const [n, w] of mix) gap += (at(F.shape[n], up) - at(F.shape[n], low)) * w; const shut = F.moves.mouthClose, close = clamp((gap - .0001) / (at(shut, low) - at(shut, up)), -.1, .5);
    for (const p of Object.values(this.parts)) {
      if (!p.shape) continue; const a = p.mesh.geometry.attributes.position, P = a.array; P.set(p.base);
      for (const [n, w] of [...mix, ['mouthClose', close], ['eyeWideLeft', AWAKE], ['eyeWideRight', AWAKE]]) { const f = p.shape[n] ?? p.moves?.[n]; if (!f) continue; const { on, by } = f; for (let i = 0; i < on.length; i++) { const q = on[i] * 3; P[q] += by[i * 3] * w; P[q + 1] += by[i * 3 + 1] * w; P[q + 2] += by[i * 3 + 2] * w; } }
      a.needsUpdate = true; const N = this.normals(p, P); const at = p.mesh.geometry.attributes; if (at.normal) { at.normal.array.set(N); at.normal.needsUpdate = true; } else p.mesh.geometry.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      if (settle && p.order && p.mesh === this.parts.face.mesh) {
        const g = p.mesh.geometry, Q = new Float32Array(P.length), M = new Float32Array(P.length);
        g.morphAttributes.normal = g.morphAttributes.position.map((m, k) => { const d = m.array; for (let i = 0; i < Q.length; i++) Q[i] = P[i] + d[i]; this.normals(p, Q, M); const o = g.morphAttributes.normal?.[k]?.array ?? new Float32Array(P.length); for (let i = 0; i < o.length; i++) o[i] = M[i] - N[i]; return new THREE.BufferAttribute(o, 3); });
        g.dispose(); // so that three.js sends the new ones to the graphics card
      }
    }
    // The eyeballs are balls of their own: they keep their size, and turn about their new middles.
    for (const e of this.eyeRest) {
      const c = centre[e.side], k = eyes.size / e.size * 0.985, p = e.mesh.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, (e.base[i * 3] - e.c.x) * k + c.x, (e.base[i * 3 + 1] - e.c.y) * k + c.y, (e.base[i * 3 + 2] - e.c.z) * k + c.z - .0003); p.needsUpdate = true;
      const lid = this.kit.face.lids[e.side].map(i => (this.face.geometry.attributes.position.array[i * 3 + 1] - c.y) / (e.size * k)); e.mesh.material.userData.lids?.eyeLids.value.set((lid[0] + lid[1]) / 2 + .24, (lid[2] + lid[3]) / 2 - .12); // where the shade of the lids falls
      if (e.mesh.material.userData.lids) e.mesh.material.userData.lids.eyeTear.value = .35 * e.size * k; // a thin tear line: any more and it reads as black liner
      const b = this.bone(e.side ? 'RightEye' : 'LeftEye'), i = this.skeleton.bones.indexOf(b), j = this.skeleton.bones.indexOf(b.parent), rest = this.skeleton.boneInverses[i].clone().invert().setPosition(c); this.skeleton.boneInverses[i].copy(rest).invert(); b.position.setFromMatrixPosition(rest.premultiply(this.skeleton.boneInverses[j]));
    }
  }
  colour(look) {
    const C = this.colours, tone = linear(SKINS[look.skin]), light = tone.r * .3 + tone.g * .6 + tone.b * .1; C.tone.value.copy(tone);
    C.lipTone.value.copy(look.lips !== 'natural' ? linear(LIPS[look.lips]) : new THREE.Color(tone.r * .72, tone.g * .39, tone.b * .46)); if (look.lips !== 'natural') C.lipTone.value.lerp(tone, .12);
    const hair = linear(HAIRS[look.hair]), brow = linear(HAIRS[look.brows ?? (['rose', 'violet', 'blue', 'white', 'silver'].includes(look.hair) ? 'espresso' : look.hair)]); C.browTone.value.copy(brow).multiplyScalar(.85);
    const n = k => look[k] ?? 0; C.browShape.value.set(n('browHeight') * .010, n('browArch') * .008, 0.80 + n('browThick') * (n('browThick') > 0 ? .55 : .4), 1.0 + n('browDense') * .45);
    C.lipstick.value = look.lips === 'natural' ? .25 : .85; C.tied.value = look.style === 'knot' ? 1 : 0; C.freckles.value = n('freckles') * (light < .12 ? .7 : 1); C.gloss.value = n('gloss'); C.liner.value = n('liner'); C.contrast.value = light < .12 ? 1.25 : 1;
    C.cheekTone.value.setRGB(1 + .02 * n('blush'), 1 - .30 * n('blush'), 1 - .24 * n('blush')); C.lidTone.value.setRGB(1 - .42 * n('shadow'), 1 - .56 * n('shadow'), 1 - .54 * n('shadow'));
    const plain = linear('#d3a083'); this.tint = new THREE.Color(tone.r / plain.r, tone.g / plain.g, tone.b / plain.b); // hands and the skin that comes with some clothes are photographs of this colour
    this.model.traverse(o => { if (o.isMesh && (o.material.name === 'hands' || /^worn-(skin|neck)$/.test(o.name))) this.tan(o.material); });
    if (this.locks) { const c = this.locks.mesh.material.color.copy(hair), g = c.r * .3 + c.g * .6 + c.b * .1; c.lerp(new THREE.Color(g, g, g), .3).multiplyScalar(3.8); } // strands deepen a colour, so it is laid on a little greyer
    for (const { mesh } of this.eyeRest) if (mesh.material.map !== this.iris) { mesh.material.map = this.iris ??= new THREE.CanvasTexture(document.createElement('canvas')); }
    this.paintEye(EYES[look.eyes]);
  }
  // The photograph whose skin, brows and lips this face wears. One at a time is kept.
  async photo(i) {
    const { base, small } = this.kit, t = await new THREE.TextureLoader().loadAsync(`${base}face-${i}${small ? '-phone' : ''}.webp`); if (this.look.start !== i) return t.dispose();
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); const m = this.face.material, was = m.map; m.map = t; if (was !== t) was?.dispose();
  }
  tan(m) { m.userData.own ??= m.color.clone(); m.color.copy(m.userData.own).multiply(this.tint); }
  paintEye(colour) { // the one picture of an eye, its iris tinted
    const pic = this.kit.eye.image, c = this.iris.image, n = Math.min(1024, pic.width); if (this.eyeColour === colour && c.width === n) return; this.eyeColour = colour; c.width = c.height = n; const x = c.getContext('2d'); x.drawImage(pic, 0, 0, n, n);
    if (colour) { x.save(); x.beginPath(); x.arc(n / 2, n / 2, n * .080, 0, 7); x.arc(n / 2, n / 2, n * .030, 0, 7, true); x.clip(); x.globalCompositeOperation = 'color'; x.globalAlpha = .5; x.fillStyle = colour; x.fillRect(0, 0, n, n); x.restore(); }
    x.save(); x.beginPath(); x.arc(n / 2, n / 2, n * .080, 0, 7); x.clip(); x.globalCompositeOperation = 'multiply'; x.fillStyle = DARK.has(colour) ? '#8f8a86' : '#c8c4c0'; x.fillRect(0, 0, n, n); x.restore(); // the lamps lift an iris
    Object.assign(this.iris, { colorSpace: THREE.SRGBColorSpace, flipY: false, anisotropy: 8, needsUpdate: true });
  }
  async hair(name) {
    if (this.locks?.name === name) return false; const h = await style(this.kit.base, name); if (this.locks?.name === name) return false;
    const n = h.position[1] / 3, P = h.get(h.position), pos = new Float32Array(n * 3), g = new THREE.BufferGeometry(); for (let i = 0; i < n * 3; i++) pos[i] = h.at[i % 3] + P[i] / 65535 * h.size;
    const N = h.get(h.normal), nor = new Float32Array(n * 3), c = h.get(h.color), col = new Float32Array(n * 3), J = new Uint16Array(n * 4), W = new Float32Array(n * 4), chest = h.get(h.chest), a = this.skeleton.bones.findIndex(b => b.name === 'Head'), b = this.skeleton.bones.findIndex(b => b.name === 'Spine2');
    for (let i = 0; i < n * 3; i++) { nor[i] = N[i] / 127; col[i] = c[i] / 255; } for (let i = 0; i < n; i++) { J[i * 4] = a; J[i * 4 + 1] = b; W[i * 4 + 1] = chest[i] / 255; W[i * 4] = 1 - W[i * 4 + 1]; }
    for (const [k, v, s, norm] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', h.get(h.uv), 2, true], ['skinIndex', J, 4], ['skinWeight', W, 4]]) g.setAttribute(k, new THREE.BufferAttribute(v, s, !!norm)); g.setIndex(new THREE.BufferAttribute(h.get(h.index), 1));
    g.userData.locks = 0.16; combStrands(g); const m = hairMaterial({ map: this.kit.strands, fine: true }); m.name = 'hair'; m.userData.made = true; const mesh = new THREE.SkinnedMesh(g, m); mesh.name = 'hair'; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
    if (this.locks) for (const o of [this.locks.mesh, ...this.locks.layers]) { o.removeFromParent(); o.material.dispose(); o.geometry.dispose(); }
    this.root.add(mesh); mesh.bind(this.skeleton, this.bind); this.locks = { name, mesh, layers: layerHair(mesh) }; return true;
  }
  // Width of the body and whatever is worn on it. Each point moves straight out from the bone it follows, so clothes and skin stay together.
  fit(mesh) {
    const g = mesh.geometry, p = g.attributes.position, L = this.look; if (!this.fitted.has(g)) this.fitted.set(g, p.array.slice()); const B = this.fitted.get(g), J = g.attributes.skinIndex, W = g.attributes.skinWeight, bones = this.skeleton.bones, R = this.rest;
    const build = (L.build ?? 0) * (L.build > 0 ? .16 : .08), hips = (L.hips ?? 0) * .06, across = (L.shoulders ?? 0) * .05; if (!build && !hips && !across) { if (this.changed?.has(g)) { p.array.set(B); p.needsUpdate = true; } return; } (this.changed ??= new WeakSet()).add(g);
    const v = new V3(), a = new V3(), d = new V3(), out = new V3(), sum = new V3();
    for (let i = 0; i < p.count; i++) {
      v.fromArray(B, i * 3); sum.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = W.getComponent(i, k); if (!w) continue; const b = bones[J.getComponent(i, k)], n = b.name; out.set(0, 0, 0);
        if (WIDER[n]) { const end = R[NEXT[n]] ?? a; a.copy(R[n]); d.copy(end).sub(a); const t = clamp(v.clone().sub(a).dot(d) / (d.lengthSq() || 1), 0, 1.1); out.copy(v).sub(a.addScaledVector(d, t)).multiplyScalar(build * WIDER[n]); if (/UpLeg/.test(n)) out.x += (v.x) * hips * (1 - t); }
        else if (/^(Hips|Spine)/.test(n)) { const s = THREE.MathUtils.smoothstep(v.y, 1.24, 1.40); out.set(v.x, 0, v.z + .035).multiplyScalar(build * (n === 'Hips' ? .7 : .9) * (1 - .75 * s)); out.x += v.x * (hips * (1 - THREE.MathUtils.smoothstep(v.y, .95, 1.10)) + across * s); }
        if (/Arm|Hand|Shoulder/.test(n)) { const s = n.startsWith('Left') ? 1 : -1; out.x += s * .16 * across * (n.includes('Shoulder') ? .6 : 1); }
        sum.addScaledVector(out, w);
      }
      p.setXYZ(i, v.x + sum.x, v.y + sum.y, v.z + sum.z);
    }
    p.needsUpdate = true;
  }
  body() { this.model.traverse(o => { if (o.isSkinnedMesh && /^(brocade|buttons|trousers|hands)$/.test(o.material.name) || o.name?.startsWith('worn-')) this.fit(o); }); }
  // Clothes from the store pass through here just before they are put on (see wardrobe.js).
  worn(meshes) {
    for (const m of meshes) {
      if (/^worn-(skin|neck)$/.test(m.name)) this.sink(m.geometry);
      this.fit(m); if (/^worn-(skin|neck)$/.test(m.name)) this.tan(m.material);
    }
  }
  // Their own neck lies over the one that comes with the clothes.
  sink(g) {
    if (g.userData.sunk) return; g.userData.sunk = true; const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { const k = .005 * THREE.MathUtils.smoothstep(p.getY(i), 1.44, 1.462) * (Math.abs(p.getX(i)) < .075 ? 1 : 0); if (k) p.setXYZ(i, p.getX(i) - n.getX(i) * k, p.getY(i), p.getZ(i) - n.getZ(i) * k); }
  }
  // Makes her as tall as chosen, bones and all. Once, after wear() and before anything measures her, such as Body.
  stand() {
    const s = this.scale; if (s === 1) return; const S = new THREE.Matrix4().makeScale(s, s, s), rest = new THREE.Matrix4();
    for (const b of this.skeleton.bones) b.position.multiplyScalar(s);
    for (const m of this.skeleton.boneInverses) { rest.copy(m).invert(); rest.elements[12] *= s; rest.elements[13] *= s; rest.elements[14] *= s; m.copy(rest).invert(); }
    this.model.traverse(o => { if (o.isSkinnedMesh) { o.bindMatrix.premultiply(S); o.bindMatrixInverse.copy(o.bindMatrix).invert(); } }); this.model.updateMatrixWorld(true);
  }
  get scale() { return 1 + (this.look?.height ?? 0) * .055; } // 1.63 to 1.82 m
  /** Shows a look. `settle` false while a slider is being dragged. Resolves to true when the hair changed. */
  async wear(look, { settle = true } = {}) {
    const was = this.look; this.look = grown(tidy(look)); const L = this.look, moved = k => !was || was[k] !== L[k];
    if (moved('start') || settle || Object.keys(this.kit.face.sliders).some(moved)) this.shape(L, settle);
    if (['build', 'hips', 'shoulders'].some(moved)) this.body();
    const swapped = await this.hair(L.style); if (moved('start')) await this.photo(L.start); this.colour(L); return swapped;
  }
}

// Lashes drawn once: fine tapering hairs, a full row for the upper lid and a short sparse one for the lower.
function lashPicture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'); x.strokeStyle = '#fff'; x.lineCap = 'round'; let s = 3; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const row = (root, many, long, thick) => { for (let i = 0; i < many; i++) { const at = (i + r()) / many * 1024, bend = (r() - .5) * 60, l = long * (.6 + .4 * r()); for (const o of [-1024, 0, 1024]) for (let k = 0; k < 8; k++) { x.lineWidth = thick * (1 - k / 8.5); x.beginPath(); x.moveTo(at + o + bend * (k / 8) ** 2, root - l * k / 8); x.lineTo(at + o + bend * ((k + 1) / 8) ** 2, root - l * (k + 1) / 8); x.stroke(); } } };
  row(512, 74, 236, 7); x.clearRect(0, 0, 1024, 257); row(256, 24, 100, 5); // the lower half of the picture is the upper lid's
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
