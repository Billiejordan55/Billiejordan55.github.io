// A small sway and nod in time with the music, laid over whatever her body is already doing at rest. body.js knows nothing about it.
import { Vector3, Quaternion } from 'three';

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), rad = Math.PI / 180;
const parent = new Quaternion(), turn = new Quaternion(), step = new Quaternion(), face = new Quaternion();

// How far each part leans at a point in the music, in degrees: tilt to the side, twist, nod.
export function sway({ beat, bpm, energy, mood }) {
  const b = bpm > 118 ? beat / 2 : beat, size = 0.45 + 0.55 * energy; // quick tracks are felt at half speed
  if (mood === 'calm') { const s = Math.sin(b * Math.PI / 4); return { tilt: 2.2 * s * size, twist: 1.2 * Math.sin(b * Math.PI / 4 - 0.7) * size, nod: 0.8 * Math.sin(b * Math.PI / 8) * size }; }
  const side = Math.sin(b * Math.PI / 2), drop = (0.5 + 0.5 * Math.cos(b * 2 * Math.PI)) ** 2; // one side, then the other; the nod lands on the beat
  return { tilt: 2.4 * side * size, twist: 2 * Math.sin(b * Math.PI / 2 - 0.5) * size, nod: 3.2 * drop * size };
}

export class Groove {
  constructor() { this.w = 0; this.last = { tilt: 0, twist: 0, nod: 0 }; }
  // Call after body.update(dt), which sets every bone afresh.
  update(body, music, dt) {
    const posture = body.acting?.posture ?? 'stand', mode = body.acting?.mode;
    const free = music && !body.busy && !body.frozen && mode !== 'walk' && mode !== 'scene' && (posture === 'stand' || posture === 'sit');
    const goal = !free ? 0 : (body.s?.talk?.x > 0.3 ? 0.45 : 1) * (posture === 'sit' ? 0.6 : 1);
    this.w += (goal - this.w) * (1 - Math.exp(-dt * (goal < this.w ? 5 : 1.5)));
    if (this.w < 0.003) return;
    if (music) this.last = sway(music);
    const { tilt, twist, nod } = this.last, w = this.w; face.setFromAxisAngle(Y, (body.v?.['body.turn'] ?? 0) * rad);
    // The spine bends one way and the neck part of the way back, so her eyes stay fairly level.
    for (const n of ['Spine1', 'Spine2']) this.lean(body.bones[n], tilt * w / 2, twist * w / 2, 0);
    this.lean(body.bones.Neck, -tilt * w * 0.3, -twist * w * 0.4, nod * w * 0.35); this.lean(body.bones.Head, -tilt * w * 0.2, -twist * w * 0.3, nod * w * 0.65);
  }
  lean(bone, tilt, twist, nod) {
    if (!bone) return;
    turn.setFromAxisAngle(Z, tilt * rad).multiply(step.setFromAxisAngle(Y, twist * rad)).multiply(step.setFromAxisAngle(X, nod * rad));
    turn.premultiply(face).multiply(step.copy(face).invert());        // from the way she faces to the world
    bone.parent.updateWorldMatrix(true, false); bone.parent.getWorldQuaternion(parent);
    bone.quaternion.premultiply(turn.premultiply(step.copy(parent).invert()).multiply(parent)); bone.updateMatrixWorld();
  }
}
