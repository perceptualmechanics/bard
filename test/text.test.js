import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asciiBubble, wrapText } from '../src/text.js';

test('asciiBubble frames one line between rules two wider than the text', () => {
  assert.equal(asciiBubble('Hello.', false), [
    ' ________',
    '| Hello. |',
    ' --------',
  ].join('\n'));
});

test('asciiBubble wraps at its width and pads every row to the longest', () => {
  assert.equal(asciiBubble('one two three four', false, 9), [
    ' _________',
    '| one two |',
    '| three   |',
    '| four    |',
    ' ---------',
  ].join('\n'));
});

test('a voice bubble heads with (voice) and is never narrower than it', () => {
  assert.equal(asciiBubble('Hi.', true), [
    ' ___________',
    '| (voice)   |',
    '| Hi.       |',
    ' -----------',
  ].join('\n'));
});

test('wrapText never breaks a word: one longer than the width keeps its own line', () => {
  assert.deepEqual(wrapText('a extraordinarily b', 5), ['a', 'extraordinarily', 'b']);
  assert.deepEqual(wrapText('extraordinarily a', 5), ['extraordinarily', 'a']);
});

test('asciiBubble wraps at 40 columns by default', () => {
  const rows = asciiBubble('word '.repeat(20).trim(), false).split('\n');
  assert.equal(rows[1], `| ${'word '.repeat(8).trim()} |`);
  assert.equal(rows[1].length, 39 + 4);
});
