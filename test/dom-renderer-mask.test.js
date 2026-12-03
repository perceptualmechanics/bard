import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeElement, installFakeDom, teardownFakeDom } from './fake-dom.js';

test('DomRenderer.onMask sets the archetype overlay text and color, adds the .masked class, and leaves the face untouched', async () => {
  installFakeDom();
  try {
    const { DomRenderer } = await import('../src/renderers/DomRenderer.js?t=' + Date.now());
    const renderer = new DomRenderer({
      cast: {
        brian: {
          name: 'Brian',
          color: '#1d4e89',
          masks: { idle: ['(o)', '/|\\', '/ \\'] },
          archetypeMasks: { trickster: { color: '#c0392b', lines: ['*  *', ' ** '] } },
        },
      },
    });
    const container = new FakeElement('div');
    renderer.mount(container);
    renderer.onEnter(['brian']);

    const actorEl = renderer.actorEls.brian;
    const facePre = actorEl.querySelector('pre.bard-mask');
    const archetypePre = actorEl.querySelector('pre.bard-archetype');

    assert.equal(archetypePre.textContent, '');
    assert.equal(facePre.textContent, '(o)\n/|\\\n/ \\');
    assert.equal(facePre.style.color, '#1d4e89');
    assert.equal(actorEl.classList.contains('masked'), false);

    renderer.onMask('brian', 'trickster');

    assert.equal(archetypePre.textContent, '*  *\n ** ');
    assert.equal(archetypePre.style.color, '#c0392b');
    assert.notEqual(archetypePre.style.color, facePre.style.color);
    assert.equal(actorEl.classList.contains('masked'), true);
    assert.equal(facePre.textContent, '(o)\n/|\\\n/ \\');
    assert.equal(facePre.style.color, '#1d4e89');

    renderer.onUnmask('brian');
    assert.equal(actorEl.classList.contains('masked'), false);
    assert.equal(facePre.textContent, '(o)\n/|\\\n/ \\');
  } finally {
    teardownFakeDom();
  }
});

test('DomRenderer.onMask with an unknown archetype key is a no-op (no matching fallback, unlike masks.idle)', async () => {
  installFakeDom();
  try {
    const { DomRenderer } = await import('../src/renderers/DomRenderer.js?t=' + Date.now());
    const renderer = new DomRenderer({
      cast: { brian: { name: 'Brian', archetypeMasks: { trickster: { color: '#c0392b', lines: ['*'] } } } },
    });
    const container = new FakeElement('div');
    renderer.mount(container);
    renderer.onEnter(['brian']);

    renderer.onMask('brian', 'nonexistent');

    const actorEl = renderer.actorEls.brian;
    assert.equal(actorEl.classList.contains('masked'), false);
    assert.equal(actorEl.querySelector('pre.bard-archetype').textContent, '');
  } finally {
    teardownFakeDom();
  }
});

test('DomRenderer.onLine during a mask does not disturb the archetype overlay (two independent layers)', async () => {
  installFakeDom();
  try {
    const { DomRenderer } = await import('../src/renderers/DomRenderer.js?t=' + Date.now());
    const renderer = new DomRenderer({
      cast: {
        brian: {
          name: 'Brian',
          masks: { idle: ['(o)'] },
          archetypeMasks: { trickster: { color: '#c0392b', lines: ['*  *'] } },
        },
      },
    });
    const container = new FakeElement('div');
    renderer.mount(container);
    renderer.onEnter(['brian']);
    renderer.onMask('brian', 'trickster');
    renderer.onLine('brian', 'Still speaking, still masked.', {});

    const actorEl = renderer.actorEls.brian;
    assert.equal(actorEl.classList.contains('masked'), true);
    assert.equal(actorEl.querySelector('pre.bard-archetype').textContent, '*  *');
    assert.equal(actorEl.querySelector('pre.bard-archetype').style.color, '#c0392b');
  } finally {
    teardownFakeDom();
  }
});

test('two actors masked with different archetypes get visually distinct colors from each other and from their own faces', async () => {
  installFakeDom();
  try {
    const { DomRenderer } = await import('../src/renderers/DomRenderer.js?t=' + Date.now());
    const renderer = new DomRenderer({
      cast: {
        clytemnestra: { name: 'Clytemnestra', color: '#b83b5e',
          archetypeMasks: { avenger: { color: '#c0392b', lines: ['X'] } } },
        agamemnon: { name: 'Agamemnon', color: '#c9a227',
          archetypeMasks: { king: { color: '#8e5fc9', lines: ['K'] } } },
      },
    });
    const container = new FakeElement('div');
    renderer.mount(container);
    renderer.onEnter(['clytemnestra', 'agamemnon']);
    renderer.onMask('clytemnestra', 'avenger');
    renderer.onMask('agamemnon', 'king');

    const colors = new Set([
      renderer.actorEls.clytemnestra.querySelector('pre.bard-mask').style.color,
      renderer.actorEls.clytemnestra.querySelector('pre.bard-archetype').style.color,
      renderer.actorEls.agamemnon.querySelector('pre.bard-mask').style.color,
      renderer.actorEls.agamemnon.querySelector('pre.bard-archetype').style.color,
    ]);
    assert.equal(colors.size, 4);
  } finally {
    teardownFakeDom();
  }
});
