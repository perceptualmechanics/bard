import { Player, compileFountainScript } from 'bardjs';
import { DomRenderer } from 'bardjs/renderers/dom';
import { SOURCE, CAST } from './scene.js';
import { SKETCH, SKETCH_CAST } from './sketch.js';

const stageEl = document.getElementById('stage');
const progressEl = document.getElementById('progress');
const noteEl = document.getElementById('note');
const playBtn = document.querySelector('[data-act="play"]');
const SCRIPTS = {
  sketch: { title: 'The Understudy, in type', source: SKETCH, cast: SKETCH_CAST },
  staged: { title: 'The Understudy, staged', source: SOURCE, cast: CAST },
};
const titleEl = document.getElementById('title');
// The line under the title is sized to fit one line on a phone from its
// length (index.html's phone rule).
const subEl = document.querySelector('h1 .sub');
subEl.style.setProperty('--chars', subEl.textContent.length);
let script = null;
let cast = null;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let player = null;
let latest = 0; // the newest swap asked for

function updateControls() {
  progressEl.textContent = player.index < 0 ? 'start' : `${player.index + 1} / ${player.length}`;
  playBtn.textContent = player.playing ? '❙❙ pause' : '▷ play';
}

async function makeRenderer(kind) {
  if (kind === 'motion') {
    try {
      // Loaded only when chosen.
      const { MotionRenderer } = await import('bardjs/renderers/motion');
      return { renderer: new MotionRenderer({ cast }), kind };
    } catch (err) {
      noteEl.textContent = `The motion renderer couldn't start here (${err.message}), so these are the stick figures.`;
    }
  }
  return { renderer: new DomRenderer({ cast }), kind: 'dom' };
}

/**
 * Swap renderers, keeping whether it was playing and, in the same script, the
 * place. The old one plays on until the new one has loaded; if another was
 * chosen meanwhile, that one takes over instead.
 */
async function use(kind) {
  const swap = ++latest;
  const made = await makeRenderer(kind);
  if (swap !== latest) return;
  const at = player?.script === script ? player.index : 0;
  const playing = player ? player.playing : !reducedMotion.matches;
  player?.dispose();
  stageEl.replaceChildren();
  stageEl.className = made.kind;
  // A fresh renderer needs the mount in place; the motion one sizes itself to it.
  player = new Player(script, made.renderer, { onAdvance: updateControls, onEnd: updateControls });
  player.mount(stageEl);
  player.goTo(at);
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

const chosen = name => document.querySelector(`input[name="${name}"]:checked`).value;

/** Load a script and start it from the top on the chosen renderer. */
function load(name) {
  ({ cast } = SCRIPTS[name]);
  script = compileFountainScript(SCRIPTS[name].source, { intermissions: false });
  titleEl.textContent = SCRIPTS[name].title;
  return use(chosen('renderer'));
}

document.querySelectorAll('input[name="renderer"]').forEach(input =>
  input.addEventListener('change', () => use(input.value)));
document.querySelectorAll('input[name="script"]').forEach(input =>
  input.addEventListener('change', () => load(input.value)));

load(chosen('script'));
