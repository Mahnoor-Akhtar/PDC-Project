import React from 'react';
import './CrystalCore.css';

export const CrystalCore: React.FC = () => {
  return (
    <div className="crystal-stage" aria-hidden="true">
      {/* Controlled back aura behind crystal */}
      <div className="crystal-aura-outer" />
      <div className="crystal-aura-inner" />

      {/* Circular cyber pedestal */}
      <div className="crystal-pedestal">
        <div className="pedestal-ring pedestal-ring--outer" />
        <div className="pedestal-ring pedestal-ring--mid" />
        <div className="pedestal-disc" />
        <div className="pedestal-core-flare" />
      </div>

      {/* Sharp Faceted Multi-Prism Crystal Cluster */}
      <svg
        className="crystal-svg"
        viewBox="0 0 460 390"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="facetIce" x1="0.1" y1="0" x2="0.9" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="35%" stopColor="#a5f3fc" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>

          <linearGradient id="facetCyan" x1="0" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor="#67e8f9" />
            <stop offset="55%" stopColor="#2563eb" />
            <stop offset="100%" stopColor="#1e1b4b" />
          </linearGradient>

          <linearGradient id="facetSapphire" x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#1d4ed8" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#090d28" stopOpacity="0.96" />
          </linearGradient>

          <linearGradient id="facetViolet" x1="0.1" y1="0" x2="0.9" y2="1">
            <stop offset="0%" stopColor="#e879f9" stopOpacity="0.92" />
            <stop offset="48%" stopColor="#7c3aed" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.96" />
          </linearGradient>

          <linearGradient id="facetMagenta" x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor="#fdf4ff" />
            <stop offset="32%" stopColor="#f43fff" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#4c1d95" stopOpacity="0.95" />
          </linearGradient>

          <linearGradient id="refractSlice" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.72" />
            <stop offset="45%" stopColor="#38f6ff" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#e879f9" stopOpacity="0.12" />
          </linearGradient>

          <linearGradient id="orbitGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#c084fc" stopOpacity="0.15" />
            <stop offset="30%" stopColor="#38f6ff" stopOpacity="0.95" />
            <stop offset="70%" stopColor="#f43fff" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#38f6ff" stopOpacity="0.15" />
          </linearGradient>

          <radialGradient id="baseFlare" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
            <stop offset="28%" stopColor="#a5f3fc" stopOpacity="0.92" />
            <stop offset="65%" stopColor="#c084fc" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Back orbital ring */}
        <ellipse
          cx="230"
          cy="208"
          rx="184"
          ry="58"
          transform="rotate(-14 230 208)"
          stroke="url(#orbitGrad)"
          strokeWidth="1.5"
          strokeDasharray="340 160"
          opacity="0.78"
        />

        {/* Far-left sharp crystal spire */}
        <g>
          <polygon points="168,316 74,226 92,182 142,208 190,312" fill="url(#facetSapphire)" />
          <polygon points="92,182 74,226 168,316 118,228" fill="url(#facetIce)" opacity="0.85" />
          <polygon points="92,182 118,228 142,208" fill="#ffffff" opacity="0.88" />
          <polygon points="118,228 142,208 190,312 168,316" fill="url(#facetViolet)" opacity="0.65" />
          <polyline points="74,226 92,182 142,208" stroke="#e0faff" strokeWidth="1.3" />
          <line x1="92" y1="182" x2="168" y2="316" stroke="rgba(255,255,255,0.6)" strokeWidth="1" />
        </g>

        {/* Far-right sharp crystal spire */}
        <g>
          <polygon points="270,314 318,216 372,190 386,236 292,318" fill="url(#facetViolet)" />
          <polygon points="372,190 386,236 292,318 342,238" fill="url(#facetCyan)" opacity="0.82" />
          <polygon points="372,190 342,238 318,216" fill="#e9d5ff" opacity="0.82" />
          <polyline points="318,216 372,190 386,236" stroke="#f5d0fe" strokeWidth="1.3" />
          <line x1="372" y1="190" x2="292" y2="318" stroke="rgba(255,255,255,0.55)" strokeWidth="1" />
        </g>

        {/* Secondary left spire */}
        <g>
          <polygon points="154,308 106,166 132,114 182,158 196,304" fill="url(#facetCyan)" />
          <polygon points="132,114 106,166 154,308 148,176" fill="url(#facetIce)" />
          <polygon points="132,114 148,176 182,158" fill="#ffffff" opacity="0.92" />
          <polygon points="148,176 182,158 196,304 154,308" fill="url(#facetSapphire)" opacity="0.78" />
          <polygon points="140,148 166,184 162,256 144,218" fill="url(#refractSlice)" />
          <polyline points="106,166 132,114 182,158" stroke="#ffffff" strokeWidth="1.4" />
          <line x1="132" y1="114" x2="154" y2="308" stroke="rgba(255,255,255,0.65)" strokeWidth="1" />
        </g>

        {/* Secondary right spire */}
        <g>
          <polygon points="272,306 280,156 328,116 354,170 308,308" fill="url(#facetMagenta)" />
          <polygon points="328,116 280,156 272,306 312,182" fill="url(#facetCyan)" opacity="0.88" />
          <polygon points="328,116 312,182 354,170" fill="#fdf4ff" opacity="0.88" />
          <polygon points="312,182 354,170 308,308 272,306" fill="url(#facetViolet)" opacity="0.84" />
          <polygon points="318,144 334,192 296,264 294,205" fill="url(#refractSlice)" opacity="0.7" />
          <polyline points="280,156 328,116 354,170" stroke="#f5d0fe" strokeWidth="1.4" />
          <line x1="328" y1="116" x2="308" y2="308" stroke="rgba(255,255,255,0.6)" strokeWidth="1" />
        </g>

        {/* Tall inner-left crystal */}
        <g>
          <polygon points="184,316 150,124 184,74 220,120 222,316" fill="url(#facetCyan)" />
          <polygon points="184,74 150,124 184,316 186,144" fill="url(#facetIce)" />
          <polygon points="184,74 186,144 220,120" fill="#ffffff" opacity="0.92" />
          <polygon points="186,144 220,120 222,316 184,316" fill="url(#facetViolet)" opacity="0.72" />
          <polygon points="168,144 196,158 192,262 174,230" fill="url(#refractSlice)" />
          <polyline points="150,124 184,74 220,120" stroke="#ffffff" strokeWidth="1.5" />
          <line x1="184" y1="74" x2="186" y2="314" stroke="#e0faff" strokeWidth="1.1" />
        </g>

        {/* Tall inner-right crystal */}
        <g>
          <polygon points="238,316 242,118 278,72 310,126 274,316" fill="url(#facetViolet)" />
          <polygon points="278,72 242,118 238,316 274,146" fill="url(#facetCyan)" opacity="0.9" />
          <polygon points="278,72 274,146 310,126" fill="#f5d0fe" opacity="0.92" />
          <polygon points="274,146 310,126 274,316 238,316" fill="url(#facetMagenta)" opacity="0.65" />
          <polygon points="262,144 288,164 268,266 254,224" fill="url(#refractSlice)" opacity="0.72" />
          <polyline points="242,118 278,72 310,126" stroke="#f5d0fe" strokeWidth="1.5" />
          <line x1="278" y1="72" x2="274" y2="314" stroke="#e9d5ff" strokeWidth="1.1" />
        </g>

        {/* Dominant Central Faceted Crown Crystal */}
        <g>
          <polygon points="200,320 180,112 230,34 280,112 260,320" fill="url(#facetCyan)" />
          {/* Left brightly lit bevel */}
          <polygon points="230,34 180,112 200,320 228,136" fill="url(#facetIce)" />
          {/* Top-left bright crown face */}
          <polygon points="230,34 180,112 228,136" fill="#ffffff" opacity="0.95" />
          {/* Top-right translucent aqua bevel */}
          <polygon points="230,34 228,136 280,112" fill="#a5f3fc" opacity="0.88" />
          {/* Right deeper violet/magenta refraction facet */}
          <polygon points="228,136 280,112 260,320 200,320" fill="url(#facetViolet)" opacity="0.86" />
          {/* Internal prism refraction diamond slice */}
          <polygon points="228,136 254,205 230,316 204,214" fill="url(#refractSlice)" />
          <polygon points="206,126 228,136 218,225 196,195" fill="rgba(255,255,255,0.28)" />
          <polygon points="252,130 272,118 258,248 242,208" fill="rgba(244,63,255,0.32)" />
          {/* Crisp crystal edge highlights */}
          <polyline points="180,112 230,34 280,112" stroke="#ffffff" strokeWidth="1.8" />
          <polyline points="180,112 228,136 280,112" stroke="rgba(255,255,255,0.8)" strokeWidth="1.2" />
          <line x1="230" y1="34" x2="228" y2="136" stroke="#ffffff" strokeWidth="1.5" />
          <line x1="228" y1="136" x2="230" y2="318" stroke="#e0faff" strokeWidth="1.3" />
          <line x1="180" y1="112" x2="200" y2="320" stroke="#67e8f9" strokeWidth="1.2" />
          <line x1="280" y1="112" x2="260" y2="320" stroke="#e879f9" strokeWidth="1.2" />
        </g>

        {/* Front overlapping jewel shards for 3D depth */}
        <g>
          <polygon points="174,320 128,244 156,210 198,248 206,320" fill="url(#facetIce)" opacity="0.94" />
          <polygon points="156,210 128,244 174,320 165,252" fill="#ffffff" opacity="0.82" />
          <polyline points="128,244 156,210 198,248" stroke="#ffffff" strokeWidth="1.3" />

          <polygon points="252,320 256,236 294,202 322,246 284,320" fill="url(#facetMagenta)" opacity="0.94" />
          <polygon points="294,202 256,236 252,320 288,252" fill="url(#facetCyan)" opacity="0.72" />
          <polyline points="256,236 294,202 322,246" stroke="#f5d0fe" strokeWidth="1.3" />

          <polygon points="212,322 204,250 230,206 256,250 246,322" fill="url(#facetIce)" />
          <polygon points="230,206 204,250 230,276 256,250" fill="#ffffff" opacity="0.9" />
          <polyline points="204,250 230,206 256,250" stroke="#ffffff" strokeWidth="1.4" />
        </g>

        {/* Front orbital ring sweeping in front of crystal */}
        <path
          d="M 52 242 C 92 296, 368 266, 408 180"
          stroke="url(#orbitGrad)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Crisp 4-point light flares at crystal crown & orbit */}
        <g fill="#ffffff">
          <path d="M230 24L232 32L240 34L232 36L230 44L228 36L220 34L228 32Z" />
          <path d="M348 138L349.5 143.5L355 145L349.5 146.5L348 152L346.5 146.5L341 145L346.5 143.5Z" fill="#a5f3fc" />
          <path d="M96 245L97.5 250.5L103 252L97.5 253.5L96 259L94.5 253.5L89 252L94.5 250.5Z" />
          <circle cx="132" cy="114" r="2.2" fill="#e0faff" />
          <circle cx="328" cy="116" r="2.2" fill="#f5d0fe" />
        </g>

        {/* Floating faceted mini crystal shards */}
        <g className="floating-shard floating-shard--1">
          <polygon points="72,172 84,148 96,172 84,190" fill="url(#facetIce)" stroke="#ffffff" strokeWidth="1" />
          <line x1="84" y1="148" x2="84" y2="190" stroke="#ffffff" strokeWidth="0.8" />
        </g>
        <g className="floating-shard floating-shard--2">
          <polygon points="92,274 103,252 115,274 103,292" fill="url(#facetCyan)" stroke="#7dd3fc" strokeWidth="1" />
        </g>
        <g className="floating-shard floating-shard--3">
          <polygon points="366,146 376,126 386,146 376,162" fill="url(#facetMagenta)" stroke="#f5d0fe" strokeWidth="1" />
        </g>
        <g className="floating-shard floating-shard--4">
          <polygon points="338,186 347,168 356,186 347,200" fill="url(#facetIce)" stroke="#bae6fd" strokeWidth="1" />
        </g>
        <g className="floating-shard floating-shard--5">
          <polygon points="354,270 365,248 377,270 365,290" fill="url(#facetViolet)" stroke="#e9d5ff" strokeWidth="1" />
        </g>

        {/* Base energy core flare */}
        <ellipse cx="230" cy="316" rx="72" ry="22" fill="url(#baseFlare)" />
      </svg>
    </div>
  );
};
