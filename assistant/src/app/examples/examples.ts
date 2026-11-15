import { compileFountainScript } from 'bardjs';
import audition from './audition.fountain';
import bridge from './bridge.fountain';
import twoRooms from './two-rooms.fountain';

export interface Example {
  readonly name: string;
  readonly description: string;
  readonly source: string;
}

/** Named by the scene's own title page, so the two can't disagree. */
function example(source: string, description: string): Example {
  const name = compileFountainScript(source).meta?.['title'];
  if (!name) throw new Error('Every example needs a Title: line.');
  return { name, description, source };
}

/**
 * The scenes `list_examples` hands the agent to learn the format from,
 * chosen so that between them they use everything the subset stages well.
 * The first is what the theater opens with.
 */
export const EXAMPLES: readonly Example[] = [
  example(bridge, 'Two figures meet on a bridge; one leaves. Dialogue with parentheticals.'),
  example(audition, 'Three figures in an empty theater. Action between lines, and a centered closing line.'),
  example(twoRooms, 'A phone call across two rooms: three scene headings, and a closing scene with no dialogue.'),
];
