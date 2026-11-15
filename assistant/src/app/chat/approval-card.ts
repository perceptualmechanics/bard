import { Component, ElementRef, Injector, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import { FormField, form, maxLength } from '@angular/forms/signals';
import type { ApprovalRequest } from '../agent/tools';

/**
 * Enough to say what was wrong, and short enough that a reason can't grow
 * the conversation past the proxy's body cap. The field sets it as the
 * textarea's maxlength.
 */
const MAX_REASON_LENGTH = 500;

/**
 * The agent asking to replace the current script. Nothing changes until the
 * person chooses. Focus moves to Apply when the card appears, so Enter
 * applies; Escape anywhere in the card starts a rejection, which asks for an
 * optional reason that goes back to the agent.
 */
@Component({
  selector: 'app-approval-card',
  imports: [FormField],
  template: `
    <section aria-labelledby="approval-title" (keydown.escape)="onEscape($event)">
      <h3 id="approval-title">Apply this change?</h3>
      <p class="summary">{{ request().summary }}</p>

      @if (!rejecting()) {
        <div class="actions">
          <button #applyButton type="button" (click)="apply.emit()">Apply</button>
          <button #rejectButton type="button" class="secondary" (click)="startRejecting()">Reject</button>
          <button type="button" class="secondary" (click)="previewAgain.emit()">Preview again</button>
        </div>
        <p class="hint">Enter applies. Escape rejects.</p>
      } @else {
        <form (submit)="sendRejection($event)">
          <label for="reject-reason">Why not? Optional; Claude reads it.</label>
          <textarea #reasonBox id="reject-reason" rows="2" [formField]="reasonForm.reason"></textarea>
          <div class="actions">
            <button type="submit">Reject</button>
            <button type="button" class="secondary" (click)="cancelRejecting()">Back</button>
          </div>
          <p class="hint">Escape goes back.</p>
        </form>
      }
    </section>
  `,
  styles: `
    section {
      margin-block-start: var(--space-2);
      padding: var(--space-3);
      border: 2px solid var(--accent);
      border-radius: var(--radius);
      background: var(--bg);
    }
    h3 {
      margin: 0 0 var(--space-1);
      font-size: 1rem;
    }
    .summary {
      margin: 0 0 var(--space-3);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    form {
      display: grid;
      gap: var(--space-2);
    }
    textarea {
      font: inherit;
      color: var(--text);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: var(--space-2) var(--space-3);
      resize: vertical;
      min-height: var(--target);
    }
    .hint {
      margin: var(--space-2) 0 0;
      font-size: 0.8125rem;
      color: var(--text-muted);
    }
  `,
})
export class ApprovalCard {
  readonly request = input.required<ApprovalRequest>();
  readonly apply = output();
  readonly reject = output<string>();
  readonly previewAgain = output();

  private readonly injector = inject(Injector);
  protected readonly rejecting = signal(false);
  private readonly reason = signal({ reason: '' });
  protected readonly reasonForm = form(this.reason, path => maxLength(path.reason, MAX_REASON_LENGTH));

  private readonly applyButton = viewChild<ElementRef<HTMLButtonElement>>('applyButton');
  private readonly rejectButton = viewChild<ElementRef<HTMLButtonElement>>('rejectButton');
  private readonly reasonBox = viewChild<ElementRef<HTMLTextAreaElement>>('reasonBox');

  constructor() {
    afterNextRender(() => this.applyButton()?.nativeElement.focus());
  }

  protected onEscape(event: Event): void {
    event.preventDefault();
    if (this.rejecting()) this.cancelRejecting();
    else this.startRejecting();
  }

  protected startRejecting(): void {
    this.rejecting.set(true);
    afterNextRender(() => this.reasonBox()?.nativeElement.focus(), { injector: this.injector });
  }

  protected cancelRejecting(): void {
    this.rejecting.set(false);
    afterNextRender(() => this.rejectButton()?.nativeElement.focus(), { injector: this.injector });
  }

  protected sendRejection(event: Event): void {
    event.preventDefault();
    this.reject.emit(this.reason().reason);
  }
}
