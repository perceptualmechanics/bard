import { Player, compileFountainScript } from 'bardjs';
import { DomRenderer } from 'bardjs/renderers/dom';
import { SOURCE, CAST } from './scene.js';

const stageEl = document.getElementById('stage');
const progressEl = document.getElementById('progress');
const noteEl = document.getElementById('note');
const playBtn = document.querySelector('[data-act="play"]');
const script = compileFountainScript(SOURCE, { intermissions: false });
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let player = null;

function updateControls() {
  progressEl.textContent = player.index < 0 ? 'start' : `${player.index + 1} / ${player.length}`;
  playBtn.textContent = player.playing ? '❙❙ pause' : '▷ play';
}

async function makeRenderer(kind) {
  if (kind === 'three') {
    try {
      const { ThreeRenderer } = await import('bardjs/renderers/three');
      return { renderer: new ThreeRenderer({ cast: CAST }), kind };
    } catch (err) {
      noteEl.textContent = `The 3D stage couldn't start here (${err.message}), so this is the text stage.`;
    }
  }
  return { renderer: new DomRenderer({ cast: CAST }), kind: 'dom' };
}

/** Swap renderers, keeping the place in the scene and whether it was playing. */
async function use(kind) {
  const at = player?.index ?? -1;
  const playing = player ? player.playing : !reducedMotion.matches;
  player?.dispose();
  stageEl.replaceChildren();
  const made = await makeRenderer(kind);
  stageEl.className = made.kind;
  // A fresh renderer needs the mount in place; the 3D one sizes itself to it.
  player = new Player(script, made.renderer, { onAdvance: updateControls, onEnd: updateControls });
  player.mount(stageEl);
  player.goTo(Math.max(0, at));
  if (playing) player.play(); else player.pause();
  updateControls();
  // A handle for tests and for anyone curious in the console.
  window.bardDemo = { player, renderer: made.renderer, script, kind: made.kind };
}

document.querySelector('footer').addEventListener('click', e => {
  const act = e.target.closest('button')?.dataset.act;
  if (!act) return;
  if (act === 'prev') player.prev();
  else if (act === 'next') player.next();
  else if (act === 'play') player.toggle();
  else if (act === 'restart') player.restart(undefined, { autoplay: !reducedMotion.matches });
  updateControls();
});

document.querySelectorAll('input[name="renderer"]').forEach(input =>
  input.addEventListener('change', () => use(input.value)));

use(document.querySelector('input[name="renderer"]:checked').value);
