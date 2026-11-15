import { TestBed } from '@angular/core/testing';
import { EXAMPLES } from '../examples/examples';
import { ScriptStore } from './script.store';

describe('ScriptStore', () => {
  let store: ScriptStore;
  beforeEach(() => (store = TestBed.inject(ScriptStore)));

  it('starts on the example scene as version 1', () => {
    expect(store.versions().map(v => v.number)).toEqual([1]);
    expect(store.staged().script).toBe(EXAMPLES[0].source);
    expect(store.showing()).toBe(EXAMPLES[0].source);
    expect(store.preview()).toBeNull();
  });

  it('stages each apply as the next version', () => {
    expect(store.apply('A', 'First change.')).toBe(2);
    expect(store.apply('B', 'Second change.')).toBe(3);
    expect(store.staged()).toEqual({ number: 3, script: 'B', summary: 'Second change.' });
    expect(store.showing()).toBe('B');
  });

  it('steps back without losing later versions, and applies after it go on the end', () => {
    store.apply('A', 'a');
    store.apply('B', 'b');
    store.restore(1);
    expect(store.staged().number).toBe(1);
    expect(store.versions()).toHaveLength(3);
    expect(store.apply('C', 'c')).toBe(4);
    expect(store.versions().map(v => v.script)).toEqual([EXAMPLES[0].source, 'A', 'B', 'C']);
  });

  it('ignores a version that does not exist', () => {
    store.restore(5);
    store.restore(0);
    expect(store.staged().number).toBe(1);
  });

  it('shows a preview over the staged version until it ends, an apply or a restore', () => {
    store.startPreview('draft');
    expect(store.showing()).toBe('draft');
    expect(store.staged().number).toBe(1);
    store.endPreview();
    expect(store.showing()).toBe(EXAMPLES[0].source);

    store.startPreview('draft');
    store.apply('final', 'x');
    expect(store.preview()).toBeNull();
    expect(store.showing()).toBe('final');

    store.startPreview('draft');
    store.restore(1);
    expect(store.showing()).toBe(EXAMPLES[0].source);
  });
});
