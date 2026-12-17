// 服务端下发给 Worker 的任务载荷。Prompt 由服务端组装（改规则不用所有 Worker 升级），
// 同时附上结构化的 context，供 mock 模式和调试使用。

import type { OutingMode, Stage } from './constants.ts';
import type { DiaryOutput, LoreOutput, OutlineOutput, SceneOutput, SecretOutput } from './schemas.ts';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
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
  name: string;
  personality: string;
  catchphrase: string;
  hidden_obsession: string;
  tip: string | null;
  memories: string[];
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

/** 奇遇创建时拍下的快照，之后所有工序都基于它。 */
export interface EncounterContext {
  kind: OutingMode;
  pet_a: PetBrief;
  pet_b: PetBrief | null;
  npc: NpcBrief | null;
  location_options: LocationBrief[];
  scene_card_suggestions: string[];
  relationship: { type: string; encounter_count: number; intimacy: number; tension: number } | null;
  /** 独行奇遇：漂流瓶池里能捡到的物品。 */
  finds: ItemBrief[];
  wild_item_allowed: boolean;
  /** 独行奇遇：NPC 转述的一条别人家的八卦。 */
  pool_secret: { secret_id: string; text: string } | null;
}

export interface StageContext {
  encounter: EncounterContext;
  outline?: OutlineOutput;
  /** scene 工序：要写第几幕。 */
  act?: number;
  scenes?: SceneOutput[];
  /** diary 工序：写谁的日记。 */
  side?: 'pet_a' | 'pet_b';
  diaries?: DiaryOutput[];
  secret?: SecretOutput | null;
  lore?: LoreOutput;
  /** review 工序：被审的每一份产出，按 stage/part 标注。 */
  submissions?: { stage: Stage; part: string; output: unknown }[];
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
