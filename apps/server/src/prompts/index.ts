// Prompt 引擎入口：根据工序目标语言（中文 / 英文）分发到各自母语级 Prompt 圣经，
// 支持方案三全部 9 道工序（含双大纲竞优、串行分幕、去 AI 味外科润色、双语罗生门和语感演化）。

import type { ChatMessage, Stage, StageContext } from '@pets/shared';
import { EN_BUILDERS } from './en.ts';
import { ZH_BUILDERS } from './zh.ts';

const MAX_TOKENS: Record<Stage, number> = {
  outline: 3500,
  outline_pick: 1500,
  scene: 4000,
  secret: 1200,
  diary: 4000,
  polish: 4800,
  lore: 3500,
  review: 2500,
  memory: 2000,
};

const TEMPERATURE: Record<Stage, number> = {
  outline: 0.95,
  outline_pick: 0.4,
  scene: 0.9,
  secret: 0.9,
  diary: 0.9,
  polish: 0.85,
  lore: 0.9,
  review: 0.3,
  memory: 0.55,
};

export function buildPrompt(stage: Stage, ctx: StageContext): { messages: ChatMessage[]; max_tokens: number; temperature: number } {
  const builders = ctx.lang === 'en' ? EN_BUILDERS : ZH_BUILDERS;
  return {
    messages: builders[stage](ctx),
    max_tokens: MAX_TOKENS[stage],
    temperature: TEMPERATURE[stage],
  };
}

export { pickDirectorCards } from './directorCards.ts';
