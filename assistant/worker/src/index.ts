import Anthropic from '@anthropic-ai/sdk';
import systemPrompt from '../../prompts/system.v2.md';
import { EFFORT, FALLBACK_BETA, MAX_TOKENS, MODEL, PROXY_BASE } from '../../shared/model';
import { TOOLS } from '../../shared/tools';
import { MAX_BODY_BYTES } from './limits';

export interface Env {
  ANTHROPIC_API_KEY: string;
  RATE_LIMITER: RateLimit;
  /** Comma-separated origins allowed besides the Worker's own, for `ng serve` in development. */
  EXTRA_ORIGINS?: string;
}

const MESSAGES_PATH = `${PROXY_BASE}/v1/messages`;

/** The Rate Limiting binding's window, which is what a 429 asks the page to wait. */
const RATE_LIMIT_PERIOD_SECONDS = 60;

/**
 * Errors in the API's own shape, so the page's SDK raises the same typed
 * error for a refusal here as for one from Anthropic.
 */
function apiError(status: number, type: string, message: string, headers: HeadersInit = {}): Response {
  return Response.json({ type: 'error', error: { type, message } }, { status, headers });
}

function isMessageList(value: unknown): value is Anthropic.Beta.BetaMessageParam[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      m =>
        typeof m === 'object' &&
        m !== null &&
        (m.role === 'user' || m.role === 'assistant') &&
        (typeof m.content === 'string' || Array.isArray(m.content)),
    )
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // Static assets are served before the Worker runs; only /api reaches here.
    if (url.pathname !== MESSAGES_PATH) {
      return apiError(404, 'not_found_error', 'Not found.');
    }
    if (request.method !== 'POST') {
      return apiError(405, 'invalid_request_error', 'Use POST.', { Allow: 'POST' });
    }

    // Stops other sites from spending the key through visitors' browsers. A
    // script can forge Origin; the rate limit is what bounds that.
    const allowed = new Set([url.origin, ...(env.EXTRA_ORIGINS?.split(',').map(o => o.trim()) ?? [])]);
    if (!allowed.has(request.headers.get('Origin') ?? '')) {
      return apiError(403, 'permission_error', 'This proxy only serves its own page.');
    }

    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    if (!(await env.RATE_LIMITER.limit({ key: ip })).success) {
      return apiError(429, 'rate_limit_error', 'Too many requests. Try again in a minute.', {
        'retry-after': String(RATE_LIMIT_PERIOD_SECONDS),
      });
    }

    // Content-Length can be absent or wrong, so the body itself is measured.
    const declared = Number(request.headers.get('Content-Length') ?? 0);
    if (declared > MAX_BODY_BYTES) {
      return apiError(413, 'request_too_large', 'The conversation is too long for this demo.');
    }
    const body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY_BYTES) {
      return apiError(413, 'request_too_large', 'The conversation is too long for this demo.');
    }

    let messages: unknown;
    try {
      ({ messages } = JSON.parse(new TextDecoder().decode(body)));
    } catch {
      return apiError(400, 'invalid_request_error', 'The body must be JSON.');
    }
    if (!isMessageList(messages)) {
      return apiError(400, 'invalid_request_error', 'The body needs a non-empty messages list.');
    }

    if (!env.ANTHROPIC_API_KEY) {
      return apiError(500, 'api_error', 'The proxy has no API key configured.');
    }

    // Only the conversation comes from the page. Model, system prompt, tools
    // and limits are set here, so the key can't be repurposed as a general
    // Claude endpoint by sending different ones.
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    try {
      const upstream = await client.beta.messages
        .create(
          {
            model: MODEL,
            max_tokens: MAX_TOKENS,
            system: systemPrompt,
            tools: TOOLS,
            messages,
            output_config: { effort: EFFORT },
            betas: [FALLBACK_BETA],
            fallbacks: 'default',
            stream: true,
          },
          { signal: request.signal },
        )
        .asResponse();

      const headers = new Headers({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      const requestId = upstream.headers.get('request-id');
      if (requestId) headers.set('request-id', requestId);
      return new Response(upstream.body, { status: upstream.status, headers });
    } catch (err) {
      if (err instanceof Anthropic.APIError && err.status !== undefined) {
        const headers = new Headers({ 'Content-Type': 'application/json' });
        const retryAfter = err.headers?.get('retry-after');
        if (retryAfter) headers.set('retry-after', retryAfter);
        return new Response(
          JSON.stringify(err.error ?? { type: 'error', error: { type: 'api_error', message: err.message } }),
          { status: err.status, headers },
        );
      }
      return apiError(502, 'api_error', 'Could not reach Claude.');
    }
  },
} satisfies ExportedHandler<Env>;
