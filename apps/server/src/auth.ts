import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { parseCookie, stringifySetCookie } from 'cookie';
import { hashToken, newToken, type Db } from './db.ts';
import type { Config } from './config.ts';
import { HttpError } from './economy.ts';
import type { WorkerRow } from './engine.ts';
import { pickText, reqLang } from './serverI18n.ts';

export interface UserRow {
  uid: string;
  nickname: string;
  food_grains: number;
  reputation: number;
  trust_tier: number;
}

declare module 'fastify' {
  interface FastifyInstance {
    secureCookies: boolean;
    devSignup: boolean;
    limit: (req: FastifyRequest, key: string, max: number, duration: number) => void;
  }
}

export function securityHooks(app: FastifyInstance, config: Config) {
  app.decorate('secureCookies', config.publicOrigin.startsWith('https:'));
  app.decorate('devSignup', config.devSignup);
  const buckets = new Map<string, { expires: number; count: number }>();
  app.decorate('limit', (req: FastifyRequest, key: string, max: number, duration: number) => {
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.expires <= now) {
      if (buckets.size >= 20000) {
        for (const [id, entry] of buckets) if (entry.expires <= now) buckets.delete(id);
        if (buckets.size >= 20000) throw new HttpError(429, 'Too many requests');
      }
      bucket = { expires: now + duration, count: 0 };
      buckets.set(key, bucket);
    }
    if (++bucket.count > max) throw new HttpError(429, pickText(reqLang(req), '操作太频繁，请稍后再试', 'Too many attempts. Please try again later.'));
  });
  app.addHook('onRequest', async (req, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'no-referrer')
      .header('x-frame-options', 'DENY').header('content-security-policy', "frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
    if (req.url.startsWith('/files/')) reply.header('content-security-policy', "default-src 'none'; sandbox");
    const route = req.routeOptions.url ?? '';
    if (!route.startsWith('/api/')) return;
    reply.header('cache-control', 'private, no-store');
    if (['GET','HEAD'].includes(req.method) || route.startsWith('/api/jobs/')) return;
    // 自定义头强制跨域浏览器预检，服务不开放 CORS。仅本机开发脚本可使用旧式 API。
    const origin = req.headers.origin;
    const loopbackDev = config.devSignup && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin ?? '');
    if ((origin && origin !== config.publicOrigin && !loopbackDev) ||
        (!config.devSignup && req.headers['x-pets'] !== '1') ||
        (req.headers.cookie && req.headers['x-pets'] !== '1')) {
      throw new HttpError(403, 'Invalid request origin');
    }
  });
}

function name(req: FastifyRequest, key: string) {
  return (req.server.secureCookies ? '__Host-' : '') + 'pets_' + key;
}

export function cookie(req: FastifyRequest, key: string) {
  return parseCookie(req.headers.cookie ?? '')[name(req, key)] ?? '';
}

export function setCookie(req: FastifyRequest, reply: FastifyReply, key: string, value: string, seconds: number) {
  reply.header('set-cookie', stringifySetCookie({
    name: name(req, key), value, maxAge: seconds, httpOnly: true, secure: req.server.secureCookies,
    path: '/', sameSite: 'lax',
  }));
}

export function sessionUid(db: Db, req: FastifyRequest) {
  const token = cookie(req, 'session');
  if (!token) return undefined;
  return db.get<{ uid: string }>('SELECT uid FROM sessions WHERE token_hash=? AND expires_at>?', hashToken(token), Date.now())?.uid;
}

export function endSession(db: Db, req: FastifyRequest, reply: FastifyReply) {
  db.run('DELETE FROM sessions WHERE token_hash=?', hashToken(cookie(req, 'session')));
  setCookie(req, reply, 'session', '', 0);
}

export function signIn(db: Db, req: FastifyRequest, reply: FastifyReply, uid: string) {
  const token = newToken();
  const lifetime = 30 * 86400;
  db.tx(() => {
    db.run('DELETE FROM sessions WHERE token_hash=?', hashToken(cookie(req, 'session')));
    db.run('INSERT INTO sessions VALUES(?,?,?)', hashToken(token), uid, Date.now() + lifetime * 1000);
    db.run('DELETE FROM sessions WHERE uid=? AND token_hash IN (SELECT token_hash FROM sessions WHERE uid=? ORDER BY expires_at DESC, rowid DESC LIMIT -1 OFFSET 10)', uid, uid);
  });
  setCookie(req, reply, 'session', token, lifetime);
}

export function requireUser(db: Db, req: FastifyRequest): UserRow {
  const uid = sessionUid(db, req);
  const legacy = !uid && req.server.devSignup && req.headers.authorization?.startsWith('Bearer ');
  const user = db.get<UserRow & { last_active_at: number | null }>(
    `SELECT uid,nickname,food_grains,reputation,trust_tier,last_active_at FROM users
      WHERE ${legacy ? 'token_hash' : 'uid'}=? AND is_system=0`,
    legacy ? hashToken(req.headers.authorization!.slice(7).trim()) : uid ?? null,
  );
  if (!user) throw new HttpError(401, pickText(reqLang(req), '请先登录', 'Please sign in first'));
  const { last_active_at, ...player } = user;
  if (!last_active_at || last_active_at < Date.now() - 300_000) {
    db.run('UPDATE users SET last_active_at=? WHERE uid=?', Date.now(), user.uid);
  }
  return player;
}

export function requireWorker(db: Db, req: FastifyRequest): WorkerRow {
  const h = req.headers.authorization;
  const worker = h?.startsWith('Bearer ') && db.get<WorkerRow>(
    `SELECT worker_id, owner_uid, kind FROM workers WHERE token_hash = ? AND kind IN ('official', 'mock')`, hashToken(h.slice(7).trim()),
  );
  if (!worker) throw new HttpError(401, pickText(reqLang(req), '写手令牌无效', 'Invalid worker token'));
  return worker;
}
