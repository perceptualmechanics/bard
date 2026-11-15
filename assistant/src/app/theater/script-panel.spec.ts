import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { compileFountainScript } from 'bardjs';
import { ScriptPanel, fountainFileName } from './script-panel';

const BROKEN = 'Title: Broken\n\nINT. BAR\n\nBRIAN\nHello.\n(sighs)\n\nCUT TO:';

@Component({
  imports: [ScriptPanel],
  template: `<app-script-panel [source]="source()" [diagnostics]="diagnostics()" [title]="title()" />`,
})
class Host {
  readonly source = signal(BROKEN);
  readonly diagnostics = signal(compileFountainScript(BROKEN).diagnostics);
  readonly title = signal('Broken');
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) => [...el.querySelectorAll('button')].find(b => b.textContent?.trim() === label)!;
  return { fixture, el, button };
}

describe('ScriptPanel', () => {
  afterEach(() => vi.restoreAllMocks());

  it('names the file after the title', () => {
    expect(fountainFileName('The Bridge')).toBe('the-bridge.fountain');
    expect(fountainFileName("Ana's  Night, Part 2!")).toBe('ana-s-night-part-2.fountain');
    expect(fountainFileName('')).toBe('scene.fountain');
  });

  it('is a closed disclosure whose summary counts the problems', async () => {
    const { el } = await render();
    const details = el.querySelector('details')!;
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')!.textContent).toMatch(/Script\s*· 1 error\s*· 1 warning/);
  });

  it('lists each problem with its severity and source line', async () => {
    const { el } = await render();
    const items = [...el.querySelectorAll('.diagnostics li')].map(li => li.textContent!.replace(/\s+/g, ' ').trim());
    expect(items).toEqual([
      'Error, line 7: Parenthetical (sighs) has no dialogue after it.',
      'Warning, line 9: Transition "CUT TO:" is dropped: there\'s no camera to cut on.',
    ]);
  });

  it('shows every source line, so line numbers match the diagnostics', async () => {
    const { el } = await render();
    const lines = [...el.querySelectorAll('.source .line')].map(l => l.textContent);
    expect(lines).toEqual(BROKEN.split('\n'));
    expect(lines[6]).toBe('(sighs)');
  });

  it('shows no problem list for a clean script', async () => {
    const { el, fixture } = await render();
    fixture.componentInstance.source.set('INT. BAR\n\nQuiet.');
    fixture.componentInstance.diagnostics.set([]);
    await fixture.whenStable();
    expect(el.querySelector('.diagnostics')).toBeNull();
    expect(el.querySelector('summary')!.textContent!.trim()).toBe('Script');
  });

  it('copies the source, and says so either way', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { el, fixture, button } = await render();
    button('Copy').click();
    await fixture.whenStable();
    expect(writeText).toHaveBeenCalledWith(BROKEN);
    expect(el.querySelector('.status')!.textContent).toBe('Copied.');

    writeText.mockRejectedValue(new Error('denied'));
    button('Copy').click();
    await fixture.whenStable();
    expect(el.querySelector('.status')!.textContent).toMatch(/Couldn't copy/);
    vi.unstubAllGlobals();
  });

  it('downloads the source as a .fountain file and releases the URL', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:script');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('broken.fountain');
      expect(this.href).toBe('blob:script');
    });
    const { button, fixture } = await render();
    // Faked only now: Angular's scheduler runs on timers, and render() waits on it.
    vi.useFakeTimers();
    button('Download').click();
    expect(click).toHaveBeenCalledTimes(1);
    expect(await (create.mock.calls[0][0] as Blob).text()).toBe(BROKEN);
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:script');
    fixture.destroy();
    vi.useRealTimers();
  });
});
