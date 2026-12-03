// How the motion renderer reads a script: the typographic shot each event
// becomes, how long it holds, and where each character's words stand. Plain
// data and pure functions, so the reading is tested without a browser.
//
// Kinetic type is film-title practice (Saul Bass, Kyle Cooper's Se7en titles,
// lyric videos), but nothing in it is a standard: every mapping, number and
// timing curve in this file is bard.js's own.
import { STAGE_AREAS } from '../../directions.js';

/** The pace, in milliseconds. */
export const PACE = {
  land: 500, // a line arrives whole, in one move...
  read: 500, // ...then holds still to be read: read + perWord × its words,
  perWord: 250,
  floor: 1200, // and never less than this
  wordShot: 1000, // a word that is its own shot lands, holds and passes the camera
  wordPass: 600, // the last such word, on its way past
  trail: 1800, // a trailing last word's letters receding, after the hold
  beat: 1300,
  pause: 2600,
  enter: 2200,
  exit: 1200,
  cross: 2000,
  mask: 2600,
  unmask: 1600,
  close: 800,
  push: 1100,
  wide: 1200,
  lightsUp: 2000,
  lightsDown: 1600,
  spot: 1500,
  blackout: 4000,
  dissolve: 1200, // the outgoing scene, fading back as the new one starts
  fade: 1600,
  carry: 1400, // a match cut's shared word, held across the cut
  slabIn: 300, // an interruption arrives fast...
  slabOut: 420, // ...and clears at the next beat
};

/** Easing by intent: the reason for a move picks its curve. */
export const EASE = {
  arrive: 'cubic-bezier(.2,.7,.2,1)', // lands, and settles
  snap: 'cubic-bezier(.7,0,.2,1)', // an interruption
  dolly: 'cubic-bezier(.65,0,.35,1)', // slow in, slow out: a cross, a camera move
  away: 'cubic-bezier(.7,0,.84,0)', // gathers speed past the camera
};

const WORDS = text => text.trim().split(/\s+/).filter(Boolean);
const LETTERS = /\p{L}/u;

/**
 * What a line's text does as type: its words, which are emphasised, and how
 * it ends. A question lifts its last word; a trailing line lets its last word
 * go; a line cut off with -- waits for whoever cuts in. A line with letters
 * all in capitals is shouted.
 * @param {string} text
 * @param {[number, number][]} [emphasis]  ranges of `text`, from the parser
 */
export function readLine(text, emphasis = []) {
  const trimmed = text.trim();
  const ending = /--$|—$/.test(trimmed) ? 'cut' : /(\.\.\.|…)$/.test(trimmed) ? 'trail' : /\?["'”’)]*$/.test(trimmed) ? 'ask' : null;
  const lead = text.length - text.trimStart().length;
  const words = [...trimmed.matchAll(/\S+/g)].map(m => {
    const start = lead + m.index;
    const end = start + m[0].length;
    return { text: m[0], em: emphasis.some(([a, b]) => start < b && a < end) };
  });
  const letters = [...trimmed].filter(c => LETTERS.test(c));
  const shout = letters.length > 1 && letters.every(c => c === c.toUpperCase() && c !== c.toLowerCase());
  return { words, ending, shout };
}

// The event before `event` in its scene, or null.
function before(event, scene) {
  const events = scene?.events ?? [];
  const at = events.indexOf(event);
  return at > 0 ? events[at - 1] : null;
}

/**
 * Whether a line is set a word at a time, each word its own shot: the first
 * plain line of four words or fewer after a PUSH IN, before any other camera
 * direction. Read from the scene alone, so a jump and a play agree.
 */
function wordByWord(event, scene) {
  if (!plainAndShort(event)) return false;
  const events = scene?.events ?? [];
  for (let i = events.indexOf(event) - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === 'camera') return e.move === 'push';
    if (plainAndShort(e)) return false;
  }
  return false;
}

// Spoken, not shouted, ending plainly, in four words or fewer.
function plainAndShort(event) {
  if (event.type !== 'line') return false;
  const { shout, ending, words } = readLine(event.text);
  return !shout && !ending && words.length <= 4;
}

/**
 * The shot an event becomes. Anything not in the table is a clean cut: the
 * frame takes its new state at once.
 * @param {import('../../compile.js').TimelineEvent} event
 * @param {{ events: any[] }} [scene]  the scene it belongs to
 * @returns {string}
 */
export function shotFor(event, scene) {
  switch (event.type) {
    case 'line': {
      const prior = before(event, scene);
      if (prior?.type === 'line' && prior.key !== event.key && readLine(prior.text).ending === 'cut') return 'slab';
      if (readLine(event.text).shout) return 'punch';
      return wordByWord(event, scene) ? 'words' : 'line';
    }
    case 'chorus': case 'intermission': return 'narrate';
    case 'enter': return 'enter';
    case 'exit': return 'exit';
    case 'move': return 'cross';
    case 'mask': return 'mask';
    case 'unmask': return 'unmask';
    case 'beat': return event.length === 'pause' ? 'pause' : 'beat';
    case 'camera':
      if (event.move === 'push') return 'push';
      if (event.move === 'pull') return 'wide';
      if (event.shot === 'wide' && !event.subject && !event.area) return 'wide';
      if ((event.shot === 'close' || event.shot === 'extreme') && event.subject) return 'close';
      return 'cut';
    case 'light':
      return { up: 'lights-up', down: 'lights-down', spot: 'spot', blackout: 'blackout' }[event.kind] ?? 'cut';
    case 'transition':
      return { cut: 'cut', smash: 'smash', match: 'match', dissolve: 'dissolve', 'fade-in': 'fade-in', 'fade-out': 'fade-out' }[event.kind] ?? 'cut';
    default:
      return 'cut';
  }
}

/** A line's hold, by reading pace: read + perWord × words, never under the floor. */
export const holdFor = text => Math.max(PACE.floor, PACE.read + PACE.perWord * WORDS(text).length);

/**
 * How long the reel stays on an event, by the shot it becomes; undefined for
 * anything that isn't the motion renderer's to time, so the Player's own pace
 * stands.
 */
export function dwellFor(event, scene) {
  if (!READ.has(event.type)) return undefined;
  const shot = shotFor(event, scene);
  switch (shot) {
    case 'words': return WORDS(event.text).length * PACE.wordShot + PACE.wordPass;
    case 'line': case 'slab': case 'punch': case 'narrate': {
      const text = event.text ?? '— intermission —';
      return PACE.land + holdFor(text) + (readLine(text).ending === 'trail' ? PACE.trail : 0);
    }
    case 'enter': return PACE.enter;
    case 'exit': return PACE.exit;
    case 'cross': return PACE.cross;
    case 'mask': return PACE.mask;
    case 'unmask': return PACE.unmask;
    case 'beat': return PACE.beat;
    case 'pause': return PACE.pause;
    case 'push': return PACE.push;
    case 'close': return PACE.close;
    case 'wide': return PACE.wide;
    case 'lights-up': return PACE.lightsUp;
    case 'lights-down': return PACE.lightsDown;
    case 'spot': return PACE.spot;
    case 'blackout': return PACE.blackout;
    case 'fade-in': case 'fade-out': return PACE.fade;
    default: return 0; // a cut; a transition's own move plays in the next scene
  }
}

// The event types the motion renderer reads; it leaves any other to the Player.
const READ = new Set(['line', 'chorus', 'intermission', 'enter', 'exit', 'move', 'turn', 'mask', 'unmask',
  'beat', 'camera', 'light', 'transition']);

// Across the frame, seen from the house: stage right is the audience's left.
const COLUMN = { right: 22, center: 50, left: 78 };
// Upstage sits further off and a little higher; downstage, nearer.
const ROW = { up: { y: 38, z: -24 }, center: { y: 46, z: 0 }, down: { y: 54, z: 8 } };
const SHARED = 13; // how far apart two who share a spot stand, in % of the frame
const LIGHT = { up: { wash: 1, ink: 1 }, down: { wash: 0.35, ink: 0.75 }, black: { wash: 0, ink: 0 } };
// The circle's radius, in cqmin: room for a figure's words, for a close shot's larger ones, or the whole stage.
const SPOT = { r: 26, close: 46, stage: 70 };

const areaOf = place => (!place ? null : place.area ?? areaOf(place.of));

/**
 * Where everything in the frame rests for a stage: each character's block
 * (x and y in % of the frame, z in cqmin), the wash and the type's light, the
 * spot, and whether the camera sits wide or close. In a close shot the subject
 * is set large at the centre and everyone else has flown past the camera. A
 * narrow (portrait) frame turns the columns into rows.
 * @param {import('../../stage.js').Stage} stage
 * @param {{ portrait?: boolean }} [frame]
 */
export function frameState(stage, { portrait = false } = {}) {
  const { cast, places, lights, camera, masks } = stage;
  const unplaced = cast.filter(k => !areaOf(places[k]));
  const spacing = Math.min(28, 70 / Math.max(1, unplaced.length));
  const spots = {};
  for (const key of cast) {
    const area = areaOf(places[key]);
    const { col, row } = area ? STAGE_AREAS[area] : { col: null, row: 'center' };
    const across = col ? COLUMN[col] : 50 + (unplaced.indexOf(key) - (unplaced.length - 1) / 2) * spacing;
    spots[key] = { across, row };
  }
  // Two on one spot stand apart along it. Someone who went there keeps it,
  // and whoever has no place of their own steps aside.
  const groups = {};
  for (const key of cast) (groups[`${spots[key].across}|${spots[key].row}`] ??= []).push(key);
  for (const keys of Object.values(groups)) {
    const placed = keys.filter(k => areaOf(places[k]));
    if (placed.length === 1) {
      keys.filter(k => k !== placed[0]).forEach((k, i) => { spots[k].across += (i % 2 ? -1 : 1) * SHARED * Math.ceil((i + 1) / 2); });
    } else {
      keys.forEach((k, i) => { spots[k].across += (i - (keys.length - 1) / 2) * SHARED; });
    }
  }

  const close = (camera.shot === 'close' || camera.shot === 'extreme') && cast.includes(camera.subject) ? camera.subject : null;
  const light = LIGHT[lights.level];
  const blocks = {};
  for (const key of cast) {
    const { across, row } = spots[key];
    const rest = portrait ? { x: 50, y: across, z: ROW[row].z } : { x: across, y: ROW[row].y, z: ROW[row].z };
    blocks[key] = close === key ? { x: 50, y: 50, z: 0, size: camera.shot, opacity: light.ink, mask: masks[key] ?? null }
      : close ? { ...rest, z: 85, size: 'block', opacity: 0, mask: masks[key] ?? null } // flown past the camera
        : { ...rest, size: 'block', opacity: light.ink, mask: masks[key] ?? null };
  }

  const spot = lights.spot && (lights.spot.key ? blocks[lights.spot.key] && { x: blocks[lights.spot.key].x, y: blocks[lights.spot.key].y, r: close === lights.spot.key ? SPOT.close : SPOT.r }
    : lights.spot.area ? { x: COLUMN[STAGE_AREAS[lights.spot.area].col], y: ROW[STAGE_AREAS[lights.spot.area].row].y, r: SPOT.r }
      : { x: 50, y: 50, r: SPOT.stage });
  return {
    blocks,
    close,
    wide: camera.shot === 'wide' && !camera.subject && !camera.area,
    wash: light.wash,
    spot: spot || null,
  };
}
