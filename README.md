# bard.js

A script-to-performance engine. Write what happens; bard.js performs it.

## Quick start: a scene with directions

Write the scene as you would on the page, stage and camera directions included:

```
INT. A BARE STAGE - NIGHT

LIGHTS UP.

MARA crosses downstage left.

MARA
Is anyone there?

TOMAS enters.

CLOSE ON MARA.

TOMAS
Only me.

BLACKOUT.
```

Then perform it as type, with the motion renderer (nothing to install):

```js
import { compileFountainScript, Player } from 'bardjs';
import { MotionRenderer } from 'bardjs/renderers/motion';

const script = compileFountainScript(source);
const renderer = new MotionRenderer({
  cast: { mara: { name: 'Mara', face: 'serif' }, tomas: { name: 'Tomas', face: 'mono' } },
});
const player = new Player(script, renderer);
player.mount(document.querySelector('#stage')); // a box with a size: the type fills it
player.play();
```

The frame opens black, because its first light cue brings the lights up.
Mara's name arrives from deep in the frame and settles to a label; she crosses,
her line lands whole and holds, and when the camera closes on her, Tomas has
flown past it. Then everything goes black, and her last word lingers before it
falls. Nothing is generated: bard.js stages what is written, and only that.

The faces are named, not bundled: load Instrument Serif, IBM Plex Mono, Inter
Tight and Archivo on the page (`demo/staging/index.html` does, from Google
Fonts), or the type falls back to system faces. Swap in `DomRenderer` from
`bardjs/renderers/dom` and the same scene plays with stick figures.
`demo/staging/` plays "The Understudy" and a longer scene that uses every
direction below, on either renderer.

## The amphitheater, not the studio

The root of this framework is deliberately the oldest form of staged drama
there is: an amphitheater. Four things happen on its stage, and nothing
else does, on purpose:

- **chorus** — narration or stage direction, spoken by no one in particular
- **enter** — one or more actors step onto the orchestra
- **exit** — one or more actors leave it
- **line** — an actor present on stage speaks

That's the whole vocabulary of v0.1. There is no camera in it (there is no
camera in an amphitheater — the audience has one fixed seat), no blocking
coordinates, no lighting design, no sets beyond "which scene this is."
Those are real, worthwhile things, so they're a layer on top of this one,
not part of the root: see "Staging" below.

A fifth event, **intermission**, marks the gap between one performed piece
and the next in a single sitting — a day of back-to-back plays is itself
an old idea, so it stays part of the root rather than getting filed under
"modern amenity." It carries no payload; what an intermission looks like
is entirely up to the renderer.

A sixth and seventh, **mask** and **unmask** (proof of concept — see
"Masks" below), let a scene script an actor putting on and taking off an
archetypal mask, worn visibly alongside their own identity rather than
swapped in over it. Masked state persists across every subsequent `line`
for that character until a matching `unmask` or an `exit`.

## Why this exists

Traditional screenwriting has a production problem: the script stops being
the finished work the moment it's done, and becomes raw material for a
director, a cinematographer, a cast, an editor to reinterpret. bard.js is
for the opposite premise — the script *is* the performance, immediately,
with nothing standing between writing it and seeing it happen.

## Staging: the writer's directions

Screenplays have a camera grammar (shots, moves, transitions) and plays have
a stage grammar (entrances, exits, crosses to the nine stage areas, lights,
beats). bard.js stages both, using the real terms and inventing none. Every
direction it knows is in one table, `DIRECTIONS` in `src/directions.js`,
and this is that table:

| Write | For example | Stages as |
| --- | --- | --- |
| `CLOSE ON {subject}` | `CLOSE ON MARA.` | a close shot: head and shoulders |
| `ANGLE ON {subject}` | `ANGLE ON THE DOOR.` | a medium shot from off to one side |
| `WIDE ON {subject}` | `WIDE ON THE STAGE.` | a wide shot |
| `INSERT[:] {subject}` | `INSERT: THE LETTER.` | a close look down at a spot |
| `POV {who}` | `POV TOMAS.` | from their eyes, looking where they face |
| `{who}'S POV` | `MARA'S POV.` | the same |
| `PUSH IN[ ON {subject}]` | `PUSH IN ON MARA.` | the camera moves in, one shot size tighter |
| `PULL BACK` | `PULL BACK.` | the camera moves back to the wide shot |
| `PAN TO {subject}` | `PAN TO TOMAS.` | the camera turns, where it stands, to the subject |
| `CUT TO:` | | a hard cut to the next scene |
| `SMASH CUT TO:` | | a hard cut with no hold before it |
| `MATCH CUT TO:` | | the next scene opens in the same framing |
| `DISSOLVE TO:` | | the last frame fades off the next scene |
| `FADE IN:` | | up out of black |
| `FADE OUT.` | | down to black |
| `FADE TO BLACK.` | | the same |
| `{who} enters` | `Tomas enters.` | an entrance (Fountain otherwise enters people only when they speak) |
| `{who} (exits\|leaves)[ {area}]` | `MARA exits stage left.` | an exit, towards that side if named |
| `{who} crosses [to ]{area}` | `MARA crosses downstage left.` | a cross to one of the nine areas |
| `{who} crosses to {target}` | `TOMAS crosses to MARA.` | a cross to stand beside someone |
| `{who} turns (to\|toward\|towards) {target}` | `MARA turns to TOMAS.` | a turn to face someone |
| `{who} turns away` | `Tomas turns away.` | a turn upstage, away from the house |
| `{who} puts on the {mask} mask` | `MARA puts on the queen mask.` | a worn mask (see "Masks"): bard.js's own words |
| `{who} (removes\|takes off) the mask` | `MARA takes off the mask.` | the mask comes off: bard.js's own words |
| `LIGHTS UP` | `LIGHTS UP.` | the stage lights come up (and any spot goes out) |
| `LIGHTS DOWN` | `LIGHTS DOWN.` | the stage lights go down, not out |
| `BLACKOUT` | `BLACKOUT.` | every light out, at once |
| `SPOT ON {subject}` | `SPOT ON MARA.` | a spot on someone, or on an area, that follows them |
| `(beat)` | | a beat: the Player's shortest hold |
| `(pause)` | | a pause: two beats |
| `Beat` | `Beat.` | a beat |
| `Pause` | `Pause.` | a pause |

`{who}` and `{target}` are characters in the script's cast (anyone with a
cue anywhere in it, in any case). `{area}` is one of the nine stage areas,
from the actor's view facing the house: `upstage left`, `upstage center` (or
`upstage`), `upstage right`, `stage left`, `center stage` (or `center`),
`stage right`, `downstage left`, `downstage center` (or `downstage`),
`downstage right`, or the usual abbreviations (`USL` … `DSR`). `{subject}` is
a character, an area, or anything else. `{mask}` is one word, the archetype
a renderer's `archetypeMasks` names. `[ … ]` is optional and `(a|b)` is
either word.

How lines are read:

- **A direction opens a line and ends with its sentence.** Whatever follows
  stays action, so `CLOSE ON MARA. She does not look up.` is a shot and then
  the action. Directions can follow one another (`Beat. LIGHTS DOWN.`). One
  on a line of its own is never a character cue, whatever is under it; a
  character whose name is a direction needs the `@` (`@BLACKOUT`).
- **Camera, transition and light cues are written in capitals**, as
  screenplays write them, and only match that way: `Close on midnight, the
  bar empties.` stays action.
- **Anything not recognised stays action, exactly as before.** `Mara crosses
  her arms.` is action. To keep a line that looks like a direction as action,
  force it with `!`.
- **A line that tries a direction and misses gets a warning** in
  `script.diagnostics`, and stays action. Examples: `LIGHTS FLICKER.`, `CLOSE
  ON` with no subject, `Mara crosses to TOMMAS.` with a name not in the cast.
- **Someone who isn't on stage:**
  - a shot or spot on them frames, or lights, the whole stage
  - a cross by them brings them on first
  - a turn involving them stays action
  - an exit by someone already gone stages nothing

  Each of these says so with a warning.
- **A thing the stage doesn't model** (`ANGLE ON THE DOOR`, `INSERT: THE
  LETTER`) frames the area it names, or the whole stage. No props are
  invented.
- **A jump lands with everything set.** `prev` and `goTo` land with the
  camera, the blocking, the lights and any fade as playing to that point
  would have left them, set at once, as entrances and masks already are.

### What is bard.js's own

The terms are the traditions'. These parts are ours, and are starting rules,
not film or stage grammar:

- **Spotting directions inside action text.** Fountain itself parses only
  transitions. The patterns above, and where a line is allowed to match, are
  bard.js's.
- **The mask lines.** Masks are bard.js's own events, so neither tradition
  has a grammar for them: `puts on the … mask` and `takes off the mask` are
  plain English, ours.
- **Dark openings.** A scene whose first light cue is `LIGHTS UP` opens
  dark, since the writer said the lights come up. Any other scene opens lit.
- **Our readings of a few terms:**
  - `PUSH IN` goes one shot size tighter (wide, medium, close, extreme close).
  - A match cut holds the outgoing framing until the new scene asks for
    another.
  - `FADE IN:` and `FADE OUT.` are read even though Fountain leaves them to
    action.

## Architecture

- **`Player`** walks a compiled `{ scenes, timeline }` script one event at
  a time — play, pause, next, prev, goTo, restart. A jump (prev, goTo)
  lands with the stage as playing up to it would have left it: the scene's
  entrances, exits, masks, staging and fades are replayed, its lines are not.
  It knows nothing about how anything is drawn.
- **A renderer** is any object with (some subset of) `mount`,
  `onSceneChange`, `onChorus`, `onEnter`, `onExit`, `onLine`, `onMask`,
  `onUnmask`, `onIntermission`, `onEnd`, `dispose`, and for staging,
  `onStage`, `onTransition`, `onBeat`, `onPause` and `onResume`. `Player`
  calls whichever methods exist and skips the rest, so a renderer that knows
  nothing of staging plays a directed scene as before, less the directions.
  - `onStage(stage, { event, instant, duration })` comes after every event,
    with the whole stage as it now stands: cast, masks, places, facing,
    lights, camera, the last speaker and any fade it is under (the shape is
    in `src/stage.js`).
    `instant` is true while a jump replays the scene. `duration` is how long
    the Player holds this beat, so a move can take exactly that long.
  - `onSceneChange` also gets `{ stage }`, the stage the scene opens on.
  - `dwell(event)`, if a renderer has it, says how long the Player holds that
    event, in ms, for a renderer whose pace is part of its look. Returning
    `undefined` leaves the Player's own pace for that event.
- **`src/stage.js`** is that stage model, folded event by event. `Player`
  uses it to land a jump; renderers can draw from it.
- **`renderers/dom`** ships the reference renderer: ASCII masks, cowsay-
  style speech bubbles, a caption line for the chorus. It's the "bare
  stage" version on purpose, and takes only the cheap part of staging:
  - fades and dissolves fade the stage
  - the areas order the row left, center and right, as the house sees it
  - the lights dim the figures, and a spot keeps one lit
  - a live region carries the lines, the narration, the scene heading, and
    what entrances, exits, masks, crosses, turns and lights do
  - with `prefers-reduced-motion`, only its fades remain
- **`renderers/motion`** is the second renderer: the script as kinetic
  type. See below. It has no dependencies, and loads only when imported.
- **`compile.js`** turns scenes into the flat timeline `Player` walks.
  `compileLegacyScene`/`compileLegacyScript` exist purely to migrate
  perceptualmechanics' own pre-bard.js theater.js scenes (already-written
  plays, in their original `{ slug, order, beats }` shape) onto this engine
  without hand-transcribing a single line of dialogue.
- **`fountain.js`** turns a Fountain-subset text document into the same
  scene shape `compile.js` expects — see "Authoring a scene (Fountain)"
  below. It spots directions with `spotting.js`, from the table in
  `directions.js`.

## The motion renderer

```js
import { MotionRenderer } from 'bardjs/renderers/motion';
const renderer = new MotionRenderer({
  cast: {
    ida: { name: 'Ida', face: 'serif', archetypeMasks: { queen: { name: 'The Queen' } } },
    tomas: { name: 'Tomas', face: 'mono' },
  },
});
```

No stage and no figures: each character is a typeface, and each direction a
typographic shot in a space the words move through. Plain DOM, CSS 3D and the
Web Animations API. It mounts into a box with a size and fills it, and a frame
taller than it is wide turns its columns into rows.

- **The cast.** `face` is one of `serif` (Instrument Serif italic), `mono`
  (IBM Plex Mono), `sans` (Inter Tight) or `expanded` (Archivo Expanded,
  which masks wear). `ink` overrides the colour. Leads in serif are
  near-white, the rest steel grey, and a worn mask pure white. A mask's
  `name` is what the type shows while it is worn.
- **The look.** True black; lights up is a cool grey wash.
- **The pace.** Lines arrive whole in one move and then hold still, long
  enough to read. The renderer sets the Player's pace through `dwell`, so
  playing, stepping and jumping all keep it.
- **Text.** Every word on screen is real text. A polite live region carries
  each line once ("Ida, as The Queen: MY LORDS!"), the narration, the scene
  heading, and what entrances, exits, masks, crosses, turns and lights do.
  Camera directions are not announced: they change the picture, not the play.
- **Reduced motion.** With `prefers-reduced-motion` (or `reducedMotion: true`),
  only fades and cuts remain: nothing moves, blurs or grows.
- **Sound.** Off until the viewer presses the sound button: room tone while
  the lights are up, a hit for a slab or a smash cut, a thud for a blackout,
  all synthesised with Web Audio.
- **Jumps.** Every step sets where everything rests first and then animates
  there, so stepping mid-move lands exactly where a jump lands, and pause
  holds every move still.
- **Inspection.** `renderer.snapshot()` returns what is on screen (blocks,
  camera, wash, spot, slug), which is what the tests check.

### Each direction, as type

| Event or direction | In type |
| --- | --- |
| scene heading | a slug, top left |
| `FADE IN:` / `LIGHTS UP` | up from black, then a cool grey wash |
| enter | the name arrives large from depth, then settles to a label |
| line | lands whole and holds; emphasis (`*ghost light*`) is underlined |
| a line ending `?` | the last word lifts slightly |
| a line ending `...` | the last word's letters recede |
| a line cut off with `--`, and the next speaker | their line slides across on a slab |
| a line in capitals | punches in from in front of the camera, with a soft flash |
| narration | set small, low in the frame |
| cross | the name glides on an arc in depth; the others recede |
| `CLOSE ON {who}` | the others fly past the camera; the subject is set large |
| `WIDE ON` / `PULL BACK` | the whole stage, tilted slightly back |
| `PUSH IN` | the camera moves through the text |
| mask / unmask | a depth dissolve: one name sinks back as the other comes forward |
| `LIGHTS DOWN` | the wash and the type dim |
| `SPOT ON {who}` | a hard-edged white circle; outside it, black |
| `BLACKOUT` | hard to black; the last word lingers, then falls |
| `CUT TO:` | a hard swap |
| `DISSOLVE TO:` | a crossfade with depth |
| `SMASH CUT TO:` | instant and loud |
| `MATCH CUT TO:` | carries a word the two scenes share |
| anything else | a clean cut |

### What is the motion renderer's own

The mapping comes from the motion brief. These parts are ours, starting rules
rather than grammar, and all the numbers are in one place, `PACE` in
`src/renderers/motion/shots.js`:

- **The pace.** A line lands in 0.5 s, then holds 0.5 s plus 0.25 s a word,
  never under 1.2 s. A trailing line adds 1.8 s for its letters to go.
- **A word to a shot.** After a `PUSH IN`, the first plain line of four words
  or fewer plays a word at a time ("The queen is dead."), once. Every other
  line arrives whole.
- **Off camera.** In a close shot, a line from anyone but the subject is set
  small at the edge of the frame instead of pulling the camera off them.
- **The slug after a blackout.** It stays dark until a light cue brings it
  back.
- **The face cycle.** A cast member with no `face` takes serif, mono or sans
  by a stable hash of their key, so a jump and a play cast them alike.
- **The motion.** Easings, depths and sizes are tuned by eye, to the brief's
  black-box look.
- **The sample.** "The Understudy" (`demo/staging/sketch.js`) is the sketch's
  script with one line rewritten as bard.js reads a mask: "IDA puts on the
  queen mask." instead of "IDA puts on the mask of THE QUEEN.". The cast's
  `archetypeMasks` names it The Queen.

## Authoring a scene (native format)

```js
import { compileScript, Player } from 'bardjs';
import { DomRenderer } from 'bardjs/renderers/dom';

const scene = {
  slug: 'INT. MERCURY BAR. NIGHT.',
  cast: ['brian', 'paul'],
  events: [
    { type: 'chorus', text: 'Brian and Paul nurse pints of beer at the bar.' },
    { type: 'line', key: 'brian', text: 'Ingrid Bergman.' },
    { type: 'line', key: 'paul',  text: 'Rita Hayworth.' },
  ],
};

const script = compileScript([scene]);
const renderer = new DomRenderer({
  cast: {
    brian: { name: 'Brian', color: '#1d4e89' },
    paul:  { name: 'Paul',  color: '#1f7a4d' },
  },
});
const player = new Player(script, renderer);
player.mount(document.querySelector('#stage'));
player.play();
```

## Masks (proof of concept)

A mask is worn, not substituted: the character underneath stays themselves,
and the mask sits on top of them, the way Julie Taymor's *Lion King* masks
sit above an actor's own face. Script it like `enter`/`exit`/`line`:

```js
{ type: 'enter', keys: ['brian'] },
{ type: 'line', key: 'brian', text: 'Just myself, for now.' },
{ type: 'mask', key: 'brian', mask: 'trickster' },
{ type: 'line', key: 'brian', text: 'Still myself — just wearing something else too.' },
{ type: 'unmask', key: 'brian' },
```

`mask` should name an archetype the play's own text supports, not one
invented for the occasion. A renderer draws it through the optional
`onMask(key, mask)` / `onUnmask(key)`; `DomRenderer` takes each cast
member's archetypes as
`archetypeMasks: { [name]: { lines: string[], color?: string } }`.

An ASCII grid has no depth: every cell holds one glyph, so a mask drawn
into the face's cells replaces the face instead of sitting in front of
it. `DomRenderer` draws the archetype as its own glyph above the head, in
its own colour, distinct from the wearer's: two legible objects instead
of one edited one.

This is not `line`'s `mask` field, despite the word. That one picks a
per-line pose from a cast member's `masks` (`.bard-mask` in the markup)
and reverts after the line; worn masks are standing state, configured as
`archetypeMasks` and drawn as `.bard-archetype`.

It stays a proof of concept: it lives in this package's demo and tests,
and a mask never carries across scenes.

## Authoring a scene (Fountain)

`src/fountain.js` compiles a *subset* of [Fountain](https://fountain.io) —
scene headings, action (forced with `!`), character cues and dialogue,
parentheticals, lyrics (`~`), transitions, notes, sections and synopses
(never staged: they're the writer's outline), a title page (any keys, values
running on to indented lines) — down to the same events a scene in the
native format is written in, staging included. Nothing in `Player` or the renderer
contract changes; this is a second way to arrive at a `{ scenes, timeline }`
script, not a new engine.

```js
import { compileFountainScript, Player } from 'bardjs';
import { DomRenderer } from 'bardjs/renderers/dom';

const source = `
Title: A Quiet Night

INT. MERCURY BAR - NIGHT

Brian and Paul nurse pints of beer.

BRIAN
Ingrid Bergman.

PAUL
Rita Hayworth.
`;

const script = compileFountainScript(source);
const renderer = new DomRenderer({
  cast: {
    brian: { name: 'Brian', color: '#1d4e89' },
    paul:  { name: 'Paul',  color: '#1f7a4d' },
  },
});
const player = new Player(script, renderer);
player.mount(document.querySelector('#stage'));
player.play();
```

A character's key is their cue text lowercased and slugified (`BRIAN` ->
`brian`, `MRS. BENNET` -> `mrs_bennet`), in the letters it was written in
(`ZOË` -> `zoë`); `script.castNames` maps every key back to the name as it was
actually written, so a cast config can be built without reverse-engineering
that. `script.meta` carries any parsed title-page fields (`title`,
`author`, etc.).

Parsing never throws: anything it doesn't recognize is staged as action.
`script.diagnostics` says what it couldn't stage as written, each as
`{ severity, line, message }`, where `line` is 1-based in the source you
passed (title page and comments included), or `null` for the script as a
whole. An **error** means part of the script won't stage as written: a
parenthetical with no dialogue after it, an unclosed `/*` or `[[`, a bare
`@` cue, or a script with nothing to stage. A **warning** means it stages
but something was dropped or reread: a transition bard.js doesn't know
(played as a cut), text with no blank line between it and the scene heading
above it, dual dialogue played in turn, a lone uppercase line that reads like
a cue with no dialogue, or a direction that couldn't stage as written (see
"Staging" above).

Transitions, and the stage and camera directions in the table above, are
staged; `MARA exits.` closes Fountain's gap of having no exit. Deliberately
out of scope: dual dialogue (bard.js's timeline has no "at the same time").
Emphasis (`*`, `**`, `***`, `_`) is stripped from the text, and a line or
narration that had any carries it as `emphasis: [start, end][]`, ranges in
the plain text, which a renderer may draw (the motion renderer underlines
it).

## Running the demos and tests

```sh
npm test                 # the engine, both renderers headless (node --test)
npm ci && npx playwright install chromium
npm run test:e2e         # the demos in a real browser: screenshots, axe, reduced motion
npm run record           # "The Understudy" in the motion renderer, as video (test-results/record)
node e2e/serve.js        # then open http://127.0.0.1:4173/demo/
```

## Roadmap past v0.1 (in rough order)

1. ~~Richer event types once there's a renderer that can use them: real
   blocking positions, camera cuts/moves~~ — landed: see "Staging" above.
   Sound cues are still to come.
2. ~~A text-based authoring layer on top of the same event model~~ — landed:
   see "Authoring a scene (Fountain)" above. The subset covers everything
   a bard.js scene can represent, stage and camera directions included; dual
   dialogue would need a timeline with an "at the same time" first, not a
   bigger parser.
3. ~~A second renderer as the actual proof that "renderer-agnostic" is
   real~~ — landed: `renderers/motion`, the script as kinetic type.
