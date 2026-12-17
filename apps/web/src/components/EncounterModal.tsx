// 归家开盲盒：星布谷地手账分层阅读（像素小剧场 → 宠物日记与悄悄话 → 完整剧本档案）。

import { useEffect, useState } from 'react';
import type { DiaryOutput, PlaybackStep, SceneOutput } from '@pets/shared';
import { api } from '../api.ts';
import { defaultSprite } from '../pixel.ts';
import { Playback } from './Playback.tsx';
import { Modal } from './Modal.tsx';
import { Icon, type IconName } from './Icon.tsx';

type Side = 'pet_a' | 'pet_b';

interface EncounterView {
  encounter_id: string;
  kind: 'pair' | 'solo';
  title: string;
  scene_card: string;
  location: { name: string; background: string };
  npc: { npc_id: string; name: string } | null;
  pets: { pet_a: { pet_id: string; name: string }; pet_b: { pet_id: string; name: string } | null };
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
  icons: Record<string, string | null>;
  item_names: Record<string, string>;
}

const LAYERS: readonly [string, string, IconName][] = [
  ['show', '像素小剧场', 'play'],
  ['diary', '宠物日记', 'book'],
  ['archive', '完整档案', 'sparkle'],
];

export function EncounterModal({ encounterId, onClose }: { encounterId: string; onClose: () => void }) {
  const [enc, setEnc] = useState<EncounterView | null>(null);
  const [layer, setLayer] = useState<'show' | 'diary' | 'archive'>('show');
  const [error, setError] = useState<string | null>(null);
  const [rated, setRated] = useState<string | null>(null);

  useEffect(() => {
    api.get<EncounterView>(`/api/encounters/${encounterId}`).then(
      (e) => { setEnc(e); setRated(e.viewer.rating); },
      (e) => setError(e.message),
    );
  }, [encounterId]);

  async function rate(value: 'great' | 'meh') {
    try { await api.post(`/api/encounters/${encounterId}/rate`, { value }); setRated(value); } catch (e) { setError((e as Error).message); }
  }

  const nameOf = (ref: string) => {
    if (!enc) return ref;
    if (ref === 'npc') return enc.npc?.name ?? 'NPC';
    if (ref === 'pet_a') return enc.pets.pet_a.name;
    if (ref === 'pet_b') return enc.pets.pet_b?.name ?? '';
    if (ref === 'wild') return enc.transfers[enc.transfers.length - 1]?.name ?? '野生物品';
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

  const tabs = enc && (
    <div className="modal-tabs" role="tablist">
      {LAYERS.map(([k, label, icon]) => (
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
          你给这篇奇遇打了「{rated === 'great' ? '神展开 ✦' : '太敷衍'}」，评价会影响参与写手的信誉。
        </span>
      ) : (
        <>
          <span className="q">这场奇遇写得怎么样？</span>
          <button type="button" className="btn ghost small" onClick={() => void rate('meh')}>太敷衍</button>
          <button type="button" className="btn small" onClick={() => void rate('great')}>
            <Icon name="star" size={15} /> 神展开
          </button>
        </>
      )}
    </div>
  );

  return (
    <Modal
      title={enc?.title ?? '正在翻开奇遇手账……'}
      sub={enc && `${enc.location.name} · ${enc.scene_card}`}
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
          {enc.viewer.role === 'preview' && (
            <p className="hint" style={{ marginBottom: 12 }}>
              <span className="tag lavender" style={{ marginLeft: 0, marginRight: 6 }}>写手抢先看</span>
              你参与创作了这场奇遇，可以比宠物主人更早读到它！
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
                  <div className="sec-head"><h3>礼物流转记录</h3></div>
                  <ul className="journal-list">
                    {enc.transfers.map((t) => (
                      <li key={t.item_id} className="worker-card">
                        <span className="pick-pedestal" style={{ width: 46, height: 46, borderRadius: 14, flex: 'none', background: 'var(--oat)', display: 'grid', placeItems: 'center' }}>
                          <img src={icons[t.item_id]} width={32} height={32} className="px" alt="" />
                        </span>
                        <div className="text">
                          <span className="title">{t.name}</span> 到了 <b>{nameOf(t.to)}</b> 手里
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
                  <b>✦ 只有你能看到的悄悄话</b>
                  {myDiary.owner_only_os}
                </div>
              )}
              {heard && (
                <div className="heard">
                  📌 它带回来的星海八卦：<b>{heard}</b>
                </div>
              )}
              {enc.diaries[otherSide] && (
                <details className="other">
                  <summary>偷偷翻看 {nameOf(otherSide)} 是怎么写这件事的</summary>
                  <div className="paper" style={{ marginTop: 14 }}>
                    {enc.diaries[otherSide]!.diary}
                    <div className="sign-off">—— {nameOf(otherSide)}</div>
                  </div>
                </details>
              )}
            </>
          )}
          {layer === 'diary' && !myDiary && <div className="empty">这场奇遇没有留下日记。</div>}

          {layer === 'archive' && (
            <div className="archive">
              <div className="specimen-desc">{enc.conflict}</div>
              {enc.scenes.map((s) => (
                <section key={s.act} className="archive-scene">
                  <div className="sec-head"><h3>第 {s.act} 幕</h3></div>
                  <p className="setting">{s.setting}</p>
                  {s.dialogue.map((d, i) => (
                    <p key={i} className="line">
                      <span className="who">{nameOf(d.speaker)}</span>
                      {d.action && <span className="act">（{d.action}）</span>}
                      {d.text}
                      {d.inner_thought && <span className="os">心里嘀咕：{d.inner_thought}</span>}
                    </p>
                  ))}
                </section>
              ))}
              {enc.item_lore.length > 0 && (
                <section className="archive-scene">
                  <div className="sec-head"><h3>物品自述</h3></div>
                  {enc.item_lore.map((l) => (
                    <p key={l.item_id} className="line">
                      <span className="who">{nameOf(l.item_id)}</span>
                      {l.item_voice}
                    </p>
                  ))}
                </section>
              )}
              <section className="archive-scene">
                <div className="sec-head"><h3>这条街多了一个传说</h3></div>
                <p>{enc.location_lore}</p>
              </section>
              <div className="score-pills">
                <span className="score-pill">意外感<b>{enc.review.scores.surprise}</b></span>
                <span className="score-pill">连贯度<b>{enc.review.scores.consistency}</b></span>
                <span className="score-pill">角色感<b>{enc.review.scores.character_voice}</b></span>
                <span className="score-pill">彩蛋呼应<b>{enc.review.scores.callbacks}</b></span>
              </div>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
