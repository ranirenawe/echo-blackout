import { describe, expect, it } from 'vitest';
import { parseClientMsg } from '../shared/net/protocol';

const input = { mx: 1, my: -0.5, aim: 1.2, shoot: true, light: true, skill: false };
const raw = (o: unknown) => JSON.stringify(o);

describe('parseClientMsg', () => {
  it('accepts every valid message', () => {
    const ok = [
      { t: 'hello', token: 'a'.repeat(43) }, { t: 'queue', queue: 'blackout' }, { t: 'cancel' },
      { t: 'input', seq: 7, i: input }, { t: 'input', seq: 8, i: { ...input, tx: 300, ty: 400, sneak: true } },
      { t: 'pick', index: 2 }, { t: 'surrender' }, { t: 'ping', at: 123.5 },
    ];
    for (const m of ok) expect(parseClientMsg(raw(m))).toEqual(m);
  });

  it('rejects broken or unknown messages', () => {
    const bad = ['{', 'null', '[]', '"hi"', raw({ t: 'nope' }), raw({}), raw({ t: 'queue' }), raw({ t: 'queue', queue: 5 }),
      raw({ t: 'hello', token: 'x'.repeat(65) }), raw({ t: 'input', seq: 1, i: { ...input, mx: '1' } }),
      raw({ t: 'input', seq: 1, i: { ...input, aim: null } }), raw({ t: 'input', seq: -1, i: input }),
      raw({ t: 'input', seq: 1.5, i: input }), raw({ t: 'input', seq: 1 }), raw({ t: 'input', seq: 1, i: { ...input, shoot: 1 } }),
      raw({ t: 'pick', index: 3 }), raw({ t: 'pick', index: -1 }), raw({ t: 'ping', at: 'now' }),
      raw({ t: 'cancel', pad: 'x'.repeat(2000) })];
    for (const m of bad) expect(parseClientMsg(m), m.slice(0, 60)).toBeNull();
  });

  it('clamps movement and drops unknown input fields', () => {
    const m = parseClientMsg(raw({ t: 'input', seq: 1, i: { ...input, mx: 5, my: -9, extra: 'x' } }));
    expect(m).toEqual({ t: 'input', seq: 1, i: { ...input, mx: 1, my: -1 } });
  });

  it('keeps aim inside one turn', () => {
    const m = parseClientMsg(raw({ t: 'input', seq: 1, i: { ...input, aim: 100 } }));
    expect(m && m.t === 'input' && Math.abs(m.i.aim) <= Math.PI).toBe(true);
  });
});
