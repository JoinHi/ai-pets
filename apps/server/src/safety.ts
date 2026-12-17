// 内容安全的第一道关：个人信息过滤和关键词过滤。
// 关键词表可以放在 DATA_DIR/blocklist.txt（一行一个），不随代码提交。

import fs from 'node:fs';
import path from 'node:path';

const PII_PATTERNS: [RegExp, string][] = [
  [/1[3-9]\d{9}/, '手机号'],
  [/\d{17}[\dXx]/, '身份证号'],
  [/[\w.+-]+@[\w-]+\.[\w.]+/, '邮箱'],
  [/\d{7,}/, '长串数字'],
  [/(省|市|区|县|路|街|号楼|单元|小区)\S{0,6}\d+号/, '详细地址'],
];

/** Prompt 里包裹玩家素材的分隔标记。玩家文本里不允许出现，否则可能伪造“素材结束”后夹带指令。 */
export const MATERIAL_MARKERS = ['【素材开始】', '【素材结束】'] as const;

// 零宽字符、方向控制符和除换行、制表外的控制字符，常被用来藏指令
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;

/** 写进 Prompt 之前清洗一遍：去掉不可见字符，把伪造的分隔标记改掉。 */
export function sanitizeMaterial(text: string): string {
  return text.replace(INVISIBLE, '').replaceAll('【素材', '[素材');
}

export function hasInvisible(text: string): boolean {
  return new RegExp(INVISIBLE.source).test(text);
}

/** 返回命中的个人信息类型，为空表示通过。 */
export function findPii(text: string): string[] {
  return PII_PATTERNS.filter(([re]) => re.test(text)).map(([, label]) => label);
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
    for (const w of this.words) if (text.includes(w)) return w;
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
