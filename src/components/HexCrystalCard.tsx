import React from 'react';
import './HexCrystalCard.css';

export type HexTone = 'cyan' | 'violet' | 'lime' | 'blue' | 'magenta';

interface HexCrystalCardProps {
  tone: HexTone;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  className?: string;
  isSelected?: boolean;
  onClick?: () => void;
}

const TONE_MAP: Record<
  HexTone,
  { edge: string; glow: string; fillTop: string; fillMid: string; fillBot: string; facet: string }
> = {
  cyan: {
    edge: '#38f6ff',
    glow: 'rgba(56, 246, 255, 0.45)',
    fillTop: 'rgba(56, 246, 255, 0.28)',
    fillMid: 'rgba(14, 116, 144, 0.34)',
    fillBot: 'rgba(5, 13, 38, 0.92)',
    facet: 'rgba(165, 243, 252, 0.14)',
  },
  violet: {
    edge: '#a855f7',
    glow: 'rgba(168, 85, 247, 0.48)',
    fillTop: 'rgba(192, 132, 252, 0.28)',
    fillMid: 'rgba(91, 33, 182, 0.36)',
    fillBot: 'rgba(10, 11, 38, 0.92)',
    facet: 'rgba(233, 213, 255, 0.14)',
  },
  lime: {
    edge: '#84ff2e',
    glow: 'rgba(132, 255, 46, 0.42)',
    fillTop: 'rgba(132, 255, 46, 0.24)',
    fillMid: 'rgba(22, 163, 74, 0.3)',
    fillBot: 'rgba(5, 20, 30, 0.92)',
    facet: 'rgba(217, 249, 157, 0.14)',
  },
  blue: {
    edge: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.46)',
    fillTop: 'rgba(96, 165, 250, 0.28)',
    fillMid: 'rgba(29, 78, 216, 0.36)',
    fillBot: 'rgba(6, 14, 42, 0.92)',
    facet: 'rgba(186, 230, 253, 0.14)',
  },
  magenta: {
    edge: '#f43fff',
    glow: 'rgba(244, 63, 255, 0.48)',
    fillTop: 'rgba(244, 63, 255, 0.26)',
    fillMid: 'rgba(157, 23, 77, 0.34)',
    fillBot: 'rgba(14, 9, 38, 0.92)',
    facet: 'rgba(245, 208, 254, 0.14)',
  },
};

export const HexCrystalCard: React.FC<HexCrystalCardProps> = ({
  tone,
  icon,
  title,
  subtitle,
  className = '',
  isSelected = false,
  onClick,
}) => {
  const palette = TONE_MAP[tone];
  const gradId = `hexGrad-${tone}-${title.replace(/\s+/g, '')}`;

  const content = (
    <>
      <svg
        className="hex-crystal-bg"
        viewBox="0 0 200 220"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0.1" y1="0" x2="0.9" y2="1">
            <stop offset="0%" stopColor={palette.fillTop} />
            <stop offset="45%" stopColor={palette.fillMid} />
            <stop offset="100%" stopColor={palette.fillBot} />
          </linearGradient>
        </defs>
        {/* Outer crystalline hex body */}
        <polygon
          points="100,4 195,57 195,163 100,216 5,163 5,57"
          fill={`url(#${gradId})`}
          stroke={palette.edge}
          strokeOpacity="0.65"
          strokeWidth={isSelected ? '2.8' : '2'}
        />
        {/* Sharp internal crystal bevel facets */}
        <polygon points="100,4 195,57 100,48 5,57" fill={palette.facet} />
        <polygon points="5,57 50,110 5,163" fill="rgba(255,255,255,0.06)" />
        <polygon points="195,57 150,110 195,163" fill="rgba(0,0,0,0.22)" />
        <polygon points="100,174 195,163 100,216 5,163" fill="rgba(0,0,0,0.25)" />
        <polygon
          points="100,13 186,61 186,159 100,207 14,159 14,61"
          fill="none"
          stroke="rgba(255,255,255,0.2)"
          strokeWidth="0.9"
        />
        {/* Crisp traveling neon highlight pulse around the hexagon perimeter */}
        <polygon
          className="hex-flow-stroke"
          pathLength={100}
          points="100,4 195,57 195,163 100,216 5,163 5,57"
          fill="none"
          stroke="#ffffff"
          strokeWidth={isSelected ? '3.4' : '2.6'}
          strokeLinecap="round"
        />
        <polygon
          className="hex-flow-stroke hex-flow-stroke--color"
          pathLength={100}
          points="100,4 195,57 195,163 100,216 5,163 5,57"
          fill="none"
          stroke={palette.edge}
          strokeWidth={isSelected ? '4.2' : '3.2'}
          strokeLinecap="round"
        />
      </svg>

      <div className="hex-crystal-content">
        <div className="hex-crystal-icon" style={{ color: palette.edge }}>
          {icon}
        </div>
        <h3 className="hex-crystal-title">{title}</h3>
        <p className="hex-crystal-subtitle">{subtitle}</p>
      </div>
    </>
  );

  const style = {
    '--hex-glow': palette.glow,
    '--hex-edge': palette.edge,
  } as React.CSSProperties;

  if (onClick) {
    return (
      <button
        type="button"
        className={`hex-crystal-card hex-crystal-card--interactive ${isSelected ? 'is-selected' : ''} ${className}`}
        style={style}
        onClick={onClick}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={`hex-crystal-card ${className}`} style={style}>
      {content}
    </div>
  );
};
