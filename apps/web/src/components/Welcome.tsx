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
  const canRegister = !status.reason && (status.pending || status.development) && !expired;
  const availability = status.reason === 'daily' ? p('今天的名额已用完，北京时间零点更新。', 'Daily limit reached. Check back at midnight Beijing time.')
    : status.reason === 'closed' ? p('暂时停止新玩家入住。', 'Registration is paused.')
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
      await api.post('/api/auth/register', { nickname, invite_code: invite.trim() || undefined, challenge: challenge || undefined });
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

        <form className="story-card" onSubmit={e => { e.preventDefault(); if (returning || canRegister) void run(submit); }}>
          <h2><Icon name="door" size={20} /> {returning ? p('用旧钥匙回家', 'Return with a key') :
            canRegister ? p('搬进你的小木屋', 'Move Into Your Cottage') : p('欢迎来到小木屋', 'Welcome to the Cottage')}</h2>
          {error && <p className="err" role="alert">{error}</p>}
          {returning ? <>
            <label className="field">
              <span className="label">{p('旧登录钥匙', 'Legacy login key')}</span>
              <input type="password" value={token} onChange={e => setToken(e.target.value)} required autoComplete="off" />
              <span className="help">{p('请先保存旧钥匙。登录后浏览器会清除旧版存储，可在「小屋钥匙卡」绑定 LINUX DO，保留全部进度。', 'Save this key first. Browser storage will be cleared. Link LINUX DO from your Keycard to keep your progress.')}</span>
            </label>
            {auth.oldKey && <button className="btn ghost small" type="button" onClick={() => void run(async () => {
              await navigator.clipboard.writeText(token);
              setError(p('已复制，请妥善保存。', 'Copied. Keep this key private.'));
            })}>{p('复制旧钥匙', 'Copy old key')}</button>}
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
            <p className="hint">{p('入住送 3 份干粮，之后每天来都有口粮。已有宠物？请先用旧钥匙回家，再绑定账号。', 'Includes 3 Treats, plus a ration on the days you visit. Already have a pet? Use your old key first, then link your account.')}</p>
          </> : <>
            <p className="hint">{availability}</p>
            {status.pending && status.reason && status.reason !== 'closed' && !expired ?
              <button type="button" className="btn big block" disabled={busy || waiting} onClick={() => void run(async () => {
                await api.post('/api/auth/waitlist'); setWaiting(true);
              })}>{waiting ? p('已预约，请关注下次放号', 'On the waitlist') : p('预约小木屋', 'Join the waitlist')}</button>
              : status.linuxdo ? <button type="button" className="btn big block" disabled={busy} onClick={() => void run(() => auth.start(false))}>
                <Icon name="user" size={18} /> {p('使用 LINUX DO 登录', 'Continue with LINUX DO')}
              </button> : <p className="hint">{p('LINUX DO 登录尚未启用。', 'LINUX DO sign-in is not configured yet.')}</p>}
            <p className="hint">{p('老玩家登录不占新名额。', 'Existing players can always sign in.')}</p>
          </>}
        </form>
        <div className="alt">
          <button type="button" className="btn ghost small" disabled={busy} onClick={() => { setReturning(!returning); setError(null); setChallenge(''); }}>
            {returning ? p('返回登录页', 'Back') : p('已有小屋？用旧钥匙回家', 'Return with a legacy key')}
          </button>
          {status.pending && <button type="button" className="link-btn" onClick={() => void run(auth.logout)}>{p('切换账号', 'Switch account')}</button>}
        </div>
      </div>
    </div>
  );
}
