import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { compileScript } from '../src/compile.js';
import { Player } from '../src/Player.js';

function recorder() {
  const calls = [];
  const log = name => (...args) => calls.push([name, ...args]);
  return {
    calls,
    renderer: {
      onSceneChange: scene => calls.push(['onSceneChange', scene.slug]),
      onEnter: log('onEnter'), onExit: log('onExit'), onLine: (key, text) => calls.push(['onLine', key, text]),
      onChorus: log('onChorus'), onIntermission: log('onIntermission'), onEnd: log('onEnd'),
    },
  };
}

const twoLines = () => compileScript([{
  slug: 'A ROOM', cast: ['ann'],
  events: [
    { type: 'enter', keys: ['ann'] },
    { type: 'line', key: 'ann', text: 'One.' },
    { type: 'line', key: 'ann', text: 'Two.' },
  ],
}], { intermissions: false });

test('next() at the last beat stays put: no line spoken again, no second onEnd', () => {
  const { calls, renderer } = recorder();
  const ends = [];
  const player = new Player(twoLines(), renderer, { onEnd: () => ends.push(1) });
  for (let i = 0; i < player.length; i++) player.goTo(i);
  const before = calls.length;
  player.next();
  assert.deepEqual(calls.slice(before), []);
  assert.equal(ends.length, 1);
});

test('prev() at the first beat stays put', () => {
  const { calls, renderer } = recorder();
  const player = new Player(twoLines(), renderer);
  player.goTo(0);
  const before = calls.length;
  player.prev();
  assert.deepEqual(calls.slice(before), []);
});

test('stepping back within a scene whose stage already matches redraws nothing', () => {
  const { calls, renderer } = recorder();
  const player = new Player(twoLines(), renderer);
  for (let i = 0; i < player.length; i++) player.goTo(i);
  const before = calls.length;
  player.goTo(1);
  assert.deepEqual(calls.slice(before), [['onLine', 'ann', 'One.']]);
});

test('an intermission comes only between scenes that have something in them', () => {
  const scene = (...texts) => ({ slug: '', events: texts.map(text => ({ type: 'chorus', text })) });
  const { timeline } = compileScript([scene(), scene('One.'), scene(), scene('Two.'), scene()]);
  assert.deepEqual(timeline.map(({ sceneIndex, event }) => [sceneIndex, event.text ?? event.type]),
    [[1, 'One.'], [3, 'intermission'], [3, 'Two.']]);
});

test('a beat holds for its text at 55 ms a character, between 1.9 s and 40 s; an intermission for 4.4 s', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const long = 'x'.repeat(100);
    const script = compileScript([
      { slug: 'ONE', cast: ['ann'], events: [{ type: 'line', key: 'ann', text: 'Hi.' }, { type: 'line', key: 'ann', text: long }] },
      { slug: 'TWO', cast: ['ann'], events: [{ type: 'line', key: 'ann', text: 'x'.repeat(2000) }, { type: 'line', key: 'ann', text: 'End.' }] },
    ], { intermissions: true });
    const kinds = script.timeline.map(t => t.event.type);
    const player = new Player(script, recorder().renderer).play();
    const holds = [];
    for (let i = 0; i < kinds.length - 1; i++) {
      const at = player.index;
      let waited = 0;
      while (player.index === at) { mock.timers.tick(100); waited += 100; }
      holds.push([kinds[at], waited]);
    }
    assert.deepEqual(holds.filter(([k]) => k === 'line').map(([, ms]) => ms), [1900, 5500, 40000]);
    assert.deepEqual(holds.filter(([k]) => k === 'intermission').map(([, ms]) => ms), [4400]);
  } finally {
    mock.timers.reset();
  }
});

test('a reel restarted from its own end hook plays on', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let ends = 0;
  const player = new Player(twoLines(), recorder().renderer, {
    onEnd: () => {
      assert.equal(player.playing, false, 'it has stopped by the time the hook hears');
      if (++ends === 1) player.restart();
    },
  });
  player.play();
  for (let i = 0; i < 2 * player.length; i++) t.mock.timers.tick(1900);
  assert.equal(ends, 2);
  assert.equal(player.index, player.length - 1);
});

for (const stop of ['pause', 'dispose']) {
  test(`${stop}() stops the timer that would have stepped to the next beat`, t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const player = new Player(twoLines(), recorder().renderer);
    const stepped = t.mock.method(player, 'next');
    player.play();
    t.mock.timers.tick(1900);
    assert.equal(stepped.mock.callCount(), 1);
    player[stop]();
    t.mock.timers.tick(1900);
    assert.equal(stepped.mock.callCount(), 1);
    assert.equal(player.index, 1);
  });
}
