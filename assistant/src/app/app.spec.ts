import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })));
  afterEach(() => vi.unstubAllGlobals());

  it('opens on the example scene, with landmarks and one h1', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('h1').length).toBe(1);
    expect(el.querySelector('header h1')?.textContent).toBe('bard.js Script Assistant');
    expect(el.querySelector('main app-chat-panel')).toBeTruthy();
    expect(el.querySelector('main app-theater .summary')?.textContent).toContain('The Bridge');
    fixture.destroy();
  });
});
