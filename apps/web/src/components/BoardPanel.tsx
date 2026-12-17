// 软木八卦墙：贴满奶油黄/薰衣草色便利贴的星布谷地手账风八卦板。

import { useState } from 'react';
import { LIMITS } from '@pets/shared';
import { api, type Room } from '../api.ts';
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
      notify?.('新八卦已钉上软木墙！');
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
      notify?.('已撕下便利贴');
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
        <div className="sec-head"><h3>钉一张新便利贴</h3></div>
        <p className="hint" style={{ marginBottom: 10 }}>
          用宠物口吻写一条主人小八卦，它出门时会带出去和别的宠物悄悄交换。转述越多手，就会变得越离谱！请勿写真名、电话、住址等隐私信息。
        </p>
        <form onSubmit={add}>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={LIMITS.secret}
            placeholder="我家主人每天半夜偷吃冰箱里的布丁，还以为我不知道"
            aria-label="八卦内容"
          />
          {error && <p className="err">{error}</p>}
          <div className="actions" style={{ marginTop: 10 }}>
            <span className="meta grow">{[...text].length} / {LIMITS.secret} 字</span>
            <button className="btn coral" disabled={busy || !text.trim()}>
              <Icon name="pin" size={16} />
              {busy ? '正在钉上……' : '钉上八卦墙'}
            </button>
          </div>
        </form>
      </div>

      <div className="section">
        <div className="sec-head">
          <h3>我写的八卦</h3>
          <span className="aside">{mine.length} 张</span>
        </div>
        {mine.length === 0 ? (
          <div className="empty">软木墙上还没有你写的便利贴。</div>
        ) : (
          <div className="sticky-grid">
            {mine.map((s) => (
              <div key={s.secret_id} className="sticky-note">
                <div className="sticky-body">{s.current_text}</div>
                <div className="sticky-foot">
                  <span className={s.status === 'carried' ? 'tag sky' : 'tag muted'} style={{ marginLeft: 0 }}>
                    {s.status === 'carried' ? '宠物随身带着' : '钉在墙上'}
                  </span>
                  {s.status === 'home' && (
                    <button type="button" className="link-btn danger" onClick={() => void remove(s.secret_id)}>
                      撕掉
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
          <h3>宠物从外面听来的</h3>
          <span className="aside">{heard.length} 张</span>
        </div>
        {heard.length === 0 ? (
          <div className="empty">宠物还没从星海带回别的友邻的八卦。</div>
        ) : (
          <div className="sticky-grid">
            {heard.map((s) => (
              <div key={s.secret_id} className="sticky-note heard">
                <div className="sticky-body">{s.current_text}</div>
                <div className="sticky-foot">
                  <span className="tag lavender" style={{ marginLeft: 0 }}>第 {s.generation} 手传闻</span>
                  {s.status === 'carried' && <span className="meta">正在继续外传</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
