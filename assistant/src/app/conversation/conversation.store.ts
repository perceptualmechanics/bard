import { Injectable, computed, inject, signal } from '@angular/core';
import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessageStream } from '@anthropic-ai/sdk/lib/BetaMessageStream';
import { MAX_TOKENS, MODEL } from '../../../shared/model';
import { CLAUDE_FETCH, createClaude } from './claude';

export type MessageStatus = 'streaming' | 'complete' | 'stopped' | 'error';

export interface ChatMessage {
  readonly id: number;
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly status: MessageStatus;
  /** Why an assistant turn failed, said plainly. */
  readonly error?: string;
}

type MessageParam = Anthropic.Beta.BetaMessageParam;

function textOf(content: readonly Anthropic.Beta.BetaContentBlock[]): string {
  return content.flatMap(block => (block.type === 'text' ? [block.text] : [])).join('');
}

/** What each failure means for the person, not for the HTTP layer. */
export function describeError(err: unknown): string {
  if (err instanceof Anthropic.RateLimitError) return 'Too many requests. Try again in a minute.';
  if (err instanceof Anthropic.APIConnectionError) return 'The connection dropped. Retry to send it again.';
  if (err instanceof Anthropic.APIError) {
    if (err.status === 413) return 'This conversation is too long for the demo. Reload the page to start over.';
    if (err.status !== undefined && err.status >= 500) return 'Claude is busy right now. Retry in a moment.';
  }
  return 'Something went wrong. Retry to send it again.';
}

/**
 * The conversation, as signals. A turn sends everything said so far (the
 * proxy holds no state), streams the reply into the last message, and ends
 * complete, stopped or failed. Stopped replies keep what arrived; failed ones
 * are left out of what's sent next, and Retry asks again.
 */
@Injectable({ providedIn: 'root' })
export class ConversationStore {
  private readonly claude = createClaude(inject(CLAUDE_FETCH));
  private readonly messagesState = signal<readonly ChatMessage[]>([]);
  private readonly announcementState = signal('');
  private stream: BetaMessageStream | null = null;
  private nextId = 0;

  readonly messages = this.messagesState.asReadonly();
  readonly busy = computed(() => this.messagesState().at(-1)?.status === 'streaming');
  readonly canRetry = computed(() => this.messagesState().at(-1)?.status === 'error');
  /**
   * For a polite live region: when a reply starts, then the reply whole once
   * it's done. Never token by token, which would talk over itself.
   */
  readonly announcement = this.announcementState.asReadonly();

  send(text: string): void {
    const trimmed = text.trim();
    if (!trimmed || this.busy()) return;
    this.append({ role: 'user', text: trimmed, status: 'complete' });
    void this.reply();
  }

  retry(): void {
    if (!this.canRetry()) return;
    this.messagesState.update(messages => messages.slice(0, -1));
    void this.reply();
  }

  stop(): void {
    this.stream?.abort();
  }

  private append(message: Omit<ChatMessage, 'id'>): number {
    const id = this.nextId++;
    this.messagesState.update(messages => [...messages, { ...message, id }]);
    return id;
  }

  private patch(id: number, change: Partial<ChatMessage>): void {
    this.messagesState.update(messages => messages.map(m => (m.id === id ? { ...m, ...change } : m)));
  }

  /** Everything said so far that the model should see: no failed or empty turns. */
  private history(): MessageParam[] {
    return this.messagesState()
      .filter(m => (m.status === 'complete' || m.status === 'stopped') && m.text)
      .map(m => ({ role: m.role, content: m.text }));
  }

  private async reply(): Promise<void> {
    const messages = this.history();
    const id = this.append({ role: 'assistant', text: '', status: 'streaming' });
    this.announcementState.set('Claude is replying.');

    // The Worker sets the real model and limits; the SDK requires these.
    const stream = this.claude.beta.messages.stream({ model: MODEL, max_tokens: MAX_TOKENS, messages });
    this.stream = stream;
    stream.on('streamEvent', (_event, snapshot) => this.patch(id, { text: textOf(snapshot.content) }));

    try {
      const final = await stream.finalMessage();
      const text = textOf(final.content);
      if (final.stop_reason === 'refusal') {
        const error = 'Claude declined to answer this one.';
        this.patch(id, { text, status: 'error', error });
        this.announcementState.set(error);
      } else {
        this.patch(id, { text, status: 'complete' });
        this.announcementState.set(text);
      }
    } catch (err) {
      if (stream.aborted) {
        this.patch(id, { status: 'stopped' });
        this.announcementState.set('Stopped.');
      } else {
        const error = describeError(err);
        this.patch(id, { status: 'error', error });
        this.announcementState.set(error);
      }
    } finally {
      if (this.stream === stream) this.stream = null;
    }
  }
}
