// 宠物档案弹窗：查看宠物的性格、口癖、隐藏执念，宠物在家时可直接编辑并保存（复用 PATCH /api/pets/me）。

import { useState } from 'react';
import { LIMITS } from '@pets/shared';
import { api, type Pet } from '../api.ts';
import { spriteUrl } from '../pixel.ts';
import { Modal } from './Modal.tsx';
import { Icon } from './Icon.tsx';
import { ImagePicker, uploadPicked, type PickedImage } from './ImagePicker.tsx';

export function PetProfileModal({
  pet,
  onClose,
  onChanged,
  onOpenOuting,
  notify,
}: {
  pet: Pet;
  onClose: () => void;
  onChanged: () => void;
  onOpenOuting: () => void;
  notify: (m: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    name: pet.name,
    personality: pet.personality,
    catchphrase: pet.catchphrase,
    hidden_obsession: pet.hidden_obsession,
  });
  const [picked, setPicked] = useState<PickedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isHome = pet.status === 'home';
  const sprite = spriteUrl(pet, pet.pet_id, 'pet');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, string | null | undefined> = { ...form };
      if (picked) {
        const urls = await uploadPicked(picked, sprite);
        payload.pixel_icon_url = urls.pixel_icon_url;
        if (urls.detail_image_url) payload.detail_image_url = urls.detail_image_url;
      }
      await api.patch('/api/pets/me', payload);
      notify('宠物档案已更新');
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
      title={editing ? '修改宠物档案' : `${pet.name}的护照`}
      sub={isHome ? '当前状态：在小星球木屋里悠闲打盹' : '当前状态：正在星海探险中'}
      icon="paw"
      iconTone="honey"
      narrow
      onClose={onClose}
      foot={
        !editing ? (
          <>
            {isHome ? (
              <button type="button" className="btn ghost small grow" onClick={() => setEditing(true)}>
                <Icon name="edit" size={15} /> 编辑资料
              </button>
            ) : (
              <span className="meta grow">回家后才能修改资料</span>
            )}
            <button type="button" className="btn small" onClick={onOpenOuting}>
              <Icon name={isHome ? 'door' : 'compass'} size={15} />
              {isHome ? '送它出门' : '看旅途进度'}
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
                <span className={isHome ? 'tag mint' : 'tag'}>{isHome ? '在家' : '流浪中'}</span>
              </div>
              <p className="hint" style={{ marginTop: 4 }}>“{pet.catchphrase}”</p>
            </div>
          </div>

          {pet.detail_image_url && (
            <img src={pet.detail_image_url} alt={pet.name} className="specimen-photo" style={{ marginTop: 14, maxHeight: 220 }} />
          )}

          <div className="trait-grid">
            <div className="trait-card">
              <div className="trait-label">✦ 性格特点</div>
              <div className="trait-val">{pet.personality}</div>
            </div>
            <div className="trait-card">
              <div className="trait-label">✦ 口癖</div>
              <div className="trait-val">“{pet.catchphrase}”</div>
            </div>
            <div className="whisper" style={{ marginTop: 0 }}>
              <b>✦ 隐藏执念（仅故事引擎可见）</b>
              {pet.hidden_obsession}
            </div>
          </div>
        </>
      ) : (
        <form onSubmit={save}>
          <label className="field">
            <span className="label">名字</span>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              maxLength={LIMITS.petName}
              required
            />
          </label>
          <label className="field">
            <span className="label">性格</span>
            <textarea
              value={form.personality}
              onChange={(e) => setForm({ ...form, personality: e.target.value })}
              maxLength={LIMITS.personality}
              required
            />
          </label>
          <label className="field">
            <span className="label">口癖</span>
            <input
              type="text"
              value={form.catchphrase}
              onChange={(e) => setForm({ ...form, catchphrase: e.target.value })}
              maxLength={LIMITS.catchphrase}
              required
            />
          </label>
          <label className="field">
            <span className="label">隐藏执念</span>
            <textarea
              value={form.hidden_obsession}
              onChange={(e) => setForm({ ...form, hidden_obsession: e.target.value })}
              maxLength={LIMITS.obsession}
              required
            />
          </label>
          <ImagePicker onChange={setPicked} fallback={sprite} />
          {error && <p className="err">{error}</p>}
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => setEditing(false)}>取消</button>
            <button className="btn mint" disabled={busy}>{busy ? '正在保存……' : '保存档案'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
