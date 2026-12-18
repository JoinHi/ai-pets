// 星布谷地风格：柔和圆润、带微立体手绘感的矢量图标库。
// 使用圆角笔触（strokeLinecap="round" strokeLinejoin="round"）与轻柔双色层次，保持温暖治愈的童话质感。

export type IconName =
  | 'door'
  | 'compass'
  | 'book'
  | 'gift'
  | 'bag'
  | 'chat'
  | 'pin'
  | 'bolt'
  | 'bell'
  | 'mail'
  | 'close'
  | 'menu'
  | 'paw'
  | 'user'
  | 'star'
  | 'grain'
  | 'sun'
  | 'sunset'
  | 'moon'
  | 'grid'
  | 'heart'
  | 'sparkle'
  | 'check'
  | 'copy'
  | 'plus'
  | 'chevron'
  | 'play'
  | 'replay'
  | 'edit'
  | 'bottle'
  | 'friends'
  | 'home'
  | 'search';

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.1}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `ico ${className}` : 'ico'}
      aria-hidden
      focusable="false"
    >
      {renderPath(name)}
    </svg>
  );
}

function renderPath(name: IconName) {
  switch (name) {
    case 'door':
      return (
        <>
          <path d="M5 20V7a7 7 0 0 1 14 0v13" fill="currentColor" fillOpacity="0.14" />
          <path d="M3 20h18" />
          <circle cx="15" cy="13" r="1.1" fill="currentColor" stroke="none" />
          <path d="M12 3.5v2" opacity="0.55" />
        </>
      );
    case 'compass':
      return (
        <>
          <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.14" />
          <polygon points="15.8 8.2 13.8 13.8 8.2 15.8 10.2 10.2 15.8 8.2" fill="currentColor" fillOpacity="0.35" />
          <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
        </>
      );
    case 'book':
      return (
        <>
          <path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h11.5a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H7a2.5 2.5 0 0 1-2.5-2.5z" fill="currentColor" fillOpacity="0.14" />
          <path d="M4.5 17.5A2.5 2.5 0 0 1 7 15h12.5" />
          <path d="M9 7.5h6M9 11h4" />
        </>
      );
    case 'gift':
      return (
        <>
          <rect x="4" y="9" width="16" height="11" rx="2.5" fill="currentColor" fillOpacity="0.14" />
          <path d="M3.5 9h17" />
          <path d="M12 9v11" />
          <path d="M12 9H8.5a2.2 2.2 0 1 1 0-4.4C10.8 4.6 12 9 12 9Z" />
          <path d="M12 9h3.5a2.2 2.2 0 1 0 0-4.4C13.2 4.6 12 9 12 9Z" />
        </>
      );
    case 'bag':
      return (
        <>
          <path d="M6 9.5a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3l1 7.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="currentColor" fillOpacity="0.14" />
          <path d="M9.5 6.5V5.5a2.5 2.5 0 0 1 5 0v1" />
          <path d="M9.5 12.5h5" />
        </>
      );
    case 'chat':
      return (
        <>
          <path d="M5 18.5 4 21l3.6-1.2A8.5 8.5 0 1 0 5 18.5Z" fill="currentColor" fillOpacity="0.14" />
          <circle cx="9.2" cy="11.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="12.2" cy="11.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="15.2" cy="11.5" r="1" fill="currentColor" stroke="none" />
        </>
      );
    case 'pin':
      return (
        <>
          <rect x="4" y="5" width="16" height="15" rx="3" fill="currentColor" fillOpacity="0.14" />
          <circle cx="12" cy="5.5" r="2.1" fill="currentColor" />
          <path d="M8.5 11.5h7M8.5 15h4.5" />
        </>
      );
    case 'bolt':
      return (
        <path
          d="M13.2 3.2 5.8 13h5.6l-.8 7.8 7.6-9.8h-5.6z"
          fill="currentColor"
          fillOpacity="0.2"
        />
      );
    case 'bell':
      return (
        <>
          <path d="M6 15.5c1.1-1.1 1.5-2.6 1.5-5a4.5 4.5 0 1 1 9 0c0 2.4.4 3.9 1.5 5H6Z" fill="currentColor" fillOpacity="0.14" />
          <path d="M10 18.5a2 2 0 0 0 4 0" />
        </>
      );
    case 'mail':
      return (
        <>
          <rect x="3.5" y="5.5" width="17" height="13" rx="3" fill="currentColor" fillOpacity="0.14" />
          <path d="m5 7.5 7 5.2 7-5.2" />
        </>
      );
    case 'close':
      return <path d="M7 7l10 10M17 7 7 17" strokeWidth={2.4} />;
    case 'menu':
      return (
        <>
          <rect x="4" y="4" width="6.5" height="6.5" rx="2.2" fill="currentColor" fillOpacity="0.2" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="2.2" fill="currentColor" fillOpacity="0.2" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="2.2" fill="currentColor" fillOpacity="0.2" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2.2" fill="currentColor" fillOpacity="0.2" />
        </>
      );
    case 'paw':
      return (
        <>
          <circle cx="7.2" cy="9.2" r="1.7" fill="currentColor" fillOpacity="0.25" />
          <circle cx="11.2" cy="6.8" r="1.7" fill="currentColor" fillOpacity="0.25" />
          <circle cx="15.5" cy="7.8" r="1.7" fill="currentColor" fillOpacity="0.25" />
          <circle cx="18.2" cy="11.3" r="1.6" fill="currentColor" fillOpacity="0.25" />
          <path d="M8 15.8c0-2.4 2-4.2 4.3-4.2 2.4 0 4.5 1.8 4.5 4.2 0 1.8-1.3 3-3 2.7l-1.5-.3-1.5.3c-1.6.3-2.8-.9-2.8-2.7Z" fill="currentColor" fillOpacity="0.2" />
        </>
      );
    case 'user':
      return (
        <>
          <circle cx="12" cy="8.5" r="3.5" fill="currentColor" fillOpacity="0.18" />
          <path d="M5.5 19.2c1.2-3 3.7-4.5 6.5-4.5s5.3 1.5 6.5 4.5" />
        </>
      );
    case 'star':
      return (
        <path
          d="M12 3.5 14.5 9l5.8.6-4.4 3.9 1.3 5.7L12 16.2 6.8 19.2l1.3-5.7-4.4-3.9 5.8-.6z"
          fill="currentColor"
          fillOpacity="0.22"
        />
      );
    case 'grain':
      return (
        <>
          <path d="M12 3.5c2.2 2 3.4 4.8 3.4 8.5 0 3.7-1.2 6.5-3.4 8.5-2.2-2-3.4-4.8-3.4-8.5 0-3.7 1.2-6.5 3.4-8.5Z" fill="currentColor" fillOpacity="0.25" />
          <path d="M6.5 8.5c2.2.2 4.2 1.2 5.5 3.2-1.3 2-3.3 3-5.5 3.2" />
          <path d="M17.5 8.5c-2.2.2-4.2 1.2-5.5 3.2 1.3 2 3.3 3 5.5 3.2" />
        </>
      );
    case 'sun':
      return (
        <>
          <circle cx="12" cy="12" r="4.2" fill="currentColor" fillOpacity="0.22" />
          <path d="M12 3.2v2.1M12 18.7v2.1M3.2 12h2.1M18.7 12h2.1M5.8 5.8l1.5 1.5M16.7 16.7l1.5 1.5M18.2 5.8l-1.5 1.5M7.3 16.7l-1.5 1.5" />
        </>
      );
    case 'sunset':
      return (
        <>
          <path d="M6.5 15.5a5.5 5.5 0 0 1 11 0" fill="currentColor" fillOpacity="0.22" />
          <path d="M3.5 15.5h17M6.5 19h11M12 5.2v2.2M6.2 8.2l1.4 1.4M17.8 8.2l-1.4 1.4" />
        </>
      );
    case 'moon':
      return (
        <>
          <path d="M18.6 14.8A7.2 7.2 0 0 1 9.2 5.4a7.4 7.4 0 1 0 9.4 9.4Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M16.5 5.5v2M15.5 6.5h2" strokeWidth={1.8} />
        </>
      );
    case 'grid':
      return (
        <>
          <rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor" fillOpacity="0.1" />
          <path d="M10 4v16M14 4v16M4 10h16M4 14h16" strokeWidth={1.6} />
        </>
      );
    case 'heart':
      return (
        <path
          d="M12 19.5s-6.8-4.4-8.2-8.1C2.6 8.3 4.8 5.2 8 5.2c1.8 0 3.2 1 4 2.4.8-1.4 2.2-2.4 4-2.4 3.2 0 5.4 3.1 4.2 6.2-1.4 3.7-8.2 8.1-8.2 8.1Z"
          fill="currentColor"
          fillOpacity="0.22"
        />
      );
    case 'sparkle':
      return (
        <>
          <path d="M12 3.5c.8 4.4 2.1 5.7 6.5 6.5-4.4.8-5.7 2.1-6.5 6.5-.8-4.4-2.1-5.7-6.5-6.5 4.4-.8 5.7-2.1 6.5-6.5Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M18.5 16.5v3M17 18h3" strokeWidth={1.8} />
        </>
      );
    case 'check':
      return <path d="m5.5 12.5 4.2 4.2 8.8-9.2" strokeWidth={2.5} />;
    case 'copy':
      return (
        <>
          <rect x="9" y="9" width="10" height="10" rx="2.5" fill="currentColor" fillOpacity="0.15" />
          <path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9" />
        </>
      );
    case 'plus':
      return <path d="M12 5.5v13M5.5 12h13" strokeWidth={2.4} />;
    case 'chevron':
      return <path d="m9.5 6.5 5.5 5.5-5.5 5.5" strokeWidth={2.3} />;
    case 'play':
      return <path d="M7.5 6.2c0-1.1 1.2-1.8 2.2-1.2l8.5 5.3c.9.6.9 2 0 2.5l-8.5 5.3c-1 .6-2.2-.1-2.2-1.2z" fill="currentColor" fillOpacity="0.25" />;
    case 'replay':
      return (
        <>
          <path d="M5.5 11a6.8 6.8 0 1 1 1.8 5.2" />
          <path d="M5.5 6.5v4.8h4.8" />
        </>
      );
    case 'edit':
      return (
        <>
          <path d="M15.2 5.2 18.8 8.8 9.2 18.4l-4.4.8.8-4.4z" fill="currentColor" fillOpacity="0.18" />
          <path d="m13.3 7.1 3.6 3.6" />
        </>
      );
    case 'bottle':
      return (
        <>
          <path d="M10 3.5h4M10.5 3.5v3.2L7 11.2a4.5 4.5 0 0 0-.8 2.6v3.7a2.5 2.5 0 0 0 2.5 2.5h6.6a2.5 2.5 0 0 0 2.5-2.5v-3.7a4.5 4.5 0 0 0-.8-2.6l-3.5-4.5V3.5" fill="currentColor" fillOpacity="0.15" />
          <path d="M7 15c2-1 4 1 5 0s3-1 5 0" />
        </>
      );
    case 'friends':
      return (
        <>
          <circle cx="9" cy="8.5" r="3" fill="currentColor" fillOpacity="0.2" />
          <path d="M3.8 18.8c1-2.6 2.9-3.9 5.2-3.9s4.2 1.3 5.2 3.9" />
          <circle cx="16.2" cy="9.5" r="2.4" fill="currentColor" fillOpacity="0.14" />
          <path d="M14.8 15.2c2.1.2 3.8 1.4 4.7 3.6" />
        </>
      );
    case 'home':
      return (
        <>
          <path d="M4 11.5 12 4.5l8 7" />
          <path d="M6.2 10.2V19a1.5 1.5 0 0 0 1.5 1.5h8.6a1.5 1.5 0 0 0 1.5-1.5v-8.8" fill="currentColor" fillOpacity="0.14" />
          <path d="M10.2 20.5v-5.2h3.6v5.2" />
        </>
      );
    case 'search':
      return (
        <>
          <circle cx="10.8" cy="10.8" r="6.3" fill="currentColor" fillOpacity="0.14" />
          <path d="m15.6 15.6 4.4 4.4" strokeWidth={2.4} />
        </>
      );
  }
}
