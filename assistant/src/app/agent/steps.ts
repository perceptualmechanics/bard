import { type ToolName, isToolName } from '../../../shared/tools';
import type { ToolStepStatus } from '../conversation/conversation.store';
import type { ToolResult } from './tools';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a step is doing before it has a result. */
const IN_PROGRESS: Record<ToolName, { writing: string; running: string; stopped: string }> = {
  list_examples: { writing: 'Reading the examples…', running: 'Reading the examples…', stopped: 'Stopped reading the examples' },
  validate_script: { writing: 'Writing a draft…', running: 'Validating…', stopped: 'Validation stopped' },
  preview_script: { writing: 'Preparing a preview…', running: 'Previewing…', stopped: 'Preview stopped' },
  apply_script: { writing: 'Preparing the change…', running: 'Asking to apply…', stopped: 'Not applied: stopped' },
};

function resultLabel(result: ToolResult): string {
  switch (result.tool) {
    case 'list_examples':
      return `Read ${plural(result.count, 'example scene')}`;
    case 'validate_script': {
      const errors = result.diagnostics.filter(d => d.severity === 'error').length;
      const warnings = result.diagnostics.length - errors;
      if (!result.ok) return `Not valid: ${plural(errors, 'error')}${result.gaveUp ? ', out of tries' : ''}`;
      const counts = `${plural(result.figures, 'figure')}, ${plural(result.beats, 'beat')}`;
      return `Valid: ${counts}${warnings ? `, ${plural(warnings, 'warning')}` : ''}`;
    }
    case 'preview_script':
      return result.ok ? 'Previewing on stage' : `Not previewed: ${plural(result.errors, 'error')}`;
    case 'apply_script':
      if (result.outcome === 'applied') return `Applied as version ${result.version}`;
      if (result.outcome === 'rejected') return 'You rejected it';
      return 'Refused: not validated first';
    case 'invalid':
      return `Couldn't run ${result.name}`;
  }
}

/**
 * One short phrase for a tool step, the same on its row and in the live
 * region. Never the tool's input: a screen reader shouldn't read a script
 * aloud unasked.
 */
export function stepLabel(name: string, status: ToolStepStatus, result?: ToolResult): string {
  if (status === 'done' && result) return resultLabel(result);
  if (status === 'awaiting-approval') return 'Waiting for your approval';
  if (!isToolName(name)) return status === 'stopped' ? `Stopped ${name}` : `Running ${name}…`;
  const known = IN_PROGRESS[name];
  if (status === 'stopped') return known.stopped;
  return status === 'writing' ? known.writing : known.running;
}

/** Whether a finished step went the way the agent wanted, for its mark. */
export function stepSucceeded(result: ToolResult): boolean {
  switch (result.tool) {
    case 'list_examples':
      return true;
    case 'validate_script':
    case 'preview_script':
      return result.ok;
    case 'apply_script':
      return result.outcome === 'applied';
    case 'invalid':
      return false;
  }
}
