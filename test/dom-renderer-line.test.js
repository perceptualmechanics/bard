import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeElement, installFakeDom, teardownFakeDom } from './fake-dom.js';

async function renderer(cast) {
  const { DomRenderer } = await import('../src/renderers/DomRenderer.js?t=' + Date.now());
  const r = new DomRenderer({ cast });
  r.mount(new FakeElement('div'));
  return r;
}

test('a line is text, never markup: what a script says reaches the bubble escaped', async () => {
  installFakeDom();
  try {
    const r = await renderer({ ann: { name: 'Ann <b>' } });
    r.onEnter(['ann']);
    r.onLine('ann', '<img src=x onerror=alert(1)> & more', {});
    const bubble = r.actorEls.ann.querySelector('div.bard-bubble');
    assert.ok(!/<img|<b>/.test(bubble.innerHTML), bubble.innerHTML);
    assert.match(bubble.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt; &amp; more/);
    assert.match(bubble.innerHTML, /Ann &lt;b&gt;/);
  } finally {
    teardownFakeDom();
  }
});

test('every line is announced to a screen reader, a voice marked as one, a figure or not', async () => {
  installFakeDom();
  try {
    const r = await renderer({ ann: { name: 'Ann' } });
    r.onEnter(['ann']);
    r.onLine('ann', 'Hello.', {});
    assert.equal(r.srLive.textContent, 'Ann: Hello.');
    r.onLine('ghost', 'Boo.', { voice: true });
    assert.equal(r.srLive.textContent, 'ghost (voice): Boo.');
  } finally {
    teardownFakeDom();
  }
});
