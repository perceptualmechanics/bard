# bard.js Script Assistant

## What this is
This repo holds two things. The bard.js engine (`src/`, `test/`, `demo/`) is
plain ES modules with no build step, tested with `node --test`. The Script
Assistant (`assistant/`) is an Angular 22 app where a Claude agent writes
bard.js scripts that play live in a stick-figure theater, with its proxy in
`assistant/worker/`. The full brief is in docs/brief.md.

The stack and conventions below apply to `assistant/`. The engine keeps its
own idiom: read the surrounding code before changing it.

## Stack and conventions
- Angular 22: standalone components, zoneless, OnPush, signals for all state.
  No NgModules, no zone.js, no RxJS for state (RxJS only where a stream needs it).
- Built-in control flow (@if, @for with track, @defer). Signal inputs and outputs.
- Semantic HTML first: buttons are <button>, lists are lists. No div soup.
- CSS: modern layout (flexbox and grid), custom properties for tokens.
  Never position with left/top plus transforms to center things. Never !important.
- Accessibility is part of done: keyboard path, focus management, labels, WCAG 2.2 AA.

## How we work
- Plan first: propose a plan and wait for approval before writing code.
- Small diffs, one concern per commit, clear commit messages.
- Tests with every change (Vitest; Playwright for flows). Don't delete or skip tests.
- Never put the API key in client code. Model output is untrusted: sanitize it.
- When unsure, ask. Don't invent bard.js APIs; read the bard.js source or docs.
