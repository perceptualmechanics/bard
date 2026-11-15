/**
 * The one place the model and its limits are named. The Worker sets these on
 * every request, whatever the page sends, and the evals read them here so a
 * pass rate is always tied to the model that earned it.
 */
export const MODEL = 'claude-sonnet-5-5';

/** Chat-speed replies. This model can't turn thinking off; effort is the dial. */
export const EFFORT = 'low';

/**
 * A cost cap, not a length target: a bard.js scene is a few hundred tokens,
 * and a reply that runs past this is the model rambling at the demo's expense.
 */
export const MAX_TOKENS = 8000;

/** On a safety-classifier refusal, the API retries on a fallback model it picks by category. */
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/** The browser's SDK base URL. The Worker answers `${PROXY_BASE}/v1/messages`. */
export const PROXY_BASE = '/api';
