import * as THREE from 'three';
import { STAGE_AREAS } from '../../directions.js';
import { STAGE, FIGURE, layout, facingYaw, poseFor, areaPoint } from './framing.js';
import { framingFor, hasCameraDirections } from './coverage.js';

const FOV = 40; // a normal lens, vertical degrees
// The wash at each level, as a share of full: down is a dim stage, not a dark one.
const WASH = { up: 1, down: 0.22, black: 0 };
const HEMI_FULL = 1.6;
const KEY_FULL = 2.2;
const SPOT_FULL = 60;
// How long figures take to make room when someone enters or leaves (a cross
// the writer asked for takes its whole dwell instead).
const REFLOW_MS = 600;
// Under reduced motion nothing moves, and a fade is a brief change of light.
const REDUCED_FADE_MS = 250;
const MASK_TEXTURE_PX = 128;
// Directions whose effect is only seen: their words go to the live region too.
// Lines, chorus and the rest announce themselves.
const DESCRIBED = new Set(['camera', 'move', 'turn', 'enter', 'exit', 'light', 'mask', 'unmask']);

const ease = p => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const mix = (a, b, t) => (typeof a === 'number' ? a + (b - a) * t
  : Object.fromEntries(Object.keys(b).map(k => [k, mix(a[k], b[k], t)])));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Every animated value runs here, so a step can land them all at once and a
 * pause can freeze them all at once.
 */
class Tweens {
  constructor() { this.items = new Map(); this.paused = false; }

  run(key, { from, to, ms, apply, done }) {
    this.items.delete(key);
    if (ms <= 0) { apply(to); done?.(); return; }
    apply(from);
    this.items.set(key, { from, to, ms, t: 0, apply, done });
  }

  tick(dt) {
    if (this.paused) return;
    for (const [key, tw] of this.items) {
      tw.t += dt;
      const p = Math.min(1, tw.t / tw.ms);
      tw.apply(mix(tw.from, tw.to, ease(p)));
      if (p === 1) { this.items.delete(key); tw.done?.(); }
    }
  }

  /** Land everything where it was going. */
  finish() {
    const items = [...this.items.values()];
    this.items.clear();
    for (const tw of items) { tw.apply(tw.to); tw.done?.(); }
  }

  get active() { return this.items.size > 0; }
}

const STYLES = `
  .bard3d { position: relative; width: 100%; height: 100%; overflow: hidden; background: #000; }
  .bard3d canvas, .bard3d-veil { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .bard3d-veil { background: #000; opacity: 0; pointer-events: none; }
  .bard3d-text { position: absolute; left: 0; right: 0; bottom: 0; padding: 0 1rem 1.25rem;
    display: flex; flex-direction: column; align-items: center; gap: .5rem; pointer-events: none;
    font-family: Georgia, 'Times New Roman', serif; color: #f4efe6; text-align: center; }
  .bard3d-slug { position: absolute; top: .75rem; left: 1rem; margin: 0; font: .75rem/1.3 'Courier New', monospace;
    letter-spacing: .12em; text-transform: uppercase; color: #d9d2c5; background: #000; padding: .2rem .4rem; }
  .bard3d-caption, .bard3d-line { margin: 0; max-width: 42rem; background: #111; padding: .45rem .8rem;
    font-size: clamp(1rem, 2.2vw, 1.35rem); line-height: 1.4; }
  .bard3d-caption { font-style: italic; color: #e6dfd2; }
  .bard3d-caption:empty, .bard3d-line:empty, .bard3d-slug:empty { display: none; }
  .bard3d-name { display: block; font: .7rem/1.4 'Courier New', monospace; letter-spacing: .14em;
    text-transform: uppercase; color: #e8c88a; }
  .bard3d-live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`;

function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById?.('bardjs-three-renderer-styles')) return;
  const style = document.createElement('style');
  style.id = 'bardjs-three-renderer-styles';
  style.textContent = STYLES;
  document.head.appendChild(style);
}

const el = (tag, className, attrs = {}) => {
  const node = document.createElement(tag);
  node.className = className;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

export class ThreeRenderer {
  /**
   * @param {{ cast?: Record<string, { name?: string, color?: string,
   *            archetypeMasks?: Record<string, { lines: string[], color?: string }> }>,
   *          reducedMotion?: boolean,
   *          createRenderer?: (canvas: HTMLCanvasElement) => THREE.WebGLRenderer,
   *          frames?: { request: (fn: (now: number) => void) => any, cancel: (id: any) => void } }} [config]
   *   `reducedMotion` overrides the viewer's prefers-reduced-motion setting.
   *   `createRenderer` and `frames` stand in for WebGL and the display's frame
   *   clock, for running without a GPU.
   */
  constructor(config = {}) {
    this.cast = config.cast || {};
    this.config = config;
    this.tweens = new Tweens();
    this.figures = {};
    this.stage = null;
    this.written = false;
    this.pending = null;
    this.hold = null;
    this.settled = true;
    this.view = { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } };
    this.wash = 1;
    this.spot = { on: 0, at: null, wide: false };
    this.dirty = true;
  }

  mount(container) {
    injectStyles();
    this.container = container;
    this.root = el('div', 'bard3d');
    this.canvas = el('canvas', '', { 'aria-hidden': 'true' });
    this.dissolve = el('canvas', '', { 'aria-hidden': 'true' });
    this.dissolve.style.opacity = '0';
    this.veil = el('div', 'bard3d-veil', { 'aria-hidden': 'true' });
    const text = el('div', 'bard3d-text');
    this.slug = el('p', 'bard3d-slug');
    this.caption = el('p', 'bard3d-caption');
    this.line = el('p', 'bard3d-line');
    this.live = el('div', 'bard3d-live', { 'aria-live': 'polite', 'aria-atomic': 'true' });
    text.appendChild(this.caption);
    text.appendChild(this.line);
    for (const node of [this.canvas, this.dissolve, this.veil, this.slug, text, this.live]) this.root.appendChild(node);
    container.appendChild(this.root);

    this.motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.gl = (this.config.createRenderer ?? (canvas => new THREE.WebGLRenderer({ canvas, antialias: true })))(this.canvas);
    this.gl.setPixelRatio?.(Math.min(globalThis.devicePixelRatio || 1, 2));
    this.camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.05, 100);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.buildTheatre();
    this.resize();
    if (typeof ResizeObserver === 'function') {
      this.resizer = new ResizeObserver(() => this.resize());
      this.resizer.observe(container);
    }
    this.frames = this.config.frames ?? { request: fn => requestAnimationFrame(fn), cancel: id => cancelAnimationFrame(id) };
    this.frame = this.frame.bind(this);
    this.frameId = this.frames.request(this.frame);
  }

  get reduced() {
    return this.config.reducedMotion ?? !!this.motion?.matches;
  }

  /** The stage floor marked in its nine areas, a house to look out at, and the lights. */
  buildTheatre() {
    const { width, depth } = STAGE;
    this.owned = [];
    const own = thing => { this.owned.push(thing); return thing; };

    const floor = new THREE.Mesh(own(new THREE.PlaneGeometry(width, depth)),
      own(new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.9 })));
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // The lines between the areas: thirds of the stage each way.
    const lines = [];
    for (const side of [-1, 1]) {
      lines.push(side * width / 6, 0.005, -depth / 2, side * width / 6, 0.005, depth / 2);
      lines.push(-width / 2, 0.005, side * depth / 6, width / 2, 0.005, side * depth / 6);
    }
    lines.push(-width / 2, 0.005, depth / 2, width / 2, 0.005, depth / 2); // the edge of the stage
    const grid = new THREE.BufferGeometry();
    grid.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.scene.add(new THREE.LineSegments(own(grid), own(new THREE.LineBasicMaterial({ color: 0x6b5644 }))));

    // The house: raked rows of seats out past the stage's edge.
    const seat = own(new THREE.BoxGeometry(0.5, 0.45, 0.5));
    const rows = 8, perRow = 18;
    const seats = new THREE.InstancedMesh(seat, own(new THREE.MeshStandardMaterial({ color: 0x4a1f24, roughness: 1 })), rows * perRow);
    const m = new THREE.Matrix4();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < perRow; c++) {
        m.makeTranslation((c - (perRow - 1) / 2) * 0.62, -0.6 + r * 0.3, depth / 2 + 1.6 + r * 0.9);
        seats.setMatrixAt(r * perRow + c, m);
      }
    }
    this.scene.add(seats);

    this.hemi = new THREE.HemisphereLight(0xfff2e0, 0x1c1c26, HEMI_FULL);
    this.key = new THREE.DirectionalLight(0xffffff, KEY_FULL);
    this.key.position.set(3, 8, 6);
    this.spotLight = new THREE.SpotLight(0xfff1d0, 0, 0, 0.26, 0.45, 1.2);
    this.scene.add(this.hemi, this.key, this.spotLight, this.spotLight.target);

    // A robed figure: a body narrowing to the shoulders, a neck, a head.
    this.body = own(new THREE.CylinderGeometry(FIGURE.shoulder, FIGURE.hem, FIGURE.neck, 24));
    this.neck = own(new THREE.CylinderGeometry(0.05, 0.06, FIGURE.chin - FIGURE.neck + 0.02, 12));
    const r = (FIGURE.height - FIGURE.chin) / 2;
    this.head = own(new THREE.SphereGeometry(r, 24, 16));
    // A face, so a figure has a front: two eyes and a nose, all inside the
    // mask's shell, so a worn mask covers them.
    this.eye = own(new THREE.SphereGeometry(r * 0.12, 12, 8));
    this.nose = own(new THREE.ConeGeometry(r * 0.12, r * 0.2, 12));
    // The worn mask: the front half of a shell just outside the head. Its
    // half-sphere (phi from 0 to π) already spans +z, the way a figure faces.
    this.maskShape = own(new THREE.SphereGeometry(r * 1.12, 24, 16, 0, Math.PI));
  }

  makeFigure(key) {
    const person = this.cast[key] || {};
    const material = new THREE.MeshStandardMaterial({ color: person.color || '#b9b4aa', roughness: 0.7, transparent: true });
    const body = new THREE.Mesh(this.body, material);
    body.position.y = FIGURE.neck / 2;
    const neck = new THREE.Mesh(this.neck, material);
    neck.position.y = (FIGURE.neck + FIGURE.chin) / 2;
    const head = new THREE.Mesh(this.head, material);
    head.position.y = FIGURE.chin + (FIGURE.height - FIGURE.chin) / 2;
    const faceMaterial = new THREE.MeshStandardMaterial({ color: 0x15100c, roughness: 0.6, transparent: true });
    const face = this.makeFace(head.position.y, faceMaterial);
    const maskMaterial = new THREE.MeshStandardMaterial({ roughness: 0.5, transparent: true, side: THREE.DoubleSide });
    const mask = new THREE.Mesh(this.maskShape, maskMaterial);
    mask.position.copy(head.position);
    mask.visible = false;
    const group = new THREE.Group();
    group.add(body, neck, head, face, mask);
    this.scene.add(group);
    return { group, material, face, faceMaterial, mask, maskMaterial, worn: null, place: { x: 0, z: 0 }, yaw: 0, opacity: 0 };
  }

  /** Eyes at eye height, set into the front of the head, and a nose between and below them. */
  makeFace(headY, material) {
    const r = (FIGURE.height - FIGURE.chin) / 2;
    const face = new THREE.Group();
    const up = FIGURE.eye - headY;
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(this.eye, material);
      // Set a little into the head (0.92 of its radius), so they stay inside a mask.
      const across = side * r * 0.35;
      eye.position.set(across, headY + up, Math.sqrt((0.92 * r) ** 2 - across * across - up * up));
      face.add(eye);
    }
    const nose = new THREE.Mesh(this.nose, material);
    nose.rotation.x = Math.PI / 2; // the cone's point, +y, turned to face front
    nose.position.set(0, headY - r * 0.15, r * 0.98);
    face.add(nose);
    return face;
  }

  /** Paint an archetype's own glyph onto the mask, in its own colour. */
  wear(figure, key, name) {
    if (figure.worn === name) return;
    figure.worn = name;
    figure.mask.visible = !!name;
    figure.maskMaterial.map?.dispose();
    figure.maskMaterial.map = null;
    if (!name) return;
    const archetype = this.cast[key]?.archetypeMasks?.[name];
    figure.maskMaterial.color.set(archetype?.color || '#d9b86a');
    const canvas = typeof document !== 'undefined' && document.createElement('canvas');
    const ctx = canvas?.getContext?.('2d');
    if (!ctx || !archetype?.lines) return;
    canvas.width = canvas.height = MASK_TEXTURE_PX;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, MASK_TEXTURE_PX, MASK_TEXTURE_PX);
    ctx.fillStyle = '#000000';
    const size = MASK_TEXTURE_PX / (archetype.lines.length + 2);
    ctx.font = `${size}px monospace`;
    ctx.textAlign = 'center';
    archetype.lines.forEach((row, i) => ctx.fillText(row, MASK_TEXTURE_PX / 2, size * (i + 1.8)));
    figure.maskMaterial.map = new THREE.CanvasTexture(canvas);
    figure.maskMaterial.needsUpdate = true;
  }

  removeFigure(key) {
    const figure = this.figures[key];
    if (!figure) return;
    this.scene.remove(figure.group);
    figure.material.dispose();
    figure.faceMaterial.dispose();
    figure.maskMaterial.map?.dispose();
    figure.maskMaterial.dispose();
    delete this.figures[key];
  }

  /**
   * A new step lands whatever the last one left moving: a cross, a push, a
   * fade all arrive where they were going, so stepping mid-move ends exactly
   * where a jump would.
   */
  begin() {
    // Pause holds the reel where it is; a step taken while paused still plays.
    this.tweens.paused = false;
    if (!this.settled) return;
    this.tweens.finish();
    this.settled = false;
  }

  onSceneChange(scene, sceneIndex, { stage } = {}) {
    this.begin();
    const pending = this.pending;
    this.pending = null;
    if (pending?.kind === 'dissolve' && !this.reduced) this.startDissolve(pending.duration);
    for (const key of Object.keys(this.figures)) this.removeFigure(key);
    this.written = hasCameraDirections(scene);
    this.framingKey = null;
    this.stage = null;
    // A match cut carries the outgoing framing over until the new scene asks for another.
    this.hold = pending?.kind === 'match' ? 'opening' : null;
    this.setVeil(0, 0); // up at once: a FADE IN brings its own black, so a jump past one never sees it
    this.caption.textContent = '';
    this.line.textContent = '';
    this.slug.textContent = scene?.slug || '';
    this.announce(scene?.slug ? `Scene: ${scene.slug}.` : '');
    if (stage) this.onStage(stage, { event: { type: 'scene' }, instant: true, duration: 0 });
  }

  onTransition({ kind }, { duration = 0 } = {}) {
    this.begin();
    const ms = this.reduced ? Math.min(duration, REDUCED_FADE_MS) : duration;
    if (kind === 'fade-out') this.setVeil(1, ms);
    else if (kind === 'fade-in') { this.setVeil(1, 0); this.setVeil(0, ms); }
    else this.pending = { kind, duration };
  }

  setVeil(to, ms) {
    const from = Number(this.veil.style.opacity || 0);
    this.tweens.run('veil', { from, to, ms, apply: v => { this.veil.style.opacity = String(v); this.dirty = true; } });
  }

  /** The last frame, held over the new scene and faded off it. */
  startDissolve(ms) {
    this.render();
    const ctx = this.dissolve.getContext?.('2d');
    if (!ctx) return;
    this.dissolve.width = this.canvas.width;
    this.dissolve.height = this.canvas.height;
    ctx.drawImage(this.canvas, 0, 0);
    this.tweens.run('dissolve', { from: 1, to: 0, ms, apply: v => { this.dissolve.style.opacity = String(v); this.dirty = true; } });
  }

  onChorus(text) {
    this.begin();
    this.line.textContent = '';
    this.caption.textContent = text;
    this.announce(text);
  }

  onLine(key, text, { voice } = {}) {
    this.begin();
    const name = (this.cast[key]?.name || key) + (voice ? ' (voice)' : '');
    const who = el('span', 'bard3d-name');
    who.textContent = name;
    this.line.replaceChildren(who, document.createTextNode(text));
    this.announce(`${name}: ${text}`);
  }

  onIntermission() {
    this.begin();
    this.line.textContent = '';
    this.caption.textContent = '— intermission —';
    this.announce('Intermission.');
  }

  onBeat() {
    this.begin();
  }

  onPause() { this.tweens.paused = true; }

  onResume() { this.tweens.paused = false; }

  announce(text) {
    this.live.textContent = text;
  }

  /**
   * Draw the stage as it now stands. Moves the writer asked for (a cross, a
   * push, a pan, the lights coming up or down) take the beat's dwell; shots
   * cut; anything replayed by a jump, or anything at all under reduced motion,
   * lands at once.
   */
  onStage(stage, { event, instant, duration }) {
    this.begin();
    const still = instant || this.reduced;
    const points = layout(stage);

    for (const key of Object.keys(this.figures)) {
      if (!stage.cast.includes(key)) this.exitFigure(key, event, still ? 0 : duration);
    }
    for (const key of stage.cast) {
      const fresh = !this.figures[key];
      const figure = this.figures[key] ?? (this.figures[key] = this.makeFigure(key));
      const asked = (event.type === 'move' || event.type === 'turn') && event.key === key;
      const ms = still ? 0 : asked ? duration : REFLOW_MS;
      if (fresh) this.place(figure, points[key], facingYaw(key, stage, points));
      this.tweens.run(`place:${key}`, { from: figure.place, to: points[key], ms, apply: p => this.place(figure, p, figure.yaw) });
      let yaw = facingYaw(key, stage, points);
      // Turn the short way round.
      while (yaw - figure.yaw > Math.PI) yaw -= 2 * Math.PI;
      while (figure.yaw - yaw > Math.PI) yaw += 2 * Math.PI;
      this.tweens.run(`yaw:${key}`, { from: figure.yaw, to: yaw, ms, apply: y => this.place(figure, figure.place, y) });
      if (fresh) this.tweens.run(`fade:${key}`, { from: 0, to: 1, ms: still ? 0 : REFLOW_MS, apply: o => this.fadeFigure(figure, o) });
      this.wear(figure, key, stage.masks[key] ?? null);
    }

    const { lights } = stage;
    // Dimming isn't motion, so it fades even under reduced motion; a blackout is instant by nature.
    const washMs = !instant && event.type === 'light' && lights.level !== 'black' ? duration : 0;
    this.tweens.run('wash', { from: this.wash, to: WASH[lights.level], ms: washMs, apply: w => { this.wash = w; this.light(); } });
    this.spot = { on: lights.spot ? 1 : 0, ...this.spotTarget(lights.spot, points) };

    this.stage = stage;
    this.frameShot(stage, event, still ? 0 : duration, still ? 0 : REFLOW_MS);
    if (!instant && DESCRIBED.has(event.type)) this.describe(event);
    this.light();
    this.dirty = true;
    if (!instant) this.settled = true;
  }

  place(figure, p, yaw) {
    figure.place = p;
    figure.yaw = yaw;
    figure.group.position.set(p.x, 0, p.z);
    figure.group.rotation.y = yaw;
    this.dirty = true;
  }

  fadeFigure(figure, opacity) {
    figure.opacity = opacity;
    figure.material.opacity = opacity;
    figure.faceMaterial.opacity = opacity;
    figure.maskMaterial.opacity = opacity;
    this.dirty = true;
  }

  /** Off they go, towards the side they leave by if the writer named one. */
  exitFigure(key, event, ms) {
    const figure = this.figures[key];
    const via = event.type === 'exit' && event.via && STAGE_AREAS[event.via];
    const off = !via ? figure.place
      : via.col === 'center' ? { x: figure.place.x, z: -STAGE.depth / 2 - 1 }
        : { x: (via.col === 'left' ? 1 : -1) * (STAGE.width / 2 + 1), z: figure.place.z };
    this.tweens.run(`place:${key}`, { from: figure.place, to: off, ms, apply: p => this.place(figure, p, figure.yaw) });
    this.tweens.run(`fade:${key}`, { from: figure.opacity, to: 0, ms, apply: o => this.fadeFigure(figure, o), done: () => this.removeFigure(key) });
    this.tweens.items.delete(`yaw:${key}`);
  }

  spotTarget(spot, points) {
    if (!spot) return { at: null, wide: false };
    if (spot.key) return { key: spot.key, at: points[spot.key] ?? null, wide: false };
    if (spot.area) return { at: areaPoint(spot.area), wide: false };
    return { at: { x: 0, z: 0 }, wide: true };
  }

  light() {
    this.hemi.intensity = HEMI_FULL * this.wash;
    this.key.intensity = KEY_FULL * this.wash;
    const { on, at, key, wide } = this.spot;
    // A spot on someone follows them as they cross.
    const where = (key && this.figures[key]?.place) || at;
    this.spotLight.intensity = on && where ? SPOT_FULL : 0;
    this.spotLight.angle = wide ? 0.75 : 0.26;
    if (where) {
      this.spotLight.position.set(where.x, 7, where.z + 2);
      this.spotLight.target.position.set(where.x, 0, where.z);
    }
  }

  frameShot(stage, event, duration, reflow) {
    const framing = framingFor(stage, this.written);
    const key = JSON.stringify(framing);
    if (this.hold === 'opening') this.hold = key;
    if (this.hold) {
      if (key === this.hold) return;
      this.hold = null;
    }
    const pose = poseFor(framing, stage, this.lens());
    if (same(pose, this.view) && key === this.framingKey) return;
    const moving = event.type === 'camera' && !!event.move;
    // The same framing, but its subject moved: the camera goes with them.
    const following = key === this.framingKey && !moving;
    const subjectAsked = event.type === 'move' && event.key === framing.subject;
    const ms = moving ? duration : following ? (subjectAsked ? duration : reflow) : 0;
    this.framingKey = key;
    this.tweens.run('camera', { from: this.view, to: pose, ms, apply: v => this.look(v) });
  }

  lens() {
    return { fov: FOV, aspect: this.camera.aspect };
  }

  look(view) {
    this.view = view;
    this.camera.position.set(view.position.x, view.position.y, view.position.z);
    this.camera.lookAt(view.target.x, view.target.y, view.target.z);
    this.dirty = true;
  }

  /** The writer's own words for what just happened, for anyone not seeing it. */
  describe(event) {
    if (event.type === 'camera' && !event.subject && !event.area && !event.move) {
      // A shot on something the stage doesn't model reads by its words.
      this.line.textContent = '';
      this.caption.textContent = event.text;
    }
    this.announce(event.text);
  }

  resize() {
    const width = this.container.clientWidth || 0;
    const height = this.container.clientHeight || 0;
    if (!width || !height) return;
    this.gl.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.stage) {
      this.tweens.items.delete('camera');
      this.look(poseFor(framingFor(this.stage, this.written), this.stage, this.lens()));
    }
    this.dirty = true;
  }

  frame(now) {
    const dt = this.last === undefined ? 0 : now - this.last;
    this.last = now;
    this.tweens.tick(dt);
    if (this.tweens.active) {
      if (this.spot.key) this.light();
      this.render();
    } else if (this.dirty) this.render();
    this.frameId = this.frames.request(this.frame);
  }

  render() {
    this.gl.render(this.scene, this.camera);
    this.dirty = false;
  }

  /** What is on screen now, as numbers: for tests and for anyone inspecting a performance. */
  snapshot() {
    return {
      framing: this.framingKey && JSON.parse(this.framingKey),
      view: this.view,
      figures: Object.fromEntries(Object.entries(this.figures).map(([k, f]) =>
        [k, { ...f.place, yaw: f.yaw, opacity: f.opacity, mask: f.worn }])),
      wash: this.wash,
      spot: this.spotLight.intensity > 0,
      veil: Number(this.veil.style.opacity || 0),
      animating: this.tweens.active,
    };
  }

  dispose() {
    this.frames?.cancel(this.frameId);
    this.resizer?.disconnect();
    for (const key of Object.keys(this.figures)) this.removeFigure(key);
    for (const thing of this.owned ?? []) thing.dispose();
    this.gl?.dispose();
    this.container?.replaceChildren?.();
  }
}
