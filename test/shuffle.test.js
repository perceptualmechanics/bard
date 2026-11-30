import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shuffle } from '../src/shuffle.js';

// Runs `fn` with Math.random answering from `draws` in turn.
function withRandom(draws, fn) {
  const real = Math.random;
  let i = 0;
  Math.random = () => draws[i++];
  try { return fn(); } finally { Math.random = real; }
}

test('shuffle returns a reordered copy and leaves its input alone', () => {
  const input = ['a', 'b', 'c', 'd'];
  const out = shuffle(input);
  assert.notEqual(out, input);
  assert.deepEqual(input, ['a', 'b', 'c', 'd']);
  assert.deepEqual([...out].sort(), input);
});

test('every way of drawing gives a different order, so each order is equally likely', () => {
  // Fisher–Yates draws j in [0, i] for i = n-1 down to 1: n! ways to draw,
  // and an unbiased shuffle maps them one to one onto the n! orders.
  const orders = new Set();
  for (let j2 = 0; j2 <= 2; j2++) {
    for (let j1 = 0; j1 <= 1; j1++) {
      const draws = [(j2 + 0.5) / 3, (j1 + 0.5) / 2];
      orders.add(withRandom(draws, () => shuffle(['a', 'b', 'c'])).join(''));
    }
  }
  assert.deepEqual([...orders].sort(), ['abc', 'acb', 'bac', 'bca', 'cab', 'cba']);
});
