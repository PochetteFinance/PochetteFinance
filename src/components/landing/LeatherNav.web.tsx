import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, Menu, Moon, Play, Sun, X } from './Icons.web';
import { PochetteLockup } from './PochetteAssets.web';

export interface NavSectionItem {
  id: string;
  label: string;
}

export const NAV_SECTIONS: readonly NavSectionItem[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'voice', label: 'Voice' },
  { id: 'insights', label: 'Insights' },
  { id: 'experience', label: 'Experience' },
  { id: 'faq', label: 'FAQ' },
];

export interface LeatherNavProps {
  activeSection: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onJump: (id: string) => void;
  onOpenApp: () => void;
  onSignIn: () => void;
  onWatchFilm: () => void;
}

export function LeatherNav({
  activeSection,
  theme,
  onToggleTheme,
  onJump,
  onOpenApp,
  onSignIn,
  onWatchFilm,
}: LeatherNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const channelRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pill, setPill] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  useLayoutEffect(() => {
    const updatePill = () => {
      const container = channelRef.current;
      const activeEl = itemRefs.current[activeSection];
      if (!container || !activeEl) return;
      setPill({
        left: activeEl.offsetLeft,
        width: activeEl.offsetWidth,
        ready: true,
      });
    };
    updatePill();
    window.addEventListener('resize', updatePill);
    return () => window.removeEventListener('resize', updatePill);
  }, [activeSection]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleLinkClick = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    setMobileOpen(false);
    onJump(id);
  };

  const isLight = theme === 'light';

  return (
    <>
      <header className="pl-nav-wrap" role="banner">
        <nav
          aria-label="Primary"
          className={`pl-nav-shell ${isLight ? 'pl-nav-shell--over-light' : ''}`}
        >
          <div className="pl-nav-leather-bg" aria-hidden="true" />
          <div className="pl-nav-leather-sheen" aria-hidden="true" />
          <div className="pl-nav-stitch" aria-hidden="true" />

          <a
            href="#overview"
            onClick={(e) => handleLinkClick(e, 'overview')}
            className="pl-nav-brand"
            aria-label="Pochette home"
          >
            <PochetteLockup size={21} />
          </a>

          <div className="pl-nav-channel" ref={channelRef}>
            <div
              className="pl-nav-pill"
              aria-hidden="true"
              style={{
                width: `${pill.width}px`,
                transform: `translateX(${pill.left}px)`,
                opacity: pill.ready ? 1 : 0,
              }}
            />
            {NAV_SECTIONS.map((item) => {
              const active = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  ref={(el) => {
                    itemRefs.current[item.id] = el;
                  }}
                  onClick={(e) => handleLinkClick(e, item.id)}
                  aria-current={active ? 'location' : undefined}
                  className={`pl-nav-item ${active ? 'pl-nav-item--active' : ''}`}
                >
                  {item.label}
                </a>
              );
            })}
          </div>

          <div className="pl-nav-actions">
            <button
              type="button"
              className="pl-nav-theme-btn"
              onClick={onToggleTheme}
              aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
              title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              {isLight ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <button type="button" className="pl-nav-signin" onClick={onSignIn}>
              Sign in
            </button>
            <button type="button" className="pl-nav-cta" onClick={onOpenApp}>
              Open Pochette
            </button>
          </div>

          <div className="pl-nav-mobile-right">
            <button
              type="button"
              className="pl-nav-theme-btn"
              style={{ width: '38px', height: '38px' }}
              onClick={onToggleTheme}
              aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              {isLight ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            <button
              type="button"
              className="pl-nav-cta"
              style={{ height: '38px', padding: '0 14px', fontSize: '13px' }}
              onClick={onOpenApp}
            >
              Open
            </button>
            <button
              type="button"
              className="pl-nav-menu-btn"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              aria-controls="pl-mobile-menu"
              onClick={() => setMobileOpen((prev) => !prev)}
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </nav>
      </header>

      {mobileOpen ? (
        <div
          id="pl-mobile-menu"
          className="pl-mobile-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <div className="pl-mobile-drawer">
            <div className="pl-nav-leather-bg" aria-hidden="true" />
            <div className="pl-nav-leather-sheen" aria-hidden="true" />
            <div className="pl-mobile-drawer-stitch" aria-hidden="true" />

            <div className="pl-mobile-drawer-header">
              <PochetteLockup size={21} />
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="pl-nav-theme-btn"
                  aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
                  onClick={onToggleTheme}
                >
                  {isLight ? <Moon size={16} /> : <Sun size={16} />}
                </button>
                <button
                  type="button"
                  className="pl-nav-menu-btn"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileOpen(false)}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="pl-mobile-drawer-links">
              {NAV_SECTIONS.map((item) => {
                const active = activeSection === item.id;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    onClick={(e) => handleLinkClick(e, item.id)}
                    className={`pl-mobile-drawer-link ${active ? 'pl-mobile-drawer-link--active' : ''}`}
                  >
                    <span>{item.label}</span>
                    <ChevronRight size={17} style={{ opacity: 0.45 }} />
                  </a>
                );
              })}
            </div>

            <div className="pl-mobile-drawer-ctas">
              <button
                type="button"
                className="pl-btn-primary pl-btn-primary--light"
                style={{ width: '100%' }}
                onClick={() => {
                  setMobileOpen(false);
                  onOpenApp();
                }}
              >
                Open Pochette
              </button>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  className="pl-btn-glass pl-btn-glass--on-leather"
                  style={{ height: '44px', fontSize: '14px' }}
                  onClick={() => {
                    setMobileOpen(false);
                    onSignIn();
                  }}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  className="pl-btn-glass pl-btn-glass--on-leather"
                  style={{ height: '44px', fontSize: '14px' }}
                  onClick={() => {
                    setMobileOpen(false);
                    onWatchFilm();
                  }}
                >
                  <Play size={14} fill="currentColor" />
                  Watch film
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
