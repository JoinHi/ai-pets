import { useCallback, useEffect, useState } from 'react';
import { formatFood } from '@pets/shared';
import { api, auth, ApiError, type Me, type Room } from './api.ts';
import { spriteUrl } from './pixel.ts';
import { WorldBackdrop } from './components/WorldBackdrop.tsx';
import { Welcome } from './components/Welcome.tsx';
import { CreatePet } from './components/CreatePet.tsx';
import { RoomView } from './components/RoomView.tsx';
import { Modal } from './components/Modal.tsx';
import { StarMenuModal, type ModalRoute, type SkyTheme } from './components/StarMenuModal.tsx';
import { PetProfileModal } from './components/PetProfileModal.tsx';
import { ItemDetailModal } from './components/ItemDetailModal.tsx';
import { ItemsPanel } from './components/ItemsPanel.tsx';
import { BoardPanel } from './components/BoardPanel.tsx';
import { OutingPanel } from './components/OutingPanel.tsx';
import { DiaryPanel } from './components/DiaryPanel.tsx';
import { ContributePanel } from './components/ContributePanel.tsx';
import { EncounterModal } from './components/EncounterModal.tsx';
import { Notifications } from './components/Notifications.tsx';
import { AccountModal } from './components/AccountModal.tsx';
import { Icon, type IconName } from './components/Icon.tsx';

const SKY_KEY = 'pets_sky_theme';
const SKY_THEME_COLOR: Record<SkyTheme, string> = {
  day: '#9cd6f8',
  dusk: '#7e83c9',
  night: '#262e59',
};

function readSky(): SkyTheme {
  const v = localStorage.getItem(SKY_KEY);
  return v === 'dusk' || v === 'night' ? v : 'day';
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [loggedIn, setLoggedIn] = useState(Boolean(auth.token));
  const [route, setRoute] = useState<ModalRoute>(null);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [openEncounter, setOpenEncounter] = useState<string | null>(null);
  const [decorateMode, setDecorateMode] = useState(false);
  const [sky, setSky] = useState<SkyTheme>(readSky);
  const [toast, setToast] = useState<string | null>(null);

  const changeSky = useCallback((next: SkyTheme) => {
    setSky(next);
    localStorage.setItem(SKY_KEY, next);
  }, []);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', SKY_THEME_COLOR[sky]);
  }, [sky]);

  const refresh = useCallback(async () => {
    try {
      const [m, r] = await Promise.all([api.get<Me>('/api/me'), api.get<Room>('/api/room')]);
      setMe(m);
      setRoom(r);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { auth.clear(); setLoggedIn(false); }
    }
  }, []);

  useEffect(() => { if (loggedIn) void refresh(); }, [loggedIn, refresh]);

  const wandering = Boolean(room?.outing);
  useEffect(() => {
    if (!loggedIn) return;
    const t = setInterval(() => void refresh(), wandering ? 5000 : 20000);
    return () => clearInterval(t);
  }, [loggedIn, wandering, refresh]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }, []);

  if (!loggedIn) return <Welcome sky={sky} onDone={() => setLoggedIn(true)} />;
  if (!me || !room) {
    return (
      <div className="onboarding-page" data-sky={sky}>
        <WorldBackdrop />
        <div className="loading-screen" style={{ position: 'relative', zIndex: 2 }}>
          <div className="loading-pill">
            <Icon name="sparkle" size={18} />
            <span>正在飞往你的小星球……</span>
          </div>
        </div>
      </div>
    );
  }
  if (!me.pet) return <CreatePet sky={sky} onDone={refresh} />;

  const pet = me.pet;
  const out = room.outing;
  const availableGifts = room.items.filter((i) => i.status === 'room' && !i.is_treasured).length;
  const petStatusLabel = !out
    ? '在家'
    : out.status === 'waiting'
      ? '街上溜达'
      : out.progress?.encounter_status === 'done'
        ? '回家路上'
        : '触发奇遇';

  const progressPct = out?.progress?.total ? Math.round((out.progress.done / out.progress.total) * 100) : 0;
  const ringR = 46;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - Math.max(0.08, progressPct / 100));

  // 左上角动态便签提示（星布谷地式轻引导）
  let ribbon: { tone: string; icon: IconName; title: string; sub: string; onClick: () => void };
  if (me.unread > 0) {
    ribbon = {
      tone: 'mail',
      icon: 'mail',
      title: `收到 ${me.unread} 封星海来信`,
      sub: '点击打开星海信箱查收',
      onClick: () => setRoute('notes'),
    };
  } else if (out) {
    ribbon = {
      tone: 'sky',
      icon: 'compass',
      title: out.status === 'waiting'
        ? `${pet.name}正在街角溜达`
        : out.progress?.encounter_status === 'done'
          ? `${pet.name}预计 ${out.return_at ? clock(out.return_at) : '稍后'} 到家`
          : `奇遇故事撰写中 ${out.progress?.done ?? 0}/${out.progress?.total ?? '?'}`,
      sub: '点击查看星海旅途追踪',
      onClick: () => setRoute('outing'),
    };
  } else if (availableGifts < 2) {
    ribbon = {
      tone: 'mint',
      icon: 'gift',
      title: `还差 ${2 - availableGifts} 件伴手礼`,
      sub: '去百宝箱做两件礼物就能结伴串门啦',
      onClick: () => setRoute('items'),
    };
  } else {
    ribbon = {
      tone: 'honey',
      icon: 'sparkle',
      title: `${pet.name}今天精神满满`,
      sub: '挑两件小礼物送它去星海串门吧',
      onClick: () => setRoute('outing'),
    };
  }

  const anyModalOpen = Boolean(route || openItem || openEncounter);

  return (
    <div className={anyModalOpen ? 'game-viewport modal-open' : 'game-viewport'} data-sky={sky}>
      <WorldBackdrop />

      {/* ─── 左上角 HUD：星主宠物铭牌 + 动态便签追踪 ─── */}
      <aside className="hud-tl" aria-label="宠物状态与备忘">
        <button type="button" className="pet-badge-pill" onClick={() => setRoute('pet')}>
          <span className="pet-badge-avatar">
            <img src={spriteUrl(pet, pet.pet_id, 'pet')} alt={pet.name} className="px" />
            <span className={out ? 'pet-status-dot out' : 'pet-status-dot'} />
          </span>
          <span className="pet-badge-info">
            <span className="pet-badge-top">
              <span className="pet-badge-name">{pet.name}</span>
              <span className={out ? 'pet-state-chip out' : 'pet-state-chip'}>{petStatusLabel}</span>
            </span>
            <span className="pet-badge-owner">星主 {me.nickname} · “{pet.catchphrase}”</span>
          </span>
        </button>

        <button type="button" className={`quest-ribbon ${ribbon.tone}`} onClick={ribbon.onClick}>
          <span className="quest-ribbon-ico">
            <Icon name={ribbon.icon} size={16} />
          </span>
          <span className="quest-ribbon-text">
            <span className="quest-ribbon-title">{ribbon.title}</span>
            <span className="quest-ribbon-sub">{ribbon.sub}</span>
          </span>
        </button>
      </aside>

      {/* ─── 右上角 HUD：干粮星罐 + 信箱 + 手账 + 星讯主菜单 ─── */}
      <aside className="hud-tr" aria-label="快捷功能与主菜单">
        <div className="hud-tr-row">
          <button
            type="button"
            className="food-pill"
            title="干粮：送宠物出门需要消耗，点此去星际算力站赚干粮"
            onClick={() => setRoute('contribute')}
          >
            <span className="food-pill-ico"><Icon name="grain" size={15} /></span>
            <span className="food-pill-val">{formatFood(me.food_grains)}</span>
            <span className="food-pill-unit">份干粮</span>
            <span className="food-pill-plus" aria-hidden><Icon name="plus" size={14} /></span>
          </button>

          <button
            type="button"
            className="hud-orb"
            onClick={() => setRoute('notes')}
            aria-label={`星海信箱，${me.unread} 条未读`}
          >
            <span className="hud-orb-circle">
              <Icon name="mail" size={21} />
              {me.unread > 0 && <span className="hud-badge">{me.unread > 99 ? '99+' : me.unread}</span>}
            </span>
            <span className="hud-orb-label">信箱</span>
          </button>

          <button
            type="button"
            className="hud-orb hud-tr-desktop-only"
            onClick={() => setRoute('diary')}
            aria-label="奇遇手账"
          >
            <span className="hud-orb-circle">
              <Icon name="book" size={21} />
            </span>
            <span className="hud-orb-label">手账</span>
          </button>

          <button
            type="button"
            className="hud-orb accent-lavender"
            onClick={() => setRoute('menu')}
            aria-label="打开星讯总菜单"
          >
            <span className="hud-orb-circle">
              <Icon name="menu" size={21} />
            </span>
            <span className="hud-orb-label">星讯</span>
          </button>
        </div>
      </aside>

      {/* ─── 中央全景舞台：小星球木屋居所 ─── */}
      <main className="stage-center">
        <RoomView
          room={room}
          decorateMode={decorateMode}
          onOpenItem={setOpenItem}
          onOpenPet={() => setRoute('pet')}
          onOpenOuting={() => setRoute('outing')}
          onMoved={refresh}
        />
      </main>

      {/* ─── 左下角 HUD：天色氛围快捷切换 ─── */}
      <aside className="hud-bl" aria-label="天色切换">
        <div className="sky-switcher" role="group" aria-label="切换居所天色">
          <button type="button" className="sky-btn" aria-pressed={sky === 'day'} onClick={() => changeSky('day')} title="晴昼">
            <Icon name="sun" size={15} /> <span>晴昼</span>
          </button>
          <button type="button" className="sky-btn" aria-pressed={sky === 'dusk'} onClick={() => changeSky('dusk')} title="暖暮">
            <Icon name="sunset" size={15} /> <span>暖暮</span>
          </button>
          <button type="button" className="sky-btn" aria-pressed={sky === 'night'} onClick={() => changeSky('night')} title="星夜">
            <Icon name="moon" size={15} /> <span>星夜</span>
          </button>
        </div>
      </aside>

      {/* ─── 右下角 HUD：星布谷地弧形交互轮盘区 ─── */}
      <aside className="hud-br" aria-label="核心互动按钮">
        {/* 卫星按钮 1：布置网格开关 */}
        <button
          type="button"
          className={`hud-orb sat-btn pos-top${decorateMode ? ' active' : ''}`}
          onClick={() => {
            setDecorateMode((v) => {
              notify(!v ? '已开启布置模式：拖动摆件对齐网格' : '已退出布置模式');
              return !v;
            });
          }}
          aria-pressed={decorateMode}
          aria-label="布置小家"
        >
          <span className="hud-orb-circle">
            <Icon name="grid" size={20} />
          </span>
          <span className="hud-orb-label">{decorateMode ? '布置中' : '布置'}</span>
        </button>

        {/* 卫星按钮 2：百宝箱 & 手工礼物 */}
        <button
          type="button"
          className="hud-orb sat-btn pos-diag"
          onClick={() => setRoute('items')}
          aria-label="百宝箱与做礼物"
        >
          <span className="hud-orb-circle">
            <Icon name="bag" size={20} />
            {room.items.length > 0 && (
              <span className="hud-badge" style={{ background: 'var(--mint)', boxShadow: '0 2px 6px rgba(72,157,104,0.35)' }}>
                {room.items.length}
              </span>
            )}
          </span>
          <span className="hud-orb-label">百宝箱</span>
        </button>

        {/* 卫星按钮 3：八卦留言板 */}
        <button
          type="button"
          className="hud-orb sat-btn pos-left"
          onClick={() => setRoute('board')}
          aria-label="八卦留言板"
        >
          <span className="hud-orb-circle">
            <Icon name="pin" size={20} />
            {room.secrets.length > 0 && (
              <span className="hud-badge" style={{ background: 'var(--lavender)', boxShadow: '0 2px 6px rgba(120,102,201,0.35)' }}>
                {room.secrets.length}
              </span>
            )}
          </span>
          <span className="hud-orb-label">八卦墙</span>
        </button>

        {/* 主交互大圆钮：出门串门 / 旅途追踪 */}
        <button
          type="button"
          className={out ? 'primary-action-orb wandering' : 'primary-action-orb'}
          onClick={() => setRoute('outing')}
          aria-label={out ? '查看旅途进度' : '送宠物出门串门'}
        >
          {out && (
            <svg className="orb-ring-svg" viewBox="0 0 100 100" aria-hidden>
              <circle cx="50" cy="50" r={ringR} fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="4" />
              <circle
                cx="50"
                cy="50"
                r={ringR}
                fill="none"
                stroke="#ffe075"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringOffset}
              />
            </svg>
          )}
          <Icon name={out ? 'compass' : 'door'} size={28} />
          <span className="orb-title">{out ? '旅途进度' : '出门串门'}</span>
          <span className="orb-sub">{out ? (out.progress?.total ? `${progressPct}%` : '溜达中') : '1 份干粮'}</span>
        </button>
      </aside>

      {/* ═══════════════════ 各类星布谷地手账弹窗 ═══════════════════ */}

      {route === 'menu' && (
        <StarMenuModal
          me={me}
          room={room}
          sky={sky}
          onChangeSky={changeSky}
          onOpen={(next) => setRoute(next)}
          onClose={() => setRoute(null)}
        />
      )}

      {route === 'outing' && (
        <Modal
          title={out ? `${pet.name}的星海旅途` : '星海出门准备'}
          sub={out ? '故事完成后，它会自动带着战利品与八卦回到小家' : '挑选出行方式、打包伴手礼与小纸条'}
          icon={out ? 'compass' : 'door'}
          iconTone={out ? 'sky' : 'honey'}
          onClose={() => setRoute(null)}
        >
          <OutingPanel
            me={me}
            room={room}
            onChanged={refresh}
            notify={notify}
            onEarn={() => setRoute('contribute')}
            onGoItems={() => setRoute('items')}
            onGoBoard={() => setRoute('board')}
          />
        </Modal>
      )}

      {route === 'diary' && (
        <Modal
          title="奇遇手账"
          sub="翻看每一次出门的像素小剧场、悄悄话和街角传说"
          icon="book"
          iconTone="sky"
          onClose={() => setRoute(null)}
        >
          <DiaryPanel onOpen={(id) => setOpenEncounter(id)} />
        </Modal>
      )}

      {route === 'items' && (
        <ItemsPanel
          room={room}
          onChanged={refresh}
          onOpenItem={(id) => setOpenItem(id)}
          onClose={() => setRoute(null)}
          notify={notify}
        />
      )}

      {route === 'board' && (
        <Modal
          title="软木八卦墙"
          sub="钉上主人小八卦让宠物传出去，越传越离谱"
          icon="pin"
          iconTone="coral"
          onClose={() => setRoute(null)}
        >
          <BoardPanel room={room} onChanged={refresh} notify={notify} />
        </Modal>
      )}

      {route === 'contribute' && (
        <Modal
          title="星际算力站"
          sub="让你的 AI 编程助手或本地模型接单写奇遇，赚取干粮"
          icon="bolt"
          iconTone="lavender"
          wide
          onClose={() => setRoute(null)}
        >
          <ContributePanel onOpenEncounter={(id) => setOpenEncounter(id)} notify={notify} />
        </Modal>
      )}

      {route === 'pet' && (
        <PetProfileModal
          pet={pet}
          onClose={() => setRoute(null)}
          onChanged={refresh}
          onOpenOuting={() => setRoute('outing')}
          notify={notify}
        />
      )}

      {route === 'notes' && (
        <Notifications
          onClose={() => { setRoute(null); void refresh(); }}
          onOpenEncounter={(id) => { setRoute(null); setOpenEncounter(id); }}
          onOpenItem={(id) => { setRoute(null); setOpenItem(id); }}
        />
      )}

      {route === 'account' && (
        <AccountModal
          me={me}
          notify={notify}
          onClose={() => setRoute(null)}
          onLogout={() => { auth.clear(); setRoute(null); setLoggedIn(false); setMe(null); setRoom(null); }}
        />
      )}

      {/* 顶层详情弹窗：可叠加在任意列表上方 */}
      {openItem && (
        <ItemDetailModal
          itemId={openItem}
          myUid={me.uid}
          onClose={() => setOpenItem(null)}
          onChanged={refresh}
          notify={notify}
        />
      )}
      {openEncounter && (
        <EncounterModal
          encounterId={openEncounter}
          onClose={() => { setOpenEncounter(null); void refresh(); }}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <Icon name="sparkle" size={16} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
