// 服务端下发给 Worker 的任务载荷。Prompt 由服务端组装（改规则不用所有 Worker 升级），
// 同时附上结构化的 context，供 mock 模式和调试使用。

import type { Lang, OutingMode, OutingRelation, SoloReason, Stage } from './constants.ts';
import type {
  DiaryOutput, LoreOutput, OutlineOutput, OutlinePickOutput, PolishOutput, SceneOutput, SecretOutput,
} from './schemas.ts';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface DirectorCards {
  candidate: number;
  comedy_engine: string;
  twist_archetype: string;
  warm_ending: string;
  diary_style_a: string;
  diary_style_b?: string;
}

export interface ItemBrief {
  item_id: string;
  name: string;
  description: string;
  wish: string | null;
  recent_lore: string[];
}

export interface PetBrief {
  ref: 'pet_a' | 'pet_b';
  pet_id: string;
  lang: Lang;
  name: string;
  personality: string;
  catchphrase: string;
  hidden_obsession: string;
  tip: string | null;
  memories: string[];
  /** 宠物从过往奇遇里长出来的说话习惯、新偏见或情绪敏感点。 */
  voice_notes: string[];
  items: ItemBrief[];
  secret: { secret_id: string; text: string } | null;
}

export interface NpcBrief {
  npc_id: string;
  name: string;
  persona: string;
}

export interface LocationBrief {
  location_id: string;
  name: string;
  description: string;
  recent_lore: string[];
}

/** 首批 6 个铃铛镇跨场小开头快照（双候选大纲共用）。 */
export interface StorySeedBrief {
  seed_id: string;
  title: string;
  premise: string;
  detail: string;
  preferred_locations: string[];
  preferred_npcs: string[];
}

/** 本场需要自然接续的短篇前情线索（仅含当事宠物亲历过的真实细节）。 */
export interface SequelHookBrief {
  hook_id: string;
  seed_id: string;
  seed_title: string;
  arc_step: number;
  source_encounter_id: string;
  source_title: string;
  source_summary: string;
  key_detail: string;
  next_hint: string;
  continuation_beat: string;
  carrier_side: 'pet_a' | 'pet_b';
  /** 仅当本场正好再次遇到原约定好友时才会带入，绝不向第三只宠物泄密。 */
  friend_cue?: string | null;
  preferred_npcs: string[];
}

/** 奇遇创建时拍下的快照，之后所有工序都基于它。 */
export interface EncounterContext {
  kind: OutingMode;
  /** 本场奇遇主语言（大纲、分幕、小剧场、审稿使用）。 */
  lang: Lang;
  /** 跨语言配对触发的“双语罗生门”模式：pet_a 与 pet_b 主人语言不同。 */
  bilingual_mode: boolean;
  pet_a: PetBrief;
  pet_b: PetBrief | null;
  npc: NpcBrief | null;
  location_options: LocationBrief[];
  scene_card_suggestions: string[];
  /** 为候选大纲抽出的动态导演风格卡（防模板化）。 */
  director_cards: DirectorCards[];
  relationship: { type: string; encounter_count: number; intimacy: number; tension: number } | null;
  /** 结伴来源：公海偶遇 / 好友双向约伴 / 好友敲门请客客串。 */
  outing_relation?: OutingRelation;
  /** 独行触发原因（旧版主动独行 / 8% 街坊邀约 / 随缘超时 / 连独行保护超时）。 */
  solo_reason?: SoloReason | null;
  /** 离线客串模式：pet_b 由好友敲门拉出门，不交换真实物品、不侵入 B 资产。 */
  guest_mode?: boolean;
  /** 双向约伴发起时附带的简短小纸条。 */
  invite_note?: string | null;
  /** 老友重逢：最近共同奇遇的公开回忆摘要（供大纲与分幕回调）。 */
  shared_history?: string[];
  /** 本场选定的小镇跨场小开头（两份候选大纲共用同一份快照）。 */
  story_seed?: StorySeedBrief | null;
  /** 若本场接续宠物前情线索，这里记录真实亲历细节与建议接续方向。 */
  sequel_hook?: SequelHookBrief | null;
  /** 独行奇遇：漂流瓶池里能捡到的物品。 */
  finds: ItemBrief[];
  wild_item_allowed: boolean;
  /** 独行奇遇：NPC 转述的一条别人家的八卦。 */
  pool_secret: { secret_id: string; text: string } | null;
}

export interface StageContext {
  encounter: EncounterContext;
  /** 当前这道工序的输出语言（日记及日记润色跟随各自宠物主人的浏览器语言）。 */
  lang: Lang;
  /** outline 工序：第几个候选大纲（1 或 2）。 */
  candidate?: number;
  /** outline_pick 工序：待评比的候选大纲。 */
  outline_candidates?: { candidate: number; output: OutlineOutput }[];
  outline?: OutlineOutput;
  outline_pick?: OutlinePickOutput;
  /** scene 工序：要写第几幕，以及前面各幕的完整正文（串行接力）。 */
  act?: number;
  previous_scenes?: SceneOutput[];
  scenes?: SceneOutput[];
  /** diary / polish 工序：写或润色谁的日记（或 scenes）。 */
  side?: 'pet_a' | 'pet_b';
  polish_target?: 'scenes' | 'pet_a' | 'pet_b';
  draft_scenes?: SceneOutput[];
  draft_diary?: DiaryOutput;
  diaries?: DiaryOutput[];
  secret?: SecretOutput | null;
  lore?: LoreOutput;
  polish_outputs?: { part: string; output: PolishOutput }[];
  /** review 工序：被审的每一份产出，按 stage/part 标注。 */
  submissions?: { stage: Stage; part: string; output: unknown }[];
  /** 审稿打回重写时附带的精准修改意见。 */
  review_feedback?: string[];
}

export interface JobPayload {
  job_id: string;
  encounter_id: string;
  stage: Stage;
  part: string;
  prompt_version: string;
  reward_grains: number;
  lock_seconds: number;
  messages: ChatMessage[];
  max_tokens: number;
  temperature: number;
  context: StageContext;
}

export interface ClaimResponse {
  job: JobPayload | null;
}

export interface SubmitResponse {
  accepted: boolean;
  errors?: string[];
  /** 被退回但任务还锁在你手上，可以按退回原因修改后用同一个 job_id 再交。 */
  can_retry?: boolean;
  retries_left?: number;
}
