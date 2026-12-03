// Performs a script as motion graphics made of type: no stage and no figures.
// Each character is a typeface, and each direction a typographic shot in a
// space the words move through. Plain DOM, CSS 3D and the Web Animations API.
//
// Every step sets where everything rests first, then animates there from
// where it was. So a step taken mid-move only has to finish the running
// animations to land exactly where a jump lands, and pause pauses them.
import { PACE, EASE, readLine, shotFor, dwellFor, holdFor, frameState } from './shots.js';
import { Sound } from './sound.js';

// The faces a cast can be set in. Several, but no heavy serifs: Instrument
// Serif is a light display italic. The renderer only names them, with
// fallbacks; the page loads the fonts it wants.
export const FACES = {
  serif: { fontFamily: "'Instrument Serif', 'Iowan Old Style', 'Palatino Linotype', serif", fontStyle: 'italic', fontWeight: '400', fontStretch: '100%', letterSpacing: '-0.01em' },
  mono: { fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, monospace", fontStyle: 'normal', fontWeight: '500', fontStretch: '100%', letterSpacing: '0' },
  sans: { fontFamily: "'Inter Tight', system-ui, sans-serif", fontStyle: 'normal', fontWeight: '400', fontStretch: '100%', letterSpacing: '-0.01em' },
  expanded: { fontFamily: "Archivo, 'Helvetica Neue', Arial, sans-serif", fontStyle: 'normal', fontWeight: '600', fontStretch: '125%', letterSpacing: '0.01em' },
};

// The black box's inks: leads near-white, the rest steel grey, masks pure white.
const INKS = { lead: '#f4f4f2', steel: '#8b959d', silver: '#b9c0c5', mask: '#ffffff' };
const FACE_INK = { serif: 'lead', mono: 'steel', sans: 'silver', expanded: 'mask' };
// A cast member the config doesn't set takes a face from this cycle, by a
// stable hash of their key, so a jump and a play cast them alike.
const CYCLE = ['serif', 'mono', 'sans'];

// Type sizes, in cqmin: the frame's shorter side, so a phone reads as well as a laptop.
const SIZE = { label: 2.6, block: 4.6, close: 9, extreme: 10.5, narration: 3.6, slab: 6.4, word: 11, name: 26, aside: 3.2 };
const FROM_DEEP = [
  { opacity: 0, transform: 'translateZ(-18cqmin)', filter: 'blur(4px)' },
  { opacity: 1, transform: 'translateZ(0)', filter: 'blur(0)' },
];
const PAST_OPACITY = 0.45; // a line already answered stays, dimmed
const REFLOW_MS = 600; // everyone making room when someone comes or goes
const TRAIL_STAGGER = 130; // between the letters of a trailing word
const SPOT_DIM = 0.55; // the wash, under a spot
// Directions whose effect is only seen: their words go to the live region.
const DESCRIBED = new Set(['enter', 'exit', 'mask', 'unmask', 'light']);
// Properties reduced motion keeps: fades, nothing that moves.
const STILL = new Set(['opacity', 'offset', 'easing', 'composite']);

const STYLES = `
  .bardm { position: relative; width: 100%; height: 100%; overflow: hidden; background: #000; container-type: size; }
  .bardm-field, .bardm-space, .bardm-camera, .bardm-iris, .bardm-flash, .bardm-veil { position: absolute; inset: 0; }
  .bardm-field { opacity: 0; background: radial-gradient(70% 90% at 50% 0%, #23272b 0, #0c0d0f 60%, #000 100%); }
  .bardm-space { perspective: 160cqmin; transform-style: preserve-3d; }
  .bardm-camera { transform-style: preserve-3d; transform-origin: 50% 60%; }
  .bardm-block { position: absolute; left: 0; top: 0; width: 34cqw; display: flex; flex-direction: column;
    align-items: center; text-align: center; transform-style: preserve-3d; }
  .bardm.is-portrait .bardm-block { width: 84cqw; }
  /* A close shot's words wrap within a spot's circle (radius 46cqmin): 40 across and some 18 down sits at about 44. */
  .bardm-block.is-close, .bardm-block.is-extreme { width: 80cqmin; }
  .bardm-name { white-space: nowrap; font-size: ${SIZE.label}cqmin; line-height: 1.1; opacity: .85;
    text-transform: uppercase; letter-spacing: .12em; margin-bottom: .7em; }
  .bardm-line { margin: 0; font-size: ${SIZE.block}cqmin; line-height: 1.15; }
  .bardm-block.is-close .bardm-line { font-size: ${SIZE.close}cqmin; }
  .bardm-block.is-extreme .bardm-line { font-size: ${SIZE.extreme}cqmin; }
  .bardm-line.is-past { opacity: ${PAST_OPACITY}; }
  .bardm-w, .bardm-l { display: inline-block; white-space: pre; }
  .bardm-em { text-decoration: underline; text-decoration-thickness: .06em; text-underline-offset: .18em; }
  .bardm-narration { position: absolute; left: 50%; top: 66%; width: 80cqw; transform: translate(-50%, -50%);
    text-align: center; font: 300 ${SIZE.narration}cqmin/1.3 'Inter Tight', system-ui, sans-serif; color: #ecedec; }
  .bardm-aside { position: absolute; right: 6cqw; bottom: 12cqh; max-width: 50cqw; text-align: right; font-size: ${SIZE.aside}cqmin; }
  .bardm-moment { position: absolute; left: 0; top: 0; white-space: nowrap; transform-style: preserve-3d; }
  .bardm-slab { position: absolute; left: 0; right: 0; top: 50%; margin-top: -1em; padding: 3cqmin 6cqw; background: #e9eaea;
    color: #0b0907; text-align: center; font-size: ${SIZE.slab}cqmin; line-height: 1.15; }
  .bardm-iris { opacity: 0; pointer-events: none; --x: 50%; --y: 50%; --r: 26cqmin;
    background: radial-gradient(circle var(--r) at var(--x) var(--y), rgba(255,255,255,.07) 0, rgba(255,255,255,.07) calc(var(--r) - 1px), #000 var(--r)); }
  .bardm-flash { background: #fff; opacity: 0; pointer-events: none; }
  .bardm-veil { background: #000; opacity: 0; pointer-events: none; }
  .bardm-slug { position: absolute; left: 2.4cqw; top: 3.4cqh; margin: 0; font: 500 1.8cqmin 'IBM Plex Mono', ui-monospace, monospace;
    letter-spacing: .08em; text-transform: uppercase; color: #80868b; }
  .bardm-sound { position: absolute; right: 1.6cqw; top: 2.4cqh; min-height: 40px; padding: 0 14px; cursor: pointer;
    font: 500 13px 'Inter Tight', system-ui, sans-serif; color: #ecedec; background: #111214; border: 1px solid #2c2f32; border-radius: 6px; }
  .bardm-sound[aria-pressed="true"] { border-color: #fff; color: #fff; }
  .bardm-sound:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  .bardm-live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`;

function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById?.('bardjs-motion-renderer-styles')) return;
  const style = document.createElement('style');
  style.id = 'bardjs-motion-renderer-styles';
  style.textContent = STYLES;
  document.head.appendChild(style);
}

const el = (tag, className, attrs = {}) => {
  const node = document.createElement(tag);
  node.className = className;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

const setVar = (node, name, value) => (node.style.setProperty ? node.style.setProperty(name, value) : (node.style[name] = value));
const place = ({ x, y, z }) => `translate(-50%, -50%) translate3d(${x}cqw, ${y}cqh, ${z}cqmin)`;
const hash = key => [...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
// The words as set: a trailing "..." as an ellipsis, a cut-off "--" as a dash.
const typeset = word => word.replace(/\.\.\.$/, '…').replace(/--$/, '—');

export class MotionRenderer {
  /**
   * @param {{ cast?: Record<string, { name?: string, face?: keyof FACES, ink?: keyof INKS | string,
   *            archetypeMasks?: Record<string, { name?: string }> }>, reducedMotion?: boolean }} [config]
   *   `face` casts a character in one of FACES, and `ink` sets its colour; a
   *   mask's `name` is what the type shows while it's worn. `reducedMotion`
   *   overrides the viewer's prefers-reduced-motion setting.
   */
  constructor(config = {}) {
    this.cast = config.cast || {};
    this.config = config;
    this.blocks = {};
    this.state = null;
    this.scene = null;
    this.pending = null;
    this.leaving = [];
    this.moments = [];
    this.lastLine = null;
    this.sound = new Sound();
  }

  mount(container) {
    injectStyles();
    this.container = container;
    this.root = el('div', 'bardm');
    this.field = el('div', 'bardm-field', { 'aria-hidden': 'true' });
    this.space = el('div', 'bardm-space', { 'aria-hidden': 'true' });
    this.camera = el('div', 'bardm-camera');
    this.narration = el('p', 'bardm-narration');
    this.aside = el('p', 'bardm-aside');
    this.slug = el('p', 'bardm-slug');
    this.iris = el('div', 'bardm-iris', { 'aria-hidden': 'true' });
    this.flash = el('div', 'bardm-flash', { 'aria-hidden': 'true' });
    this.veil = el('div', 'bardm-veil', { 'aria-hidden': 'true' });
    this.soundButton = el('button', 'bardm-sound', { type: 'button', 'aria-pressed': 'false' });
    this.soundButton.textContent = 'Sound off';
    this.soundButton.addEventListener('click', () => this.setSound(!this.sound.on));
    this.live = el('div', 'bardm-live', { 'aria-live': 'polite', 'aria-atomic': 'true' });
    this.camera.appendChild(this.narration);
    this.camera.appendChild(this.aside);
    this.space.appendChild(this.camera);
    this.space.appendChild(this.slug);
    for (const node of [this.field, this.space, this.iris, this.flash, this.veil, this.soundButton, this.live]) this.root.appendChild(node);
    container.appendChild(this.root);
    this.motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.portrait = this.isPortrait();
    if (typeof ResizeObserver === 'function') {
      this.resizer = new ResizeObserver(() => this.resize());
      this.resizer.observe(container);
    }
  }

  get reduced() {
    return this.config.reducedMotion ?? !!this.motion?.matches;
  }

  /** The motion renderer keeps its own pace: the Player asks it how long each event holds. */
  dwell(event) {
    return dwellFor(event, this.scene);
  }

  setSound(on) {
    this.sound.set(on);
    this.soundButton.setAttribute('aria-pressed', String(on));
    this.soundButton.textContent = on ? 'Sound on' : 'Sound off';
  }

  // Every running animation in the frame.
  animations() {
    return this.root?.getAnimations?.({ subtree: true }) ?? [];
  }

  /**
   * Animate `node` from `keyframes`; its own style is already where it rests.
   * Keyframes with offsets are a timed sequence, so the easing goes on each
   * segment and the whole runs linear: an eased whole would move the offsets.
   * Reduced motion keeps only the fades, and skips anything that only moved.
   */
  animate(node, keyframes, { duration, easing = EASE.arrive, delay = 0 }) {
    if (!node.animate || !(duration > 0)) return null;
    let frames = keyframes;
    if (frames.some(f => f.offset !== undefined)) {
      frames = frames.map(f => ({ easing, ...f }));
      easing = 'linear';
    }
    if (this.reduced) {
      frames = keyframes.map(f => Object.fromEntries(Object.entries(f).filter(([k]) => STILL.has(k))));
      if (!frames.some(f => 'opacity' in f)) return null;
    }
    return node.animate(frames, { duration, easing, delay, fill: 'backwards' });
  }

  /**
   * A new step lands whatever the last left moving, clears what was only of
   * its moment, and lets a paused reel play again.
   */
  begin() {
    for (const a of this.animations()) a.finish();
    for (const node of [...this.leaving, ...this.moments]) node.remove();
    this.leaving = [];
    this.moments = [];
    this.sound.resume();
  }

  // Something of this moment only, gone at the next step.
  moment(node, parent = this.camera) {
    parent.appendChild(node);
    this.moments.push(node);
    return node;
  }

  // Something on its way out: it animates off, then goes.
  leave(node, keyframes, options) {
    this.leaving.push(node);
    if (!this.animate(node, keyframes, options)) node.remove();
  }

  isPortrait() {
    const { clientWidth: w = 0, clientHeight: h = 0 } = this.container ?? {};
    return w > 0 && h > w;
  }

  resize() {
    const portrait = this.isPortrait();
    if (portrait === this.portrait || !this.stage) return;
    this.portrait = portrait;
    this.root.classList[portrait ? 'add' : 'remove']('is-portrait');
    this.begin();
    this.draw(this.stage, { type: 'resize' }, 'cut', 0);
  }

  // ---- what a character looks like ----------------------------------------

  faceOf(key, mask) {
    if (mask) return { face: 'expanded', ink: INKS.mask };
    const person = this.cast[key] ?? {};
    const face = FACES[person.face] ? person.face : CYCLE[hash(key) % CYCLE.length];
    return { face, ink: INKS[person.ink] ?? person.ink ?? INKS[FACE_INK[face]] };
  }

  nameOf(key, mask) {
    if (mask) return this.cast[key]?.archetypeMasks?.[mask]?.name ?? mask;
    return this.cast[key]?.name ?? key;
  }

  dress(node, { face, ink }) {
    Object.assign(node.style, FACES[face], { color: ink });
  }

  makeBlock(key) {
    const block = el('div', 'bardm-block');
    block.dataset.key = key;
    const name = el('div', 'bardm-name');
    const line = el('p', 'bardm-line');
    block.appendChild(name);
    block.appendChild(line);
    this.camera.appendChild(block);
    return { el: block, name, line, rest: null, mask: undefined };
  }

  /** The words of a line as spans, emphasis underlined; returns the spans. */
  setWords(node, read) {
    const spans = read.words.map(w => {
      const span = el('span', w.em ? 'bardm-w bardm-em' : 'bardm-w');
      span.textContent = typeset(w.text);
      return span;
    });
    node.replaceChildren(...spans.flatMap((span, i) => (i ? [document.createTextNode(' '), span] : [span])));
    return spans;
  }

  // ---- the Player's hooks ---------------------------------------------------

  onSceneChange(scene, sceneIndex, { stage } = {}) {
    this.begin();
    const pending = this.pending;
    this.pending = null;
    if (pending?.kind === 'dissolve') this.dissolveFrom();
    if (pending?.kind === 'smash') this.sound.hit(true);
    const carried = pending?.kind === 'match' && this.sharedWord(pending.from, scene);
    for (const key of Object.keys(this.blocks)) { this.blocks[key].el.remove(); delete this.blocks[key]; }
    this.slab?.remove();
    this.slab = null;
    this.narration.textContent = '';
    this.aside.textContent = '';
    this.lastLine = null;
    this.scene = scene;
    this.stage = null;
    this.state = null;
    this.veil.style.opacity = '0'; // a FADE IN brings its own black, so a jump past one never sees it
    this.slug.textContent = scene?.slug || '';
    this.slug.style.opacity = '';
    this.animate(this.slug, [{ opacity: 0 }, { opacity: 1 }], { duration: 800, delay: 300 });
    if (carried) this.carry(carried);
    this.announce(scene?.slug ? `Scene: ${scene.slug}.` : '');
    if (stage) this.draw(stage, { type: 'scene' }, 'cut', 0);
  }

  onPause() {
    for (const a of this.animations()) a.pause();
    this.sound.pause();
  }

  onResume() {
    for (const a of this.animations()) a.play();
    this.sound.resume();
  }

  /**
   * Every event arrives here with the stage after it: the frame takes the
   * stage's resting state, by the event's shot. Events replayed by a jump
   * land at once, as a cut.
   */
  onStage(stage, { event, instant, duration }) {
    this.begin();
    const shot = instant ? 'cut' : shotFor(event, this.scene);
    this.draw(stage, event, shot, instant ? 0 : duration);
  }

  // ---- drawing --------------------------------------------------------------

  draw(stage, event, shot, duration) {
    const was = this.state;
    const now = frameState(stage, { portrait: this.portrait });
    const moving = shot !== 'cut';

    // What only belonged to the last moment clears as this one starts.
    if (this.slab && shot !== 'slab') {
      this.leave(this.slab, [{ transform: 'translateX(0)' }, { transform: 'translateX(-100cqw)' }], { duration: PACE.slabOut, easing: EASE.snap });
      this.slab = null;
    }
    if (this.narration.textContent && shot !== 'narrate') this.clearNarration();
    if (this.aside.textContent && (event.type === 'line' || event.type === 'camera')) this.aside.textContent = '';

    for (const key of Object.keys(this.blocks)) {
      if (!stage.cast.includes(key)) this.exit(key, event, moving ? PACE.exit : 0);
    }
    for (const key of stage.cast) this.drawBlock(key, was?.blocks[key], now.blocks[key], event, shot, duration);

    this.drawCamera(was, now, shot);
    this.drawLight(was, now, event, shot);
    this.state = now;
    this.stage = stage;

    if (event.type === 'line') this.speak(event, shot, now);
    else if (shot === 'narrate') this.narrate(event.text ?? '— intermission —', event.emphasis);
    else if (event.type === 'transition') this.transition(event, duration);
    else if (shot === 'beat' || shot === 'pause') {
      this.animate(this.camera, [{ opacity: 1 }, { opacity: shot === 'pause' ? 0.4 : 0.55 }, { opacity: 1 }], { duration, easing: EASE.dolly });
    }
    if (moving && DESCRIBED.has(event.type)) this.announce(event.text);
  }

  drawBlock(key, from, to, event, shot, duration) {
    const fresh = !this.blocks[key];
    const block = this.blocks[key] ?? (this.blocks[key] = this.makeBlock(key));
    const { el: node, name } = block;
    node.style.transform = place(to);
    node.style.opacity = String(to.opacity);
    for (const size of ['close', 'extreme']) node.classList[to.size === size ? 'add' : 'remove'](`is-${size}`);
    const remasked = block.mask !== to.mask;
    const wasLabel = { text: name.textContent, look: block.look };
    if (remasked) {
      block.mask = to.mask;
      block.look = this.faceOf(key, to.mask);
      name.textContent = this.nameOf(key, to.mask);
      this.dress(name, block.look);
      this.dress(block.line, block.look);
    }
    block.rest = to;
    if (shot === 'cut') return;

    const self = event.key === key || event.keys?.includes(key) || event.subject === key;
    if (fresh && shot === 'enter' && self) {
      // The name arrives from deep in the frame, then settles to a label.
      this.animate(name, [
        { opacity: 0, fontSize: `${SIZE.name}cqmin`, transform: 'translateZ(-150cqmin)', easing: EASE.arrive },
        { opacity: 1, fontSize: `${SIZE.name}cqmin`, transform: 'translateZ(0)', offset: 0.6, easing: EASE.dolly },
        { opacity: 0.85, fontSize: `${SIZE.label}cqmin`, transform: 'translateZ(0)' },
      ], { duration });
      return;
    }
    if (fresh) {
      this.animate(node, [{ opacity: 0 }, { opacity: to.opacity }], { duration: REFLOW_MS });
      return;
    }
    if ((shot === 'mask' || shot === 'unmask') && self) {
      this.redress(block, wasLabel, duration);
    }
    if (shot === 'cross' && self) {
      // A glide on a slight arc in depth, slow in and slow out.
      const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: Math.max(from.z, to.z) + 10 };
      this.animate(node, [{ transform: place(from) }, { transform: place(mid) }, { transform: place(to) }], { duration, easing: EASE.dolly });
      return;
    }
    if (shot === 'cross') {
      // Everyone else gives the crossing figure the frame: back and dim, then home.
      const back = { ...to, z: to.z - 40 };
      this.animate(node, [
        { transform: place(from), opacity: from.opacity },
        { transform: place(back), opacity: 0.18, offset: 0.3 },
        { transform: place(back), opacity: 0.18, offset: 0.75 },
        { transform: place(to), opacity: to.opacity },
      ], { duration, easing: EASE.dolly });
      return;
    }
    if (shot === 'push' && (self || !event.subject)) {
      // The camera moves through the words in front of it.
      this.flyThrough(block, duration);
    }
    if (shot === 'close' && self && block.line.textContent) {
      // What was said before the close goes past with everything else; the next line is set large.
      this.animate(block.line, [{ opacity: 1, transform: 'translateZ(0)' }, { opacity: 0, transform: 'translateZ(85cqmin)' }], { duration, easing: EASE.away });
      block.line.replaceChildren();
    }
    if (!from || (from.x === to.x && from.y === to.y && from.z === to.z && from.opacity === to.opacity)) return;
    const flying = to.z > 40 || from.z > 40; // flown past the camera, or back from behind it
    const ms = shot === 'close' || shot === 'push' || shot === 'wide' ? duration : REFLOW_MS;
    this.animate(node, [{ transform: place(from), opacity: from.opacity }, { transform: place(to), opacity: to.opacity }],
      { duration: ms, easing: flying && to.z > from.z ? EASE.away : EASE.dolly });
  }

  /** A depth dissolve: the old name sinks back and blurs as the new one comes forward through it. */
  redress(block, was, duration) {
    const big = `${SIZE.name * 0.6}cqmin`;
    const label = `${SIZE.label}cqmin`;
    if (was.text) {
      const old = this.moment(el('div', 'bardm-moment'));
      old.textContent = was.text;
      this.dress(old, was.look);
      old.style.transform = `${block.el.style.transform} translateZ(-60cqmin)`;
      old.style.opacity = '0';
      this.animate(old, [
        { opacity: 0.85, fontSize: label, transform: block.el.style.transform, filter: 'blur(0)' },
        { opacity: 1, fontSize: big, transform: block.el.style.transform, filter: 'blur(0)', offset: 0.25 },
        { opacity: 0, fontSize: big, transform: old.style.transform, filter: 'blur(8px)', offset: 0.6 },
        { opacity: 0, fontSize: big, transform: old.style.transform, filter: 'blur(8px)' },
      ], { duration, easing: EASE.dolly });
    }
    this.animate(block.name, [
      { opacity: 0, fontSize: big, transform: 'translateZ(40cqmin)', filter: 'blur(8px)' },
      { opacity: 0, fontSize: big, transform: 'translateZ(40cqmin)', filter: 'blur(8px)', offset: 0.25 },
      { opacity: 1, fontSize: big, transform: 'translateZ(0)', filter: 'blur(0)', offset: 0.6 },
      { opacity: 0.85, fontSize: label, transform: 'translateZ(0)', filter: 'blur(0)' },
    ], { duration, easing: EASE.dolly });
  }

  /** Words in front of a push go past the camera; the name comes back as the frame settles. */
  flyThrough(block, duration) {
    const near = { opacity: 1, transform: 'translateZ(0)', filter: 'blur(0)' };
    const past = { opacity: 0, transform: 'translateZ(85cqmin)', filter: 'blur(10px)' };
    if (block.line.textContent) {
      this.animate(block.line, [near, past], { duration, easing: EASE.away });
      block.line.replaceChildren();
    }
    this.animate(block.name, [{ ...near, opacity: 0.85 }, { ...past, offset: 0.7 }, { ...near, opacity: 0.85 }], { duration, easing: EASE.dolly });
  }

  exit(key, event, ms) {
    const block = this.blocks[key];
    delete this.blocks[key];
    const from = block.rest;
    const via = event.type === 'exit' && event.via;
    const side = !via ? 0 : /R$/.test(via) ? -1 : /L$/.test(via) ? 1 : 0; // stage right is the audience's left
    const to = { ...from, x: side ? (side < 0 ? -20 : 120) : from.x, z: from.z - 60 };
    block.el.style.transform = place(to);
    block.el.style.opacity = '0';
    this.leave(block.el, [{ transform: place(from), opacity: from.opacity }, { transform: place(to), opacity: 0 }], { duration: ms, easing: EASE.dolly });
  }

  drawCamera(was, now, shot) {
    const tilt = now.wide ? 'rotateX(6deg)' : 'none';
    const before = this.camera.style.transform || 'none';
    this.camera.style.transform = tilt;
    if (before !== tilt && (shot === 'wide' || shot === 'close' || shot === 'push')) {
      this.animate(this.camera, [{ transform: before }, { transform: tilt }], { duration: PACE.wide, easing: EASE.dolly });
    }
  }

  drawLight(was, now, event, shot) {
    const wash = now.wash * (now.spot ? SPOT_DIM : 1);
    const before = Number(this.field.style.opacity || 0);
    this.field.style.opacity = String(wash);
    const ms = { 'lights-up': PACE.lightsUp, 'lights-down': PACE.lightsDown, spot: PACE.spot }[shot];
    if (ms && before !== wash) this.animate(this.field, [{ opacity: before }, { opacity: wash }], { duration: ms, easing: EASE.dolly });
    this.sound.lights(now.wash > 0);

    const lit = !!now.spot;
    const wasLit = this.iris.style.opacity === '1';
    this.iris.style.opacity = lit ? '1' : '0';
    if (lit) {
      setVar(this.iris, '--x', `${now.spot.x}%`);
      setVar(this.iris, '--y', `${now.spot.y}%`);
      setVar(this.iris, '--r', `${now.spot.r}cqmin`);
      this.iris.style.transformOrigin = `${now.spot.x}% ${now.spot.y}%`;
      this.spot = now.spot;
    } else this.spot = null;
    if (lit && !wasLit && shot === 'spot') {
      // A hard-edged circle closing in: everything outside it goes black.
      this.animate(this.iris, [{ opacity: 0, transform: 'scale(2.4)' }, { opacity: 1, transform: 'scale(1)' }], { duration: PACE.spot * 0.85, easing: EASE.dolly });
    }
    if (shot === 'blackout') {
      this.sound.thud();
      this.linger();
    }
    // Black after a blackout is black: the heading goes too, until the lights come back.
    const out = now.wash === 0 && (event.kind === 'blackout' || this.slug.style.opacity === '0');
    this.slug.style.opacity = out ? '0' : '';
  }

  /** On a blackout, the last word spoken stays a moment in the dark, then falls away. */
  linger() {
    const word = this.lastLine?.words.at(-1);
    const box = word?.getBoundingClientRect?.();
    const frame = this.root.getBoundingClientRect?.();
    if (!box || !frame || !box.width || typeof getComputedStyle !== 'function') return;
    const ghost = this.moment(el('div', 'bardm-moment', { 'aria-hidden': 'true' }), this.root);
    ghost.textContent = word.textContent;
    this.dress(ghost, this.lastLine.look);
    Object.assign(ghost.style, {
      left: `${box.left - frame.left}px`, top: `${box.top - frame.top}px`, fontSize: getComputedStyle(word).fontSize,
      lineHeight: '1', opacity: '0', transform: 'perspective(160cqmin) translateZ(-70cqmin) translateY(10cqh)',
    });
    this.animate(ghost, [
      { opacity: 1, transform: 'perspective(160cqmin) translateZ(4cqmin)' },
      { opacity: 0.8, offset: 0.2 }, { opacity: 0.9, offset: 0.35 }, { opacity: 0.45, offset: 0.7 },
      { opacity: 0, transform: 'perspective(160cqmin) translateZ(-70cqmin) translateY(10cqh)' },
    ], { duration: PACE.blackout, easing: 'linear' });
  }

  /** A line, by its shot: landed whole and held, cut in on a slab, punched in, or a word to a shot. */
  speak(event, shot, now) {
    const block = this.blocks[event.key];
    if (!block) return;
    const read = readLine(event.text, event.emphasis);
    const mask = now.blocks[event.key].mask;
    this.announce(`${this.cast[event.key]?.name ?? event.key}${mask ? `, as ${this.nameOf(event.key, mask)}` : ''}: ${event.text}`);
    const offCamera = now.close && now.close !== event.key;

    for (const b of Object.values(this.blocks)) b.line.classList.remove('is-current');
    if (this.lastLine && this.lastLine.block !== block) this.lastLine.block.line.classList.add('is-past');

    if (shot === 'words') {
      // Each word lands, holds, then passes the camera: its own shot. The name steps out of their way.
      block.line.replaceChildren();
      const all = read.words.length * PACE.wordShot + PACE.wordPass;
      this.animate(block.name, [{ opacity: 0.85 }, { opacity: 0, offset: 0.05 }, { opacity: 0, offset: 0.95 }, { opacity: 0.85 }], { duration: all, easing: 'linear' });
      read.words.forEach((w, i) => {
        const word = this.moment(el('div', w.em ? 'bardm-moment bardm-em' : 'bardm-moment'));
        word.textContent = w.text;
        this.dress(word, block.look);
        Object.assign(word.style, { fontSize: `${SIZE.word}cqmin`, opacity: '0', transform: `${place({ x: 50, y: 50, z: 60 })}` });
        this.animate(word, [
          { opacity: 0, transform: place({ x: 50, y: 50, z: -50 }), easing: EASE.arrive },
          { opacity: 1, transform: place({ x: 50, y: 50, z: 0 }), offset: 0.28 },
          { opacity: 1, transform: place({ x: 50, y: 50, z: 2 }), offset: 0.72, easing: EASE.away },
          { opacity: 0, transform: place({ x: 50, y: 50, z: 60 }) },
        ], { duration: PACE.wordShot + PACE.wordPass * 0.67, easing: 'linear', delay: i * PACE.wordShot });
      });
      this.lastLine = null;
      return;
    }

    if (shot === 'slab') {
      // The line cut off goes back; the one cutting in arrives on a slab, fast.
      const cut = this.lastLine;
      if (cut?.block.line.textContent) {
        this.animate(cut.block.line, [{ opacity: 1, transform: 'translateZ(0)' }, { opacity: 0, transform: 'translateZ(-50cqmin) translateX(-20cqw)' }], { duration: PACE.slabIn + 80, easing: EASE.snap });
        cut.block.line.replaceChildren();
      }
      this.slab = el('div', 'bardm-slab');
      const words = this.setWords(this.slab, read);
      this.dress(this.slab, block.look);
      this.slab.style.color = '#0b0907';
      this.camera.appendChild(this.slab);
      this.animate(this.slab, [{ transform: 'translateX(100cqw)' }, { transform: 'translateX(0)' }], { duration: PACE.slabIn, easing: EASE.snap });
      this.sound.hit();
      if (!offCamera) this.setWords(block.line, read);
      this.lastLine = { block, words, look: block.look };
      return;
    }

    const target = offCamera ? this.aside : block.line;
    const words = this.setWords(target, read);
    if (offCamera) this.dress(this.aside, block.look);
    target.classList.remove('is-past');
    target.classList.add('is-current');
    this.lastLine = { block, words, look: block.look };

    if (shot === 'punch') {
      // In from in front of the camera, with a brief soft flash; no shake.
      this.animate(target, [
        { opacity: 0, transform: 'translateZ(80cqmin)' },
        { opacity: 1, transform: 'translateZ(-6cqmin)', offset: 0.55 },
        { opacity: 1, transform: 'translateZ(0)' },
      ], { duration: PACE.land + 20, easing: EASE.snap });
      this.animate(this.flash, [{ opacity: 0.35 }, { opacity: 0 }], { duration: 380, easing: 'ease-out' });
    } else if (offCamera) {
      this.animate(target, [{ opacity: 0, transform: 'translateY(.3em)' }, { opacity: 1, transform: 'none' }], { duration: PACE.land * 0.8 });
    } else {
      this.animate(target, FROM_DEEP, { duration: PACE.land });
    }

    const last = words.at(-1);
    if (!last) return;
    const hold = PACE.land + holdFor(event.text);
    if (read.ending === 'ask') {
      // A question lifts its last word, very slightly, towards the viewer.
      last.style.transform = 'translateY(-.06em) translateZ(2cqmin)';
      this.animate(last, [{ transform: 'none' }, { transform: last.style.transform }], { duration: 1000, delay: PACE.land });
    } else if (read.ending === 'trail') {
      // A trailing line: after the hold, the last word's letters go back into the dark.
      const letters = [...last.textContent].map(ch => { const s = el('span', 'bardm-l'); s.textContent = ch; return s; });
      last.replaceChildren(...letters);
      letters.forEach((s, i) => {
        const gone = `translate(${(i + 1) * 0.4}em, ${-0.25 * i}em) translateZ(${-(i + 1) * 18}cqmin)`;
        s.style.opacity = '0';
        s.style.transform = gone;
        this.animate(s, [{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: gone, filter: 'blur(4px)' }],
          { duration: PACE.trail - letters.length * TRAIL_STAGGER, delay: hold + i * TRAIL_STAGGER, easing: EASE.arrive });
      });
    }
  }

  narrate(text, emphasis) {
    this.setWords(this.narration, readLine(text, emphasis));
    this.animate(this.narration, FROM_DEEP.map(f => ({ ...f, transform: `translate(-50%, -50%) ${f.transform}` })), { duration: PACE.land });
    this.announce(text);
  }

  clearNarration() {
    const gone = el('p', 'bardm-narration');
    gone.replaceChildren(...(this.narration.childNodes ?? this.narration.children)); // the spaces between words too
    this.narration.replaceChildren();
    this.camera.appendChild(gone);
    gone.style.opacity = '0';
    this.leave(gone, [
      { opacity: 1, transform: 'translate(-50%, -50%) translateZ(0)' },
      { opacity: 0, transform: 'translate(-50%, -50%) translateZ(-70cqmin) translateY(-20cqh)' },
    ], { duration: 900, easing: EASE.away });
  }

  /** Fades take the dwell; a cut, a dissolve, a match or a smash plays as the next scene arrives. */
  transition(event, duration) {
    if (event.kind === 'fade-out') {
      this.veil.style.opacity = '1';
      this.animate(this.veil, [{ opacity: 0 }, { opacity: 1 }], { duration, easing: EASE.dolly });
      this.sound.lights(false);
    } else if (event.kind === 'fade-in') {
      this.veil.style.opacity = '0';
      this.animate(this.veil, [{ opacity: 1 }, { opacity: 0 }], { duration, easing: EASE.dolly });
    } else {
      this.pending = { kind: event.kind, from: this.lastLine?.words.map(w => w.textContent).join(' ') ?? '' };
    }
  }

  /** The outgoing frame, held over the new scene, fading back with a little depth. */
  dissolveFrom() {
    if (!this.camera.cloneNode) return;
    const ghost = this.camera.cloneNode(true);
    ghost.style.opacity = '0';
    this.space.insertBefore(ghost, this.camera.nextSibling);
    this.leaving.push(ghost);
    if (!this.animate(ghost, [{ opacity: 1, transform: `${ghost.style.transform === 'none' ? '' : ghost.style.transform} translateZ(0)` },
      { opacity: 0, transform: 'translateZ(-10cqmin)' }], { duration: PACE.dissolve, easing: EASE.dolly })) ghost.remove();
  }

  /** A word the outgoing line shares with the new scene, if any: what a match cut carries across. */
  sharedWord(from, scene) {
    const words = text => (text ?? '').split(/\s+/).map(w => w.replace(/[^\p{L}'-]/gu, '')).filter(w => w.length > 3);
    const incoming = new Set([scene?.slug, ...(scene?.events ?? []).slice(0, 4).map(e => e.text)].flatMap(words).map(w => w.toLowerCase()));
    return words(from).find(w => incoming.has(w.toLowerCase())) ?? null;
  }

  carry(word) {
    const node = this.moment(el('div', 'bardm-moment'));
    node.textContent = word;
    this.dress(node, this.faceOf('', 'mask'));
    Object.assign(node.style, { fontSize: `${SIZE.close}cqmin`, transform: place({ x: 50, y: 50, z: 0 }), opacity: '0' });
    this.animate(node, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: PACE.carry, easing: EASE.dolly });
  }

  announce(text) {
    if (this.live) this.live.textContent = text;
  }

  /** The frame's resting state, as plain values: for tests, and anyone inspecting a performance. */
  snapshot() {
    return {
      blocks: Object.fromEntries(Object.entries(this.blocks).map(([k, b]) => [k, {
        transform: b.el.style.transform, opacity: b.el.style.opacity, label: b.name.textContent,
        face: b.look?.face, size: b.rest?.size,
      }])),
      camera: this.camera.style.transform,
      wash: this.field.style.opacity,
      spot: this.spot ? { ...this.spot } : null,
      veil: this.veil.style.opacity,
      slug: this.slug.style.opacity === '0' ? null : this.slug.textContent,
      animating: this.animations().some(a => a.playState === 'running'),
    };
  }

  dispose() {
    this.resizer?.disconnect();
    for (const a of this.animations()) a.cancel();
    this.sound.dispose();
    this.container?.replaceChildren?.();
  }
}
