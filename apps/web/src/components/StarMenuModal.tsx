// 手账总菜单：入口网格 + 天色切换 + 语言切换（默认跟随浏览器）。

import { formatFood } from '@pets/shared';
import type { Me, Room } from '../api.ts';
import { useI18n, type LangMode } from '../i18n.tsx';
import { Modal } from './Modal.tsx';
import { Icon, type IconName } from './Icon.tsx';

export type ModalRoute =
  | null
  | 'menu'
  | 'outing'
  | 'diary'
  | 'friends'
  | 'items'
  | 'board'
  | 'contribute'
  | 'food'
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
  const { p, mode, setMode } = useI18n();

  const tiles: AppTile[] = [
    {
      route: 'outing',
      name: room.outing ? p('旅途近况', 'Trip Tracker') : p('出门串门', 'Go Out'),
      sub: room.outing ? p('看看在外进度', 'Check progress') : p('背礼物去偶遇', 'Pack & roam'),
      icon: room.outing ? 'compass' : 'door',
      tone: 'honey',
      badge: room.outing ? p('在外', 'Out') : undefined,
      badgeTone: 'honey',
    },
    {
      route: 'diary',
      name: p('奇遇手账', 'Journal'),
      sub: p('小剧场与日记', 'Shows & diaries'),
      icon: 'book',
      tone: 'sky',
    },
    {
      route: 'friends',
      name: p('街坊好友', 'Neighbors'),
      sub: p('串门与约伴', 'Visit & hangout'),
      icon: 'friends',
      tone: 'mint',
      badge: me.pending_friends > 0 ? (me.pending_friends > 99 ? '99+' : me.pending_friends) : undefined,
      badgeTone: 'coral',
    },
    {
      route: 'items',
      name: p('百宝箱', 'Treasure Box'),
      sub: p('摆件与做礼物', 'Gifts & decor'),
      icon: 'bag',
      tone: 'mint',
      badge: room.items.length || undefined,
      badgeTone: 'soft',
    },
    {
      route: 'board',
      name: p('八卦墙', 'Gossip Board'),
      sub: p('留言与听来的', 'Notes & rumors'),
      icon: 'pin',
      tone: 'coral',
      badge: room.secrets.length || undefined,
      badgeTone: 'soft',
    },
    {
      route: 'contribute',
      name: p('故事小铺', 'Story Workshop'),
      sub: p('用 AI 工具帮写', 'Write with AI tools'),
      icon: 'bolt',
      tone: 'lavender',
    },
    {
      route: 'pet',
      name: p('宠物档案', 'Pet Passport'),
      sub: me.pet?.name ?? p('性格与习惯', 'Bio & quirks'),
      icon: 'paw',
      tone: 'peach',
    },
    {
      route: 'notes',
      name: p('小木屋信箱', 'Mailbox'),
      sub: p('归家与易手信', 'Home & trades'),
      icon: 'mail',
      tone: 'coral',
      badge: me.unread > 0 ? (me.unread > 99 ? '99+' : me.unread) : undefined,
      badgeTone: 'coral',
    },
    {
      route: 'account',
      name: p('小屋钥匙卡', 'Keycard'),
      sub: me.nickname,
      icon: 'user',
      tone: 'cream',
    },
  ];

  const langChoices: [LangMode, string][] = [
    ['auto', p('跟随浏览器', 'Auto')],
    ['zh', '中文'],
    ['en', 'EN'],
  ];

  return (
    <Modal
      title={p('铃铛镇手账', 'Bellbrook Notebook')}
      sub={p(
        `${me.nickname} · 口碑 ${me.reputation} · 干粮 ${formatFood(me.food_grains)} 份`,
        `${me.nickname} · Rep ${me.reputation} · ${formatFood(me.food_grains)} Treats`,
      )}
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
          {p('小木屋天色', 'Cottage Sky')}
        </span>
        <div className="sky-switcher" role="group" aria-label={p('天色氛围', 'Sky theme')}>
          <button type="button" className="sky-btn" aria-pressed={sky === 'day'} onClick={() => onChangeSky('day')}>
            <Icon name="sun" size={15} /> <span>{p('晴昼', 'Day')}</span>
          </button>
          <button type="button" className="sky-btn" aria-pressed={sky === 'dusk'} onClick={() => onChangeSky('dusk')}>
            <Icon name="sunset" size={15} /> <span>{p('暖暮', 'Dusk')}</span>
          </button>
          <button type="button" className="sky-btn" aria-pressed={sky === 'night'} onClick={() => onChangeSky('night')}>
            <Icon name="moon" size={15} /> <span>{p('星夜', 'Night')}</span>
          </button>
        </div>
      </div>

      <div className="starmenu-footer" style={{ marginTop: 10 }}>
        <span className="starmenu-footer-label">
          <Icon name="book" size={16} />
          {p('语言 / Language', 'Language / 语言')}
        </span>
        <div className="sky-switcher" role="group" aria-label={p('语言设置', 'Language')}>
          {langChoices.map(([m, label]) => (
            <button key={m} type="button" className="sky-btn" aria-pressed={mode === m} onClick={() => setMode(m)}>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
