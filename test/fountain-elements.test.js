import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFountainScript } from '../src/fountain.js';

const texts = scenes => scenes.flatMap(s => s.events.filter(e => e.text).map(e => e.text));

test('a title page value may run on to indented lines, as Fountain allows', () => {
  const { meta, scenes, diagnostics } = parseFountainScript(
    'Title:\n    A Quiet Night\n    at the Mercury\nCredit: Written by\nAuthor: Someone\n\nINT. BAR\n\nAction.');
  assert.equal(meta.title, 'A Quiet Night\nat the Mercury');
  assert.equal(meta.author, 'Someone');
  assert.deepEqual(texts(scenes), ['Action.']);
  assert.deepEqual(diagnostics, []);
});

test('a title page key bard.js has no use for is kept in meta, not staged as a line', () => {
  const { meta, scenes } = parseFountainScript('Title: Short\nFormat: one act\n\nINT. BAR\n\nAction.');
  assert.equal(meta.format, 'one act');
  assert.deepEqual(texts(scenes), ['Action.']);
});

test('sections (#) and synopses (=) are the writer\'s outline: never staged, never read as a cue', () => {
  const { scenes, diagnostics } = parseFountainScript(
    '# ACT ONE\n\n= Ann arrives late.\n\nINT. BAR\n\n## The bar\n\nAction.\n\n===\n\nMore.');
  assert.deepEqual(texts(scenes), ['Action.', 'More.']);
  assert.deepEqual(diagnostics, []);
});

test('a page break (===) takes nothing with it: the text against it is staged', () => {
  const { scenes } = parseFountainScript('INT. BAR\n\nOne.\n===\nTwo.');
  assert.deepEqual(texts(scenes), ['One.', 'Two.']);
});

test('forced action (!) stages as action, even in capitals, with the ! taken off', () => {
  const { scenes, diagnostics } = parseFountainScript('INT. BAR\n\n!THE LIGHTS GO OUT.\nNothing.');
  assert.deepEqual(scenes[0].events, [{ type: 'chorus', text: 'THE LIGHTS GO OUT. Nothing.' }]);
  assert.deepEqual(diagnostics, []);
});

test('lyrics (~) are sung lines: the ~ comes off, in dialogue or out', () => {
  const { scenes } = parseFountainScript('INT. BAR\n\nANN\n~Oh, the night is young.\n\n~La la la.');
  assert.deepEqual(texts(scenes), ['Oh, the night is young.', 'La la la.']);
});

test('emphasis needs its markers against the words, so arithmetic keeps its asterisks', () => {
  const { scenes } = parseFountainScript('INT. BAR\n\n5 * 3 * 2 is thirty, *really*, and a_b_c stays.');
  assert.equal(texts(scenes)[0], '5 * 3 * 2 is thirty, really, and a_b_c stays.');
});
