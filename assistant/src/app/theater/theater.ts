import { Component, ElementRef, afterRenderEffect, computed, input, output, signal, viewChild } from '@angular/core';
import { Player, compileFountainScript } from 'bardjs';
import { DomRenderer } from 'bardjs/renderers/dom';
import { castFrom } from './cast';
import { ScriptPanel } from './script-panel';

@Component({
  selector: 'app-theater',
  imports: [ScriptPanel],
  template: `
    <h2 class="visually-hidden">Theater</h2>
    <p class="summary">
      @if (title()) {
        <strong>{{ title() }}</strong> ·
      }
      {{ figures() }} {{ figures() === 1 ? 'figure' : 'figures' }}, {{ beats() }} beats
    </p>

    <!-- Always in the page, so screen readers hear it when a preview starts. -->
    <div class="preview-bar" role="status">
      @if (previewing()) {
        <p>Previewing a draft. The current version is unchanged.</p>
        <button type="button" class="secondary" (click)="backToCurrent()">Back to current</button>
      }
    </div>

    <!-- The renderer marks its stage aria-hidden and speaks each beat through
         its own polite live region, so this frame needs no label of its own. -->
    <div #stage class="stage"></div>

    <div class="controls" role="group" aria-label="Playback">
      <button type="button" (click)="step('prev')" [disabled]="beat() <= 1">Previous</button>
      <button #toggleButton type="button" (click)="toggle()">{{ playing() ? 'Pause' : 'Play' }}</button>
      <button type="button" (click)="step('next')" [disabled]="beat() >= beats()">Next</button>
      <button type="button" class="secondary" (click)="restart()">Restart</button>
      <span class="position">Beat {{ beat() }} of {{ beats() }}</span>
    </div>

    <app-script-panel [source]="script()" [diagnostics]="compiled().diagnostics" [title]="title()" />
    <ng-content />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      min-height: 0;
      /* Scrolls when the open script panel needs the room, rather than
         squeezing the stage. The padding keeps focus outlines (2px plus a
         2px offset) from being clipped by the scroll edge. */
      overflow-y: auto;
      padding: var(--space-1);
    }
    .summary {
      margin: 0;
      color: var(--text-muted);
    }
    /* Speech bubbles sit above the figures, outside the layout, so the stage
       can't grow to fit them. 22rem is the tallest beat of The Bridge at the
       renderer's largest sizes (21.5rem measured, padding included), where
       every speech fits on one bubble line. Each extra wrapped line needs
       about 1.27rem more (docs/engine-gaps.md). */
    .stage {
      flex: 1 0 auto;
      min-height: 22rem;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      gap: var(--space-4);
      padding: var(--space-6) var(--space-4);
      background: var(--stage-bg);
      color: var(--stage-fg);
      border-radius: var(--radius);
      overflow: hidden;
    }
    .preview-bar:not(:empty) {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2) var(--space-3);
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--accent);
      border-radius: var(--radius);
    }
    .preview-bar p {
      margin: 0;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    .position {
      margin-inline-start: auto;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class Theater {
  /** Fountain source. A new value re-stages from the first beat. */
  readonly script = input.required<string>();
  /** True while the script is an unapplied draft. */
  readonly previewing = input(false);
  readonly endPreview = output();

  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly toggleButton = viewChild.required<ElementRef<HTMLButtonElement>>('toggleButton');
  protected readonly compiled = computed(() => compileFountainScript(this.script()));
  private player: Player | null = null;

  protected readonly title = computed(() => this.compiled().meta?.['title'] ?? '');
  protected readonly figures = computed(() => Object.keys(this.compiled().castNames).length);
  protected readonly beats = computed(() => this.compiled().timeline.length);
  protected readonly beat = signal(0);
  protected readonly playing = signal(false);

  constructor() {
    afterRenderEffect(onCleanup => {
      const script = this.compiled();
      const player = new Player(script, new DomRenderer({ cast: castFrom(script.castNames) }), {
        onAdvance: ({ index }) => this.beat.set(index + 1),
        onEnd: () => this.playing.set(false),
      });
      player.mount(this.stage().nativeElement);
      // With reduced motion the scene waits on the first beat for the person
      // to step or press Play, instead of advancing on its own.
      player.restart(script, { autoplay: !matchMedia('(prefers-reduced-motion: reduce)').matches });
      this.player = player;
      this.playing.set(player.playing);
      onCleanup(() => {
        player.dispose();
        if (this.player === player) this.player = null;
      });
    });
  }

  /** The button goes with the bar, so focus moves to the playback controls. */
  protected backToCurrent(): void {
    this.endPreview.emit();
    this.toggleButton().nativeElement.focus();
  }

  protected toggle(): void {
    this.player?.toggle();
    this.playing.set(this.player?.playing ?? false);
  }

  protected step(direction: 'prev' | 'next'): void {
    this.player?.pause()[direction]();
    this.playing.set(false);
  }

  protected restart(): void {
    if (!this.player) return;
    this.player.restart(undefined, { autoplay: this.playing() });
    this.playing.set(this.player.playing);
  }
}
