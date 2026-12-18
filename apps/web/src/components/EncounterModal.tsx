// 归家开盲盒：手账分层阅读（像素小剧场 → 宠物日记与悄悄话 → 完整剧本档案）。
// 支持双语罗生门标识与方案三 7 维度审稿徽章。

import { useEffect, useState } from 'react';
import {
  RELATION_LABELS, SOCIAL_REWARD_GRAINS, formatFood,
  type DiaryOutput, type Lang, type OutingRelation, type PlaybackStep, type RelationType, type SceneOutput,
} from '@pets/shared';
import { api, type FriendshipRelation } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { defaultSprite, spriteUrl } from '../pixel.ts';
import { Playback } from './Playback.tsx';
import { Modal } from './Modal.tsx';
import { Icon, type IconName } from './Icon.tsx';

type Side = 'pet_a' | 'pet_b';

interface EncounterCompanion {
  uid: string;
  nickname: string;
  pet_id: string;
  pet_name: string;
  pixel_icon_url: string | null;
  friendship: FriendshipRelation;
  can_visit_room: boolean;
  relationship: { type: string; encounter_count: number } | null;
}

interface PreviousEpisode {
  encounter_id: string;
  title: string;
  seed_id: string | null;
  seed_title: string | null;
  key_detail: string | null;
}

interface SequelOffer {
  hook_id: string;
  seed_id: string;
  seed_title: string;
  key_detail: string;
  next_hint: string;
  friend_cue: string | null;
  active: boolean;
  remaining_trips: number;
}

interface EncounterView {
  encounter_id: string;
  kind: 'pair' | 'solo';
  lang?: Lang;
  bilingual_mode?: boolean;
  outing_relation?: OutingRelation;
  guest_mode?: boolean;
  is_reunion?: boolean;
  partner_name?: string | null;
  title: string;
  scene_card: string;
  location: { name: string; background: string };
  npc: { npc_id: string; name: string } | null;
  pets: {
    pet_a: { pet_id: string; name: string; lang?: Lang };
    pet_b: { pet_id: string; name: string; lang?: Lang } | null;
  };
  conflict: string;
  transfers: { item_id: string; name: string; to: Side; new_lore: string | null }[];
  scenes: SceneOutput[];
  diaries: Partial<Record<Side, Omit<DiaryOutput, 'owner_only_os'> & { owner_only_os?: string }>>;
  secrets: { for_pet_a: string | null; for_pet_b: string | null };
  item_lore: { item_id: string; new_lore: string; item_voice: string }[];
  location_lore: string;
  playback: { duration_sec: number; steps: PlaybackStep[] };
  review: { scores: Record<string, number>; notes: string };
  viewer: { role: 'owner' | 'preview'; side: Side | null; rating: string | null };
  companion?: EncounterCompanion | null;
  previous_episode?: PreviousEpisode | null;
  sequel_offer?: SequelOffer | null;
  icons: Record<string, string | null>;
  item_names: Record<string, string>;
}

export function EncounterModal({
  encounterId,
  onClose,
  onOpenEncounter,
  onVisitRoom,
  onPlanOutingWith,
  notify,
}: {
  encounterId: string;
  onClose: () => void;
  onOpenEncounter?: (id: string) => void;
  onVisitRoom?: (uid: string) => void;
  onPlanOutingWith?: (uid: string, presetNote?: string | null) => void;
  notify?: (m: string) => void;
}) {
  const { lang, p } = useI18n();
  const [enc, setEnc] = useState<EncounterView | null>(null);
  const [layer, setLayer] = useState<'show' | 'diary' | 'archive'>('show');
  const [error, setError] = useState<string | null>(null);
  const [rated, setRated] = useState<string | null>(null);
  const [earned, setEarned] = useState(0);
  const [friendBusy, setFriendBusy] = useState(false);

  const reload = () => api.get<EncounterView>(`/api/encounters/${encounterId}`).then(
    (e) => { setEnc(e); setRated(e.viewer.rating); },
    (e) => setError(e.message),
  );

  useEffect(() => {
    void reload();
  }, [encounterId]);

  async function befriendCompanion() {
    if (!enc?.companion) return;
    setFriendBusy(true);
    setError(null);
    try {
      if (enc.companion.friendship === 'pending_in') {
        await api.post(`/api/friends/requests/${enc.companion.uid}/accept`);
        notify?.(p(`已与 ${enc.companion.pet_name} 结为街坊好友！`, `You are now friends with ${enc.companion.pet_name}!`));
      } else {
        const res = await api.post<{ auto_accepted?: boolean }>('/api/friends/requests', { encounter_id: enc.encounter_id });
        notify?.(res.auto_accepted
          ? p(`对方正好也在申请你，已结为街坊好友！`, 'Mutual request—you are now friends!')
          : p(`已向 ${enc.companion.pet_name}（${enc.companion.nickname}）寄出结缘申请！`, `Sent a friend request to ${enc.companion.pet_name}!`));
      }
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setFriendBusy(false);
    }
  }

  async function rate(value: 'great' | 'meh') {
    try {
      const { grains } = await api.post<{ grains: number }>(`/api/encounters/${encounterId}/rate`, { value });
      setEarned(grains);
      setRated(value);
    } catch (e) { setError((e as Error).message); }
  }

  const nameOf = (ref: string) => {
    if (!enc) return ref;
    if (ref === 'npc') return enc.npc?.name ?? p('街坊', 'Local');
    if (ref === 'pet_a') return enc.pets.pet_a.name;
    if (ref === 'pet_b') return enc.pets.pet_b?.name ?? '';
    if (ref === 'wild') return enc.transfers[enc.transfers.length - 1]?.name ?? p('路边小物', 'Street Find');
    return enc.item_names[ref] ?? enc.transfers.find((t) => t.item_id === ref)?.name ?? ref;
  };

  const icons: Record<string, string> = {};
  if (enc) {
    for (const [k, v] of Object.entries(enc.icons)) {
      if (v) { icons[k] = v; continue; }
      if (k === 'pet_a') icons[k] = defaultSprite(enc.pets.pet_a.pet_id, 'pet');
      else if (k === 'pet_b' && enc.pets.pet_b) icons[k] = defaultSprite(enc.pets.pet_b.pet_id, 'pet');
      else icons[k] = defaultSprite(k, 'item');
    }
    if (enc.npc) icons.npc = defaultSprite(enc.npc.npc_id, 'pet');
    for (const t of enc.transfers) icons[t.item_id] ??= defaultSprite(t.item_id, 'item');
    icons.wild ??= defaultSprite('wild', 'item');
  }

  const mySide: Side = enc?.viewer.side ?? 'pet_a';
  const otherSide: Side = mySide === 'pet_a' ? 'pet_b' : 'pet_a';
  const myDiary = enc?.diaries[mySide];
  const heard = enc?.secrets[`for_${mySide}`];

  const layers: readonly [string, string, IconName][] = [
    ['show', p('像素小剧场', 'Mini-Show'), 'play'],
    ['diary', p('宠物日记', 'Pet Diary'), 'book'],
    ['archive', p('完整剧本', 'Full Script'), 'sparkle'],
  ];

  const tabs = enc && (
    <div className="modal-tabs" role="tablist">
      {layers.map(([k, label, icon]) => (
        <button key={k} type="button" role="tab" aria-selected={layer === k} onClick={() => setLayer(k as 'show' | 'diary' | 'archive')}>
          <Icon name={icon} size={15} /> {label}
        </button>
      ))}
    </div>
  );

  const foot = enc?.viewer.role === 'owner' && (
    <div className="rate">
      {rated ? (
        <span className="meta">
          {rated === 'great'
            ? p('你给这篇奇遇打了「绝了，好爱 ✦」，写手们会收到好评口碑！', 'You rated this "Loved it! ✦"—the writers earned extra reputation!')
            : p('你给这篇奇遇打了「平平淡淡」，我们会参考你的反馈继续打磨。', 'You rated this "A bit flat"—thanks for the honest feedback!')}
          {earned > 0 && ` ${p(`干粮 +${formatFood(earned)} 份`, `+${formatFood(earned)} Treats`)}`}
        </span>
      ) : (
        <>
          <span className="q">{p(`这篇奇遇合你胃口吗？怎么评都送 ${formatFood(SOCIAL_REWARD_GRAINS.rate)} 份干粮`, `How was this story? Either answer earns ${formatFood(SOCIAL_REWARD_GRAINS.rate)} Treats`)}</span>
          <button type="button" className="btn ghost small" onClick={() => void rate('meh')}>{p('平平淡淡', 'A bit flat')}</button>
          <button type="button" className="btn small" onClick={() => void rate('great')}>
            <Icon name="star" size={15} /> {p('绝了，好爱！', 'Loved it!')}
          </button>
        </>
      )}
    </div>
  );

  const tripTagLabel = enc
    ? enc.kind === 'solo'
      ? (enc.npc?.name ? p(`街坊奇遇 · ${enc.npc.name}`, `Local · ${enc.npc.name}`) : p('街坊奇遇', 'Local Encounter'))
      : (() => {
          const otherPetName = enc.partner_name ?? (mySide === 'pet_a' ? enc.pets.pet_b?.name : enc.pets.pet_a.name);
          if (!otherPetName) return p('结伴串门', 'Pair Hangout');
          return enc.is_reunion
            ? p(`再会 · ${otherPetName}`, `Reunion · ${otherPetName}`)
            : p(`初见 · ${otherPetName}`, `First Met · ${otherPetName}`);
        })()
    : null;

  return (
    <Modal
      title={enc?.title ?? p('正在翻开奇遇手账……', 'Opening adventure journal...')}
      sub={enc && `${enc.location.name} · ${tripTagLabel ?? enc.scene_card}`}
      icon="book"
      iconTone="sky"
      wide
      onClose={onClose}
      tabs={tabs}
      foot={foot}
    >
      {error && <p className="err">{error}</p>}
      {enc && (
        <>
          <div className="enc-meta-tags">
            {tripTagLabel && (
              <span className={enc.kind === 'solo' ? 'tag sky' : 'tag'} style={{ marginLeft: 0 }}>
                {tripTagLabel}
              </span>
            )}
            {enc.guest_mode && <span className="tag mint" style={{ marginLeft: 0 }}>{p('请客兜风', 'Guest Stroll')}</span>}
            {!enc.guest_mode && enc.outing_relation === 'friend_invite' && <span className="tag" style={{ marginLeft: 0 }}>{p('好友约伴', 'Planned Hangout')}</span>}
            {enc.previous_episode && <span className="tag sky" style={{ marginLeft: 0 }}>{p('续篇', 'Sequel')}</span>}
            {enc.bilingual_mode && <span className="tag lavender" style={{ marginLeft: 0 }}>{p('中英双语罗生门', 'Bilingual Rashomon')}</span>}
          </div>
          {enc.viewer.role === 'preview' && (
            <p className="hint" style={{ marginBottom: 12 }}>
              <span className="tag lavender" style={{ marginLeft: 0, marginRight: 6 }}>{p('写手抢先看', 'Writer Preview')}</span>
              {p('你参与创作了这场奇遇，可以比宠物主人更早读到完整故事！', 'You helped craft this story, so you get an early peek before the pets get home!')}
            </p>
          )}
          {enc.guest_mode && (
            <p className="hint" style={{ marginBottom: 12 }}>
              {p('这场奇遇由好友全额请客敲门发起，不交换真实物品，双方宠物照样闹出满篇好戏！', 'Sponsored as a spontaneous door-knock hangout—no real item swaps, pure story chaos!')}
            </p>
          )}
          {enc.bilingual_mode && (
            <p className="hint" style={{ marginBottom: 12 }}>
              {p('两只来自中/英文小家的宠物半猜半比划地撞出这场奇遇，各自用母语写下了完全不同的版本！', 'Two pets from Chinese & English cottages muddled through with gestures and guesswork—and each wrote their own native-language diary!')}
            </p>
          )}
          {myDiary && <p className="hook" style={{ marginBottom: 18 }}>✦ {myDiary.hook}</p>}

          {layer === 'show' && (
            <>
              <Playback
                steps={enc.playback.steps}
                duration={enc.playback.duration_sec}
                icons={icons}
                background={enc.location.background}
              />
              {enc.transfers.length > 0 && (
                <div className="section" style={{ marginTop: 22 }}>
                  <div className="sec-head"><h3>{p('礼物流转记录', 'Gift Swaps & Finds')}</h3></div>
                  <ul className="journal-list">
                    {enc.transfers.map((t) => (
                      <li key={t.item_id} className="worker-card">
                        <span className="pick-pedestal" style={{ width: 46, height: 46, borderRadius: 14, flex: 'none', background: 'var(--oat)', display: 'grid', placeItems: 'center' }}>
                          <img src={icons[t.item_id]} width={32} height={32} className="px" alt="" />
                        </span>
                        <div className="text">
                          {lang === 'en'
                            ? <><span className="title">{t.name}</span> went home with <b>{nameOf(t.to)}</b></>
                            : <><span className="title">{t.name}</span> 到了 <b>{nameOf(t.to)}</b> 爪里</>}
                          {t.new_lore && <div className="hint" style={{ marginTop: 2 }}>{t.new_lore}</div>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {layer === 'diary' && myDiary && (
            <>
              <div className="paper">
                {myDiary.diary}
                <div className="sign-off">—— {nameOf(mySide)}</div>
              </div>
              {myDiary.owner_only_os && (
                <div className="whisper">
                  <b>✦ {p('只有你能看到的悄悄话', 'Whisper Just for You')}</b>
                  {myDiary.owner_only_os}
                </div>
              )}
              {heard && (
                <div className="heard">
                  📌 {p('它从外面带回来的八卦：', 'Street gossip brought home: ')}<b>{heard}</b>
                </div>
              )}
              {enc.diaries[otherSide] && (
                <details className="other">
                  <summary>{p(`偷偷翻看 ${nameOf(otherSide)} 是怎么写这件事的`, `Sneak a peek at ${nameOf(otherSide)}'s side of the story`)}</summary>
                  <div className="paper" style={{ marginTop: 14 }}>
                    {enc.diaries[otherSide]!.diary}
                    <div className="sign-off">—— {nameOf(otherSide)}</div>
                  </div>
                </details>
              )}
            </>
          )}
          {layer === 'diary' && !myDiary && <div className="empty">{p('这场奇遇没有留下日记。', 'No diary recorded for this outing.')}</div>}

          {layer === 'archive' && (
            <div className="archive">
              <div className="specimen-desc">{enc.conflict}</div>
              {enc.scenes.map((s) => (
                <section key={s.act} className="archive-scene">
                  <div className="sec-head"><h3>{p(`第 ${s.act} 幕`, `Act ${s.act}`)}</h3></div>
                  <p className="setting">{s.setting}</p>
                  {s.dialogue.map((d, i) => (
                    <p key={i} className="line">
                      <span className="who">{nameOf(d.speaker)}</span>
                      {d.action && <span className="act">{lang === 'en' ? ` (${d.action}) ` : `（${d.action}）`}</span>}
                      {d.text}
                      {d.inner_thought && <span className="os">{p('心里嘀咕：', 'Thinking: ')}{d.inner_thought}</span>}
                    </p>
                  ))}
                </section>
              ))}
              {enc.item_lore.length > 0 && (
                <section className="archive-scene">
                  <div className="sec-head"><h3>{p('物品自述', 'What the Trinkets Saw')}</h3></div>
                  {enc.item_lore.map((l) => (
                    <p key={l.item_id} className="line">
                      <span className="who">{nameOf(l.item_id)}</span>
                      {l.item_voice}
                    </p>
                  ))}
                </section>
              )}
              <section className="archive-scene">
                <div className="sec-head"><h3>{p('这条街多了一个新传说', 'New Neighborhood Legend')}</h3></div>
                <p>{enc.location_lore}</p>
              </section>
              <div className="score-pills">
                <span className="score-pill">{p('惊喜细节', 'Surprise')}<b>{enc.review.scores.surprise}</b></span>
                <span className="score-pill">{p('连贯度', 'Continuity')}<b>{enc.review.scores.consistency}</b></span>
                <span className="score-pill">{p('活人感', 'Voice')}<b>{enc.review.scores.character_voice}</b></span>
                {enc.review.scores.ai_smell !== undefined && (
                  <span className="score-pill">{p('去AI味', 'Natural')}<b>{enc.review.scores.ai_smell}</b></span>
                )}
                {enc.review.scores.twist_and_warmth !== undefined && (
                  <span className="score-pill">{p('反转温度', 'Twist & Heart')}<b>{enc.review.scores.twist_and_warmth}</b></span>
                )}
                <span className="score-pill">{p('回忆呼应', 'Callbacks')}<b>{enc.review.scores.callbacks}</b></span>
              </div>
            </div>
          )}

          {enc.companion && (layer === 'show' || layer === 'diary') && (
            <div className="companion-card">
              <span className="pick-pedestal" style={{ width: 46, height: 46, borderRadius: 14, flex: 'none', background: 'var(--oat)', display: 'grid', placeItems: 'center' }}>
                <img src={spriteUrl(enc.companion, enc.companion.pet_id, 'pet')} width={34} height={34} className="px" alt={enc.companion.pet_name} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="title">
                  {p(`同行伙伴：${enc.companion.pet_name}`, `Companion: ${enc.companion.pet_name}`)}
                  <span className="meta" style={{ marginLeft: 6 }}>({enc.companion.nickname})</span>
                </div>
                {enc.companion.relationship && (
                  <div style={{ marginTop: 3 }}>
                    <span className="tag lavender" style={{ marginLeft: 0 }}>
                      {RELATION_LABELS[lang][enc.companion.relationship.type as RelationType] ?? enc.companion.relationship.type}
                      {' · '}
                      {p(`共游 ${enc.companion.relationship.encounter_count} 次`, `${enc.companion.relationship.encounter_count} trips`)}
                    </span>
                  </div>
                )}
              </div>
              <div className="friend-card-actions">
                {enc.companion.can_visit_room && onVisitRoom && (
                  <button type="button" className="btn ghost small" onClick={() => onVisitRoom(enc.companion!.uid)}>
                    <Icon name="home" size={14} /> {p('去串门', 'Visit')}
                  </button>
                )}
                {enc.companion.friendship === 'none' && (
                  <button type="button" className="btn small" disabled={friendBusy} onClick={() => void befriendCompanion()}>
                    <Icon name="friends" size={14} /> {p('结为街坊好友', 'Add Friend')}
                  </button>
                )}
                {enc.companion.friendship === 'pending_in' && (
                  <button type="button" className="btn mint small" disabled={friendBusy} onClick={() => void befriendCompanion()}>
                    {p('同意成为好友', 'Accept Friend')}
                  </button>
                )}
                {enc.companion.friendship === 'pending_out' && (
                  <span className="tag">{p('已发结缘申请', 'Request Sent')}</span>
                )}
                {enc.companion.friendship === 'friends' && onPlanOutingWith && (
                  enc.sequel_offer?.friend_cue ? (
                    <button
                      type="button"
                      className="btn mint small"
                      onClick={() => { onClose(); onPlanOutingWith(enc.companion!.uid, enc.sequel_offer!.friend_cue); }}
                    >
                      <Icon name="sparkle" size={14} /> {p('约它续上', 'Invite to Continue')}
                    </button>
                  ) : (
                    <button type="button" className="btn small" onClick={() => { onClose(); onPlanOutingWith(enc.companion!.uid); }}>
                      <Icon name="door" size={14} /> {p('再约出门', 'Hang Out Again')}
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          {enc.viewer.role === 'owner' && (enc.previous_episode || enc.sequel_offer) && (layer === 'show' || layer === 'diary') && (
            <div className="sequel-card">
              {enc.previous_episode && (
                <div className="sequel-row">
                  <div className="sequel-copy">
                    <span className="sequel-label">{p('上回那件事', 'Previously on Old Street')}</span>
                    <div className="sequel-title">《{enc.previous_episode.title}》</div>
                    {enc.previous_episode.key_detail && (
                      <div className="hint">{enc.previous_episode.key_detail}</div>
                    )}
                  </div>
                  {onOpenEncounter && (
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => { setLayer('show'); onOpenEncounter(enc.previous_episode!.encounter_id); }}
                    >
                      {p('翻看前情 →', 'Read Earlier →')}
                    </button>
                  )}
                </div>
              )}
              {enc.sequel_offer && (
                <div className="sequel-row">
                  <div className="sequel-copy">
                    <span className="sequel-label">
                      {enc.sequel_offer.active
                        ? p(`下回线索 · 接下来 ${enc.sequel_offer.remaining_trips} 趟内可能撞见后续`, `Next Thread · May echo within ${enc.sequel_offer.remaining_trips} trips`)
                        : p('曾留下的线索', 'Story Thread Left Behind')}
                    </span>
                    <div className="hint">{enc.sequel_offer.next_hint}</div>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
