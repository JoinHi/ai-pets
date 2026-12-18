import { useEffect, useState } from 'react';
import {
  FRIEND_PAIR_OUTINGS_PER_DAY, GUEST_OUTING_COST_GRAINS, GUEST_OUTINGS_RECEIVED_PER_DAY,
  LIMITS, OUTING_COST_GRAINS, RECALL_REFUND_SEC, formatFood,
} from '@pets/shared';
import {
  api, type FriendEntry, type FriendsPayload, type Me, type OutingInviteItem, type Room,
} from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { spriteUrl } from '../pixel.ts';
import { Icon } from './Icon.tsx';

const minutesSince = (ms: number) => Math.max(0, Math.round((Date.now() - ms) / 60000));
const minutesLeft = (ms: number) => Math.max(1, Math.round((ms - Date.now()) / 60000));

function streetVignette(petName: string, outingId: string, startedAt: number, lang: 'zh' | 'en'): string {
  const lines = lang === 'en'
    ? [
        `${petName} is waiting patiently for a traffic light at Old Street's corner—even though Bellbrook doesn't have one.`,
        `${petName} trotted past the riverside cottages, quietly tapped every doorstep bell within reach, and pretended to just be passing by.`,
        `${petName} has been staring through the laundromat glass at Dryer #3 spinning for ten straight minutes like it's meditation.`,
        `${petName} caught a faint whiff of cooled butter at the top of the slope and is now solemnly debating a gust of wind.`,
      ]
    : [
        `${petName}蹲在老街拐角等红灯——可整座铃铛镇根本就没有红灯。`,
        `${petName}经过河岸那排木屋，忍不住挨个把顺手的门铃轻拍了一遍，然后装作路过。`,
        `${petName}站在洗衣房玻璃门外看三号烘干机转了十分钟，眼神像在参禅。`,
        `${petName}在坡顶闻到一丝凉掉的黄油味，正一本正经地和一阵山风较劲。`,
      ];
  let hash = 0;
  for (let i = 0; i < outingId.length; i++) hash = ((hash * 31) + outingId.charCodeAt(i)) >>> 0;
  const step = Math.floor(Math.max(0, Date.now() - startedAt) / 45_000);
  return lines[(hash + step) % lines.length]!;
}

export function OutingPanel({
  me,
  room,
  presetTargetUid,
  presetInvite,
  presetInviteNote,
  onClearPreset,
  onChanged,
  notify,
  onEarn,
  onGoItems,
  onGoBoard,
  onGoFriends,
}: {
  me: Me;
  room: Room;
  presetTargetUid?: string | null;
  presetInvite?: OutingInviteItem | null;
  presetInviteNote?: string | null;
  onClearPreset?: () => void;
  onChanged: () => void;
  notify: (m: string) => void;
  onEarn: () => void;
  onGoItems?: () => void;
  onGoBoard?: () => void;
  onGoFriends?: () => void;
}) {
  const { lang, p, fmtTime } = useI18n();
  const [partnerChoice, setPartnerChoice] = useState<'random' | 'friend'>(presetTargetUid ? 'friend' : 'random');
  const [targetUid, setTargetUid] = useState<string>(presetTargetUid ?? '');
  const [targetMode, setTargetMode] = useState<'invite' | 'guest'>('invite');
  const [inviteNote, setInviteNote] = useState(presetInviteNote ?? '');
  const [fallbackToPublic, setFallbackToPublic] = useState(true);
  const [friends, setFriends] = useState<FriendEntry[] | null>(null);
  const [items, setItems] = useState<string[]>([]);
  const [secret, setSecret] = useState<string>('');
  const [tip, setTip] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRecall, setConfirmRecall] = useState(false);
  const pet = room.pet!;
  const out = room.outing;

  useEffect(() => {
    if (presetTargetUid) {
      setPartnerChoice('friend');
      setTargetUid(presetTargetUid);
      setTargetMode('invite');
      if (presetInviteNote) setInviteNote(presetInviteNote.slice(0, LIMITS.inviteNote));
    }
  }, [presetTargetUid, presetInviteNote]);

  useEffect(() => {
    if (presetInvite) {
      setPartnerChoice('random');
      setTargetUid('');
      setTargetMode('invite');
      setInviteNote('');
    }
  }, [presetInvite]);

  useEffect(() => {
    if (out) return;
    api.get<FriendsPayload>('/api/friends').then(
      (res) => setFriends(res.friends.filter((f) => Boolean(f.pet))),
      () => setFriends([]),
    );
  }, [out]);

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

  async function releaseToPublic() {
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/outings/release-invite');
      notify(p('已撤回约伴纸条，小家伙改去街角随缘串门啦！', 'Invite released—your pet is now open to bump into any neighbor!'));
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (out) {
    const refundAt = out.started_at + RECALL_REFUND_SEC * 1000;
    const refundable = Boolean(out.free_recall) || Date.now() >= refundAt;
    const prog = out.progress;
    const pct = prog && prog.total ? Math.round((prog.done / prog.total) * 100) : 0;
    const writing = out.status === 'in_encounter' && prog?.encounter_status !== 'done';
    const done = out.status === 'in_encounter' && prog?.encounter_status === 'done';
    const doneStageCount = done ? stageLabels.length : Math.round((pct / 100) * stageLabels.length);
    const friendName = out.target_pet_name ?? p('好友', 'your friend');
    const actualKind = out.encounter_kind ?? out.mode;

    const heroTitle = out.status === 'in_encounter'
      ? actualKind === 'solo'
        ? p(
            out.encounter_npc_name ? `${pet.name}拐去撞见了${out.encounter_npc_name}` : `${pet.name}拐去办了桩街坊小事`,
            out.encounter_npc_name ? `${pet.name} bumped into ${out.encounter_npc_name}` : `${pet.name} wandered into a local errand`,
          )
        : out.target_mode === 'guest' || out.encounter_relation === 'friend_guest'
          ? p(`${pet.name}正拉着 ${friendName} 去兜风`, `${pet.name} dragged ${friendName} out for a stroll`)
          : out.target_mode === 'invite_paired' || out.encounter_relation === 'friend_invite'
            ? p(`${pet.name}正和 ${friendName} 结伴逛街`, `${pet.name} is hanging out with ${friendName}`)
            : p(`${pet.name}在街角撞见了小伙伴`, `${pet.name} bumped into a pal on Old Street`)
      : out.mode === 'solo'
        ? p(`${pet.name}正在独自探险`, `${pet.name} is on a solo stroll`)
        : out.target_mode === 'invite_wait'
          ? p(`${pet.name}正在等 ${friendName} 赴约`, `${pet.name} is waiting for ${friendName}`)
          : out.target_mode === 'invite_paired'
            ? p(`${pet.name}已和 ${friendName} 碰头啦`, `${pet.name} met up with ${friendName}!`)
            : out.target_mode === 'guest'
              ? p(`${pet.name}正拉着 ${friendName} 去兜风`, `${pet.name} dragged ${friendName} out for a stroll`)
              : p(`${pet.name}正在铃铛镇老街晃悠`, `${pet.name} is wandering Old Street`);

    const vignette = streetVignette(pet.name, out.outing_id, out.started_at, lang);

    return (
      <>
        <div className="journey-banner">
          <div className="journey-hero">
            <div className="journey-pet-orb">
              <img src={spriteUrl(pet, pet.pet_id, 'pet')} width={42} height={42} className="px" alt={pet.name} />
            </div>
            <div>
              <h3 style={{ fontSize: 17, fontWeight: 800, color: 'var(--ink)' }}>{heroTitle}</h3>
              <p className="hint" style={{ marginTop: 2 }}>
                {p(`已出发 ${minutesSince(out.started_at)} 分钟`, `Out for ${minutesSince(out.started_at)} min`)} · {
                  out.status === 'waiting'
                    ? out.target_mode === 'invite_wait' && out.target_deadline_at
                      ? p(`等友窗口还剩约 ${minutesLeft(out.target_deadline_at)} 分钟`, `~${minutesLeft(out.target_deadline_at)} min left in invite window`)
                      : out.target_mode === 'invite_paired'
                        ? p('双方已锁配，等故事小铺写手动笔', 'Locked together—waiting for a writer to begin')
                        : out.target_mode === 'guest'
                          ? p('请客敲门单已发出，等写手开写故事', 'Guest hangout queued—waiting for a writer')
                          : p('沿老街找伴中，偶尔也会拐去办点小事', 'Strolling Old Street for a pal—or a surprise local errand')
                    : done
                      ? p('故事写好啦，正往小木屋跑', 'Tale is done—trotting back home!')
                      : out.outline_ready
                        ? p(
                            `${out.encounter_location_name ? `${out.encounter_location_name} · ` : ''}故事正在精修中（${pct}%）`,
                            `${out.encounter_location_name ? `${out.encounter_location_name} · ` : ''}Story in progress (${pct}%)`,
                          )
                        : p('街坊写手刚接单，正在起草开场', 'A neighborhood writer just picked up the tale')
                }
              </p>
            </div>
          </div>

          {out.outline_ready && out.live_hook ? (
            <div className="live-vignette active">
              <span className="live-vignette-badge">
                {actualKind === 'solo'
                  ? p(out.encounter_npc_name ? `街坊奇遇 · ${out.encounter_npc_name}` : '街坊奇遇', out.encounter_npc_name ? `Local · ${out.encounter_npc_name}` : 'Local Errand')
                  : p(out.encounter_location_name ? `街角实况 · ${out.encounter_location_name}` : '街角实况', out.encounter_location_name ? `Live · ${out.encounter_location_name}` : 'On the Street')}
              </span>
              <p>「{out.live_hook}」</p>
            </div>
          ) : (
            <div className="live-vignette">
              <p>「{vignette}」</p>
            </div>
          )}

          {out.status === 'waiting' && (
            <p className="hint" style={{ marginTop: 10 }}>
              {out.target_mode === 'invite_wait'
                ? out.fallback_to_public
                  ? p(
                      `已给 ${friendName} 寄出约伴纸条！这段时间不会配给陌生人；要是到期对方没来，会自动滑入街角随缘串门。`,
                      `Invite note sent to ${friendName}! Strangers won't snatch your spot; if they can't make it in time, your pet will smoothly roam the block instead.`,
                    )
                  : p(
                      `已给 ${friendName} 寄出约伴纸条！这段时间只等对方应约，到期未到会自动回家并全额退回干粮。`,
                      `Invite note sent to ${friendName}! Waiting exclusively for them; if it expires, your pet heads home with a full refund.`,
                    )
                : out.target_mode === 'invite_paired'
                  ? p(
                      `两只小家伙已经互相锁定啦，不会被别人抢走！约伴局由第三方街坊写手执笔（保护双方隐私），接单就会马上开写。要是太久没人接，会全额退粮回家。`,
                      `Both pets are locked in together, so nobody can snatch them! An independent neighborhood writer will craft the story. If nobody picks it up for too long, both pets come home with a full refund.`,
                    )
                  : out.target_mode === 'guest'
                    ? p(
                        `你请客拉 ${friendName} 出去逛街！请客局会由第三方街坊写手执笔（保护双方隐私），写完后你和好友都会收到双视角手账。`,
                        `Your treat! An independent neighborhood writer will craft the story so both you and your friend receive full dual-POV diaries.`,
                      )
                    : out.mode === 'pair'
                      ? p(
                          '小家伙正在老街优先找真实伙伴结伴（同语优先，跨语会触发“双语罗生门”）；如果一时落单，也可能自己拐去撞见街角熟人。',
                          'Your pet is looking for a real pal first (same-language priority, or cross-language "Bilingual Rashomon")—and if the street is quiet, may wander into a local character.',
                        )
                      : p(
                          '一个人背着小包袱溜达去啦，等故事小铺的写手接单就能写下它的街角奇遇。',
                          'Off exploring with a tiny satchel! A writer from the Story Workshop will pick up their tale shortly.',
                        )}
            </p>
          )}

          {out.status === 'waiting' && out.target_mode === 'invite_wait' && (
            <div style={{ marginTop: 12 }}>
              <button type="button" className="btn ghost small" disabled={busy} onClick={() => void releaseToPublic()}>
                {p('等不及了，改去街角随缘串门', 'Stop waiting—switch to open stroll')}
              </button>
            </div>
          )}

          {writing && (
            <>
              <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={p('写作进度', 'Story progress')}>
                <div style={{ width: `${pct}%` }} />
              </div>
              <details className="craft-fold">
                <summary>
                  {p(`写作工序 ${prog?.done ?? 0} / ${prog?.total ?? '?'}（${pct}%）· 展开查看`, `Writing stages ${prog?.done ?? 0} / ${prog?.total ?? '?'} (${pct}%) · Details`)}
                </summary>
                <div className="steps" style={{ marginTop: 10 }}>
                  {stageLabels.map((label, idx) => (
                    <span key={label} className={idx < doneStageCount ? 'done' : undefined}>
                      {idx < doneStageCount ? '✓ ' : ''}{label}
                    </span>
                  ))}
                </div>
              </details>
            </>
          )}

          {done && (
            <p style={{ fontWeight: 700, color: 'var(--ink)', marginTop: 10 }}>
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
              {out.free_recall
                ? p('对方提前改了主意，现在叫小家伙回家全额退还干粮。', 'Your partner stepped back—calling your pet home now gives a full refund.')
                : refundable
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
  const isResponding = Boolean(presetInvite);
  const isFriendMode = !isResponding && partnerChoice === 'friend';
  const pickedFriend = isFriendMode ? (friends?.find((f) => f.uid === targetUid) ?? null) : null;
  const isGuest = isFriendMode && targetMode === 'guest';
  const cost = isGuest ? GUEST_OUTING_COST_GRAINS : OUTING_COST_GRAINS.pair;
  const poor = me.food_grains < cost;

  const pairQuotaFull = Boolean(pickedFriend && pickedFriend.pair_outings_today >= FRIEND_PAIR_OUTINGS_PER_DAY);
  const guestBlocked = Boolean(
    isGuest && pickedFriend && (!pickedFriend.allow_guest_outing || pickedFriend.guest_received_today >= GUEST_OUTINGS_RECEIVED_PER_DAY),
  );

  function selectRandom() {
    setPartnerChoice('random');
    setTargetUid('');
    setTargetMode('invite');
    setInviteNote('');
    setError(null);
    onClearPreset?.();
  }

  function selectTargetMode(next: 'invite' | 'guest') {
    setTargetMode(next);
    if (next === 'guest') setInviteNote('');
  }

  function toggle(id: string) {
    setItems((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 3 ? cur : [...cur, id]);
  }

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        mode: 'pair',
        item_ids: items,
        secret_id: secret || null,
        tip: tip || null,
        lang,
      };
      if (isResponding && presetInvite) {
        payload.invite_id = presetInvite.invite_id;
      } else if (isFriendMode && pickedFriend) {
        payload.target_uid = pickedFriend.uid;
        payload.target_mode = targetMode;
        if (targetMode === 'invite') {
          payload.invite_note = inviteNote.trim() || null;
          payload.fallback_to_public = fallbackToPublic;
        }
      }
      const res = await api.post<{ paired_immediately?: boolean }>('/api/outings', payload);
      setItems([]); setSecret(''); setTip(''); setInviteNote('');
      onClearPreset?.();
      if (isResponding || res.paired_immediately) {
        notify(p(`已和好友碰上头啦！${pet.name}正等着写手把故事写完~`, `Matched with your friend! ${pet.name} is waiting for a writer to start~`));
      } else if (isGuest && pickedFriend?.pet) {
        notify(p(`${pet.name}已经跑去敲门拉 ${pickedFriend.pet.name} 去兜风啦！`, `${pet.name} knocked on ${pickedFriend.pet.name}'s door for a stroll!`));
      } else if (isFriendMode && pickedFriend?.pet) {
        notify(p(`约伴纸条已寄给 ${pickedFriend.pet.name}，${pet.name}在街角等它赴约！`, `Invite note sent to ${pickedFriend.pet.name}!`));
      } else {
        notify(p(`${pet.name}背上小包袱推门沿老街溜达去啦！`, `${pet.name} shouldered their little satchel and headed down Old Street!`));
      }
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
    : isFriendMode && !pickedFriend
      ? p('请先选定一位街坊好友哦。', 'Pick a neighbor friend first.')
      : pairQuotaFull
        ? p(`今天已经和 ${pickedFriend?.pet?.name} 指定出行满 ${FRIEND_PAIR_OUTINGS_PER_DAY} 次啦，明天再来约吧。`, `Already reached ${FRIEND_PAIR_OUTINGS_PER_DAY} planned outings with ${pickedFriend?.pet?.name} today.`)
        : guestBlocked
          ? !pickedFriend?.allow_guest_outing
            ? p('这位好友关闭了敲门兜风开关，请改用「发约伴纸条」。', 'This friend turned off guest strolls—use an Invite Note instead.')
            : p(`${pickedFriend?.pet?.name} 今天已被拉去兜风 ${GUEST_OUTINGS_RECEIVED_PER_DAY} 趟，请明天再敲门。`, `${pickedFriend?.pet?.name} already did ${GUEST_OUTINGS_RECEIVED_PER_DAY} guest strolls today.`)
          : null;

  const submitLabel = busy
    ? p('正在打包出发……', 'Packing satchel...')
    : isResponding && presetInvite
      ? p(`和${presetInvite.from_pet_name}碰头 · 1 份`, `Meet ${presetInvite.from_pet_name} · 1 Treat`)
      : isGuest
        ? p(`请${pickedFriend?.pet?.name ?? '好友'}兜风 · 我付 2 份`, `Treat ${pickedFriend?.pet?.name ?? 'Friend'} · 2 Treats`)
        : isFriendMode
          ? p(`约${pickedFriend?.pet?.name ?? '好友'}同行 · 1 份`, `Invite ${pickedFriend?.pet?.name ?? 'Friend'} · 1 Treat`)
          : p(`送${pet.name}出门 · 1 份`, `Send ${pet.name} Out · 1 Treat`);

  return (
    <form onSubmit={go}>
      {isResponding && presetInvite ? (
        <div className="whisper" style={{ marginTop: 0, marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div>
              <b>✦ {p(`应约出门：${presetInvite.from_pet_name}（${presetInvite.from_nickname}）正在街角等你！`, `Accepting Invite from ${presetInvite.from_pet_name} (${presetInvite.from_nickname})!`)}</b>
              {presetInvite.note && <div style={{ marginTop: 4 }}>“{presetInvite.note}”</div>}
              <div className="meta" style={{ marginTop: 4 }}>
                {p(`还剩约 ${minutesLeft(presetInvite.expires_at)} 分钟 · 打包 0~3 件伴手礼即可出发`, `~${minutesLeft(presetInvite.expires_at)} min left · pack 0–3 gifts and go`)}
              </div>
            </div>
            {onClearPreset && (
              <button type="button" className="btn ghost xs" onClick={selectRandom}>
                {p('退出应约', 'Normal Outing')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="section">
          <div className="sec-head">
            <h3>{p('同行伙伴', 'Who to Meet')}</h3>
            <span className="aside">{partnerChoice === 'friend' ? p('指定好友', 'Pick a friend') : p('街角随缘', 'Random stroll')}</span>
          </div>
          <div className="vis-pills" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={partnerChoice === 'random' ? 'btn small' : 'btn ghost small'}
              onClick={selectRandom}
            >
              <Icon name="sparkle" size={14} /> {p('街角随缘', 'Random Stroll')}
            </button>
            <button
              type="button"
              className={partnerChoice === 'friend' ? 'btn small' : 'btn ghost small'}
              onClick={() => setPartnerChoice('friend')}
            >
              <Icon name="friends" size={14} /> {p('指定好友', 'Pick a Friend')}
            </button>
          </div>
          {partnerChoice === 'random' && (
            <p className="hint" style={{ marginTop: 2 }}>
              {p('它会先沿老街找个伴儿，偶尔也会自己拐去办点小事。', 'They\'ll stroll down Old Street to find a pal first—and every now and then wander off on a little errand of their own.')}
            </p>
          )}

          {partnerChoice === 'friend' && (
            friends === null ? (
              <p className="hint">{p('正在翻看街坊好友名单……', 'Loading friends...')}</p>
            ) : friends.length === 0 ? (
              <div className="empty" style={{ padding: '14px 16px' }}>
                <span>{p('还没有街坊好友，', 'No friends yet—')}</span>
                {onGoFriends ? (
                  <button type="button" className="link-btn" style={{ padding: '0 4px' }} onClick={onGoFriends}>
                    {p('去门牌通讯录结缘 →', 'open Neighbors Directory →')}
                  </button>
                ) : p('先去门牌通讯录加好友吧。', 'add friends in the Neighbors Directory first.')}
              </div>
            ) : (
              <>
                <div className="pick-grid" style={{ marginBottom: 12 }}>
                  {friends.map((f) => {
                    const active = targetUid === f.uid;
                    return (
                      <button
                        type="button"
                        key={f.uid}
                        className="pick"
                        aria-pressed={active}
                        onClick={() => setTargetUid(f.uid)}
                      >
                        {active && <span className="pick-mark" aria-hidden><Icon name="check" size={12} /></span>}
                        <span className="pick-pedestal">
                          <img src={spriteUrl(f.pet!, f.pet!.pet_id, 'pet')} width={36} height={36} className="px" alt={f.pet!.name} />
                        </span>
                        <span className="clip">{f.pet!.name}</span>
                        <span className="meta clip" style={{ fontSize: 10.5 }}>
                          {f.pet!.waiting_public ? p('在街角·秒配', 'Roaming!') : f.nickname}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {pickedFriend && (
                  <div className="friend-outing-opts">
                    <div className="mode-grid" role="radiogroup" aria-label={p('好友同行方式', 'Friend outing type')}>
                      <button
                        type="button"
                        role="radio"
                        className="mode"
                        aria-checked={targetMode === 'invite'}
                        onClick={() => selectTargetMode('invite')}
                      >
                        <div className="mode-top">
                          <span className="mode-ico"><Icon name="mail" size={18} /></span>
                          <span className="mode-check" aria-hidden>{targetMode === 'invite' && <Icon name="check" size={14} />}</span>
                        </div>
                        <b>{p('发约伴纸条 · 1 份干粮', 'Invite Note · 1 Treat')}</b>
                        <span>
                          {pickedFriend.pet?.waiting_public
                            ? p('Ta 正好在街角晃悠，发出去立刻碰头，双方都带礼物可真换！', 'They are roaming right now—instant match with real gift swaps!')
                            : p('各花 1 份干粮（对方应约自付），双方都带礼物可真换；等不到可自动转随缘', '1 Treat each (friend pays on accept), real gift swaps; auto-fallback if busy')}
                        </span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        className="mode solo"
                        aria-checked={targetMode === 'guest'}
                        onClick={() => selectTargetMode('guest')}
                      >
                        <div className="mode-top">
                          <span className="mode-ico"><Icon name="home" size={18} /></span>
                          <span className="mode-check" aria-hidden>{targetMode === 'guest' && <Icon name="check" size={14} />}</span>
                        </div>
                        <b>{p('请客兜风 · 我付 2 份干粮', 'Treat to Stroll · 2 Treats')}</b>
                        <span>{p('不用等好友上线！我请客全额出粮，不动对方物品，写完送 Ta 惊喜手账', 'Zero wait! Your treat, never touches their items, sends them a surprise diary')}</span>
                      </button>
                    </div>

                    {targetMode === 'invite' && !pickedFriend.pet?.waiting_public && (
                      <div style={{ marginTop: 12 }}>
                        <label className="field" style={{ marginBottom: 10 }}>
                          <span className="label">
                            {p('约伴小纸条', 'Invite Note')}
                            <span className="opt">{p('可选 · 最多 60 字', 'optional · max 60')}</span>
                          </span>
                          <input
                            type="text"
                            value={inviteNote}
                            onChange={(e) => setInviteNote(e.target.value)}
                            maxLength={LIMITS.inviteNote}
                            placeholder={p('快来街角雨棚碰头，我家带了稀罕玩意儿！', 'Meet by the awning—my pet has a weird story to tell!')}
                          />
                        </label>
                        <label className="check-row">
                          <input
                            type="checkbox"
                            checked={fallbackToPublic}
                            onChange={(e) => setFallbackToPublic(e.target.checked)}
                          />
                          <span>
                            {p(
                              '等不到好友（到期或婉拒）时，自动滑入街角随缘串门（取消勾选则自动回家全额退粮）',
                              'If friend can\'t make it, smoothly switch to random neighbor stroll (uncheck for automatic full refund)',
                            )}
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </>
            )
          )}
        </div>
      )}

      <div className="section">
        <div className="sec-head">
          <h3>{p('打包伴手礼', 'Pack Little Gifts')}</h3>
          <span className="aside">
            {isGuest
              ? p('最多 3 件 · 请客局不换真实物品', 'Up to 3 · no swaps in guest stroll')
              : p('0~3 件 · 空手也能出门', '0–3 · empty-handed OK')} · {p(`已选 ${items.length}`, `${items.length} picked`)}
          </span>
        </div>
        {available.length === 0 ? (
          <div className="empty">
            <p>{p('小木屋里还没有能带出门的伴手礼（空手也能出门，珍藏宝贝会自动留在家里）。', 'No packable gifts yet (empty-handed trips are welcome, and keepsakes stay safe at home).')}</p>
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
              ? <>
                  Costs <b>{formatFood(cost)}</b> Treat{cost > 100 ? 's' : ''}
                  {isFriendMode && targetMode === 'invite' && !pickedFriend?.pet?.waiting_public ? ' (friend pays 1 on accept)' : ''}
                  {' '}({formatFood(me.food_grains - cost)} left after)
                </>
              : <>
                  消耗 <b>{formatFood(cost)}</b> 份干粮
                  {isFriendMode && targetMode === 'invite' && !pickedFriend?.pet?.waiting_public ? '（对方应约自付 1 份）' : ''}
                  ，出发后还剩 {formatFood(me.food_grains - cost)} 份
                </>
          )}
        </p>
        {poor ? (
          <button type="button" className="btn big" onClick={onEarn}>
            <Icon name="grain" size={17} /> {me.pantry_ready ? p('去领口粮', 'Get a Treat') : p('看看怎么攒', 'Ways to earn')}
          </button>
        ) : (
          <button className="btn big" disabled={busy || Boolean(blocker)}>
            <Icon name="door" size={17} /> {submitLabel}
          </button>
        )}
      </div>
    </form>
  );
}
