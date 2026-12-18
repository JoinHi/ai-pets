// 街坊通讯录：我的门牌号与精准搜索、好友列表（联动宠宠关系）、偶遇熟宠结缘、约伴纸条、访客脚印与隐私开关。

import { useCallback, useEffect, useState } from 'react';
import {
  FRIEND_PAIR_OUTINGS_PER_DAY, RELATION_LABELS, formatHouseCode,
  type FootprintSticker, type Lang, type RelationType, type RoomVisibility,
} from '@pets/shared';
import {
  api, type FriendsPayload, type HouseLookupResult, type OutingInviteItem,
} from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { spriteUrl } from '../pixel.ts';
import { Modal } from './Modal.tsx';
import { Icon } from './Icon.tsx';

export const STICKER_META: Record<FootprintSticker, { emoji: string; zh: string; en: string }> = {
  paw: { emoji: '🐾', zh: '踩个爪印', en: 'Paw Print' },
  fish: { emoji: '🐟', zh: '塞条小鱼干', en: 'Dried Fish' },
  melon: { emoji: '🍉', zh: '路过吃瓜', en: 'Spilling Tea' },
  star: { emoji: '⭐', zh: '夸夸小屋', en: 'Cozy Star' },
};

function relLabel(type: string, lang: Lang): string {
  return RELATION_LABELS[lang][type as RelationType] ?? type;
}

function remainLabel(expiresAt: number, lang: Lang): string {
  const min = Math.max(1, Math.round((expiresAt - Date.now()) / 60_000));
  if (min >= 60) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return lang === 'en' ? `${h}h ${m}m left` : `剩余 ${h} 小时 ${m} 分`;
  }
  return lang === 'en' ? `${min} min left` : `剩余 ${min} 分钟`;
}

export function FriendsModal({
  initialTab = 'friends',
  onClose,
  onChanged,
  onVisitRoom,
  onPlanOutingWith,
  onRespondInvite,
  onOpenEncounter,
  notify,
}: {
  initialTab?: 'friends' | 'met' | 'inbox';
  onClose: () => void;
  onChanged: () => void;
  onVisitRoom: (uid: string) => void;
  onPlanOutingWith: (uid: string) => void;
  onRespondInvite: (inv: OutingInviteItem) => void;
  onOpenEncounter: (id: string) => void;
  notify: (m: string) => void;
}) {
  const { lang, p, fmtDateTime } = useI18n();
  const [tab, setTab] = useState<'friends' | 'met' | 'inbox'>(initialTab);
  const [data, setData] = useState<FriendsPayload | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [lookup, setLookup] = useState<HouseLookupResult | null>(null);
  const [lookupErr, setLookupErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [manageUid, setManageUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<FriendsPayload>('/api/friends');
      setData(res);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function doLookup(e: React.FormEvent) {
    e.preventDefault();
    const q = codeInput.trim();
    if (!q) return;
    setBusy(true);
    setLookupErr(null);
    setLookup(null);
    try {
      const res = await api.get<HouseLookupResult>(`/api/friends/lookup?code=${encodeURIComponent(q)}`);
      setLookup(res);
    } catch (err) {
      setLookupErr((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function act<T>(fn: () => Promise<T>, okMsg: string | ((res: T) => string)) {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      notify(typeof okMsg === 'string' ? okMsg : okMsg(res));
      await load();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendReq(body: { house_code?: string; pet_id?: string }, okMsg: string) {
    await act(async () => {
      const res = await api.post<{ status: string; auto_accepted?: boolean }>('/api/friends/requests', body);
      setLookup(null);
      setCodeInput('');
      return res;
    }, (res) => res.auto_accepted
      ? p('对方也正好在等你，你们已经互为街坊好友啦！', 'Mutual request—you are now friends!')
      : okMsg);
  }

  async function updatePrivacy(patch: { room_visibility?: RoomVisibility; allow_guest_outing?: boolean }) {
    await act(
      () => api.patch('/api/me/privacy', patch),
      p('小木屋串门设置已更新', 'Cottage privacy settings saved'),
    );
  }

  const inboxCount = (data?.incoming_requests.length ?? 0) + (data?.incoming_invites.length ?? 0);

  const visOptions: { key: RoomVisibility; zh: string; en: string }[] = [
    { key: 'friends_only', zh: '仅街坊好友', en: 'Friends Only' },
    { key: 'met', zh: '好友与奇遇对象', en: 'Friends & Met' },
    { key: 'public', zh: '所有人可串门', en: 'Everyone' },
    { key: 'private', zh: '关闭串门', en: 'Closed' },
  ];

  const tabs = (
    <div className="modal-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'friends'} onClick={() => setTab('friends')}>
        <Icon name="friends" size={15} />
        {p('我的好友', 'Friends')}{data ? ` (${data.friends.length})` : ''}
      </button>
      <button type="button" role="tab" aria-selected={tab === 'met'} onClick={() => setTab('met')}>
        <Icon name="paw" size={15} />
        {p('偶遇熟宠', 'Pets Met')}{data ? ` (${data.acquaintances.length})` : ''}
      </button>
      <button type="button" role="tab" aria-selected={tab === 'inbox'} onClick={() => setTab('inbox')}>
        <Icon name="mail" size={15} />
        {p('纸条与设置', 'Notes & Privacy')}
        {inboxCount > 0 && <span className="tag coral" style={{ marginLeft: 4 }}>{inboxCount}</span>}
      </button>
    </div>
  );

  return (
    <Modal
      title={p('街坊通讯录', 'Neighborhood Directory')}
      sub={p('凭门牌号或奇遇结缘，约好友同行、去小屋串门留脚印', 'Connect by house code or shared adventures, plan outings, and leave footprints')}
      icon="friends"
      iconTone="mint"
      wide
      tabs={tabs}
      onClose={onClose}
    >
      {/* ─── 门牌号与精准查找卡片 ─── */}
      {data && (
        <div className="friend-top-grid">
          <div className="house-code-card">
            <div>
              <div className="meta">{p('我的小屋门牌号', 'My House Code')}</div>
              <div className="house-code-val">{formatHouseCode(data.house_code)}</div>
            </div>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => void navigator.clipboard.writeText(formatHouseCode(data.house_code))
                .then(() => notify(p('门牌号已复制，快发给朋友吧', 'House code copied!')))
                .catch(() => notify(p('请手动复制', 'Please copy manually')))}
            >
              <Icon name="copy" size={14} /> {p('复制', 'Copy')}
            </button>
          </div>

          <form className="house-search-form" onSubmit={doLookup}>
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              maxLength={12}
              placeholder={p('输入 6 位门牌号精准查找（如 K7M-3P9）', 'Enter 6-char house code (e.g. K7M-3P9)')}
            />
            <button className="btn small" disabled={busy || !codeInput.trim()}>
              <Icon name="search" size={15} /> {p('查找', 'Find')}
            </button>
          </form>
        </div>
      )}

      {lookupErr && <p className="err">{lookupErr}</p>}
      {lookup && (
        <div className="worker-card friend-lookup-result" style={{ marginTop: 12 }}>
          <span className="pick-pedestal" style={{ width: 48, height: 48, borderRadius: 14, flex: 'none', background: 'var(--oat)', display: 'grid', placeItems: 'center' }}>
            {lookup.pet
              ? <img src={spriteUrl(lookup.pet, lookup.pet.pet_id, 'pet')} width={36} height={36} className="px" alt={lookup.pet.name} />
              : <Icon name="home" size={22} />}
          </span>
          <div className="text" style={{ flex: 1, minWidth: 0 }}>
            <div className="title">
              {lookup.pet ? `${lookup.pet.name} · ${lookup.nickname}` : lookup.nickname}
              <span className="tag muted">{formatHouseCode(lookup.house_code)}</span>
            </div>
            {lookup.pet && <div className="hint clip">{lang === 'en' ? `"${lookup.pet.catchphrase}"` : `“${lookup.pet.catchphrase}”`}</div>}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {lookup.relation === 'self' && <span className="tag muted">{p('这是你自己', 'That\'s you')}</span>}
            {lookup.relation === 'friends' && (
              <button type="button" className="btn mint small" onClick={() => onVisitRoom(lookup.uid)}>
                <Icon name="home" size={14} /> {p('去串门', 'Visit')}
              </button>
            )}
            {lookup.relation === 'pending_out' && <span className="tag">{p('已发申请', 'Requested')}</span>}
            {lookup.relation === 'pending_in' && (
              <button
                type="button"
                className="btn mint small"
                disabled={busy}
                onClick={() => void act(
                  () => api.post(`/api/friends/requests/${lookup.uid}/accept`),
                  p('已成为街坊好友！', 'You are now friends!'),
                ).then(() => setLookup(null))}
              >
                {p('同意结缘', 'Accept')}
              </button>
            )}
            {lookup.relation === 'blocked_by_me' && <span className="tag coral">{p('已屏蔽', 'Blocked')}</span>}
            {lookup.relation === 'none' && (
              <button
                type="button"
                className="btn small"
                disabled={busy}
                onClick={() => void sendReq(
                  { house_code: lookup.house_code },
                  p('结缘申请已寄出！', 'Friend request sent!'),
                )}
              >
                {p('加为好友', 'Add Friend')}
              </button>
            )}
          </div>
        </div>
      )}

      {error && <p className="err">{error}</p>}
      {!data && !error && <p className="hint" style={{ marginTop: 16 }}>{p('正在翻开街坊名录……', 'Opening the neighborhood directory...')}</p>}

      {/* ─── Tab 1：我的好友 ─── */}
      {data && tab === 'friends' && (
        <div className="section" style={{ marginTop: 18 }}>
          {data.incoming_invites.length > 0 && (
            <div className="whisper" style={{ marginTop: 0, marginBottom: 14 }}>
              <b>✦ {p(`你有 ${data.incoming_invites.length} 张待应约的约伴纸条！`, `${data.incoming_invites.length} outing invite${data.incoming_invites.length > 1 ? 's' : ''} waiting!`)}</b>
              <div style={{ marginTop: 6 }}>
                <button type="button" className="btn small" onClick={() => setTab('inbox')}>
                  {p('去查看并应约 →', 'View & Respond →')}
                </button>
              </div>
            </div>
          )}

          {data.friends.length === 0 ? (
            <div className="empty">
              {p(
                '通讯录里还没有好友。把上面的门牌号发给现实朋友，或者去「奇遇手账 / 偶遇熟宠」和合拍的小伙伴一键结缘吧！',
                'No friends yet! Share your house code above, or befriend pets you meet in Adventure Journals and the Pets Met tab.',
              )}
            </div>
          ) : (
            <ul className="journal-list">
              {data.friends.map((f) => {
                const statusTag = !f.pet
                  ? { cls: 'tag muted', text: p('还没领养宠物', 'No pet yet') }
                  : f.pet.waiting_public
                    ? { cls: 'tag mint', text: p('街角等伴 · 秒配!', 'Roaming · Instant pair!') }
                    : f.pet.status === 'wandering'
                      ? { cls: 'tag sky', text: p('正在奇遇中', 'On an adventure') }
                      : { cls: 'tag muted', text: p('在家打盹', 'Home') };
                return (
                  <li key={f.uid} className="friend-card">
                    <div className="friend-card-main">
                      <span className="pick-pedestal" style={{ width: 50, height: 50, borderRadius: 15, flex: 'none', background: 'var(--oat)', display: 'grid', placeItems: 'center' }}>
                        {f.pet
                          ? <img src={spriteUrl(f.pet, f.pet.pet_id, 'pet')} width={36} height={36} className="px" alt={f.pet.name} />
                          : <Icon name="user" size={22} />}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="title">{f.pet ? f.pet.name : f.nickname}</span>
                          <span className="meta">({f.nickname})</span>
                          <span className={statusTag.cls} style={{ marginLeft: 0 }}>{statusTag.text}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                          {f.relationship ? (
                            <span className="tag lavender" style={{ marginLeft: 0 }}>
                              {relLabel(f.relationship.type, lang)} · {p(`共游 ${f.relationship.encounter_count} 次`, `${f.relationship.encounter_count} trip${f.relationship.encounter_count > 1 ? 's' : ''}`)}
                            </span>
                          ) : (
                            <span className="meta">{p('还没一起出过门', 'No trips together yet')}</span>
                          )}
                          <span className="meta">
                            · {p(`今日已约 ${f.pair_outings_today}/${FRIEND_PAIR_OUTINGS_PER_DAY}`, `Today ${f.pair_outings_today}/${FRIEND_PAIR_OUTINGS_PER_DAY}`)}
                          </span>
                          {!f.allow_guest_outing && (
                            <span className="meta">· {p('仅接受约伴纸条', 'Invites only')}</span>
                          )}
                        </div>
                      </div>
                      <div className="friend-card-actions">
                        {f.can_visit && (
                          <button type="button" className="btn ghost small" onClick={() => onVisitRoom(f.uid)}>
                            <Icon name="home" size={14} /> {p('串门', 'Visit')}
                          </button>
                        )}
                        {f.pet && (
                          <button type="button" className="btn small" onClick={() => onPlanOutingWith(f.uid)}>
                            <Icon name="door" size={14} /> {p('约出门', 'Hang Out')}
                          </button>
                        )}
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => setManageUid((cur) => (cur === f.uid ? null : f.uid))}
                        >
                          {p('更多', 'More')}
                        </button>
                      </div>
                    </div>

                    {manageUid === f.uid && (
                      <div className="friend-manage-row">
                        {f.relationship?.last_encounter_id && (
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => onOpenEncounter(f.relationship!.last_encounter_id!)}
                          >
                            {p('翻看最近共同手账', 'Last Shared Diary')}
                          </button>
                        )}
                        <span style={{ flex: 1 }} />
                        <button
                          type="button"
                          className="link-btn danger"
                          disabled={busy}
                          onClick={() => {
                            if (!window.confirm(p(`确定解除与「${f.nickname}」的好友关系吗？`, `Remove ${f.nickname} from friends?`))) return;
                            void act(() => api.del(`/api/friends/${f.uid}`), p('已解除好友关系', 'Removed from friends'));
                          }}
                        >
                          {p('删除好友', 'Unfriend')}
                        </button>
                        <button
                          type="button"
                          className="link-btn danger"
                          disabled={busy}
                          onClick={() => {
                            if (!window.confirm(p(`屏蔽「${f.nickname}」后，双方将无法再在公海偶遇、串门或加好友，确认吗？`, `Block ${f.nickname}? You won't match in adventures, visit, or add each other.`))) return;
                            void act(() => api.post(`/api/friends/${f.uid}/block`), p('已屏蔽对方', 'Neighbor blocked'));
                          }}
                        >
                          {p('屏蔽', 'Block')}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* ─── Tab 2：偶遇过的熟宠（直接复用已有 relationships 表） ─── */}
      {data && tab === 'met' && (
        <div className="section" style={{ marginTop: 18 }}>
          {data.acquaintances.length === 0 ? (
            <div className="empty">
              {p('还没有未加好友的偶遇熟宠。送宠物出门结伴串门，遇见过的小伙伴都会记在这里！', 'No unmet-friend acquaintances yet. Send your pet out to mingle—pets you bump into will show up here!')}
            </div>
          ) : (
            <ul className="journal-list">
              {data.acquaintances.map((a) => (
                <li key={a.pet_id} className="worker-card">
                  <span className="pick-pedestal" style={{ width: 46, height: 46, borderRadius: 14, flex: 'none', background: 'var(--oat)', display: 'grid', placeItems: 'center' }}>
                    <img src={spriteUrl(a, a.pet_id, 'pet')} width={34} height={34} className="px" alt={a.pet_name} />
                  </span>
                  <div className="text" style={{ flex: 1, minWidth: 0 }}>
                    <div className="title">
                      {a.pet_name} <span className="meta">({a.nickname})</span>
                    </div>
                    <div style={{ marginTop: 3, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className="tag lavender" style={{ marginLeft: 0 }}>
                        {relLabel(a.relationship.type, lang)} · {p(`相遇 ${a.relationship.encounter_count} 次`, `Met ${a.relationship.encounter_count}x`)}
                      </span>
                    </div>
                  </div>
                  <div className="friend-card-actions">
                    {a.relationship.last_encounter_id && (
                      <button type="button" className="btn ghost small" onClick={() => onOpenEncounter(a.relationship.last_encounter_id!)}>
                        {p('手账', 'Diary')}
                      </button>
                    )}
                    {a.can_visit && (
                      <button type="button" className="btn ghost small" onClick={() => onVisitRoom(a.uid)}>
                        {p('串门', 'Visit')}
                      </button>
                    )}
                    {a.friendship === 'none' && (
                      <button
                        type="button"
                        className="btn small"
                        disabled={busy}
                        onClick={() => void sendReq({ pet_id: a.pet_id }, p(`已向 ${a.pet_name} 寄出结缘申请！`, `Sent a friend request to ${a.pet_name}!`))}
                      >
                        {p('结为好友', 'Add Friend')}
                      </button>
                    )}
                    {a.friendship === 'pending_out' && <span className="tag">{p('等待确认', 'Pending')}</span>}
                    {a.friendship === 'pending_in' && (
                      <button
                        type="button"
                        className="btn mint small"
                        disabled={busy}
                        onClick={() => void act(() => api.post(`/api/friends/requests/${a.uid}/accept`), p('已结为街坊好友！', 'You are now friends!'))}
                      >
                        {p('同意结缘', 'Accept')}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ─── Tab 3：约伴纸条、好友申请、近期脚印与隐私设置 ─── */}
      {data && tab === 'inbox' && (
        <div style={{ marginTop: 18 }}>
          <div className="section">
            <div className="sec-head">
              <h3>{p('收到的约伴纸条', 'Outing Invites')}</h3>
              {data.incoming_invites.length > 0 && <span className="aside">{data.incoming_invites.length}</span>}
            </div>
            {data.incoming_invites.length === 0 ? (
              <p className="hint">{p('目前没有待应约的约伴纸条。', 'No pending outing invites right now.')}</p>
            ) : (
              <ul className="journal-list">
                {data.incoming_invites.map((inv) => (
                  <li key={inv.invite_id} className="worker-card">
                    <span className="pick-pedestal" style={{ width: 46, height: 46, borderRadius: 14, flex: 'none', background: 'var(--oat)', display: 'grid', placeItems: 'center' }}>
                      <img src={spriteUrl({ pixel_icon_url: inv.from_pet_icon }, inv.from_pet_id, 'pet')} width={34} height={34} className="px" alt={inv.from_pet_name} />
                    </span>
                    <div className="text" style={{ flex: 1, minWidth: 0 }}>
                      <div className="title">
                        {p(`${inv.from_pet_name}（${inv.from_nickname}）约你出门！`, `${inv.from_pet_name} (${inv.from_nickname}) invited you out!`)}
                      </div>
                      {inv.note && <div className="hint">“{inv.note}”</div>}
                      <div className="meta">{remainLabel(inv.expires_at, lang)} · {p('各花 1 份干粮，空手也能应约', '1 Treat each, empty-handed OK')}</div>
                    </div>
                    <div className="friend-card-actions">
                      <button type="button" className="btn ghost small" disabled={busy} onClick={() => void act(() => api.post(`/api/outing-invites/${inv.invite_id}/decline`), p('已礼貌婉拒，对方小家伙不会白等', 'Invite declined politely'))}>
                        {p('改天再约', 'Decline')}
                      </button>
                      <button type="button" className="btn mint small" onClick={() => onRespondInvite(inv)}>
                        <Icon name="door" size={14} /> {p('应约出门', 'Accept & Go')}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="section">
            <div className="sec-head">
              <h3>{p('好友结缘申请', 'Friend Requests')}</h3>
            </div>
            {data.incoming_requests.length === 0 && data.outgoing_requests.length === 0 ? (
              <p className="hint">{p('没有待处理的结缘申请。', 'No pending friend requests.')}</p>
            ) : (
              <ul className="journal-list">
                {data.incoming_requests.map((r) => (
                  <li key={`in-${r.uid}`} className="worker-card">
                    <div className="text" style={{ flex: 1 }}>
                      <div className="title">
                        {r.pet_name ? `${r.pet_name} · ${r.nickname}` : r.nickname}
                        <span className="tag coral">{p('想加你', 'Incoming')}</span>
                      </div>
                      <div className="meta">{fmtDateTime(r.created_at)}</div>
                    </div>
                    <div className="friend-card-actions">
                      <button type="button" className="btn ghost small" disabled={busy} onClick={() => void act(() => api.post(`/api/friends/requests/${r.uid}/decline`), p('已忽略申请', 'Request declined'))}>
                        {p('忽略', 'Ignore')}
                      </button>
                      <button type="button" className="btn mint small" disabled={busy} onClick={() => void act(() => api.post(`/api/friends/requests/${r.uid}/accept`), p('已结为街坊好友！', 'You are now friends!'))}>
                        {p('同意', 'Accept')}
                      </button>
                    </div>
                  </li>
                ))}
                {data.outgoing_requests.map((r) => (
                  <li key={`out-${r.uid}`} className="worker-card">
                    <div className="text" style={{ flex: 1 }}>
                      <div className="title">
                        {r.pet_name ? `${r.pet_name} · ${r.nickname}` : r.nickname}
                        <span className="tag muted">{p('等待对方确认', 'Sent')}</span>
                      </div>
                      <div className="meta">{fmtDateTime(r.created_at)}</div>
                    </div>
                    <button type="button" className="btn ghost small" disabled={busy} onClick={() => void act(() => api.post(`/api/friends/requests/${r.uid}/cancel`), p('已撤回申请', 'Request cancelled'))}>
                      {p('撤回', 'Cancel')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="section">
            <div className="sec-head">
              <h3>{p('来我家串门的脚印', 'Recent Cottage Footprints')}</h3>
            </div>
            {data.recent_footprints.length === 0 ? (
              <p className="hint">{p('门口的脚印簿还干干净净，快叫好友来串门踩爪印吧！', 'Your guestbook is fresh and spotless—invite a friend over to leave a paw print!')}</p>
            ) : (
              <ul className="journal-list">
                {data.recent_footprints.map((fp) => {
                  const st = STICKER_META[fp.sticker] ?? STICKER_META.paw;
                  return (
                    <li key={fp.footprint_id} className="worker-card">
                      <span style={{ fontSize: 22, width: 34, textAlign: 'center', flex: 'none' }}>{st.emoji}</span>
                      <div className="text" style={{ flex: 1 }}>
                        <div className="title">
                          {fp.visitor_pet_name ? `${fp.visitor_pet_name}（${fp.visitor_nickname}）` : fp.visitor_nickname}
                          <span className="tag muted">{lang === 'en' ? st.en : st.zh}</span>
                        </div>
                        <div className="meta">{fmtDateTime(fp.created_at)}</div>
                      </div>
                      <button type="button" className="btn ghost small" onClick={() => onVisitRoom(fp.visitor_uid)}>
                        {p('回访', 'Visit Back')}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="section">
            <div className="sec-head">
              <h3>{p('小木屋串门与兜风隐私设置', 'Cottage Privacy & Guest Strolls')}</h3>
            </div>
            <div className="privacy-card">
              <div>
                <div className="title" style={{ marginBottom: 8 }}>{p('谁能来我的小木屋串门参观？', 'Who can visit my cottage?')}</div>
                <div className="vis-pills">
                  {visOptions.map((o) => (
                    <button
                      key={o.key}
                      type="button"
                      className={data.room_visibility === o.key ? 'btn small' : 'btn ghost small'}
                      disabled={busy}
                      onClick={() => void updatePrivacy({ room_visibility: o.key })}
                    >
                      {lang === 'en' ? o.en : o.zh}
                    </button>
                  ))}
                </div>
              </div>
              <label className="check-row" style={{ marginTop: 14 }}>
                <input
                  type="checkbox"
                  checked={data.allow_guest_outing}
                  disabled={busy}
                  onChange={(e) => void updatePrivacy({ allow_guest_outing: e.target.checked })}
                />
                <span>
                  <b>{p('允许好友请客拉我家宠物去兜风', 'Allow friends to take my pet on guest strolls')}</b>
                  <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                    {p('好友请客付 2 份干粮，不扣你干粮、不动你物品、不改宠物习惯，写完免费送你一篇惊喜手账（每天最多 3 趟）。', 'Your friend pays 2 Treats; never touches your Treats, items, or voice habits—and sends you a free surprise diary (max 3/day).')}
                  </span>
                </span>
              </label>
            </div>
          </div>

          {data.blocked.length > 0 && (
            <div className="section">
              <div className="sec-head"><h3>{p('屏蔽名单', 'Blocked Neighbors')}</h3></div>
              <ul className="journal-list">
                {data.blocked.map((b) => (
                  <li key={b.uid} className="worker-card">
                    <div className="text" style={{ flex: 1 }}>
                      <span className="title">{b.pet_name ? `${b.pet_name} · ${b.nickname}` : b.nickname}</span>
                    </div>
                    <button
                      type="button"
                      className="btn ghost small"
                      disabled={busy}
                      onClick={() => void act(() => api.del(`/api/friends/${b.uid}/block`), p('已解除屏蔽', 'Unblocked'))}
                    >
                      {p('解除屏蔽', 'Unblock')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
