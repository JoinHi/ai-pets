// 物品图鉴详情卡：原图相框、简介、星愿便签、完整流浪时间线，使用内联确认卡替代原生 confirm。

import { useEffect, useState } from 'react';
import { api, type ItemDetail } from '../api.ts';
import { spriteUrl } from '../pixel.ts';
import { Modal } from './Modal.tsx';
import { Icon } from './Icon.tsx';

const fmt = (ms: number) => new Date(ms).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function ItemDetailModal({ itemId, myUid, onClose, onChanged, notify }: {
  itemId: string; myUid: string; onClose: () => void; onChanged: () => void; notify: (m: string) => void;
}) {
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRelease, setConfirmRelease] = useState(false);

  const load = () => api.get<ItemDetail>(`/api/items/${itemId}`).then(setItem, (e) => setError(e.message));
  useEffect(() => { void load(); }, [itemId]);

  async function act(fn: () => Promise<unknown>, msg: string) {
    try { await fn(); notify(msg); onChanged(); await load(); } catch (e) { setError((e as Error).message); }
  }

  const mine = item?.owner_uid === myUid;

  const foot = item && (
    confirmRelease ? (
      <div className="confirm-card">
        <p>放生后它会装进漂流瓶飘向星海，被别家独行探险的宠物捡走，确定放生吗？</p>
        <button type="button" className="btn ghost small" onClick={() => setConfirmRelease(false)}>再留一会儿</button>
        <button
          type="button"
          className="btn coral small"
          onClick={() => void act(async () => { await api.post(`/api/items/${item.item_id}/release`); onClose(); }, '已装进漂流瓶放生到星海')}
        >
          确认放生
        </button>
      </div>
    ) : (
      <>
        <button
          type="button"
          className="link-btn grow"
          onClick={() => void act(() => api.post('/api/reports', { target_kind: 'item', target_ref: item.item_id, reason: '' }), '已收到举报，我们会尽快处理')}
        >
          举报
        </button>
        {mine && item.status === 'room' && (
          <>
            {!item.is_treasured && (
              <button type="button" className="btn ghost small" onClick={() => setConfirmRelease(true)}>
                <Icon name="bottle" size={15} /> 放生漂流
              </button>
            )}
            <button
              type="button"
              className={item.is_treasured ? 'btn ghost small' : 'btn small'}
              onClick={() => void act(
                () => api.patch(`/api/items/${item.item_id}`, { is_treasured: !item.is_treasured }),
                item.is_treasured ? '已取消珍藏' : '已珍藏：它不会被带出门或放生',
              )}
            >
              <Icon name="star" size={15} />
              {item.is_treasured ? '取消珍藏' : '设为珍藏'}
            </button>
          </>
        )}
      </>
    )
  );

  return (
    <Modal
      title={item?.name ?? '正在查阅图鉴……'}
      sub={item && `${item.creator_nickname} 亲手制作 · 现归 ${item.owner_nickname} 收藏`}
      lead={item && (
        <span className="modal-head-ico mint" style={{ width: 46, height: 46 }}>
          <img src={spriteUrl(item, item.item_id, 'item')} width={34} height={34} className="px" alt="" />
        </span>
      )}
      onClose={onClose}
      foot={foot}
    >
      {error && <p className="err">{error}</p>}
      {item && (
        <>
          {item.detail_image_url && (
            <img src={item.detail_image_url} alt={item.name} className="specimen-photo" />
          )}

          <div className="specimen-desc">{item.description}</div>

          {item.wish_text && (
            <div className="whisper">
              <b>✦ 它的星海心愿</b>
              {item.wish_text}
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
            <span className="tag muted" style={{ marginLeft: 0 }}>易手 {item.trade_count} 次</span>
            {Boolean(item.is_treasured) && <span className="tag" style={{ marginLeft: 0 }}>★ 珍藏保护中</span>}
            {item.status === 'backpack' && <span className="tag sky" style={{ marginLeft: 0 }}>正跟着宠物在旅途中</span>}
          </div>

          <div className="section" style={{ marginTop: 22 }}>
            <div className="sec-head"><h3>星海流浪史</h3></div>
            {item.transfers.length === 0 ? (
              <div className="empty">它还没离开过造物者的小木屋，正期待第一次远行。</div>
            ) : (
              <ul className="timeline">
                {item.transfers.map((t, i) => (
                  <li key={i}>
                    <div className="timeline-card">
                      <div className="title">{t.new_lore ?? '换了新主人'}</div>
                      <div className="meta" style={{ marginTop: 3 }}>
                        {fmt(t.created_at)}{t.location_name ? ` · 在 ${t.location_name}` : ''} · 从 {t.from_pet ?? t.from_nickname ?? '星海路边'} 到 {t.to_pet ?? t.to_nickname}
                      </div>
                      {t.item_voice && <div className="setting" style={{ marginBottom: 0, marginTop: 6 }}>“{t.item_voice}”</div>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {item.sightings.length > 0 && (
            <div className="section">
              <div className="sec-head"><h3>被别家宠物瞥见过</h3></div>
              <ul className="journal-list">
                {item.sightings.map((s, i) => (
                  <li key={i} className="worker-card">
                    <div className="text"><span className="title">{s.pet_name}</span>：{s.note}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
