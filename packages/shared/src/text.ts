// 文本工具：按字符（而不是 UTF-16 码元）计长度，以及用于去重的字二元组相似度。

export function charLen(s: string): number {
  return [...s].length;
}

function bigrams(s: string): Set<string> {
  const chars = [...s.replace(/\s+/g, '')];
  const out = new Set<string>();
  for (let i = 0; i < chars.length - 1; i++) out.add(chars[i]! + chars[i + 1]!);
  return out;
}

/** 两段文本的字二元组 Jaccard 相似度，0 到 1。 */
export function similarity(a: string, b: string): number {
  const A = bigrams(a);
  const B = bigrams(b);
  if (A.size === 0 && B.size === 0) return 1;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function formatFood(grains: number): string {
  const food = grains / 100;
  return Number.isInteger(food) ? String(food) : food.toFixed(2);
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
