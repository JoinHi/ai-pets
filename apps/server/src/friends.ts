// 好友、拉黑、串门权限与指定出行每日次数统计（供路由与调度引擎共用）。

import { type RoomVisibility } from '@pets/shared';
import { pairKey, utcDay, type Db } from './db.ts';
import { relationshipKey } from './context.ts';

export type FriendshipRelation =
  | 'self'
  | 'friends'
  | 'pending_out'
  | 'pending_in'
  | 'blocked_by_me'
  | 'none';

export function hasBlocked(db: Db, blockerUid: string, blockedUid: string): boolean {
  return Boolean(
    db.get(`SELECT 1 FROM user_blocks WHERE blocker_uid = ? AND blocked_uid = ?`, blockerUid, blockedUid),
  );
}

/** 任一方拉黑另一方即返回 true。 */
export function isBlocked(db: Db, uidA: string, uidB: string): boolean {
  if (uidA === uidB) return false;
  return Boolean(
    db.get(
      `SELECT 1 FROM user_blocks WHERE (blocker_uid = ? AND blocked_uid = ?) OR (blocker_uid = ? AND blocked_uid = ?)`,
      uidA, uidB, uidB, uidA,
    ),
  );
}

export function areFriends(db: Db, uidA: string, uidB: string): boolean {
  if (uidA === uidB) return false;
  const [low, high] = pairKey(uidA, uidB);
  return Boolean(
    db.get(`SELECT 1 FROM friendships WHERE user_low = ? AND user_high = ? AND status = 'accepted'`, low, high),
  );
}

/** 返回给前端的关系。被对方拉黑时表现为 none，不向当事人透露。 */
export function friendshipStatus(db: Db, meUid: string, otherUid: string): FriendshipRelation {
  if (meUid === otherUid) return 'self';
  if (hasBlocked(db, meUid, otherUid)) return 'blocked_by_me';
  const [low, high] = pairKey(meUid, otherUid);
  const row = db.get<{ status: string; initiator_uid: string }>(
    `SELECT status, initiator_uid FROM friendships WHERE user_low = ? AND user_high = ?`,
    low, high,
  );
  if (!row) return 'none';
  if (row.status === 'accepted') return 'friends';
  return row.initiator_uid === meUid ? 'pending_out' : 'pending_in';
}

/** 校验两只宠物是否确实共同完成过至少一场奇遇。 */
export function havePetsMet(db: Db, petAId: string, petBId: string): boolean {
  if (petAId === petBId) return false;
  const [low, high] = relationshipKey(petAId, petBId);
  return Boolean(
    db.get(`SELECT 1 FROM relationships WHERE pet_low = ? AND pet_high = ? AND encounter_count >= 1`, low, high),
  );
}

/** 校验两位玩家是否共同完成过至少一场双人奇遇。 */
export function haveUsersMet(db: Db, uidA: string, uidB: string): boolean {
  if (uidA === uidB) return false;
  return Boolean(
    db.get(
      `SELECT 1 FROM encounters
       WHERE kind = 'pair' AND status = 'done'
         AND ((owner_a_uid = ? AND owner_b_uid = ?) OR (owner_a_uid = ? AND owner_b_uid = ?))
       LIMIT 1`,
      uidA, uidB, uidB, uidA,
    ),
  );
}

export function canVisitRoom(
  db: Db,
  viewerUid: string,
  hostUid: string,
): { ok: boolean; reason?: 'blocked' | 'private' | 'friends_only' | 'met_only' | 'not_found' } {
  if (viewerUid === hostUid) return { ok: true };
  const host = db.get<{ room_visibility: RoomVisibility; is_system: number }>(
    `SELECT room_visibility, is_system FROM users WHERE uid = ?`, hostUid,
  );
  if (!host || host.is_system) return { ok: false, reason: 'not_found' };
  if (isBlocked(db, viewerUid, hostUid)) return { ok: false, reason: 'blocked' };
  const vis = host.room_visibility ?? 'friends_only';
  if (vis === 'private') return { ok: false, reason: 'private' };
  if (vis === 'public') return { ok: true };
  if (areFriends(db, viewerUid, hostUid)) return { ok: true };
  if (vis === 'met' && haveUsersMet(db, viewerUid, hostUid)) return { ok: true };
  return { ok: false, reason: vis === 'met' ? 'met_only' : 'friends_only' };
}

/**
 * 统计同对好友在当日（UTC 日）的指定出行次数（双向约伴 + 请客客串合计）。
 * 口径：仅计仍在等待中（waiting）、写作中（building）或已完成（done）的记录；
 * 主动召回、好友婉拒、超时退粮、复查退粮与故事失败退款均不占次数。
 */
export function countPairOutingsToday(
  db: Db,
  uidA: string,
  uidB: string,
  petAId: string,
  petBId: string,
  now: number,
): number {
  const dayStart = Date.parse(`${utcDay(now)}T00:00:00Z`);
  // 1. 已进入写作或已完成的指定好友奇遇（按 encounter 计，不重复计算双边 outing）
  const encCount = db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM encounters
     WHERE outing_relation IN ('friend_invite', 'friend_guest')
       AND status IN ('building', 'done')
       AND created_at >= ?
       AND ((owner_a_uid = ? AND owner_b_uid = ?) OR (owner_a_uid = ? AND owner_b_uid = ?))`,
    dayStart, uidA, uidB, uidB, uidA,
  )!.n;
  // 2. 尚未建奇遇、仍在 waiting 的双向约伴（按 outing_invites 计，一趟只计 1 次）
  const inviteWaiting = db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM outing_invites inv
     JOIN outings o ON o.outing_id = inv.from_outing_id
     WHERE inv.status IN ('pending', 'accepted')
       AND o.status = 'waiting'
       AND inv.created_at >= ?
       AND ((inv.from_uid = ? AND inv.to_uid = ?) OR (inv.from_uid = ? AND inv.to_uid = ?))`,
    dayStart, uidA, uidB, uidB, uidA,
  )!.n;
  // 3. 尚未建奇遇、仍在 waiting 的请客客串单
  const guestWaiting = db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM outings
     WHERE status = 'waiting' AND target_mode = 'guest' AND started_at >= ?
       AND ((owner_uid = ? AND target_pet_id = ?) OR (owner_uid = ? AND target_pet_id = ?))`,
    dayStart, uidA, petBId, uidB, petAId,
  )!.n;
  return encCount + inviteWaiting + guestWaiting;
}

/**
 * 统计目标玩家当日（UTC 日）被好友离线请客拉出门的次数。
 * 同样只计 waiting / building / done；失败、召回、复查退粮自动不计入。
 */
export function countGuestOutingsReceivedToday(
  db: Db,
  targetUid: string,
  targetPetId: string,
  now: number,
): number {
  const dayStart = Date.parse(`${utcDay(now)}T00:00:00Z`);
  const encCount = db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM encounters
     WHERE outing_relation = 'friend_guest' AND owner_b_uid = ?
       AND status IN ('building', 'done') AND created_at >= ?`,
    targetUid, dayStart,
  )!.n;
  const waitingCount = db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM outings
     WHERE status = 'waiting' AND target_mode = 'guest'
       AND target_pet_id = ? AND started_at >= ?`,
    targetPetId, dayStart,
  )!.n;
  return encCount + waitingCount;
}
