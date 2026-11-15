import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';

/**
 * How the app reaches Claude: through the real network, to the Worker. The
 * demo build swaps this file for transport.demo.ts (angular.json), so
 * scripted replies never ship in the real build.
 */
export function provideTransport(): EnvironmentProviders {
  return makeEnvironmentProviders([]);
}
