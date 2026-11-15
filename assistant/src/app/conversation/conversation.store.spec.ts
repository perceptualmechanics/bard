import { TestBed } from '@angular/core/testing';
import { CLAUDE_FETCH } from './claude';
import { ConversationStore } from './conversation.store';

// Server-sent events in the Messages API's documented shape. Hand-written to
// match it; the live smoke test in step 2 is where a real stream is recorded.
const event = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const start = event('message_start', {
  message: {
    id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: [],
    stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 },
  },
});
const blockStart = event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
const delta = (text: string) => event('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
const end = (stop_reason = 'end_turn') =>
  event('content_block_stop', { index: 0 }) +
  event('message_delta', { delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 5 } }) +
  event('message_stop', {});

const sseResponse = (body: ReadableStream<Uint8Array> | string) =>
  new Response(body, { headers: { 'content-type': 'text/event-stream' } });

/**
 * A stream the test feeds by hand, so it can stop mid-reply. Like a real
 * fetch, aborting the request errors the body.
 */
function openStream() {
  const enc = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: c => void (controller = c) });
  return {
    respond: (init?: RequestInit) => {
      init?.signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')));
      return sseResponse(body);
    },
    push: (s: string) => controller.enqueue(enc.encode(s)),
  };
}

function setup(responses: Array<(init?: RequestInit) => Response | Promise<Response>>) {
  const sent: any[] = [];
  const fetchImpl = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    const next = responses.shift();
    if (!next) throw new Error('unexpected request');
    return next(init);
  }) as typeof fetch;
  TestBed.configureTestingModule({ providers: [{ provide: CLAUDE_FETCH, useValue: fetchImpl }] });
  return { store: TestBed.inject(ConversationStore), sent };
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await settle();
  expect(check()).toBe(true);
}

describe('ConversationStore', () => {
  it('streams a reply into the last message and announces it whole when done', async () => {
    const { store, sent } = setup([() => sseResponse(start + blockStart + delta('Two figures ') + delta('meet.') + end())]);
    store.send('  Stage a meeting.  ');
    expect(store.busy()).toBe(true);
    expect(store.announcement()).toBe('Claude is replying.');
    await until(() => !store.busy());

    expect(store.messages().map(m => [m.role, m.text, m.status])).toEqual([
      ['user', 'Stage a meeting.', 'complete'],
      ['assistant', 'Two figures meet.', 'complete'],
    ]);
    expect(store.announcement()).toBe('Two figures meet.');
    expect(sent[0].messages).toEqual([{ role: 'user', content: 'Stage a meeting.' }]);
  });

  it('Stop keeps what arrived, marks it stopped, and sends it back next turn', async () => {
    const live = openStream();
    const { store, sent } = setup([
      live.respond,
      () => sseResponse(start + blockStart + delta('Sure.') + end()),
    ]);
    store.send('Go.');
    live.push(start + blockStart + delta('Half a'));
    await until(() => store.messages().at(-1)?.text === 'Half a');

    store.stop();
    await until(() => !store.busy());
    expect(store.messages().at(-1)).toMatchObject({ text: 'Half a', status: 'stopped' });
    expect(store.announcement()).toBe('Stopped.');

    store.send('Finish it.');
    await until(() => !store.busy());
    expect(sent[1].messages).toEqual([
      { role: 'user', content: 'Go.' },
      { role: 'assistant', content: 'Half a' },
      { role: 'user', content: 'Finish it.' },
    ]);
  });

  it('Stop pressed before the request goes out still stops the turn', async () => {
    const { store, sent } = setup([() => sseResponse(start + blockStart + delta('Too late.') + end())]);
    store.send('Go.');
    store.stop();
    await until(() => !store.busy());
    expect(store.messages().at(-1)).toMatchObject({ text: '', status: 'stopped' });
    expect(sent).toHaveLength(0);
  });

  it('explains a rate limit, then Retry drops the failed turn and asks again', async () => {
    const limited = () =>
      new Response(JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': '60' },
      });
    const { store, sent } = setup([limited, () => sseResponse(start + blockStart + delta('Here.') + end())]);
    store.send('Hello.');
    await until(() => !store.busy());
    expect(store.messages().at(-1)).toMatchObject({ status: 'error', error: 'Too many requests. Try again in a minute.' });
    expect(store.canRetry()).toBe(true);

    store.retry();
    await until(() => !store.busy());
    expect(store.messages().map(m => m.status)).toEqual(['complete', 'complete']);
    expect(sent[1].messages).toEqual([{ role: 'user', content: 'Hello.' }]);
  });

  it('tells overloaded apart from other server errors', async () => {
    const failing = (status: number) => () =>
      new Response(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'x' } }), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    const { store } = setup([failing(529), failing(500)]);
    store.send('One.');
    await until(() => !store.busy());
    expect(store.messages().at(-1)?.error).toBe('Claude is busy right now. Retry in a moment.');
    store.send('Two.');
    await until(() => !store.busy());
    expect(store.messages().at(-1)?.error).toBe("Claude couldn't answer just now. Retry in a moment.");
  });

  it('says the connection dropped when the network fails', async () => {
    const { store } = setup([
      () => {
        throw new TypeError('Failed to fetch');
      },
    ]);
    store.send('Hello.');
    await until(() => !store.busy());
    expect(store.messages().at(-1)?.error).toBe('The connection dropped. Retry to send it again.');
  });

  it('treats a refusal as a failed turn, not a reply', async () => {
    const { store, sent } = setup([
      () => sseResponse(start + blockStart + end('refusal')),
      () => sseResponse(start + blockStart + delta('Ok.') + end()),
    ]);
    store.send('Something.');
    await until(() => !store.busy());
    expect(store.messages().at(-1)).toMatchObject({ status: 'error', error: 'Claude declined to answer this one.' });

    store.send('Something else.');
    await until(() => !store.busy());
    expect(sent[1].messages.map((m: any) => m.content)).toEqual(['Something.', 'Something else.']);
  });

  it('ignores blank input and a second send while a reply is streaming', async () => {
    const live = openStream();
    const { store, sent } = setup([live.respond]);
    store.send('   ');
    expect(store.messages()).toEqual([]);
    store.send('First.');
    store.send('Second.');
    expect(store.messages().map(m => m.text)).toEqual(['First.', '']);
    await until(() => sent.length === 1);
    store.stop();
    await until(() => !store.busy());
    expect(sent).toHaveLength(1);
  });
});
