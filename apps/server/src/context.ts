// 奇遇创建时给双方拍快照：宠物设定、语感演化笔记、随身物品、记忆、关系、共同回忆、本地化世界骨架和导演风格卡。
// 之后所有工序都基于同一份快照，宠物主人中途改设定也不会让故事前后矛盾。

import type {
  EncounterContext, ItemBrief, Lang, LocationBrief, NpcBrief, OutingRelation, PetBrief,
} from '@pets/shared';
import type { Db } from './db.ts';
import { pickDirectorCards } from './prompts/directorCards.ts';
import { localizedLocation, localizedNpc, SCENE_CARDS_BY_LANG } from './worldData.ts';

export type TargetMode = 'invite_wait' | 'invite_paired' | 'guest';

export interface OutingRow {
  outing_id: string;
  pet_id: string;
  owner_uid: string;
  mode: 'pair' | 'solo';
  lang: Lang;
  tip_text: string | null;
  secret_id: string | null;
  food_spent: number;
  encounter_id: string | null;
  side: string | null;
  status: string;
  started_at: number;
  return_at: number | null;
  target_pet_id: string | null;
  target_mode: TargetMode | null;
  target_outing_id: string | null;
  target_deadline_at: number | null;
  pool_entered_at: number | null;
  /** 与好友互锁的时间，互锁期间的超时从这里起算。 */
  paired_at: number | null;
  fallback_to_public: number;
  free_recall: number;
  invite_id: string | null;
}

interface ItemRow {
  item_id: string;
  name: string;
  description: string;
  wish_text: string | null;
}

function pick<T>(arr: readonly T[], n: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, n);
}

function safeJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function itemBrief(db: Db, item: ItemRow): ItemBrief {
  const lore = db.all<{ new_lore: string }>(
    `SELECT new_lore FROM item_transfers WHERE item_id = ? AND new_lore IS NOT NULL ORDER BY created_at DESC LIMIT 3`,
    item.item_id,
  ).map((r) => r.new_lore).reverse();
  return {
    item_id: item.item_id,
    name: item.name,
    description: item.description,
    wish: item.wish_text,
    recent_lore: lore,
  };
}

export function petBrief(db: Db, ref: 'pet_a' | 'pet_b', outing: OutingRow): PetBrief {
  const pet = db.get<{
    name: string; personality: string; catchphrase: string; hidden_obsession: string; voice_notes_json: string;
  }>(
    `SELECT name, personality, catchphrase, hidden_obsession, voice_notes_json FROM pets WHERE pet_id = ?`, outing.pet_id,
  );
  if (!pet) throw new Error(`宠物不存在: ${outing.pet_id}`);
  const items = db.all<ItemRow>(
    `SELECT i.item_id, i.name, i.description, i.wish_text FROM outing_items oi
     JOIN items i ON i.item_id = oi.item_id WHERE oi.outing_id = ? ORDER BY i.item_id`,
    outing.outing_id,
  ).map((i) => itemBrief(db, i));
  const memories = db.all<{ text: string }>(
    `SELECT text FROM pet_memories WHERE pet_id = ? ORDER BY created_at DESC LIMIT 8`, outing.pet_id,
  ).map((m) => m.text).reverse();
  const voiceNotes = safeJsonArray(pet.voice_notes_json).slice(-6);
  const secret = outing.secret_id
    ? db.get<{ secret_id: string; current_text: string }>(
      `SELECT secret_id, current_text FROM secrets WHERE secret_id = ?`, outing.secret_id,
    )
    : undefined;
  return {
    ref,
    pet_id: outing.pet_id,
    lang: outing.lang === 'en' ? 'en' : 'zh',
    name: pet.name,
    personality: pet.personality,
    catchphrase: pet.catchphrase,
    hidden_obsession: pet.hidden_obsession,
    tip: outing.tip_text,
    memories,
    voice_notes: voiceNotes,
    items,
    secret: secret ? { secret_id: secret.secret_id, text: secret.current_text } : null,
  };
}

/** 离线客串方宠物快照：只读拍快照，不携带物品、不带八卦、无临行叮嘱。 */
export function guestPetBrief(db: Db, petId: string, fallbackLang: Lang): PetBrief {
  const pet = db.get<{
    owner_uid: string; name: string; personality: string; catchphrase: string; hidden_obsession: string; voice_notes_json: string;
  }>(
    `SELECT owner_uid, name, personality, catchphrase, hidden_obsession, voice_notes_json FROM pets WHERE pet_id = ?`, petId,
  );
  if (!pet) throw new Error(`宠物不存在: ${petId}`);
  const owner = db.get<{ last_lang: string | null }>(`SELECT last_lang FROM users WHERE uid = ?`, pet.owner_uid);
  const lang: Lang = owner?.last_lang === 'en' ? 'en' : owner?.last_lang === 'zh' ? 'zh' : fallbackLang;
  const memories = db.all<{ text: string }>(
    `SELECT text FROM pet_memories WHERE pet_id = ? ORDER BY created_at DESC LIMIT 8`, petId,
  ).map((m) => m.text).reverse();
  const voiceNotes = safeJsonArray(pet.voice_notes_json).slice(-6);
  return {
    ref: 'pet_b',
    pet_id: petId,
    lang,
    name: pet.name,
    personality: pet.personality,
    catchphrase: pet.catchphrase,
    hidden_obsession: pet.hidden_obsession,
    tip: null,
    memories,
    voice_notes: voiceNotes,
    items: [],
    secret: null,
  };
}

function locationOptions(db: Db, n: number, lang: Lang, excludeIds: string[] = []): LocationBrief[] {
  const rows = db.all<{ location_id: string; name: string; description: string; lore_json: string }>(
    `SELECT location_id, name, description, lore_json FROM locations`,
  );
  const excluded = new Set(excludeIds);
  const fresh = rows.filter((r) => !excluded.has(r.location_id));
  const pool = fresh.length >= n ? fresh : rows;
  return pick(pool, n).map((r) => {
    const loc = localizedLocation(r.location_id, lang, { name: r.name, description: r.description });
    return {
      location_id: r.location_id,
      name: loc.name,
      description: loc.description,
      recent_lore: safeJsonArray(r.lore_json).slice(-3),
    };
  });
}

function recentPairHistory(db: Db, petAId: string, petBId: string): { locations: string[]; shared: string[] } {
  const rows = db.all<{ location_id: string | null; result_json: string | null }>(
    `SELECT location_id, result_json FROM encounters
     WHERE kind = 'pair' AND status = 'done'
       AND ((pet_a_id = ? AND pet_b_id = ?) OR (pet_a_id = ? AND pet_b_id = ?))
     ORDER BY finished_at DESC LIMIT 3`,
    petAId, petBId, petBId, petAId,
  );
  const locations = rows.map((r) => r.location_id).filter((id): id is string => Boolean(id));
  const shared: string[] = [];
  for (const r of rows.slice(0, 2)) {
    if (!r.result_json) continue;
    try {
      const parsed = JSON.parse(r.result_json) as { title?: string; conflict?: string };
      if (parsed.title) {
        shared.push(parsed.conflict ? `《${parsed.title}》：${parsed.conflict.slice(0, 90)}` : `《${parsed.title}》`);
      }
    } catch { /* ignore */ }
  }
  return { locations, shared };
}

export function relationshipKey(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export function buildPairContext(
  db: Db,
  outA: OutingRow,
  outB: OutingRow,
  outlineCandidates = 2,
  opts: { relation?: OutingRelation; inviteNote?: string | null } = {},
): EncounterContext {
  const langA: Lang = outA.lang === 'en' ? 'en' : 'zh';
  const langB: Lang = outB.lang === 'en' ? 'en' : 'zh';
  const lang: Lang = langA;
  const bilingualMode = langA !== langB;
  const petA = petBrief(db, 'pet_a', outA);
  const petB = petBrief(db, 'pet_b', outB);
  const canTrade = petA.items.length > 0 && petB.items.length > 0;

  const [low, high] = relationshipKey(outA.pet_id, outB.pet_id);
  const rel = db.get<{ type: string; encounter_count: number; intimacy: number; tension: number }>(
    `SELECT type, encounter_count, intimacy, tension FROM relationships WHERE pet_low = ? AND pet_high = ?`, low, high,
  );
  const history = recentPairHistory(db, outA.pet_id, outB.pet_id);
  const reunion = Boolean(rel && rel.encounter_count >= 1);

  return {
    kind: 'pair',
    lang,
    bilingual_mode: bilingualMode,
    outing_relation: opts.relation ?? 'random',
    guest_mode: false,
    invite_note: opts.inviteNote ?? null,
    shared_history: history.shared,
    pet_a: petA,
    pet_b: petB,
    npc: null,
    location_options: locationOptions(db, 3, lang, history.locations),
    scene_card_suggestions: pick(SCENE_CARDS_BY_LANG[lang], 4),
    director_cards: pickDirectorCards(lang, langA, langB, outlineCandidates, { canTrade, reunion }),
    relationship: rel ? { ...rel } : null,
    finds: [],
    wild_item_allowed: false,
    pool_secret: null,
  };
}

/** 敲门请客兜风（离线客串）上下文：A 请客拉好友 B 的宠物逛街，不换真实物品。 */
export function buildGuestPairContext(
  db: Db,
  outA: OutingRow,
  targetPetId: string,
  outlineCandidates = 2,
): EncounterContext {
  const langA: Lang = outA.lang === 'en' ? 'en' : 'zh';
  const petA = petBrief(db, 'pet_a', outA);
  const petB = guestPetBrief(db, targetPetId, langA);
  const lang: Lang = langA;
  const bilingualMode = langA !== petB.lang;

  const [low, high] = relationshipKey(outA.pet_id, targetPetId);
  const rel = db.get<{ type: string; encounter_count: number; intimacy: number; tension: number }>(
    `SELECT type, encounter_count, intimacy, tension FROM relationships WHERE pet_low = ? AND pet_high = ?`, low, high,
  );
  const history = recentPairHistory(db, outA.pet_id, targetPetId);
  const reunion = Boolean(rel && rel.encounter_count >= 1);

  return {
    kind: 'pair',
    lang,
    bilingual_mode: bilingualMode,
    outing_relation: 'friend_guest',
    guest_mode: true,
    invite_note: null,
    shared_history: history.shared,
    pet_a: petA,
    pet_b: petB,
    npc: null,
    location_options: locationOptions(db, 3, lang, history.locations),
    scene_card_suggestions: pick(SCENE_CARDS_BY_LANG[lang], 4),
    director_cards: pickDirectorCards(lang, langA, petB.lang, outlineCandidates, { canTrade: false, reunion }),
    relationship: rel ? { ...rel } : null,
    finds: [],
    wild_item_allowed: false,
    pool_secret: null,
  };
}

export function buildSoloContext(
  db: Db,
  outA: OutingRow,
  wildItemAllowed: boolean,
  outlineCandidates = 2,
): EncounterContext {
  const lang: Lang = outA.lang === 'en' ? 'en' : 'zh';
  const rawNpc = db.get<NpcBrief>(`SELECT npc_id, name, persona FROM npcs ORDER BY RANDOM() LIMIT 1`) ?? null;
  const npc = rawNpc ? localizedNpc(rawNpc.npc_id, lang, rawNpc) : null;
  const finds = db.all<ItemRow>(
    `SELECT item_id, name, description, wish_text FROM items WHERE status = 'drift_pool' ORDER BY RANDOM() LIMIT 3`,
  ).map((i) => itemBrief(db, i));
  const poolSecret = db.get<{ secret_id: string; current_text: string }>(
    `SELECT secret_id, current_text FROM secrets WHERE owner_uid != ? AND origin_uid != ? ORDER BY RANDOM() LIMIT 1`,
    outA.owner_uid, outA.owner_uid,
  );
  return {
    kind: 'solo',
    lang,
    bilingual_mode: false,
    outing_relation: 'random',
    guest_mode: false,
    invite_note: null,
    shared_history: [],
    pet_a: petBrief(db, 'pet_a', outA),
    pet_b: null,
    npc,
    location_options: locationOptions(db, 3, lang),
    scene_card_suggestions: pick(SCENE_CARDS_BY_LANG[lang], 4),
    director_cards: pickDirectorCards(lang, lang, null, outlineCandidates, { canTrade: false, reunion: false }),
    relationship: null,
    finds,
    wild_item_allowed: wildItemAllowed,
    pool_secret: poolSecret ? { secret_id: poolSecret.secret_id, text: poolSecret.current_text } : null,
  };
}

/** 每个方向的八卦从哪来：pet_a 听到的是 pet_b 带的（独行时是 NPC 转述的池中八卦），反之亦然。 */
export function secretSources(ctx: EncounterContext): {
  for_pet_a: { secret_id: string; text: string } | null;
  for_pet_b: { secret_id: string; text: string } | null;
} {
  if (ctx.kind === 'solo') return { for_pet_a: ctx.pool_secret, for_pet_b: null };
  return { for_pet_a: ctx.pet_b?.secret ?? null, for_pet_b: ctx.pet_a.secret };
}
