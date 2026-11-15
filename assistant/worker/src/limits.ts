// Kept out of index.ts: a Worker's main module may export only handlers, and
// workerd refuses to start if it exports anything else.

/**
 * A long session with a few scripts in it is tens of kilobytes. The cap keeps
 * one request's input cost bounded (about 64k tokens at most) without ever
 * cutting off a real conversation.
 */
export const MAX_BODY_BYTES = 256 * 1024;
