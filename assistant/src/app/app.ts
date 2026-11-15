import { Component, signal } from '@angular/core';
import { ChatPanel } from './chat/chat-panel';
import bridge from './theater/examples/bridge.fountain';
import { Theater } from './theater/theater';

@Component({
  selector: 'app-root',
  imports: [ChatPanel, Theater],
  template: `
    <header>
      <h1>bard.js Script Assistant</h1>
      <p>Describe a scene and Claude helps you stage it. A demo, with usage limits.</p>
    </header>
    <main>
      <app-chat-panel />
      <app-theater [script]="script()" />
    </main>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-rows: auto 1fr;
      height: 100dvh;
      max-width: 90rem;
      margin-inline: auto;
      padding: var(--space-4);
      gap: var(--space-4);
    }
    header h1 {
      margin: 0;
      font-size: 1.25rem;
    }
    header p {
      margin: 0;
      color: var(--text-muted);
    }
    main {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
      gap: var(--space-6);
      min-height: 0;
    }
    /* Phones: the stage on top at a fixed share of the screen, the chat below. */
    @media (max-width: 48rem) {
      :host {
        height: auto;
        min-height: 100dvh;
      }
      main {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto auto;
      }
      app-theater {
        order: -1;
        min-height: 55dvh;
      }
      app-chat-panel {
        min-height: 60dvh;
      }
    }
  `,
})
export class App {
  protected readonly script = signal(bridge);
}
