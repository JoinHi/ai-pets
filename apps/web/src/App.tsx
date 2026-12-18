import { useCallback, useEffect, useState } from 'react';
import { formatFood } from '@pets/shared';
import { api, auth, ApiError, type LoginStatus, type Me, type OutingInviteItem, type Room } from './api.ts';
import { useI18n } from './i18n.tsx';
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
import { FoodPanel } from './components/FoodPanel.tsx';
import { DiaryPanel } from './components/DiaryPanel.tsx';
import { ContributePanel } from './components/ContributePanel.tsx';
import { EncounterModal } from './components/EncounterModal.tsx';
import { Notifications } from './components/Notifications.tsx';
import { AccountModal } from './components/AccountModal.tsx';
import { FriendsModal } from './components/FriendsModal.tsx';
import { VisitRoomModal } from './components/VisitRoomModal.tsx';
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

export function App() {
  const { lang, p, fmtTime } = useI18n();
  const [me, setMe] = useState<Me | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [login, setLogin] = useState<LoginStatus | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const loggedIn = login?.signedIn;
  const [result] = useState(() => new URLSearchParams(location.search).get('auth'));
  const [route, setRoute] = useState<ModalRoute>(null);
  const [friendsTab, setFriendsTab] = useState<'friends' | 'met' | 'inbox'>('friends');
  const [visitUid, setVisitUid] = useState<string | null>(null);
  const [outingPresetTarget, setOutingPresetTarget] = useState<string | null>(null);
  const [outingPresetInvite, setOutingPresetInvite] = useState<OutingInviteItem | null>(null);
  const [outingPresetNote, setOutingPresetNote] = useState<string | null>(null);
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

  useEffect(() => {
    let live = true;
    if (result) history.replaceState(null, '', '/');
    auth.status().then(status => {
      if (!live) return;
      setLogin(status);
      if (status.linked) auth.clearOldKey();
      if (result && status.signedIn) setRoute('account');
    }).catch(() => { if (live) setLoadFailed(true); });
    return () => { live = false; };
  }, [result]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const { me: m, room: r } = await api.get<{ me: Me; room: Room }>('/api/home');
      setLoadFailed(false);
      setMe(m);
      setRoom(r);
      if (m.ration_arrived) notify(p('今天的口粮到了，干粮 +1 份', 'Today\'s ration is here: +1 Treat'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) location.replace('/');
      else setLoadFailed(true);
    }
  }, [notify, p]);

  useEffect(() => { if (loggedIn) void refresh(); }, [loggedIn, refresh]);

  const wandering = Boolean(room?.outing);
  useEffect(() => {
    if (!loggedIn) return;
    const visible = () => { if (!document.hidden) void refresh(); };
    const t = setInterval(visible, wandering ? 15_000 : 30_000);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [loggedIn, wandering, refresh]);

  if (loadFailed && !me) return <div className="onboarding-page"><button className="btn" onClick={() => location.reload()}>{p('连接失败，点击重试', 'Connection failed. Retry')}</button></div>;
  if (login && !loggedIn) return <Welcome sky={sky} status={login} failed={!!result} />;
  if (!login || !me || !room) {
    return (
      <div className="onboarding-page" data-sky={sky}>
        <WorldBackdrop />
        <div className="loading-screen" style={{ position: 'relative', zIndex: 2 }}>
          <div className="loading-pill">
            <Icon name="sparkle" size={18} />
            <span>{p('正在推开小木屋的门……', 'Opening the door to your cottage...')}</span>
          </div>
        </div>
      </div>
    );
  }
  if (!me.pet) return <CreatePet sky={sky} onDone={refresh} />;

  const pet = me.pet;
  const out = room.outing;
  const petStatusLabel = !out
    ? p('在家打盹', 'Home')
    : out.status === 'waiting'
      ? out.target_mode === 'invite_wait'
        ? p('等友赴约', 'Waiting')
        : p('街角溜达', 'Strolling')
      : out.progress?.encounter_status === 'done'
        ? p('回家路上', 'Heading home')
        : p('奇遇中', 'Adventure!');

  const progressPct = out?.progress?.total ? Math.round((out.progress.done / out.progress.total) * 100) : 0;
  const ringR = 46;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - Math.max(0.08, progressPct / 100));

  const openFriends = (tab: 'friends' | 'met' | 'inbox' = 'friends') => {
    setFriendsTab(tab);
    setRoute('friends');
  };
  const planOutingWith = (uid: string, note?: string | null) => {
    setOutingPresetInvite(null);
    setOutingPresetTarget(uid);
    setOutingPresetNote(note ?? null);
    setRoute('outing');
  };
  const respondToInvite = (inv: OutingInviteItem) => {
    setOutingPresetTarget(null);
    setOutingPresetNote(null);
    setOutingPresetInvite(inv);
    setRoute('outing');
  };

  let ribbon: { tone: string; icon: IconName; title: string; sub: string; onClick: () => void };
  if (me.pending_invites > 0 && !out) {
    ribbon = {
      tone: 'mint',
      icon: 'friends',
      title: p(`收到 ${me.pending_invites} 张约伴纸条！`, `${me.pending_invites} friend outing invite${me.pending_invites > 1 ? 's' : ''}!`),
      sub: p('好友家宠物正等你出门，点此应约', 'A friend\'s pet is waiting—tap to respond'),
      onClick: () => openFriends('inbox'),
    };
  } else if (me.unread > 0) {
    ribbon = {
      tone: 'mail',
      icon: 'mail',
      title: p(`信箱里有 ${me.unread} 封新来信`, `${me.unread} new letter${me.unread > 1 ? 's' : ''} in mailbox`),
      sub: p('点这里拆信看看', 'Tap to open your mailbox'),
      onClick: () => setRoute('notes'),
    };
  } else if (out) {
    ribbon = {
      tone: 'sky',
      icon: 'compass',
      title: out.status === 'waiting'
        ? out.target_mode === 'invite_wait'
          ? p(`${pet.name}正在等 ${out.target_pet_name ?? '好友'} 赴约`, `${pet.name} is waiting for ${out.target_pet_name ?? 'a friend'}`)
          : p(`${pet.name}正在街角晃悠`, `${pet.name} is strolling the block`)
        : out.progress?.encounter_status === 'done'
          ? p(
              `${pet.name}预计 ${out.return_at ? fmtTime(out.return_at) : '稍后'} 到家`,
              `${pet.name} gets back around ${out.return_at ? fmtTime(out.return_at) : 'soon'}`,
            )
          : out.encounter_kind === 'solo' && out.encounter_npc_name
            ? p(
                `${pet.name}在街角撞见了${out.encounter_npc_name}`,
                `${pet.name} bumped into ${out.encounter_npc_name}`,
              )
            : p(
                `奇遇故事赶稿中 ${out.progress?.done ?? 0}/${out.progress?.total ?? '?'}`,
                `Writing the tale ${out.progress?.done ?? 0}/${out.progress?.total ?? '?'}`,
              ),
      sub: p('点此看看旅途近况', 'Tap to check trip progress'),
      onClick: () => setRoute('outing'),
    };
  } else {
    ribbon = {
      tone: 'honey',
      icon: 'sparkle',
      title: p(`${pet.name}今天精神头十足`, `${pet.name} is itching to wander`),
      sub: p('空手或带上伴手礼，随缘或约好友一起出门吧', 'Go empty-handed or with gifts—random or with a friend!'),
      onClick: () => setRoute('outing'),
    };
  }

  const anyModalOpen = Boolean(route || visitUid || openItem || openEncounter);

  return (
    <div className={anyModalOpen ? 'game-viewport modal-open' : 'game-viewport'} data-sky={sky}>
      <WorldBackdrop />

      {/* ─── 左上角 HUD：宠物铭牌 + 动态便签 ─── */}
      <aside className="hud-tl" aria-label={p('宠物状态与备忘', 'Pet status and reminders')}>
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
            <span className="pet-badge-owner">
              {me.nickname} · {lang === 'en' ? `"${pet.catchphrase}"` : `“${pet.catchphrase}”`}
            </span>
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

      {/* ─── 右上角 HUD：干粮罐 + 信箱 + 手账 + 菜单 ─── */}
      <aside className="hud-tr" aria-label={p('快捷功能与主菜单', 'Quick actions and menu')}>
        <div className="hud-tr-row">
          <button
            type="button"
            className="food-pill"
            title={p('干粮：送宠物出门要花干粮，点此看看怎么攒', 'Treats: used for outings. Tap to see how to get more')}
            onClick={() => setRoute('food')}
          >
            <span className="food-pill-ico"><Icon name="grain" size={15} /></span>
            <span className="food-pill-val">{formatFood(me.food_grains)}</span>
            <span className="food-pill-unit">{p('份干粮', 'Treats')}</span>
            <span className="food-pill-plus" aria-hidden><Icon name="plus" size={14} /></span>
          </button>

          <button
            type="button"
            className="hud-orb"
            onClick={() => setRoute('notes')}
            aria-label={p(`信箱，${me.unread} 条未读`, `Mailbox, ${me.unread} unread`)}
          >
            <span className="hud-orb-circle">
              <Icon name="mail" size={21} />
              {me.unread > 0 && <span className="hud-badge">{me.unread > 99 ? '99+' : me.unread}</span>}
            </span>
            <span className="hud-orb-label">{p('信箱', 'Mail')}</span>
          </button>

          <button
            type="button"
            className="hud-orb"
            onClick={() => openFriends(me.pending_friends > 0 ? 'inbox' : 'friends')}
            aria-label={p(`街坊好友，${me.pending_friends} 条待处理`, `Neighbors, ${me.pending_friends} pending`)}
          >
            <span className="hud-orb-circle">
              <Icon name="friends" size={21} />
              {me.pending_friends > 0 && <span className="hud-badge">{me.pending_friends > 99 ? '99+' : me.pending_friends}</span>}
            </span>
            <span className="hud-orb-label">{p('街坊', 'Friends')}</span>
          </button>

          <button
            type="button"
            className="hud-orb hud-tr-desktop-only"
            onClick={() => setRoute('diary')}
            aria-label={p('奇遇手账', 'Adventure Journal')}
          >
            <span className="hud-orb-circle">
              <Icon name="book" size={21} />
            </span>
            <span className="hud-orb-label">{p('手账', 'Journal')}</span>
          </button>

          <button
            type="button"
            className="hud-orb accent-lavender"
            onClick={() => setRoute('menu')}
            aria-label={p('打开铃铛镇手账菜单', 'Open Bellbrook Notebook Menu')}
          >
            <span className="hud-orb-circle">
              <Icon name="menu" size={21} />
            </span>
            <span className="hud-orb-label">{p('菜单', 'Menu')}</span>
          </button>
        </div>
      </aside>

      {/* ─── 中央全景舞台：小木屋居所 ─── */}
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

      {/* ─── 左下角 HUD：天色氛围切换 ─── */}
      <aside className="hud-bl" aria-label={p('天色切换', 'Sky lighting')}>
        <div className="sky-switcher" role="group" aria-label={p('切换小木屋天色', 'Switch cottage sky')}>
          <button type="button" className="sky-btn" aria-pressed={sky === 'day'} onClick={() => changeSky('day')} title={p('晴昼', 'Day')}>
            <Icon name="sun" size={15} /> <span>{p('晴昼', 'Day')}</span>
          </button>
          <button type="button" className="sky-btn" aria-pressed={sky === 'dusk'} onClick={() => changeSky('dusk')} title={p('暖暮', 'Dusk')}>
            <Icon name="sunset" size={15} /> <span>{p('暖暮', 'Dusk')}</span>
          </button>
          <button type="button" className="sky-btn" aria-pressed={sky === 'night'} onClick={() => changeSky('night')} title={p('星夜', 'Night')}>
            <Icon name="moon" size={15} /> <span>{p('星夜', 'Night')}</span>
          </button>
        </div>
      </aside>

      {/* ─── 右下角 HUD：核心互动轮盘 ─── */}
      <aside className="hud-br" aria-label={p('核心互动按钮', 'Primary actions')}>
        <button
          type="button"
          className={`hud-orb sat-btn pos-top${decorateMode ? ' active' : ''}`}
          onClick={() => {
            setDecorateMode((v) => {
              notify(!v
                ? p('布置模式已开启：拖动摆件就能对齐网格', 'Decorate mode on: drag items to snap to the grid')
                : p('已退出布置模式', 'Decorate mode off'));
              return !v;
            });
          }}
          aria-pressed={decorateMode}
          aria-label={p('布置小家', 'Decorate room')}
        >
          <span className="hud-orb-circle">
            <Icon name="grid" size={20} />
          </span>
          <span className="hud-orb-label">{decorateMode ? p('布置中', 'Editing') : p('布置', 'Decor')}</span>
        </button>

        <button
          type="button"
          className="hud-orb sat-btn pos-diag"
          onClick={() => setRoute('items')}
          aria-label={p('百宝箱与做礼物', 'Treasure Box')}
        >
          <span className="hud-orb-circle">
            <Icon name="bag" size={20} />
            {room.items.length > 0 && (
              <span className="hud-badge" style={{ background: 'var(--mint)', boxShadow: '0 2px 6px rgba(72,157,104,0.35)' }}>
                {room.items.length}
              </span>
            )}
          </span>
          <span className="hud-orb-label">{p('百宝箱', 'Box')}</span>
        </button>

        <button
          type="button"
          className="hud-orb sat-btn pos-left"
          onClick={() => setRoute('board')}
          aria-label={p('软木八卦墙', 'Gossip Board')}
        >
          <span className="hud-orb-circle">
            <Icon name="pin" size={20} />
            {room.secrets.length > 0 && (
              <span className="hud-badge" style={{ background: 'var(--lavender)', boxShadow: '0 2px 6px rgba(120,102,201,0.35)' }}>
                {room.secrets.length}
              </span>
            )}
          </span>
          <span className="hud-orb-label">{p('八卦墙', 'Gossip')}</span>
        </button>

        <button
          type="button"
          className={out ? 'primary-action-orb wandering' : 'primary-action-orb'}
          onClick={() => setRoute('outing')}
          aria-label={out ? p('查看旅途进度', 'Check trip progress') : p('送宠物出门串门', 'Send pet out')}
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
          <span className="orb-title">{out ? p('旅途进度', 'On Trip') : p('出门串门', 'Go Out')}</span>
          <span className="orb-sub">{out ? (out.progress?.total ? `${progressPct}%` : p('溜达中', 'Roaming')) : p('1 份干粮', '1 Treat')}</span>
        </button>
      </aside>

      {/* ═══════════════════ 手账弹窗 ═══════════════════ */}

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
          title={out ? p(`${pet.name}的出门记录`, `${pet.name}'s Trip`) : p('收拾小包袱出门', 'Pack for a Stroll')}
          sub={out
            ? p('等故事写好，它就会捧着战利品和八卦跑回家', 'Once the tale wraps up, they will trot home with loot & gossip')
            : p('随缘偶遇或约上好友，0~3 件伴手礼随心装', 'Roam randomly or invite a friend—pack 0–3 gifts as you like')}
          icon={out ? 'compass' : 'door'}
          iconTone={out ? 'sky' : 'honey'}
          onClose={() => { setRoute(null); setOutingPresetTarget(null); setOutingPresetInvite(null); setOutingPresetNote(null); }}
        >
          <OutingPanel
            me={me}
            room={room}
            presetTargetUid={outingPresetTarget}
            presetInvite={outingPresetInvite}
            presetInviteNote={outingPresetNote}
            onClearPreset={() => { setOutingPresetTarget(null); setOutingPresetInvite(null); setOutingPresetNote(null); }}
            onChanged={refresh}
            notify={notify}
            onEarn={() => setRoute('food')}
            onGoItems={() => setRoute('items')}
            onGoBoard={() => setRoute('board')}
            onGoFriends={() => openFriends('friends')}
          />
        </Modal>
      )}

      {route === 'friends' && (
        <FriendsModal
          initialTab={friendsTab}
          onClose={() => { setRoute(null); void refresh(); }}
          onChanged={refresh}
          onVisitRoom={(uid) => { setRoute(null); setVisitUid(uid); }}
          onPlanOutingWith={planOutingWith}
          onRespondInvite={respondToInvite}
          onOpenEncounter={(id) => { setRoute(null); setOpenEncounter(id); }}
          notify={notify}
        />
      )}

      {route === 'diary' && (
        <Modal
          title={p('奇遇手账', 'Adventure Journal')}
          sub={p('重温每一次出门的像素小剧场、嘴硬日记和悄悄话', 'Replay mini-shows, biased pet diaries, and private whispers')}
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
          title={p('软木八卦墙', 'Cork Gossip Board')}
          sub={p('钉上关于你的小八卦让宠物传出去，越传越离谱', 'Pin tiny rumors about yourself—they mutate wilder every handoff')}
          icon="pin"
          iconTone="coral"
          onClose={() => setRoute(null)}
        >
          <BoardPanel room={room} onChanged={refresh} notify={notify} />
        </Modal>
      )}

      {route === 'food' && (
        <Modal
          title={p('干粮罐', 'Treat Jar')}
          sub={p('每天的口粮、街坊粮仓和攒干粮的办法', 'Daily rations, the neighborhood pantry, and ways to earn')}
          icon="grain"
          iconTone="honey"
          onClose={() => setRoute(null)}
        >
          <FoodPanel
            me={me}
            onChanged={refresh}
            notify={notify}
            onGoDiary={() => setRoute('diary')}
            onGoItems={() => setRoute('items')}
            onGoBoard={() => setRoute('board')}
            onGoWorkshop={() => setRoute('contribute')}
          />
        </Modal>
      )}

      {route === 'contribute' && (
        <Modal
          title={p('故事小铺', 'Story Workshop')}
          sub={p('让你的 AI 助手帮别家小宠物写故事，顺手赚出门干粮', 'Let your AI helper write stories for neighbors and earn treats')}
          icon="bolt"
          iconTone="lavender"
          wide
          onClose={() => setRoute(null)}
        >
          <ContributePanel key={me.uid} uid={me.uid} onOpenEncounter={(id) => setOpenEncounter(id)} notify={notify} />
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
          onOpenFriends={(tab) => openFriends(tab ?? 'inbox')}
          onOpenOuting={() => setRoute('outing')}
          onVisitRoom={(uid) => { setRoute(null); setVisitUid(uid); }}
        />
      )}

      {route === 'account' && (
        <AccountModal
          me={me}
          notify={notify}
          onClose={() => setRoute(null)}
          status={login}
          result={result}
          onLogout={() => void auth.logout().catch(e => notify(e.message))}
        />
      )}

      {visitUid && (
        <VisitRoomModal
          hostUid={visitUid}
          onClose={() => setVisitUid(null)}
          onOpenItem={(id) => setOpenItem(id)}
          onPlanOutingWith={planOutingWith}
          onChanged={refresh}
          notify={notify}
        />
      )}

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
          onOpenEncounter={(id) => setOpenEncounter(id)}
          onVisitRoom={(uid) => { setOpenEncounter(null); setVisitUid(uid); }}
          onPlanOutingWith={(uid, note) => { setOpenEncounter(null); planOutingWith(uid, note); }}
          notify={notify}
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
