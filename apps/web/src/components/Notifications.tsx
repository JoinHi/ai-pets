// 小木屋信箱弹窗：宠物归家、礼物易手、写手抢先看和温和的迷路退款通知。

import { useEffect, useState } from 'react';
import { formatFood, type Lang } from '@pets/shared';
import { api, type Notification } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { Modal } from './Modal.tsx';
import { Icon, type IconName } from './Icon.tsx';

function describe(n: Notification, lang: Lang): { text: string; icon: IconName; badgeCls: string } {
  const pl = n.payload;
  const en = lang === 'en';
  const gain = pl.grains ? (en ? ` (+${formatFood(pl.grains)} Treats)` : `，干粮 +${formatFood(pl.grains)} 份`) : '';
  const shared = pl.shared ? (en ? ` ${formatFood(pl.shared)} over your limit went to the neighborhood pantry.` : `超出上限的 ${formatFood(pl.shared)} 份放进了街坊粮仓。`) : '';
  switch (n.kind) {
    case 'pet_returned':
      return {
        text: en ? `Home safe! ${pl.hook}` : `小家伙回家啦：${pl.hook}`,
        icon: 'paw',
        badgeCls: 'journal-entry-badge',
      };
    case 'item_moved':
      return {
        text: en
          ? `Your "${pl.name}" found a new home${gain}${pl.new_lore ? `: ${pl.new_lore}` : ''}`
          : `你做的「${pl.name}」又换了新主人${gain}${pl.new_lore ? `：${pl.new_lore}` : ''}`,
        icon: 'gift',
        badgeCls: 'journal-entry-badge mint',
      };
    case 'preview_ready':
      return {
        text: en
          ? `"${pl.title}" is finished${gain}—peek early!${shared}`
          : `你参与帮忙写的《${pl.title}》完稿啦${gain}，快抢先看看。${shared}`,
        icon: 'bolt',
        badgeCls: 'journal-entry-badge lavender',
      };
    case 'draft_paid':
      return {
        text: pl.reason === 'unfinished'
          ? (en ? `A story you worked on was never finished, but your chapters still pay${gain}.${shared}` : `有篇故事没能写完，你写好的部分稿费照付${gain}。${shared}`)
          : (en ? `A chapter you wrote was later revised by someone else. You still get your share${gain}.${shared}` : `你写的一节后来由别人改写了，稿费照样分你一份${gain}。${shared}`),
        icon: 'bolt',
        badgeCls: 'journal-entry-badge lavender',
      };
    case 'pet_lost':
      if (pl.reason === 'no_writer') {
        return {
          text: en
            ? 'No writer was free for too long, so your pet came home. Your Treats were refunded!'
            : '等了很久都没有写手有空，小家伙先回家啦，出门花的干粮已经退给你。',
          icon: 'compass',
          badgeCls: 'journal-entry-badge mail',
        };
      }
      return {
        text: en
          ? 'Your pet got turned around in the alleys and trotted back early—your Treats were refunded!'
          : '小家伙在老街转晕了提前溜达回家啦，出门花的干粮已经原路退回兜里！',
        icon: 'compass',
        badgeCls: 'journal-entry-badge mail',
      };
  }
}

export function Notifications({ onClose, onOpenEncounter, onOpenItem }: {
  onClose: () => void; onOpenEncounter: (id: string) => void; onOpenItem: (id: string) => void;
}) {
  const { lang, p, fmtDateTime } = useI18n();
  const [list, setList] = useState<Notification[] | null>(null);

  useEffect(() => {
    api.get<Notification[]>('/api/notifications').then((l) => {
      setList(l);
      if (l.some((n) => !n.read)) void api.post('/api/notifications/read');
    }, () => setList([]));
  }, []);

  function open(n: Notification) {
    if ((n.kind === 'pet_returned' || n.kind === 'preview_ready') && n.payload.encounter_id) onOpenEncounter(n.payload.encounter_id);
    else if (n.kind === 'item_moved') onOpenItem(n.payload.item_id);
  }

  return (
    <Modal
      title={p('小木屋信箱', 'Cottage Mailbox')}
      sub={p('宠物归家、礼物易手和帮写稿费都会悄悄寄信告诉你', 'Homecomings, gift sightings, and workshop rewards land right here')}
      icon="mail"
      iconTone="coral"
      narrow
      onClose={onClose}
    >
      {list === null && <p className="hint">{p('正在打开信箱取信……', 'Checking the mailbox...')}</p>}
      {list?.length === 0 && <div className="empty">{p('信箱里干干净净，还没有新来信。', 'All quiet—no new letters yet.')}</div>}
      <ul className="journal-list">
        {list?.map((n) => {
          const info = describe(n, lang);
          return (
            <li key={n.notif_id}>
              <button type="button" className="journal-entry" onClick={() => open(n)}>
                <span className={info.badgeCls}>
                  <Icon name={info.icon} size={20} />
                </span>
                <span className="body">
                  <span style={{ display: 'block', fontWeight: n.read ? 500 : 800, color: 'var(--ink)' }}>
                    {!n.read && <span className="tag coral" style={{ marginLeft: 0, marginRight: 6 }}>{p('新信', 'New')}</span>}
                    {info.text}
                  </span>
                  <span className="meta">{fmtDateTime(n.created_at)}</span>
                </span>
                <Icon name="chevron" size={18} className="chev-ico" />
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
