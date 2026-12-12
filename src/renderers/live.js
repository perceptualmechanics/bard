// What a renderer's live region says: the part of a performance that a viewer
// sees and a listener would otherwise miss. Shared, so the renderers agree.

const names = new Intl.ListFormat('en');

/**
 * An event that is only seen, in words: the writer's own when it has them, a
 * plain sentence when it doesn't (a scene in the native format, or someone
 * entering to speak). Null for anything else. Camera directions are left out:
 * they change the picture, not the play.
 * @param {import('../compile.js').TimelineEvent} event
 * @param {(key: string) => string} nameOf
 * @returns {string|null}
 */
export function describe(event, nameOf) {
  switch (event.type) {
    case 'enter': case 'exit': {
      const verb = event.type + (event.keys.length === 1 ? 's' : '');
      return event.text ?? `${names.format(event.keys.map(nameOf))} ${verb}.`;
    }
    case 'mask': return event.text ?? `${nameOf(event.key)} puts on the ${event.mask} mask.`;
    case 'unmask': return event.text ?? `${nameOf(event.key)} removes the mask.`;
    case 'move': case 'turn': case 'light': return event.text ?? null;
    default: return null;
  }
}

/**
 * A scene's heading and its first event arrive in one step, and a screen
 * reader hears only what the region holds once the step is done. So the
 * heading stays in front of whatever else that step says.
 */
export class LiveRegion {
  constructor(el) {
    this.el = el;
    this.scene = null;
    this.heading = '';
  }

  /** A jump within a scene opens it again to redraw it, which is nothing to say. */
  openScene(scene) {
    if (scene === this.scene) return;
    this.scene = scene;
    this.heading = scene?.slug ? `Scene: ${scene.slug}.` : '';
    this.el.textContent = this.heading;
  }

  say(text) {
    this.el.textContent = this.heading ? `${this.heading} ${text}` : text;
  }

  /** The step is done: the next one speaks for itself. */
  settle() {
    this.heading = '';
  }
}
