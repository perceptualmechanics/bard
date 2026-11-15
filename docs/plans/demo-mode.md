# Plan: demo mode, then the next chat and theater pieces

Proposed Nov 15, 2026. No code until Scott approves.

Scott isn't paying for API usage yet, so the app has to work locally with no
key. The deployed Worker stays as it is: it has a key and no credits, so it
answers every message with an error and costs nothing.

## Demo mode

- **How it runs.** `npm run demo` serves the app with `ng serve
  --configuration demo`. It needs no Worker, no key and no network.
- **Where it plugs in.** At the `CLAUDE_FETCH` seam that the tests already
  use. The real SDK, store, chat panel and theater all run unchanged; only
  the network is replaced. So demo mode exercises the code that ships, not a
  copy of it.
- **The replies are scripted, not recorded.** There's no real Claude output
  to record without credits. The replies are written by hand as readable
  Markdown and streamed in the Messages API's documented event format,
  a word or two at a time with a short delay, so the stream looks and
  behaves like a real one. The fake fetch honours abort, so Stop works.
  When there are credits, real recordings can replace the scripts.
- **Choosing a reply.** By keyword: what happens in the scene, adding a
  figure (with a Fountain code block, to show Markdown), and a greeting. A
  fallback reply explains demo mode. One phrase ("simulate an error")
  returns a rate-limit error, so the error and Retry path can be seen.
- **Labelled on screen.** A line under the header: "Demo mode: replies are
  scripted, not from Claude."
- **Kept out of the real build.** The demo transport and replies are swapped
  in by `fileReplacements` in a `demo` build configuration, so the
  production bundle never contains them. A postbuild check fails if a
  marker string from the demo files shows up in `dist/`, and we see it fail
  first.
- **One event builder.** The store tests currently build SSE events inline.
  Both the demo transport and the tests will use one builder.

Tests: the demo transport streams a whole reply, honours abort mid-stream,
and returns the error on cue; the production build has no demo code.

## Chat panel, next

- **Suggested prompts.** The brief (§5) says the first screen is never
  empty: three suggested prompts as buttons that send. In demo mode each one
  has a scripted reply.
- **Fix a false promise.** The empty state says "ask about the one on
  stage", but Claude never sees the scene in weekend 1. The copy changes
  now. Giving Claude the scene properly is weekend 2's job, through tool
  results passed as delimited data (brief §6).

## Theater, next

- **Script panel** (brief MVP): a disclosure under the theater, using
  `<details>`, that shows the current Fountain read-only, with Copy and
  Download (`.fountain`).
- **Diagnostics beside it.** Any parser errors or warnings, each with its
  line number, listed above the script. This puts the new engine feature on
  screen, and weekend 2's validate step will show the same list.
- **One deviation.** The brief says the drawer opens as a full-height sheet
  on phones. `<details>` expands in place instead, which is simpler and
  accessible by default. The sheet can come later if it's missed.

## Order

Demo mode first, because the chat pieces are tested through it. Then
suggested prompts and the copy fix, then the script panel. One commit each.
