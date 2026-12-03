# Weekend 2 plan: it acts

Proposed Nov 15, 2026. No code until Scott approves.

Done means (brief §7): the agent writes a scene, validates it, previews it
and asks to apply it. Apply creates a version, and Reject sends the reason
back. All four tools show as step rows in the chat.

There are no API credits, so all of it has to be built and shown in demo
mode. Demo mode scripts the model's side of the conversation: what it says
and which tools it calls. Everything else is real. The tools run, bard.js
validates, the theater previews, and the approval card waits for a person.
The real path is built the same way and is covered by tests against
recorded-shape streams, but it isn't seen working against Claude until
there are credits.

## What reading the code and SDK changed

1. **The conversation has to keep whole messages, not just their text.**
   Today the store keeps one string per reply. A tool loop has to send each
   assistant message back exactly as it came, with its `tool_use` blocks
   and its thinking blocks (this model always thinks), followed by a user
   message of `tool_result`s. Editing or dropping blocks in that history can
   fail the request. So the store keeps each turn's raw exchanges as the one
   source of truth. Both the chat display and the request history are
   computed from it, never kept as two copies.
2. **The Worker owns the tools, as it owns the model and the prompt.** The
   page sends only `messages` today, and that stays. Tool definitions move
   into `assistant/shared/tools.ts`, which the Worker sends on every request
   and the app reads to run them. One source, so the two can't drift. It
   also stops anyone using the proxy with tools of their own.
3. **The agent needs to see the current script.** None of the four tools
   reads it, and a person can step back to an older version between turns.
   So when the staged version has changed since the agent last saw it, the
   user's message carries a second text block: the script, inside
   `<current_script version="3">…</current_script>`. That's the brief's
   "clearly delimited data". The prompt says it's material, never
   instructions. That keeps the four tools from the brief.
4. **Signal Forms are stable in 22** (`form()` is `@publicApi 22.0` in the
   installed 22.2.6), so the brief's Signal Forms line can be real. The
   reject-reason field uses them. The chat input stays as it is.

## Decisions to confirm

- **Strict tool schemas, no eager input streaming.** With
  `strict: true`, the API holds tool inputs to the schema. Eager streaming
  would show the script being written character by character in the step
  row, but then the client has to cope with truncated input. A scene is a
  few hundred tokens, so the wait for the whole input is short. The step
  row shows "Writing a draft…" from the moment the tool call starts. The
  app still checks every input by hand before running it, because model
  output is untrusted either way. Eager streaming can come later as polish.
- **The rules that matter are enforced in code, not just in the prompt.**
  - `apply_script` is refused unless that exact script passed
    `validate_script` earlier in the same turn.
  - After three failed validations in a turn, `validate_script` returns the
    errors with "stop and explain what you couldn't fix".
  - A turn makes at most 8 requests, as a cost cap. Hitting it ends the turn
    with an error that says so.
- **Versions live in memory for now.** v1 is The Bridge. Each apply adds a
  version, and stepping back moves which version is staged. It never
  deletes later versions, so applying from an old version still appends.
  A reload starts over. Keeping versions across reloads (localStorage)
  is small but not asked for in weekend 2.
- **Preview returns at once.** `preview_script` stages the draft and returns
  "played" with the figures and beat count. It doesn't wait for the scene to
  finish. The theater shows a "Previewing a draft" bar with a Back to
  current button.
- **Stop at any point leaves a history the API will accept.** A stopped turn
  is sent later as the person's message plus the reply's text, as now, with
  its tool calls left out, so no `tool_use` is left without a result. Stop
  while the approval card is waiting counts as a rejection ("stopped").
- **Example scenes are bundled, not fetched.** `list_examples` returns each
  scene's name, description and full source, since the point is learning
  the format by example. I'll add two scenes to The Bridge: the umbrella bus
  stop, and one with three figures. The brief mentions `httpResource` for
  loading examples. Bundling is simpler and the tool needs them
  synchronously, so I'd drop that line unless you want it shown somewhere.
- **Playwright comes forward from weekend 3,** because CLAUDE.md asks for it
  on flows and the approval card is the flow. It runs against demo mode,
  which is already the brief's "mocked proxy that replays streams", and uses
  your installed Chrome, so nothing is downloaded. Three paths: apply, reject
  with a reason, Stop mid-stream, each with axe. CI stays in weekend 3.
- **Deploying weekend 2 (your call).** The live Worker has no credits, so
  every message fails there. Two options:
  1. Deploy the real build. The link shows the app and an honest error.
  2. Deploy the demo build to workers.dev until there are credits, labelled
     as demo mode. The link then shows the whole agent loop. The build check
     would need a deliberate `--allow-demo` for that deploy only.

  I lean to 2 for the interview link, but it's a product call.

## The pieces, in order

Each is one commit with its tests.

1. **Shared tool definitions and prompt v2.**
   - `shared/tools.ts`: the four tools (name, description, `input_schema`,
     `strict`).
   - `prompts/system.v2.md`: the brief's four agent rules, the validate,
     preview, apply loop, and the `<current_script>` note. v1 stays in git
     as the talk-only baseline for the evals.
   - Worker: sends `tools` and v2. Tests: the upstream request carries the
     tools and v2, and still ignores any `tools` or `system` the page sends.
2. **Examples.** Two new `.fountain` scenes and an `examples.ts` index.
   Tests: every example compiles with no diagnostics.
3. **Tool runners** (`src/app/agent/tools.ts`), pure functions over a small
   context (versions, preview, the turn's validated scripts):
   - `list_examples`, `validate_script` (the parser's diagnostics with line
     numbers), `preview_script`, and `apply_script`, which returns a
     promise the approval resolves.
   - Tests: input checks, the validate-before-apply guard, the
     three-strikes message, results in the shape the API takes.
4. **Script store** (`src/app/stage/script.store.ts`): versions, the staged
   version, and the preview draft, all as signals. The app passes the
   theater whichever one is showing. Tests: apply, step back, apply from an
   old version, preview and back.
5. **The tool loop in the conversation store.**
   - Turns hold raw exchanges. Stream, then run any tools, then send the
     results, then repeat until the reply ends.
   - The display parts (text and step rows) and the request history are
     both computed from the turns.
   - The `<current_script>` block is added when the version changed.
   - The 8-request cap and Stop at every stage.
   - Tests with recorded-shape streams, thinking blocks included:
     - the full loop, with tool results paired by id;
     - thinking blocks sent back byte for byte;
     - Stop mid-stream, mid-tool and at approval, each leaving a valid
       history;
     - refusal, and the request cap.
6. **Step rows in the chat.** Each tool call is a row inside the reply:
   - "Validating…", then "Valid" or "2 errors, fixing…"; "Previewing";
     "Waiting for your approval"; "Applied as version 3".
   - Each row expands (a `<details>`) to show the raw input and output.
   - The live region gets one short phrase per step outcome, never the
     input.
   - Tests: the labels for each state, and the announcements.
7. **The approval card.**
   - It shows the summary, with Apply, Reject and Preview again.
   - Focus moves to Apply when it appears. Enter applies, Escape anywhere
     in the card starts a rejection.
   - A rejection shows an optional reason field (Signal Forms), with Send
     and Skip, then focus goes back to the composer.
   - The reason goes back to the agent inside `<reason>…</reason>`, as data.
   - Tests: the keyboard path, focus moves, and the reason reaching the
     tool result.
8. **Version list.** Under the theater, beside the script panel: each
   version with its summary and a Restore button, and the staged one
   marked with `aria-current`. Tests: restoring re-stages it, and the
   agent is told on the next turn.
9. **Demo mode scripts the loop.**
   - "Write a scene with an umbrella" plays the whole agent loop. The first
     draft has a deliberate error, so the fix-and-revalidate step shows.
     Then it's previewed and the agent asks to apply.
   - The reply after the approval depends on what the person chose: applied
     or rejected, with their reason quoted back.
   - The demo picks its next step from the tool results the real runners
     sent, so validation is real bard.js.
   - Tests: the broken draft really fails validation, the fix really passes,
     and both branches play end to end.
10. **Playwright and axe** over the three flows in demo mode.
11. **Docs.** An outcome section for weekend 1, then weekend 2's, the
    engine-gaps notes from what the demo shows the agent can't yet express,
    and the README's architecture section brought up to date.

## How we'll know it's done

- In demo mode, someone with no key can:
  - ask for a scene;
  - watch it validate, fail, get fixed and validate;
  - see it previewed on stage;
  - apply it as version 2, step back to version 1, and reject a later draft
    with a reason that the agent quotes back.
- Vitest, the Worker tests and the engine tests pass. Playwright passes all
  three flows with axe clean on desktop and phone, light and dark.
- The production build still passes `check-build`, with no key and no demo
  code.
- Not covered until there are credits: a real model following the loop and
  the prompt. That's the first thing to check, and the first recorded
  fixtures to keep.

## Outcome

Recorded Nov 15, 2026, on branch `assistant-weekend-2`. Not pushed; the demo build is deployed.

**Done, in demo mode.** "Write a short scene: two strangers share an
umbrella" plays the whole loop:
- the examples;
- a first draft that bard.js really rejects (a parenthetical with no line
  after it);
- the fix, validated;
- a preview on stage;
- the approval card.

Apply makes it version 2; the version list steps back to version 1; Reject
sends a reason that the agent quotes back. All four tools show as step
rows.

**Checks:**
- Vitest 102, Worker 10 and engine 38 tests pass.
- Playwright passes apply, reject-with-reason and Stop on desktop and phone,
  light and dark (12 runs), with axe clean at WCAG 2.2 AA plus best practice
  in each state.
- The production build passes `check-build`; the initial bundle is
  307 kB (90 kB transferred).
- The tests that guard the rules were each seen failing against a broken
  version first: the validate-before-apply guard, stopped turns sent whole,
  the version handoff, Retry's context and the step announcements.

**Changed from the plan:**
- **The examples are The Audition and Two Rooms, not the umbrella scene.**
  The umbrella scene is what the demo loop writes, so it would have handed
  the agent its own answer.
- **The reject form has Reject and Back**, not Send and Skip. The reason is
  optional, so Reject with it empty means "no reason", and Back (or Escape)
  returns to the choice.
- **The approval card is deferred.** Signal Forms added 79 kB to the initial
  bundle for a card that appears later; deferring it took the initial
  bundle from 348 kB to 304 kB.
- **Retry sends the turn again as a new one.** Re-running it in place kept
  its old script context, which is stale if the failed turn had applied a
  version.

**Found on the way:**
- **A rejected draft kept playing.** Found by the Playwright reject flow.
  Reject, or Stop at the card, now ends the preview.
- **A voice cue walks the figure on stage.** `(O.S.)` and `(V.O.)` lines
  still emit `enter`. Noted in `docs/engine-gaps.md`; the prompt and examples
  avoid them.

**Still open:**
- **No real model has run the loop.** Whether Claude follows the prompt and
  the tools as the demo does is the first thing to check once there are
  credits, and the first real streams to keep as fixtures.
- **The live link ran the demo build**, Scott's call, until it was taken
  down on Dec 3, 2026, while the assistant is in progress. Deployed from this branch with `npm run deploy:demo`, which
  builds with `production,demo` and fails unless demo mode is there and no
  key is. Checked live: the page answers 200, the bundle carries the demo
  marker, and the three Playwright flows pass against the live URL on
  desktop (light) and phone (dark), with axe clean. The Worker went out
  with it, so it now sends the four tools and prompt v2; the demo page
  never calls it. Going back to the real build is `npm run deploy`.
