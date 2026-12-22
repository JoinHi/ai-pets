import { useMemo, useState } from 'react';
import { LIMITS } from '@pets/shared';
import { api } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { defaultSprite } from '../pixel.ts';
import { StudioPicker } from './pixel-studio/Studio.tsx';
import { readSprite } from './pixel-studio/editor.ts';
import type { Drawing } from '@pets/shared';
import { WorldBackdrop } from './WorldBackdrop.tsx';
import { Icon } from './Icon.tsx';
import type { SkyTheme } from './StarMenuModal.tsx';

export function CreatePet({ uid, sky = 'day', onDone }: { uid:string; sky?: SkyTheme; onDone: () => void }) {
  const { p } = useI18n();
  const [form, setForm] = useState({ name: '', personality: '', catchphrase: '', hidden_obsession: '' });
  const [picked, setPicked] = useState<Drawing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const seed = useMemo(() => Math.random().toString(36).slice(2), []);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const drawing = picked ?? {source:'default', pixels:await readSprite(defaultSprite(seed, 'pet'))};
      await api.post('/api/pets', { ...form, drawing });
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
            <span className="emblem-icon"><Icon name="paw" size={17} /></span>
            <span>{p('铃铛镇的新邻居', 'New to Bellbrook')}</span>
          </div>
          <p className="lede">
            {p(
              '它的脾气、口癖和秘密小执念，决定了它推开老街哪扇门、在雨棚或桥洞里会闹出怎样的乌龙与神转折。写得越鲜活，回家的日记越像它亲爪写的！',
              'Their personality, catchphrase, and secret quirk shape which Old Street doorbells they ring and every absurd twist under the awnings and iron bridge. The more vivid you make them, the livelier their diaries get!',
            )}
          </p>
        </div>

        <form className="story-card" onSubmit={submit}>
          <h2><Icon name="sparkle" size={20} /> {p('填写小伙伴档案', 'Pet Profile')}</h2>
          <div className="field-row">
            <label className="field">
              <span className="label">{p('名字', 'Name')}</span>
              <input type="text" value={form.name} onChange={set('name')} maxLength={LIMITS.petName} required placeholder={p('比如：麻薯', 'e.g. Mochi')} autoFocus />
            </label>
            <label className="field">
              <span className="label">{p('口癖', 'Catchphrase')}</span>
              <input type="text" value={form.catchphrase} onChange={set('catchphrase')} maxLength={LIMITS.catchphrase} required placeholder={p('这可不太体面', 'statistically speaking')} />
            </label>
          </div>
          <label className="field">
            <span className="label">{p('性格脾气', 'Personality')}</span>
            <textarea
              value={form.personality}
              onChange={set('personality')}
              maxLength={LIMITS.personality}
              required
              placeholder={p('嘴硬心软，爱面子，遇事不管懂不懂先装成老江湖', 'Acts like a street-smart detective, melts at one compliment, secretly afraid of loud toasters')}
            />
          </label>
          <label className="field">
            <span className="label">{p('秘密小执念', 'Secret Quirk')}</span>
            <textarea
              value={form.hidden_obsession}
              onChange={set('hidden_obsession')}
              maxLength={LIMITS.obsession}
              required
              placeholder={p('死活坚信只要找到一颗够圆的东西压在枕头底下，就能一觉睡到天亮', 'Convinced every shiny round thing is a clue to who stole their favorite sock last winter')}
            />
            <span className="help">
              {p('偷偷藏在它心底，出门闯荡时会悄悄左右它的古怪决定。', 'Stays tucked in their head and quietly drives their weirdest choices on the road.')}
            </span>
          </label>
          <StudioPicker uid={uid} kind="pet" value={picked} onChange={setPicked} fallback={defaultSprite(seed, 'pet')} />
          {error && <p className="err">{error}</p>}
          <div className="submit-bar">
            <p className="note">{p('住进小木屋后，在家时随时可以点它改资料。', 'You can always edit their profile whenever they are home.')}</p>
            <button className="btn mint big" disabled={busy}>
              <Icon name="heart" size={17} />
              {busy ? p('正在抱进小木屋……', 'Tucking them into the cottage...') : p('就决定是它啦', 'Welcome Home')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
