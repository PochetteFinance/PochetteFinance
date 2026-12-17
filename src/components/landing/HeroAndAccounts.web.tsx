import React, { useEffect, useState } from 'react';
import { ArrowRight, Play } from './Icons.web';
import type { AccountCardColor, AccountCardPattern } from '@/types/domain';
import { LeatherSleeve, PochetteAccountCard } from './PochetteAssets.web';

interface HeroCardSpec {
  id: string;
  name: string;
  balance: string;
  typeLabel: string;
  currency: string;
  color: AccountCardColor;
  pattern: AccountCardPattern;
  icon: 'bank' | 'cash' | 'travel';
  showChip?: boolean;
  finishLabel: string;
}

const HERO_CARDS: readonly HeroCardSpec[] = [
  {
    id: 'travel',
    name: 'Travel',
    balance: '€2,100.00',
    typeLabel: 'Savings',
    currency: 'EUR',
    color: 'jade',
    pattern: 'mesh',
    icon: 'travel',
    finishLabel: 'Jade Aurora',
  },
  {
    id: 'cash',
    name: 'Cash',
    balance: '3,580,000 LBP',
    typeLabel: 'Cash',
    currency: 'LBP',
    color: 'silver',
    pattern: 'geometric',
    icon: 'cash',
    finishLabel: 'Platinum Prism',
  },
  {
    id: 'everyday',
    name: 'Everyday',
    balance: '$4,145.50',
    typeLabel: 'Debit',
    currency: 'USD',
    color: 'obsidian',
    pattern: 'guilloche',
    icon: 'bank',
    showChip: true,
    finishLabel: 'Obsidian Guilloché',
  },
];

export interface HeroSectionProps {
  onOpenApp: () => void;
  onSignIn: () => void;
  onStartLocal: () => void;
  onWatchFilm: () => void;
}

export function HeroSection({ onOpenApp, onSignIn, onStartLocal, onWatchFilm }: HeroSectionProps) {
  const [focusedCard, setFocusedCard] = useState<string>('everyday');
  const [entered, setEntered] = useState<boolean>(false);
  const [userInteracted, setUserInteracted] = useState<boolean>(false);
  const [hovered, setHovered] = useState<boolean>(false);
  const [tilt, setTilt] = useState<{ rx: number; ry: number; lx: number; ly: number }>({
    rx: 0,
    ry: 0,
    lx: 50,
    ly: 38,
  });

  // Choreographed emergence from inside the stitched Pochette sleeve on mount
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  // Gentle automated card showcase cycle until the visitor hovers or clicks
  useEffect(() => {
    if (userInteracted || hovered) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const order = ['everyday', 'cash', 'travel'];
    const interval = window.setInterval(() => {
      setFocusedCard((prev) => {
        const nextIdx = (order.indexOf(prev) + 1) % order.length;
        return order[nextIdx];
      });
    }, 3400);
    return () => window.clearInterval(interval);
  }, [userInteracted, hovered]);

  const activeSpec = HERO_CARDS.find((c) => c.id === focusedCard) ?? HERO_CARDS[2];

  const getCardTransform = (id: string) => {
    if (!entered) {
      return 'translateY(14px) scale(0.92)';
    }
    const rest = id === 'travel' ? -122 : id === 'cash' ? -70 : -20;
    const restRotate = id === 'travel' ? -2.2 : id === 'cash' ? 1.4 : 0;
    const focused = focusedCard === id;
    const lift = focused ? 22 : 0;
    const rotate = focused ? 0 : restRotate;
    const scale = focused ? 1.02 : 0.96;
    return `translateY(${rest - lift}px) rotate(${rotate}deg) scale(${scale})`;
  };

  const getCardZ = (id: string) => {
    if (focusedCard === id) return 4;
    if (id === 'travel') return 1;
    if (id === 'cash') return 2;
    return 3;
  };

  const handleStageMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: -(py - 0.5) * 9,
      ry: (px - 0.5) * 11,
      lx: Math.round(px * 100),
      ly: Math.round(py * 100),
    });
  };

  const selectCardManually = (id: string) => {
    setUserInteracted(true);
    setFocusedCard(id);
  };

  return (
    <>
      <section id="overview" className="fx-hero" aria-labelledby="pl-hero-heading">
        <div className="fx-hero-ambient" aria-hidden="true" />
        <div className="pl-container">
          <div className="fx-hero-sym">
            {/* Centered Editorial Fintech Header */}
            <div className="fx-hero-copy fx-hero-copy--center" data-anim="hero-copy">
              <h1 id="pl-hero-heading" className="fx-hero-title fx-hero-title--center">
                All your accounts in one Pochette.
              </h1>

              <p className="fx-hero-lead fx-hero-lead--center">
                Cash, cards, budgets, and savings goals — unified on your device with private
                offline architecture and zero bank logins.
              </p>

              <div className="fx-hero-actions fx-hero-actions--center">
                <button type="button" className="pl-btn-primary" onClick={onOpenApp}>
                  <span>Open Pochette</span>
                  <ArrowRight size={16} />
                </button>
                <button type="button" className="pl-btn-glass" onClick={onWatchFilm}>
                  <Play size={14} fill="currentColor" />
                  <span>Watch launch film</span>
                </button>
              </div>

              <div className="fx-hero-links fx-hero-links--center">
                <button type="button" className="pl-link-subtle" onClick={onStartLocal}>
                  Start locally without an account
                </button>
                <span className="fx-dot" aria-hidden="true" />
                <button type="button" className="pl-link-subtle" onClick={onSignIn}>
                  Already synced? Sign in
                </button>
              </div>
            </div>

            {/* Centered Monumental Animated Pochette Stage */}
            <div
              className="fx-hero-stage fx-hero-stage--center"
              data-anim="hero-stage"
              onMouseEnter={() => setHovered(true)}
              onMouseMove={handleStageMove}
              onMouseLeave={() => {
                setHovered(false);
                setTilt({ rx: 0, ry: 0, lx: 50, ly: 38 });
              }}
            >
              <div
                className="fx-stage-frame fx-stage-frame--sym"
                style={
                  {
                    '--fx-lx': `${tilt.lx}%`,
                    '--fx-ly': `${tilt.ly}%`,
                  } as React.CSSProperties
                }
              >
                <div className="fx-stage-grid-bg" aria-hidden="true" />
                <div className="fx-stage-spotlight" aria-hidden="true" />
                <div className="fx-stage-sheen" aria-hidden="true" />

                {/* Symmetrical Top Studio Bar */}
                <div className="fx-stage-hud fx-stage-hud--sym">
                  <div className="fx-hud-left">
                    <span className="fx-hud-kicker">Featured Account</span>
                    <span className="fx-hud-name">
                      {activeSpec.name} · {activeSpec.finishLabel}
                    </span>
                  </div>
                  <div className="fx-hud-center" aria-hidden="true">
                    <span className="fx-hud-pill">Interactive Pochette</span>
                  </div>
                  <div className="fx-hud-right">
                    <span className="fx-hud-kicker">Balance</span>
                    <span className="fx-hud-balance pl-tabular">{activeSpec.balance}</span>
                  </div>
                </div>

                {/* Animated 3D-lit Pochette Leather Pocket + Emerging Metallic Cards */}
                <div
                  className={`fx-pocket-theater fx-pocket-theater--sym ${
                    entered ? 'fx-pocket-theater--entered' : ''
                  }`}
                  data-anim="hero-theater"
                  style={{
                    transform: `perspective(1200px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                  }}
                >
                  <div className="fx-pocket-float">
                    <div className="fx-pocket-cards" data-anim="hero-cards">
                      <div className="fx-pocket-card-rail" data-anim="hero-card-rail">
                        {HERO_CARDS.map((card, idx) => (
                          <div
                            key={card.id}
                            data-anim={`hero-card-${idx}`}
                            role="button"
                            tabIndex={0}
                            aria-pressed={focusedCard === card.id}
                            aria-label={`Inspect ${card.name} account (${card.balance})`}
                            className={`fx-pocket-card-slot ${
                              focusedCard === card.id ? 'fx-pocket-card-slot--focused' : ''
                            }`}
                            style={{
                              zIndex: getCardZ(card.id),
                              transform: getCardTransform(card.id),
                              transitionDelay: entered ? '0ms' : `${idx * 90}ms`,
                              filter:
                                focusedCard === card.id
                                  ? 'brightness(1.05)'
                                  : 'brightness(0.84)',
                            }}
                            onClick={() => selectCardManually(card.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                selectCardManually(card.id);
                              }
                            }}
                          >
                            <PochetteAccountCard
                              name={card.name}
                              balance={card.balance}
                              typeLabel={card.typeLabel}
                              currency={card.currency}
                              color={card.color}
                              pattern={card.pattern}
                              icon={card.icon}
                              showChip={card.showChip}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="fx-pocket-sleeve-wrap" data-anim="hero-sleeve">
                      <LeatherSleeve />
                      <div className="fx-sleeve-glint" aria-hidden="true" />
                    </div>
                  </div>
                </div>

                {/* Symmetrical 3-Column Card Telemetry Strip */}
                <div
                  className="fx-stage-selector fx-stage-selector--sym"
                  role="group"
                  aria-label="Select featured account card"
                >
                  {HERO_CARDS.slice()
                    .reverse()
                    .map((card) => {
                      const active = focusedCard === card.id;
                      return (
                        <button
                          key={card.id}
                          type="button"
                          className={`fx-stage-tab fx-stage-tab--sym ${
                            active ? 'fx-stage-tab--active' : ''
                          }`}
                          aria-pressed={active}
                          onClick={() => selectCardManually(card.id)}
                        >
                          <span className="fx-stage-tab-top">
                            <span className="fx-stage-tab-name">{card.name}</span>
                            <span className="fx-stage-tab-ccy">{card.currency}</span>
                          </span>
                          <span className="fx-stage-tab-bal pl-tabular">{card.balance}</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Architectural Statement Band */}
      <div className="fx-pillars-band" aria-label="Pochette pillars">
        <div className="pl-container">
          <div className="fx-pillars-grid">
            <div className="fx-pillar">
              <span className="fx-pillar-num">01</span>
              <span className="fx-pillar-title">Every currency, one net worth</span>
              <span className="fx-pillar-desc">
                Track USD, LBP, EUR, and custom FX rates with locked historical accuracy.
              </span>
            </div>
            <div className="fx-pillar">
              <span className="fx-pillar-num">02</span>
              <span className="fx-pillar-title">Speak to record in two seconds</span>
              <span className="fx-pillar-desc">
                Natural voice capture extracts amount, merchant, category, and account.
              </span>
            </div>
            <div className="fx-pillar">
              <span className="fx-pillar-num">03</span>
              <span className="fx-pillar-title">Crafted like a physical wallet</span>
              <span className="fx-pillar-desc">
                Stitched leather, guilloché cards, and fluid glass — never a cluttered spreadsheet.
              </span>
            </div>
            <div className="fx-pillar">
              <span className="fx-pillar-num">04</span>
              <span className="fx-pillar-title">Private by architecture</span>
              <span className="fx-pillar-desc">
                Local SQLite storage, salted PIN & Face ID, and optional end-to-end cloud sync.
              </span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/* ==========================================================================
   CARD ATELIER — STUDIO MATERIAL & FINISH CONFIGURATOR (#accounts)
   ========================================================================== */

interface AccountPreset {
  id: string;
  name: string;
  balance: string;
  typeLabel: string;
  currency: string;
  color: AccountCardColor;
  pattern: AccountCardPattern;
  icon: 'bank' | 'cash' | 'credit' | 'travel';
  showChip?: boolean;
  subtitle: string;
}

const ACCOUNT_PRESETS: readonly AccountPreset[] = [
  {
    id: 'everyday',
    name: 'Everyday',
    balance: '$4,145.50',
    typeLabel: 'Debit',
    currency: 'USD',
    color: 'obsidian',
    pattern: 'guilloche',
    icon: 'bank',
    showChip: true,
    subtitle: 'Primary checking & daily spend',
  },
  {
    id: 'cash',
    name: 'Cash',
    balance: '3,580,000 LBP',
    typeLabel: 'Cash',
    currency: 'LBP',
    color: 'silver',
    pattern: 'geometric',
    icon: 'cash',
    subtitle: 'Physical pocket wallet',
  },
  {
    id: 'travel',
    name: 'Travel',
    balance: '€2,100.00',
    typeLabel: 'Savings',
    currency: 'EUR',
    color: 'jade',
    pattern: 'mesh',
    icon: 'travel',
    subtitle: 'Dedicated trip reserve',
  },
  {
    id: 'credit',
    name: 'Metal Card',
    balance: '$840.00',
    typeLabel: 'Credit',
    currency: 'USD',
    color: 'navy',
    pattern: 'monolith',
    icon: 'credit',
    showChip: true,
    subtitle: 'Statement & credit utilization',
  },
];

const CARD_FINISHES: readonly { id: AccountCardColor; label: string; swatch: string }[] = [
  { id: 'obsidian', label: 'Obsidian', swatch: 'linear-gradient(135deg, #27272c, #09090b)' },
  { id: 'jade', label: 'Jade', swatch: 'linear-gradient(135deg, #1b6b53, #0b2d23)' },
  { id: 'silver', label: 'Platinum', swatch: 'linear-gradient(135deg, #eceef2, #c5c9d3)' },
  { id: 'navy', label: 'Midnight', swatch: 'linear-gradient(135deg, #1b3158, #0c172b)' },
  { id: 'rose', label: 'Burgundy', swatch: 'linear-gradient(135deg, #63273d, #2d101b)' },
  { id: 'amber', label: 'Bronze', swatch: 'linear-gradient(135deg, #7a5228, #35210e)' },
];

const CARD_PATTERNS: readonly { id: AccountCardPattern; label: string }[] = [
  { id: 'guilloche', label: 'Guilloché' },
  { id: 'mesh', label: 'Aurora' },
  { id: 'geometric', label: 'Prism' },
  { id: 'monolith', label: 'Monolith' },
  { id: 'carbon', label: 'Carbon' },
];

export function AccountsSection() {
  const [selectedId, setSelectedId] = useState<string>('everyday');
  const [customColors, setCustomColors] = useState<Record<string, AccountCardColor>>({});
  const [customPatterns, setCustomPatterns] = useState<Record<string, AccountCardPattern>>({});
  const [cardTilt, setCardTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  const activeAccount = ACCOUNT_PRESETS.find((a) => a.id === selectedId) ?? ACCOUNT_PRESETS[0];
  const activeColor = customColors[activeAccount.id] ?? activeAccount.color;
  const activePattern = customPatterns[activeAccount.id] ?? activeAccount.pattern;

  const handleCardMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setCardTilt({ rx: -ny * 10, ry: nx * 12 });
  };

  return (
    <section id="accounts" className="fx-section" aria-labelledby="pl-accounts-heading">
      <div className="pl-container">
        <div className="fx-section-header fx-section-header--split">
          <div>
            <span className="fx-kicker">01 · Accounts & Card Atelier</span>
            <h2 id="pl-accounts-heading" className="fx-h2">
              Multiple accounts.
              <br />
              One tactile wallet.
            </h2>
          </div>
          <p className="fx-section-lead">
            Organize cash, debit, credit, and savings across USD, LBP, and EUR. Tailor every card
            with authentic Pochette finishes and guilloché engraving.
          </p>
        </div>

        <div className="fx-atelier-grid">
          {/* Left: Oversized Interactive Card Stage */}
          <div
            className="fx-atelier-stage"
            onMouseMove={handleCardMove}
            onMouseLeave={() => setCardTilt({ rx: 0, ry: 0 })}
          >
            <div className="fx-atelier-stage-glow" aria-hidden="true" />
            <div
              className="fx-atelier-card-wrap"
              style={{
                transform: `perspective(1100px) rotateX(${cardTilt.rx}deg) rotateY(${cardTilt.ry}deg)`,
              }}
            >
              <PochetteAccountCard
                name={activeAccount.name}
                balance={activeAccount.balance}
                typeLabel={activeAccount.typeLabel}
                currency={activeAccount.currency}
                color={activeColor}
                pattern={activePattern}
                icon={activeAccount.icon}
                showChip={activeAccount.showChip}
              />
            </div>

            <div className="fx-atelier-caption">
              <span>{activeAccount.subtitle}</span>
              <span className="pl-tabular">
                {CARD_FINISHES.find((f) => f.id === activeColor)?.label} ·{' '}
                {CARD_PATTERNS.find((p) => p.id === activePattern)?.label}
              </span>
            </div>
          </div>

          {/* Right: Clean Architectural Configurator */}
          <div className="fx-atelier-controls">
            {/* Account Switcher */}
            <div className="fx-control-block">
              <div className="fx-control-label">Select Account</div>
              <div className="fx-account-list" role="tablist" aria-label="Accounts">
                {ACCOUNT_PRESETS.map((acc) => {
                  const active = acc.id === activeAccount.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`fx-account-row ${active ? 'fx-account-row--active' : ''}`}
                      onClick={() => setSelectedId(acc.id)}
                    >
                      <div className="fx-account-row-left">
                        <span className="fx-account-row-name">{acc.name}</span>
                        <span className="fx-account-row-type">
                          {acc.typeLabel} · {acc.currency}
                        </span>
                      </div>
                      <span className="fx-account-row-bal pl-tabular">{acc.balance}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Finish Swatches */}
            <div className="fx-control-block">
              <div className="fx-control-label">Material Finish</div>
              <div className="fx-swatch-row" role="group" aria-label="Card color finish">
                {CARD_FINISHES.map((finish) => {
                  const active = activeColor === finish.id;
                  return (
                    <button
                      key={finish.id}
                      type="button"
                      aria-pressed={active}
                      className={`fx-swatch-btn ${active ? 'fx-swatch-btn--active' : ''}`}
                      onClick={() =>
                        setCustomColors((prev) => ({ ...prev, [activeAccount.id]: finish.id }))
                      }
                    >
                      <span
                        className="fx-swatch-dot"
                        style={{ background: finish.swatch }}
                        aria-hidden="true"
                      />
                      <span>{finish.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Engraving Pattern */}
            <div className="fx-control-block">
              <div className="fx-control-label">Surface Pattern</div>
              <div className="fx-pattern-row" role="group" aria-label="Card surface pattern">
                {CARD_PATTERNS.map((pat) => {
                  const active = activePattern === pat.id;
                  return (
                    <button
                      key={pat.id}
                      type="button"
                      aria-pressed={active}
                      className={`fx-pattern-btn ${active ? 'fx-pattern-btn--active' : ''}`}
                      onClick={() =>
                        setCustomPatterns((prev) => ({ ...prev, [activeAccount.id]: pat.id }))
                      }
                    >
                      {pat.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
