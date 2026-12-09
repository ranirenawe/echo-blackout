import { describe, expect, it } from 'vitest';
import { InputGate } from '../client/net/inputGate';

describe('InputGate', () => {
  it('only lets inputs through between a match start and the next connection change', () => {
    const g = new InputGate();
    expect(g.open).toBe(false);
    g.onStart(); expect(g.open).toBe(true);
    g.onSocketState('reconnecting'); expect(g.open).toBe(false);
    g.onSocketState('open'); expect(g.open).toBe(false);      // connected again, but the server hasn't put us back yet
    g.onStart(); expect(g.open).toBe(true);                   // rejoined: inputs count from 0 again
    g.onSocketState('closed'); expect(g.open).toBe(false);
  });
});
