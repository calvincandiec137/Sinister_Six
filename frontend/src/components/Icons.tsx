import React from 'react';

interface IconProps {
  size?: number;
}

const Svg: React.FC<IconProps & { children: React.ReactNode; vb?: string }> = ({ size = 16, children, vb = '0 0 24 24' }) => (
  <svg width={size} height={size} viewBox={vb} fill="none" stroke="currentColor" strokeWidth={1.8}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

/* Status icons (paired with text labels, never colour alone) */
export const CheckIcon: React.FC<IconProps> = ({ size = 14 }) => (
  <Svg size={size}><path d="M20 6 9 17l-5-5" /></Svg>
);
export const TriangleIcon: React.FC<IconProps> = ({ size = 14 }) => (
  <Svg size={size}><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4" /><path d="M12 17h.01" /></Svg>
);
export const SquareIcon: React.FC<IconProps> = ({ size = 14 }) => (
  <Svg size={size}><circle cx="12" cy="12" r="9" strokeDasharray="3 3" /></Svg>
);

/* Channels */
export const MailIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></Svg>
);
export const ChatIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></Svg>
);

/* Theme and chrome */
export const SunIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Svg>
);
export const MoonIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></Svg>
);
export const CloseIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}><path d="M18 6 6 18M6 6l12 12" /></Svg>
);

/* Navigation */
export const HomeIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <Svg size={size}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></Svg>
);
export const GridIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <Svg size={size}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></Svg>
);
export const FolderIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <Svg size={size}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></Svg>
);
export const InboxIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <Svg size={size}><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z" /></Svg>
);
export const UsersIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <Svg size={size}><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0" /><path d="M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3" /></Svg>
);
export const ShieldIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <Svg size={size}><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /><path d="m9 12 2 2 4-4" /></Svg>
);
export const PlugIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <Svg size={size}><path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0z" /><path d="M12 18v4" /></Svg>
);
export const MoreIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <Svg size={size}><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></Svg>
);
export const SparkIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></Svg>
);
export const ArrowRightIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>
);
export const CopyIcon: React.FC<IconProps> = ({ size = 15 }) => (
  <Svg size={size}><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></Svg>
);
export const LockIcon: React.FC<IconProps> = ({ size = 15 }) => (
  <Svg size={size}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></Svg>
);
export const XSmallIcon: React.FC<IconProps> = ({ size = 14 }) => (
  <Svg size={size}><path d="M18 6 6 18M6 6l12 12" /></Svg>
);
export const PanelLeftIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></Svg>
);
export const ResetIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></Svg>
);
export const SendIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <Svg size={size}><path d="M12 19V5M5 12l7-7 7 7" /></Svg>
);
export const UserIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></Svg>
);
export const SettingsIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </Svg>
);
