// 物品图鉴详情卡：原图相框、来历故事、心愿便签、完整流浪时间线。

import { useEffect, useState } from 'react';
import { api, type ItemDetail } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { spriteUrl } from '../pixel.ts';
import { Modal } from './Modal.tsx';
import { Icon } from './Icon.tsx';

export function ItemDetailModal({ itemId, myUid, onClose, onChanged, notify }: {
  itemId: string; myUid: string; onClose: () => void; onChanged: () => void; notify: (m: string) => void;
}) {
  const { lang, p, fmtDateTime } = useI18n();
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRelease, setConfirmRelease] = useState(false);

  const load = () => api.get<ItemDetail>(`/api/items/${itemId}`).then(setItem, (e) => setError(e.message));
  useEffect(() => { void load(); }, [itemId, lang]);

  async function act(fn: () => Promise<unknown>, msg: string) {
    try { await fn(); notify(msg); onChanged(); await load(); } catch (e) { setError((e as Error).message); }
  }

  const mine = item?.owner_uid === myUid;

  const foot = item && (
    confirmRelease ? (
      <div className="confirm-card">
        <p>{p('装进漂流瓶放生后，它会顺着风飘到街角，被别家独自探险的宠物捡走，确定放生吗？', 'Setting it adrift sends it out onto the street where another solo-wandering pet might find it. Let it go?')}</p>
        <button type="button" className="btn ghost small" onClick={() => setConfirmRelease(false)}>{p('再留一会儿', 'Keep a Bit Longer')}</button>
        <button
          type="button"
          className="btn coral small"
          onClick={() => void act(
            async () => { await api.post(`/api/items/${item.item_id}/release`); onClose(); },
            p('已经装进漂流瓶放出去啦', 'Sent drifting into the neighborhood!'),
          )}
        >
          {p('确认放生', 'Set Adrift')}
        </button>
      </div>
    ) : (
      <>
        <button
          type="button"
          className="link-btn grow"
          onClick={() => void act(
            () => api.post('/api/reports', { target_kind: 'item', target_ref: item.item_id, reason: '' }),
            p('已收到反馈，我们会尽快查看', 'Report received—we will take a look'),
          )}
        >
          {p('举报', 'Report')}
        </button>
        {mine && item.status === 'room' && (
          <>
            {!item.is_treasured && (
              <button type="button" className="btn ghost small" onClick={() => setConfirmRelease(true)}>
                <Icon name="bottle" size={15} /> {p('放生漂流', 'Set Adrift')}
              </button>
            )}
            <button
              type="button"
              className={item.is_treasured ? 'btn ghost small' : 'btn small'}
              onClick={() => void act(
                () => api.patch(`/api/items/${item.item_id}`, { is_treasured: !item.is_treasured }),
                item.is_treasured
                  ? p('已取消珍藏', 'Removed from keepsakes')
                  : p('已设为珍藏：它不会被带出门或放生', 'Marked as keepsake: safe at home forever'),
              )}
            >
              <Icon name="star" size={15} />
              {item.is_treasured ? p('取消珍藏', 'Unkeep') : p('设为珍藏', 'Keep Safe')}
            </button>
          </>
        )}
      </>
    )
  );

  return (
    <Modal
      title={item?.name ?? p('正在翻开卡片……', 'Opening keepsake card...')}
      sub={item && p(
        `${item.creator_nickname} ${item.art_source==='hand'?'亲手绘制':item.art_source==='ai'?'AI 绘制':item.art_source==='mixed'?'与 AI 共绘':'制作'} · 现归 ${item.owner_nickname} 收藏`,
        `${item.art_source==='hand'?'Drawn':item.art_source==='ai'?'AI generated':item.art_source==='mixed'?'AI co-created':'Crafted'} by ${item.creator_nickname} · Currently with ${item.owner_nickname}`,
      )}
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
              <b>✦ {p('它的小心愿', 'Its Secret Wish')}</b>
              {item.wish_text}
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
            <span className="tag muted" style={{ marginLeft: 0 }}>
              {p(`已易手 ${item.trade_count} 次`, `Traded ${item.trade_count} time${item.trade_count === 1 ? '' : 's'}`)}
            </span>
            {Boolean(item.is_treasured) && <span className="tag" style={{ marginLeft: 0 }}>★ {p('珍藏保护中', 'Keepsake')}</span>}
            {item.status === 'backpack' && <span className="tag sky" style={{ marginLeft: 0 }}>{p('正揣在宠物包袱里', 'Packed for a trip')}</span>}
          </div>

          <div className="section" style={{ marginTop: 22 }}>
            <div className="sec-head"><h3>{p('它的流浪史', 'Travel History')}</h3></div>
            {item.transfers.length === 0 ? (
              <div className="empty">{p('它还没离开过造物者的小木屋，正期待第一次出门看看。', 'It has never left home yet—waiting for its first adventure.')}</div>
            ) : (
              <ul className="timeline">
                {item.transfers.map((t, i) => (
                  <li key={i}>
                    <div className="timeline-card">
                      <div className="title">{t.new_lore ?? p('换了新主人', 'Found a new home')}</div>
                      <div className="meta" style={{ marginTop: 3 }}>
                        {fmtDateTime(t.created_at)}
                        {t.location_name ? p(` · 在 ${t.location_name}`, ` · at ${t.location_name}`) : ''}
                        {p(
                          ` · 从 ${t.from_pet ?? t.from_nickname ?? '街角路边'} 到 ${t.to_pet ?? t.to_nickname}`,
                          ` · from ${t.from_pet ?? t.from_nickname ?? 'the street'} to ${t.to_pet ?? t.to_nickname}`,
                        )}
                      </div>
                      {t.item_voice && (
                        <div className="setting" style={{ marginBottom: 0, marginTop: 6 }}>
                          {lang === 'en' ? `"${t.item_voice}"` : `“${t.item_voice}”`}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {item.sightings.length > 0 && (
            <div className="section">
              <div className="sec-head"><h3>{p('被别家小宠物瞄见过', 'Spotted by Passing Pets')}</h3></div>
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
