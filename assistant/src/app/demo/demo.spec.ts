import { TestBed } from '@angular/core/testing';
import { compileFountainScript } from 'bardjs';
import { SUGGESTED_PROMPTS } from '../chat/suggestions';
import { CLAUDE_FETCH } from '../conversation/claude';
import { ConversationStore } from '../conversation/conversation.store';
import { ScriptStore } from '../stage/script.store';
import { chunk, createDemoFetch } from './demo-fetch';
import { UMBRELLA_FIRST_DRAFT, UMBRELLA_SCENE, UMBRELLA_SUMMARY, demoReplyFor } from './replies';

const ask = (text: string) => demoReplyFor([{ role: 'user', content: text }]);
const textOf = (text: string) => {
  const reply = ask(text);
  return reply.kind === 'message' ? reply.blocks.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('') : '';
};
const fallback = textOf('no rule matches this');

describe('demo replies', () => {
  it('has a scripted answer for every suggested prompt, none of them the fallback', () => {
    for (const prompt of SUGGESTED_PROMPTS) {
      expect(ask(prompt).kind, prompt).toBe('message');
      expect(textOf(prompt), prompt).not.toBe(fallback);
    }
  });

  it('offers every suggested prompt in the fallback', () => {
    for (const prompt of SUGGESTED_PROMPTS) expect(fallback).toContain(prompt);
  });

  it('answers the person, not the script sent with their message', () => {
    const reply = demoReplyFor([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'The scene on stage now:\n<current_script version="1">\nWhat can bard.js include?\n</current_script>' },
          { type: 'text', text: 'hello' },
        ],
      },
    ]);
    expect(reply).toEqual(ask('hello'));
  });

  it("the loop's first draft really fails bard.js's parser, once, and the fix really passes", () => {
    const errors = (script: string) => compileFountainScript(script).diagnostics.filter(d => d.severity === 'error');
    expect(errors(UMBRELLA_FIRST_DRAFT).map(d => d.message)).toEqual(['Parenthetical (shivering) has no dialogue after it.']);
    expect(compileFountainScript(UMBRELLA_SCENE).diagnostics).toEqual([]);
  });

  it('stages any Fountain it shows in text: no parser errors in its code blocks', () => {
    const texts = [...SUGGESTED_PROMPTS, 'hello'].map(textOf);
    const blocks = texts.flatMap(text => [...text.matchAll(/```\n([\s\S]*?)```/g)].map(m => m[1]));
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(compileFountainScript(block).diagnostics.filter(d => d.severity === 'error'), block).toEqual([]);
    }
  });

  it('splits text into chunks that rejoin exactly', () => {
    for (const prompt of SUGGESTED_PROMPTS) expect(chunk(textOf(prompt)).join('')).toBe(textOf(prompt));
  });
});

describe('demo mode through the real store', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [{ provide: CLAUDE_FETCH, useValue: createDemoFetch({ chunkDelayMs: 0 }) }],
    });
    return { store: TestBed.inject(ConversationStore), scripts: TestBed.inject(ScriptStore) };
  }
  const settle = () => new Promise(resolve => setTimeout(resolve, 1));
  async function until(check: () => boolean) {
    for (let i = 0; i < 2000 && !check(); i++) await settle();
    expect(check()).toBe(true);
  }
  const lastReply = (store: ConversationStore) =>
    store.turns().at(-1)!.parts.flatMap(p => (p.kind === 'text' ? [p.text] : [])).join('');
  const steps = (store: ConversationStore) =>
    store.turns().at(-1)!.parts.flatMap(p => (p.kind === 'tool' && p.outcome ? [[p.name, p.outcome.content.split('\n')[0]]] : []));

  it('streams a whole scripted reply', async () => {
    const { store } = setup();
    store.send(SUGGESTED_PROMPTS[2]);
    await until(() => !store.busy());
    expect(store.turns().at(-1)?.status).toBe('complete');
    expect(lastReply(store)).toBe(textOf(SUGGESTED_PROMPTS[2]));
  });

  it('plays the whole agent loop: examples, a failed draft, the fix, a preview, and an approval', async () => {
    const { store, scripts } = setup();
    store.send(SUGGESTED_PROMPTS[0]);
    await until(() => store.pendingApproval() !== null);

    expect(steps(store)).toEqual([
      ['list_examples', expect.stringMatching(/^The Bridge: /)],
      ['validate_script', 'Not valid.'],
      ['validate_script', 'ok: 2 figures, 7 beats.'],
      ['preview_script', 'Previewing on stage: 2 figures, 7 beats.'],
    ]);
    expect(scripts.preview()).toBe(UMBRELLA_SCENE);
    expect(store.pendingApproval()).toMatchObject({ script: UMBRELLA_SCENE, summary: UMBRELLA_SUMMARY });

    store.approve();
    await until(() => !store.busy());
    expect(scripts.staged()).toMatchObject({ number: 2, script: UMBRELLA_SCENE, summary: UMBRELLA_SUMMARY });
    expect(lastReply(store)).toMatch(/It's on stage as version 2\./);
  });

  it('ends the loop by quoting the reason when the person rejects it', async () => {
    const { store, scripts } = setup();
    store.send(SUGGESTED_PROMPTS[0]);
    await until(() => store.pendingApproval() !== null);
    store.reject('Make it sunnier.');
    await until(() => !store.busy());
    expect(scripts.staged().number).toBe(1);
    expect(lastReply(store)).toMatch(/You said:\n\n> Make it sunnier\.\n\nTell me what to change/);
  });

  it('stops partway when asked, keeping what arrived', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: CLAUDE_FETCH, useValue: createDemoFetch({ chunkDelayMs: 5 }) }],
    });
    const store = TestBed.inject(ConversationStore);
    const full = textOf(SUGGESTED_PROMPTS[2]);
    store.send(SUGGESTED_PROMPTS[2]);
    await until(() => lastReply(store).length > 20);
    store.stop();
    await until(() => !store.busy());
    expect(store.turns().at(-1)?.status).toBe('stopped');
    expect(full.startsWith(lastReply(store))).toBe(true);
    expect(lastReply(store).length).toBeLessThan(full.length);
  });

  it('shows the error path on cue', async () => {
    const { store } = setup();
    store.send('Please simulate an error.');
    await until(() => !store.busy());
    expect(store.turns().at(-1)?.error).toBe('Too many requests. Try again in a minute.');
  });
});
