// 星主通行证弹窗：展示星主昵称、干粮、信誉、登录令牌，使用内联退出确认替代原生 confirm。

import { useState } from 'react';
import { formatFood } from '@pets/shared';
import { auth, type Me } from '../api.ts';
import { Modal } from './Modal.tsx';
import { Icon } from './Icon.tsx';

export function AccountModal({ me, onClose, onLogout, notify }: {
  me: Me; onClose: () => void; onLogout: () => void; notify: (m: string) => void;
}) {
  const [shown, setShown] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);

  return (
    <Modal
      title={me.nickname}
      sub="星主通行证"
      icon="user"
      iconTone="honey"
      narrow
      onClose={onClose}
      foot={
        confirmOut ? (
          <div className="confirm-card">
            <p>退出后必须用「登录令牌」才能回到这间小星球，确认已经保存好了吗？</p>
            <button type="button" className="btn ghost small" onClick={() => setConfirmOut(false)}>先留着</button>
            <button type="button" className="btn coral small" onClick={onLogout}>确认退出</button>
          </div>
        ) : (
          <button type="button" className="link-btn danger grow" onClick={() => setConfirmOut(true)}>
            退出当前星主账号
          </button>
        )
      }
    >
      <div className="stat-row" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 18 }}>
        <div className="stat honey">
          <b>{formatFood(me.food_grains)}</b>
          <span>份干粮库存</span>
        </div>
        <div className="stat mint">
          <b>{me.reputation}</b>
          <span>社区写手信誉</span>
        </div>
      </div>

      <div className="sec-head"><h3>星海登录令牌</h3></div>
      <p className="hint">
        内测期间无需密码，这串令牌就是你的小星球钥匙。换设备登录时粘贴它就能回到自己的家，请妥善保管、不要分享给别人。
      </p>
      <div className="actions" style={{ justifyContent: 'flex-start' }}>
        {shown ? (
          <div className="code-wrap" style={{ width: '100%' }}>
            <code className="block">{auth.token}</code>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => { void navigator.clipboard.writeText(auth.token ?? ''); notify('已复制登录令牌'); }}
            >
              <Icon name="copy" size={14} /> 复制
            </button>
          </div>
        ) : (
          <button type="button" className="btn ghost" onClick={() => setShown(true)}>
            显示登录令牌
          </button>
        )}
      </div>
    </Modal>
  );
}
