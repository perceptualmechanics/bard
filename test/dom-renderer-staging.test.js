import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeElement, installFakeDom, teardownFakeDom } from './fake-dom.js';
import { compileFountainScript } from '../src/fountain.js';
import { Player } from '../src/Player.js';

async function staged(source) {
  installFakeDom();
  const { DomRenderer } = await import('../src/renderers/DomRenderer.js?staging=' + Math.random());
  const renderer = new DomRenderer({ cast: {} });
  const player = new Player(compileFountainScript(source, { intermissions: false }), renderer);
  player.mount(new FakeElement('div'));
  const at = text => player.script.timeline.findIndex(({ event }) => event.text === text);
  return { renderer, player, at };
}

test('areas become left, center and right in the row, as the house sees them', async t => {
  t.after(teardownFakeDom);
  const { renderer, player, at } = await staged(
    'INT. STAGE\n\nMARA enters.\n\nTOMAS enters.\n\nIDA enters.\n\nMARA crosses downstage left.\n\nTOMAS crosses upstage right.\n\nIDA crosses to TOMAS.\n\nMARA\nHi.\n\nTOMAS\nHi.\n\nIDA\nHi.');
  const order = () => Object.fromEntries(Object.entries(renderer.actorEls).map(([k, el]) => [k, el.style.order]));
  player.goTo(at('MARA crosses downstage left'));
  // Only Mara has a place: the others stand center.
  assert.deepEqual(order(), { mara: '3', tomas: '2', ida: '2' });
  player.goTo(at('IDA crosses to TOMAS'));
  assert.deepEqual(order(), { mara: '3', tomas: '1', ida: '1' });
});

test('a scene with no blocking leaves the row exactly as it was', async t => {
  t.after(teardownFakeDom);
  const { renderer, player } = await staged('INT. STAGE\n\nMARA\nHi.\n\nTOMAS\nHi.');
  player.goTo(player.length - 1);
  for (const el of Object.values(renderer.actorEls)) assert.equal(el.style.order, undefined);
  assert.equal(renderer.stage.getAttribute('data-lights'), undefined);
});

test('lights dim the stage, a spot keeps its figure lit, and a scene that opens on LIGHTS UP opens dark', async t => {
  t.after(teardownFakeDom);
  const { renderer, player, at } = await staged(
    'INT. STAGE\n\nThe house settles.\n\nLIGHTS UP.\n\nMARA\nHi.\n\nTOMAS\nHi.\n\nLIGHTS DOWN.\n\nSPOT ON TOMAS.\n\nBLACKOUT.');
  player.goTo(0);
  assert.equal(renderer.stage.getAttribute('data-lights'), 'black');
  player.goTo(at('LIGHTS UP'));
  assert.equal(renderer.stage.getAttribute('data-lights'), 'up');
  player.goTo(at('SPOT ON TOMAS'));
  assert.equal(renderer.stage.getAttribute('data-lights'), 'down');
  assert.equal(renderer.actorEls.tomas.classList.contains('bard-spotlit'), true);
  assert.equal(renderer.actorEls.mara.classList.contains('bard-spotlit'), false);
  player.goTo(at('BLACKOUT'));
  assert.equal(renderer.stage.getAttribute('data-lights'), 'black');
  assert.equal(renderer.actorEls.tomas.classList.contains('bard-spotlit'), false);
});

test('fades and dissolves fade the stage over their dwell; the next scene comes back up; cuts do nothing', async t => {
  t.after(teardownFakeDom);
  const { renderer, player, at } = await staged(
    'INT. A\n\nOne.\n\nDISSOLVE TO:\n\nINT. B\n\nTwo.\n\nCUT TO:\n\nINT. C\n\nThree.\n\nFADE OUT.');
  const faded = () => [renderer.stage, renderer.caption].map(el => el.classList.contains('bard-faded'));
  player.goTo(at('DISSOLVE TO:'));
  assert.deepEqual(faded(), [true, true]);
  assert.equal(renderer.stage.style.transitionDuration, '1900ms');
  player.next();
  assert.deepEqual(faded(), [false, false]);
  player.goTo(at('CUT TO:'));
  assert.deepEqual(faded(), [false, false]);
  player.goTo(at('Three.'));
  player.next();
  assert.deepEqual(faded(), [true, true]);
  // The words are still there for anyone reading them.
  assert.equal(renderer.srLive.textContent, 'Scene: INT. C. Three.');
});

test('a step back from a fade out or a dissolve brings the stage back, and a jump past one lands in the dark', async t => {
  t.after(teardownFakeDom);
  const { renderer, player, at } = await staged('INT. A\n\nOne.\n\nDISSOLVE TO:\n\nINT. B\n\nTwo.\n\nFADE OUT.\n\nThree.\n\nFADE IN:\n\nFour.');
  const faded = () => renderer.stage.classList.contains('bard-faded');
  for (const fade of ['DISSOLVE TO:', 'FADE OUT.']) {
    player.goTo(at(fade));
    assert.equal(faded(), true, fade);
    player.prev();
    assert.equal(faded(), false, `back from ${fade}`);
  }
  player.goTo(at('Three.'));
  assert.equal(faded(), true);
  assert.equal(renderer.stage.style.transitionDuration, '0ms', 'at once');
  player.goTo(at('Four.'));
  assert.equal(faded(), false);
});

test('dispose() takes everything the renderer mounted out of its container', async t => {
  t.after(teardownFakeDom);
  const { renderer, player } = await staged('INT. A\n\nMARA\nHi.');
  player.goTo(1);
  assert.ok(renderer.container.children.length > 0);
  player.dispose();
  assert.equal(renderer.container.children.length, 0);
});

test('the live region keeps a scene\'s heading with its first event, and says what is only seen; a replay says nothing', async t => {
  t.after(teardownFakeDom);
  const { renderer, player, at } = await staged(
    'INT. A\n\nMARA\nHi.\n\nMARA crosses downstage left.\n\nLIGHTS DOWN.\n\nCLOSE ON MARA.\n\nMARA exits.\n\nINT. B\n\nCUT TO:\n\nLater.');
  const said = [];
  for (let i = 0; i < player.length; i++) { player.goTo(i); said.push(renderer.srLive.textContent); }
  assert.deepEqual(said, ['Scene: INT. A. mara enters.', 'mara: Hi.', 'MARA crosses downstage left', 'LIGHTS DOWN',
    'LIGHTS DOWN', 'MARA exits', 'Scene: INT. B.', 'Later.']);
  player.goTo(at('CLOSE ON MARA'));
  assert.equal(renderer.srLive.textContent, 'Scene: INT. A.');
  player.goTo(at('Hi.'));
  assert.equal(renderer.srLive.textContent, 'mara: Hi.', 'still in the same scene');
});
