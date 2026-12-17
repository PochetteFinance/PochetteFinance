/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pochette - The private app for your money
 * Preserves the exact minimalist editorial landing page design (#EAEAE7 canvas,
 * proportional hero, rocky shoreline horizon, hairline dividers, square-corner CTAs)
 * while integrating all Pochette components and interactive sections from commit 2a9c026.
 */
import React, { useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { ArrowRight, Menu, Moon, Smartphone, Sun, X } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { PochetteHeroCard, PochetteLockup } from './PochetteAppComponents';
import { AccountsAtelierSection } from './PochetteCardAtelier';
import {
  InsightsLedgerSection,
  VoiceStageSection,
} from './PochetteShowcaseSections';
import {
  ExperienceSandboxSection,
  FilmModal,
  FinaleAndFooter,
  GetAppModal,
  LaunchFilmSection,
  LegalModal,
  MembershipPrivacyFaqSection,
} from './PochetteExperienceAndTrust';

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
  --cta-bg: #080808;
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
  --cta-bg: #f2f2ef;
  --cta-text: #080808;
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

#top .p1-card-mask-btn {
  width: 14px;
  height: 14px;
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

  #top .p1-header {
    height: calc(35 * var(--u));
    padding-left: calc(40 * var(--u));
    padding-right: calc(38 * var(--u));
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
    gap: calc(14 * var(--u));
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

  #top .p1-card-mask-btn {
    width: calc(10.5 * var(--u));
    height: calc(10.5 * var(--u));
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
    transform: translate3d(0, 0, 0) rotateX(0deg) rotateY(0deg) rotateZ(0deg);
  }
  50% {
    transform: translate3d(0, -3px, 0) rotateX(1deg) rotateY(-0.7deg) rotateZ(0.55deg);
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
    transform-style: preserve-3d;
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

  return (
    <header className="p1-header relative z-30 w-full border-b border-[var(--border-hairline)] h-[52px] flex items-center justify-between px-5">
      <a
        href="#overview"
        onClick={(e) => {
          e.preventDefault();
          onJump('overview');
        }}
        aria-label="Pochette home"
        className="p1-logo-link inline-flex items-center text-[var(--text-primary)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--text-primary)] rounded-sm"
      >
        <PochetteLockup className="p1-logo-text text-[20px]" color="var(--text-primary)" />
      </a>

      {/* Subtle Centered Section Links */}
      <nav
        aria-label="Primary sections"
        className="p1-header-nav hidden md:flex items-center gap-5 text-[12px] tracking-[-0.01em]"
      >
        {NAV_SECTIONS.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => {
                e.preventDefault();
                onJump(item.id);
              }}
              aria-current={isActive ? 'location' : undefined}
              className={`transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] ${
                isActive
                  ? 'text-[var(--accent)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </a>
          );
        })}
      </nav>

      {/* Right Actions: Theme Toggle + Open App + Mobile Menu */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={pageTheme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-pressed={pageTheme === 'dark'}
          className="p1-header-theme inline-flex items-center justify-center w-8 h-8 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-control)] text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
        >
          {pageTheme === 'light' ? (
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Sun className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={onGetApp}
          className="p1-header-cta inline-flex items-center justify-center bg-[var(--cta-bg)] text-[var(--cta-text)] border border-[var(--cta-bg)] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] px-3.5 h-8 text-[11px] rounded-[2px] font-medium tracking-[-0.01em]"
        >
          Get App
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
          className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-control)] text-[var(--text-primary)] cursor-pointer"
        >
          {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </div>

      {/* Mobile Nav Dropdown */}
      {mobileMenuOpen ? (
        <div className="md:hidden absolute top-full inset-x-0 bg-[var(--bg-canvas)] border-b border-[var(--border-hairline)] px-5 py-4 flex flex-col gap-3 shadow-lg z-40">
          {NAV_SECTIONS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                onJump(item.id);
              }}
              className={`text-[13px] py-1 ${
                activeSection === item.id
                  ? 'text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {item.label}
            </a>
          ))}
        </div>
      ) : null}
    </header>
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
const ROCKY_LANDSCAPE_LIGHT_URL = '/assets/light-rocks.jpg';
const ROCKY_LANDSCAPE_DARK_URL = '/assets/dark-snow-rocks.jpg';

const RockyLandscape: React.FC<{ pageTheme: 'light' | 'dark' }> = ({ pageTheme }) => {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [lightFailed, setLightFailed] = useState(false);
  const [darkFailed, setDarkFailed] = useState(false);
  const isDark = pageTheme === 'dark';

  useEffect(() => {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motionQuery.matches) return;

    const handleMouseMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      setOffset({
        x: Number((-nx * 3).toFixed(2)),
        y: Number((-ny * 1.5).toFixed(2)),
      });
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  return (
    <div
      aria-hidden="false"
      className="p1-landscape pointer-events-none select-none absolute inset-0 z-10 overflow-hidden"
    >
      <div
        className="relative w-[calc(100%+12px)] h-[calc(100%+6px)] -ml-[6px] transition-transform duration-500 ease-out"
        style={{
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
        }}
      >
        {/* Unified Full-Hero Light Sky + Coastal Rocks (base layer) */}
        {!lightFailed ? (
          <img
            src={ROCKY_LANDSCAPE_LIGHT_URL}
            alt="Dark rugged mossy coastal rock formations along a calm silver-gray water horizon"
            referrerPolicy="no-referrer"
            onError={() => setLightFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-bottom"
          />
        ) : (
          <div className="absolute inset-0 w-full h-full bg-[#eaeae7]" />
        )}

        {/* Unified Full-Hero Dark Sky + Snow-Dusted Rocks (single synchronized crossfade) */}
        {!darkFailed ? (
          <img
            src={ROCKY_LANDSCAPE_DARK_URL}
            alt="Snow-dusted dark volcanic coastal rock formations along a glassy obsidian water horizon"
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
        )}
      </div>
    </div>
  );
};

export const PochetteLanding: React.FC<PochetteLandingProps> = ({ className }) => {
  const [pageTheme, setPageTheme] = useState<'light' | 'dark'>('light');
  const [activeSection, setActiveSection] = useState<string>('overview');
  const [filmModalOpen, setFilmModalOpen] = useState(false);
  const [getAppModalOpen, setGetAppModalOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(null);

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
    }
  };

  const APP_WEB_URL =
    import.meta.env.VITE_APP_WEB_URL || 'https://pochette-finance.onrender.com/';

  const handleOpenApp = () => {
    window.open(APP_WEB_URL, '_blank', 'noopener,noreferrer');
  };

  return (
    <MotionConfig reducedMotion="user">
      <style>{LANDING_STYLES}</style>
      <div
        id="top"
        data-theme={pageTheme}
        className={cn('w-full bg-[var(--bg-canvas)] text-[var(--text-primary)]', className)}
      >
        {/* First-fold Hero */}
        <div className="relative min-h-screen w-full flex flex-col overflow-hidden">
          {/* Unified full-hero sky + rocky shoreline backdrop */}
          <RockyLandscape pageTheme={pageTheme} />

          {/* Top Navigation */}
          <Header
            activeSection={activeSection}
            pageTheme={pageTheme}
            onToggleTheme={() => setPageTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            onJump={handleJump}
            onGetApp={() => setGetAppModalOpen(true)}
          />

          {/* Hero typography, Open App / Try Live Demo actions, highlights, and floating CarbonFiber HeroCard */}
          <main className="p1-main relative z-20 flex-1 flex flex-col items-center pb-24">
            <HeroSection
              onOpenApp={handleOpenApp}
              onTryDemo={() => handleJump('experience')}
            />
            <PochetteHeroCard />
          </main>
        </div>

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

        {/* Accessible Modals */}
        <GetAppModal open={getAppModalOpen} onClose={() => setGetAppModalOpen(false)} />
        <FilmModal open={filmModalOpen} onClose={() => setFilmModalOpen(false)} />
        <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
      </div>
    </MotionConfig>
  );
};

export default PochetteLanding;
