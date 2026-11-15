import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { compileFountainScript } from 'bardjs';
import bridge from '../examples/bridge.fountain';
import { Theater } from './theater';

@Component({
  imports: [Theater],
  template: `<app-theater [script]="script()" [previewing]="previewing()" (endPreview)="ended = ended + 1" />`,
})
class Host {
  readonly script = signal(bridge);
  readonly previewing = signal(false);
  ended = 0;
}

/** jsdom has no matchMedia; this answers the one query the theater asks. */
function setReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}

// Timers are faked so beats can be stepped through, and Angular's scheduler
// runs on those timers too, so change detection is driven by hand.
function render(reduce = false) {
  setReducedMotion(reduce);
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) => [...el.querySelectorAll('button')].find(b => b.textContent?.trim() === label)!;
  const position = () => el.querySelector('.position')!.textContent!.trim();
  return { fixture, el, button, position };
}

describe('Theater', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('the bundled example stages cleanly: no diagnostics', () => {
    expect(compileFountainScript(bridge).diagnostics).toEqual([]);
  });

  it('summarises the scene from the compiled script', async () => {
    const { el } = render();
    const { timeline } = compileFountainScript(bridge);
    expect(el.querySelector('.summary')!.textContent).toMatch(
      new RegExp(`The Bridge\\s*·\\s*2 figures, ${timeline.length} beats`),
    );
  });

  it('plays on its own, advancing a beat at a time', async () => {
    const { position, button, fixture } = render();
    expect(position()).toMatch(/^Beat 1 of/);
    expect(button('Pause')).toBeTruthy();
    await vi.advanceTimersByTimeAsync(5000);
    fixture.detectChanges();
    expect(position()).not.toMatch(/^Beat 1 of/);
  });

  it('with reduced motion, waits on the first beat until asked', async () => {
    const { position, button, fixture } = render(true);
    expect(button('Play')).toBeTruthy();
    await vi.advanceTimersByTimeAsync(60_000);
    fixture.detectChanges();
    expect(position()).toMatch(/^Beat 1 of/);

    button('Next').click();
    fixture.detectChanges();
    expect(position()).toMatch(/^Beat 2 of/);
    button('Previous').click();
    fixture.detectChanges();
    expect(position()).toMatch(/^Beat 1 of/);
    expect(button('Previous').disabled).toBe(true);
  });

  it('Pause stops the advance, and stepping pauses', async () => {
    const { position, button, fixture } = render();
    button('Pause').click();
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(position()).toMatch(/^Beat 1 of/);

    button('Play').click();
    fixture.detectChanges();
    button('Next').click();
    fixture.detectChanges();
    expect(button('Play')).toBeTruthy();
  });

  it('a new script re-stages from the top and leaves no timer behind from the old one', async () => {
    const { fixture, el, position } = render();
    await vi.advanceTimersByTimeAsync(5000);
    fixture.componentInstance.script.set('INT. ROOM\n\nIt is quiet.\n\nBEA\nHello.');
    fixture.detectChanges();

    expect(position()).toBe('Beat 1 of 3');
    expect(el.querySelector('.summary')!.textContent).toMatch(/1 figure, 3 beats/);
    // Only the new player's next-beat timer is pending; the renderer's own
    // short animation timers are gone once they fire.
    await vi.advanceTimersByTimeAsync(500);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('labels its controls as a group', async () => {
    const { el } = render();
    const group = el.querySelector('[role="group"]')!;
    expect(group.getAttribute('aria-label')).toBe('Playback');
    expect(group.querySelectorAll('button').length).toBe(4);
  });

  it('marks a preview, and Back to current ends it with focus kept in the theater', async () => {
    const { fixture, el, button } = render();
    const bar = el.querySelector('.preview-bar')!;
    expect(bar.getAttribute('role')).toBe('status');
    expect(bar.textContent!.trim()).toBe('');

    fixture.componentInstance.previewing.set(true);
    fixture.detectChanges();
    expect(bar.textContent).toContain('Previewing a draft.');
    button('Back to current').focus();
    button('Back to current').click();
    expect(fixture.componentInstance.ended).toBe(1);
    expect(document.activeElement).toBe(button('Pause'));
  });
});
