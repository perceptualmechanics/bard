import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFountainScript } from '../src/fountain.js';
import { DIRECTIONS } from '../src/directions.js';
import { directionSpotter } from '../src/spotting.js';

// MARA and TOMAS both speak, so both are cast; the scene under test follows.
const CAST = `INT. STAGE\n\nMARA\nHere.\n\nTOMAS\nHere too.\n\n`;
const SETUP = 4; // enter mara, her line, enter tomas, his line

function staged(body) {
  const { scenes, diagnostics } = parseFountainScript(CAST + body);
  return { events: scenes[0].events.slice(SETUP), diagnostics, scenes };
}
const lineOf = body => (CAST + body).split('\n').length;

test('every row of the vocabulary table stages its own example', () => {
  const spot = directionSpotter({ mara: 'MARA', tomas: 'TOMAS' });
  for (const row of DIRECTIONS) {
    assert.equal(spot(row.example)?.row, row, `${row.say} from "${row.example}"`);
  }
});

test('the README lists every row of the vocabulary table', () => {
  // A | inside a markdown table cell is written \|.
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replaceAll('\\|', '|');
  for (const row of DIRECTIONS) assert.ok(readme.includes(`\`${row.say}\``), row.say);
});

test('camera: shots on a character, an area, and a thing the stage does not model', () => {
  const { events, diagnostics } = staged(
    'CLOSE ON MARA.\n\nANGLE ON DOWNSTAGE LEFT.\n\nANGLE ON THE DOOR.\n\nINSERT: THE LETTER.\n\nWIDE ON THE ROOM.\n\nPOV TOMAS.\n\nMARA\'S POV.');
  assert.deepEqual(events, [
    { type: 'camera', shot: 'close', subject: 'mara', area: null, text: 'CLOSE ON MARA' },
    { type: 'camera', shot: 'angle', subject: null, area: 'DSL', text: 'ANGLE ON DOWNSTAGE LEFT' },
    { type: 'camera', shot: 'angle', subject: null, area: null, text: 'ANGLE ON THE DOOR' },
    { type: 'camera', shot: 'insert', subject: null, area: null, text: 'INSERT: THE LETTER' },
    { type: 'camera', shot: 'wide', subject: null, area: null, text: 'WIDE ON THE ROOM' },
    { type: 'camera', shot: 'pov', subject: 'tomas', area: null, text: 'POV TOMAS' },
    { type: 'camera', shot: 'pov', subject: 'mara', area: null, text: "MARA'S POV" },
  ]);
  assert.deepEqual(diagnostics, []);
});

test('camera: moves, with and without a subject', () => {
  const { events } = staged('PUSH IN.\n\nPUSH IN ON TOMAS.\n\nPULL BACK.\n\nPAN TO MARA.');
  assert.deepEqual(events, [
    { type: 'camera', move: 'push', text: 'PUSH IN' },
    { type: 'camera', move: 'push', subject: 'tomas', area: null, text: 'PUSH IN ON TOMAS' },
    { type: 'camera', move: 'pull', text: 'PULL BACK' },
    { type: 'camera', move: 'pan', subject: 'mara', area: null, text: 'PAN TO MARA' },
  ]);
});

test('transitions: every kind is staged where it is written', () => {
  const src = 'FADE IN:\n\nINT. A\n\nOne.\n\nCUT TO:\n\nINT. B\n\nTwo.\n\nSMASH CUT TO:\n\nINT. C\n\nThree.\n\n'
    + 'MATCH CUT TO:\n\nINT. D\n\nFour.\n\n> DISSOLVE TO:\n\nINT. E\n\nFive.\n\nFADE TO BLACK.\n\nFADE OUT.';
  const { scenes, diagnostics } = parseFountainScript(src);
  // FADE IN: comes before any scene, so it opens the first rather than being a scene of its own.
  assert.deepEqual(scenes.map(s => s.slug), ['INT. A', 'INT. B', 'INT. C', 'INT. D', 'INT. E']);
  const kinds = scenes.flatMap(s => s.events.filter(e => e.type === 'transition').map(e => e.kind));
  assert.deepEqual(kinds, ['fade-in', 'cut', 'smash', 'match', 'dissolve', 'fade-out', 'fade-out']);
  assert.deepEqual(scenes[0].events[0], { type: 'transition', kind: 'fade-in', text: 'FADE IN:' });
  assert.deepEqual(diagnostics, []);
});

test('a transition bard.js does not know plays as a cut, and says so', () => {
  const { scenes, diagnostics } = parseFountainScript('INT. A\n\nOne.\n\nWIPE TO:\n\nINT. B\n\nTwo.');
  assert.deepEqual(scenes[0].events.at(-1), { type: 'transition', kind: 'cut', text: 'WIPE TO:' });
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].line, 5);
});

test('blocking: enter, cross to an area and to someone, turn, turn away, exit by a side', () => {
  const { diagnostics, scenes } = parseFountainScript(
    'INT. STAGE\n\nMARA crosses downstage left.\n\nMARA\nHere.\n\nTomas enters.\n\nTOMAS crosses to MARA.\n\n'
    + 'MARA turns to TOMAS.\n\nTomas turns away.\n\nMARA exits stage left.\n\nTOMAS\nGone.');
  assert.deepEqual(scenes[0].events, [
    { type: 'enter', keys: ['mara'] },
    { type: 'move', key: 'mara', area: 'DSL', text: 'MARA crosses downstage left' },
    { type: 'line', key: 'mara', text: 'Here.', mask: undefined, voice: undefined },
    { type: 'enter', keys: ['tomas'], text: 'Tomas enters' },
    { type: 'move', key: 'tomas', toward: 'mara', text: 'TOMAS crosses to MARA' },
    { type: 'turn', key: 'mara', toward: 'tomas', text: 'MARA turns to TOMAS' },
    { type: 'turn', key: 'tomas', away: true, text: 'Tomas turns away' },
    { type: 'exit', keys: ['mara'], via: 'SL', text: 'MARA exits stage left' },
    { type: 'line', key: 'tomas', text: 'Gone.', mask: undefined, voice: undefined },
  ]);
  assert.deepEqual(scenes[0].cast, ['mara', 'tomas']);
  // Only the first cross warns: Mara wasn't on stage until it.
  assert.deepEqual(diagnostics.map(d => d.line), [3]);
});

test('lights: up, down, blackout, a spot on someone and on an area', () => {
  const { events } = staged('LIGHTS DOWN.\n\nSPOT ON MARA.\n\nSPOT ON CENTER STAGE.\n\nBLACKOUT.\n\nLIGHTS UP.');
  assert.deepEqual(events, [
    { type: 'light', kind: 'down', text: 'LIGHTS DOWN' },
    { type: 'light', kind: 'spot', subject: 'mara', area: null, text: 'SPOT ON MARA' },
    { type: 'light', kind: 'spot', subject: null, area: 'C', text: 'SPOT ON CENTER STAGE' },
    { type: 'light', kind: 'blackout', text: 'BLACKOUT' },
    { type: 'light', kind: 'up', text: 'LIGHTS UP' },
  ]);
});

test('masks: put on and taken off by someone on stage; by someone off, it stays action and says so', () => {
  const { events, diagnostics } = staged('MARA puts on the queen mask.\n\nMARA removes the mask.\n\nTOMAS exits.\n\nTOMAS puts on the fool mask.');
  assert.deepEqual(events, [
    { type: 'mask', key: 'mara', mask: 'queen', text: 'MARA puts on the queen mask' },
    { type: 'unmask', key: 'mara', text: 'MARA removes the mask' },
    { type: 'exit', keys: ['tomas'], text: 'TOMAS exits' },
    { type: 'chorus', text: 'TOMAS puts on the fool mask.' },
  ]);
  assert.equal(diagnostics.length, 1);
  assert.match(diagnostics[0].message, /TOMAS isn't on stage/);
});

test('beats: in action, as a bare line, and inside dialogue, where they split the speech', () => {
  const { events, diagnostics } = staged('(beat)\n\nPause.\n\nMARA\nI came back.\n(beat)\nFor the keys.\n(pause)');
  assert.deepEqual(events, [
    { type: 'beat', length: 'beat', text: '(beat)' },
    { type: 'beat', length: 'pause', text: 'Pause' },
    { type: 'line', key: 'mara', text: 'I came back.', mask: undefined, voice: undefined },
    { type: 'beat', length: 'beat', text: '(beat)' },
    { type: 'line', key: 'mara', text: 'For the keys.', mask: undefined, voice: undefined },
    { type: 'beat', length: 'pause', text: '(pause)' },
  ]);
  // A beat is not a pose, and a closing (pause) is not a parenthetical left dangling.
  assert.deepEqual(diagnostics, []);
});

test('a direction opens a line; the rest of the line stays action, and directions can follow one another', () => {
  const { events } = staged('CLOSE ON MARA. She does not look up.\n\nBeat. LIGHTS DOWN.');
  assert.deepEqual(events, [
    { type: 'camera', shot: 'close', subject: 'mara', area: null, text: 'CLOSE ON MARA' },
    { type: 'chorus', text: 'She does not look up.' },
    { type: 'beat', length: 'beat', text: 'Beat' },
    { type: 'light', kind: 'down', text: 'LIGHTS DOWN' },
  ]);
});

test('a direction in the middle of an action block splits it, keeping the action either side', () => {
  const { events } = staged('The room is still.\nBLACKOUT.\nA phone rings.');
  assert.deepEqual(events, [
    { type: 'chorus', text: 'The room is still.' },
    { type: 'light', kind: 'blackout', text: 'BLACKOUT' },
    { type: 'chorus', text: 'A phone rings.' },
  ]);
});

test('a direction with a row under it is still a direction, not a cue with dialogue', () => {
  const { events, diagnostics, scenes } = staged(
    'LIGHTS UP.\nThe room is bare.\n\nMARA EXITS.\nA door shuts.\n\nFADE IN:\nMorning.\n\nBLACKOUT\nSilence.');
  assert.deepEqual(events, [
    { type: 'light', kind: 'up', text: 'LIGHTS UP' },
    { type: 'chorus', text: 'The room is bare.' },
    { type: 'exit', keys: ['mara'], text: 'MARA EXITS' },
    { type: 'chorus', text: 'A door shuts.' },
    { type: 'transition', kind: 'fade-in', text: 'FADE IN:' },
    { type: 'chorus', text: 'Morning.' },
    { type: 'light', kind: 'blackout', text: 'BLACKOUT' },
    { type: 'chorus', text: 'Silence.' },
  ]);
  assert.deepEqual(scenes[0].cast, ['mara', 'tomas']);
  assert.deepEqual(diagnostics, []);
});

test('a name that only looks like a direction is still a cue, and @ forces one that is', () => {
  const { castNames, diagnostics } = parseFountainScript(['MRS. BENNET', 'SPOT', 'LIGHTS TECHNICIAN', 'DR. NO', '@BLACKOUT']
    .map(cue => `${cue}\nHello.`).join('\n\n'));
  assert.deepEqual(Object.values(castNames), ['MRS. BENNET', 'SPOT', 'LIGHTS TECHNICIAN', 'DR. NO', 'BLACKOUT']);
  assert.deepEqual(diagnostics, []);
});

test('near-misses stay action, exactly as before, with no diagnostic', () => {
  const lines = [
    'Mara crosses her arms.',
    'Close on midnight, the bar empties.',
    'Mara turns to leave.',
    'The lights come up slowly.',
    'Beatrice enters.', // not in the cast
    'A beat of silence.',
    'PANTS hang on the line.',
  ];
  for (const line of lines) {
    const { events, diagnostics } = staged(line);
    assert.deepEqual(events, [{ type: 'chorus', text: line }], line);
    assert.deepEqual(diagnostics, [], line);
  }
});

test('forced action (!) is never read as a direction', () => {
  const { events } = staged('!CLOSE ON MARA.');
  assert.deepEqual(events, [{ type: 'chorus', text: 'CLOSE ON MARA.' }]);
});

test('a line that tries a direction and misses stays action, with a warning on its line', () => {
  const cases = {
    'LIGHTS FLICKER.': /isn't one of the directions/,
    'CLOSE ON': /isn't one of the directions/,
    'Mara crosses to TOMMAS.': /"TOMMAS" isn't anyone in the cast/,
    'Mara crosses to Élodie.': /"Élodie" isn't anyone in the cast/,
    'POV THE DOG.': /"THE DOG" isn't anyone in the cast/,
    'SPOT ON THE DOOR.': /no "THE DOOR" on stage/,
  };
  for (const [line, why] of Object.entries(cases)) {
    const { events, diagnostics } = staged(line);
    assert.deepEqual(events, [{ type: 'chorus', text: line }], line);
    assert.equal(diagnostics.length, 1, line);
    assert.equal(diagnostics[0].severity, 'warning');
    assert.equal(diagnostics[0].line, lineOf(line), line);
    assert.match(diagnostics[0].message, why, line);
  }
});

test('directions for someone not on stage stage sensibly, and each says what it did', () => {
  // Before anyone has entered: Tomas's line enters him later.
  const { scenes, diagnostics } = parseFountainScript([
    'INT. STAGE',
    'CLOSE ON MARA.', // 3: not on yet, so the whole stage, captioned by the writer's words
    'SPOT ON TOMAS.', // 5: the spot lights the whole stage
    'TOMAS crosses downstage right.', // 7: enters to cross
    'MARA turns to TOMAS.', // 9: Mara isn't on: stays action
    'TOMAS turns to MARA.', // 11: Mara isn't on: stays action
    'TOMAS exits.',
    'TOMAS exits.', // 15: already gone: nothing staged
    'MARA enters.',
    'MARA enters.', // 19: already on: nothing staged
    'TOMAS\nBack again.', // re-enters to speak, as any speaker does
    'MARA\nAnd me.', // a cue anywhere puts her in the cast
  ].join('\n\n'));
  assert.deepEqual(scenes[0].events, [
    { type: 'camera', shot: 'close', subject: null, area: null, text: 'CLOSE ON MARA' },
    { type: 'light', kind: 'spot', subject: null, area: null, text: 'SPOT ON TOMAS' },
    { type: 'enter', keys: ['tomas'] },
    { type: 'move', key: 'tomas', area: 'DSR', text: 'TOMAS crosses downstage right' },
    { type: 'chorus', text: 'MARA turns to TOMAS.' },
    { type: 'chorus', text: 'TOMAS turns to MARA.' },
    { type: 'exit', keys: ['tomas'], text: 'TOMAS exits' },
    { type: 'enter', keys: ['mara'], text: 'MARA enters' },
    { type: 'enter', keys: ['tomas'] },
    { type: 'line', key: 'tomas', text: 'Back again.', mask: undefined, voice: undefined },
    { type: 'line', key: 'mara', text: 'And me.', mask: undefined, voice: undefined },
  ]);
  assert.deepEqual(diagnostics.map(d => [d.line, d.severity]), [
    [3, 'warning'], [5, 'warning'], [7, 'warning'], [9, 'warning'], [11, 'warning'], [15, 'warning'], [19, 'warning'],
  ]);
  assert.match(diagnostics[0].message, /MARA isn't on stage, so the shot frames the whole stage/);
  assert.match(diagnostics[5].message, /TOMAS isn't on stage, so there's no one to leave/);
});

test('the staging demo uses every kind of direction in the table, and stages without a diagnostic', async () => {
  const { SOURCE } = await import('../demo/staging/scene.js');
  const { scenes, diagnostics } = parseFountainScript(SOURCE);
  assert.deepEqual(diagnostics, []);
  const kind = e => [e.type, e.shot ?? e.move ?? e.kind ?? e.length ?? (e.away ? 'away' : e.area ? 'area' : e.toward ? 'toward' : '')].join(' ');
  const used = new Set(scenes.flatMap(s => s.events).filter(e => e.text).map(kind));
  const blocking = { move: ['move area', 'move toward'], turn: ['turn toward', 'turn away'] };
  for (const { event } of DIRECTIONS) {
    const wanted = blocking[event.type] ?? [kind(event)];
    assert.ok(wanted.some(w => used.has(w)), `${kind(event)} not used`);
  }
});
