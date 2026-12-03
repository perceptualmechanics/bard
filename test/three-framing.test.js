import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STAGE, FIGURE, areaPoint, layout, facingYaw, poseFor } from '../src/renderers/three/framing.js';
import { framingFor, hasCameraDirections } from '../src/renderers/three/coverage.js';
import { STAGE_AREAS } from '../src/directions.js';
import { openingStage } from '../src/stage.js';

const LANDSCAPE = { fov: 40, aspect: 16 / 9 };
const PHONE = { fov: 40, aspect: 390 / 844 };
const stageWith = (over = {}) => ({ ...openingStage(), cast: ['ida', 'ben'], ...over });

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const unit = a => { const l = Math.hypot(a.x, a.y, a.z); return { x: a.x / l, y: a.y / l, z: a.z / l }; };

/** A world point in the camera's normalised view: |x|,|y| <= 1 is on screen. */
function project(pose, lens, p) {
  const forward = unit(sub(pose.target, pose.position));
  const right = unit(cross(forward, { x: 0, y: 1, z: 0 }));
  const up = cross(right, forward);
  const v = sub(p, pose.position);
  const depth = dot(v, forward);
  const half = Math.tan((lens.fov * Math.PI) / 360);
  return { x: dot(v, right) / depth / (half * lens.aspect), y: dot(v, up) / depth / half, depth };
}

test('the nine areas sit in thirds, from the actor\'s view: stage left is the house\'s right, downstage is nearest the house', () => {
  assert.deepEqual(areaPoint('C'), { x: 0, z: 0 });
  assert.ok(areaPoint('SL').x > 0 && areaPoint('SR').x < 0);
  assert.ok(areaPoint('DSC').z > 0 && areaPoint('USC').z < 0);
  assert.deepEqual(areaPoint('DSL'), { x: STAGE.width / 3, z: STAGE.depth / 3 });
});

test('a wide shot holds every area of the stage, on a laptop and on a phone', () => {
  for (const lens of [LANDSCAPE, PHONE]) {
    const pose = poseFor(openingStage().camera, stageWith(), lens);
    for (const area of Object.keys(STAGE_AREAS)) {
      const { x, z } = areaPoint(area);
      for (const y of [0, FIGURE.height]) {
        const s = project(pose, lens, { x, y, z });
        assert.ok(Math.abs(s.x) <= 1 && Math.abs(s.y) <= 1, `${area} at ${y}m, aspect ${lens.aspect.toFixed(2)}: ${s.x.toFixed(2)},${s.y.toFixed(2)}`);
      }
    }
  }
});

test('a close shot holds head and shoulders, and a medium shot from the waist up, whatever the screen', () => {
  const stage = stageWith();
  const { x, z } = layout(stage).ida;
  for (const lens of [LANDSCAPE, PHONE]) {
    const close = poseFor({ shot: 'close', subject: 'ida', area: null }, stage, lens);
    const crown = project(close, lens, { x, y: FIGURE.height, z });
    const chin = project(close, lens, { x, y: FIGURE.chin, z });
    const waist = project(close, lens, { x, y: FIGURE.waist, z });
    assert.ok(crown.y < 1 && chin.y > -1, 'head in frame');
    assert.ok(waist.y < -1, 'waist out of frame');

    const medium = poseFor({ shot: 'medium', subject: 'ida', area: null }, stage, lens);
    assert.ok(project(medium, lens, { x, y: FIGURE.height, z }).y < 1, 'crown in');
    assert.ok(project(medium, lens, { x, y: FIGURE.waist, z }).y > -1, 'waist in');
    assert.ok(project(medium, lens, { x, y: 0.3, z }).y < -1, 'feet out');
    // Wide enough on a phone for the figure's shoulders.
    assert.ok(Math.abs(project(medium, lens, { x: x + 0.25, y: FIGURE.chin, z }).x) < 1, 'shoulders in');
  }
});

test('a figure in a shot is in the middle of it', () => {
  const stage = stageWith({ places: { ben: { area: 'USR' } } });
  const { x, z } = layout(stage).ben;
  for (const shot of ['close', 'angle']) {
    const s = project(poseFor({ shot, subject: 'ben', area: null }, stage, LANDSCAPE), LANDSCAPE, { x, y: FIGURE.chin, z });
    assert.ok(Math.abs(s.x) < 0.05, `${shot}: ${s.x}`);
  }
});

test('an angle comes off-axis; a POV stands at the eye and looks where the figure faces; a pan turns where the camera stands', () => {
  const stage = stageWith({ places: { ida: { area: 'SL' }, ben: { area: 'SR' } }, facing: { ben: { toward: 'ida' } } });
  const points = layout(stage);
  const angle = poseFor({ shot: 'angle', subject: 'ida', area: null }, stage, LANDSCAPE);
  assert.ok(Math.abs(angle.position.x - points.ida.x) > 0.3);

  const pov = poseFor({ shot: 'pov', subject: 'ben', area: null }, stage, LANDSCAPE);
  assert.deepEqual(pov.position, { x: points.ben.x, y: FIGURE.eye, z: points.ben.z });
  assert.ok(Math.abs(project(pov, LANDSCAPE, { x: points.ida.x, y: FIGURE.eye, z: points.ida.z }).x) < 0.05);

  const from = { shot: 'close', subject: 'ida', area: null };
  const pan = poseFor({ shot: 'pan', subject: 'ben', area: null, from }, stage, LANDSCAPE);
  assert.deepEqual(pan.position, poseFor(from, stage, LANDSCAPE).position);
  assert.equal(pan.target.x, points.ben.x);
});

test('figures without a place stand on the center line in the order they came on; those sharing a spot stand apart', () => {
  const pts = layout({ cast: ['a', 'b', 'c'], places: {} });
  assert.ok(pts.a.x < pts.b.x && pts.b.x < pts.c.x);
  assert.equal(pts.b.x, 0);
  const shared = layout({ cast: ['a', 'b'], places: { a: { area: 'DSL' }, b: { area: 'DSL' } } });
  assert.ok(Math.abs(shared.a.x - shared.b.x) >= 0.79);
  // A cross to someone stops at their shoulder, on the side towards center.
  const beside = layout({ cast: ['a', 'b'], places: { a: { area: 'SL' }, b: { beside: 'a', of: { area: 'SL' } } } });
  assert.ok(beside.b.x < beside.a.x && beside.b.x > 0);
});

test('a figure faces the house, turns towards someone, or turns away', () => {
  const stage = stageWith({ places: { ida: { area: 'SL' }, ben: { area: 'SR' } }, facing: { ida: { toward: 'ben' }, ben: { away: true } } });
  const pts = layout(stage);
  assert.equal(facingYaw('ida', stageWith(), layout(stageWith())), 0);
  assert.ok(Math.abs(facingYaw('ida', stage, pts) + Math.PI / 2) < 1e-9); // ben is at -x
  assert.equal(facingYaw('ben', stage, pts), Math.PI);
});

test('default camera: a medium shot on the speaker only in a scene with no camera directions; the writer\'s shot always wins', () => {
  const plain = { events: [{ type: 'line', key: 'ida', text: 'Hi.' }] };
  const shot = { events: [...plain.events, { type: 'camera', shot: 'close', subject: 'ben', area: null }] };
  assert.equal(hasCameraDirections(plain), false);
  assert.equal(hasCameraDirections(shot), true);

  const speaking = stageWith({ speaker: 'ida' });
  assert.deepEqual(framingFor(speaking, false), { shot: 'medium', subject: 'ida', area: null });
  assert.equal(framingFor(speaking, true), speaking.camera);
  // Before anyone speaks, and after the speaker has gone, the opening wide.
  assert.equal(framingFor(stageWith(), false), stageWith().camera);
  assert.deepEqual(framingFor({ ...speaking, cast: ['ben'] }, false), openingStage().camera);
});
