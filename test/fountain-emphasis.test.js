import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileFountainScript } from '../src/fountain.js';

const events = src => compileFountainScript(`INT. STAGE\n\n${src}`, { intermissions: false }).timeline.map(t => t.event);
const marked = e => (e.emphasis ?? []).map(([a, b]) => e.text.slice(a, b));

test('the words a writer marks for emphasis come through as ranges in the clean text, which stays as it was', () => {
  const [chorus, , line] = events('A single *ghost light* burns.\n\nIDA\nThey\'re **yours** now, _all_ of them.');
  assert.equal(chorus.text, 'A single ghost light burns.');
  assert.deepEqual(marked(chorus), ['ghost light']);
  assert.equal(line.text, "They're yours now, all of them.");
  assert.deepEqual(marked(line), ['yours', 'all']);
});

test('emphasis holds across a speech\'s rows, a centred line, forced action and the action after a direction', () => {
  const [, line] = events('IDA\nI said *one*\nthing, and *one* only.');
  assert.deepEqual(line.emphasis, [[7, 10], [22, 25]]);
  assert.deepEqual(marked(events('> *THE END* <')[0]), ['THE END']);
  assert.deepEqual(marked(events('!Quietly, *very* quietly.')[0]), ['very']);
  // The spotter knows IDA from her cue, so "IDA exits." is staged and the rest stays action.
  const staged = events('IDA\nHello.\n\nIDA exits. She looks back at the *door*.');
  assert.deepEqual(staged.slice(2).map(e => e.type), ['exit', 'chorus']);
  assert.deepEqual(marked(staged[3]), ['door']);
});

test('nothing marked, nothing added; markers that wrap nothing, or nest, count once', () => {
  const [plain] = events('Five * three * two.');
  assert.equal(plain.text, 'Five * three * two.');
  assert.equal('emphasis' in plain, false);
  assert.deepEqual(marked(events('A ***bold italic*** word.')[0]), ['bold italic']);
});

test('emphasis stays on the word that was marked, when the same word comes before it unmarked', () => {
  const at = e => e.emphasis;
  const [chorus, , line, , shot, rest] = events(
    'the cat and *the* dog\n\nIDA\nthe cat and *the* dog\n\nIDA exits.\n\nCLOSE ON THE DOOR. A door is *a* door.');
  assert.deepEqual(at(chorus), [[12, 15]]);
  assert.deepEqual(at(line), [[12, 15]]);
  assert.equal(shot.type, 'camera');
  assert.deepEqual(at(rest), [[10, 11]]);
  // A direction's own words take their emphasis with them, and leave none to the action after.
  assert.equal(at(events('CLOSE ON THE *DOOR*. The DOOR opens.')[1]), undefined);
  assert.deepEqual(marked(events('_a *b* c_ d')[0]), ['a b c']);
});
