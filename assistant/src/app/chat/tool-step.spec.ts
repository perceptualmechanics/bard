import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ToolPart } from './segments.pipe';
import { segments } from './segments.pipe';
import { ToolStep } from './tool-step';

@Component({
  imports: [ToolStep],
  template: `<app-tool-step [part]="part()" />`,
})
class Host {
  readonly part = signal<ToolPart>({
    kind: 'tool', id: 'toolu_1', name: 'apply_script', status: 'writing',
    input: { script: 'INT. ROOM\n\nA chair.', summary: 'Adds a chair.' },
  });
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('ToolStep', () => {
  it('labels the step in words and keeps its mark out of the accessible name', async () => {
    const { el } = await render();
    const summary = el.querySelector('summary')!;
    expect(summary.querySelector('.mark')!.getAttribute('aria-hidden')).toBe('true');
    expect(summary.textContent!.replace('•', '').trim()).toBe('Preparing the change…');
  });

  it('updates as the step runs and finishes', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.part.update(p => ({
      ...p,
      status: 'done',
      outcome: { result: { tool: 'apply_script', outcome: 'applied', version: 2 }, content: 'Applied as version 2.', isError: false },
    }));
    await fixture.whenStable();
    expect(el.querySelector('summary')!.textContent).toContain('Applied as version 2');
    expect(el.querySelector('.mark')!.className).toContain('ok');
  });

  it('expands to show the script, summary and result, each scrollable from the keyboard', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.part.update(p => ({
      ...p,
      status: 'done',
      outcome: { result: { tool: 'apply_script', outcome: 'rejected', reason: 'No.' }, content: 'Rejected by the person.', isError: false },
    }));
    await fixture.whenStable();
    expect([...el.querySelectorAll('dt')].map(dt => dt.textContent)).toEqual(['Script', 'Summary', 'Result']);
    const [script, result] = el.querySelectorAll('pre');
    expect(script.textContent).toBe('INT. ROOM\n\nA chair.');
    expect(result.textContent).toBe('Rejected by the person.');
    for (const pre of [script, result]) {
      expect(pre.getAttribute('tabindex')).toBe('0');
      expect(pre.getAttribute('aria-label')).toBeTruthy();
    }
    expect(el.querySelector('.mark')!.className).toContain('problem');
  });
});

describe('segments', () => {
  it('groups consecutive steps into one list, between runs of text', () => {
    const step = (id: string): ToolPart => ({ kind: 'tool', id, name: 'list_examples', input: {}, status: 'running' });
    const out = segments([{ kind: 'text', text: 'a' }, step('1'), step('2'), { kind: 'text', text: 'b' }, step('3')]);
    expect(out.map(s => (s.kind === 'text' ? s.text : s.steps.map(t => t.id).join('+')))).toEqual(['a', '1+2', 'b', '3']);
  });
});
