import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type ChatTurn, ConversationStore } from '../conversation/conversation.store';
import { ChatPanel } from './chat-panel';
import { SUGGESTED_PROMPTS } from './suggestions';

function stubStore() {
  const turns = signal<ChatTurn[]>([]);
  const sent: string[] = [];
  const store = {
    turns,
    busy: computed(() => turns().at(-1)?.status === 'streaming'),
    canRetry: computed(() => turns().at(-1)?.status === 'error'),
    pendingApproval: signal<{ toolUseId: string; script: string; summary: string } | null>(null),
    approve: vi.fn(),
    reject: vi.fn(),
    announcement: signal(''),
    send: (text: string) => sent.push(text),
    stop: vi.fn(),
    retry: vi.fn(),
  };
  return { store, turns, sent };
}

const textParts = (text: string) => (text ? [{ kind: 'text' as const, text }] : []);

async function render() {
  const stub = stubStore();
  TestBed.configureTestingModule({ providers: [{ provide: ConversationStore, useValue: stub.store }] });
  const fixture = TestBed.createComponent(ChatPanel);
  document.body.appendChild(fixture.nativeElement);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const textarea = el.querySelector('textarea')!;
  const type = async (text: string) => {
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const press = async (init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, ...init });
    textarea.dispatchEvent(event);
    await fixture.whenStable();
    return event;
  };
  return { ...stub, fixture, el, textarea, type, press };
}

describe('ChatPanel', () => {
  afterEach(() => document.body.replaceChildren());

  it('focuses the message box on load', async () => {
    const { textarea } = await render();
    expect(document.activeElement).toBe(textarea);
  });

  it('labels the message box and explains the keys', async () => {
    const { el, textarea } = await render();
    expect(el.querySelector(`label[for="${textarea.id}"]`)?.textContent).toBe('Message Claude');
    expect(document.getElementById(textarea.getAttribute('aria-describedby')!)?.textContent).toMatch(/Enter sends/);
  });

  it('Enter sends and clears; Shift+Enter and IME composition do not', async () => {
    const { sent, type, press, textarea } = await render();
    await type('First line');
    const shifted = await press({ shiftKey: true });
    expect(shifted.defaultPrevented).toBe(false);
    await press({ isComposing: true });
    expect(sent).toEqual([]);

    const plain = await press({});
    expect(plain.defaultPrevented).toBe(true);
    expect(sent).toEqual(['First line']);
    expect(textarea.value).toBe('');
  });

  it('shows Stop while a reply streams, and Retry only on the last failed turn', async () => {
    const { el, turns, fixture, store } = await render();
    turns.set([{ id: 0, text: 'Hi', parts: [], status: 'streaming' }]);
    await fixture.whenStable();
    const stop = [...el.querySelectorAll('button')].find(b => b.textContent === 'Stop')!;
    stop.click();
    expect(store.stop).toHaveBeenCalled();

    turns.set([{ id: 0, text: 'Hi', parts: [], status: 'error', error: 'The connection dropped.' }]);
    await fixture.whenStable();
    expect(el.textContent).toContain('The connection dropped.');
    [...el.querySelectorAll('button')].find(b => b.textContent === 'Retry')!.click();
    expect(store.retry).toHaveBeenCalled();
  });

  it('renders replies as sanitized Markdown, with the speaker named for screen readers', async () => {
    const { el, turns, fixture } = await render();
    turns.set([{ id: 0, text: '<b>raw</b>', parts: textParts('**Bold** [link](https://fountain.io)'), status: 'complete' }]);
    await fixture.whenStable();
    const [user, reply] = el.querySelectorAll('li');
    expect(user.querySelector('b')).toBeNull();
    expect(user.textContent).toContain('You said:');
    expect(reply.querySelector('strong')?.textContent).toBe('Bold');
    expect(reply.querySelector('a')?.getAttribute('href')).toBe('https://fountain.io');
    expect(reply.textContent).toContain('Claude said:');
  });

  it("keeps a code block focusable through Angular's own sanitizer", async () => {
    const { el, turns, fixture } = await render();
    turns.set([{ id: 0, text: 'Show me.', parts: textParts('```\nINT. BAR\n```'), status: 'complete' }]);
    await fixture.whenStable();
    expect(el.querySelector('.reply pre')?.getAttribute('tabindex')).toBe('0');
  });

  it('offers the suggested prompts as buttons that send, until the conversation starts', async () => {
    const { el, sent, turns, fixture } = await render();
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.suggestions button')];
    expect(buttons.map(b => b.textContent?.trim())).toEqual([...SUGGESTED_PROMPTS]);
    expect(el.querySelector('.suggestions')?.getAttribute('aria-labelledby')).toBe('suggestions-label');
    buttons[1].click();
    expect(sent).toEqual([SUGGESTED_PROMPTS[1]]);

    turns.set([{ id: 0, text: SUGGESTED_PROMPTS[1], parts: [], status: 'streaming' }]);
    await fixture.whenStable();
    expect(el.querySelector('.suggestions')).toBeNull();
  });

  it('does not promise that Claude can see the scene on stage', async () => {
    const { el } = await render();
    expect(el.textContent).not.toMatch(/on stage/i);
  });

  it('announces through one polite live region', async () => {
    const { el, store, fixture } = await render();
    store.announcement.set('Claude is replying.');
    await fixture.whenStable();
    const live = el.querySelectorAll('[aria-live]');
    expect(live.length).toBe(1);
    expect(live[0].getAttribute('aria-live')).toBe('polite');
    expect(live[0].textContent).toBe('Claude is replying.');
  });

  it('shows the approval card in the last reply, and returns focus to the message box after', async () => {
    const { el, turns, store, fixture, textarea } = await render();
    const tool = { kind: 'tool' as const, id: 'toolu_1', name: 'apply_script', input: {}, status: 'awaiting-approval' as const };
    turns.set([{ id: 0, text: 'Write it.', parts: [tool], status: 'streaming' }]);
    store.pendingApproval.set({ toolUseId: 'toolu_1', script: 'INT. ROOM\n\nA chair.', summary: 'Adds a chair.' });
    await fixture.whenStable();

    const card = el.querySelector('li.assistant app-approval-card')!;
    expect(card.textContent).toContain('Adds a chair.');
    const apply = [...card.querySelectorAll('button')].find(b => b.textContent === 'Apply')!;
    expect(document.activeElement).toBe(apply);
    apply.click();
    expect(store.approve).toHaveBeenCalled();
    expect(document.activeElement).toBe(textarea);
  });
});
