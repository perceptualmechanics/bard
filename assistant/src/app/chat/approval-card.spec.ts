import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApprovalCard } from './approval-card';

@Component({
  imports: [ApprovalCard],
  template: `
    <app-approval-card
      [request]="request"
      (apply)="events.push('apply')"
      (reject)="events.push('reject:' + $event)"
      (previewAgain)="events.push('preview')"
    />
  `,
})
class Host {
  readonly request = { toolUseId: 'toolu_1', script: 'INT. ROOM\n\nA chair.', summary: 'Adds a chair.' };
  readonly events: string[] = [];
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  document.body.appendChild(fixture.nativeElement);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) => [...el.querySelectorAll('button')].find(b => b.textContent?.trim() === label);
  const escape = async () => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await fixture.whenStable();
  };
  return { fixture, el, button, escape, events: fixture.componentInstance.events };
}

describe('ApprovalCard', () => {
  afterEach(() => document.body.replaceChildren());

  it('names itself, shows the summary, and puts focus on Apply so Enter applies', async () => {
    const { el, button, events } = await render();
    const section = el.querySelector('section')!;
    expect(document.getElementById(section.getAttribute('aria-labelledby')!)?.textContent).toBe('Apply this change?');
    expect(el.querySelector('.summary')?.textContent).toBe('Adds a chair.');
    expect(document.activeElement).toBe(button('Apply'));
    button('Apply')!.click();
    expect(events).toEqual(['apply']);
  });

  it('Preview again asks to replay the draft', async () => {
    const { button, events } = await render();
    button('Preview again')!.click();
    expect(events).toEqual(['preview']);
  });

  it('Escape starts a rejection, focusing an optional, labelled reason', async () => {
    const { el, escape, events } = await render();
    await escape();
    const box = el.querySelector('textarea')!;
    expect(document.activeElement).toBe(box);
    expect(el.querySelector(`label[for="${box.id}"]`)?.textContent).toMatch(/Why not\? Optional/);
    expect(events).toEqual([]);
  });

  it('sends the reason typed, or none', async () => {
    const first = await render();
    first.button('Reject')!.click();
    await first.fixture.whenStable();
    const box = first.el.querySelector('textarea')!;
    box.value = 'Too polite.';
    box.dispatchEvent(new Event('input'));
    await first.fixture.whenStable();
    first.el.querySelector('form')!.requestSubmit();
    expect(first.events).toEqual(['reject:Too polite.']);
    document.body.replaceChildren();

    const second = await render();
    second.button('Reject')!.click();
    await second.fixture.whenStable();
    second.el.querySelector('form')!.requestSubmit();
    expect(second.events).toEqual(['reject:']);
  });

  it('Escape or Back in the reason form returns to the choice, with focus on Reject', async () => {
    const { escape, button, fixture } = await render();
    await escape();
    await escape();
    expect(document.activeElement).toBe(button('Reject'));

    button('Reject')!.click();
    await fixture.whenStable();
    button('Back')!.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(button('Reject'));
  });

  it('caps the reason at its length limit', async () => {
    const { el, button, fixture } = await render();
    button('Reject')!.click();
    await fixture.whenStable();
    expect(el.querySelector('textarea')!.getAttribute('maxlength')).toBe('500');
  });
});
