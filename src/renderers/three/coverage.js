// The default camera, when a scene gives none: bard.js's own starting rule,
// not film grammar. Every scene opens on a wide shot (the stage model's own
// opening); in a scene with no camera direction anywhere in it, each change of
// speaker cuts to a medium shot on whoever now speaks. A scene with even one
// camera direction is shot only as written, so the default never cuts away
// from a shot the writer chose.

/** Whether the writer gave this scene any camera direction at all. */
export function hasCameraDirections(scene) {
  return !!scene?.events?.some(e => e.type === 'camera');
}

/**
 * The framing to show for a stage.
 * @param {import('../../stage.js').Stage} stage
 * @param {boolean} written  the scene has camera directions of its own
 */
export function framingFor(stage, written) {
  if (written || !stage.speaker || !stage.cast.includes(stage.speaker)) return stage.camera;
  return { shot: 'medium', subject: stage.speaker, area: null };
}
