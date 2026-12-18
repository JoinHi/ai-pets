// 内容安全的第一道关：个人信息过滤、提示词注入分隔符清洗和关键词过滤。
// 关键词表可以放在 DATA_DIR/blocklist.txt（一行一个），不随代码提交。

import fs from 'node:fs';
import path from 'node:path';
import type { Lang } from '@pets/shared';

const PII_PATTERNS: [RegExp, { zh: string; en: string }][] = [
  [/1[3-9]\d{9}/, { zh: '手机号', en: 'phone number' }],
  [/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/, { zh: '电话号码', en: 'phone number' }],
  [/\d{17}[\dXx]/, { zh: '身份证号', en: 'ID number' }],
  [/[\w.+-]+@[\w-]+\.[\w.]+/, { zh: '邮箱', en: 'email address' }],
  [/\d{7,}/, { zh: '长串数字', en: 'long number sequence' }],
  [/(省|市|区|县|路|街|号楼|单元|小区)\S{0,6}\d+号/, { zh: '详细地址', en: 'street address' }],
];

/** Prompt 里包裹玩家素材的分隔标记（中英文双套防伪造）。 */
export const MATERIAL_MARKERS = [
  '【素材开始】',
  '【素材结束】',
  '<<<MATERIAL_START>>>',
  '<<<MATERIAL_END>>>',
] as const;

// 零宽字符、方向控制符和除换行、制表外的控制字符，常被用来藏指令
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;

/** 写进 Prompt 之前清洗一遍：去掉不可见字符，把伪造的分隔标记改掉。 */
export function sanitizeMaterial(text: string): string {
  return text
    .replace(INVISIBLE, '')
    .replaceAll('【素材', '[素材')
    .replaceAll('<<<MATERIAL_', '[[MATERIAL_');
}

export function hasInvisible(text: string): boolean {
  return new RegExp(INVISIBLE.source).test(text);
}

/** 返回命中的个人信息类型，为空表示通过。 */
export function findPii(text: string, lang: Lang = 'zh'): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const [re, label] of PII_PATTERNS) {
    if (re.test(text)) {
      const s = label[lang];
      if (!seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
  }
  return out;
}

export class Blocklist {
  private words: string[] = [];

  constructor(dataDir: string) {
    const file = path.join(dataDir, 'blocklist.txt');
    if (fs.existsSync(file)) {
      this.words = fs.readFileSync(file, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
    }
  }

  find(text: string): string | null {
    const lower = text.toLowerCase();
    for (const w of this.words) {
      if (lower.includes(w.toLowerCase())) return w;
    }
    return null;
  }

  /** 递归检查一个 JSON 值里的所有字符串。 */
  findInValue(value: unknown): string | null {
    if (typeof value === 'string') return this.find(value);
    if (Array.isArray(value)) {
      for (const v of value) { const hit = this.findInValue(v); if (hit) return hit; }
    } else if (value && typeof value === 'object') {
      for (const v of Object.values(value)) { const hit = this.findInValue(v); if (hit) return hit; }
    }
    return null;
  }
}
