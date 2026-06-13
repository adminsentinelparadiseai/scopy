import React from "react";

interface LogoProps {
  className?: string;
  size?: number;
  showText?: boolean;
}

export default function Logo({ className = "", size = 48, showText = false }: LogoProps) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 200 200"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 select-none drop-shadow-[0_6px_16px_rgba(0,0,0,0.5)] transition-transform hover:scale-105 duration-300"
      >
        <defs>
          {/* Official Sentinel Paradise Branding Gradients */}
          {/* Deep Sunburst Gold Gradient */}
          <radialGradient id="goldGradient" cx="50%" cy="50%" r="50%" fx="30%" fy="30%">
            <stop offset="0%" stopColor="#FFF2A3" />
            <stop offset="35%" stopColor="#E5C158" />
            <stop offset="70%" stopColor="#C59B27" />
            <stop offset="100%" stopColor="#8A6615" />
          </radialGradient>

          {/* Platinum / Metallic Silver for Wings */}
          <linearGradient id="metalWing" x1="0%" y1="0%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="25%" stopColor="#E2E8F0" />
            <stop offset="50%" stopColor="#94A3B8" />
            <stop offset="75%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>

          {/* Official Rich Navy Depth */}
          <radialGradient id="navyRing" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#1E3A60" />
            <stop offset="60%" stopColor="#122644" />
            <stop offset="100%" stopColor="#0B172E" />
          </radialGradient>

          {/* Golden Shield Border */}
          <linearGradient id="shieldBorder" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFF" stopOpacity="0.8" />
            <stop offset="30%" stopColor="#E5C158" />
            <stop offset="100%" stopColor="#8A6615" />
          </linearGradient>

          {/* Arched Text Path - Top Half (Centered perfectly) */}
          <path
            id="textPathTop"
            d="M 24 100 A 76 76 0 0 1 176 100"
            fill="none"
          />

          {/* Arched Text Path - Bottom Half (Inverted so characters are upright) */}
          <path
            id="textPathBottom"
            d="M 176 100 A 76 76 0 0 1 24 100"
            fill="none"
          />
        </defs>

        {/* 1. OUTERMOST GOLD BORDER RIM */}
        <circle cx="100" cy="100" r="92" fill="url(#navyRing)" stroke="#C59B27" strokeWidth="3" />
        <circle cx="100" cy="100" r="88" fill="none" stroke="#E5C158" strokeWidth="1" strokeDasharray="2 2" />

        {/* 2. INNER GOLD SEPARATOR LIMITS */}
        <circle cx="100" cy="100" r="66" fill="url(#goldGradient)" stroke="#8A6615" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="62" fill="#09101D" stroke="#E5C158" strokeWidth="0.75" />

        {/* 3. EXPERTLY CURVED TYPOGRAPHY COHESIVE WITH MODERN BRANDING */}
        <text className="font-sans font-black uppercase tracking-[0.08em]" style={{ letterSpacing: "0.06em" }}>
          <textPath href="#textPathTop" startOffset="50%" textAnchor="middle" fill="#FFFFFF" fontSize="13.5" fontWeight="900">
            SENTINEL PARADISE
          </textPath>
        </text>

        <text className="font-sans font-black uppercase tracking-[0.06em]" style={{ letterSpacing: "0.04em" }}>
          <textPath href="#textPathBottom" startOffset="50%" textAnchor="middle" fill="#E2E8F0" fontSize="10.5" fontWeight="900">
             SECURITY & LEISURE 
          </textPath>
        </text>

        {/* 4. AVIATOR WINGS (OUTSTRETCHED BEYOND CIRCLE COHESIVE WITH EMBLEM) */}
        {/* Left Wing */}
        <g id="crest-left-wing" fill="url(#metalWing)" stroke="#122644" strokeWidth="0.5">
          {/* Main top bar of wing */}
          <path d="M 66 94 C 40 91, 18 90, 8 92 C 16 97, 44 102, 66 98 Z" />
          {/* Middle tier feathers */}
          <path d="M 64 97 C 38 100, 22 103, 14 106 C 24 109, 44 109, 64 101 Z" />
          <path d="M 62 101 C 42 105, 28 111, 22 115 C 30 116, 48 114, 62 105 Z" />
          {/* Bottom tier accent feathers */}
          <path d="M 60 104 C 46 110, 36 118, 32 122 C 38 122, 50 117, 60 108 Z" />
        </g>

        {/* Right Wing */}
        <g id="crest-right-wing" fill="url(#metalWing)" stroke="#122644" strokeWidth="0.5">
          {/* Main top bar of wing */}
          <path d="M 134 94 C 160 91, 182 90, 192 92 C 184 97, 156 102, 134 98 Z" />
          {/* Middle tier feathers */}
          <path d="M 136 97 C 162 100, 178 103, 186 106 C 176 109, 156 109, 136 101 Z" />
          <path d="M 138 101 C 158 105, 172 111, 178 115 C 170 116, 152 114, 138 105 Z" />
          {/* Bottom tier accent feathers */}
          <path d="M 140 104 C 154 110, 164 118, 168 122 C 162 122, 150 117, 140 108 Z" />
        </g>

        {/* 5. TROPICAL SHIELD OF HONOR (CENTRAL EMBLEM) */}
        <g id="crest-shield" className="drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]">
          {/* Shield Outer Gold Bevel Rim */}
          <path
            d="M 100 64 L 128 70 C 128 97, 120 118, 100 128 C 80 118, 72 97, 72 70 Z"
            fill="url(#goldGradient)"
            stroke="url(#shieldBorder)"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {/* Shield Dark Blue Inner Core */}
          <path
            d="M 100 68 L 124 73 C 124 94, 117 114, 100 123 C 83 114, 76 94, 76 73 Z"
            fill="#09101D"
            stroke="#C59B27"
            strokeWidth="1"
          />

          {/* Shield Artwork Clip (Limits elements cleanly to inside the shield) */}
          <g id="shield-inner-artwork" clipPath="url(#shieldCrestClip)">
            <clipPath id="shieldCrestClip">
              <path d="M 100 68 L 124 73 C 124 94, 117 114, 100 123 C 83 114, 76 94, 76 73 Z" />
            </clipPath>

            {/* Glowing Tropical Yellow Sun */}
            <circle cx="106" cy="102" r="14" fill="#FFF2A3" />
            
            {/* Soft Ocean Horizon Waves */}
            <path d="M 70 106 Q 100 100, 130 106 L 130 130 L 70 130 Z" fill="#C59B27" opacity="0.3" />
            <path d="M 70 109 Q 100 105, 130 109 L 130 130 L 70 130 Z" fill="#E5C158" />

            {/* Double palm tree reflection line */}
            <line x1="70" y1="110" x2="130" y2="110" stroke="#8A6615" strokeWidth="1" />

            {/* Pristine Black Handcrafted Silhouette of the Palm Tree */}
            <g id="palm-tree-crest">
              {/* Slender bending trunk */}
              <path
                d="M 91 118 C 91 106, 88 96, 85 91 C 86.5 91, 87.5 91.5, 88 91 C 91 97, 94 107, 95 118 Z"
                fill="#09101D"
              />
              {/* Palm Fronds / Leaves radiating beautifully */}
              {/* Leftward drooping leaves */}
              <path d="M 85 91 Q 72 90, 68 95" stroke="#09101D" strokeWidth="1.5" strokeLinecap="round" fill="none" />
              <path d="M 85 91 Q 73 85, 71 82" stroke="#09101D" strokeWidth="1.5" strokeLinecap="round" fill="none" />
              <path d="M 85 91 Q 81 81, 82 76" stroke="#09101D" strokeWidth="1.5" strokeLinecap="round" fill="none" />
              {/* Rightward drooping leaves */}
              <path d="M 85 91 Q 92 82, 98 78" stroke="#09101D" strokeWidth="1.5" strokeLinecap="round" fill="none" />
              <path d="M 85 91 Q 97 87, 102 91" stroke="#09101D" strokeWidth="1.5" strokeLinecap="round" fill="none" />
              <path d="M 85 91 Q 95 94, 98 100" stroke="#09101D" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            </g>
          </g>
        </g>
      </svg>
      {showText && (
        <div className="flex flex-col">
          <span className="text-xl font-black tracking-tight text-white leading-none">
            SENTINEL PARADISE
          </span>
          <span className="text-[9px] font-black tracking-widest text-[#D4AF37] uppercase mt-1 leading-none font-mono">
            SECURITY & LEISURE
          </span>
        </div>
      )}
    </div>
  );
}
