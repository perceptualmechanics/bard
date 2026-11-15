import { InjectionToken } from '@angular/core';
import Anthropic from '@anthropic-ai/sdk';
import { PROXY_BASE } from '../../../shared/model';

/** The fetch the client sends through. Tests swap in recorded streams. */
export const CLAUDE_FETCH = new InjectionToken<typeof fetch>('CLAUDE_FETCH', {
  factory: () => globalThis.fetch.bind(globalThis),
});

/**
 * The SDK, pointed at our own Worker. The key never reaches the page: the
 * Worker sets its own credentials and drops these, so the placeholder only
 * satisfies the SDK's constructor. dangerouslyAllowBrowser is safe for the
 * same reason. Retries are off because the page shows each failure and
 * offers Retry itself, rather than waiting silently.
 */
export function createClaude(fetchImpl: typeof fetch): Anthropic {
  return new Anthropic({
    baseURL: new URL(PROXY_BASE, location.origin).href,
    apiKey: 'held-by-the-proxy',
    dangerouslyAllowBrowser: true,
    maxRetries: 0,
    fetch: fetchImpl,
  });
}

