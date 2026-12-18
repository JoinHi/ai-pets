// 每道工序的输出结构。Worker 的提交先过这里的结构校验，再过服务端的内容校验。
// 这里的字符上限兼容中英文；更细的按语言字数/词数质量要求在服务端 validate.ts 里检查。

import { z } from 'zod';
import {
  EMOTES, LIMITS, PLAYBACK_ACTIONS, RELATION_TYPES, REWRITABLE_STAGES, normalizeRelationType,
} from './constants.ts';

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().min(1).max(max);
const clip = (s: string, max: number) => [...s].slice(0, max).join('');
/** 温和截断可选修饰文本，避免多写几个字就打回整道工序（同时限制原始长度防恶意大包）。 */
const softOptionalText = (max: number, rawMax = Math.max(max * 4, 600)) =>
  z.string().trim().max(rawMax).transform((s) => (s ? clip(s, max) : null));
const softNonEmpty = (max: number, rawMax = Math.max(max * 4, 600)) =>
  z.string().trim().min(1).max(rawMax).transform((s) => clip(s, max));
const side = z.enum(['pet_a', 'pet_b']);

export const TwistPlan = z.object({
  setup: text(500),
  misdirection: text(500),
  payoff: text(600),
  warm_beat: text(500),
});

export const OutlineOutput = z.object({
  title: text(140),
  location_id: id,
  scene_card: text(140),
  /** 大纲定稿后在「在路上」页展示的一句不剧透现场画面钩子。 */
  live_hook: softOptionalText(140).nullable().optional(),
  acts: z.array(z.object({ act: z.number().int().optional(), beat: text(900) })).min(2).max(5),
  conflict: text(800),
  /** 导演圣经：伏笔 → 误导 → 神转折 → 克制温馨落点。 */
  twist: TwistPlan.optional(),
  /** 贯穿全场的重复小笑点/物理小倒霉。 */
  running_gag: z.string().trim().max(500).optional(),
  /** 本场角色发声蓝图：说话节奏、嘴硬方式与口癖落点。 */
  voice_blueprint: z.object({
    pet_a: z.string().max(500).optional(),
    pet_b: z.string().max(500).optional(),
    npc: z.string().max(500).optional(),
  }).optional(),
  callbacks: z.array(text(400)).max(6).default([]),
  tip_response: z.object({ pet_a: z.string().max(400).optional(), pet_b: z.string().max(400).optional() }).default({}),
  /** 结伴奇遇：双方随身物品之间一换一。 */
  trade: z.object({
    happened: z.boolean(),
    a_gives_item_id: id.nullable().optional(),
    b_gives_item_id: id.nullable().optional(),
    reason: z.string().max(600).default(''),
  }).optional(),
  /** 独行奇遇：从漂流瓶池捡一件，或者 NPC 送一件野生物品（二选一，都可以没有）。 */
  find: z.object({
    item_id: id.nullable().optional(),
    wild_item: z.object({ name: text(60), description: text(500) }).nullable().optional(),
    reason: z.string().max(600).default(''),
  }).optional(),
  sightings: z.array(z.object({ pet: side, item_id: id, note: text(240) })).max(4).default([]),
});
export type OutlineOutput = z.infer<typeof OutlineOutput>;

export const OutlinePickOutput = z.object({
  chosen_candidate: z.union([z.literal(1), z.literal(2)]),
  reason: text(800),
  director_note: z.string().trim().max(800).default(''),
});
export type OutlinePickOutput = z.infer<typeof OutlinePickOutput>;

export const SceneOutput = z.object({
  act: z.number().int(),
  setting: text(1400),
  dialogue: z.array(z.object({
    speaker: z.enum(['pet_a', 'pet_b', 'npc']),
    text: text(700),
    inner_thought: z.string().max(700).optional(),
    action: z.string().max(260).optional(),
  })).min(4).max(30),
});
export type SceneOutput = z.infer<typeof SceneOutput>;

export const DiaryOutput = z.object({
  pet: side,
  hook: text(160),
  diary: text(8000),
  owner_only_os: text(1400),
});
export type DiaryOutput = z.infer<typeof DiaryOutput>;

export const PolishOutput = z.discriminatedUnion('target', [
  z.object({
    target: z.literal('scenes'),
    scenes: z.array(SceneOutput).min(2).max(5),
    changes_summary: z.string().max(800).default(''),
  }),
  z.object({
    target: z.literal('diary'),
    diary: DiaryOutput,
    changes_summary: z.string().max(800).default(''),
  }),
]);
export type PolishOutput = z.infer<typeof PolishOutput>;

const MutatedSecret = z.object({ source_secret_id: id, text: text(360), clue_word: text(48) });
export const SecretOutput = z.object({
  for_pet_a: MutatedSecret.nullable().optional(),
  for_pet_b: MutatedSecret.nullable().optional(),
});
export type SecretOutput = z.infer<typeof SecretOutput>;

export const PlaybackStep = z.object({
  t: z.number().min(0),
  actor: id,
  do: z.enum(PLAYBACK_ACTIONS),
  text: z.string().max(160).optional(),
  emote: z.enum(EMOTES).optional(),
  from: z.enum(['left', 'right']).optional(),
  to_x: z.number().min(0).max(1).optional(),
  target: id.optional(),
});
export type PlaybackStep = z.infer<typeof PlaybackStep>;

export const LoreOutput = z.object({
  item_lore: z.array(z.object({ item_id: id, new_lore: text(90), item_voice: text(700) })).max(4).default([]),
  location_lore: text(320),
  playback: z.object({
    duration_sec: z.number().min(10).max(90),
    steps: z.array(PlaybackStep).min(4).max(80),
  }),
});
export type LoreOutput = z.infer<typeof LoreOutput>;

const score = z.number().min(1).max(5);
export const ReviewOutput = z.object({
  scores: z.object({
    surprise: score,
    consistency: score,
    character_voice: score,
    callbacks: score,
    ai_smell: score.default(4),
    twist_and_warmth: score.default(4),
    safety: score,
  }),
  verdict: z.enum(['pass', 'rewrite']),
  rewrite: z.array(z.object({
    stage: z.enum(REWRITABLE_STAGES),
    part: z.string().max(24).optional(),
    reason: text(700),
  })).max(8).default([]),
  notes: z.string().max(1200).default(''),
});
export type ReviewOutput = z.infer<typeof ReviewOutput>;

const Memory = z.object({
  type: z.enum(['event', 'object', 'self']),
  about: z.string().max(80).optional(),
  text: text(280),
});

const RelationEnum = z.preprocess(
  (v) => (typeof v === 'string' ? (normalizeRelationType(v) ?? v) : v),
  z.enum(RELATION_TYPES),
);

const SequelClue = z.object({
  key_detail: softNonEmpty(180),
  next_hint: softNonEmpty(180),
  friend_cue: softOptionalText(LIMITS.inviteNote).nullable().optional(),
});

export const MemoryOutput = z.object({
  memories: z.object({
    pet_a: z.array(Memory).min(1).max(6),
    pet_b: z.array(Memory).min(1).max(6).optional(),
  }),
  /** 宠物活人语感演化：从这场奇遇里长出来的新小脾气、偏见或口头习惯。 */
  voice_evolution: z.object({
    pet_a: z.array(text(220)).max(2).optional(),
    pet_b: z.array(text(220)).max(2).optional(),
  }).optional(),
  relationship_suggestion: z.object({
    type: RelationEnum,
    intimacy_delta: z.number().int().min(-3).max(3),
    tension_delta: z.number().int().min(-3).max(3),
  }).optional(),
  /** 可选短篇续篇线索：留给接下来 3 趟出门里自然接上的生活细节与下回暗号。 */
  sequel_clue: SequelClue.nullable().optional(),
  /** 双语奇遇时供 pet_b 使用的母语续篇线索（与 sequel_clue 对应同一事件）。 */
  sequel_clue_b: SequelClue.nullable().optional(),
});
export type MemoryOutput = z.infer<typeof MemoryOutput>;

export const STAGE_SCHEMAS = {
  outline: OutlineOutput,
  outline_pick: OutlinePickOutput,
  scene: SceneOutput,
  secret: SecretOutput,
  diary: DiaryOutput,
  polish: PolishOutput,
  lore: LoreOutput,
  review: ReviewOutput,
  memory: MemoryOutput,
} as const;
