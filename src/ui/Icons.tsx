export interface IconProps {
  className?: string;
  size?: number;
}

const base = (size = 16, className = '') => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  'aria-hidden': true as const,
});

export function CrownIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M4 18h16v2H4z" fill="currentColor" fillOpacity="0.2" />
      <path d="M4 16L2.5 7.5L8 11.5L12 5L16 11.5L21.5 7.5L20 16H4Z" />
      <circle cx="12" cy="4" r="1" fill="currentColor" />
    </svg>
  );
}

export function WoodIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 3L6 10h4l-3 5h10l-3-5h4L12 3Z" fill="currentColor" fillOpacity="0.16" />
      <path d="M12 15v6" />
      <path d="M9 21h6" />
    </svg>
  );
}

export function ClayIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="3" y="13" width="8.5" height="6" rx="1" fill="currentColor" fillOpacity="0.16" />
      <rect x="12.5" y="13" width="8.5" height="6" rx="1" fill="currentColor" fillOpacity="0.16" />
      <rect x="7.5" y="5" width="9" height="6" rx="1" fill="currentColor" fillOpacity="0.22" />
    </svg>
  );
}

export function IronIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M4 17l4-10h8l4 10H4Z" fill="currentColor" fillOpacity="0.18" />
      <path d="M8 7l2 5h4l2-5" />
      <path d="M6.5 13.5h11" />
    </svg>
  );
}

export function PopIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="9" cy="8" r="3" fill="currentColor" fillOpacity="0.16" />
      <path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
      <circle cx="16.5" cy="9.5" r="2.2" />
      <path d="M15.5 14.5c2.4.4 4.5 2 4.5 4.5" />
    </svg>
  );
}

export function LoyaltyIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5c-4-1.7-7-5-7-9.5V6l7-3Z" fill="currentColor" fillOpacity="0.16" />
      <path d="M12 8v8" />
      <path d="M8.5 11.5h7" />
    </svg>
  );
}

export function MapIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M3 6l6-2.5L15 6l6-2.5v14.5L15 20.5L9 18l-6 2.5V6Z" fill="currentColor" fillOpacity="0.12" />
      <path d="M9 3.5v14.5" />
      <path d="M15 6v14.5" />
    </svg>
  );
}

export function VillageIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M4 20V10l4-4l4 4v10" fill="currentColor" fillOpacity="0.16" />
      <path d="M12 20V7l4-3l4 3v13" fill="currentColor" fillOpacity="0.1" />
      <path d="M2.5 20h19" />
      <path d="M7 20v-4h2v4" />
      <path d="M15 20v-4h2v4" />
    </svg>
  );
}

export function ReportsIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" fill="currentColor" fillOpacity="0.12" />
      <path d="M8 9h7" />
      <path d="M8 13h7" />
      <path d="M8 17h4" />
    </svg>
  );
}

export function TechIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="8" fill="currentColor" fillOpacity="0.12" />
      <path d="M12 4v3M12 17v3M4 12h3M17 12h3" />
      <path d="M14.5 9.5L11 11l-1.5 3.5L13 13l1.5-3.5Z" fill="currentColor" fillOpacity="0.3" />
    </svg>
  );
}

export function EmpireIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M5 4v17" />
      <path d="M5 5h12l-2.5 4L17 13H5" fill="currentColor" fillOpacity="0.18" />
    </svg>
  );
}

export function SwordIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M19 4l-9.5 9.5" />
      <path d="M14.5 4H19v4.5" />
      <path d="M6.5 12.5l5 5" />
      <path d="M4.5 19.5l3-3" />
    </svg>
  );
}

export function ScoutEyeIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M2.5 12s3.5-6 9.5-6s9.5 6 9.5 6s-3.5 6-9.5 6s-9.5-6-9.5-6Z" fill="currentColor" fillOpacity="0.12" />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" fillOpacity="0.3" />
    </svg>
  );
}

export function CoinIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="8" fill="currentColor" fillOpacity="0.2" />
      <path d="M12 7.5v9" />
      <path d="M9.5 10h5" />
      <path d="M9.5 14h5" />
    </svg>
  );
}

export function RuinIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M4 20h16" />
      <path d="M6 20V8" />
      <path d="M18 20V10" />
      <path d="M5 8h10l3 2" />
      <circle cx="12" cy="14" r="2" fill="currentColor" fillOpacity="0.35" />
    </svg>
  );
}

export function PlayIcon({ size = 14, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M7 5l11 7l-11 7V5Z" fill="currentColor" fillOpacity="0.3" />
    </svg>
  );
}

export function PauseIcon({ size = 14, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="6" y="5" width="4" height="14" rx="0.5" fill="currentColor" fillOpacity="0.3" />
      <rect x="14" y="5" width="4" height="14" rx="0.5" fill="currentColor" fillOpacity="0.3" />
    </svg>
  );
}

export function StepForwardIcon({ size = 14, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M5 6l7 6l-7 6V6Z" fill="currentColor" fillOpacity="0.25" />
      <path d="M13 6l6 6l-6 6V6Z" fill="currentColor" fillOpacity="0.25" />
    </svg>
  );
}

export function VolumeIcon({ size = 16, muted = false, className = '' }: IconProps & { muted?: boolean }) {
  return (
    <svg {...base(size, className)}>
      <path d="M4 9.5h4l5-4v13l-5-4H4V9.5Z" fill="currentColor" fillOpacity="0.16" />
      {muted ? (
        <>
          <path d="M16 9l5 6" />
          <path d="M21 9l-5 6" />
        </>
      ) : (
        <>
          <path d="M16 9a4 4 0 0 1 0 6" />
          <path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" />
        </>
      )}
    </svg>
  );
}

export function SettingsIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export function SaveIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M5 4h11l3 3v13H5V4Z" fill="currentColor" fillOpacity="0.12" />
      <path d="M8 4v5h7V4" />
      <rect x="8" y="13" width="8" height="7" />
    </svg>
  );
}

export function CloseIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M6 6l12 12M18 6l-12 12" />
    </svg>
  );
}

export function CompassIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.1" />
      <path d="M15.5 8.5l-2.3 5.2l-4.7 1.8l2.3-5.2l4.7-1.8Z" fill="currentColor" fillOpacity="0.28" />
    </svg>
  );
}

export function PlusIcon({ size = 14, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function MinusIcon({ size = 14, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M5 12h14" />
    </svg>
  );
}

export function HelpIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.12" />
      <path d="M9.5 9.5a2.5 2.5 0 0 1 5 .5c0 1.6-2.5 2-2.5 3.5" />
      <circle cx="12" cy="17" r="0.6" fill="currentColor" />
    </svg>
  );
}

export function ChevronRightIcon({ size = 14, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M9 6l6 6l-6 6" />
    </svg>
  );
}

export function ChevronLeftIcon({ size = 14, className = '' }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M15 6l-6 6l6 6" />
    </svg>
  );
}
