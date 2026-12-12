// What stands on stage, where, facing whom, under what light, in what shot:
// one model, folded event by event, shared by Player (to land a jump where
// playing would have) and by any renderer that draws from state.

/**
 * @typedef {{ area: string } | { beside: string, of: Place|null }} Place
 *   `beside` keeps a snapshot of where the other one stood when the cross was
 *   made, so a later move of theirs doesn't drag this figure along.
 * @typedef {{ shot: 'wide'|'medium'|'close'|'extreme'|'angle'|'insert'|'pov', subject: string|null, area: string|null }
 *   | { shot: 'pan', subject: string|null, area: string|null, from: Camera }} Camera
 *   A null subject and area is the whole stage. A pan keeps the framing it
 *   pivoted from, because a pan turns the camera where it stands.
 * @typedef {{ level: 'up'|'down'|'black', spot: null | { key: string } | { area: string } | { stage: true } }} Lights
 * @typedef {{ cast: string[], masks: Record<string,string>, places: Record<string,Place>,
 *   facing: Record<string,{ toward: string } | { away: true }>, lights: Lights,
 *   camera: Camera, speaker: string|null, faded: null|'fade-out'|'dissolve' }} Stage
 *   `faded` is the transition that took the stage away, until a fade in or a new scene brings it back.
 */

const WIDE = { shot: 'wide', subject: null, area: null };

// Shot sizes, wide to tight. A push in goes one size tighter on what it
// frames; a push in on someone new goes to a close shot of them.
const TIGHTER = { wide: 'medium', medium: 'close', angle: 'close', insert: 'close', pov: 'close', pan: 'close', close: 'extreme', extreme: 'extreme' };

/**
 * The stage as a scene opens: empty, lit, in a wide shot. If the scene's first
 * light cue is LIGHTS UP, it opens dark, because the writer said the lights
 * come up.
 * @returns {Stage}
 */
export function openingStage(scene) {
  const firstLight = scene?.events?.find(e => e.type === 'light');
  return {
    cast: [], masks: {}, places: {}, facing: {},
    lights: { level: firstLight?.kind === 'up' ? 'black' : 'up', spot: null },
    camera: WIDE,
    speaker: null,
    faded: null,
  };
}

const without = (record, keys) => Object.fromEntries(Object.entries(record).filter(([k]) => !keys.includes(k)));

function pushIn(camera, e) {
  const named = 'subject' in e || 'area' in e;
  const subject = named ? e.subject ?? null : camera.subject;
  const area = named ? e.area ?? null : camera.area;
  // Pushing in on the whole stage closes in on its centre.
  if (!subject && !area) return { shot: 'wide', subject: null, area: 'C' };
  const same = subject === camera.subject && area === camera.area;
  return { shot: same ? TIGHTER[camera.shot] : 'close', subject, area };
}

function cameraAfter(camera, e) {
  const subject = e.subject ?? null;
  const area = e.area ?? null;
  switch (e.move) {
    case 'push': return pushIn(camera, e);
    case 'pull': return WIDE;
    case 'pan': return { shot: 'pan', subject, area, from: camera.shot === 'pan' ? camera.from : camera };
    default: return { shot: e.shot, subject, area };
  }
}

function lightsAfter(lights, e) {
  switch (e.kind) {
    case 'up': return { level: 'up', spot: null };
    case 'down': return { ...lights, level: 'down' };
    case 'blackout': return { level: 'black', spot: null };
    case 'spot': return { ...lights, spot: e.subject ? { key: e.subject } : e.area ? { area: e.area } : { stage: true } };
    default: return lights;
  }
}

/**
 * What stands on stage after `event`. Returns `stage` itself when the event
 * changes nothing, so a caller can tell. An exit takes a figure's mask, place
 * and facing off with it; a mask, move or turn applies only to someone on
 * stage, as a renderer can only draw it on a figure it has.
 * @param {Stage} stage
 * @returns {Stage}
 */
export function stageAfter(stage, event) {
  const { cast } = stage;
  const here = key => cast.includes(key);
  switch (event.type) {
    case 'enter': {
      const arriving = event.keys.filter(k => !here(k));
      return arriving.length ? { ...stage, cast: [...cast, ...arriving] } : stage;
    }
    case 'exit': {
      const leaving = event.keys.filter(here);
      if (!leaving.length) return stage;
      return {
        ...stage,
        cast: cast.filter(k => !leaving.includes(k)),
        masks: without(stage.masks, leaving),
        places: without(stage.places, leaving),
        facing: without(stage.facing, leaving),
      };
    }
    case 'mask':
      return here(event.key) ? { ...stage, masks: { ...stage.masks, [event.key]: event.mask } } : stage;
    case 'unmask':
      return event.key in stage.masks ? { ...stage, masks: without(stage.masks, [event.key]) } : stage;
    case 'move': {
      if (!here(event.key)) return stage;
      const place = event.area ? { area: event.area } : { beside: event.toward, of: stage.places[event.toward] ?? null };
      return { ...stage, places: { ...stage.places, [event.key]: place } };
    }
    case 'turn':
      if (!here(event.key)) return stage;
      return { ...stage, facing: { ...stage.facing, [event.key]: event.away ? { away: true } : { toward: event.toward } } };
    case 'light':
      return { ...stage, lights: lightsAfter(stage.lights, event) };
    case 'camera':
      return { ...stage, camera: cameraAfter(stage.camera, event) };
    case 'transition': {
      const faded = event.kind === 'fade-out' || event.kind === 'dissolve' ? event.kind : event.kind === 'fade-in' ? null : stage.faded;
      return faded === stage.faded ? stage : { ...stage, faded };
    }
    case 'line':
      return stage.speaker === event.key ? stage : { ...stage, speaker: event.key };
    default:
      return stage;
  }
}

/** Deep equality, key order aside: two stages that look the same are the same. */
export function sameStage(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a).filter(k => a[k] !== undefined);
  return keys.length === Object.keys(b).filter(k => b[k] !== undefined).length
    && keys.every(k => sameStage(a[k], b[k]));
}
