// The DOM renderer's output for every demo scene, step by step and by jump,
// against a record taken from main before the staging work: what an existing
// scene looks like must not move. BARD_GOLDEN=write re-records it, as was done
// when the live region alone changed, to say entrances and keep the heading.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { FakeElement, installFakeDom, teardownFakeDom } from './fake-dom.js';
import { compileScript } from '../src/compile.js';
import { Player } from '../src/Player.js';
import { CAST, SCENES } from '../demo/scenes.js';

const FIXTURE = new URL('./fixtures/dom-renderer-golden.json', import.meta.url);
// Longer than any timer the renderer sets (an exit's fade-out is the longest).
const SETTLE_MS = 1000;

function serialize(el) {
  return {
    tag: el.tagName,
    className: el.className,
    text: el.textContent,
    html: el.innerHTML ?? null,
    style: { ...el.style },
    attrs: { ...el._attrs },
    data: { ...el.dataset },
    children: el.children.map(serialize),
  };
}

async function record() {
  installFakeDom();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { DomRenderer } = await import('../src/renderers/DomRenderer.js?golden=' + Date.now());
    const script = compileScript(SCENES);
    const run = () => {
      const container = new FakeElement('div');
      const player = new Player(script, new DomRenderer({ cast: CAST }));
      player.mount(container);
      return { container, player };
    };
    const snap = (container) => { mock.timers.tick(SETTLE_MS); return serialize(container); };

    const { container, player } = run();
    const stepped = [];
    for (let i = 0; i < player.length; i++) { player.goTo(i); stepped.push(snap(container)); }

    const jumped = [];
    for (let i = 0; i < script.timeline.length; i++) {
      const fresh = run();
      fresh.player.goTo(i);
      jumped.push(snap(fresh.container));
    }
    return { stepped, jumped };
  } finally {
    mock.timers.reset();
    teardownFakeDom();
  }
}

test('every demo scene renders in the DOM exactly as it did before staging, stepped and jumped', async () => {
  const now = await record();
  if (process.env.BARD_GOLDEN === 'write') writeFileSync(FIXTURE, JSON.stringify(now, null, 1) + '\n');
  const before = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  assert.equal(now.stepped.length, before.stepped.length);
  now.stepped.forEach((s, i) => assert.deepEqual(s, before.stepped[i], `step ${i}`));
  now.jumped.forEach((s, i) => assert.deepEqual(s, before.jumped[i], `jump to ${i}`));
});
