import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { CLEAR } from '@pets/shared';
import {
  applyZoom,
  BASE_VIEW,
  clampView,
  drawPixels,
  inBounds,
  paint,
  PAN_DEADZONE_PX,
  PINCH_DEADZONE_PX,
  pinchZoomFactor,
  shouldStartPinch,
  wheelZoomFactor,
  type Point,
  type Tool,
  type View,
} from './editor.ts';
import { useI18n } from '../../i18n.tsx';

type ActiveStroke = {
  id: number;
  start: Point;
  last: Point;
  origin: Point;
  startedAt: number;
  moved: boolean;
  data: number[];
};

type PinchState = {
  startDist: number;
  prevDist: number;
  startMid: Point;
  prevMid: Point;
  active: boolean;
};

type PanState = {
  id: number;
  last: Point;
};

export function PixelCanvas({
  pixels,
  commit,
  tool,
  color,
  size,
  mirror,
  grid,
  pick,
}: {
  pixels: number[];
  commit: (a: number[]) => void;
  tool: Tool;
  color: number;
  size: number;
  mirror: boolean;
  grid: boolean;
  pick: (c: number) => void;
}) {
  const { p } = useI18n();
  const board = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, Point>()).current;
  const stroke = useRef<ActiveStroke | null>(null);
  const pinch = useRef<PinchState | null>(null);
  const pan = useRef<PanState | null>(null);
  const pixelsRef = useRef(pixels);
  const commitRef = useRef(commit);
  pixelsRef.current = pixels;
  commitRef.current = commit;
  const [view, setView] = useState<View>(BASE_VIEW);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => drawPixels(canvas.current!, pixels), [pixels]);

  // Non-passive wheel listener: prevent dialog scroll, ignore while drawing, use gentle proportional zoom.
  useEffect(() => {
    const el = board.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (stroke.current || pinch.current || pan.current) return;
      const factor = wheelZoomFactor(e.deltaY, e.deltaMode, e.ctrlKey, e.deltaX);
      if (factor === 1) return;
      const box = el.getBoundingClientRect();
      setView((v) => applyZoom(v, box, factor, { x: e.clientX, y: e.clientY }));
    };
    const resetTransient = () => {
      pointers.clear();
      pinch.current = null;
      pan.current = null;
      const s = stroke.current;
      if (s) {
        stroke.current = null;
        if (s.moved) commitRef.current(s.data);
        else drawPixels(canvas.current!, pixelsRef.current);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('blur', resetTransient);
    document.addEventListener('visibilitychange', resetTransient);
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('blur', resetTransient);
      document.removeEventListener('visibilitychange', resetTransient);
    };
  }, [pointers]);

  const xy = (e: { clientX: number; clientY: number }): Point => ({ x: e.clientX, y: e.clientY });

  function cell(e: PointerEvent): Point {
    const box = canvas.current!.getBoundingClientRect();
    return {
      x: Math.floor(((e.clientX - box.left) * 32) / box.width),
      y: Math.floor(((e.clientY - box.top) * 32) / box.height),
    };
  }

  function stepZoom(factor: number) {
    const el = board.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    setView((v) => applyZoom(v, box, factor, { x: box.left + box.width / 2, y: box.top + box.height / 2 }));
  }

  function down(e: PointerEvent<HTMLDivElement>) {
    const isMouse = e.pointerType === 'mouse';
    if (isMouse && e.button !== 0 && e.button !== 1) return;
    const pos = xy(e);

    // Desktop pan with middle mouse button or Alt+drag when zoomed in.
    if (isMouse && (e.button === 1 || (e.button === 0 && e.altKey && viewRef.current.scale > 1))) {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      pan.current = { id: e.pointerId, last: pos };
      return;
    }

    // Mouse only ever has one physical pointer: clear any stale entries so single-click dragging can never trigger pinch.
    if (isMouse) {
      pointers.clear();
      pinch.current = null;
    }

    // If a real drawing stroke is already in progress, ignore accidental stray/palm touches instead of cancelling it.
    if (!isMouse && stroke.current && !shouldStartPinch(stroke.current, Date.now())) {
      return;
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    pointers.set(e.pointerId, pos);

    if (!isMouse && pointers.size >= 2) {
      if (pointers.size === 2 && shouldStartPinch(stroke.current, Date.now())) {
        if (stroke.current) {
          stroke.current = null;
          drawPixels(canvas.current!, pixels);
        }
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        pinch.current = { startDist: dist, prevDist: dist, startMid: mid, prevMid: mid, active: false };
      }
      return;
    }

    const pt = cell(e);
    if (!inBounds(pt)) return;
    if (tool === 'pick') {
      const c = pixels[pt.y * 32 + pt.x];
      if (c !== CLEAR) pick(c);
      return;
    }
    const data = paint([...pixels], tool, pt, pt, color, size, mirror);
    stroke.current = {
      id: e.pointerId,
      start: pt,
      last: pt,
      origin: pos,
      startedAt: Date.now(),
      moved: false,
      data,
    };
    drawPixels(canvas.current!, data);
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const pos = xy(e);

    if (pan.current && pan.current.id === e.pointerId) {
      if (e.pointerType === 'mouse' && (e.buttons & 5) === 0) {
        pan.current = null;
        return;
      }
      const dx = pos.x - pan.current.last.x;
      const dy = pos.y - pan.current.last.y;
      pan.current.last = pos;
      const box = e.currentTarget.getBoundingClientRect();
      setView((v) => clampView({ scale: v.scale, x: v.x + dx, y: v.y + dy }, box.width));
      return;
    }

    if (!pointers.has(e.pointerId)) return;

    // Guard against stale mouse pointer if button was released outside window.
    if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
      pointers.delete(e.pointerId);
      const s = stroke.current;
      if (s && s.id === e.pointerId) {
        stroke.current = null;
        commit(s.data);
      }
      return;
    }

    pointers.set(e.pointerId, pos);

    if (pinch.current && pointers.size >= 2) {
      const [c, d] = [...pointers.values()];
      const dist = Math.hypot(c.x - d.x, c.y - d.y);
      const mid = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 };
      const pState = pinch.current;
      if (!pState.active) {
        const spreadDelta = Math.abs(dist - pState.startDist);
        const panDelta = Math.hypot(mid.x - pState.startMid.x, mid.y - pState.startMid.y);
        if (spreadDelta < PINCH_DEADZONE_PX && (viewRef.current.scale <= 1 || panDelta < PAN_DEADZONE_PX)) {
          return;
        }
        pState.active = true;
        pState.prevDist = dist;
        pState.prevMid = mid;
        return;
      }
      const factor = pinchZoomFactor(pState.prevDist, dist);
      const dx = mid.x - pState.prevMid.x;
      const dy = mid.y - pState.prevMid.y;
      const anchor = pState.prevMid;
      pState.prevDist = dist;
      pState.prevMid = mid;
      const box = e.currentTarget.getBoundingClientRect();
      setView((v) => applyZoom(v, box, factor, anchor, dx, dy));
      return;
    }

    const s = stroke.current;
    if (!s || s.id !== e.pointerId || tool === 'fill') return;
    const pt = cell(e);
    if (!s.moved && (pt.x !== s.start.x || pt.y !== s.start.y || Math.hypot(pos.x - s.origin.x, pos.y - s.origin.y) >= 10)) {
      s.moved = true;
    }
    s.data = paint(
      tool === 'move' ? pixels : s.data,
      tool,
      tool === 'move' ? s.start : s.last,
      pt,
      color,
      size,
      mirror,
    );
    s.last = pt;
    drawPixels(canvas.current!, s.data);
  }

  function end(e: PointerEvent) {
    if (pan.current && pan.current.id === e.pointerId) {
      pan.current = null;
      return;
    }
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch.current = null;
    const s = stroke.current;
    if (s && s.id === e.pointerId) {
      stroke.current = null;
      // Commit on pointerup, or if capture was lost/cancelled after the user had already dragged a stroke.
      if (e.type === 'pointerup' || s.moved) commit(s.data);
      else drawPixels(canvas.current!, pixels);
    }
  }

  return (
    <div
      ref={board}
      className="ps-board"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <div
        className={'ps-layer' + (grid ? ' grid-on' : '')}
        style={{ transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')' }}
      >
        <canvas className="px" ref={canvas} width={32} height={32} aria-label={p('像素画布', 'Pixel canvas')} />
      </div>
      {view.scale > 1 && (
        <div className="ps-zoom" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" aria-label={p('缩小', 'Zoom out')} onClick={() => stepZoom(0.8)}>
            −
          </button>
          <button type="button" aria-label={p('重置缩放', 'Reset zoom')} onClick={() => setView(BASE_VIEW)}>
            1×
          </button>
          <button type="button" aria-label={p('放大', 'Zoom in')} onClick={() => stepZoom(1.25)}>
            +
          </button>
        </div>
      )}
    </div>
  );
}
