import { Injectable, computed, signal } from '@angular/core';
import { EXAMPLES } from '../examples/examples';

export interface Version {
  /** Counts from 1, in the order versions were applied. */
  readonly number: number;
  readonly script: string;
  /** The agent's one-line summary of what changed. */
  readonly summary: string;
}

/**
 * The scene's history, as signals. Every apply adds a version; stepping back
 * only moves which one is staged, so nothing applied is ever lost, and an
 * apply made while an older version is staged still goes on the end. A
 * preview shows a draft over the staged version without touching either.
 *
 * Held in memory: a reload starts again from the example.
 */
@Injectable({ providedIn: 'root' })
export class ScriptStore {
  private readonly versionsState = signal<readonly Version[]>([
    { number: 1, script: EXAMPLES[0].source, summary: `The example scene, ${EXAMPLES[0].name}.` },
  ]);
  private readonly stagedNumber = signal(1);
  private readonly previewState = signal<string | null>(null);

  readonly versions = this.versionsState.asReadonly();
  readonly staged = computed(() => this.versionsState()[this.stagedNumber() - 1]);
  /** The draft on stage instead of the staged version, if any. */
  readonly preview = this.previewState.asReadonly();
  /** What the theater plays. */
  readonly showing = computed(() => this.previewState() ?? this.staged().script);

  apply(script: string, summary: string): number {
    const number = this.versionsState().length + 1;
    this.versionsState.update(versions => [...versions, { number, script, summary }]);
    this.stagedNumber.set(number);
    this.previewState.set(null);
    return number;
  }

  restore(number: number): void {
    if (number < 1 || number > this.versionsState().length) return;
    this.stagedNumber.set(number);
    this.previewState.set(null);
  }

  startPreview(script: string): void {
    this.previewState.set(script);
  }

  endPreview(): void {
    this.previewState.set(null);
  }
}
