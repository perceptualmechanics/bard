import type Anthropic from '@anthropic-ai/sdk';
import {
  blockStop,
  errorResponse,
  inputJsonDelta,
  messageEnd,
  messageStart,
  textBlockStart,
  textDelta,
  toolUseBlockStart,
} from '../conversation/sse';
import { DEMO_BUILD_MARKER, type DemoBlock, demoReplyFor } from './replies';

/**
 * Close to a fast model's pace, and slow enough to see the reply stream in
 * and press Stop partway.
 */
const CHUNK_DELAY_MS = 35;

/**
 * A tool's input streams as JSON in pieces of this many characters, so the
 * step row shows "Writing a draft…" for about as long as a real one would.
 */
const INPUT_CHUNK_CHARS = 24;

/** Each word with the space after it, plus any leading space, so the chunks rejoin exactly. */
export function chunk(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}

/** Fixed-size pieces, which rejoin exactly. */
function pieces(text: string, size: number): string[] {
  return Array.from({ length: Math.ceil(text.length / size) }, (_, i) => text.slice(i * size, (i + 1) * size));
}

/** A block's events, one stream chunk each. */
function blockEvents(block: DemoBlock, index: number): string[] {
  if (block.type === 'text') {
    return [textBlockStart(index), ...chunk(block.text).map(text => textDelta(text, index)), blockStop(index)];
  }
  const json = JSON.stringify(block.input);
  return [
    toolUseBlockStart(block, index),
    ...pieces(json, INPUT_CHUNK_CHARS).map(piece => inputJsonDelta(piece, index)),
    blockStop(index),
  ];
}

/**
 * A fetch that answers the SDK the way the API would, from scripted replies.
 * Like a real fetch, it rejects if already aborted and errors the body if
 * aborted mid-stream, which is what makes Stop work.
 */
export function createDemoFetch({ chunkDelayMs = CHUNK_DELAY_MS } = {}): typeof fetch {
  return async (_input, init) => {
    const signal = init?.signal ?? undefined;
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    const { messages } = JSON.parse(String(init?.body)) as { messages: Anthropic.Beta.BetaMessageParam[] };
    const reply = demoReplyFor(messages);
    if (reply.kind === 'rate-limit') {
      return errorResponse(429, 'rate_limit_error', 'Scripted rate limit (demo mode).', { 'retry-after': '60' });
    }

    const events = [
      messageStart(),
      ...reply.blocks.flatMap((block, index) => blockEvents(block, index)),
      messageEnd(reply.stopReason),
    ];
    const encoder = new TextEncoder();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        let next = 0;
        const push = () => {
          if (next === events.length) {
            controller.close();
            return;
          }
          controller.enqueue(encoder.encode(events[next++]));
          timer = setTimeout(push, chunkDelayMs);
        };
        signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            controller.error(new DOMException('Aborted', 'AbortError'));
          },
          { once: true },
        );
        push();
      },
      cancel() {
        clearTimeout(timer);
      },
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream', 'x-demo': DEMO_BUILD_MARKER } });
  };
}
