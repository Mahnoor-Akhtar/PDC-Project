import React from 'react';

interface IconProps {
  className?: string;
  size?: number;
}

export const CpuBrandIcon: React.FC<IconProps> = ({ className, size = 38 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 44 44"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="cpuBrandGrad" x1="4" y1="4" x2="40" y2="40" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#d946ef" />
        <stop offset="50%" stopColor="#818cf8" />
        <stop offset="100%" stopColor="#22d3ee" />
      </linearGradient>
    </defs>
    {/* Top pins */}
    <path d="M16 4v5M22 4v5M28 4v5" stroke="url(#cpuBrandGrad)" strokeWidth="2.2" strokeLinecap="round" />
    {/* Bottom pins */}
    <path d="M16 35v5M22 35v5M28 35v5" stroke="url(#cpuBrandGrad)" strokeWidth="2.2" strokeLinecap="round" />
    {/* Left pins */}
    <path d="M4 16h5M4 22h5M4 28h5" stroke="url(#cpuBrandGrad)" strokeWidth="2.2" strokeLinecap="round" />
    {/* Right pins */}
    <path d="M35 16h5M35 22h5M35 28h5" stroke="url(#cpuBrandGrad)" strokeWidth="2.2" strokeLinecap="round" />
    {/* Outer body */}
    <rect
      x="10"
      y="10"
      width="24"
      height="24"
      rx="4"
      fill="rgba(16, 28, 66, 0.7)"
      stroke="url(#cpuBrandGrad)"
      strokeWidth="2.2"
    />
    {/* Inner core */}
    <rect
      x="16"
      y="16"
      width="12"
      height="12"
      rx="2"
      stroke="url(#cpuBrandGrad)"
      strokeWidth="1.9"
    />
  </svg>
);

export const NavHomeIcon: React.FC<IconProps> = ({ className, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M3.5 10.6L12 3.5l8.5 7.1V19.5a1.5 1.5 0 0 1-1.5 1.5h-4.2v-5.5a1.3 1.3 0 0 0-1.3-1.3h-3a1.3 1.3 0 0 0-1.3 1.3V21H5a1.5 1.5 0 0 1-1.5-1.5v-8.9z"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const NavProblemIcon: React.FC<IconProps> = ({ className, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8.8" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="12" cy="12" r="4.8" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" />
    <path d="M12 2v2.4M12 19.6V22M2 12h2.4M19.6 12H22" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const NavArchitectureIcon: React.FC<IconProps> = ({ className, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="5.2" r="2.3" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="5.5" cy="17.8" r="2.3" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="18.5" cy="17.8" r="2.3" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="12" cy="13.2" r="1.9" fill="currentColor" />
    <path
      d="M12 7.5v3.8M10.4 14.3l-3.2 2.2M13.6 14.3l3.2 2.2M7.8 17.8h8.4"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </svg>
);

export const NavSimulatorIcon: React.FC<IconProps> = ({ className, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M13.2 2.8L5.5 13h5.7l-1.1 8.2L18.5 11h-5.8l.5-8.2z"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
      fill="currentColor"
      fillOpacity="0.16"
    />
  </svg>
);

export const NavArenaIcon: React.FC<IconProps> = ({ className, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7.5 4.5h9v4.8a4.5 4.5 0 0 1-9 0V4.5z"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinejoin="round"
    />
    <path
      d="M7.5 6H4.8a1.3 1.3 0 0 0-1.3 1.3v1.2a3 3 0 0 0 3 3h1.2M16.5 6h2.7a1.3 1.3 0 0 1 1.3 1.3v1.2a3 3 0 0 1-3 3h-1.2"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <path d="M12 13.8v4.4M8.5 19.5h7" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" />
  </svg>
);

export const NavResultsIcon: React.FC<IconProps> = ({ className, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="12" width="3.8" height="8" rx="1" fill="currentColor" />
    <rect x="10.1" y="4" width="3.8" height="16" rx="1" fill="currentColor" />
    <rect x="16.2" y="8.5" width="3.8" height="11.5" rx="1" fill="currentColor" />
  </svg>
);

export const ProfileUserIcon: React.FC<IconProps> = ({ className, size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="8.5" r="3.4" stroke="currentColor" strokeWidth="1.8" />
    <path
      d="M5.5 19.2c1.2-3.1 3.7-4.5 6.5-4.5s5.3 1.4 6.5 4.5"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

export const LayersIcon: React.FC<IconProps> = ({ className, size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <path
      d="M14 4L4.5 9.2L14 14.4L23.5 9.2L14 4Z"
      stroke="#38f6ff"
      strokeWidth="2"
      strokeLinejoin="round"
      fill="rgba(56, 246, 255, 0.14)"
    />
    <path
      d="M4.5 14L14 19.2L23.5 14"
      stroke="#22d3ee"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M4.5 18.8L14 24L23.5 18.8"
      stroke="#22d3ee"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ScaleIcon: React.FC<IconProps> = ({ className, size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <path d="M14 5v18" stroke="#d8b4fe" strokeWidth="2" strokeLinecap="round" />
    <path d="M9.5 23h9" stroke="#d8b4fe" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M6 8.5h16" stroke="#c084fc" strokeWidth="2" strokeLinecap="round" />
    {/* Left pan */}
    <path d="M6 8.5L3.5 15h5L6 8.5z" stroke="#c084fc" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M3 15a3 3 0 0 0 6 0H3z" fill="#c084fc" fillOpacity="0.45" stroke="#d8b4fe" strokeWidth="1.5" />
    {/* Right pan */}
    <path d="M22 8.5L19.5 15h5L22 8.5z" stroke="#c084fc" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M19 15a3 3 0 0 0 6 0h-6z" fill="#c084fc" fillOpacity="0.45" stroke="#d8b4fe" strokeWidth="1.5" />
  </svg>
);

export const BoltIcon: React.FC<IconProps> = ({ className, size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <path
      d="M15.8 3.5L6.5 15.3h6.9l-1.2 9.2L21.5 12.7h-6.9l1.2-9.2z"
      stroke="#38f6ff"
      strokeWidth="2"
      strokeLinejoin="round"
      fill="rgba(56, 246, 255, 0.14)"
    />
  </svg>
);

export const CpuCoresIcon: React.FC<IconProps> = ({ className, size = 54 }) => (
  <svg width={size} height={size} viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
    {/* Pins */}
    <path
      d="M19 6v7M25 6v7M31 6v7M37 6v7M19 43v7M25 43v7M31 43v7M37 43v7M6 19h7M6 25h7M6 31h7M6 37h7M43 19h7M43 25h7M43 31h7M43 37h7"
      stroke="#22d3ee"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    {/* Body */}
    <rect
      x="13"
      y="13"
      width="30"
      height="30"
      rx="5"
      fill="rgba(6, 182, 212, 0.08)"
      stroke="#38f6ff"
      strokeWidth="2.5"
    />
    {/* Core */}
    <rect
      x="20"
      y="20"
      width="16"
      height="16"
      rx="2.5"
      stroke="#38f6ff"
      strokeWidth="2.2"
    />
  </svg>
);

export const StarIcon: React.FC<IconProps> = ({ className, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 2.4l2.92 6.08 6.68.92-4.86 4.68 1.18 6.64L12 17.54l-5.92 3.18 1.18-6.64L2.4 9.4l6.68-.92L12 2.4z" />
  </svg>
);

export const CheckCircleIcon: React.FC<IconProps> = ({ className, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <circle cx="10" cy="10" r="8.5" fill="#22d3ee" />
    <path
      d="M6.3 10.2l2.4 2.4 5-5.2"
      stroke="#06122c"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const WarningCircleIcon: React.FC<IconProps> = ({ className, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <circle cx="10" cy="10" r="8.5" fill="rgba(251, 191, 36, 0.2)" stroke="#fbbf24" strokeWidth="1.6" />
    <path d="M10 5.8v5" stroke="#fbbf24" strokeWidth="1.9" strokeLinecap="round" />
    <circle cx="10" cy="13.8" r="1" fill="#fbbf24" />
  </svg>
);

export const RetryIcon: React.FC<IconProps> = ({ className, size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path
      d="M16.2 8.2A6.6 6.6 0 1 0 15.1 14"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path d="M16.8 4.4v4.2h-4.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const PlayCircleIcon: React.FC<IconProps> = ({ className, size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="10.5" fill="#ffffff" />
    <path d="M10 8.2L16.5 12L10 15.8V8.2Z" fill="#081a3a" />
  </svg>
);

export const ChevronGroup: React.FC<{ direction: 'right' | 'left'; className?: string }> = ({
  direction,
  className,
}) => {
  const isLeft = direction === 'left';
  return (
    <span
      className={className}
      aria-hidden="true"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '2px',
        transform: isLeft ? 'scaleX(-1)' : undefined,
      }}
    >
      {[0, 1, 2].map((idx) => (
        <svg
          key={idx}
          width="11"
          height="18"
          viewBox="0 0 11 18"
          fill="none"
          style={{
            animation: 'chevronPulse 1.8s ease-in-out infinite',
            animationDelay: `${idx * 0.22}s`,
          }}
        >
          <path
            d="M2.2 2.5L8.6 9L2.2 15.5"
            stroke="#22d3ee"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  );
};

export const WarningTriangleIcon: React.FC<IconProps> = ({ className, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 3.4L2.6 19.6a1.1 1.1 0 0 0 .95 1.65h16.9a1.1 1.1 0 0 0 .95-1.65L12 3.4z"
      stroke="#fb7185"
      strokeWidth="2"
      strokeLinejoin="round"
      fill="rgba(244, 63, 94, 0.16)"
    />
    <path d="M12 9.4v4.8" stroke="#fda4af" strokeWidth="2.1" strokeLinecap="round" />
    <circle cx="12" cy="17.2" r="1.15" fill="#fda4af" />
  </svg>
);

export const RocketIcon: React.FC<IconProps> = ({ className, size = 30 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <path
      d="M19.8 4.2c-3.9.4-7.4 2.4-9.8 5.6l-3.6.7L4 14l4.1 1.5 2.4 2.4L12 22l3.5-2.4.7-3.6c3.2-2.4 5.2-5.9 5.6-9.8.1-.9-.6-1.9-2-2z"
      fill="#c084fc"
      fillOpacity="0.88"
      stroke="#f3e8ff"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <circle cx="16.2" cy="10.2" r="1.8" fill="#1e1b4b" stroke="#f5d0fe" strokeWidth="1.2" />
    <path d="M7.2 19.2L4.5 22.8l3.6-2.7" stroke="#f0abfc" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const GaugeIcon: React.FC<IconProps> = ({ className, size = 30 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <path
      d="M5.2 19.5a9.8 9.8 0 1 1 17.6 0"
      stroke="#86efac"
      strokeWidth="3.4"
      strokeLinecap="round"
    />
    <path d="M14 16.5l4.4-5.2" stroke="#d9f99d" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="14" cy="17" r="2.2" fill="#a3ff12" />
  </svg>
);

export const ChipSolidIcon: React.FC<IconProps> = ({ className, size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <path
      d="M11 3v4M16 3v4M21 3v4M11 25v4M16 25v4M21 25v4M3 11h4M3 16h4M3 21h4M25 11h4M25 16h4M25 21h4"
      stroke="#f472b6"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <rect x="7.5" y="7.5" width="17" height="17" rx="3" stroke="#f472b6" strokeWidth="2" fill="rgba(236,72,153,0.16)" />
    <rect x="12" y="12" width="8" height="8" rx="1.5" fill="#f472b6" />
  </svg>
);

export const CpuNumberChipIcon: React.FC<{
  index: number;
  tone: 'magenta' | 'cyan';
  size?: number;
}> = ({ index, tone, size = 44 }) => {
  const stroke = tone === 'magenta' ? '#f43fff' : '#38f6ff';
  const textColor = tone === 'magenta' ? '#fbcfe8' : '#e0faff';
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path
        d="M15 4v5M21 4v5M27 4v5M33 4v5M15 39v5M21 39v5M27 39v5M33 39v5M4 15h5M4 21h5M4 27h5M4 33h5M39 15h5M39 21h5M39 27h5M39 33h5"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect
        x="10"
        y="10"
        width="28"
        height="28"
        rx="4"
        fill="rgba(8, 15, 38, 0.85)"
        stroke={stroke}
        strokeWidth="2"
      />
      <text
        x="24"
        y="21"
        textAnchor="middle"
        fill={textColor}
        fontSize="7.5"
        fontWeight="700"
        fontFamily="'Playfair Display', Georgia, serif"
      >
        CPU
      </text>
      <text
        x="24"
        y="32"
        textAnchor="middle"
        fill="#ffffff"
        fontSize="11"
        fontWeight="700"
        fontFamily="'Playfair Display', Georgia, serif"
      >
        {index}
      </text>
    </svg>
  );
};

export const ReactAtomIcon: React.FC<IconProps> = ({ className, size = 44 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <circle cx="24" cy="24" r="3.6" fill="#67e8f9" />
    <ellipse cx="24" cy="24" rx="18" ry="7.2" stroke="#38f6ff" strokeWidth="2.2" />
    <ellipse
      cx="24"
      cy="24"
      rx="18"
      ry="7.2"
      transform="rotate(60 24 24)"
      stroke="#38f6ff"
      strokeWidth="2.2"
    />
    <ellipse
      cx="24"
      cy="24"
      rx="18"
      ry="7.2"
      transform="rotate(-60 24 24)"
      stroke="#38f6ff"
      strokeWidth="2.2"
    />
  </svg>
);

export const SchedulerCalendarIcon: React.FC<IconProps> = ({ className, size = 44 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect
      x="7"
      y="10"
      width="27"
      height="25"
      rx="4"
      stroke="#e9d5ff"
      strokeWidth="2.2"
      fill="rgba(168, 85, 247, 0.16)"
    />
    <path d="M14 6.5v6M27 6.5v6M7 18h27" stroke="#e9d5ff" strokeWidth="2.2" strokeLinecap="round" />
    <path
      d="M12.5 23.5h4M20 23.5h4M12.5 29h4"
      stroke="#d8b4fe"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <circle cx="34.5" cy="33.5" r="7.5" fill="#1e1b4b" stroke="#e9d5ff" strokeWidth="2.2" />
    <path d="M34.5 29.8v4l2.7 1.8" stroke="#f5d0fe" strokeWidth="2.1" strokeLinecap="round" />
  </svg>
);

export const MetricsTrendIcon: React.FC<IconProps> = ({ className, size = 44 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="metricsBarGrad" x1="8" y1="38" x2="40" y2="10" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38f6ff" />
        <stop offset="100%" stopColor="#c084fc" />
      </linearGradient>
    </defs>
    <rect x="9" y="28" width="6.5" height="11" rx="1.5" fill="url(#metricsBarGrad)" />
    <rect x="19" y="22" width="6.5" height="17" rx="1.5" fill="url(#metricsBarGrad)" />
    <rect x="29" y="16" width="6.5" height="23" rx="1.5" fill="url(#metricsBarGrad)" />
    <path
      d="M8.5 21L19 13.5l6.5 3L37 8.5M32.5 8.2h5.2v5.2"
      stroke="#e0f2fe"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const GearCogIcon: React.FC<IconProps> = ({ className, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M10.4 3.2a1.2 1.2 0 0 1 1.15-.85h.9c.53 0 1 .34 1.15.85l.36 1.23a6.9 6.9 0 0 1 1.46.6l1.13-.6a1.2 1.2 0 0 1 1.4.21l.64.64a1.2 1.2 0 0 1 .21 1.4l-.6 1.13c.25.47.46.96.6 1.46l1.23.36c.51.15.85.62.85 1.15v.9c0 .53-.34 1-.85 1.15l-1.23.36a6.9 6.9 0 0 1-.6 1.46l.6 1.13c.26.47.17 1.06-.21 1.4l-.64.64a1.2 1.2 0 0 1-1.4.21l-1.13-.6a6.9 6.9 0 0 1-1.46.6l-.36 1.23a1.2 1.2 0 0 1-1.15.85h-.9a1.2 1.2 0 0 1-1.15-.85l-.36-1.23a6.9 6.9 0 0 1-1.46-.6l-1.13.6a1.2 1.2 0 0 1-1.4-.21l-.64-.64a1.2 1.2 0 0 1-.21-1.4l.6-1.13a6.9 6.9 0 0 1-.6-1.46l-1.23-.36a1.2 1.2 0 0 1-.85-1.15v-.9c0-.53.34-1 .85-1.15l1.23-.36c.14-.5.35-.99.6-1.46l-.6-1.13a1.2 1.2 0 0 1 .21-1.4l.64-.64a1.2 1.2 0 0 1 1.4-.21l1.13.6c.47-.25.96-.46 1.46-.6l.36-1.23zM12 9.1a2.9 2.9 0 1 0 0 5.8 2.9 2.9 0 0 0 0-5.8z"
      fill="currentColor"
    />
  </svg>
);
