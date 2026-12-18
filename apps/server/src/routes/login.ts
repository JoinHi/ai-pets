import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { LIMITS, type Lang } from '@pets/shared';
import { cookie, endSession, sessionUid, setCookie, signIn } from '../auth.ts';
import type { Config } from '../config.ts';
import { hashToken, newToken, type Db } from '../db.ts';
import { HttpError } from '../economy.ts';
import { authorize, checkChallenge, linuxIdentity } from '../identity.ts';
import { admissions, enroll, needsInvite, type Identity } from '../registration.ts';
import { pickText, reqLang } from '../serverI18n.ts';

const ttl = 600;
interface Flow { expires: number; browser: string; verifier: string; session?: string }
interface Pending { expires: number; identity: Identity }

export function loginRoutes(app: FastifyInstance, db: Db, config: Config, checkName: (lang: Lang, name: string) => void) {
  // 单进程、短期且一次性的 OAuth 状态。重启后重新授权即可，不落库访问令牌。
  const flows = new Map<string, Flow>();
  const grants = new Map<string, Pending>();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const map of [flows, grants]) for (const [id, row] of map) if (row.expires <= now) map.delete(id);
    try { db.run('DELETE FROM sessions WHERE expires_at<=?', now); } catch { app.log.warn('Session cleanup failed'); }
  }, 60_000);
  cleanup.unref();
  app.addHook('onClose', async () => { clearInterval(cleanup); });

  function pending(req: FastifyRequest) {
    const item = grants.get(hashToken(cookie(req, 'grant')));
    return item && item.expires > Date.now() ? item.identity : undefined;
  }
  function clearGrant(req: FastifyRequest, reply: FastifyReply) {
    grants.delete(hashToken(cookie(req, 'grant')));
    setCookie(req, reply, 'grant', '', 0);
  }

  app.get('/api/auth/status', async req => {
    const uid = sessionUid(db, req);
    const identity = pending(req);
    const { mode, reason } = admissions(db, config);
    const waiting = identity && db.get('SELECT 1 FROM waitlist WHERE provider=? AND subject=?', identity.provider, identity.subject);
    return {
      signedIn: !!uid, linuxdo: !!config.linuxDo, development: config.devSignup, keySignup: !config.linuxDo,
      linked: !!uid && !!db.get("SELECT 1 FROM auth_identities WHERE provider='linuxdo' AND uid=?", uid),
      pending: !!identity, mode, reason, waiting: !!waiting,
      inviteRequired: needsInvite(mode, identity, config.minTrust),
      siteKey: config.turnstile?.siteKey ?? null,
    };
  });

  app.post('/api/auth/linuxdo/start', async (req, reply) => {
    app.limit(req, 'oauth:' + req.ip, 10, 60_000);
    if (!config.linuxDo || flows.size >= 5000) throw new HttpError(503, 'LINUX DO unavailable');
    const { link } = z.object({ link: z.boolean().default(false) }).parse(req.body);
    const uid = sessionUid(db, req);
    if (link !== !!uid) throw new HttpError(409, pickText(reqLang(req), '登录状态已变，请刷新页面', 'Session changed. Reload the page.'));
    const state = newToken();
    const browser = newToken();
    const { url, verifier } = authorize(config, state);
    flows.set(hashToken(state), {
      browser: hashToken(browser), verifier, expires: Date.now() + ttl * 1000,
      session: link ? hashToken(cookie(req, 'session')) : undefined,
    });
    clearGrant(req, reply);
    setCookie(req, reply, 'oauth', browser, ttl);
    return { url };
  });

  app.get('/api/auth/linuxdo/callback', async (req, reply) => {
    const { code, state } = req.query as Record<string, unknown>;
    const fail = () => reply.redirect('/?auth=failed');
    if (!config.linuxDo || typeof state !== 'string') return fail();
    const key = hashToken(state);
    const flow = flows.get(key);
    if (!flow || flow.expires <= Date.now() || flow.browser !== hashToken(cookie(req, 'oauth'))) return fail();
    flows.delete(key);
    setCookie(req, reply, 'oauth', '', 0);
    if (typeof code !== 'string' || !code || code.length > 4096) return fail();
    let identity: Identity;
    try { identity = await linuxIdentity(config, code, flow.verifier); } catch { return fail(); }
    const { provider, subject } = identity;
    const uid = sessionUid(db, req);
    const linked = db.get<{ uid: string }>('SELECT uid FROM auth_identities WHERE provider=? AND subject=?', provider, subject);
    if (flow.session) {
      if (!uid || flow.session !== hashToken(cookie(req, 'session'))) return fail();
      if (linked || db.get('SELECT 1 FROM auth_identities WHERE uid=? AND provider=?', uid, provider)) {
        return reply.redirect('/?auth=conflict');
      }
      db.tx(() => {
        db.run('INSERT INTO auth_identities VALUES(?,?,?,?)', provider, subject, uid, Date.now());
        db.run('DELETE FROM waitlist WHERE provider=? AND subject=?', provider, subject);
        db.run('UPDATE users SET token_hash=NULL WHERE uid=?', uid);
        db.run('DELETE FROM sessions WHERE uid=?', uid);
        signIn(db, req, reply, uid);
      });
      return reply.redirect('/?auth=linked');
    }
    if (uid) return fail();
    if (linked) {
      signIn(db, req, reply, linked.uid);
    } else {
      if (grants.size >= 5000) return fail();
      const grant = newToken();
      grants.set(hashToken(grant), { identity, expires: Date.now() + ttl * 1000 });
      setCookie(req, reply, 'grant', grant, ttl);
    }
    return reply.redirect('/');
  });

  app.post('/api/auth/register', async (req, reply) => {
    const lang = reqLang(req);
    const identity = pending(req);
    if (config.linuxDo && !identity) throw new HttpError(401, pickText(lang, '请重新用 LINUX DO 登录', 'Sign in with LINUX DO again'));
    if (sessionUid(db, req)) throw new HttpError(409, pickText(lang, '已经登录，请刷新', 'Already signed in. Reload the page.'));
    if (!config.devSignup) {
      app.limit(req, 'register:' + req.ip, 15, 600_000);
      if (identity) app.limit(req, 'signup:' + identity.subject, 5, 600_000);
    }
    const body = z.object({
      nickname: z.string().trim().min(1).max(LIMITS.nickname),
      invite_code: z.string().trim().max(100).optional(), challenge: z.string().max(2048).optional(),
    }).parse(req.body);
    checkName(lang, body.nickname);
    if (!await checkChallenge(config, body.challenge)) {
      throw new HttpError(403, pickText(lang, '人机验证失败，请重试', 'Verification failed, please retry.'));
    }
    if (identity && pending(req) !== identity) throw new HttpError(401, 'Authorization expired');
    const result = db.tx(() => {
      const account = enroll(db, config, lang, body.nickname, body.invite_code, identity);
      // 在事务内限制成功注册数，超限时连同邀请码和干粮一起回滚。
      if (!identity && !config.devSignup) app.limit(req, 'key-signup:' + req.ip, 3, 3_600_000);
      signIn(db, req, reply, account.uid);
      return account;
    });
    clearGrant(req, reply);
    return result.token ? result : { uid: result.uid };
  });

  app.post('/api/auth/waitlist', async req => {
    const identity = pending(req);
    const { reason } = admissions(db, config);
    if (!identity || !reason || reason === 'closed' || sessionUid(db, req)) throw new HttpError(403, 'Unavailable');
    app.limit(req, 'waitlist:' + req.ip, 10, 600_000);
    db.run('INSERT OR IGNORE INTO waitlist VALUES(?,?,?)', identity.provider, identity.subject, Date.now());
    return { ok: true };
  });

  app.post('/api/auth/legacy', async (req, reply) => {
    app.limit(req, 'legacy:' + req.ip, 10, 600_000);
    const { token } = z.object({ token: z.string().min(1).max(128) }).parse(req.body);
    const user = db.get<{ uid: string }>('SELECT uid FROM users WHERE token_hash=? AND is_system=0', hashToken(token));
    if (!user) throw new HttpError(401, pickText(reqLang(req), '登录钥匙无效，请检查是否复制完整。', 'Invalid key. Check that you copied the entire key.'));
    if (sessionUid(db, req)) throw new HttpError(409, 'Already signed in');
    clearGrant(req, reply);
    signIn(db, req, reply, user.uid);
    return { ok: true };
  });

  app.post('/api/auth/legacy/rotate', async (req, reply) => {
    const uid = sessionUid(db, req);
    if (!uid) throw new HttpError(401, 'Sign in first');
    app.limit(req, 'rotate:' + uid, 5, 600_000);
    const token = newToken();
    db.tx(() => {
      if (!db.run('UPDATE users SET token_hash=? WHERE uid=? AND token_hash IS NOT NULL AND is_system=0', hashToken(token), uid).changes) {
        throw new HttpError(403, 'Linked accounts cannot issue legacy keys');
      }
      db.run('DELETE FROM sessions WHERE uid=?', uid);
      signIn(db, req, reply, uid);
    });
    return { token };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    clearGrant(req, reply);
    endSession(db, req, reply);
    setCookie(req, reply, 'oauth', '', 0);
    return { ok: true };
  });
}
