import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { ORIGIN, testApp } from './helpers';

describe('shutdown', () => {
  it('app.close() finishes even with a player connected', async () => {
    const { app, db } = await testApp();
    await app.listen({ port: 0, host: '127.0.0.1' });
    const ws = new WebSocket(`ws://127.0.0.1:${(app.server.address() as { port: number }).port}/play`, { origin: ORIGIN });
    await new Promise(r => ws.once('open', r));
    const done = await Promise.race([app.close().then(() => 'closed'), new Promise(r => setTimeout(() => r('hung'), 3000))]);
    expect(done).toBe('closed');
    await db.close();
  });
});
