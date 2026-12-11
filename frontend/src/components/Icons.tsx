import React from 'react';

interface IconProps {
  size?: number;
  color?: string;
}

export const LogoMark: React.FC<IconProps> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="20" height="20" stroke="#00BFA5" strokeWidth="2" />
    <rect x="6" y="6" width="12" height="4" fill="#00BFA5" />
    <rect x="6" y="13" width="7" height="2" fill="#FFFFFF" />
    <rect x="6" y="17" width="10" height="2" fill="#FFFFFF" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 8.5L6.5 12L13 4.5" stroke={color} strokeWidth="2" strokeLinecap="square" />
  </svg>
);

export const WarnIcon: React.FC<IconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 2L14.5 13.5H1.5L8 2Z" stroke={color} strokeWidth="1.6" />
    <rect x="7.3" y="6" width="1.4" height="4" fill={color} />
    <rect x="7.3" y="11" width="1.4" height="1.4" fill={color} />
  </svg>
);

export const MissingIcon: React.FC<IconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2.5" y="2.5" width="11" height="11" stroke={color} strokeWidth="1.6" />
  </svg>
);

export const CrossIcon: React.FC<IconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4 4L12 12M12 4L4 12" stroke={color} strokeWidth="1.8" strokeLinecap="square" />
  </svg>
);

export const ShieldIcon: React.FC<IconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 1.5L13.5 3.8V8C13.5 11.4 11 13.8 8 14.8C5 13.8 2.5 11.4 2.5 8V3.8L8 1.5Z" stroke={color} strokeWidth="1.5" />
    <rect x="7.3" y="5" width="1.4" height="4" fill={color} />
    <rect x="7.3" y="10" width="1.4" height="1.4" fill={color} />
  </svg>
);

export const ClockIcon: React.FC<IconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="12" height="12" stroke={color} strokeWidth="1.5" />
    <path d="M8 4.5V8.5L10.8 10" stroke={color} strokeWidth="1.5" strokeLinecap="square" />
  </svg>
);

export const ChevronIcon: React.FC<IconProps & { open?: boolean }> = ({ size = 16, color = 'currentColor', open }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    style={{ transform: open ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 150ms ease' }}
  >
    <path d="M6 3.5L10.5 8L6 12.5" stroke={color} strokeWidth="1.8" strokeLinecap="square" />
  </svg>
);

export const MenuIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="2" y="4" width="16" height="2" fill={color} />
    <rect x="2" y="9" width="16" height="2" fill={color} />
    <rect x="2" y="14" width="16" height="2" fill={color} />
  </svg>
);
