import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Eye, EyeOff } from 'lucide-react';
import {
  POCHETTE_LOCKUP_KERN_GAP,
  POCHETTE_LOCKUP_P_SCALE,
  POCHETTE_LOCKUP_P_WIDTH,
  POCHETTE_LOCKUP_P_Y,
  POCHETTE_LOCKUP_VB_HEIGHT,
  POCHETTE_MARK_BOTTOM_BODY_PATH,
  POCHETTE_MARK_TOP_FLAP_PATH,
  POCHETTE_MARK_VIEWBOX,
  POCHETTE_OCHETTE_PATH,
  POCHETTE_OCHETTE_WIDTH,
} from './PochetteBrandVectors';

/**
 * Authentic Pochette folded-P brand mark rendered as a crisp inline vector SVG
 * (zero padding, zero raster blur, zero browser cache drift).
 */
export function PochetteMark({
  className = 'w-4 h-4',
  color = 'currentColor',
}: {
  className?: string;
  color?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox={POCHETTE_MARK_VIEWBOX}
      fill={color}
      className={`inline-block shrink-0 ${className}`}
    >
      <path d={POCHETTE_MARK_TOP_FLAP_PATH} />
      <path d={POCHETTE_MARK_BOTTOM_BODY_PATH} />
    </svg>
  );
}

/**
 * Unified vector Pochette wordmark (`[P-mark]ochette` in Montserrat ExtraBold).
 * Both the folded P mark and "ochette" share the exact same vector vertical
 * coordinate space (y=0 top of 'h', y=100 baseline, y=101.21 round overshoot),
 * guaranteeing identical optical alignment and true vertical centering on every
 * OS, browser, viewport, and theme.
 */
export function PochetteLockup({
  className = '',
  color = 'currentColor',
  compact = false,
}: {
  className?: string;
  color?: string;
  compact?: boolean;
}) {
  const glideEase = [0.32, 0.72, 0, 1] as const;
  const hEm = 0.76;
  const pWidthEm = +(hEm * (POCHETTE_LOCKUP_P_WIDTH / POCHETTE_LOCKUP_VB_HEIGHT)).toFixed(4);
  const ochetteTotalVbWidth = POCHETTE_OCHETTE_WIDTH + POCHETTE_LOCKUP_KERN_GAP;
  const ochetteWidthEm = +(hEm * (ochetteTotalVbWidth / POCHETTE_LOCKUP_VB_HEIGHT)).toFixed(4);

  return (
    <span
      role="img"
      aria-label="Pochette"
      className={`inline-flex items-center select-none leading-none ${className}`}
      style={{ color }}
    >
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${POCHETTE_LOCKUP_P_WIDTH} ${POCHETTE_LOCKUP_VB_HEIGHT}`}
        fill={color}
        className="relative z-10 block shrink-0"
        style={{
          height: `${hEm}em`,
          width: `${pWidthEm}em`,
        }}
      >
        <g transform={`translate(0, ${POCHETTE_LOCKUP_P_Y}) scale(${POCHETTE_LOCKUP_P_SCALE})`}>
          <path d={POCHETTE_MARK_TOP_FLAP_PATH} />
          <path d={POCHETTE_MARK_BOTTOM_BODY_PATH} />
        </g>
      </svg>

      {/* Clean, zero-lag GPU-composited pocket slide (matches Pochette splash choreography) */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{
          width: compact ? '0em' : `${ochetteWidthEm}em`,
        }}
        transition={{
          duration: 1.05,
          ease: glideEase,
        }}
        className="pointer-events-none inline-flex items-center overflow-hidden shrink-0"
        style={{ height: `${hEm}em` }}
      >
        <motion.svg
          viewBox={`${-POCHETTE_LOCKUP_KERN_GAP} 0 ${ochetteTotalVbWidth} ${POCHETTE_LOCKUP_VB_HEIGHT}`}
          fill={color}
          initial={false}
          animate={{
            x: compact ? '-100%' : '0%',
            opacity: compact ? 0 : 1,
          }}
          transition={{
            x: { duration: 1.05, ease: glideEase },
            opacity: { duration: compact ? 0.65 : 0.8, ease: glideEase },
          }}
          className="block shrink-0"
          style={{
            height: `${hEm}em`,
            width: `${ochetteWidthEm}em`,
            willChange: 'transform, opacity',
          }}
        >
          <path d={POCHETTE_OCHETTE_PATH} />
        </motion.svg>
      </motion.span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  2x2 Twill Carbon Fiber Pattern (from src/components/ui/CarbonFiberCard)   */
/* -------------------------------------------------------------------------- */
const HORIZONTAL_TOWS = [
  { key: 'h0', x: 0.3, y: 0.3 },
  { key: 'h1a', x: 12.3, y: 4.3 },
  { key: 'h1b', x: -3.7, y: 4.3 },
  { key: 'h2', x: 8.3, y: 8.3 },
  { key: 'h3', x: 4.3, y: 12.3 },
] as const;

const VERTICAL_TOWS = [
  { key: 'v0', x: 0.3, y: 8.3 },
  { key: 'v1', x: 4.3, y: 4.3 },
  { key: 'v2', x: 8.3, y: 0.3 },
  { key: 'v3a', x: 12.3, y: 12.3 },
  { key: 'v3b', x: 12.3, y: -3.7 },
] as const;

const CarbonWeaveBackdrop = React.memo(function CarbonWeaveBackdrop() {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const patternId = `cf_weave_${uid}`;
  const hTowId = `cf_htow_${uid}`;
  const hTuckId = `cf_htuck_${uid}`;
  const vTowId = `cf_vtow_${uid}`;
  const vTuckId = `cf_vtuck_${uid}`;
  const vignetteId = `cf_vig_${uid}`;

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full"
      style={{ contain: 'strict' }}
    >
      <defs>
        <linearGradient id={hTowId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1B1D22" />
          <stop offset="30%" stopColor="#3E424B" />
          <stop offset="58%" stopColor="#26282F" />
          <stop offset="100%" stopColor="#0C0D10" />
        </linearGradient>
        <linearGradient id={hTuckId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#050507" stopOpacity={0.78} />
          <stop offset="22%" stopColor="#050507" stopOpacity={0} />
          <stop offset="78%" stopColor="#050507" stopOpacity={0} />
          <stop offset="100%" stopColor="#050507" stopOpacity={0.78} />
        </linearGradient>
        <linearGradient id={vTowId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#0C0D10" />
          <stop offset="34%" stopColor="#282B32" />
          <stop offset="66%" stopColor="#17191E" />
          <stop offset="100%" stopColor="#090A0C" />
        </linearGradient>
        <linearGradient id={vTuckId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#050507" stopOpacity={0.78} />
          <stop offset="22%" stopColor="#050507" stopOpacity={0} />
          <stop offset="78%" stopColor="#050507" stopOpacity={0} />
          <stop offset="100%" stopColor="#050507" stopOpacity={0.78} />
        </linearGradient>
        <pattern
          id={patternId}
          patternUnits="userSpaceOnUse"
          width={12}
          height={12}
          viewBox="0 0 16 16"
        >
          <rect x={0} y={0} width={16} height={16} fill="#08090B" />
          {HORIZONTAL_TOWS.map((tow) => (
            <React.Fragment key={tow.key}>
              <rect
                x={tow.x}
                y={tow.y}
                width={7.4}
                height={3.4}
                rx={0.7}
                fill={`url(#${hTowId})`}
              />
              <rect
                x={tow.x}
                y={tow.y}
                width={7.4}
                height={3.4}
                rx={0.7}
                fill={`url(#${hTuckId})`}
              />
            </React.Fragment>
          ))}
          {VERTICAL_TOWS.map((tow) => (
            <React.Fragment key={tow.key}>
              <rect
                x={tow.x}
                y={tow.y}
                width={3.4}
                height={7.4}
                rx={0.7}
                fill={`url(#${vTowId})`}
              />
              <rect
                x={tow.x}
                y={tow.y}
                width={3.4}
                height={7.4}
                rx={0.7}
                fill={`url(#${vTuckId})`}
              />
            </React.Fragment>
          ))}
        </pattern>
        <radialGradient id={vignetteId} cx="32%" cy="20%" rx="78%" ry="85%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.07} />
          <stop offset="52%" stopColor="#000000" stopOpacity={0.08} />
          <stop offset="100%" stopColor="#000000" stopOpacity={0.58} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width="100%" height="100%" fill={`url(#${patternId})`} />
      <rect x={0} y={0} width="100%" height="100%" fill={`url(#${vignetteId})`} />
    </svg>
  );
});

/* -------------------------------------------------------------------------- */
/*  Hero Centerpiece: Pochette CarbonFiber HeroCard (Net Worth / Spending)    */
/* -------------------------------------------------------------------------- */
type BalanceMode = 'net_worth' | 'spending';

const NET_WORTH_PATH =
  'M 0 36 C 18 35, 30 30, 48 27 C 66 24, 80 28, 98 22 C 116 16, 132 19, 150 13 C 168 7, 184 9, 200 4';
const NET_WORTH_AREA = `${NET_WORTH_PATH} L 200 44 L 0 44 Z`;

const SPENDING_PATH =
  'M 0 38 C 20 34, 34 22, 52 25 C 70 28, 84 18, 102 21 C 120 24, 136 14, 154 17 C 172 20, 184 13, 200 15';
const SPENDING_AREA = `${SPENDING_PATH} L 200 44 L 0 44 Z`;

export const PochetteHeroCard: React.FC = () => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const weaveLightRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const motionRef = useRef({
    hovered: false,
    targetRx: 0,
    targetRy: 0,
    targetLx: 0.5,
    targetLy: 0.5,
    targetHover: 0,
    rx: 0,
    ry: 0,
    lx: 0.5,
    ly: 0.5,
    hover: 0,
    width: 260,
    height: 164,
  });
  const sparkGradId = `spark-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [mode, setMode] = useState<BalanceMode>('net_worth');
  const [masked, setMasked] = useState(false);

  const isNetWorth = mode === 'net_worth';
  const lineColor = isNetWorth ? '#34C796' : '#E4E4E7';
  const amountText = masked ? '••••••' : isNetWorth ? '$24,890.40' : '$2,140.80';
  const deltaText = masked ? '••%' : isNetWorth ? '+4.8% this month' : '-12% vs last month';

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const stepAnimation = (now: number) => {
    const s = motionRef.current;
    const dt = lastTimeRef.current
      ? Math.min((now - lastTimeRef.current) / 1000, 0.05)
      : 1 / 60;
    lastTimeRef.current = now;

    const tiltAlpha = 1 - Math.exp(-dt * (s.hovered ? 10 : 7));
    const lightAlpha = 1 - Math.exp(-dt * 9);
    const hoverAlpha = 1 - Math.exp(-dt * (s.hovered ? 8 : 5.5));

    s.rx += (s.targetRx - s.rx) * tiltAlpha;
    s.ry += (s.targetRy - s.ry) * tiltAlpha;
    s.lx += (s.targetLx - s.lx) * lightAlpha;
    s.ly += (s.targetLy - s.ly) * lightAlpha;
    s.hover += (s.targetHover - s.hover) * hoverAlpha;

    const el = cardRef.current;
    if (el) {
      const liftY = -s.hover * 2;
      const scale = 1 + s.hover * 0.014;
      // Apply perspective directly in transform (no preserve-3d ancestor) to prevent Z-plane clipping & cursor hit-test flicker
      el.style.transform = `perspective(1000px) rotateX(${s.rx.toFixed(3)}deg) rotateY(${s.ry.toFixed(3)}deg) translate3d(0, ${liftY.toFixed(2)}px, 0) scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`;
    }

    const tx = (s.lx - 0.5) * s.width;
    const ty = (s.ly - 0.5) * s.height;

    if (weaveLightRef.current) {
      weaveLightRef.current.style.transform = `translate3d(${(tx * 0.85).toFixed(1)}px, ${(ty * 0.85).toFixed(1)}px, 0)`;
      weaveLightRef.current.style.opacity = s.hover.toFixed(3);
    }

    if (sheenRef.current) {
      const glareX = (0.5 - s.lx) * s.width * 0.5;
      const glareY = (0.5 - s.ly) * s.height * 0.35;
      sheenRef.current.style.transform = `translate3d(${glareX.toFixed(1)}px, ${glareY.toFixed(1)}px, 0)`;
      sheenRef.current.style.opacity = s.hover.toFixed(3);
    }

    if (shadowRef.current) {
      const sx = -s.ry * 1.1;
      const sy = s.rx * 0.6 + s.hover * 2.5;
      const sScale = 1 - s.hover * 0.03;
      shadowRef.current.style.transform = `translate3d(${sx.toFixed(2)}px, ${sy.toFixed(2)}px, 0) scale(${sScale.toFixed(4)})`;
    }

    const settled =
      !s.hovered &&
      Math.abs(s.rx) < 0.005 &&
      Math.abs(s.ry) < 0.005 &&
      s.hover < 0.003;

    if (settled) {
      s.rx = 0;
      s.ry = 0;
      s.hover = 0;
      if (el) el.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0) scale3d(1, 1, 1)';
      if (weaveLightRef.current) weaveLightRef.current.style.opacity = '0';
      if (sheenRef.current) sheenRef.current.style.opacity = '0';
      if (shadowRef.current) shadowRef.current.style.transform = '';
      rafRef.current = null;
      lastTimeRef.current = 0;
      return;
    }

    rafRef.current = window.requestAnimationFrame(stepAnimation);
  };

  const ensureLoop = () => {
    if (rafRef.current === null) {
      lastTimeRef.current = 0;
      rafRef.current = window.requestAnimationFrame(stepAnimation);
    }
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = boxRef.current;
    if (box) {
      const rect = box.getBoundingClientRect();
      motionRef.current.width = rect.width;
      motionRef.current.height = rect.height;
      const nx = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
      const ny = Math.min(Math.max((e.clientY - rect.top) / rect.height, 0), 1);
      if (motionRef.current.hover < 0.05) {
        motionRef.current.lx = nx;
        motionRef.current.ly = ny;
      }
      motionRef.current.targetLx = nx;
      motionRef.current.targetLy = ny;
      motionRef.current.targetRx = (0.5 - ny) * 6.5;
      motionRef.current.targetRy = (nx - 0.5) * 8.5;
    }
    motionRef.current.hovered = true;
    motionRef.current.targetHover = 1;
    ensureLoop();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = boxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const s = motionRef.current;
    s.width = rect.width;
    s.height = rect.height;
    const nx = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    const ny = Math.min(Math.max((e.clientY - rect.top) / rect.height, 0), 1);
    s.targetLx = nx;
    s.targetLy = ny;
    s.targetRx = (0.5 - ny) * 6.5;
    s.targetRy = (nx - 0.5) * 8.5;
    s.hovered = true;
    s.targetHover = 1;
    ensureLoop();
  };

  const handlePointerLeave = () => {
    const s = motionRef.current;
    s.hovered = false;
    s.targetRx = 0;
    s.targetRy = 0;
    s.targetHover = 0;
    ensureLoop();
  };

  return (
    <div className="p1-card-wrap relative z-20 flex justify-center mt-6">
      <div
        ref={boxRef}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="p1-card-box relative w-[260px] h-[164px] cursor-default"
      >
        {/* Resting & tilt-reactive ground shadow (outer handles tilt shift, inner handles idle pulse) */}
        <div
          ref={shadowRef}
          aria-hidden="true"
          className="p1-card-shadow pointer-events-none absolute left-[4%] right-[4%] -bottom-2.5 h-5 blur-md"
          style={{ willChange: 'transform' }}
        >
          <div className="animate-shadow-pulse w-full h-full rounded-full bg-black/45" />
        </div>

        {/* Subtle idle vertical levitation (strictly 2D stacking, no preserve-3d Z-fighting) */}
        <div className="animate-card-float w-full h-full">
          {/* Interactive 3D tilt Pochette CarbonFiber HeroCard (pure hardware-composited, zero blend/mask readback) */}
          <div
            ref={cardRef}
            className="p1-card relative w-full h-full rounded-[10px] overflow-hidden select-none"
            style={{
              backgroundColor: '#0A0B0D',
              isolation: 'isolate',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 -1px 0 rgba(0, 0, 0, 0.78), 0 12px 28px -8px rgba(0, 0, 0, 0.46)',
              willChange: 'transform',
              transform:
                'perspective(1000px) rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0) scale3d(1, 1, 1)',
            }}
          >
            {/* Authentic Pochette 2x2 Twill Carbon Fiber Weave */}
            <CarbonWeaveBackdrop />

            {/* Subtle resting epoxy clear-coat sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(138deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.015) 32%, rgba(0, 0, 0, 0.12) 72%, rgba(0, 0, 0, 0.30) 100%)',
              }}
            />

            {/* Layer 1: Soft alpha-composited specular catchlight (zero mix-blend-mode flicker) */}
            <div
              ref={weaveLightRef}
              aria-hidden="true"
              className="pointer-events-none absolute -inset-[50%]"
              style={{
                opacity: 0,
                willChange: 'transform, opacity',
                background:
                  'radial-gradient(ellipse 52% 48% at 50% 50%, rgba(255, 255, 255, 0.10) 0%, rgba(220, 245, 236, 0.04) 40%, transparent 74%)',
              }}
            />

            {/* Layer 2: Broad angled epoxy clear-coat reflection band */}
            <div
              ref={sheenRef}
              aria-hidden="true"
              className="pointer-events-none absolute -inset-[65%]"
              style={{
                opacity: 0,
                willChange: 'transform, opacity',
                background:
                  'linear-gradient(122deg, transparent 30%, rgba(255, 255, 255, 0.025) 43%, rgba(255, 255, 255, 0.075) 50%, rgba(210, 242, 232, 0.03) 56%, transparent 68%)',
              }}
            />

            {/* Real Pochette Home HeroCard Content */}
            <div className="p1-hero-card-inner relative z-10 w-full h-full flex flex-col justify-between p-[7.5%] text-left">
              {/* Top Row: Net Worth / Spending SegmentedControl + Pochette Mark */}
              <div className="flex items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label="Balance view mode"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center rounded-[4px] bg-white/[0.08] p-[2px] border border-white/[0.08]"
                >
                  <button
                    type="button"
                    onClick={() => setMode('net_worth')}
                    aria-pressed={isNetWorth}
                    className={`p1-card-seg px-[6px] py-[2px] rounded-[3px] font-medium tracking-[-0.01em] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white ${
                      isNetWorth
                        ? 'bg-white text-[#0A0B0D]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    Net Worth
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('spending')}
                    aria-pressed={!isNetWorth}
                    className={`p1-card-seg px-[6px] py-[2px] rounded-[3px] font-medium tracking-[-0.01em] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white ${
                      !isNetWorth
                        ? 'bg-white text-[#0A0B0D]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    Spending
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMasked((prev) => !prev);
                    }}
                    aria-label={masked ? 'Show balance' : 'Hide balance'}
                    aria-pressed={masked}
                    className="p1-card-mask-btn inline-flex items-center justify-center rounded-full text-white/60 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white"
                  >
                    {masked ? (
                      <EyeOff className="w-full h-full" aria-hidden="true" />
                    ) : (
                      <Eye className="w-full h-full" aria-hidden="true" />
                    )}
                  </button>
                  <PochetteMark className="p1-card-mark" color="rgba(255,255,255,0.85)" />
                </div>
              </div>

              {/* Middle Row: AnimatedBalance Readout */}
              <div className="my-auto">
                <div className="p1-card-balance font-medium text-white tracking-[-0.03em] tabular-nums leading-none">
                  {amountText}
                </div>
                <div className="p1-card-delta mt-1 flex items-center gap-1.5 tabular-nums leading-none">
                  <span
                    className="inline-block w-[5px] h-[5px] rounded-full shrink-0"
                    style={{ backgroundColor: lineColor }}
                  />
                  <span style={{ color: isNetWorth ? '#34C796' : 'rgba(255,255,255,0.72)' }}>
                    {deltaText}
                  </span>
                </div>
              </div>

              {/* Bottom Row: ScrubLineChart Sparkline */}
              <div className="w-full h-[30%] flex items-end">
                <svg
                  viewBox="0 0 200 44"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="w-full h-full overflow-visible"
                >
                  <defs>
                    <linearGradient id={sparkGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={lineColor} stopOpacity={0.28} />
                      <stop offset="100%" stopColor={lineColor} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <path
                    d={isNetWorth ? NET_WORTH_AREA : SPENDING_AREA}
                    fill={`url(#${sparkGradId})`}
                  />
                  <path
                    d={isNetWorth ? NET_WORTH_PATH : SPENDING_PATH}
                    fill="none"
                    stroke={lineColor}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx={200}
                    cy={isNetWorth ? 4 : 15}
                    r={3}
                    fill={lineColor}
                  />
                </svg>
              </div>
            </div>

            {/* Crisp resting hairline metallic rim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[inherit] border"
              style={{ borderColor: 'rgba(255, 255, 255, 0.12)' }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Access Section Showcase: Authentic Pochette WalletCard Editions           */
/* -------------------------------------------------------------------------- */
export type PochetteCardEdition = 'obsidian' | 'porcelain' | 'leather';

const GUILLOCHE_PATH = Array.from({ length: 24 }, (_, i) =>
  `M${124 + i * 9} 240 C410 120 ${42 + i * 10} 96 388 ${-70 + i * 8}`,
).join(' ');

const LEDGER_GRID_PATH = [
  ...Array.from({ length: 12 }, (_, i) => `M${120 + i * 20} 0 V208`),
  ...Array.from({ length: 10 }, (_, i) => `M120 ${16 + i * 20} H340`),
].join(' ');

const LEDGER_DOTS = [
  { x: 160, y: 36 },
  { x: 200, y: 36 },
  { x: 240, y: 36 },
  { x: 280, y: 36 },
  { x: 180, y: 76 },
  { x: 220, y: 76 },
  { x: 260, y: 76 },
  { x: 200, y: 116 },
  { x: 240, y: 116 },
  { x: 280, y: 116 },
] as const;

const WALLET_EDITIONS: Record<
  PochetteCardEdition,
  {
    label: string;
    accountName: string;
    accountType: string;
    currency: string;
    balance: string;
    isLight: boolean;
    chipFill: [string, string];
    chipStroke: string;
    bg?: string;
    texture?: string;
    text: string;
    muted: string;
    border: string;
  }
> = {
  obsidian: {
    label: 'Obsidian',
    accountName: 'Main Checking',
    accountType: 'Bank',
    currency: 'USD',
    balance: '$14,280.00',
    isLight: false,
    chipFill: ['#E7CF9B', '#B89452'],
    chipStroke: '#3A2B12',
    bg: 'linear-gradient(138deg, #222228 0%, #121216 52%, #070709 100%)',
    text: '#FAFAFA',
    muted: 'rgba(250,250,250,0.64)',
    border: 'rgba(255,255,255,0.14)',
  },
  porcelain: {
    label: 'Porcelain',
    accountName: 'Travel Savings',
    accountType: 'Savings',
    currency: 'EUR',
    balance: '€6,450.00',
    isLight: true,
    chipFill: ['#3F424A', '#1E2025'],
    chipStroke: '#9EA3AE',
    bg: 'linear-gradient(138deg, #FFFFFF 0%, #F7F8FA 52%, #EBEEF2 100%)',
    text: '#09090B',
    muted: 'rgba(9,9,11,0.58)',
    border: 'rgba(9,9,11,0.11)',
  },
  leather: {
    label: 'Leather',
    accountName: 'Daily Pocket',
    accountType: 'Cash',
    currency: 'USD',
    balance: '$1,840.50',
    isLight: false,
    chipFill: ['#E7CF9B', '#B89452'],
    chipStroke: '#3A2B12',
    texture: '/assets/hero-cards/leather-espresso.jpg',
    text: '#FAF6F0',
    muted: 'rgba(250,246,240,0.72)',
    border: 'rgba(214,175,138,0.26)',
  },
};

export const PochetteWalletCardShowcase: React.FC = () => {
  const [edition, setEdition] = useState<PochetteCardEdition>('obsidian');
  const [cardHovered, setCardHovered] = useState(false);
  const [cardPointer, setCardPointer] = useState({ x: 50, y: 50, rx: 0, ry: 0 });
  const chipGradId = `wc-chip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const current = WALLET_EDITIONS[edition];

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = Math.min(Math.max(((e.clientX - rect.left) / rect.width) * 100, 0), 100);
    const py = Math.min(Math.max(((e.clientY - rect.top) / rect.height) * 100, 0), 100);
    const motionReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rx = motionReduced ? 0 : Number((((50 - py) / 50) * 4).toFixed(2));
    const ry = motionReduced ? 0 : Number((((px - 50) / 50) * 5).toFixed(2));
    setCardPointer({ x: px, y: py, rx, ry });
  };

  return (
    <div className="flex flex-col items-center md:items-start" style={{ perspective: '900px' }}>
      <div
        role="img"
        aria-label={`Pochette ${current.label} wallet card preview showing ${current.accountName} balance ${current.balance}`}
        onPointerEnter={() => setCardHovered(true)}
        onPointerMove={handleCardPointerMove}
        onPointerLeave={() => {
          setCardHovered(false);
          setCardPointer({ x: 50, y: 50, rx: 0, ry: 0 });
        }}
        className="relative w-full max-w-[300px] aspect-[219/138] rounded-[10px] overflow-hidden cursor-pointer select-none"
        style={{
          background: current.bg ?? '#1C130D',
          boxShadow: current.isLight
            ? 'inset 0 0 0 1px rgba(0, 0, 0, 0.08), 0 16px 32px -12px rgba(0, 0, 0, 0.14)'
            : 'inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 16px 32px -12px rgba(0, 0, 0, 0.34)',
          transform: `rotateX(${cardPointer.rx}deg) rotateY(${cardPointer.ry}deg)`,
          transition: cardHovered
            ? 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1), background 300ms ease'
            : 'transform 500ms cubic-bezier(0.16, 1, 0.3, 1), background 300ms ease',
        }}
      >
        {/* Real Leather Texture when Leather edition is active */}
        {current.texture ? (
          <>
            <img
              src={current.texture}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(155deg, rgba(255,232,206,0.08) 0%, rgba(18,10,5,0.18) 55%, rgba(18,10,5,0.52) 100%)',
              }}
            />
          </>
        ) : null}

        {/* Authentic WalletCard Pattern Layers (Guilloché for Obsidian, Ledger Grid for Porcelain) */}
        {edition === 'obsidian' ? (
          <svg
            viewBox="0 0 340 208"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
          >
            <path d={GUILLOCHE_PATH} fill="none" stroke="#D4D4D8" strokeWidth="0.7" />
          </svg>
        ) : null}

        {edition === 'porcelain' ? (
          <svg
            viewBox="0 0 340 208"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
          >
            <path d={LEDGER_GRID_PATH} fill="none" stroke="#52525B" strokeWidth="0.65" />
            {LEDGER_DOTS.map((d, i) => (
              <circle key={i} cx={d.x} cy={d.y} r="1.4" fill="#52525B" />
            ))}
          </svg>
        ) : null}

        {/* Inside-card pointer specular sheen */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
            cardHovered ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background: current.isLight
              ? `radial-gradient(circle 140px at ${cardPointer.x}% ${cardPointer.y}%, rgba(255, 255, 255, 0.72) 0%, rgba(52, 199, 150, 0.14) 40%, transparent 75%)`
              : `radial-gradient(circle 140px at ${cardPointer.x}% ${cardPointer.y}%, rgba(255, 255, 255, 0.14) 0%, rgba(52, 199, 150, 0.08) 34%, transparent 72%)`,
          }}
        />

        {/* Inside-card diagonal wave sweep */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-300 ${
            cardHovered ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            className={`absolute -top-[40%] left-0 w-[48%] h-[180%] ${
              cardHovered ? 'card-wave-active' : ''
            }`}
            style={{
              background: current.isLight
                ? 'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.5) 50%, transparent 100%)'
                : 'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.08) 50%, transparent 100%)',
            }}
          />
        </div>

        {/* Authentic Pochette WalletCard Layout */}
        <div className="relative z-10 w-full h-full flex flex-col justify-between p-[7.5%] text-left">
          {/* Top Row: Brand Mark + Account Type & Currency Tag */}
          <div className="flex items-center justify-between">
            <PochetteMark className="w-4 h-4" color={current.text} />

            <div className="flex items-center gap-1.5">
              <span
                className="text-[9px] font-medium uppercase tracking-[0.06em]"
                style={{ color: current.muted }}
              >
                {current.accountType}
              </span>
              <span
                className="px-1.5 py-0.5 rounded-[3px] text-[9px] font-semibold tracking-[0.04em] border"
                style={{
                  color: current.text,
                  borderColor: current.border,
                  backgroundColor: current.isLight
                    ? 'rgba(9,9,11,0.05)'
                    : 'rgba(255,255,255,0.09)',
                }}
              >
                {current.currency}
              </span>
            </div>
          </div>

          {/* Middle Row: EMV Chip + Contactless NFC Waves */}
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 40 30" aria-hidden="true" className="w-[30px] h-[22px]">
              <defs>
                <linearGradient id={chipGradId} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={current.chipFill[0]} />
                  <stop offset="100%" stopColor={current.chipFill[1]} />
                </linearGradient>
              </defs>
              <rect width="40" height="30" rx="6" fill={`url(#${chipGradId})`} />
              <path
                d="M12 0v7q0 3 3 3h10q3 0 3-3V0M12 30v-7q0-3 3-3h10q3 0 3 3v7M0 10h15v10H0M40 10H25v10h15"
                stroke={current.chipStroke}
                strokeWidth="0.9"
                fill="none"
              />
            </svg>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="w-3.5 h-3.5">
              <path
                d="M7.5 9.2a4.5 4.5 0 0 1 0 5.6M11 6.8a8 8 0 0 1 0 10.4M14.5 4.5a11.5 11.5 0 0 1 0 15"
                fill="none"
                stroke={current.muted}
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </div>

          {/* Bottom Row: Account Name & Balance */}
          <div>
            <div
              className="text-[10px] font-normal tracking-[-0.01em] truncate"
              style={{ color: current.muted }}
            >
              {current.accountName}
            </div>
            <div
              className="text-[20px] font-medium tracking-[-0.03em] tabular-nums leading-tight"
              style={{ color: current.text }}
            >
              {current.balance}
            </div>
          </div>
        </div>

        {/* 1px border highlight strictly on the card edge */}
        <div
          aria-hidden="true"
          className={`card-border-mask pointer-events-none absolute inset-0 rounded-[inherit] p-[1px] transition-opacity duration-300 ${
            cardHovered ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            className="w-full h-full rounded-[inherit]"
            style={{
              background: current.isLight
                ? `radial-gradient(circle 120px at ${cardPointer.x}% ${cardPointer.y}%, rgba(17, 17, 17, 0.45) 0%, rgba(52, 199, 150, 0.45) 36%, transparent 72%)`
                : `radial-gradient(circle 120px at ${cardPointer.x}% ${cardPointer.y}%, rgba(255, 255, 255, 0.72) 0%, rgba(52, 199, 150, 0.42) 32%, rgba(255, 255, 255, 0.1) 68%, transparent 100%)`,
            }}
          />
        </div>
      </div>

      {/* Minimal Square-Corner Switcher (exact template styling) */}
      <div
        role="group"
        aria-label="Wallet card finish"
        className="mt-5 inline-flex border border-black/[0.1] rounded-[2px] bg-white/70"
      >
        {(['obsidian', 'porcelain', 'leather'] as const).map((key) => {
          const isSelected = edition === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setEdition(key)}
              className={`px-3.5 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#080808] ${
                isSelected
                  ? 'bg-[#080808] text-white'
                  : 'bg-transparent text-[#686C70] hover:text-[#111111]'
              }`}
            >
              {WALLET_EDITIONS[key].label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
