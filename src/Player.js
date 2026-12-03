const MIN_DUR = 1900;
const MAX_DUR = 40000;
const MS_PER_CHAR = 55;
const INTERMISSION_DUR = 4400;

// What stands on stage after `event`: who, in the order they came on (the
// order a renderer lays them out in), and the mask each one is wearing. An
// exit takes its mask off stage with it, and a mask goes only on someone
// standing there, as a renderer can only draw it on a figure it has.
function stageAfter(stage, event) {
  const { cast, masks } = stage;
  switch (event.type) {
    case 'enter':
      return { cast: [...cast, ...event.keys.filter(k => !cast.includes(k))], masks };
    case 'exit':
      return {
        cast: cast.filter(k => !event.keys.includes(k)),
        masks: Object.fromEntries(Object.entries(masks).filter(([k]) => !event.keys.includes(k))),
      };
    case 'mask':
      return cast.includes(event.key) ? { cast, masks: { ...masks, [event.key]: event.mask } } : stage;
    case 'unmask': {
      const { [event.key]: _, ...rest } = masks;
      return { cast, masks: rest };
    }
    default:
      return stage;
  }
}

const EMPTY_STAGE = { cast: [], masks: {} };

function sameStage(a, b) {
  const worn = Object.keys(a.masks);
  return a.cast.length === b.cast.length && a.cast.every((k, i) => k === b.cast[i])
    && worn.length === Object.keys(b.masks).length && worn.every(k => a.masks[k] === b.masks[k]);
}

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
    this._stage = EMPTY_STAGE;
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
    if (this.index < 0) return this.goTo(0);
    this._scheduleNext();
    return this;
  }

  pause() {
    this.playing = false;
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
    this._stage = EMPTY_STAGE;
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
      this.renderer.onEnd?.();
      this.hooks.onEnd?.();
      this.playing = false;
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
   * the scene from its start would have, replaying only its entrances, exits
   * and masks so no line is spoken twice. A stage that already matches is left
   * alone, so stepping back within a scene doesn't redraw every figure.
   */
  _setStage(index, sceneIndex) {
    const { timeline } = this.script;
    let start = index;
    while (start > 0 && timeline[start - 1].sceneIndex === sceneIndex) start--;
    const moves = [];
    let stage = EMPTY_STAGE;
    for (let i = start; i < index; i++) {
      const { event } = timeline[i];
      const after = stageAfter(stage, event);
      if (after === stage) continue;
      moves.push(event);
      stage = after;
    }
    if (sceneIndex === this.curSceneIndex && sameStage(stage, this._stage)) return;
    this.curSceneIndex = sceneIndex;
    this._stage = EMPTY_STAGE;
    this.renderer.onSceneChange?.(this.script.scenes[sceneIndex], sceneIndex);
    moves.forEach(event => this._dispatch(event));
  }

  _dispatch(event) {
    this._stage = stageAfter(this._stage, event);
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
      default:
        this.renderer.onUnknownEvent?.(event);
    }
  }

  _scheduleNext() {
    clearTimeout(this._timer);
    if (this._disposed || !this.playing || this.isAtEnd) return;
    const { event } = this.script.timeline[this.index];
    const dur = event.type === 'intermission'
      ? INTERMISSION_DUR
      : Math.min(MAX_DUR, Math.max(MIN_DUR, ((event.text || '').length) * MS_PER_CHAR));
    this._timer = setTimeout(() => this.next(), dur);
  }
}
