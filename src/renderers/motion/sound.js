// The motion renderer's sound, synthesised with the Web Audio API so there is
// nothing to download: room tone while the lights are up, a hit when a line
// cuts in or a smash cut lands, and a thud on a blackout. Silent until the
// viewer turns it on, because a browser starts audio only on a gesture and a
// performance shouldn't surprise anyone with it. The voicings are ours.

const ROOM = { gain: 0.03, cutoff: 340, fade: 0.8 }; // a low, filtered hiss: an empty room

export class Sound {
  constructor() {
    this.on = false;
    this.ctx = null;
    this.room = null;
    this.lit = false;
  }

  /** Turn sound on or off; on must come from the viewer's own gesture. */
  set(on) {
    this.on = on;
    if (on) {
      try { this.ctx ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)(); } catch { this.ctx = null; }
      this.ctx?.resume?.();
      this.lights(this.lit);
    } else {
      this.stopRoom(0);
    }
  }

  /** Room tone follows the lights: there while anything is lit, gone in the dark. */
  lights(lit) {
    this.lit = lit;
    if (!this.on || !this.ctx) return;
    if (lit && !this.room) this.startRoom();
    if (!lit) this.stopRoom(ROOM.fade);
  }

  pause() { this.ctx?.suspend?.(); }

  resume() { if (this.on) this.ctx?.resume?.(); }

  /** A hard, short hit: a slab of line cutting in, or (louder) a smash cut. */
  hit(loud = false) {
    this.tone(loud ? 70 : 90, 0.3, loud ? 0.45 : 0.3, 'square');
    this.noise(0.35, loud ? 0.35 : 0.22, 3000);
  }

  /** The low thud of everything going dark at once. */
  thud() {
    this.tone(46, 1.2, 0.55, 'sine');
    this.stopRoom(0.2);
  }

  startRoom() {
    const { ctx } = this;
    const source = ctx.createBufferSource();
    source.buffer = this.buffer(4);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = ROOM.cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(ROOM.gain, ctx.currentTime + ROOM.fade);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
    this.room = { source, gain };
  }

  stopRoom(seconds) {
    const room = this.room;
    this.room = null;
    if (!room || !this.ctx) return;
    const now = this.ctx.currentTime;
    room.gain.gain.setValueAtTime(room.gain.gain.value, now);
    room.gain.gain.linearRampToValueAtTime(0, now + seconds);
    room.source.stop(now + seconds + 0.05);
  }

  tone(freq, seconds, level, type) {
    if (!this.on || !this.ctx) return;
    const { ctx } = this;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(level, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
  }

  // A burst of noise swept up through a band: air moving.
  noise(seconds, level, to) {
    if (!this.on || !this.ctx) return;
    const { ctx } = this;
    const source = ctx.createBufferSource();
    source.buffer = this.buffer(seconds);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(400, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
  }

  buffer(seconds) {
    const { ctx } = this;
    const buffer = ctx.createBuffer(1, Math.max(1, Math.round(ctx.sampleRate * seconds)), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  dispose() {
    this.stopRoom(0);
    this.ctx?.close?.();
    this.ctx = null;
  }
}
