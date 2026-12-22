// 宠物档案弹窗：查看与修改性格、口癖、秘密小执念，并展示历次奇遇攒下来的“活人小习惯”（voice_notes）。

import { useState } from 'react';
import { LIMITS } from '@pets/shared';
import { api, type Room, type Pet } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { spriteUrl } from '../pixel.ts';
import { Modal } from './Modal.tsx';
import { Icon } from './Icon.tsx';
import { StudioPicker } from './pixel-studio/Studio.tsx';
import type { Drawing } from '@pets/shared';

export function PetProfileModal({
  uid, room,
  pet,
  onClose,
  onChanged,
  onOpenOuting,
  notify,
}: {
  uid: string;
  room: Room;
  pet: Pet;
  onClose: () => void;
  onChanged: () => void;
  onOpenOuting: () => void;
  notify: (m: string) => void;
}) {
  const { lang, p } = useI18n();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    name: pet.name,
    personality: pet.personality,
    catchphrase: pet.catchphrase,
    hidden_obsession: pet.hidden_obsession,
  });
  const [picked, setPicked] = useState<Drawing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isHome = pet.status === 'home';
  const sprite = spriteUrl(pet, pet.pet_id, 'pet');
  const voiceNotes = pet.voice_notes ?? [];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = { ...form };
      if (picked) payload.drawing = picked;
      await api.patch('/api/pets/me', payload);
      notify(p('小伙伴档案已更新！', 'Pet passport updated!'));
      setEditing(false);
      setPicked(null);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing ? p('修改小伙伴档案', 'Edit Pet Passport') : p(`${pet.name}的小护照`, `${pet.name}'s Passport`)}
      sub={isHome ? p('正在小木屋里慢悠悠打盹', 'Napping peacefully in the cottage') : p('正背着包袱在街角闯荡', 'Out wandering the neighborhood')}
      icon="paw"
      iconTone="honey"
      narrow
      onClose={onClose}
      foot={
        !editing ? (
          <>
            {isHome ? (
              <button type="button" className="btn ghost small grow" onClick={() => setEditing(true)}>
                <Icon name="edit" size={15} /> {p('编辑资料', 'Edit Bio')}
              </button>
            ) : (
              <span className="meta grow">{p('回家后才能改资料哦', 'Editable once they get home')}</span>
            )}
            <button type="button" className="btn small" onClick={onOpenOuting}>
              <Icon name={isHome ? 'door' : 'compass'} size={15} />
              {isHome ? p('送它出门', 'Send Out') : p('看旅途进度', 'Trip Status')}
            </button>
          </>
        ) : undefined
      }
    >
      {!editing ? (
        <>
          <div className="passport-hero">
            <div className="passport-avatar">
              <img src={sprite} width={60} height={60} className="px" alt={pet.name} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 19, color: 'var(--ink)' }}>{pet.name}</strong>
                {pet.art_source && pet.art_source !== 'default' && <span className="tag">{pet.art_source==='ai'?p('AI 绘制','AI'):pet.art_source==='mixed'?p('与 AI 共绘','AI co-created'):p('亲手绘制','Hand drawn')}</span>}
                <span className={isHome ? 'tag mint' : 'tag'}>{isHome ? p('在家', 'Home') : p('串门中', 'Roaming')}</span>
              </div>
              <p className="hint" style={{ marginTop: 4 }}>{lang === 'en' ? `"${pet.catchphrase}"` : `“${pet.catchphrase}”`}</p>
            </div>
          </div>

          {pet.detail_image_url && (
            <img src={pet.detail_image_url} alt={pet.name} className="specimen-photo" style={{ marginTop: 14, maxHeight: 220 }} />
          )}

          <div className="trait-grid">
            <div className="trait-card">
              <div className="trait-label">✦ {p('性格脾气', 'Personality')}</div>
              <div className="trait-val">{pet.personality}</div>
            </div>
            <div className="trait-card">
              <div className="trait-label">✦ {p('口癖', 'Catchphrase')}</div>
              <div className="trait-val">{lang === 'en' ? `"${pet.catchphrase}"` : `“${pet.catchphrase}”`}</div>
            </div>
            <div className="whisper" style={{ marginTop: 0 }}>
              <b>✦ {p('秘密小执念（出门时会悄悄发作）', 'Secret Quirk (quietly steers their adventures)')}</b>
              {pet.hidden_obsession}
            </div>
            {voiceNotes.length > 0 && (
              <div className="trait-card">
                <div className="trait-label">✦ {p('出门攒下的小习惯', 'Quirks Picked Up on the Road')}</div>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18, color: 'var(--ink)' }}>
                  {voiceNotes.map((n, i) => (
                    <li key={i} style={{ marginBottom: 4 }}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </>
      ) : (
        <form onSubmit={save}>
          <label className="field">
            <span className="label">{p('名字', 'Name')}</span>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              maxLength={LIMITS.petName}
              required
            />
          </label>
          <label className="field">
            <span className="label">{p('性格脾气', 'Personality')}</span>
            <textarea
              value={form.personality}
              onChange={(e) => setForm({ ...form, personality: e.target.value })}
              maxLength={LIMITS.personality}
              required
            />
          </label>
          <label className="field">
            <span className="label">{p('口癖', 'Catchphrase')}</span>
            <input
              type="text"
              value={form.catchphrase}
              onChange={(e) => setForm({ ...form, catchphrase: e.target.value })}
              maxLength={LIMITS.catchphrase}
              required
            />
          </label>
          <label className="field">
            <span className="label">{p('秘密小执念', 'Secret Quirk')}</span>
            <textarea
              value={form.hidden_obsession}
              onChange={(e) => setForm({ ...form, hidden_obsession: e.target.value })}
              maxLength={LIMITS.obsession}
              required
            />
          </label>
          <StudioPicker room={room} uid={uid} kind="pet" value={picked} existing onChange={setPicked} fallback={sprite} />
          {error && <p className="err">{error}</p>}
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => setEditing(false)}>{p('取消', 'Cancel')}</button>
            <button className="btn mint" disabled={busy}>{busy ? p('正在保存……', 'Saving...') : p('保存档案', 'Save')}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
