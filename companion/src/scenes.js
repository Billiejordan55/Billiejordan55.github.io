// Which recordings belong to what she does, and the face that goes with each. The names are the ones in motion/clips.txt.
// face: [how far through, expression]. feet: 'still' keeps her feet planted. whole: uses her legs, so she gets up for it. end: how she is left.
const quiet = { feet: 'still' }, dances = { dance: 20, look: 0.35, whole: true }, stunt = { look: 0, whole: true }; // dance: how many seconds it goes on for
// goes: how far the recording takes her, in metres: [to her left, ahead]. side: which way she would rather go, seen from where she stands: 1 her left, -1 her right, 0 ahead.
// through: each stretch of the dance is danced to its end.
export const SCENES = {
  wave: { clips: ['wave_01', 'm_wave_01', 'm_wave_02'], face: [[0, 'smile']], ...quiet },
  wave_left: { clips: ['wave_01~', 'm_wave_01~', 'm_wave_02~'], face: [[0, 'smile']], ...quiet },
  wave_big: { clips: ['wave_02', 'wave_02~'], face: [[0, 'surprised'], [0.12, 'smile'], [0.4, 'laugh'], [0.7, 'smile']], ...quiet },
  cheer: { clips: ['cheer_01', 'cheer_04', 'cheer_05', 'm_cheer_04', 'm_cheer_05'], face: [[0, 'surprised'], [0.1, 'laugh'], [0.85, 'smile']], whole: true },
  clap: { clips: ['claphands_01', 'claphands_02'], face: [[0, 'smile']], ...quiet },
  giggle: { clips: ['gestic_laugh_low'], face: [[0, 'smile'], [0.08, 'laugh'], [0.8, 'smile']], shake: 0.6, ...quiet },
  laugh: { clips: ['gestic_laugh_loud'], face: [[0, 'smile'], [0.05, 'laugh'], [0.82, 'smile']], shake: 1, ...quiet },
  laugh_hard: { clips: ['gestic_laugh_extreme'], face: [[0, 'laugh'], [0.9, 'smile']], shake: 1.2, whole: true },
  shrug: { clips: ['gestic_shrug_02'], face: [[0, 'unsure'], [0.8, 'warm']], ...quiet },
  think: { clips: ['gestic_thoughtful_01'], face: [[0, 'thinking'], [0.72, 'warm']], ...quiet },
  nod: { clips: ['gestic_listen_accept_01', 'gestic_listen_accept_02', 'gestic_listen_accept_03'], face: [[0, 'warm']], ...quiet },
  shake_head: { clips: ['gestic_listen_deny_02', 'gestic_listen_deny_03', 'gestic_listen_deny_04'], face: [[0, 'concerned']], ...quiet },
  stretch: { clips: ['idle_stretch_arms_01'], face: [[0, 'sleepy'], [0.75, 'warm']], ...quiet },
  yawn: { clips: ['idle_yawn_01'], face: [[0, 'sleepy'], [0.14, 'yawn'], [0.62, 'sleepy'], [0.85, 'neutral']], ...quiet },
  tuck_hair: { clips: ['idle_touch_hair_01'], face: [[0, 'warm']], ...quiet },
  look_around: { clips: ['idle_look_around_01', 'idle_look_around_03'], face: [[0, 'curious']], look: 0, ...quiet },
  roll_neck: { clips: ['idle_roll_head_02'], face: [[0, 'sleepy'], [0.8, 'neutral']], look: 0, ...quiet },
  shake_arms: { clips: ['idle_shake_arms_01'], face: [[0, 'neutral']], ...quiet },
  scratch_head: { clips: ['idle_scratch_head_01'], face: [[0, 'unsure']], ...quiet },
  check_nails: { clips: ['idle_finger_nail_01'], face: [[0, 'playful']], look: 0.1, ...quiet },
  act_annoyed: { clips: ['idle_angry_01'], face: [[0, 'annoyed']], look: 0.5, ...quiet },
  invite: { clips: ['invite_sit'], face: [[0, 'smile']], ...quiet },
  dance: { clips: ['dancing_affective', 'dancing_cool', 'm_dancing_cool', 'dancing_silly', 'dancing_aggressive'], mood: true, ...dances, face: [[0, 'smile'], [0.35, 'playful'], [0.6, 'smile'], [0.85, 'delighted']] },
  dance_slow: { clips: ['dancing_neutral', 'm_dancing_neutral', 'dancing_affective'], ...dances, face: [[0, 'warm'], [0.5, 'dreamy'], [0.8, 'smile']] },
  dance_cool: { clips: ['dancing_cool', 'm_dancing_cool'], ...dances, face: [[0, 'smug'], [0.4, 'smile'], [0.7, 'playful']] },
  dance_silly: { clips: ['dancing_silly', 'm_dancing_silly'], ...dances, face: [[0, 'laugh'], [0.4, 'playful'], [0.7, 'delighted']] },
  dance_wild: { clips: ['dancing_aggressive', 'm_dancing_aggressive'], ...dances, face: [[0, 'determined'], [0.5, 'delighted']], look: 0.25 },
  salsa: { clips: ['c_060_03', 'c_060_12', 'c_061_15'], ...dances, through: true, face: [[0, 'smile'], [0.4, 'delighted'], [0.7, 'playful']] },
  cartwheel: { clips: ['c_049_06'], goes: [0, 2.5], side: 1, face: [[0, 'determined'], [0.75, 'delighted']], ...stunt },
  cartwheel_right: { clips: ['c_049_06~'], goes: [0, 2.5], side: -1, face: [[0, 'determined'], [0.75, 'delighted']], ...stunt },
  forward_roll: { clips: ['c_128_10'], goes: [0.26, 3], side: 1, face: [[0, 'determined'], [0.7, 'smile']], ...stunt },
  leap: { clips: ['c_049_05'], goes: [-0.2, 3], side: 1, face: [[0, 'delighted']], ...stunt },
  flying_kick: { clips: ['c_090_06'], goes: [-2.55, -0.25], side: -1, face: [[0, 'determined'], [0.8, 'smug']], ...stunt },
  jump: { clips: ['c_013_42'], face: [[0, 'playful'], [0.5, 'delighted']], ...stunt },
  jump_forward: { clips: ['c_118_20'], goes: [0, 1.05], side: 0, face: [[0, 'playful'], [0.5, 'delighted']], ...stunt },
  jumping_jacks: { clips: ['c_014_06'], face: [[0, 'smile']], look: 0.4, whole: true },
  drink: { clips: ['drink_drinking'], face: [[0, 'warm']], ...quiet },
  hold_drink: { clips: ['drink_idle'], face: [[0, 'content']], ...quiet },
  read_paper: { clips: ['newspaper_hand_idle'], face: [[0, 'focused']], look: 0.1, ...quiet },
  work_counter: { clips: ['work_mid'], face: [[0, 'focused']], look: 0.2, ...quiet },
  crouch: { clips: ['crouch_in'], end: 'crouch', whole: true },
  crouch_up: { clips: ['crouch_out'], end: 'stand', whole: true },
  sit_down: { clips: ['sit_down_chair_01'], end: 'sit', look: 0.3, whole: true },
  sit_up: { clips: ['sit_stand_up_chair_01'], end: 'stand', look: 0.5, whole: true },
};
// What she dances to calm, warm and bright music.
export const DANCE_MOOD = {
  calm: ['dancing_neutral', 'm_dancing_neutral', 'dancing_affective'], warm: ['dancing_affective', 'dancing_cool', 'm_dancing_cool', 'm_dancing_neutral'],
  bright: ['dancing_cool', 'm_dancing_cool', 'dancing_silly', 'm_dancing_silly', 'dancing_aggressive', 'm_dancing_aggressive'],
};
export const REST_POOL = ['idle_breathe_02', 'idle_neutral_01', 'idle_neutral_02', 'idle_neutral_03', 'idle_neutral_05', 'idle_neutral_06', 'idle_neutral_09', 'idle_move_01', 'idle_waiting_01'];
export const CALM = ['idle_breathe_02', 'idle_neutral_01']; // under a computed move, where a habit of her own would get in the way
export const FIDGETS = ['idle_touch_hair_01', 'idle_touch_face_01', 'idle_look_around_01', 'idle_look_around_03', 'idle_roll_head_02', 'idle_finger_nail_01', 'idle_shake_arms_01'];
export const LISTEN = ['gestic_listen_neutral_01', 'gestic_listen_neutral_02', 'gestic_listen_accept_05'];
export const SEATED = ['sit_chair_breathe_01', 'sit_chair_idle_neutral_01', 'sit_chair_idle_neutral_02', 'sit_chair_idle_relaxed_01', 'sit_chair_idle_waiting_01'];
export const SEATED_FIDGETS = ['sit_chair_idle_touch_hair'];
export const TALK = {
  calm: ['gestic_talk_neutral_01', 'gestic_talk_neutral_02', 'gestic_talk_neutral_03', 'gestic_talk_relaxed_01', 'gestic_talk_relaxed_02', 'gestic_talk_self-assured_02'],
  bright: ['gestic_talk_excited_01', 'gestic_talk_excited_02', 'gestic_talk_relaxed_01', 'gestic_talk_neutral_03'],
  sad: ['gestic_talk_sad_01'], angry: ['gestic_talk_angry_01'],
};
// The way she talks follows her expression.
export const TONE = { smile: 'bright', laugh: 'bright', playful: 'bright', surprised: 'bright', sad: 'sad', concerned: 'sad', angry: 'angry', disgusted: 'angry', annoyed: 'angry',
  delighted: 'bright', excited: 'bright', amazed: 'bright', smug: 'bright', proud: 'bright', disappointed: 'sad', hurt: 'sad', tearful: 'sad', guilty: 'sad', wistful: 'sad', furious: 'angry', frustrated: 'angry' };
// Recordings whose fingers don't move. Hers are computed during these.
export const STILL_HANDS = ['idle_breathe_02', 'idle_neutral_01', 'idle_neutral_02', 'idle_neutral_03', 'idle_neutral_05', 'idle_move_01', 'idle_roll_head_02', 'idle_shake_arms_01', 'gestic_listen_accept_01', 'gestic_listen_deny_03', 'walk_neutral_01', 'crouch_idle', 'sit_chair_breathe_01',
  'c_049_05', 'c_049_06', 'c_128_10', 'c_090_06', 'c_118_20', 'c_013_42', 'c_014_06', 'c_060_03', 'c_060_12', 'c_061_15'];
