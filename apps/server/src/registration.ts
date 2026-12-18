import { SIGNUP_GRAINS, type Lang } from '@pets/shared';
import type { Config, Mode } from './config.ts';
import { hashToken, newId, newToken, generateHouseCode, type Db } from './db.ts';
import { addGrains, HttpError } from './economy.ts';
import { pickText } from './serverI18n.ts';

export interface Identity {
  provider: 'linuxdo' | 'github';
  subject: string;
  trust: number;
}
export interface Rules { mode: Mode; total: number; daily: number }

export function admissions(db: Db, config: Config, now = Date.now()) {
  const rules = db.get<Rules>('SELECT mode,total,daily FROM registration_settings WHERE singleton=1') ??
    { mode: config.registrationMode, total: config.registrationCap, daily: config.dailyCap };
  const day = 86_400_000;
  const midnight = Math.floor((now + 8 * 3600_000) / day) * day - 8 * 3600_000;
  const { players, today } = db.get<{ players: number; today: number }>(
    `SELECT (SELECT count(*) FROM users WHERE is_system=0) players,
            (SELECT count(*) FROM users WHERE is_system=0 AND created_at>=?) today`, midnight)!;
  const reason = rules.mode === 'closed' ? 'closed'
    : rules.total > 0 && players >= rules.total ? 'full'
    : rules.daily > 0 && today >= rules.daily ? 'daily'
    : rules.mode === 'waitlist' ? 'waitlist' : null;
  return { ...rules, players, today, reason };
}

export function issueInvite(db: Db, now: number, days: number, target: string | null, issuer: string) {
  const code = newToken();
  const id = newId('inv');
  db.run(`INSERT INTO invite_codes(id,code_hash,issued_by,target_linuxdo,created_at,expires_at)
          VALUES(?,?,?,?,?,?)`, id, hashToken(code), issuer, target, now, now + days * 86_400_000);
  return { id, code };
}

export function needsInvite(mode: Mode, identity: Identity | undefined, minTrust: number) {
  return mode === 'invite' || (mode === 'limited' && (!identity || identity.provider !== 'linuxdo' || identity.trust < minTrust));
}

export function enroll(db: Db, config: Config, lang: Lang, nickname: string, code: string | undefined, identity?: Identity) {
  return db.tx(() => {
    const now = Date.now();
    if (!identity && config.linuxDo) throw new HttpError(401, pickText(lang, '请先用 LINUX DO 登录', 'Please sign in with LINUX DO'));
    const { reason, mode } = admissions(db, config, now);
    if (reason) throw new HttpError(403, pickText(lang, '暂时没有注册名额，请稍后再试', 'Registration is currently unavailable'));
    if (identity && db.get('SELECT 1 FROM auth_identities WHERE provider=? AND subject=?', identity.provider, identity.subject)) {
      throw new HttpError(409, pickText(lang, '账号已存在，请重新登录', 'Account already exists. Sign in again.'));
    }
    const uid = newId('u');
    const token = identity ? null : newToken();
    const houseCode = generateHouseCode(db);
    db.run(
      'INSERT INTO users(uid,nickname,token_hash,house_code,last_lang,created_at,last_active_at) VALUES(?,?,?,?,?,?,?)',
      uid, nickname, token && hashToken(token), houseCode, lang, now, now,
    );
    if (needsInvite(mode, identity, config.minTrust)) {
      const result = db.run(`UPDATE invite_codes SET used_at=?,used_by=?
        WHERE code_hash=? AND used_at IS NULL AND revoked_at IS NULL AND expires_at>?
          AND (target_linuxdo IS NULL OR target_linuxdo=?)`,
        now, uid, hashToken(code ?? ''), now, identity?.provider === 'linuxdo' ? identity.subject : null);
      if (!result.changes) throw new HttpError(403, pickText(lang, '邀请码无效、已过期或不适用于此账号', 'Invalid, expired or ineligible invitation'));
    }
    if (identity) {
      db.run('INSERT INTO auth_identities VALUES(?,?,?,?)', identity.provider, identity.subject, uid, now);
      db.run('DELETE FROM waitlist WHERE provider=? AND subject=?', identity.provider, identity.subject);
    }
    addGrains(db, uid, SIGNUP_GRAINS, 'signup', null, now);
    return { uid, token };
  });
}
