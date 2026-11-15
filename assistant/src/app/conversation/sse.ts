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

export function textBlockStart(index = 0): string {
  return event('content_block_start', { index, content_block: { type: 'text', text: '' } });
}

export function textDelta(text: string, index = 0): string {
  return event('content_block_delta', { index, delta: { type: 'text_delta', text } });
}

export function blockStop(index = 0): string {
  return event('content_block_stop', { index });
}

/** A whole text block at once. */
export function textBlock(text: string, index = 0): string {
  return textBlockStart(index) + textDelta(text, index) + blockStop(index);
}

/** A whole thinking block, signature included, as the model always sends one. */
export function thinkingBlock(thinking: string, signature: string, index = 0): string {
  return (
    event('content_block_start', { index, content_block: { type: 'thinking', thinking: '', signature: '' } }) +
    event('content_block_delta', { index, delta: { type: 'thinking_delta', thinking } }) +
    event('content_block_delta', { index, delta: { type: 'signature_delta', signature } }) +
    blockStop(index)
  );
}

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly input: object;
}

export function toolUseBlockStart({ id, name }: ToolCall, index: number): string {
  return event('content_block_start', { index, content_block: { type: 'tool_use', id, name, input: {} } });
}

export function inputJsonDelta(partialJson: string, index: number): string {
  return event('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: partialJson } });
}

/** A whole tool call at once: its input arrives as one JSON delta. */
export function toolUseBlock(call: ToolCall, index: number): string {
  return toolUseBlockStart(call, index) + inputJsonDelta(JSON.stringify(call.input), index) + blockStop(index);
}

export function messageEnd(stopReason = 'end_turn'): string {
  return (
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
