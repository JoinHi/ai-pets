// 小木屋居所微缩舞台：保留 320×240 逻辑坐标与 16px 吸附网格，双语交互与柔和文案。

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ROOM_GRID, ROOM_HEIGHT, ROOM_WIDTH, SPRITE_SIZE } from '@pets/shared';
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
  treasured?: boolean;
}

function useStageScale(compact: boolean) {
  const [scale, setScale] = useState(compact ? 1.5 : 2);
  useLayoutEffect(() => {
    const update = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (compact) {
        const availW = Math.min(vw - 88, 660);
        const availH = Math.min(vh * 0.42, 360);
        const fit = Math.min(availW / ROOM_WIDTH, availH / ROOM_HEIGHT);
        setScale(Math.max(0.85, Math.min(1.85, fit)));
        return;
      }
      const narrow = vw <= 820;
      const availW = narrow ? vw - 44 : Math.min(vw - 240, 1020);
      const availH = narrow ? vh - 290 : vh - 210;
      const fit = Math.min(availW / ROOM_WIDTH, availH / ROOM_HEIGHT);
      if (!narrow && fit >= 2) {
        setScale(Math.min(3, Math.floor(fit * 2) / 2));
      } else {
        setScale(Math.max(0.88, Math.min(2.4, fit)));
      }
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [compact]);
  return scale;
}

const clamp = (v: number, max: number) => Math.max(0, Math.min(max - SPRITE_SIZE, v));
const snap = (v: number) => Math.round(v / ROOM_GRID) * ROOM_GRID;

export function RoomView({
  room,
  decorateMode = false,
  readOnly = false,
  compact = false,
  hostName,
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
  onOpenItem: (id: string) => void;
  onOpenPet?: () => void;
  onOpenOuting?: () => void;
  onMoved?: () => void;
}) {
  const { lang, p } = useI18n();
  const roomRef = useRef<HTMLDivElement>(null);
  const scale = useStageScale(compact);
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

  function down(e: React.PointerEvent, pl: Placed) {
    e.stopPropagation();
    if (readOnly) {
      if (pl.kind === 'item') onOpenItem(pl.id);
      else setPetBubble((v) => !v);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toLogical(e);
    drag.current = { id: pl.id, dx: pt.x - pl.x, dy: pt.y - pl.y, startX: e.clientX, startY: e.clientY, moved: false };
    const top = Math.max(0, ...placed.map((q) => q.z)) + 1;
    setPlaced((ps) => ps.map((q) => (q.id === pl.id ? { ...q, z: top } : q)));
  }

  function move(e: React.PointerEvent) {
    if (readOnly) return;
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

  async function up(pl: Placed) {
    if (readOnly) return;
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    if (!d) return;
    if (!d.moved) {
      if (pl.kind === 'item') onOpenItem(pl.id);
      else setPetBubble((v) => !v);
      return;
    }
    const cur = placed.find((q) => q.id === pl.id)!;
    const x = clamp(snap(cur.x), ROOM_WIDTH);
    const y = clamp(snap(cur.y), ROOM_HEIGHT);
    setPlaced((ps) => ps.map((q) => (q.id === pl.id ? { ...q, x, y } : q)));
    await api.put('/api/room/placements', {
      placements: [{ ref_kind: pl.kind, ref_id: pl.id, pos_x: x, pos_y: y, z_index: cur.z }],
    });
    onMoved?.();
  }

  function patPet(e: React.MouseEvent) {
    e.stopPropagation();
    const id = Date.now() + Math.random();
    setHearts((h) => [...h.slice(-4), id]);
    setTimeout(() => setHearts((h) => h.filter((x) => x !== id)), 1100);
  }

  const out = room.outing;
  const pet = room.pet;
  const petName = pet?.name ?? p('小伙伴', 'Your pet');
  const showGrid = !readOnly && (decorateMode || Boolean(dragging));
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

      <div className={decorateMode ? 'room-frame decorate-on' : 'room-frame'}>
        <div
          ref={roomRef}
          className="room"
          style={{ width: ROOM_WIDTH * scale, height: ROOM_HEIGHT * scale }}
          onClick={() => setPetBubble(false)}
        >
          <div className="room-floor" />
          <div className="room-rug" />

          <svg className="room-garland" viewBox="0 0 320 42" preserveAspectRatio="none" aria-hidden>
            <path d="M0 6 Q 80 26 160 12 Q 240 26 320 6" fill="none" stroke="#d9c19c" strokeWidth="1.5" />
            <polygon points="36,14 48,16 41,28" fill="#ffd97d" />
            <polygon points="74,17 86,17 80,29" fill="#f7a8ad" />
            <polygon points="112,15 124,14 119,26" fill="#9bd8b2" />
            <polygon points="196,14 208,15 201,26" fill="#9cd4f5" />
            <polygon points="234,17 246,17 240,29" fill="#c7bbf7" />
            <polygon points="272,16 284,14 279,28" fill="#ffd97d" />
          </svg>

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

          <div
            className={showGrid ? 'room-grid-overlay visible' : 'room-grid-overlay'}
            style={{ backgroundSize: `${ROOM_GRID * scale}px ${ROOM_GRID * scale}px` }}
          />

          {[...placed]
            .sort((a, b) => a.z - b.z)
            .map((pl) => {
              const isDragging = dragging === pl.id;
              const isPet = pl.kind === 'pet';
              const bubbleAlign = pl.x < 72 ? ' align-left' : pl.x > ROOM_WIDTH - 104 ? ' align-right' : '';
              return (
                <div
                  key={pl.id}
                  className={`sprite-wrap ${pl.kind}${isDragging ? ' dragging' : ''}${isPet && petBubble ? ' selected' : ''}`}
                  style={{
                    left: pl.x * scale,
                    top: pl.y * scale,
                    width: SPRITE_SIZE * scale,
                    height: SPRITE_SIZE * scale,
                    zIndex: isPet && petBubble ? 600 : pl.z,
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{ position: 'relative', width: '100%', height: '100%' }}
                    onPointerDown={(e) => down(e, pl)}
                    onPointerMove={move}
                    onPointerUp={() => void up(pl)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (pl.kind === 'item') onOpenItem(pl.id);
                        else setPetBubble((v) => !v);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={isPet
                      ? p(`${pl.label}（点击互动，拖动换位）`, `${pl.label} (tap to say hi, drag to move)`)
                      : p(`${pl.label}（点击看故事，拖动换位）`, `${pl.label} (tap for history, drag to move)`)}
                  >
                    <span className="sprite-shadow" />
                    <img src={pl.src} alt={pl.label} draggable={false} className="sprite-img px" />
                    {pl.treasured && (
                      <span className="sprite-treasure-dot" title={p('珍藏宝贝', 'Treasured')}>★</span>
                    )}
                    {!(isPet && petBubble) && <span className="sprite-tag">{pl.label}</span>}
                  </div>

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

          {out && journeyTitle && (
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
      </div>

      {!readOnly && (
        <div className={decorateMode ? 'decorate-pill active' : 'decorate-pill'}>
          <Icon name={decorateMode ? 'grid' : 'sparkle'} size={14} />
          <span>
            {decorateMode
              ? p('布置模式：拖动小家伙或摆件自动对齐网格', 'Decorate mode: drag anything to snap neatly to the grid')
              : p('拖动摆件布置小家 · 轻点摆件看流浪史 · 轻点宠物摸摸头', 'Drag items to decorate · Tap trinkets for their history · Tap your pet to say hi')}
          </span>
        </div>
      )}
    </div>
  );
}
