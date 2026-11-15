import { Component, computed, input } from '@angular/core';
import { stepLabel, stepSucceeded } from '../agent/steps';
import type { ToolPart } from './segments.pipe';

/**
 * One tool call as a row in the reply: a short label that updates as the
 * step runs, expanding to show exactly what went in and what came back.
 */
@Component({
  selector: 'app-tool-step',
  template: `
    <details>
      <summary>
        <span class="mark" [class]="mark()" aria-hidden="true">{{ symbol() }}</span>
        {{ label() }}
      </summary>
      <dl>
        @if (script(); as script) {
          <dt>Script</dt>
          <dd><pre tabindex="0" role="region" aria-label="Script">{{ script }}</pre></dd>
        }
        @if (summary(); as summary) {
          <dt>Summary</dt>
          <dd>{{ summary }}</dd>
        }
        @if (part().outcome; as outcome) {
          <dt>Result</dt>
          <dd><pre tabindex="0" role="region" aria-label="Result">{{ outcome.content }}</pre></dd>
        }
      </dl>
    </details>
  `,
  styles: `
    summary {
      cursor: pointer;
      padding-block: var(--space-1);
    }
    .mark {
      display: inline-block;
      width: 1.25em;
      text-align: center;
      color: var(--text-muted);
    }
    .mark.ok {
      color: var(--success);
    }
    .mark.problem {
      color: var(--danger);
    }
    dl {
      margin: var(--space-2) 0 0;
    }
    dt {
      font-weight: 600;
      font-size: 0.8125rem;
    }
    dd {
      margin: 0 0 var(--space-2);
    }
    pre {
      margin: 0;
      max-height: 12rem;
      overflow: auto;
      padding: var(--space-2);
      font-family: var(--font-mono);
      font-size: 0.8125rem;
      white-space: pre-wrap;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
  `,
})
export class ToolStep {
  readonly part = input.required<ToolPart>();

  protected readonly label = computed(() => {
    const { name, status, outcome } = this.part();
    return stepLabel(name, status, outcome?.result);
  });
  protected readonly mark = computed(() => {
    const outcome = this.part().outcome;
    if (!outcome) return 'pending';
    return stepSucceeded(outcome.result) ? 'ok' : 'problem';
  });
  // Decoration only: the label says the same in words.
  protected readonly symbol = computed(() => ({ pending: '•', ok: '✓', problem: '✕' })[this.mark()]);

  private readonly fields = computed(() => {
    const input = this.part().input;
    return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  });
  protected readonly script = computed(() => {
    const script = this.fields()['script'];
    return typeof script === 'string' ? script : '';
  });
  protected readonly summary = computed(() => {
    const summary = this.fields()['summary'];
    return typeof summary === 'string' ? summary : '';
  });
}
