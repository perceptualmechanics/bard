// Where everyone stands and where the camera goes, as plain numbers: no
// Three.js here, so the staging can be tested without a GPU. Units are metres;
// the house is at +z, so the audience looks towards -z, and stage left (the
// actor's left as they face the house) is +x, the audience's right.
import { STAGE_AREAS } from '../../directions.js';

export const STAGE = { width: 12, depth: 7 };

// A figure as built in ThreeRenderer: proportions of a standing adult, robed
// to the base of the neck (shoulder and hem are the robe's radii).
export const FIGURE = { height: 1.75, eye: 1.62, chin: 1.45, neck: 1.38, waist: 1.0, shoulder: 0.17, hem: 0.3 };

const COLUMN_X = { left: 1, center: 0, right: -1 };
const ROW_Z = { up: -1, center: 0, down: 1 };

// Two figures closer than this read as one; a cross "to" someone stops this far off.
const SHOULDER_ROOM = 0.8;

/** The middle of a stage area on the floor: the stage split in thirds each way. */
export function areaPoint(area) {
  const { row, col } = STAGE_AREAS[area];
  return { x: COLUMN_X[col] * STAGE.width / 3, z: ROW_Z[row] * STAGE.depth / 3 };
}

function pointOf(place, fallback) {
  if (!place) return fallback;
  if (place.area) return areaPoint(place.area);
  // Beside someone: at their shoulder, on the side towards center stage.
  const them = pointOf(place.of, fallback);
  return { x: them.x + (them.x > 0 ? -SHOULDER_ROOM : SHOULDER_ROOM), z: them.z };
}

/**
 * Where each figure on stage stands. Anyone without a place stands on the
 * center line, spaced in the order they came on, as the DOM renderer's row
 * does; anyone sharing a spot with someone is moved apart along it.
 * @param {import('../../stage.js').Stage} stage
 * @returns {Record<string, { x: number, z: number }>}
 */
export function layout({ cast, places }) {
  const unplaced = cast.filter(k => !places[k]);
  const spacing = Math.min(1.6, (STAGE.width * 0.8) / Math.max(1, unplaced.length));
  const slot = k => ({ x: (unplaced.indexOf(k) - (unplaced.length - 1) / 2) * spacing, z: 0 });
  const points = Object.fromEntries(cast.map(k => [k, pointOf(places[k], places[k] ? { x: 0, z: 0 } : slot(k))]));

  const groups = new Map();
  for (const k of cast) {
    const id = `${points[k].x.toFixed(2)},${points[k].z.toFixed(2)}`;
    groups.set(id, [...(groups.get(id) ?? []), k]);
  }
  for (const keys of groups.values()) {
    keys.forEach((k, i) => { points[k] = { ...points[k], x: points[k].x + (i - (keys.length - 1) / 2) * SHOULDER_ROOM }; });
  }
  return points;
}

/** The way a figure faces, as a yaw about +y (0 is towards the house). */
export function facingYaw(key, stage, points) {
  const facing = stage.facing[key];
  if (facing?.away) return Math.PI;
  const them = facing && points[facing.toward];
  if (!them) return 0;
  const me = points[key];
  return Math.atan2(them.x - me.x, them.z - me.z);
}

/**
 * Each shot as the height of frame it holds and the point it centres on, from
 * the figure's own proportions: an extreme close shot is the eyes and brow, a
 * close shot head and shoulders (chin to crown, with room above), a medium shot waist up, an angle the medium swung
 * off-axis, and an insert a look down at a spot on the floor. `elevation` is
 * how far above the subject the lens sits (radians): near eye level for
 * people, steeply down for an insert, up in the house for anything wide.
 */
const SHOTS = {
  extreme: { frame: 0.28, at: FIGURE.eye, elevation: 0.02 },
  // Eyes on the upper third of the frame: centre a sixth of the frame below them.
  close: { frame: 0.55, at: FIGURE.eye - 0.55 / 6, elevation: 0.03 },
  medium: { frame: 0.95, at: (FIGURE.waist + FIGURE.height) / 2 + 0.05, elevation: 0.06 },
  angle: { frame: 0.95, at: (FIGURE.waist + FIGURE.height) / 2 + 0.05, elevation: 0.1, azimuth: 0.6 },
  insert: { frame: 1.4, at: 0, elevation: 1.0 },
  areaWide: { frame: 2.6, at: 1.0, elevation: 0.22 },
};

const WIDE = { width: STAGE.width * 0.92, at: 0.9, elevation: 0.3 };

const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });

// A point `distance` from `target`, raised by `elevation` and swung round by
// `azimuth` (both radians) from straight out in the house.
function orbit(target, distance, elevation, azimuth = 0) {
  return add(target, {
    x: distance * Math.cos(elevation) * Math.sin(azimuth),
    y: distance * Math.sin(elevation),
    z: distance * Math.cos(elevation) * Math.cos(azimuth),
  });
}

/** How far back a lens must stand to hold `height` of frame, and `width` too. */
function distanceFor({ height = 0, width = 0 }, { fov, aspect }) {
  const half = Math.tan((fov * Math.PI) / 360);
  return Math.max(height / 2 / half, width / 2 / (half * aspect));
}

/**
 * The camera's position and the point it looks at for a framing, worked from
 * the lens: every shot holds its height of frame (and enough width for a
 * figure, on a narrow screen) whatever the viewport.
 * @param {import('../../stage.js').Camera | { shot: 'medium', subject: string, area: null }} camera
 * @param {import('../../stage.js').Stage} stage
 * @param {{ fov: number, aspect: number }} lens  fov is vertical, in degrees
 * @returns {{ position: {x,y,z}, target: {x,y,z} }}
 */
export function poseFor(camera, stage, lens) {
  const points = layout(stage);
  const figure = camera.subject && points[camera.subject];

  if (camera.shot === 'pan') {
    // A pan turns the camera where it stands, onto the new subject.
    const { position } = poseFor(camera.from, stage, lens);
    const target = figure ? { x: figure.x, y: FIGURE.chin, z: figure.z }
      : camera.area ? { ...xz(areaPoint(camera.area)), y: SHOTS.areaWide.at } : { x: 0, y: WIDE.at, z: 0 };
    return { position, target };
  }

  if (camera.shot === 'pov' && figure) {
    const eye = { x: figure.x, y: FIGURE.eye, z: figure.z };
    const yaw = facingYaw(camera.subject, stage, points);
    return { position: eye, target: add(eye, { x: Math.sin(yaw), y: -0.05, z: Math.cos(yaw) }) };
  }

  if (figure) {
    const shot = SHOTS[camera.shot === 'insert' || camera.shot === 'pov' ? 'close' : camera.shot] ?? SHOTS.areaWide;
    const target = { x: figure.x, y: shot.at, z: figure.z };
    // An angle swings off-axis towards the outside of the stage, so it looks in.
    const azimuth = (shot.azimuth ?? 0) * (figure.x > 0 ? 1 : -1);
    const distance = distanceFor({ height: shot.frame, width: shot.frame * 0.75 }, lens);
    return { position: orbit(target, distance, shot.elevation, azimuth), target };
  }

  if (camera.area) {
    const shot = { insert: SHOTS.insert, close: SHOTS.insert, extreme: SHOTS.insert, angle: { ...SHOTS.areaWide, azimuth: 0.6 } }[camera.shot] ?? SHOTS.areaWide;
    const point = areaPoint(camera.area);
    const target = { x: point.x, y: shot.at, z: point.z };
    const distance = distanceFor({ height: shot.frame, width: shot.frame }, lens);
    return { position: orbit(target, distance, shot.elevation, (shot.azimuth ?? 0) * (point.x > 0 ? 1 : -1)), target };
  }

  // The whole stage, from up in the house. The downstage edge is the widest
  // thing in view and the nearest, so it sets the distance: it must sit far
  // enough down the line of sight to hold the stage's width, and it lies
  // (depth / 2)·cos(elevation) nearer the lens than the centre does.
  const target = { x: 0, y: WIDE.at, z: 0 };
  const edge = distanceFor({ width: WIDE.width, height: STAGE.depth * Math.sin(WIDE.elevation) + FIGURE.height }, lens);
  return { position: orbit(target, edge + (STAGE.depth / 2) * Math.cos(WIDE.elevation), WIDE.elevation), target };
}

const xz = p => ({ x: p.x, z: p.z });
