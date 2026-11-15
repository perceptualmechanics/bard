/**
 * Server-sent events in the Messages API's documented stream shape, for
 * everything that has to stand in for the API: demo mode and the tests.
 * The production build never imports this.
 */

const event = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;

export function messageStart(): string {
  return event('message_start', {
    message: {
      id: 'msg_scripted', type: 'message', role: 'assistant', model: 'scripted', content: [],
      stop_reason: null, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 },
    },
  });
}

export function textBlockStart(): string {
  return event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
}

export function textDelta(text: string): string {
  return event('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
}

export function messageEnd(stopReason = 'end_turn'): string {
  return (
    event('content_block_stop', { index: 0 }) +
    event('message_delta', { delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 0 } }) +
    event('message_stop', {})
  );
}

/** An error body in the API's shape, which the SDK turns into its typed error. */
export function errorResponse(status: number, type: string, message: string, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify({ type: 'error', error: { type, message } }), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}
