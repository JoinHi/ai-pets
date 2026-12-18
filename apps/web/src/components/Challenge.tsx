import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n.tsx';

interface Turnstile {
  render(node: HTMLElement, options: Record<string, unknown>): string;
  remove(id: string): void;
}
declare global {
  interface Window { turnstile?: Turnstile }
}

export function Challenge({ siteKey, onToken }: { siteKey: string; onToken: (token: string) => void }) {
  const node = useRef<HTMLDivElement>(null);
  const { p } = useI18n();
  useEffect(() => {
    let widget: string | undefined;
    const script = document.createElement('script');
    const show = () => {
      if (node.current) widget = window.turnstile?.render(node.current, {
        sitekey: siteKey, action: 'register', size: 'flexible', callback: onToken,
        'expired-callback': () => onToken(''), 'error-callback': () => onToken(''),
      });
    };
    if (window.turnstile) show();
    else {
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onload = show;
      script.onerror = () => { if (node.current) node.current.textContent = p('验证加载失败，请刷新重试', 'Verification failed to load. Reload to retry.'); };
      document.head.append(script);
    }
    return () => {
      script.onload = script.onerror = null;
      script.remove();
      if (widget !== undefined) window.turnstile?.remove(widget);
    };
  }, [siteKey, onToken]);
  return <div ref={node} style={{ marginBottom: 12 }} />;
}
