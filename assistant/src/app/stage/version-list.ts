import { Component, ElementRef, Injector, afterNextRender, inject, signal, viewChildren } from '@angular/core';
import { ScriptStore } from './script.store';

/**
 * Every applied version, newest last, with the staged one marked. Restoring
 * is a plain UI action: it re-stages that version without involving the
 * agent, which is shown the script again on the next turn.
 */
@Component({
  selector: 'app-version-list',
  template: `
    <details>
      <summary>Versions · {{ scripts.versions().length }}</summary>
      <ol>
        @for (version of scripts.versions(); track version.number) {
          @let staged = version.number === scripts.staged().number;
          <li #row tabindex="-1" [attr.data-version]="version.number" [attr.aria-current]="staged ? 'true' : null">
            <span class="text"><strong>Version {{ version.number }}</strong>: {{ version.summary }}</span>
            @if (staged) {
              <span class="staged">On stage</span>
            } @else {
              <button type="button" class="secondary" (click)="restore(version.number)">
                Restore<span class="visually-hidden"> version {{ version.number }}</span>
              </button>
            }
          </li>
        }
      </ol>
      <p class="visually-hidden" role="status">{{ status() }}</p>
    </details>
  `,
  styles: `
    summary {
      cursor: pointer;
      padding-block: var(--space-3);
      font-weight: 600;
    }
    ol {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
    li[aria-current] {
      border-color: var(--accent);
    }
    .staged {
      color: var(--text-muted);
    }
  `,
})
export class VersionList {
  protected readonly scripts = inject(ScriptStore);
  private readonly injector = inject(Injector);
  private readonly rows = viewChildren<ElementRef<HTMLElement>>('row');
  protected readonly status = signal('');

  /** Its button goes once it's staged, so focus moves to the row itself. */
  protected restore(number: number): void {
    this.scripts.restore(number);
    this.status.set(`Version ${number} is on stage.`);
    afterNextRender(
      () => this.rows().find(row => row.nativeElement.dataset['version'] === String(number))?.nativeElement.focus(),
      { injector: this.injector },
    );
  }
}
