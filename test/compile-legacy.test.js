import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileLegacyScene, compileLegacyScript } from '../src/compile.js';

test('a legacy scene opens with its whole order entering at once, and keeps its slug and cast', () => {
  const scene = compileLegacyScene({ slug: 'INT. BAR. NIGHT.', order: ['brian', 'paul'], beats: [] });
  assert.equal(scene.slug, 'INT. BAR. NIGHT.');
  assert.deepEqual(scene.cast, ['brian', 'paul']);
  assert.deepEqual(scene.events, [{ type: 'enter', keys: ['brian', 'paul'] }]);
});

test('an action beat becomes chorus and a dialogue beat a line, its pose as mask and flags as booleans', () => {
  const { events } = compileLegacyScene({
    slug: 'S', order: ['brian'],
    beats: [
      { a: 'He waits.' },
      { c: 'brian', t: 'Well.', g: 'shrug' },
      { c: 'brian', t: '(smiles)', silent: true },
      { c: 'brian', t: 'Hello?', voice: true },
    ],
  });
  assert.deepEqual(events.slice(1), [
    { type: 'chorus', text: 'He waits.' },
    { type: 'line', key: 'brian', text: 'Well.', mask: 'shrug', voice: false, silent: false },
    { type: 'line', key: 'brian', text: '(smiles)', mask: undefined, voice: false, silent: true },
    { type: 'line', key: 'brian', text: 'Hello?', mask: undefined, voice: true, silent: false },
  ]);
});

test('showOnly is diffed against who is on stage into exits and entrances, ahead of its own beat', () => {
  const { events } = compileLegacyScene({
    slug: 'S', order: ['horace', 'voice'],
    beats: [
      { c: 'voice', t: 'HORACE!', voice: true, showOnly: ['horace'] },
      { a: 'He falls.', showOnly: ['horace'] },
      { a: 'A messenger at the door.', showOnly: ['messenger', 'horace'] },
      { c: 'voice', t: 'Go.', showOnly: ['voice'] },
    ],
  });
  assert.deepEqual(events, [
    { type: 'enter', keys: ['horace', 'voice'] },
    { type: 'exit', keys: ['voice'] },
    { type: 'line', key: 'voice', text: 'HORACE!', mask: undefined, voice: true, silent: false },
    // the same snapshot again moves no one
    { type: 'chorus', text: 'He falls.' },
    // arrivals keep the order showOnly names them in
    { type: 'enter', keys: ['messenger'] },
    { type: 'chorus', text: 'A messenger at the door.' },
    // everyone leaving goes before anyone arriving, in the order the last
    // snapshot named them
    { type: 'exit', keys: ['messenger', 'horace'] },
    { type: 'enter', keys: ['voice'] },
    { type: 'line', key: 'voice', text: 'Go.', mask: undefined, voice: false, silent: false },
  ]);
});

test('compileLegacyScript compiles each scene and puts an intermission between them', () => {
  const script = compileLegacyScript([
    { slug: 'ONE', order: ['brian'], beats: [{ c: 'brian', t: 'First.' }] },
    { slug: 'TWO', order: ['sarah'], beats: [{ a: 'Later.' }] },
  ]);
  assert.deepEqual(script.scenes.map(s => s.slug), ['ONE', 'TWO']);
  assert.deepEqual(script.timeline.map(({ sceneIndex, event }) => [sceneIndex, event.type]), [
    [0, 'enter'], [0, 'line'],
    [1, 'intermission'], [1, 'enter'], [1, 'chorus'],
  ]);
});
