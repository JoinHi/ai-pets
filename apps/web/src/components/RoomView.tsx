// 小木屋居所微缩舞台：480×240 逻辑坐标与 16px 吸附网格。
// 平时拖动是左右看房间，布置模式下才会搬动摆件。

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MAX_ITEM_SIZE, snapRoom, ROOM_GRID, ROOM_HEIGHT, ROOM_WIDTH, SPRITE_SIZE } from '@pets/shared';
import { api, type Item, type Outing, type Pet, type Room } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { spriteUrl } from '../pixel.ts';
import { Icon } from './Icon.tsx';

export interface RoomStageData {
  pet: (Omit<Pet, 'hidden_obsession'> & { hidden_obsession?: string }) | null;
  items: Item[];
  outing: Pick<Outing, 'status' | 'mode'> & Partial<Outing> | null;
}

interface Placed {
  kind: 'pet' | 'item';
  id: string;
  x: number;
  y: number;
  z: number;
  src: string;
  label: string;
  size: number;
  treasured?: boolean;
}

/** 横放的手机：高度很矮，与 styles.css 第 15 节的横屏媒体查询保持一致。 */
const LANDSCAPE_PHONE = '(orientation: landscape) and (max-height: 500px) and (min-width: 560px)';

function fitScale(compact: boolean) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (compact) {
    // 弹窗里的小房间：窄屏宁可左右拖动，也不把摆件缩得看不清。
    const byHeight = Math.min(vh * 0.42, 360) / ROOM_HEIGHT;
    const byWidth = Math.max(1.1, Math.min(vw - 88, 720) / ROOM_WIDTH);
    return Math.max(0.85, Math.min(byWidth, byHeight));
  }
  if (window.matchMedia(LANDSCAPE_PHONE).matches) return vh / ROOM_HEIGHT;
  if (vw <= 820) {
    const byWidth = Math.max(2, vw / ROOM_WIDTH);
    return Math.max(1, Math.min(byWidth, (vh - 290) / ROOM_HEIGHT));
  }
  const fit = Math.min(Math.min(vw - 240, 1440) / ROOM_WIDTH, (vh - 210) / ROOM_HEIGHT);
  return fit >= 2 ? Math.min(3, Math.floor(fit * 2) / 2) : Math.max(1, fit);
}

function useStageScale(compact: boolean) {
  const [stage, setStage] = useState(() => ({ scale: fitScale(compact), vw: window.innerWidth }));
  useLayoutEffect(() => {
    const update = () => {
      const next = { scale: fitScale(compact), vw: window.innerWidth };
      setStage((old) => (old.scale === next.scale && old.vw === next.vw ? old : next));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [compact]);
  return stage;
}

const corners = ['nw', 'ne', 'sw', 'se'] as const;
type Corner = typeof corners[number];
interface Gesture {
  initial: Placed;
  pointer: number;
  startX: number;
  startY: number;
  startScroll: number;
  lastX: number;
  lastY: number;
  corner?: Corner;
  target?: Placed;
}

function resize(pl: Placed, corner: Corner, dx: number, dy: number) {
  const sx = corner.endsWith('w') ? -1 : 1;
  const sy = corner.startsWith('n') ? -1 : 1;
  const limit = Math.min(MAX_ITEM_SIZE, sx < 0 ? pl.x + pl.size : ROOM_WIDTH - pl.x,
    sy < 0 ? pl.y + pl.size : ROOM_HEIGHT - pl.y);
  const side = pl.size + (dx * sx + dy * sy) / 2;
  const size = Math.max(ROOM_GRID, Math.min(limit, Math.round(side / ROOM_GRID) * ROOM_GRID));
  return { ...pl, size, x: pl.x + (sx < 0 ? pl.size - size : 0), y: pl.y + (sy < 0 ? pl.size - size : 0) };
}

export function RoomView({
  room,
  decorateMode = false,
  readOnly = false,
  compact = false,
  hostName,
  preview,
  onOpenItem,
  onOpenPet,
  onOpenOuting,
  onMoved,
}: {
  room: Room | RoomStageData;
  decorateMode?: boolean;
  readOnly?: boolean;
  compact?: boolean;
  hostName?: string;
  preview?: { kind: 'pet' | 'item'; src: string };
  onOpenItem: (id: string) => void;
  onOpenPet?: () => void;
  onOpenOuting?: () => void;
  onMoved?: () => void;
}) {
  const { lang, p } = useI18n();
  const viewRef = useRef<HTMLDivElement>(null);
  const { scale, vw } = useStageScale(compact);
  const homeSpot = room.pet?.status === 'home' ? room.pet.placement : null;
  // 视角中心（房间逻辑坐标）：先对准宠物，转屏或缩放后仍看着同一处。
  const focusX = useRef(!preview && homeSpot ? homeSpot.pos_x + SPRITE_SIZE / 2 : ROOM_WIDTH / 2);
  const pan = useRef<{ pointer: number; startX: number; startScroll: number; moved: boolean } | null>(null);
  const panned = useRef(false);
  const [edges, setEdges] = useState({ left: false, right: false });
  const [placed, setPlaced] = useState<Placed[]>([]);
  const drag = useRef<Gesture | null>(null);
  const [selected, select] = useState<string | null>(null);
  const [ghost, setGhost] = useState<Placed | null>(null);
  const [failure, setFailure] = useState(false);
  const pending = useRef(Promise.resolve());
  const dragging = ghost?.id;
  const canEdit = decorateMode && !readOnly;

  function syncEdges() {
    const view = viewRef.current;
    if (!view) return;
    const left = view.scrollLeft > 2;
    const right = view.scrollLeft < view.scrollWidth - view.clientWidth - 2;
    setEdges((old) => (old.left === left && old.right === right ? old : { left, right }));
  }

  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.scrollLeft = focusX.current * scale - view.clientWidth / 2;
    syncEdges();
  }, [scale, vw]);

  // 搬摆件搬到画面边缘时，房间自动跟着往那边移。
  useEffect(() => {
    if (!dragging) return;
    let frame = requestAnimationFrame(function step() {
      const view = viewRef.current;
      const d = drag.current;
      if (view && d && !d.corner) {
        const box = view.getBoundingClientRect();
        const before = view.scrollLeft;
        if (d.lastX < box.left + 32) view.scrollLeft -= 5;
        else if (d.lastX > box.right - 32) view.scrollLeft += 5;
        if (view.scrollLeft !== before) follow(d);
      }
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [dragging, scale]);

  useEffect(() => { select(null); setPetBubble(false); }, [decorateMode]);
  const [petBubble, setPetBubble] = useState(false);
  const [hearts, setHearts] = useState<number[]>([]);

  useEffect(() => {
    if (drag.current) return;
    const list: Placed[] = [];
    const pet = room.pet;
    if (preview?.kind !== 'pet' && pet && pet.status === 'home' && pet.placement) {
      list.push({
        kind: 'pet',
        size: SPRITE_SIZE,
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
        size: it.display_size ?? SPRITE_SIZE,
        id: it.item_id,
        x: it.pos_x,
        y: it.pos_y,
        z: it.z_index ?? 0,
        src: spriteUrl(it, it.item_id, 'item'),
        label: it.name,
        treasured: Boolean(it.is_treasured),
      });
    }
    if (preview) {
      list.push({ ...preview, size: SPRITE_SIZE, id: 'studio-preview', label: '', x: ROOM_WIDTH / 2 - SPRITE_SIZE / 2, y: 144, z: 999 });
    }
    setPlaced(list);
  }, [room, preview]);

  /** 摆件（连同两侧的气泡或缩放手柄）露不全时，把它移到画面中间。 */
  function reveal(pl: Placed, margin: number) {
    const view = viewRef.current;
    if (!view) return;
    const left = pl.x * scale - view.scrollLeft;
    if (left >= margin && left + pl.size * scale <= view.clientWidth - margin) return;
    view.scrollTo({ left: (pl.x + pl.size / 2) * scale - view.clientWidth / 2, behavior: 'smooth' });
  }

  function activate(pl: Placed) {
    if (canEdit) select(pl.kind === 'item' ? pl.id : null);
    else if (pl.kind === 'item') onOpenItem(pl.id);
    else {
      if (!petBubble) reveal(pl, 90);
      setPetBubble((v) => !v);
    }
  }

  function down(e: React.PointerEvent, pl: Placed, corner?: Corner) {
    if (!canEdit) return;
    e.stopPropagation();
    if (drag.current || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activate(pl);
    drag.current = {
      initial: pl, pointer: e.pointerId, startX: e.clientX, startY: e.clientY,
      startScroll: viewRef.current?.scrollLeft ?? 0, lastX: e.clientX, lastY: e.clientY, corner,
    };
  }

  function update(pl: Placed) {
    setPlaced(ps => ps.map(q => q.id === pl.id ? pl : q));
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    follow(d);
  }

  function follow(d: Gesture) {
    const scrolled = (viewRef.current?.scrollLeft ?? 0) - d.startScroll;
    const dx = (d.lastX - d.startX + scrolled) / scale, dy = (d.lastY - d.startY) / scale;
    if (!d.target && Math.hypot(dx, dy) * scale < 4) return;
    const pl = d.initial;
    const live = d.corner ? resize(pl, d.corner, dx, dy) : {
      ...pl, x: Math.max(0, Math.min(ROOM_WIDTH - pl.size, pl.x + dx)),
      y: Math.max(0, Math.min(ROOM_HEIGHT - pl.size, pl.y + dy)),
    };
    d.target = { ...live, x: snapRoom(live.x, ROOM_WIDTH, live.size), y: snapRoom(live.y, ROOM_HEIGHT, live.size) };
    setPetBubble(false);
    setGhost(d.target);
    update(live);
  }

  function end(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    setGhost(null);
    if (e.type !== 'pointerup') { update(d.initial); return; }
    if (!d.target) {
      reveal(d.initial, 28);
      return;
    }
    const pl = { ...d.target, z: Math.max(0, ...placed.map(q => q.z)) + 1 };
    update(pl);
    setFailure(false);
    // Serialize rapid edits so that an older size can never overwrite the latest one.
    const save = pending.current.then(async () => {
      try {
        await api.put('/api/room/placements', {
          placements: [{ ref_kind: pl.kind, ref_id: pl.id, pos_x: pl.x, pos_y: pl.y, z_index: pl.z, display_size: pl.size }],
        });
      } catch {
        setFailure(true);
        if (pending.current === save) update(d.initial);
      }
    });
    pending.current = save;
    void save.then(() => { if (pending.current === save) onMoved?.(); });
  }

  const events = { onPointerMove: move, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end };

  // 触屏直接用浏览器自带的横向滚动（有惯性）；鼠标没有这个手势，在这里补上。
  function panStart(e: React.PointerEvent) {
    panned.current = false;
    const view = viewRef.current;
    if (!view || e.pointerType !== 'mouse' || e.button !== 0 || view.scrollWidth <= view.clientWidth) return;
    pan.current = { pointer: e.pointerId, startX: e.clientX, startScroll: view.scrollLeft, moved: false };
  }
  function panMove(e: React.PointerEvent) {
    const g = pan.current;
    const view = viewRef.current;
    if (!g || !view || g.pointer !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    if (!g.moved) {
      if (Math.abs(dx) < 4) return;
      g.moved = panned.current = true;
      view.setPointerCapture(e.pointerId);
    }
    view.scrollLeft = g.startScroll - dx;
  }
  function panEnd() { pan.current = null; }

  function patPet(e: React.MouseEvent) {
    e.stopPropagation();
    const id = Date.now() + Math.random();
    setHearts((h) => [...h.slice(-4), id]);
    setTimeout(() => setHearts((h) => h.filter((x) => x !== id)), 1100);
  }

  const out = room.outing;
  const pet = room.pet;
  const petName = pet?.name ?? p('小伙伴', 'Your pet');
  const showGrid = canEdit;
  const progressPct = out?.progress?.total ? Math.round((out.progress.done / out.progress.total) * 100) : 0;
  const journeyTitle = !out
    ? null
    : readOnly
      ? p(`${petName}出门串门去了`, `${petName} is out wandering`)
      : out.status === 'waiting'
        ? out.target_mode === 'invite_wait'
          ? p(`${petName}正在街角等 ${out.target_pet_name ?? '好友'} 赴约`, `${petName} is waiting for ${out.target_pet_name ?? 'a friend'}`)
          : out.target_mode === 'invite_paired'
            ? p(`${petName}已和 ${out.target_pet_name ?? '好友'} 碰头啦`, `${petName} met up with ${out.target_pet_name ?? 'a friend'}!`)
            : out.target_mode === 'guest'
              ? p(`${petName}正敲门拉 ${out.target_pet_name ?? '好友'} 去兜风`, `${petName} dragged ${out.target_pet_name ?? 'a friend'} out for a stroll`)
              : p(`${petName}正在街角晃悠`, `${petName} is strolling down the block`)
        : out.progress?.encounter_status === 'done'
          ? p(`${petName}正往小木屋赶`, `${petName} is trotting home`)
          : out.encounter_kind === 'solo' && out.encounter_npc_name
            ? p(`${petName}在街角撞见了${out.encounter_npc_name}`, `${petName} bumped into ${out.encounter_npc_name}`)
            : p(`${petName}撞见新奇遇啦！`, `${petName} stumbled into a story!`);
  const journeySub = !out
    ? null
    : readOnly
      ? p('可以逛逛屋里的摆件，顺手留个脚印哦', 'Feel free to peek at the keepsakes and leave a footprint!')
      : out.status === 'waiting'
        ? out.target_mode === 'invite_wait'
          ? p('等好友应约中 · 点此查看或改去街角随缘', 'Waiting for your friend · Tap to view or switch to open stroll')
          : p('沿着老街晃悠中 · 点此查看街角近况', 'Roaming Old Street · Tap for live street notes')
        : out.progress?.encounter_status === 'done'
          ? p('故事写好啦 · 点此看看什么时候到家', 'Tale is ready · Tap to check arrival time')
          : out.outline_ready && out.live_hook
            ? out.live_hook
            : p(
                `故事赶稿中 ${out.progress?.done ?? 0} / ${out.progress?.total ?? '?'} · 点此围观`,
                `Writing chapters ${out.progress?.done ?? 0} / ${out.progress?.total ?? '?'} · Tap to peek`,
              );

  return (
    <div className={compact ? 'diorama-wrap compact' : 'diorama-wrap'}>
      <div className="cottage-roof">
        <span className="roof-star"><Icon name="sparkle" size={14} /></span>
        <span>
          {pet
            ? hostName
              ? p(`${pet.name}的小木屋 · ${hostName}`, `${pet.name}'s Cottage · ${hostName}`)
              : p(`${pet.name}的小木屋`, `${pet.name}'s Cottage`)
            : hostName
              ? p(`${hostName}的小木屋`, `${hostName}'s Cottage`)
              : p('小木屋', 'Cozy Cottage')}
        </span>
        <span className="roof-star"><Icon name="sparkle" size={14} /></span>
      </div>

      <div className={canEdit ? 'room-frame decorate-on' : 'room-frame'}>
        <div
          ref={viewRef}
          className={edges.left || edges.right ? 'room-view can-pan' : 'room-view'}
          onPointerDown={panStart}
          onPointerMove={panMove}
          onPointerUp={panEnd}
          onPointerCancel={panEnd}
          onScroll={(e) => {
            const view = e.currentTarget;
            focusX.current = (view.scrollLeft + view.clientWidth / 2) / scale;
            syncEdges();
          }}
        >
          <div
            className="room"
            style={{ width: ROOM_WIDTH * scale, height: ROOM_HEIGHT * scale }}
            onClick={() => { if (panned.current) return; setPetBubble(false); select(null); }}
          >
            <div className="room-floor" />
            <div className="room-rug" />

            <svg className="room-garland" viewBox="0 0 480 42" preserveAspectRatio="none" aria-hidden>
              <path d="M0 6 Q 80 26 160 12 Q 240 28 320 12 Q 400 26 480 6" fill="none" stroke="#d9c19c" strokeWidth="1.5" />
              <polygon points="36,14 48,16 41,28" fill="#ffd97d" />
              <polygon points="74,17 86,17 80,29" fill="#f7a8ad" />
              <polygon points="112,16 124,15 119,27" fill="#9bd8b2" />
              <polygon points="172,14 184,16 177,28" fill="#c7bbf7" />
              <polygon points="296,16 308,14 303,28" fill="#ffd97d" />
              <polygon points="356,15 368,16 361,27" fill="#9cd4f5" />
              <polygon points="394,17 406,17 400,29" fill="#c7bbf7" />
              <polygon points="432,16 444,14 439,28" fill="#f7a8ad" />
            </svg>

            <div
              className="room-sunbeam"
              style={{
                left: (ROOM_WIDTH / 2 - 52) * scale,
                top: 72 * scale,
                width: 104 * scale,
                height: 118 * scale,
              }}
            />
            <div
              className="room-window"
              style={{
                left: (ROOM_WIDTH / 2 - 42) * scale,
                top: 18 * scale,
                width: 84 * scale,
                height: 58 * scale,
                borderWidth: Math.max(3, 3.5 * scale),
              }}
            >
              <div className="room-window-stars" />
            </div>

            <div
              className={showGrid ? 'room-grid-overlay visible' : 'room-grid-overlay'}
              style={{ backgroundSize: `${ROOM_GRID * scale}px ${ROOM_GRID * scale}px` }}
            />

            {ghost && !drag.current?.corner && (
              <div aria-hidden className="drop-ghost" style={{
                left: ghost.x * scale, top: ghost.y * scale, width: ghost.size * scale, height: ghost.size * scale,
              }}>
                <img className="px" alt="" src={ghost.src} />
              </div>
            )}
            {[...placed]
              .sort((a, b) => a.z - b.z)
              .map((pl) => {
                const isDragging = dragging === pl.id;
                const isPet = pl.kind === 'pet';
                const editing = canEdit && !isPet && selected === pl.id;
                const bubbleAlign = pl.x < 72 ? ' align-left' : pl.x > ROOM_WIDTH - 104 ? ' align-right' : '';
                return (
                  <div
                    key={pl.id}
                    className={`sprite-wrap ${pl.kind}${editing ? ' sizing' : ''}${isDragging && drag.current?.corner ? ' resizing' : ''}${isDragging ? ' dragging' : ''}${isPet && petBubble ? ' selected' : ''}`}
                    style={{
                      left: pl.x * scale,
                      top: pl.y * scale,
                      width: pl.size * scale,
                      height: pl.size * scale,
                      zIndex: isPet && petBubble ? 600 : pl.z,
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div
                      style={{ position: 'relative', width: '100%', height: '100%' }}
                      onPointerDown={(e) => down(e, pl)}
                      {...events}
                      onClick={() => { if (!canEdit && !panned.current) activate(pl); }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          activate(pl);
                        }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-label={canEdit
                        ? p(`${pl.label}（拖动换位）`, `${pl.label} (drag to move)`)
                        : isPet
                          ? p(`${pl.label}（点击互动）`, `${pl.label} (tap to say hi)`)
                          : p(`${pl.label}（点击看故事）`, `${pl.label} (tap for history)`)}
                    >
                      <span className="sprite-shadow" />
                      <img src={pl.src} alt={pl.label} draggable={false} className="sprite-img px" />
                      {pl.treasured && (
                        <span className="sprite-treasure-dot" title={p('珍藏宝贝', 'Treasured')}>★</span>
                      )}
                      {!(isPet && petBubble) && <span className="sprite-tag">{pl.label}</span>}
                    </div>

                    {editing && <>
                      <span className="size-readout" style={pl.y * scale < 36 ? { top: '100%', bottom: 'auto' } : undefined}>
                        {pl.size / SPRITE_SIZE}×
                      </span>
                      {corners.map(c => (
                        <button key={c} type="button" className={'scale-knob ' + c}
                          aria-label={p('等比缩放', 'Resize') + ' ' + c}
                          onPointerDown={e => down(e, pl, c)} {...events} />
                      ))}
                    </>}
                    {isPet && hearts.map((id) => (
                      <span key={id} className="pet-heart-float" aria-hidden>♥</span>
                    ))}

                    {isPet && petBubble && pet && (
                      <div className={`pet-bubble${bubbleAlign}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
                        <div>{lang === 'en' ? `"${pet.catchphrase}"` : `“${pet.catchphrase}”`}</div>
                        <div className="pet-bubble-actions">
                          <button type="button" className="btn coral xs" onClick={patPet}>
                            <Icon name="heart" size={13} /> {p('摸摸头', 'Pat')}
                          </button>
                          {!readOnly && onOpenPet && (
                            <button
                              type="button"
                              className="btn ghost xs"
                              onClick={() => { setPetBubble(false); onOpenPet(); }}
                            >
                              {p('档案', 'Bio')}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
        {edges.left && <span className="pan-hint left" aria-hidden>‹</span>}
        {edges.right && <span className="pan-hint right" aria-hidden>›</span>}

        {out && journeyTitle && !canEdit && (
          readOnly ? (
            <div className="room-journey-card readonly">
              <div className="journey-title">
                <Icon name="compass" size={16} />
                <span>{journeyTitle}</span>
              </div>
              <div className="journey-sub">{journeySub}</div>
            </div>
          ) : (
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
          )
        )}
      </div>

      {!readOnly && (canEdit || failure) && (
        <div className="decorate-pill" role="status">
          <Icon name="grid" size={14} />
          <span>
            {failure
              ? p('保存失败，请重新摆放', 'Could not save. Try again.')
              : p('拖动摆件换位 · 选中后拖四角缩放', 'Drag items to move · Drag a corner to resize')}
          </span>
        </div>
      )}
    </div>
  );
}
