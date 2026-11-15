import { Component, ElementRef, ViewEncapsulation, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { ConversationStore } from '../conversation/conversation.store';
import { ScriptStore } from '../stage/script.store';
import { ApprovalCard } from './approval-card';
import { MarkdownPipe } from './markdown.pipe';
import { SegmentsPipe } from './segments.pipe';
import { SUGGESTED_PROMPTS } from './suggestions';
import { ToolStep } from './tool-step';

@Component({
  selector: 'app-chat-panel',
  imports: [ApprovalCard, MarkdownPipe, SegmentsPipe, ToolStep],
  encapsulation: ViewEncapsulation.None,
  template: `
    <h2 class="visually-hidden">Conversation</h2>

    @if (store.turns().length) {
      <ol class="messages">
        @for (turn of store.turns(); track turn.id) {
          <li class="user">
            <span class="visually-hidden">You said:</span>
            <p>{{ turn.text }}</p>
          </li>
          <li class="assistant">
            <span class="visually-hidden">Claude said:</span>
            @for (segment of turn.parts | segments; track $index) {
              @if (segment.kind === 'text') {
                <div class="reply" [innerHTML]="segment.text | markdown"></div>
              } @else {
                <ul class="steps" aria-label="Steps">
                  @for (step of segment.steps; track step.id) {
                    <li><app-tool-step [part]="step" /></li>
                  }
                </ul>
              }
            }
            @if ($last && store.pendingApproval(); as approval) {
              <!-- Deferred: the card brings Signal Forms, which nothing else on
                   first paint needs. -->
              @defer (on immediate) {
                <app-approval-card
                  [request]="approval"
                  (apply)="decide(() => store.approve())"
                  (reject)="decide(() => store.reject($event))"
                  (previewAgain)="scripts.startPreview(approval.script)"
                />
              }
            }
            @switch (turn.status) {
              @case ('streaming') {
                @if (!turn.parts.length) {
                  <p class="note">Thinking…</p>
                }
              }
              @case ('stopped') {
                <p class="note">Stopped.</p>
              }
              @case ('error') {
                <p class="note error">{{ turn.error }}</p>
                @if ($last && store.canRetry()) {
                  <button type="button" class="secondary" (click)="store.retry()">Retry</button>
                }
              }
            }
          </li>
        }
      </ol>
    } @else {
      <div class="empty">
        <p id="suggestions-label">Describe a scene, or ask how bard.js stages one. Or start with:</p>
        <ul class="suggestions" aria-labelledby="suggestions-label">
          @for (prompt of suggestions; track prompt) {
            <li><button type="button" class="secondary" (click)="store.send(prompt)">{{ prompt }}</button></li>
          }
        </ul>
      </div>
    }

    <form (submit)="submit($event)">
      <label for="prompt" class="visually-hidden">Message Claude</label>
      <textarea
        #prompt
        id="prompt"
        rows="3"
        aria-describedby="prompt-hint"
        [value]="draft()"
        (input)="draft.set(prompt.value)"
        (keydown.enter)="onEnter($event)"
      ></textarea>
      <p id="prompt-hint" class="hint">Enter sends. Shift+Enter adds a line.</p>
      @if (store.busy()) {
        <button type="button" (click)="store.stop()">Stop</button>
      } @else {
        <button type="submit">Send</button>
      }
    </form>

    <div class="visually-hidden" aria-live="polite" aria-atomic="true">{{ store.announcement() }}</div>
  `,
  styles: `
    /* Unencapsulated so the rendered Markdown inside .reply can be styled;
       every rule is scoped under the component's own tag instead. */
    app-chat-panel {
      display: flex;
      flex-direction: column;
      min-height: 0;
      gap: var(--space-3);
    }
    app-chat-panel .messages {
      list-style: none;
      margin: 0;
      padding: 0;
      overflow-y: auto;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    app-chat-panel .messages > li {
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius);
      max-width: 90%;
      overflow-wrap: anywhere;
    }
    app-chat-panel li.user {
      align-self: end;
      background: var(--accent);
      color: var(--accent-text);
    }
    app-chat-panel li.assistant {
      align-self: start;
      background: var(--surface);
      border: 1px solid var(--border);
    }
    app-chat-panel :is(li > p, .reply p, .reply ul, .reply ol, .reply pre, .reply blockquote) {
      margin: 0 0 var(--space-2);
    }
    app-chat-panel .reply pre {
      font-family: var(--font-mono);
      overflow-x: auto;
    }
    app-chat-panel .reply a {
      color: var(--accent);
    }
    app-chat-panel .steps {
      list-style: none;
      margin: 0 0 var(--space-2);
      padding: 0;
    }
    app-chat-panel .note {
      color: var(--text-muted);
      font-style: italic;
    }
    app-chat-panel .note.error {
      color: var(--danger);
      font-style: normal;
    }
    app-chat-panel .empty {
      flex: 1;
      color: var(--text-muted);
    }
    app-chat-panel .empty p {
      margin: 0 0 var(--space-3);
    }
    app-chat-panel .suggestions {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      align-items: start;
      gap: var(--space-2);
    }
    app-chat-panel .suggestions button {
      text-align: start;
    }
    app-chat-panel form {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: var(--space-1) var(--space-2);
      align-items: end;
    }
    app-chat-panel textarea {
      font: inherit;
      color: var(--text);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: var(--space-2) var(--space-3);
      resize: vertical;
      min-height: var(--target);
    }
    app-chat-panel .hint {
      grid-column: 1;
      margin: 0;
      font-size: 0.8125rem;
      color: var(--text-muted);
    }
    app-chat-panel form > button {
      grid-column: 2;
      grid-row: 1;
    }
  `,
})
export class ChatPanel {
  protected readonly store = inject(ConversationStore);
  protected readonly scripts = inject(ScriptStore);
  protected readonly suggestions = SUGGESTED_PROMPTS;
  protected readonly draft = signal('');
  private readonly prompt = viewChild.required<ElementRef<HTMLTextAreaElement>>('prompt');

  constructor() {
    // preventScroll: on a phone the box sits below the stage, and the page
    // should open on the scene, not scrolled past it.
    afterNextRender(() => this.prompt().nativeElement.focus({ preventScroll: true }));
  }

  /** The card goes once it's answered, so focus goes back to the message box. */
  protected decide(answer: () => void): void {
    answer();
    this.prompt().nativeElement.focus();
  }

  protected onEnter(event: Event): void {
    const key = event as KeyboardEvent;
    // Shift+Enter is a new line, and Enter while an IME is composing confirms a character.
    if (key.shiftKey || key.isComposing) return;
    key.preventDefault();
    this.submit();
  }

  protected submit(event?: Event): void {
    event?.preventDefault();
    if (this.store.busy() || !this.draft().trim()) return;
    this.store.send(this.draft());
    this.draft.set('');
  }
}
