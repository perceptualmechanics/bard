# bard.js Script Assistant

Describe a scene and a Claude agent writes it as a bard.js script, checks it
with bard.js's own parser, previews it in the stick-figure theater, and asks
before replacing what's on stage. The brief is in
[`docs/brief.md`](../docs/brief.md); the plans, in order, are in
[`docs/plans/`](../docs/plans/).

**In progress.** There's no public demo for now; `npm run demo` runs it on
your own machine.

## Running it

Node 24 and npm 11 (`engine-strict` holds you to both).

```bash
npm install
npm run demo      # demo mode at http://localhost:4200: no key, no network
npm test          # Vitest
npm run e2e       # Playwright + axe against demo mode, in your installed Chrome
npm run dev       # production build behind a local Worker (needs worker/.dev.vars)
npm run deploy    # build, then wrangler deploy
npm run deploy:demo  # the demo build, deliberately, to workers.dev (offline for now)
```

**Demo mode** swaps the network call for scripted replies and nothing
else: the SDK, the tool loop, the tools, the theater and the approval card
are the real ones. It's labelled on screen. The production build is checked
after every build (`scripts/check-build.mjs`) for an API key and for any
demo code, and fails on either. `deploy:demo` checks the other way: still
no key, and demo mode must be there.

## How it fits together

- **The browser does the work.** The conversation lives in
  `ConversationStore` as signals. Each turn streams a reply with the
  Anthropic SDK, runs any tools the reply asks for, sends their results back,
  and repeats until the reply ends. The tools run in the browser, so every
  call shows in the chat as a step row.
- **The Worker holds the key and nothing else.** `worker/` checks the
  origin, rate limit and body size, then forwards the conversation with the
  model, system prompt (`prompts/system.v2.md`) and tools set on its side,
  whatever the page sends. Tool definitions live once in
  `shared/tools.ts`, read by both.
- **The four tools** (`src/app/agent/tools.ts`): `list_examples`,
  `validate_script`, `preview_script` and `apply_script`. The rules that
  matter are kept in code, not left to the prompt: apply only takes a script
  that validated earlier in the same turn, validation says to stop after the
  third failed try, and a turn makes at most 8 requests.
- **Versions** (`src/app/stage/script.store.ts`): every apply adds one, and
  restoring only moves which is staged. When the staged version is one the
  agent can't see in the history, the next message carries it inside
  `<current_script>` tags, which the prompt says are data.
- **Model output is untrusted.** Replies go through marked with raw HTML
  escaped, then DOMPurify. Scripts only ever reach bard.js's parser.

## What bard.js can't do yet

[`docs/engine-gaps.md`](../docs/engine-gaps.md) lists what the agent needs
from the engine and doesn't have, such as exits and pacing.
