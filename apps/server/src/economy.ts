// 干粮记账。每一笔余额变动都写流水，余额和流水必须能对上。

import {
  BALANCE_CAP_GRAINS, DAILY_JOB_EARN_CAP_GRAINS, SUBSIDY_GRAINS, type Lang,
} from '@pets/shared';
import type { Db } from './db.ts';
import { utcDay } from './db.ts';

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function addGrains(db: Db, uid: string, delta: number, reason: string, refId: string | null, now: number) {
  if (delta === 0) return;
  db.tx(() => {
    db.run(`UPDATE users SET food_grains = food_grains + ? WHERE uid = ?`, delta, uid);
    db.run(
      `INSERT INTO food_ledger (uid, delta, reason, ref_id, created_at) VALUES (?, ?, ?, ?, ?)`,
      uid, delta, reason, refId, now,
    );
  });
}

export function spendGrains(db: Db, uid: string, amount: number, reason: string, refId: string, now: number, lang: Lang = 'zh') {
  db.tx(() => {
    const user = db.get<{ food_grains: number }>(`SELECT food_grains FROM users WHERE uid = ?`, uid);
    if (!user || user.food_grains < amount) {
      throw new HttpError(402, lang === 'en' ? 'Not enough treats left!' : '干粮不够啦');
    }
    addGrains(db, uid, -amount, reason, refId, now);
  });
}

/**
 * 发放工序奖励，受余额上限和每日收益上限约束。返回实际到账的粒数。
 * 系统账号（官方保底）的奖励不入账：这部分干粮相当于被回收，靠归零补助回补。
 */
export function creditJobReward(db: Db, uid: string, amount: number, refId: string, now: number): number {
  return db.tx(() => {
    const user = db.get<{ food_grains: number; is_system: number }>(
      `SELECT food_grains, is_system FROM users WHERE uid = ?`, uid,
    );
    if (!user || user.is_system) return 0;
    const dayStart = Date.parse(`${utcDay(now)}T00:00:00Z`);
    const earned = db.get<{ s: number | null }>(
      `SELECT SUM(delta) AS s FROM food_ledger WHERE uid = ? AND reason = 'job_reward' AND created_at >= ?`,
      uid, dayStart,
    )?.s ?? 0;
    const credit = Math.max(0, Math.min(
      amount,
      DAILY_JOB_EARN_CAP_GRAINS - earned,
      BALANCE_CAP_GRAINS - user.food_grains,
    ));
    addGrains(db, uid, credit, 'job_reward', refId, now);
    return credit;
  });
}

/** 余额为 0 时每天补一份，只在归零时触发，不会造成通胀。 */
export function maybeSubsidize(db: Db, uid: string, now: number): boolean {
  return db.tx(() => {
    const day = utcDay(now);
    const user = db.get<{ food_grains: number; last_subsidy_day: string | null; is_system: number }>(
      `SELECT food_grains, last_subsidy_day, is_system FROM users WHERE uid = ?`, uid,
    );
    if (!user || user.is_system || user.food_grains > 0 || user.last_subsidy_day === day) return false;
    const wandering = db.get(`SELECT 1 FROM outings WHERE owner_uid = ? AND status != 'returned'`, uid);
    if (wandering) return false;
    db.run(`UPDATE users SET last_subsidy_day = ? WHERE uid = ?`, day, uid);
    addGrains(db, uid, SUBSIDY_GRAINS, 'subsidy', null, now);
    return true;
  });
}

/** 世界每日限额（例如野生物品投放量）。成功占用返回 true。 */
export function takeWorldQuota(db: Db, kind: string, limit: number, now: number): boolean {
  return db.tx(() => {
    const day = utcDay(now);
    const used = db.get<{ used: number }>(`SELECT used FROM world_quota WHERE day = ? AND kind = ?`, day, kind)?.used ?? 0;
    if (used >= limit) return false;
    db.run(
      `INSERT INTO world_quota (day, kind, used) VALUES (?, ?, 1)
       ON CONFLICT(day, kind) DO UPDATE SET used = used + 1`,
      day, kind,
    );
    return true;
  });
}

export function worldQuotaLeft(db: Db, kind: string, limit: number, now: number): boolean {
  const used = db.get<{ used: number }>(`SELECT used FROM world_quota WHERE day = ? AND kind = ?`, utcDay(now), kind)?.used ?? 0;
  return used < limit;
}
