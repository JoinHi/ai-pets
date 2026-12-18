// 奇遇创建时给双方拍快照：宠物设定、语感演化笔记、随身物品、记忆、关系、共同回忆、
// 跨场小故事开头/续篇线索、本地化世界骨架和导演风格卡。
// 之后所有工序都基于同一份快照，宠物主人中途改设定也不会让故事前后矛盾。

import type {
  EncounterContext, ItemBrief, Lang, LocationBrief, NpcBrief, OutingOriginChannel, OutingRelation, PetBrief,
  SequelHookBrief, SoloReason, StorySeedBrief,
} from '@pets/shared';
import type { Db } from './db.ts';
import { pickDirectorCards } from './prompts/directorCards.ts';
import {
  STORY_SEEDS, sequelDirectionFor, storySeedBrief, storySeedById, type StorySeedDef,
} from './storySeeds.ts';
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
  rule_version: number;
  origin_channel: OutingOriginChannel;
  solo_invite_eligible: number;
  solo_invite_rolled: number | null;
  /** 本趟入池前该宠物最近一次本人实际出门结算的类型：none / pair / solo（旧单可能为 null）。 */
  prev_own_kind: 'none' | 'pair' | 'solo' | null;
  first_pool_entered_at: number | null;
  claimed_at: number | null;
  shadow_early_solo_at: number | null;
}

export interface SequelHookRow {
  hook_id: string;
  pet_id: string;
  owner_uid: string;
  source_encounter_id: string;
  seed_id: string;
  arc_step: number;
  source_title: string;
  source_summary: string;
  key_detail: string;
  next_hint: string;
  preferred_npcs_json: string;
  partner_pet_id: string | null;
  partner_owner_uid: string | null;
  partner_pet_name: string | null;
  friend_cue: string | null;
  remaining_trips: number;
  status: string;
  consumed_encounter_id: string | null;
  created_at: number;
  updated_at: number;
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

export function activeSequelHook(db: Db, petId: string): SequelHookRow | undefined {
  return db.get<SequelHookRow>(
    `SELECT * FROM pet_sequel_hooks
     WHERE pet_id = ? AND status = 'active' AND remaining_trips > 0
     ORDER BY created_at DESC LIMIT 1`,
    petId,
  );
}

/** 按本人实际出门并成功结算的场次取最近 N 个不重复的故事开头（不含被请客客串、主动召回或写作失败）。 */
export function recentPetSeeds(db: Db, petId: string, limit = 3): string[] {
  return db.all<{ story_seed_id: string }>(
    `SELECT e.story_seed_id FROM outings o
     JOIN encounters e ON e.encounter_id = o.encounter_id
     WHERE o.pet_id = ? AND o.status = 'returned' AND e.status = 'done' AND e.story_seed_id IS NOT NULL
     GROUP BY e.story_seed_id
     ORDER BY MAX(COALESCE(e.finished_at, o.returned_at, o.started_at)) DESC LIMIT ?`,
    petId, limit,
  ).map((r) => r.story_seed_id);
}

/** 最近 N 次本人成功结算的独行街坊 ID（按最近出现去重），用于避免连撞同一位街坊。 */
export function recentPetSoloNpcs(db: Db, petId: string, limit = 2): string[] {
  return db.all<{ npc_id: string }>(
    `SELECT e.npc_id FROM outings o
     JOIN encounters e ON e.encounter_id = o.encounter_id
     WHERE o.pet_id = ? AND o.status = 'returned' AND e.kind = 'solo' AND e.status = 'done' AND e.npc_id IS NOT NULL
     GROUP BY e.npc_id
     ORDER BY MAX(COALESCE(e.finished_at, o.returned_at, o.started_at)) DESC LIMIT ?`,
    petId, limit,
  ).map((r) => r.npc_id);
}

function toSequelBrief(
  hook: SequelHookRow,
  seed: StorySeedDef,
  kind: 'pair' | 'solo',
  lang: Lang,
  carrierSide: 'pet_a' | 'pet_b',
  allowFriendCue: boolean,
): SequelHookBrief {
  const npcs = safeJsonArray(hook.preferred_npcs_json);
  return {
    hook_id: hook.hook_id,
    seed_id: hook.seed_id,
    seed_title: seed.title[lang],
    arc_step: hook.arc_step,
    source_encounter_id: hook.source_encounter_id,
    source_title: hook.source_title,
    source_summary: hook.source_summary,
    key_detail: hook.key_detail,
    next_hint: hook.next_hint,
    continuation_beat: sequelDirectionFor(seed, kind, lang),
    carrier_side: carrierSide,
    friend_cue: allowFriendCue ? hook.friend_cue : null,
    preferred_npcs: npcs.length ? npcs : [...seed.preferred_npcs],
  };
}

function pickFreshSeed(excludeA: string[], excludeB: string[] = []): StorySeedDef {
  const both = new Set([...excludeA, ...excludeB]);
  const poolBoth = STORY_SEEDS.filter((s) => !both.has(s.seed_id));
  if (poolBoth.length) return pick(poolBoth, 1)[0]!;
  const onlyA = new Set(excludeA);
  const poolA = STORY_SEEDS.filter((s) => !onlyA.has(s.seed_id));
  if (poolA.length) return pick(poolA, 1)[0]!;
  return pick(STORY_SEEDS, 1)[0]!;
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

function locationOptions(
  db: Db,
  n: number,
  lang: Lang,
  excludeIds: string[] = [],
  preferIds: readonly string[] = [],
): LocationBrief[] {
  const rows = db.all<{ location_id: string; name: string; description: string; lore_json: string }>(
    `SELECT location_id, name, description, lore_json FROM locations`,
  );
  const excluded = new Set(excludeIds);
  const fresh = rows.filter((r) => !excluded.has(r.location_id));
  const pool = fresh.length >= n ? fresh : rows;
  const preferSet = new Set(preferIds);
  const preferred = pick(pool.filter((r) => preferSet.has(r.location_id)), Math.min(2, n));
  const preferredIds = new Set(preferred.map((r) => r.location_id));
  const rest = pick(pool.filter((r) => !preferredIds.has(r.location_id)), Math.max(0, n - preferred.length));
  return [...preferred, ...rest].slice(0, n).map((r) => {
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

function shouldTriggerSequel(rate: number, guaranteed: boolean): boolean {
  if (rate <= 0) return false;
  if (guaranteed || rate >= 1) return true;
  return Math.random() < rate;
}

function selectPairStory(
  db: Db,
  petAId: string,
  petBId: string,
  lang: Lang,
  opts: { guestMode: boolean; relation: OutingRelation; sequelTriggerRate: number },
): { storySeed: StorySeedBrief; sequelHook: SequelHookBrief | null; preferLocations: readonly string[] } {
  const hookA = activeSequelHook(db, petAId);
  // 请客兜风绝不读写被请客方（pet_b）的私人短篇线索
  const hookB = opts.guestMode ? undefined : activeSequelHook(db, petBId);

  let chosen: { hook: SequelHookRow; side: 'pet_a' | 'pet_b'; samePartner: boolean } | null = null;
  if (hookA && hookB) {
    const aMatchesB = hookA.partner_pet_id === petBId;
    const bMatchesA = hookB.partner_pet_id === petAId;
    if (aMatchesB && !bMatchesA) {
      chosen = { hook: hookA, side: 'pet_a', samePartner: true };
    } else if (bMatchesA && !aMatchesB) {
      chosen = { hook: hookB, side: 'pet_b', samePartner: true };
    } else if (hookA.created_at <= hookB.created_at) {
      chosen = { hook: hookA, side: 'pet_a', samePartner: aMatchesB };
    } else {
      chosen = { hook: hookB, side: 'pet_b', samePartner: bMatchesA };
    }
  } else if (hookA) {
    chosen = { hook: hookA, side: 'pet_a', samePartner: hookA.partner_pet_id === petBId };
  } else if (hookB) {
    chosen = { hook: hookB, side: 'pet_b', samePartner: hookB.partner_pet_id === petAId };
  }

  // 好友明确再约原伙伴（如点击「约它续上」）必触发；其余按 sequelTriggerRate 在 3 趟窗口内自然撞见
  const guaranteed = Boolean(chosen && chosen.samePartner && opts.relation === 'friend_invite' && !opts.guestMode);
  if (chosen && shouldTriggerSequel(opts.sequelTriggerRate, guaranteed)) {
    const seed = storySeedById(chosen.hook.seed_id) ?? STORY_SEEDS[0]!;
    // 只有再次遇到原好友时才传入 friend_cue，绝不向第三只宠物泄密
    const allowFriendCue = chosen.samePartner && !opts.guestMode;
    return {
      storySeed: storySeedBrief(seed, 'pair', lang),
      sequelHook: toSequelBrief(chosen.hook, seed, 'pair', lang, chosen.side, allowFriendCue),
      preferLocations: seed.preferred_locations,
    };
  }

  const recentA = [...recentPetSeeds(db, petAId, 3), ...(hookA ? [hookA.seed_id] : [])];
  const recentB = opts.guestMode ? [] : [...recentPetSeeds(db, petBId, 3), ...(hookB ? [hookB.seed_id] : [])];
  const seed = pickFreshSeed(recentA, recentB);
  return {
    storySeed: storySeedBrief(seed, 'pair', lang),
    sequelHook: null,
    preferLocations: seed.preferred_locations,
  };
}

export function buildPairContext(
  db: Db,
  outA: OutingRow,
  outB: OutingRow,
  outlineCandidates = 2,
  opts: { relation?: OutingRelation; inviteNote?: string | null; sequelTriggerRate?: number } = {},
): EncounterContext {
  const langA: Lang = outA.lang === 'en' ? 'en' : 'zh';
  const langB: Lang = outB.lang === 'en' ? 'en' : 'zh';
  const lang: Lang = langA;
  const bilingualMode = langA !== langB;
  const relation = opts.relation ?? 'random';
  const petA = petBrief(db, 'pet_a', outA);
  const petB = petBrief(db, 'pet_b', outB);
  const canTrade = petA.items.length > 0 && petB.items.length > 0;

  const [low, high] = relationshipKey(outA.pet_id, outB.pet_id);
  const rel = db.get<{ type: string; encounter_count: number; intimacy: number; tension: number }>(
    `SELECT type, encounter_count, intimacy, tension FROM relationships WHERE pet_low = ? AND pet_high = ?`, low, high,
  );
  const history = recentPairHistory(db, outA.pet_id, outB.pet_id);
  const reunion = Boolean(rel && rel.encounter_count >= 1);
  const { storySeed, sequelHook, preferLocations } = selectPairStory(db, outA.pet_id, outB.pet_id, lang, {
    guestMode: false,
    relation,
    sequelTriggerRate: opts.sequelTriggerRate ?? 0.5,
  });

  return {
    kind: 'pair',
    lang,
    bilingual_mode: bilingualMode,
    outing_relation: relation,
    solo_reason: null,
    guest_mode: false,
    invite_note: opts.inviteNote ?? null,
    shared_history: history.shared,
    story_seed: storySeed,
    sequel_hook: sequelHook,
    pet_a: petA,
    pet_b: petB,
    npc: null,
    location_options: locationOptions(db, 3, lang, history.locations, preferLocations),
    scene_card_suggestions: pick(SCENE_CARDS_BY_LANG[lang], 4),
    director_cards: pickDirectorCards(lang, langA, langB, outlineCandidates, { canTrade, reunion }),
    relationship: rel ? { ...rel } : null,
    finds: [],
    wild_item_allowed: false,
    pool_secret: null,
  };
}

/** 敲门请客兜风（离线客串）上下文：A 请客拉好友 B 的宠物逛街，不换真实物品，不读写 B 的私人续篇线索。 */
export function buildGuestPairContext(
  db: Db,
  outA: OutingRow,
  targetPetId: string,
  outlineCandidates = 2,
  opts: { sequelTriggerRate?: number } = {},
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
  const { storySeed, sequelHook, preferLocations } = selectPairStory(db, outA.pet_id, targetPetId, lang, {
    guestMode: true,
    relation: 'friend_guest',
    sequelTriggerRate: opts.sequelTriggerRate ?? 0.5,
  });

  return {
    kind: 'pair',
    lang,
    bilingual_mode: bilingualMode,
    outing_relation: 'friend_guest',
    solo_reason: null,
    guest_mode: true,
    invite_note: null,
    shared_history: history.shared,
    story_seed: storySeed,
    sequel_hook: sequelHook,
    pet_a: petA,
    pet_b: petB,
    npc: null,
    location_options: locationOptions(db, 3, lang, history.locations, preferLocations),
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
  opts: { soloReason?: SoloReason; sequelTriggerRate?: number } = {},
): EncounterContext {
  const lang: Lang = outA.lang === 'en' ? 'en' : 'zh';
  const allNpcs = db.all<NpcBrief>(`SELECT npc_id, name, persona FROM npcs`);
  const npcMap = new Map(allNpcs.map((n) => [n.npc_id, n]));
  const recentNpcSet = new Set(recentPetSoloNpcs(db, outA.pet_id, 2));
  const hook = activeSequelHook(db, outA.pet_id);
  const sequelTriggerRate = opts.sequelTriggerRate ?? 0.5;

  let seed: StorySeedDef;
  let sequelHook: SequelHookBrief | null = null;
  let chosenNpcRow: NpcBrief | null = null;

  if (hook && shouldTriggerSequel(sequelTriggerRate, false)) {
    seed = storySeedById(hook.seed_id) ?? STORY_SEEDS[0]!;
    // 独行续篇允许回访原线索关联街坊（不受最近 2 次独行街坊去重限制），绝不带入好友私密暗号
    sequelHook = toSequelBrief(hook, seed, 'solo', lang, 'pet_a', false);
    const preferredRows = sequelHook.preferred_npcs
      .map((id) => npcMap.get(id))
      .filter((r): r is NpcBrief => Boolean(r));
    if (preferredRows.length) {
      const freshPreferred = preferredRows.filter((r) => !recentNpcSet.has(r.npc_id));
      chosenNpcRow = pick(freshPreferred.length ? freshPreferred : preferredRows, 1)[0]!;
    }
  } else {
    const recentSeedSet = new Set([...recentPetSeeds(db, outA.pet_id, 3), ...(hook ? [hook.seed_id] : [])]);
    const freshSeeds = STORY_SEEDS.filter((s) => !recentSeedSet.has(s.seed_id));
    const freshSeedAndNpc = freshSeeds.filter((s) =>
      s.preferred_npcs.some((id) => npcMap.has(id) && !recentNpcSet.has(id)),
    );
    if (freshSeedAndNpc.length) {
      seed = pick(freshSeedAndNpc, 1)[0]!;
      const candidates = seed.preferred_npcs
        .map((id) => npcMap.get(id))
        .filter((r): r is NpcBrief => r !== undefined && !recentNpcSet.has(r.npc_id));
      chosenNpcRow = pick(candidates, 1)[0] ?? null;
    } else {
      seed = pick(freshSeeds.length ? freshSeeds : STORY_SEEDS, 1)[0]!;
    }
  }

  if (!chosenNpcRow && allNpcs.length) {
    const freshNpcs = allNpcs.filter((n) => !recentNpcSet.has(n.npc_id));
    chosenNpcRow = pick(freshNpcs.length ? freshNpcs : allNpcs, 1)[0] ?? null;
  }

  const npc = chosenNpcRow ? localizedNpc(chosenNpcRow.npc_id, lang, chosenNpcRow) : null;
  const storySeed = storySeedBrief(seed, 'solo', lang);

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
    solo_reason: opts.soloReason ?? (outA.mode === 'solo' ? 'legacy_solo' : 'pair_timeout'),
    guest_mode: false,
    invite_note: null,
    shared_history: [],
    story_seed: storySeed,
    sequel_hook: sequelHook,
    pet_a: petBrief(db, 'pet_a', outA),
    pet_b: null,
    npc,
    location_options: locationOptions(db, 3, lang, [], seed.preferred_locations),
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
