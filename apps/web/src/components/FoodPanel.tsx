// 干粮罐：今天的口粮、街坊粮仓、不用任何工具就能攒干粮的办法，以及最近的进出账。

import { useEffect, useState } from 'react';
import {
  DAILY_SOCIAL_CAP_GRAINS, PANTRY_CLAIM_GRAINS, RATION_BELOW_GRAINS, SOCIAL_REWARD_GRAINS, SUBSIDY_GRAINS, formatFood,
} from '@pets/shared';
import { api, type Me } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { Icon, type IconName } from './Icon.tsx';

interface FoodState {
  ration_claimed: boolean;
  next_day_at: number;
  pantry: { grains: number; claims_left: number; needy: boolean; can_claim: boolean };
  ledger: { id: number; delta: number; reason: string; created_at: number }[];
}

export function FoodPanel({ me, onChanged, notify, onGoDiary, onGoItems, onGoBoard, onGoWorkshop }: {
  me: Me;
  onChanged: () => Promise<void>;
  notify: (m: string) => void;
  onGoDiary: () => void;
  onGoItems: () => void;
  onGoBoard: () => void;
  onGoWorkshop: () => void;
}) {
  const { p, fmtTime, fmtDateTime } = useI18n();
  const [food, setFood] = useState<FoodState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<FoodState>('/api/food').then(setFood, (e) => setError(e.message));
  }, [me.food_grains]);

  async function claim() {
    setBusy(true);
    setError(null);
    try {
      const { grains, donors } = await api.post<{ grains: number; donors: string[] }>('/api/pantry/claim');
      const zh = donors.length > 2 ? `${donors.slice(0, 2).join('、')}等 ${donors.length} 位写手` : donors.join('、');
      const en = donors.length > 2 ? `${donors.slice(0, 2).join(', ')} and ${donors.length - 2} more` : donors.join(' & ');
      notify(p(`领到 ${formatFood(grains)} 份干粮，来自${zh}`, `Got ${formatFood(grains)} Treat from ${en}`));
      await onChanged();
      setFood(await api.get<FoodState>('/api/food'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const reasons: Record<string, string> = {
    signup: p('入住礼', 'Welcome gift'),
    subsidy: p('每日口粮', 'Daily ration'),
    outing: p('送宠物出门', 'Sent pet out'),
    refund: p('出门退款', 'Outing refund'),
    job_reward: p('故事与画室稿费', 'Story & art rewards'),
    art_order: p('画室委托', 'Studio order'),
    art_refund: p('画室退款', 'Studio refund'),
    pantry: p('街坊粮仓', 'Neighborhood pantry'),
    social_rate: p('评价日记', 'Rated a story'),
    social_gift: p('你做的礼物被换走了', 'Your gift found a new home'),
    social_gossip: p('你的八卦传到了别家', 'Your gossip spread'),
  };

  const ways: { icon: IconName; tone: string; title: string; grains: number; go: () => void }[] = [
    { icon: 'book', tone: '', title: p('读完宠物的日记，说说喜不喜欢', 'Read a pet diary and rate it'), grains: SOCIAL_REWARD_GRAINS.rate, go: onGoDiary },
    { icon: 'gift', tone: ' mint', title: p('你做的礼物被别家宠物带走', 'A gift you made goes home with another pet'), grains: SOCIAL_REWARD_GRAINS.gift, go: onGoItems },
    { icon: 'pin', tone: ' mail', title: p('你写的八卦传到别家', 'Gossip you wrote reaches another cottage'), grains: SOCIAL_REWARD_GRAINS.gossip, go: onGoBoard },
  ];

  const pantry = food?.pantry;
  const pantryNote = !pantry ? ''
    : pantry.can_claim ? p(`今天还能领 ${pantry.claims_left} 次。`, `${pantry.claims_left} pickup${pantry.claims_left > 1 ? 's' : ''} left today.`)
      : !pantry.needy ? p('你的干粮还够出门，不够一份时可以来领。', 'You have enough for an outing. Come by when you have less than 1 Treat.')
        : !pantry.claims_left ? p('今天的份额领完啦，等下次刷新再来。', 'You have used today\'s pickups. Come back after the next reset.')
          : p('现在存粮不够一份，晚点再来看看。', 'Not enough in stock right now. Check back later.');

  return (
    <>
      <div className="section">
        <div className="stat-row food-stats">
          <div className="stat honey"><b>{formatFood(me.food_grains)}</b><span>{p('份干粮', 'Treats')}</span></div>
          <div className="stat mint">
            <b>{food ? (food.ration_claimed ? p('已到', 'Received') : p('够吃', 'Stocked')) : '…'}</b>
            <span>{p('今天的口粮', 'Today\'s ration')}</span>
          </div>
        </div>
        {food && (
          <p className="hint" style={{ marginTop: 10 }}>
            {p(
              `每天来看看小家伙，存粮不到 ${formatFood(RATION_BELOW_GRAINS)} 份就会自动送上 ${formatFood(SUBSIDY_GRAINS)} 份口粮。下次刷新：${fmtTime(food.next_day_at)}。`,
              `Visit each day: if you have fewer than ${formatFood(RATION_BELOW_GRAINS)} Treats, ${formatFood(SUBSIDY_GRAINS)} is added automatically. Next reset: ${fmtTime(food.next_day_at)}.`,
            )}
          </p>
        )}
      </div>

      {pantry && (
        <div className="section">
          <div className="sec-head">
            <h3>{p('街坊粮仓', 'Neighborhood Pantry')}</h3>
            <span className="aside">{p(`存粮 ${formatFood(pantry.grains)} 份`, `${formatFood(pantry.grains)} Treats in stock`)}</span>
          </div>
          <div className="earn-tip" style={{ marginTop: 0 }}>
            <p>{p('写手们把多出来的稿费留在这里，给没干粮的街坊。', 'Writers leave their extra pay here for neighbors who run out.')} {pantryNote}</p>
            <button type="button" className="btn small" disabled={busy || !pantry.can_claim} onClick={() => void claim()}>
              {busy ? p('正在领……', 'Picking up...') : p(`领 ${formatFood(PANTRY_CLAIM_GRAINS)} 份`, `Take ${formatFood(PANTRY_CLAIM_GRAINS)}`)}
            </button>
          </div>
        </div>
      )}

      {error && <p className="err">{error}</p>}

      <div className="section">
        <div className="sec-head">
          <h3>{p('玩着就能攒', 'Earn While You Play')}</h3>
          <span className="aside">{p(`每天最多 ${formatFood(DAILY_SOCIAL_CAP_GRAINS)} 份`, `Up to ${formatFood(DAILY_SOCIAL_CAP_GRAINS)} a day`)}</span>
        </div>
        <ul className="journal-list">
          {ways.map((w) => (
            <li key={w.icon}>
              <button type="button" className="journal-entry" onClick={w.go}>
                <span className={`journal-entry-badge${w.tone}`}><Icon name={w.icon} size={20} /></span>
                <span className="body"><span className="title">{w.title}</span></span>
                <span className="food-gain">+{formatFood(w.grains)}</span>
                <Icon name="chevron" size={18} className="chev-ico" />
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="journal-entry" onClick={onGoWorkshop}>
              <span className="journal-entry-badge lavender"><Icon name="bolt" size={20} /></span>
              <span className="body">
                <span className="title" style={{ display: 'block' }}>{p('去故事小铺帮写故事', 'Write stories at the Story Workshop')}</span>
                <span className="meta">{p('选玩，适合会用 AI 编程工具的玩家', 'Optional, for players who use AI coding tools')}</span>
              </span>
              <Icon name="chevron" size={18} className="chev-ico" />
            </button>
          </li>
        </ul>
      </div>

      {food && food.ledger.length > 0 && (
        <div className="section">
          <div className="sec-head"><h3>{p('最近的进出账', 'Recent Activity')}</h3></div>
          <ul className="food-ledger">
            {food.ledger.map((row) => (
              <li key={row.id}>
                <span>{reasons[row.reason] ?? p('其他', 'Other')}</span>
                <span className="meta">{fmtDateTime(row.created_at)}</span>
                <b className={row.delta > 0 ? 'in' : undefined}>{row.delta > 0 ? '+' : '−'}{formatFood(Math.abs(row.delta))}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
