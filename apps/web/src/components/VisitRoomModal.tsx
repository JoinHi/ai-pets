// 只读串门弹窗：复用小木屋舞台参观好友房间、点摆件看流浪史与心愿、摸宠打招呼、留每日像素贴纸脚印。

import { useCallback, useEffect, useState } from 'react';
import { FOOTPRINT_STICKERS, RELATION_LABELS, formatHouseCode, type FootprintSticker, type RelationType } from '@pets/shared';
import { api, type VisitRoomPayload } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { Modal } from './Modal.tsx';
import { RoomView } from './RoomView.tsx';
import { Icon } from './Icon.tsx';
import { STICKER_META } from './FriendsModal.tsx';

export function VisitRoomModal({
  hostUid,
  onClose,
  onOpenItem,
  onPlanOutingWith,
  onChanged,
  notify,
}: {
  hostUid: string;
  onClose: () => void;
  onOpenItem: (itemId: string) => void;
  onPlanOutingWith: (uid: string) => void;
  onChanged: () => void;
  notify: (m: string) => void;
}) {
  const { lang, p, fmtDateTime } = useI18n();
  const [data, setData] = useState<VisitRoomPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.get<VisitRoomPayload>(`/api/rooms/${hostUid}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [hostUid]);

  useEffect(() => { void load(); }, [load]);

  async function leaveFootprint(sticker: FootprintSticker) {
    setBusy(true);
    try {
      await api.post(`/api/rooms/${hostUid}/footprints`, { sticker });
      const st = STICKER_META[sticker];
      notify(p(`已留下「${st.emoji} ${st.zh}」脚印！`, `Left a "${st.emoji} ${st.en}" footprint!`));
      await load();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addFriend() {
    if (!data?.room.pet) return;
    setBusy(true);
    try {
      const body = data.host.house_code ? { house_code: data.host.house_code } : { pet_id: data.room.pet.pet_id };
      const res = await api.post<{ auto_accepted?: boolean }>('/api/friends/requests', body);
      notify(res.auto_accepted
        ? p('你们已经互为街坊好友啦！', 'You are now friends!')
        : p('结缘申请已寄出！', 'Friend request sent!'));
      await load();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const pet = data?.room.pet;
  const relLabel = data?.pet_relationship
    ? (RELATION_LABELS[lang][data.pet_relationship.type as RelationType] ?? data.pet_relationship.type)
    : null;

  const foot = data && (
    <>
      <span className="meta grow">
        {data.host.house_code ? `${p('门牌号', 'Code')}: ${formatHouseCode(data.host.house_code)}` : ''}
      </span>
      {data.friendship === 'none' && (
        <button type="button" className="btn ghost small" disabled={busy} onClick={() => void addFriend()}>
          <Icon name="friends" size={14} /> {p('结为街坊好友', 'Add Friend')}
        </button>
      )}
      {data.friendship === 'pending_in' && (
        <button
          type="button"
          className="btn mint small"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api.post(`/api/friends/requests/${hostUid}/accept`);
              notify(p('已结为街坊好友！', 'You are now friends!'));
              await load();
              onChanged();
            } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
          }}
        >
          {p('同意成为好友', 'Accept Friend')}
        </button>
      )}
      {data.friendship === 'friends' && pet && (
        <button type="button" className="btn small" onClick={() => { onClose(); onPlanOutingWith(hostUid); }}>
          <Icon name="door" size={15} /> {p(`约 ${pet.name} 出门`, `Hang Out with ${pet.name}`)}
        </button>
      )}
    </>
  );

  return (
    <Modal
      title={data ? p(`串门 · ${data.host.nickname}的小木屋`, `Visiting ${data.host.nickname}'s Cottage`) : p('正在敲门串门……', 'Knocking on the door...')}
      sub={pet
        ? p(`轻点摆件可看流浪史与小心愿，轻点 ${pet.name} 可以摸摸头打招呼`, `Tap keepsakes for their lore & wishes, or tap ${pet.name} to say hi`)
        : undefined}
      icon="home"
      iconTone="mint"
      wide
      foot={foot ?? undefined}
      onClose={onClose}
    >
      {error && <p className="err">{error}</p>}
      {!data && !error && <p className="hint">{p('正在推开好友小屋的木门……', 'Stepping inside the cottage...')}</p>}

      {data && (
        <>
          <div className="visit-stage">
            <RoomView
              room={data.room}
              readOnly
              compact
              hostName={data.host.nickname}
              onOpenItem={onOpenItem}
            />
          </div>

          {pet && (
            <div className="visit-bio-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong style={{ color: 'var(--ink)' }}>{pet.name}</strong>
                <span className="meta">“{pet.catchphrase}”</span>
                {relLabel && data.pet_relationship && (
                  <span className="tag lavender" style={{ marginLeft: 0 }}>
                    {relLabel} · {p(`共游 ${data.pet_relationship.encounter_count} 次`, `${data.pet_relationship.encounter_count} trips`)}
                  </span>
                )}
              </div>
              <p className="hint" style={{ marginTop: 4 }}>{pet.personality}</p>
            </div>
          )}

          {/* ─── 留脚印像素贴纸栏 ─── */}
          <div className="section" style={{ marginTop: 18 }}>
            <div className="sec-head">
              <h3>{p('留下今天的串门脚印', 'Leave Today\'s Footprint')}</h3>
              <span className="aside">{p('每日限留 1 次', '1 per day')}</span>
            </div>
            {data.can_leave_footprint ? (
              <div className="sticker-bar">
                {FOOTPRINT_STICKERS.map((st) => {
                  const meta = STICKER_META[st];
                  return (
                    <button
                      key={st}
                      type="button"
                      className="sticker-btn"
                      disabled={busy}
                      onClick={() => void leaveFootprint(st)}
                    >
                      <span className="sticker-emoji">{meta.emoji}</span>
                      <span>{lang === 'en' ? meta.en : meta.zh}</span>
                    </button>
                  );
                })}
              </div>
            ) : data.my_footprint_today ? (
              <div className="empty" style={{ padding: '12px 16px' }}>
                {p(
                  `今天已经在这里留下了「${STICKER_META[data.my_footprint_today].emoji} ${STICKER_META[data.my_footprint_today].zh}」，明天再来串门吧！`,
                  `You already left "${STICKER_META[data.my_footprint_today].emoji} ${STICKER_META[data.my_footprint_today].en}" today—visit again tomorrow!`,
                )}
              </div>
            ) : null}
          </div>

          {data.footprints.length > 0 && (
            <div className="section">
              <div className="sec-head">
                <h3>{p('门口脚印簿', 'Doorstep Guestbook')}</h3>
                <span className="aside">{data.footprints.length}</span>
              </div>
              <div className="footprint-chips">
                {data.footprints.map((fp) => {
                  const st = STICKER_META[fp.sticker] ?? STICKER_META.paw;
                  return (
                    <span key={fp.footprint_id} className="footprint-chip" title={fmtDateTime(fp.created_at)}>
                      <span>{st.emoji}</span>
                      <b>{fp.visitor_pet_name ?? fp.visitor_nickname}</b>
                      <span className="meta">{lang === 'en' ? st.en : st.zh}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
