import { crc32, deflateSync } from 'node:zlib';
import { z } from 'zod';
import { CLEAR, PALETTE_RGB, SPRITE_SIZE as S } from '@pets/shared';

const color = z.union([z.int().min(0).max(31), z.literal(CLEAR)]);
export const drawing = z.strictObject({
  pixels: z
    .array(color)
    .length(S * S)
    .refine((a) => a.some((c) => c !== CLEAR)),
  source: z.enum(['hand', 'ai', 'mixed', 'default']),
});

// Two bounded formats for text-only helpers. The renderer never evaluates model code.
const coord = z
  .int()
  .min(0)
  .max(S - 1);
const shape = z.tuple([z.enum(['rect', 'oval', 'line']), color, coord, coord, coord, coord]);
const grid = z.array(z.string().regex(/^[0-9A-V.]{32}$/)).length(S);
const candidate = z
  .union([grid, z.array(shape).min(1).max(128)])
  .transform((parts) => {
    if (typeof parts[0] === 'string') {
      return [...parts.join('')].map((c) => (c === '.' ? CLEAR : parseInt(c, 36)));
    }
    const out = Array<number>(S * S).fill(CLEAR);
    for (const [op, c, x, y, u, v] of parts as z.infer<typeof shape>[]) {
      const w = Math.abs(u - x),
        h = Math.abs(v - y);
      if (op === 'line') {
        const steps = Math.max(w, h, 1);
        for (let i = 0; i <= steps; i++)
          out[Math.round(y + ((v - y) * i) / steps) * S + Math.round(x + ((u - x) * i) / steps)] = c;
        continue;
      }
      for (let j = Math.min(y, v); j <= Math.max(y, v); j++) {
        for (let i = Math.min(x, u); i <= Math.max(x, u); i++) {
          if (op === 'rect' || ((2 * i - x - u) / (w + 1)) ** 2 + ((2 * j - y - v) / (h + 1)) ** 2 <= 1)
            out[j * S + i] = c;
        }
      }
    }
    return out;
  })
  .superRefine((a, ctx) => {
    const ink = a.filter((c) => c !== CLEAR);
    if (ink.length < 32) {
      ctx.addIssue({ code: 'custom', message: `非透明像素过少（当前 ${ink.length}，至少 32 个）` });
    } else if (ink.length > 900) {
      ctx.addIssue({ code: 'custom', message: `非透明像素过多（当前 ${ink.length}，最多 900 个，需保留透明底）` });
    }
    if (new Set(ink).size < 2) {
      ctx.addIssue({ code: 'custom', message: '至少需要使用 2 种不同颜色' });
    }
  });
export const artOutput = z
  .strictObject({ designs: z.tuple([candidate, candidate]) })
  .refine(({ designs: [a, b] }) => a.filter((c, i) => c !== b[i]).length >= 8, {
    message: '两张设计稿至少需要 8 个像素不同',
  });

export function parseArtOutput(raw: unknown): { ok: true; designs: [number[], number[]] } | { ok: false; reasons: string[] } {
  const parsed = artOutput.safeParse(raw);
  if (parsed.success) return { ok: true, designs: parsed.data.designs };
  const reasons: string[] = [];
  for (const issue of parsed.error.issues) {
    const label = issue.path[0] === 'designs' && typeof issue.path[1] === 'number'
      ? `设计 ${issue.path[1] + 1}`
      : issue.path.join('.');
    const msg = label ? `${label}：${issue.message}` : issue.message;
    if (!reasons.includes(msg)) reasons.push(msg);
    if (reasons.length >= 4) break;
  }
  return {
    ok: false,
    reasons: reasons.length ? reasons : ['output 必须是 {"designs":[A,B]}，包含两张合法的 32×32 设计稿'],
  };
}

// Fixed-size, indexed PNG. Palette slot 32 is transparent.
function chunk(type: string, data: Buffer) {
  const buf = Buffer.alloc(12 + data.length);
  buf.writeUInt32BE(data.length);
  buf.write(type, 4);
  data.copy(buf, 8);
  buf.writeUInt32BE(crc32(buf.subarray(4, -4)), buf.length - 4);
  return buf;
}
export function artPng(pixels: number[]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(S);
  header.writeUInt32BE(S, 4);
  header[8] = 8;
  header[9] = 3;
  const rows = Buffer.alloc(S * (S + 1));
  pixels.forEach((c, i) => {
    rows[i + 1 + Math.floor(i / S)] = c === CLEAR ? 32 : c;
  });
  const alpha = Buffer.alloc(33, 255);
  alpha[32] = 0;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('PLTE', Buffer.from([...PALETTE_RGB.flat(), 0, 0, 0])),
    chunk('tRNS', alpha),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
