import React, { useMemo } from 'react';
import './CosmicBackground.css';

interface Star {
  id: number;
  left: string;
  top: string;
  size: number;
  opacity: number;
  delay: string;
  duration: string;
  tint: string;
  isCross: boolean;
}

const CornerCrystalCluster: React.FC<{
  position: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
}> = ({ position }) => {
  const isRight = position.endsWith('right');
  const isTop = position.startsWith('top');

  const cls = isTop
    ? `corner-crystals-top corner-crystals-top--${isRight ? 'right' : 'left'}`
    : `corner-crystals corner-crystals--${isRight ? 'right' : 'left'}`;

  const flipStyle: React.CSSProperties | undefined = isRight
    ? { transform: 'scaleX(-1)' }
    : undefined;

  return (
    <svg
      className={cls}
      style={flipStyle}
      viewBox="0 0 320 260"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={`ccIce-${position}`} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="28%" stopColor="#38f6ff" />
          <stop offset="72%" stopColor="#1d4ed8" />
          <stop offset="100%" stopColor="#080d28" />
        </linearGradient>
        <linearGradient id={`ccViolet-${position}`} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor="#fdf4ff" />
          <stop offset="32%" stopColor="#e879f9" />
          <stop offset="74%" stopColor="#6b21a8" />
          <stop offset="100%" stopColor="#06091e" />
        </linearGradient>
        <linearGradient id={`ccSapphire-${position}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="52%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#040718" />
        </linearGradient>
        <radialGradient id={`ccCoreGlow-${position}`} cx="0.28" cy="0.88" r="0.65">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="28%" stopColor="#38f6ff" stopOpacity="0.68" />
          <stop offset="62%" stopColor="#c084fc" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0" />
        </radialGradient>
        <filter id={`ccEdgeGlow-${position}`} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="3.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Luminous base aura behind cluster */}
      <ellipse cx="95" cy="228" rx="135" ry="96" fill={`url(#ccCoreGlow-${position})`} />

      {/* Back large spire */}
      <polygon points="0,260 0,68 42,22 86,104 54,260" fill={`url(#ccSapphire-${position})`} />
      <polygon points="42,22 0,68 0,260 44,122" fill={`url(#ccIce-${position})`} opacity="0.88" />
      <polygon points="42,22 44,122 86,104" fill="#e0faff" opacity="0.82" />
      <polyline points="0,68 42,22 86,104" stroke="#a5f3fc" strokeWidth="1.7" filter={`url(#ccEdgeGlow-${position})`} />
      <line x1="42" y1="22" x2="44" y2="250" stroke="rgba(255,255,255,0.72)" strokeWidth="1.2" />

      {/* Tall violet-magenta prism */}
      <polygon points="42,260 66,94 118,52 146,138 106,260" fill={`url(#ccViolet-${position})`} />
      <polygon points="118,52 66,94 42,260 108,144" fill="#e879f9" opacity="0.58" />
      <polygon points="118,52 108,144 146,138" fill="#fdf4ff" opacity="0.88" />
      <polyline points="66,94 118,52 146,138" stroke="#f5d0fe" strokeWidth="1.7" filter={`url(#ccEdgeGlow-${position})`} />
      <line x1="118" y1="52" x2="106" y2="255" stroke="rgba(255,255,255,0.65)" strokeWidth="1.15" />

      {/* Mid angled cyan crystal */}
      <polygon points="94,260 124,132 178,108 198,176 156,260" fill={`url(#ccIce-${position})`} opacity="0.96" />
      <polygon points="178,108 124,132 94,260 162,172" fill="#ffffff" opacity="0.38" />
      <polygon points="178,108 162,172 198,176" fill="#a5f3fc" opacity="0.85" />
      <polyline points="124,132 178,108 198,176" stroke="#ffffff" strokeWidth="1.6" filter={`url(#ccEdgeGlow-${position})`} />

      {/* Front low faceted shards */}
      <polygon points="148,260 184,162 232,148 242,208 202,260" fill={`url(#ccViolet-${position})`} opacity="0.94" />
      <polygon points="232,148 184,162 214,206 242,208" fill="#f0abfc" opacity="0.68" />
      <polyline points="184,162 232,148 242,208" stroke="#fdf4ff" strokeWidth="1.5" filter={`url(#ccEdgeGlow-${position})`} />

      <polygon points="204,260 238,196 286,204 294,260" fill={`url(#ccSapphire-${position})`} opacity="0.92" />
      <polyline points="238,196 286,204 294,260" stroke="#7dd3fc" strokeWidth="1.4" filter={`url(#ccEdgeGlow-${position})`} />

      {/* Crisp glowing crystal tip sparkles */}
      <path d="M42 13L43.6 20.4L51 22L43.6 23.6L42 31L40.4 23.6L33 22L40.4 20.4Z" fill="#ffffff" filter={`url(#ccEdgeGlow-${position})`} />
      <path d="M118 44L119.4 50.6L126 52L119.4 53.4L118 60L116.6 53.4L110 52L116.6 50.6Z" fill="#fdf4ff" filter={`url(#ccEdgeGlow-${position})`} />
      <circle cx="178" cy="108" r="2.8" fill="#e0faff" filter={`url(#ccEdgeGlow-${position})`} />
      <circle cx="232" cy="148" r="2.2" fill="#f5d0fe" />
    </svg>
  );
};

export const CosmicBackground: React.FC<{ showTopCrystals?: boolean }> = ({
  showTopCrystals = false,
}) => {
  const stars = useMemo<Star[]>(() => {
    const list: Star[] = [];
    const tints = ['#ffffff', '#e0f7ff', '#d8b4fe', '#7dd3fc', '#f5d0fe'];
    for (let i = 0; i < 160; i++) {
      const s1 = ((i * 73 + 19) % 997) / 997;
      const s2 = ((i * 137 + 43) % 991) / 991;
      const s3 = ((i * 211 + 7) % 100) / 100;
      list.push({
        id: i,
        left: `${(s1 * 98.5 + 0.7).toFixed(2)}%`,
        top: `${(s2 * 74 + 0.8).toFixed(2)}%`,
        size: i % 15 === 0 ? 2.8 : i % 4 === 0 ? 1.9 : 1.1,
        opacity: 0.25 + s3 * 0.72,
        delay: `${(s3 * 4.2).toFixed(2)}s`,
        duration: `${(2.6 + s1 * 3.4).toFixed(2)}s`,
        tint: tints[i % tints.length],
        isCross: i % 19 === 0,
      });
    }
    return list;
  }, []);

  const rayOffsets = [-1150, -900, -680, -500, -350, -225, -120, -40, 40, 120, 225, 350, 500, 680, 900, 1150];
  const horizonRows = [12, 30, 56, 92, 140, 202, 278];

  return (
    <div className="cosmic-bg" aria-hidden="true">
      {/* Deep Space Galaxy & Diagonal Nebula Dust Layers */}
      <div className="cosmic-nebula cosmic-nebula--band" />
      <div className="cosmic-nebula cosmic-nebula--left" />
      <div className="cosmic-nebula cosmic-nebula--right" />
      <div className="cosmic-nebula cosmic-nebula--center" />

      {/* Crisp Multi-Scale Starfield */}
      <div className="cosmic-stars">
        {stars.map((star) => (
          <span
            key={star.id}
            className={`cosmic-star ${star.isCross ? 'cosmic-star--cross' : ''}`}
            style={{
              left: star.left,
              top: star.top,
              width: `${star.size}px`,
              height: `${star.size}px`,
              backgroundColor: star.tint,
              opacity: star.opacity,
              animationDelay: star.delay,
              animationDuration: star.duration,
            }}
          />
        ))}
      </div>

      {/* Reflective Dark Obsidian Perspective Floor */}
      <div className="cosmic-floor">
        <div className="cosmic-horizon-glow" />
        <svg
          className="cosmic-grid-svg"
          viewBox="0 0 1440 320"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="floorReflectGrad" x1="0" y1="0" x2="0" y2="320" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#071130" stopOpacity="0.95" />
              <stop offset="35%" stopColor="#04081d" stopOpacity="0.98" />
              <stop offset="100%" stopColor="#020410" stopOpacity="1" />
            </linearGradient>
            <linearGradient id="gridHorizGrad" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#a855f7" stopOpacity="0.14" />
              <stop offset="22%" stopColor="#c084fc" stopOpacity="0.72" />
              <stop offset="50%" stopColor="#38f6ff" stopOpacity="0.95" />
              <stop offset="78%" stopColor="#c084fc" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#a855f7" stopOpacity="0.14" />
            </linearGradient>
            <linearGradient id="gridFadeVert" x1="0" y1="0" x2="0" y2="320" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
              <stop offset="30%" stopColor="#ffffff" stopOpacity="0.78" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0.95" />
            </linearGradient>
            <mask id="gridVertMask">
              <rect width="1440" height="320" fill="url(#gridFadeVert)" />
            </mask>
          </defs>

          <rect width="1440" height="320" fill="url(#floorReflectGrad)" />

          {/* Floor specular reflection streaks */}
          <ellipse cx="720" cy="180" rx="340" ry="90" fill="rgba(56, 246, 255, 0.08)" />
          <ellipse cx="300" cy="240" rx="220" ry="70" fill="rgba(168, 85, 247, 0.07)" />
          <ellipse cx="1140" cy="240" rx="220" ry="70" fill="rgba(56, 246, 255, 0.07)" />

          <g mask="url(#gridVertMask)">
            {rayOffsets.map((offset, idx) => {
              const isInner = Math.abs(offset) <= 230;
              return (
                <line
                  key={`ray-${idx}`}
                  x1={720 + offset * 0.22}
                  y1={0}
                  x2={720 + offset * 1.45}
                  y2={320}
                  stroke={isInner ? 'rgba(56, 246, 255, 0.48)' : 'rgba(168, 85, 247, 0.42)'}
                  strokeWidth={isInner ? '1.35' : '1.15'}
                />
              );
            })}

            {horizonRows.map((y, idx) => (
              <line
                key={`row-${idx}`}
                x1={0}
                y1={y}
                x2={1440}
                y2={y}
                stroke="url(#gridHorizGrad)"
                strokeWidth={idx > 3 ? '1.45' : '1'}
                opacity={0.45 + idx * 0.08}
              />
            ))}
          </g>
        </svg>
        <div className="cosmic-floor-center-bloom" />
      </div>

      {/* Organic Multi-Faceted Corner Crystal Clusters */}
      <CornerCrystalCluster position="bottom-left" />
      <CornerCrystalCluster position="bottom-right" />

      {showTopCrystals && (
        <>
          <CornerCrystalCluster position="top-left" />
          <CornerCrystalCluster position="top-right" />
        </>
      )}
    </div>
  );
};
