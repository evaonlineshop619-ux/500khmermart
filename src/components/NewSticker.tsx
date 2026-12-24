import React from 'react';

interface NewStickerProps {
  className?: string;
  animated?: boolean;
}

// Smooth scalloped red seal badge path with 14 soft sinusoidal waves
const SCALLOPED_SEAL_PATH = (() => {
  const cx = 110;
  const cy = 110;
  const baseRadius = 89;
  const amplitude = 5.5;
  const lobes = 14;
  const phaseOffset = -Math.PI / 2 - (16 * Math.PI) / 180;
  const samples = 280;

  let d = '';
  for (let i = 0; i < samples; i += 1) {
    const theta = (i / samples) * Math.PI * 2;
    const r = baseRadius + amplitude * Math.cos(lobes * (theta - phaseOffset));
    const x = cx + Math.cos(theta) * r;
    const y = cy + Math.sin(theta) * r;
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)} `;
  }
  return `${d}Z`;
})();

export const NewSticker: React.FC<NewStickerProps> = ({
  className = 'w-24 h-auto',
  animated = true,
}) => {
  return (
    <div
      className={`pointer-events-none select-none inline-flex items-center justify-center ${
        animated ? 'animate-new-sticker' : ''
      } ${className}`}
      role="img"
      aria-label="ថ្មី!!"
    >
      <svg
        viewBox="0 0 220 220"
        className="w-full h-full drop-shadow-[0_10px_18px_rgba(0,0,0,0.32)] overflow-visible"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="newSealRedGrad" x1="25%" y1="10%" x2="75%" y2="92%">
            <stop offset="0%" stopColor="#FA3C36" />
            <stop offset="38%" stopColor="#EB1D1F" />
            <stop offset="75%" stopColor="#CE0E10" />
            <stop offset="100%" stopColor="#AC0000" />
          </linearGradient>
        </defs>

        {/* Smooth red scalloped seal body */}
        <path d={SCALLOPED_SEAL_PATH} fill="url(#newSealRedGrad)" />

        {/* Slightly tilted bold white Khmer "ថ្មី!!" typography */}
        <g transform="rotate(-16 110 110)">
          <text
            x="110"
            y="124"
            textAnchor="middle"
            fontFamily="'Noto Sans Khmer', sans-serif"
            fontWeight="900"
            fontSize="58"
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth="1.2"
            strokeLinejoin="round"
          >
            ថ្មី!!
          </text>
        </g>
      </svg>
    </div>
  );
};
