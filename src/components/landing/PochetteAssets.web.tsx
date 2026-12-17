import React, { useId } from 'react';
import {
  CreditCard,
  Landmark,
  Plane,
  Smartphone,
  Wallet,
} from './Icons.web';
import { WALLET_CARD_PALETTES } from '@/theme/cardStyles';
import type { AccountCardColor, AccountCardPattern } from '@/types/domain';

/* Exact OnboardingIntro.tsx leather sleeve geometry (296 x 152 unit space) */
const POCHETTE_BODY_PATH =
  'M 0 18 Q 0 0 18 0 L 92 0 C 112 0 120 26 148 26 C 176 26 184 0 204 0 L 278 0 Q 296 0 296 18 L 296 124 Q 296 152 268 152 L 28 152 Q 0 152 0 124 Z';
const POCHETTE_STITCH_PATH =
  'M 9 18 Q 9 9 18 9 L 92 9 C 108 9 116 35 148 35 C 180 35 188 9 204 9 L 278 9 Q 287 9 287 18 L 287 124 Q 287 143 268 143 L 28 143 Q 9 143 9 124 Z';
const POCHETTE_LIP_HIGHLIGHT =
  'M 18 1 L 92 1 C 112 1 120 27 148 27 C 176 27 184 1 204 1 L 278 1';

/* Exact WalletCard.tsx precomputed Guilloché vector curves */
const GUILLOCHE_PATH = Array.from({ length: 28 }, (_, i) =>
  `M${132 + i * 7} 236 C406 118 ${48 + i * 8} 94 388 ${-66 + i * 6}`,
).join(' ');

const CONTOUR_RADII = [36, 62, 90, 120, 152, 186, 224, 266];

const BRUSHED_PATH = Array.from({ length: 24 }, (_, i) => `M0 ${6 + i * 9} H340`).join(' ');

const EMBLEM_SPOKES = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * Math.PI) / 8;
  const inner = i % 2 === 0 ? 18 : 28;
  const outer = i % 2 === 0 ? 74 : 58;
  const cx = 278;
  const cy = 110;
  return {
    x1: cx + Math.cos(angle) * inner,
    y1: cy + Math.sin(angle) * inner,
    x2: cx + Math.cos(angle) * outer,
    y2: cy + Math.sin(angle) * outer,
    major: i % 2 === 0,
  };
});

export function PochetteLockup({
  size = 24,
  inverted = false,
}: {
  size?: number;
  inverted?: boolean;
}) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        fontFamily: 'var(--pl-font-display)',
        fontWeight: 800,
        fontSize: `${size}px`,
        letterSpacing: '-0.057em',
        lineHeight: 1,
        color: inverted ? '#09090b' : '#fafafa',
        userSelect: 'none',
      }}
    >
      <img
        src="/landing/pochette-mark.png"
        alt=""
        aria-hidden="true"
        style={{
          display: 'block',
          width: `${size * 0.79}px`,
          height: 'auto',
          marginRight: `${-size * 0.025}px`,
          transform: 'translateY(0.055em)',
          filter: inverted ? 'invert(1)' : 'none',
        }}
      />
      <span>ochette</span>
    </span>
  );
}

export function LeatherSleeve({ className = '' }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const clipId = `pl-sleeve-clip-${uid}`;
  const shadeId = `pl-sleeve-shade-${uid}`;

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '296 / 152',
        containerType: 'inline-size',
      }}
    >
      <svg
        viewBox="0 0 296 152"
        width="100%"
        height="100%"
        aria-hidden="true"
        style={{ display: 'block', width: '100%', height: '100%' }}
      >
        <defs>
          <clipPath id={clipId}>
            <path d={POCHETTE_BODY_PATH} />
          </clipPath>
          <linearGradient id={shadeId} x1="0" y1="0" x2="0.16" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.11" />
            <stop offset="26%" stopColor="#000000" stopOpacity="0" />
            <stop offset="76%" stopColor="#000000" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.62" />
          </linearGradient>
        </defs>

        <image
          href="/landing/leather-grain.webp"
          x="0"
          y="0"
          width="296"
          height="152"
          preserveAspectRatio="xMidYMid slice"
          clipPath={`url(#${clipId})`}
        />
        <path d={POCHETTE_BODY_PATH} fill={`url(#${shadeId})`} />
        <path
          d={POCHETTE_LIP_HIGHLIGHT}
          fill="none"
          stroke="rgba(255, 255, 255, 0.24)"
          strokeWidth="1.25"
        />
        <path
          d={POCHETTE_STITCH_PATH}
          fill="none"
          stroke="rgba(0, 0, 0, 0.82)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d={POCHETTE_STITCH_PATH}
          fill="none"
          stroke="rgba(182, 186, 196, 0.44)"
          strokeWidth="1.15"
          strokeDasharray="4 3.6"
          strokeLinecap="round"
        />
      </svg>

      {/* Blind-debossed folded P & wordmark stamp */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: '21%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '2.2cqw',
          pointerEvents: 'none',
        }}
      >
        <img
          src="/landing/pochette-mark.png"
          alt=""
          style={{
            width: '8.4%',
            height: 'auto',
            opacity: 0.42,
            filter: 'drop-shadow(0 -1px 0.8px rgba(0, 0, 0, 0.95)) drop-shadow(0 1px 0.6px rgba(255, 255, 255, 0.24))',
          }}
        />
        <span
          style={{
            fontFamily: 'var(--pl-font-bold)',
            fontSize: '3.2cqw',
            letterSpacing: '0.32em',
            paddingLeft: '0.32em',
            color: 'rgba(232, 236, 242, 0.44)',
            textShadow: '0 -1px 1px rgba(0, 0, 0, 0.96), 0 1px 1px rgba(255, 255, 255, 0.26)',
          }}
        >
          POCHETTE
        </span>
      </div>
    </div>
  );
}

function CardPatternArt({
  pattern,
  accent,
  isLight,
}: {
  pattern: AccountCardPattern;
  accent: string;
  isLight: boolean;
}) {
  const stroke = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.13)';
  const strokeSoft = isLight ? 'rgba(15, 23, 42, 0.07)' : 'rgba(255, 255, 255, 0.07)';

  if (pattern === 'guilloche') {
    return (
      <svg viewBox="0 0 340 212" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <path d={GUILLOCHE_PATH} fill="none" stroke={stroke} strokeWidth="0.95" />
      </svg>
    );
  }

  if (pattern === 'geometric') {
    return (
      <svg viewBox="0 0 340 212" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <polygon points="150,0 340,0 340,148 232,96" fill={isLight ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.05)'} />
        <polygon points="232,96 340,148 340,212 184,212" fill={isLight ? 'rgba(15,23,42,0.07)' : 'rgba(255,255,255,0.03)'} />
        <line x1="150" y1="0" x2="232" y2="96" stroke={stroke} strokeWidth="1" />
        <line x1="232" y1="96" x2="340" y2="148" stroke={stroke} strokeWidth="1" />
        <line x1="232" y1="96" x2="184" y2="212" stroke={strokeSoft} strokeWidth="1" />
      </svg>
    );
  }

  if (pattern === 'mesh') {
    return (
      <svg viewBox="0 0 340 212" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <defs>
          <radialGradient id="pl-mesh-a" cx="22%" cy="18%" r="58%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.24" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="340" height="212" fill="url(#pl-mesh-a)" />
        <path d="M168 212 L340 66" stroke={stroke} strokeWidth="1" />
        <path d="M214 212 L340 104" stroke={strokeSoft} strokeWidth="1" />
      </svg>
    );
  }

  if (pattern === 'contour') {
    return (
      <svg viewBox="0 0 340 212" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        {CONTOUR_RADII.map((r) => (
          <circle key={r} cx="288" cy="24" r={r} fill="none" stroke={stroke} strokeWidth="0.95" />
        ))}
      </svg>
    );
  }

  if (pattern === 'monolith' || pattern === 'carbon') {
    return (
      <svg viewBox="0 0 340 212" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <path d={BRUSHED_PATH} fill="none" stroke={strokeSoft} strokeWidth="0.9" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 340 212" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
      <circle cx="278" cy="110" r="64" fill="none" stroke={strokeSoft} strokeWidth="1" />
      <circle cx="278" cy="110" r="34" fill="none" stroke={stroke} strokeWidth="1" />
      {EMBLEM_SPOKES.map((s, idx) => (
        <line key={idx} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.major ? stroke : strokeSoft} strokeWidth="0.95" />
      ))}
    </svg>
  );
}

function EmvChip({ tone }: { tone: 'gold' | 'silver' | 'dark' }) {
  const bg =
    tone === 'gold'
      ? 'linear-gradient(135deg, #e7c986 0%, #c8a253 52%, #9a7530 100%)'
      : tone === 'silver'
        ? 'linear-gradient(135deg, #f1f5f9 0%, #cbd5e1 52%, #94a3b8 100%)'
        : 'linear-gradient(135deg, #3f3f46 0%, #27272a 55%, #18181b 100%)';

  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: '36px',
        height: '26px',
        borderRadius: '6px',
        background: bg,
        position: 'relative',
        border: '1px solid rgba(0, 0, 0, 0.25)',
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.35)',
        overflow: 'hidden',
      }}
    >
      <svg viewBox="0 0 36 26" width="36" height="26" style={{ display: 'block' }}>
        <line x1="12" y1="0" x2="12" y2="26" stroke="rgba(0,0,0,0.32)" strokeWidth="0.9" />
        <line x1="24" y1="0" x2="24" y2="26" stroke="rgba(0,0,0,0.32)" strokeWidth="0.9" />
        <line x1="0" y1="9" x2="12" y2="9" stroke="rgba(0,0,0,0.32)" strokeWidth="0.9" />
        <line x1="0" y1="17" x2="12" y2="17" stroke="rgba(0,0,0,0.32)" strokeWidth="0.9" />
        <line x1="24" y1="9" x2="36" y2="9" stroke="rgba(0,0,0,0.32)" strokeWidth="0.9" />
        <line x1="24" y1="17" x2="36" y2="17" stroke="rgba(0,0,0,0.32)" strokeWidth="0.9" />
      </svg>
    </span>
  );
}

export interface PochetteAccountCardProps {
  name: string;
  balance: string;
  typeLabel: string;
  currency: string;
  color: AccountCardColor;
  pattern: AccountCardPattern;
  icon: 'bank' | 'cash' | 'travel' | 'credit' | 'digital';
  showChip?: boolean;
  className?: string;
}

export function PochetteAccountCard({
  name,
  balance,
  typeLabel,
  currency,
  color,
  pattern,
  icon,
  showChip = false,
  className = '',
}: PochetteAccountCardProps) {
  const palette = WALLET_CARD_PALETTES[color];
  const IconComp =
    icon === 'bank'
      ? Landmark
      : icon === 'cash'
        ? Wallet
        : icon === 'travel'
          ? Plane
          : icon === 'credit'
            ? CreditCard
            : Smartphone;

  return (
    <div
      className={`pl-card ${className}`}
      style={{
        background: `linear-gradient(138deg, ${palette.bg[0]} 0%, ${palette.bg[1]} 52%, ${palette.bg[2]} 100%)`,
        color: palette.text,
        border: `1px solid ${palette.border}`,
      }}
    >
      <CardPatternArt pattern={pattern} accent={palette.accent} isLight={palette.isLight} />
      <div className="pl-card-sheen" aria-hidden="true" />

      <div className="pl-card-top">
        <span
          className="pl-card-icon-well"
          style={{
            background: palette.isLight ? 'rgba(9, 9, 11, 0.05)' : 'rgba(255, 255, 255, 0.07)',
            borderColor: palette.border,
          }}
        >
          <IconComp size={18} strokeWidth={1.8} />
        </span>

        <div className="pl-card-badges">
          <span className="pl-card-type">{typeLabel}</span>
          <span
            className="pl-card-currency"
            style={{
              background: palette.isLight ? 'rgba(9, 9, 11, 0.05)' : 'rgba(255, 255, 255, 0.07)',
              borderColor: palette.border,
            }}
          >
            {currency}
          </span>
        </div>
      </div>

      {showChip ? (
        <div className="pl-card-chip-row">
          <EmvChip tone={palette.chipTone} />
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ opacity: 0.55 }}>
            <path d="M8.5 16.5a5 5 0 0 1 0-9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M12 19a9 9 0 0 1 0-14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M15.5 21.5a13 13 0 0 1 0-19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>
      ) : (
        <div style={{ height: '14px' }} aria-hidden="true" />
      )}

      <div className="pl-card-bottom">
        <span className="pl-card-name" style={{ color: palette.muted }}>
          {name}
        </span>
        <span className="pl-card-balance">{balance}</span>
      </div>
    </div>
  );
}
