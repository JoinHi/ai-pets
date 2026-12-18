// 玩家端接口：账号、宠物、房间、物品、八卦、出门、日记、通知、举报、上传、写手管理。
// 全接口自动跟随浏览器语言（X-Lang / Accept-Language）返回中英文文案并记录出门语言。

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  LIMITS, OUTING_COST_GRAINS, ROOM_GRID, ROOM_HEIGHT, ROOM_WIDTH, SPRITE_SIZE,
  type Lang,
} from '@pets/shared';
import { requireUser, type UserRow } from '../auth.ts';
import { hashToken, newId, newToken, utcDay } from '../db.ts';
import { loginRoutes } from './login.ts';
import { claimPantry, creditSocial, HttpError, maybeSubsidize, nextDayAt, pantryState, spendGrains } from '../economy.ts';
import { placeRandomly, type Engine } from '../engine.ts';
import { findPii, hasInvisible, MATERIAL_MARKERS } from '../safety.ts';
import { checkUpload, type StorageProvider } from '../storage.ts';
import { SYSTEM_UID_WORLD } from '../seed.ts';
import { FIELD_LABELS, pickText, reqLang } from '../serverI18n.ts';
import { localizedLocation, localizedNpc } from '../worldData.ts';

const str = (max: number) => z.string().trim().min(1).max(max);
const url = z.string().max(300).regex(/^\/files\/[a-f0-9]{2}\/[a-f0-9]{64}\.(png|jpg|webp)$/).nullable().optional();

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
  lang: z.enum(['zh', 'en']).optional(),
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
  pet_id: string;
  owner_uid: string;
  name: string;
  personality: string;
  catchphrase: string;
  hidden_obsession: string;
  voice_notes_json?: string;
  pixel_icon_url: string | null;
  detail_image_url: string | null;
  status: string;
}

function formatPet(pet: PetRow | undefined) {
  if (!pet) return undefined;
  let voice_notes: string[] = [];
  if (pet.voice_notes_json) {
    try {
      const parsed = JSON.parse(pet.voice_notes_json);
      if (Array.isArray(parsed)) voice_notes = parsed.filter((x): x is string => typeof x === 'string');
    } catch { /* ignore */ }
  }
  const { voice_notes_json: _drop, ...rest } = pet;
  return { ...rest, voice_notes };
}

export function playerRoutes(app: FastifyInstance, engine: Engine, storage: StorageProvider) {
  const db = engine.db;
  const config = engine.config;

  /** 玩家写的文字：拦截个人信息、过滤词和注入分隔符。 */
  function checkText(lang: Lang, fields: Record<string, string | null | undefined>) {
    const labels = FIELD_LABELS[lang];
    for (const [key, value] of Object.entries(fields)) {
      if (!value) continue;
      const label = labels[key] ?? key;
      const pii = findPii(value, lang);
      if (pii.length) {
        throw new HttpError(
          400,
          pickText(
            lang,
            `${label}里好像有${pii.join('、')}，为了保护隐私请删掉哦`,
            `${label} seems to contain a ${pii.join(', ')}—please remove private info first`,
          ),
        );
      }
      if (engine.blocklist.find(value)) {
        throw new HttpError(400, pickText(lang, `${label}里有不太合适的内容`, `${label} contains restricted wording`));
      }
      if (MATERIAL_MARKERS.some((m) => value.includes(m)) || hasInvisible(value)) {
        throw new HttpError(400, pickText(lang, `${label}里有不允许的特殊符号`, `${label} contains disallowed special characters`));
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

  loginRoutes(app, db, config, (lang, nickname) => checkText(lang, { nickname }));

  function playerState(user: UserRow) {
    const now = Date.now();
    engine.completeReturns(now, user.uid);
    const rationArrived = maybeSubsidize(db, user.uid, now);
    const fresh = db.get<UserRow>(`SELECT uid, nickname, food_grains, reputation, trust_tier FROM users WHERE uid = ?`, user.uid)!;
    const unread = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM notifications WHERE uid = ? AND read_at IS NULL`, user.uid)!.n;
    return { ...fresh, pet: formatPet(myPet(user.uid)) ?? null, unread, ration_arrived: rationArrived, pantry_ready: pantryState(db, user.uid, now).can_claim };
  }

  app.get('/api/me', async req => playerState(requireUser(db, req)));

  // ───── 干粮 ─────

  app.get('/api/food', async (req) => {
    const user = requireUser(db, req);
    const now = Date.now();
    maybeSubsidize(db, user.uid, now);
    const ration = db.get<{ last_subsidy_day: string | null }>(`SELECT last_subsidy_day FROM users WHERE uid = ?`, user.uid)!;
    const ledger = db.all(
      `SELECT id, delta, reason, created_at FROM food_ledger WHERE uid = ? ORDER BY id DESC LIMIT 20`, user.uid,
    );
    return {
      ration_claimed: ration.last_subsidy_day === utcDay(now),
      next_day_at: nextDayAt(now),
      pantry: pantryState(db, user.uid, now),
      ledger,
    };
  });

  app.post('/api/pantry/claim', async (req) => {
    const user = requireUser(db, req);
    return claimPantry(db, user.uid, Date.now(), reqLang(req));
  });

  // ───── 宠物 ─────

  app.post('/api/pets', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const body = PetBody.parse(req.body);
    checkText(lang, {
      name: body.name,
      personality: body.personality,
      catchphrase: body.catchphrase,
      hidden_obsession: body.hidden_obsession,
    });
    if (myPet(user.uid)) {
      throw new HttpError(409, pickText(lang, '小木屋目前只能住一只宠物哦', 'One pet per cozy cottage for now!'));
    }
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
    return formatPet(myPet(user.uid));
  });

  app.patch('/api/pets/me', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const pet = myPet(user.uid);
    if (!pet) throw new HttpError(404, pickText(lang, '还没有领养宠物', 'No pet found yet'));
    if (pet.status !== 'home') {
      throw new HttpError(409, pickText(lang, '小家伙出门串门了，等它回来再改吧', 'Your pet is out wandering—edit once they get back!'));
    }
    const body = PetBody.partial().parse(req.body);
    checkText(lang, {
      name: body.name,
      personality: body.personality,
      catchphrase: body.catchphrase,
      hidden_obsession: body.hidden_obsession,
    });
    const merged = { ...pet, ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) };
    db.run(
      `UPDATE pets SET name = ?, personality = ?, catchphrase = ?, hidden_obsession = ?, pixel_icon_url = ?, detail_image_url = ? WHERE pet_id = ?`,
      merged.name, merged.personality, merged.catchphrase, merged.hidden_obsession,
      merged.pixel_icon_url ?? null, merged.detail_image_url ?? null, pet.pet_id,
    );
    return formatPet(myPet(user.uid));
  });

  // ───── 房间 ─────

  function roomState(user: UserRow, pet: ReturnType<typeof formatPet> | null) {
    const items = db.all(
      `SELECT i.*, p.pos_x, p.pos_y, p.z_index FROM items i
       LEFT JOIN room_placements p ON p.ref_kind = 'item' AND p.ref_id = i.item_id
       WHERE i.owner_uid = ? AND i.status IN ('room', 'backpack') ORDER BY i.created_at`,
      user.uid,
    );
    const petPlacement = pet
      ? db.get(`SELECT pos_x, pos_y, z_index FROM room_placements WHERE ref_kind = 'pet' AND ref_id = ?`, pet.pet_id)
      : null;
    const secrets = db.all(
      `SELECT secret_id, current_text, generation, status, parent_secret_id, created_at FROM secrets
       WHERE owner_uid = ? ORDER BY created_at DESC`,
      user.uid,
    );
    const outing = db.get<{ outing_id: string; encounter_id: string | null; status: string; mode: string; lang: Lang; started_at: number; return_at: number | null }>(
      `SELECT outing_id, encounter_id, status, mode, lang, started_at, return_at FROM outings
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
  }

  app.get('/api/room', async req => {
    const user = requireUser(db, req);
    engine.completeReturns(Date.now(), user.uid);
    return roomState(user, formatPet(myPet(user.uid)));
  });
  app.get('/api/home', async req => {
    const user = requireUser(db, req);
    const me = playerState(user);
    return { me, room: roomState(user, me.pet) };
  });

  app.put('/api/room/placements', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const { placements } = Placements.parse(req.body);
    db.tx(() => {
      for (const p of placements) {
        const owned = p.ref_kind === 'pet'
          ? db.get(`SELECT 1 FROM pets WHERE pet_id = ? AND owner_uid = ?`, p.ref_id, user.uid)
          : db.get(`SELECT 1 FROM items WHERE item_id = ? AND owner_uid = ?`, p.ref_id, user.uid);
        if (!owned) throw new HttpError(403, pickText(lang, '只能摆放自己小屋里的东西', 'You can only move your own items'));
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
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const body = ItemBody.parse(req.body);
    checkText(lang, { item_name: body.name, description: body.description, wish: body.wish_text });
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
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const body = ItemPatch.parse(req.body);
    const item = db.get<Record<string, unknown>>(`SELECT * FROM items WHERE item_id = ? AND owner_uid = ?`, req.params.id, user.uid);
    if (!item) throw new HttpError(404, pickText(lang, '找不到这件小东西', 'Item not found'));
    if ((body.name || body.description || body.wish_text !== undefined) && item.creator_uid !== user.uid) {
      throw new HttpError(403, pickText(lang, '只有最初的造物者才能修改名字、故事和心愿', 'Only the original creator can edit its name, story, or wish'));
    }
    checkText(lang, { item_name: body.name, description: body.description, wish: body.wish_text });
    const m = { ...item, ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) };
    db.run(
      `UPDATE items SET name = ?, description = ?, wish_text = ?, is_treasured = ?, is_roamable = ? WHERE item_id = ?`,
      m.name as string, m.description as string, (m.wish_text as string | null) || null,
      m.is_treasured ? 1 : 0, m.is_roamable ? 1 : 0, req.params.id,
    );
    return db.get(`SELECT * FROM items WHERE item_id = ?`, req.params.id);
  });

  /** 放生：物品进入漂流池，可能被别人家独行探险的宠物捡到。 */
  app.post<{ Params: { id: string } }>('/api/items/:id/release', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const item = db.get<{ status: string; is_treasured: number }>(
      `SELECT status, is_treasured FROM items WHERE item_id = ? AND owner_uid = ?`, req.params.id, user.uid,
    );
    if (!item) throw new HttpError(404, pickText(lang, '找不到这件小东西', 'Item not found'));
    if (item.status !== 'room') throw new HttpError(409, pickText(lang, '它正跟着小家伙在外面呢', 'Your pet is carrying this right now'));
    if (item.is_treasured) throw new HttpError(409, pickText(lang, '珍藏宝贝不能放生漂流哦', 'Treasured keepsakes cannot be set adrift'));
    const now = Date.now();
    db.tx(() => {
      db.run(`UPDATE items SET status = 'drift_pool', owner_uid = ? WHERE item_id = ?`, SYSTEM_UID_WORLD, req.params.id);
      db.run(`DELETE FROM room_placements WHERE ref_kind = 'item' AND ref_id = ?`, req.params.id);
      db.run(
        `INSERT INTO item_transfers (transfer_id, item_id, from_uid, to_uid, new_lore, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        newId('tr'), req.params.id, user.uid, SYSTEM_UID_WORLD,
        pickText(lang, '装进漂流瓶，顺着风溜达上了街', 'Sent drifting onto the street in a little bottle'),
        now,
      );
    });
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/api/items/:id', async (req) => {
    const lang = reqLang(req);
    requireUser(db, req);
    const item = db.get<Record<string, unknown>>(
      `SELECT i.*, c.nickname AS creator_nickname, o.nickname AS owner_nickname FROM items i
       JOIN users c ON c.uid = i.creator_uid JOIN users o ON o.uid = i.owner_uid WHERE i.item_id = ?`,
      req.params.id,
    );
    if (!item) throw new HttpError(404, pickText(lang, '找不到这件小东西', 'Item not found'));
    const transfers = db.all<{
      created_at: number; new_lore: string | null; item_voice: string | null; encounter_id: string | null;
      from_nickname: string | null; to_nickname: string | null; from_pet: string | null; to_pet: string | null;
      location_id: string | null; location_name: string | null;
    }>(
      `SELECT t.created_at, t.new_lore, t.item_voice, t.encounter_id, fu.nickname AS from_nickname, tu.nickname AS to_nickname,
       fp.name AS from_pet, tp.name AS to_pet, t.location_id, l.name AS location_name
       FROM item_transfers t LEFT JOIN users fu ON fu.uid = t.from_uid LEFT JOIN users tu ON tu.uid = t.to_uid
       LEFT JOIN pets fp ON fp.pet_id = t.from_pet_id LEFT JOIN pets tp ON tp.pet_id = t.to_pet_id
       LEFT JOIN locations l ON l.location_id = t.location_id
       WHERE t.item_id = ? ORDER BY t.created_at`,
      req.params.id,
    ).map((t) => ({
      ...t,
      location_name: t.location_id
        ? localizedLocation(t.location_id, lang, { name: t.location_name ?? '', description: '' }).name
        : t.location_name,
    }));
    const sightings = db.all(
      `SELECT s.note, s.created_at, p.name AS pet_name FROM item_sightings s JOIN pets p ON p.pet_id = s.by_pet_id
       WHERE s.item_id = ? ORDER BY s.created_at`,
      req.params.id,
    );
    return { ...item, transfers, sightings };
  });

  // ───── 八卦留言板 ─────

  app.post('/api/secrets', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const { text } = z.object({ text: str(LIMITS.secret) }).parse(req.body);
    checkText(lang, { secret: text });
    const id = newId('sec');
    db.run(
      `INSERT INTO secrets (secret_id, origin_uid, owner_uid, origin_text, current_text, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      id, user.uid, user.uid, text, text, Date.now(),
    );
    return { secret_id: id };
  });

  app.delete<{ Params: { id: string } }>('/api/secrets/:id', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const r = db.run(`DELETE FROM secrets WHERE secret_id = ? AND owner_uid = ? AND status = 'home'`, req.params.id, user.uid);
    if (!r.changes) {
      throw new HttpError(404, pickText(lang, '这张便利贴撕不掉：要么不见了，要么正揣在小家伙兜里', 'Cannot remove note—it is missing or currently packed in your pet\'s pouch'));
    }
    return { ok: true };
  });

  // ───── 出门 ─────

  app.post('/api/outings', async (req) => {
    const headerLang = reqLang(req);
    const user = requireUser(db, req);
    const body = OutingBody.parse(req.body);
    const lang: Lang = body.lang ?? headerLang;
    checkText(lang, { tip: body.tip });
    const pet = myPet(user.uid);
    if (!pet) throw new HttpError(400, pickText(lang, '先迎接一只小伙伴吧', 'Adopt a pet first!'));
    const itemIds = [...new Set(body.item_ids)];
    if (body.mode === 'pair' && (itemIds.length < 2 || itemIds.length > 3)) {
      throw new HttpError(400, pickText(lang, '结伴串门要带 2 到 3 件伴手礼哦', 'Pack 2 to 3 gifts for a pair hangout!'));
    }
    const now = Date.now();
    const outingId = newId('out');
    db.tx(() => {
      if (pet.status !== 'home' || db.get(`SELECT 1 FROM outings WHERE owner_uid = ? AND status != 'returned'`, user.uid)) {
        throw new HttpError(409, pickText(lang, '小家伙已经在外面溜达啦', 'Your pet is already out wandering!'));
      }
      for (const id of itemIds) {
        const it = db.get<{ status: string; is_treasured: number }>(
          `SELECT status, is_treasured FROM items WHERE item_id = ? AND owner_uid = ?`, id, user.uid,
        );
        if (!it || it.status !== 'room') throw new HttpError(400, pickText(lang, '只能带小屋里属于自己的礼物', 'You can only pack your own room items'));
        if (it.is_treasured) throw new HttpError(400, pickText(lang, '珍藏宝贝留在家里，不能带出门交换', 'Treasured items stay safe at home'));
      }
      if (body.secret_id) {
        const s = db.get<{ status: string }>(`SELECT status FROM secrets WHERE secret_id = ? AND owner_uid = ?`, body.secret_id, user.uid);
        if (!s || s.status !== 'home') throw new HttpError(400, pickText(lang, '这条八卦现在带不了', 'That gossip note cannot be packed right now'));
      }
      spendGrains(db, user.uid, OUTING_COST_GRAINS[body.mode], 'outing', outingId, now, lang);
      db.run(
        `INSERT INTO outings (outing_id, pet_id, owner_uid, mode, lang, tip_text, secret_id, food_spent, started_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        outingId, pet.pet_id, user.uid, body.mode, lang, body.tip || null, body.secret_id ?? null, OUTING_COST_GRAINS[body.mode], now,
      );
      for (const id of itemIds) {
        db.run(`INSERT INTO outing_items (outing_id, item_id) VALUES (?, ?)`, outingId, id);
        db.run(`UPDATE items SET status = 'backpack' WHERE item_id = ?`, id);
      }
      if (body.secret_id) db.run(`UPDATE secrets SET status = 'carried' WHERE secret_id = ?`, body.secret_id);
      db.run(`UPDATE pets SET status = 'wandering' WHERE pet_id = ?`, pet.pet_id);
    });
    engine.notifyWork();
    return { outing_id: outingId, lang };
  });

  app.post('/api/outings/recall', async (req) => {
    const user = requireUser(db, req);
    return engine.recall(user.uid, Date.now(), reqLang(req));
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
        lang: res.lang ?? 'zh',
        bilingual_mode: Boolean(res.bilingual_mode),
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
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const enc = db.get<{ encounter_id: string; status: string; result_json: string | null; pet_a_id: string; pet_b_id: string | null; rating_a: string | null; rating_b: string | null; context_json: string }>(
      `SELECT * FROM encounters WHERE encounter_id = ?`, req.params.id,
    );
    if (!enc || enc.status !== 'done' || !enc.result_json) {
      throw new HttpError(404, pickText(lang, '这篇奇遇还在路上呢', 'This adventure is still being written'));
    }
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
    else if (outing) throw new HttpError(403, pickText(lang, '小家伙正往回赶，再等等就能拆信啦', 'Your pet is on the way home—check back soon!'));
    else throw new HttpError(403, pickText(lang, '这不是你家的奇遇手账哦', 'This adventure belongs to another cottage'));

    const result = JSON.parse(enc.result_json);
    for (const side of ['pet_a', 'pet_b']) {
      if (result.diaries[side] && !(role === 'owner' && outing?.side === side)) delete result.diaries[side].owner_only_os;
    }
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
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const { value } = z.object({ value: z.enum(['great', 'meh']) }).parse(req.body);
    const outing = db.get<{ side: string }>(
      `SELECT side FROM outings WHERE encounter_id = ? AND owner_uid = ? AND status = 'returned'`, req.params.id, user.uid,
    );
    if (!outing) throw new HttpError(403, pickText(lang, '只有宠物主人才能评价这篇日记', 'Only the pet\'s human can rate this story'));
    const col = outing.side === 'pet_a' ? 'rating_a' : 'rating_b';
    const grains = db.tx(() => {
      const r = db.run(`UPDATE encounters SET ${col} = ? WHERE encounter_id = ? AND ${col} IS NULL`, value, req.params.id);
      if (!r.changes) throw new HttpError(409, pickText(lang, '已经评价过啦', 'You already rated this story'));
      db.run(
        `UPDATE users SET reputation = reputation + ? WHERE is_system = 0 AND uid IN (
           SELECT DISTINCT w.owner_uid FROM jobs j JOIN workers w ON w.worker_id = j.done_by_worker WHERE j.encounter_id = ?)`,
        value === 'great' ? 1 : -1, req.params.id,
      );
      // 好评差评给一样多，不引导打分
      return creditSocial(db, user.uid, 'rate', req.params.id, Date.now());
    });
    return { ok: true, grains };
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

  // ───── 上传 ─────

  app.post<{ Querystring: { kind?: string } }>('/api/uploads', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    app.limit(req, 'upload:' + user.uid, 30, 60_000);
    const kind = req.query.kind === 'pixel' ? 'pixel' : 'detail';
    const buf = req.body;
    if (!Buffer.isBuffer(buf)) throw new HttpError(400, pickText(lang, '请直接上传图片二进制', 'Please upload raw image binary'));
    const ext = checkUpload(buf, kind, lang);
    const day = utcDay(Date.now());
    db.tx(() => {
      db.run(`INSERT INTO upload_usage VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET
        bytes=CASE WHEN day=excluded.day THEN bytes+excluded.bytes ELSE excluded.bytes END, day=excluded.day`,
        user.uid, day, buf.length);
      if (db.get('SELECT 1 FROM upload_usage WHERE uid=? AND bytes>?', user.uid, 20 * 1024 * 1024)) {
        throw new HttpError(429, pickText(lang, '已达每日 20 MB 上传上限', 'Daily upload limit of 20 MB reached'));
      }
    });
    try {
      return { url: await storage.put(buf, ext) };
    } catch (err) {
      db.run('UPDATE upload_usage SET bytes=bytes-? WHERE uid=? AND day=?', buf.length, user.uid, day);
      throw err;
    }
  });

  // ───── 世界与 Worker ─────

  app.get('/api/world', async (req) => {
    const lang = reqLang(req);
    const npcs = db.all<{ npc_id: string; name: string }>(`SELECT npc_id, name FROM npcs`)
      .map((n) => ({ npc_id: n.npc_id, name: localizedNpc(n.npc_id, lang, { name: n.name, persona: '' }).name }));
    const locations = db.all<{ location_id: string; name: string; background: string }>(`SELECT location_id, name, background FROM locations`)
      .map((l) => {
        const loc = localizedLocation(l.location_id, lang, { name: l.name, description: '', background: l.background });
        return { location_id: l.location_id, name: loc.name, background: loc.background };
      });
    return { npcs, locations };
  });

  app.post('/api/workers', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    app.limit(req, 'keys:' + user.uid, 10, 60_000);
    const { name, kind } = z.object({ name: str(30), kind: z.literal('mcp').default('mcp') }).parse(req.body);
    const count = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM workers WHERE owner_uid = ? AND kind = 'mcp'`, user.uid)!.n;
    if (count >= 3) throw new HttpError(409, pickText(lang, '每人最多保留 3 把写手钥匙哦', 'You can have at most 3 helper keys'));
    const workerId = newId('w');
    const token = newToken();
    const tokenHash = hashToken(token);
    db.run(
      `INSERT INTO workers (worker_id, owner_uid, kind, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      workerId, user.uid, kind, name, tokenHash, Date.now(),
    );
    return { worker_id: workerId, token, key_version: tokenHash.slice(0, 16) };
  });

  app.get('/api/workers', async (req) => {
    const user = requireUser(db, req);
    const now = Date.now();
    const dayStart = Date.parse(`${utcDay(now)}T00:00:00Z`);
    const workers = db.all<{
      worker_id: string; name: string; kind: string; key_version: string; model_name: string | null;
      jobs_done: number; jobs_rejected: number; abandons: number; last_seen_at: number | null; created_at: number;
      active_stage: string | null; active_part: string | null;
    }>(
      `SELECT w.worker_id, w.name, w.kind, substr(w.token_hash, 1, 16) AS key_version, w.model_name, w.jobs_done, w.jobs_rejected, w.abandons, w.last_seen_at, w.created_at,
              j.stage AS active_stage, j.part AS active_part
       FROM workers w
       LEFT JOIN jobs j ON j.locked_by_worker = w.worker_id AND j.status = 'locked'
       WHERE w.owner_uid = ? AND w.kind = 'mcp'
       ORDER BY w.created_at`,
      user.uid,
    );
    const earned = db.get<{ s: number | null }>(
      `SELECT SUM(delta) AS s FROM food_ledger WHERE uid = ? AND reason = 'job_reward'`, user.uid,
    )?.s ?? 0;
    const shared = db.get<{ s: number }>(`SELECT COALESCE(SUM(amount), 0) AS s FROM pantry WHERE donor_uid = ?`, user.uid)!.s;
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
      shared_grains: shared,
      total_done: totalDone,
      today_done: todayDone,
      active_job: activeJob,
      recent_done: recentDone,
      queue,
      mcp_jobs_per_hour: engine.config.mcpMaxJobsPerHour,
    };
  });

  app.delete<{ Params: { id: string } }>('/api/workers/:id', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    if (db.get(`SELECT 1 FROM jobs WHERE locked_by_worker = ? AND status = 'locked'`, req.params.id)) {
      throw new HttpError(409, pickText(lang, '这个帮手手上还有没交的稿子呢', 'This helper still has a story in progress'));
    }
    const r = db.run(
      `UPDATE workers SET kind = 'revoked', token_hash = ? WHERE worker_id = ? AND owner_uid = ? AND kind = 'mcp'`,
      hashToken(newToken()), req.params.id, user.uid,
    );
    if (!r.changes) throw new HttpError(404, pickText(lang, '找不到这把钥匙', 'Helper key not found'));
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>('/api/workers/:id/rotate', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    app.limit(req, 'keys:' + user.uid, 10, 60_000);
    const token = newToken();
    const tokenHash = hashToken(token);
    const r = db.run(
      `UPDATE workers SET token_hash = ? WHERE worker_id = ? AND owner_uid = ? AND kind = 'mcp'`,
      tokenHash, req.params.id, user.uid,
    );
    if (!r.changes) throw new HttpError(404, pickText(lang, '找不到这把钥匙', 'Helper key not found'));
    return { worker_id: req.params.id, token, kind: 'mcp', key_version: tokenHash.slice(0, 16) };
  });
}
