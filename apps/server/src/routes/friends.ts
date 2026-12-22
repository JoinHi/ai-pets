// 好友与串门路由：门牌号搜友、奇遇/熟宠结缘、双向确认、拉黑、约伴纸条处置、只读串门与像素脚印。

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  FOOTPRINT_STICKERS, HOUSE_CODE_LEN, ROOM_VISIBILITIES, normalizeHouseCode,
  type Lang, type RoomVisibility,
} from '@pets/shared';
import { requireUser } from '../auth.ts';
import { newId, pairKey, utcDay } from '../db.ts';
import { HttpError } from '../economy.ts';
import type { Engine } from '../engine.ts';
import { relationshipKey } from '../context.ts';
import {
  areFriends, canVisitRoom, countGuestOutingsReceivedToday, countPairOutingsToday,
  friendshipStatus, hasBlocked, havePetsMet, isBlocked,
} from '../friends.ts';
import { pickText, reqLang } from '../serverI18n.ts';

function safeVoiceNotes(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function friendRoutes(app: FastifyInstance, engine: Engine) {
  const db = engine.db;

  function myPet(uid: string) {
    return db.get<{ pet_id: string; name: string; pixel_icon_url: string | null }>(
      `SELECT pet_id, name, pixel_icon_url FROM pets WHERE owner_uid = ?`, uid,
    );
  }

  // ───── 街坊通讯录总览 ─────

  app.get('/api/friends', async (req) => {
    const user = requireUser(db, req);
    const now = Date.now();
    if (engine.expireFriendInvites(now)) engine.notifyWork();

    const self = db.get<{ house_code: string; room_visibility: RoomVisibility; allow_guest_outing: number }>(
      `SELECT house_code, room_visibility, allow_guest_outing FROM users WHERE uid = ?`, user.uid,
    )!;
    const pet = myPet(user.uid);

    // 1. 已互为好友列表
    const friendRows = db.all<{
      other_uid: string; nickname: string; house_code: string | null; room_visibility: RoomVisibility; allow_guest_outing: number;
      pet_id: string | null; pet_name: string | null; pet_icon: string | null; catchphrase: string | null; pet_status: string | null;
      since: number;
    }>(
      `SELECT CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END AS other_uid,
              u.nickname, u.house_code, u.room_visibility, u.allow_guest_outing,
              p.pet_id, p.name AS pet_name, p.pixel_icon_url AS pet_icon, p.catchphrase, p.status AS pet_status,
              f.updated_at AS since
       FROM friendships f
       JOIN users u ON u.uid = CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END
       LEFT JOIN pets p ON p.owner_uid = u.uid
       WHERE (f.user_low = ? OR f.user_high = ?) AND f.status = 'accepted'
       ORDER BY f.updated_at DESC`,
      user.uid, user.uid, user.uid, user.uid,
    );

    const friendUids = new Set<string>();
    const friends = friendRows.map((r) => {
      friendUids.add(r.other_uid);
      let relationship: { type: string; encounter_count: number; intimacy: number; tension: number; last_encounter_id: string | null } | null = null;
      if (pet && r.pet_id) {
        const [low, high] = relationshipKey(pet.pet_id, r.pet_id);
        relationship = db.get(
          `SELECT type, encounter_count, intimacy, tension, last_encounter_id FROM relationships WHERE pet_low = ? AND pet_high = ?`,
          low, high,
        ) ?? null;
      }
      const waitingPublic = Boolean(
        r.pet_id && db.get(
          `SELECT 1 FROM outings WHERE owner_uid = ? AND status = 'waiting' AND mode = 'pair' AND target_mode IS NULL`,
          r.other_uid,
        ),
      );
      const pairToday = pet && r.pet_id ? countPairOutingsToday(db, user.uid, r.other_uid, pet.pet_id, r.pet_id, now) : 0;
      const guestReceivedToday = r.pet_id ? countGuestOutingsReceivedToday(db, r.other_uid, r.pet_id, now) : 0;
      return {
        uid: r.other_uid,
        nickname: r.nickname,
        house_code: r.house_code,
        room_visibility: r.room_visibility,
        allow_guest_outing: Boolean(r.allow_guest_outing),
        can_visit: canVisitRoom(db, user.uid, r.other_uid).ok,
        pet: r.pet_id
          ? {
              pet_id: r.pet_id,
              name: r.pet_name!,
              pixel_icon_url: r.pet_icon,
              catchphrase: r.catchphrase ?? '',
              status: r.pet_status as 'home' | 'wandering',
              waiting_public: waitingPublic,
            }
          : null,
        relationship,
        pair_outings_today: pairToday,
        guest_received_today: guestReceivedToday,
        since: r.since,
      };
    });

    // 2. 偶遇过的熟宠（直接盘活 relationships 表中尚未互为好友的宠物）
    const acquaintances: {
      uid: string; nickname: string; pet_id: string; pet_name: string; pixel_icon_url: string | null;
      relationship: { type: string; encounter_count: number; last_encounter_id: string | null };
      friendship: 'none' | 'pending_out' | 'pending_in';
      can_visit: boolean;
    }[] = [];
    if (pet) {
      const relRows = db.all<{
        other_pet_id: string; type: string; encounter_count: number; last_encounter_id: string | null;
        owner_uid: string; nickname: string; pet_name: string; pet_icon: string | null; is_system: number;
      }>(
        `SELECT CASE WHEN r.pet_low = ? THEN r.pet_high ELSE r.pet_low END AS other_pet_id,
                r.type, r.encounter_count, r.last_encounter_id,
                p.owner_uid, u.nickname, p.name AS pet_name, p.pixel_icon_url AS pet_icon, u.is_system
         FROM relationships r
         JOIN pets p ON p.pet_id = CASE WHEN r.pet_low = ? THEN r.pet_high ELSE r.pet_low END
         JOIN users u ON u.uid = p.owner_uid
         WHERE (r.pet_low = ? OR r.pet_high = ?) AND r.encounter_count >= 1
         ORDER BY r.updated_at DESC LIMIT 40`,
        pet.pet_id, pet.pet_id, pet.pet_id, pet.pet_id,
      );
      for (const r of relRows) {
        if (r.is_system || r.owner_uid === user.uid || friendUids.has(r.owner_uid)) continue;
        if (isBlocked(db, user.uid, r.owner_uid)) continue;
        const rel = friendshipStatus(db, user.uid, r.owner_uid);
        if (rel !== 'none' && rel !== 'pending_out' && rel !== 'pending_in') continue;
        acquaintances.push({
          uid: r.owner_uid,
          nickname: r.nickname,
          pet_id: r.other_pet_id,
          pet_name: r.pet_name,
          pixel_icon_url: r.pet_icon,
          relationship: { type: r.type, encounter_count: r.encounter_count, last_encounter_id: r.last_encounter_id },
          friendship: rel,
          can_visit: canVisitRoom(db, user.uid, r.owner_uid).ok,
        });
      }
    }

    // 3. 收到/发出的好友申请
    const pendingRows = db.all<{
      other_uid: string; initiator_uid: string; source_encounter_id: string | null; created_at: number;
      nickname: string; house_code: string | null; pet_name: string | null; pet_icon: string | null;
    }>(
      `SELECT CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END AS other_uid,
              f.initiator_uid, f.source_encounter_id, f.created_at,
              u.nickname, u.house_code, p.name AS pet_name, p.pixel_icon_url AS pet_icon
       FROM friendships f
       JOIN users u ON u.uid = CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END
       LEFT JOIN pets p ON p.owner_uid = u.uid
       WHERE (f.user_low = ? OR f.user_high = ?) AND f.status = 'pending'
       ORDER BY f.created_at DESC`,
      user.uid, user.uid, user.uid, user.uid,
    );
    const incoming_requests = pendingRows
      .filter((r) => r.initiator_uid !== user.uid)
      .map((r) => ({
        uid: r.other_uid, nickname: r.nickname, house_code: r.house_code,
        pet_name: r.pet_name, pixel_icon_url: r.pet_icon,
        source_encounter_id: r.source_encounter_id, created_at: r.created_at,
      }));
    const outgoing_requests = pendingRows
      .filter((r) => r.initiator_uid === user.uid)
      .map((r) => ({
        uid: r.other_uid, nickname: r.nickname, house_code: r.house_code,
        pet_name: r.pet_name, pixel_icon_url: r.pet_icon, created_at: r.created_at,
      }));

    // 4. 收到/发出的待应约约伴纸条
    const incoming_invites = db.all<{
      invite_id: string; from_uid: string; from_nickname: string; from_pet_id: string;
      from_pet_name: string; from_pet_icon: string | null; note: string | null; expires_at: number; created_at: number;
    }>(
      `SELECT i.invite_id, i.from_uid, u.nickname AS from_nickname, i.from_pet_id,
              p.name AS from_pet_name, p.pixel_icon_url AS from_pet_icon, i.note, i.expires_at, i.created_at
       FROM outing_invites i
       JOIN users u ON u.uid = i.from_uid
       JOIN pets p ON p.pet_id = i.from_pet_id
       JOIN outings o ON o.outing_id = i.from_outing_id
       WHERE i.to_uid = ? AND i.status = 'pending' AND i.expires_at > ? AND o.status = 'waiting'
       ORDER BY i.created_at DESC`,
      user.uid, now,
    );
    const outgoing_invite = db.get<{
      invite_id: string; to_uid: string; to_nickname: string; to_pet_id: string;
      to_pet_name: string; note: string | null; fallback_to_public: number; expires_at: number; created_at: number;
    }>(
      `SELECT i.invite_id, i.to_uid, u.nickname AS to_nickname, i.to_pet_id,
              p.name AS to_pet_name, i.note, i.fallback_to_public, i.expires_at, i.created_at
       FROM outing_invites i
       JOIN users u ON u.uid = i.to_uid
       JOIN pets p ON p.pet_id = i.to_pet_id
       JOIN outings o ON o.outing_id = i.from_outing_id
       WHERE i.from_uid = ? AND i.status = 'pending' AND i.expires_at > ? AND o.status = 'waiting'
       ORDER BY i.created_at DESC LIMIT 1`,
      user.uid, now,
    ) ?? null;

    // 5. 最近来我小屋串门的脚印
    const recent_footprints = db.all<{
      footprint_id: string; visitor_uid: string; visitor_nickname: string;
      visitor_pet_name: string | null; visitor_pet_icon: string | null; sticker: string; created_at: number;
    }>(
      `SELECT f.footprint_id, f.visitor_uid, u.nickname AS visitor_nickname,
              p.name AS visitor_pet_name, p.pixel_icon_url AS visitor_pet_icon, f.sticker, f.created_at
       FROM room_footprints f
       JOIN users u ON u.uid = f.visitor_uid
       LEFT JOIN pets p ON p.pet_id = f.visitor_pet_id
       WHERE f.host_uid = ?
       ORDER BY f.created_at DESC LIMIT 15`,
      user.uid,
    );

    // 6. 我拉黑的人
    const blocked = db.all<{ uid: string; nickname: string; pet_name: string | null; created_at: number }>(
      `SELECT b.blocked_uid AS uid, u.nickname, p.name AS pet_name, b.created_at
       FROM user_blocks b
       JOIN users u ON u.uid = b.blocked_uid
       LEFT JOIN pets p ON p.owner_uid = b.blocked_uid
       WHERE b.blocker_uid = ?
       ORDER BY b.created_at DESC`,
      user.uid,
    );

    return {
      house_code: self.house_code,
      room_visibility: self.room_visibility,
      allow_guest_outing: Boolean(self.allow_guest_outing),
      friends,
      acquaintances,
      incoming_requests,
      outgoing_requests,
      incoming_invites,
      outgoing_invite,
      recent_footprints,
      blocked,
    };
  });

  // ───── 精准搜索门牌号（不做推荐列表，加频控防遍历） ─────

  app.get<{ Querystring: { code?: string } }>('/api/friends/lookup', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    app.limit(req, 'lookup:' + user.uid, 20, 60_000);
    const clean = normalizeHouseCode(String(req.query.code ?? ''));
    if (clean.length !== HOUSE_CODE_LEN) {
      throw new HttpError(400, pickText(lang, '请输入完整的 6 位小屋门牌号', 'Please enter a full 6-character house code'));
    }
    const target = db.get<{ uid: string; nickname: string; house_code: string }>(
      `SELECT uid, nickname, house_code FROM users WHERE house_code = ? AND is_system = 0`, clean,
    );
    if (!target || hasBlocked(db, target.uid, user.uid)) {
      throw new HttpError(404, pickText(lang, '找不到这个门牌号，检查一下有没有输错哦', 'House code not found—please double-check it'));
    }
    const tPet = db.get<{ pet_id: string; name: string; pixel_icon_url: string | null; catchphrase: string }>(
      `SELECT pet_id, name, pixel_icon_url, catchphrase FROM pets WHERE owner_uid = ?`, target.uid,
    ) ?? null;
    return {
      uid: target.uid,
      nickname: target.nickname,
      house_code: target.house_code,
      pet: tPet,
      relation: friendshipStatus(db, user.uid, target.uid),
    };
  });

  // ───── 发送好友申请（仅支持门牌号 / 共同奇遇 / 确实相遇过的 pet_id） ─────

  app.post('/api/friends/requests', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    app.limit(req, 'freq:' + user.uid, 20, 60_000);
    const body = z.object({
      house_code: z.string().trim().max(24).optional(),
      encounter_id: z.string().trim().max(64).optional(),
      pet_id: z.string().trim().max(64).optional(),
    }).parse(req.body);

    const sources = [body.house_code, body.encounter_id, body.pet_id].filter(Boolean);
    if (sources.length !== 1) {
      throw new HttpError(400, pickText(lang, '请通过门牌号、奇遇手账或偶遇熟宠发起申请', 'Specify exactly one of house_code, encounter_id, or pet_id'));
    }

    let targetUid: string | null = null;
    let sourceEncounterId: string | null = null;

    if (body.house_code) {
      const clean = normalizeHouseCode(body.house_code);
      if (clean.length !== HOUSE_CODE_LEN) {
        throw new HttpError(400, pickText(lang, '门牌号需要 6 位字符', 'House code must be 6 characters'));
      }
      const row = db.get<{ uid: string }>(`SELECT uid FROM users WHERE house_code = ? AND is_system = 0`, clean);
      if (!row || hasBlocked(db, row.uid, user.uid)) {
        throw new HttpError(404, pickText(lang, '找不到这个门牌号', 'House code not found'));
      }
      targetUid = row.uid;
    } else if (body.encounter_id) {
      const enc = db.get<{ owner_a_uid: string; owner_b_uid: string | null; kind: string; status: string }>(
        `SELECT owner_a_uid, owner_b_uid, kind, status FROM encounters WHERE encounter_id = ?`, body.encounter_id,
      );
      if (!enc || enc.kind !== 'pair' || enc.status !== 'done' || !enc.owner_b_uid) {
        throw new HttpError(404, pickText(lang, '找不到这场双人奇遇', 'Pair adventure not found'));
      }
      if (enc.owner_a_uid === user.uid) targetUid = enc.owner_b_uid;
      else if (enc.owner_b_uid === user.uid) targetUid = enc.owner_a_uid;
      else throw new HttpError(403, pickText(lang, '只有这场奇遇的主人才能借此结缘', 'Only participants in this adventure can add each other'));
      sourceEncounterId = body.encounter_id;
    } else if (body.pet_id) {
      const mine = myPet(user.uid);
      if (!mine) throw new HttpError(400, pickText(lang, '先领养一只小伙伴吧', 'Adopt a pet first'));
      const targetPet = db.get<{ pet_id: string; owner_uid: string }>(
        `SELECT pet_id, owner_uid FROM pets WHERE pet_id = ?`, body.pet_id,
      );
      if (!targetPet) throw new HttpError(404, pickText(lang, '找不到这只宠物', 'Pet not found'));
      // 必须校验两只宠物确实相遇过，防止绕过门牌号精准查找限制
      if (!havePetsMet(db, mine.pet_id, targetPet.pet_id)) {
        throw new HttpError(403, pickText(lang, '两只小家伙还没一起奇遇过，请通过门牌号加好友', 'Your pets have not met yet—use their house code instead'));
      }
      targetUid = targetPet.owner_uid;
    }

    if (!targetUid || targetUid === user.uid) {
      throw new HttpError(400, pickText(lang, '不能加自己为好友哦', 'You cannot add yourself as a friend'));
    }
    const targetUser = db.get<{ uid: string; is_system: number }>(`SELECT uid, is_system FROM users WHERE uid = ?`, targetUid);
    if (!targetUser || targetUser.is_system) {
      throw new HttpError(404, pickText(lang, '找不到这位街坊', 'Neighbor not found'));
    }
    if (hasBlocked(db, user.uid, targetUid)) {
      throw new HttpError(409, pickText(lang, '你已屏蔽对方，请先解除屏蔽', 'You blocked this neighbor—unblock them first'));
    }
    if (hasBlocked(db, targetUid, user.uid)) {
      throw new HttpError(403, pickText(lang, '暂时无法向对方发送申请', 'Cannot send a friend request right now'));
    }

    const now = Date.now();
    const [low, high] = pairKey(user.uid, targetUid);
    const mine = myPet(user.uid);

    return db.tx(() => {
      const existing = db.get<{ status: string; initiator_uid: string }>(
        `SELECT status, initiator_uid FROM friendships WHERE user_low = ? AND user_high = ?`, low, high,
      );
      if (existing?.status === 'accepted') {
        return { status: 'friends' as const, auto_accepted: false };
      }
      if (existing?.status === 'pending') {
        if (existing.initiator_uid === targetUid) {
          db.run(`UPDATE friendships SET status = 'accepted', updated_at = ? WHERE user_low = ? AND user_high = ?`, now, low, high);
          engine.notify(targetUid!, 'friend_accepted', {
            from_uid: user.uid, from_nickname: user.nickname, from_pet_name: mine?.name ?? '',
          }, now);
          return { status: 'friends' as const, auto_accepted: true };
        }
        return { status: 'pending_out' as const, auto_accepted: false };
      }
      db.run(
        `INSERT INTO friendships (user_low, user_high, status, initiator_uid, source_encounter_id, created_at, updated_at)
         VALUES (?, ?, 'pending', ?, ?, ?, ?)`,
        low, high, user.uid, sourceEncounterId, now, now,
      );
      // 反复撤回再申请时，同一个人一天只寄一封信（待处理角标不受影响）
      const notifiedToday = db.get(
        `SELECT 1 FROM notifications WHERE uid = ? AND kind = 'friend_request' AND created_at > ?
           AND json_extract(payload_json, '$.from_uid') = ? LIMIT 1`,
        targetUid, now - 86_400_000, user.uid,
      );
      if (!notifiedToday) {
        engine.notify(targetUid!, 'friend_request', {
          from_uid: user.uid, from_nickname: user.nickname, from_pet_name: mine?.name ?? '', encounter_id: sourceEncounterId,
        }, now);
      }
      return { status: 'pending_out' as const, auto_accepted: false };
    });
  });

  // ───── 同意 / 拒绝 / 撤回申请 ─────

  app.post<{ Params: { uid: string } }>('/api/friends/requests/:uid/accept', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const otherUid = req.params.uid;
    const [low, high] = pairKey(user.uid, otherUid);
    const now = Date.now();
    const mine = myPet(user.uid);
    db.tx(() => {
      if (isBlocked(db, user.uid, otherUid)) {
        throw new HttpError(403, pickText(lang, '当前无法同意此申请', 'Cannot accept this request'));
      }
      const r = db.run(
        `UPDATE friendships SET status = 'accepted', updated_at = ?
         WHERE user_low = ? AND user_high = ? AND status = 'pending' AND initiator_uid = ?`,
        now, low, high, otherUid,
      );
      if (!r.changes) {
        throw new HttpError(404, pickText(lang, '找不到待处理的好友申请', 'Pending friend request not found'));
      }
      engine.notify(otherUid, 'friend_accepted', {
        from_uid: user.uid, from_nickname: user.nickname, from_pet_name: mine?.name ?? '',
      }, now);
    });
    return { ok: true };
  });

  app.post<{ Params: { uid: string } }>('/api/friends/requests/:uid/decline', async (req) => {
    const user = requireUser(db, req);
    const otherUid = req.params.uid;
    const [low, high] = pairKey(user.uid, otherUid);
    db.run(
      `DELETE FROM friendships WHERE user_low = ? AND user_high = ? AND status = 'pending' AND initiator_uid = ?`,
      low, high, otherUid,
    );
    return { ok: true };
  });

  app.post<{ Params: { uid: string } }>('/api/friends/requests/:uid/cancel', async (req) => {
    const user = requireUser(db, req);
    const otherUid = req.params.uid;
    const [low, high] = pairKey(user.uid, otherUid);
    db.run(
      `DELETE FROM friendships WHERE user_low = ? AND user_high = ? AND status = 'pending' AND initiator_uid = ?`,
      low, high, user.uid,
    );
    return { ok: true };
  });

  // ───── 删除好友 / 拉黑 / 解除拉黑 ─────

  app.delete<{ Params: { uid: string } }>('/api/friends/:uid', async (req) => {
    const user = requireUser(db, req);
    const otherUid = req.params.uid;
    const [low, high] = pairKey(user.uid, otherUid);
    const now = Date.now();
    let wake = false;
    db.tx(() => {
      db.run(`DELETE FROM friendships WHERE user_low = ? AND user_high = ?`, low, high);
      wake = engine.cancelInvitesBetween(user.uid, otherUid, 'partner_recalled', now);
    });
    if (wake) engine.notifyWork();
    return { ok: true };
  });

  app.post<{ Params: { uid: string } }>('/api/friends/:uid/block', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const otherUid = req.params.uid;
    if (otherUid === user.uid) throw new HttpError(400, pickText(lang, '不能屏蔽自己', 'Cannot block yourself'));
    const [low, high] = pairKey(user.uid, otherUid);
    const now = Date.now();
    let wake = false;
    db.tx(() => {
      db.run(`INSERT OR IGNORE INTO user_blocks (blocker_uid, blocked_uid, created_at) VALUES (?, ?, ?)`, user.uid, otherUid, now);
      db.run(`DELETE FROM friendships WHERE user_low = ? AND user_high = ?`, low, high);
      wake = engine.cancelInvitesBetween(user.uid, otherUid, 'blocked', now);
    });
    if (wake) engine.notifyWork();
    return { ok: true };
  });

  app.delete<{ Params: { uid: string } }>('/api/friends/:uid/block', async (req) => {
    const user = requireUser(db, req);
    db.run(`DELETE FROM user_blocks WHERE blocker_uid = ? AND blocked_uid = ?`, user.uid, req.params.uid);
    return { ok: true };
  });

  // ───── 隐私与串门设置 ─────

  app.patch('/api/me/privacy', async (req) => {
    const user = requireUser(db, req);
    const body = z.object({
      room_visibility: z.enum(ROOM_VISIBILITIES).optional(),
      allow_guest_outing: z.boolean().optional(),
    }).parse(req.body);
    const cur = db.get<{ room_visibility: RoomVisibility; allow_guest_outing: number }>(
      `SELECT room_visibility, allow_guest_outing FROM users WHERE uid = ?`, user.uid,
    )!;
    const vis = body.room_visibility ?? cur.room_visibility;
    const allow = body.allow_guest_outing === undefined ? cur.allow_guest_outing : (body.allow_guest_outing ? 1 : 0);
    db.run(`UPDATE users SET room_visibility = ?, allow_guest_outing = ? WHERE uid = ?`, vis, allow, user.uid);
    return { room_visibility: vis, allow_guest_outing: Boolean(allow) };
  });

  // ───── 约伴纸条处置（婉拒 / 主动转公海） ─────

  app.post<{ Params: { id: string } }>('/api/outing-invites/:id/decline', async (req) => {
    const user = requireUser(db, req);
    return engine.declineInvite(user.uid, req.params.id, Date.now(), reqLang(req));
  });

  app.post('/api/outings/release-invite', async (req) => {
    const user = requireUser(db, req);
    return engine.releaseInviteToPublic(user.uid, Date.now(), reqLang(req));
  });

  // ───── 只读串门参观 & 留脚印 ─────

  app.get<{ Params: { uid: string } }>('/api/rooms/:uid', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const hostUid = req.params.uid;
    const access = canVisitRoom(db, user.uid, hostUid);
    if (!access.ok) {
      if (access.reason === 'not_found') {
        throw new HttpError(404, pickText(lang, '找不到这间小木屋', 'Cottage not found'));
      }
      const msg = access.reason === 'private'
        ? pickText(lang, '这间小木屋正挂着「请勿打扰」牌子', 'This cottage has a "Do Not Disturb" sign up')
        : access.reason === 'friends_only'
          ? pickText(lang, '这间小木屋目前仅对街坊好友开放串门', 'This cottage is open to friends only')
          : access.reason === 'met_only'
            ? pickText(lang, '成为好友或一起奇遇过后才能来这间小屋串门哦', 'Become friends or share an adventure to visit this cottage')
            : pickText(lang, '暂时无法参观这间小木屋', 'Cannot visit this cottage right now');
      throw new HttpError(403, msg);
    }

    const host = db.get<{ uid: string; nickname: string; house_code: string | null; room_visibility: RoomVisibility; allow_guest_outing: number }>(
      `SELECT uid, nickname, house_code, room_visibility, allow_guest_outing FROM users WHERE uid = ?`, hostUid,
    )!;
    // 只读公开宠物资料：严格剔除 hidden_obsession（秘密小执念）！
    const petRow = db.get<{
      pet_id: string; name: string; personality: string; catchphrase: string; voice_notes_json: string;
      pixel_icon_url: string | null; detail_image_url: string | null; art_source: string | null; status: 'home' | 'wandering';
    }>(
      `SELECT pet_id, name, personality, catchphrase, voice_notes_json, pixel_icon_url, detail_image_url, art_source, status
       FROM pets WHERE owner_uid = ?`,
      hostUid,
    );
    const petPlacement = petRow
      ? db.get<{ pos_x: number; pos_y: number; z_index: number }>(
        `SELECT pos_x, pos_y, z_index FROM room_placements WHERE ref_kind = 'pet' AND ref_id = ?`, petRow.pet_id,
      ) ?? null
      : null;

    const items = db.all(
      `SELECT i.item_id, i.owner_uid, i.creator_uid, i.name, i.description, i.wish_text,
              i.pixel_icon_url, i.detail_image_url, i.art_source, i.is_treasured, i.trade_count, i.status,
              p.pos_x, p.pos_y, p.z_index, p.display_size
       FROM items i
       LEFT JOIN room_placements p ON p.ref_kind = 'item' AND p.ref_id = i.item_id
       WHERE i.owner_uid = ? AND i.status = 'room' ORDER BY i.created_at`,
      hostUid,
    );

    const activeOuting = db.get<{ status: string; mode: string }>(
      `SELECT status, mode FROM outings WHERE owner_uid = ? AND status != 'returned' ORDER BY started_at DESC LIMIT 1`,
      hostUid,
    ) ?? null;

    const mine = myPet(user.uid);
    let petRelationship: { type: string; encounter_count: number; intimacy: number; tension: number } | null = null;
    if (mine && petRow && mine.pet_id !== petRow.pet_id) {
      const [low, high] = relationshipKey(mine.pet_id, petRow.pet_id);
      petRelationship = db.get(
        `SELECT type, encounter_count, intimacy, tension FROM relationships WHERE pet_low = ? AND pet_high = ?`, low, high,
      ) ?? null;
    }

    const footprints = db.all<{
      footprint_id: string; visitor_uid: string; visitor_nickname: string;
      visitor_pet_name: string | null; visitor_pet_icon: string | null; sticker: string; created_at: number;
    }>(
      `SELECT f.footprint_id, f.visitor_uid, u.nickname AS visitor_nickname,
              p.name AS visitor_pet_name, p.pixel_icon_url AS visitor_pet_icon, f.sticker, f.created_at
       FROM room_footprints f
       JOIN users u ON u.uid = f.visitor_uid
       LEFT JOIN pets p ON p.pet_id = f.visitor_pet_id
       WHERE f.host_uid = ?
       ORDER BY f.created_at DESC LIMIT 12`,
      hostUid,
    );

    const today = utcDay(Date.now());
    const myToday = user.uid === hostUid
      ? null
      : db.get<{ sticker: string }>(
        `SELECT sticker FROM room_footprints WHERE host_uid = ? AND visitor_uid = ? AND day = ?`,
        hostUid, user.uid, today,
      ) ?? null;

    return {
      host: {
        uid: host.uid,
        nickname: host.nickname,
        house_code: host.house_code,
        room_visibility: host.room_visibility,
        allow_guest_outing: Boolean(host.allow_guest_outing),
      },
      friendship: friendshipStatus(db, user.uid, hostUid),
      pet_relationship: petRelationship,
      room: {
        pet: petRow
          ? {
              pet_id: petRow.pet_id,
              name: petRow.name,
              personality: petRow.personality,
              catchphrase: petRow.catchphrase,
              voice_notes: safeVoiceNotes(petRow.voice_notes_json),
              pixel_icon_url: petRow.pixel_icon_url,
              detail_image_url: petRow.detail_image_url,
              art_source: petRow.art_source,
              status: petRow.status,
              placement: petPlacement,
            }
          : null,
        items,
        outing: activeOuting,
      },
      footprints,
      can_leave_footprint: user.uid !== hostUid && !myToday,
      my_footprint_today: myToday?.sticker ?? null,
    };
  });

  app.post<{ Params: { uid: string } }>('/api/rooms/:uid/footprints', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const hostUid = req.params.uid;
    if (hostUid === user.uid) {
      throw new HttpError(400, pickText(lang, '不能给自家小屋留脚印哦', 'You cannot leave a footprint in your own cottage'));
    }
    if (!canVisitRoom(db, user.uid, hostUid).ok) {
      throw new HttpError(403, pickText(lang, '暂时无法在这间小木屋留下脚印', 'Cannot leave a footprint in this cottage'));
    }
    const { sticker } = z.object({ sticker: z.enum(FOOTPRINT_STICKERS) }).parse(req.body);
    const now = Date.now();
    const day = utcDay(now);
    const mine = myPet(user.uid);
    const id = newId('fp');
    try {
      db.tx(() => {
        db.run(
          `INSERT INTO room_footprints (footprint_id, host_uid, visitor_uid, visitor_pet_id, sticker, day, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          id, hostUid, user.uid, mine?.pet_id ?? null, sticker, day, now,
        );
        engine.notify(hostUid, 'room_footprint', {
          from_uid: user.uid,
          from_nickname: user.nickname,
          from_pet_name: mine?.name ?? '',
          sticker,
        }, now);
      });
    } catch (e) {
      if (String(e).includes('UNIQUE')) {
        throw new HttpError(409, pickText(lang, '今天已经给这间小屋留过脚印啦，明天再来串门吧', 'You already left a footprint here today—come back tomorrow!'));
      }
      throw e;
    }
    return { footprint_id: id, sticker };
  });
}
