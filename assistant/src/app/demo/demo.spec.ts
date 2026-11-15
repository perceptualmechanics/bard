import { TestBed } from '@angular/core/testing';
import { compileFountainScript } from 'bardjs';
import { SUGGESTED_PROMPTS } from '../chat/suggestions';
import { CLAUDE_FETCH } from '../conversation/claude';
import { ConversationStore } from '../conversation/conversation.store';
import { chunk, createDemoFetch } from './demo-fetch';
import { demoReplyFor } from './replies';

const fallback = demoReplyFor('no rule matches this');
const textOf = (message: string) => {
  const reply = demoReplyFor(message);
  return reply.kind === 'text' ? reply.text : '';
};
const scripted = [...SUGGESTED_PROMPTS, 'hello', 'no rule matches this'].map(textOf);

describe('demo replies', () => {
  it('has a scripted reply for every suggested prompt, none of them the fallback', () => {
    for (const prompt of SUGGESTED_PROMPTS) {
      const reply = demoReplyFor(prompt);
      expect(reply.kind, prompt).toBe('text');
      expect(reply, prompt).not.toBe(fallback);
    }
  });

  it('offers every suggested prompt in the fallback', () => {
    for (const prompt of SUGGESTED_PROMPTS) expect(textOf('?')).toContain(prompt);
  });

  it('stages any Fountain it shows: no parser errors in its code blocks', () => {
    const blocks = scripted.flatMap(text => [...text.matchAll(/```\n([\s\S]*?)```/g)].map(m => m[1]));
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(compileFountainScript(block).diagnostics.filter(d => d.severity === 'error'), block).toEqual([]);
    }
  });

  it('splits every reply into chunks that rejoin exactly', () => {
    for (const text of scripted) expect(chunk(text).join('')).toBe(text);
  });
});

describe('demo mode through the real store', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [{ provide: CLAUDE_FETCH, useValue: createDemoFetch({ chunkDelayMs: 1 }) }],
    });
    return TestBed.inject(ConversationStore);
  }
  const settle = () => new Promise(resolve => setTimeout(resolve, 5));
  async function until(check: () => boolean) {
    for (let i = 0; i < 400 && !check(); i++) await settle();
    expect(check()).toBe(true);
  }

  it('streams a whole scripted reply', async () => {
    const store = setup();
    store.send(SUGGESTED_PROMPTS[2]);
    await until(() => !store.busy());
    expect(store.messages().at(-1)).toMatchObject({ status: 'complete', text: textOf(SUGGESTED_PROMPTS[2]) });
  });

  it('stops partway when asked, keeping what arrived', async () => {
    const store = setup();
    const full = textOf(SUGGESTED_PROMPTS[0]);
    store.send(SUGGESTED_PROMPTS[0]);
    await until(() => (store.messages().at(-1)?.text.length ?? 0) > 20);
    store.stop();
    await until(() => !store.busy());
    const last = store.messages().at(-1)!;
    expect(last.status).toBe('stopped');
    expect(full.startsWith(last.text)).toBe(true);
    expect(last.text.length).toBeLessThan(full.length);
  });

  it('shows the error path on cue', async () => {
    const store = setup();
    store.send('Please simulate an error.');
    await until(() => !store.busy());
    expect(store.messages().at(-1)?.error).toBe('Too many requests. Try again in a minute.');
  });
});
