import { openingStage, stageAfter, sameStage } from './stage.js';

const MIN_DUR = 1900;
const MAX_DUR = 40000;
const MS_PER_CHAR = 55;
const INTERMISSION_DUR = 4400;

// Events that can leave the stage different. A jump replays the ones that did,
// and only those: a line or a cut is a moment, played once, never again on a
// jump, but a fade out leaves the stage black.
const REPLAYED = new Set(['enter', 'exit', 'mask', 'unmask', 'move', 'turn', 'light', 'camera', 'transition']);

/**
 * How long the reel holds on `event` before the next. A beat is the shortest
 * hold the Player gives anything, a pause two of them, and a smash cut holds
 * for nothing: it lands on the next scene at once.
 */
export function dwell(event) {
  switch (event.type) {
    case 'intermission': return INTERMISSION_DUR;
    case 'beat': return MIN_DUR * (event.length === 'pause' ? 2 : 1);
    case 'transition': if (event.kind === 'smash') return 0;
    // falls through: any other transition reads like any other line
    default: return Math.min(MAX_DUR, Math.max(MIN_DUR, (event.text || '').length * MS_PER_CHAR));
  }
}

// Speaker aside: who spoke last changes what a camera might cover, never what
// stands on stage, so it alone is no reason to redraw.
const looksSame = (a, b) => sameStage({ ...a, speaker: null }, { ...b, speaker: null });

export class Player {
  /**
   * @param {{ scenes: any[], timeline: { sceneIndex: number, event: import('./compile.js').TimelineEvent }[] }} script
   * @param {object} renderer
   * @param {{ onAdvance?: (info: {index:number,length:number})=>void, onEnd?: ()=>void }} [hooks]
   */
  constructor(script, renderer, hooks = {}) {
    this.script = script;
    this.renderer = renderer;
    this.hooks = hooks;
    this.index = -1;
    this.curSceneIndex = -1;
    this._stage = openingStage();
    this.playing = false;
    this._timer = null;
    this._disposed = false;
  }

  mount(container) {
    this.renderer.mount?.(container);
    return this;
  }

  get length() {
    return this.script.timeline.length;
  }

  get isAtEnd() {
    return this.index >= this.length - 1;
  }

  play() {
    if (this._disposed || !this.length) return this;
    if (this.isAtEnd && this.index >= 0) {
      this.playing = false;
      return this;
    }
    this.playing = true;
    this.renderer.onResume?.();
    if (this.index < 0) return this.goTo(0);
    this._scheduleNext();
    return this;
  }

  pause() {
    this.playing = false;
    this.renderer.onPause?.();
    clearTimeout(this._timer);
    return this;
  }

  toggle() {
    return this.playing ? this.pause() : this.play();
  }

  // At either end there's nowhere to step: goTo would clamp back onto the
  // beat already showing and play it again (and at the end, end again).
  next() {
    return this.isAtEnd ? this : this.goTo(this.index + 1);
  }

  prev() {
    return this.index <= 0 ? this : this.goTo(this.index - 1);
  }

  /**
   * Replace the script in place (e.g. a reshuffled program) and start over.
   * @param {object} [script]
   * @param {{ autoplay?: boolean }} [opts] autoplay defaults to true, which
   *   is what "start over" has always meant here. Pass false when the
   *   consumer knows the reel should sit still — a visitor with
   *   prefers-reduced-motion set, say, who asked for the next programme but
   *   not for it to advance itself.
   */
  restart(script, opts = {}) {
    if (this._disposed) return this;
    if (script) this.script = script;
    this.curSceneIndex = -1;
    this._stage = openingStage();
    this.index = -1;
    this.playing = opts.autoplay ?? true;
    return this.goTo(0);
  }

  goTo(newIndex) {
    if (this._disposed) return this;
    clearTimeout(this._timer);
    if (!this.length) return this;
    const clamped = Math.max(0, Math.min(this.length - 1, newIndex));
    const { sceneIndex, event } = this.script.timeline[clamped];
    if (clamped !== this.index + 1 || sceneIndex !== this.curSceneIndex) this._setStage(clamped, sceneIndex);
    this.index = clamped;
    this._dispatch(event);

    this.hooks.onAdvance?.({ index: this.index, length: this.length });
    if (this.isAtEnd) {
      this.playing = false; // before the hooks, which may start the reel again
      this.renderer.onEnd?.();
      this.hooks.onEnd?.();
    } else {
      this._scheduleNext();
    }
    return this;
  }

  dispose() {
    this._disposed = true;
    this.playing = false;
    clearTimeout(this._timer);
    this._timer = null;
    this.renderer.dispose?.();
  }

  /**
   * Anything but the next event in the same scene: set the stage as playing
   * the scene from its start would have, replaying only the events that change
   * it (entrances, exits, masks, blocking, lights, camera, fades), instantly, so no
   * line is spoken twice and nothing glides on the way. A stage that already
   * looks the same is left alone, so stepping back within a scene doesn't
   * redraw every figure.
   */
  _setStage(index, sceneIndex) {
    const { timeline } = this.script;
    const scene = this.script.scenes[sceneIndex];
    let start = index;
    while (start > 0 && timeline[start - 1].sceneIndex === sceneIndex) start--;
    const opening = openingStage(scene);
    const moves = [];
    let stage = opening;
    for (let i = start; i < index; i++) {
      const { event } = timeline[i];
      const after = stageAfter(stage, event);
      if (after !== stage && REPLAYED.has(event.type)) moves.push(event);
      stage = after;
    }
    if (sceneIndex !== this.curSceneIndex || !looksSame(stage, this._stage)) {
      this.curSceneIndex = sceneIndex;
      this._stage = opening;
      this.renderer.onSceneChange?.(scene, sceneIndex, { stage: opening });
      moves.forEach(event => this._dispatch(event, { instant: true }));
    }
    this._stage = stage;
  }

  _dispatch(event, { instant = false } = {}) {
    this._stage = stageAfter(this._stage, event);
    const duration = instant ? 0 : this._dwell(event);
    switch (event.type) {
      case 'chorus':
        this.renderer.onChorus?.(event.text);
        break;
      case 'enter':
        this.renderer.onEnter?.(event.keys);
        break;
      case 'exit':
        this.renderer.onExit?.(event.keys);
        break;
      case 'line':
        this.renderer.onLine?.(event.key, event.text, {
          mask: event.mask, voice: event.voice, silent: event.silent,
        });
        break;
      case 'mask':
        this.renderer.onMask?.(event.key, event.mask);
        break;
      case 'unmask':
        this.renderer.onUnmask?.(event.key);
        break;
      case 'intermission':
        this.renderer.onIntermission?.();
        break;
      case 'transition':
        this.renderer.onTransition?.(event, { duration });
        break;
      case 'beat':
        this.renderer.onBeat?.(event, { duration });
        break;
      case 'move': case 'turn': case 'light': case 'camera':
        break; // nothing of their own to say: they change the stage, which onStage carries
      default:
        this.renderer.onUnknownEvent?.(event);
    }
    this.renderer.onStage?.(this._stage, { event, instant, duration });
  }

  _scheduleNext() {
    clearTimeout(this._timer);
    if (this._disposed || !this.playing || this.isAtEnd) return;
    this._timer = setTimeout(() => this.next(), this._dwell(this.script.timeline[this.index].event));
  }

  /** A renderer that keeps its own pace says how long `event` holds; otherwise the Player's pace stands. */
  _dwell(event) {
    return this.renderer.dwell?.(event) ?? dwell(event);
  }
}
