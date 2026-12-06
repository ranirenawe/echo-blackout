import { describe, expect, it } from 'vitest';
import { buildApp } from '../../server/app';
import { openDb } from '../../server/db';

const ipSeen = async (proxyHops: number | undefined) => {
  const db = await openDb('memory://');
  const app = await buildApp({ db, allowedOrigin: 'http://x', proxyHops });
  app.get('/ip', async req => req.ip);
  const r = await app.inject({ url: '/ip', remoteAddress: '10.0.0.1', headers: { 'x-forwarded-for': '6.6.6.6, 2.2.2.2' } });
  await app.close(); await db.close();
  return r.body;
};

describe('client address behind proxies', () => {
  it('ignores X-Forwarded-For when there is no proxy', async () => { expect(await ipSeen(undefined)).toBe('10.0.0.1'); });
  it('trusts only the hop the proxy added, not what the client wrote', async () => { expect(await ipSeen(1)).toBe('2.2.2.2'); });
});
