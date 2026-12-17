// 全服统一的 32 色固定调色板。所有像素摆件都量化到这套颜色，房间画风才能统一。
// 第一个颜色是描边色。

export const PALETTE: readonly string[] = [
  '#1a1423', '#3b2a3f', '#6b4a5e', '#a3707a', '#e0a899', '#f6e2c8', '#ffffff',
  '#2b3a55', '#3d5a80', '#5c8ebf', '#98c1d9', '#d4ecf2',
  '#1f4d3a', '#2e7d4f', '#5bb36a', '#a6d96a', '#e3f2a0',
  '#5a2e1f', '#8f4a2a', '#c9753d', '#eeae5c', '#ffd98a',
  '#6e1f2f', '#b23a48', '#e8636b', '#ff9fae',
  '#3c2a6b', '#6c4ab6', '#a98be8',
  '#4a4a4a', '#8a8a8a', '#c8c8c8',
];

export const OUTLINE_COLOR = PALETTE[0]!;

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const PALETTE_RGB: readonly [number, number, number][] = PALETTE.map(hexToRgb);

/** 加权的“红均值”色差，比纯欧氏距离更接近人眼感受。 */
export function nearestPaletteIndex(r: number, g: number, b: number): number {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < PALETTE_RGB.length; i++) {
    const [pr, pg, pb] = PALETTE_RGB[i]!;
    const rm = (r + pr) / 2;
    const dr = r - pr, dg = g - pg, db = b - pb;
    const d = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return best;
}
