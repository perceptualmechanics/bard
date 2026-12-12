import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFountainScript, compileFountainScript } from '../src/fountain.js';

const errors = src => parseFountainScript(src).diagnostics.filter(d => d.severity === 'error');
const warnings = src => parseFountainScript(src).diagnostics.filter(d => d.severity === 'warning');

test('a clean script has no diagnostics', () => {
  const src = `Title: Clean\n\nINT. BAR - NIGHT\n\nThey wait.\n\nBRIAN\n(quietly)\nHello.`;
  assert.deepEqual(parseFountainScript(src).diagnostics, []);
});

test('compileFountainScript carries diagnostics along', () => {
  const script = compileFountainScript(`INT. BAR\n\nThey wait.\n\nBRIAN\n(quietly)`);
  assert.equal(script.diagnostics.length, 1);
  assert.equal(script.diagnostics[0].severity, 'error');
});

test('a parenthetical with no dialogue after it is an error at its own line', () => {
  const [d, ...rest] = errors(`INT. BAR\n\nBRIAN\nHello.\n(sighs)`);
  assert.equal(rest.length, 0);
  assert.equal(d.line, 5);
  assert.match(d.message, /\(sighs\)/);
});

test('an unclosed boneyard is an error at the line it opens', () => {
  const [d] = errors(`INT. BAR\n\nAction.\n\n/* cut this\nand this`);
  assert.equal(d.line, 5);
  assert.match(d.message, /\/\*/);
});

test('an unclosed note is an error at the line it opens', () => {
  const [d] = errors(`INT. BAR\n\n[[ a note that never ends\n\nBRIAN\nHi.`);
  assert.equal(d.line, 3);
  assert.match(d.message, /\[\[/);
});

test('a forced cue with no name is an error', () => {
  const [d] = errors(`INT. BAR\n\n@\nHello.`);
  assert.equal(d.line, 3);
});

test('a script with nothing to stage is an error with no line', () => {
  for (const src of ['', '\n\n', 'Title: Empty\n\n', '/* all cut */']) {
    const [d, ...rest] = errors(src);
    assert.equal(rest.length, 0, JSON.stringify(src));
    assert.equal(d.line, null, JSON.stringify(src));
  }
});

test('a lone uppercase line that reads as a cue warns that it has no dialogue', () => {
  const [d] = warnings(`INT. BAR\n\nBRIAN\n\nHello.`);
  assert.equal(d.line, 3);
  assert.match(d.message, /BRIAN/);
  // It still stages, as action, exactly as before.
  const { scenes } = parseFountainScript(`INT. BAR\n\nBRIAN\n\nHello.`);
  assert.deepEqual(scenes[0].events[0], { type: 'chorus', text: 'BRIAN' });
});

test('a transition bard.js knows stages without a word; one it does not, and dual dialogue, warn', () => {
  assert.deepEqual(warnings(`INT. BAR\n\nAction.\n\nCUT TO:\n\nEXT. STREET\n\nMore.`), []);
  const ws = warnings(`INT. BAR\n\nAction.\n\nWIPE TO:\n\nEXT. STREET\n\nBRIAN^\nAt once.`);
  assert.deepEqual(ws.map(w => w.line), [5, 9]);
  assert.match(ws[0].message, /plays as a cut/);
});

test('line numbers survive notes, boneyard and a title page above them', () => {
  // Line 1-2 title page, 4 heading, 6-7 boneyard spanning lines, 8 the
  // parenthetical left dangling. Stripping comments must not shift it.
  const src = `Title: Lines\nAuthor: Test\n\nINT. BAR\n\n/* gone\ngone */BRIAN [[note]]\n(dangling)`;
  const [d] = errors(src);
  assert.equal(d.line, 8);
});

test('CRLF sources report the same line numbers as LF', () => {
  const lf = `INT. BAR\n\nBRIAN\nHello.\n(sighs)`;
  assert.deepEqual(errors(lf.replace(/\n/g, '\r\n')), errors(lf));
});

test('text directly under a scene heading is staged as if the blank line were there, with a warning', () => {
  const { scenes, diagnostics } = parseFountainScript(`INT. ROOM - DAY\nMara sits alone.\nShe waits.\n\nINT. HALL\nMARA\nHello.`);
  assert.deepEqual(scenes.map(s => s.slug), ['INT. ROOM - DAY', 'INT. HALL']);
  assert.deepEqual(scenes[0].events, [{ type: 'chorus', text: 'Mara sits alone. She waits.' }]);
  assert.deepEqual(scenes[1].events.map(e => [e.type, e.text]), [['enter', undefined], ['line', 'Hello.']]);
  assert.deepEqual(diagnostics.map(d => [d.severity, d.line]), [['warning', 2], ['warning', 6]]);
});
