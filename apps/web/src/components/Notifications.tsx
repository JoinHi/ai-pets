// 星海信箱弹窗：按通知类型区分马卡龙色图标，轻松查阅宠物回家、物品易手与写手抢先看。

import { useEffect, useState } from 'react';
import { formatFood } from '@pets/shared';
import { api, type Notification } from '../api.ts';
import { Modal } from './Modal.tsx';
import { Icon, type IconName } from './Icon.tsx';

function describe(n: Notification): { text: string; icon: IconName; badgeCls: string } {
  const p = n.payload;
  switch (n.kind) {
    case 'pet_returned':
      return { text: `宠物回家了：${p.hook}`, icon: 'paw', badgeCls: 'journal-entry-badge' };
    case 'item_moved':
      return { text: `你做的「${p.name}」又换了主人${p.new_lore ? `：${p.new_lore}` : ''}`, icon: 'gift', badgeCls: 'journal-entry-badge mint' };
    case 'preview_ready':
      return {
        text: `你参与写作的《${p.title}》完成了${p.grains ? `，分到 ${formatFood(p.grains)} 份干粮` : ''}，可以抢先围观`,
        icon: 'bolt',
        badgeCls: 'journal-entry-badge lavender',
      };
    case 'pet_lost':
      return { text: `宠物在外面迷路了（${p.reason}），干粮已经退回`, icon: 'compass', badgeCls: 'journal-entry-badge mail' };
  }
}

export function Notifications({ onClose, onOpenEncounter, onOpenItem }: {
  onClose: () => void; onOpenEncounter: (id: string) => void; onOpenItem: (id: string) => void;
}) {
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
    <Modal title="星海信箱" sub="宠物归家、礼物易手与算力分成都会寄信告诉你" icon="mail" iconTone="coral" narrow onClose={onClose}>
      {list === null && <p className="hint">正在打开信箱取信……</p>}
      {list?.length === 0 && <div className="empty">信箱里干干净净，还没有新来信。</div>}
      <ul className="journal-list">
        {list?.map((n) => {
          const info = describe(n);
          return (
            <li key={n.notif_id}>
              <button type="button" className="journal-entry" onClick={() => open(n)}>
                <span className={info.badgeCls}>
                  <Icon name={info.icon} size={20} />
                </span>
                <span className="body">
                  <span style={{ display: 'block', fontWeight: n.read ? 500 : 800, color: 'var(--ink)' }}>
                    {!n.read && <span className="tag coral" style={{ marginLeft: 0, marginRight: 6 }}>新信</span>}
                    {info.text}
                  </span>
                  <span className="meta">
                    {new Date(n.created_at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </span>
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
