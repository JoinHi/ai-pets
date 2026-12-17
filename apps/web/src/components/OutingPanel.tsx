import { useState } from 'react';
import { LIMITS, OUTING_COST_GRAINS, formatFood } from '@pets/shared';
import { api, type Me, type Room } from '../api.ts';
import { spriteUrl } from '../pixel.ts';
import { Icon } from './Icon.tsx';

const minutesSince = (ms: number) => Math.max(0, Math.round((Date.now() - ms) / 60000));
const clock = (ms: number) => new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
const STAGE_LABELS = ['大纲', '分幕', '八卦变异', '日记', '物品传说', '审稿', '记忆整理'] as const;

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
  const [mode, setMode] = useState<'pair' | 'solo'>('pair');
  const [items, setItems] = useState<string[]>([]);
  const [secret, setSecret] = useState<string>('');
  const [tip, setTip] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pet = room.pet!;
  const out = room.outing;

  if (out) {
    const p = out.progress;
    const pct = p && p.total ? Math.round((p.done / p.total) * 100) : 0;
    const writing = out.status === 'in_encounter' && p?.encounter_status !== 'done';
    const done = out.status === 'in_encounter' && p?.encounter_status === 'done';
    const doneStageCount = done ? STAGE_LABELS.length : Math.round((pct / 100) * STAGE_LABELS.length);

    return (
      <>
        <div className="journey-banner">
          <div className="journey-hero">
            <div className="journey-pet-orb">
              <img src={spriteUrl(pet, pet.pet_id, 'pet')} width={42} height={42} className="px" alt={pet.name} />
            </div>
            <div>
              <h3 style={{ fontSize: 17, fontWeight: 800, color: 'var(--ink)' }}>
                {pet.name}正在{out.mode === 'pair' ? '结伴串门' : '独自探险'}
              </h3>
              <p className="hint" style={{ marginTop: 2 }}>
                已出发 {minutesSince(out.started_at)} 分钟 · {out.status === 'waiting' ? '等待配对与算力接单' : done ? '故事已写完，正往回赶' : 'AI 写手接力创作中'}
              </p>
            </div>
          </div>

          {out.status === 'waiting' && (
            <p className="hint">
              {out.mode === 'pair'
                ? '正在星海街角闲逛，等着撞见另一只同样出门的宠物。只要有其他玩家（或官方保底节点）贡献算力，奇遇就会立刻开写！'
                : '一个人背着小包袱去探险了，等待算力节点接单写下它的街角奇遇。'}
            </p>
          )}

          {writing && (
            <>
              <p className="hint">它在外面遇到事了！故事正由社区算力一道一道接力写成：</p>
              <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="写作进度">
                <div style={{ width: `${pct}%` }} />
              </div>
              <p className="meta">已完成 {p?.done ?? 0} / {p?.total ?? '?'} 道工序（{pct}%）</p>
              <div className="steps">
                {STAGE_LABELS.map((label, idx) => (
                  <span key={label} className={idx < doneStageCount ? 'done' : undefined}>
                    {idx < doneStageCount ? '✓ ' : ''}{label}
                  </span>
                ))}
              </div>
            </>
          )}

          {done && (
            <p style={{ fontWeight: 700, color: 'var(--ink)' }}>
              故事已经写好啦！{pet.name}正捧着收获往小木屋赶，预计 <b>{out.return_at ? clock(out.return_at) : '稍后'}</b> 到家。
            </p>
          )}
        </div>

        <div className="empty" style={{ marginTop: 16 }}>
          回家后会自动给你寄一封星海来信，并在「奇遇手账」里解锁小剧场与悄悄话。
        </div>

        <div className="earn-tip">
          <p>等待的时候，可以让你的 AI 编程助手去帮别人家的宠物写奇遇，顺便赚下次出门的干粮！</p>
          <button type="button" className="btn small" onClick={onEarn}>
            <Icon name="bolt" size={15} /> 去算力站接单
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
      await api.post('/api/outings', { mode, item_ids: items, secret_id: secret || null, tip: tip || null });
      setItems([]); setSecret(''); setTip('');
      notify(`${pet.name}背上小包袱出门啦！`);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const blocker = poor
    ? '干粮不够啦，让 AI 助手去算力站接单写故事就能赚！'
    : items.length < needItems
      ? `结伴奇遇需要带 ${needItems} 到 3 件伴手礼，还差 ${needItems - items.length} 件。`
      : null;

  return (
    <form onSubmit={go}>
      <div className="section">
        <div className="sec-head"><h3>选择出行方式</h3></div>
        <div className="mode-grid" role="radiogroup" aria-label="出门方式">
          <button type="button" role="radio" className="mode" aria-checked={mode === 'pair'} onClick={() => setMode('pair')}>
            <div className="mode-top">
              <span className="mode-ico"><Icon name="sparkle" size={19} /></span>
              <span className="mode-check" aria-hidden>{mode === 'pair' && <Icon name="check" size={14} />}</span>
            </div>
            <b>结伴奇遇</b>
            <span>撞见别人家的小宠物，交换伴手礼、互传离谱八卦</span>
          </button>
          <button type="button" role="radio" className="mode solo" aria-checked={mode === 'solo'} onClick={() => setMode('solo')}>
            <div className="mode-top">
              <span className="mode-ico"><Icon name="compass" size={19} /></span>
              <span className="mode-check" aria-hidden>{mode === 'solo' && <Icon name="check" size={14} />}</span>
            </div>
            <b>独自探险</b>
            <span>偶遇街角 NPC，还有机会捡回漂流瓶或野生物品</span>
          </button>
        </div>
      </div>

      <div className="section">
        <div className="sec-head">
          <h3>打包伴手礼</h3>
          <span className="aside">{mode === 'pair' ? '需 2~3 件' : '最多 3 件，可不带'} · 已选 {items.length}</span>
        </div>
        {available.length === 0 ? (
          <div className="empty">
            <p>小木屋里还没有能带出门的伴手礼（珍藏品不会被带走）。</p>
            {onGoItems && (
              <button type="button" className="btn mint small" style={{ marginTop: 10 }} onClick={onGoItems}>
                <Icon name="gift" size={15} /> 去百宝箱做礼物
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
          <h3>塞一条八卦进兜里</h3>
          <span className="aside">{secret ? '已带 1 条 · 再点可取消' : '可选 · 不带也行'}</span>
        </div>
        {secrets.length === 0 ? (
          <div className="empty" style={{ padding: '14px 16px' }}>
            <span>八卦墙还是空的，</span>
            {onGoBoard ? (
              <button type="button" className="link-btn" style={{ padding: '0 4px' }} onClick={onGoBoard}>
                先去钉一条八卦 →
              </button>
            ) : '可以先去八卦墙写一条。'}
          </div>
        ) : (
          <div className="secret-pick-list" role="radiogroup" aria-label="带一条八卦">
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
                    {s.generation > 0 && <span className="tag lavender" style={{ marginLeft: 0, marginRight: 6 }}>第 {s.generation} 手</span>}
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
          <span className="label">主人锦囊<span className="opt">可选 · 出门前叮嘱一句</span></span>
          <input
            type="text"
            value={tip}
            onChange={(e) => setTip(e.target.value)}
            maxLength={LIMITS.tip}
            placeholder="别再被甜言蜜语骗走好东西了"
          />
          <span className="help">它可能会乖乖照做，也可能完全会错意。</span>
        </label>
      </div>

      {error && <p className="err">{error}</p>}

      <div className="submit-bar">
        <p className={blocker && poor ? 'note warn' : 'note'}>
          {blocker ?? <>消耗 <b>{formatFood(cost)}</b> 份干粮，出发后还剩 {formatFood(me.food_grains - cost)} 份</>}
        </p>
        {poor ? (
          <button type="button" className="btn big" onClick={onEarn}>
            <Icon name="bolt" size={17} /> 去接单赚干粮
          </button>
        ) : (
          <button className="btn big" disabled={busy || items.length < needItems}>
            <Icon name="door" size={17} />
            {busy ? '正在打包出发……' : `送${pet.name}出门`}
          </button>
        )}
      </div>
    </form>
  );
}
