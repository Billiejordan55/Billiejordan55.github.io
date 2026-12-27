// The record turning on the player beside the slatted wall. The player itself, and a still record, are part of the room (room/build.py).
import { CanvasTexture, CircleGeometry, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';

const AT = [-3.67, 0.7055, -1.75], RADIUS = 0.15, SPEED = 33.3 / 60 * 2 * Math.PI;
const LABELS = { calm: '#3f7f8c', warm: '#c98a3c', bright: '#b3262e' }; // the label's colour goes with the track's mood

export class Record {
  constructor() {
    this.canvas = null; this.speed = 0; this.mood = null;
    this.disc = new Mesh(new CircleGeometry(RADIUS, 64), new MeshStandardMaterial({ roughness: 0.32, metalness: 0.1 }));
    this.disc.rotation.x = -Math.PI / 2; this.disc.position.set(...AT); this.disc.visible = false;
  }
  paint(mood) {
    if (!this.canvas) { this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = 512; this.disc.material.map = new CanvasTexture(this.canvas); this.disc.material.map.colorSpace = SRGBColorSpace; this.disc.material.map.anisotropy = 8; }
    const c = this.canvas.getContext('2d'), ring = (r, fill) => { c.beginPath(); c.arc(256, 256, r, 0, 7); c.fillStyle = fill; c.fill(); };
    ring(256, '#0b0b0d'); for (let r = 250; r > 96; r -= 3) ring(r, r % 2 ? '#141417' : '#0a0a0c');
    // Two soft glints and an off-centre mark on the label, so the turning shows.
    for (const a of [0.4, 3.6]) { c.beginPath(); c.moveTo(256, 256); c.arc(256, 256, 250, a, a + 0.28); c.fillStyle = '#ffffff14'; c.fill(); }
    ring(88, LABELS[mood]); c.fillStyle = '#f2ece2'; c.fillRect(216, 196, 80, 9); c.fillRect(232, 213, 48, 6); ring(6, '#0b0b0d');
    this.disc.material.map.needsUpdate = true; this.mood = mood;
  }
  update(dt, playing, track) {
    if (track && track.mood !== this.mood) this.paint(track.mood);
    if (playing) this.disc.visible = true; // it stays on the player once it has been put on
    this.speed += ((playing ? SPEED : 0) - this.speed) * Math.min(1, dt * 2); this.disc.rotation.z -= this.speed * dt;
  }
}
