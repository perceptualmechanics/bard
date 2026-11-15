import { blockStop, errorResponse, messageEnd, messageStart, textBlockStart, textDelta } from '../conversation/sse';
import { DEMO_BUILD_MARKER, demoReplyFor } from './replies';

/**
 * Close to a fast model's pace, and slow enough to see the reply stream in
 * and press Stop partway.
 */
const CHUNK_DELAY_MS = 35;

/** Each word with the space after it, plus any leading space, so the chunks rejoin exactly. */
export function chunk(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}

function lastUserText(body: string): string {
  const { messages } = JSON.parse(body) as { messages: { role: string; content: unknown }[] };
  const content = messages.at(-1)?.content;
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.map(block => (block as { text?: string }).text ?? '').join(' ') : '';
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

    const reply = demoReplyFor(lastUserText(String(init?.body)));
    if (reply.kind === 'rate-limit') {
      return errorResponse(429, 'rate_limit_error', 'Scripted rate limit (demo mode).', { 'retry-after': '60' });
    }

    const events = [messageStart() + textBlockStart(), ...chunk(reply.text).map(text => textDelta(text)), blockStop() + messageEnd()];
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
