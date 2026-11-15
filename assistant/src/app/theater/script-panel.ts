import { Component, computed, input, signal } from '@angular/core';
import type { compileFountainScript } from 'bardjs';

type Diagnostic = ReturnType<typeof compileFountainScript>['diagnostics'][number];

/** "The Bridge" -> the-bridge.fountain. */
export function fountainFileName(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${slug || 'scene'}.fountain`;
}

@Component({
  selector: 'app-script-panel',
  template: `
    <details>
      <summary>
        Script
        @if (errors()) {
          <span class="count error">· {{ errors() }} {{ errors() === 1 ? 'error' : 'errors' }}</span>
        }
        @if (warnings()) {
          <span class="count">· {{ warnings() }} {{ warnings() === 1 ? 'warning' : 'warnings' }}</span>
        }
      </summary>

      @if (diagnostics().length) {
        <ul class="diagnostics" aria-label="Problems in the script">
          @for (problem of diagnostics(); track $index) {
            <li [class]="problem.severity">
              <strong>{{ problem.severity === 'error' ? 'Error' : 'Warning' }}</strong
              >@if (problem.line !== null) {, line {{ problem.line }}}: {{ problem.message }}
            </li>
          }
        </ul>
      }

      <!-- Focusable so the scroll region can be read and scrolled from the keyboard. -->
      <pre class="source" tabindex="0" role="region" aria-label="Script source"><code>@for (line of lines(); track $index) {<span class="line">{{ line }}</span>}</code></pre>

      <div class="actions">
        <button type="button" class="secondary" (click)="copy()">Copy</button>
        <button type="button" class="secondary" (click)="download()">Download</button>
        <span class="status" aria-live="polite">{{ status() }}</span>
      </div>
    </details>
  `,
  styles: `
    /* Left as display: list-item. Making a summary flex or grid can drop its
       disclosure role in some browsers; padding gives it the target size. */
    summary {
      cursor: pointer;
      padding-block: var(--space-3);
      font-weight: 600;
    }
    .count {
      font-weight: normal;
      color: var(--text-muted);
    }
    .count.error,
    .diagnostics .error strong {
      color: var(--danger);
    }
    .diagnostics {
      margin: 0 0 var(--space-3);
      padding-inline-start: var(--space-6);
    }
    .source {
      margin: 0;
      max-height: 18rem;
      overflow: auto;
      padding: var(--space-3);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      font-family: var(--font-mono);
      font-size: 0.875rem;
      counter-reset: line;
    }
    /* Numbered so a diagnostic's line can be found. Each line is a block,
       not a text newline, because templates don't keep whitespace. */
    .line {
      display: block;
      min-height: 1lh;
      white-space: pre-wrap;
    }
    .line::before {
      counter-increment: line;
      content: counter(line);
      display: inline-block;
      width: 3ch;
      margin-inline-end: 1.5ch;
      text-align: end;
      color: var(--text-muted);
      user-select: none;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin-block-start: var(--space-3);
    }
    .status {
      color: var(--text-muted);
    }
  `,
})
export class ScriptPanel {
  readonly source = input.required<string>();
  readonly diagnostics = input.required<readonly Diagnostic[]>();
  readonly title = input('');

  protected readonly lines = computed(() => this.source().replace(/\r\n?/g, '\n').split('\n'));
  protected readonly errors = computed(() => this.diagnostics().filter(d => d.severity === 'error').length);
  protected readonly warnings = computed(() => this.diagnostics().filter(d => d.severity === 'warning').length);
  protected readonly status = signal('');

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.source());
      this.status.set('Copied.');
    } catch {
      this.status.set("Couldn't copy. Select the text instead.");
    }
  }

  protected download(): void {
    const url = URL.createObjectURL(new Blob([this.source()], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fountainFileName(this.title());
    link.click();
    // Some browsers read the blob after click() returns, so it's released on
    // the next task rather than immediately.
    setTimeout(() => URL.revokeObjectURL(url));
  }
}
