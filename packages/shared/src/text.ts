// 文本与语言工具：中英字符/词数统计、相似度去重、语言识别和宽松 JSON 提取。

import type { Lang } from './constants.ts';

export function charLen(s: string): number {
  return [...s].length;
}

/** 英文/拉丁语系按词计数，避免按字母数误判长度。 */
export function wordCount(s: string): number {
  const words = s.trim().match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g);
  return words ? words.length : 0;
}

export function isMostlyLatin(s: string): boolean {
  const latin = (s.match(/[A-Za-z]/g) ?? []).length;
  const cjk = (s.match(/[\u4E00-\u9FFF]/g) ?? []).length;
  return latin > cjk * 2 && latin >= 8;
}

function charBigrams(s: string): Set<string> {
  const chars = [...s.replace(/\s+/g, '')];
  const out = new Set<string>();
  for (let i = 0; i < chars.length - 1; i++) out.add(chars[i]! + chars[i + 1]!);
  return out;
}

function wordBigrams(s: string): Set<string> {
  const words = s.toLowerCase().match(/[a-z0-9]+(?:['-][a-z0-9]+)*/g) ?? [];
  const out = new Set<string>();
  for (let i = 0; i < words.length - 1; i++) out.add(`${words[i]} ${words[i + 1]}`);
  if (out.size === 0 && words.length === 1) out.add(words[0]!);
  return out;
}

/** 两段文本的 Jaccard 相似度（0 到 1）：中文按字二元组，英文按词二元组。 */
export function similarity(a: string, b: string): number {
  const useWord = isMostlyLatin(a) && isMostlyLatin(b);
  const A = useWord ? wordBigrams(a) : charBigrams(a);
  const B = useWord ? wordBigrams(b) : charBigrams(b);
  if (A.size === 0 && B.size === 0) return 1;
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function formatFood(grains: number): string {
  const food = grains / 100;
  return Number.isInteger(food) ? String(food) : food.toFixed(2);
}

/** 从 Accept-Language 或单语言标签解析出 zh / en。 */
export function parseLang(raw: string | null | undefined, fallback: Lang = 'zh'): Lang {
  if (!raw || !raw.trim()) return fallback;
  const parts = raw
    .split(',')
    .map((segment) => {
      const [tagPart, ...params] = segment.trim().toLowerCase().split(';');
      const qParam = params.find((p) => p.trim().startsWith('q='));
      const q = qParam ? Number(qParam.trim().slice(2)) : 1;
      return { tag: (tagPart ?? '').trim(), q: Number.isFinite(q) ? q : 1 };
    })
    .filter((p) => p.tag.length > 0 && p.tag !== '*')
    .sort((a, b) => b.q - a.q);

  for (const { tag } of parts) {
    if (tag === 'zh' || tag.startsWith('zh-')) return 'zh';
    if (tag === 'en' || tag.startsWith('en-')) return 'en';
  }
  return parts.length > 0 ? 'en' : fallback;
}

/** 从模型输出里抠出 JSON 对象：去掉 <think> 段和 markdown 代码围栏，取第一个 { 到最后一个 }。 */
export function parseJsonLoose(text: string): unknown {
  let s = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1]!;
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('输出里没有 JSON 对象');
  return JSON.parse(s.slice(start, end + 1));
}
