import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION, type Verdict } from '../src/engine';

describe('engine smoke', () => {
  it('exposes a version string', () => {
    expect(typeof ENGINE_VERSION).toBe('string');
    expect(ENGINE_VERSION.length).toBeGreaterThan(0);
  });

  it('exposes the 4-state verdict union', () => {
    const verdicts: Verdict[] = [
      'SATISFIED',
      'VIOLATED',
      'INDETERMINATE',
      'NOT_APPLICABLE',
    ];
    expect(verdicts).toHaveLength(4);
  });
});
