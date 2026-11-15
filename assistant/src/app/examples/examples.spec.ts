import { compileFountainScript } from 'bardjs';
import { EXAMPLES } from './examples';

describe('the example scenes', () => {
  it('each stage with no errors or warnings', () => {
    for (const { name, source } of EXAMPLES) {
      expect(compileFountainScript(source).diagnostics, name).toEqual([]);
    }
  });

  it('take their names from their title pages', () => {
    expect(EXAMPLES.map(e => e.name)).toEqual(['The Bridge', 'The Audition', 'Two Rooms']);
  });

  it('between them cover several figures, several scenes and a chorus line', () => {
    const compiled = EXAMPLES.map(e => compileFountainScript(e.source));
    expect(Math.max(...compiled.map(c => Object.keys(c.castNames).length))).toBeGreaterThanOrEqual(3);
    expect(Math.max(...compiled.map(c => c.scenes.length))).toBeGreaterThanOrEqual(2);
    expect(compiled.some(c => c.scenes.some(s => s.events.some(e => e.type === 'chorus' && e.text === 'THE END')))).toBe(true);
  });
});
