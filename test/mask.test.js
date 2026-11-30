import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileScript } from '../src/compile.js';
import { Player } from '../src/Player.js';

function stub() {
  const calls = [];
  return {
    calls,
    renderer: {
      onSceneChange: (scene) => calls.push(['onSceneChange', scene.slug]),
      onEnter: (keys) => calls.push(['onEnter', keys]),
      onExit: (keys) => calls.push(['onExit', keys]),
      onLine: (key, text) => calls.push(['onLine', key, text]),
      onMask: (key, mask) => calls.push(['onMask', key, mask]),
      onUnmask: (key) => calls.push(['onUnmask', key]),
      onEnd: () => calls.push(['onEnd']),
    },
  };
}

test('mask/unmask events reach the renderer in authored order, alongside ordinary lines', () => {
  const scene = {
    slug: 'A RITE',
    cast: ['brian'],
    events: [
      { type: 'enter', keys: ['brian'] },
      { type: 'line', key: 'brian', text: 'Just myself, for now.' },
      { type: 'mask', key: 'brian', mask: 'trickster' },
      { type: 'line', key: 'brian', text: 'Still myself — just wearing something else too.' },
      { type: 'unmask', key: 'brian' },
      { type: 'line', key: 'brian', text: 'Bare-faced again.' },
      { type: 'exit', keys: ['brian'] },
    ],
  };
  const script = compileScript([scene], { intermissions: false });
  const { calls, renderer } = stub();
  const player = new Player(script, renderer);
  for (let i = 0; i < script.timeline.length; i++) player.goTo(i);

  assert.deepEqual(calls, [
    ['onSceneChange', 'A RITE'],
    ['onEnter', ['brian']],
    ['onLine', 'brian', 'Just myself, for now.'],
    ['onMask', 'brian', 'trickster'],
    ['onLine', 'brian', 'Still myself — just wearing something else too.'],
    ['onUnmask', 'brian'],
    ['onLine', 'brian', 'Bare-faced again.'],
    ['onExit', ['brian']],
    ['onEnd'],
  ]);
});

test('a mask left on when the character exits never gets an explicit unmask call — that cleanup is the renderer\'s own job, same as it already owns "who is on stage"', () => {
  const scene = {
    slug: 'LEAVES MASKED',
    cast: ['brian'],
    events: [
      { type: 'enter', keys: ['brian'] },
      { type: 'mask', key: 'brian', mask: 'trickster' },
      { type: 'line', key: 'brian', text: 'Never unmasked before leaving.' },
      { type: 'exit', keys: ['brian'] },
    ],
  };
  const script = compileScript([scene], { intermissions: false });
  const { calls, renderer } = stub();
  const player = new Player(script, renderer);
  for (let i = 0; i < script.timeline.length; i++) player.goTo(i);

  const types = calls.map(c => c[0]);
  assert.deepEqual(types, ['onSceneChange', 'onEnter', 'onMask', 'onLine', 'onExit', 'onEnd']);
  assert.ok(!types.includes('onUnmask'));
});

test('Player never throws when a renderer implements neither onMask nor onUnmask', () => {
  const scene = {
    slug: 'NO MASK SUPPORT',
    cast: ['brian'],
    events: [
      { type: 'enter', keys: ['brian'] },
      { type: 'mask', key: 'brian', mask: 'trickster' },
      { type: 'line', key: 'brian', text: 'Still fine.' },
      { type: 'unmask', key: 'brian' },
      { type: 'exit', keys: ['brian'] },
    ],
  };
  const script = compileScript([scene], { intermissions: false });
  const calls = [];
  const renderer = {
    onLine: (key, text) => calls.push(['onLine', key, text]),
  };
  const player = new Player(script, renderer);
  assert.doesNotThrow(() => {
    for (let i = 0; i < script.timeline.length; i++) player.goTo(i);
  });
  assert.deepEqual(calls, [['onLine', 'brian', 'Still fine.']]);
});

test('prev() and goTo() land with the masks worn at that point, as playing forward would have left them', () => {
  const at = (sceneIndex, event) => ({ sceneIndex, event });
  const script = {
    scenes: [{ slug: 'A RITE' }, { slug: 'AFTER' }],
    timeline: [
      at(0, { type: 'enter', keys: ['brian', 'paul'] }),
      at(0, { type: 'mask', key: 'brian', mask: 'trickster' }),
      at(0, { type: 'line', key: 'brian', text: 'Masked.' }),
      at(0, { type: 'mask', key: 'paul', mask: 'fool' }),
      at(0, { type: 'unmask', key: 'brian' }),
      at(0, { type: 'line', key: 'paul', text: 'Only me now.' }),
      at(0, { type: 'exit', keys: ['paul'] }),
      at(0, { type: 'enter', keys: ['paul'] }),
      at(0, { type: 'line', key: 'paul', text: 'Back bare-faced.' }),
      at(1, { type: 'enter', keys: ['brian'] }),
      at(1, { type: 'line', key: 'brian', text: 'A new scene, no mask.' }),
    ],
  };
  // Mirrors DomRenderer: a scene change clears the stage, an exit takes the
  // figure and whatever it wore, a mask only lands on someone on stage.
  let stage = [];
  let masks = {};
  const renderer = {
    onSceneChange: () => { stage = []; masks = {}; },
    onEnter: keys => keys.forEach(k => { if (!stage.includes(k)) stage.push(k); }),
    onExit: keys => { stage = stage.filter(k => !keys.includes(k)); keys.forEach(k => delete masks[k]); },
    onMask: (key, mask) => { if (stage.includes(key)) masks[key] = mask; },
    onUnmask: key => { delete masks[key]; },
  };
  const snapshot = () => ({ stage: [...stage], masks: { ...masks } });
  const forward = [];
  const player = new Player(script, renderer);
  for (let i = 0; i < script.timeline.length; i++) { player.goTo(i); forward.push(snapshot()); }

  for (let i = script.timeline.length - 2; i >= 0; i--) {
    player.prev();
    assert.deepEqual(snapshot(), forward[i], `prev() onto event ${i}`);
  }
  for (let i = 0; i < script.timeline.length; i++) {
    for (let from = 0; from < script.timeline.length; from++) {
      player.goTo(from);
      player.goTo(i);
      assert.deepEqual(snapshot(), forward[i], `goTo(${i}) from ${from}`);
    }
  }
});
