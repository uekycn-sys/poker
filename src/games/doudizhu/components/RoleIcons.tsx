import React, { useId, useState } from 'react';
import { Clock } from 'lucide-react';
import charLeftBoyImg from '../../../assets/images/ddz_char_left_boy_1796105796873.webp';
import charRightGirlImg from '../../../assets/images/ddz_char_right_girl_1796105798240.webp';
import charHeroModernImg from '../../../assets/images/ddz_char_hero_modern_1796105799550.webp';
import { useChromaKeyImage } from '../utils/chromaKey';

export type DoudizhuRole = 'landlord' | 'farmer' | 'pending';

interface RolePortraitSvgProps {
  role: DoudizhuRole;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const PORTRAIT_SIZES: Record<NonNullable<RolePortraitSvgProps['size']>, string> = {
  sm: 'h-10 w-10',
  md: 'h-14 w-14',
  lg: 'h-16 w-16',
  xl: 'h-24 w-24',
};

const ROLE_ALT: Record<DoudizhuRole, string> = {
  landlord: '地主角色立绘',
  farmer: '农民角色立绘',
  pending: '牌手角色立绘',
};

export function getSeatPortraitSrc(seat: 0 | 1 | 2, _role: DoudizhuRole): string {
  if (seat === 0) return charHeroModernImg;
  return seat === 2 ? charLeftBoyImg : charRightGirlImg;
}

export function getSeatedTableFigureSrc(seat: 0 | 1 | 2): string {
  if (seat === 0) return charHeroModernImg;
  return seat === 2 ? charLeftBoyImg : charRightGirlImg;
}

/**
 * Iconic 3D Golden Alarm Clock Countdown Badge inspired by Happy Landlord.
 */
export const GoldenAlarmClock: React.FC<{
  seconds?: number | string;
  urgent?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}> = ({ seconds, urgent = false, size = 'md', className = '' }) => {
  const dim = size === 'sm' ? 'h-10 w-10 text-base' : 'h-12 w-12 text-lg';

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${dim} ${
        urgent ? 'siren-pulse' : ''
      } ${className}`}
      aria-label={seconds !== undefined ? `剩余 ${seconds} 秒` : '等待出牌'}
    >
      {/* Twin Silver-Gold Alarm Ears */}
      <span
        aria-hidden="true"
        className={`absolute -top-1 left-0.5 h-3 w-3 rounded-full border shadow ${
          urgent
            ? 'border-rose-200 bg-gradient-to-br from-rose-300 to-rose-600'
            : 'border-amber-100 bg-gradient-to-br from-slate-100 to-amber-300'
        }`}
      />
      <span
        aria-hidden="true"
        className={`absolute -top-1 right-0.5 h-3 w-3 rounded-full border shadow ${
          urgent
            ? 'border-rose-200 bg-gradient-to-br from-rose-300 to-rose-600'
            : 'border-amber-100 bg-gradient-to-br from-slate-100 to-amber-300'
        }`}
      />
      {/* Metallic Clock Dial Body */}
      <div
        className={`relative z-10 flex h-full w-full items-center justify-center rounded-full border-2 font-mono tabular-nums font-black text-white shadow-[0_6px_16px_rgba(0,0,0,0.45),inset_0_2px_4px_rgba(255,255,255,0.65)] ${
          urgent
            ? 'border-rose-200 bg-gradient-to-b from-rose-400 via-rose-500 to-rose-700'
            : 'border-amber-100 bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700'
        }`}
      >
        {seconds !== undefined ? (
          <span className="drop-shadow-[0_1px_2px_rgba(69,26,3,0.9)]">{seconds}</span>
        ) : (
          <Clock className="h-5 w-5 text-white drop-shadow-[0_1px_2px_rgba(69,26,3,0.9)] animate-pulse" />
        )}
      </div>
    </div>
  );
};

const LANDLORD_SPARKLES_A = [
  { cx: 18, cy: 11 },
  { cx: 10, cy: 34 },
  { cx: 14, cy: 52 },
  { cx: 50, cy: 7 },
] as const;

const LANDLORD_SPARKLES_B = [
  { cx: 82, cy: 17 },
  { cx: 88, cy: 32 },
  { cx: 84, cy: 48 },
] as const;

/**
 * Shimmering golden halo + rotating rays + twinkling starlight particles behind Landlord figure.
 */
const LandlordGoldenAura: React.FC = React.memo(() => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute -inset-x-4 -top-4 bottom-6 z-0 overflow-visible"
  >
    {/* Outer Warm Radial Golden Glow (gradient fades naturally without expensive blur filter) */}
    <div
      className="landlord-glow-pulse absolute inset-0 rounded-full"
      style={{
        background:
          'radial-gradient(circle at 50% 38%, rgba(254, 240, 138, 0.85) 0%, rgba(251, 191, 36, 0.48) 36%, rgba(217, 119, 6, 0.16) 64%, transparent 82%)',
      }}
    />

    {/* Rotating Golden Sunburst Rays Disc */}
    <div
      className="landlord-aura-spin absolute left-1/2 top-[38%] h-[144px] w-[144px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-75"
      style={{
        background:
          'repeating-conic-gradient(from 0deg, rgba(254, 249, 195, 0.42) 0deg 10deg, transparent 10deg 26deg)',
        WebkitMaskImage:
          'radial-gradient(circle, rgba(0,0,0,0.95) 28%, rgba(0,0,0,0.5) 56%, transparent 74%)',
        maskImage:
          'radial-gradient(circle, rgba(0,0,0,0.95) 28%, rgba(0,0,0,0.5) 56%, transparent 74%)',
      }}
    />

    {/* Inner Crisp Golden Ring Halo */}
    <div className="landlord-glow-pulse absolute left-1/2 top-[38%] h-[112px] w-[112px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-200/70 bg-gradient-to-b from-amber-200/30 via-yellow-400/20 to-transparent shadow-[0_0_20px_rgba(251,191,36,0.65)]" />

    {/* Single Composite SVG Layer for Twinkling Four-Point Starlight Particles */}
    <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full overflow-visible">
      <g className="landlord-star-twinkle" style={{ transformOrigin: '50% 30%' }}>
        {LANDLORD_SPARKLES_A.map((s, idx) => (
          <path
            key={idx}
            d={`M${s.cx} ${s.cy - 5} L${s.cx + 1.4} ${s.cy - 1.4} L${s.cx + 5} ${s.cy} L${s.cx + 1.4} ${s.cy + 1.4} L${s.cx} ${s.cy + 5} L${s.cx - 1.4} ${s.cy + 1.4} L${s.cx - 5} ${s.cy} L${s.cx - 1.4} ${s.cy - 1.4} Z`}
            fill="#fef9c3"
            stroke="#f59e0b"
            strokeWidth="0.6"
          />
        ))}
      </g>
      <g
        className="landlord-star-twinkle"
        style={{ transformOrigin: '50% 30%', animationDelay: '1.1s' }}
      >
        {LANDLORD_SPARKLES_B.map((s, idx) => (
          <path
            key={idx}
            d={`M${s.cx} ${s.cy - 5.5} L${s.cx + 1.5} ${s.cy - 1.5} L${s.cx + 5.5} ${s.cy} L${s.cx + 1.5} ${s.cy + 1.5} L${s.cx} ${s.cy + 5.5} L${s.cx - 1.5} ${s.cy + 1.5} L${s.cx - 5.5} ${s.cy} L${s.cx - 1.5} ${s.cy - 1.5} Z`}
            fill="#fef9c3"
            stroke="#f59e0b"
            strokeWidth="0.6"
          />
        ))}
      </g>
    </svg>
  </div>
));

interface ChromaCharacterFigureProps {
  src: string;
  alt: string;
  role: DoudizhuRole;
  isCurrentTurn: boolean;
  isAlarm?: boolean;
  className?: string;
  imgClassName?: string;
}

const ChromaCharacterFigure: React.FC<ChromaCharacterFigureProps> = React.memo(({
  src,
  alt,
  role,
  className = '',
  imgClassName = '',
}) => {
  const { resolvedSrc, isProcessed } = useChromaKeyImage(src);
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div className={`flex items-center justify-center ${className}`}>
        <RolePortraitSvg role={role} size="xl" />
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`h-full w-full object-cover object-top transition-opacity duration-200 ${
        isProcessed ? 'opacity-100' : 'opacity-0'
      } ${imgClassName} ${className}`}
    />
  );
});

interface OpponentTableFigureProps {
  seat: 1 | 2;
  role: DoudizhuRole;
  isCurrentTurn: boolean;
  isAlarm?: boolean;
  className?: string;
}

/**
 * Waist-up half-body opponent tucked snugly behind the elliptical table rim.
 */
export const OpponentTableFigure: React.FC<OpponentTableFigureProps> = React.memo(({
  seat,
  role,
  isCurrentTurn,
  isAlarm = false,
  className = '',
}) => {
  const portraitSrc = getSeatedTableFigureSrc(seat);
  const isLandlord = role === 'landlord';
  const cropCls =
    seat === 2
      ? 'origin-top scale-[1.10]'
      : 'origin-top scale-[1.24] -translate-y-[6%]';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none relative flex h-full w-full items-end justify-center transition-transform duration-300 ${
        isCurrentTurn ? 'character-breathe scale-[1.03]' : 'scale-100'
      } ${className}`}
    >
      {/* Landlord Shimmering Golden Aura + Starlight Particles */}
      {isLandlord && <LandlordGoldenAura />}

      {/* Active-Turn / Alarm Subtle Radial Halo When Not Landlord (no expensive blur filter) */}
      {!isLandlord && (isCurrentTurn || isAlarm) && (
        <div
          className="absolute inset-x-2 top-0 bottom-6 rounded-full transition-opacity duration-300"
          style={{
            background: isAlarm
              ? 'radial-gradient(circle at 50% 42%, rgba(244, 63, 94, 0.48) 0%, rgba(244, 63, 94, 0.16) 52%, transparent 78%)'
              : 'radial-gradient(circle at 50% 42%, rgba(253, 224, 71, 0.42) 0%, rgba(186, 230, 253, 0.22) 52%, transparent 78%)',
          }}
        />
      )}

      <div className="relative z-10 h-full w-full overflow-hidden">
        <ChromaCharacterFigure
          src={portraitSrc}
          alt={ROLE_ALT[role]}
          role={role}
          isCurrentTurn={isCurrentTurn}
          isAlarm={isAlarm}
          imgClassName={cropCls}
        />
      </div>
    </div>
  );
});

interface HeroTableFigureProps {
  role: DoudizhuRole;
  isCurrentTurn: boolean;
  isAlarm?: boolean;
  className?: string;
}

/**
 * Waist-up half-body protagonist anchored flush at the bottom-left foreground edge.
 */
export const HeroTableFigure: React.FC<HeroTableFigureProps> = React.memo(({
  role,
  isCurrentTurn,
  isAlarm = false,
  className = '',
}) => {
  const isLandlord = role === 'landlord';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none relative flex h-full w-full items-end justify-center transition-transform duration-300 ${
        isCurrentTurn ? 'character-breathe scale-[1.02]' : 'scale-100'
      } ${className}`}
    >
      {/* Landlord Shimmering Golden Aura + Starlight Particles */}
      {isLandlord && <LandlordGoldenAura />}

      {!isLandlord && (isCurrentTurn || isAlarm) && (
        <div
          className="absolute inset-x-2 top-0 bottom-4 rounded-full"
          style={{
            background: isAlarm
              ? 'radial-gradient(circle at 50% 44%, rgba(244, 63, 94, 0.48) 0%, rgba(244, 63, 94, 0.16) 52%, transparent 78%)'
              : 'radial-gradient(circle at 50% 44%, rgba(253, 224, 71, 0.38) 0%, rgba(186, 230, 253, 0.2) 52%, transparent 78%)',
          }}
        />
      )}

      <div className="relative z-10 h-full w-full overflow-hidden">
        <ChromaCharacterFigure
          src={charHeroModernImg}
          alt="玩家本人半身立绘"
          role={role}
          isCurrentTurn={isCurrentTurn}
          isAlarm={isAlarm}
          imgClassName="origin-top scale-[1.22] -translate-y-[4%]"
        />
      </div>
    </div>
  );
});

interface BackgroundRoleCharacterProps {
  seat?: 0 | 1 | 2;
  role: DoudizhuRole;
  align: 'left' | 'right';
  isCurrentTurn: boolean;
  isAlarm?: boolean;
  size?: number;
  width?: number;
  height?: number;
  className?: string;
}

/**
 * Compact circular portrait medallion (kept for compatibility across auxiliary screens).
 */
export const BackgroundRoleCharacter: React.FC<BackgroundRoleCharacterProps> = ({
  seat,
  role,
  align,
  isCurrentTurn,
  isAlarm = false,
  size = 78,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedSeat: 0 | 1 | 2 = seat ?? (align === 'left' ? 2 : 1);
  const portraitSrc = getSeatPortraitSrc(resolvedSeat, role);
  const { resolvedSrc } = useChromaKeyImage(portraitSrc);
  const isLandlord = role === 'landlord';

  const ringBg = isAlarm
    ? 'bg-gradient-to-br from-rose-300 via-rose-500 to-rose-800'
    : isLandlord
      ? 'bg-gradient-to-br from-amber-100 via-yellow-400 to-amber-600'
      : role === 'farmer'
        ? 'bg-gradient-to-br from-sky-200/85 via-blue-500/80 to-indigo-800'
        : 'bg-gradient-to-br from-amber-200/45 via-slate-500/70 to-slate-800';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none relative flex items-center justify-center transition-transform duration-300 ${
        isCurrentTurn ? 'scale-[1.06]' : 'scale-100'
      } ${className}`}
      style={{ width: size, height: size }}
    >
      <div
        className={`relative z-10 h-full w-full rounded-full p-[3px] ${ringBg} shadow-lg ${
          isCurrentTurn ? 'ring-2 ring-amber-200/90' : ''
        }`}
      >
        <div className="relative h-full w-full overflow-hidden rounded-full bg-gradient-to-b from-sky-200 to-blue-900">
          {!imgFailed ? (
            <img
              src={resolvedSrc}
              alt={ROLE_ALT[role]}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full scale-[1.15] object-cover object-top"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <RolePortraitSvg role={role} size="lg" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface HeroRoleCharacterProps {
  role: DoudizhuRole;
  isCurrentTurn: boolean;
  isAlarm?: boolean;
  size?: number;
  className?: string;
}

export const HeroRoleCharacter: React.FC<HeroRoleCharacterProps> = ({
  role,
  isCurrentTurn,
  isAlarm = false,
  size = 54,
  className = '',
}) => (
  <BackgroundRoleCharacter
    seat={0}
    role={role}
    align="left"
    isCurrentTurn={isCurrentTurn}
    isAlarm={isAlarm}
    size={size}
    className={className}
  />
);

/**
 * High-contrast, instantly recognizable portrait emblems for Landlord & Farmer.
 */
export const RolePortraitSvg: React.FC<RolePortraitSvgProps> = ({
  role,
  size = 'md',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const sizeCls = PORTRAIT_SIZES[size];

  if (role === 'pending') {
    return (
      <svg
        viewBox="0 0 72 72"
        preserveAspectRatio="xMidYMid meet"
        className={`${sizeCls} aspect-square shrink-0 block drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)] ${className}`}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={`pending-bg-${uid}`} cx="40%" cy="32%" r="70%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="100%" stopColor="#0f172a" />
          </radialGradient>
        </defs>
        <circle cx="36" cy="36" r="32" fill={`url(#pending-bg-${uid})`} stroke="#94a3b8" strokeWidth="3" />
        <circle cx="36" cy="36" r="27" fill="none" stroke="#e2e8f0" strokeOpacity="0.2" strokeWidth="1" />
        <path
          d="M36 16 C27.5 26, 21 32, 21 39 C21 44, 24.5 47.5, 29.5 47.5 C32 47.5, 34 46, 35 44 C34.5 48, 33 51, 30 53.5 L42 53.5 C39 51, 37.5 48, 37 44 C38 46, 40 47.5, 42.5 47.5 C47.5 47.5, 51 44, 51 39 C51 32, 44.5 26, 36 16 Z"
          fill="#fbbf24"
          stroke="#fef08a"
          strokeWidth="1.2"
        />
      </svg>
    );
  }

  if (role === 'landlord') {
    return (
      <svg
        viewBox="0 0 72 72"
        preserveAspectRatio="xMidYMid meet"
        className={`${sizeCls} aspect-square shrink-0 block drop-shadow-[0_4px_12px_rgba(185,28,28,0.65)] ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`ll-ring-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="50%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <radialGradient id={`ll-bg-${uid}`} cx="38%" cy="28%" r="75%">
            <stop offset="0%" stopColor="#dc2626" />
            <stop offset="65%" stopColor="#991b1b" />
            <stop offset="100%" stopColor="#450a0a" />
          </radialGradient>
        </defs>

        <circle cx="36" cy="36" r="32.5" fill={`url(#ll-bg-${uid})`} stroke={`url(#ll-ring-${uid})`} strokeWidth="3.2" />
        <circle cx="36" cy="36" r="28" fill="none" stroke="#fef08a" strokeOpacity="0.32" strokeWidth="1" />

        <path
          d="M14 60 C17 45, 55 45, 58 60 Z"
          fill="#7f1d1d"
          stroke="#facc15"
          strokeWidth="1.6"
        />
        <path
          d="M27 47 L36 55 L45 47"
          fill="none"
          stroke="#fde047"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <ellipse cx="36" cy="54" rx="4.2" ry="2.2" fill="#facc15" stroke="#78350f" strokeWidth="0.9" />

        <circle cx="36" cy="35" r="12" fill="#fde68a" stroke="#b45309" strokeWidth="1.1" />
        <circle cx="31.5" cy="33.5" r="1.6" fill="#1e293b" />
        <circle cx="40.5" cy="33.5" r="1.6" fill="#1e293b" />
        <path d="M29 30.2 Q31.5 28.5 34 30.2" fill="none" stroke="#1e293b" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M38 30.2 Q40.5 28.5 43 30.2" fill="none" stroke="#1e293b" strokeWidth="1.5" strokeLinecap="round" />

        <path
          d="M36 37.5 C33 36.2, 29 38.2, 26.5 37 C28.5 40.5, 33 40.2, 36 39 C39 40.2, 43.5 40.5, 45.5 37 C43 38.2, 39 36.2, 36 37.5 Z"
          fill="#1e293b"
        />
        <path d="M32.5 41.8 Q36 44 39.5 41.8" fill="none" stroke="#92400e" strokeWidth="1.4" strokeLinecap="round" />

        <path
          d="M20 26 C21 13, 51 13, 52 26 Z"
          fill="#111827"
          stroke="#facc15"
          strokeWidth="1.8"
        />
        <rect x="19" y="23.5" width="34" height="4.8" rx="2.4" fill="#d97706" stroke="#fef08a" strokeWidth="1" />
        <circle cx="36" cy="13.5" r="4.2" fill="#ef4444" stroke="#fef08a" strokeWidth="1.5" />
        <circle cx="36" cy="25.9" r="3.2" fill="#facc15" stroke="#78350f" strokeWidth="1" />
        <circle cx="36" cy="25.9" r="1.4" fill="#e11d48" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 72 72"
      preserveAspectRatio="xMidYMid meet"
      className={`${sizeCls} aspect-square shrink-0 block drop-shadow-[0_4px_12px_rgba(16,185,129,0.55)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`fm-ring-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#a7f3d0" />
          <stop offset="50%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <radialGradient id={`fm-bg-${uid}`} cx="38%" cy="30%" r="74%">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="62%" stopColor="#047857" />
          <stop offset="100%" stopColor="#022c22" />
        </radialGradient>
      </defs>

      <circle cx="36" cy="36" r="32.5" fill={`url(#fm-bg-${uid})`} stroke={`url(#fm-ring-${uid})`} strokeWidth="3.2" />
      <circle cx="36" cy="36" r="28" fill="none" stroke="#a7f3d0" strokeOpacity="0.3" strokeWidth="1" />

      <path
        d="M14 60 C17 45, 55 45, 58 60 Z"
        fill="#0369a1"
        stroke="#7dd3fc"
        strokeWidth="1.3"
      />
      <path
        d="M21 48 L26 60 L32 60 L28 46 Z"
        fill="#f8fafc"
        stroke="#cbd5e1"
        strokeWidth="0.9"
      />
      <path d="M51 56 L55 44" stroke="#fde047" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="52.5" cy="49" rx="1.6" ry="2.8" transform="rotate(-25 52.5 49)" fill="#facc15" />
      <ellipse cx="54.2" cy="45.5" rx="1.5" ry="2.5" transform="rotate(-25 54.2 45.5)" fill="#fde047" />

      <circle cx="36" cy="36" r="11.2" fill="#fed7aa" stroke="#c2410c" strokeOpacity="0.4" strokeWidth="1" />
      <circle cx="32" cy="35" r="1.5" fill="#1e293b" />
      <circle cx="40" cy="35" r="1.5" fill="#1e293b" />
      <path d="M29.5 32 Q32 30.5 34.5 32" fill="none" stroke="#7c2d12" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M37.5 32 Q40 30.5 42.5 32" fill="none" stroke="#7c2d12" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M31.8 39.5 Q36 43.2 40.2 39.5" fill="none" stroke="#9a3412" strokeWidth="1.7" strokeLinecap="round" />

      <ellipse cx="36" cy="25.5" rx="25" ry="5.5" fill="#fde047" stroke="#b45309" strokeWidth="1.4" />
      <path
        d="M15 24.5 L36 10 L57 24.5 Z"
        fill="#f59e0b"
        stroke="#92400e"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M24 23.5 L36 12 L48 23.5" fill="none" stroke="#fef08a" strokeOpacity="0.65" strokeWidth="1.1" />
      <path d="M22.5 22.8 Q36 25.5 49.5 22.8" fill="none" stroke="#dc2626" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
};

interface RoleEmblemIconProps {
  role: DoudizhuRole;
  className?: string;
}

/**
 * Compact crisp vector emblem icon (Golden Crown for Landlord, Wide Straw Hat for Farmer).
 */
export const RoleEmblemIcon: React.FC<RoleEmblemIconProps> = ({
  role,
  className = 'h-4 w-4',
}) => {
  if (role === 'landlord') {
    return (
      <svg viewBox="0 0 24 24" preserveAspectRatio="xMidYMid meet" className={`${className} aspect-square shrink-0 block`} aria-hidden="true">
        <path
          d="M3 17.5 L4.5 8.5 L9 12.5 L12 6 L15 12.5 L19.5 8.5 L21 17.5 Z"
          fill="#facc15"
          stroke="#78350f"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <rect x="3.5" y="17.5" width="17" height="3" rx="1.2" fill="#d97706" stroke="#78350f" strokeWidth="1.1" />
        <circle cx="12" cy="5.2" r="1.4" fill="#fef08a" stroke="#92400e" strokeWidth="0.8" />
        <circle cx="4.5" cy="7.8" r="1.1" fill="#fef08a" stroke="#92400e" strokeWidth="0.7" />
        <circle cx="19.5" cy="7.8" r="1.1" fill="#fef08a" stroke="#92400e" strokeWidth="0.7" />
        <circle cx="12" cy="14.2" r="1.3" fill="#e11d48" />
      </svg>
    );
  }

  if (role === 'farmer') {
    return (
      <svg viewBox="0 0 24 24" preserveAspectRatio="xMidYMid meet" className={`${className} aspect-square shrink-0 block`} aria-hidden="true">
        <ellipse cx="12" cy="16.5" rx="10.5" ry="2.8" fill="#fde047" stroke="#92400e" strokeWidth="1.1" />
        <path d="M3.5 16 L12 6.5 L20.5 16 Z" fill="#f59e0b" stroke="#92400e" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M6.5 14.5 Q12 16 17.5 14.5" fill="none" stroke="#dc2626" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" preserveAspectRatio="xMidYMid meet" className={`${className} aspect-square shrink-0 block`} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="#334155" stroke="#cbd5e1" strokeWidth="1.5" />
      <text x="12" y="16" textAnchor="middle" fontSize="11" fontWeight="900" fill="#fde047">
        ?
      </text>
    </svg>
  );
};

interface RoleBadgeProps {
  role: DoudizhuRole;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const RoleBadge: React.FC<RoleBadgeProps> = ({ role, size = 'md', className = '' }) => {
  const isLandlord = role === 'landlord';
  const isFarmer = role === 'farmer';

  const toneClass = isLandlord
    ? 'border-amber-200 bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-amber-950 shadow-[0_2px_10px_rgba(250,204,21,0.55)]'
    : isFarmer
      ? 'border-sky-200/80 bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-700 text-white shadow-[0_2px_10px_rgba(37,99,235,0.4)]'
      : 'border-slate-300/50 bg-slate-800/85 text-slate-100';

  const sizeClass =
    size === 'lg'
      ? 'gap-2 px-3.5 py-1 text-base'
      : size === 'md'
        ? 'gap-1.5 px-3 py-1 text-base'
        : 'gap-1 px-2 py-0.5 text-xs';

  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4.5 w-4.5';

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md border font-black tracking-wide whitespace-nowrap ${toneClass} ${sizeClass} ${className}`}
    >
      <RoleEmblemIcon role={role} className={iconSize} />
      <span>{isLandlord ? '地主' : isFarmer ? '农民' : '叫分中'}</span>
    </span>
  );
};
