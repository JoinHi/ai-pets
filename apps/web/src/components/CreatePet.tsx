import { useMemo, useState } from 'react';
import { LIMITS } from '@pets/shared';
import { api } from '../api.ts';
import { defaultSprite } from '../pixel.ts';
import { ImagePicker, uploadPicked, type PickedImage } from './ImagePicker.tsx';
import { WorldBackdrop } from './WorldBackdrop.tsx';
import { Icon } from './Icon.tsx';
import type { SkyTheme } from './StarMenuModal.tsx';

export function CreatePet({ sky = 'day', onDone }: { sky?: SkyTheme; onDone: () => void }) {
  const [form, setForm] = useState({ name: '', personality: '', catchphrase: '', hidden_obsession: '' });
  const [picked, setPicked] = useState<PickedImage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const seed = useMemo(() => Math.random().toString(36).slice(2), []);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const urls = await uploadPicked(picked, defaultSprite(seed, 'pet'));
      await api.post('/api/pets', { ...form, ...urls });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="onboarding-page" data-sky={sky}>
      <WorldBackdrop />
      <div className="welcome compact">
        <div className="welcome-header">
          <div className="brand-emblem">
            <span className="emblem-star"><Icon name="paw" size={17} /></span>
            <span>迎接你的毛茸茸伙伴</span>
          </div>
          <p className="lede">
            它的性格、口癖和隐藏执念，决定了它在星海串门时会惹出怎样的乌龙与妙事。写得越具体，日记越鲜活！
          </p>
        </div>

        <form className="story-card" onSubmit={submit}>
          <h2><Icon name="sparkle" size={20} /> 填写宠物护照</h2>
          <div className="field-row">
            <label className="field">
              <span className="label">名字</span>
              <input type="text" value={form.name} onChange={set('name')} maxLength={LIMITS.petName} required placeholder="煤球" autoFocus />
            </label>
            <label className="field">
              <span className="label">口癖</span>
              <input type="text" value={form.catchphrase} onChange={set('catchphrase')} maxLength={LIMITS.catchphrase} required placeholder="这可不行" />
            </label>
          </div>
          <label className="field">
            <span className="label">性格</span>
            <textarea value={form.personality} onChange={set('personality')} maxLength={LIMITS.personality} required placeholder="嘴硬心软，爱面子，遇事先装作很懂" />
          </label>
          <label className="field">
            <span className="label">隐藏执念</span>
            <textarea value={form.hidden_obsession} onChange={set('hidden_obsession')} maxLength={LIMITS.obsession} required placeholder="坚信所有圆形的东西都能帮它睡个好觉" />
            <span className="help">只有故事引擎知道，会悄悄影响它在旅途里的奇怪选择。</span>
          </label>
          <ImagePicker onChange={setPicked} fallback={defaultSprite(seed, 'pet')} />
          {error && <p className="err">{error}</p>}
          <div className="submit-bar">
            <p className="note">入住后随时可以在小木屋里点它改资料。</p>
            <button className="btn mint big" disabled={busy}>
              <Icon name="heart" size={17} />
              {busy ? '正在搬进小木屋……' : '就决定是它了'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
