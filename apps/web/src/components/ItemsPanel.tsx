// 百宝箱与礼物工坊弹窗：采用星布谷地经典胶囊分栏（背包网格 vs 手工制作台）。

import { useMemo, useState } from 'react';
import { LIMITS } from '@pets/shared';
import { api, type Room } from '../api.ts';
import { defaultSprite, spriteUrl } from '../pixel.ts';
import { ImagePicker, uploadPicked, type PickedImage } from './ImagePicker.tsx';
import { Modal } from './Modal.tsx';
import { Icon } from './Icon.tsx';

export function ItemsPanel({
  room,
  onChanged,
  onOpenItem,
  onClose,
  notify,
}: {
  room: Room;
  onChanged: () => void;
  onOpenItem: (id: string) => void;
  onClose: () => void;
  notify: (m: string) => void;
}) {
  const [tab, setTab] = useState<'bag' | 'craft'>(room.items.length === 0 ? 'craft' : 'bag');
  const [form, setForm] = useState({ name: '', description: '', wish_text: '' });
  const [picked, setPicked] = useState<PickedImage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const seed = useMemo(() => `new-${formKey}-${Math.random()}`, [formKey]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const urls = await uploadPicked(picked, defaultSprite(seed, 'item'));
      const createdName = form.name;
      await api.post('/api/items', { ...form, wish_text: form.wish_text || null, ...urls });
      setForm({ name: '', description: '', wish_text: '' });
      setPicked(null);
      setFormKey((k) => k + 1);
      notify(`「${createdName}」已经摆进小木屋啦！`);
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
    it.status === 'backpack' ? '旅途中' : it.trade_count > 0 ? `流浪 ${it.trade_count} 次` : '未出过门';

  const tabs = (
    <div className="modal-tabs" role="tablist" aria-label="百宝箱分页">
      <button type="button" role="tab" aria-selected={tab === 'bag'} onClick={() => setTab('bag')}>
        <Icon name="bag" size={16} /> 我的摆件（{items.length}）
      </button>
      <button type="button" role="tab" aria-selected={tab === 'craft'} onClick={() => setTab('craft')}>
        <Icon name="gift" size={16} /> 做一件新礼物
      </button>
    </div>
  );

  return (
    <Modal
      title="百宝箱与礼物工坊"
      sub="摆在房间里装饰小家，也能让宠物带出门和陌生友邻交换"
      icon="bag"
      iconTone="mint"
      tabs={tabs}
      onClose={onClose}
    >
      {tab === 'bag' ? (
        <div className="section">
          {items.length === 0 ? (
            <div className="empty">
              <p>百宝箱还空空如也～动手做两件奇妙小礼物，宠物出门就能去换宝贝啦！</p>
              <button type="button" className="btn mint small" style={{ marginTop: 12 }} onClick={() => setTab('craft')}>
                <Icon name="plus" size={15} /> 做第一件礼物
              </button>
            </div>
          ) : (
            <>
              <div className="sec-head">
                <h3>点击卡片查看完整流浪史</h3>
                <span className="aside">{items.length} 件物品</span>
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
                      <span className="item-ribbon">★ 珍藏</span>
                    ) : it.status === 'backpack' ? (
                      <span className="item-ribbon out">旅途中</span>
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
              <span className="label">礼物名称</span>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                maxLength={LIMITS.itemName}
                required
                placeholder="发霉的粉笔"
              />
            </label>
            <label className="field">
              <span className="label">奇葩简介</span>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                maxLength={LIMITS.itemDescription}
                required
                placeholder="在楼道里捡的，据说画过一个没画完的阵法"
              />
              <span className="help">越有趣、越有画面感，越容易被别家宠物一眼相中！</span>
            </label>
            <label className="field">
              <span className="label">它的心愿<span className="opt">可选</span></span>
              <input
                type="text"
                value={form.wish_text}
                onChange={(e) => setForm({ ...form, wish_text: e.target.value })}
                maxLength={LIMITS.wish}
                placeholder="想被一只会飞的宠物收留"
              />
              <span className="help">流浪途中的宠物会尽量帮它实现这个心愿。</span>
            </label>
            <ImagePicker onChange={setPicked} fallback={defaultSprite(seed, 'item')} />
            {error && <p className="err">{error}</p>}
            <div className="submit-bar">
              <p className="note">做好后会立刻摆进小木屋，随时可以拖动换位置。</p>
              <button className="btn mint big" disabled={busy}>
                <Icon name="sparkle" size={17} />
                {busy ? '正在制作……' : '摆进小木屋'}
              </button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
}
