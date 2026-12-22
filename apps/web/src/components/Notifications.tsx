// 小木屋信箱弹窗：宠物归家、礼物易手、写手抢先看、好友结缘、约伴纸条、客串惊喜与串门脚印通知。

import { useEffect, useState } from 'react';
import { formatFood, type FootprintSticker, type Lang } from '@pets/shared';
import { api, type Notification } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { Modal } from './Modal.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { STICKER_META } from './FriendsModal.tsx';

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
    case 'art':
      return {
        text: pl.status === 'done'
          ? (en ? 'Your designs are ready! Open AI Studio in ' + (pl.kind==='pet'?'Edit profile.':'Craft a Gift.') : '画稿到啦！去'+(pl.kind==='pet'?'宠物档案的编辑页':'百宝箱的礼物工坊')+'点「AI 帮我画」领取。')
          : (en ? 'Drawing unavailable. Any charge has been refunded.' : '画师没能完成委托，已退回所扣干粮。'),
        icon:'sparkle',badgeCls:'journal-entry-badge mint'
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
      if (pl.reason === 'guest_unavailable') {
        return {
          text: en
            ? 'Your friend\'s cottage wasn\'t available for a guest stroll right now—your 2 Treats were refunded in full!'
            : '好友小屋暂时不方便敲门兜风，小家伙先回家啦，2 份干粮已全额退回！',
          icon: 'home',
          badgeCls: 'journal-entry-badge mail',
        };
      }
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
    case 'friend_request':
      return {
        text: en
          ? `${pl.from_pet_name ? `${pl.from_pet_name} (${pl.from_nickname})` : pl.from_nickname} wants to be neighborhood friends!`
          : `${pl.from_pet_name ? `${pl.from_pet_name}（${pl.from_nickname}）` : pl.from_nickname} 想和你结为街坊好友！`,
        icon: 'friends',
        badgeCls: 'journal-entry-badge mint',
      };
    case 'friend_accepted':
      return {
        text: en
          ? `${pl.from_pet_name ? `${pl.from_pet_name} (${pl.from_nickname})` : pl.from_nickname} accepted your friend request—go visit or plan an outing!`
          : `${pl.from_pet_name ? `${pl.from_pet_name}（${pl.from_nickname}）` : pl.from_nickname} 同意了结缘申请，快去串门或约出门吧！`,
        icon: 'friends',
        badgeCls: 'journal-entry-badge mint',
      };
    case 'outing_invite':
      return {
        text: en
          ? `${pl.from_pet_name} (${pl.from_nickname}) sent an outing invite${pl.note ? `: "${pl.note}"` : '!'}`
          : `${pl.from_pet_name}（${pl.from_nickname}）寄来一张约伴纸条${pl.note ? `：「${pl.note}」` : '，约你家小家伙出门！'}`,
        icon: 'door',
        badgeCls: 'journal-entry-badge',
      };
    case 'invite_accepted':
      return {
        text: en
          ? `${pl.by_pet_name} (${pl.by_nickname}) joined your outing! Both pets are locked in waiting for a writer.`
          : `${pl.by_pet_name}（${pl.by_nickname}）赴约啦！两只小家伙已经碰头，等写手动笔。`,
        icon: 'sparkle',
        badgeCls: 'journal-entry-badge mint',
      };
    case 'invite_fallback': {
      const target = pl.target_pet_name || (en ? 'your friend' : '好友');
      const declined = pl.reason === 'declined';
      if (pl.mode === 'refund') {
        return {
          text: en
            ? `${declined ? `${target} couldn't make it` : `Invite to ${target} expired`}, so your pet came home with a full refund.`
            : `${declined ? `${target} 暂时没空` : `等 ${target} 的约伴纸条到期了`}，小家伙已回家并全额退回干粮。`,
          icon: 'compass',
          badgeCls: 'journal-entry-badge mail',
        };
      }
      return {
        text: en
          ? `${declined ? `${target} couldn't make it` : `Invite to ${target} expired`}—your pet wandered onto the open street to meet someone new!`
          : `${declined ? `${target} 暂时没空` : `等 ${target} 没等到`}，小家伙已自己溜去街角随缘串门啦！`,
        icon: 'compass',
        badgeCls: 'journal-entry-badge',
      };
    }
    case 'partner_recalled':
      if (pl.mode === 'refund') {
        return {
          text: en
            ? `${pl.by_pet_name || 'Your friend'} headed back before the story started—your pet came home with a full refund.`
            : `${pl.by_pet_name || '好友'}在写手动笔前临时回家了，你的小家伙也已全额退粮回家。`,
          icon: 'compass',
          badgeCls: 'journal-entry-badge mail',
        };
      }
      return {
        text: en
          ? `${pl.by_pet_name || 'Your friend'} headed back early—your pet switched to open stroll (free recall available anytime before writing starts).`
          : `${pl.by_pet_name || '好友'}临时提前回家了，你的小家伙已转去街角随缘串门（动笔前可随时免费召回）。`,
        icon: 'compass',
        badgeCls: 'journal-entry-badge',
      };
    case 'guest_outing_done':
      return {
        text: en
          ? `Surprise! ${pl.by_pet_name} (${pl.by_nickname}) treated your pet to a stroll: ${pl.hook}`
          : `惊喜手账！${pl.by_pet_name}（${pl.by_nickname}）请客敲门拉你家小家伙去兜风啦：${pl.hook}`,
        icon: 'sparkle',
        badgeCls: 'journal-entry-badge mint',
      };
    case 'room_footprint': {
      const st = STICKER_META[pl.sticker as FootprintSticker] ?? STICKER_META.paw;
      return {
        text: en
          ? `${pl.from_pet_name ? `${pl.from_pet_name} (${pl.from_nickname})` : pl.from_nickname} visited your cottage and left "${st.emoji} ${st.en}"!`
          : `${pl.from_pet_name ? `${pl.from_pet_name}（${pl.from_nickname}）` : pl.from_nickname} 来你小木屋串门，留下了「${st.emoji} ${st.zh}」！`,
        icon: 'home',
        badgeCls: 'journal-entry-badge mint',
      };
    }
  }
}

export function Notifications({
  onClose,
  onOpenEncounter,
  onOpenItem,
  onOpenFriends,
  onOpenOuting,
  onVisitRoom,
}: {
  onClose: () => void;
  onOpenEncounter: (id: string) => void;
  onOpenItem: (id: string) => void;
  onOpenFriends: (tab?: 'friends' | 'met' | 'inbox') => void;
  onOpenOuting: () => void;
  onVisitRoom: (uid: string) => void;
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
    if ((n.kind === 'pet_returned' || n.kind === 'preview_ready' || n.kind === 'guest_outing_done') && n.payload.encounter_id) {
      onOpenEncounter(n.payload.encounter_id);
    } else if (n.kind === 'item_moved' && n.payload.item_id) {
      onOpenItem(n.payload.item_id);
    } else if (n.kind === 'friend_request' || n.kind === 'outing_invite') {
      onOpenFriends('inbox');
    } else if (n.kind === 'friend_accepted') {
      onOpenFriends('friends');
    } else if (n.kind === 'invite_accepted' || n.kind === 'invite_fallback' || n.kind === 'partner_recalled') {
      onOpenOuting();
    } else if (n.kind === 'room_footprint' && n.payload.from_uid) {
      onVisitRoom(n.payload.from_uid);
    }
  }

  return (
    <Modal
      title={p('小木屋信箱', 'Cottage Mailbox')}
      sub={p('宠物归家、约伴纸条、惊喜兜风与串门脚印都会寄信告诉你', 'Homecomings, friend invites, surprise strolls, and cottage footprints land here')}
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
