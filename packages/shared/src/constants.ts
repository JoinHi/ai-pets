// 全服共享的常量。数值都是 PRD V2.1 的初始值，内测期间调整。

export const PROMPT_VERSION = 'p0.1';

/** 1 份干粮 = 100 粒。所有余额、花费、奖励在服务端一律以“粒”记账。 */
export const GRAINS_PER_FOOD = 100;
export const SIGNUP_GRAINS = 300;
export const SUBSIDY_GRAINS = 100;
export const BALANCE_CAP_GRAINS = 2000;
export const DAILY_JOB_EARN_CAP_GRAINS = 1000;

export const OUTING_MODES = ['pair', 'solo'] as const;
export type OutingMode = (typeof OUTING_MODES)[number];
export const OUTING_COST_GRAINS: Record<OutingMode, number> = { pair: 100, solo: 100 };

export const STAGES = ['outline', 'scene', 'secret', 'diary', 'lore', 'review', 'memory'] as const;
export type Stage = (typeof STAGES)[number];

/** 每道工序依赖哪些工序全部完成。 */
export const STAGE_DEPS: Record<Stage, Stage[]> = {
  outline: [],
  scene: ['outline'],
  secret: ['outline'],
  diary: ['scene', 'secret'],
  lore: ['scene'],
  review: ['scene', 'secret', 'diary', 'lore'],
  memory: ['review'],
};

/** 每类工序在一场奇遇里分到的总粒数（分幕按幕数平分，日记按篇数平分）。总和等于出门花费，守恒。 */
export const PAIR_REWARDS: Record<Stage, number> = {
  outline: 40, scene: 50, diary: 40, secret: 10, lore: 20, review: 30, memory: 10,
};
export const SOLO_REWARDS: Record<Stage, number> = {
  outline: 25, scene: 25, diary: 20, secret: 5, lore: 10, review: 10, memory: 5,
};

/** 审稿可以打回的工序。 */
export const REWRITABLE_STAGES = ['scene', 'diary', 'secret', 'lore'] as const;

export const RELATION_TYPES = [
  '陌生', '点头之交', '好友', '搭子', '宿敌', '欢喜冤家', '暗中较劲', '师徒', '结拜',
] as const;

export const EMOTES = ['happy', 'shock', 'angry', 'smug', 'sad', 'love', 'sweat', 'sleep', 'question'] as const;

export const PLAYBACK_ACTIONS = ['enter', 'exit', 'move', 'say', 'emote', 'give', 'swap_with'] as const;

/** 写作规则里明令禁止的客套话，命中即判定为“AI 味”。 */
export const BANNED_PHRASES = ['很高兴认识你', '太棒了', '作为一个AI', '作为一只AI', '希望我们能成为好朋友'];

/** 房间逻辑尺寸（像素）、网格吸附步长和素材尺寸。 */
export const ROOM_WIDTH = 320;
export const ROOM_HEIGHT = 240;
export const ROOM_GRID = 16;
export const SPRITE_SIZE = 32;

export const LIMITS = {
  petName: 12,
  personality: 120,
  catchphrase: 30,
  obsession: 80,
  itemName: 20,
  itemDescription: 200,
  wish: 30,
  secret: 120,
  tip: 30,
  uploadBytes: 1024 * 1024,
} as const;
