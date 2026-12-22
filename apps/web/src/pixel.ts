import { OUTLINE_COLOR, PALETTE, SPRITE_SIZE } from '@pets/shared';

const S = SPRITE_SIZE;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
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
