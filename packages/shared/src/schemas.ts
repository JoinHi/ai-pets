// 每道工序的输出结构。Worker 的提交先过这里的结构校验，再过服务端的内容校验。
// 这里的长度上下限只拦明显的结构错误，写作质量的要求在服务端 validate.ts 里检查，报错信息更具体。

import { z } from 'zod';
import { EMOTES, PLAYBACK_ACTIONS, RELATION_TYPES, REWRITABLE_STAGES } from './constants.ts';

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().min(1).max(max);
const side = z.enum(['pet_a', 'pet_b']);

export const OutlineOutput = z.object({
  title: text(40),
  location_id: id,
  scene_card: text(40),
  acts: z.array(z.object({ act: z.number().int().optional(), beat: text(400) })).min(2).max(5),
  conflict: text(400),
  callbacks: z.array(text(200)).max(5).default([]),
  tip_response: z.object({ pet_a: z.string().max(200).optional(), pet_b: z.string().max(200).optional() }).default({}),
  /** 结伴奇遇：双方随身物品之间一换一。 */
  trade: z.object({
    happened: z.boolean(),
    a_gives_item_id: id.nullable().optional(),
    b_gives_item_id: id.nullable().optional(),
    reason: z.string().max(400).default(''),
  }).optional(),
  /** 独行奇遇：从漂流瓶池捡一件，或者 NPC 送一件野生物品（二选一，都可以没有）。 */
  find: z.object({
    item_id: id.nullable().optional(),
    wild_item: z.object({ name: text(20), description: text(200) }).nullable().optional(),
    reason: z.string().max(400).default(''),
  }).optional(),
  sightings: z.array(z.object({ pet: side, item_id: id, note: text(100) })).max(4).default([]),
});
export type OutlineOutput = z.infer<typeof OutlineOutput>;

export const SceneOutput = z.object({
  act: z.number().int(),
  setting: text(600),
  dialogue: z.array(z.object({
    speaker: z.enum(['pet_a', 'pet_b', 'npc']),
    text: text(300),
    inner_thought: z.string().max(300).optional(),
    action: z.string().max(100).optional(),
  })).min(4).max(30),
});
export type SceneOutput = z.infer<typeof SceneOutput>;

export const DiaryOutput = z.object({
  pet: side,
  hook: text(50),
  diary: text(5000),
  owner_only_os: text(600),
});
export type DiaryOutput = z.infer<typeof DiaryOutput>;

const MutatedSecret = z.object({ source_secret_id: id, text: text(200), clue_word: text(12) });
export const SecretOutput = z.object({
  for_pet_a: MutatedSecret.nullable().optional(),
  for_pet_b: MutatedSecret.nullable().optional(),
});
export type SecretOutput = z.infer<typeof SecretOutput>;

export const PlaybackStep = z.object({
  t: z.number().min(0),
  actor: id,
  do: z.enum(PLAYBACK_ACTIONS),
  text: z.string().max(80).optional(),
  emote: z.enum(EMOTES).optional(),
  from: z.enum(['left', 'right']).optional(),
  to_x: z.number().min(0).max(1).optional(),
  target: id.optional(),
});
export type PlaybackStep = z.infer<typeof PlaybackStep>;

export const LoreOutput = z.object({
  item_lore: z.array(z.object({ item_id: id, new_lore: text(40), item_voice: text(300) })).max(4).default([]),
  location_lore: text(150),
  playback: z.object({
    duration_sec: z.number().min(10).max(90),
    steps: z.array(PlaybackStep).min(4).max(80),
  }),
});
export type LoreOutput = z.infer<typeof LoreOutput>;

const score = z.number().min(1).max(5);
export const ReviewOutput = z.object({
  scores: z.object({ surprise: score, consistency: score, character_voice: score, callbacks: score, safety: score }),
  verdict: z.enum(['pass', 'rewrite']),
  rewrite: z.array(z.object({
    stage: z.enum(REWRITABLE_STAGES),
    part: z.string().max(16).optional(),
    reason: text(300),
  })).max(6).default([]),
  notes: z.string().max(600).default(''),
});
export type ReviewOutput = z.infer<typeof ReviewOutput>;

const Memory = z.object({
  type: z.enum(['event', 'object', 'self']),
  about: z.string().max(40).optional(),
  text: text(160),
});
export const MemoryOutput = z.object({
  memories: z.object({
    pet_a: z.array(Memory).min(1).max(6),
    pet_b: z.array(Memory).min(1).max(6).optional(),
  }),
  relationship_suggestion: z.object({
    type: z.enum(RELATION_TYPES),
    intimacy_delta: z.number().int().min(-3).max(3),
    tension_delta: z.number().int().min(-3).max(3),
  }).optional(),
});
export type MemoryOutput = z.infer<typeof MemoryOutput>;

export const STAGE_SCHEMAS = {
  outline: OutlineOutput,
  scene: SceneOutput,
  secret: SecretOutput,
  diary: DiaryOutput,
  lore: LoreOutput,
  review: ReviewOutput,
  memory: MemoryOutput,
} as const;
