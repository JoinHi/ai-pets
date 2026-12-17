import { useState } from 'react';
import { api, auth } from '../api.ts';
import { WorldBackdrop } from './WorldBackdrop.tsx';
import { Icon } from './Icon.tsx';
import type { SkyTheme } from './StarMenuModal.tsx';

export function Welcome({ sky = 'day', onDone }: { sky?: SkyTheme; onDone: () => void }) {
  const [nickname, setNickname] = useState('');
  const [invite, setInvite] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [returning, setReturning] = useState(false);

  async function register(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ token: string }>('/api/auth/register', { nickname, invite_code: invite || undefined });
      auth.set(r.token);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function login(e: React.FormEvent) {
    e.preventDefault();
    auth.set(token.trim());
    onDone();
  }

  return (
    <div className="onboarding-page" data-sky={sky}>
      <WorldBackdrop />
      <div className="welcome">
        <div className="welcome-header">
          <div className="brand-emblem">
            <span className="emblem-star"><Icon name="star" size={17} /></span>
            <span>星际串门八卦社</span>
          </div>
          <p className="lede">
            在小小的星海木屋里养一只宠物，送它出门流浪串门。它会撞见陌生友邻、换回奇怪礼物、带回传了好多手早已走样的八卦——每篇奇遇都由玩家们贡献的 AI 算力共同写成。
          </p>
        </div>

        <form className="story-card" onSubmit={register}>
          <h2><Icon name="sparkle" size={20} /> 认领你的小星球</h2>
          <label className="field">
            <span className="label">你的星主昵称</span>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              maxLength={16}
              required
              autoFocus
              placeholder="比如：小星旅人"
            />
          </label>
          <label className="field">
            <span className="label">邀请码<span className="opt">内测期间如需要</span></span>
            <input type="text" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="没有可留空" />
          </label>
          {error && <p className="err" style={{ marginBottom: 14 }}>{error}</p>}
          <button className="btn big block" disabled={busy || !nickname.trim()}>
            <Icon name="door" size={18} />
            {busy ? '正在准备小木屋……' : '登岛入住'}
          </button>
          <p className="hint" style={{ marginTop: 12, textAlign: 'center' }}>
            入住即送 3 份星光干粮，够宠物出门串门 3 次
          </p>
        </form>

        <div className="alt">
          {!returning ? (
            <button type="button" className="btn ghost small" onClick={() => setReturning(true)}>
              换了设备？用通行令牌回到小星球
            </button>
          ) : (
            <form className="story-card" onSubmit={login}>
              <h2><Icon name="user" size={20} /> 用通行令牌回家</h2>
              <label className="field">
                <span className="label">登录令牌</span>
                <input type="text" value={token} onChange={(e) => setToken(e.target.value)} autoFocus placeholder="粘贴你的登录令牌" />
                <span className="help">在原来设备的「星讯菜单 → 星主通行证」里可以查看并复制。</span>
              </label>
              <div className="actions">
                <button type="button" className="link-btn grow" onClick={() => setReturning(false)}>先不了</button>
                <button className="btn sky" disabled={!token.trim()}>回到小家</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
