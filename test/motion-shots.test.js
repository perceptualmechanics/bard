import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileFountainScript } from '../src/fountain.js';
import { openingStage, stageAfter } from '../src/stage.js';
import { PACE, readLine, shotFor, holdFor, dwellFor, frameState } from '../src/renderers/motion/shots.js';
import { SKETCH } from '../demo/staging/sketch.js';

const sketch = compileFountainScript(SKETCH, { intermissions: false });

test('the sketch\'s script plays as the sketch\'s shots, event by event', () => {
  const [scene] = sketch.scenes;
  assert.deepEqual(scene.events.map(e => shotFor(e, scene)), [
    'fade-in', 'lights-up', 'wide', 'narrate',
    'enter', 'line', 'beat', 'enter', 'line',
    'cross', 'close', 'line', 'line', 'line',
    'slab', // "They're yours now." cuts in on "...mine--"
    'beat', 'mask', 'spot', 'push',
    'punch', // MY LORDS!
    'words', // The queen is dead: the first plain short line after the push, a word to a shot
    'beat',
    'line', // Long live the queen: whole, because the push's word-shot is spent
    'blackout',
  ]);
});

test('every transition plays its own way, and what the type has no shot for is a clean cut', () => {
  for (const kind of ['cut', 'smash', 'match', 'dissolve', 'fade-in', 'fade-out']) {
    assert.equal(shotFor({ type: 'transition', kind }), kind);
  }
  assert.equal(shotFor({ type: 'camera', shot: 'angle', subject: 'ida' }), 'cut');
  assert.equal(shotFor({ type: 'camera', shot: 'pov', subject: 'ida' }), 'cut');
  assert.equal(shotFor({ type: 'camera', move: 'pull' }), 'wide');
  assert.equal(shotFor({ type: 'camera', shot: 'close', subject: null, area: null }), 'cut');
  assert.equal(shotFor({ type: 'turn', key: 'ida', toward: 'tomas' }), 'cut');
  assert.equal(shotFor({ type: 'something-new' }), 'cut');
  assert.equal(shotFor({ type: 'beat', length: 'pause' }), 'pause');
});

test('a line reads its ending, its shouting and its emphasis from the text the parser gives', () => {
  assert.equal(readLine('Is anyone here?').ending, 'ask');
  assert.equal(readLine('She isn\'t coming back...').ending, 'trail');
  assert.equal(readLine('She isn\'t coming back…').ending, 'trail');
  assert.equal(readLine('if they\'re mine--').ending, 'cut');
  assert.equal(readLine('Curtain is at eight.').ending, null);
  assert.equal(readLine('MY LORDS!').shout, true);
  assert.equal(readLine('I.').shout, false); // one capital letter is no shout
  assert.equal(readLine('My lords!').shout, false);
  const [line] = sketch.timeline.map(t => t.event).filter(e => e.type === 'line' && e.text.includes('yours'));
  assert.deepEqual(readLine(line.text, line.emphasis).words.filter(w => w.em).map(w => w.text), ['yours']);
});

test('a line holds by reading pace: half a second, then a quarter-second a word, never under the floor', () => {
  assert.equal(PACE.read, 500);
  assert.equal(PACE.perWord, 250);
  assert.equal(holdFor('Hi.'), PACE.floor);
  assert.equal(holdFor('I know every line. I just don\'t know if they\'re mine--'), 500 + 11 * 250);
  const line = text => ({ type: 'line', key: 'ida', text });
  // The dwell is the landing and the hold; a trailing line adds its letters' going.
  assert.equal(dwellFor(line('Only me. And the ghost light.')), PACE.land + 500 + 6 * 250);
  assert.equal(dwellFor(line('She isn\'t coming back...')), PACE.land + holdFor('She isn\'t coming back...') + PACE.trail);
  // A word to a shot holds each word for its own shot.
  const [scene] = sketch.scenes;
  const dead = scene.events.find(e => e.text === 'The queen is dead.');
  assert.equal(dwellFor(dead, scene), 4 * PACE.wordShot + PACE.wordPass);
  // What isn't the type's to time is left to the Player.
  assert.equal(dwellFor({ type: 'something-new' }), undefined);
});

test('the frame rests where the stage says: blocks by area, close shots isolate, lights and spot', () => {
  const [scene] = sketch.scenes;
  const at = text => {
    let stage = openingStage(scene);
    for (const e of scene.events) { stage = stageAfter(stage, e); if (e.text === text) return stage; }
    throw new Error(text);
  };
  // Ida crosses to center: she stands mid-frame; Tomas, unplaced, beside her.
  const crossed = frameState(at('IDA crosses to center'));
  assert.equal(crossed.blocks.ida.x, 50);
  assert.notEqual(crossed.blocks.tomas.x, 50);
  assert.equal(crossed.wide, true);
  // Close on Ida: set large at the centre; Tomas has flown past the camera.
  const close = frameState(at('CLOSE ON IDA'));
  assert.deepEqual([close.close, close.blocks.ida.size, close.blocks.tomas.opacity], ['ida', 'close', 0]);
  assert.ok(close.blocks.tomas.z > 0);
  // The mask, the spot on her, then black.
  const spot = frameState(at('SPOT ON IDA'));
  assert.equal(spot.blocks.ida.mask, 'queen');
  assert.deepEqual([spot.spot.x, spot.spot.y], [spot.blocks.ida.x, spot.blocks.ida.y]);
  const black = frameState(at('BLACKOUT'));
  assert.deepEqual([black.wash, black.blocks.ida.opacity, black.spot], [0, 0, null]);
  // Stage right is the audience's left; a narrow frame turns columns into rows.
  const sides = stageAfter(stageAfter({ ...openingStage(), cast: ['a', 'b'] },
    { type: 'move', key: 'a', area: 'SR' }), { type: 'move', key: 'b', area: 'SL' });
  assert.ok(frameState(sides).blocks.a.x < frameState(sides).blocks.b.x);
  const tall = frameState(sides, { portrait: true });
  assert.deepEqual([tall.blocks.a.x, tall.blocks.b.x], [50, 50]);
  assert.ok(tall.blocks.a.y < tall.blocks.b.y);
});
