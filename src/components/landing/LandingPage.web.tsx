import React, { useCallback, useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './landing.css';
import type { LandingPageProps } from './LandingPage';
import { LeatherNav, NAV_SECTIONS } from './LeatherNav.web';
import { AccountsSection, HeroSection } from './HeroAndAccounts.web';
import { InsightsSection, VoiceSection } from './InteractiveShowcase.web';
import {
  ExperienceSection,
  FilmModal,
  FinaleAndFooter,
  LaunchFilmSection,
  LegalModal,
  TrustAndFaqSection,
} from './CraftAndTrust.web';

gsap.registerPlugin(ScrollTrigger);

const THEME_STORAGE_KEY = 'pochette.landing.theme';

function readInitialTheme(): 'dark' | 'light' {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage restriction
  }
  return 'dark';
}

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenApp, onSignIn, onStartLocal }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(readInitialTheme);
  const [activeSection, setActiveSection] = useState<string>('overview');
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(null);
  const [filmModalOpen, setFilmModalOpen] = useState<boolean>(false);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage restriction
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('pochette-landing-active');
    document.title = 'Pochette — All your accounts in one Pochette.';
    return () => {
      html.classList.remove('pochette-landing-active');
    };
  }, []);

  useEffect(() => {
    const bg = theme === 'light' ? '#ffffff' : '#030305';
    document.documentElement.style.backgroundColor = bg;
    document.body.style.backgroundColor = bg;
    document.documentElement.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bg);
  }, [theme]);

  useEffect(() => {
    const trackedIds = NAV_SECTIONS.map((s) => s.id);
    const computeScroll = () => {
      const probeY = 160;
      let current = trackedIds[0];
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

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const motion = gsap.matchMedia(root);
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      const heroStage = root.querySelector('[data-anim="hero-stage"]');
      const stack = root.querySelector('[data-anim="hero-card-rail"]');
      if (heroStage && stack) {
        gsap.fromTo(
          stack,
          { y: 18 },
          {
            y: -26,
            ease: 'none',
            scrollTrigger: {
              trigger: heroStage,
              start: 'top 25%',
              end: 'bottom top',
              scrub: 0.45,
            },
          },
        );
      }

      const bars = root.querySelectorAll('[data-anim="bar-col"]');
      if (bars.length) {
        gsap.from(bars, {
          scaleY: 0,
          duration: 0.64,
          stagger: 0.035,
          ease: 'power2.out',
          clearProps: 'transform',
          scrollTrigger: {
            trigger: root.querySelector('#insights'),
            start: 'top 72%',
            once: true,
          },
        });
      }
    });
    return () => motion.revert();
  }, []);

  const handleJump = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const y = el.getBoundingClientRect().top + window.scrollY - 92;
    window.scrollTo({
      top: Math.max(0, y),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, []);

  // Smooth spring-interpolated pointer & scroll reactive background field
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let targetX = 62;
    let targetY = 34;
    let currentX = 62;
    let currentY = 34;
    let lastPointerAt = 0;
    let rafId = 0;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      targetX = (e.clientX / Math.max(1, window.innerWidth)) * 100;
      targetY = (e.clientY / Math.max(1, window.innerHeight)) * 100;
      lastPointerAt = performance.now();
    };

    const tick = (now: number) => {
      // Gentle ambient drift when idle or on mobile
      if (now - lastPointerAt > 2600) {
        const t = now * 0.00028;
        targetX = 50 + Math.sin(t) * 26;
        targetY = 44 + Math.cos(t * 0.78) * 20;
      }

      currentX += (targetX - currentX) * 0.085;
      currentY += (targetY - currentY) * 0.085;

      root.style.setProperty('--pl-mx', `${currentX.toFixed(2)}%`);
      root.style.setProperty('--pl-my', `${currentY.toFixed(2)}%`);
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div ref={rootRef} className="pl-root" data-theme={theme} data-accent="jade">
      <div className="pl-interactive-bg" aria-hidden="true">
        <div className="pl-bg-drift" />
        <div className="pl-bg-spotlight" />
        <div className="pl-bg-grid-reveal" />
      </div>

      <a href="#main-content" className="pl-skip-link">
        Skip to content
      </a>

      <LeatherNav
        activeSection={activeSection}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onJump={handleJump}
        onOpenApp={onOpenApp}
        onSignIn={onSignIn}
        onWatchFilm={() => setFilmModalOpen(true)}
      />

      <main id="main-content">
        <HeroSection
          onOpenApp={onOpenApp}
          onSignIn={onSignIn}
          onStartLocal={onStartLocal}
          onWatchFilm={() => setFilmModalOpen(true)}
        />

        <AccountsSection />

        <VoiceSection />

        <InsightsSection />

        <ExperienceSection onOpenApp={onOpenApp} />

        <LaunchFilmSection />

        <TrustAndFaqSection onOpenLegal={setLegalDoc} />
      </main>

      <FinaleAndFooter
        onOpenApp={onOpenApp}
        onSignIn={onSignIn}
        onStartLocal={onStartLocal}
        onJump={handleJump}
        onOpenLegal={setLegalDoc}
      />

      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
      <FilmModal open={filmModalOpen} onClose={() => setFilmModalOpen(false)} />
    </div>
  );
};
