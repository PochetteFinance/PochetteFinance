/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pochette - The private app for your money
 * Preserves the exact minimalist editorial landing page design (#EAEAE7 canvas,
 * proportional hero, rocky shoreline horizon, hairline dividers, square-corner CTAs)
 * while integrating all Pochette components and interactive sections from commit 2a9c026.
 */
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowRight, Menu, Moon, Smartphone, Sun, X } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { PochetteHeroCard, PochetteLockup } from './PochetteAppComponents';

const AccountsAtelierSection = lazy(() =>
  import('./PochetteCardAtelier').then((m) => ({ default: m.AccountsAtelierSection })),
);
const VoiceStageSection = lazy(() =>
  import('./PochetteShowcaseSections').then((m) => ({ default: m.VoiceStageSection })),
);
const InsightsLedgerSection = lazy(() =>
  import('./PochetteShowcaseSections').then((m) => ({ default: m.InsightsLedgerSection })),
);
const ExperienceSandboxSection = lazy(() =>
  import('./PochetteExperienceAndTrust').then((m) => ({ default: m.ExperienceSandboxSection })),
);
const LaunchFilmSection = lazy(() =>
  import('./PochetteExperienceAndTrust').then((m) => ({ default: m.LaunchFilmSection })),
);
const MembershipPrivacyFaqSection = lazy(() =>
  import('./PochetteExperienceAndTrust').then((m) => ({
    default: m.MembershipPrivacyFaqSection,
  })),
);
const FinaleAndFooter = lazy(() =>
  import('./PochetteExperienceAndTrust').then((m) => ({ default: m.FinaleAndFooter })),
);
const GetAppModal = lazy(() =>
  import('./PochetteExperienceAndTrust').then((m) => ({ default: m.GetAppModal })),
);
const FilmModal = lazy(() =>
  import('./PochetteExperienceAndTrust').then((m) => ({ default: m.FilmModal })),
);
const LegalModal = lazy(() =>
  import('./PochetteExperienceAndTrust').then((m) => ({ default: m.LegalModal })),
);

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface PochetteLandingProps {
  className?: string;
}

const NAV_SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'voice', label: 'Voice' },
  { id: 'insights', label: 'Insights' },
  { id: 'experience', label: 'Experience' },
  { id: 'faq', label: 'FAQ' },
] as const;

const LANDING_STYLES = `
#top {
  --bg-canvas: #ffffff;
  --bg-canvas-gradient: linear-gradient(90deg, #f3efe6 0%, #ffffff 22%, #ffffff 78%, #f3efe6 100%);
  --surface-subtle: #fdfdfd;
  --surface-control: #ffffff;
  --surface-inset: #ffffff;
  --card-shadow: 0 12px 28px -10px rgba(15, 23, 42, 0.12), 0 3px 10px -2px rgba(15, 23, 42, 0.06);
  --card-shadow-hover: 0 22px 42px -12px rgba(15, 23, 42, 0.18), 0 6px 16px -4px rgba(15, 23, 42, 0.09);
  --text-primary: #111111;
  --text-secondary: #686c70;
  --text-muted-one: #767e85;
  --border-hairline: rgba(0, 0, 0, 0.08);
  --border-strong: rgba(0, 0, 0, 0.14);
  --cta-bg: #087654;
  --cta-text: #ffffff;
  --accent: #087654;
  --accent-hover: #065e43;
  --accent-soft: rgba(8, 118, 84, 0.10);
  --on-accent: #ffffff;
  --accent-metallic-text: linear-gradient(135deg, #076648 0%, #0a845e 52%, #13966d 78%, #076b4c 100%);
  --accent-metallic-bg: linear-gradient(135deg, #076b4c 0%, #0a805b 55%, #0f8e66 100%);
  --card-bg: #101010;
  --card-highlight: #242424;
  --accent-mint: #34c796;
  --u: 1px;
  margin: 0;
  padding: 0;
  background-color: var(--bg-canvas);
  color: var(--text-primary);
  font-family: "PochetteSans", "DM Sans", -apple-system, BlinkMacSystemFont, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  overflow-x: hidden;
  transition: background-color 550ms cubic-bezier(0.22, 1, 0.36, 1),
    color 550ms cubic-bezier(0.22, 1, 0.36, 1);
}

#top header,
#top section,
#top footer {
  transition: background-color 550ms cubic-bezier(0.22, 1, 0.36, 1),
    color 550ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 550ms cubic-bezier(0.22, 1, 0.36, 1);
}

#top > section {
  background-image: var(--bg-canvas-gradient);
}

#top[data-theme="dark"] {
  --bg-canvas: #0b0c0e;
  --bg-canvas-gradient: linear-gradient(90deg, #07080a 0%, #0d0e11 22%, #0d0e11 78%, #07080a 100%);
  --surface-subtle: #141518;
  --surface-control: #1c1d22;
  --surface-inset: #0e0f12;
  --card-shadow: 0 14px 34px -12px rgba(0, 0, 0, 0.65), 0 2px 8px -2px rgba(0, 0, 0, 0.45);
  --card-shadow-hover: 0 22px 44px -12px rgba(0, 0, 0, 0.82), 0 6px 16px -4px rgba(0, 0, 0, 0.55);
  --text-primary: #f2f2ef;
  --text-secondary: #9a9fa5;
  --text-muted-one: #7d858c;
  --border-hairline: rgba(255, 255, 255, 0.09);
  --border-strong: rgba(255, 255, 255, 0.16);
  --cta-bg: #34c796;
  --cta-text: #041a12;
  --accent: #34c796;
  --accent-hover: #28ad81;
  --accent-soft: rgba(52, 199, 150, 0.14);
  --on-accent: #041a12;
  --accent-metallic-text: linear-gradient(135deg, #2bb587 0%, #3ad09e 54%, #5adcb0 80%, #2eb88a 100%);
  --accent-metallic-bg: linear-gradient(135deg, #2cb88a 0%, #37ca99 55%, #49d4a6 100%);
}

/* Mobile-default typography scale inside the hero CarbonFiber card */
#top .p1-card-seg {
  font-size: 9px;
  line-height: 1.1;
}

#top .p1-card-mark {
  width: 14px;
  height: 14px;
}

#top .p1-card-balance {
  font-size: 24px;
}

#top .p1-card-delta {
  font-size: 9.5px;
}

/* Proportional desktop/tablet hero layout matching 735x462 reference */
@media (min-width: 640px) {
  #top {
    --u: clamp(0.86px, min(calc(100vw / 735), calc(100vh / 462)), 2.2px);
  }

  #top .p1-header,
  #top .p1-header-spacer {
    height: calc(35 * var(--u));
  }

  #top .p1-header {
    padding-left: calc(40 * var(--u));
    padding-right: calc(38 * var(--u));
  }

  #top .p1-header.p1-header--glass {
    padding-left: calc(14 * var(--u));
    padding-right: calc(11 * var(--u));
    height: calc(30 * var(--u));
  }

  #top .p1-logo-link {
    gap: calc(5 * var(--u));
  }

  #top .p1-logo-icon {
    width: calc(15 * var(--u));
    height: calc(15 * var(--u));
  }

  #top .p1-logo-text {
    font-size: calc(17 * var(--u));
  }

  #top .p1-header-nav {
    gap: 4px;
    font-size: calc(7.5 * var(--u));
  }

  #top .p1-header-cta {
    height: calc(21 * var(--u));
    padding-left: calc(10 * var(--u));
    padding-right: calc(10 * var(--u));
    font-size: calc(7 * var(--u));
    border-radius: calc(2 * var(--u));
  }

  #top .p1-header-theme {
    width: calc(21 * var(--u));
    height: calc(21 * var(--u));
    border-radius: calc(2 * var(--u));
  }

  #top .p1-main {
    padding-bottom: calc(62 * var(--u));
  }

  #top .p1-hero {
    margin-top: calc(31 * var(--u));
    padding-left: 0;
    padding-right: 0;
  }

  #top .p1-heading {
    font-size: calc(40 * var(--u));
    max-width: calc(360 * var(--u));
    line-height: 1.05;
  }

  #top .p1-hero-actions {
    margin-top: calc(19 * var(--u));
    gap: calc(6 * var(--u));
  }

  #top .p1-hero-btn {
    height: calc(25 * var(--u));
    padding-left: calc(13 * var(--u));
    padding-right: calc(13 * var(--u));
    font-size: calc(7.5 * var(--u));
    border-radius: calc(2 * var(--u));
  }

  #top .p1-supporting-wrap {
    margin-top: calc(11 * var(--u));
    min-height: calc(10 * var(--u));
  }

  #top .p1-supporting-text {
    font-size: calc(7 * var(--u));
  }

  #top .p1-benefits {
    margin-top: calc(15 * var(--u));
    width: calc(246 * var(--u));
    max-width: none;
    font-size: calc(8 * var(--u));
    gap: 0;
    justify-content: space-between;
    flex-wrap: nowrap;
  }

  #top .p1-benefit-divider {
    height: calc(10 * var(--u));
  }

  #top .p1-card-wrap {
    margin-top: calc(15 * var(--u));
  }

  #top .p1-card-box {
    width: calc(219 * var(--u));
    height: calc(138 * var(--u));
  }

  #top .p1-card {
    border-radius: calc(8 * var(--u));
  }

  #top .p1-card-shadow {
    bottom: calc(-7 * var(--u));
    height: calc(14 * var(--u));
    filter: blur(calc(8 * var(--u)));
  }

  #top .p1-card-seg {
    font-size: calc(6.5 * var(--u));
    padding: calc(2 * var(--u)) calc(5.5 * var(--u));
  }

  #top .p1-card-mark {
    width: calc(11.5 * var(--u));
    height: calc(11.5 * var(--u));
  }

  #top .p1-card-balance {
    font-size: calc(20 * var(--u));
  }

  #top .p1-card-delta {
    font-size: calc(7 * var(--u));
  }
}

@keyframes pochetteCardFloat {
  0%,
  100% {
    transform: translate3d(0, 0, 0);
  }
  50% {
    transform: translate3d(0, -3.5px, 0);
  }
}

@keyframes pochetteShadowPulse {
  0%,
  100% {
    transform: scale(1) translate3d(0, 0, 0);
    opacity: 0.34;
  }
  50% {
    transform: scale(0.96) translate3d(0, 2px, 0);
    opacity: 0.24;
  }
}

@keyframes pochetteAtmosphereBreath {
  0%,
  100% {
    opacity: 0.22;
  }
  50% {
    opacity: 0.38;
  }
}

@keyframes pochetteWaterShimmer {
  0%,
  100% {
    opacity: 0.12;
    transform: translate3d(-4px, 0, 0);
  }
  50% {
    opacity: 0.24;
    transform: translate3d(4px, 0, 0);
  }
}

@keyframes cardWaveSweep {
  0% {
    transform: translate3d(-120%, -15%, 0) rotate(-18deg);
  }
  100% {
    transform: translate3d(140%, 15%, 0) rotate(-18deg);
  }
}

@keyframes cardBorderOrbit {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

/* Opt in to ambient motion only when user has no reduced-motion preference */
@media (prefers-reduced-motion: no-preference) {
  #top .animate-card-float {
    animation: pochetteCardFloat 7.5s ease-in-out infinite;
    will-change: transform;
  }

  #top .animate-shadow-pulse {
    animation: pochetteShadowPulse 7.5s ease-in-out infinite;
    will-change: transform, opacity;
  }

  #top .animate-atmosphere {
    animation: pochetteAtmosphereBreath 15s ease-in-out infinite;
    will-change: opacity;
  }

  #top .animate-water-shimmer {
    animation: pochetteWaterShimmer 6.5s ease-in-out infinite;
    will-change: transform, opacity;
  }

  #top .card-wave-active {
    animation: cardWaveSweep 2.4s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    will-change: transform;
  }

  #top .card-border-orbit {
    animation: cardBorderOrbit 4.5s linear infinite;
    will-change: transform;
  }
}

#top .card-border-mask {
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
}

#top .landscape-mask {
  -webkit-mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    rgba(0, 0, 0, 0.22) 24%,
    rgba(0, 0, 0, 0.78) 52%,
    #000000 72%
  );
  mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    rgba(0, 0, 0, 0.22) 24%,
    rgba(0, 0, 0, 0.78) 52%,
    #000000 72%
  );
}
`;

/* Header with centered section links + Light/Dark toggle + Open App CTA */
interface HeaderProps {
  activeSection: string;
  pageTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  onJump: (id: string) => void;
  onGetApp: () => void;
}

const Header: React.FC<HeaderProps> = ({
  activeSection,
  pageTheme,
  onToggleTheme,
  onJump,
  onGetApp,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true,
  );
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onResize = () => {
      setIsDesktop(mq.matches);
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    onResize();
    mq.addEventListener('change', onResize);
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      mq.removeEventListener('change', onResize);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setIsScrolled((prev) => (prev ? y > 16 : y > 36));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isGlassPill = isScrolled && isDesktop;
  const smoothEase = 'cubic-bezier(0.32, 0.72, 0, 1)';
  // Match CSS --u: clamp(0.86px, min(100vw / 735, 100vh / 462), 2.2px) so pill scales cleanly on zoom-out
  const uPx = Math.min(2.2, Math.max(0.86, Math.min(viewport.w / 735, viewport.h / 462)));
  const pillMaxWidth = Math.min(viewport.w - 32, Math.max(600, Math.round(420 * uPx)));
  const pillRadius = Math.round(15 * uPx);

  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileDrawerRef = useRef<HTMLElement | null>(null);
  const mobileCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasMenuOpenRef = useRef(false);

  useEffect(() => {
    if (mobileMenuOpen) {
      wasMenuOpenRef.current = true;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const focusTimer = window.setTimeout(() => {
        mobileCloseBtnRef.current?.focus();
      }, 40);

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setMobileMenuOpen(false);
          return;
        }
        if (e.key === 'Tab' && mobileDrawerRef.current) {
          const focusables = mobileDrawerRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
          );
          if (focusables.length === 0) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const active = document.activeElement as HTMLElement | null;
          if (e.shiftKey) {
            if (!active || active === first || !mobileDrawerRef.current.contains(active)) {
              e.preventDefault();
              last.focus();
            }
          } else if (!active || active === last || !mobileDrawerRef.current.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => {
        window.clearTimeout(focusTimer);
        document.body.style.overflow = prevOverflow;
        window.removeEventListener('keydown', onKeyDown);
      };
    }

    if (wasMenuOpenRef.current) {
      wasMenuOpenRef.current = false;
      menuButtonRef.current?.focus();
    }
  }, [mobileMenuOpen]);

  return (
    <>
      {/* Layout spacer so fixed header never shifts hero content */}
      <div className="p1-header-spacer h-[52px] w-full shrink-0" aria-hidden="true" />
      <div className="fixed top-0 inset-x-0 z-40 pointer-events-none flex justify-center">
        <header
          className={cn(
            'p1-header pointer-events-auto relative w-full h-[52px] px-5 flex items-center justify-between',
            isGlassPill && 'p1-header--glass',
          )}
          style={{
            maxWidth: isGlassPill ? `${pillMaxWidth}px` : `${viewport.w}px`,
            borderRadius: isGlassPill ? `${pillRadius}px` : '0px',
            transform: isGlassPill ? 'translate3d(0, 12px, 0)' : 'translate3d(0, 0, 0)',
            willChange: 'transform, max-width',
            contain: 'layout style',
            transition: `max-width 1050ms ${smoothEase}, border-radius 1050ms ${smoothEase}, transform 1050ms ${smoothEase}`,
          }}
        >
          {/* Full-width top-of-page hairline divider (fades via GPU opacity instead of border transition) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-px"
            style={{
              backgroundColor: 'var(--border-hairline)',
              opacity: isGlassPill ? 0 : 1,
              transition: `opacity 600ms ${smoothEase}`,
            }}
          />

          {/* GPU-composited frosted glass backdrop (pure opacity fade; no animated blur/shadow) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit]"
            style={{
              opacity: isScrolled ? 1 : 0,
              transform: 'translateZ(0)',
              willChange: 'opacity',
              backgroundColor:
                pageTheme === 'dark'
                  ? 'rgba(14, 15, 18, 0.78)'
                  : 'rgba(255, 255, 255, 0.82)',
              backdropFilter: 'blur(14px) saturate(165%)',
              WebkitBackdropFilter: 'blur(14px) saturate(165%)',
              transition: `opacity 820ms ${smoothEase}`,
            }}
          />

          {/* Static pill border & shadow faded purely by opacity (avoids per-frame box-shadow repaint) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit]"
            style={{
              opacity: isGlassPill ? 1 : 0,
              willChange: 'opacity',
              border:
                pageTheme === 'dark'
                  ? '1px solid rgba(255, 255, 255, 0.16)'
                  : '1px solid rgba(15, 23, 42, 0.10)',
              boxShadow:
                pageTheme === 'dark'
                  ? 'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 16px 36px -12px rgba(0, 0, 0, 0.55)'
                  : 'inset 0 1px 0 rgba(255, 255, 255, 0.96), 0 14px 32px -12px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.05)',
              transition: `opacity 860ms ${smoothEase}`,
            }}
          />

          {/* Subtle top specular glass sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit]"
            style={{
              opacity: isGlassPill ? 1 : 0,
              willChange: 'opacity',
              background:
                pageTheme === 'dark'
                  ? 'linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.02) 40%, transparent 100%)'
                  : 'linear-gradient(180deg, rgba(255,255,255,0.65) 0%, rgba(255,255,255,0.08) 42%, transparent 100%)',
              transition: `opacity 820ms ${smoothEase}`,
            }}
          />

      <a
        href="#overview"
        onClick={(e) => {
          e.preventDefault();
          onJump('overview');
        }}
        aria-label="Pochette home"
        className="p1-logo-link relative z-10 inline-flex items-center text-[var(--text-primary)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--text-primary)] rounded-sm"
      >
        <PochetteLockup
          className="p1-logo-text text-[20px]"
          color="var(--text-primary)"
          compact={isGlassPill}
        />
      </a>

      {/* Original Clean Centered Section Links with Interactive Hover & Active Liquid Droplets */}
      <nav
        aria-label="Primary sections"
        onMouseLeave={() => setHoveredNav(null)}
        className="p1-header-nav relative z-10 hidden md:flex items-center gap-1 text-[12px] tracking-[-0.01em]"
      >
        {NAV_SECTIONS.map((item) => {
          const isActive = activeSection === item.id;
          const isHoveredItem = hoveredNav === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              onMouseEnter={() => setHoveredNav(item.id)}
              onClick={(e) => {
                e.preventDefault();
                onJump(item.id);
              }}
              aria-current={isActive ? 'location' : undefined}
              className={cn(
                'relative px-3 py-1.5 rounded-full font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
                isActive
                  ? 'text-[var(--accent)]'
                  : isGlassPill
                    ? 'text-[var(--text-primary)]/75 hover:text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              )}
            >
              {isHoveredItem && isGlassPill && !isActive ? (
                <motion.span
                  layoutId="pochette-nav-hover-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="pointer-events-none absolute inset-0 rounded-full"
                  style={{
                    backgroundColor:
                      pageTheme === 'dark'
                        ? 'rgba(255, 255, 255, 0.06)'
                        : 'rgba(15, 23, 42, 0.05)',
                  }}
                />
              ) : null}
              {isActive && isGlassPill ? (
                <motion.span
                  layoutId="pochette-nav-liquid-pill"
                  transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                  className="pointer-events-none absolute inset-0 rounded-full"
                  style={{
                    backgroundColor:
                      pageTheme === 'dark'
                        ? 'rgba(255, 255, 255, 0.13)'
                        : 'rgba(255, 255, 255, 0.68)',
                    border:
                      pageTheme === 'dark'
                        ? '1px solid rgba(255, 255, 255, 0.22)'
                        : '1px solid rgba(15, 23, 42, 0.09)',
                    boxShadow:
                      pageTheme === 'dark'
                        ? 'inset 0 1px 0 rgba(255,255,255,0.32)'
                        : 'inset 0 1px 0 rgba(255,255,255,0.98), 0 2px 8px rgba(15,23,42,0.06)',
                  }}
                />
              ) : null}
              <span className="relative z-10">{item.label}</span>
            </a>
          );
        })}
      </nav>

      {/* Right Actions: Theme Toggle + Open App + Mobile Menu */}
      <div className="relative z-10 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={pageTheme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-pressed={pageTheme === 'dark'}
          className="p1-header-theme inline-flex items-center justify-center w-8 h-8 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-control)] text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] overflow-hidden"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={pageTheme}
              initial={{ opacity: 0, rotate: -35, scale: 0.75 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 35, scale: 0.75 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="inline-flex items-center justify-center"
            >
              {pageTheme === 'light' ? (
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </motion.span>
          </AnimatePresence>
        </button>

        <button
          type="button"
          onClick={onGetApp}
          className="p1-header-cta inline-flex items-center justify-center bg-[var(--cta-bg)] text-[var(--cta-text)] border border-[var(--cta-bg)] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] px-3.5 h-8 text-[11px] rounded-[2px] font-medium tracking-[-0.01em]"
        >
          Get App
        </button>

        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
          aria-controls="mobile-nav-drawer"
          className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-control)] text-[var(--text-primary)] cursor-pointer overflow-hidden"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={mobileMenuOpen ? 'close' : 'open'}
              initial={{ opacity: 0, rotate: mobileMenuOpen ? -45 : 45, scale: 0.75 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: mobileMenuOpen ? 45 : -45, scale: 0.75 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="inline-flex items-center justify-center"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </motion.span>
          </AnimatePresence>
        </button>
      </div>
        </header>
      </div>

      {/* Animated Slide-In Mobile Sidebar Drawer (kept outside transformed header) */}
      <AnimatePresence>
        {mobileMenuOpen ? (
          <motion.div
            key="mobile-sidebar-root"
            className="md:hidden fixed inset-0 z-50 flex justify-end"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
          >
            {/* Blurred Backdrop */}
            <motion.div
              aria-hidden="true"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute inset-0 bg-black/45 backdrop-blur-[4px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24 }}
            />

            {/* Slide-In Sidebar Panel */}
            <motion.aside
              ref={mobileDrawerRef}
              id="mobile-nav-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Mobile navigation"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-[min(310px,84vw)] h-full bg-[var(--bg-canvas)] border-l border-[var(--border-strong)] shadow-2xl flex flex-col justify-between p-6"
            >
              <div>
                <div className="flex items-center justify-between pb-5 border-b border-[var(--border-hairline)]">
                  <PochetteLockup className="text-[19px]" color="var(--text-primary)" />
                  <button
                    ref={mobileCloseBtnRef}
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close navigation menu"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-control)] text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <nav aria-label="Mobile sections" className="mt-6 flex flex-col gap-1">
                  {NAV_SECTIONS.map((item, idx) => {
                    const isActive = activeSection === item.id;
                    return (
                      <motion.a
                        key={item.id}
                        href={`#${item.id}`}
                        aria-current={isActive ? 'location' : undefined}
                        initial={{ opacity: 0, x: 18 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 10 }}
                        transition={{
                          duration: 0.26,
                          delay: 0.05 + idx * 0.035,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        onClick={(e) => {
                          e.preventDefault();
                          setMobileMenuOpen(false);
                          window.setTimeout(() => onJump(item.id), 180);
                        }}
                        className={`flex items-center justify-between px-3 py-3 rounded-[4px] text-[15px] transition-colors ${
                          isActive
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                        }`}
                      >
                        <span>{item.label}</span>
                        {isActive ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                        ) : (
                          <ArrowRight className="w-3.5 h-3.5 opacity-40" aria-hidden="true" />
                        )}
                      </motion.a>
                    );
                  })}
                </nav>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.24, delay: 0.14 }}
                className="pt-5 border-t border-[var(--border-hairline)] space-y-3"
              >
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="w-full h-10 px-3.5 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-control)] text-[var(--text-primary)] text-[12px] font-medium flex items-center justify-between cursor-pointer"
                >
                  <span>Appearance</span>
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    {pageTheme === 'light' ? (
                      <>
                        <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Light</span>
                      </>
                    ) : (
                      <>
                        <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Dark</span>
                      </>
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    window.setTimeout(() => onGetApp(), 180);
                  }}
                  className="w-full h-10 bg-[var(--cta-bg)] text-[var(--cta-text)] text-[12px] font-medium rounded-[2px] border border-[var(--cta-bg)] flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 transition-opacity"
                >
                  <span>Get Pochette</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </motion.div>
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
};

/* Hero Section */
interface HeroSectionProps {
  onOpenApp: () => void;
  onTryDemo: () => void;
}

const HeroSection: React.FC<HeroSectionProps> = ({ onOpenApp, onTryDemo }) => {
  return (
    <section
      id="overview"
      aria-labelledby="hero-heading"
      className="p1-hero relative z-20 flex flex-col items-center text-center px-5 mt-10"
    >
      <h1
        id="hero-heading"
        className="p1-heading text-[36px] font-normal leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)] max-w-[310px] [text-wrap:balance]"
      >
        All your wallets,
        <br />
        <span className="text-[var(--accent)]">one</span> Pochette
      </h1>

      {/* Open App & Try Live Demo Action Bar */}
      <div className="p1-hero-actions mt-6 flex items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={onOpenApp}
          className="p1-hero-btn inline-flex items-center justify-center gap-1.5 bg-[var(--cta-bg)] text-[var(--cta-text)] border border-[var(--cta-bg)] hover:opacity-90 font-medium whitespace-nowrap rounded-[2px] cursor-pointer transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] px-4 h-10 text-[11px] tracking-[-0.01em]"
        >
          <span>Open App</span>
          <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onTryDemo}
          className="p1-hero-btn inline-flex items-center justify-center gap-1.5 bg-[var(--surface-control)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] font-medium whitespace-nowrap rounded-[2px] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] px-4 h-10 text-[11px] tracking-[-0.01em]"
        >
          <Smartphone className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Try Live Demo</span>
        </button>
      </div>

      <div className="p1-supporting-wrap mt-3 min-h-[16px]">
        <p className="p1-supporting-text text-[11px] font-normal text-[var(--text-secondary)] leading-tight">
          Offline-first money tracking, voice logging, and smart capture.
        </p>
      </div>

      <div
        aria-label="Key Pochette highlights"
        className="p1-benefits mt-5 w-full max-w-[340px] flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-[11px] leading-none tracking-[-0.01em]"
      >
        <div className="whitespace-nowrap">
          <span className="font-semibold text-[var(--text-primary)] tabular-nums">100%</span>{' '}
          <span className="font-normal text-[var(--text-secondary)]">Offline-first</span>
        </div>

        <span
          aria-hidden="true"
          className="p1-benefit-divider w-px h-3 bg-[var(--border-strong)] shrink-0"
        />

        <div className="whitespace-nowrap">
          <span className="font-semibold text-[var(--text-primary)]">AI</span>{' '}
          <span className="font-normal text-[var(--text-secondary)]">Chat Advisor</span>
        </div>

        <span
          aria-hidden="true"
          className="p1-benefit-divider w-px h-3 bg-[var(--border-strong)] shrink-0"
        />

        <div className="whitespace-nowrap">
          <span className="font-semibold text-[var(--text-primary)]">On-device</span>{' '}
          <span className="font-normal text-[var(--text-secondary)]">Voice AI</span>
        </div>
      </div>
    </section>
  );
};

/* Rocky Landscape Parallax Backdrop (exact same rocks: Light vs Dark snow-dusted) */
const ROCKY_LANDSCAPE_LIGHT_URL = '/assets/light-rocks.webp';
const ROCKY_LANDSCAPE_DARK_URL = '/assets/dark-snow-rocks.webp';

const RockyLandscape: React.FC<{ pageTheme: 'light' | 'dark' }> = ({ pageTheme }) => {
  const parallaxRef = useRef<HTMLDivElement | null>(null);
  const [lightFailed, setLightFailed] = useState(false);
  const [darkFailed, setDarkFailed] = useState(false);
  const [loadDarkLayer, setLoadDarkLayer] = useState(pageTheme === 'dark');
  const isDark = pageTheme === 'dark';

  useEffect(() => {
    if (isDark && !loadDarkLayer) setLoadDarkLayer(true);
  }, [isDark, loadDarkLayer]);

  useEffect(() => {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motionQuery.matches) return;

    let rafId: number | null = null;
    let targetX = 0;
    let targetY = 0;

    const applyTransform = () => {
      rafId = null;
      if (parallaxRef.current) {
        parallaxRef.current.style.transform = `translate3d(${targetX.toFixed(2)}px, ${targetY.toFixed(2)}px, 0)`;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      targetX = -nx * 3;
      targetY = -ny * 1.5;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyTransform);
      }
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="p1-landscape pointer-events-none select-none absolute inset-0 z-10 overflow-hidden"
    >
      <div
        ref={parallaxRef}
        className="relative w-[calc(100%+12px)] h-[calc(100%+6px)] -ml-[6px] transition-transform duration-500 ease-out"
        style={{ willChange: 'transform' }}
      >
        {/* Unified Full-Hero Light Sky + Coastal Rocks (base layer) */}
        {!lightFailed ? (
          <img
            src={ROCKY_LANDSCAPE_LIGHT_URL}
            alt=""
            width={1672}
            height={941}
            fetchPriority="high"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setLightFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-bottom"
          />
        ) : (
          <div className="absolute inset-0 w-full h-full bg-[#eaeae7]" />
        )}

        {/* Unified Full-Hero Dark Sky + Snow-Dusted Rocks (lazy-mounted on first dark toggle) */}
        {loadDarkLayer ? (
          !darkFailed ? (
            <img
              src={ROCKY_LANDSCAPE_DARK_URL}
              alt=""
              width={1672}
              height={941}
              decoding="async"
              onError={() => setDarkFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-bottom"
              style={{
                opacity: isDark ? 1 : 0,
                transition: 'opacity 550ms cubic-bezier(0.22, 1, 0.36, 1)',
                willChange: 'opacity',
              }}
            />
          ) : (
            <div
              className="absolute inset-0 w-full h-full bg-[#0b0c0e]"
              style={{
                opacity: isDark ? 1 : 0,
                transition: 'opacity 550ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          )
        ) : null}
      </div>

      {/* Smooth edge fade into the next section */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-14"
        style={{
          background:
            'linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--bg-canvas) 15%, transparent) 45%, color-mix(in srgb, var(--bg-canvas) 60%, transparent) 80%, var(--bg-canvas) 100%)',
          transition: 'background 550ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
    </div>
  );
};

export const PochetteLanding: React.FC<PochetteLandingProps> = ({ className }) => {
  const [pageTheme, setPageTheme] = useState<'light' | 'dark'>('light');
  const [activeSection, setActiveSection] = useState<string>('overview');
  const [filmModalOpen, setFilmModalOpen] = useState(false);
  const [getAppModalOpen, setGetAppModalOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(null);
  const [belowFoldReady, setBelowFoldReady] = useState(false);
  const pendingJumpRef = useRef<string | null>(null);

  useEffect(() => {
    if (belowFoldReady) return;
    let done = false;
    const activate = () => {
      if (done) return;
      done = true;
      setBelowFoldReady(true);
    };
    const onScroll = () => activate();
    window.addEventListener('scroll', onScroll, { once: true, passive: true });
    const idleId =
      typeof window.requestIdleCallback === 'function'
        ? window.requestIdleCallback(activate, { timeout: 1800 })
        : window.setTimeout(activate, 1200);
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      } else {
        window.clearTimeout(idleId);
      }
    };
  }, [belowFoldReady]);

  useEffect(() => {
    if (!belowFoldReady || !pendingJumpRef.current) return;
    const id = pendingJumpRef.current;
    pendingJumpRef.current = null;
    const timer = window.setTimeout(() => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [belowFoldReady]);

  useEffect(() => {
    const trackedIds = NAV_SECTIONS.map((s) => s.id);
    const computeScroll = () => {
      const probeY = 180;
      let current: string = trackedIds[0];
      for (const id of trackedIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= probeY) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    computeScroll();
    window.addEventListener('scroll', computeScroll, { passive: true });
    window.addEventListener('resize', computeScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', computeScroll);
      window.removeEventListener('resize', computeScroll);
    };
  }, []);

  const handleJump = (id: string) => {
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1');
      }
      target.focus({ preventScroll: true });
      return;
    }
    pendingJumpRef.current = id;
    setBelowFoldReady(true);
  };

  const APP_WEB_URL = import.meta.env.VITE_APP_WEB_URL || '/app/';

  const handleOpenApp = () => {
    window.location.assign(APP_WEB_URL);
  };

  return (
    <MotionConfig reducedMotion="user">
      <style>{LANDING_STYLES}</style>
      <div
        id="top"
        data-theme={pageTheme}
        className={cn('w-full bg-[var(--bg-canvas)] text-[var(--text-primary)]', className)}
      >
        {/* Skip link for keyboard and screen-reader users */}
        <a
          href="#main-content"
          className="skip-to-content"
          onClick={(e) => {
            e.preventDefault();
            handleJump('main-content');
          }}
        >
          Skip to main content
        </a>

        {/* Top Navigation */}
        <div className="relative min-h-screen w-full flex flex-col overflow-hidden">
          {/* Unified full-hero sky + rocky shoreline backdrop */}
          <RockyLandscape pageTheme={pageTheme} />

          <Header
            activeSection={activeSection}
            pageTheme={pageTheme}
            onToggleTheme={() => setPageTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            onJump={handleJump}
            onGetApp={() => setGetAppModalOpen(true)}
          />

          {/* Hero typography, Open App / Try Live Demo actions, highlights, and floating CarbonFiber HeroCard */}
          <main id="main-content" tabIndex={-1} className="p1-main relative z-20 flex-1 flex flex-col items-center pb-24">
            <HeroSection
              onOpenApp={handleOpenApp}
              onTryDemo={() => handleJump('experience')}
            />
            <PochetteHeroCard />
          </main>
        </div>

        {/* Below-the-fold sections deferred until scroll or browser idle for fast initial LCP/TBT */}
        {belowFoldReady ? (
          <Suspense fallback={null}>
            {/* 01 · Accounts & Card Atelier */}
            <AccountsAtelierSection />

            {/* 02 · Pochette Voice — Interactive Voice-to-Ledger Simulator */}
            <VoiceStageSection />

            {/* 03 · Clarity, Ledger & Goals */}
            <InsightsLedgerSection />

            {/* 04 · Live Product Sandbox (Phone Preview) */}
            <ExperienceSandboxSection onOpenApp={handleOpenApp} />

            {/* 05 · Launch Film */}
            <LaunchFilmSection onOpenModal={() => setFilmModalOpen(true)} />

            {/* 06 · Membership, 07 · Privacy & Ownership, 08 · FAQ */}
            <MembershipPrivacyFaqSection
              onOpenLegal={setLegalDoc}
              onGetApp={() => setGetAppModalOpen(true)}
            />

            {/* Finale CTA & Minimal Footer */}
            <FinaleAndFooter
              onOpenApp={handleOpenApp}
              onGetApp={() => setGetAppModalOpen(true)}
              onOpenLegal={setLegalDoc}
            />
          </Suspense>
        ) : null}

        {/* Accessible Modals */}
        <Suspense fallback={null}>
          {getAppModalOpen ? (
            <GetAppModal open={getAppModalOpen} onClose={() => setGetAppModalOpen(false)} />
          ) : null}
          {filmModalOpen ? (
            <FilmModal open={filmModalOpen} onClose={() => setFilmModalOpen(false)} />
          ) : null}
          {legalDoc ? <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} /> : null}
        </Suspense>
      </div>
    </MotionConfig>
  );
};

export default PochetteLanding;
