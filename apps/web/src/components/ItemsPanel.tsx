// 百宝箱与礼物工坊弹窗：背包网格 + 手工制作台，完整中英文与柔和文案。

import { useMemo, useState } from 'react';
import { LIMITS } from '@pets/shared';
import { api, type Room } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { defaultSprite, spriteUrl } from '../pixel.ts';
import { StudioPicker } from './pixel-studio/Studio.tsx';
import { readSprite } from './pixel-studio/editor.ts';
import type { Drawing } from '@pets/shared';
import { Modal } from './Modal.tsx';
import { Icon } from './Icon.tsx';

export function ItemsPanel({
  uid,
  room,
  onChanged,
  onOpenItem,
  onClose,
  notify,
}: {
  uid: string;
  room: Room;
  onChanged: () => void;
  onOpenItem: (id: string) => void;
  onClose: () => void;
  notify: (m: string) => void;
}) {
  const { p } = useI18n();
  const [tab, setTab] = useState<'bag' | 'craft'>(room.items.length === 0 ? 'craft' : 'bag');
  const [form, setForm] = useState({ name: '', description: '', wish_text: '' });
  const [picked, setPicked] = useState<Drawing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const seed = useMemo(() => `new-${formKey}-${Math.random()}`, [formKey]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const drawing = picked ?? {source:'default', pixels:await readSprite(defaultSprite(seed, 'item'))};
      const createdName = form.name;
      await api.post('/api/items', { ...form, wish_text: form.wish_text || null, drawing });
      setForm({ name: '', description: '', wish_text: '' });
      setPicked(null);
      setFormKey((k) => k + 1);
      notify(p(`「${createdName}」已经摆进小木屋啦！`, `"${createdName}" is now sitting in your cottage!`));
      setTab('bag');
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const items = room.items;
  const where = (it: (typeof items)[number]) =>
    it.status === 'backpack'
      ? p('旅途中', 'Packed')
      : it.trade_count > 0
        ? p(`流浪 ${it.trade_count} 次`, `Traded ${it.trade_count}×`)
        : p('未出过门', 'Brand new');

  const tabs = (
    <div className="modal-tabs" role="tablist" aria-label={p('百宝箱分页', 'Treasure Box tabs')}>
      <button type="button" role="tab" aria-selected={tab === 'bag'} onClick={() => setTab('bag')}>
        <Icon name="bag" size={16} /> {p(`我的摆件（${items.length}）`, `My Stuff (${items.length})`)}
      </button>
      <button type="button" role="tab" aria-selected={tab === 'craft'} onClick={() => setTab('craft')}>
        <Icon name="gift" size={16} /> {p('做一件新礼物', 'Craft a Gift')}
      </button>
    </div>
  );

  return (
    <Modal
      title={p('百宝箱与礼物工坊', 'Treasure Box & Craft Bench')}
      sub={p('既能摆在屋里装扮小家，也能让小家伙带出门和街坊换宝贝', 'Decorate your cottage or pack trinkets for your pet to swap on the road')}
      icon="bag"
      iconTone="mint"
      tabs={tabs}
      onClose={onClose}
    >
      {tab === 'bag' ? (
        <div className="section">
          {items.length === 0 ? (
            <div className="empty">
              <p>{p('百宝箱还空着呢～做两件有意思的小礼物，宠物出门就能去串门换宝贝啦！', 'Your Treasure Box is empty—craft two little curiosities so your pet can go trade with neighbors!')}</p>
              <button type="button" className="btn mint small" style={{ marginTop: 12 }} onClick={() => setTab('craft')}>
                <Icon name="plus" size={15} /> {p('做第一件礼物', 'Craft First Gift')}
              </button>
            </div>
          ) : (
            <>
              <div className="sec-head">
                <h3>{p('点开卡片查看完整流浪史', 'Tap any item to read its travels')}</h3>
                <span className="aside">{p(`${items.length} 件物品`, `${items.length} item${items.length > 1 ? 's' : ''}`)}</span>
              </div>
              <div className="inventory-grid">
                {items.map((it) => (
                  <button
                    type="button"
                    key={it.item_id}
                    className="item-card"
                    onClick={() => onOpenItem(it.item_id)}
                  >
                    {it.is_treasured ? (
                      <span className="item-ribbon">★ {p('珍藏', 'Kept')}</span>
                    ) : it.status === 'backpack' ? (
                      <span className="item-ribbon out">{p('旅途中', 'Packed')}</span>
                    ) : null}
                    <span className="item-pedestal">
                      <img src={spriteUrl(it, it.item_id, 'item')} width={44} height={44} className="px" alt="" />
                    </span>
                    <span className="item-card-name clip">{it.name}</span>
                    <span className="item-card-meta">{where(it)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="section">
          <form key={formKey} onSubmit={submit}>
            <label className="field">
              <span className="label">{p('礼物名字', 'Gift Name')}</span>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                maxLength={LIMITS.itemName}
                required
                placeholder={p('半截薄荷味粉笔', 'Slightly Minty Chalk Stub')}
              />
            </label>
            <label className="field">
              <span className="label">{p('来历与故事', 'Its Story')}</span>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                maxLength={LIMITS.itemDescription}
                required
                placeholder={p('在楼道墙角捡到的，沾着一点薄荷糖味，画过半个歪歪扭扭的圈', 'Found in the hallway smelling faintly of peppermint, worn down from drawing half a crooked circle')}
              />
              <span className="help">{p('写得越具体、越有画面感，别家小宠物越容易一眼相中！', 'Specific, quirky details make passing pets way more likely to obsess over it!')}</span>
            </label>
            <label className="field">
              <span className="label">{p('它的小心愿', 'Its Secret Wish')}<span className="opt">{p('可选', 'optional')}</span></span>
              <input
                type="text"
                value={form.wish_text}
                onChange={(e) => setForm({ ...form, wish_text: e.target.value })}
                maxLength={LIMITS.wish}
                placeholder={p('想被一只会飞的小家伙收留', 'Wants to be adopted by a pet that can fly')}
              />
              <span className="help">{p('一路遇见它的宠物们会悄悄惦记着帮它圆梦。', 'Pets who meet it on the street may end up helping this wish come true.')}</span>
            </label>
            <StudioPicker room={room} uid={uid} kind="item" value={picked} onChange={setPicked} fallback={defaultSprite(seed, 'item')} />
            {error && <p className="err">{error}</p>}
            <div className="submit-bar">
              <p className="note">{p('做好后会直接放进小木屋，随时可以拖动挪位。', 'Appears right in your cottage—drag it anywhere you like.')}</p>
              <button className="btn mint big" disabled={busy}>
                <Icon name="sparkle" size={17} />
                {busy ? p('正在动手做……', 'Crafting...') : p('摆进小木屋', 'Place in Cottage')}
              </button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
}
