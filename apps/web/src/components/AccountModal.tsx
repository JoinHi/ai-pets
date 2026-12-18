// 小屋钥匙卡弹窗：展示昵称、干粮、口碑和登录钥匙。

import { useState } from 'react';
import { formatFood, formatHouseCode } from '@pets/shared';
import { api, auth, type LoginStatus, type Me } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { Modal } from './Modal.tsx';
import { Icon } from './Icon.tsx';

export function AccountModal({ status, result, me, onClose, onLogout, notify }: {
  status: LoginStatus; result: string | null; me: Me; onClose: () => void; onLogout: () => void; notify: (m: string) => void;
}) {
  const { p } = useI18n();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);

  return (
    <Modal
      title={me.nickname}
      sub={p('小屋钥匙卡', 'Cottage Keycard')}
      icon="user"
      iconTone="honey"
      narrow
      onClose={onClose}
      foot={
        confirmOut ? (
          <div className="confirm-card">
            <p>{status.linked ? p('下次用 LINUX DO 登录即可回家。', 'Use LINUX DO to sign back in.') : p('退出后必须用这串「登录钥匙」才能回到这间小木屋，确认已经存好了吗？', 'You will need your Login Token to return to this cottage. Did you save it safely?')}</p>
            <button type="button" className="btn ghost small" onClick={() => setConfirmOut(false)}>{p('先留着', 'Stay')}</button>
            <button type="button" className="btn coral small" onClick={onLogout}>{p('确认退出', 'Sign Out')}</button>
          </div>
        ) : (
          <button type="button" className="link-btn danger grow" onClick={() => setConfirmOut(true)}>
            {p('退出当前小木屋账号', 'Sign Out of Cottage')}
          </button>
        )
      }
    >
      <div className="stat-row" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 18 }}>
        <div className="stat honey">
          <b>{formatFood(me.food_grains)}</b>
          <span>{p('份干粮库存', 'Treats')}</span>
        </div>
        <div className="stat mint">
          <b>{me.reputation}</b>
          <span>{p('写手口碑', 'Writer Rep')}</span>
        </div>
      </div>

      {me.house_code && (
        <div className="house-code-card" style={{ marginBottom: 18 }}>
          <div>
            <div className="meta">{p('我的小屋门牌号（发给朋友就能搜到你）', 'My House Code (share with friends to connect)')}</div>
            <div className="house-code-val">{formatHouseCode(me.house_code)}</div>
          </div>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void navigator.clipboard.writeText(formatHouseCode(me.house_code!))
              .then(() => notify(p('门牌号已复制', 'House code copied')))
              .catch(() => notify(p('请手动复制', 'Please copy manually')))}
          >
            <Icon name="copy" size={14} /> {p('复制', 'Copy')}
          </button>
        </div>
      )}

      <div className="sec-head"><h3>{p('登录方式', 'Sign-in method')}</h3></div>
      {result === 'conflict' && <p className="err">{p('此身份已绑定其他小屋，无法合并。', 'This identity already belongs to another cottage.')}</p>}
      {result === 'failed' && <p className="err">{p('授权未完成，请重试。', 'Authorization failed. Please retry.')}</p>}
      {status.linked ? <p className="hint">{p('已绑定 LINUX DO。换设备时用同一个账号登录即可，旧钥匙已失效。', 'Linked to LINUX DO. Sign in with the same account on any device. Old keys no longer work.')}</p> : <>
        {status.linuxdo && <>
          <p className="hint">{p('绑定后保留宠物、物品和干粮。旧钥匙会失效，其他设备需要重新登录。', 'Keep your pet, items and treats. Linking invalidates old keys and signs out other devices.')}</p>
          <button className="btn block" onClick={() => void auth.start(true).catch(e => notify(e.message))}>{p('绑定 LINUX DO', 'Link LINUX DO')}</button>
        </>}
        <p className="hint">{p('未绑定时请保管好登录钥匙。换新会立即停用旧钥匙，并退出其他设备。', 'Save your key until linked. Rotating disables the old key and signs out other devices.')}</p>
        {key ? <div className="code-wrap">
          <code className="block">{key}</code>
          <button className="btn ghost small" onClick={() => void navigator.clipboard.writeText(key).then(() => notify(p('已复制', 'Copied'))).catch(() => notify(p('请手动复制', 'Please copy manually')))}>
            <Icon name="copy" size={14} /> {p('复制，仅显示这一次', 'Copy now. Shown once.')}
          </button>
        </div> : <button className="btn ghost" disabled={busy} onClick={async () => {
          if (!window.confirm(p('换新后原钥匙立即失效，确定继续？', 'The old key will stop working. Continue?'))) return;
          setBusy(true);
          try { setKey((await api.post<{token: string}>('/api/auth/legacy/rotate')).token); }
          catch (e) { notify((e as Error).message); }
          finally { setBusy(false); }
        }}>{p('换新登录钥匙', 'Rotate login key')}</button>}
      </>}
    </Modal>
  );
}
