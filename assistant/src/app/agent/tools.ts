import { compileFountainScript } from 'bardjs';
import { type ToolName, isToolName } from '../../../shared/tools';
import type { Example } from '../examples/examples';

type Diagnostic = ReturnType<typeof compileFountainScript>['diagnostics'][number];

/**
 * Brief §4: "If validation fails, it fixes the script and tries again, up to
 * three times, and then explains what it couldn't resolve."
 */
export const MAX_FAILED_VALIDATIONS = 3;

export type Decision = { readonly kind: 'apply' } | { readonly kind: 'reject'; readonly reason: string };

export interface ApprovalRequest {
  /** The apply_script call it answers, so the chat can show it with that step. */
  readonly toolUseId: string;
  readonly script: string;
  readonly summary: string;
}

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly input: unknown;
}

/** What the tools act on. The script store and the conversation store provide it. */
export interface ToolContext {
  readonly examples: readonly Example[];
  preview(script: string): void;
  /** Stages the script as a new version and returns its number. */
  apply(script: string, summary: string): number;
  /** Waits for the person. Rejects with the signal's reason if the turn is stopped first. */
  approve(request: ApprovalRequest, signal: AbortSignal): Promise<Decision>;
}

/** What happened, in the shape the chat's step rows read. */
export type ToolResult =
  | { readonly tool: 'list_examples'; readonly count: number }
  | {
      readonly tool: 'validate_script';
      readonly ok: boolean;
      readonly diagnostics: readonly Diagnostic[];
      readonly figures: number;
      readonly beats: number;
      /** Set on the failure that used up the last try. */
      readonly gaveUp: boolean;
    }
  | { readonly tool: 'preview_script'; readonly ok: true; readonly figures: number; readonly beats: number }
  | { readonly tool: 'preview_script'; readonly ok: false; readonly errors: number }
  | { readonly tool: 'apply_script'; readonly outcome: 'applied'; readonly version: number }
  | { readonly tool: 'apply_script'; readonly outcome: 'rejected'; readonly reason: string }
  | { readonly tool: 'apply_script'; readonly outcome: 'not-validated' }
  /** The input didn't match the schema, or the tool doesn't exist. */
  | { readonly tool: 'invalid'; readonly name: string; readonly problem: string };

export interface ToolOutcome {
  readonly result: ToolResult;
  /** The tool_result content Claude reads. */
  readonly content: string;
  readonly isError: boolean;
}

/**
 * Wraps text the model must read as data in a tag the system prompt names.
 * A closing tag inside the text is broken up, so the text can't end the
 * block early and carry on as if it were outside it.
 */
export function delimit(tag: string, text: string, attributes = ''): string {
  const safe = text.replaceAll(`</${tag}`, `<\\/${tag}`);
  return `<${tag}${attributes ? ` ${attributes}` : ''}>\n${safe}\n</${tag}>`;
}

function stringField(input: unknown, field: string): string | null {
  if (typeof input !== 'object' || input === null) return null;
  const value = (input as Record<string, unknown>)[field];
  return typeof value === 'string' && value.trim() ? value : null;
}

function invalid(name: string, problem: string): ToolOutcome {
  return { result: { tool: 'invalid', name, problem }, content: problem, isError: true };
}

function describeDiagnostic({ severity, line, message }: Diagnostic): string {
  return `${severity}${line === null ? '' : `, line ${line}`}: ${message}`;
}

/**
 * Runs the agent's tools for one turn. The rules that matter are kept here,
 * not left to the prompt: apply only takes a script that validated earlier
 * in the same turn, and validation says to stop after the last failed try.
 */
export class TurnTools {
  private readonly validated = new Set<string>();
  private failedValidations = 0;

  constructor(private readonly context: ToolContext) {}

  async run({ id, name, input }: ToolCall, signal: AbortSignal): Promise<ToolOutcome> {
    if (!isToolName(name)) return invalid(name, `There is no tool named ${name}.`);
    return this.runTool(id, name, input, signal);
  }

  private async runTool(id: string, name: ToolName, input: unknown, signal: AbortSignal): Promise<ToolOutcome> {
    if (name === 'list_examples') return this.listExamples();

    const script = stringField(input, 'script');
    if (script === null) return invalid(name, 'The input needs a non-empty script.');
    if (name === 'validate_script') return this.validate(script);
    if (name === 'preview_script') return this.preview(script);

    const summary = stringField(input, 'summary');
    if (summary === null) return invalid(name, 'The input needs a non-empty summary.');
    return this.apply(id, script, summary.replace(/\s+/g, ' ').trim(), signal);
  }

  private listExamples(): ToolOutcome {
    const { examples } = this.context;
    const content = examples
      .map(({ name, description, source }) => `${name}: ${description}\n${delimit('example', source)}`)
      .join('\n\n');
    return { result: { tool: 'list_examples', count: examples.length }, content, isError: false };
  }

  private validate(script: string): ToolOutcome {
    const compiled = compileFountainScript(script);
    const ok = !compiled.diagnostics.some(d => d.severity === 'error');
    const figures = Object.keys(compiled.castNames).length;
    const beats = compiled.timeline.length;
    let gaveUp = false;
    const lines: string[] = [];

    if (ok) {
      this.validated.add(script);
      lines.push(`ok: ${figures} ${figures === 1 ? 'figure' : 'figures'}, ${beats} beats.`);
    } else {
      this.failedValidations++;
      gaveUp = this.failedValidations === MAX_FAILED_VALIDATIONS;
      lines.push('Not valid.');
    }
    lines.push(...compiled.diagnostics.map(describeDiagnostic));
    if (this.failedValidations >= MAX_FAILED_VALIDATIONS && !ok) {
      lines.push(
        `That's ${this.failedValidations} failed tries. Stop, and tell the person what you couldn't fix.`,
      );
    }

    return {
      result: { tool: 'validate_script', ok, diagnostics: compiled.diagnostics, figures, beats, gaveUp },
      content: lines.join('\n'),
      // A script with errors is a finding, not a failure to run the tool.
      isError: false,
    };
  }

  private preview(script: string): ToolOutcome {
    const compiled = compileFountainScript(script);
    const errors = compiled.diagnostics.filter(d => d.severity === 'error').length;
    if (errors) {
      return {
        result: { tool: 'preview_script', ok: false, errors },
        content: `Not previewed: the script has ${errors} ${errors === 1 ? 'error' : 'errors'}. Validate it and fix them first.`,
        isError: true,
      };
    }
    this.context.preview(script);
    const figures = Object.keys(compiled.castNames).length;
    const beats = compiled.timeline.length;
    return {
      result: { tool: 'preview_script', ok: true, figures, beats },
      content: `Previewing on stage: ${figures} ${figures === 1 ? 'figure' : 'figures'}, ${beats} beats.`,
      isError: false,
    };
  }

  private async apply(toolUseId: string, script: string, summary: string, signal: AbortSignal): Promise<ToolOutcome> {
    if (!this.validated.has(script)) {
      return {
        result: { tool: 'apply_script', outcome: 'not-validated' },
        content: 'Refused: this exact script has not passed validate_script in this turn. Validate it first.',
        isError: true,
      };
    }
    const decision = await this.context.approve({ toolUseId, script, summary }, signal);
    if (decision.kind === 'apply') {
      const version = this.context.apply(script, summary);
      return {
        result: { tool: 'apply_script', outcome: 'applied', version },
        content: `Applied as version ${version}.`,
        isError: false,
      };
    }
    const reason = decision.reason.trim();
    return {
      result: { tool: 'apply_script', outcome: 'rejected', reason },
      content: reason ? `Rejected by the person.\n${delimit('reason', reason)}` : 'Rejected by the person, with no reason given.',
      isError: false,
    };
  }
}
