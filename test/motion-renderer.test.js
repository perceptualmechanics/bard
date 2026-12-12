import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, teardownFakeDom, FakeElement } from './fake-dom.js';
import { compileFountainScript } from '../src/fountain.js';
import { Player } from '../src/Player.js';
import { MotionRenderer } from '../src/renderers/motion/MotionRenderer.js';
import { dwellFor } from '../src/renderers/motion/shots.js';
import { SKETCH, SKETCH_CAST } from '../demo/staging/sketch.js';
import { SOURCE, CAST } from '../demo/staging/scene.js';

beforeEach(installFakeDom);
afterEach(() => { delete FakeElement.prototype.animate; teardownFakeDom(); });

const SCRIPTS = {
  sketch: [compileFountainScript(SKETCH, { intermissions: false }), SKETCH_CAST],
  staged: [compileFountainScript(SOURCE, { intermissions: false }), CAST],
};

function mounted(script, cast, options = {}) {
  const renderer = new MotionRenderer({ cast, ...options });
  const container = Object.assign(new FakeElement('div'), { clientWidth: 1280, clientHeight: 720 });
  const player = new Player(script, renderer).mount(container);
  return { renderer, player };
}

const resting = renderer => { const { animating, ...rest } = renderer.snapshot(); return rest; };

for (const [name, [script, cast]] of Object.entries(SCRIPTS)) {
  test(`${name}: a jump to any beat leaves the frame resting where playing to it does`, () => {
    for (let i = 0; i < script.timeline.length; i++) {
      const played = mounted(script, cast);
      for (let j = 0; j <= i; j++) played.player.goTo(j);
      const jumped = mounted(script, cast);
      jumped.player.goTo(i);
      assert.deepEqual(resting(jumped.renderer), resting(played.renderer), `jump to ${i}: ${script.timeline[i].event.text ?? script.timeline[i].event.type}`);
    }
  });
}

test('the Player keeps the motion renderer\'s pace', () => {
  const [script, cast] = SCRIPTS.sketch;
  const { renderer, player } = mounted(script, cast);
  const durations = [];
  const draw = renderer.onStage.bind(renderer);
  renderer.onStage = (stage, opts) => { durations.push(opts.duration); draw(stage, opts); };
  for (let j = 0; j < script.timeline.length; j++) player.goTo(j);
  const [scene] = script.scenes;
  assert.deepEqual(durations.slice(-scene.events.length), scene.events.map(e => dwellFor(e, scene)));
});

test('the live region carries each line once, and the words of what is only seen', () => {
  const [script, cast] = SCRIPTS.sketch;
  const { renderer, player } = mounted(script, cast);
  const said = [];
  const announce = renderer.announce.bind(renderer);
  renderer.announce = text => { said.push(text); announce(text); };
  for (let j = 0; j < script.timeline.length; j++) player.goTo(j);
  for (const { event } of script.timeline.filter(t => t.event.type === 'line')) {
    assert.equal(said.filter(s => s.includes(event.text)).length, 1, event.text);
  }
  assert.ok(said.includes('Ida, as The Queen: MY LORDS!'));
  assert.ok(said.includes('IDA enters') && said.includes('BLACKOUT'));
  assert.ok(!said.some(s => /CLOSE ON|PUSH IN|WIDE ON/.test(s)), 'camera directions are never read out');
});

test('the live region keeps a scene\'s heading with its first event, and names someone who enters to speak', () => {
  const { renderer, player } = mounted(compileFountainScript('INT. HALL\n\nIDA\nHello.'), SKETCH_CAST);
  player.goTo(0);
  assert.equal(renderer.live.el.textContent, 'Scene: INT. HALL. Ida enters.');
  player.next();
  assert.equal(renderer.live.el.textContent, 'Ida: Hello.');
});

function animated(reducedMotion) {
  const frames = [];
  FakeElement.prototype.animate = function (keyframes, options) {
    frames.push({ keyframes, options });
    return { finish() {}, pause() {}, play() {}, cancel() {}, playState: 'running' };
  };
  for (const [script, cast] of Object.values(SCRIPTS)) {
    const { player } = mounted(script, cast, { reducedMotion });
    for (let j = 0; j < script.timeline.length; j++) player.goTo(j);
  }
  return frames;
}

test('reduced motion keeps only fades and cuts: nothing moves, blurs or grows', () => {
  const moves = ({ keyframes }) => keyframes.some(f => 'transform' in f || 'filter' in f || 'fontSize' in f);
  assert.ok(animated(false).some(moves), 'full motion moves things');
  const reduced = animated(true);
  assert.ok(reduced.length > 0, 'reduced motion still fades');
  assert.equal(reduced.filter(moves).length, 0);
  assert.ok(reduced.every(({ keyframes }) => keyframes.some(f => 'opacity' in f)));
});

test('dispose() cancels what is moving, stops watching the box, silences the sound and empties the container', t => {
  const cancel = t.mock.fn();
  const disconnect = t.mock.fn();
  global.ResizeObserver = class { observe() {} disconnect() { disconnect(); } };
  t.after(() => { delete global.ResizeObserver; });
  const { renderer, player } = mounted(...SCRIPTS.sketch);
  player.goTo(0);
  renderer.root.getAnimations = () => [{ cancel }];
  const silence = t.mock.method(renderer.sound, 'dispose');
  assert.ok(renderer.container.children.length > 0);
  player.dispose();
  for (const call of [cancel, disconnect, silence]) assert.equal(call.mock.callCount(), 1);
  assert.equal(renderer.container.children.length, 0);
});
