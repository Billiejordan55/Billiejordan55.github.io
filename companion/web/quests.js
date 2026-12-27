// Three small quests from the notice board in Hollowmere: what they are, how far along they are, and the things in the world that belong to them.
// Play coins only, once for each quest. Kept in the user's own "adventure" document, so a quest is still there on the next visit.
import * as THREE from 'three';
import { ground, GROVE, RUIN, JETTY } from './renderer/land.js';

const at = (x, z, up = 0) => ({ x, z, up }), WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
// notice: what the board says. steps: things to find, in any order within a step. make: which shape stands there. verb: what a click does. tell: how the chat hears of it. line: what she says when the step is done.
export const QUESTS = {
  lantern: { name: 'The watchman’s lantern', coins: 120, notice: 'LOST: my late husband’s lantern, left up at the ruined watchtower. My knees won’t manage the hill. Marta, at the Drowsy Griffin.',
    steps: [{ goal: 'Find the lantern at the ruined watchtower', things: [at(RUIN.x + 0.6, RUIN.z - 0.4)], make: 'lantern', verb: 'Pick up the lantern', tell: 'found the old lantern in the ruined watchtower', line: 'There it is. Still oil in it, too. Let’s get it back to Marta.' },
      { goal: 'Put the lantern on the bar in the Drowsy Griffin', things: [at(3.5, -18.4, 1.12)], make: 'mark', verb: 'Put the lantern on the bar', tell: 'left the lantern on the bar for Marta', line: 'She’ll see it the moment she comes in. I like us.' }] },
  petals: { name: 'Moonpetals for the shrine', coins: 150, notice: 'The shrine in the south woods has stood bare all year. Three moonpetals would set it right. They glow a little, so look for the light. Brother Aldous.',
    steps: [{ goal: 'Gather three moonpetals in the woods around the old shrine', things: [at(10, 104), at(34, 118), at(13, 122)], make: 'flower', verb: 'Pick the moonpetal', tell: 'gathered three moonpetals in the woods', line: 'That’s all three. They’re warm, feel. Now, the shrine.' },
      { goal: 'Lay the moonpetals at the old shrine', things: [at(GROVE.x, GROVE.z + 4, 1.0)], make: 'mark', verb: 'Lay the moonpetals down', tell: 'laid the moonpetals at the old shrine', line: 'It looks cared for again. Let’s stay a moment, before we go.' }] },
  letter: { name: 'A letter for Old Wren', coins: 100, notice: 'Carrier wanted for one letter to Old Wren, who fishes off the jetty and answers to nobody. Put it in the basket at the far end. Do not read it. (I know what you’re like.)',
    steps: [{ goal: 'Take the letter to the basket at the end of the jetty, on the lake', things: [at(JETTY.end + 0.8, JETTY.z + 0.45)], make: 'basket', verb: 'Leave the letter in the basket', tell: 'left the letter in Old Wren’s basket at the end of the jetty', line: 'Delivered, and we didn’t even peek. I’m almost proud.' }] },
};
const fresh = () => ({ on: null, step: 0, got: [], done: [] });
export const heading = (from, to) => WAYS[Math.round(((Math.atan2(to.x - from.x, -(to.z - from.z)) / Math.PI * 4) + 8)) % 8]; // north is up on the map, toward -z

// The state alone, without anything to look at.
export class Quests {
  constructor({ earn = () => {}, changed = () => {} } = {}) { Object.assign(this, { earn, changed }); this.state = fresh(); this.doc = null; this.ready = false; this.last = null; }
  // As with the wallet: if what is stored can't be read, this works for the visit only and never writes over it.
  async open(doc, first) {
    const take = d => { const s = { ...fresh(), ...d }; if (!QUESTS[s.on] || !QUESTS[s.on].steps[s.step]) Object.assign(s, { on: null, step: 0, got: [] }); this.state = { ...s, got: [...s.got], done: s.done.filter(id => QUESTS[id]) }; };
    const seen = doc && await first(doc, s => { if (this.ready && s.exists && !this.writing) { take(s.data()); this.changed(); } }).catch(() => null);
    if (seen) { this.doc = doc; if (seen.exists) take(seen.data()); } this.ready = true; this.changed();
  }
  async save() { this.changed(); if (!this.doc) return; this.writing = true; try { await this.doc.set(structuredClone(this.state)); } catch (e) { console.warn('adventure', e.code); } finally { this.writing = false; } }
  get on() { return QUESTS[this.state.on] ?? null; }
  get step() { return this.on?.steps[this.state.step] ?? null; }
  get left() { return Object.keys(QUESTS).filter(id => !this.state.done.includes(id) && id !== this.state.on); }
  get finished() { return this.state.done.length === Object.keys(QUESTS).length; }
  // What still waits to be found: [{ i, x, z, up }].
  get things() { return (this.step?.things ?? []).map((t, i) => ({ ...t, i })).filter(t => !this.state.got.includes(t.i)); }
  take(id) { if (!QUESTS[id] || this.state.done.includes(id)) return false; Object.assign(this.state, { on: id, step: 0, got: [] }); this.save(); return true; }
  drop() { Object.assign(this.state, { on: null, step: 0, got: [] }); this.save(); }
  // Does the thing with this number. Returns { line, step, quest }: what she says, and whether that finished the step or the quest.
  do(i) {
    const s = this.state, q = this.on, step = this.step; if (!step || s.got.includes(i) || !step.things[i]) return null; s.got.push(i); const more = step.things.length - s.got.length;
    if (more) { this.save(); return { line: more === 1 ? 'Two down. One more, somewhere close.' : 'Got one. Two to go.', step: false, quest: null }; }
    this.last = step.tell; s.got = []; s.step++; const over = s.step >= q.steps.length; if (over) { const id = s.on; s.done.push(id); s.on = null; s.step = 0; this.earn(q.coins, id); this.save(); return { line: step.line, step: true, quest: q, id }; }
    this.save(); return { line: step.line, step: true, quest: null };
  }
  // For her instructions.
  describe(here) {
    const q = this.on, s = this.step, done = this.state.done.map(id => QUESTS[id].name), t = s && this.things.sort((a, b) => Math.hypot(a.x - here.x, a.z - here.z) - Math.hypot(b.x - here.x, b.z - here.z))[0], far = t && Math.hypot(t.x - here.x, t.z - here.z);
    return `${q ? `The quest you two are on is “${q.name}”, from the notice board: ${q.notice} What is left to do now: ${s.goal}${s.things.length > 1 ? ` (${this.state.got.length} of ${s.things.length} so far)` : ''}. That is ${far < 12 ? 'right here' : `about ${Math.round(far / 10) * 10} metres to the ${heading(here, t)}`}, marked by a soft column of light.` : this.finished ? 'You have finished every quest on the notice board.' : 'You have no quest at the moment. There are some on the notice board in the village square.'}${this.last ? ` Just now or a while ago, you two ${this.last}.` : ''}${done.length ? ` Finished together: ${done.map(n => `“${n}”`).join(', ')}.` : ''}`;
  }
}

// ---- what stands in the world ----
const lamp = (color, power = 1) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: power, roughness: 0.5 }), solid = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...more });
const put = (g, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
export const SHAPES = {
  lantern() { const g = new THREE.Group(), brass = solid('#8a6a2e', { metalness: 0.8, roughness: 0.35 }); put(g, new THREE.CylinderGeometry(0.085, 0.1, 0.04, 16), brass, 0, 0.02); put(g, new THREE.CylinderGeometry(0.06, 0.06, 0.17, 16), lamp('#ffb45a', 1.6), 0, 0.125); for (let i = 0; i < 4; i++) put(g, new THREE.CylinderGeometry(0.006, 0.006, 0.18, 6), brass, 0.078 * Math.cos(i * 1.571), 0.13, 0.078 * Math.sin(i * 1.571)); put(g, new THREE.ConeGeometry(0.1, 0.075, 16), brass, 0, 0.255); put(g, new THREE.TorusGeometry(0.05, 0.005, 6, 20), brass, 0, 0.33); return g; },
  flower() { const g = new THREE.Group(), stem = solid('#3d5a2c'), petal = lamp('#bcd4ff', 1.1); petal.side = THREE.DoubleSide; const leaf = new THREE.SphereGeometry(1, 10, 8);
    for (const [x, z, h, s] of [[0, 0, 0.42, 1], [0.11, 0.06, 0.3, 0.8], [-0.08, 0.1, 0.25, 0.7]]) { put(g, new THREE.CylinderGeometry(0.006, 0.009, h, 6), stem, x, h / 2, z); for (let i = 0; i < 6; i++) { const p = put(g, leaf, petal, x + 0.045 * s * Math.cos(i * 1.047), h + 0.012, z + 0.045 * s * Math.sin(i * 1.047)); p.scale.set(0.05 * s, 0.009, 0.022 * s); p.rotation.set(0, -i * 1.047, 0.45); } put(g, new THREE.SphereGeometry(0.016 * s, 8, 6), lamp('#ffe9a8', 1.5), x, h + 0.012, z); } return g; },
  basket() { const g = new THREE.Group(), wicker = solid('#9a7442'); put(g, new THREE.CylinderGeometry(0.24, 0.18, 0.28, 20, 1, true), Object.assign(wicker, { side: THREE.DoubleSide }), 0, 0.14); put(g, new THREE.CircleGeometry(0.2, 20).rotateX(-Math.PI / 2), wicker, 0, 0.05); for (const y of [0.05, 0.14, 0.23, 0.28]) { const r = put(g, new THREE.TorusGeometry(0.185 + y * 0.2, 0.012, 6, 28), wicker, 0, y); r.rotation.x = Math.PI / 2; } const h = put(g, new THREE.TorusGeometry(0.22, 0.012, 6, 20, Math.PI), wicker, 0, 0.27); h.rotation.y = 0.5; return g; },
  mark() { return new THREE.Group(); },
};
const BEAM = { vertexShader: 'varying vec2 vUv_; void main() { vUv_ = uv; vec3 at = modelMatrix[ 3 ].xyz, side = normalize( vec3( cameraPosition.z - at.z, 0.0, at.x - cameraPosition.x ) ); gl_Position = projectionMatrix * viewMatrix * vec4( at + side * position.x + vec3( 0.0, position.y, 0.0 ), 1.0 ); }',
  fragmentShader: 'varying vec2 vUv_; uniform float on, time; void main() { float x = abs( vUv_.x - 0.5 ) * 2.0, a = pow( 1.0 - x, 2.5 ) * pow( 1.0 - vUv_.y, 1.6 ) * ( 0.85 + 0.15 * sin( time * 2.0 - vUv_.y * 30.0 ) ); gl_FragColor = vec4( vec3( 1.0, 0.82, 0.45 ) * a * on, 1.0 ); }' };
// Shows what the present step asks for, each with a soft column of light over it that fades as they come near.
export class QuestThings {
  constructor(quests, act) { this.quests = quests; this.act = act; this.group = new THREE.Group(); this.group.name = 'quest'; this.all = []; this.time = 0; }
  // Puts the right things out. Called whenever the quest moves on.
  lay() {
    this.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.group.clear(); const { quests } = this, step = quests.step, id = quests.state.on; this.all = [];
    for (const t of quests.things) {
      const o = SHAPES[step.make](), y = ground(t.x, t.z) + t.up, beam = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 34).translate(0, 17, 0), new THREE.ShaderMaterial({ ...BEAM, uniforms: { on: { value: 0 }, time: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); beam.frustumCulled = false; beam.position.set(t.x, y, t.z);
      o.position.set(t.x, y, t.z); o.rotation.y = t.i * 2.1; this.group.add(o, beam); this.all.push({ ...t, y, beam, item: { id: `${id}-${quests.state.step}-${t.i}`, what: step.goal, tip: step.verb, act: () => this.act(t.i) } });
    }
    // The lantern stays on the bar once it has been brought back.
    if (quests.state.done.includes('lantern')) { const o = SHAPES.lantern(); o.position.set(3.5, ground(3.5, -18.4) + 1.12, -18.4); this.group.add(o); }
  }
  nearest({ x, z }, within) { return this.all.map(t => [Math.hypot(t.x - x, t.z - z), t]).filter(([d]) => d < within).sort((a, b) => a[0] - b[0])[0]?.[1] ?? null; }
  update(dt, from) { this.time += dt; for (const t of this.all) { const d = Math.hypot(t.x - from.x, t.z - from.z), u = t.beam.material.uniforms; u.on.value = 0.14 + 0.5 * THREE.MathUtils.smoothstep(d, 5, 40); u.time.value = this.time; } }
}
