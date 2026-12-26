// The movement vocabulary shared by the command reader, the chat model and the 3D body.
// Every body part is a number (usually degrees). A move is a list of steps that set some of them.

const arm = side => ({
  [`${side}Arm.forward`]: [-60, 180, 'arm swings forward: 0 hangs down, 90 points straight ahead, 180 overhead'],
  [`${side}Arm.out`]: [-30, 180, 'arm swings out sideways: 0 hangs down, 90 straight out to the side, 180 overhead'],
  [`${side}Arm.twist`]: [-90, 90, 'turns the upper arm; positive swings a bent forearm outward, negative across the body'],
  [`${side}Arm.elbow`]: [0, 150, 'elbow bend: 0 straight, 90 right angle'],
  [`${side}Arm.palm`]: [-90, 100, 'forearm roll: 0 palm faces the body, 90 palm faces back or down, -90 palm faces forward or up'],
  [`${side}Arm.wrist`]: [-70, 70, 'wrist bend, positive toward the palm'],
  [`${side}Arm.wave`]: [-40, 40, 'wrist side to side'],
});
const leg = side => ({
  [`${side}Leg.forward`]: [-45, 125, 'thigh lifts forward; 90 is level'],
  [`${side}Leg.out`]: [-15, 80, 'leg out to the side'],
  [`${side}Leg.knee`]: [0, 150, 'knee bend'],
  [`${side}Leg.foot`]: [-35, 50, 'points the toes, positive is tiptoe'],
});
const hand = side => Object.fromEntries(['thumb', 'index', 'middle', 'ring', 'pinky'].map(f =>
  [`${side}Hand.${f}`, [0, 1, `${f} curl: 0 straight, 1 fully curled`]]));

export const JOINTS = {
  'head.turn': [-80, 80, 'positive to her left'],
  'head.nod': [-45, 45, 'positive looks down'],
  'head.tilt': [-40, 40, 'positive toward her left shoulder'],
  'torso.bend': [-30, 100, 'positive bends forward'],
  'torso.twist': [-60, 60, 'positive to her left'],
  'torso.lean': [-40, 40, 'positive to her left'],
  'body.turn': [-720, 720, 'turns the whole body, positive to her left; 180 faces away'],
  'body.pitch': [-90, 90, '-90 lies on her back, 90 lies face down'],
  'body.x': [-1.5, 1.5, 'where she stands in metres, positive to her left; she walks there'],
  'body.z': [-2, 1.2, 'where she stands in metres, positive toward the viewer; she walks there'],
  'body.jump': [0, 0.5, 'height off the ground in metres'],
  'shoulders.shrug': [0, 1, 'raises both shoulders'],
  ...arm('left'), ...arm('right'), ...leg('left'), ...leg('right'), ...hand('left'), ...hand('right'),
};

export const FACE = ['browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'cheekPuff',
  'cheekSquintLeft', 'cheekSquintRight', 'eyeBlinkLeft', 'eyeBlinkRight', 'eyeSquintLeft', 'eyeSquintRight', 'eyeWideLeft',
  'eyeWideRight', 'jawForward', 'jawLeft', 'jawOpen', 'jawRight', 'mouthFrownLeft', 'mouthFrownRight', 'mouthFunnel',
  'mouthLeft', 'mouthPressLeft', 'mouthPressRight', 'mouthPucker', 'mouthRight', 'mouthSmileLeft', 'mouthSmileRight',
  'mouthStretchLeft', 'mouthStretchRight', 'noseSneerLeft', 'noseSneerRight', 'tongueOut'];
for (const f of FACE) JOINTS[`face.${f}`] = [0, 1, ''];

export const REST = {
  'leftArm.out': 9, 'rightArm.out': 9, 'leftArm.elbow': 14, 'rightArm.elbow': 14, 'leftArm.forward': 2, 'rightArm.forward': 2,
  'leftArm.palm': 15, 'rightArm.palm': 15, 'leftLeg.out': 3, 'rightLeg.out': 3,
};
for (const s of ['left', 'right']) Object.assign(REST, {
  [`${s}Hand.thumb`]: 0.15, [`${s}Hand.index`]: 0.15, [`${s}Hand.middle`]: 0.22, [`${s}Hand.ring`]: 0.28, [`${s}Hand.pinky`]: 0.32 });
export const rest = j => REST[j] ?? 0;

export const TOUCH = ['none', 'nose', 'mouth', 'chin', 'cheek', 'ear', 'eye', 'forehead', 'top_of_head', 'back_of_head', 'neck',
  'heart', 'stomach', 'hip', 'other_shoulder', 'other_elbow', 'other_hand', 'behind_back', 'knee', 'toes'];
export const HANDS = { //            thumb index middle ring pinky
  relaxed: [0.15, 0.15, 0.22, 0.28, 0.32], open: [0, 0, 0, 0, 0], fist: [0.8, 1, 1, 1, 1], point: [0.8, 0, 1, 1, 1],
  thumbs_up: [0, 1, 1, 1, 1], peace: [0.9, 0, 0, 1, 1], ok: [0.55, 0.62, 0.1, 0.05, 0], rock: [0.8, 0, 1, 1, 0], cup: [0.4, 0.45, 0.45, 0.45, 0.45],
};
const both = (n, v) => ({ [`${n}Left`]: v, [`${n}Right`]: v });
export const EXPRESSIONS = {
  neutral: { ...both('mouthSmile', 0.06) },
  smile: { ...both('mouthSmile', 0.55), ...both('cheekSquint', 0.3), ...both('eyeSquint', 0.15) },
  laugh: { ...both('mouthSmile', 0.62), jawOpen: 0.26, ...both('cheekSquint', 0.6), ...both('eyeSquint', 0.35), browInnerUp: 0.15 },
  playful: { mouthSmileLeft: 0.65, mouthSmileRight: 0.25, browOuterUpLeft: 0.5, ...both('eyeSquint', 0.2) },
  warm: { ...both('mouthSmile', 0.35), browInnerUp: 0.2, ...both('eyeSquint', 0.15) },
  sad: { ...both('mouthFrown', 0.6), browInnerUp: 0.75, ...both('eyeSquint', 0.15) },
  concerned: { ...both('mouthFrown', 0.22), browInnerUp: 0.6, ...both('browDown', 0.15) },
  angry: { ...both('browDown', 0.9), ...both('mouthFrown', 0.35), ...both('noseSneer', 0.35), ...both('eyeSquint', 0.35), ...both('mouthPress', 0.4) },
  surprised: { ...both('browOuterUp', 0.8), browInnerUp: 0.7, ...both('eyeWide', 0.7), jawOpen: 0.3 },
  scared: { browInnerUp: 0.9, ...both('eyeWide', 0.8), ...both('mouthStretch', 0.5), jawOpen: 0.12 },
  thinking: { browDownLeft: 0.35, browOuterUpRight: 0.45, mouthLeft: 0.25, ...both('mouthPress', 0.25) },
  disgusted: { ...both('noseSneer', 0.8), ...both('browDown', 0.45), ...both('mouthFrown', 0.4) },
  sleepy: { ...both('eyeBlink', 0.55), browInnerUp: 0.2 },
  wink: { eyeBlinkLeft: 1, mouthSmileLeft: 0.6, mouthSmileRight: 0.35, cheekSquintLeft: 0.5 },
  kiss: { mouthPucker: 0.9, ...both('eyeBlink', 0.25) },
};
export const GAZE = { viewer: [0, 0], up: [0, 25], down: [0, -25], left: [32, 0], right: [-32, 0], closed: [0, 0] };

export const SLOTS = ['leftTouch', 'rightTouch', 'leftHand', 'rightHand', 'expression', 'gaze'];
const VALUES = { leftTouch: TOUCH, rightTouch: TOUCH, leftHand: Object.keys(HANDS), rightHand: Object.keys(HANDS),
  expression: Object.keys(EXPRESSIONS), gaze: Object.keys(GAZE) };
export const ALL_VALUES = [...new Set(Object.values(VALUES).flat())];

// Turns anything a model returns into a safe move: unknown names dropped, numbers clamped, lengths capped.
export function cleanMove(raw) {
  if (!raw || !Array.isArray(raw.steps)) return null;
  const num = (v, lo, hi, d) => Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d;
  const steps = raw.steps.slice(0, 16).map(s => ({
    seconds: num(s.seconds, 0.08, 6, 0.6), hold: num(s.hold, 0, 20, 0),
    joints: (s.joints ?? []).filter(j => JOINTS[j.joint]).map(j => ({ joint: j.joint, value: num(j.value, JOINTS[j.joint][0], JOINTS[j.joint][1], rest(j.joint)) })),
    poses: (s.poses ?? []).filter(p => VALUES[p.slot]?.includes(p.value)).map(p => ({ slot: p.slot, value: p.value })),
  })).filter(s => s.joints.length || s.poses.length || s.hold);
  if (!steps.length) return null;
  return { steps, repeat: Math.round(num(raw.repeat, 1, 12, 1)), after: raw.after === 'hold' ? 'hold' : 'rest' };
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
  spin: mv([st(1.6, { 'body.turn': 360, 'leftArm.out': 35, 'rightArm.out': 35 }, { expression: 'smile' })]),
  dance: mv([st(0.4, { 'torso.lean': 10, 'torso.twist': 12, 'leftArm.elbow': 95, 'rightArm.elbow': 80, 'leftArm.out': 35, 'rightArm.out': 18, 'leftLeg.forward': 16, 'leftLeg.knee': 32, 'head.tilt': 8 }, { leftHand: 'relaxed', rightHand: 'relaxed', expression: 'smile' }),
    st(0.4, { 'torso.lean': -10, 'torso.twist': -12, 'leftArm.elbow': 80, 'rightArm.elbow': 95, 'leftArm.out': 18, 'rightArm.out': 35, 'leftLeg.forward': 0, 'leftLeg.knee': 0, 'rightLeg.forward': 16, 'rightLeg.knee': 32, 'head.tilt': -8 }),
    st(0.4, { 'torso.lean': 8, 'leftArm.forward': 140, 'rightArm.forward': 140, 'leftArm.elbow': 40, 'rightArm.elbow': 40, 'rightLeg.forward': 0, 'rightLeg.knee': 0, 'leftLeg.forward': 14, 'leftLeg.knee': 28 }),
    st(0.4, { 'torso.lean': -8, 'leftArm.forward': 20, 'rightArm.forward': 20, 'leftLeg.forward': 0, 'leftLeg.knee': 0, 'rightLeg.forward': 14, 'rightLeg.knee': 28 })], 'rest', 3),
  raise_right_hand: raise('right'), raise_left_hand: raise('left'),
  arms_up: mv([st(0.7, { 'leftArm.out': 165, 'rightArm.out': 165, 'leftArm.elbow': 10, 'rightArm.elbow': 10 }, { leftHand: 'open', rightHand: 'open' })], 'hold'),
  blow_kiss: mv([st(0.5, {}, { rightTouch: 'mouth', rightHand: 'open', expression: 'kiss' }, 0.35), st(0.45, { 'rightArm.forward': 65, 'rightArm.elbow': 40, 'rightArm.palm': -80 }, { rightTouch: 'none', expression: 'smile' }, 0.6)]),
  facepalm: mv([st(0.45, { 'head.nod': 18 }, { rightTouch: 'forehead', rightHand: 'open', gaze: 'closed' }, 1.3)]),
  turn_around: mv([st(1.2, { 'body.turn': 180 })], 'hold'),
  come_closer: mv([st(1.4, { 'body.z': 0.7 })], 'hold'), step_back: mv([st(1.4, { 'body.z': -0.8 })], 'hold'),
  sit: mv([st(1.5, { 'leftLeg.forward': 110, 'rightLeg.forward': 110, 'leftLeg.knee': 46, 'rightLeg.knee': 46, 'leftLeg.out': 6, 'rightLeg.out': 6, 'torso.bend': 24, 'head.nod': -14 }, { leftTouch: 'knee', rightTouch: 'knee' })], 'hold'),
};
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
  [/^(take a )?bow$/, 'bow'], [/^jump( up)?$/, 'jump'], [/^(crouch|squat)( down)?$/, 'crouch'], [/^spin( around)?$/, 'spin'], [/^dance( for me)?$/, 'dance'],
  [/^sit( down)?( on the floor)?$/, 'sit'], [/^(raise|lift) your left (hand|arm)$/, 'raise_left_hand'], [/^(raise|lift) your( right)? (hand|arm)$/, 'raise_right_hand'],
  [/^(raise|lift|put) (both )?(your )?(hands|arms)( up)?( in the air)?$|^hands up$/, 'arms_up'], [/^(put your )?hands on (your )?hips$/, 'hands_on_hips'],
  [/^(cross|fold) your arms$/, 'cross_arms'], [/^point (at|to) me$/, 'point_at_viewer'], [/^turn around$/, 'turn_around'],
  [/^(come|step|move|walk) (a bit |a little )?(closer|here|forward|towards? me)$/, 'come_closer'], [/^(step|move|walk) (a bit |a little )?(back|backwards?|away)$/, 'step_back'],
  [/^blow (me )?a kiss$/, 'blow_kiss'], [/^wink( at me)?$/, 'face_wink'], [/^smile( for me)?$/, 'face_smile'], [/^laugh$/, 'face_laugh'], [/^frown$/, 'face_sad'],
  [/^(look|act|be) (sad|angry|surprised|scared|sleepy)$/, m => `face_${m[2]}`], [/^look (up|down|left|right)$/, m => `look_${m[1]}`],
  [/^(look at me|open your eyes)$/, 'look_viewer'], [/^close your eyes$/, 'look_closed'],
];
export function quickMatch(text) {
  const t = text.toLowerCase().replace(/[.!?,]+/g, '').trim().replace(/^(hey |ok |okay |now )+/, '')
    .replace(/^(please |can you |could you |will you |would you )+/, '').replace(/( please| for me| now)+$/, '').trim();
  for (const [re, name] of QUICK) { const m = t.match(re); if (m) return typeof name === 'function' ? name(m) : name; }
  return null;
}
