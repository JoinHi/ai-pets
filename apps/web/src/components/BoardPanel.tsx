// 软木八卦墙：贴满便利贴的八卦板。

import { useState } from 'react';
import { LIMITS } from '@pets/shared';
import { api, type Room } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { Icon } from './Icon.tsx';

export function BoardPanel({
  room,
  onChanged,
  notify,
}: {
  room: Room;
  onChanged: () => void;
  notify?: (m: string) => void;
}) {
  const { p } = useI18n();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/secrets', { text });
      setText('');
      notify?.(p('新八卦已经钉上软木墙！', 'Pinned to the Gossip Board!'));
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await api.del(`/api/secrets/${id}`);
      notify?.(p('便利贴撕下来啦', 'Note removed'));
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const mine = room.secrets.filter((s) => s.generation === 0);
  const heard = room.secrets.filter((s) => s.generation > 0);

  return (
    <>
      <div className="section cork-compose">
        <div className="sec-head"><h3>{p('钉一张新八卦便签', 'Pin a New Gossip Note')}</h3></div>
        <p className="hint" style={{ marginBottom: 10 }}>
          {p(
            '用小家伙的口吻吐槽一句主人的日常小秘密，它出门时会拿去和别家宠物偷偷交换——传得越多手越离谱！请别写真名、电话、住址等隐私信息哦。',
            'Write a playful pet-eye rumor about your daily habits. Your pet will trade it on the street, and every handoff mutates it wilder! Please skip real names, phone numbers, or addresses.',
          )}
        </p>
        <form onSubmit={add}>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={LIMITS.secret}
            placeholder={p('我家主人每天半夜蹑手蹑脚偷吃冰箱里的布丁，吃完还把勺子冲干净以为我不知道', 'My human practices dramatic award speeches in the bathroom mirror with a hairbrush')}
            aria-label={p('八卦内容', 'Gossip note')}
          />
          {error && <p className="err">{error}</p>}
          <div className="actions" style={{ marginTop: 10 }}>
            <span className="meta grow">{[...text].length} / {LIMITS.secret}</span>
            <button className="btn coral" disabled={busy || !text.trim()}>
              <Icon name="pin" size={16} />
              {busy ? p('正在钉上……', 'Pinning...') : p('钉上八卦墙', 'Pin Note')}
            </button>
          </div>
        </form>
      </div>

      <div className="section">
        <div className="sec-head">
          <h3>{p('我写的八卦', 'Notes I Pinned')}</h3>
          <span className="aside">{p(`${mine.length} 张`, `${mine.length}`)}</span>
        </div>
        {mine.length === 0 ? (
          <div className="empty">{p('软木墙上还没有你写的便签呢。', 'No notes pinned yet.')}</div>
        ) : (
          <div className="sticky-grid">
            {mine.map((s) => (
              <div key={s.secret_id} className="sticky-note">
                <div className="sticky-body">{s.current_text}</div>
                <div className="sticky-foot">
                  <span className={s.status === 'carried' ? 'tag sky' : 'tag muted'} style={{ marginLeft: 0 }}>
                    {s.status === 'carried' ? p('正揣在宠物兜里', 'Packed on trip') : p('钉在墙上', 'On board')}
                  </span>
                  {s.status === 'home' && (
                    <button type="button" className="link-btn danger" onClick={() => void remove(s.secret_id)}>
                      {p('撕掉', 'Remove')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="section">
        <div className="sec-head">
          <h3>{p('从外面听回来的传闻', 'Rumors Brought Home')}</h3>
          <span className="aside">{p(`${heard.length} 张`, `${heard.length}`)}</span>
        </div>
        {heard.length === 0 ? (
          <div className="empty">{p('小家伙还没从外面带回别家邻里的离谱八卦。', 'Your pet has not brought back any street rumors yet.')}</div>
        ) : (
          <div className="sticky-grid">
            {heard.map((s) => (
              <div key={s.secret_id} className="sticky-note heard">
                <div className="sticky-body">{s.current_text}</div>
                <div className="sticky-foot">
                  <span className="tag lavender" style={{ marginLeft: 0 }}>
                    {p(`第 ${s.generation} 手传闻`, `Gen ${s.generation} rumor`)}
                  </span>
                  {s.status === 'carried' && <span className="meta">{p('正拿去接着传', 'Being passed along')}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
