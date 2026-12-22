// 全服共享的常量。

export const PROMPT_VERSION = 'p3.1';

export const GAME_TITLE = { zh: '铃铛镇串门记', en: 'Tails of Bellbrook' } as const;
export const TOWN_NAME = { zh: '铃铛镇', en: 'Bellbrook' } as const;

export const LANGS = ['zh', 'en'] as const;
export type Lang = (typeof LANGS)[number];

/** 部分客户端只接受用户直接提出的子 Agent 委派请求。 */
export const MCP_HELP_REQUEST = {
  zh: '开始助力铃铛镇。先用 my_stats 查询当前规则，按最新回执逐单助力。推荐独立模式且支持时，请每单新建一个不继承聊天记录的子 Agent 自行领单交稿，只回报进度。否则在当前对话处理。维护或达到上限时只完成已领任务。收到 stop 或我喊停时结束。',
  en: 'Start helping Tails of Bellbrook. Check my_stats first and follow the latest receipts. When recommended and supported, use one fresh subagent per job without chat history. Have it claim, submit and report only progress. Otherwise work here. If paused or capped, only finish a held job. End on a stop receipt or when I ask.',
} as const;

/** 1 份干粮 = 100 粒（英文：1 Treat = 100 Crumbs）。所有余额、花费、奖励在服务端一律以最小单位记账。 */
export const GRAINS_PER_FOOD = 100;
export const SIGNUP_GRAINS = 300;
/** 每日口粮：每天第一次打开游戏时，存粮低于 RATION_BELOW_GRAINS 就发一份。 */
export const SUBSIDY_GRAINS = 100;
export const RATION_BELOW_GRAINS = 300;
/** 互动奖励：评价日记、自己做的礼物被换走、自己的八卦传到别家。三项合计每天有上限，且都低于出门花费。 */
export const SOCIAL_REWARD_GRAINS = { rate: 20, gift: 20, gossip: 20 } as const;
export type SocialReward = keyof typeof SOCIAL_REWARD_GRAINS;
export const DAILY_SOCIAL_CAP_GRAINS = 100;
/** 街坊粮仓：写手超出上限的稿费存进来，存粮不够出一次门的玩家可以来领。 */
export const PANTRY_CLAIM_GRAINS = 100;
export const PANTRY_CLAIMS_PER_DAY = 2;
/** 出门满这么久还没写手动笔，召回才退干粮。 */
export const RECALL_REFUND_SEC = 1800;
export const BALANCE_CAP_GRAINS = 2000;
export const DAILY_JOB_EARN_CAP_GRAINS = 1000;

export const OUTING_MODES = ['pair', 'solo'] as const;
export type OutingMode = (typeof OUTING_MODES)[number];
export const OUTING_COST_GRAINS: Record<OutingMode, number> = { pair: 100, solo: 100 };
/** 敲门请客兜风（离线客串）：发起方全额支付 2 份干粮（200 粒），复用完整双视角流水线。 */
export const GUEST_OUTING_COST_GRAINS = 200;
/** 同对好友每日指定出行（约伴 + 请客合计）上限。 */
export const FRIEND_PAIR_OUTINGS_PER_DAY = 2;
/** 每人每日最多被好友离线客串拉出门的次数。 */
export const GUEST_OUTINGS_RECEIVED_PER_DAY = 3;

export const OUTING_RELATIONS = ['random', 'friend_invite', 'friend_guest'] as const;
export type OutingRelation = (typeof OUTING_RELATIONS)[number];

export const SOLO_REASONS = ['legacy_solo', 'invite_lottery', 'pair_timeout', 'consecutive_solo_timeout'] as const;
export type SoloReason = (typeof SOLO_REASONS)[number];

export const OUTING_ORIGIN_CHANNELS = ['random', 'friend_invite', 'friend_guest', 'legacy_solo'] as const;
export type OutingOriginChannel = (typeof OUTING_ORIGIN_CHANNELS)[number];

export const FOOTPRINT_STICKERS = ['paw', 'fish', 'melon', 'star'] as const;
export type FootprintSticker = (typeof FOOTPRINT_STICKERS)[number];

export const ROOM_VISIBILITIES = ['friends_only', 'met', 'public', 'private'] as const;
export type RoomVisibility = (typeof ROOM_VISIBILITIES)[number];

/** 6 位防混淆小屋门牌号字符表（不含 0/O/1/I/L）。 */
export const HOUSE_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const HOUSE_CODE_LEN = 6;

export function normalizeHouseCode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase();
}

export function formatHouseCode(code: string): string {
  const clean = normalizeHouseCode(code);
  return clean.length === 6 ? `${clean.slice(0, 3)}-${clean.slice(3)}` : clean;
}

/** 方案三精酿流水线工序：双大纲竞优 → 串行分幕 → 去 AI 味润色 → 双语日记 → 日记润色 → 传说小剧场 → 审稿 → 记忆与语感演化。 */
export const STAGES = [
  'outline',
  'outline_pick',
  'scene',
  'secret',
  'diary',
  'polish',
  'lore',
  'review',
  'memory',
] as const;
export type Stage = (typeof STAGES)[number];

/** 阶段级粗依赖（更细的按 part 依赖如 scene 串行、polish#scenes 在 diary 之前，由 engine.depsDone 精确判定）。 */
export const STAGE_DEPS: Record<Stage, Stage[]> = {
  outline: [],
  outline_pick: ['outline'],
  scene: ['outline', 'outline_pick'],
  secret: ['outline', 'outline_pick'],
  diary: ['scene', 'secret'],
  polish: ['scene'],
  lore: ['scene'],
  review: ['scene', 'secret', 'diary', 'polish', 'lore'],
  memory: ['review'],
};

/** 每类工序在一场奇遇里分到的总粒数（总量与出门花费严格守恒：结伴 200，独行 100）。 */
export const PAIR_REWARDS: Record<Stage, number> = {
  outline: 30,
  outline_pick: 10,
  scene: 40,
  secret: 10,
  diary: 30,
  polish: 30,
  lore: 20,
  review: 20,
  memory: 10,
};

export const SOLO_REWARDS: Record<Stage, number> = {
  outline: 18,
  outline_pick: 6,
  scene: 20,
  secret: 6,
  diary: 14,
  polish: 14,
  lore: 8,
  review: 8,
  memory: 6,
};

/** 审稿可以打回的工序。 */
export const REWRITABLE_STAGES = ['scene', 'diary', 'polish', 'secret', 'lore'] as const;

export const RELATION_TYPES = [
  'stranger',
  'acquaintance',
  'friend',
  'buddy',
  'rival',
  'frenemy',
  'secret_rival',
  'mentor',
  'sworn_sib',
] as const;
export type RelationType = (typeof RELATION_TYPES)[number];

export const RELATION_LABELS: Record<Lang, Record<RelationType, string>> = {
  zh: {
    stranger: '陌生',
    acquaintance: '点头之交',
    friend: '好友',
    buddy: '搭子',
    rival: '宿敌',
    frenemy: '欢喜冤家',
    secret_rival: '暗中较劲',
    mentor: '师徒',
    sworn_sib: '结拜',
  },
  en: {
    stranger: 'Strangers',
    acquaintance: 'Passing Acquaintances',
    friend: 'Friends',
    buddy: 'Sidekicks',
    rival: 'Sworn Rivals',
    frenemy: 'Frenemies',
    secret_rival: 'Secret Competitors',
    mentor: 'Mentor & Apprentice',
    sworn_sib: 'Sworn Siblings',
  },
};

const RELATION_ALIAS = new Map<string, RelationType>();
for (const key of RELATION_TYPES) {
  RELATION_ALIAS.set(key, key);
  RELATION_ALIAS.set(RELATION_LABELS.zh[key].toLowerCase(), key);
  RELATION_ALIAS.set(RELATION_LABELS.en[key].toLowerCase(), key);
}

/** 将英文显示名、旧版中文关系名或规范键名统一归一为 RelationType。 */
export function normalizeRelationType(raw: string): RelationType | null {
  return RELATION_ALIAS.get(raw.trim().toLowerCase()) ?? null;
}

export const EMOTES = ['happy', 'shock', 'angry', 'smug', 'sad', 'love', 'sweat', 'sleep', 'question'] as const;

export const PLAYBACK_ACTIONS = ['enter', 'exit', 'move', 'say', 'emote', 'give', 'swap_with'] as const;

/** 硬校验拦截的明显 AI 腔/套话黑名单（按语言区分；更细的文风黑名单由 Prompt + 润色 + 审稿把关）。 */
export const BANNED_PHRASES_BY_LANG: Record<Lang, readonly string[]> = {
  zh: [
    '很高兴认识你',
    '作为一个AI',
    '作为一只AI',
    '希望我们能成为好朋友',
    '眼中闪过一丝',
    '嘴角勾起一抹',
    '空气中弥漫着',
    '心中五味杂陈',
    '一股暖流涌上心头',
    '原来真正的宝藏',
    '带着满满的收获',
    '一段奇妙的缘分',
  ],
  en: [
    'as an ai',
    'nice to meet you',
    'hope we can be friends',
    'a faint smile tugged',
    'hung heavy in the air',
    'unspoken bond',
    'a testament to',
    'little did they know',
    'delve into',
    'tapestry of',
    'warmth spread through',
    'heartwarming journey',
    'true treasure was',
  ],
};

export const BANNED_PHRASES = BANNED_PHRASES_BY_LANG.zh;

/** 房间逻辑尺寸（像素）、网格吸附步长和素材尺寸。 */
export const ROOM_WIDTH = 480;
export const ROOM_HEIGHT = 240;
export const ROOM_GRID = 16;
export const SPRITE_SIZE = 32;
export const MAX_ITEM_SIZE = SPRITE_SIZE * 3;
export const snapRoom = (v: number, bound: number, size: number) =>
  Math.max(0, Math.min(bound - size, Math.round(v / ROOM_GRID) * ROOM_GRID));

/** 兼容中英文输入的长度上限。 */
export const LIMITS = {
  nickname: 24,
  petName: 24,
  personality: 240,
  catchphrase: 60,
  obsession: 160,
  itemName: 40,
  itemDescription: 360,
  wish: 80,
  secret: 240,
  tip: 80,
  inviteNote: 60,
  uploadBytes: 1024 * 1024,
} as const;
