# Engine gaps

What the Script Assistant needs from bard.js and doesn't have yet. The rule
(brief, §2 non-goals): fix a gap when it blocks one of the agent's tools,
and note everything else here.

## Fixed

- **Parser error reporting.** `parseFountainScript` accepted any text and
  never said what it couldn't stage, which left `validate_script` nothing to
  return and broke the validate-and-retry loop. It now returns
  `diagnostics`, each with a severity, a line number in the source and a
  message.

## Fix if it blocks a weekend goal

- **No exits in Fountain.** The subset only ever produces `enter`, the first
  time a character speaks. Nothing in it produces `exit`, so "one walks away"
  can't be staged, and the eval case "the figure named Ana exits" can't pass.
  Fountain has no structured exit, so this needs a convention, such as an
  action line like `ANA exits.` read as a stage direction. That's a design
  call for the format, not a parser fix.
- **A voice still walks on stage.** A cue marked `(V.O.)` or `(O.S.)` sets
  `voice` on its line, but `parseFountainScript` emits `enter` for it like
  any other line, so a phone voice from another room appears in this one.
  The renderer already handles a voice with no figure on stage ("an offstage
  voice with no figure to bubble from"); the parser never produces one.
  Found writing the examples. Prompt v2 tells the agent not to use them for
  someone who isn't there, and no example uses them.

## Later: bard.js v0.2, with the staging notes

- **Timing is private.** Each beat's duration comes from constants inside
  `Player.js` (`MS_PER_CHAR`, `MIN_DUR`, `MAX_DUR`, `INTERMISSION_DUR`). The
  app can't say "the scene runs 40 seconds" without copying them, and
  nothing in a script can slow a beat ("slow the hesitation"). Both belong
  with the staging-notes work: pacing is a staging note, and the duration
  rule should be exported once for the player and the app.
- **The renderer ignores reduced motion.** `DomRenderer` injects
  transitions and a talking pulse with no `prefers-reduced-motion` rule. The
  app turns them off from its own stylesheet, matching the renderer's
  selectors, so it breaks if those selectors change. One media query in the
  renderer would replace it.
- **The renderer dims text with opacity.** Names under the figures are
  `opacity: .6`, which fails WCAG contrast on a light stage (axe,
  2026-11-15). The app sets a measured muted colour instead. The renderer
  should take a colour, not fade whatever it inherits.
- **Speech bubbles are out of flow.** `DomRenderer` positions each bubble
  absolutely above its figure, so the stage can't grow to fit it. The app
  gives the stage a measured 22rem floor, which fits one-line speeches at
  the largest sizes. A long speech wraps and clips at the top.
- **The renderer sizes to the window.** `DomRenderer`'s `clamp(…vw)` sizes
  follow the viewport, not the element it's mounted in, so figures in a pane
  scale with the whole window. Container query units (`cqi`) would fix it.
