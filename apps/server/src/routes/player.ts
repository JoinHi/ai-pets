// 玩家端接口：账号、宠物、房间、物品、八卦、出门、日记、通知、举报、上传、Worker 管理。

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  LIMITS, OUTING_COST_GRAINS, ROOM_GRID, ROOM_HEIGHT, ROOM_WIDTH, SIGNUP_GRAINS, SPRITE_SIZE,
} from '@pets/shared';
import { requireUser, type UserRow } from '../auth.ts';
import { hashToken, newId, newToken, utcDay } from '../db.ts';
import { addGrains, HttpError, maybeSubsidize, spendGrains } from '../economy.ts';
import { placeRandomly, type Engine } from '../engine.ts';
import { findPii, hasInvisible, MATERIAL_MARKERS } from '../safety.ts';
import { checkUpload, type StorageProvider } from '../storage.ts';
import { SYSTEM_UID_WORLD } from '../seed.ts';

const str = (max: number) => z.string().trim().min(1).max(max);
const url = z.string().max(300).regex(/^\/files\//).nullable().optional();

const PetBody = z.object({
  name: str(LIMITS.petName),
  personality: str(LIMITS.personality),
  catchphrase: str(LIMITS.catchphrase),
  hidden_obsession: str(LIMITS.obsession),
  pixel_icon_url: url,
  detail_image_url: url,
});

const ItemBody = z.object({
  name: str(LIMITS.itemName),
  description: str(LIMITS.itemDescription),
  wish_text: z.string().trim().max(LIMITS.wish).nullable().optional(),
  pixel_icon_url: url,
  detail_image_url: url,
});

const ItemPatch = z.object({
  name: str(LIMITS.itemName).optional(),
  description: str(LIMITS.itemDescription).optional(),
  wish_text: z.string().trim().max(LIMITS.wish).nullable().optional(),
  is_treasured: z.boolean().optional(),
  is_roamable: z.boolean().optional(),
});

const OutingBody = z.object({
  mode: z.enum(['pair', 'solo']),
  item_ids: z.array(z.string()).max(3),
  secret_id: z.string().nullable().optional(),
  tip: z.string().trim().max(LIMITS.tip).nullable().optional(),
});

const Placements = z.object({
  placements: z.array(z.object({
    ref_kind: z.enum(['pet', 'item']),
    ref_id: z.string(),
    pos_x: z.number(),
    pos_y: z.number(),
    z_index: z.number().int(),
  })).max(200),
});

interface PetRow {
  pet_id: string; owner_uid: string; name: string; personality: string; catchphrase: string;
  hidden_obsession: string; pixel_icon_url: string | null; detail_image_url: string | null; status: string;
}

export function playerRoutes(app: FastifyInstance, engine: Engine, storage: StorageProvider) {
  const db = engine.db;
  const config = engine.config;

  /** 玩家写的文字：拦截个人信息和过滤词。 */
  function checkText(fields: Record<string, string | null | undefined>) {
    for (const [label, value] of Object.entries(fields)) {
      if (!value) continue;
      const pii = findPii(value);
      if (pii.length) throw new HttpError(400, `${label}里好像有${pii.join('、')}，为了保护隐私请删掉`);
      if (engine.blocklist.find(value)) throw new HttpError(400, `${label}里有不合适的内容`);
      if (MATERIAL_MARKERS.some((m) => value.includes(m)) || hasInvisible(value)) {
        throw new HttpError(400, `${label}里有不允许的特殊符号`);
      }
    }
  }

  function myPet(uid: string): PetRow | undefined {
    return db.get<PetRow>(`SELECT * FROM pets WHERE owner_uid = ?`, uid);
  }

  function snap(v: number, max: number) {
    return Math.max(0, Math.min(max - SPRITE_SIZE, Math.round(v / ROOM_GRID) * ROOM_GRID));
  }

  // ───── 账号 ─────

  app.post('/api/auth/register', async (req) => {
    const body = z.object({ nickname: str(16), invite_code: z.string().optional() }).parse(req.body);
    if (config.inviteCode && body.invite_code !== config.inviteCode) throw new HttpError(403, '邀请码不对');
    checkText({ 昵称: body.nickname });
    const uid = newId('u');
    const token = newToken();
    const now = Date.now();
    db.tx(() => {
      db.run(
        `INSERT INTO users (uid, nickname, token_hash, created_at, last_active_at) VALUES (?, ?, ?, ?, ?)`,
        uid, body.nickname, hashToken(token), now, now,
      );
      addGrains(db, uid, SIGNUP_GRAINS, 'signup', null, now);
    });
    return { uid, token };
  });

  app.get('/api/me', async (req) => {
    const user = requireUser(db, req);
    const now = Date.now();
    engine.completeReturns(now, user.uid);
    maybeSubsidize(db, user.uid, now);
    const fresh = db.get<UserRow>(`SELECT uid, nickname, food_grains, reputation, trust_tier FROM users WHERE uid = ?`, user.uid)!;
    const unread = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM notifications WHERE uid = ? AND read_at IS NULL`, user.uid)!.n;
    return { ...fresh, pet: myPet(user.uid) ?? null, unread };
  });

  // ───── 宠物 ─────

  app.post('/api/pets', async (req) => {
    const user = requireUser(db, req);
    const body = PetBody.parse(req.body);
    checkText({ 名字: body.name, 性格: body.personality, 口癖: body.catchphrase, 隐藏执念: body.hidden_obsession });
    if (myPet(user.uid)) throw new HttpError(409, '内测阶段每人只能养一只宠物');
    const petId = newId('pet');
    db.tx(() => {
      db.run(
        `INSERT INTO pets (pet_id, owner_uid, name, personality, catchphrase, hidden_obsession, pixel_icon_url, detail_image_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        petId, user.uid, body.name, body.personality, body.catchphrase, body.hidden_obsession,
        body.pixel_icon_url ?? null, body.detail_image_url ?? null, Date.now(),
      );
      placeRandomly(db, user.uid, 'pet', petId);
    });
    return myPet(user.uid);
  });

  app.patch('/api/pets/me', async (req) => {
    const user = requireUser(db, req);
    const pet = myPet(user.uid);
    if (!pet) throw new HttpError(404, '还没有宠物');
    if (pet.status !== 'home') throw new HttpError(409, '宠物出门了，回家后再改');
    const body = PetBody.partial().parse(req.body);
    checkText({ 名字: body.name, 性格: body.personality, 口癖: body.catchphrase, 隐藏执念: body.hidden_obsession });
    const merged = { ...pet, ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) };
    db.run(
      `UPDATE pets SET name = ?, personality = ?, catchphrase = ?, hidden_obsession = ?, pixel_icon_url = ?, detail_image_url = ? WHERE pet_id = ?`,
      merged.name, merged.personality, merged.catchphrase, merged.hidden_obsession,
      merged.pixel_icon_url ?? null, merged.detail_image_url ?? null, pet.pet_id,
    );
    return myPet(user.uid);
  });

  // ───── 房间 ─────

  app.get('/api/room', async (req) => {
    const user = requireUser(db, req);
    engine.completeReturns(Date.now(), user.uid);
    const items = db.all(
      `SELECT i.*, p.pos_x, p.pos_y, p.z_index FROM items i
       LEFT JOIN room_placements p ON p.ref_kind = 'item' AND p.ref_id = i.item_id
       WHERE i.owner_uid = ? AND i.status IN ('room', 'backpack') ORDER BY i.created_at`,
      user.uid,
    );
    const pet = myPet(user.uid);
    const petPlacement = pet
      ? db.get(`SELECT pos_x, pos_y, z_index FROM room_placements WHERE ref_kind = 'pet' AND ref_id = ?`, pet.pet_id)
      : null;
    const secrets = db.all(
      `SELECT secret_id, current_text, generation, status, parent_secret_id, created_at FROM secrets
       WHERE owner_uid = ? ORDER BY created_at DESC`,
      user.uid,
    );
    const outing = db.get<{ outing_id: string; encounter_id: string | null; status: string; mode: string; started_at: number; return_at: number | null }>(
      `SELECT outing_id, encounter_id, status, mode, started_at, return_at FROM outings
       WHERE owner_uid = ? AND status != 'returned' ORDER BY started_at DESC LIMIT 1`,
      user.uid,
    );
    let progress = null;
    if (outing?.encounter_id) {
      progress = db.get(
        `SELECT SUM(status = 'done') AS done, COUNT(*) AS total FROM jobs WHERE encounter_id = ?`, outing.encounter_id,
      );
      const enc = db.get<{ status: string }>(`SELECT status FROM encounters WHERE encounter_id = ?`, outing.encounter_id);
      progress = { ...progress, encounter_status: enc?.status };
    }
    return { pet: pet ? { ...pet, placement: petPlacement } : null, items, secrets, outing: outing ? { ...outing, progress } : null };
  });

  app.put('/api/room/placements', async (req) => {
    const user = requireUser(db, req);
    const { placements } = Placements.parse(req.body);
    db.tx(() => {
      for (const p of placements) {
        const owned = p.ref_kind === 'pet'
          ? db.get(`SELECT 1 FROM pets WHERE pet_id = ? AND owner_uid = ?`, p.ref_id, user.uid)
          : db.get(`SELECT 1 FROM items WHERE item_id = ? AND owner_uid = ?`, p.ref_id, user.uid);
        if (!owned) throw new HttpError(403, '只能摆放自己的东西');
        db.run(
          `INSERT OR REPLACE INTO room_placements (ref_kind, ref_id, uid, pos_x, pos_y, z_index) VALUES (?, ?, ?, ?, ?, ?)`,
          p.ref_kind, p.ref_id, user.uid, snap(p.pos_x, ROOM_WIDTH), snap(p.pos_y, ROOM_HEIGHT), p.z_index,
        );
      }
    });
    return { ok: true };
  });

  // ───── 物品 ─────

  app.post('/api/items', async (req) => {
    const user = requireUser(db, req);
    const body = ItemBody.parse(req.body);
    checkText({ 名称: body.name, 简介: body.description, 心愿: body.wish_text });
    const itemId = newId('item');
    db.tx(() => {
      db.run(
        `INSERT INTO items (item_id, owner_uid, creator_uid, name, description, wish_text, pixel_icon_url, detail_image_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        itemId, user.uid, user.uid, body.name, body.description, body.wish_text || null,
        body.pixel_icon_url ?? null, body.detail_image_url ?? null, Date.now(),
      );
      placeRandomly(db, user.uid, 'item', itemId);
    });
    return db.get(`SELECT * FROM items WHERE item_id = ?`, itemId);
  });

  app.patch<{ Params: { id: string } }>('/api/items/:id', async (req) => {
    const user = requireUser(db, req);
    const body = ItemPatch.parse(req.body);
    const item = db.get<Record<string, unknown>>(`SELECT * FROM items WHERE item_id = ? AND owner_uid = ?`, req.params.id, user.uid);
    if (!item) throw new HttpError(404, '没有这件物品');
    // 名称和简介只有造物者能改（流浪到别人家的东西不能被改头换面）
    if ((body.name || body.description || body.wish_text !== undefined) && item.creator_uid !== user.uid) {
      throw new HttpError(403, '只有造物者能修改名称、简介和心愿');
    }
    checkText({ 名称: body.name, 简介: body.description, 心愿: body.wish_text });
    const m = { ...item, ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) };
    db.run(
      `UPDATE items SET name = ?, description = ?, wish_text = ?, is_treasured = ?, is_roamable = ? WHERE item_id = ?`,
      m.name as string, m.description as string, (m.wish_text as string | null) || null,
      m.is_treasured ? 1 : 0, m.is_roamable ? 1 : 0, req.params.id,
    );
    return db.get(`SELECT * FROM items WHERE item_id = ?`, req.params.id);
  });

  /** 放生：物品进入漂流瓶池，可能被别人家独行探险的宠物捡到。 */
  app.post<{ Params: { id: string } }>('/api/items/:id/release', async (req) => {
    const user = requireUser(db, req);
    const item = db.get<{ status: string; is_treasured: number }>(
      `SELECT status, is_treasured FROM items WHERE item_id = ? AND owner_uid = ?`, req.params.id, user.uid,
    );
    if (!item) throw new HttpError(404, '没有这件物品');
    if (item.status !== 'room') throw new HttpError(409, '它正跟着宠物在外面');
    if (item.is_treasured) throw new HttpError(409, '珍藏的物品不能放生');
    const now = Date.now();
    db.tx(() => {
      db.run(`UPDATE items SET status = 'drift_pool', owner_uid = ? WHERE item_id = ?`, SYSTEM_UID_WORLD, req.params.id);
      db.run(`DELETE FROM room_placements WHERE ref_kind = 'item' AND ref_id = ?`, req.params.id);
      db.run(
        `INSERT INTO item_transfers (transfer_id, item_id, from_uid, to_uid, new_lore, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        newId('tr'), req.params.id, user.uid, SYSTEM_UID_WORLD, '被主人放生，漂流到了街上', now,
      );
    });
    return { ok: true };
  });

  /** 物品档案：流浪史、目击记录、造物者。Phase 1 会开放成可分享的公开追踪页。 */
  app.get<{ Params: { id: string } }>('/api/items/:id', async (req) => {
    requireUser(db, req);
    const item = db.get<Record<string, unknown>>(
      `SELECT i.*, c.nickname AS creator_nickname, o.nickname AS owner_nickname FROM items i
       JOIN users c ON c.uid = i.creator_uid JOIN users o ON o.uid = i.owner_uid WHERE i.item_id = ?`,
      req.params.id,
    );
    if (!item) throw new HttpError(404, '没有这件物品');
    const transfers = db.all(
      `SELECT t.created_at, t.new_lore, t.item_voice, t.encounter_id, fu.nickname AS from_nickname, tu.nickname AS to_nickname,
       fp.name AS from_pet, tp.name AS to_pet, l.name AS location_name
       FROM item_transfers t LEFT JOIN users fu ON fu.uid = t.from_uid LEFT JOIN users tu ON tu.uid = t.to_uid
       LEFT JOIN pets fp ON fp.pet_id = t.from_pet_id LEFT JOIN pets tp ON tp.pet_id = t.to_pet_id
       LEFT JOIN locations l ON l.location_id = t.location_id
       WHERE t.item_id = ? ORDER BY t.created_at`,
      req.params.id,
    );
    const sightings = db.all(
      `SELECT s.note, s.created_at, p.name AS pet_name FROM item_sightings s JOIN pets p ON p.pet_id = s.by_pet_id
       WHERE s.item_id = ? ORDER BY s.created_at`,
      req.params.id,
    );
    return { ...item, transfers, sightings };
  });

  // ───── 八卦留言板 ─────

  app.post('/api/secrets', async (req) => {
    const user = requireUser(db, req);
    const { text } = z.object({ text: str(LIMITS.secret) }).parse(req.body);
    checkText({ 八卦: text });
    const id = newId('sec');
    db.run(
      `INSERT INTO secrets (secret_id, origin_uid, owner_uid, origin_text, current_text, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      id, user.uid, user.uid, text, text, Date.now(),
    );
    return { secret_id: id };
  });

  app.delete<{ Params: { id: string } }>('/api/secrets/:id', async (req) => {
    const user = requireUser(db, req);
    const r = db.run(`DELETE FROM secrets WHERE secret_id = ? AND owner_uid = ? AND status = 'home'`, req.params.id, user.uid);
    if (!r.changes) throw new HttpError(404, '删不掉：不存在，或者正被宠物带在身上');
    return { ok: true };
  });

  // ───── 出门 ─────

  app.post('/api/outings', async (req) => {
    const user = requireUser(db, req);
    const body = OutingBody.parse(req.body);
    checkText({ 锦囊: body.tip });
    const pet = myPet(user.uid);
    if (!pet) throw new HttpError(400, '先捏一只宠物吧');
    const itemIds = [...new Set(body.item_ids)];
    if (body.mode === 'pair' && (itemIds.length < 2 || itemIds.length > 3)) throw new HttpError(400, '结伴出门要带 2 到 3 件礼物');
    const now = Date.now();
    const outingId = newId('out');
    db.tx(() => {
      if (pet.status !== 'home' || db.get(`SELECT 1 FROM outings WHERE owner_uid = ? AND status != 'returned'`, user.uid)) {
        throw new HttpError(409, '宠物已经在外面了');
      }
      for (const id of itemIds) {
        const it = db.get<{ status: string; is_treasured: number }>(
          `SELECT status, is_treasured FROM items WHERE item_id = ? AND owner_uid = ?`, id, user.uid,
        );
        if (!it || it.status !== 'room') throw new HttpError(400, '只能带房间里自己的物品');
        if (it.is_treasured) throw new HttpError(400, '珍藏的物品不能带出门');
      }
      if (body.secret_id) {
        const s = db.get<{ status: string }>(`SELECT status FROM secrets WHERE secret_id = ? AND owner_uid = ?`, body.secret_id, user.uid);
        if (!s || s.status !== 'home') throw new HttpError(400, '这条八卦不能带');
      }
      spendGrains(db, user.uid, OUTING_COST_GRAINS[body.mode], 'outing', outingId, now);
      db.run(
        `INSERT INTO outings (outing_id, pet_id, owner_uid, mode, tip_text, secret_id, food_spent, started_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        outingId, pet.pet_id, user.uid, body.mode, body.tip || null, body.secret_id ?? null, OUTING_COST_GRAINS[body.mode], now,
      );
      for (const id of itemIds) {
        db.run(`INSERT INTO outing_items (outing_id, item_id) VALUES (?, ?)`, outingId, id);
        db.run(`UPDATE items SET status = 'backpack' WHERE item_id = ?`, id);
      }
      if (body.secret_id) db.run(`UPDATE secrets SET status = 'carried' WHERE secret_id = ?`, body.secret_id);
      db.run(`UPDATE pets SET status = 'wandering' WHERE pet_id = ?`, pet.pet_id);
    });
    engine.notifyWork();
    return { outing_id: outingId };
  });

  // ───── 奇遇 / 日记 ─────

  app.get('/api/encounters', async (req) => {
    const user = requireUser(db, req);
    const mine = db.all<{ encounter_id: string; result_json: string; finished_at: number; side: string; rating_a: string | null; rating_b: string | null }>(
      `SELECT e.encounter_id, e.result_json, e.finished_at, o.side, e.rating_a, e.rating_b FROM outings o
       JOIN encounters e ON e.encounter_id = o.encounter_id
       WHERE o.owner_uid = ? AND o.status = 'returned' AND e.status = 'done' ORDER BY e.finished_at DESC LIMIT 50`,
      user.uid,
    );
    const previews = db.all<{ encounter_id: string; result_json: string; finished_at: number }>(
      `SELECT DISTINCT e.encounter_id, e.result_json, e.finished_at FROM jobs j
       JOIN workers w ON w.worker_id = j.done_by_worker JOIN encounters e ON e.encounter_id = j.encounter_id
       WHERE w.owner_uid = ? AND e.status = 'done' ORDER BY e.finished_at DESC LIMIT 50`,
      user.uid,
    );
    const brief = (r: { encounter_id: string; result_json: string; finished_at: number }, side?: string) => {
      const res = JSON.parse(r.result_json);
      return {
        encounter_id: r.encounter_id,
        title: res.title,
        kind: res.kind,
        location: res.location.name,
        hook: side ? res.diaries[side]?.hook : res.diaries.pet_a?.hook,
        finished_at: r.finished_at,
      };
    };
    return {
      mine: mine.map((r) => ({ ...brief(r, r.side), side: r.side, rated: Boolean(r.side === 'pet_a' ? r.rating_a : r.rating_b) })),
      previews: previews.map((r) => brief(r)),
    };
  });

  app.get<{ Params: { id: string } }>('/api/encounters/:id', async (req) => {
    const user = requireUser(db, req);
    const enc = db.get<{ encounter_id: string; status: string; result_json: string | null; pet_a_id: string; pet_b_id: string | null; rating_a: string | null; rating_b: string | null; context_json: string }>(
      `SELECT * FROM encounters WHERE encounter_id = ?`, req.params.id,
    );
    if (!enc || enc.status !== 'done' || !enc.result_json) throw new HttpError(404, '这场奇遇还没写完');
    const outing = db.get<{ side: string; status: string }>(
      `SELECT side, status FROM outings WHERE encounter_id = ? AND owner_uid = ?`, enc.encounter_id, user.uid,
    );
    const worked = db.get(
      `SELECT 1 FROM jobs j JOIN workers w ON w.worker_id = j.done_by_worker WHERE j.encounter_id = ? AND w.owner_uid = ?`,
      enc.encounter_id, user.uid,
    );
    let role: 'owner' | 'preview';
    if (outing && outing.status === 'returned') role = 'owner';
    else if (worked) role = 'preview';
    else if (outing) throw new HttpError(403, '宠物还在回家的路上，再等等');
    else throw new HttpError(403, '这不是你的奇遇');

    const result = JSON.parse(enc.result_json);
    // 只有自家主人能看到自家宠物的悄悄话
    for (const side of ['pet_a', 'pet_b']) {
      if (result.diaries[side] && !(role === 'owner' && outing?.side === side)) delete result.diaries[side].owner_only_os;
    }
    // 播放和展示用的像素图标（取当前的图）
    const icons: Record<string, string | null> = {};
    const petA = db.get<{ pixel_icon_url: string | null }>(`SELECT pixel_icon_url FROM pets WHERE pet_id = ?`, enc.pet_a_id);
    icons.pet_a = petA?.pixel_icon_url ?? null;
    if (enc.pet_b_id) icons.pet_b = db.get<{ pixel_icon_url: string | null }>(`SELECT pixel_icon_url FROM pets WHERE pet_id = ?`, enc.pet_b_id)?.pixel_icon_url ?? null;
    const ctx = JSON.parse(enc.context_json);
    const itemIds = [...ctx.pet_a.items, ...(ctx.pet_b?.items ?? []), ...ctx.finds].map((i: { item_id: string }) => i.item_id);
    const names: Record<string, string> = {};
    for (const i of [...ctx.pet_a.items, ...(ctx.pet_b?.items ?? []), ...ctx.finds]) names[i.item_id] = i.name;
    for (const id of itemIds) {
      icons[id] = db.get<{ pixel_icon_url: string | null }>(`SELECT pixel_icon_url FROM items WHERE item_id = ?`, id)?.pixel_icon_url ?? null;
    }
    const side = role === 'owner' ? outing!.side : null;
    const rating = side === 'pet_a' ? enc.rating_a : side === 'pet_b' ? enc.rating_b : null;
    return { ...result, encounter_id: enc.encounter_id, viewer: { role, side, rating }, icons, item_names: names };
  });

  app.post<{ Params: { id: string } }>('/api/encounters/:id/rate', async (req) => {
    const user = requireUser(db, req);
    const { value } = z.object({ value: z.enum(['great', 'meh']) }).parse(req.body);
    const outing = db.get<{ side: string }>(
      `SELECT side FROM outings WHERE encounter_id = ? AND owner_uid = ? AND status = 'returned'`, req.params.id, user.uid,
    );
    if (!outing) throw new HttpError(403, '只有宠物主人能评价');
    const col = outing.side === 'pet_a' ? 'rating_a' : 'rating_b';
    db.tx(() => {
      const r = db.run(`UPDATE encounters SET ${col} = ? WHERE encounter_id = ? AND ${col} IS NULL`, value, req.params.id);
      if (!r.changes) throw new HttpError(409, '已经评价过了');
      // 评价影响参与写作的节点主人的信誉
      db.run(
        `UPDATE users SET reputation = reputation + ? WHERE is_system = 0 AND uid IN (
           SELECT DISTINCT w.owner_uid FROM jobs j JOIN workers w ON w.worker_id = j.done_by_worker WHERE j.encounter_id = ?)`,
        value === 'great' ? 1 : -1, req.params.id,
      );
    });
    return { ok: true };
  });

  // ───── 通知 ─────

  app.get('/api/notifications', async (req) => {
    const user = requireUser(db, req);
    const rows = db.all<{ notif_id: number; kind: string; payload_json: string; read_at: number | null; created_at: number }>(
      `SELECT * FROM notifications WHERE uid = ? ORDER BY created_at DESC, notif_id DESC LIMIT 50`, user.uid,
    );
    return rows.map((r) => ({ notif_id: r.notif_id, kind: r.kind, payload: JSON.parse(r.payload_json), read: Boolean(r.read_at), created_at: r.created_at }));
  });

  app.post('/api/notifications/read', async (req) => {
    const user = requireUser(db, req);
    db.run(`UPDATE notifications SET read_at = ? WHERE uid = ? AND read_at IS NULL`, Date.now(), user.uid);
    return { ok: true };
  });

  // ───── 举报 ─────

  app.post('/api/reports', async (req) => {
    const user = requireUser(db, req);
    const body = z.object({
      target_kind: z.enum(['item', 'pet', 'encounter', 'image']),
      target_ref: z.string().max(300),
      reason: z.string().trim().max(200).default(''),
    }).parse(req.body);
    db.run(
      `INSERT INTO reports (reporter_uid, target_kind, target_ref, reason, created_at) VALUES (?, ?, ?, ?, ?)`,
      user.uid, body.target_kind, body.target_ref, body.reason, Date.now(),
    );
    return { ok: true };
  });

  // ───── 上传（浏览器已经做好像素化和压缩，这里只做硬校验）─────

  app.post<{ Querystring: { kind?: string } }>('/api/uploads', async (req) => {
    requireUser(db, req);
    const kind = req.query.kind === 'pixel' ? 'pixel' : 'detail';
    const buf = req.body;
    if (!Buffer.isBuffer(buf)) throw new HttpError(400, '请直接上传图片二进制');
    const ext = checkUpload(buf, kind);
    return { url: await storage.put(buf, ext) };
  });

  // ───── 世界与 Worker ─────

  app.get('/api/world', async () => ({
    npcs: db.all(`SELECT npc_id, name FROM npcs`),
    locations: db.all(`SELECT location_id, name, background FROM locations`),
  }));

  app.post('/api/workers', async (req) => {
    const user = requireUser(db, req);
    const { name, kind } = z.object({ name: str(30), kind: z.enum(['cli', 'mcp']).default('cli') }).parse(req.body);
    const count = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM workers WHERE owner_uid = ? AND kind IN ('cli', 'mcp')`, user.uid)!.n;
    if (count >= 3) throw new HttpError(409, '每人最多 3 个接单令牌');
    const workerId = newId('w');
    const token = newToken();
    db.run(
      `INSERT INTO workers (worker_id, owner_uid, kind, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      workerId, user.uid, kind, name, hashToken(token), Date.now(),
    );
    return { worker_id: workerId, token };
  });

  app.get('/api/workers', async (req) => {
    const user = requireUser(db, req);
    const now = Date.now();
    const dayStart = Date.parse(`${utcDay(now)}T00:00:00Z`);
    const workers = db.all<{
      worker_id: string; name: string; kind: string; model_name: string | null;
      jobs_done: number; jobs_rejected: number; abandons: number; last_seen_at: number | null; created_at: number;
      active_stage: string | null; active_part: string | null;
    }>(
      `SELECT w.worker_id, w.name, w.kind, w.model_name, w.jobs_done, w.jobs_rejected, w.abandons, w.last_seen_at, w.created_at,
              j.stage AS active_stage, j.part AS active_part
       FROM workers w
       LEFT JOIN jobs j ON j.locked_by_worker = w.worker_id AND j.status = 'locked'
       WHERE w.owner_uid = ? AND w.kind != 'revoked'
       ORDER BY w.created_at`,
      user.uid,
    );
    const earned = db.get<{ s: number | null }>(
      `SELECT SUM(delta) AS s FROM food_ledger WHERE uid = ? AND reason = 'job_reward'`, user.uid,
    )?.s ?? 0;
    const totalDone = db.get<{ s: number | null }>(
      `SELECT SUM(jobs_done) AS s FROM workers WHERE owner_uid = ?`, user.uid,
    )?.s ?? 0;
    const todayDone = db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM job_results r JOIN workers w ON w.worker_id = r.worker_id
       WHERE w.owner_uid = ? AND r.accepted = 1 AND r.created_at >= ?`,
      user.uid, dayStart,
    )!.n;
    const activeJob = db.get<{
      job_id: string; stage: string; part: string; lock_started_at: number | null; worker_id: string; worker_name: string;
    }>(
      `SELECT j.job_id, j.stage, j.part, j.lock_started_at, w.worker_id, w.name AS worker_name
       FROM jobs j JOIN workers w ON w.worker_id = j.locked_by_worker
       WHERE w.owner_uid = ? AND j.status = 'locked'
       ORDER BY j.lock_started_at DESC LIMIT 1`,
      user.uid,
    ) ?? null;
    const recentDone = db.all<{
      job_id: string; stage: string; part: string; reward_grains: number; done_at: number; encounter_status: string;
    }>(
      `SELECT j.job_id, j.stage, j.part, j.reward_grains, r.created_at AS done_at, e.status AS encounter_status
       FROM job_results r
       JOIN workers w ON w.worker_id = r.worker_id
       JOIN jobs j ON j.job_id = r.job_id
       JOIN encounters e ON e.encounter_id = j.encounter_id
       WHERE w.owner_uid = ? AND r.accepted = 1
       ORDER BY r.created_at DESC, r.result_id DESC LIMIT 8`,
      user.uid,
    );
    const queue = db.get<{ waiting: number; pending: number }>(
      `SELECT (SELECT COUNT(*) FROM outings WHERE status = 'waiting') AS waiting,
              (SELECT COUNT(*) FROM jobs WHERE status = 'pending') AS pending`,
    );
    return {
      workers,
      earned_grains: earned,
      total_done: totalDone,
      today_done: todayDone,
      active_job: activeJob,
      recent_done: recentDone,
      queue,
      mcp_jobs_per_hour: engine.config.mcpMaxJobsPerHour,
    };
  });

  app.delete<{ Params: { id: string } }>('/api/workers/:id', async (req) => {
    const user = requireUser(db, req);
    if (db.get(`SELECT 1 FROM jobs WHERE locked_by_worker = ? AND status = 'locked'`, req.params.id)) {
      throw new HttpError(409, '这个 Worker 手上还有任务');
    }
    // 软删除：作废令牌但保留记录，历史工序的作者归属和奖励结算还要用到它。
    const r = db.run(
      `UPDATE workers SET kind = 'revoked', token_hash = ? WHERE worker_id = ? AND owner_uid = ? AND kind IN ('cli', 'mcp')`,
      hashToken(newToken()), req.params.id, user.uid,
    );
    if (!r.changes) throw new HttpError(404, '没有这个 Worker');
    return { ok: true };
  });

  // 换新令牌：旧地址立即失效。令牌只在生成时显示一次，忘了就靠这个重新拿。
  app.post<{ Params: { id: string } }>('/api/workers/:id/rotate', async (req) => {
    const user = requireUser(db, req);
    const token = newToken();
    const r = db.run(
      `UPDATE workers SET token_hash = ? WHERE worker_id = ? AND owner_uid = ? AND kind IN ('cli', 'mcp')`,
      hashToken(token), req.params.id, user.uid,
    );
    if (!r.changes) throw new HttpError(404, '没有这个 Worker');
    const w = db.get<{ kind: string }>(`SELECT kind FROM workers WHERE worker_id = ?`, req.params.id)!;
    return { worker_id: req.params.id, token, kind: w.kind };
  });
}
