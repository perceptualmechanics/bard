# Weekend 1 plan: it talks

Proposed Nov 15, 2026. No code until Scott approves.

Done means (brief §7): a deployed page where a typed message streams a reply
from Claude through the proxy, Stop works, the key can't be found in the
bundle, and the theater plays one hard-coded example scene.

## Where it lives

In the bard repo itself, beside the engine:

```
src/ test/ demo/        the engine, unchanged
assistant/              the Angular app ("bardjs": "file:..")
assistant/worker/       the proxy Worker
docs/                   brief.md, plans/
```

- **`file:..`, not the npm registry.** The npm name `bardjs` belongs to an
  unrelated AngularJS test-helper package (v0.1.8), so a registry install
  would fetch the wrong thing. The app imports the engine straight from this
  repo, and its `exports` map (`bardjs`, `bardjs/renderers/dom`) resolves
  as-is.
- **The root `npm test` must name its folder.** It's a bare `node --test`
  today, and on Node 23.6 that also picks up `.test.ts` files (checked in a
  scratch folder: a `sub/index.test.ts` ran). It would try to run the
  Worker's tests outside the Workers runtime. Step 1 changes it to
  `node --test test/`.
- **The app's dependencies stay in `assistant/`.** The engine keeps zero
  dependencies. A root `.gitignore` is added for `node_modules/`, `dist/`,
  `.wrangler/` and `.dev.vars`.

## What reading bard.js changed

Checked at `dc2940f`, the current `origin/main`. The copy in
perceptualmechanics.com's `packages/bardjs` is older (September, no masks).
This repo is the source of truth.

1. **The renderer ships its own CSS** by injecting a `<style>` element at mount.
   It works in Angular unchanged. Two consequences come later: the CSP in
   weekend 3 needs a hash for that style block, and its `clamp(…vw)` sizes
   follow the window, not the pane, so figures scale to the viewport.
2. **The runtime isn't exposed.** Line duration is computed from private
   constants in `Player.js` (`MS_PER_CHAR`, `MIN_DUR`, …). The brief's
   "the scene runs 40 seconds" summary would mean copying them by hand into
   the app. The proper fix is a small engine change that `Player` and the
   app would both use, now in the same repo. Until you decide on it, weekend
   1 shows "3 figures, 12 beats".
3. **These matter for weekend 2, not this one.** `parseFountainScript` accepts
   any text and never reports an error, so there's nothing yet for
   `validate_script` to return "with line numbers". The Fountain subset also
   never emits `exit`, so "one walks away" and the eval "Ana exits" can't be
   expressed, and nothing in the format controls pacing ("slow the
   hesitation"). The brief's non-goals say to note engine gaps, not fix
   them, but the weekend-2 tools depend on them. With the engine in this
   repo, fixing them is a separate engine commit, not a cross-repo change.
   Whether that non-goal still holds is your call, and it needs making
   before weekend 2.

## Decisions to confirm

- **Model:** the brief calls for Sonnet-class, so that's `claude-sonnet-5-5`
  in one shared config module. It can't turn thinking off, so we keep it on
  at `effort: "low"` for chat-speed replies. The request also sets
  `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`), so a
  safety-classifier refusal is retried on a fallback model instead of just
  stopping. Drop that if you'd rather not.
- **Use the Anthropic SDK, not a hand-written SSE parser.** The brief says
  "fetch plus a ReadableStream reader". I recommend `@anthropic-ai/sdk` in the
  browser instead, pointed at the proxy (`baseURL`, a placeholder key). Its
  `messages.stream()` already parses SSE, accumulates partial tool-input JSON
  (which weekend 2 needs and is easy to get wrong), and gives `abort()` for
  Stop. The tests move from "our SSE parser" to "our store reducer over
  recorded SDK events". That's a better use of tests and still easy to talk
  through in an interview.
- **Weekend-1 hosting: one Worker serves both the app and the proxy** on a
  `workers.dev` URL. The brief puts the app at a perceptualmechanics.com path,
  but two things there block it today:
  - The site deploys with `rsync --delete` over the whole document root, so
    the next site deploy would delete a separately uploaded `/bard-assistant/`.
  - The site's CSP says `connect-src 'self'`, which blocks calls to a Worker
    on another origin.

  With app and proxy on one origin, CORS goes away, the origin check is
  trivial, and `connect-src 'self'` just works. Moving to a perceptualmechanics.com
  path, or to a subdomain pointed at Cloudflare, gets decided before weekend 3.

## Files and order

One commit per step. Steps 3 and 4 don't depend on each other.

### 1. Scaffold

`npx @angular/cli@22.2.7 new bard-assistant --directory assistant --zoneless --style css --ssr false --test-runner vitest --ai-config none --skip-git`

(`--ai-config none` so the CLI doesn't write its own rules file beside
CLAUDE.md. `--skip-git` because the repo already exists.)

- `assistant/angular.json`: schematics default `changeDetection: OnPush`
- `assistant/package.json`: adds `"bardjs": "file:.."`
- `assistant/src/app/app.config.ts`, `app.ts`, `main.ts`
- `assistant/src/styles.css`: design tokens as custom properties, light and dark
- root `.gitignore`, and root `package.json` test script changed to `node --test test/`

Test:
- `ng build` and `ng test` pass
- `zone.js` appears nowhere in `assistant/dist/` or `assistant/package.json`
- the root `npm test` still runs only the engine's tests, with the same
  count as before

### 2. Proxy Worker

- `assistant/worker/wrangler.jsonc`: static assets from the Angular build
  (`not_found_handling: "single-page-application"`), `run_worker_first` for
  `/api/*`, a Rate Limiting binding
- `assistant/worker/src/index.ts`: `POST /api/v1/messages` only (the SDK appends `/v1/messages` to its base URL). The proxy reads just
  `messages` from the body and sets everything else itself: model,
  `max_tokens` cap, system prompt, `stream: true`, fallbacks. A page can't
  turn the key into a general Claude endpoint by sending its own model or
  system. Calls the API with the SDK and pipes the raw event stream back
  (`.asResponse()`).
- `assistant/shared/model.ts`: model id and token cap, imported by the Worker (and by
  the evals later), so there's one source
- `assistant/prompts/system.v1.md`: a minimal weekend-1 prompt, imported as text
- `assistant/worker/.dev.vars.example`: documents `ANTHROPIC_API_KEY`; the real
  `.dev.vars` is gitignored

Tests (`assistant/worker/src/index.test.ts`, Vitest in the Workers runtime, upstream
mocked):
- the key is added
- client-sent `model`, `system` and `max_tokens` are ignored
- GET returns 405, a foreign `Origin` returns 403, an oversized body returns 413
- an upstream 429 passes through with its `retry-after`
- the event stream arrives unbuffered

Then one live smoke test with `wrangler dev` and a real key (about a cent).
That run also records the fixture for step 3.

### 3. Conversation store and chat panel

- `assistant/src/app/conversation/conversation.store.ts`: signals for `messages`,
  `draft`, `status` (`idle | streaming | stopped | error`) and `error`; a pure
  reducer over SDK stream events
- `assistant/src/app/chat/chat-panel.ts`: an `<ol>` of messages; a textarea where Enter
  sends and Shift+Enter adds a new line; Send/Stop; focused on load
- `assistant/src/app/chat/markdown.ts`: `marked` then `DOMPurify`. Raw HTML from the
  model is dropped and links are limited to `http(s)` with `rel="noopener"`
- live region: announces "Claude is replying" and then the finished reply,
  never token by token

Tests:
- the reducer over the recorded fixture produces the right final text
- Stop mid-stream keeps the partial reply, marked stopped
- 429 and a dropped network each map to their message, and retry keeps the
  draft
- the markdown sanitizer is fed hostile input (`<script>`, `javascript:`
  links, `<img onerror>`) and each attempt is shown to fail

### 4. Theater

- `assistant/src/app/theater/theater.ts`: signal input `script` (Fountain source). An
  effect compiles with `compileFountainScript`, builds the cast from
  `castNames` with colors from the tokens, then creates a `DomRenderer` and a
  `Player`, mounted on a `viewChild` element. The previous player is
  disposed on every change and on destroy.
- Play/Pause (`aria-pressed`), Restart, Previous/Next step. With
  `prefers-reduced-motion`, it uses `restart(script, { autoplay: false })`,
  which bard.js already supports.
- a text summary beside the stage, "3 figures, 12 beats", plus "beat 4 of
  12" from `onAdvance`
- `assistant/src/app/theater/examples/bridge.fountain`: one short scene inside the
  subset (two figures meet on a bridge). Swap in one of yours if you prefer.

Tests (fake timers):
- changing the script re-stages it and leaves no timer from the old player
- the controls drive the player
- reduced motion doesn't autoplay

### 5. Layout

- `assistant/src/app/app.ts`: two panes on desktop (chat about 40%), stacked on phones
  with the theater on top; landmarks and visible focus styles

Check: axe run by hand in headless Chrome against both layouts. axe in CI
comes in weekend 3.

### 6. Deploy

- `npm run deploy`: `ng build`, then `wrangler deploy`
- Key check: a script fails the build if the key pattern appears anywhere in
  `assistant/dist/`. We see it fail against a planted fake key before trusting it.
- Live check: a message streams, Stop cuts it off, and the network tab shows
  only same-origin calls

## What I need from you

- A Cloudflare account and `wrangler login`
- The API key, entered by you with `wrangler secret put ANTHROPIC_API_KEY`
  (I never see it), and a monthly spend limit set in the Anthropic console
- Whether the engine non-goal still holds, given the gaps above

## Outcome

Recorded Nov 15, 2026.

- **Deployed** on the account's workers.dev subdomain (taken down on
  Dec 3, 2026, while the assistant is in progress): one
  Worker serving the app and the proxy. Checked live: the page answers 200,
  a foreign origin gets 403, and GET gets 405.
- **Not seen working against Claude.** A real message reaches Anthropic and
  comes back 400, "credit balance is too low"; nothing was billed. Scott
  chose not to buy credits yet, so the live streaming check is still open.
- **The key can't be found in the bundle.** `check-build` scans every built
  file after each build; it was seen failing on a planted key and on an
  empty folder before it was trusted.
- **Demo mode** (`docs/plans/demo-mode.md`) was added so the app works
  locally with no key: streaming, Stop and the error path, through the real
  SDK and store. The script panel and suggested prompts came with it.
- **Checked:** axe clean at WCAG 2.2 AA plus best practice on desktop and
  phone, light and dark; reduced motion holds the first beat.
