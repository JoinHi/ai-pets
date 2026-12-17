// 星布谷地风小星球居所微缩舞台：
// 保留 320×240 逻辑坐标与 16px 吸附网格，升级为奶油童话木屋微缩景观。
// 支持直接拖拽摆放（拖动/布置模式显隐吸附网格）、轻点摆件看图鉴、轻点宠物冒泡互动。

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ROOM_GRID, ROOM_HEIGHT, ROOM_WIDTH, SPRITE_SIZE } from '@pets/shared';
import { api, type Room } from '../api.ts';
import { spriteUrl } from '../pixel.ts';
import { Icon } from './Icon.tsx';

interface Placed {
  kind: 'pet' | 'item';
  id: string;
  x: number;
  y: number;
  z: number;
  src: string;
  label: string;
  treasured?: boolean;
}

function useStageScale() {
  const [scale, setScale] = useState(2);
  useLayoutEffect(() => {
    const update = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const narrow = vw <= 820;
      const availW = narrow ? vw - 44 : Math.min(vw - 240, 1020);
      const availH = narrow ? vh - 290 : vh - 210;
      const fit = Math.min(availW / ROOM_WIDTH, availH / ROOM_HEIGHT);
      if (!narrow && fit >= 2) {
        setScale(Math.min(3, Math.floor(fit * 2) / 2)); // 2 / 2.5 / 3 倍，既大又清晰
      } else {
        setScale(Math.max(0.88, Math.min(2.4, fit)));
      }
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return scale;
}

const clamp = (v: number, max: number) => Math.max(0, Math.min(max - SPRITE_SIZE, v));
const snap = (v: number) => Math.round(v / ROOM_GRID) * ROOM_GRID;

export function RoomView({
  room,
  decorateMode,
  onOpenItem,
  onOpenPet,
  onOpenOuting,
  onMoved,
}: {
  room: Room;
  decorateMode: boolean;
  onOpenItem: (id: string) => void;
  onOpenPet: () => void;
  onOpenOuting: () => void;
  onMoved: () => void;
}) {
  const roomRef = useRef<HTMLDivElement>(null);
  const scale = useStageScale();
  const [placed, setPlaced] = useState<Placed[]>([]);
  const drag = useRef<{ id: string; dx: number; dy: number; startX: number; startY: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [petBubble, setPetBubble] = useState(false);
  const [hearts, setHearts] = useState<number[]>([]);

  useEffect(() => {
    if (drag.current) return;
    const list: Placed[] = [];
    const pet = room.pet;
    if (pet && pet.status === 'home' && pet.placement) {
      list.push({
        kind: 'pet',
        id: pet.pet_id,
        x: pet.placement.pos_x,
        y: pet.placement.pos_y,
        z: pet.placement.z_index,
        src: spriteUrl(pet, pet.pet_id, 'pet'),
        label: pet.name,
      });
    }
    for (const it of room.items) {
      if (it.status !== 'room' || it.pos_x === null || it.pos_y === null) continue;
      list.push({
        kind: 'item',
        id: it.item_id,
        x: it.pos_x,
        y: it.pos_y,
        z: it.z_index ?? 0,
        src: spriteUrl(it, it.item_id, 'item'),
        label: it.name,
        treasured: Boolean(it.is_treasured),
      });
    }
    setPlaced(list);
  }, [room]);

  function toLogical(e: React.PointerEvent) {
    const rect = roomRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  }

  function down(e: React.PointerEvent, p: Placed) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toLogical(e);
    drag.current = { id: p.id, dx: pt.x - p.x, dy: pt.y - p.y, startX: e.clientX, startY: e.clientY, moved: false };
    const top = Math.max(0, ...placed.map((q) => q.z)) + 1;
    setPlaced((ps) => ps.map((q) => (q.id === p.id ? { ...q, z: top } : q)));
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
    d.moved = true;
    setPetBubble(false);
    setDragging(d.id);
    const pt = toLogical(e);
    setPlaced((ps) =>
      ps.map((q) => (q.id === d.id ? { ...q, x: clamp(pt.x - d.dx, ROOM_WIDTH), y: clamp(pt.y - d.dy, ROOM_HEIGHT) } : q)),
    );
  }

  async function up(p: Placed) {
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    if (!d) return;
    if (!d.moved) {
      if (p.kind === 'item') onOpenItem(p.id);
      else setPetBubble((v) => !v);
      return;
    }
    const cur = placed.find((q) => q.id === p.id)!;
    const x = clamp(snap(cur.x), ROOM_WIDTH);
    const y = clamp(snap(cur.y), ROOM_HEIGHT);
    setPlaced((ps) => ps.map((q) => (q.id === p.id ? { ...q, x, y } : q)));
    await api.put('/api/room/placements', {
      placements: [{ ref_kind: p.kind, ref_id: p.id, pos_x: x, pos_y: y, z_index: cur.z }],
    });
    onMoved();
  }

  function patPet(e: React.MouseEvent) {
    e.stopPropagation();
    const id = Date.now() + Math.random();
    setHearts((h) => [...h.slice(-4), id]);
    setTimeout(() => setHearts((h) => h.filter((x) => x !== id)), 1100);
  }

  const out = room.outing;
  const pet = room.pet;
  const petName = pet?.name ?? '宠物';
  const showGrid = decorateMode || Boolean(dragging);
  const progressPct = out?.progress?.total ? Math.round((out.progress.done / out.progress.total) * 100) : 0;
  const journeyTitle = !out
    ? null
    : out.status === 'waiting'
      ? `${petName}正在星海街角溜达`
      : out.progress?.encounter_status === 'done'
        ? `${petName}正在回家的路上`
        : `${petName}触发了奇遇！`;
  const journeySub = !out
    ? null
    : out.status === 'waiting'
      ? '等待撞见另一只小伙伴 · 点此查看详情'
      : out.progress?.encounter_status === 'done'
        ? '故事写好啦 · 点此查看预计到家时间'
        : `故事撰写中 ${out.progress?.done ?? 0} / ${out.progress?.total ?? '?'} 道工序 · 点此围观进度`;

  return (
    <div className="diorama-wrap">
      <div className="cottage-roof">
        <span className="roof-star"><Icon name="sparkle" size={14} /></span>
        <span>{pet ? `${pet.name}的小星球木屋` : '小星球木屋'}</span>
        <span className="roof-star"><Icon name="sparkle" size={14} /></span>
      </div>

      <div className={decorateMode ? 'room-frame decorate-on' : 'room-frame'}>
        <div
          ref={roomRef}
          className="room"
          style={{ width: ROOM_WIDTH * scale, height: ROOM_HEIGHT * scale }}
          onClick={() => setPetBubble(false)}
        >
          <div className="room-floor" />
          <div className="room-rug" />

          {/* 屋顶柔和彩旗装饰 */}
          <svg className="room-garland" viewBox="0 0 320 42" preserveAspectRatio="none" aria-hidden>
            <path d="M0 6 Q 80 26 160 12 Q 240 26 320 6" fill="none" stroke="#d9c19c" strokeWidth="1.5" />
            <polygon points="36,14 48,16 41,28" fill="#ffd97d" />
            <polygon points="74,17 86,17 80,29" fill="#f7a8ad" />
            <polygon points="112,15 124,14 119,26" fill="#9bd8b2" />
            <polygon points="196,14 208,15 201,26" fill="#9cd4f5" />
            <polygon points="234,17 246,17 240,29" fill="#c7bbf7" />
            <polygon points="272,16 284,14 279,28" fill="#ffd97d" />
          </svg>

          {/* 拱形观星窗 + 窗光 */}
          <div
            className="room-sunbeam"
            style={{
              left: 108 * scale,
              top: 72 * scale,
              width: 104 * scale,
              height: 118 * scale,
            }}
          />
          <div
            className="room-window"
            style={{
              left: 118 * scale,
              top: 18 * scale,
              width: 84 * scale,
              height: 58 * scale,
              borderWidth: Math.max(3, 3.5 * scale),
            }}
          >
            <div className="room-window-stars" />
          </div>

          {/* 布置吸附网格 */}
          <div
            className={showGrid ? 'room-grid-overlay visible' : 'room-grid-overlay'}
            style={{ backgroundSize: `${ROOM_GRID * scale}px ${ROOM_GRID * scale}px` }}
          />

          {/* 宠物与摆件 */}
          {[...placed]
            .sort((a, b) => a.z - b.z)
            .map((p) => {
              const isDragging = dragging === p.id;
              const isPet = p.kind === 'pet';
              const bubbleAlign = p.x < 72 ? ' align-left' : p.x > ROOM_WIDTH - 104 ? ' align-right' : '';
              return (
                <div
                  key={p.id}
                  className={`sprite-wrap ${p.kind}${isDragging ? ' dragging' : ''}${isPet && petBubble ? ' selected' : ''}`}
                  style={{
                    left: p.x * scale,
                    top: p.y * scale,
                    width: SPRITE_SIZE * scale,
                    height: SPRITE_SIZE * scale,
                    zIndex: isPet && petBubble ? 600 : p.z,
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{ position: 'relative', width: '100%', height: '100%' }}
                    onPointerDown={(e) => down(e, p)}
                    onPointerMove={move}
                    onPointerUp={() => void up(p)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (p.kind === 'item') onOpenItem(p.id);
                        else setPetBubble((v) => !v);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={isPet ? `${p.label}（点击互动，拖动换位）` : `${p.label}（点击查看来历，拖动换位）`}
                  >
                    <span className="sprite-shadow" />
                    <img src={p.src} alt={p.label} draggable={false} className="sprite-img px" />
                    {p.treasured && (
                      <span className="sprite-treasure-dot" title="已珍藏">★</span>
                    )}
                    {!(isPet && petBubble) && <span className="sprite-tag">{p.label}</span>}
                  </div>

                  {isPet && hearts.map((id) => (
                    <span key={id} className="pet-heart-float" aria-hidden>♥</span>
                  ))}

                  {isPet && petBubble && pet && (
                    <div className={`pet-bubble${bubbleAlign}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
                      <div>“{pet.catchphrase}”</div>
                      <div className="pet-bubble-actions">
                        <button type="button" className="btn coral xs" onClick={patPet}>
                          <Icon name="heart" size={13} /> 摸摸头
                        </button>
                        <button
                          type="button"
                          className="btn ghost xs"
                          onClick={() => { setPetBubble(false); onOpenPet(); }}
                        >
                          档案
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

          {/* 宠物出门时的居所内星海胶囊卡 */}
          {out && journeyTitle && (
            <button type="button" className="room-journey-card" onClick={onOpenOuting}>
              <div className="journey-title">
                <Icon name="compass" size={16} />
                <span>{journeyTitle}</span>
              </div>
              <div className="journey-sub">{journeySub}</div>
              {out.status === 'in_encounter' && out.progress && (
                <div className="progress" style={{ height: 9, margin: '8px 0 0' }}>
                  <div style={{ width: `${progressPct}%` }} />
                </div>
              )}
            </button>
          )}
        </div>
      </div>

      <div className={decorateMode ? 'decorate-pill active' : 'decorate-pill'}>
        <Icon name={decorateMode ? 'grid' : 'sparkle'} size={14} />
        <span>
          {decorateMode
            ? '布置模式已开启：拖动宠物或摆件自动对齐 16px 网格'
            : '拖动摆件布置小家 · 轻点摆件看流浪史 · 轻点宠物打招呼'}
        </span>
      </div>
    </div>
  );
}
