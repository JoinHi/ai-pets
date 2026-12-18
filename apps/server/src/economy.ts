// 干粮记账。每一笔余额变动都写流水，余额和流水必须能对上。

import {
  BALANCE_CAP_GRAINS, DAILY_JOB_EARN_CAP_GRAINS, DAILY_SOCIAL_CAP_GRAINS, OUTING_COST_GRAINS, PANTRY_CLAIM_GRAINS,
  PANTRY_CLAIMS_PER_DAY, RATION_BELOW_GRAINS, SOCIAL_REWARD_GRAINS, SUBSIDY_GRAINS, type Lang, type SocialReward,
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

const dayStartOf = (now: number) => Date.parse(`${utcDay(now)}T00:00:00Z`);

function ledgerToday(db: Db, uid: string, reasonLike: string, now: number): { sum: number; count: number } {
  return db.get<{ sum: number; count: number }>(
    `SELECT COALESCE(SUM(delta), 0) AS sum, COUNT(*) AS count FROM food_ledger WHERE uid = ? AND reason LIKE ? AND created_at >= ?`,
    uid, reasonLike, dayStartOf(now),
  )!;
}

function playerBalance(db: Db, uid: string): number | null {
  const user = db.get<{ food_grains: number; is_system: number }>(`SELECT food_grains, is_system FROM users WHERE uid = ?`, uid);
  return !user || user.is_system ? null : user.food_grains;
}

/**
 * 发放工序奖励，受余额上限和每日收益上限约束，超出的部分存进街坊粮仓。
 * 系统账号（官方保底）的奖励不入账，也不进粮仓。
 */
export function creditJobReward(db: Db, uid: string, amount: number, refId: string, now: number): { credited: number; shared: number } {
  return db.tx(() => {
    const balance = playerBalance(db, uid);
    if (balance === null) return { credited: 0, shared: 0 };
    const credited = Math.max(0, Math.min(
      amount,
      DAILY_JOB_EARN_CAP_GRAINS - ledgerToday(db, uid, 'job_reward', now).sum,
      BALANCE_CAP_GRAINS - balance,
    ));
    addGrains(db, uid, credited, 'job_reward', refId, now);
    const shared = amount - credited;
    if (shared > 0) {
      db.run(
        `INSERT INTO pantry (donor_uid, amount, left_grains, ref_id, created_at) VALUES (?, ?, ?, ?, ?)`,
        uid, shared, shared, refId, now,
      );
    }
    return { credited, shared };
  });
}

/** 互动奖励，受每日合计上限和余额上限约束。返回实际到账的粒数。 */
export function creditSocial(db: Db, uid: string, kind: SocialReward, refId: string, now: number): number {
  return db.tx(() => {
    const balance = playerBalance(db, uid);
    if (balance === null) return 0;
    const credited = Math.max(0, Math.min(
      SOCIAL_REWARD_GRAINS[kind],
      DAILY_SOCIAL_CAP_GRAINS - ledgerToday(db, uid, 'social_%', now).sum,
      BALANCE_CAP_GRAINS - balance,
    ));
    addGrains(db, uid, credited, `social_${kind}`, refId, now);
    return credited;
  });
}

/** 每日口粮：每天一次，存粮低于 3 份就发。宠物在外面也照发。 */
export function maybeSubsidize(db: Db, uid: string, now: number): boolean {
  return db.tx(() => {
    const day = utcDay(now);
    const user = db.get<{ food_grains: number; last_subsidy_day: string | null; is_system: number }>(
      `SELECT food_grains, last_subsidy_day, is_system FROM users WHERE uid = ?`, uid,
    );
    if (!user || user.is_system || user.food_grains >= RATION_BELOW_GRAINS || user.last_subsidy_day === day) return false;
    db.run(`UPDATE users SET last_subsidy_day = ? WHERE uid = ?`, day, uid);
    addGrains(db, uid, SUBSIDY_GRAINS, 'subsidy', null, now);
    return true;
  });
}

/** 下一次刷新每日口粮和各项每日上限的时间。 */
export function nextDayAt(now: number): number {
  return dayStartOf(now) + 86_400_000;
}

/** 粮仓现状，以及这位玩家现在能不能领。 */
export function pantryState(db: Db, uid: string, now: number) {
  const grains = db.get<{ s: number }>(`SELECT COALESCE(SUM(left_grains), 0) AS s FROM pantry WHERE left_grains > 0`)!.s;
  const claimsLeft = Math.max(0, PANTRY_CLAIMS_PER_DAY - ledgerToday(db, uid, 'pantry', now).count);
  const balance = playerBalance(db, uid);
  const needy = balance !== null && balance < Math.min(...Object.values(OUTING_COST_GRAINS));
  return { grains, claims_left: claimsLeft, needy, can_claim: needy && claimsLeft > 0 && grains >= PANTRY_CLAIM_GRAINS };
}

/** 从粮仓领一份，先存进来的先发。返回这份口粮来自哪些写手。 */
export function claimPantry(db: Db, uid: string, now: number, lang: Lang = 'zh'): { grains: number; donors: string[] } {
  return db.tx(() => {
    const en = lang === 'en';
    const state = pantryState(db, uid, now);
    if (!state.needy) throw new HttpError(409, en ? 'You still have enough for an outing—leave this one for a hungry neighbor!' : '你的干粮还够出一次门，先留给更需要的街坊吧');
    if (!state.claims_left) throw new HttpError(409, en ? 'You have used today\'s pantry visits. Come back after the daily reset!' : '今天的粮仓份额领完啦，等明天刷新再来吧');
    if (!state.can_claim) throw new HttpError(409, en ? 'The pantry is empty right now' : '粮仓现在空空的，晚点再来看看吧');
    const donors: string[] = [];
    let need = PANTRY_CLAIM_GRAINS;
    const rows = db.all<{ id: number; left_grains: number; nickname: string }>(
      `SELECT p.id, p.left_grains, u.nickname FROM pantry p JOIN users u ON u.uid = p.donor_uid WHERE p.left_grains > 0 ORDER BY p.id LIMIT ?`,
      PANTRY_CLAIM_GRAINS,
    );
    for (const row of rows) {
      if (need <= 0) break;
      const take = Math.min(need, row.left_grains);
      db.run(`UPDATE pantry SET left_grains = left_grains - ? WHERE id = ?`, take, row.id);
      need -= take;
      if (!donors.includes(row.nickname)) donors.push(row.nickname);
    }
    addGrains(db, uid, PANTRY_CLAIM_GRAINS, 'pantry', null, now);
    return { grains: PANTRY_CLAIM_GRAINS, donors };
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
