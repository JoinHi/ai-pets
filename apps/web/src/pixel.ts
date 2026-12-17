// 浏览器端“一图两用”素材管线（PRD 3.4），全部在玩家本地用 Canvas 完成，不消耗服务器算力：
//   1. 32×32 像素摆件：裁剪 → 逐级降采样 → 可选去背景 → 量化到全服固定调色板 → 自动描边 → PNG
//   2. 详情图：长边 ≤1080px，WebP 压缩到 1MB 以内
// 另外提供没有图片时的程序化默认形象。

import { OUTLINE_COLOR, PALETTE, PALETTE_RGB, SPRITE_SIZE, hexToRgb, nearestPaletteIndex } from '@pets/shared';

const S = SPRITE_SIZE;

export function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('这张图片读不出来')); };
    img.src = url;
  });
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('图片编码失败'))), type, quality));
}

export interface PixelOptions {
  /** 从四角开始泛洪，把和背景相近的颜色抠成透明。适合纯色背景的照片或手绘。 */
  removeBackground: boolean;
  /** 裁剪区域占短边的比例（1 = 整个正方形）。 */
  zoom: number;
}

/** 生成 32×32 像素摆件，返回画布（用于预览）。 */
export function pixelate(img: HTMLImageElement, opts: PixelOptions): HTMLCanvasElement {
  // 居中裁成正方形
  const side = Math.min(img.naturalWidth, img.naturalHeight) * Math.min(1, Math.max(0.3, opts.zoom));
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;
  // 逐级减半降采样，每一步都做平滑，近似区域平均，比一步缩到 32 干净得多
  let size = 256;
  let src = canvas(size, size);
  let ctx = src.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  while (size > S) {
    const next = canvas(size / 2, size / 2);
    const nctx = next.getContext('2d')!;
    nctx.imageSmoothingQuality = 'high';
    nctx.drawImage(src, 0, 0, size / 2, size / 2);
    src = next;
    ctx = nctx;
    size /= 2;
  }
  const data = ctx.getImageData(0, 0, S, S);
  const px = data.data;
  const alpha = new Uint8Array(S * S).fill(1);

  if (opts.removeBackground) {
    const corners = [0, S - 1, S * (S - 1), S * S - 1].map((i) => [px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!]);
    const bg = corners.reduce((a, c) => [a[0]! + c[0]! / 4, a[1]! + c[1]! / 4, a[2]! + c[2]! / 4], [0, 0, 0]);
    const near = (i: number) => {
      const dr = px[i * 4]! - bg[0]!, dg = px[i * 4 + 1]! - bg[1]!, db = px[i * 4 + 2]! - bg[2]!;
      return dr * dr + dg * dg + db * db < 48 * 48;
    };
    const stack = [0, S - 1, S * (S - 1), S * S - 1];
    while (stack.length) {
      const i = stack.pop()!;
      if (!alpha[i] || !near(i)) continue;
      alpha[i] = 0;
      const x = i % S, y = Math.floor(i / S);
      if (x > 0) stack.push(i - 1);
      if (x < S - 1) stack.push(i + 1);
      if (y > 0) stack.push(i - S);
      if (y < S - 1) stack.push(i + S);
    }
  }

  // 量化到固定调色板
  for (let i = 0; i < S * S; i++) {
    if (!alpha[i] || px[i * 4 + 3]! < 128) { alpha[i] = 0; px[i * 4 + 3] = 0; continue; }
    const [r, g, b] = PALETTE_RGB[nearestPaletteIndex(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!)]!;
    px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = 255;
  }

  // 去背景后给外轮廓描一圈深色边
  if (opts.removeBackground) {
    const [or, og, ob] = hexToRgb(OUTLINE_COLOR);
    const edge: number[] = [];
    for (let i = 0; i < S * S; i++) {
      if (alpha[i]) continue;
      const x = i % S, y = Math.floor(i / S);
      const n = [x > 0 && alpha[i - 1], x < S - 1 && alpha[i + 1], y > 0 && alpha[i - S], y < S - 1 && alpha[i + S]];
      if (n.some(Boolean)) edge.push(i);
    }
    for (const i of edge) { px[i * 4] = or; px[i * 4 + 1] = og; px[i * 4 + 2] = ob; px[i * 4 + 3] = 255; }
  }

  const out = canvas(S, S);
  out.getContext('2d')!.putImageData(data, 0, 0);
  return out;
}

export const spriteToBlob = (c: HTMLCanvasElement) => toBlob(c, 'image/png');

/** 详情图：长边 ≤1080px，WebP，逐步降低质量直到 ≤1MB。 */
export async function compressDetail(img: HTMLImageElement): Promise<Blob> {
  const scale = Math.min(1, 1080 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = canvas(Math.round(img.naturalWidth * scale), Math.round(img.naturalHeight * scale));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  for (const q of [0.78, 0.65, 0.5, 0.35]) {
    const blob = await toBlob(c, 'image/webp', q);
    if (blob.size <= 1024 * 1024) return blob;
  }
  throw new Error('图片压缩后还是超过 1MB，换一张小一点的吧');
}

// ───── 程序化默认形象 ─────

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function rng(seed: number) {
  let t = seed;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const BODY_COLORS = [3, 4, 9, 10, 14, 15, 19, 20, 21, 24, 25, 27, 28, 30];
const cache = new Map<string, string>();

/** 根据 id 生成一个左右对称的小生物（宠物）或小物件（物品），同一个 id 永远得到同一张图。 */
export function defaultSprite(seed: string, kind: 'pet' | 'item'): string {
  const key = `${kind}:${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const rand = rng(hash(key));
  const grid = Array.from({ length: S }, () => new Array<string | null>(S).fill(null));
  const main = PALETTE[BODY_COLORS[Math.floor(rand() * BODY_COLORS.length)]!]!;
  const shade = PALETTE[BODY_COLORS[Math.floor(rand() * BODY_COLORS.length)]!]!;
  const cx = 16, cy = kind === 'pet' ? 18 : 17;
  const rx = kind === 'pet' ? 9 + rand() * 3 : 6 + rand() * 4;
  const ry = kind === 'pet' ? 9 + rand() * 3 : 6 + rand() * 4;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < 16; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      const d = kind === 'pet' ? dx * dx + dy * dy : Math.abs(dx) + Math.abs(dy);
      if (d < 1 - rand() * 0.12) {
        const c = y > cy + ry * 0.35 ? shade : main;
        grid[y]![x] = c;
        grid[y]![31 - x] = c;
      }
    }
  }
  if (kind === 'pet') {
    // 耳朵
    const earH = 2 + Math.floor(rand() * 4);
    const earX = 9 + Math.floor(rand() * 3);
    for (let i = 0; i < earH; i++) {
      for (const x of [earX, earX + 1]) {
        const y = Math.round(cy - ry) - i;
        if (y >= 0) { grid[y]![x] = main; grid[y]![31 - x] = main; }
      }
    }
    // 眼睛
    const ey = cy - 2 + Math.floor(rand() * 3);
    const ex = 11 + Math.floor(rand() * 2);
    for (const x of [ex, 31 - ex]) { grid[ey]![x] = PALETTE[0]!; grid[ey + 1]![x] = PALETTE[0]!; grid[ey]![x + (x < 16 ? 1 : -1)] = PALETTE[6]!; }
  } else {
    // 一道高光
    const hy = Math.round(cy - ry / 2);
    for (let x = 13; x < 16; x++) if (grid[hy]?.[x]) grid[hy]![x] = PALETTE[6]!;
  }
  // 描边
  const out = canvas(S, S);
  const ctx = out.getContext('2d')!;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (grid[y]![x]) continue;
      const n = [grid[y]![x - 1], grid[y]![x + 1], grid[y - 1]?.[x], grid[y + 1]?.[x]];
      if (n.some(Boolean)) { ctx.fillStyle = OUTLINE_COLOR; ctx.fillRect(x, y, 1, 1); }
    }
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const c = grid[y]![x];
      if (c) { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); }
    }
  }
  const url = out.toDataURL('image/png');
  cache.set(key, url);
  return url;
}

export function spriteUrl(entity: { pixel_icon_url: string | null }, id: string, kind: 'pet' | 'item'): string {
  return entity.pixel_icon_url ?? defaultSprite(id, kind);
}
