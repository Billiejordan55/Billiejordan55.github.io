import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Object3D, Vector3 } from 'three';
import { FollowCamera } from '../src/renderer/camera.js';

globalThis.matchMedia = () => ({ matches: false });
function make() {
  const on = {}, canvas = { style: {}, addEventListener: (n, f) => { on[n] = f; }, setPointerCapture() {} };
  const bone = (y, z = 0) => { const o = new Object3D(); o.position.set(0, y, z); return o; };
  const bones = { Head: bone(1.5), LeftEye: bone(1.6, 0.08), RightEye: bone(1.6, 0.08), Hips: bone(0.95) };
  const body = { bones, v: { 'body.x': 0, 'body.z': 0, 'body.pitch': 0 } }, cam = new FollowCamera(new PerspectiveCamera(30, 1, 0.05, 40), canvas, { fog: { near: 5, far: 12 } });
  cam.body = body; cam.resize(1000, 640);
  const run = (n = 120) => { let step = 0; const last = new Vector3(); for (let i = 0; i < n; i++) { last.copy(cam.camera.position); cam.update(1 / 60); step = Math.max(step, last.distanceTo(cam.camera.position)); } return step; };
  const wheel = deltaY => on.wheel({ deltaY, deltaMode: 0, preventDefault() {} });
  const walk = z => { for (const b of Object.values(bones)) b.position.z += z - body.v['body.z']; body.v['body.z'] = z; };
  cam.update(1 / 60); return { cam, body, on, run, wheel, walk, at: cam.camera.position };
}
test('scrolling in settles on her face, and one notch never jumps', () => {
  const { cam, run, wheel, at } = make(); run(); wheel(-100); assert.ok(run() < 0.06);
  for (let i = 0; i < 6; i++) wheel(-100); run(240); assert.ok(Math.abs(cam.focus.y - 1.565) < 0.01); assert.ok(at.distanceTo(new Vector3(0, 1.565, 0.08)) < 0.7);
});
test('it can go anywhere: straight above, below the floor and far outside the room, with her still clear of the haze', () => {
  const { cam, wheel, run, at } = make(); for (let i = 0; i < 40; i++) wheel(100); run(240); assert.ok(at.length() > 20);
  assert.ok(cam.scene.fog.near > at.length()); cam.orbit(0, 900); run(); assert.ok(at.y > 20); cam.orbit(0, -1800); run(); assert.ok(at.y < -20);
  cam.view('half'); run(300); assert.ok(at.z > 1.7 && at.z < 1.9); assert.equal(cam.scene.fog.near, 5);
});
test('sliding the view follows the pointer, zooming then goes to that spot, and reset brings her back', () => {
  const { cam, wheel, run, at } = make(); run(); const y = at.y; cam.pan(100, 100); run(); const spot = cam.focus.clone().add(cam.slid);
  assert.ok(at.x < -0.1 && at.y > y + 0.1); for (let i = 0; i < 8; i++) wheel(-100); run(240); assert.ok(cam.focus.clone().add(cam.slid).distanceTo(spot) < 1e-3);
  cam.view('half'); run(240); assert.ok(Math.abs(at.x) < 0.001);
});
test('when she walks up to the viewer she gets closer instead of the camera backing away', () => {
  const { run, walk, at } = make(); run(); const z = at.z; for (let i = 1; i <= 60; i++) { walk(i / 100); run(1); } run(); assert.ok(Math.abs(at.z - z) < 0.1);
});
test('the view resets to the front the short way round', () => {
  const { cam, on, run } = make(); cam.orbit(-1300, 0); run(); on.dblclick(); assert.ok(Math.abs(cam.goal.yaw - cam.now.yaw) <= Math.PI); run(300); assert.ok(Math.abs(Math.sin(cam.now.yaw)) < 0.01);
});
test('her head and feet both fit in the clear part of the screen, on a wide or a narrow one', () => {
  for (const [w, h, inset] of [[1280, 720, { left: 80, right: 420, top: 0, bottom: 0 }], [390, 844, { left: 0, right: 0, top: 64, bottom: 330 }], [300, 900, { left: 0, right: 0, top: 0, bottom: 0 }]]) {
    const { cam, run } = make(); cam.inset = inset; cam.resize(w, h); cam.view('full'); run(240); cam.camera.updateMatrixWorld();
    const px = (x, y) => { const p = new Vector3(x, y, 0).project(cam.camera); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]; };
    const [x, top] = px(0, 1.75), [, bottom] = px(0, 0), [left] = px(-0.35, 1); assert.ok(top > inset.top && bottom < h - inset.bottom && left > inset.left, `${w}: ${top} ${bottom} ${left}`);
    assert.ok(Math.abs(x - (inset.left + w - inset.right) / 2) < 2);
  }
});
test('following their own character, zooming right in looks through their eyes and zooming out goes back behind them', () => {
  const { cam, body, run, wheel, walk, at } = make(), look = () => cam.camera.getWorldDirection(new Vector3()); body.v['body.turn'] = 180; cam.watch(body, { side: 0.3 }); run(240);
  assert.equal(cam.within, 0); assert.ok(at.z > 3); const before = look();
  for (let i = 0; i < 14; i++) { wheel(-100); assert.ok(run(4) < 0.5); } run(240);
  assert.equal(cam.within, 1); assert.ok(at.distanceTo(new Vector3(0, 1.59, 0)) < 0.01); assert.ok(cam.camera.fov > 55); assert.ok(look().distanceTo(before) < 0.02);
  cam.orbit(200, 0); run(); assert.ok(look().x > 0.5 && at.distanceTo(new Vector3(0, 1.59, 0)) < 0.01); // dragging turns the head, not the place
  walk(-1); run(); assert.ok(Math.abs(at.z + 1) < 0.01); wheel(100); run(240); assert.equal(cam.within, 0); assert.equal(cam.camera.fov, 30); assert.ok(at.distanceTo(new Vector3(0, 1.59, -1)) > 1);
});
