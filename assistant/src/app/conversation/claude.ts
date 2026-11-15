import { InjectionToken } from '@angular/core';
import type Anthropic from '@anthropic-ai/sdk';
import { PROXY_BASE } from '../../../shared/model';

/** The fetch the client sends through. Tests and demo mode swap in scripted streams. */
export const CLAUDE_FETCH = new InjectionToken<typeof fetch>('CLAUDE_FETCH', {
  factory: () => globalThis.fetch.bind(globalThis),
});

/** True only in the demo build, where transport.demo.ts provides it. */
export const DEMO_MODE = new InjectionToken<boolean>('DEMO_MODE', { factory: () => false });

export type Sdk = typeof Anthropic;

export interface Claude {
  readonly client: Anthropic;
  /** The SDK's own error classes, for telling failures apart. */
  readonly sdk: Sdk;
}

/**
 * The SDK, pointed at our own Worker, loaded as its own chunk: it's most of
 * the app's weight and nothing needs it before the first message, so first
 * paint doesn't wait for it.
 *
 * The key never reaches the page. The Worker sets its own credentials and
 * drops these, so the placeholder only satisfies the SDK's constructor, and
 * dangerouslyAllowBrowser is safe for the same reason. Retries are off
 * because the page shows each failure and offers Retry itself, rather than
 * waiting silently.
 */
export async function loadClaude(fetchImpl: typeof fetch): Promise<Claude> {
  const { default: sdk } = await import('@anthropic-ai/sdk');
  const client = new sdk({
    baseURL: new URL(PROXY_BASE, location.origin).href,
    apiKey: 'held-by-the-proxy',
    dangerouslyAllowBrowser: true,
    maxRetries: 0,
    fetch: fetchImpl,
  });
  return { client, sdk };
}
