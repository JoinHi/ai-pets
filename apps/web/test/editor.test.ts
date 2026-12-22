import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLEAR } from '@pets/shared';
import {
  applyZoom,
  BASE_VIEW,
  blank,
  MAX_ZOOM,
  paint,
  pinchZoomFactor,
  shouldStartPinch,
  wheelZoomFactor,
} from '../src/components/pixel-studio/editor.ts';
test('镜像画笔插值、边缘裁切和橡皮', () => {
  const pixels = blank().pixels;
  paint(pixels, 'pen', { x: 0, y: 0 }, { x: 0, y: 31 }, 0, 3, true);
  assert.equal(pixels.filter((c) => c === 0).length, 128);
  paint(pixels, 'erase', { x: 1, y: 0 }, { x: 1, y: 31 }, 1, 1, true);
  assert.equal(pixels.filter((c) => c === 0).length, 64);
  assert.equal(pixels.length, 1024);
});
test('填充不会从行尾绕到下一行，移动不会修改原图', () => {
  const a = blank().pixels;
  paint(a, 'pen', { x: 15, y: 0 }, { x: 15, y: 31 }, 0, 1, false);
  const pt = { x: 0, y: 0 };
  paint(a, 'fill', pt, pt, 7, 1, false);
  assert.equal(a.filter((c) => c === 7).length, 15 * 32);
  const b = paint(a, 'move', pt, { x: 5, y: -2 }, 0, 1, false);
  assert.equal(b[0], CLEAR);
  assert.equal(b[20], 0);
  assert.equal(a[0], 7);
  assert.equal(b.filter((c) => c === 7).length, 15 * 30);
});
test('滚轮与双指缩放平滑且不误取消正在进行的笔画', () => {
  assert.equal(wheelZoomFactor(0, 0, false, 15), 1);
  assert.equal(wheelZoomFactor(5, 0, false, 20), 1);
  assert.equal(wheelZoomFactor(0.4, 0, false, 0), 1);
  const tinyTrackpad = wheelZoomFactor(-3, 0, false, 0);
  assert.ok(tinyTrackpad > 1 && tinyTrackpad < 1.01, `expected tiny trackpad delta to be gentle, got ${tinyTrackpad}`);
  const notch = wheelZoomFactor(-100, 0, false, 0);
  assert.ok(notch > 1.1 && notch <= 1.13, `expected mouse wheel notch to stay bounded, got ${notch}`);
  const pinchOut = wheelZoomFactor(40, 0, true, 0);
  assert.ok(pinchOut >= 0.88 && pinchOut < 1, `expected ctrlKey pinch to stay bounded, got ${pinchOut}`);

  assert.equal(pinchZoomFactor(10, 40), 1);
  assert.equal(pinchZoomFactor(40, 10), 1);
  const gentlePinch = pinchZoomFactor(100, 120);
  assert.ok(gentlePinch > 1 && gentlePinch <= 1.08, `expected damped pinch, got ${gentlePinch}`);

  assert.equal(shouldStartPinch(null, 1000), true);
  assert.equal(shouldStartPinch({ moved: false, startedAt: 900 }, 1000), true);
  assert.equal(shouldStartPinch({ moved: true, startedAt: 950 }, 1000), false);
  assert.equal(shouldStartPinch({ moved: false, startedAt: 700 }, 1000), false);

  const box = { left: 0, top: 0, width: 320, height: 320 };
  const zoomed = applyZoom(BASE_VIEW, box, 10, { x: 160, y: 160 });
  assert.equal(zoomed.scale, MAX_ZOOM);
  const back = applyZoom({ x: 40, y: -30, scale: 1.05 }, box, 0.9, { x: 160, y: 160 });
  assert.deepEqual(back, BASE_VIEW);
});
