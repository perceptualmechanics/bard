import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { createDemoFetch } from '../demo/demo-fetch';
import { CLAUDE_FETCH, DEMO_MODE } from './claude';

/** Demo mode: scripted replies in place of the network. See transport.ts. */
export function provideTransport(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: DEMO_MODE, useValue: true },
    { provide: CLAUDE_FETCH, useFactory: () => createDemoFetch() },
  ]);
}
