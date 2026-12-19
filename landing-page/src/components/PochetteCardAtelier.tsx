import React, { useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { PochetteMark } from './PochetteAppComponents';
import {
  APP_CHIP_STYLES,
  APP_FINISH_GROUPS,
  APP_WALLET_CARD_PALETTES,
  APP_WALLET_CARD_PATTERNS,
  AppWalletCardPatternLayer,
  type AppCardColor,
  type AppCardPattern,
} from './AppWalletCardPatterns';

interface AccountItem {
  id: string;
  name: string;
  accountType: 'Debit' | 'Cash' | 'Savings' | 'Credit Card';
  currency: string;
  balance: string;
  fxNote: string;
  showChip: boolean;
}

const ATELIER_ACCOUNTS: readonly AccountItem[] = [
  {
    id: 'everyday',
    name: 'Everyday',
    accountType: 'Debit',
    currency: 'USD',
    balance: '$4,145.50',
    fxNote: 'Base currency · Debit account',
    showChip: true,
  },
  {
    id: 'cash',
    name: 'Cash Pocket',
    accountType: 'Cash',
    currency: 'LBP',
    balance: '3,580,000 LBP',
    fxNote: '≈ $40.00 · Locked historical FX',
    showChip: false,
  },
  {
    id: 'travel',
    name: 'Travel Reserve',
    accountType: 'Savings',
    currency: 'EUR',
    balance: '€2,100.00',
    fxNote: '≈ $2,308.33 · Savings wallet',
    showChip: false,
  },
  {
    id: 'credit',
    name: 'Platinum Card',
    accountType: 'Credit Card',
    currency: 'USD',
    balance: '$640.00',
    fxNote: '16% of $4,000 limit used',
    showChip: true,
  },
];

interface CardDesignState {
  color: AppCardColor;
  pattern: AppCardPattern;
}

const INITIAL_DESIGNS: Record<string, CardDesignState> = {
  everyday: { color: 'obsidian', pattern: 'guilloche' },
  cash: { color: 'silver', pattern: 'monolith' },
  travel: { color: 'jade', pattern: 'mesh' },
  credit: { color: 'navy', pattern: 'lattice' },
};

export const AccountsAtelierSection: React.FC = () => {
  const [selectedAccountId, setSelectedAccountId] = useState<string>('everyday');
  const [designs, setDesigns] = useState<Record<string, CardDesignState>>(INITIAL_DESIGNS);
  const [pickerTab, setPickerTab] = useState<'color' | 'pattern'>('color');
  const [hovered, setHovered] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef<number | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const chipGradId = `atelier-chip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const handlePickerTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handlePickerTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0 && pickerTab === 'color') {
      setPickerTab('pattern');
    } else if (dx > 0 && pickerTab === 'pattern') {
      setPickerTab('color');
    }
  };

  const account = ATELIER_ACCOUNTS.find((a) => a.id === selectedAccountId) ?? ATELIER_ACCOUNTS[0];
  const design = designs[account.id] ?? INITIAL_DESIGNS.everyday;
  const palette = APP_WALLET_CARD_PALETTES[design.color];
  const chip = APP_CHIP_STYLES[palette.chipTone];
  const patternLabel =
    APP_WALLET_CARD_PATTERNS.find((p) => p.pattern === design.pattern)?.label ?? 'Guilloché';

  const updateDesign = (patch: Partial<CardDesignState>) => {
    setDesigns((prev) => ({
      ...prev,
      [account.id]: { ...design, ...patch },
    }));
  };

  const handleEnter = () => {
    setHovered(true);
    if (cardRef.current) {
      rectRef.current = cardRef.current.getBoundingClientRect();
    }
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = rectRef.current ?? el.getBoundingClientRect();
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const nx = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
      const ny = Math.min(Math.max((clientY - rect.top) / rect.height, 0), 1);
      const motionReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const rx = motionReduced ? 0 : (0.5 - ny) * 8;
      const ry = motionReduced ? 0 : (nx - 0.5) * 10;
      el.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      if (sheenRef.current) {
        const tx = (nx - 0.5) * rect.width;
        const ty = (ny - 0.5) * rect.height;
        sheenRef.current.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
      }
    });
  };

  const handleLeave = () => {
    setHovered(false);
    rectRef.current = null;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (cardRef.current) {
      cardRef.current.style.transform = 'rotateX(0deg) rotateY(0deg)';
    }
    if (sheenRef.current) {
      sheenRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
  };

  return (
    <section
      id="accounts"
      aria-labelledby="accounts-heading"
      className="relative z-20 w-full bg-[var(--bg-canvas)] border-t border-[var(--border-hairline)]"
    >
      <div className="max-w-[920px] mx-auto px-6 sm:px-10 py-20 sm:py-28">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col md:flex-row md:items-end justify-between gap-6"
        >
          <div>
            <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums tracking-[0.04em] uppercase">
              01 · Accounts &amp; Card Atelier
            </span>
            <h2
              id="accounts-heading"
              className="mt-2.5 text-[28px] sm:text-[38px] font-normal leading-[1.06] tracking-[-0.03em] text-[var(--text-primary)] [text-wrap:balance]"
            >
              Every <span className="text-[var(--accent)]">wallet</span>
              <br />
              designed your way
            </h2>
          </div>

          <p className="text-[13px] sm:text-[14px] font-normal text-[var(--text-secondary)] max-w-[330px] leading-relaxed">
            Organize cash, bank accounts, savings, and credit cards across multiple currencies like USD, EUR, and LBP — customize every card with your app colors and designs.
          </p>
        </motion.div>

        {/* Account Type Selector Row */}
        <div
          role="tablist"
          aria-label="Account types"
          className="mt-10 grid grid-cols-2 sm:grid-cols-4 border-t border-b border-[var(--border-hairline)]"
        >
          {ATELIER_ACCOUNTS.map((acc, idx) => {
            const active = acc.id === account.id;
            return (
              <button
                key={acc.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedAccountId(acc.id)}
                className={`py-3.5 px-3 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  idx > 0 ? 'border-l border-[var(--border-hairline)]' : ''
                } ${active ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-subtle)]/60'}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                    {acc.name}
                  </span>
                  <span className="text-[9px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                    {acc.currency}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums truncate">
                  {acc.accountType} · {acc.balance}
                </div>
              </button>
            );
          })}
        </div>

        {/* Main Atelier Split: Left = Live 3D Card, Right = Exact App Card Design Picker */}
        <div className="mt-10 grid grid-cols-1 md:grid-cols-12 items-start gap-10">
          {/* Left 5 cols: Live 3D Pochette WalletCard */}
          <div
            className="md:col-span-5 flex flex-col items-center md:items-start"
            style={{ perspective: '900px' }}
          >
            <div
              ref={cardRef}
              role="img"
              aria-label={`${account.name} (${account.accountType}) card preview`}
              onPointerEnter={handleEnter}
              onPointerMove={handleMove}
              onPointerLeave={handleLeave}
              className="relative w-full max-w-[330px] aspect-[1.6/1] rounded-[12px] overflow-hidden select-none cursor-pointer"
              style={{
                background: `linear-gradient(135deg, ${palette.bg[0]} 0%, ${palette.bg[1]} 52%, ${palette.bg[2]} 100%)`,
                boxShadow: palette.isLight
                  ? 'inset 0 0 0 1px rgba(0, 0, 0, 0.09), 0 18px 34px -12px rgba(0, 0, 0, 0.16)'
                  : 'inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 18px 34px -12px rgba(0, 0, 0, 0.38)',
                willChange: 'transform',
                backfaceVisibility: 'hidden',
                transition: hovered
                  ? 'none'
                  : 'transform 420ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <AppWalletCardPatternLayer pattern={design.pattern} palette={palette} />

              {/* GPU-composited specular pointer sheen */}
              <div
                ref={sheenRef}
                aria-hidden="true"
                className="pointer-events-none absolute -inset-[50%] transition-opacity duration-300"
                style={{
                  opacity: hovered ? 1 : 0,
                  willChange: 'transform, opacity',
                  background:
                    'radial-gradient(circle 140px at 50% 50%, rgba(255, 255, 255, 0.16) 0%, transparent 70%)',
                }}
              />

              {/* Card Foreground Details */}
              <div className="relative z-10 w-full h-full p-[7%] flex flex-col justify-between text-left">
                <div className="flex items-center justify-between">
                  <PochetteMark className="w-4 h-4" color={palette.text} />
                  <div className="flex items-center gap-1.5">
                    <span
                      className="text-[9px] font-medium uppercase tracking-[0.06em]"
                      style={{ color: palette.muted }}
                    >
                      {account.accountType}
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded-[3px] text-[9px] font-semibold tracking-[0.04em] border"
                      style={{
                        color: palette.text,
                        borderColor: palette.border,
                        backgroundColor: palette.isLight
                          ? 'rgba(9,9,11,0.05)'
                          : 'rgba(255,255,255,0.09)',
                      }}
                    >
                      {account.currency}
                    </span>
                  </div>
                </div>

                {account.showChip ? (
                  <div className="flex items-center gap-2">
                    <svg viewBox="0 0 40 30" aria-hidden="true" className="w-[30px] h-[22px]">
                      <defs>
                        <linearGradient id={chipGradId} x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor={chip.fillStart} />
                          <stop offset="100%" stopColor={chip.fillEnd} />
                        </linearGradient>
                      </defs>
                      <rect width="40" height="30" rx="6" fill={`url(#${chipGradId})`} />
                      <path
                        d="M12 0v7q0 3 3 3h10q3 0 3-3V0M12 30v-7q0-3 3-3h10q3 0 3 3v7M0 10h15v10H0M40 10H25v10h15"
                        stroke={chip.stroke}
                        strokeWidth="0.85"
                        fill="none"
                      />
                    </svg>
                    <svg viewBox="0 0 24 24" aria-hidden="true" className="w-3.5 h-3.5">
                      <path
                        d="M7.5 9.2a4.5 4.5 0 0 1 0 5.6M11 6.8a8 8 0 0 1 0 10.4M14.5 4.5a11.5 11.5 0 0 1 0 15"
                        fill="none"
                        stroke={palette.muted}
                        strokeWidth="1.7"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                ) : (
                  <div />
                )}

                <div>
                  <div
                    className="text-[10.5px] font-medium truncate"
                    style={{ color: palette.muted }}
                  >
                    {account.name}
                  </div>
                  <div
                    className="text-[21px] font-bold tracking-[-0.03em] tabular-nums leading-tight"
                    style={{ color: palette.text }}
                  >
                    {account.balance}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3.5 w-full max-w-[330px] flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span>{account.fxNote}</span>
              <span className="font-medium text-[var(--text-primary)]">
                {palette.label} · {patternLabel}
              </span>
            </div>
          </div>

          {/* Right 7 cols: Exact App Card Design Picker (24 Finishes + 20 Patterns) */}
          <div className="md:col-span-7 border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-5">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
              <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                Card Design Picker
              </span>
              <div
                role="tablist"
                aria-label="Design category"
                className="relative inline-flex p-[2px] border border-[var(--border-strong)] rounded-[3px] bg-[var(--surface-control)]"
              >
                {(
                  [
                    { id: 'color', label: 'Colors' },
                    { id: 'pattern', label: 'Designs' },
                  ] as const
                ).map((t) => {
                  const active = pickerTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setPickerTab(t.id)}
                      className={`relative z-10 px-3 py-1 text-[11px] font-medium cursor-pointer transition-colors duration-200 ${
                        active
                          ? 'text-[var(--on-accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="atelier-picker-tab-pill"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                          className="absolute inset-0 -z-10 rounded-[2px] bg-[var(--accent)]"
                        />
                      )}
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fixed-height swipeable viewport: slides Colors left and Designs right (and vice versa) */}
            <div
              onTouchStart={handlePickerTouchStart}
              onTouchEnd={handlePickerTouchEnd}
              className="relative mt-4 h-[318px] sm:h-[222px] overflow-hidden"
            >
              <motion.div
                initial={false}
                animate={{ x: pickerTab === 'color' ? '0%' : '-50%' }}
                transition={{ type: 'spring', stiffness: 320, damping: 32, mass: 0.85 }}
                style={{ willChange: 'transform' }}
                className="flex w-[200%] h-full"
              >
                {/* Panel 1: Exact 24 App Finish Colors */}
                <div
                  role="tabpanel"
                  aria-hidden={pickerTab !== 'color'}
                  inert={pickerTab !== 'color'}
                  className="w-1/2 shrink-0 h-full overflow-y-auto px-1 py-1 space-y-3.5 sm:space-y-4"
                >
                  {APP_FINISH_GROUPS.map((group) => (
                    <div key={group.title}>
                      <div className="text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted-one)] mb-2">
                        {group.title}
                      </div>
                      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                        {group.colors.map((colorId) => {
                          const p = APP_WALLET_CARD_PALETTES[colorId];
                          const active = design.color === colorId;
                          return (
                            <button
                              key={colorId}
                              type="button"
                              title={p.label}
                              aria-label={p.label}
                              aria-pressed={active}
                              onClick={() =>
                                updateDesign({
                                  color: colorId,
                                })
                              }
                              className={`h-8 rounded-[3px] relative flex items-center justify-center cursor-pointer transition-transform hover:scale-105 ${
                                active
                                  ? 'ring-2 ring-offset-2 ring-[var(--accent)] ring-offset-[var(--surface-subtle)]'
                                  : 'border border-black/15'
                              }`}
                              style={{
                                background: `linear-gradient(135deg, ${p.bg[0]} 0%, ${p.bg[1]} 55%, ${p.bg[2]} 100%)`,
                              }}
                            >
                              {active && (
                                <Check
                                  className="w-3.5 h-3.5"
                                  style={{ color: p.text }}
                                  strokeWidth={2.5}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Panel 2: Exact 20 App Card Patterns */}
                <div
                  role="tabpanel"
                  aria-hidden={pickerTab !== 'pattern'}
                  inert={pickerTab !== 'pattern'}
                  className="w-1/2 shrink-0 h-full overflow-y-auto px-1 py-1"
                >
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {APP_WALLET_CARD_PATTERNS.map(({ pattern, label }) => {
                      const active = design.pattern === pattern;
                      return (
                        <button
                          key={pattern}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updateDesign({ pattern })}
                          className={`p-1.5 rounded-[3px] border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div
                            className="w-full aspect-[1.6/1] rounded-[4px] relative overflow-hidden"
                            style={{
                              background: `linear-gradient(135deg, ${palette.bg[0]} 0%, ${palette.bg[1]} 52%, ${palette.bg[2]} 100%)`,
                            }}
                          >
                            <AppWalletCardPatternLayer pattern={pattern} palette={palette} />
                          </div>
                          <div className="mt-1 text-[10px] font-medium text-[var(--text-primary)] truncate">
                            {label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
