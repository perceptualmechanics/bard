import { TestBed } from '@angular/core/testing';
import { ScriptStore } from './script.store';
import { VersionList } from './version-list';

async function render() {
  const fixture = TestBed.createComponent(VersionList);
  document.body.appendChild(fixture.nativeElement);
  const scripts = TestBed.inject(ScriptStore);
  scripts.apply('INT. A', 'Adds a room.');
  scripts.apply('INT. B', 'Moves it outside.');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, scripts };
}

describe('VersionList', () => {
  afterEach(() => document.body.replaceChildren());

  it('lists every version with its summary, marking the staged one', async () => {
    const { el } = await render();
    expect(el.querySelector('summary')!.textContent).toBe('Versions · 3');
    const rows = [...el.querySelectorAll('li')];
    expect(rows.map(r => r.querySelector('.text')!.textContent)).toEqual([
      'Version 1: The example scene, The Bridge.',
      'Version 2: Adds a room.',
      'Version 3: Moves it outside.',
    ]);
    expect(rows.map(r => r.getAttribute('aria-current'))).toEqual([null, null, 'true']);
    expect(rows[2].querySelector('button')).toBeNull();
  });

  it('gives each Restore button its own name', async () => {
    const { el } = await render();
    expect([...el.querySelectorAll('button')].map(b => b.textContent!.trim())).toEqual([
      'Restore version 1',
      'Restore version 2',
    ]);
  });

  it('restores a version, says so, and keeps focus on its row', async () => {
    const { el, fixture, scripts } = await render();
    el.querySelector('button')!.click();
    await fixture.whenStable();
    expect(scripts.staged().number).toBe(1);
    expect(el.querySelector('[role="status"]')!.textContent).toBe('Version 1 is on stage.');
    expect(document.activeElement).toBe(el.querySelector('li[data-version="1"]'));
    expect(el.querySelector('li[data-version="1"]')!.getAttribute('aria-current')).toBe('true');
  });
});
