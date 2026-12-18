import { useState } from 'react';
import { LIMITS } from '@pets/shared';
import { Challenge } from './Challenge.tsx';
import { api, auth, ApiError, type LoginStatus } from '../api.ts';
import { useI18n, type LangMode } from '../i18n.tsx';
import { WorldBackdrop } from './WorldBackdrop.tsx';
import { Icon } from './Icon.tsx';
import type { SkyTheme } from './StarMenuModal.tsx';

export function Welcome({ sky = 'day', status, failed }: { sky?: SkyTheme; status: LoginStatus; failed: boolean }) {
  const { p, mode, setMode } = useI18n();
  const [nickname, setNickname] = useState('');
  const [invite, setInvite] = useState('');
  const [token, setToken] = useState(auth.oldKey ?? '');
  const [challenge, setChallenge] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(failed ? p('授权未完成，请重新登录。', 'Authorization failed. Please try again.') : null);
  const [busy, setBusy] = useState(false);
  const [returning, setReturning] = useState(!!auth.oldKey && !status.pending);
  const [waiting, setWaiting] = useState(status.waiting);
  const [expired, setExpired] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [copied, setCopied] = useState(false);
  const canRegister = !status.reason && (status.pending || status.keySignup) && !expired;
  const availability = status.reason === 'daily' ? p('今天的名额已用完，北京时间零点更新。', 'Daily limit reached. Check back at midnight Beijing time.')
    : status.reason === 'closed' ? p('暂时停止新玩家入住。', 'Registration is paused.')
    : status.reason && !status.linuxdo ? p('暂时没有新名额，请稍后再来。', 'No places available right now. Please check back later.')
    : status.reason ? p('这批小木屋已住满，可以先预约。', 'All cottages are taken. Join the waitlist.')
    : status.mode === 'invite' ? p('内测期间，新玩家需要一张邀请券。', 'New players need an invitation during the beta.')
    : p('首次入住请先授权，再选择游戏昵称。', 'Sign in first, then choose a nickname.');

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch (err) {
      setError((err as Error).message);
      if (err instanceof ApiError && err.status === 401 && !returning) setExpired(true);
      setChallenge('');
      setAttempt(a => a + 1);
    } finally { setBusy(false); }
  }

  async function submit() {
    if (returning) {
      await api.post('/api/auth/legacy', { token: token.trim() });
      auth.clearOldKey();
    } else {
      const result = await api.post<{ token?: string }>('/api/auth/register', { nickname, invite_code: invite.trim() || undefined, challenge: challenge || undefined });
      if (result.token) {
        setNewKey(result.token);
        return;
      }
    }
    location.replace('/');
  }

  const langChoices: [LangMode, string][] = [
    ['auto', p('跟随浏览器', 'Auto')],
    ['zh', '中文'],
    ['en', 'EN'],
  ];

  return (
    <div className="onboarding-page" data-sky={sky}>
      <WorldBackdrop />
      <div className="welcome">
        <div className="welcome-header">
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
            <div className="sky-switcher" role="group" aria-label={p('语言设置', 'Language')}>
              {langChoices.map(([m, label]) => (
                <button key={m} type="button" className="sky-btn" aria-pressed={mode === m} onClick={() => setMode(m)}>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="brand-emblem">
            <span className="emblem-star"><Icon name="star" size={17} /></span>
            <span>{p('星际串门八卦社', 'Whiskers & Whispers')}</span>
          </div>
          <p className="lede">
            {p(
              '在暖融融的小木屋里养一只古灵精怪的小宠物，送它背着小包袱出门串门。它会撞见别家毛孩子和怪街坊、换回奇怪小宝贝、带回越传越离谱的八卦——回家后给你写下一篇边看边笑的真日记。',
              'Raise a quirky little pet in a cozy wooden cottage and send them wandering with a packed satchel. They will bump into neighbors and eccentric locals, swap bizarre trinkets, garble rumors beyond recognition, and bring home diaries that actually make you laugh.',
            )}
          </p>
        </div>

        {newKey ? <section className="story-card">
          <h2>{p('请保存你的小屋钥匙', 'Save your login key')}</h2>
          <p className="hint">{p('钥匙只显示一次。换设备或退出后，凭它回家。请保存到安全的地方，不要发给别人。', 'Shown only once. Keep it private and safe to sign in on another device or after signing out.')}</p>
          <code className="block" dir="ltr">{newKey}</code>
          <button type="button" className="btn ghost block" onClick={async () => {
            try {
              await navigator.clipboard.writeText(newKey);
              setCopied(true);
              setError(null);
            } catch { setError(p('请长按或选中钥匙手动复制。', 'Select the key and copy it manually.')); }
          }}>{copied ? p('已复制', 'Copied') : p('复制登录钥匙', 'Copy login key')}</button>
          {error && <p role="alert" className="err">{error}</p>}
          <button type="button" className="btn big block" onClick={() => location.replace('/')}>
            {p('我已保存，进入小屋', 'I saved it, enter cottage')}
          </button>
        </section> : <>
        <form className="story-card" onSubmit={e => { e.preventDefault(); if (returning || canRegister) void run(submit); }}>
          <h2><Icon name="door" size={20} /> {returning ? p('用钥匙回家', 'Return with a key') :
            canRegister ? p('搬进你的小木屋', 'Move Into Your Cottage') : p('欢迎来到小木屋', 'Welcome to the Cottage')}</h2>
          {error && <p className="err" role="alert">{error}</p>}
          {returning ? <>
            <label className="field">
              <span className="label">{p('登录钥匙', 'Login key')}</span>
              <input type="password" value={token} onChange={e => setToken(e.target.value)} required autoComplete="off" />
              <span className="help">{p('请输入并妥善保存你的登录钥匙。', 'Enter your login key and keep a safe copy.')}</span>
            </label>
            {auth.oldKey && <button className="btn ghost small" type="button" onClick={() => void run(async () => {
              await navigator.clipboard.writeText(token);
              setError(p('已复制，请妥善保存。', 'Copied. Keep this key private.'));
            })}>{p('复制登录钥匙', 'Copy login key')}</button>}
            <button className="btn big block" disabled={busy || !token.trim()}>{p('回到小家', 'Sign in')}</button>
          </> : canRegister ? <>
            <label className="field">
              <span className="label">{p('游戏昵称', 'Your Nickname')}</span>
              <input value={nickname} onChange={e => setNickname(e.target.value)} maxLength={LIMITS.nickname}
                required autoFocus placeholder={p('比如：阿橘家的大厨', 'e.g. Cozy Baker')} />
            </label>
            {status.inviteRequired && <label className="field">
              <span className="label">{p('一次性邀请码', 'Single-use invite code')}</span>
              <input value={invite} onChange={e => setInvite(e.target.value)} maxLength={100} required autoComplete="off" />
            </label>}
            {status.siteKey && <Challenge key={attempt} siteKey={status.siteKey} onToken={setChallenge} />}
            <button className="btn big block" disabled={busy || !nickname.trim() || (status.inviteRequired && !invite.trim()) || (!!status.siteKey && !challenge)}>
              <Icon name="sparkle" size={18} /> {busy ? p('正在擦亮门牌……', 'Warming up...') : p('拎包入住', 'Move In')}
            </button>
            <p className="hint">{p('入住送 3 份干粮，之后每天来都有口粮。已有宠物？请用钥匙回家。', 'Includes 3 Treats, plus a ration on the days you visit. Already have a pet? Return with your login key.')}</p>
          </> : <>
            <p className="hint">{availability}</p>
            {status.pending && status.reason && status.reason !== 'closed' && !expired ?
              <button type="button" className="btn big block" disabled={busy || waiting} onClick={() => void run(async () => {
                await api.post('/api/auth/waitlist'); setWaiting(true);
              })}>{waiting ? p('已预约，请关注下次放号', 'On the waitlist') : p('预约小木屋', 'Join the waitlist')}</button>
              : status.linuxdo ? <button type="button" className="btn big block" disabled={busy} onClick={() => void run(() => auth.start(false))}>
                <Icon name="user" size={18} /> {p('使用 LINUX DO 登录', 'Continue with LINUX DO')}
              </button> : null}
            <p className="hint">{p('老玩家登录不占新名额。', 'Existing players can always sign in.')}</p>
          </>}
        </form>
        <div className="alt">
          <button type="button" className="btn ghost small" disabled={busy} onClick={() => { setReturning(!returning); setError(null); setChallenge(''); }}>
            {returning ? p('返回登录页', 'Back') : p('已有小屋？用钥匙回家', 'Return with a key')}
          </button>
          {status.pending && <button type="button" className="link-btn" onClick={() => void run(auth.logout)}>{p('切换账号', 'Switch account')}</button>}
        </div>
        </>}
      </div>
    </div>
  );
}
