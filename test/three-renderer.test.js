// The 3D renderer under node: real Three.js, with WebGL and the frame clock
// stood in for, driven through the whole staging demo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeElement, installFakeDom, teardownFakeDom } from './fake-dom.js';
import { compileFountainScript } from '../src/fountain.js';
import { Player, dwell } from '../src/Player.js';
import { SOURCE, CAST } from '../demo/staging/scene.js';

// Three.js is a dev dependency. Without it (no `npm ci` yet) these tests skip
// and say why, rather than fail as if the renderer were broken.
const missing = await import('three').then(() => false, () => 'three is not installed: run `npm ci` to test the 3D renderer');
const test3d = (name, fn) => test(name, { skip: missing }, fn);

function harness({ reducedMotion = false, source = SOURCE } = {}) {
  installFakeDom();
  const gl = { renders: 0, disposed: false, setSize() {}, setPixelRatio() {}, render() { this.renders++; }, dispose() { this.disposed = true; } };
  const frames = { queue: [], request(fn) { this.queue.push(fn); return this.queue.length; }, cancel() { this.cancelled = true; } };
  let now = 0;
  const advance = ms => { now += ms; const due = frames.queue.splice(0); due.forEach(fn => fn(now)); };
  return import('../src/renderers/three/ThreeRenderer.js').then(({ ThreeRenderer }) => {
    const renderer = new ThreeRenderer({ cast: CAST, reducedMotion, createRenderer: () => gl, frames });
    const container = new FakeElement('div');
    Object.assign(container, { clientWidth: 1280, clientHeight: 720 });
    const script = compileFountainScript(source, { intermissions: false });
    const player = new Player(script, renderer);
    player.mount(container);
    advance(0);
    const at = (pred, from = 0) => script.timeline.findIndex(({ event }, i) => i >= from && pred(event));
    return { renderer, player, script, gl, frames, advance, at, container };
  });
}

const near = (a, b, label) => {
  if (typeof b === 'number') return assert.ok(Math.abs(a - b) < 1e-9, `${label}: ${a} vs ${b}`);
  if (b === null || typeof b !== 'object') return assert.equal(a, b, label);
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), label);
  for (const k of Object.keys(b)) near(a[k], b[k], `${label}.${k}`);
};

test3d('plays the whole demo, every beat, drawing frames and throwing nothing', async t => {
  t.after(teardownFakeDom);
  const { player, gl, advance, renderer } = await harness();
  for (let i = 0; i < player.length; i++) {
    player.goTo(i);
    advance(dwell(player.script.timeline[i].event) + 16);
  }
  assert.ok(gl.renders > player.length);
  assert.equal(renderer.snapshot().animating, false);
  renderer.dispose();
  assert.equal(gl.disposed, true);
});

test3d('the shots, lights and blocking on screen are the ones written', async t => {
  t.after(teardownFakeDom);
  const { player, at, advance, renderer } = await harness();
  const snap = i => { player.goTo(i); advance(10000); return renderer.snapshot(); };

  assert.deepEqual(snap(at(e => e.text === 'WIDE ON THE EMPTY HOUSE')).framing, { shot: 'wide', subject: null, area: null });
  assert.deepEqual(snap(at(e => e.text === 'CLOSE ON IDA')).framing, { shot: 'close', subject: 'ida', area: null });
  const crossed = snap(at(e => e.text === 'IDA crosses downstage center'));
  assert.equal(crossed.figures.ida.z > 2, true); // downstage, nearest the house
  const lightsDown = snap(at(e => e.text === 'SPOT ON IDA'));
  assert.ok(lightsDown.wash < 0.5 && lightsDown.spot);
  const out = snap(at(e => e.text === 'BLACKOUT'));
  assert.equal(out.wash, 0);
  assert.equal(out.spot, false);
});

test3d('scene 2 has no camera directions, so the default camera covers whoever speaks', async t => {
  t.after(teardownFakeDom);
  const { player, at, advance, renderer } = await harness();
  player.goTo(at(e => e.type === 'line' && e.key === 'ben'));
  advance(16);
  assert.deepEqual(renderer.snapshot().framing, { shot: 'medium', subject: 'ben', area: null });
});

test3d('a shot on a thing the stage does not model frames the whole stage and shows the writer\'s words', async t => {
  t.after(teardownFakeDom);
  const { player, at, renderer } = await harness();
  player.goTo(at(e => e.shot === 'insert'));
  assert.deepEqual(renderer.snapshot().framing, { shot: 'insert', subject: null, area: null });
  assert.equal(renderer.caption.textContent, 'INSERT: THE CALL SHEET, ONE NAME CROSSED OUT');
});

test3d('stepping on mid-move lands everything exactly where a jump would', async t => {
  t.after(teardownFakeDom);
  const cross = e => e.type === 'move' && e.key === 'ben' && e.toward === 'ida';
  const stepped = await harness();
  const i = stepped.at(cross);
  for (let j = 0; j <= i; j++) stepped.player.goTo(j);
  stepped.advance(dwell(stepped.script.timeline[i].event) / 2);
  const mid = stepped.renderer.snapshot();
  assert.equal(mid.animating, true); // Ben is halfway across
  stepped.player.next();
  const landed = stepped.renderer.snapshot();
  teardownFakeDom();

  const jumped = await harness();
  jumped.player.goTo(i + 1);
  const there = jumped.renderer.snapshot();
  near(landed.figures, there.figures, 'figures');
  near(landed.view, there.view, 'camera');
  assert.equal(landed.wash, there.wash);
});

test3d('pause freezes a move where it is; play carries it on', async t => {
  t.after(teardownFakeDom);
  const { player, at, advance, renderer } = await harness();
  const i = at(e => e.type === 'camera' && e.move === 'push');
  for (let j = 0; j <= i; j++) player.goTo(j);
  advance(200);
  renderer.onPause();
  const frozen = renderer.snapshot().view;
  advance(500);
  assert.deepEqual(renderer.snapshot().view, frozen);
  renderer.onResume();
  advance(200);
  assert.notDeepEqual(renderer.snapshot().view, frozen);
});

test3d('a step taken while paused still plays its move', async t => {
  t.after(teardownFakeDom);
  const { player, at, advance, renderer } = await harness();
  const i = at(e => e.type === 'move' && e.area === 'DSC');
  player.goTo(i - 1);
  player.pause();
  player.next();
  advance(dwell(player.script.timeline[i].event) + 16);
  assert.equal(renderer.snapshot().animating, false);
  assert.ok(renderer.snapshot().figures.ida.z > 2);
});

test3d('under reduced motion, moves and crosses are cuts: nothing is left moving', async t => {
  t.after(teardownFakeDom);
  const { player, at, renderer } = await harness({ reducedMotion: true });
  for (const pick of [e => e.move === 'push', e => e.move === 'pan', e => e.move === 'pull', e => e.type === 'move']) {
    const i = at(pick);
    player.goTo(i - 1);
    player.next();
    assert.equal(renderer.tweens.items.has('camera'), false, `camera still moving at ${i}`);
    assert.ok(![...renderer.tweens.items.keys()].some(k => k.startsWith('place:')), `figure still moving at ${i}`);
  }
});

test3d('dialogue is real text in the page, announced politely; the canvas is hidden from assistive tech', async t => {
  t.after(teardownFakeDom);
  const { player, at, renderer } = await harness();
  player.goTo(at(e => e.type === 'line' && e.text === 'Long live the queen.'));
  const [name, words] = renderer.line.children;
  assert.equal(name.textContent, 'Ida');
  assert.equal(words.textContent, 'Long live the queen.');
  assert.equal(renderer.live.getAttribute('aria-live'), 'polite');
  assert.equal(renderer.live.textContent, 'Ida: Long live the queen.');
  assert.equal(renderer.canvas.getAttribute('aria-hidden'), 'true');
});

test3d('a worn mask shows on the figure, and goes when taken off', async t => {
  t.after(teardownFakeDom);
  const { renderer, player } = await harness({ source: 'INT. STAGE\n\nIDA\nHi.' });
  player.goTo(player.length - 1);
  const stage = { ...player._stage, masks: { ida: 'queen' } };
  renderer.onStage(stage, { event: { type: 'mask' }, instant: false, duration: 0 });
  assert.equal(renderer.snapshot().figures.ida.mask, 'queen');
  assert.equal(renderer.figures.ida.mask.visible, true);
  renderer.onStage({ ...stage, masks: {} }, { event: { type: 'unmask' }, instant: false, duration: 0 });
  assert.equal(renderer.figures.ida.mask.visible, false);
});

test3d('a match cut holds the outgoing framing until the new scene asks for another; a fade out ends in black', async t => {
  t.after(teardownFakeDom);
  const { player, at, advance, renderer } = await harness();
  const match = at(e => e.kind === 'match');
  for (let j = 0; j <= match; j++) player.goTo(j);
  advance(5000);
  const closing = renderer.snapshot().view;
  player.next(); // the wings: a chorus line first, before Ben speaks
  assert.deepEqual(renderer.snapshot().view, closing);
  player.next(); // Ben enters and speaks: the default camera covers him
  player.next();
  assert.notDeepEqual(renderer.snapshot().view, closing);

  player.goTo(player.length - 2);
  player.next();
  advance(5000);
  assert.equal(renderer.snapshot().veil, 1);
});

test3d('a scene that opens on FADE IN comes up out of black; a jump past the fade lands in the light', async t => {
  t.after(teardownFakeDom);
  const { player, advance, renderer } = await harness();
  player.goTo(0);
  assert.equal(renderer.snapshot().veil, 1);
  advance(dwell(player.script.timeline[0].event));
  assert.equal(renderer.snapshot().veil, 0);
  player.goTo(5);
  assert.equal(renderer.snapshot().veil, 0);

  const fresh = await harness();
  fresh.player.goTo(5);
  assert.equal(fresh.renderer.snapshot().veil, 0);
});

/** Whether a figure's face is towards the camera: its eyes nearer the lens than its head's centre. */
function faceTowardsCamera(renderer, key) {
  const figure = renderer.figures[key];
  figure.group.updateMatrixWorld(true);
  const [head, eye] = [figure.group.children[2], figure.face.children[0]].map(o => o.getWorldPosition(o.position.clone()));
  const cam = renderer.camera.position;
  return eye.distanceTo(cam) < head.distanceTo(cam);
}

test3d('a figure has a face, so a turn changes what the camera sees', async t => {
  t.after(teardownFakeDom);
  const { player, advance, renderer } = await harness({
    source: 'INT. STAGE\n\nIDA enters.\n\nBEN enters.\n\nBEN turns away.\n\nBEN turns to IDA.\n\nIDA\nHi.\n\nBEN\nHi.',
  });
  const look = i => { player.goTo(i); advance(5000); return faceTowardsCamera(renderer, 'ben'); };
  // The wide camera never moves here: only Ben turns.
  assert.equal(look(1), true); // he enters facing the house
  assert.equal(look(2), false); // turned away, the camera sees the back of his head
  // Turned to Ida, stage right of him (-x), his face points that way.
  look(3);
  const figure = renderer.figures.ben;
  const eye = figure.face.children[0].getWorldPosition(figure.face.children[0].position.clone());
  const head = figure.group.children[2].getWorldPosition(figure.group.children[2].position.clone());
  assert.ok(Math.sign(eye.x - head.x) === Math.sign(renderer.figures.ida.place.x - figure.place.x));
});

test3d('a worn mask sits over the face, on the front of the head', async t => {
  t.after(teardownFakeDom);
  const { renderer, player } = await harness({ source: 'INT. STAGE\n\nIDA\nHi.' });
  player.goTo(player.length - 1);
  const figure = renderer.figures.ida;
  figure.mask.geometry.computeBoundingBox();
  const box = figure.mask.geometry.boundingBox.clone().applyMatrix4(figure.mask.matrix.clone().makeRotationFromEuler(figure.mask.rotation));
  assert.ok(box.min.z > -1e-6, `mask reaches back to z=${box.min.z}`);
  // Every feature of the face is inside the shell, so the mask covers it.
  const shell = figure.mask.geometry.parameters.radius;
  for (const feature of figure.face.children) {
    const offset = feature.position.clone().sub(figure.mask.position);
    const reach = feature.geometry.parameters.radius ?? feature.geometry.parameters.height / 2;
    assert.ok(offset.length() + reach < shell, `${offset.length() + reach} vs ${shell}`);
  }
});
