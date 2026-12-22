import { CLEAR, PALETTE, nearestPaletteIndex, type Drawing } from '@pets/shared';

export const blank = (): Drawing => ({ source: 'hand', pixels: Array(1024).fill(CLEAR) });
export type Point = { x: number; y: number };
export type Tool = 'pen' | 'erase' | 'fill' | 'pick' | 'move';
export type View = { x: number; y: number; scale: number };
export const BASE_VIEW: View = { x: 0, y: 0, scale: 1 };
export const MAX_ZOOM = 6;
export const PINCH_WINDOW_MS = 220;
export const PINCH_DEADZONE_PX = 14;
export const PAN_DEADZONE_PX = 8;
export const MIN_PINCH_DIST_PX = 24;

export function clampView(v: View, boardSize: number): View {
  const scale = Math.min(MAX_ZOOM, Math.max(1, v.scale));
  if (scale <= 1.01) return BASE_VIEW;
  const bound = (boardSize * (scale - 1)) / 2;
  return {
    scale,
    x: Math.max(-bound, Math.min(bound, v.x)),
    y: Math.max(-bound, Math.min(bound, v.y)),
  };
}

export function applyZoom(
  v: View,
  box: { left: number; top: number; width: number; height: number },
  factor: number,
  anchor: Point,
  dx = 0,
  dy = 0,
): View {
  const scale = Math.min(MAX_ZOOM, Math.max(1, v.scale * factor));
  if (scale <= 1.01) return BASE_VIEW;
  const ax = anchor.x - box.left - box.width / 2;
  const ay = anchor.y - box.top - box.height / 2;
  const ratio = scale / v.scale;
  return clampView(
    {
      scale,
      x: ax + (v.x - ax) * ratio + dx,
      y: ay + (v.y - ay) * ratio + dy,
    },
    box.width,
  );
}

/** Proportional, gentle wheel zoom; returns 1 for zero/horizontal/noise deltas. */
export function wheelZoomFactor(deltaY: number, deltaMode: number, ctrlKey: boolean, deltaX = 0): number {
  if (!deltaY) return 1;
  if (!ctrlKey && Math.abs(deltaX) > Math.abs(deltaY)) return 1;
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 100 : deltaY;
  if (Math.abs(px) < 1) return 1;
  const clamped = ctrlKey ? Math.max(-30, Math.min(30, px)) : Math.max(-100, Math.min(100, px));
  const rate = ctrlKey ? 0.005 : 0.0012;
  return Math.max(0.88, Math.min(1.13, Math.exp(-clamped * rate)));
}

/** Damped 2-finger pinch factor with minimum separation floor. */
export function pinchZoomFactor(prevDist: number, nextDist: number): number {
  if (prevDist < MIN_PINCH_DIST_PX || nextDist < MIN_PINCH_DIST_PX) return 1;
  const damped = Math.pow(nextDist / prevDist, 0.65);
  return Math.max(0.92, Math.min(1.08, damped));
}

/** Only treat a 2nd finger as pinch-zoom if no real stroke is already underway. */
export function shouldStartPinch(stroke: { moved: boolean; startedAt: number } | null, now: number): boolean {
  if (!stroke) return true;
  return !stroke.moved && now - stroke.startedAt < PINCH_WINDOW_MS;
}

export const inBounds = ({ x, y }: Point) => x >= 0 && x < 32 && y >= 0 && y < 32;
export function drawPixels(canvas: HTMLCanvasElement, pixels: number[]) {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 32, 32);
  pixels.forEach((c, i) => {
    if (c !== CLEAR) {
      ctx.fillStyle = PALETTE[c]!;
      ctx.fillRect(i % 32, i >> 5, 1, 1);
    }
  });
}
export function thumbnail(pixels: number[]) {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  drawPixels(c, pixels);
  return c.toDataURL();
}
export async function readSprite(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, 32, 32);
  const rgba = ctx.getImageData(0, 0, 32, 32).data;
  return Array.from({ length: 1024 }, (_, i) =>
    rgba[i * 4 + 3] < 128 ? CLEAR : nearestPaletteIndex(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]),
  );
}
function fill(a: number[], i: number, c: number) {
  const old = a[i];
  if (old === c) return;
  const q = [i];
  while (q.length) {
    const j = q.pop()!;
    if (a[j] !== old) continue;
    a[j] = c;
    if (j % 32) q.push(j - 1);
    if (j % 32 < 31) q.push(j + 1);
    if (j >= 32) q.push(j - 32);
    if (j < 992) q.push(j + 32);
  }
}
export function paint(
  a: number[],
  tool: Tool,
  from: Point,
  to: Point,
  color: number,
  size: number,
  mirror: boolean,
) {
  if (tool === 'move') {
    const moved = blank().pixels;
    a.forEach((c, i) => {
      const x = (i % 32) + to.x - from.x,
        y = (i >> 5) + to.y - from.y;
      if (inBounds({ x, y })) moved[32 * y + x] = c;
    });
    return moved;
  }
  if (tool === 'fill') {
    if (inBounds(to)) {
      fill(a, to.y * 32 + to.x, color);
      if (mirror) fill(a, to.y * 32 + 31 - to.x, color);
    }
    return a;
  }
  const dx = to.x - from.x,
    dy = to.y - from.y,
    n = Math.max(1, Math.abs(dx), Math.abs(dy));
  for (let k = 0; k <= n; k++)
    for (let i = 0; i < size; i++)
      for (let j = 0; j < size; j++) {
        const x = from.x + Math.round((dx * k) / n) + i - (size >> 1),
          y = from.y + Math.round((dy * k) / n) + j - (size >> 1);
        if (!inBounds({ x, y })) continue;
        const c = tool === 'erase' ? CLEAR : color;
        a[32 * y + x] = c;
        if (mirror) a[32 * y + 31 - x] = c;
      }
  return a;
}
