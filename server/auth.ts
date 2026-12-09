/**
 * Guest accounts and sessions. A session token is 32 random bytes sent as a
 * Bearer token; the database keeps only its SHA-256 hash, so a leaked
 * database can't be used to log in.
 */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db';
import { NAME_RE, guestName, isCleanName, isUniqueViolation } from './names';
import { createProfile, loadProfile } from './profiles';

export interface SessionUser { id: string; name: string }
declare module 'fastify' { interface FastifyRequest { user: SessionUser } }

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
const cryptoRand = () => randomInt(0, 1_000_000) / 1_000_000;
const AUTH_LIMIT = { rateLimit: { max: 10, timeWindow: '1 minute' } };

/** Looks the token up. Returns null for anything that isn't a live session. */
export async function userForToken(db: Db, token: string): Promise<SessionUser | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const { rows } = await db.query<SessionUser>(
    `update sessions s set last_seen = now() from users u
      where s.token_hash = $1 and u.id = s.user_id returning u.id, u.display_name as name`, [hashToken(token)]);
  return rows[0] ?? null;
}

export function authRoutes(app: FastifyInstance, db: Db){
  /** preHandler for routes that need a signed-in player. */
  const requireUser = async (req: FastifyRequest, reply: FastifyReply) => {
    const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
    const user = m ? await userForToken(db, m[1]) : null;
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    req.user = user;
  };
  app.decorateRequest('user', null as unknown as SessionUser);

  app.post('/auth/guest', { config: AUTH_LIMIT }, async (_req, reply) => {
    const token = randomBytes(32).toString('base64url');
    for (let attempt = 0; ; attempt++){
      const name = guestName(cryptoRand);
      try {
        const user = await db.tx(async q => {
          const { rows } = await q.query<{ id: string }>('insert into users (display_name) values ($1) returning id', [name]);
          await createProfile(q, rows[0].id);
          await q.query('insert into sessions (token_hash, user_id) values ($1, $2)', [hashToken(token), rows[0].id]);
          return { id: rows[0].id, name };
        });
        return reply.code(201).send({ token, user });
      } catch (e) {
        if (!isUniqueViolation(e) || attempt >= 5) throw e;   // name collision: try another
      }
    }
  });

  app.post('/auth/logout', { preHandler: requireUser }, async (req, reply) => {
    const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')!;
    await db.query('delete from sessions where token_hash = $1', [hashToken(m[1])]);
    return reply.code(204).send();
  });

  app.get('/me', { preHandler: requireUser }, async req => ({ user: req.user, profile: await loadProfile(db, req.user.id) }));

  app.patch('/me/name', { preHandler: requireUser }, async (req, reply) => {
    const name = (req.body as { name?: unknown } | null)?.name;
    if (typeof name !== 'string' || !NAME_RE.test(name) || !isCleanName(name)) return reply.code(400).send({ error: 'bad_name' });
    try {
      await db.query('update users set display_name = $2 where id = $1', [req.user.id, name]);
    } catch (e) {
      if (isUniqueViolation(e)) return reply.code(409).send({ error: 'name_taken' });
      throw e;
    }
    return { user: { id: req.user.id, name } };
  });

  return { requireUser };
}
