import { useState } from 'react';
import { LIMITS, OUTING_COST_GRAINS, RECALL_REFUND_SEC, formatFood } from '@pets/shared';
import { api, type Me, type Room } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { spriteUrl } from '../pixel.ts';
import { Icon } from './Icon.tsx';

const minutesSince = (ms: number) => Math.max(0, Math.round((Date.now() - ms) / 60000));

export function OutingPanel({
  me,
  room,
  onChanged,
  notify,
  onEarn,
  onGoItems,
  onGoBoard,
}: {
  me: Me;
  room: Room;
  onChanged: () => void;
  notify: (m: string) => void;
  onEarn: () => void;
  onGoItems?: () => void;
  onGoBoard?: () => void;
}) {
  const { lang, p, fmtTime } = useI18n();
  const [mode, setMode] = useState<'pair' | 'solo'>('pair');
  const [items, setItems] = useState<string[]>([]);
  const [secret, setSecret] = useState<string>('');
  const [tip, setTip] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRecall, setConfirmRecall] = useState(false);
  const pet = room.pet!;
  const out = room.outing;

  const stageLabels = lang === 'en'
    ? ['Story Pitch', 'Scenes', 'Gossip', 'Voice Polish', 'Diaries', 'Mini-Show', 'Review', 'Memories']
    : ['双大纲竞选', '写分幕', '传八卦', '去AI润色', '写日记', '排小剧场', '审稿', '长进记忆'];

  async function recall() {
    setBusy(true);
    setError(null);
    try {
      const { refunded } = await api.post<{ refunded: number }>('/api/outings/recall');
      notify(refunded > 0
        ? p(`${pet.name}回家啦，退回 ${formatFood(refunded)} 份干粮`, `${pet.name} is home. ${formatFood(refunded)} Treat refunded`)
        : p(`${pet.name}回家啦`, `${pet.name} is home`));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setConfirmRecall(false);
      setBusy(false);
      onChanged();
    }
  }

  if (out) {
    const refundAt = out.started_at + RECALL_REFUND_SEC * 1000;
    const refundable = Date.now() >= refundAt;
    const prog = out.progress;
    const pct = prog && prog.total ? Math.round((prog.done / prog.total) * 100) : 0;
    const writing = out.status === 'in_encounter' && prog?.encounter_status !== 'done';
    const done = out.status === 'in_encounter' && prog?.encounter_status === 'done';
    const doneStageCount = done ? stageLabels.length : Math.round((pct / 100) * stageLabels.length);

    return (
      <>
        <div className="journey-banner">
          <div className="journey-hero">
            <div className="journey-pet-orb">
              <img src={spriteUrl(pet, pet.pet_id, 'pet')} width={42} height={42} className="px" alt={pet.name} />
            </div>
            <div>
              <h3 style={{ fontSize: 17, fontWeight: 800, color: 'var(--ink)' }}>
                {out.mode === 'pair'
                  ? p(`${pet.name}正在结伴串门`, `${pet.name} is out on a pair hangout`)
                  : p(`${pet.name}正在独自探险`, `${pet.name} is on a solo stroll`)}
              </h3>
              <p className="hint" style={{ marginTop: 2 }}>
                {p(`已出发 ${minutesSince(out.started_at)} 分钟`, `Out for ${minutesSince(out.started_at)} min`)} · {
                  out.status === 'waiting'
                    ? p('街角闲逛中，等着撞见小伙伴', 'Wandering the street, waiting to bump into a friend')
                    : done
                      ? p('故事写好啦，正往小木屋跑', 'Tale is done—trotting back home!')
                      : p('街坊写手们正在一笔一笔把故事写完', 'Neighborhood writers are stitching the tale together')
                }
              </p>
            </div>
          </div>

          {out.status === 'waiting' && (
            <p className="hint">
              {out.mode === 'pair'
                ? p(
                    '小家伙正在老街晃悠，优先撞见同语言的小伙伴；等久了也会跨语言奇遇，上演超好笑的“双语罗生门”！只要故事小铺有写手接单就会马上开写。',
                    'Your pet is roaming the block—matching same-language pals first, or kicking off a hilarious cross-language "Bilingual Rashomon" if nobody else is around!',
                  )
                : p(
                    '一个人背着小包袱溜达去啦，等故事小铺的写手接单就能写下它的街角奇遇。',
                    'Off exploring with a tiny satchel! A writer from the Story Workshop will pick up their tale shortly.',
                  )}
            </p>
          )}

          {writing && (
            <>
              <p className="hint">{p('它在外面撞见大事啦！故事正经过多轮精修慢慢写成：', 'Something happened out there! The story is going through our craft pipeline:')}</p>
              <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={p('写作进度', 'Story progress')}>
                <div style={{ width: `${pct}%` }} />
              </div>
              <p className="meta">
                {p(`已完成 ${prog?.done ?? 0} / ${prog?.total ?? '?'} 个小节（${pct}%）`, `Completed ${prog?.done ?? 0} / ${prog?.total ?? '?'} chapters (${pct}%)`)}
              </p>
              <div className="steps">
                {stageLabels.map((label, idx) => (
                  <span key={label} className={idx < doneStageCount ? 'done' : undefined}>
                    {idx < doneStageCount ? '✓ ' : ''}{label}
                  </span>
                ))}
              </div>
            </>
          )}

          {done && (
            <p style={{ fontWeight: 700, color: 'var(--ink)' }}>
              {p(
                `故事已经写好啦！${pet.name}正捧着战利品往家赶，预计 ${out.return_at ? fmtTime(out.return_at) : '稍后'} 推门回家。`,
                `The tale is ready! ${pet.name} is trotting home with their loot—expected around ${out.return_at ? fmtTime(out.return_at) : 'soon'}.`,
              )}
            </p>
          )}
        </div>

        <div className="empty" style={{ marginTop: 16 }}>
          {p('回家后信箱会自动亮起新来信，在「奇遇手账」里就能看像素小剧场、嘴硬日记和悄悄话。', 'Once they are back, a fresh letter pops into your Mailbox—unlocking the pixel mini-show, diary, and private whisper!')}
        </div>

        {out.status === 'waiting' && (
          <div className="recall-row">
            <p className="hint">
              {refundable
                ? p('还没有写手动笔。现在叫它回家，干粮全额退回。', 'No writer has started yet. Call your pet home now for a full refund.')
                : p(`想叫它回家？${fmtTime(refundAt)} 之后召回才退干粮。`, `Want your pet back? Treats are refunded only after ${fmtTime(refundAt)}.`)}
            </p>
            {confirmRecall ? (
              <span className="recall-actions">
                <button type="button" className="btn ghost small" disabled={busy} onClick={() => setConfirmRecall(false)}>{p('再等等', 'Keep waiting')}</button>
                <button type="button" className="btn coral small" disabled={busy} onClick={() => void recall()}>{p('不退干粮，召回', 'Recall, no refund')}</button>
              </span>
            ) : (
              <button type="button" className="btn ghost small" disabled={busy} onClick={() => { if (refundable) void recall(); else setConfirmRecall(true); }}>
                {p('召回', 'Call home')}
              </button>
            )}
          </div>
        )}
        {writing && (
          <p className="hint" style={{ marginTop: 12 }}>
            {p('故事动笔后就不能召回了。要是太久没人接着写，它会自己回家，干粮全额退回。', 'Once writing starts, your pet cannot be recalled. If the story stalls for too long, your pet comes home with a full refund.')}
          </p>
        )}
        {error && <p className="err">{error}</p>}

        <div className="earn-tip">
          <p>{p('等它回家的时候，看看怎么攒下次出门的干粮。', 'While you wait, see how to get Treats for the next outing.')}</p>
          <button type="button" className="btn small" onClick={onEarn}>
            <Icon name="grain" size={15} /> {p('看看怎么攒', 'Ways to earn')}
          </button>
        </div>
      </>
    );
  }

  const available = room.items.filter((i) => i.status === 'room' && !i.is_treasured);
  const secrets = room.secrets.filter((s) => s.status === 'home');
  const cost = OUTING_COST_GRAINS[mode];
  const needItems = mode === 'pair' ? 2 : 0;
  const poor = me.food_grains < cost;

  function toggle(id: string) {
    setItems((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 3 ? cur : [...cur, id]);
  }

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/outings', { mode, item_ids: items, secret_id: secret || null, tip: tip || null, lang });
      setItems([]); setSecret(''); setTip('');
      notify(p(`${pet.name}背上小包袱出门溜达啦！`, `${pet.name} shouldered their little satchel and headed out!`));
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const blocker = poor
    ? me.pantry_ready
      ? p('干粮不够啦，街坊粮仓里有写手留的口粮，可以去领一份。', 'Not enough Treats, but writers left some in the neighborhood pantry for you.')
      : p('干粮不够啦，口粮每天刷新一次，也可以看看别的攒法。', 'Not enough Treats. Rations reset once a day, or see other ways to earn.')
    : items.length < needItems
      ? p(`结伴串门要带 ${needItems} 到 3 件伴手礼，还差 ${needItems - items.length} 件。`, `Pack ${needItems}–3 gifts for a pair hangout (${needItems - items.length} more needed).`)
      : null;

  return (
    <form onSubmit={go}>
      <div className="section">
        <div className="sec-head"><h3>{p('选一种出门方式', 'Choose an Outing')}</h3></div>
        <div className="mode-grid" role="radiogroup" aria-label={p('出门方式', 'Outing mode')}>
          <button type="button" role="radio" className="mode" aria-checked={mode === 'pair'} onClick={() => setMode('pair')}>
            <div className="mode-top">
              <span className="mode-ico"><Icon name="sparkle" size={19} /></span>
              <span className="mode-check" aria-hidden>{mode === 'pair' && <Icon name="check" size={14} />}</span>
            </div>
            <b>{p('结伴串门', 'Pair Hangout')}</b>
            <span>{p('撞见别人家的小宠物，交换伴手礼、互传离谱八卦', 'Bump into another player\'s pet, swap gifts, and trade rumors')}</span>
          </button>
          <button type="button" role="radio" className="mode solo" aria-checked={mode === 'solo'} onClick={() => setMode('solo')}>
            <div className="mode-top">
              <span className="mode-ico"><Icon name="compass" size={19} /></span>
              <span className="mode-check" aria-hidden>{mode === 'solo' && <Icon name="check" size={14} />}</span>
            </div>
            <b>{p('独自探险', 'Solo Stroll')}</b>
            <span>{p('偶遇街角怪街坊，还有机会捡回漂流瓶或神秘小物', 'Meet eccentric local NPCs and maybe bring home a street find')}</span>
          </button>
        </div>
      </div>

      <div className="section">
        <div className="sec-head">
          <h3>{p('打包伴手礼', 'Pack Little Gifts')}</h3>
          <span className="aside">
            {mode === 'pair' ? p('需 2~3 件', 'Pick 2–3') : p('最多 3 件，可不带', 'Up to 3, optional')} · {p(`已选 ${items.length}`, `${items.length} picked`)}
          </span>
        </div>
        {available.length === 0 ? (
          <div className="empty">
            <p>{p('小木屋里还没有能带出门的伴手礼（珍藏宝贝会自动留在家里）。', 'No packable gifts in your room yet (keepsakes stay safely at home).')}</p>
            {onGoItems && (
              <button type="button" className="btn mint small" style={{ marginTop: 10 }} onClick={onGoItems}>
                <Icon name="gift" size={15} /> {p('去百宝箱做礼物', 'Craft a Gift')}
              </button>
            )}
          </div>
        ) : (
          <div className="pick-grid">
            {available.map((it) => {
              const picked = items.includes(it.item_id);
              return (
                <button
                  type="button"
                  key={it.item_id}
                  className="pick"
                  aria-pressed={picked}
                  onClick={() => toggle(it.item_id)}
                  disabled={!picked && items.length >= 3}
                >
                  {picked && <span className="pick-mark" aria-hidden><Icon name="check" size={12} /></span>}
                  <span className="pick-pedestal">
                    <img src={spriteUrl(it, it.item_id, 'item')} width={36} height={36} className="px" alt="" />
                  </span>
                  <span className="clip">{it.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="section">
        <div className="sec-head">
          <h3>{p('塞一条八卦进兜里', 'Tuck In a Gossip Note')}</h3>
          <span className="aside">{secret ? p('已选 1 条 · 再点取消', '1 picked · tap to clear') : p('可选 · 不带也行', 'Optional')}</span>
        </div>
        {secrets.length === 0 ? (
          <div className="empty" style={{ padding: '14px 16px' }}>
            <span>{p('八卦墙还空空的，', 'Your Gossip Board is empty—')}</span>
            {onGoBoard ? (
              <button type="button" className="link-btn" style={{ padding: '0 4px' }} onClick={onGoBoard}>
                {p('先去钉一条八卦 →', 'pin a rumor first →')}
              </button>
            ) : p('可以先去八卦墙写一条。', 'pin one on the Gossip Board first.')}
          </div>
        ) : (
          <div className="secret-pick-list" role="radiogroup" aria-label={p('带一条八卦', 'Pick a gossip note')}>
            {secrets.map((s) => {
              const active = secret === s.secret_id;
              return (
                <button
                  type="button"
                  key={s.secret_id}
                  role="radio"
                  aria-checked={active}
                  className={`secret-pick${s.generation > 0 ? ' heard' : ''}`}
                  onClick={() => setSecret(active ? '' : s.secret_id)}
                >
                  <span className="secret-pick-check" aria-hidden>
                    {active && <Icon name="check" size={13} />}
                  </span>
                  <span className="secret-pick-text">
                    {s.generation > 0 && (
                      <span className="tag lavender" style={{ marginLeft: 0, marginRight: 6 }}>
                        {p(`第 ${s.generation} 手`, `Gen ${s.generation}`)}
                      </span>
                    )}
                    {s.current_text}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="section">
        <label className="field" style={{ marginBottom: 0 }}>
          <span className="label">
            {p('临行小叮嘱', 'Parting Tip')}
            <span className="opt">{p('可选 · 出门前嘱咐一句', 'optional')}</span>
          </span>
          <input
            type="text"
            value={tip}
            onChange={(e) => setTip(e.target.value)}
            maxLength={LIMITS.tip}
            placeholder={p('别再被两句好话哄走好东西啦', 'Do not get sweet-talked out of your good trinkets again')}
          />
          <span className="help">{p('它可能会乖乖记在心里，也可能完全会错意并歪打正着。', 'They might obey—or hilariously misread it in a way that somehow works out.')}</span>
        </label>
      </div>

      {error && <p className="err">{error}</p>}

      <div className="submit-bar">
        <p className={blocker && poor ? 'note warn' : 'note'}>
          {blocker ?? (
            lang === 'en'
              ? <>Costs <b>{formatFood(cost)}</b> Treat ({formatFood(me.food_grains - cost)} left after)</>
              : <>消耗 <b>{formatFood(cost)}</b> 份干粮，出发后还剩 {formatFood(me.food_grains - cost)} 份</>
          )}
        </p>
        {poor ? (
          <button type="button" className="btn big" onClick={onEarn}>
            <Icon name="grain" size={17} /> {me.pantry_ready ? p('去领口粮', 'Get a Treat') : p('看看怎么攒', 'Ways to earn')}
          </button>
        ) : (
          <button className="btn big" disabled={busy || items.length < needItems}>
            <Icon name="door" size={17} />
            {busy ? p('正在打包出发……', 'Packing satchel...') : p(`送${pet.name}出门`, `Send ${pet.name} Out`)}
          </button>
        )}
      </div>
    </form>
  );
}
