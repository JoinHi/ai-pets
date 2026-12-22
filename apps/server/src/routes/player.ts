// 玩家端接口：账号、宠物、房间、物品、八卦、出门、日记、通知、举报、画室、写手管理。
// 全接口自动跟随浏览器语言（X-Lang / Accept-Language）返回中英文文案并记录出门语言。

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  ART_COST, ART_SAVES_DAILY, FRIEND_PAIR_OUTINGS_PER_DAY, GUEST_OUTING_COST_GRAINS, GUEST_OUTINGS_RECEIVED_PER_DAY,
  LIMITS, MAX_ITEM_SIZE, snapRoom, OUTING_COST_GRAINS, ROOM_GRID, ROOM_HEIGHT, ROOM_WIDTH, SPRITE_SIZE,
  type Lang, type OutingRelation, type RoomVisibility, type SoloReason,
} from '@pets/shared';
import { requireUser, type UserRow } from '../auth.ts';
import { hashToken, newId, newToken, utcDay } from '../db.ts';
import { loginRoutes } from './login.ts';
import { claimPantry, creditSocial, HttpError, maybeSubsidize, nextDayAt, pantryState, spendGrains, takeWorldQuota } from '../economy.ts';
import { placeRandomly, type Engine } from '../engine.ts';
import { relationshipKey, type OutingRow, type SequelHookRow } from '../context.ts';
import {
  areFriends, canVisitRoom, countGuestOutingsReceivedToday, countPairOutingsToday, friendshipStatus, isBlocked,
} from '../friends.ts';
import { findPii, hasInvisible, MATERIAL_MARKERS } from '../safety.ts';
import { drawing, artPng } from '../art.ts';
import { cancelArt, orderArt, studioState } from '../artJobs.ts';
import type { StorageProvider } from '../storage.ts';
import { SYSTEM_UID_WORLD } from '../seed.ts';
import { FIELD_LABELS, pickText, reqLang } from '../serverI18n.ts';
import { storySeedById } from '../storySeeds.ts';
import { mcpRules } from '../mcpRules.ts';
import { localizedLocation, localizedNpc } from '../worldData.ts';

const str = (max: number) => z.string().trim().min(1).max(max);
const PetBody = z.object({
  name: str(LIMITS.petName),
  personality: str(LIMITS.personality),
  catchphrase: str(LIMITS.catchphrase),
  hidden_obsession: str(LIMITS.obsession),
  drawing: drawing.optional(),
  pixel_icon_url: z.never().optional(),
  detail_image_url: z.never().optional(),
});

const ItemBody = z.object({
  name: str(LIMITS.itemName),
  description: str(LIMITS.itemDescription),
  wish_text: z.string().trim().max(LIMITS.wish).nullable().optional(),
  drawing: drawing.optional(),
  pixel_icon_url: z.never().optional(),
  detail_image_url: z.never().optional(),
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
  item_ids: z.array(z.string()).max(3).default([]),
  secret_id: z.string().nullable().optional(),
  tip: z.string().trim().max(LIMITS.tip).nullable().optional(),
  lang: z.enum(['zh', 'en']).optional(),
  target_uid: z.string().max(64).nullable().optional(),
  target_mode: z.enum(['invite', 'guest']).nullable().optional(),
  invite_note: z.string().trim().max(LIMITS.inviteNote).nullable().optional(),
  fallback_to_public: z.boolean().optional(),
  invite_id: z.string().max(64).nullable().optional(),
});

const Placements = z.object({
  placements: z.array(z.object({
    ref_kind: z.enum(['pet', 'item']),
    ref_id: z.string(),
    display_size: z.number().int().min(ROOM_GRID).max(MAX_ITEM_SIZE).multipleOf(ROOM_GRID).optional(),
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
  art_source?: string | null;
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

  async function saveArt(req: FastifyRequest, uid: string, art: z.infer<typeof drawing> | undefined) {
    if (!art) return null;
    app.limit(req, 'sprite:' + uid, 30, 60_000);
    if (!takeWorldQuota(db, 'sprite:' + uid, ART_SAVES_DAILY, Date.now())) {
      throw new HttpError(429, pickText(reqLang(req), '今天保存的画太多啦，明天再来吧', 'Daily drawing save limit reached. Come back tomorrow!'));
    }
    return storage.put(artPng(art.pixels), 'png');
  }

  function myPet(uid: string): PetRow | undefined {
    return db.get<PetRow>(`SELECT * FROM pets WHERE owner_uid = ?`, uid);
  }

  // ───── 账号 ─────

  loginRoutes(app, db, config, (lang, nickname) => checkText(lang, { nickname }));

  function playerState(user: UserRow, lang: Lang) {
    const now = Date.now();
    if (engine.expireFriendInvites(now)) engine.notifyWork();
    engine.completeReturns(now, user.uid);
    const rationArrived = maybeSubsidize(db, user.uid, now);
    db.run(`UPDATE users SET last_lang = ? WHERE uid = ? AND (last_lang IS NULL OR last_lang != ?)`, lang, user.uid, lang);
    const fresh = db.get<UserRow & { house_code: string | null; room_visibility: RoomVisibility; allow_guest_outing: number }>(
      `SELECT uid, nickname, food_grains, reputation, trust_tier, house_code, room_visibility, allow_guest_outing FROM users WHERE uid = ?`,
      user.uid,
    )!;
    const unread = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM notifications WHERE uid = ? AND read_at IS NULL`, user.uid)!.n;
    const pendingReqs = db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM friendships WHERE (user_low = ? OR user_high = ?) AND status = 'pending' AND initiator_uid != ?`,
      user.uid, user.uid, user.uid,
    )!.n;
    const pendingInvites = db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM outing_invites i JOIN outings o ON o.outing_id = i.from_outing_id
       WHERE i.to_uid = ? AND i.status = 'pending' AND i.expires_at > ? AND o.status = 'waiting'`,
      user.uid, now,
    )!.n;
    return {
      ...fresh,
      allow_guest_outing: Boolean(fresh.allow_guest_outing),
      pet: formatPet(myPet(user.uid)) ?? null,
      unread,
      pending_friends: pendingReqs + pendingInvites,
      pending_invites: pendingInvites,
      ration_arrived: rationArrived,
      pantry_ready: pantryState(db, user.uid, now).can_claim,
    };
  }

  app.get('/api/me', async req => playerState(requireUser(db, req), reqLang(req)));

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
    const icon = await saveArt(req, user.uid, body.drawing);
    if (myPet(user.uid)) {
      throw new HttpError(409, pickText(lang, '小木屋目前只能住一只宠物哦', 'One pet per cozy cottage for now!'));
    }
    const petId = newId('pet');
    db.tx(() => {
      db.run(
        `INSERT INTO pets (pet_id, owner_uid, name, personality, catchphrase, hidden_obsession, pixel_icon_url, art_source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        petId, user.uid, body.name, body.personality, body.catchphrase, body.hidden_obsession,
        icon, body.drawing?.source ?? null, Date.now(),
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
    const icon = await saveArt(req, user.uid, body.drawing);
    const current = myPet(user.uid);
    if (current?.status !== 'home') {
      throw new HttpError(409, pickText(lang, '小家伙出门串门了，等它回来再改吧', 'Your pet is out wandering—edit once they get back!'));
    }
    const merged = { ...current, ...body };
    db.run(
      `UPDATE pets SET name = ?, personality = ?, catchphrase = ?, hidden_obsession = ?, pixel_icon_url = ?, art_source=COALESCE(?,art_source) WHERE pet_id = ?`,
      merged.name, merged.personality, merged.catchphrase, merged.hidden_obsession,
      icon ?? current.pixel_icon_url, body.drawing?.source ?? null, pet.pet_id,
    );
    return formatPet(myPet(user.uid));
  });

  // ───── 房间 ─────

  function roomState(user: UserRow, pet: ReturnType<typeof formatPet> | null, lang: Lang) {
    const items = db.all(
      `SELECT i.*, p.pos_x, p.pos_y, p.z_index, p.display_size FROM items i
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
    const outing = db.get<{
      outing_id: string; encounter_id: string | null; status: string; mode: string; lang: Lang;
      started_at: number; return_at: number | null; pool_entered_at: number | null;
      target_pet_id: string | null; target_mode: string | null; target_deadline_at: number | null;
      fallback_to_public: number; free_recall: number; invite_id: string | null;
    }>(
      `SELECT outing_id, encounter_id, status, mode, lang, started_at, return_at, pool_entered_at,
              target_pet_id, target_mode, target_deadline_at, fallback_to_public, free_recall, invite_id
       FROM outings WHERE owner_uid = ? AND status != 'returned' ORDER BY started_at DESC LIMIT 1`,
      user.uid,
    );
    let progress = null;
    let encounterKind: 'pair' | 'solo' | null = null;
    let encounterRelation: OutingRelation | null = null;
    let encounterNpcName: string | null = null;
    let encounterLocationName: string | null = null;
    let outlineReady = false;
    let liveHook: string | null = null;

    if (outing?.encounter_id) {
      progress = db.get(
        `SELECT SUM(status = 'done') AS done, COUNT(*) AS total FROM jobs WHERE encounter_id = ?`, outing.encounter_id,
      );
      const enc = db.get<{
        kind: 'pair' | 'solo'; outing_relation: OutingRelation; npc_id: string | null; location_id: string | null; status: string;
      }>(
        `SELECT kind, outing_relation, npc_id, location_id, status FROM encounters WHERE encounter_id = ?`, outing.encounter_id,
      );
      progress = { ...progress, encounter_status: enc?.status };
      if (enc) {
        encounterKind = enc.kind;
        encounterRelation = enc.outing_relation;
        if (enc.npc_id) {
          const npcRow = db.get<{ name: string }>(`SELECT name FROM npcs WHERE npc_id = ?`, enc.npc_id);
          encounterNpcName = localizedNpc(enc.npc_id, lang, { name: npcRow?.name ?? '', persona: '' }).name;
        }
        if (enc.location_id) {
          const locRow = db.get<{ name: string }>(`SELECT name FROM locations WHERE location_id = ?`, enc.location_id);
          encounterLocationName = localizedLocation(enc.location_id, lang, { name: locRow?.name ?? '', description: '' }).name;
        }
        // 大纲定稿后提取一句不剧透的真实画面钩子
        const pickJob = db.get<{ status: string; output_json: string | null }>(
          `SELECT status, output_json FROM jobs WHERE encounter_id = ? AND stage = 'outline_pick' LIMIT 1`,
          outing.encounter_id,
        );
        let chosenPart: string | null = null;
        if (pickJob) {
          if (pickJob.status === 'done' && pickJob.output_json) {
            try {
              const parsed = JSON.parse(pickJob.output_json) as { chosen_candidate?: number };
              chosenPart = String(parsed.chosen_candidate ?? 1);
            } catch { chosenPart = '1'; }
          }
        } else {
          chosenPart = '1';
        }
        if (chosenPart) {
          const outlineJob = db.get<{ status: string; output_json: string | null }>(
            `SELECT status, output_json FROM jobs WHERE encounter_id = ? AND stage = 'outline' AND part = ? AND status = 'done'`,
            outing.encounter_id, chosenPart,
          );
          if (outlineJob?.output_json) {
            outlineReady = true;
            try {
              const outObj = JSON.parse(outlineJob.output_json) as { live_hook?: string; scene_card?: string; location_id?: string };
              if (outObj.location_id && !encounterLocationName) {
                const locRow = db.get<{ name: string }>(`SELECT name FROM locations WHERE location_id = ?`, outObj.location_id);
                encounterLocationName = localizedLocation(outObj.location_id, lang, { name: locRow?.name ?? '', description: '' }).name;
              }
              if (outObj.live_hook?.trim()) {
                liveHook = outObj.live_hook.trim();
              } else if (outObj.scene_card) {
                liveHook = enc.kind === 'solo' && encounterNpcName
                  ? pickText(lang, `${encounterLocationName ?? '老街拐角'}，${pet?.name ?? '小家伙'}正和${encounterNpcName}撞上「${outObj.scene_card}」。`, `Over at ${encounterLocationName ?? 'Old Street'}, ${pet?.name ?? 'your pet'} and ${encounterNpcName} just stumbled into "${outObj.scene_card}".`)
                  : pickText(lang, `${encounterLocationName ?? '老街拐角'}那边传出动静，像是正上演「${outObj.scene_card}」。`, `Over by ${encounterLocationName ?? 'Old Street'}, something resembling "${outObj.scene_card}" is already underway.`);
              }
            } catch { /* ignore */ }
          }
        }
      }
    }
    const targetPetName = outing?.target_pet_id
      ? db.get<{ name: string }>(`SELECT name FROM pets WHERE pet_id = ?`, outing.target_pet_id)?.name ?? null
      : null;
    return {
      pet: pet ? { ...pet, placement: petPlacement } : null,
      items,
      secrets,
      outing: outing
        ? {
            ...outing,
            fallback_to_public: Boolean(outing.fallback_to_public),
            free_recall: Boolean(outing.free_recall),
            target_pet_name: targetPetName,
            encounter_kind: encounterKind,
            encounter_relation: encounterRelation,
            encounter_npc_name: encounterNpcName,
            encounter_location_name: encounterLocationName,
            outline_ready: outlineReady,
            live_hook: liveHook,
            progress,
          }
        : null,
    };
  }

  app.get('/api/room', async req => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const now = Date.now();
    if (engine.expireFriendInvites(now)) engine.notifyWork();
    engine.completeReturns(now, user.uid);
    return roomState(user, formatPet(myPet(user.uid)), lang);
  });
  app.get('/api/home', async req => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const me = playerState(user, lang);
    return { me, room: roomState(user, me.pet, lang) };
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
        const size = p.ref_kind === 'pet' ? SPRITE_SIZE : p.display_size ??
          db.get<{ display_size: number }>("SELECT display_size FROM room_placements WHERE ref_kind='item' AND ref_id=? AND uid=?", p.ref_id, user.uid)?.display_size ?? SPRITE_SIZE;
        db.run(
          `INSERT OR REPLACE INTO room_placements (ref_kind, ref_id, uid, pos_x, pos_y, z_index, display_size) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          p.ref_kind, p.ref_id, user.uid, snapRoom(p.pos_x, ROOM_WIDTH, size), snapRoom(p.pos_y, ROOM_HEIGHT, size), p.z_index, size,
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
    const icon = await saveArt(req, user.uid, body.drawing);
    const itemId = newId('item');
    db.tx(() => {
      db.run(
        `INSERT INTO items (item_id, owner_uid, creator_uid, name, description, wish_text, pixel_icon_url, art_source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        itemId, user.uid, user.uid, body.name, body.description, body.wish_text || null,
        icon, body.drawing?.source ?? null, Date.now(),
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
    checkText(lang, { tip: body.tip, invite_note: body.invite_note });
    const pet = myPet(user.uid);
    if (!pet) throw new HttpError(400, pickText(lang, '先迎接一只小伙伴吧', 'Adopt a pet first!'));
    const itemIds = [...new Set(body.item_ids)];
    if (body.invite_id && (body.target_uid || body.target_mode)) {
      throw new HttpError(400, pickText(lang, '应约出门时不能再指定别的好友哦', 'Cannot combine invite_id with target_uid'));
    }
    if ((body.target_uid || body.target_mode || body.invite_id) && body.mode !== 'pair') {
      throw new HttpError(400, pickText(lang, '指定好友出行只能选结伴方式哦', 'Friend outings must use pair mode'));
    }
    if (body.target_uid && !body.target_mode) {
      throw new HttpError(400, pickText(lang, '请选择约伴纸条或敲门请客兜风', 'Please pick invite or guest mode'));
    }
    if (body.target_mode && !body.target_uid) {
      throw new HttpError(400, pickText(lang, '请先选定一位街坊好友', 'Please pick a friend first'));
    }
    if (body.target_mode === 'guest' && body.invite_note) {
      throw new HttpError(400, pickText(lang, '请客兜风不能附带约伴纸条哦', 'Guest strolls cannot include an invite note'));
    }

    const now = Date.now();
    const outingId = newId('out');
    const ruleVersion = engine.currentRuleVersion();
    let inviteIdCreated: string | null = null;
    let pairedImmediately = false;
    let shouldWake = true;

    db.tx(() => {
      engine.expireFriendInvites(now);
      db.run(`UPDATE users SET last_lang = ? WHERE uid = ?`, lang, user.uid);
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

      const packAndSend = () => {
        for (const id of itemIds) {
          db.run(`INSERT INTO outing_items (outing_id, item_id) VALUES (?, ?)`, outingId, id);
          db.run(`UPDATE items SET status = 'backpack' WHERE item_id = ?`, id);
        }
        if (body.secret_id) db.run(`UPDATE secrets SET status = 'carried' WHERE secret_id = ?`, body.secret_id);
        db.run(`UPDATE pets SET status = 'wandering' WHERE pet_id = ?`, pet.pet_id);
      };

      /** 记下互锁时间：超时从配对这一刻重新起算，双方一致。 */
      const markPaired = (partnerOutingId: string) => {
        db.run(`UPDATE outings SET paired_at = ? WHERE outing_id IN (?, ?)`, now, outingId, partnerOutingId);
      };

      // ─── 分支 A：好友应约出门（同事务双向互锁为 invite_paired） ───
      if (body.invite_id) {
        const inv = db.get<{
          invite_id: string; from_uid: string; to_uid: string; from_pet_id: string; to_pet_id: string;
          from_outing_id: string; status: string; expires_at: number;
        }>(`SELECT * FROM outing_invites WHERE invite_id = ? AND to_uid = ?`, body.invite_id, user.uid);
        if (!inv) throw new HttpError(404, pickText(lang, '找不到这张约伴纸条', 'Outing invite not found'));
        if (inv.status !== 'pending' || inv.expires_at <= now) {
          throw new HttpError(409, pickText(lang, '这张约伴纸条已经过期或被取消啦', 'This outing invite has expired or was cancelled'));
        }
        if (!areFriends(db, user.uid, inv.from_uid) || isBlocked(db, user.uid, inv.from_uid)) {
          throw new HttpError(403, pickText(lang, '只有互为街坊好友才能应约同行哦', 'You must still be friends to accept this invite'));
        }
        const outA = db.get<OutingRow>(
          `SELECT * FROM outings WHERE outing_id = ? AND status = 'waiting' AND target_mode = 'invite_wait'`,
          inv.from_outing_id,
        );
        if (!outA) {
          throw new HttpError(409, pickText(lang, '对方已经不等或已经出发啦', 'Your friend already moved on'));
        }
        const cost = OUTING_COST_GRAINS.pair;
        spendGrains(db, user.uid, cost, 'outing', outingId, now, lang);
        db.run(
          `INSERT INTO outings (outing_id, pet_id, owner_uid, mode, lang, tip_text, secret_id, food_spent, started_at,
            target_pet_id, target_mode, target_outing_id, target_deadline_at, pool_entered_at, fallback_to_public, invite_id,
            rule_version, origin_channel)
           VALUES (?, ?, ?, 'pair', ?, ?, ?, ?, ?, ?, 'invite_paired', ?, NULL, NULL, 0, ?, ?, 'friend_invite')`,
          outingId, pet.pet_id, user.uid, lang, body.tip || null, body.secret_id ?? null, cost, now,
          inv.from_pet_id, outA.outing_id, inv.invite_id, ruleVersion,
        );
        db.run(
          `UPDATE outings SET target_mode = 'invite_paired', target_outing_id = ?, target_deadline_at = NULL WHERE outing_id = ?`,
          outingId, outA.outing_id,
        );
        db.run(
          `UPDATE outing_invites SET status = 'accepted', to_outing_id = ?, resolved_at = ? WHERE invite_id = ?`,
          outingId, now, inv.invite_id,
        );
        markPaired(outA.outing_id);
        packAndSend();
        engine.notify(inv.from_uid, 'invite_accepted', {
          invite_id: inv.invite_id, by_uid: user.uid, by_nickname: user.nickname, by_pet_name: pet.name,
        }, now);
        inviteIdCreated = inv.invite_id;
        pairedImmediately = true;
        return;
      }

      // ─── 分支 B：发起指定好友出行（双向约伴纸条 / 敲门请客兜风） ───
      if (body.target_uid && body.target_mode) {
        if (body.target_uid === user.uid) {
          throw new HttpError(400, pickText(lang, '不能约自己家宠物出门哦', 'You cannot invite your own pet'));
        }
        if (!areFriends(db, user.uid, body.target_uid) || isBlocked(db, user.uid, body.target_uid)) {
          throw new HttpError(403, pickText(lang, '先加为街坊好友才能指定一起出门哦', 'Add each other as friends first to plan a hangout'));
        }
        const targetUser = db.get<{ uid: string; nickname: string; allow_guest_outing: number }>(
          `SELECT uid, nickname, allow_guest_outing FROM users WHERE uid = ? AND is_system = 0`, body.target_uid,
        );
        const targetPet = db.get<{ pet_id: string; name: string }>(`SELECT pet_id, name FROM pets WHERE owner_uid = ?`, body.target_uid);
        if (!targetUser || !targetPet) {
          throw new HttpError(404, pickText(lang, '好友还没领养宠物呢', 'Your friend has not adopted a pet yet'));
        }

        // B1. 敲门请客兜风（2 份干粮，零等待，不动对方物品）
        if (body.target_mode === 'guest') {
          if (!targetUser.allow_guest_outing) {
            throw new HttpError(403, pickText(lang, '好友暂时关闭了「敲门请客兜风」开关，可以发约伴纸条试试', 'This friend turned off spontaneous guest hangouts—try sending an invite note instead'));
          }
          const pairCount = countPairOutingsToday(db, user.uid, targetUser.uid, pet.pet_id, targetPet.pet_id, now);
          if (pairCount >= FRIEND_PAIR_OUTINGS_PER_DAY) {
            throw new HttpError(429, pickText(
              lang,
              `今天已经和 ${targetPet.name} 指定出行满 ${FRIEND_PAIR_OUTINGS_PER_DAY} 次啦，明天再来敲门吧`,
              `You already planned ${FRIEND_PAIR_OUTINGS_PER_DAY} outings with ${targetPet.name} today—try again tomorrow!`,
            ));
          }
          const guestCount = countGuestOutingsReceivedToday(db, targetUser.uid, targetPet.pet_id, now);
          if (guestCount >= GUEST_OUTINGS_RECEIVED_PER_DAY) {
            throw new HttpError(429, pickText(
              lang,
              `${targetPet.name} 今天已经被好友们拉去兜风 ${GUEST_OUTINGS_RECEIVED_PER_DAY} 趟啦，让它歇会儿吧`,
              `${targetPet.name} already went on ${GUEST_OUTINGS_RECEIVED_PER_DAY} guest strolls today—let them nap!`,
            ));
          }
          spendGrains(db, user.uid, GUEST_OUTING_COST_GRAINS, 'outing', outingId, now, lang);
          db.run(
            `INSERT INTO outings (outing_id, pet_id, owner_uid, mode, lang, tip_text, secret_id, food_spent, started_at,
              target_pet_id, target_mode, target_outing_id, target_deadline_at, pool_entered_at, fallback_to_public, invite_id,
              rule_version, origin_channel)
             VALUES (?, ?, ?, 'pair', ?, ?, ?, ?, ?, ?, 'guest', NULL, NULL, NULL, 0, NULL, ?, 'friend_guest')`,
            outingId, pet.pet_id, user.uid, lang, body.tip || null, body.secret_id ?? null, GUEST_OUTING_COST_GRAINS, now,
            targetPet.pet_id, ruleVersion,
          );
          packAndSend();
          return;
        }

        // B2. 双向约伴纸条（1 份干粮）
        // 如果对方已经给我发了一张待处理纸条，直接顺手应约配对（不重复扣次数）
        const reverseInvite = db.get<{ invite_id: string; from_outing_id: string }>(
          `SELECT i.invite_id, i.from_outing_id FROM outing_invites i
           JOIN outings o ON o.outing_id = i.from_outing_id
           WHERE i.from_uid = ? AND i.to_uid = ? AND i.status = 'pending' AND i.expires_at > ?
             AND o.status = 'waiting' AND o.target_mode = 'invite_wait'
           ORDER BY i.created_at DESC LIMIT 1`,
          targetUser.uid, user.uid, now,
        );
        if (reverseInvite) {
          const cost = OUTING_COST_GRAINS.pair;
          spendGrains(db, user.uid, cost, 'outing', outingId, now, lang);
          db.run(
            `INSERT INTO outings (outing_id, pet_id, owner_uid, mode, lang, tip_text, secret_id, food_spent, started_at,
              target_pet_id, target_mode, target_outing_id, target_deadline_at, pool_entered_at, fallback_to_public, invite_id,
              rule_version, origin_channel)
             VALUES (?, ?, ?, 'pair', ?, ?, ?, ?, ?, ?, 'invite_paired', ?, NULL, NULL, 0, ?, ?, 'friend_invite')`,
            outingId, pet.pet_id, user.uid, lang, body.tip || null, body.secret_id ?? null, cost, now,
            targetPet.pet_id, reverseInvite.from_outing_id, reverseInvite.invite_id, ruleVersion,
          );
          db.run(
            `UPDATE outings SET target_mode = 'invite_paired', target_outing_id = ?, target_deadline_at = NULL WHERE outing_id = ?`,
            outingId, reverseInvite.from_outing_id,
          );
          db.run(
            `UPDATE outing_invites SET status = 'accepted', to_outing_id = ?, resolved_at = ? WHERE invite_id = ?`,
            outingId, now, reverseInvite.invite_id,
          );
          markPaired(reverseInvite.from_outing_id);
          packAndSend();
          engine.notify(targetUser.uid, 'invite_accepted', {
            invite_id: reverseInvite.invite_id, by_uid: user.uid, by_nickname: user.nickname, by_pet_name: pet.name,
          }, now);
          inviteIdCreated = reverseInvite.invite_id;
          pairedImmediately = true;
          return;
        }

        const pairCount = countPairOutingsToday(db, user.uid, targetUser.uid, pet.pet_id, targetPet.pet_id, now);
        if (pairCount >= FRIEND_PAIR_OUTINGS_PER_DAY) {
          throw new HttpError(429, pickText(
            lang,
            `今天已经和 ${targetPet.name} 指定出行满 ${FRIEND_PAIR_OUTINGS_PER_DAY} 次啦，明天再来约吧`,
            `You already planned ${FRIEND_PAIR_OUTINGS_PER_DAY} outings with ${targetPet.name} today—try again tomorrow!`,
          ));
        }

        const cost = OUTING_COST_GRAINS.pair;
        spendGrains(db, user.uid, cost, 'outing', outingId, now, lang);
        const note = body.invite_note || null;
        const fallback = body.fallback_to_public === false ? 0 : 1;
        const newInvId = newId('inv');

        // 如果好友正好已经在公海等伴（target_mode IS NULL），当场原子互锁秒配！
        const targetWaitingPublic = db.get<OutingRow>(
          `SELECT * FROM outings WHERE owner_uid = ? AND status = 'waiting' AND mode = 'pair' AND target_mode IS NULL LIMIT 1`,
          targetUser.uid,
        );
        if (targetWaitingPublic) {
          db.run(
            `INSERT INTO outings (outing_id, pet_id, owner_uid, mode, lang, tip_text, secret_id, food_spent, started_at,
              target_pet_id, target_mode, target_outing_id, target_deadline_at, pool_entered_at, fallback_to_public, invite_id,
              rule_version, origin_channel)
             VALUES (?, ?, ?, 'pair', ?, ?, ?, ?, ?, ?, 'invite_paired', ?, NULL, NULL, ?, ?, ?, 'friend_invite')`,
            outingId, pet.pet_id, user.uid, lang, body.tip || null, body.secret_id ?? null, cost, now,
            targetPet.pet_id, targetWaitingPublic.outing_id, fallback, newInvId, ruleVersion,
          );
          // 保留 pool_entered_at：好友中途召回时，对方能回到公海接着等
          db.run(
            `UPDATE outings SET target_pet_id = ?, target_mode = 'invite_paired', target_outing_id = ?,
             target_deadline_at = NULL, invite_id = ? WHERE outing_id = ?`,
            pet.pet_id, outingId, newInvId, targetWaitingPublic.outing_id,
          );
          db.run(
            `INSERT INTO outing_invites (invite_id, from_uid, to_uid, from_pet_id, to_pet_id, from_outing_id, to_outing_id,
              note, fallback_to_public, status, expires_at, created_at, resolved_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'accepted', ?, ?, ?)`,
            newInvId, user.uid, targetUser.uid, pet.pet_id, targetPet.pet_id, outingId, targetWaitingPublic.outing_id,
            note, fallback, now + config.friendWaitSec * 1000, now, now,
          );
          markPaired(targetWaitingPublic.outing_id);
          packAndSend();
          engine.notify(targetUser.uid, 'invite_accepted', {
            invite_id: newInvId, by_uid: user.uid, by_nickname: user.nickname, by_pet_name: pet.name,
          }, now);
          inviteIdCreated = newInvId;
          pairedImmediately = true;
          return;
        }

        // 否则进入等友保护窗口（invite_wait），通知好友应约
        const expiresAt = now + config.friendWaitSec * 1000;
        db.run(
          `INSERT INTO outings (outing_id, pet_id, owner_uid, mode, lang, tip_text, secret_id, food_spent, started_at,
            target_pet_id, target_mode, target_outing_id, target_deadline_at, pool_entered_at, fallback_to_public, invite_id,
            rule_version, origin_channel)
           VALUES (?, ?, ?, 'pair', ?, ?, ?, ?, ?, ?, 'invite_wait', NULL, ?, NULL, ?, ?, ?, 'friend_invite')`,
          outingId, pet.pet_id, user.uid, lang, body.tip || null, body.secret_id ?? null, cost, now,
          targetPet.pet_id, expiresAt, fallback, newInvId, ruleVersion,
        );
        db.run(
          `INSERT INTO outing_invites (invite_id, from_uid, to_uid, from_pet_id, to_pet_id, from_outing_id,
            note, fallback_to_public, status, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
          newInvId, user.uid, targetUser.uid, pet.pet_id, targetPet.pet_id, outingId,
          note, fallback, expiresAt, now,
        );
        packAndSend();
        engine.notify(targetUser.uid, 'outing_invite', {
          invite_id: newInvId, from_uid: user.uid, from_nickname: user.nickname,
          from_pet_name: pet.name, note, expires_at: expiresAt,
        }, now);
        inviteIdCreated = newInvId;
        shouldWake = false;
        return;
      }

      // ─── 分支 C：普通公海随缘结伴 / 兼容旧客户端主动独行 ───
      spendGrains(db, user.uid, OUTING_COST_GRAINS[body.mode], 'outing', outingId, now, lang);
      if (body.mode === 'solo') {
        db.run(
          `INSERT INTO outings (outing_id, pet_id, owner_uid, mode, lang, tip_text, secret_id, food_spent, started_at,
            pool_entered_at, rule_version, origin_channel, solo_invite_eligible, solo_invite_rolled, first_pool_entered_at)
           VALUES (?, ?, ?, 'solo', ?, ?, ?, ?, ?, ?, 1, 'legacy_solo', 0, 0, NULL)`,
          outingId, pet.pet_id, user.uid, lang, body.tip || null, body.secret_id ?? null, OUTING_COST_GRAINS.solo, now, now,
        );
      } else {
        const { eligible, rolled, prevOwnKind } = engine.rollSoloInvite(pet.pet_id);
        db.run(
          `INSERT INTO outings (outing_id, pet_id, owner_uid, mode, lang, tip_text, secret_id, food_spent, started_at,
            pool_entered_at, rule_version, origin_channel, solo_invite_eligible, solo_invite_rolled, prev_own_kind, first_pool_entered_at)
           VALUES (?, ?, ?, 'pair', ?, ?, ?, ?, ?, ?, ?, 'random', ?, ?, ?, ?)`,
          outingId, pet.pet_id, user.uid, lang, body.tip || null, body.secret_id ?? null, OUTING_COST_GRAINS.pair, now, now,
          ruleVersion, eligible, rolled, prevOwnKind, now,
        );
      }
      packAndSend();
    });
    if (shouldWake) engine.notifyWork();
    return { outing_id: outingId, lang, invite_id: inviteIdCreated, paired_immediately: pairedImmediately };
  });

  app.post('/api/outings/recall', async (req) => {
    const user = requireUser(db, req);
    return engine.recall(user.uid, Date.now(), reqLang(req));
  });

  // ───── 奇遇 / 日记 ─────

  /** 严格校验某用户是否有权作为当事主人阅读指定前情场次。 */
  function canReadEncounterAsOwner(uid: string, encounterId: string): { encounter_id: string; title: string } | null {
    const enc = db.get<{
      encounter_id: string; status: string; result_json: string | null; outing_a_id: string; outing_b_id: string | null; owner_b_uid: string | null;
    }>(
      `SELECT encounter_id, status, result_json, outing_a_id, outing_b_id, owner_b_uid FROM encounters WHERE encounter_id = ?`,
      encounterId,
    );
    if (!enc || enc.status !== 'done' || !enc.result_json) return null;
    const ownOuting = db.get(
      `SELECT 1 FROM outings WHERE encounter_id = ? AND owner_uid = ? AND status = 'returned'`,
      encounterId, uid,
    );
    const guestOwned = !ownOuting && enc.owner_b_uid === uid && !enc.outing_b_id
      && Boolean(db.get(`SELECT 1 FROM outings WHERE outing_id = ? AND status = 'returned'`, enc.outing_a_id));
    if (!ownOuting && !guestOwned) return null;
    try {
      const parsed = JSON.parse(enc.result_json) as { title?: string };
      return { encounter_id: enc.encounter_id, title: parsed.title ?? '' };
    } catch {
      return null;
    }
  }

  app.get('/api/encounters', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    engine.completeReturns(Date.now(), user.uid);
    const mine = db.all<{
      encounter_id: string; result_json: string; finished_at: number; side: string;
      rating_a: string | null; rating_b: string | null; outing_relation: OutingRelation;
      solo_reason: SoloReason | null; sequel_of_encounter_id: string | null; story_seed_id: string | null;
    }>(
      `SELECT encounter_id, result_json, finished_at, side, rating_a, rating_b, outing_relation, solo_reason, sequel_of_encounter_id, story_seed_id FROM (
         SELECT e.encounter_id, e.result_json, e.finished_at, o.side, e.rating_a, e.rating_b, e.outing_relation,
                e.solo_reason, e.sequel_of_encounter_id, e.story_seed_id
         FROM outings o
         JOIN encounters e ON e.encounter_id = o.encounter_id
         WHERE o.owner_uid = ? AND o.status = 'returned' AND e.status = 'done'
         UNION ALL
         SELECT e.encounter_id, e.result_json, e.finished_at, 'pet_b' AS side, e.rating_a, e.rating_b, e.outing_relation,
                e.solo_reason, e.sequel_of_encounter_id, e.story_seed_id
         FROM encounters e
         JOIN outings oa ON oa.outing_id = e.outing_a_id
         WHERE e.owner_b_uid = ? AND e.outing_b_id IS NULL AND e.status = 'done' AND oa.status = 'returned'
       ) ORDER BY finished_at DESC LIMIT 50`,
      user.uid, user.uid,
    );
    const previews = db.all<{
      encounter_id: string; result_json: string; finished_at: number; outing_relation: OutingRelation;
      solo_reason: SoloReason | null; story_seed_id: string | null;
    }>(
      `SELECT DISTINCT e.encounter_id, e.result_json, e.finished_at, e.outing_relation, e.solo_reason, e.story_seed_id FROM jobs j
       JOIN workers w ON w.worker_id = j.done_by_worker JOIN encounters e ON e.encounter_id = j.encounter_id
       WHERE w.owner_uid = ? AND e.status = 'done' ORDER BY e.finished_at DESC LIMIT 50`,
      user.uid,
    );
    const brief = (
      r: {
        encounter_id: string; result_json: string; finished_at: number; outing_relation?: OutingRelation;
        solo_reason?: SoloReason | null; sequel_of_encounter_id?: string | null; story_seed_id?: string | null;
      },
      side?: string,
    ) => {
      const res = JSON.parse(r.result_json);
      const partnerName = res.kind === 'pair'
        ? (side === 'pet_b' ? res.pets?.pet_a?.name : res.pets?.pet_b?.name) ?? null
        : null;
      const npcName = res.npc?.npc_id
        ? localizedNpc(res.npc.npc_id, lang, { name: res.npc.name ?? '', persona: '' }).name
        : (res.npc?.name ?? null);
      const seedDef = storySeedById(res.story_seed?.seed_id ?? r.story_seed_id);
      const prevAuthorized = side && r.sequel_of_encounter_id
        ? Boolean(canReadEncounterAsOwner(user.uid, r.sequel_of_encounter_id))
        : false;
      return {
        encounter_id: r.encounter_id,
        title: res.title,
        kind: res.kind,
        lang: res.lang ?? 'zh',
        bilingual_mode: Boolean(res.bilingual_mode),
        outing_relation: res.outing_relation ?? r.outing_relation ?? 'random',
        solo_reason: res.solo_reason ?? r.solo_reason ?? null,
        guest_mode: Boolean(res.guest_mode ?? (r.outing_relation === 'friend_guest')),
        is_reunion: Boolean(res.reunion),
        partner_name: partnerName,
        npc_name: npcName,
        story_seed_title: seedDef ? seedDef.title[lang] : (res.story_seed?.title ?? null),
        has_previous_episode: prevAuthorized,
        location: res.location?.location_id
          ? localizedLocation(res.location.location_id, lang, { name: res.location.name ?? '', description: '' }).name
          : res.location.name,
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
    const now = Date.now();
    engine.completeReturns(now, user.uid);
    const enc = db.get<{
      encounter_id: string; kind: 'pair' | 'solo'; outing_relation: OutingRelation; solo_reason: SoloReason | null;
      story_seed_id: string | null; sequel_of_encounter_id: string | null; status: string;
      result_json: string | null; outing_a_id: string; outing_b_id: string | null;
      pet_a_id: string; pet_b_id: string | null; owner_a_uid: string; owner_b_uid: string | null;
      rating_a: string | null; rating_b: string | null; read_a_at: number | null; read_b_at: number | null; context_json: string;
    }>(
      `SELECT * FROM encounters WHERE encounter_id = ?`, req.params.id,
    );
    if (!enc || enc.status !== 'done' || !enc.result_json) {
      throw new HttpError(404, pickText(lang, '这篇奇遇还在路上呢', 'This adventure is still being written'));
    }
    const outing = db.get<{ side: string; status: string }>(
      `SELECT side, status FROM outings WHERE encounter_id = ? AND owner_uid = ?`, enc.encounter_id, user.uid,
    );
    const isGuestB = !outing && enc.owner_b_uid === user.uid && !enc.outing_b_id;
    const guestReady = isGuestB
      && Boolean(db.get(`SELECT 1 FROM outings WHERE outing_id = ? AND status = 'returned'`, enc.outing_a_id));
    const worked = db.get(
      `SELECT 1 FROM jobs j JOIN workers w ON w.worker_id = j.done_by_worker WHERE j.encounter_id = ? AND w.owner_uid = ?`,
      enc.encounter_id, user.uid,
    );
    let role: 'owner' | 'preview';
    let ownerSide: 'pet_a' | 'pet_b' | null = null;
    if (outing && outing.status === 'returned') {
      role = 'owner';
      ownerSide = outing.side as 'pet_a' | 'pet_b';
    } else if (guestReady) {
      role = 'owner';
      ownerSide = 'pet_b';
    } else if (worked) {
      role = 'preview';
    } else if (outing || isGuestB) {
      throw new HttpError(403, pickText(lang, '小家伙正往回赶，再等等就能拆信啦', 'Your pet is on the way home—check back soon!'));
    } else {
      throw new HttpError(403, pickText(lang, '这不是你家的奇遇手账哦', 'This adventure belongs to another cottage'));
    }

    // 记录当事主人首次阅读时间（用于续篇读完次日再出门指标）
    if (role === 'owner' && ownerSide === 'pet_a' && !enc.read_a_at) {
      db.run(`UPDATE encounters SET read_a_at = ? WHERE encounter_id = ? AND read_a_at IS NULL`, now, enc.encounter_id);
    } else if (role === 'owner' && ownerSide === 'pet_b' && !enc.read_b_at) {
      db.run(`UPDATE encounters SET read_b_at = ? WHERE encounter_id = ? AND read_b_at IS NULL`, now, enc.encounter_id);
    }

    const result = JSON.parse(enc.result_json);
    const sequelFrom = result.sequel_from as {
      encounter_id?: string; seed_id?: string; key_detail?: string;
    } | null | undefined;
    delete result.sequel_created;
    delete result.sequel_from;
    for (const side of ['pet_a', 'pet_b']) {
      if (result.diaries[side] && !(role === 'owner' && ownerSide === side)) delete result.diaries[side].owner_only_os;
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

    // 仅给当事主人返回同行伙伴信息（支持奇遇页一键结缘 & 串门），写手围观视角不暴露
    let companion = null;
    if (role === 'owner' && enc.kind === 'pair' && enc.owner_b_uid && enc.pet_b_id) {
      const otherUid = ownerSide === 'pet_a' ? enc.owner_b_uid : enc.owner_a_uid;
      const otherPetId = ownerSide === 'pet_a' ? enc.pet_b_id : enc.pet_a_id;
      const otherUser = db.get<{ nickname: string; is_system: number }>(`SELECT nickname, is_system FROM users WHERE uid = ?`, otherUid);
      const otherPet = db.get<{ name: string; pixel_icon_url: string | null }>(`SELECT name, pixel_icon_url FROM pets WHERE pet_id = ?`, otherPetId);
      if (otherUser && !otherUser.is_system && otherPet) {
        const [low, high] = relationshipKey(enc.pet_a_id, enc.pet_b_id);
        const rel = db.get<{ type: string; encounter_count: number }>(
          `SELECT type, encounter_count FROM relationships WHERE pet_low = ? AND pet_high = ?`, low, high,
        ) ?? null;
        companion = {
          uid: otherUid,
          nickname: otherUser.nickname,
          pet_id: otherPetId,
          pet_name: otherPet.name,
          pixel_icon_url: otherPet.pixel_icon_url,
          friendship: friendshipStatus(db, user.uid, otherUid),
          can_visit_room: canVisitRoom(db, user.uid, otherUid).ok,
          relationship: rel,
        };
      }
    }

    // 页脚「上回那件事」：只链接当事主人有权阅读的真实前情，绝不向无关方或围观写手暴露
    let previousEpisode = null;
    const prevId = enc.sequel_of_encounter_id ?? sequelFrom?.encounter_id ?? null;
    if (role === 'owner' && prevId) {
      const prev = canReadEncounterAsOwner(user.uid, prevId);
      if (prev) {
        const prevSeed = storySeedById(sequelFrom?.seed_id ?? enc.story_seed_id);
        previousEpisode = {
          encounter_id: prev.encounter_id,
          title: prev.title,
          seed_id: prevSeed?.seed_id ?? sequelFrom?.seed_id ?? null,
          seed_title: prevSeed ? prevSeed.title[lang] : null,
          key_detail: sequelFrom?.key_detail ?? null,
        };
      }
    }

    // 本场留下的续篇线索与「约它续上」建议（仅返回给该宠物当事主人）
    let sequelOffer = null;
    if (role === 'owner' && ownerSide) {
      const myPetId = ownerSide === 'pet_a' ? enc.pet_a_id : enc.pet_b_id;
      if (myPetId) {
        const hook = db.get<SequelHookRow>(
          `SELECT * FROM pet_sequel_hooks WHERE source_encounter_id = ? AND pet_id = ? ORDER BY created_at DESC LIMIT 1`,
          enc.encounter_id, myPetId,
        );
        if (hook) {
          const seedDef = storySeedById(hook.seed_id);
          sequelOffer = {
            hook_id: hook.hook_id,
            seed_id: hook.seed_id,
            seed_title: seedDef ? seedDef.title[lang] : hook.seed_id,
            key_detail: hook.key_detail,
            next_hint: hook.next_hint,
            friend_cue: hook.friend_cue,
            active: hook.status === 'active' && hook.remaining_trips > 0,
            remaining_trips: hook.remaining_trips,
          };
        }
      }
    }

    const npcDisplay = result.npc?.npc_id
      ? {
          ...result.npc,
          name: localizedNpc(result.npc.npc_id, lang, { name: result.npc.name ?? '', persona: '' }).name,
        }
      : result.npc;
    const isReunion = Boolean(result.reunion ?? (ctx.relationship && ctx.relationship.encounter_count >= 1));
    const partnerName = enc.kind === 'pair'
      ? (ownerSide === 'pet_b' ? result.pets?.pet_a?.name : result.pets?.pet_b?.name) ?? null
      : null;

    const rating = ownerSide === 'pet_a' ? enc.rating_a : ownerSide === 'pet_b' ? enc.rating_b : null;
    return {
      ...result,
      npc: npcDisplay,
      outing_relation: result.outing_relation ?? enc.outing_relation ?? 'random',
      solo_reason: result.solo_reason ?? enc.solo_reason ?? null,
      guest_mode: Boolean(result.guest_mode ?? (enc.outing_relation === 'friend_guest')),
      is_reunion: isReunion,
      partner_name: partnerName,
      encounter_id: enc.encounter_id,
      viewer: { role, side: ownerSide, rating },
      companion,
      previous_episode: previousEpisode,
      sequel_offer: sequelOffer,
      icons,
      item_names: names,
    };
  });

  app.post<{ Params: { id: string } }>('/api/encounters/:id/rate', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const { value } = z.object({ value: z.enum(['great', 'meh']) }).parse(req.body);
    const outing = db.get<{ side: string }>(
      `SELECT side FROM outings WHERE encounter_id = ? AND owner_uid = ? AND status = 'returned'`, req.params.id, user.uid,
    );
    let side = outing?.side ?? null;
    if (!side) {
      const guestEnc = db.get<{ encounter_id: string }>(
        `SELECT e.encounter_id FROM encounters e JOIN outings oa ON oa.outing_id = e.outing_a_id
         WHERE e.encounter_id = ? AND e.owner_b_uid = ? AND e.outing_b_id IS NULL AND e.status = 'done' AND oa.status = 'returned'`,
        req.params.id, user.uid,
      );
      if (guestEnc) side = 'pet_b';
    }
    if (!side) throw new HttpError(403, pickText(lang, '只有宠物主人才能评价这篇日记', 'Only the pet\'s human can rate this story'));
    const col = side === 'pet_a' ? 'rating_a' : 'rating_b';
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

  app.get('/api/studio', async req => studioState(db, requireUser(db, req).uid, Date.now()));
  app.post('/api/studio', async req => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    const body = z.strictObject({ kind: z.enum(['pet', 'item']), prompt: str(200), cost: z.int() }).parse(req.body);
    checkText(lang, { description: body.prompt });
    const result = orderArt(db, user.uid, body.kind, body.prompt, body.cost, Date.now(), lang);
    engine.notifyWork();
    return result;
  });
  app.delete<{ Params: { id: string } }>('/api/studio/:id', async req => {
    cancelArt(db, requireUser(db, req).uid, req.params.id, Date.now(), reqLang(req));
    return { ok: true };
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
    const rules = mcpRules(db, engine.config);
    const now = Date.now();
    const dayStart = Date.parse(`${utcDay(now)}T00:00:00Z`);
    const workers = db.all<{
      worker_id: string; name: string; kind: string; key_version: string; model_name: string | null;
      jobs_done: number; jobs_rejected: number; abandons: number; last_seen_at: number | null; created_at: number;
      active_stage: string | null; active_part: string | null;
    }>(
      `SELECT w.worker_id, w.name, w.kind, substr(w.token_hash, 1, 16) AS key_version, w.model_name, w.jobs_done, w.jobs_rejected, w.abandons, w.last_seen_at, w.created_at,
              CASE WHEN a.id IS NOT NULL THEN 'art' ELSE j.stage END AS active_stage,
              CASE WHEN a.id IS NOT NULL THEN '' ELSE j.part END AS active_part
       FROM workers w
       LEFT JOIN art_jobs a ON a.worker=w.worker_id AND a.status='locked' AND a.locked_until>=?
       LEFT JOIN jobs j ON j.locked_by_worker = w.worker_id AND j.status = 'locked'
       WHERE w.owner_uid = ? AND w.kind = 'mcp'
       ORDER BY w.created_at`,
      now,
      user.uid,
    );
    const earned = db.get<{ s: number | null }>(
      `SELECT SUM(delta) AS s FROM food_ledger WHERE uid = ? AND reason = 'job_reward'`, user.uid,
    )?.s ?? 0;
    const shared = db.get<{ s: number }>(`SELECT COALESCE(SUM(amount), 0) AS s FROM pantry WHERE donor_uid = ?`, user.uid)!.s;
    const totalDone = db.get<{ s: number | null }>(
      `SELECT SUM(jobs_done) AS s FROM workers WHERE owner_uid = ?`, user.uid,
    )?.s ?? 0;
    const artDone = db.get<{n:number}>(`SELECT count(*) n FROM art_jobs a JOIN workers w ON a.worker=w.worker_id
      WHERE a.status='done' AND w.owner_uid=? AND a.finished>=?`,user.uid,dayStart)!.n;
    const todayDone = artDone + db.get<{ n: number }>(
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
       UNION ALL SELECT a.id, 'art', '', (SELECT MAX(claimed) FROM art_claims WHERE job_id=a.id), w.worker_id,w.name
       FROM art_jobs a JOIN workers w ON w.worker_id=a.worker WHERE w.owner_uid=? AND a.status='locked' AND a.locked_until>=?
       ORDER BY lock_started_at DESC LIMIT 1`,
      user.uid,
      user.uid,
      now,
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
       UNION ALL SELECT a.id,'art','',?,a.finished,'done'
       FROM art_jobs a JOIN workers w ON w.worker_id=a.worker WHERE w.owner_uid=? AND a.status='done'
       ORDER BY done_at DESC LIMIT 8`,
      user.uid, ART_COST,
      user.uid,
    );
    const queue = db.get<{ waiting: number; pending: number }>(
      `SELECT (SELECT COUNT(*) FROM outings WHERE status = 'waiting' AND (target_mode IS NULL OR target_mode != 'invite_wait')) AS waiting,
              (SELECT COUNT(*) FROM jobs WHERE status = 'pending') + (SELECT COUNT(*) FROM art_jobs WHERE status='pending') AS pending`,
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
      mcp_jobs_per_hour: rules.hourly_limit,
      mcp_rules: {
        version: rules.version,
        maintenance: rules.maintenance,
        report_every: rules.report_every,
        prefer_isolated_agent: rules.prefer_isolated_agent,
      },
    };
  });

  app.delete<{ Params: { id: string } }>('/api/workers/:id', async (req) => {
    const lang = reqLang(req);
    const user = requireUser(db, req);
    if (db.get(`SELECT 1 FROM jobs WHERE locked_by_worker = ? AND status = 'locked'`, req.params.id)
      || db.get("SELECT 1 FROM art_jobs WHERE worker=? AND status='locked' AND locked_until>=?", req.params.id, Date.now())) {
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
