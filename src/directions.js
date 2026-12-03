/**
 * The stage and camera directions bard.js stages, in one table: the real
 * terms of the two traditions, nothing invented. The README prints this same
 * table. Spotting them inside Fountain action is bard.js's own addition;
 * Fountain itself parses only transitions.
 *
 * A row's `say` is the pattern as a writer writes it:
 *   {who}     a character in the script's cast (any cue name, any case)
 *   {target}  the same, for the one acted towards
 *   {area}    one of the nine stage areas below (any case)
 *   {subject} a character, an area, or anything else (a thing the stage
 *             doesn't model, framed as the whole stage)
 *   {mask}    one word: the archetype a renderer's cast config names
 *   [ … ]     optional words; (a|b) either word
 * Everything else is literal. A row matches from the start of a line to the
 * end of its first sentence; whatever follows stays action.
 *
 * `example` is a line that stages as the row (the tests hold every row to its
 * own, with MARA and TOMAS as the cast).
 * `caps` rows are screenplay grammar, written in capitals: they match only
 * as written so ("Close on midnight, the bar empties." stays action).
 * `warn` rows give a diagnostic when the line reads like the direction but
 * names someone or somewhere the stage doesn't have.
 */
export const DIRECTIONS = [
  // Camera: shots
  { say: 'CLOSE ON {subject}', example: 'CLOSE ON MARA.', caps: true, event: { type: 'camera', shot: 'close' } },
  { say: 'ANGLE ON {subject}', example: 'ANGLE ON THE DOOR.', caps: true, event: { type: 'camera', shot: 'angle' } },
  { say: 'WIDE ON {subject}', example: 'WIDE ON THE STAGE.', caps: true, event: { type: 'camera', shot: 'wide' } },
  { say: 'INSERT[:] {subject}', example: 'INSERT: THE LETTER.', caps: true, event: { type: 'camera', shot: 'insert' } },
  { say: 'POV {who}', example: 'POV TOMAS.', caps: true, warn: true, event: { type: 'camera', shot: 'pov' } },
  { say: "{who}'S POV", example: "MARA'S POV.", caps: true, event: { type: 'camera', shot: 'pov' } },
  // Camera: moves
  { say: 'PUSH IN[ ON {subject}]', example: 'PUSH IN ON MARA.', caps: true, event: { type: 'camera', move: 'push' } },
  { say: 'PULL BACK', example: 'PULL BACK.', caps: true, event: { type: 'camera', move: 'pull' } },
  { say: 'PAN TO {subject}', example: 'PAN TO TOMAS.', caps: true, event: { type: 'camera', move: 'pan' } },
  // Transitions (Fountain's own; also staged when forced with >)
  { say: 'CUT TO:', example: 'CUT TO:', caps: true, event: { type: 'transition', kind: 'cut' } },
  { say: 'SMASH CUT TO:', example: 'SMASH CUT TO:', caps: true, event: { type: 'transition', kind: 'smash' } },
  { say: 'MATCH CUT TO:', example: 'MATCH CUT TO:', caps: true, event: { type: 'transition', kind: 'match' } },
  { say: 'DISSOLVE TO:', example: 'DISSOLVE TO:', caps: true, event: { type: 'transition', kind: 'dissolve' } },
  { say: 'FADE IN:', example: 'FADE IN:', caps: true, event: { type: 'transition', kind: 'fade-in' } },
  { say: 'FADE OUT.', example: 'FADE OUT.', caps: true, event: { type: 'transition', kind: 'fade-out' } },
  { say: 'FADE TO BLACK.', example: 'FADE TO BLACK.', caps: true, event: { type: 'transition', kind: 'fade-out' } },
  // Blocking
  { say: '{who} enters', example: 'Tomas enters.', event: { type: 'enter' } },
  { say: '{who} (exits|leaves)[ {area}]', example: 'MARA exits stage left.', event: { type: 'exit' } },
  { say: '{who} crosses [to ]{area}', example: 'MARA crosses downstage left.', event: { type: 'move' } },
  { say: '{who} crosses to {target}', example: 'TOMAS crosses to MARA.', warn: true, event: { type: 'move' } },
  { say: '{who} turns (to|toward|towards) {target}', example: 'MARA turns to TOMAS.', warn: true, event: { type: 'turn' } },
  { say: '{who} turns away', example: 'Tomas turns away.', event: { type: 'turn', away: true } },
  // Masks: bard.js's own events, so these two are bard.js's own words for
  // them, plain English rather than either tradition's grammar.
  { say: '{who} puts on the {mask} mask', example: 'MARA puts on the queen mask.', event: { type: 'mask' } },
  { say: '{who} (removes|takes off) the mask', example: 'MARA takes off the mask.', event: { type: 'unmask' } },
  // Lights
  { say: 'LIGHTS UP', example: 'LIGHTS UP.', caps: true, event: { type: 'light', kind: 'up' } },
  { say: 'LIGHTS DOWN', example: 'LIGHTS DOWN.', caps: true, event: { type: 'light', kind: 'down' } },
  { say: 'BLACKOUT', example: 'BLACKOUT.', caps: true, event: { type: 'light', kind: 'blackout' } },
  { say: 'SPOT ON {subject}', example: 'SPOT ON MARA.', caps: true, warn: true, event: { type: 'light', kind: 'spot' } },
  // Beats
  { say: '(beat)', example: '(beat)', event: { type: 'beat', length: 'beat' } },
  { say: '(pause)', example: '(pause)', event: { type: 'beat', length: 'pause' } },
  { say: 'Beat', example: 'Beat.', event: { type: 'beat', length: 'beat' } },
  { say: 'Pause', example: 'Pause.', event: { type: 'beat', length: 'pause' } },
];

/**
 * The nine stage areas, from the actor's view facing the audience: upstage
 * is away from the audience, stage left is the actor's left. Each is a row
 * (up/center/down) and a column (left/center/right), so a renderer places it
 * from those two words rather than a table of coordinates.
 */
export const STAGE_AREAS = {
  USL: { row: 'up', col: 'left', say: ['upstage left', 'USL'] },
  USC: { row: 'up', col: 'center', say: ['upstage center', 'upstage centre', 'upstage', 'USC'] },
  USR: { row: 'up', col: 'right', say: ['upstage right', 'USR'] },
  SL: { row: 'center', col: 'left', say: ['center stage left', 'stage left', 'SL'] },
  C: { row: 'center', col: 'center', say: ['center stage', 'centre stage', 'center', 'centre', 'CS'] },
  SR: { row: 'center', col: 'right', say: ['center stage right', 'stage right', 'SR'] },
  DSL: { row: 'down', col: 'left', say: ['downstage left', 'DSL'] },
  DSC: { row: 'down', col: 'center', say: ['downstage center', 'downstage centre', 'downstage', 'DSC'] },
  DSR: { row: 'down', col: 'right', say: ['downstage right', 'DSR'] },
};
