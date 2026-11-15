import { stepLabel, stepSucceeded } from './steps';
import type { ToolResult } from './tools';

const error = { severity: 'error' as const, line: 4, message: 'x' };
const warning = { severity: 'warning' as const, line: 2, message: 'y' };

describe('stepLabel', () => {
  it('says what each tool is doing before it has a result', () => {
    expect(stepLabel('validate_script', 'writing')).toBe('Writing a draft…');
    expect(stepLabel('validate_script', 'running')).toBe('Validating…');
    expect(stepLabel('preview_script', 'running')).toBe('Previewing…');
    expect(stepLabel('list_examples', 'running')).toBe('Reading the examples…');
    expect(stepLabel('apply_script', 'awaiting-approval')).toBe('Waiting for your approval');
    expect(stepLabel('apply_script', 'stopped')).toBe('Not applied: stopped');
    expect(stepLabel('validate_script', 'stopped')).toBe('Validation stopped');
  });

  it('says how each finished, in a short phrase', () => {
    const cases: [ToolResult, string][] = [
      [{ tool: 'list_examples', count: 3 }, 'Read 3 example scenes'],
      [{ tool: 'validate_script', ok: true, diagnostics: [], figures: 2, beats: 9, gaveUp: false }, 'Valid: 2 figures, 9 beats'],
      [{ tool: 'validate_script', ok: true, diagnostics: [warning], figures: 1, beats: 1, gaveUp: false }, 'Valid: 1 figure, 1 beat, 1 warning'],
      [{ tool: 'validate_script', ok: false, diagnostics: [error, error, warning], figures: 0, beats: 0, gaveUp: false }, 'Not valid: 2 errors'],
      [{ tool: 'validate_script', ok: false, diagnostics: [error], figures: 0, beats: 0, gaveUp: true }, 'Not valid: 1 error, out of tries'],
      [{ tool: 'preview_script', ok: true, figures: 2, beats: 9 }, 'Previewing on stage'],
      [{ tool: 'preview_script', ok: false, errors: 1 }, 'Not previewed: 1 error'],
      [{ tool: 'apply_script', outcome: 'applied', version: 3 }, 'Applied as version 3'],
      [{ tool: 'apply_script', outcome: 'rejected', reason: '' }, 'You rejected it'],
      [{ tool: 'apply_script', outcome: 'not-validated' }, 'Refused: not validated first'],
      [{ tool: 'invalid', name: 'rm_rf', problem: 'x' }, "Couldn't run rm_rf"],
    ];
    for (const [result, label] of cases) expect(stepLabel('any', 'done', result)).toBe(label);
  });

  it('copes with a tool it does not know', () => {
    expect(stepLabel('rm_rf', 'running')).toBe('Running rm_rf…');
    expect(stepLabel('rm_rf', 'stopped')).toBe('Stopped rm_rf');
  });
});

describe('stepSucceeded', () => {
  it('marks only the outcomes the agent wanted as successes', () => {
    expect(stepSucceeded({ tool: 'list_examples', count: 1 })).toBe(true);
    expect(stepSucceeded({ tool: 'preview_script', ok: false, errors: 1 })).toBe(false);
    expect(stepSucceeded({ tool: 'apply_script', outcome: 'applied', version: 2 })).toBe(true);
    expect(stepSucceeded({ tool: 'apply_script', outcome: 'rejected', reason: '' })).toBe(false);
    expect(stepSucceeded({ tool: 'invalid', name: 'x', problem: 'y' })).toBe(false);
  });
});
