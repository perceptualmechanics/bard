import { Pipe, PipeTransform } from '@angular/core';
import type { ReplyPart } from '../conversation/conversation.store';

export type ToolPart = Extract<ReplyPart, { kind: 'tool' }>;
export type Segment = { readonly kind: 'text'; readonly text: string } | { readonly kind: 'steps'; readonly steps: ToolPart[] };

/** Consecutive tool steps become one list, so a screen reader hears how many there are. */
export function segments(parts: readonly ReplyPart[]): Segment[] {
  const out: Segment[] = [];
  for (const part of parts) {
    const previous = out.at(-1);
    if (part.kind === 'text') out.push(part);
    else if (previous?.kind === 'steps') previous.steps.push(part);
    else out.push({ kind: 'steps', steps: [part] });
  }
  return out;
}

@Pipe({ name: 'segments' })
export class SegmentsPipe implements PipeTransform {
  transform(parts: readonly ReplyPart[]): Segment[] {
    return segments(parts);
  }
}
