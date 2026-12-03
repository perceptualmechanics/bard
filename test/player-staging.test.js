import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { compileFountainScript } from '../src/fountain.js';
import { Player, dwell } from '../src/Player.js';
import { openingStage, stageAfter, sameStage } from '../src/stage.js';

const SCENE = `INT. STAGE

LIGHTS UP.

MARA
Anyone?

MARA crosses downstage left.

TOMAS
Only me.

CLOSE ON MARA. She does not turn.

TOMAS crosses to MARA.

MARA turns to TOMAS.

LIGHTS DOWN.

SPOT ON TOMAS.

PUSH IN.

TOMAS
(beat)
Stay.

PAN TO MARA.

MARA exits stage left.

BLACKOUT.

DISSOLVE TO:

INT. ELSEWHERE

TOMAS
Later.

PULL BACK.`;

function recorder() {
  const calls = [];
  return {
    calls,
    stages: () => calls.filter(c => c[0] === 'onStage').map(c => c[1]),
    renderer: {
      onSceneChange: (scene, i, opts) => calls.push(['onSceneChange', scene.slug, opts]),
      onLine: (key, text) => calls.push(['onLine', key, text]),
      onTransition: (e, opts) => calls.push(['onTransition', e.kind, opts]),
      onBeat: (e, opts) => calls.push(['onBeat', e.length, opts]),
      onStage: (stage, opts) => calls.push(['onStage', stage, opts]),
      onPause: () => calls.push(['onPause']),
      onResume: () => calls.push(['onResume']),
    },
  };
}

const script = () => compileFountainScript(SCENE, { intermissions: false });

test('a jump to any beat lands with the camera, blocking and lights that playing to it would have left', () => {
  const s = script();
  for (let i = 0; i < s.timeline.length; i++) {
    const played = recorder();
    const p = new Player(s, played.renderer);
    for (let j = 0; j <= i; j++) p.goTo(j);
    const jumped = recorder();
    const q = new Player(s, jumped.renderer);
    q.goTo(i);
    assert.ok(sameStage(jumped.stages().at(-1), played.stages().at(-1)), `jump to ${i}`);
  }
});

test('the replay is instant, speaks no line and plays no transition again', () => {
  const s = script();
  const at = s.timeline.findIndex(({ event }) => event.type === 'camera' && event.move === 'pan');
  const { calls, renderer } = recorder();
  new Player(s, renderer).goTo(at);
  const replayed = calls.filter(c => c[0] === 'onStage').slice(0, -1);
  assert.ok(replayed.length > 0);
  assert.ok(replayed.every(([, , opts]) => opts.instant && opts.duration === 0));
  assert.deepEqual(calls.filter(c => c[0] === 'onLine' || c[0] === 'onTransition' || c[0] === 'onBeat'), []);
  const landed = calls.at(-1);
  assert.equal(landed[2].instant, false);
  // Everything the landing beat finds was set instantly before it: nothing is
  // left for the landing to glide into.
  const played = recorder();
  const p = new Player(s, played.renderer);
  for (let j = 0; j < at; j++) p.goTo(j);
  const noSpeaker = st => ({ ...st, speaker: null });
  assert.ok(sameStage(noSpeaker(replayed.at(-1)[1]), noSpeaker(played.stages().at(-1))));

  const stage = landed[1];
  assert.deepEqual(stage.cast, ['mara', 'tomas']);
  assert.deepEqual(stage.places, { mara: { area: 'DSL' }, tomas: { beside: 'mara', of: { area: 'DSL' } } });
  assert.deepEqual(stage.facing, { mara: { toward: 'tomas' } });
  assert.deepEqual(stage.lights, { level: 'down', spot: { key: 'tomas' } });
  assert.deepEqual(stage.camera, {
    shot: 'pan', subject: 'mara', area: null,
    from: { shot: 'extreme', subject: 'mara', area: null }, // CLOSE ON MARA, then PUSH IN
  });
  assert.equal(stage.speaker, 'tomas');
});

test('a scene whose first light cue is LIGHTS UP opens dark; one with none opens lit', () => {
  const { calls, renderer } = recorder();
  const p = new Player(script(), renderer);
  p.goTo(0);
  assert.equal(calls[0][2].stage.lights.level, 'black');
  p.goTo(p.length - 1);
  const second = calls.filter(c => c[0] === 'onSceneChange').at(-1);
  assert.equal(second[1], 'INT. ELSEWHERE');
  assert.equal(second[2].stage.lights.level, 'up');
});

test('stepping back within a scene to a stage that looks the same leaves the figures alone, but restores who spoke last', () => {
  const s = compileFountainScript('INT. ROOM\n\nTOMAS enters.\n\nMARA\nYou.\n\nA clock ticks.\n\nTOMAS\nMe.\n\nThey wait.');
  const { calls, renderer } = recorder();
  const p = new Player(s, renderer);
  for (let j = 0; j < p.length; j++) p.goTo(j);
  const clock = s.timeline.findIndex(({ event }) => event.text === 'A clock ticks.');
  const before = calls.length;
  p.goTo(clock);
  assert.equal(calls.slice(before).filter(c => c[0] === 'onSceneChange').length, 0);
  assert.equal(calls.at(-1)[1].speaker, 'mara');
});

test('a beat holds for the shortest dwell, a pause for two, a smash cut for none; hooks get the same duration', () => {
  const line = dwell({ type: 'line', text: '' });
  assert.equal(dwell({ type: 'beat', length: 'beat' }), line);
  assert.equal(dwell({ type: 'beat', length: 'pause' }), 2 * line);
  assert.equal(dwell({ type: 'transition', kind: 'smash' }), 0);
  assert.equal(dwell({ type: 'transition', kind: 'dissolve', text: 'DISSOLVE TO:' }), line);

  const s = script();
  const { calls, renderer } = recorder();
  const p = new Player(s, renderer);
  for (let j = 0; j < p.length; j++) p.goTo(j);
  const beat = calls.find(c => c[0] === 'onBeat');
  assert.equal(beat[2].duration, line);
  const dissolve = calls.find(c => c[0] === 'onTransition');
  assert.deepEqual([dissolve[1], dissolve[2].duration], ['dissolve', line]);
});

test('pause and play tell the renderer, so a move in progress can freeze and go on', () => {
  const { calls, renderer } = recorder();
  const p = new Player(script(), renderer);
  p.play();
  p.pause();
  p.play();
  p.dispose();
  assert.deepEqual(calls.filter(c => c[0] === 'onPause' || c[0] === 'onResume').map(c => c[0]),
    ['onResume', 'onPause', 'onResume']);
});

test('stage model: camera moves resolve to where they end', () => {
  const at = (...events) => events.reduce(stageAfter, { ...openingStage(), cast: ['mara', 'tomas'] }).camera;
  const close = { type: 'camera', shot: 'close', subject: 'mara', area: null };
  // A push in goes one shot size tighter on what it frames…
  assert.deepEqual(at(close, { type: 'camera', move: 'push' }), { shot: 'extreme', subject: 'mara', area: null });
  assert.deepEqual(at({ type: 'camera', shot: 'angle', subject: 'mara', area: null }, { type: 'camera', move: 'push' }),
    { shot: 'close', subject: 'mara', area: null });
  // …closes in on the centre of a wide on the whole stage…
  assert.deepEqual(at({ type: 'camera', move: 'push' }), { shot: 'wide', subject: null, area: 'C' });
  // …and on someone new, comes in close on them.
  assert.deepEqual(at(close, { type: 'camera', move: 'push', subject: 'tomas', area: null }), { shot: 'close', subject: 'tomas', area: null });
  assert.deepEqual(at({ type: 'camera', move: 'push', subject: 'tomas', area: null }), { shot: 'close', subject: 'tomas', area: null });
  assert.deepEqual(at(close, { type: 'camera', move: 'pull' }), { shot: 'wide', subject: null, area: null });
  // Two pans turn from the same place: the camera never moved.
  const pans = at(close, { type: 'camera', move: 'pan', subject: 'tomas', area: null }, { type: 'camera', move: 'pan', subject: 'mara', area: null });
  assert.deepEqual(pans, { shot: 'pan', subject: 'mara', area: null, from: { shot: 'close', subject: 'mara', area: null } });
});

test('stage model: a cross to someone keeps where they stood then; an exit takes place, facing and mask', () => {
  const start = { ...openingStage(), cast: ['mara', 'tomas'] };
  const s = [
    { type: 'move', key: 'mara', area: 'USR' },
    { type: 'move', key: 'tomas', toward: 'mara' },
    { type: 'move', key: 'mara', area: 'DSL' },
    { type: 'turn', key: 'tomas', toward: 'mara' },
    { type: 'mask', key: 'tomas', mask: 'fool' },
  ].reduce(stageAfter, start);
  assert.deepEqual(s.places.tomas, { beside: 'mara', of: { area: 'USR' } });
  const gone = stageAfter(s, { type: 'exit', keys: ['tomas'] });
  assert.deepEqual([gone.places.tomas, gone.facing.tomas, gone.masks.tomas], [undefined, undefined, undefined]);
  // Moves and turns for someone not on stage change nothing.
  assert.equal(stageAfter(gone, { type: 'move', key: 'tomas', area: 'C' }), gone);
  assert.equal(stageAfter(gone, { type: 'turn', key: 'tomas', away: true }), gone);
});

test('stage model: LIGHTS UP clears a spot, LIGHTS DOWN keeps it, BLACKOUT takes everything', () => {
  const lights = (...kinds) => kinds.map(k => (typeof k === 'string' ? { type: 'light', kind: k } : k))
    .reduce(stageAfter, openingStage()).lights;
  const spot = { type: 'light', kind: 'spot', subject: 'mara', area: null };
  assert.deepEqual(lights(spot, 'down'), { level: 'down', spot: { key: 'mara' } });
  assert.deepEqual(lights(spot, 'up'), { level: 'up', spot: null });
  assert.deepEqual(lights(spot, 'blackout'), { level: 'black', spot: null });
  assert.deepEqual(lights({ type: 'light', kind: 'spot', subject: null, area: null }), { level: 'up', spot: { stage: true } });
});

test('a renderer can set its own pace: the Player asks its dwell first, for the hold and for the duration it passes on', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, renderer } = recorder();
  // Lines hold 5 s here; everything else is left to the Player's own pace.
  renderer.dwell = event => (event.type === 'line' ? 5000 : undefined);
  const s = script();
  const p = new Player(s, renderer);
  const firstLine = s.timeline.findIndex(({ event }) => event.type === 'line');
  p.goTo(firstLine);
  assert.equal(calls.at(-1)[2].duration, 5000);
  p.play();
  t.mock.timers.tick(4999);
  assert.equal(p.index, firstLine);
  t.mock.timers.tick(1);
  assert.equal(p.index, firstLine + 1);
  // Where the renderer has no view, the Player's own dwell stands.
  assert.equal(calls.at(-1)[2].duration, dwell(s.timeline[firstLine + 1].event));
  p.dispose();
});
