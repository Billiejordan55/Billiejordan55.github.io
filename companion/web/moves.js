import { SCENES } from './scenes.js';
// The movement vocabulary shared by the command reader, the chat model and the 3D body.
// Every body part is a number (usually degrees). A move is a list of steps that set some of them.

const arm = side => ({
  [`${side}Arm.forward`]: [-75, 200, 'arm swings forward: 0 hangs down, 90 points straight ahead, 180 overhead'],
  [`${side}Arm.out`]: [-45, 190, 'arm swings out sideways: 0 hangs down, 90 straight out to the side, 180 overhead'],
  [`${side}Arm.twist`]: [-90, 90, 'turns the upper arm; positive swings a bent forearm outward, negative across the body'],
  [`${side}Arm.elbow`]: [0, 150, 'elbow bend: 0 straight, 90 right angle'],
  [`${side}Arm.palm`]: [-90, 100, 'forearm roll: 0 palm faces the body, 90 palm faces back or down, -90 palm faces forward or up'],
  [`${side}Arm.wrist`]: [-90, 90, 'wrist bend, positive toward the palm'],
  [`${side}Arm.wave`]: [-40, 40, 'wrist side to side'],
});
const reach = side => ({
  [`${side}Reach.out`]: [-0.4, 0.75, `where the ${side} hand goes, in metres: 0 is the middle of her body, 0.2 in front of her ${side} shoulder, 0.6 far out to her ${side}, negative crosses to the other side`],
  [`${side}Reach.up`]: [-0.75, 0.65, 'height of the hand: 0 is shoulder height, 0.2 her face, 0.45 just above her head, -0.25 chest, -0.4 waist, -0.55 hips'],
  [`${side}Reach.front`]: [-0.3, 0.6, 'how far in front of her: 0.15 close to the body, 0.35 comfortable, 0.55 stretched out, negative is behind'],
});
const leg = side => ({
  [`${side}Leg.forward`]: [-85, 155, 'thigh lifts forward; 90 is level, 150 beside her ear, negative is behind her'],
  [`${side}Leg.out`]: [-30, 95, 'leg out to the side; 88 both sides is a side split'],
  [`${side}Leg.knee`]: [0, 150, 'knee bend'],
  [`${side}Leg.foot`]: [-40, 70, 'points the toes, positive is tiptoe'],
});
const hand = side => Object.fromEntries(['thumb', 'index', 'middle', 'ring', 'pinky'].map(f =>
  [`${side}Hand.${f}`, [0, 1, `${f} curl: 0 straight, 1 fully curled`]]));

export const JOINTS = {
  'head.turn': [-80, 80, 'positive to her left'],
  'head.nod': [-60, 55, 'positive looks down'],
  'head.tilt': [-40, 40, 'positive toward her left shoulder'],
  'torso.bend': [-60, 110, 'positive bends forward, -60 is a deep backbend'],
  'torso.twist': [-75, 75, 'positive to her left'],
  'torso.lean': [-55, 55, 'positive to her left'],
  'body.turn': [-1440, 1440, 'turns the whole body, positive to her left; 180 faces away'],
  'body.pitch': [-1080, 1080, 'tips the whole body forward: 90 is face down, 180 upside down, 360 a full forward somersault; -90 is on her back, -360 a full backward one'],
  'body.roll': [-1080, 1080, 'tips the whole body sideways to her left: 90 lies on her left side, 180 upside down, 360 a full cartwheel; negative to her right'],
  'body.x': [-2, 2, 'where she stands in metres, positive to her left; she walks there'],
  'body.z': [-2, 1.2, 'where she stands in metres, positive toward the viewer; she walks there'],
  'body.jump': [0, 1.2, 'height off the ground in metres'],
  'shoulders.shrug': [0, 1, 'raises both shoulders'],
  ...arm('left'), ...arm('right'), ...reach('left'), ...reach('right'), ...leg('left'), ...leg('right'), ...hand('left'), ...hand('right'),
};

export const FACE = ['browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'cheekPuff',
  'cheekSquintLeft', 'cheekSquintRight', 'eyeBlinkLeft', 'eyeBlinkRight', 'eyeSquintLeft', 'eyeSquintRight', 'eyeWideLeft',
  'eyeWideRight', 'jawForward', 'jawLeft', 'jawOpen', 'jawRight', 'mouthFrownLeft', 'mouthFrownRight', 'mouthFunnel',
  'mouthLeft', 'mouthPressLeft', 'mouthPressRight', 'mouthPucker', 'mouthRight', 'mouthSmileLeft', 'mouthSmileRight',
  'mouthStretchLeft', 'mouthStretchRight', 'noseSneerLeft', 'noseSneerRight', 'tongueOut'];
for (const f of FACE) JOINTS[`face.${f}`] = [0, 1, ''];

export const REST = {
  'leftArm.out': 9, 'rightArm.out': 9, 'leftArm.elbow': 14, 'rightArm.elbow': 14, 'leftArm.forward': 2, 'rightArm.forward': 2,
  'leftArm.palm': 15, 'rightArm.palm': 15, 'leftLeg.out': 1, 'rightLeg.out': 1,
};
for (const s of ['left', 'right']) Object.assign(REST, { [`${s}Reach.out`]: 0.2, [`${s}Reach.up`]: -0.3, [`${s}Reach.front`]: 0.3,
  [`${s}Hand.thumb`]: 0.15, [`${s}Hand.index`]: 0.15, [`${s}Hand.middle`]: 0.22, [`${s}Hand.ring`]: 0.28, [`${s}Hand.pinky`]: 0.32 });
export const rest = j => REST[j] ?? 0;

export const TOUCH = ['none', 'reach', 'nose', 'mouth', 'chin', 'cheek', 'ear', 'eye', 'temple', 'forehead', 'top_of_head', 'back_of_head', 'neck',
  'heart', 'stomach', 'hip', 'floor', 'other_shoulder', 'other_elbow', 'other_hand', 'behind_back', 'knee', 'toes'];
export const HANDS = { //            thumb index middle ring pinky
  relaxed: [0.15, 0.15, 0.22, 0.28, 0.32], open: [0, 0, 0, 0, 0], fist: [0.8, 1, 1, 1, 1], point: [0.8, 0, 1, 1, 1],
  thumbs_up: [0, 1, 1, 1, 1], peace: [0.9, 0, 0, 1, 1], ok: [0.55, 0.62, 0.1, 0.05, 0], rock: [0.8, 0, 1, 1, 0], cup: [0.4, 0.45, 0.45, 0.45, 0.45],
};
const both = (n, v) => ({ [`${n}Left`]: v, [`${n}Right`]: v });
export const EXPRESSIONS = {
  neutral: { ...both('mouthSmile', 0.9), ...both('cheekSquint', 0.5), browInnerUp: 0.2 },
  smile: { ...both('mouthSmile', 0.85), ...both('cheekSquint', 0.3), ...both('eyeSquint', 0.15) },
  laugh: { ...both('mouthSmile', 0.95), jawOpen: 0.3, ...both('cheekSquint', 0.6), ...both('eyeSquint', 0.35), browInnerUp: 0.15 },
  playful: { mouthSmileLeft: 0.8, mouthSmileRight: 0.25, browOuterUpLeft: 0.5, ...both('eyeSquint', 0.2) },
  warm: { ...both('mouthSmile', 0.55), browInnerUp: 0.08, ...both('eyeSquint', 0.2) },
  sad: { ...both('mouthFrown', 0.6), mouthShrugLower: 0.35, browInnerUp: 0.75, ...both('eyeSquint', 0.15), ...both('eyeBlink', 0.15) },
  concerned: { ...both('mouthFrown', 0.22), browInnerUp: 0.6, ...both('browDown', 0.15) },
  angry: { ...both('browDown', 0.9), ...both('mouthFrown', 0.4), ...both('noseSneer', 0.35), ...both('eyeSquint', 0.3), mouthShrugLower: 0.3 },
  surprised: { ...both('browOuterUp', 0.8), browInnerUp: 0.7, ...both('eyeWide', 0.7), jawOpen: 0.3 },
  scared: { browInnerUp: 0.9, ...both('eyeWide', 0.8), ...both('mouthStretch', 0.5), jawOpen: 0.12 },
  thinking: { browDownLeft: 0.35, browOuterUpRight: 0.45, mouthLeft: 0.25, ...both('mouthPress', 0.25) },
  disgusted: { ...both('noseSneer', 0.8), ...both('browDown', 0.45), ...both('mouthFrown', 0.4) },
  sleepy: { ...both('eyeBlink', 0.55), browInnerUp: 0.2 },
  wink: { eyeBlinkLeft: 1, mouthSmileLeft: 0.6, mouthSmileRight: 0.35, cheekSquintLeft: 0.5 },
  curious: { browOuterUpLeft: 0.45, browOuterUpRight: 0.3, browInnerUp: 0.2, ...both('eyeWide', 0.15), ...both('mouthSmile', 0.2) },
  unsure: { browInnerUp: 0.5, browOuterUpLeft: 0.35, ...both('mouthFrown', 0.2), mouthShrugLower: 0.4, mouthLeft: 0.3 },
  annoyed: { ...both('browDown', 0.45), ...both('eyeSquint', 0.35), ...both('eyeBlink', 0.15), ...both('mouthFrown', 0.2), mouthRight: 0.35, mouthShrugLower: 0.2 },
  yawn: { jawOpen: 0.85, browInnerUp: 0.4, ...both('eyeBlink', 0.85), ...both('eyeSquint', 0.4), mouthFunnel: 0.25 },
  kiss: { mouthPucker: 1, mouthFunnel: 0.25, ...both('eyeBlink', 0.25) },
  // Finer shades. The strength of each eases a little after it arrives, so a hold doesn't look like a mask.
  delighted: { ...both('mouthSmile', 1), jawOpen: 0.16, ...both('cheekSquint', 0.6), ...both('browOuterUp', 0.35), browInnerUp: 0.25 },
  excited: { ...both('mouthSmile', 1), jawOpen: 0.32, ...both('eyeWide', 0.45), ...both('browOuterUp', 0.6), browInnerUp: 0.4, ...both('cheekSquint', 0.35) },
  amazed: { ...both('mouthSmile', 0.4), jawOpen: 0.38, ...both('eyeWide', 0.6), ...both('browOuterUp', 0.65), browInnerUp: 0.55 },
  loving: { ...both('mouthSmile', 0.55), ...both('eyeSquint', 0.35), ...both('cheekSquint', 0.35), browInnerUp: 0.35, ...both('eyeBlink', 0.12) },
  dreamy: { ...both('mouthSmile', 0.35), ...both('eyeBlink', 0.42), browInnerUp: 0.22, ...both('browOuterUp', 0.15) },
  content: { ...both('mouthSmile', 0.5), ...both('eyeBlink', 0.3), ...both('cheekSquint', 0.25) },
  proud: { ...both('mouthSmile', 0.55), ...both('mouthPress', 0.25), ...both('browOuterUp', 0.3), ...both('cheekSquint', 0.3), ...both('eyeBlink', 0.12) },
  smug: { mouthSmileLeft: 0.75, mouthSmileRight: 0.12, ...both('eyeSquint', 0.4), browOuterUpLeft: 0.4, browDownRight: 0.2, ...both('eyeBlink', 0.18) },
  shy: { ...both('mouthSmile', 0.42), ...both('mouthPress', 0.4), browInnerUp: 0.45, ...both('eyeBlink', 0.22), mouthRight: 0.1 },
  hopeful: { ...both('mouthSmile', 0.32), browInnerUp: 0.7, ...both('eyeWide', 0.3), jawOpen: 0.05 },
  touched: { ...both('mouthSmile', 0.38), browInnerUp: 0.8, ...both('eyeSquint', 0.3), ...both('mouthPress', 0.2) },
  relieved: { ...both('mouthSmile', 0.45), ...both('eyeBlink', 0.5), browInnerUp: 0.45, jawOpen: 0.1, mouthFunnel: 0.12 },
  wistful: { ...both('mouthSmile', 0.25), browInnerUp: 0.6, mouthFrownLeft: 0.15, mouthFrownRight: 0.15, ...both('eyeSquint', 0.2) },
  determined: { ...both('browDown', 0.6), ...both('mouthPress', 0.35), ...both('mouthSmile', 0.18), ...both('eyeSquint', 0.25), jawForward: 0.15 },
  focused: { ...both('browDown', 0.4), ...both('eyeSquint', 0.35), ...both('mouthPress', 0.15) },
  skeptical: { browOuterUpRight: 0.85, browDownLeft: 0.6, eyeSquintLeft: 0.4, mouthLeft: 0.2, ...both('mouthPress', 0.25), mouthFrownRight: 0.2 },
  confused: { browDownLeft: 0.5, browInnerUp: 0.45, browOuterUpRight: 0.5, ...both('mouthFrown', 0.25), jawOpen: 0.06, mouthRight: 0.15, eyeSquintLeft: 0.25 },
  bored: { ...both('eyeBlink', 0.42), ...both('mouthFrown', 0.2), mouthLeft: 0.4, mouthShrugLower: 0.25 },
  blank: { ...both('eyeWide', 0.1) },
  nervous: { browInnerUp: 0.7, ...both('mouthStretch', 0.35), ...both('mouthSmile', 0.25), ...both('eyeWide', 0.25), ...both('mouthPress', 0.2) },
  embarrassed: { ...both('mouthSmile', 0.35), ...both('mouthStretch', 0.3), browInnerUp: 0.65, ...both('eyeSquint', 0.45), ...both('mouthPress', 0.25) },
  guilty: { browInnerUp: 0.8, mouthShrugLower: 0.4, ...both('mouthFrown', 0.25), ...both('eyeBlink', 0.2), mouthRight: 0.2 },
  disappointed: { ...both('mouthFrown', 0.45), browInnerUp: 0.4, ...both('eyeBlink', 0.28), mouthShrugLower: 0.35, mouthLeft: 0.15 },
  hurt: { ...both('mouthFrown', 0.5), browInnerUp: 0.95, ...both('eyeSquint', 0.35), ...both('browDown', 0.2), jawOpen: 0.05 },
  tearful: { ...both('mouthFrown', 0.65), browInnerUp: 0.95, ...both('eyeSquint', 0.5), ...both('eyeBlink', 0.25), ...both('mouthStretch', 0.35), mouthShrugLower: 0.45, ...both('cheekSquint', 0.3) },
  pouting: { mouthPucker: 0.4, mouthShrugLower: 0.7, ...both('mouthFrown', 0.35), ...both('browDown', 0.25), browInnerUp: 0.4 },
  frustrated: { ...both('browDown', 0.75), ...both('mouthStretch', 0.45), ...both('eyeSquint', 0.4), ...both('noseSneer', 0.3), browInnerUp: 0.15 },
  furious: { ...both('browDown', 1), ...both('noseSneer', 0.7), ...both('eyeWide', 0.25), jawOpen: 0.22, ...both('mouthStretch', 0.45), ...both('mouthFrown', 0.4) },
  shocked: { ...both('eyeWide', 1), ...both('browOuterUp', 0.95), browInnerUp: 0.9, jawOpen: 0.55 },
  horrified: { ...both('eyeWide', 0.95), browInnerUp: 1, ...both('mouthStretch', 0.75), jawOpen: 0.35, ...both('mouthFrown', 0.35) },
  cringing: { ...both('mouthStretch', 0.85), ...both('eyeSquint', 0.65), ...both('browDown', 0.3), browInnerUp: 0.35, ...both('noseSneer', 0.3), jawOpen: 0.06 },
  pained: { ...both('eyeBlink', 0.7), ...both('eyeSquint', 0.7), ...both('browDown', 0.65), browInnerUp: 0.5, ...both('mouthStretch', 0.6), ...both('noseSneer', 0.35) },
};
export const GAZE = { viewer: [0, 0], up: [0, 25], down: [0, -25], left: [32, 0], right: [-32, 0], closed: [0, 0] };

export const SLOTS = ['leftTouch', 'rightTouch', 'leftHand', 'rightHand', 'expression', 'gaze'];
const VALUES = { leftTouch: TOUCH, rightTouch: TOUCH, leftHand: Object.keys(HANDS), rightHand: Object.keys(HANDS),
  expression: Object.keys(EXPRESSIONS), gaze: Object.keys(GAZE) };
export const ALL_VALUES = [...new Set(Object.values(VALUES).flat())];

// Turns anything a model returns into a safe move: unknown names dropped, numbers clamped, lengths capped.
// A step can also name a built-in move ("use"), which is put in its place, at another speed if asked.
const MOST = 80;
export function cleanMove(raw) {
  if (!raw || !Array.isArray(raw.steps)) return null;
  const num = (v, lo, hi, d) => Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d, list = v => Array.isArray(v) ? v.filter(Boolean) : [];
  const steps = []; let ends = null;
  for (const s of raw.steps.slice(0, 24)) {
    if (!s) continue;
    const known = typeof s.use === 'string' && Object.hasOwn(LIBRARY, s.use) ? LIBRARY[s.use] : null, own = {
      seconds: num(s.seconds, 0.08, 8, 0.6), hold: num(s.hold, 0, 20, 0),
      joints: list(s.joints).filter(j => Object.hasOwn(JOINTS, j.joint)).map(j => ({ joint: j.joint, value: num(j.value, JOINTS[j.joint][0], JOINTS[j.joint][1], rest(j.joint)) })),
      poses: list(s.poses).filter(p => VALUES[p.slot]?.includes(p.value)).map(p => ({ slot: p.slot, value: p.value })),
    };
    if (known && isRecorded(s.use)) {
      steps.push({ clip: s.use, pace: num(s.speed || 1, 0.4, 2, 1), ...own, seconds: Math.min(own.seconds, 1) }); ends = known;
    } else if (known) {
      const pace = num(s.speed || 1, 0.25, 3, 1), last = known.steps.length - 1;
      for (let r = 0; r < known.repeat; r++) known.steps.forEach((k, i) => steps.push({ ...(k.beat && { beat: true, under: k.under, first: k.first }), seconds: k.seconds / pace, hold: i === last && r === known.repeat - 1 ? Math.max(k.hold / pace, own.hold) : k.hold / pace,
        joints: [...k.joints.filter(j => !own.joints.some(o => o.joint === j.joint)), ...own.joints], poses: [...k.poses.filter(p => !own.poses.some(o => o.slot === p.slot)), ...own.poses] }));
      ends = known;
      if (known.after === 'rest' && s !== raw.steps.at(-1)) steps.push(home(known)); // finish the gesture before the next one starts
    } else if (own.joints.length || own.poses.length || own.hold) { steps.push(own); ends = null; }
    if (steps.length >= MOST) break;
  }
  if (!steps.length) return null;
  steps.length = Math.min(steps.length, MOST);
  const after = ends && raw.steps.length === 1 && raw.after !== 'hold' ? ends.after : raw.after === 'hold' ? 'hold' : 'rest';
  return { steps, repeat: Math.min(Math.round(num(raw.repeat, 1, 12, 1)), Math.max(1, Math.floor(400 / steps.length))), after };
}
// Moves that have a recording of a real person. Their LIBRARY entries are what she does if the recordings haven't loaded.
export const isRecorded = name => name === 'sit' || (Object.hasOwn(SCENES, name) && Object.hasOwn(LIBRARY, name));
export const recorded = name => ({ steps: [{ clip: name, pace: 1, seconds: 0.6, hold: 0, joints: [], poses: [] }], repeat: 1, after: LIBRARY[name].after });
// The same step without its recording.
export const unrecorded = s => { const m = LIBRARY[s.clip], n = []; for (let r = 0; r < m.repeat; r++) for (const k of m.steps) n.push({ seconds: k.seconds / s.pace, hold: k.hold / s.pace, joints: [...k.joints, ...s.joints], poses: [...k.poses, ...s.poses] }); if (m.after === 'rest') n.push(home(m)); return n; };
// The step that brings everything a move used back to normal.
function home(m) {
  const joints = new Set(), slots = new Set(); m.steps.forEach(s => { s.joints.forEach(j => joints.add(j.joint)); s.poses.forEach(p => slots.add(p.slot)); });
  for (const side of ['left', 'right']) if ([...joints].some(j => j.startsWith(`${side}Reach.`))) slots.add(`${side}Touch`);
  return { seconds: 0.5, hold: 0, joints: [...joints].filter(j => !j.includes('Reach.')).map(joint => ({ joint, value: joint === 'body.turn' ? Math.round((m.steps.findLast(s => s.joints.some(x => x.joint === joint)).joints.find(x => x.joint === joint).value) / 360) * 360 : rest(joint) })),
    poses: [...slots].map(slot => ({ slot, value: slot === 'expression' ? 'neutral' : slot === 'gaze' ? 'viewer' : slot.endsWith('Hand') ? 'relaxed' : 'none' })) };
}

// Built-in moves. st(seconds, {joint: value}, {slot: value}, hold)
const st = (seconds, joints = {}, poses = {}, hold = 0) => ({ seconds, hold,
  joints: Object.entries(joints).map(([joint, value]) => ({ joint, value })),
  poses: Object.entries(poses).map(([slot, value]) => ({ slot, value })) });
const mv = (steps, after = 'rest', repeat = 1) => ({ steps, repeat, after });
const waveUp = s => ({ [`${s}Arm.out`]: 48, [`${s}Arm.forward`]: 22, [`${s}Arm.elbow`]: 125, [`${s}Arm.twist`]: 40, [`${s}Arm.palm`]: 60 });
const wave = s => mv([st(0.45, waveUp(s), { [`${s}Hand`]: 'open', expression: 'smile' }),
  ...[1, -1, 1, -1, 1].map(d => st(0.2, { [`${s}Arm.wave`]: 24 * d, [`${s}Arm.twist`]: 40 + 9 * d }))]);
const raise = s => mv([st(0.7, { [`${s}Arm.out`]: 25, [`${s}Arm.forward`]: 165, [`${s}Arm.elbow`]: 8 }, { [`${s}Hand`]: 'open' })], 'hold');
export const LIBRARY = {
  wave: wave('right'), wave_left: wave('left'),
  nod: mv([st(0.2, { 'head.nod': 15 }), st(0.2, { 'head.nod': -3 }), st(0.2, { 'head.nod': 12 }), st(0.2, { 'head.nod': 0 })]),
  shake_head: mv([st(0.2, { 'head.turn': 22 }), st(0.28, { 'head.turn': -22 }), st(0.28, { 'head.turn': 18 }), st(0.2, { 'head.turn': 0 })]),
  tilt_head: mv([st(0.4, { 'head.tilt': 15 }, {}, 1.4)]),
  shrug: mv([st(0.3, { 'shoulders.shrug': 1, 'leftArm.elbow': 85, 'rightArm.elbow': 85, 'leftArm.twist': 35, 'rightArm.twist': 35, 'leftArm.palm': -80, 'rightArm.palm': -80, 'head.tilt': 9, 'face.browInnerUp': 0.5, 'face.mouthFrownLeft': 0.3, 'face.mouthFrownRight': 0.3 }, { leftHand: 'open', rightHand: 'open' }, 0.7)]),
  open_hands: mv([st(0.4, { 'leftArm.elbow': 75, 'rightArm.elbow': 75, 'leftArm.twist': 22, 'rightArm.twist': 22, 'leftArm.palm': -60, 'rightArm.palm': -60 }, { leftHand: 'open', rightHand: 'open' }, 1.1)]),
  hand_on_heart: mv([st(0.6, {}, { rightTouch: 'heart', rightHand: 'open', expression: 'warm' }, 1.8)]),
  think: mv([st(0.6, { 'head.tilt': 8, 'head.nod': -4 }, { rightTouch: 'chin', rightHand: 'cup', expression: 'thinking', gaze: 'up' }, 1.8)]),
  hands_on_hips: mv([st(0.6, {}, { leftTouch: 'hip', rightTouch: 'hip', leftHand: 'relaxed', rightHand: 'relaxed' })], 'hold'),
  cross_arms: mv([st(0.7, {}, { leftTouch: 'other_elbow', rightTouch: 'other_elbow', leftHand: 'relaxed', rightHand: 'relaxed' })], 'hold'),
  thumbs_up: mv([st(0.45, { 'rightArm.forward': 38, 'rightArm.elbow': 85, 'rightArm.palm': 0 }, { rightHand: 'thumbs_up', expression: 'smile' }, 1.3)]),
  peace: mv([st(0.45, { ...waveUp('right'), 'rightArm.elbow': 130 }, { rightHand: 'peace', expression: 'smile' }, 1.5)]),
  point_at_viewer: mv([st(0.45, { 'rightArm.forward': 82, 'rightArm.elbow': 6, 'rightArm.palm': 70 }, { rightHand: 'point' }, 1.1)]),
  clap: mv([st(0.4, { 'leftArm.forward': 38, 'rightArm.forward': 38, 'leftArm.elbow': 82, 'rightArm.elbow': 82, 'leftArm.out': 6, 'rightArm.out': 6, 'leftArm.twist': -8, 'rightArm.twist': -8, 'leftArm.palm': 0, 'rightArm.palm': 0 }, { leftHand: 'open', rightHand: 'open', expression: 'smile' }),
    ...[0, 1, 2, 3, 4].flatMap(() => [st(0.12, { 'leftArm.twist': -29, 'rightArm.twist': -29 }), st(0.14, { 'leftArm.twist': -12, 'rightArm.twist': -12 })])]),
  bow: mv([st(0.8, { 'torso.bend': 42, 'head.nod': 14 }, {}, 0.6)]),
  jump: mv([st(0.28, { 'leftLeg.forward': 38, 'rightLeg.forward': 38, 'leftLeg.knee': 76, 'rightLeg.knee': 76, 'torso.bend': 14, 'leftArm.forward': -30, 'rightArm.forward': -30 }),
    st(0.22, { 'leftLeg.forward': 4, 'rightLeg.forward': 4, 'leftLeg.knee': 8, 'rightLeg.knee': 8, 'leftLeg.foot': 35, 'rightLeg.foot': 35, 'body.jump': 0.28, 'torso.bend': 0, 'leftArm.forward': 60, 'rightArm.forward': 60 }),
    st(0.22, { 'body.jump': 0, 'leftLeg.foot': 0, 'rightLeg.foot': 0 }), st(0.14, { 'leftLeg.forward': 25, 'rightLeg.forward': 25, 'leftLeg.knee': 50, 'rightLeg.knee': 50 })]),
  crouch: mv([st(0.8, { 'leftLeg.forward': 95, 'rightLeg.forward': 95, 'leftLeg.knee': 130, 'rightLeg.knee': 130, 'leftLeg.out': 12, 'rightLeg.out': 12, 'torso.bend': 28, 'leftArm.forward': 45, 'rightArm.forward': 45, 'leftArm.elbow': 60, 'rightArm.elbow': 60 })], 'hold'),
  spin: mv([st(2.2, { 'body.turn': 360, 'leftArm.out': 35, 'rightArm.out': 35 }, { expression: 'smile' })]),
  dance: mv([st(0.4, { 'torso.lean': 10, 'torso.twist': 12, 'leftArm.elbow': 95, 'rightArm.elbow': 80, 'leftArm.out': 35, 'rightArm.out': 18, 'leftLeg.forward': 16, 'leftLeg.knee': 32, 'head.tilt': 8 }, { leftHand: 'relaxed', rightHand: 'relaxed', expression: 'smile' }),
    st(0.4, { 'torso.lean': -10, 'torso.twist': -12, 'leftArm.elbow': 80, 'rightArm.elbow': 95, 'leftArm.out': 18, 'rightArm.out': 35, 'leftLeg.forward': 0, 'leftLeg.knee': 0, 'rightLeg.forward': 16, 'rightLeg.knee': 32, 'head.tilt': -8 }),
    st(0.4, { 'torso.lean': 8, 'leftArm.forward': 140, 'rightArm.forward': 140, 'leftArm.elbow': 40, 'rightArm.elbow': 40, 'rightLeg.forward': 0, 'rightLeg.knee': 0, 'leftLeg.forward': 14, 'leftLeg.knee': 28 }),
    st(0.4, { 'torso.lean': -8, 'leftArm.forward': 20, 'rightArm.forward': 20, 'leftLeg.forward': 0, 'leftLeg.knee': 0, 'rightLeg.forward': 14, 'rightLeg.knee': 28 })], 'rest', 3),
  raise_right_hand: raise('right'), raise_left_hand: raise('left'),
  lie_down: mv([st(1.1, { 'leftLeg.forward': 95, 'rightLeg.forward': 95, 'leftLeg.knee': 130, 'rightLeg.knee': 130, 'torso.bend': 25 }), st(1.5, { 'body.pitch': -90, 'torso.bend': 0, 'leftLeg.forward': 4, 'rightLeg.forward': 28, 'leftLeg.knee': 5, 'rightLeg.knee': 55, 'head.nod': 6, 'leftArm.out': 22, 'rightArm.out': 22 })], 'hold'),
  kneel: mv([st(1.4, { 'leftLeg.forward': 2, 'rightLeg.forward': 2, 'leftLeg.knee': 92, 'rightLeg.knee': 92, 'leftLeg.foot': 40, 'rightLeg.foot': 40 })], 'hold'),
  stretch: mv([st(1.3, { 'leftArm.forward': 160, 'rightArm.forward': 160, 'leftArm.out': 14, 'rightArm.out': 14, 'leftArm.elbow': 22, 'rightArm.elbow': 22, 'torso.bend': -9, 'head.nod': -14, 'leftLeg.foot': 16, 'rightLeg.foot': 16 }, { gaze: 'closed', leftHand: 'open', rightHand: 'open' }, 0.5), st(0.9, { 'torso.lean': 13 }), st(1.1, { 'torso.lean': -13 }), st(0.7, { 'torso.lean': 0, 'leftLeg.foot': 0, 'rightLeg.foot': 0 })]),
  yawn: mv([st(0.7, { 'head.nod': -11, 'face.jawOpen': 0.75, 'face.browInnerUp': 0.5, 'torso.bend': -4 }, { rightTouch: 'mouth', rightHand: 'relaxed', gaze: 'closed' }, 1.3), st(0.5, { 'head.nod': 3, 'face.jawOpen': 0 }, { rightTouch: 'none' }, 0.2)]),
  hug: mv([st(0.8, { 'body.z': 0.5, 'leftReach.out': 0.42, 'rightReach.out': 0.42, 'leftReach.up': -0.05, 'rightReach.up': -0.05, 'leftReach.front': 0.42, 'rightReach.front': 0.42 }, { leftHand: 'open', rightHand: 'open', expression: 'warm' }), st(0.7, { 'leftReach.out': -0.06, 'rightReach.out': -0.02, 'leftReach.up': -0.12, 'rightReach.up': -0.2, 'leftReach.front': 0.3, 'rightReach.front': 0.27, 'head.tilt': 12, 'torso.bend': 5 }, { gaze: 'closed' }, 1.6)]),
  beckon: mv([st(0.5, { 'rightReach.out': 0.2, 'rightReach.up': -0.08, 'rightReach.front': 0.36, 'rightArm.palm': -80 }, { rightHand: 'open', expression: 'playful' }), ...[1, 0, 1, 0, 1].map(c => st(0.24, { 'rightHand.index': c * 0.85, 'rightHand.middle': c * 0.8, 'rightHand.ring': c * 0.8, 'rightHand.pinky': c * 0.8, 'rightArm.wrist': c * 24 }))]),
  hands_together: mv([st(0.7, { 'leftReach.out': 0.015, 'rightReach.out': 0.015, 'leftReach.up': -0.16, 'rightReach.up': -0.16, 'leftReach.front': 0.22, 'rightReach.front': 0.22, 'head.nod': 10 }, { leftHand: 'open', rightHand: 'open', expression: 'warm' }, 1.4)]),
  tuck_hair: mv([st(0.55, { 'head.tilt': -7, 'head.nod': 6 }, { rightTouch: 'cheek', rightHand: 'relaxed', gaze: 'down' }), st(0.45, { 'head.turn': 6 }, { rightTouch: 'ear', expression: 'warm' }, 0.25)]),
  look_around: mv([st(0.7, { 'head.turn': 48, 'torso.twist': 10 }, { gaze: 'left' }, 0.6), st(1.1, { 'head.turn': -46, 'torso.twist': -10, 'head.nod': -5 }, { gaze: 'right' }, 0.6)]),
  giggle: mv([st(0.3, { 'head.nod': 9, 'head.tilt': 6, 'shoulders.shrug': 0.35 }, { rightTouch: 'mouth', rightHand: 'relaxed', expression: 'laugh' }), ...[0.1, 0.4, 0.12, 0.38, 0.1].map(x => st(0.15, { 'shoulders.shrug': x, 'torso.bend': x * 10 }))]),
  salute: mv([st(0.35, {}, { rightTouch: 'temple', rightHand: 'open' }, 1.0)]),
  curtsy: mv([st(0.8, { 'leftArm.out': 34, 'rightArm.out': 34, 'leftArm.elbow': 30, 'rightArm.elbow': 30, 'leftLeg.forward': 34, 'leftLeg.knee': 56, 'rightLeg.forward': -12, 'rightLeg.knee': 52, 'torso.bend': 12, 'head.nod': 12 }, { expression: 'smile' }, 0.6)]),
  flex: mv([st(0.6, { 'leftArm.out': 88, 'rightArm.out': 88, 'leftArm.elbow': 118, 'rightArm.elbow': 118, 'leftArm.twist': 85, 'rightArm.twist': 85, 'leftArm.palm': -60, 'rightArm.palm': -60 }, { leftHand: 'fist', rightHand: 'fist', expression: 'playful' }, 1.3)]),
  stand_on_one_leg: mv([st(0.9, { 'rightLeg.forward': 62, 'rightLeg.knee': 95, 'leftArm.out': 58, 'rightArm.out': 58, 'torso.lean': 4 })], 'hold'),
  tiptoe: mv([st(0.7, { 'leftLeg.foot': 34, 'rightLeg.foot': 34 })], 'hold'),
  kick: mv([st(0.35, { 'rightLeg.forward': -25, 'rightLeg.knee': 60, 'leftArm.forward': 35, 'rightArm.out': 35 }), st(0.24, { 'rightLeg.forward': 72, 'rightLeg.knee': 6, 'rightLeg.foot': 30, 'torso.bend': -10, 'leftArm.forward': -10 }, {}, 0.15), st(0.35, { 'rightLeg.forward': 20, 'rightLeg.knee': 40, 'rightLeg.foot': 0 })]),
  march: mv([st(0.36, { 'leftLeg.forward': 58, 'leftLeg.knee': 78, 'rightLeg.forward': 0, 'rightLeg.knee': 0, 'rightArm.forward': 38, 'leftArm.forward': -24, 'leftArm.elbow': 55, 'rightArm.elbow': 55 }), st(0.36, { 'leftLeg.forward': 0, 'leftLeg.knee': 0, 'rightLeg.forward': 58, 'rightLeg.knee': 78, 'rightArm.forward': -24, 'leftArm.forward': 38 })], 'rest', 4),
  sway: mv([st(1, { 'torso.lean': 8, 'head.tilt': 7, 'torso.twist': 5 }, { gaze: 'closed', expression: 'warm' }), st(1, { 'torso.lean': -8, 'head.tilt': -7, 'torso.twist': -5 })], 'rest', 4),
  shiver: mv([st(0.4, { 'shoulders.shrug': 0.8, 'head.nod': 8 }, { leftTouch: 'other_elbow', rightTouch: 'other_elbow', expression: 'scared' }), ...Array.from({ length: 10 }, (_, i) => st(0.09, { 'torso.twist': i % 2 ? 2.5 : -2.5 }))]),
  arms_up: mv([st(0.7, { 'leftArm.out': 165, 'rightArm.out': 165, 'leftArm.elbow': 10, 'rightArm.elbow': 10 }, { leftHand: 'open', rightHand: 'open' })], 'hold'),
  blow_kiss: mv([st(0.5, {}, { rightTouch: 'mouth', rightHand: 'open', expression: 'kiss' }, 0.35), st(0.45, { 'rightArm.forward': 65, 'rightArm.elbow': 40, 'rightArm.palm': -80 }, { rightTouch: 'none', expression: 'smile' }, 0.6)]),
  facepalm: mv([st(0.45, { 'head.nod': 18 }, { rightTouch: 'forehead', rightHand: 'open', gaze: 'closed' }, 1.3)]),
  turn_around: mv([st(1.2, { 'body.turn': 180 })], 'hold'),
  come_closer: mv([st(1.4, { 'body.z': 0.7 })], 'hold'), step_back: mv([st(1.4, { 'body.z': -0.8 })], 'hold'),
  sit: mv([st(1.6, { 'body.x': 0, 'body.z': -1.75, 'body.turn': 0 }), st(1.3, { 'leftLeg.forward': 88, 'rightLeg.forward': 88, 'leftLeg.knee': 86, 'rightLeg.knee': 86, 'leftLeg.out': 4, 'rightLeg.out': 4, 'torso.bend': 6 }, { leftTouch: 'knee', rightTouch: 'knee' })], 'hold'), // on the sofa: see SEAT in renderer/room.js
  sit_floor: mv([st(1.5, { 'leftLeg.forward': 118, 'rightLeg.forward': 118, 'leftLeg.knee': 41, 'rightLeg.knee': 41, 'leftLeg.out': 6, 'rightLeg.out': 6, 'torso.bend': 24, 'head.nod': -14 }, { leftTouch: 'knee', rightTouch: 'knee' })], 'hold'),
};
Object.assign(LIBRARY, {
  wave_big: mv([st(0.5, { ...waveUp('right'), ...waveUp('left') }, { leftHand: 'open', rightHand: 'open', expression: 'smile' }), ...[1, -1, 1, -1].map(d => st(0.24, { 'rightArm.twist': 40 + 14 * d, 'leftArm.twist': 40 + 14 * d }))]),
  cheer: mv([st(0.4, { 'leftArm.out': 155, 'rightArm.out': 155, 'leftArm.elbow': 25, 'rightArm.elbow': 25 }, { leftHand: 'fist', rightHand: 'fist', expression: 'laugh' }), ...[60, 20, 60, 20].map(e => st(0.25, { 'leftArm.elbow': e, 'rightArm.elbow': e }))]),
  laugh: mv([st(0.3, { 'head.nod': -8, 'torso.bend': -3 }, { expression: 'laugh' }), ...[0.4, 0.1, 0.4, 0.1, 0.35, 0.1].map(x => st(0.16, { 'shoulders.shrug': x, 'torso.bend': x * 10 }))]),
  laugh_hard: mv([st(0.4, { 'torso.bend': 24, 'head.nod': 12 }, { leftTouch: 'stomach', expression: 'laugh' }), ...[0.5, 0.1, 0.5, 0.1, 0.5, 0.1, 0.4].map(x => st(0.16, { 'shoulders.shrug': x }))]),
  roll_neck: mv([st(0.6, { 'head.tilt': 22, 'head.nod': 10 }), st(0.6, { 'head.tilt': 0, 'head.nod': 26 }), st(0.6, { 'head.tilt': -22, 'head.nod': 10 }), st(0.6, { 'head.tilt': 0, 'head.nod': -8 })]),
  shake_arms: mv([st(0.3, { 'leftArm.out': 20, 'rightArm.out': 20 }), ...[1, -1, 1, -1, 1, -1].map(d => st(0.13, { 'leftArm.wrist': 28 * d, 'rightArm.wrist': 28 * d }))]),
  scratch_head: mv([st(0.6, { 'head.tilt': -6 }, { rightTouch: 'top_of_head', rightHand: 'cup', expression: 'unsure' }), ...[1, -1, 1, -1].map(d => st(0.18, { 'rightArm.wrist': 14 * d }))]),
  check_nails: mv([st(0.6, { 'rightReach.out': 0.12, 'rightReach.up': -0.1, 'rightReach.front': 0.3, 'rightArm.palm': 90, 'head.nod': 14, 'head.turn': -10 }, { rightHand: 'relaxed', gaze: 'down' }, 1.6)]),
  act_annoyed: mv([st(0.6, { 'head.tilt': 6 }, { leftTouch: 'hip', rightTouch: 'hip', expression: 'annoyed' }, 2)]),
  invite: mv([st(0.6, { 'rightArm.out': 42, 'rightArm.forward': 28, 'rightArm.elbow': 40, 'rightArm.palm': -70, 'torso.bend': 5 }, { rightHand: 'open', expression: 'smile' }, 1.2)]),
});
// Gymnastics. The body finds its own height from whatever touches the floor, and turns over the hand or foot that carries it.
const both2 = (k, v) => ({ [`left${k}`]: v, [`right${k}`]: v }), up = { ...both2('Arm.out', 4), ...both2('Arm.elbow', 0), ...both2('Arm.palm', 90) }, flat = { leftHand: 'open', rightHand: 'open' }, floor = { leftTouch: 'floor', rightTouch: 'floor' };
const tuck = { ...both2('Leg.forward', 128), ...both2('Leg.knee', 138), 'torso.bend': 50, 'head.nod': 40 }, straight = { ...both2('Leg.forward', 0), ...both2('Leg.knee', 0), ...both2('Leg.foot', 0), 'torso.bend': 0, 'head.nod': 0 };
const handsDown = { ...up, 'body.pitch': 138, ...both2('Arm.forward', 150), 'leftLeg.forward': 118, 'rightLeg.forward': 118, ...both2('Leg.knee', 30), 'head.nod': -10 };
const kickUp = { 'body.pitch': 162, ...both2('Arm.forward', 172), 'rightLeg.forward': -8, 'rightLeg.knee': 4, 'leftLeg.forward': 88, 'leftLeg.knee': 40, 'head.nod': -25 };
const inverted = { 'body.pitch': 180, ...both2('Arm.forward', 180), ...both2('Leg.forward', 0), ...both2('Leg.knee', 0), ...both2('Leg.foot', 55), 'torso.bend': -4, 'head.nod': -28 };
const comeDown = [st(0.6, { ...kickUp, ...both2('Leg.foot', 10) }), st(0.6, { ...handsDown, 'torso.bend': 0 }), st(0.9, { 'body.pitch': 0, ...straight, ...both2('Arm.forward', 2), ...both2('Arm.elbow', 14), ...both2('Arm.out', 9), ...both2('Arm.palm', 15) })];
const wheel = d => mv([st(0.9, { 'body.x': -1.3 * d }), st(0.55, { ...up, ...both2('Arm.forward', 0), ...both2('Arm.out', 165), [`${d > 0 ? 'left' : 'right'}Leg.out`]: 30, 'body.roll': 10 * d, 'torso.lean': 18 * d }, flat), st(0.42, { 'body.roll': 92 * d, 'torso.lean': 45 * d, ...both2('Leg.out', 42), ...both2('Leg.foot', 45) }), st(0.36, { 'body.roll': 180 * d, 'torso.lean': 0, ...both2('Leg.out', 58) }), st(0.36, { 'body.roll': 268 * d, 'torso.lean': -45 * d, ...both2('Leg.out', 40) }), st(0.45, { 'body.roll': 352 * d, 'torso.lean': -12 * d, ...both2('Leg.out', 14), ...both2('Leg.foot', 0) }), st(0.4, { 'body.roll': 360 * d, 'torso.lean': 0, ...both2('Leg.out', 6), ...both2('Arm.out', 150) }, { expression: 'smile' }, 0.4)]);
const flip = d => mv([st(0.4, { ...both2('Leg.forward', 52), ...both2('Leg.knee', 98), 'torso.bend': 28, ...both2('Arm.forward', -45) }), st(0.2, { ...straight, ...both2('Leg.foot', 45), 'body.jump': 0.3, 'body.pitch': 14 * d, ...both2('Arm.forward', 165) }), st(0.24, { ...tuck, 'body.jump': 0.72, 'body.pitch': 165 * d, ...both2('Arm.forward', 60), ...both2('Arm.elbow', 80) }), st(0.24, { ...both2('Leg.forward', 40), ...both2('Leg.knee', 50), 'torso.bend': 15, 'head.nod': 10, 'body.jump': 0.35, 'body.pitch': 318 * d, ...both2('Arm.forward', 40), ...both2('Arm.elbow', 20) }), st(0.14, { ...both2('Leg.forward', 28), ...both2('Leg.knee', 40), 'body.jump': 0, 'body.pitch': 356 * d }), st(0.18, { ...both2('Leg.forward', 58), ...both2('Leg.knee', 102), 'torso.bend': 30, 'body.pitch': 360 * d }), st(0.6, { ...straight, ...both2('Arm.forward', 0), ...both2('Arm.out', 150) }, { expression: 'smile' }, 0.4)]);
const plank = { 'body.pitch': 75, ...straight, 'head.nod': -22, ...both2('Leg.foot', -25) };
Object.assign(LIBRARY, {
  handstand: mv([st(0.9, handsDown, flat), st(0.5, kickUp), st(0.5, inverted, {}, 2.6), ...comeDown]),
  handstand_splits: mv([st(0.9, handsDown, flat), st(0.5, kickUp), st(0.5, inverted, {}, 0.4), st(0.9, { ...both2('Leg.out', 78) }, {}, 1.4), st(0.8, both2('Leg.out', 1)), ...comeDown]),
  cartwheel: wheel(1), cartwheel_right: wheel(-1), backflip: flip(-1), front_flip: flip(1),
  forward_roll: mv([st(0.7, { ...both2('Leg.forward', 110), ...both2('Leg.knee', 130), 'torso.bend': 45, 'head.nod': 45, 'body.pitch': 30, ...both2('Arm.forward', 70), ...both2('Arm.elbow', 30), ...both2('Arm.palm', 90) }, flat), st(0.5, { ...tuck, 'torso.bend': 80, 'head.nod': 55, 'body.pitch': 130, ...both2('Arm.forward', 110), ...both2('Arm.elbow', 60) }), st(0.6, { ...tuck, 'body.pitch': 285, ...both2('Arm.forward', 75), ...both2('Arm.elbow', 25) }), st(0.45, { ...both2('Leg.forward', 100), ...both2('Leg.knee', 128), 'torso.bend': 40, 'head.nod': 0, 'body.pitch': 360 }), st(0.7, { ...straight, ...both2('Arm.forward', 2), ...both2('Arm.elbow', 14) })]),
  splits: mv([st(1.6, { 'leftLeg.forward': 87, 'rightLeg.forward': -82, ...both2('Leg.knee', 0), ...both2('Leg.foot', 50), 'torso.bend': 4, ...both2('Arm.out', 80), ...both2('Arm.elbow', 6) }, { expression: 'smile' })], 'hold'),
  side_splits: mv([st(1.6, { ...both2('Leg.out', 86), ...both2('Leg.knee', 0), ...both2('Leg.foot', 45), 'torso.bend': 18, ...both2('Arm.forward', 45), ...both2('Arm.palm', 90) }, { expression: 'smile' })], 'hold'),
  plank: mv([st(1.1, plank, floor)], 'hold'),
  push_ups: mv([st(1.1, plank, floor), ...[0, 1, 2, 3].flatMap(() => [st(0.7, { 'body.pitch': 84 }), st(0.55, { 'body.pitch': 75 })])]),
  sit_ups: mv([st(1.5, { 'body.pitch': -90, 'torso.bend': 0, ...both2('Leg.forward', 52), ...both2('Leg.knee', 100) }, { leftTouch: 'back_of_head', rightTouch: 'back_of_head' }), ...[0, 1, 2].flatMap(() => [st(0.8, { 'torso.bend': 65, 'head.nod': 14, 'body.pitch': -75 }), st(0.8, { 'torso.bend': 0, 'head.nod': 0, 'body.pitch': -90 })])]),
  bridge: mv([st(1.4, { 'body.pitch': -90, ...both2('Leg.forward', 50), ...both2('Leg.knee', 105), ...up, ...both2('Arm.forward', 170), ...both2('Arm.elbow', 100) }, flat), st(1.3, { 'body.pitch': -84, 'torso.bend': -60, ...both2('Leg.forward', -27), ...both2('Leg.knee', 68), ...both2('Arm.forward', 195), ...both2('Arm.elbow', 0), 'head.nod': -45 })], 'hold'),
  downward_dog: mv([st(1.4, { ...up, 'body.pitch': 128, ...both2('Leg.forward', 92), ...both2('Leg.knee', 4), ...both2('Arm.forward', 172), 'head.nod': 5 }, flat)], 'hold'),
  all_fours: mv([st(1.3, { 'body.pitch': 93, ...both2('Leg.forward', 93), ...both2('Leg.knee', 92), ...both2('Leg.foot', 45), 'head.nod': -30 }, floor)], 'hold'),
  high_kick: mv([st(0.35, { 'rightLeg.forward': -28, 'rightLeg.knee': 40, 'leftArm.out': 40, 'rightArm.out': 40 }), st(0.3, { 'rightLeg.forward': 142, 'rightLeg.knee': 4, 'rightLeg.foot': 45, 'torso.bend': -12, 'leftArm.out': 70, 'rightArm.out': 70 }, {}, 0.25), st(0.45, { 'rightLeg.forward': 10, 'rightLeg.knee': 20, 'torso.bend': 0 })]),
  lunge: mv([st(1, { 'leftLeg.forward': 82, 'leftLeg.knee': 88, 'rightLeg.forward': -38, 'rightLeg.knee': 42, 'rightLeg.foot': 30 }, { leftTouch: 'hip', rightTouch: 'hip' })], 'hold'),
  squats: mv([st(0.8, { ...both2('Leg.forward', 88), ...both2('Leg.knee', 105), ...both2('Leg.out', 12), 'torso.bend': 24, ...both2('Arm.forward', 85), ...both2('Arm.elbow', 6) }), st(0.7, { ...both2('Leg.forward', 6), ...both2('Leg.knee', 10), 'torso.bend': 2, ...both2('Arm.forward', 20) })], 'rest', 4),
  jumping_jacks: mv([st(0.18, { 'body.jump': 0.1, ...both2('Leg.out', 14), ...both2('Arm.out', 90) }), st(0.14, { 'body.jump': 0, ...both2('Leg.out', 26), ...both2('Arm.out', 160), ...both2('Leg.knee', 8) }), st(0.18, { 'body.jump': 0.1, ...both2('Leg.out', 14), ...both2('Arm.out', 90) }), st(0.14, { 'body.jump': 0, ...both2('Leg.out', 1), ...both2('Arm.out', 12) })], 'rest', 6),
  arabesque: mv([st(1.2, { 'rightLeg.forward': -78, 'rightLeg.knee': 0, 'rightLeg.foot': 55, 'body.pitch': 28, 'leftLeg.forward': 28, 'torso.bend': -22, 'leftArm.forward': 110, 'rightArm.out': 85, ...both2('Arm.elbow', 6) }, { expression: 'warm' })], 'hold'),
  tree_pose: mv([st(1.3, { 'rightLeg.forward': 52, 'rightLeg.out': 62, 'rightLeg.knee': 132, ...both2('Arm.out', 168), ...both2('Arm.elbow', 18) }, { ...flat, gaze: 'closed' })], 'hold'),
  lie_on_side: mv([st(1.2, { ...both2('Leg.forward', 80), ...both2('Leg.knee', 110), 'torso.bend': 20 }), st(1.2, { 'body.roll': 100, 'torso.lean': -48, 'leftLeg.out': -8, 'rightLeg.out': 0, ...both2('Leg.forward', 34), ...both2('Leg.knee', 52), 'torso.bend': 8, 'head.tilt': -14, 'rightArm.forward': 30, 'rightArm.elbow': 40 }, { leftTouch: 'temple' })], 'hold'),
  lie_on_front: mv([st(1, { ...both2('Leg.forward', 60), ...both2('Leg.knee', 110), 'torso.bend': 30 }), st(1.3, { 'body.pitch': 90, ...both2('Leg.forward', 0), 'leftLeg.knee': 70, 'rightLeg.knee': 50, ...both2('Leg.foot', 40), 'torso.bend': -26, 'head.nod': -22 }, { leftTouch: 'chin', rightTouch: 'chin' })], 'hold'),
});
Object.assign(LIBRARY, { leap: LIBRARY.jump, jump_forward: LIBRARY.jump, flying_kick: LIBRARY.high_kick });
LIBRARY.dance_silly = LIBRARY.dance; LIBRARY.dance_wild = LIBRARY.dance;
// Dances written to a beat: d(beats, joints, poses), half a second to the beat until music sets another pace. `under` is a recorded dance that keeps her hips and feet moving meanwhile.
const danceOf = (steps, { under, repeat = 1, after = 'rest' } = {}) => ({ ...mv(steps.map((s, i) => ({ ...s, beat: true, ...(!i && { first: true }), ...(under && { under }) })), after, repeat), dance: true });
const d = (beats, joints, poses, still = 0) => st(beats * 0.5 * (1 - still), joints, poses, beats * 0.5 * still);
const flipSides = steps => steps.map(s => { const swap = n => n.startsWith('left') ? n.replace('left', 'right') : n.replace('right', 'left'); return { ...s, joints: s.joints.map(j => ({ joint: swap(j.joint), value: /^(head|torso)\.(turn|tilt|twist|lean)|^body\.(x|turn|roll)/.test(j.joint) ? -j.value : j.value })), poses: s.poses.map(p => ({ ...p, slot: swap(p.slot) })) }; });
const discoUp = d(1, { 'rightArm.out': 138, 'rightArm.forward': 18, 'rightArm.elbow': 4, 'rightArm.palm': 0, 'torso.lean': -7, 'torso.twist': -12, 'head.turn': -24, 'head.nod': -12 }, { rightHand: 'point', leftTouch: 'hip', leftHand: 'relaxed', expression: 'delighted' }, 0.25);
const discoDown = d(1, { 'rightArm.out': -22, 'rightArm.forward': 38, 'rightArm.elbow': 14, 'torso.lean': 6, 'torso.twist': 16, 'head.turn': 8, 'head.nod': 10 }, {}, 0.25);
const disco = [discoUp, discoDown, discoUp, discoDown], rolls = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 2, p = s => ({ [`${s}Reach.out`]: 0.02, [`${s}Reach.up`]: -0.17 + 0.09 * Math.cos(a + (s === 'left' ? 0 : Math.PI)), [`${s}Reach.front`]: 0.31 + 0.09 * Math.sin(a + (s === 'left' ? 0 : Math.PI)) }); return d(0.5, { ...p('left'), ...p('right'), ...both2('Arm.palm', 60), 'torso.lean': i < 4 ? 5 : -5, 'torso.twist': 0, 'head.turn': 0, 'head.nod': 4 }, { leftHand: 'fist', rightHand: 'fist' }); });
const robotArms = (l, r) => ({ 'leftArm.forward': l[0], 'leftArm.elbow': l[1], 'leftArm.palm': 0, 'rightArm.forward': r[0], 'rightArm.elbow': r[1], 'rightArm.palm': 0, ...both2('Arm.out', 8), ...both2('Arm.twist', 0) });
const robot = [
  [robotArms([0, 90], [0, 90]), { 'torso.twist': 0, 'head.turn': 0 }], [{ 'head.turn': 45 }], [{ 'torso.twist': 40, 'head.turn': 10 }], [robotArms([60, 90], [0, 90])], [robotArms([0, 90], [60, 90])], [{ 'torso.twist': 0, 'head.turn': 0 }],
  [{ 'head.turn': -45 }], [{ 'torso.twist': -40, 'head.turn': -10 }], [robotArms([60, 90], [60, 90])], [robotArms([60, 20], [60, 20])], [{ 'torso.twist': 0, 'head.turn': 0, 'torso.bend': 28 }], [{ 'torso.bend': 0, ...robotArms([0, 90], [0, 90]) }],
  [{ ...both2('Arm.out', 85), 'leftArm.elbow': 90, 'rightArm.elbow': 90, 'leftArm.twist': 85, 'rightArm.twist': -80 }], [{ 'leftArm.twist': -80, 'rightArm.twist': 85, 'head.tilt': 16 }], [{ 'leftArm.twist': 85, 'rightArm.twist': -80, 'head.tilt': -16 }], [{ ...robotArms([0, 90], [0, 90]), 'head.tilt': 0 }],
].map(([a, b], i) => st(0.13, { ...a, ...b }, i ? {} : { leftHand: 'open', rightHand: 'open', expression: 'blank' }, 0.37));
const waltzFrame = { 'leftArm.out': 78, 'leftArm.forward': 22, 'leftArm.elbow': 48, 'leftArm.twist': 50, 'leftArm.palm': -30, 'rightArm.out': 62, 'rightArm.forward': 42, 'rightArm.elbow': 82, 'rightArm.twist': -35, 'rightArm.palm': 40, 'head.turn': 18, 'head.tilt': 6, 'torso.bend': -5 };
const waltz = [0, 1, 2, 3].flatMap(q => { const c = [[0, 0], [0, 0.5], [0.5, 0.5], [0.5, 0]], a = c[q], b = c[(q + 1) % 4], at = (k, up, lean) => ({ 'body.x': a[0] + (b[0] - a[0]) * k, 'body.z': a[1] + (b[1] - a[1]) * k, 'body.turn': 90 * (q + k), ...both2('Leg.foot', up), 'torso.lean': lean });
  return [d(1.15, { ...waltzFrame, ...at(0.5, 0, 6) }, { expression: 'dreamy', leftHand: 'relaxed', rightHand: 'relaxed' }), d(1.15, at(0.85, 16, -3)), d(1.15, at(1, 14, 0))]; });
const salsaArms = k => ({ 'leftArm.forward': 12 - 24 * k, 'rightArm.forward': 12 + 24 * k, ...both2('Arm.elbow', 92), ...both2('Arm.out', 20), ...both2('Arm.palm', 10), 'torso.twist': 14 * k });
const salsa = [[0.2, 1, 7], [0.05, -1, -7], [0, 0.4, 5], [0, 0.4, 5], [-0.2, -1, -7], [-0.05, 1, 7], [0, -0.4, -5], [0, -0.4, -5]].map(([z, k, lean], i) => d(1, { 'body.z': z, 'body.x': lean * 0.012, 'torso.lean': lean, 'head.tilt': -lean * 0.8, ...salsaArms(k) }, i ? {} : { leftHand: 'relaxed', rightHand: 'relaxed', expression: 'delighted' }));
const twist = [18, 26, 34, 42, 34, 26, 18, 14].map((k, i) => { const s = i % 2 ? -1 : 1; return d(1, { 'body.turn': 17 * s, 'torso.twist': -34 * s, 'head.turn': 14 * s, ...both2('Leg.forward', k * 0.5), ...both2('Leg.knee', k), 'torso.bend': k * 0.22, 'leftArm.forward': 32 + 26 * s, 'rightArm.forward': 32 - 26 * s, ...both2('Arm.elbow', 88), ...both2('Arm.out', 24) }, i ? {} : { leftHand: 'fist', rightHand: 'fist', expression: 'playful' }); });
const macarena = [['rightArm', { 'rightArm.forward': 88, 'rightArm.out': 4, 'rightArm.elbow': 2, 'rightArm.palm': 88 }], ['leftArm', { 'leftArm.forward': 88, 'leftArm.out': 4, 'leftArm.elbow': 2, 'leftArm.palm': 88 }], ['', { 'rightArm.palm': -85 }], ['', { 'leftArm.palm': -85 }],
  ['', {}, { rightTouch: 'other_shoulder' }], ['', {}, { leftTouch: 'other_shoulder' }], ['', {}, { rightTouch: 'back_of_head' }], ['', {}, { leftTouch: 'back_of_head' }], ['', {}, { rightTouch: 'hip' }], ['', {}, { leftTouch: 'hip' }], ['', { 'torso.lean': 13 }], ['', { 'torso.lean': -13 }], ['', { 'torso.lean': 13 }], ['', { 'torso.lean': 0, 'body.turn': 360 }]]
  .map(([, j, p], i) => d(i === 13 ? 2 : 1, { 'torso.lean': i % 2 ? 5 : -5, ...j }, { ...(i ? {} : { leftHand: 'open', rightHand: 'open', expression: 'delighted' }), ...p }, i === 13 ? 0 : 0.3));
const floss = [1, -1, 1, -1, 1, -1, 1, -1].map((s, i) => d(0.75, { 'leftArm.out': s > 0 ? 46 : -30, 'rightArm.out': s > 0 ? -30 : 46, ...both2('Arm.forward', i % 4 < 2 ? 24 : -22), ...both2('Arm.elbow', 4), 'torso.lean': -13 * s, 'head.tilt': 9 * s, 'body.x': -0.03 * s, ...both2('Leg.knee', 12), ...both2('Leg.forward', 6) }, i ? {} : { leftHand: 'fist', rightHand: 'fist', expression: 'playful' }));
const kickStep = [d(1, { ...both2('Leg.forward', 10), ...both2('Leg.knee', 22), 'rightArm.forward': 0, 'leftArm.forward': 0, ...both2('Arm.elbow', 45), ...both2('Arm.out', 22), 'torso.bend': 5, 'torso.twist': 0 }, { leftHand: 'open', rightHand: 'open', expression: 'delighted' }),
  d(1, { 'leftLeg.forward': 58, 'leftLeg.knee': 10, 'leftLeg.foot': 25, 'rightLeg.knee': 14, 'rightLeg.forward': 6, 'rightArm.forward': 62, 'leftArm.forward': -34, 'torso.bend': -5, 'torso.twist': 14 }), d(1, { 'leftLeg.forward': 10, 'leftLeg.knee': 24, 'leftLeg.foot': 0, 'rightLeg.forward': 10, 'rightLeg.knee': 22, 'rightArm.forward': 0, 'leftArm.forward': 0, 'torso.bend': 6, 'torso.twist': 0 }),
  d(1, { 'rightLeg.forward': -34, 'rightLeg.knee': 48, 'rightLeg.foot': 20, 'leftLeg.knee': 18, 'leftLeg.forward': 12, 'rightArm.forward': -30, 'leftArm.forward': 58, 'torso.bend': 16, 'torso.twist': -14 }), d(0.01, { 'rightLeg.foot': 18 })];
const fifth = { ...both2('Arm.out', 158), ...both2('Arm.forward', 14), ...both2('Arm.elbow', 38), ...both2('Arm.twist', -20), ...both2('Arm.palm', 0) }, first = { ...both2('Arm.out', 14), ...both2('Arm.forward', 38), ...both2('Arm.elbow', 48), ...both2('Arm.twist', -38), ...both2('Arm.palm', 0) }, second = { ...both2('Arm.out', 82), ...both2('Arm.forward', 14), ...both2('Arm.elbow', 16), ...both2('Arm.twist', 0), ...both2('Arm.palm', -10) };
const ballet = [d(2, { ...first, ...both2('Leg.out', 6) }, { leftHand: 'relaxed', rightHand: 'relaxed', expression: 'dreamy' }), d(2, { ...second, ...both2('Leg.forward', 34), ...both2('Leg.knee', 62), ...both2('Leg.out', 26) }), d(2, { ...fifth, ...both2('Leg.forward', 0), ...both2('Leg.knee', 0), ...both2('Leg.out', 2), ...both2('Leg.foot', 36), 'head.nod': -8 }, {}, 0.3),
  d(1.5, { ...second, ...both2('Leg.foot', 0), ...both2('Leg.forward', 18), ...both2('Leg.knee', 34), 'body.turn': -20, 'head.nod': 0 }), d(1, { ...first, ...both2('Leg.forward', 0), ...both2('Leg.knee', 0), 'leftLeg.foot': 34, 'rightLeg.forward': 58, 'rightLeg.out': 38, 'rightLeg.knee': 118, 'rightLeg.foot': 45, 'body.turn': 200 }), d(2, { 'body.turn': 560 }), d(1.5, { ...second, 'body.turn': 720, 'leftLeg.foot': 0, 'rightLeg.forward': 0, 'rightLeg.out': 4, 'rightLeg.knee': 0, 'rightLeg.foot': 0, ...both2('Leg.knee', 6) }),
  d(2.5, { 'rightLeg.forward': -66, 'rightLeg.knee': 0, 'rightLeg.foot': 52, 'body.pitch': 22, 'leftLeg.forward': 22, 'torso.bend': -18, 'leftArm.forward': 118, 'leftArm.out': 6, 'rightArm.out': 88 }, {}, 0.4), d(2, { ...first, 'body.pitch': 0, 'torso.bend': 0, ...both2('Leg.forward', 0), ...both2('Leg.foot', 0) })];
const rock = { leftHand: 'rock', rightHand: 'rock', expression: 'determined' }, stanceWide = { ...both2('Leg.out', 13) };
const headbang = [0, 1, 2, 3].flatMap(i => [d(0.5, { ...stanceWide, 'torso.bend': 24, 'head.nod': 40, 'leftArm.out': 60, 'leftArm.forward': 30, 'leftArm.elbow': 95, 'leftArm.twist': 70, 'rightArm.out': i % 4 < 2 ? 130 : 60, 'rightArm.forward': 25, 'rightArm.elbow': i % 4 < 2 ? 30 : 95, 'rightArm.twist': i % 4 < 2 ? 0 : 70 }, i ? {} : rock), d(0.5, { 'torso.bend': 2, 'head.nod': -16 })]);
const airGuitar = Array.from({ length: 8 }, (_, i) => d(0.5, { ...stanceWide, 'leftReach.out': 0.44 - (i > 3 ? 0.14 : 0), 'leftReach.up': -0.1 - (i > 3 ? 0.06 : 0), 'leftReach.front': 0.3, 'leftArm.palm': -70, 'rightReach.out': 0.06, 'rightReach.up': i % 2 ? -0.5 : -0.3, 'rightReach.front': 0.24, 'rightArm.palm': 20, 'torso.bend': i % 2 ? 8 : -8, 'torso.lean': -8, 'torso.twist': -14, 'head.nod': i % 2 ? 24 : -14, 'head.turn': 10 }, i ? {} : { leftHand: 'cup', rightHand: 'cup', expression: 'determined' }));
const letters = [[{ ...both2('Arm.out', 142), ...both2('Arm.forward', 6), ...both2('Arm.elbow', 0) }, { leftTouch: 'none', rightTouch: 'none', leftHand: 'open', rightHand: 'open', expression: 'delighted' }], [{ 'torso.lean': 0 }, { leftTouch: 'top_of_head', rightTouch: 'top_of_head' }],
  [{ 'leftArm.out': 128, 'leftArm.forward': 20, 'leftArm.elbow': 62, 'leftArm.twist': -30, 'rightArm.out': 48, 'rightArm.forward': 20, 'rightArm.elbow': 20, 'torso.lean': -14 }, { leftTouch: 'none', rightTouch: 'none' }], [{ ...both2('Arm.out', 160), ...both2('Arm.elbow', 28), ...both2('Arm.twist', -30), 'torso.lean': 0 }, {}]].map(([j, p]) => d(1, j, p, 0.4));
const lasso = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 2; return d(0.5, { 'rightArm.out': 135 + 14 * Math.cos(a), 'rightArm.forward': 30 + 22 * Math.sin(a), 'rightArm.elbow': 42 }, i ? {} : { rightHand: 'fist', leftTouch: 'hip', expression: 'delighted' }); });
Object.assign(LIBRARY, {
  dance_slow: LIBRARY.dance, dance_cool: LIBRARY.dance,
  disco: danceOf([...disco, ...rolls, ...flipSides(disco), ...rolls], { under: 'dance_cool' }), robot: danceOf(robot, { repeat: 2 }),
  waltz: danceOf(waltz, { repeat: 2 }), salsa: danceOf(salsa, { repeat: 4 }), twist: danceOf(twist, { repeat: 3 }),
  macarena: danceOf(macarena, { repeat: 4 }), floss: danceOf(floss, { repeat: 4 }), charleston: danceOf([...kickStep, ...kickStep, ...flipSides([...kickStep, ...kickStep])], { repeat: 2 }),
  ballet: danceOf(ballet), headbang: danceOf(headbang, { repeat: 3 }), air_guitar: danceOf(airGuitar, { repeat: 4 }), ymca: danceOf([...letters, ...lasso], { under: 'dance_cool', repeat: 2 }),
  // Waves with a character of their own.
  wave_small: mv([st(0.5, { 'rightReach.out': 0.24, 'rightReach.up': 0.02, 'rightReach.front': 0.26, 'rightArm.palm': -82, 'head.tilt': -9, 'shoulders.shrug': 0.25 }, { rightHand: 'open', expression: 'shy' }), ...Array.from({ length: 9 }, (_, i) => st(0.11, Object.fromEntries(['index', 'middle', 'ring', 'pinky'].map((f, n) => [`rightHand.${f}`, 0.4 + 0.4 * Math.sin(i * 1.9 - n * 0.8)]))))]),
  wave_excited: mv([st(0.35, { ...both2('Arm.out', 150), ...both2('Arm.forward', 14), ...both2('Arm.elbow', 22), ...both2('Leg.foot', 20) }, { ...flat, expression: 'excited' }), ...Array.from({ length: 10 }, (_, i) => st(0.17, { ...both2('Arm.out', i % 2 ? 128 : 158), ...both2('Arm.wave', i % 2 ? -20 : 20), ...both2('Leg.foot', i % 2 ? 0 : 24), 'head.tilt': i % 4 < 2 ? 5 : -5 }))]),
  wave_goodbye: mv([st(0.8, { 'rightArm.out': 128, 'rightArm.forward': 22, 'rightArm.elbow': 28, 'rightArm.palm': 70, 'torso.lean': 3, 'head.tilt': 7 }, { rightHand: 'open', expression: 'smile' }), ...[1, -1, 1, -1, 1].map(k => st(0.42, { 'rightArm.out': 128 + 13 * k, 'rightArm.elbow': 28 - 12 * k, 'rightArm.wave': 16 * k })), st(0.8, { 'rightArm.out': 40, 'rightArm.elbow': 70 }, { expression: 'wistful' }, 0.5)]),
  wave_royal: mv([st(0.6, { 'rightArm.out': 40, 'rightArm.forward': 34, 'rightArm.elbow': 118, 'rightArm.twist': 24, 'head.nod': -5 }, { rightHand: 'cup', expression: 'smug' }), ...[1, -1, 1, -1, 1, -1].map(k => st(0.34, { 'rightArm.palm': 50 + 34 * k, 'rightArm.wave': 7 * k }))]),
});
// With something in her hands, for the things there are to do at home.
Object.assign(LIBRARY, {
  drink: mv([st(0.7, { 'rightReach.out': 0.18, 'rightReach.up': -0.25, 'rightReach.front': 0.3 }, { rightHand: 'cup' }, 1), st(0.8, { 'head.nod': -6 }, { rightTouch: 'mouth' }, 1.2), st(0.8, { 'rightReach.out': 0.18, 'rightReach.up': -0.25, 'rightReach.front': 0.3, 'head.nod': 0 }, {}, 1)]),
  hold_drink: mv([st(0.7, { 'rightReach.out': 0.18, 'rightReach.up': -0.25, 'rightReach.front': 0.3 }, { rightHand: 'cup' }, 8)]),
  read_paper: mv([st(0.7, { ...both2('Reach.out', 0.14), ...both2('Reach.up', -0.2), ...both2('Reach.front', 0.33), 'head.nod': 14 }, { leftHand: 'cup', rightHand: 'cup', gaze: 'down' }, 8)]),
  work_counter: mv([st(0.7, { ...both2('Reach.out', 0.14), ...both2('Reach.up', -0.38), ...both2('Reach.front', 0.34), 'head.nod': 16 }, { gaze: 'down' }, 0.3), ...Array.from({ length: 6 }, (_, i) => st(0.7, { 'leftReach.front': i % 2 ? 0.3 : 0.38, 'rightReach.front': i % 2 ? 0.38 : 0.3 }))]),
});
for (const n of ['dance', 'dance_slow', 'dance_cool', 'dance_silly', 'dance_wild']) LIBRARY[n] = { ...LIBRARY[n], dance: true };
// Faces that move.
Object.assign(LIBRARY, {
  roll_eyes: mv([st(0.25, { 'head.tilt': 5, 'head.nod': -4 }, { gaze: 'left', expression: 'annoyed' }), st(0.3, {}, { gaze: 'up' }, 0.25), st(0.3, { 'head.turn': -10 }, { gaze: 'right' }, 0.2)]),
  gasp: mv([st(0.18, { 'head.nod': -8, 'shoulders.shrug': 0.4, 'torso.bend': -5 }, { expression: 'shocked', rightTouch: 'mouth', rightHand: 'open' }, 1.4)]),
  raise_eyebrow: mv([st(0.3, { 'head.tilt': -5, 'head.nod': 4 }, { expression: 'skeptical' }, 2)]),
  puff_cheeks: mv([st(0.3, {}, { expression: 'pouting' }, 0.2), st(0.4, { 'face.cheekPuff': 0.9, 'face.mouthPressLeft': 0.5, 'face.mouthPressRight': 0.5 }, {}, 1.4)]),
  sigh: mv([st(0.7, { 'shoulders.shrug': 0.45, 'head.nod': -6, 'torso.bend': -3 }, { gaze: 'up' }), st(0.9, { 'shoulders.shrug': 0, 'head.nod': 12, 'torso.bend': 5, 'face.mouthFunnel': 0.35, 'face.jawOpen': 0.12 }, { gaze: 'down', expression: 'disappointed' }, 0.6)]),
});
for (const e of Object.keys(EXPRESSIONS)) LIBRARY[`face_${e}`] = mv([st(e === 'wink' ? 0.15 : 0.35, {}, { expression: e }, e === 'wink' ? 0.35 : 5)]);
for (const g of Object.keys(GAZE)) LIBRARY[`look_${g}`] = mv([st(0.4, g === 'closed' || g === 'viewer' ? {} : { 'head.turn': GAZE[g][0] * 0.8, 'head.nod': -GAZE[g][1] * 0.7 }, { gaze: g }, 2.5)]);
export const MOVE_NAMES = Object.keys(LIBRARY);

// Plain commands answered on the PC with no model call, so they start at once and work without a key.
const QUICK = [
  [/^(stop|freeze|hold still|don'?t move)$/, 'STOP'],
  [/^(relax|reset|stand (up|normally|straight)|at ease|(put )?(your )?(arms?|hands?) down|get up|turn back( around)?|face me)$/, 'REST'],
  [/^wave (your )?left( hand)?$/, 'wave_left'], [/^wave( your)?( right)?( hand)?( (at|to) me)?$/, 'wave'],
  [/^nod( your head)?$/, 'nod'], [/^shake your head$/, 'shake_head'], [/^tilt your head$/, 'tilt_head'], [/^shrug( your shoulders)?$/, 'shrug'],
  [/^(give me a )?thumbs? up$/, 'thumbs_up'], [/^(make a |do a |give me a )?peace sign$/, 'peace'], [/^(clap|applaud)( your hands)?$/, 'clap'],
  [/^(take a )?bow$/, 'bow'], [/^jump( up)?$/, 'jump'], [/^jump forwards?$/, 'jump_forward'], [/^((do (a )?)?(ballet )?leap|leap (across the room|through the air))$/, 'leap'], [/^(do (a )?)?(flying|spin(ning)?|karate|jump(ing)?) kick$/, 'flying_kick'], [/^(crouch|squat)( down)?$/, 'crouch'], [/^spin( around)?$/, 'spin'], [/^dance( for me)?$/, 'dance'], [/^(dance silly|do a (silly|funny) dance)$/, 'dance_silly'], [/^(dance wildly|go wild)$/, 'dance_wild'],
  [/^((do a )?slow dance|dance slow(ly)?)$/, 'dance_slow'], [/^(dance cool(ly)?|do a cool dance|bust a move|show me your moves)$/, 'dance_cool'], [/^((do|dance) (the |some |a )?)?(disco|robot|waltz|salsa|twist|macarena|floss|charleston|ballet|ymca)( dance)?$/, m => m[4]], [/^headbang$/, 'headbang'], [/^(play |do (some )?)?(the )?air guitar$/, 'air_guitar'],
  [/^(do a )?(little|small|tiny|shy) wave$/, 'wave_small'], [/^(wave (excitedly|like crazy)|do an excited wave)$/, 'wave_excited'], [/^(wave (goodbye|bye)|say goodbye)$/, 'wave_goodbye'], [/^(do a )?(royal wave|wave like (a|the) queen)$/, 'wave_royal'],
  [/^roll your eyes$/, 'roll_eyes'], [/^gasp$/, 'gasp'], [/^raise (an|your|one) eyebrow$/, 'raise_eyebrow'], [/^puff( out)? your cheeks$/, 'puff_cheeks'], [/^sigh$/, 'sigh'], [/^pout$/, 'face_pouting'], [/^cheer$/, 'cheer'], [/^(wave with both (hands|arms)|wave both (hands|arms)|do a big wave)$/, 'wave_big'], [/^(roll|stretch) your neck$/, 'roll_neck'], [/^scratch your head$/, 'scratch_head'], [/^(look at|check) your nails$/, 'check_nails'], [/^shake (out )?your arms$/, 'shake_arms'], [/^laugh (hard|really hard|out loud)$/, 'laugh_hard'],
  [/^sit( down)?( on the (sofa|couch))?$/, 'sit'], [/^sit( down)? on the (floor|ground|rug)$/, 'sit_floor'], [/^(raise|lift) your left (hand|arm)$/, 'raise_left_hand'], [/^(raise|lift) your( right)? (hand|arm)$/, 'raise_right_hand'],
  [/^(raise|lift|put) (both )?(your )?(hands|arms)( up)?( in the air)?$|^hands up$/, 'arms_up'], [/^(put your )?hands on (your )?hips$/, 'hands_on_hips'],
  [/^(cross|fold) your arms$/, 'cross_arms'], [/^point (at|to) me$/, 'point_at_viewer'], [/^turn around$/, 'turn_around'],
  [/^(come|step|move|walk) (a bit |a little )?(closer|here|forward|towards? me)$/, 'come_closer'], [/^(step|move|walk) (a bit |a little )?(back|backwards?|away)$/, 'step_back'],
  [/^(lie|lay) down( on (your back|the floor))?$/, 'lie_down'], [/^kneel( down)?$/, 'kneel'],
  [/^(do (a |an? )?)?hand ?stands?$/, 'handstand'], [/^(do (a )?)?cart ?wheels?$/, 'cartwheel'], [/^(do (a )?)?back ?flips?$/, 'backflip'], [/^(do (a )?)?(front ?flips?|flip|somersault in the air)$/, 'front_flip'], [/^(do (a )?)?(forward roll|somersault|roly poly)$/, 'forward_roll'],
  [/^(do (the )?|do a )?splits?$/, 'splits'], [/^(do (the )?)?side splits?$/, 'side_splits'], [/^(do (a )?)?plank$/, 'plank'], [/^(do (some |a )?)?(push|press)[ -]?ups?$/, 'push_ups'], [/^(do (some |a )?)?sit[ -]?ups?$/, 'sit_ups'], [/^(do (a )?)?(bridge|backbend)$/, 'bridge'], [/^(do (a )?|do the )?downward(s)? dog$/, 'downward_dog'],
  [/^(get )?(down )?on all fours$|^on your hands and knees$/, 'all_fours'], [/^(do (a )?)?high kick$/, 'high_kick'], [/^(do (a )?)?lunge$/, 'lunge'], [/^(do (some )?)?squats$/, 'squats'], [/^(do (some )?)?(jumping jacks|star jumps)$/, 'jumping_jacks'], [/^(do (an )?)?arabesque$/, 'arabesque'], [/^(do (the |a )?)?tree pose$/, 'tree_pose'],
  [/^(lie|lay)( down)? on your side$/, 'lie_on_side'], [/^(lie|lay)( down)? on your (front|stomach|tummy|belly)$/, 'lie_on_front'], [/^(have a |do a )?stretch$/, 'stretch'], [/^yawn$/, 'yawn'], [/^(hug me|(give me )?a? ?hug)$/, 'hug'],
  [/^(beckon( me)?|wave me over)$/, 'beckon'], [/^(tuck|fix) your hair( behind your ear)?$/, 'tuck_hair'], [/^look around$/, 'look_around'], [/^giggle$/, 'giggle'], [/^salute( me)?$/, 'salute'], [/^(do a )?curtsy$/, 'curtsy'],
  [/^(flex|show me your muscles|flex your muscles)$/, 'flex'], [/^(stand|balance) on one (leg|foot)$/, 'stand_on_one_leg'], [/^(stand|go up) on (your )?tiptoes?$/, 'tiptoe'], [/^(do a )?kick$/, 'kick'], [/^march( on the spot| in place)?$/, 'march'], [/^sway$/, 'sway'], [/^shiver$/, 'shiver'],
  [/^blow (me )?a kiss$/, 'blow_kiss'], [/^wink( at me)?$/, 'face_wink'], [/^smile( for me)?$/, 'face_smile'], [/^laugh$/, 'laugh'], [/^frown$/, 'face_sad'],
  [new RegExp(`^(look|act|be|make an?|do an?) (${Object.keys(EXPRESSIONS).join('|')})( face)?$`), m => `face_${m[2]}`], [/^look (up|down|left|right)$/, m => `look_${m[1]}`],
  [/^(look at me|open your eyes)$/, 'look_viewer'], [/^close your eyes$/, 'look_closed'],
];
export function quickMatch(text) {
  const t = text.toLowerCase().replace(/[.!?,]+/g, '').trim().replace(/^(hey |ok |okay |now )+/, '')
    .replace(/^(please |can you |could you |will you |would you )+/, '').replace(/( please| for me| now)+$/, '').trim();
  for (const [re, name] of QUICK) { const m = t.match(re); if (m) return typeof name === 'function' ? name(m) : name; }
  return null;
}
