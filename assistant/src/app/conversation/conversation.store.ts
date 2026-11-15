import { Injectable, computed, inject, signal } from '@angular/core';
import type Anthropic from '@anthropic-ai/sdk';
import { MAX_TOKENS, MODEL } from '../../../shared/model';
import { stepLabel } from '../agent/steps';
import { type ApprovalRequest, type Decision, type ToolContext, type ToolOutcome, TurnTools, delimit } from '../agent/tools';
import { EXAMPLES } from '../examples/examples';
import { ScriptStore } from '../stage/script.store';
import { CLAUDE_FETCH, type Sdk, loadClaude } from './claude';

type ContentBlock = Anthropic.Beta.BetaContentBlock;
type MessageParam = Anthropic.Beta.BetaMessageParam;
type ToolUseBlock = Anthropic.Beta.BetaToolUseBlock;

export type TurnStatus = 'streaming' | 'complete' | 'stopped' | 'error';

/**
 * A cost cap on one turn's requests. The longest ordinary path is seven:
 * list the examples, validate and fail twice, validate, preview, apply,
 * then the closing reply. One more is allowed for a model that splits a
 * step in two.
 */
export const MAX_REQUESTS_PER_TURN = 8;

/** One assistant message and the results of the tools it called. */
interface Exchange {
  /** As it arrived: partial while streaming, then the final message's. */
  readonly content: readonly ContentBlock[];
  readonly final: boolean;
  /** By tool_use id, filled in as each tool finishes. */
  readonly results: Readonly<Record<string, ToolOutcome>>;
}

/**
 * The source of truth: what the person said and everything the model sent
 * back, kept whole, because a tool loop has to send each assistant message
 * back exactly as it came. The chat and the request history are both
 * computed from these.
 */
interface Turn {
  readonly id: number;
  readonly text: string;
  /** The staged script, sent with this turn because the agent hadn't seen it. */
  readonly context: { readonly version: number; readonly script: string } | null;
  readonly exchanges: readonly Exchange[];
  readonly status: TurnStatus;
  /** Why the turn failed, said plainly. */
  readonly error?: string;
}

export type ToolStepStatus = 'writing' | 'running' | 'awaiting-approval' | 'done' | 'stopped';

export type ReplyPart =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'tool';
      readonly id: string;
      readonly name: string;
      readonly input: unknown;
      readonly status: ToolStepStatus;
      readonly outcome?: ToolOutcome;
    };

/** A turn as the chat shows it. */
export interface ChatTurn {
  readonly id: number;
  readonly text: string;
  readonly parts: readonly ReplyPart[];
  readonly status: TurnStatus;
  readonly error?: string;
}

class TurnLimitError extends Error {}
class CutOffError extends Error {}

/** What each failure means for the person, not for the HTTP layer. */
export function describeError(err: unknown, sdk: Sdk | undefined): string {
  if (err instanceof TurnLimitError) return 'This took more steps than the demo allows. Try a smaller change.';
  if (err instanceof CutOffError) return 'The reply ran past its length limit and was cut off. Retry, or ask for less.';
  // The SDK itself failed to load: nothing reached Claude.
  if (!sdk) return 'The connection dropped. Retry to send it again.';
  if (err instanceof sdk.RateLimitError) return 'Too many requests. Try again in a minute.';
  if (err instanceof sdk.APIConnectionError) return 'The connection dropped. Retry to send it again.';
  if (err instanceof sdk.APIError) {
    if (err.status === 413) return 'This conversation is too long for the demo. Reload the page to start over.';
    if (err.status === 529) return 'Claude is busy right now. Retry in a moment.';
    if (err.status !== undefined && err.status >= 500) return "Claude couldn't answer just now. Retry in a moment.";
  }
  return 'Something went wrong. Retry to send it again.';
}

function textOf(content: readonly ContentBlock[]): string {
  return content.flatMap(block => (block.type === 'text' ? [block.text] : [])).join('');
}

function toolUses(content: readonly ContentBlock[]): ToolUseBlock[] {
  return content.filter((block): block is ToolUseBlock => block.type === 'tool_use');
}

function stepStatus(turn: Turn, exchange: Exchange, id: string, approval: ApprovalRequest | null): ToolStepStatus {
  if (exchange.results[id]) return 'done';
  if (turn.status !== 'streaming') return 'stopped';
  // Its input is still arriving.
  if (!exchange.final) return 'writing';
  return approval?.toolUseId === id ? 'awaiting-approval' : 'running';
}

function replyText(turn: Turn): string {
  return turn.exchanges.map(e => textOf(e.content)).filter(Boolean).join('\n\n');
}

/**
 * The conversation, as signals. A turn sends everything said so far (the
 * proxy holds no state), streams the reply, runs any tools it asks for and
 * sends their results back, until the reply ends complete, stopped or
 * failed. Stopped replies keep what arrived; failed ones are left out of
 * what's sent next, and Retry asks again.
 */
@Injectable({ providedIn: 'root' })
export class ConversationStore {
  // Starts loading at construction, so it's ready long before anyone sends.
  private readonly claude = loadClaude(inject(CLAUDE_FETCH));
  private readonly scripts = inject(ScriptStore);
  private readonly turnsState = signal<readonly Turn[]>([]);
  private readonly announcementState = signal('');
  private readonly approvalState = signal<(ApprovalRequest & { readonly decide: (decision: Decision) => void }) | null>(
    null,
  );
  /** Aborts the turn in flight, including one still waiting for the SDK to load. */
  private turn: AbortController | null = null;
  private nextId = 0;

  readonly turns = computed<readonly ChatTurn[]>(() => {
    const approval = this.approvalState();
    return this.turnsState().map(turn => ({
      id: turn.id,
      text: turn.text,
      status: turn.status,
      error: turn.error,
      parts: turn.exchanges.flatMap(exchange =>
        exchange.content.flatMap((block): ReplyPart[] => {
          if (block.type === 'text') return block.text ? [{ kind: 'text', text: block.text }] : [];
          if (block.type !== 'tool_use') return [];
          const outcome = exchange.results[block.id];
          const status = stepStatus(turn, exchange, block.id, approval);
          return [{ kind: 'tool', id: block.id, name: block.name, input: block.input, status, outcome }];
        }),
      ),
    }));
  });
  readonly busy = computed(() => this.turnsState().at(-1)?.status === 'streaming');
  readonly canRetry = computed(() => this.turnsState().at(-1)?.status === 'error');
  /** The apply_script call waiting on the person, if any. */
  readonly pendingApproval = computed<ApprovalRequest | null>(() => {
    const approval = this.approvalState();
    return approval && { toolUseId: approval.toolUseId, script: approval.script, summary: approval.summary };
  });
  /**
   * For a polite live region: when a reply starts, then the reply whole once
   * it's done. Never token by token, which would talk over itself.
   */
  readonly announcement = this.announcementState.asReadonly();

  send(text: string): void {
    const trimmed = text.trim();
    if (!trimmed || this.busy()) return;
    const id = this.nextId++;
    const staged = this.scripts.staged();
    const context =
      this.versionSeen() === staged.number ? null : { version: staged.number, script: staged.script };
    this.turnsState.update(turns => [...turns, { id, text: trimmed, context, exchanges: [], status: 'streaming' }]);
    void this.reply(id);
  }

  /**
   * Sends the failed turn again from the top. It goes as a new turn so the
   * script context is worked out afresh: the failed one may have applied a
   * version that its own context predates.
   */
  retry(): void {
    const last = this.turnsState().at(-1);
    if (!last || !this.canRetry()) return;
    this.turnsState.update(turns => turns.slice(0, -1));
    this.send(last.text);
  }

  stop(): void {
    this.turn?.abort();
  }

  approve(): void {
    this.approvalState()?.decide({ kind: 'apply' });
  }

  reject(reason = ''): void {
    this.approvalState()?.decide({ kind: 'reject', reason });
  }

  private patch(id: number, change: (turn: Turn) => Partial<Turn>): void {
    this.turnsState.update(turns => turns.map(t => (t.id === id ? { ...t, ...change(t) } : t)));
  }

  private patchExchange(id: number, index: number, change: (exchange: Exchange) => Partial<Exchange>): void {
    this.patch(id, turn => ({
      exchanges: turn.exchanges.map((e, i) => (i === index ? { ...e, ...change(e) } : e)),
    }));
  }

  /**
   * The newest version the agent can see in what's sent: one sent with a
   * turn, or one it applied in a turn whose tool calls are still sent.
   * Worked out from the history rather than tracked, so a stopped or failed
   * turn, whose tool calls are dropped, can't leave it believing a version
   * it no longer sees.
   */
  private versionSeen(): number | null {
    let seen: number | null = null;
    for (const turn of this.turnsState()) {
      if (turn.context) seen = turn.context.version;
      if (turn.status !== 'complete') continue;
      for (const exchange of turn.exchanges) {
        for (const { result } of Object.values(exchange.results)) {
          if (result.tool === 'apply_script' && result.outcome === 'applied') seen = result.version;
        }
      }
    }
    return seen;
  }

  private userMessage(turn: Turn): MessageParam {
    if (!turn.context) return { role: 'user', content: turn.text };
    const script = delimit('current_script', turn.context.script, `version="${turn.context.version}"`);
    return {
      role: 'user',
      content: [
        { type: 'text', text: `The scene on stage now:\n${script}` },
        { type: 'text', text: turn.text },
      ],
    };
  }

  /** Each assistant message as it came, then its tool results, paired by id, in the order called. */
  private exchangeMessages(exchanges: readonly Exchange[]): MessageParam[] {
    return exchanges.flatMap((exchange): MessageParam[] => {
      const assistant: MessageParam = { role: 'assistant', content: [...exchange.content] };
      const uses = toolUses(exchange.content);
      if (!uses.length) return [assistant];
      return [
        assistant,
        {
          role: 'user',
          content: uses.map(({ id }) => ({
            type: 'tool_result',
            tool_use_id: id,
            content: exchange.results[id].content,
            ...(exchange.results[id].isError && { is_error: true }),
          })),
        },
      ];
    });
  }

  /**
   * Everything the model should see for the turn in flight. Earlier turns
   * that completed go whole. A stopped one goes as its text alone, so no
   * tool call is left without a result; a failed one, only as what the
   * person said.
   */
  private request(id: number): MessageParam[] {
    return this.turnsState().flatMap((turn): MessageParam[] => {
      if (turn.id === id || turn.status === 'complete') {
        return [this.userMessage(turn), ...this.exchangeMessages(turn.exchanges)];
      }
      const text = turn.status === 'stopped' ? replyText(turn) : '';
      return text ? [this.userMessage(turn), { role: 'assistant', content: text }] : [this.userMessage(turn)];
    });
  }

  private toolContext(): ToolContext {
    return {
      examples: EXAMPLES,
      preview: script => this.scripts.startPreview(script),
      apply: (script, summary) => this.scripts.apply(script, summary),
      approve: (request, signal) => this.waitForApproval(request, signal),
    };
  }

  /**
   * A draft the person turns down, with Reject or with Stop, leaves the
   * stage with the card: what's playing goes back to the staged version.
   */
  private waitForApproval(request: ApprovalRequest, signal: AbortSignal): Promise<Decision> {
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        this.approvalState.set(null);
        this.scripts.endPreview();
        reject(signal.reason);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      this.announcementState.set(`${stepLabel('apply_script', 'awaiting-approval')}.`);
      this.approvalState.set({
        ...request,
        decide: decision => {
          signal.removeEventListener('abort', onAbort);
          this.approvalState.set(null);
          if (decision.kind === 'reject') this.scripts.endPreview();
          resolve(decision);
        },
      });
    });
  }

  private async reply(id: number): Promise<void> {
    this.announcementState.set('Claude is replying.');
    const turn = new AbortController();
    this.turn = turn;
    const tools = new TurnTools(this.toolContext());
    let sdk: Sdk | undefined;

    try {
      const claude = await this.claude;
      sdk = claude.sdk;
      for (let requests = 1; ; requests++) {
        if (requests > MAX_REQUESTS_PER_TURN) throw new TurnLimitError();
        const index = this.turnsState().find(t => t.id === id)!.exchanges.length;
        const messages = this.request(id);
        this.patch(id, t => ({ exchanges: [...t.exchanges, { content: [], final: false, results: {} }] }));

        // The Worker sets the real model and limits; the SDK requires these.
        const stream = claude.client.beta.messages.stream(
          { model: MODEL, max_tokens: MAX_TOKENS, messages },
          { signal: turn.signal },
        );
        stream.on('streamEvent', (_event, snapshot) => this.patchExchange(id, index, () => ({ content: snapshot.content })));
        const final = await stream.finalMessage();
        this.patchExchange(id, index, () => ({ content: final.content, final: true }));

        if (final.stop_reason === 'refusal') {
          this.fail(id, 'Claude declined to answer this one.');
          return;
        }
        // A cut-off message can end in a tool call with half its input.
        if (final.stop_reason === 'max_tokens') throw new CutOffError();
        if (final.stop_reason !== 'tool_use') break;

        for (const use of toolUses(final.content)) {
          const outcome = await tools.run(use, turn.signal);
          this.patchExchange(id, index, e => ({ results: { ...e.results, [use.id]: outcome } }));
          this.announcementState.set(`${stepLabel(use.name, 'done', outcome.result)}.`);
        }
      }
      this.patch(id, () => ({ status: 'complete' }));
      this.announcementState.set(replyText(this.turnsState().find(t => t.id === id)!));
    } catch (err) {
      if (turn.signal.aborted) {
        this.patch(id, () => ({ status: 'stopped' }));
        this.announcementState.set('Stopped.');
      } else {
        this.fail(id, describeError(err, sdk));
      }
    } finally {
      if (this.turn === turn) this.turn = null;
    }
  }

  private fail(id: number, error: string): void {
    this.patch(id, () => ({ status: 'error', error }));
    this.announcementState.set(error);
  }
}
