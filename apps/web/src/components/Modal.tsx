// 星布谷地风手账弹窗外壳：
// 柔和奶油白底 + 虚线页眉 + 圆角图标徽章 + Q弹关闭圆钮 + 胶囊分段标签栏 + 固定底栏。

import { useEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon.tsx';

export type ModalIconTone = 'honey' | 'mint' | 'sky' | 'coral' | 'lavender';

export function Modal({
  title,
  sub,
  lead,
  icon,
  iconTone = 'honey',
  narrow,
  wide,
  onClose,
  tabs,
  foot,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  lead?: ReactNode;
  icon?: IconName;
  iconTone?: ModalIconTone;
  narrow?: boolean;
  wide?: boolean;
  onClose: () => void;
  tabs?: ReactNode;
  foot?: ReactNode;
  children: ReactNode;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, []);

  const cls = narrow ? 'modal narrow' : wide ? 'modal wide' : 'modal';

  return (
    <div className="overlay" onClick={onClose}>
      <div className={cls} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          {lead ?? (icon && (
            <span className={`modal-head-ico ${iconTone}`}>
              <Icon name={icon} size={22} />
            </span>
          ))}
          <h2>
            {title}
            {sub && <span className="sub">{sub}</span>}
          </h2>
          <button type="button" className="close-btn" onClick={onClose} aria-label="关闭" autoFocus>
            <Icon name="close" size={18} />
          </button>
        </div>
        {tabs}
        <div className="modal-body">{children}</div>
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>
  );
}
