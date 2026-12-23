import { describe, expect, it } from 'vitest';
import type { ClientMsg } from '../shared/net/protocol';
import { QueueRequest } from '../client/net/queueRequest';

/** A stand-in connection: `up` says whether messages get through. */
function setup(up: boolean){
  const sent: ClientMsg[] = [], line = { up };
  const q = new QueueRequest(m => { if (line.up) sent.push(m); return line.up; });
  return { q, sent, line };
}
const queue = { t: 'queue', queue: 'blackout' };

describe('QueueRequest', () => {
  it('queues at once when connected, and only once', () => {
    const { q, sent } = setup(true);
    expect(q.find('blackout')).toBe(true);
    q.onWelcome();
    expect(sent).toEqual([queue]);
  });
  it('pressed while still connecting: queues as soon as the server greets you', () => {
    const { q, sent, line } = setup(false);
    expect(q.find('blackout')).toBe(false);
    line.up = true; q.onSocketState('open'); expect(sent).toEqual([]);     // open, but not signed in yet
    expect(q.onWelcome()).toBe(true);
    expect(sent).toEqual([queue]);
  });
  it('queues again after the connection drops while searching', () => {
    const { q, sent } = setup(true);
    q.find('blackout'); q.onSocketState('reconnecting'); q.onSocketState('open'); q.onWelcome();
    expect(sent).toEqual([queue, queue]);
  });
  it('does not queue after cancelling or once a match started', () => {
    const { q, sent, line } = setup(false);
    q.find('blackout'); q.stop(); line.up = true; q.onSocketState('open');
    expect(q.onWelcome()).toBe(false);
    expect(sent).toEqual([]);
  });
});
