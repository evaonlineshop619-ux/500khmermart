import React from 'react';

interface ChristmasFrameProps {
  animated?: boolean;
  compact?: boolean;
}

const FAIRY_LIGHTS = [
  { left: '12%', color: '#FFE066', delay: '0s', drop: '4px' },
  { left: '20%', color: '#FF4D4F', delay: '0.6s', drop: '10px' },
  { left: '28%', color: '#6EE7B7', delay: '1.2s', drop: '6px' },
  { left: '36%', color: '#FFE066', delay: '0.3s', drop: '12px' },
  { left: '44%', color: '#FFF4CC', delay: '1.5s', drop: '5px' },
  { left: '52%', color: '#FF4D4F', delay: '0.9s', drop: '11px' },
  { left: '60%', color: '#FFE066', delay: '0.2s', drop: '6px' },
  { left: '68%', color: '#6EE7B7', delay: '1.1s', drop: '12px' },
  { left: '76%', color: '#FFF4CC', delay: '0.5s', drop: '5px' },
  { left: '84%', color: '#FF4D4F', delay: '1.4s', drop: '10px' },
];

interface FlakeSpec {
  left: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
  topOffset?: string;
}

const SNOWFLAKES_FULL: FlakeSpec[] = [
  { left: '3%', size: 42, duration: '9.5s', delay: '-1.2s', opacity: 0.96 },
  { left: '8%', size: 28, duration: '12.5s', delay: '-6.0s', opacity: 0.9 },
  { left: '14%', size: 48, duration: '11.0s', delay: '-3.4s', opacity: 0.96 },
  { left: '19%', size: 24, duration: '14.0s', delay: '-9.1s', opacity: 0.85 },
  { left: '25%', size: 36, duration: '10.5s', delay: '-5.2s', opacity: 0.92 },
  { left: '31%', size: 26, duration: '13.2s', delay: '-2.1s', opacity: 0.86 },
  { left: '37%', size: 40, duration: '11.8s', delay: '-7.8s', opacity: 0.9 },
  { left: '43%', size: 28, duration: '14.5s', delay: '-4.3s', opacity: 0.84 },
  { left: '50%', size: 44, duration: '10.2s', delay: '-8.6s', opacity: 0.92 },
  { left: '56%', size: 26, duration: '13.6s', delay: '-1.8s', opacity: 0.85 },
  { left: '62%', size: 38, duration: '11.4s', delay: '-6.7s', opacity: 0.9 },
  { left: '68%', size: 30, duration: '12.8s', delay: '-3.9s', opacity: 0.88 },
  { left: '74%', size: 46, duration: '10.0s', delay: '-0.8s', opacity: 0.96 },
  { left: '80%', size: 28, duration: '13.8s', delay: '-5.5s', opacity: 0.9 },
  { left: '85%', size: 44, duration: '11.2s', delay: '-9.4s', opacity: 0.96 },
  { left: '90%', size: 32, duration: '12.2s', delay: '-2.9s', opacity: 0.92 },
  { left: '94%', size: 40, duration: '9.8s', delay: '-7.1s', opacity: 0.95 },
  { left: '11%', size: 34, duration: '13.0s', delay: '-10.5s', opacity: 0.92 },
  { left: '71%', size: 34, duration: '11.9s', delay: '-11.0s', opacity: 0.92 },
  { left: '88%', size: 24, duration: '14.2s', delay: '-4.7s', opacity: 0.88 },
];

const SNOWFLAKES_COMPACT: FlakeSpec[] = [
  { left: '6%', size: 20, duration: '7.5s', delay: '-1.0s', opacity: 0.95, topOffset: '18%' },
  { left: '18%', size: 15, duration: '9.0s', delay: '-4.2s', opacity: 0.88, topOffset: '55%' },
  { left: '32%', size: 18, duration: '8.2s', delay: '-2.6s', opacity: 0.9, topOffset: '30%' },
  { left: '48%', size: 22, duration: '7.8s', delay: '-5.1s', opacity: 0.92, topOffset: '14%' },
  { left: '64%', size: 16, duration: '8.8s', delay: '-3.0s', opacity: 0.88, topOffset: '48%' },
  { left: '78%', size: 20, duration: '7.2s', delay: '-1.8s', opacity: 0.95, topOffset: '24%' },
  { left: '90%', size: 16, duration: '8.6s', delay: '-4.8s', opacity: 0.92, topOffset: '62%' },
  { left: '40%', size: 14, duration: '9.4s', delay: '-6.2s', opacity: 0.85, topOffset: '70%' },
];

const CrystalSnowflake: React.FC<{ className?: string; style?: React.CSSProperties }> = ({
  className,
  style,
}) => (
  <svg
    viewBox="0 0 64 64"
    className={className}
    style={style}
    aria-hidden="true"
  >
    <g
      stroke="#FFFFFF"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      {/* 6 main crystal arms */}
      {[0, 60, 120, 180, 240, 300].map((angle) => (
        <g key={angle} transform={`rotate(${angle} 32 32)`}>
          <line x1="32" y1="32" x2="32" y2="5" strokeWidth="3.2" />
          {/* Outer V branch */}
          <polyline points="24,14 32,20 40,14" strokeWidth="2.5" />
          {/* Inner V branch */}
          <polyline points="22,23 32,28 42,23" strokeWidth="2.2" />
          {/* Tip diamond dot */}
          <circle cx="32" cy="5.5" r="2.2" fill="#FFFFFF" stroke="none" />
        </g>
      ))}
    </g>
    {/* Crisp icy blue-white outline glow center */}
    <circle cx="32" cy="32" r="5" fill="#E6F6FF" stroke="#FFFFFF" strokeWidth="1.6" />
  </svg>
);

const PineCorner: React.FC<{ variant: 'tl' | 'tr'; compact: boolean }> = ({
  variant,
  compact,
}) => {
  const sizeClass = compact ? 'w-14 h-14' : 'w-24 h-24 md:w-36 md:h-36 lg:w-44 lg:h-44';
  const positionClass =
    variant === 'tl' ? 'top-0 left-0' : 'top-0 right-0 -scale-x-100';

  const ornamentColor = variant === 'tl' ? '#D71920' : '#F4C44E';

  return (
    <svg
      viewBox="0 0 180 180"
      className={`absolute pointer-events-none select-none ${sizeClass} ${positionClass} drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`xmasGold-${variant}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF0A8" />
          <stop offset="50%" stopColor="#E6B43C" />
          <stop offset="100%" stopColor="#A97414" />
        </linearGradient>
        <radialGradient id={`xmasBerry-${variant}`} cx="35%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FF6B6B" />
          <stop offset="55%" stopColor="#D71920" />
          <stop offset="100%" stopColor="#7C0A0E" />
        </radialGradient>
        <linearGradient id={`xmasPine-${variant}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#2A8C50" />
          <stop offset="60%" stopColor="#145A32" />
          <stop offset="100%" stopColor="#09361E" />
        </linearGradient>
      </defs>

      <path
        d="M10,130 L10,18 Q10,10 18,10 L130,10"
        fill="none"
        stroke={`url(#xmasGold-${variant})`}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M0,0 C28,12 66,8 106,18 C72,30 42,26 16,32 Z"
        fill={`url(#xmasPine-${variant})`}
      />
      <path
        d="M0,0 C12,28 8,66 18,106 C30,72 26,42 32,16 Z"
        fill={`url(#xmasPine-${variant})`}
      />
      <path
        d="M2,2 C36,20 72,28 92,48 C62,48 38,38 14,32 Z"
        fill="#1E7A44"
        opacity="0.92"
      />
      <path
        d="M2,2 C20,36 28,72 48,92 C48,62 38,38 32,14 Z"
        fill="#1E7A44"
        opacity="0.92"
      />
      {/* Holly berries */}
      <circle cx="28" cy="28" r="7.5" fill={`url(#xmasBerry-${variant})`} />
      <circle cx="40" cy="22" r="6" fill={`url(#xmasBerry-${variant})`} />
      <circle cx="22" cy="40" r="6" fill={`url(#xmasBerry-${variant})`} />
      <circle cx="25.5" cy="25.5" r="2" fill="#FFFFFF" opacity="0.75" />
      <circle cx="38" cy="20" r="1.6" fill="#FFFFFF" opacity="0.75" />
      <circle cx="20" cy="38" r="1.6" fill="#FFFFFF" opacity="0.75" />
      {/* Hanging ornament */}
      <g>
        <line
          x1="82"
          y1="14"
          x2="82"
          y2="34"
          stroke={`url(#xmasGold-${variant})`}
          strokeWidth="1.5"
        />
        <rect
          x="78.5"
          y="31"
          width="7"
          height="4.5"
          rx="1"
          fill={`url(#xmasGold-${variant})`}
        />
        <circle
          cx="82"
          cy="45"
          r="10"
          fill={ornamentColor}
          stroke={`url(#xmasGold-${variant})`}
          strokeWidth="1.4"
        />
        <circle cx="79" cy="42" r="2.8" fill="#FFFFFF" opacity="0.7" />
      </g>
    </svg>
  );
};

const ChristmasTree: React.FC<{
  idSuffix: string;
  animated: boolean;
  className?: string;
}> = ({ idSuffix, animated, className }) => (
  <svg
    viewBox="0 0 180 230"
    className={`pointer-events-none select-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.5)] ${className ?? ''}`}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id={`treeGreen-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#34A85E" />
        <stop offset="52%" stopColor="#176B3A" />
        <stop offset="100%" stopColor="#0A3A20" />
      </linearGradient>
      <linearGradient id={`treeSnow-${idSuffix}`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="100%" stopColor="#D8F0FF" />
      </linearGradient>
      <linearGradient id={`treeStar-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FFF7B8" />
        <stop offset="55%" stopColor="#FFD23F" />
        <stop offset="100%" stopColor="#D9900B" />
      </linearGradient>
      <linearGradient id={`treeTrunk-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#4A2A15" />
        <stop offset="50%" stopColor="#7A4824" />
        <stop offset="100%" stopColor="#3B1E0D" />
      </linearGradient>
    </defs>

    {/* Snow mound base */}
    <ellipse cx="90" cy="218" rx="70" ry="11" fill={`url(#treeSnow-${idSuffix})`} opacity="0.96" />

    {/* Trunk */}
    <rect x="78" y="186" width="24" height="32" rx="3" fill={`url(#treeTrunk-${idSuffix})`} />

    {/* Tier 4 (bottom widest boughs) */}
    <path
      d="M90,118 L20,188 Q52,196 90,186 Q128,196 160,188 Z"
      fill={`url(#treeGreen-${idSuffix})`}
    />
    <path
      d="M22,188 Q36,184 52,190 Q70,184 90,188 Q110,184 128,190 Q144,184 158,188 Q144,194 128,193 Q110,192 90,191 Q70,192 52,193 Q36,194 22,188 Z"
      fill={`url(#treeSnow-${idSuffix})`}
    />

    {/* Tier 3 */}
    <path
      d="M90,86 L30,152 Q58,160 90,150 Q122,160 150,152 Z"
      fill={`url(#treeGreen-${idSuffix})`}
    />
    <path
      d="M32,152 Q48,147 64,154 Q78,149 90,152 Q104,149 116,154 Q134,147 148,152 Q132,157 116,157 Q98,156 90,155 Q76,156 64,157 Q48,157 32,152 Z"
      fill={`url(#treeSnow-${idSuffix})`}
    />

    {/* Tier 2 */}
    <path
      d="M90,56 L42,116 Q66,123 90,114 Q114,123 138,116 Z"
      fill={`url(#treeGreen-${idSuffix})`}
    />
    <path
      d="M44,116 Q60,111 76,118 Q90,112 104,118 Q120,111 136,116 Q120,122 104,121 Q90,119 76,121 Q60,122 44,116 Z"
      fill={`url(#treeSnow-${idSuffix})`}
    />

    {/* Tier 1 (top cone) */}
    <path
      d="M90,26 L56,82 Q74,88 90,80 Q106,88 124,82 Z"
      fill={`url(#treeGreen-${idSuffix})`}
    />
    <path
      d="M58,82 Q72,77 90,82 Q108,77 122,82 Q108,87 90,86 Q72,87 58,82 Z"
      fill={`url(#treeSnow-${idSuffix})`}
    />

    {/* Draped golden tinsel garland */}
    <g fill="none" stroke="#FFE066" strokeWidth="2.8" strokeLinecap="round" opacity="0.92">
      <path d="M64,70 Q90,82 116,68" />
      <path d="M48,106 Q90,126 132,102" />
      <path d="M36,142 Q90,166 144,136" />
      <path d="M28,176 Q90,202 152,172" />
    </g>

    {/* Colorful baubles / ornaments */}
    {[
      { cx: 82, cy: 62, r: 5.5, fill: '#E61E2A' },
      { cx: 102, cy: 70, r: 5, fill: '#FFD23F' },
      { cx: 68, cy: 96, r: 6.5, fill: '#FFD23F' },
      { cx: 94, cy: 104, r: 6.5, fill: '#E61E2A' },
      { cx: 118, cy: 98, r: 5.5, fill: '#38BDF8' },
      { cx: 56, cy: 132, r: 7, fill: '#E61E2A' },
      { cx: 82, cy: 138, r: 6, fill: '#38BDF8' },
      { cx: 108, cy: 134, r: 7, fill: '#FFD23F' },
      { cx: 130, cy: 138, r: 6, fill: '#E61E2A' },
      { cx: 44, cy: 170, r: 7.5, fill: '#FFD23F' },
      { cx: 74, cy: 168, r: 7, fill: '#E61E2A' },
      { cx: 100, cy: 176, r: 6.5, fill: '#38BDF8' },
      { cx: 124, cy: 166, r: 7.5, fill: '#E61E2A' },
      { cx: 142, cy: 174, r: 6.5, fill: '#FFD23F' },
    ].map((b, i) => (
      <g key={i}>
        <circle cx={b.cx} cy={b.cy} r={b.r} fill={b.fill} stroke="#FFFFFF" strokeWidth="0.6" strokeOpacity="0.4" />
        <circle cx={b.cx - b.r * 0.3} cy={b.cy - b.r * 0.3} r={b.r * 0.28} fill="#FFFFFF" opacity="0.82" />
      </g>
    ))}

    {/* Twinkling warm fairy bulbs */}
    {[
      { cx: 94, cy: 52, color: '#FFF4CC', delay: '0s' },
      { cx: 60, cy: 112, color: '#FFE066', delay: '0.5s' },
      { cx: 110, cy: 116, color: '#FF6B6B', delay: '1.1s' },
      { cx: 66, cy: 152, color: '#FFE066', delay: '0.8s' },
      { cx: 118, cy: 150, color: '#6EE7B7', delay: '0.3s' },
      { cx: 56, cy: 184, color: '#FFF4CC', delay: '1.4s' },
      { cx: 132, cy: 182, color: '#FFE066', delay: '0.6s' },
    ].map((l, i) => (
      <circle
        key={i}
        cx={l.cx}
        cy={l.cy}
        r="3.2"
        fill={l.color}
        className={animated ? 'animate-xmas-twinkle' : undefined}
        style={{ animationDelay: l.delay }}
      />
    ))}

    {/* Glowing golden star topper */}
    <path
      d="M90,4 L95.8,16.5 L109.5,18.2 L99.4,27.5 L102.2,41 L90,34.2 L77.8,41 L80.6,27.5 L70.5,18.2 L84.2,16.5 Z"
      fill={`url(#treeStar-${idSuffix})`}
      stroke="#FFF7C2"
      strokeWidth="1.2"
      className={animated ? 'animate-xmas-star' : undefined}
    />
  </svg>
);

const GiftBox: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  boxColor: string;
  lidColor: string;
  ribbonColor: string;
  bowHighlight: string;
}> = ({ x, y, w, h, boxColor, lidColor, ribbonColor, bowHighlight }) => {
  const lidH = Math.max(10, Math.round(h * 0.24));
  const ribW = Math.max(7, Math.round(w * 0.18));
  const midX = x + w / 2;

  return (
    <g>
      {/* Box body */}
      <rect x={x} y={y + lidH - 1} width={w} height={h - lidH + 1} rx="3" fill={boxColor} />
      {/* Subtle shading on right half */}
      <rect
        x={midX}
        y={y + lidH - 1}
        width={w / 2}
        height={h - lidH + 1}
        rx="2"
        fill="#000000"
        opacity="0.12"
      />
      {/* Vertical ribbon */}
      <rect x={midX - ribW / 2} y={y} width={ribW} height={h} fill={ribbonColor} />
      {/* Horizontal ribbon */}
      <rect
        x={x}
        y={y + lidH + (h - lidH) * 0.42}
        width={w}
        height={Math.max(5, ribW * 0.72)}
        fill={ribbonColor}
      />
      {/* Overhanging Lid */}
      <rect x={x - 3} y={y} width={w + 6} height={lidH} rx="2.5" fill={lidColor} />
      {/* Lid highlight */}
      <rect x={x - 2} y={y + 1} width={w + 4} height={Math.max(2, lidH * 0.28)} rx="1.5" fill="#FFFFFF" opacity="0.28" />
      {/* Lid ribbon center */}
      <rect x={midX - ribW / 2} y={y} width={ribW} height={lidH} fill={ribbonColor} />
      {/* Double-loop satin bow on top */}
      <path
        d={`M${midX},${y + 1} C${midX - w * 0.34},${y - 18} ${midX - w * 0.44},${y - 2} ${midX - 2},${y + 2}`}
        fill={ribbonColor}
        stroke={bowHighlight}
        strokeWidth="1.2"
      />
      <path
        d={`M${midX},${y + 1} C${midX + w * 0.34},${y - 18} ${midX + w * 0.44},${y - 2} ${midX + 2},${y + 2}`}
        fill={ribbonColor}
        stroke={bowHighlight}
        strokeWidth="1.2"
      />
      <circle cx={midX} cy={y + 1} r={Math.max(4, ribW * 0.45)} fill={bowHighlight} />
    </g>
  );
};

const GiftClusterLeft: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 185 110"
    className={`pointer-events-none select-none drop-shadow-[0_6px_12px_rgba(0,0,0,0.48)] ${className ?? ''}`}
    aria-hidden="true"
  >
    {/* Snow cushion under gifts */}
    <ellipse cx="92" cy="100" rx="84" ry="9" fill="#F2FAFF" opacity="0.95" />
    {/* Back green tall gift */}
    <GiftBox
      x={68}
      y={28}
      w={56}
      h={70}
      boxColor="#147A40"
      lidColor="#1C9B52"
      ribbonColor="#FFD23F"
      bowHighlight="#FFF2A6"
    />
    {/* Front left crimson red gift */}
    <GiftBox
      x={12}
      y={42}
      w={64}
      h={56}
      boxColor="#C9141C"
      lidColor="#EA262F"
      ribbonColor="#F8C94E"
      bowHighlight="#FFF2B2"
    />
    {/* Front right warm gold gift */}
    <GiftBox
      x={114}
      y={52}
      w={56}
      h={46}
      boxColor="#D99B16"
      lidColor="#F5BD2F"
      ribbonColor="#C9141C"
      bowHighlight="#FF5C63"
    />
  </svg>
);

const GiftClusterRight: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 140 100"
    className={`pointer-events-none select-none drop-shadow-[0_6px_12px_rgba(0,0,0,0.48)] ${className ?? ''}`}
    aria-hidden="true"
  >
    <ellipse cx="70" cy="91" rx="64" ry="8" fill="#F2FAFF" opacity="0.95" />
    {/* White & crimson gift */}
    <GiftBox
      x={12}
      y={42}
      w={54}
      h={48}
      boxColor="#EBF5FF"
      lidColor="#FFFFFF"
      ribbonColor="#D71920"
      bowHighlight="#FF5C63"
    />
    {/* Crimson & gold gift */}
    <GiftBox
      x={60}
      y={30}
      w={64}
      h={60}
      boxColor="#B81219"
      lidColor="#E6222B"
      ribbonColor="#FFD23F"
      bowHighlight="#FFF3B0"
    />
  </svg>
);

const ReindeerShape: React.FC<{
  tx: number;
  ty: number;
  scale?: number;
  isRudolph?: boolean;
  bodyFill: string;
}> = ({ tx, ty, scale = 1, isRudolph = false, bodyFill }) => (
  <g transform={`translate(${tx} ${ty}) scale(${scale})`}>
    {/* Antlers */}
    <g stroke="#5C381D" strokeWidth="2" strokeLinecap="round" fill="none">
      <path d="M38,14 L42,2 M40,8 L47,5 M39,10 L35,5" />
      <path d="M34,15 L31,3 M33,8 L27,6" />
    </g>
    {/* Back legs stretching behind */}
    <path
      d="M8,36 L-4,47 L-9,46 M14,38 L3,52 L-2,52"
      stroke={bodyFill}
      strokeWidth="4.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
    {/* Front legs leaping forward */}
    <path
      d="M32,34 L46,43 L52,38 M35,31 L50,33 L56,28"
      stroke={bodyFill}
      strokeWidth="4.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
    {/* Hooves */}
    <circle cx="-9" cy="46" r="1.9" fill="#3B1E0D" />
    <circle cx="-2" cy="52" r="1.9" fill="#3B1E0D" />
    <circle cx="52" cy="38" r="1.9" fill="#3B1E0D" />
    <circle cx="56" cy="28" r="1.9" fill="#3B1E0D" />
    {/* Tail */}
    <path d="M4,29 L-4,25 L-1,32 Z" fill="#F5E6D3" />
    {/* Torso */}
    <ellipse cx="20" cy="30" rx="17" ry="8.5" transform="rotate(-6 20 30)" fill={bodyFill} />
    {/* Soft cream belly highlight */}
    <ellipse cx="21" cy="34.5" rx="11" ry="3.2" transform="rotate(-6 21 34.5)" fill="#E6C9A8" opacity="0.55" />
    {/* Neck & head */}
    <path d="M30,27 L36,15 L44,17 L37,30 Z" fill={bodyFill} />
    <ellipse cx="43" cy="18" rx="9" ry="5.5" transform="rotate(-10 43 18)" fill={bodyFill} />
    {/* Ear */}
    <ellipse cx="34" cy="16" rx="4.2" ry="2.2" transform="rotate(-35 34 16)" fill={bodyFill} />
    {/* Eye */}
    <circle cx="43" cy="16.5" r="1.35" fill="#1F130B" />
    {/* Festive red collar with gold bell */}
    <path d="M31,24 Q37,29 41,24" fill="none" stroke="#D71920" strokeWidth="3.2" strokeLinecap="round" />
    <circle cx="38" cy="28" r="2.6" fill="#FFD23F" stroke="#A97414" strokeWidth="0.6" />
    {/* Nose: glowing red for Rudolph, dark brown for partner */}
    {isRudolph ? (
      <g>
        <circle cx="52" cy="17.5" r="6" fill="#FF3B30" opacity="0.38" />
        <circle cx="52" cy="17.5" r="3.4" fill="#FF2D20" />
        <circle cx="51" cy="16.3" r="1.1" fill="#FFFFFF" opacity="0.9" />
      </g>
    ) : (
      <circle cx="51.5" cy="17.8" r="2.1" fill="#2E180B" />
    )}
  </g>
);

const FlyingSanta: React.FC<{
  idSuffix: string;
  animated: boolean;
  compact: boolean;
}> = ({ idSuffix, animated, compact }) => (
  <div
    className={`absolute pointer-events-none select-none ${
      compact
        ? `top-4 left-0 w-36 ${animated ? 'animate-xmas-santa-compact' : 'translate-x-16 translate-y-2'}`
        : `top-6 md:top-10 left-0 w-64 md:w-80 lg:w-96 ${animated ? 'animate-xmas-santa' : 'translate-x-[36vw] translate-y-2'}`
    }`}
    aria-hidden="true"
  >
    <svg
      viewBox="0 0 380 105"
      className="w-full h-auto drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]"
    >
      <defs>
        <linearGradient id={`santaTrail-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#FFE066" stopOpacity="0" />
          <stop offset="55%" stopColor="#FFE88A" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#FFF7CC" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={`sleighRed-${idSuffix}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F02D3A" />
          <stop offset="55%" stopColor="#C9141C" />
          <stop offset="100%" stopColor="#850B11" />
        </linearGradient>
        <linearGradient id={`goldTrim-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#FFF2A6" />
          <stop offset="50%" stopColor="#F4C44E" />
          <stop offset="100%" stopColor="#B88218" />
        </linearGradient>
      </defs>

      {/* Magical golden stardust trail behind the sleigh */}
      <path
        d="M2,74 Q54,70 112,78 L112,68 Q56,58 2,66 Z"
        fill={`url(#santaTrail-${idSuffix})`}
      />
      {[
        { cx: 18, cy: 62, r: 2.2, o: 0.7 },
        { cx: 36, cy: 76, r: 3.1, o: 0.85 },
        { cx: 52, cy: 56, r: 2.6, o: 0.8 },
        { cx: 68, cy: 70, r: 3.5, o: 0.95 },
        { cx: 84, cy: 58, r: 2.4, o: 0.85 },
        { cx: 96, cy: 76, r: 3.0, o: 0.9 },
      ].map((s, idx) => (
        <path
          key={idx}
          d={`M${s.cx},${s.cy - s.r * 1.9} L${s.cx + s.r * 0.6},${s.cy - s.r * 0.6} L${s.cx + s.r * 1.9},${s.cy} L${s.cx + s.r * 0.6},${s.cy + s.r * 0.6} L${s.cx},${s.cy + s.r * 1.9} L${s.cx - s.r * 0.6},${s.cy + s.r * 0.6} L${s.cx - s.r * 1.9},${s.cy} L${s.cx - s.r * 0.6},${s.cy - s.r * 0.6} Z`}
          fill="#FFF4B8"
          opacity={s.o}
          className={animated && idx % 2 === 0 ? 'animate-xmas-twinkle' : undefined}
          style={{ animationDelay: `${idx * 0.25}s` }}
        />
      ))}

      {/* Golden reins connecting Santa to both reindeer */}
      <g fill="none" stroke={`url(#goldTrim-${idSuffix})`} strokeWidth="1.9" strokeLinecap="round">
        <path d="M174,52 Q210,58 256,42" />
        <path d="M174,52 Q238,62 324,36" />
      </g>

      {/* Overflowing gift sack inside back of sleigh */}
      <path
        d="M108,52 C102,38 112,24 128,26 C140,28 144,40 140,56 Z"
        fill="#A46032"
        stroke="#6B3A1B"
        strokeWidth="1.2"
      />
      {/* Wrapped gifts peeking out of the sack */}
      <rect x="114" y="21" width="12" height="12" rx="1.5" fill="#1C9B52" transform="rotate(-12 120 27)" />
      <rect x="119" y="21" width="3" height="12" fill="#FFD23F" transform="rotate(-12 120 27)" />
      <rect x="126" y="22" width="11" height="11" rx="1.5" fill="#FFD23F" transform="rotate(14 131 27)" />
      <rect x="130" y="22" width="2.8" height="11" fill="#D71920" transform="rotate(14 131 27)" />

      {/* Santa Claus seated merrily in the sleigh */}
      <g>
        {/* Coat body */}
        <path
          d="M142,56 C142,40 156,34 166,42 C172,47 170,56 168,60 Z"
          fill="#D71920"
        />
        {/* White coat fur trim */}
        <path d="M141,55 Q154,52 169,56" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        {/* Waving left arm */}
        <path d="M150,44 Q143,32 146,24" stroke="#D71920" strokeWidth="6" strokeLinecap="round" fill="none" />
        <circle cx="146" cy="23" r="3.4" fill="#1E293B" />
        <circle cx="147" cy="27" r="2.8" fill="#FFFFFF" />
        {/* Hand holding reins */}
        <path d="M162,45 L175,51" stroke="#D71920" strokeWidth="5.5" strokeLinecap="round" />
        <circle cx="176" cy="51.5" r="3.2" fill="#1E293B" />
        {/* Head */}
        <circle cx="158" cy="31" r="7.5" fill="#FAD0B4" />
        {/* Rosy cheek & smiling eye */}
        <circle cx="161" cy="31.5" r="1.4" fill="#F472B6" opacity="0.7" />
        <circle cx="161.5" cy="29.2" r="1.05" fill="#1F130B" />
        {/* Fluffy white beard & mustache */}
        <path
          d="M154,34 C156,43 166,44 167,34 C164,36 158,36 154,34 Z"
          fill="#FFFFFF"
        />
        <ellipse cx="163" cy="33.5" rx="3.4" ry="1.8" fill="#FFFFFF" />
        {/* Santa Hat streaming back */}
        <path
          d="M150,27 C150,15 140,15 134,20 C142,20 148,22 156,24 L165,26 Z"
          fill="#D71920"
        />
        <path d="M149,26 Q158,24 166,26" stroke="#FFFFFF" strokeWidth="3.6" strokeLinecap="round" fill="none" />
        <circle cx="133" cy="20" r="3.2" fill="#FFFFFF" />
      </g>

      {/* Ornate curved golden sleigh runners */}
      <g fill="none" stroke={`url(#goldTrim-${idSuffix})`} strokeLinecap="round">
        <path d="M100,82 L182,82 Q196,82 198,70 Q199,63 192,64" strokeWidth="4" />
        <path d="M118,82 L118,70 M158,82 L158,72" strokeWidth="3.2" />
      </g>

      {/* Sleigh wooden body */}
      <path
        d="M98,48 C108,48 112,56 124,56 L172,56 C182,56 188,52 192,58 C194,65 186,74 172,74 L118,74 C104,74 96,62 98,48 Z"
        fill={`url(#sleighRed-${idSuffix})`}
        stroke={`url(#goldTrim-${idSuffix})`}
        strokeWidth="2.4"
      />
      {/* Gold decorative swirl on side of sleigh */}
      <path
        d="M114,65 Q138,59 160,67 Q174,71 182,63"
        fill="none"
        stroke={`url(#goldTrim-${idSuffix})`}
        strokeWidth="1.8"
        strokeLinecap="round"
      />

      {/* Reindeer pair leaping across the sky */}
      <ReindeerShape tx={222} ty={18} scale={0.96} bodyFill="#9E6234" />
      <ReindeerShape tx={294} ty={8} scale={1.06} isRudolph bodyFill="#8C5327" />
    </svg>
  </div>
);

interface DroppedGiftSpec {
  left: string;
  delay: string;
  boxColor: string;
  lidColor: string;
  ribbonColor: string;
  bowHighlight: string;
  canopyAccent: string;
}

const DROPPED_GIFTS_FULL: DroppedGiftSpec[] = [
  {
    left: '17%',
    delay: '-12.96s',
    boxColor: '#C9141C',
    lidColor: '#EA262F',
    ribbonColor: '#FFD23F',
    bowHighlight: '#FFF2B2',
    canopyAccent: '#D71920',
  },
  {
    left: '40%',
    delay: '-10.08s',
    boxColor: '#147A40',
    lidColor: '#1C9B52',
    ribbonColor: '#FFD23F',
    bowHighlight: '#FFF2A6',
    canopyAccent: '#176B3A',
  },
  {
    left: '63%',
    delay: '-7.2s',
    boxColor: '#D99B16',
    lidColor: '#F5BD2F',
    ribbonColor: '#C9141C',
    bowHighlight: '#FF5C63',
    canopyAccent: '#D71920',
  },
  {
    left: '84%',
    delay: '-4.32s',
    boxColor: '#EBF5FF',
    lidColor: '#FFFFFF',
    ribbonColor: '#D71920',
    bowHighlight: '#FF5C63',
    canopyAccent: '#176B3A',
  },
];

const DROPPED_GIFTS_COMPACT: DroppedGiftSpec[] = [
  {
    left: '24%',
    delay: '-7.48s',
    boxColor: '#C9141C',
    lidColor: '#EA262F',
    ribbonColor: '#FFD23F',
    bowHighlight: '#FFF2B2',
    canopyAccent: '#D71920',
  },
  {
    left: '66%',
    delay: '-4.62s',
    boxColor: '#147A40',
    lidColor: '#1C9B52',
    ribbonColor: '#FFD23F',
    bowHighlight: '#FFF2A6',
    canopyAccent: '#176B3A',
  },
];

const ParachuteGift: React.FC<{
  spec: DroppedGiftSpec;
  compact: boolean;
}> = ({ spec, compact }) => (
  <div
    className={`absolute pointer-events-none select-none ${
      compact
        ? 'top-8 w-8 animate-xmas-gift-drop-compact'
        : 'top-16 md:top-20 w-12 md:w-16 animate-xmas-gift-drop'
    }`}
    style={{
      left: spec.left,
      animationDelay: spec.delay,
    }}
    aria-hidden="true"
  >
    <svg
      viewBox="0 0 68 96"
      className="w-full h-auto drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
    >
      {/* Parachute strings */}
      <g stroke="#FFF4D6" strokeWidth="1.4" strokeLinecap="round" opacity="0.92">
        <line x1="10" y1="30" x2="26" y2="54" />
        <line x1="25" y1="30" x2="31" y2="54" />
        <line x1="43" y1="30" x2="37" y2="54" />
        <line x1="58" y1="30" x2="42" y2="54" />
      </g>
      {/* Festive striped dome parachute canopy */}
      <path d="M6,30 C6,8 62,8 62,30 Z" fill="#FFFFFF" stroke="#E6B43C" strokeWidth="1.4" />
      <path d="M6,30 C10,13 22,9 26,30 Z" fill={spec.canopyAccent} />
      <path d="M42,30 C46,9 58,13 62,30 Z" fill={spec.canopyAccent} />
      <path d="M26,30 Q34,11 42,30 Z" fill="#FFD23F" opacity="0.9" />
      {/* Tiny sparkle beside parachute */}
      <path
        d="M57,10 L58.5,14 L62.5,15.5 L58.5,17 L57,21 L55.5,17 L51.5,15.5 L55.5,14 Z"
        fill="#FFF4B8"
      />
      {/* Wrapped gift box dangling below */}
      <GiftBox
        x={15}
        y={52}
        w={38}
        h={36}
        boxColor={spec.boxColor}
        lidColor={spec.lidColor}
        ribbonColor={spec.ribbonColor}
        bowHighlight={spec.bowHighlight}
      />
    </svg>
  </div>
);

export const ChristmasFrame: React.FC<ChristmasFrameProps> = ({
  animated = true,
  compact = false,
}) => {
  const snowflakes = compact ? SNOWFLAKES_COMPACT : SNOWFLAKES_FULL;

  return (
    <div
      className="pointer-events-none select-none absolute inset-0 z-20 overflow-hidden"
      aria-hidden="true"
    >
      {/* Crisp double festive gold & crimson inner border */}
      <div
        className={`absolute ${
          compact ? 'inset-1 rounded-xs' : 'inset-2 md:inset-3 rounded-sm'
        } border border-[#E6B43C]/85 shadow-[inset_0_0_0_1px_rgba(215,25,32,0.4),0_0_18px_rgba(230,180,60,0.2)]`}
      />

      {/* Warm top fairy light wire & twinkling bulbs */}
      {!compact && (
        <div className="absolute inset-x-0 top-0 h-10 pointer-events-none">
          <svg
            viewBox="0 0 1000 38"
            preserveAspectRatio="none"
            className="w-full h-8 opacity-85"
          >
            <path
              d="M0,4 Q125,22 250,6 Q375,24 500,6 Q625,24 750,6 Q875,22 1000,4"
              fill="none"
              stroke="#145A32"
              strokeWidth="2.2"
            />
          </svg>
          {FAIRY_LIGHTS.map((bulb, idx) => (
            <span
              key={idx}
              className={`absolute rounded-full ${animated ? 'animate-xmas-twinkle' : ''}`}
              style={{
                left: bulb.left,
                top: bulb.drop,
                width: '8px',
                height: '8px',
                backgroundColor: bulb.color,
                boxShadow: `0 0 9px 2.5px ${bulb.color}`,
                animationDelay: bulb.delay,
              }}
            />
          ))}
        </div>
      )}

      {/* Top evergreen & holly corner garlands */}
      <PineCorner variant="tl" compact={compact} />
      <PineCorner variant="tr" compact={compact} />

      {/* Synchronized wrapped gift boxes dropping from Santa's sleigh */}
      {animated &&
        (compact ? DROPPED_GIFTS_COMPACT : DROPPED_GIFTS_FULL).map((spec, idx) => (
          <ParachuteGift key={idx} spec={spec} compact={compact} />
        ))}

      {/* Flying Santa Claus & Reindeer sleigh gliding across the upper sky */}
      <FlyingSanta
        idSuffix={compact ? 'compact' : 'full'}
        animated={animated}
        compact={compact}
      />

      {/* Bottom-left: Prominent Decorated Christmas Tree + Gift Boxes */}
      <div
        className={`absolute ${
          compact ? 'left-0.5 bottom-0.5' : 'left-1 md:left-3 bottom-1 md:bottom-2'
        } flex items-end pointer-events-none`}
      >
        <ChristmasTree
          idSuffix={compact ? 'compact-l' : 'full-l'}
          animated={animated}
          className={
            compact ? 'w-14 h-auto -mr-3' : 'w-28 md:w-44 lg:w-52 h-auto -mr-7 md:-mr-11'
          }
        />
        <GiftClusterLeft
          className={
            compact ? 'w-12 h-auto mb-0.5' : 'w-24 md:w-36 lg:w-44 h-auto mb-0.5 md:mb-1'
          }
        />
      </div>

      {/* Bottom-right: Matching Gift Boxes + Christmas Tree */}
      <div
        className={`absolute ${
          compact ? 'right-0.5 bottom-0.5' : 'right-1 md:right-3 bottom-1 md:bottom-2'
        } flex items-end pointer-events-none`}
      >
        <GiftClusterRight
          className={
            compact ? 'w-10 h-auto -mr-2 mb-0.5' : 'w-20 md:w-28 lg:w-34 h-auto -mr-6 md:-mr-8 mb-0.5 md:mb-1'
          }
        />
        <ChristmasTree
          idSuffix={compact ? 'compact-r' : 'full-r'}
          animated={animated}
          className={
            compact ? 'w-12 h-auto' : 'w-22 md:w-34 lg:w-40 h-auto'
          }
        />
      </div>

      {/* Large, clear crystalline falling snowflakes */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {snowflakes.map((flake, idx) => (
          <CrystalSnowflake
            key={idx}
            className={`absolute drop-shadow-[0_2px_6px_rgba(12,32,68,0.58)] ${
              animated
                ? compact
                  ? 'animate-xmas-snow-compact -top-6'
                  : 'animate-xmas-snow -top-12'
                : ''
            }`}
            style={{
              left: flake.left,
              top: animated ? undefined : flake.topOffset ?? `${12 + ((idx * 17) % 68)}%`,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: flake.opacity,
              animationDuration: flake.duration,
              animationDelay: flake.delay,
            }}
          />
        ))}
      </div>
    </div>
  );
};
