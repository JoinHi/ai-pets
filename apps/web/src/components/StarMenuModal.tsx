// 星布谷地风手持「星讯终端」总菜单：
// 网格化应用入口（出门、手账、百宝箱、八卦板、算力站、宠物档案、信箱、通行证）+ 天色快捷切换。

import { formatFood } from '@pets/shared';
import type { Me, Room } from '../api.ts';
import { Modal } from './Modal.tsx';
import { Icon, type IconName } from './Icon.tsx';

export type ModalRoute =
  | null
  | 'menu'
  | 'outing'
  | 'diary'
  | 'items'
  | 'board'
  | 'contribute'
  | 'pet'
  | 'notes'
  | 'account';

export type SkyTheme = 'day' | 'dusk' | 'night';

interface AppTile {
  route: Exclude<ModalRoute, null | 'menu'>;
  name: string;
  sub: string;
  icon: IconName;
  tone: 'honey' | 'mint' | 'sky' | 'coral' | 'lavender' | 'peach' | 'cream';
  badge?: string | number;
  badgeTone?: 'coral' | 'soft' | 'honey';
}

export function StarMenuModal({
  me,
  room,
  sky,
  onChangeSky,
  onOpen,
  onClose,
}: {
  me: Me;
  room: Room;
  sky: SkyTheme;
  onChangeSky: (s: SkyTheme) => void;
  onOpen: (route: Exclude<ModalRoute, null | 'menu'>) => void;
  onClose: () => void;
}) {
  const tiles: AppTile[] = [
    {
      route: 'outing',
      name: room.outing ? '旅途追踪' : '出门串门',
      sub: room.outing ? '查看在外进度' : '带礼物去偶遇',
      icon: room.outing ? 'compass' : 'door',
      tone: 'honey',
      badge: room.outing ? '外出中' : undefined,
      badgeTone: 'honey',
    },
    {
      route: 'diary',
      name: '奇遇手账',
      sub: '小剧场与日记',
      icon: 'book',
      tone: 'sky',
    },
    {
      route: 'items',
      name: '百宝箱',
      sub: '摆件与做礼物',
      icon: 'bag',
      tone: 'mint',
      badge: room.items.length || undefined,
      badgeTone: 'soft',
    },
    {
      route: 'board',
      name: '八卦墙',
      sub: '留言与听来的',
      icon: 'pin',
      tone: 'coral',
      badge: room.secrets.length || undefined,
      badgeTone: 'soft',
    },
    {
      route: 'contribute',
      name: '星际算力站',
      sub: 'AI 接单赚干粮',
      icon: 'bolt',
      tone: 'lavender',
      badge: `${formatFood(me.food_grains)}份`,
      badgeTone: 'soft',
    },
    {
      route: 'pet',
      name: '宠物档案',
      sub: me.pet?.name ?? '查看性格口癖',
      icon: 'paw',
      tone: 'peach',
    },
    {
      route: 'notes',
      name: '星海信箱',
      sub: '回家与易手信',
      icon: 'mail',
      tone: 'coral',
      badge: me.unread > 0 ? (me.unread > 99 ? '99+' : me.unread) : undefined,
      badgeTone: 'coral',
    },
    {
      route: 'account',
      name: '星主通行证',
      sub: me.nickname,
      icon: 'user',
      tone: 'cream',
    },
  ];

  return (
    <Modal
      title="星讯手账菜单"
      sub={`星主 ${me.nickname} · 信誉 ${me.reputation} · 干粮 ${formatFood(me.food_grains)} 份`}
      icon="menu"
      iconTone="lavender"
      onClose={onClose}
    >
      <div className="starmenu-grid">
        {tiles.map((t) => (
          <button
            key={t.route}
            type="button"
            className="starmenu-app"
            onClick={() => onOpen(t.route)}
          >
            {t.badge !== undefined && (
              <span className={`starmenu-app-badge${t.badgeTone && t.badgeTone !== 'coral' ? ` ${t.badgeTone}` : ''}`}>
                {t.badge}
              </span>
            )}
            <span className={`starmenu-app-ico ${t.tone}`}>
              <Icon name={t.icon} size={26} />
            </span>
            <span className="starmenu-app-name">{t.name}</span>
            <span className="starmenu-app-sub">{t.sub}</span>
          </button>
        ))}
      </div>

      <div className="starmenu-footer">
        <span className="starmenu-footer-label">
          <Icon name="sparkle" size={16} />
          小星球天色氛围
        </span>
        <div className="sky-switcher" role="group" aria-label="天色氛围">
          <button type="button" className="sky-btn" aria-pressed={sky === 'day'} onClick={() => onChangeSky('day')}>
            <Icon name="sun" size={15} /> <span>晴昼</span>
          </button>
          <button type="button" className="sky-btn" aria-pressed={sky === 'dusk'} onClick={() => onChangeSky('dusk')}>
            <Icon name="sunset" size={15} /> <span>暖暮</span>
          </button>
          <button type="button" className="sky-btn" aria-pressed={sky === 'night'} onClick={() => onChangeSky('night')}>
            <Icon name="moon" size={15} /> <span>星夜</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
