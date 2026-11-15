import { TestBed } from '@angular/core/testing';
import { EXAMPLES } from '../examples/examples';
import { ScriptStore } from '../stage/script.store';
import { CLAUDE_FETCH } from './claude';
import { ConversationStore, MAX_REQUESTS_PER_TURN } from './conversation.store';
import {
  type ToolCall,
  errorResponse,
  inputJsonDelta,
  messageEnd,
  messageStart,
  textBlock,
  textBlockStart,
  textDelta,
  thinkingBlock,
  toolUseBlock,
  toolUseBlockStart,
} from './sse';

const SCENE = `Title: Test

INT. ROOM - DAY

ANA
Hello.

BEN
Hi.
`;

const sseResponse = (body: ReadableStream<Uint8Array> | string) =>
  new Response(body, { headers: { 'content-type': 'text/event-stream' } });

/** A whole response: the blocks in order, then the stop reason. */
const reply = (blocks: string[], stopReason = 'end_turn') => () =>
  sseResponse(messageStart() + blocks.join('') + messageEnd(stopReason));

const tool = (id: string, name: string, input: object): ToolCall => ({ id, name, input });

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
  return { store: TestBed.inject(ConversationStore), scripts: TestBed.inject(ScriptStore), sent };
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
async function until(check: () => boolean) {
  for (let i = 0; i < 200 && !check(); i++) await settle();
  expect(check()).toBe(true);
}

const last = (store: ConversationStore) => store.turns().at(-1)!;
const textOf = (store: ConversationStore) =>
  last(store).parts.flatMap(p => (p.kind === 'text' ? [p.text] : [])).join('');
const steps = (store: ConversationStore) =>
  last(store).parts.flatMap(p => (p.kind === 'tool' ? [[p.name, p.status]] : []));

/** The first turn carries the staged script, since the agent hasn't seen it. */
const firstTurn = (text: string, version = 1, script = EXAMPLES[0].source) => ({
  role: 'user',
  content: [
    { type: 'text', text: `The scene on stage now:\n<current_script version="${version}">\n${script}\n</current_script>` },
    { type: 'text', text },
  ],
});

describe('ConversationStore', () => {
  describe('talking', () => {
    it('streams a reply and announces it whole when done', async () => {
      const { store, sent } = setup([reply([textBlockStart() + textDelta('Two figures ') + textDelta('meet.')])]);
      store.send('  Stage a meeting.  ');
      expect(store.busy()).toBe(true);
      expect(store.announcement()).toBe('Claude is replying.');
      await until(() => !store.busy());

      expect(last(store)).toMatchObject({ text: 'Stage a meeting.', status: 'complete' });
      expect(textOf(store)).toBe('Two figures meet.');
      expect(store.announcement()).toBe('Two figures meet.');
      expect(sent[0].messages).toEqual([firstTurn('Stage a meeting.')]);
    });

    it('sends the script only when the agent has not seen that version', async () => {
      const { store, sent } = setup([reply([textBlock('One.')]), reply([textBlock('Two.')])]);
      store.send('First.');
      await until(() => !store.busy());
      store.send('Second.');
      await until(() => !store.busy());
      expect(sent[1].messages.at(-1)).toEqual({ role: 'user', content: 'Second.' });
    });

    it('Stop keeps what arrived, marks it stopped, and sends it back as text', async () => {
      const live = openStream();
      const { store, sent } = setup([live.respond, reply([textBlock('Sure.')])]);
      store.send('Go.');
      live.push(messageStart() + textBlockStart() + textDelta('Half a'));
      await until(() => textOf(store) === 'Half a');

      store.stop();
      await until(() => !store.busy());
      expect(last(store).status).toBe('stopped');
      expect(store.announcement()).toBe('Stopped.');

      store.send('Finish it.');
      await until(() => !store.busy());
      expect(sent[1].messages).toEqual([
        firstTurn('Go.'),
        { role: 'assistant', content: 'Half a' },
        { role: 'user', content: 'Finish it.' },
      ]);
    });

    it('Stop pressed before the request goes out still stops the turn', async () => {
      const { store, sent } = setup([reply([textBlock('Too late.')])]);
      store.send('Go.');
      store.stop();
      await until(() => !store.busy());
      expect(last(store)).toMatchObject({ parts: [], status: 'stopped' });
      expect(sent).toHaveLength(0);
    });

    it('explains a rate limit, then Retry asks again', async () => {
      const limited = () => errorResponse(429, 'rate_limit_error', 'slow down', { 'retry-after': '60' });
      const { store, sent } = setup([limited, reply([textBlock('Here.')])]);
      store.send('Hello.');
      await until(() => !store.busy());
      expect(last(store)).toMatchObject({ status: 'error', error: 'Too many requests. Try again in a minute.' });
      expect(store.canRetry()).toBe(true);

      store.retry();
      await until(() => !store.busy());
      expect(store.turns().map(t => t.status)).toEqual(['complete']);
      expect(sent[1].messages).toEqual([firstTurn('Hello.')]);
    });

    it('tells overloaded apart from other server errors', async () => {
      const failing = (status: number) => () => errorResponse(status, 'api_error', 'x');
      const { store } = setup([failing(529), failing(500)]);
      store.send('One.');
      await until(() => !store.busy());
      expect(last(store).error).toBe('Claude is busy right now. Retry in a moment.');
      store.send('Two.');
      await until(() => !store.busy());
      expect(last(store).error).toBe("Claude couldn't answer just now. Retry in a moment.");
    });

    it('says the connection dropped when the network fails', async () => {
      const { store } = setup([
        () => {
          throw new TypeError('Failed to fetch');
        },
      ]);
      store.send('Hello.');
      await until(() => !store.busy());
      expect(last(store).error).toBe('The connection dropped. Retry to send it again.');
    });

    it('treats a refusal as a failed turn, sent later only as what the person said', async () => {
      const { store, sent } = setup([reply([textBlock('No.')], 'refusal'), reply([textBlock('Ok.')])]);
      store.send('Something.');
      await until(() => !store.busy());
      expect(last(store)).toMatchObject({ status: 'error', error: 'Claude declined to answer this one.' });

      store.send('Something else.');
      await until(() => !store.busy());
      expect(sent[1].messages).toEqual([firstTurn('Something.'), { role: 'user', content: 'Something else.' }]);
    });

    it('ignores blank input and a second send while a reply is streaming', async () => {
      const live = openStream();
      const { store, sent } = setup([live.respond]);
      store.send('   ');
      expect(store.turns()).toEqual([]);
      store.send('First.');
      store.send('Second.');
      expect(store.turns().map(t => t.text)).toEqual(['First.']);
      await until(() => sent.length === 1);
      store.stop();
      await until(() => !store.busy());
      expect(sent).toHaveLength(1);
    });
  });

  describe('acting', () => {
    const validate = tool('toolu_1', 'validate_script', { script: SCENE });
    const preview = tool('toolu_2', 'preview_script', { script: SCENE });
    const apply = tool('toolu_3', 'apply_script', { script: SCENE, summary: 'Ana and Ben say hello.' });

    /** Validate, preview and apply, each its own response, as the prompt asks. */
    const loop = (closing: string) => [
      reply([thinkingBlock('Draft first.', 'sig-1'), textBlock("I'll check a draft.", 1), toolUseBlock(validate, 2)], 'tool_use'),
      reply([toolUseBlock(preview, 0)], 'tool_use'),
      reply([toolUseBlock(apply, 0)], 'tool_use'),
      reply([textBlock(closing)]),
    ];

    it('runs the loop to an approval, applies, and sends each message back whole', async () => {
      const { store, scripts, sent } = setup(loop('Applied.'));
      store.send('Write a scene.');
      await until(() => store.pendingApproval() !== null);

      expect(store.pendingApproval()).toEqual({ toolUseId: 'toolu_3', script: SCENE, summary: 'Ana and Ben say hello.' });
      expect(steps(store)).toEqual([
        ['validate_script', 'done'],
        ['preview_script', 'done'],
        ['apply_script', 'awaiting-approval'],
      ]);
      expect(scripts.preview()).toBe(SCENE);
      expect(store.busy()).toBe(true);
      expect(store.announcement()).toBe('Waiting for your approval.');

      store.approve();
      await until(() => !store.busy());
      expect(last(store).status).toBe('complete');
      expect(scripts.staged()).toMatchObject({ number: 2, script: SCENE });
      expect(scripts.preview()).toBeNull();
      expect(store.pendingApproval()).toBeNull();
      expect(textOf(store)).toBe("I'll check a draft.Applied.");
      expect(store.announcement()).toBe("I'll check a draft.\n\nApplied.");

      // The thinking block goes back exactly as it came, signature and all,
      // and each tool result answers its call by id.
      expect(sent[1].messages.slice(1)).toEqual([
        {
          role: 'assistant',
          content: [
            { type: 'thinking', thinking: 'Draft first.', signature: 'sig-1' },
            { type: 'text', text: "I'll check a draft." },
            { type: 'tool_use', id: 'toolu_1', name: 'validate_script', input: { script: SCENE } },
          ],
        },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'ok: 2 figures, 4 beats.' }] },
      ]);
      expect(sent[3].messages.at(-1)).toEqual({
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'toolu_3', content: 'Applied as version 2.' }],
      });
      expect(sent).toHaveLength(4);
    });

    it('a completed turn that applied a version tells the agent, so the next turn sends no script', async () => {
      const { store, sent } = setup([...loop('Applied.'), reply([textBlock('Sure.')])]);
      store.send('Write a scene.');
      await until(() => store.pendingApproval() !== null);
      store.approve();
      await until(() => !store.busy());
      store.send('Thanks.');
      await until(() => !store.busy());
      expect(sent[4].messages.at(-1)).toEqual({ role: 'user', content: 'Thanks.' });
    });

    it('sends the staged script again after the person steps back a version', async () => {
      const { store, scripts, sent } = setup([...loop('Applied.'), reply([textBlock('Sure.')])]);
      store.send('Write a scene.');
      await until(() => store.pendingApproval() !== null);
      store.approve();
      await until(() => !store.busy());
      scripts.restore(1);
      store.send('Hm.');
      await until(() => !store.busy());
      expect(sent[4].messages.at(-1)).toEqual(firstTurn('Hm.'));
    });

    it("sends a rejection's reason back, and applies nothing", async () => {
      const { store, scripts, sent } = setup(loop('Understood.'));
      store.send('Write a scene.');
      await until(() => store.pendingApproval() !== null);
      store.reject('Too polite.');
      await until(() => !store.busy());
      expect(scripts.staged().number).toBe(1);
      expect(scripts.preview()).toBeNull();
      expect(sent[3].messages.at(-1).content[0].content).toBe('Rejected by the person.\n<reason>\nToo polite.\n</reason>');
      expect(steps(store).at(-1)).toEqual(['apply_script', 'done']);
    });

    it('Stop at the approval counts as no, and leaves a history with no unanswered call', async () => {
      const { store, scripts, sent } = setup([...loop('unused'), reply([textBlock('Ok.')])]);
      store.send('Write a scene.');
      await until(() => store.pendingApproval() !== null);
      store.stop();
      await until(() => !store.busy());

      expect(last(store).status).toBe('stopped');
      expect(store.pendingApproval()).toBeNull();
      expect(steps(store).at(-1)).toEqual(['apply_script', 'stopped']);
      expect(scripts.staged().number).toBe(1);
      expect(scripts.preview()).toBeNull();

      store.send('Never mind.');
      await until(() => sent.length === 4);
      expect(sent[3].messages).toEqual([
        firstTurn('Write a scene.'),
        { role: 'assistant', content: "I'll check a draft." },
        { role: 'user', content: 'Never mind.' },
      ]);
    });

    it("announces each step's outcome in a short phrase, never the script", async () => {
      const live = openStream();
      const [first] = loop('');
      const { store } = setup([first, live.respond]);
      store.send('Write a scene.');
      await until(() => store.announcement() === 'Valid: 2 figures, 4 beats.');
      store.stop();
      await until(() => !store.busy());
    });

    it('Stop while a tool call is still being written marks the step stopped', async () => {
      const live = openStream();
      const { store } = setup([live.respond]);
      store.send('Write a scene.');
      live.push(messageStart() + toolUseBlockStart(validate, 0) + inputJsonDelta('{"script":"INT.', 0));
      await until(() => steps(store).length === 1);
      expect(steps(store)).toEqual([['validate_script', 'writing']]);
      store.stop();
      await until(() => !store.busy());
      expect(steps(store)).toEqual([['validate_script', 'stopped']]);
    });

    it('a version applied in a turn that was then stopped is sent with the next turn', async () => {
      const live = openStream();
      const [first, second, third] = loop('');
      const { store, sent } = setup([first, second, third, live.respond, reply([textBlock('Ok.')])]);
      store.send('Write a scene.');
      await until(() => store.pendingApproval() !== null);
      store.approve();
      await until(() => sent.length === 4);
      store.stop();
      await until(() => !store.busy());

      store.send('And now?');
      await until(() => !store.busy());
      expect(sent[4].messages.at(-1)).toEqual(firstTurn('And now?', 2, SCENE));
    });

    it('Retry after a failure that came after an apply sends the version that was applied', async () => {
      const [first, second, third] = loop('');
      const { store, sent } = setup([first, second, third, () => errorResponse(529, 'overloaded_error', 'x'), reply([textBlock('Ok.')])]);
      store.send('Write a scene.');
      await until(() => store.pendingApproval() !== null);
      store.approve();
      await until(() => !store.busy());
      expect(store.canRetry()).toBe(true);
      store.retry();
      await until(() => !store.busy());
      expect(sent[4].messages).toEqual([firstTurn('Write a scene.', 2, SCENE)]);
    });

    it(`fails the turn after ${MAX_REQUESTS_PER_TURN} requests`, async () => {
      const again = (i: number) => reply([toolUseBlock(tool(`toolu_${i}`, 'list_examples', {}), 0)], 'tool_use');
      const { store, sent } = setup(Array.from({ length: MAX_REQUESTS_PER_TURN }, (_, i) => again(i)));
      store.send('Loop forever.');
      await until(() => !store.busy());
      expect(sent).toHaveLength(MAX_REQUESTS_PER_TURN);
      expect(last(store)).toMatchObject({
        status: 'error',
        error: 'This took more steps than the demo allows. Try a smaller change.',
      });
    });

    it('fails a cut-off reply rather than run a half-written tool call', async () => {
      const { store, scripts } = setup([
        () => sseResponse(messageStart() + toolUseBlockStart(preview, 0) + inputJsonDelta('{"script":"INT', 0) + messageEnd('max_tokens')),
      ]);
      store.send('Write a long scene.');
      await until(() => !store.busy());
      expect(last(store).error).toMatch(/cut off/);
      expect(scripts.preview()).toBeNull();
    });

    it('Retry after a failure mid-loop starts the turn again from the top', async () => {
      const [first] = loop('');
      const { store, sent } = setup([first, () => errorResponse(529, 'overloaded_error', 'x'), reply([textBlock('Again.')])]);
      store.send('Write a scene.');
      await until(() => !store.busy());
      expect(steps(store)).toEqual([['validate_script', 'done']]);
      store.retry();
      await until(() => !store.busy());
      expect(last(store).parts).toEqual([{ kind: 'text', text: 'Again.' }]);
      expect(sent[2].messages).toEqual([firstTurn('Write a scene.')]);
    });
  });
});
