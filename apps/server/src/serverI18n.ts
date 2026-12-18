// 服务端请求语言解析与双语文案映射。

import type { FastifyRequest } from 'fastify';
import { parseLang, type Lang } from '@pets/shared';

/** 优先读前端透传的 X-Lang，其次解析浏览器 Accept-Language，缺省默认 zh 以兼容旧调用方。 */
export function reqLang(req: FastifyRequest): Lang {
  const explicit = req.headers['x-lang'];
  if (typeof explicit === 'string' && explicit.trim()) return parseLang(explicit, 'zh');
  const accept = req.headers['accept-language'];
  if (typeof accept === 'string' && accept.trim()) return parseLang(accept, 'zh');
  return 'zh';
}

export function pickText(lang: Lang, zh: string, en: string): string {
  return lang === 'en' ? en : zh;
}

export const FIELD_LABELS: Record<Lang, Record<string, string>> = {
  zh: {
    nickname: '昵称',
    name: '名字',
    personality: '性格',
    catchphrase: '口癖',
    hidden_obsession: '秘密小执念',
    item_name: '礼物名称',
    description: '来历与故事',
    wish: '心愿',
    secret: '八卦',
    tip: '临行叮嘱',
    invite_note: '约伴纸条',
  },
  en: {
    nickname: 'Nickname',
    name: 'Name',
    personality: 'Personality',
    catchphrase: 'Catchphrase',
    hidden_obsession: 'Secret Quirk',
    item_name: 'Gift name',
    description: 'Story',
    wish: 'Wish',
    secret: 'Gossip note',
    tip: 'Parting tip',
    invite_note: 'Invite note',
  },
};
