import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Mic, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { PochetteMark } from './PochetteAppComponents';

/* -------------------------------------------------------------------------- */
/*  Shared SVG Patterns (from src/components/ui/WalletCard.tsx)               */
/* -------------------------------------------------------------------------- */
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

type AtelierFinishId = 'obsidian' | 'porcelain' | 'jade' | 'platinum' | 'leather';

const ATELIER_FINISHES: Record<
  AtelierFinishId,
  {
    label: string;
    isLight: boolean;
    bg?: string;
    texture?: string;
    text: string;
    muted: string;
    border: string;
    chipFill: [string, string];
    chipStroke: string;
    pattern: 'guilloche' | 'grid' | 'mesh' | 'none';
    patternStroke: string;
  }
> = {
  obsidian: {
    label: 'Obsidian',
    isLight: false,
    bg: 'linear-gradient(138deg, #222228 0%, #121216 52%, #070709 100%)',
    text: '#FAFAFA',
    muted: 'rgba(250,250,250,0.64)',
    border: 'rgba(255,255,255,0.14)',
    chipFill: ['#E7CF9B', '#B89452'],
    chipStroke: '#3A2B12',
    pattern: 'guilloche',
    patternStroke: '#D4D4D8',
  },
  porcelain: {
    label: 'Porcelain',
    isLight: true,
    bg: 'linear-gradient(138deg, #FFFFFF 0%, #F7F8FA 52%, #EBEEF2 100%)',
    text: '#09090B',
    muted: 'rgba(9,9,11,0.58)',
    border: 'rgba(9,9,11,0.11)',
    chipFill: ['#3F424A', '#1E2025'],
    chipStroke: '#9EA3AE',
    pattern: 'grid',
    patternStroke: '#52525B',
  },
  jade: {
    label: 'Jade',
    isLight: false,
    bg: 'linear-gradient(138deg, #198165 0%, #0F5240 52%, #07241B 100%)',
    text: '#F2FBF7',
    muted: 'rgba(242,251,247,0.72)',
    border: 'rgba(52,199,150,0.30)',
    chipFill: ['#E7CF9B', '#B89452'],
    chipStroke: '#3A2B12',
    pattern: 'mesh',
    patternStroke: '#A7F3D0',
  },
  platinum: {
    label: 'Platinum',
    isLight: true,
    bg: 'linear-gradient(138deg, #ECEFF3 0%, #D5DBE3 52%, #BCC4D0 100%)',
    text: '#0F172A',
    muted: 'rgba(15,23,42,0.62)',
    border: 'rgba(15,23,42,0.14)',
    chipFill: ['#D9DBDE', '#A6A9AD'],
    chipStroke: '#222325',
    pattern: 'guilloche',
    patternStroke: '#334155',
  },
  leather: {
    label: 'Leather',
    isLight: false,
    texture: '/assets/hero-cards/leather-espresso.webp',
    text: '#FAF6F0',
    muted: 'rgba(250,246,240,0.74)',
    border: 'rgba(214,175,138,0.28)',
    chipFill: ['#E7CF9B', '#B89452'],
    chipStroke: '#3A2B12',
    pattern: 'none',
    patternStroke: '#FAF6F0',
  },
};

interface DemoAccount {
  id: string;
  name: string;
  typeLabel: string;
  currency: string;
  balance: string;
  fxNote: string;
  defaultFinish: AtelierFinishId;
}

const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    id: 'everyday',
    name: 'Everyday',
    typeLabel: 'Debit',
    currency: 'USD',
    balance: '$4,145.50',
    fxNote: 'Base currency · 1.00 USD',
    defaultFinish: 'obsidian',
  },
  {
    id: 'cash',
    name: 'Cash',
    typeLabel: 'Cash',
    currency: 'LBP',
    balance: '3,580,000 LBP',
    fxNote: '≈ $40.00 · Locked historical FX',
    defaultFinish: 'platinum',
  },
  {
    id: 'travel',
    name: 'Travel',
    typeLabel: 'Savings',
    currency: 'EUR',
    balance: '€2,100.00',
    fxNote: '≈ $2,308.33 · Live FX rate',
    defaultFinish: 'jade',
  },
];

/* Reusable Web WalletCard surface */
export function MiniWalletCard({
  finishId,
  accountName,
  accountType,
  currency,
  balance,
  className = '',
  interactive = true,
}: {
  finishId: AtelierFinishId;
  accountName: string;
  accountType: string;
  currency: string;
  balance: string;
  className?: string;
  interactive?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [pointer, setPointer] = useState({ x: 50, y: 50, rx: 0, ry: 0 });
  const chipGradId = `mw-chip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const finish = ATELIER_FINISHES[finishId];

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = Math.min(Math.max(((e.clientX - rect.left) / rect.width) * 100, 0), 100);
    const py = Math.min(Math.max(((e.clientY - rect.top) / rect.height) * 100, 0), 100);
    const motionReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rx = motionReduced ? 0 : Number((((50 - py) / 50) * 4).toFixed(2));
    const ry = motionReduced ? 0 : Number((((px - 50) / 50) * 5).toFixed(2));
    setPointer({ x: px, y: py, rx, ry });
  };

  return (
    <div
      role="img"
      aria-label={`${accountName} ${finish.label} card, ${currency} balance ${balance}`}
      onPointerEnter={() => interactive && setHovered(true)}
      onPointerMove={handleMove}
      onPointerLeave={() => {
        setHovered(false);
        setPointer({ x: 50, y: 50, rx: 0, ry: 0 });
      }}
      className={`relative w-full aspect-[219/138] rounded-[10px] overflow-hidden select-none ${
        interactive ? 'cursor-pointer' : ''
      } ${className}`}
      style={{
        background: finish.bg ?? '#1C130D',
        boxShadow: finish.isLight
          ? 'inset 0 0 0 1px rgba(0, 0, 0, 0.08), 0 16px 32px -12px rgba(0, 0, 0, 0.14)'
          : 'inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 16px 32px -12px rgba(0, 0, 0, 0.34)',
        transform: interactive ? `rotateX(${pointer.rx}deg) rotateY(${pointer.ry}deg)` : undefined,
        transition: hovered
          ? 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1), background 300ms ease'
          : 'transform 500ms cubic-bezier(0.16, 1, 0.3, 1), background 300ms ease',
      }}
    >
      {finish.texture ? (
        <>
          <img
            src={finish.texture}
            alt=""
            aria-hidden="true"
            width={720}
            height={480}
            loading="lazy"
            decoding="async"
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

      {finish.pattern === 'guilloche' ? (
        <svg
          viewBox="0 0 340 208"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
        >
          <path d={GUILLOCHE_PATH} fill="none" stroke={finish.patternStroke} strokeWidth="0.7" />
        </svg>
      ) : null}

      {finish.pattern === 'grid' ? (
        <svg
          viewBox="0 0 340 208"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
        >
          <path d={LEDGER_GRID_PATH} fill="none" stroke={finish.patternStroke} strokeWidth="0.65" />
          {LEDGER_DOTS.map((d, i) => (
            <circle key={i} cx={d.x} cy={d.y} r="1.4" fill={finish.patternStroke} />
          ))}
        </svg>
      ) : null}

      {finish.pattern === 'mesh' ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 82% 22%, rgba(52, 199, 150, 0.32) 0%, transparent 52%), radial-gradient(circle at 18% 85%, rgba(167, 243, 208, 0.16) 0%, transparent 48%)',
          }}
        />
      ) : null}

      {/* Specular hover sheen */}
      {interactive ? (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
            hovered ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background: finish.isLight
              ? `radial-gradient(circle 140px at ${pointer.x}% ${pointer.y}%, rgba(255, 255, 255, 0.72) 0%, rgba(52, 199, 150, 0.14) 40%, transparent 75%)`
              : `radial-gradient(circle 140px at ${pointer.x}% ${pointer.y}%, rgba(255, 255, 255, 0.14) 0%, rgba(52, 199, 150, 0.08) 34%, transparent 72%)`,
          }}
        />
      ) : null}

      <div className="relative z-10 w-full h-full flex flex-col justify-between p-[7.5%] text-left">
        <div className="flex items-center justify-between">
          <PochetteMark className="w-4 h-4" color={finish.text} />
          <div className="flex items-center gap-1.5">
            <span
              className="text-[9px] font-medium uppercase tracking-[0.06em]"
              style={{ color: finish.muted }}
            >
              {accountType}
            </span>
            <span
              className="px-1.5 py-0.5 rounded-[3px] text-[9px] font-semibold tracking-[0.04em] border"
              style={{
                color: finish.text,
                borderColor: finish.border,
                backgroundColor: finish.isLight
                  ? 'rgba(9,9,11,0.05)'
                  : 'rgba(255,255,255,0.09)',
              }}
            >
              {currency}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <svg viewBox="0 0 40 30" aria-hidden="true" className="w-[30px] h-[22px]">
            <defs>
              <linearGradient id={chipGradId} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={finish.chipFill[0]} />
                <stop offset="100%" stopColor={finish.chipFill[1]} />
              </linearGradient>
            </defs>
            <rect width="40" height="30" rx="6" fill={`url(#${chipGradId})`} />
            <path
              d="M12 0v7q0 3 3 3h10q3 0 3-3V0M12 30v-7q0-3 3-3h10q3 0 3 3v7M0 10h15v10H0M40 10H25v10h15"
              stroke={finish.chipStroke}
              strokeWidth="0.9"
              fill="none"
            />
          </svg>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="w-3.5 h-3.5">
            <path
              d="M7.5 9.2a4.5 4.5 0 0 1 0 5.6M11 6.8a8 8 0 0 1 0 10.4M14.5 4.5a11.5 11.5 0 0 1 0 15"
              fill="none"
              stroke={finish.muted}
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <div>
          <div
            className="text-[10px] font-normal tracking-[-0.01em] truncate"
            style={{ color: finish.muted }}
          >
            {accountName}
          </div>
          <div
            className="text-[20px] font-medium tracking-[-0.03em] tabular-nums leading-tight"
            style={{ color: finish.text }}
          >
            {balance}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ========================================================================== */
/*  01 · ACCOUNTS & CARD ATELIER (#accounts)                                  */
/* ========================================================================== */
export const AccountsAtelierSection: React.FC = () => {
  const [selectedAccountId, setSelectedAccountId] = useState<string>('everyday');
  const [selectedFinish, setSelectedFinish] = useState<AtelierFinishId>('obsidian');

  const account = DEMO_ACCOUNTS.find((a) => a.id === selectedAccountId) ?? DEMO_ACCOUNTS[0];

  const handleSelectAccount = (acc: DemoAccount) => {
    setSelectedAccountId(acc.id);
    setSelectedFinish(acc.defaultFinish);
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
            <span className="text-[11px] font-normal text-[var(--text-muted-one)] tabular-nums tracking-[0.04em] uppercase">
              01 · Accounts &amp; Card Atelier
            </span>
            <h2
              id="accounts-heading"
              className="mt-2.5 text-[28px] sm:text-[38px] font-normal leading-[1.06] tracking-[-0.03em] text-[var(--text-primary)] [text-wrap:balance]"
            >
              Every <span className="text-[var(--text-muted-one)]">wallet</span>
              <br />
              in its own currency
            </h2>
          </div>

          <p className="text-[13px] sm:text-[14px] font-normal text-[var(--text-secondary)] max-w-[320px] leading-relaxed">
            Organize cash, bank accounts, savings, and credit cards across multiple currencies like USD, EUR, and LBP with bespoke card finishes.
          </p>
        </motion.div>

        <div className="mt-12 sm:mt-14 pt-10 border-t border-[var(--border-hairline)] grid grid-cols-1 md:grid-cols-2 items-center gap-10 md:gap-14">
          {/* Left: Live 3D Card Preview & Finish Switcher */}
          <div className="flex flex-col items-center md:items-start" style={{ perspective: '900px' }}>
            <div className="w-full max-w-[320px]">
              <MiniWalletCard
                finishId={selectedFinish}
                accountName={account.name}
                accountType={account.typeLabel}
                currency={account.currency}
                balance={account.balance}
              />
            </div>

            <div
              role="group"
              aria-label="Card finish"
              className="mt-5 inline-flex flex-wrap border border-[var(--border-strong)] rounded-[2px] bg-[var(--surface-control)]"
            >
              {(['obsidian', 'porcelain', 'jade', 'platinum', 'leather'] as const).map((key) => {
                const active = selectedFinish === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedFinish(key)}
                    className={`px-3 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] ${
                      active
                        ? 'bg-[var(--cta-bg)] text-[var(--cta-text)]'
                        : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {ATELIER_FINISHES[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Multi-Currency Account Ledger List */}
          <div className="flex flex-col divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
            {DEMO_ACCOUNTS.map((acc) => {
              const isSelected = acc.id === account.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => handleSelectAccount(acc)}
                  aria-pressed={isSelected}
                  className={`w-full py-4 px-3 text-left flex items-center justify-between gap-4 cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] ${
                    isSelected
                      ? 'bg-[var(--surface-subtle)]'
                      : 'hover:bg-[var(--surface-subtle)]/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-medium text-[var(--text-primary)] tracking-[-0.015em]">
                        {acc.name}
                      </span>
                      <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[2px] border border-[var(--border-strong)] text-[var(--text-secondary)]">
                        {acc.currency}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-[var(--text-secondary)] truncate">
                      {acc.fxNote}
                    </p>
                  </div>
                  <span className="text-[15px] font-medium text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                    {acc.balance}
                  </span>
                </button>
              );
            })}
            <div className="py-3.5 px-3 flex items-center justify-between text-[12px]">
              <span className="text-[var(--text-secondary)]">Combined Net Worth (USD)</span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">$6,493.83</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

/* ========================================================================== */
/*  02 · POCHETTE VOICE — INTERACTIVE VOICE-TO-LEDGER STAGE (#voice)          */
/* ========================================================================== */
type VoiceScenario =
  | {
      kind: 'transaction';
      id: string;
      label: string;
      transcript: string;
      type: 'expense' | 'income';
      amountDisplay: string;
      merchant: string;
      category: string;
      accountName: string;
      currency: string;
      beforeBalance: string;
      afterBalance: string;
      reply: string;
      finishId: AtelierFinishId;
    }
  | {
      kind: 'navigate';
      id: string;
      label: string;
      transcript: string;
      intent: string;
      destination: string;
      period: string;
      reply: string;
    }
  | {
      kind: 'question';
      id: string;
      label: string;
      transcript: string;
      topic: string;
      portfolioTotal: string;
      monthlyChange: string;
      reply: string;
      holdings: readonly { name: string; value: string; delta: string }[];
    };

const VOICE_SCENARIOS: readonly VoiceScenario[] = [
  {
    kind: 'transaction',
    id: 'fuel',
    label: 'Spent $25 on fuel',
    transcript: '“Spent $25 on fuel.”',
    type: 'expense',
    amountDisplay: '-$25.00',
    merchant: 'Fuel',
    category: 'Transport',
    accountName: 'Everyday',
    currency: 'USD',
    beforeBalance: '$4,145.50',
    afterBalance: '$4,120.50',
    reply: 'Drafted a $25 Fuel expense under Transport from Everyday. Ready to confirm.',
    finishId: 'obsidian',
  },
  {
    kind: 'navigate',
    id: 'open-insights',
    label: 'Open Insights page',
    transcript: '“Open my Insights page.”',
    intent: 'Navigate',
    destination: 'Insights · Dec 2026',
    period: 'This Month',
    reply: 'Opening Insights — your savings rate is 55.9% this month.',
  },
  {
    kind: 'question',
    id: 'investments',
    label: 'How are my investments?',
    transcript: '“How are my investments doing this month?”',
    topic: 'Investments & Portfolio',
    portfolioTotal: '$18,420.00',
    monthlyChange: '+6.4% (+$1,108)',
    reply: 'Your investment accounts are up 6.4% this month, led by Index ETFs at +7.8%.',
    holdings: [
      { name: 'Index ETFs', value: '$11,200.00', delta: '+7.8%' },
      { name: 'High-Yield Reserve', value: '$4,820.00', delta: '+4.2%' },
      { name: 'Treasury & Gold', value: '$2,400.00', delta: '+3.9%' },
    ],
  },
];

const WAVE_HEIGHTS = [24, 52, 86, 44, 96, 62, 34, 78, 92, 48, 68, 30, 82, 56, 40, 26];

function playVoiceTone(
  ctxRef: React.MutableRefObject<AudioContext | null>,
  kind: 'wake' | 'confirm',
) {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const notes = kind === 'wake' ? [523.25, 659.25] : [659.25, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.065);
      gain.gain.setValueAtTime(0.0001, now + i * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.055, now + i * 0.065 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.065 + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.065);
      osc.stop(now + i * 0.065 + 0.22);
    });
  } catch {
    // Ignore Web Audio restriction
  }
}

const FEMALE_VOICE_PATTERNS = [
  /Google UK English Female/i,
  /Google US English/i,
  /Microsoft (Aria|Jenny|Zira|Libby|Sonia|Natasha|Clara|Neerja|Ava|Emma)/i,
  /\b(Samantha|Karen|Moira|Tessa|Fiona|Victoria|Susan|Allison|Ava|Zoe|Serena|Martha|Kate|Nicky|Female)\b/i,
  /\b(Aria|Jenny|Zira|Libby|Sonia|Natasha|Clara|Emma|Sara|Sarah|Emily|Olivia|Mia|Chloe|Grace|Hannah|Ella|Maya|Nora|Lucy|Alice|Laura|Julia|Claire|Rachel|Jessica|Amanda|Heather|Melissa|Stephanie|Kimberly|Nicole|Amy|Anna|Lisa|Linda|Maria|Elena|Sofia|Sophia)\b/i,
];

const MALE_VOICE_PATTERN =
  /\b(Male|David|Mark|Daniel|Guy|George|Ryan|Andrew|Brian|Christopher|Eric|Roger|Steffan|Alex|Fred|Thomas|Oliver|Arthur|James|William|Richard|Robert|Michael|John|Paul|Peter|Kevin|Jason|Matthew|Joshua|Joseph|Charles|Henry|Edward|Liam|Noah|Ben|Benjamin|Sam|Samuel|Tom|Tim|Nick|Jack|Luke|Owen|Ethan|Caleb|Nathan|Aaron|Sean|Shane|Gordon|Rishi|Albert|Bruce|Ralph|Junior)\b/i;

function pickPreferredVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const enVoices = voices.filter((v) => /^en/i.test(v.lang));
  const candidates = enVoices.length ? enVoices : voices;

  for (const pattern of FEMALE_VOICE_PATTERNS) {
    const match = candidates.find(
      (v) => /en[-_](US|GB|AU|CA|IE)/i.test(v.lang) && pattern.test(v.name) && !MALE_VOICE_PATTERN.test(v.name),
    );
    if (match) return match;
  }
  for (const pattern of FEMALE_VOICE_PATTERNS) {
    const match = candidates.find((v) => pattern.test(v.name) && !MALE_VOICE_PATTERN.test(v.name));
    if (match) return match;
  }

  return candidates.find((v) => !MALE_VOICE_PATTERN.test(v.name)) ?? candidates[0] ?? voices[0];
}

export const VoiceStageSection: React.FC = () => {
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [phase, setPhase] = useState<'listening' | 'parsed' | 'confirmed'>('parsed');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakSeqRef = useRef(0);
  const preferredVoiceRef = useRef<SpeechSynthesisVoice | null>(null);

  const scenario = VOICE_SCENARIOS[scenarioIdx] ?? VOICE_SCENARIOS[0];

  const stopSpeech = () => {
    speakSeqRef.current += 1;
    setIsSpeaking(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancel error
      }
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const updateVoice = () => {
        preferredVoiceRef.current = pickPreferredVoice();
      };
      updateVoice();
      window.speechSynthesis.addEventListener?.('voiceschanged', updateVoice);
      return () => {
        window.speechSynthesis.removeEventListener?.('voiceschanged', updateVoice);
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        stopSpeech();
        if (audioCtxRef.current) {
          void audioCtxRef.current.close().catch(() => {});
        }
      };
    }
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      stopSpeech();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const speakText = (
    text: string,
    opts?: { onDone?: () => void },
  ) => {
    if (!soundEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      opts?.onDone?.();
      return;
    }
    const seq = ++speakSeqRef.current;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text.replace(/[“”]/g, ''));
      const voice = preferredVoiceRef.current ?? pickPreferredVoice();
      if (voice) {
        preferredVoiceRef.current = voice;
        utter.voice = voice;
      }
      utter.lang = voice?.lang || 'en-US';
      utter.rate = 1.0;
      utter.pitch = 1.0;
      utter.onstart = () => {
        if (speakSeqRef.current === seq) setIsSpeaking(true);
      };
      utter.onend = () => {
        if (speakSeqRef.current === seq) {
          setIsSpeaking(false);
          opts?.onDone?.();
        }
      };
      utter.onerror = () => {
        if (speakSeqRef.current === seq) {
          setIsSpeaking(false);
          opts?.onDone?.();
        }
      };
      window.speechSynthesis.speak(utter);
    } catch {
      setIsSpeaking(false);
      opts?.onDone?.();
    }
  };

  const runScenario = (idx: number) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    stopSpeech();
    const nextScenario = VOICE_SCENARIOS[idx] ?? VOICE_SCENARIOS[0];
    setScenarioIdx(idx);
    setPhase('listening');

    if (soundEnabled) {
      playVoiceTone(audioCtxRef, 'wake');
    }

    let settled = false;
    const finishListening = () => {
      if (settled) return;
      settled = true;
      setPhase('parsed');
      speakText(nextScenario.reply);
    };

    speakText(nextScenario.transcript, {
      onDone: () => {
        timerRef.current = window.setTimeout(finishListening, 220);
      },
    });

    // Safety fallback if browser speech synthesis doesn't fire onend
    timerRef.current = window.setTimeout(finishListening, 4200);
  };

  const handleAction = () => {
    setPhase('confirmed');
    if (soundEnabled) {
      playVoiceTone(audioCtxRef, 'confirm');
    }
    if (scenario.kind === 'transaction') {
      speakText(
        `Saved ${scenario.merchant} for ${scenario.amountDisplay.replace('-', '')} to ${scenario.accountName}. New balance ${scenario.afterBalance}.`,
      );
    } else if (scenario.kind === 'navigate') {
      speakText('Opening Insights.');
      const target = document.getElementById('insights');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  return (
    <section
      id="voice"
      aria-labelledby="voice-heading"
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
              02 · Pochette Voice
            </span>
            <h2
              id="voice-heading"
              className="mt-2.5 text-[28px] sm:text-[38px] font-normal leading-[1.06] tracking-[-0.03em] text-[var(--text-primary)] [text-wrap:balance]"
            >
              Speak once.
              <br />
              <span className="text-[var(--accent)]">Logged offline.</span>
            </h2>
          </div>

          <p className="text-[13px] sm:text-[14px] font-normal text-[var(--text-secondary)] max-w-[320px] leading-relaxed">
            Log expenses, jump straight to any screen, or ask about your investments — all powered by on-device speech recognition.
          </p>
        </motion.div>

        {/* Scenario Selector Pills */}
        <div
          role="group"
          aria-label="Voice command examples"
          className="mt-10 flex flex-wrap gap-2"
        >
          {VOICE_SCENARIOS.map((item, idx) => {
            const active = idx === scenarioIdx;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => runScenario(idx)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-[11px] font-medium rounded-[2px] border cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--on-accent)] border-[var(--accent)]'
                    : 'bg-[var(--surface-control)] text-[var(--text-secondary)] border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Mic className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Interactive Voice Stage */}
        <div className="mt-6 grid grid-cols-1 md:grid-cols-12 border border-[var(--border-hairline)] bg-[var(--surface-subtle)]">
          {/* Left 7 cols: Voice Console & Parsed Output */}
          <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6 border-b md:border-b-0 md:border-r border-[var(--border-hairline)]">
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-[11px] font-medium text-[var(--text-secondary)]">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      phase === 'listening' || phase === 'confirmed'
                        ? 'bg-[var(--accent)]'
                        : 'bg-[var(--text-muted-one)]'
                    }`}
                  />
                  {phase === 'listening'
                    ? 'Listening on-device…'
                    : scenario.kind === 'transaction'
                      ? phase === 'confirmed'
                        ? 'Saved privately on your device'
                        : 'Draft ready for confirmation'
                      : scenario.kind === 'navigate'
                        ? phase === 'confirmed'
                          ? 'Opened Insights'
                          : 'Navigation command recognized'
                        : 'Answered from your private records'}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-pressed={soundEnabled}
                    aria-label={soundEnabled ? 'Mute Pochette Voice audio' : 'Enable Pochette Voice audio'}
                    onClick={() => {
                      const next = !soundEnabled;
                      setSoundEnabled(next);
                      if (!next) stopSpeech();
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                  >
                    {soundEnabled ? (
                      <Volume2 className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{soundEnabled ? 'Voice on' : 'Muted'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runScenario(scenarioIdx)}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Replay</span>
                  </button>
                </div>
              </div>

              {/* Waveform */}
              <div
                aria-hidden="true"
                className="mt-5 h-9 flex items-center gap-[5px]"
              >
                {WAVE_HEIGHTS.map((h, i) => {
                  const activeWave = phase === 'listening' || isSpeaking;
                  return (
                    <span
                      key={i}
                      className={`w-[3px] rounded-full transition-all duration-300 ${
                        activeWave ? 'animate-pulse' : ''
                      }`}
                      style={{
                        height: `${activeWave ? h : Math.max(18, Math.round(h * 0.42))}%`,
                        backgroundColor: activeWave ? 'var(--accent)' : 'var(--text-muted-one)',
                        opacity: activeWave ? 0.95 : 0.45,
                        animationDelay: `${i * 45}ms`,
                      }}
                    />
                  );
                })}
              </div>

              <p className="mt-4 text-[20px] sm:text-[22px] font-normal tracking-[-0.02em] text-[var(--text-primary)]">
                {scenario.transcript}
              </p>
            </div>

            {/* Scenario-specific Parsed Details */}
            {scenario.kind === 'transaction' && (
              <>
                <div className="border-t border-[var(--border-hairline)] pt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                      Amount
                    </div>
                    <div className="mt-1 font-semibold tabular-nums text-[var(--text-primary)]">
                      {scenario.amountDisplay}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                      Merchant
                    </div>
                    <div className="mt-1 font-medium text-[var(--text-primary)]">
                      {scenario.merchant}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                      Category
                    </div>
                    <div className="mt-1 text-[var(--text-secondary)]">{scenario.category}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                      Wallet
                    </div>
                    <div className="mt-1 text-[var(--text-secondary)]">
                      {scenario.accountName} ({scenario.currency})
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleAction}
                    disabled={phase === 'confirmed'}
                    className={`inline-flex items-center gap-1.5 px-4 h-9 text-[11px] font-medium rounded-[2px] border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                      phase === 'confirmed'
                        ? 'bg-[var(--accent)] text-[var(--on-accent)] border-[var(--accent)] cursor-default'
                        : 'bg-[var(--cta-bg)] text-[var(--cta-text)] border-[var(--cta-bg)] hover:opacity-90 cursor-pointer'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{phase === 'confirmed' ? 'Confirmed' : 'Confirm transaction'}</span>
                  </button>
                </div>
              </>
            )}

            {scenario.kind === 'navigate' && (
              <>
                <div className="border-t border-[var(--border-hairline)] pt-4 space-y-2.5 text-[12px]">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                        Action
                      </div>
                      <div className="mt-1 font-semibold text-[var(--text-primary)]">
                        {scenario.intent}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                        Destination
                      </div>
                      <div className="mt-1 font-medium text-[var(--text-primary)]">
                        {scenario.destination}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                        Period
                      </div>
                      <div className="mt-1 text-[var(--text-secondary)]">{scenario.period}</div>
                    </div>
                  </div>
                  <p className="text-[12.5px] text-[var(--text-secondary)] pt-1">
                    {scenario.reply}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleAction}
                    className="inline-flex items-center gap-1.5 px-4 h-9 text-[11px] font-medium rounded-[2px] border bg-[var(--cta-bg)] text-[var(--cta-text)] border-[var(--cta-bg)] hover:opacity-90 cursor-pointer transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open Insights</span>
                  </button>
                </div>
              </>
            )}

            {scenario.kind === 'question' && (
              <>
                <div className="border-t border-[var(--border-hairline)] pt-4 space-y-2.5 text-[12px]">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                        Topic
                      </div>
                      <div className="mt-1 font-medium text-[var(--text-primary)]">
                        {scenario.topic}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                        Portfolio
                      </div>
                      <div className="mt-1 font-semibold tabular-nums text-[var(--text-primary)]">
                        {scenario.portfolioTotal}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted-one)]">
                        30d Return
                      </div>
                      <div className="mt-1 font-semibold tabular-nums text-[var(--accent)]">
                        {scenario.monthlyChange}
                      </div>
                    </div>
                  </div>
                  <p className="text-[12.5px] text-[var(--text-secondary)] pt-1">
                    {scenario.reply}
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Right 5 cols: Contextual Live Preview */}
          <div className="md:col-span-5 p-6 sm:p-8 flex flex-col items-center justify-center gap-4">
            {scenario.kind === 'transaction' && (
              <>
                <div className="w-full max-w-[270px]">
                  <MiniWalletCard
                    finishId={scenario.finishId}
                    accountName={scenario.accountName}
                    accountType="Debit"
                    currency={scenario.currency}
                    balance={phase === 'confirmed' ? scenario.afterBalance : scenario.beforeBalance}
                    interactive={false}
                  />
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] tabular-nums text-center">
                  {phase === 'confirmed' ? (
                    <span>
                      Updated from <span className="line-through opacity-70">{scenario.beforeBalance}</span> to{' '}
                      <strong className="text-[var(--text-primary)]">{scenario.afterBalance}</strong>
                    </span>
                  ) : (
                    <span>Confirm the draft to watch the wallet balance update live.</span>
                  )}
                </div>
              </>
            )}

            {scenario.kind === 'navigate' && (
              <div className="w-full max-w-[270px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--surface-inset)] p-4 space-y-3">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted-one)]">
                  <span>Insights · Dec 2026</span>
                  <span className="text-[var(--accent)] font-semibold">55.9% saved</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="p-2.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface-subtle)]">
                    <div className="text-[9.5px] text-[var(--text-muted-one)]">Income</div>
                    <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                      $4,850
                    </div>
                  </div>
                  <div className="p-2.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface-subtle)]">
                    <div className="text-[9.5px] text-[var(--text-muted-one)]">Expenses</div>
                    <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                      $2,141
                    </div>
                  </div>
                </div>
                <div className="space-y-1.5 pt-1">
                  {[
                    { name: 'Housing', pct: 46 },
                    { name: 'Dining', pct: 19 },
                    { name: 'Groceries', pct: 17 },
                  ].map((r) => (
                    <div key={r.name} className="flex items-center gap-2 text-[10px]">
                      <span className="w-14 text-[var(--text-secondary)]">{r.name}</span>
                      <div className="flex-1 h-1.5 bg-[var(--border-hairline)] overflow-hidden">
                        <div className="h-full bg-[var(--text-primary)]" style={{ width: `${r.pct}%` }} />
                      </div>
                      <span className="w-7 text-right tabular-nums text-[var(--text-muted-one)]">
                        {r.pct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {scenario.kind === 'question' && (
              <div className="w-full max-w-[270px] rounded-[8px] border border-[var(--border-hairline)] bg-[var(--surface-inset)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted-one)]">
                    Investments
                  </span>
                  <span className="text-[10px] font-semibold text-[var(--accent)] tabular-nums">
                    {scenario.monthlyChange}
                  </span>
                </div>
                <div className="text-[22px] font-semibold tracking-[-0.03em] tabular-nums text-[var(--text-primary)]">
                  {scenario.portfolioTotal}
                </div>
                <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] pt-1">
                  {scenario.holdings.map((h) => (
                    <div key={h.name} className="py-2 flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-primary)]">{h.name}</span>
                      <span className="tabular-nums text-[var(--text-secondary)]">
                        {h.value}{' '}
                        <span className="text-[var(--accent)] font-medium">{h.delta}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

/* ========================================================================== */
/*  03 · CLARITY, LEDGER & GOALS — INTERACTIVE POCHETTE CHARTS (#insights)    */
/* ========================================================================== */
type InsightRange = 'month' | 'quarter' | 'year';

interface ScrubPoint {
  label: string;
  netWorth: number;
  income: string;
  expenses: string;
  saved: string;
}

interface DonutCategory {
  id: string;
  name: string;
  amount: string;
  amountNum: number;
  pct: number;
  color: string;
}

const INSIGHT_SERIES: Record<
  InsightRange,
  {
    headline: string;
    delta: string;
    totalSpent: string;
    savingsRate: string;
    points: readonly ScrubPoint[];
    categories: readonly DonutCategory[];
  }
> = {
  month: {
    headline: '$24,890.40',
    delta: '+4.8% this month',
    totalSpent: '$2,140.80',
    savingsRate: '55.9%',
    points: [
      { label: 'Dec 1', netWorth: 23740, income: '$2,800', expenses: '$310', saved: '+$2,490' },
      { label: 'Dec 5', netWorth: 23980, income: '$2,800', expenses: '$690', saved: '+$2,110' },
      { label: 'Dec 10', netWorth: 24120, income: '$3,150', expenses: '$1,040', saved: '+$2,110' },
      { label: 'Dec 15', netWorth: 24410, income: '$4,200', expenses: '$1,420', saved: '+$2,780' },
      { label: 'Dec 20', netWorth: 24360, income: '$4,200', expenses: '$1,790', saved: '+$2,410' },
      { label: 'Dec 25', netWorth: 24690, income: '$4,850', expenses: '$1,980', saved: '+$2,870' },
      { label: 'Dec 30', netWorth: 24890, income: '$4,850', expenses: '$2,141', saved: '+$2,709' },
    ],
    categories: [
      { id: 'housing', name: 'Housing & Bills', amount: '$980.00', amountNum: 980, pct: 46, color: 'var(--accent)' },
      { id: 'dining', name: 'Dining & Coffee', amount: '$412.40', amountNum: 412.4, pct: 19, color: '#5E9EFF' },
      { id: 'groceries', name: 'Groceries', amount: '$368.00', amountNum: 368, pct: 17, color: '#D4A15E' },
      { id: 'transport', name: 'Transport & Fuel', amount: '$245.40', amountNum: 245.4, pct: 12, color: '#8B8F96' },
      { id: 'subs', name: 'Subscriptions', amount: '$135.00', amountNum: 135, pct: 6, color: '#C084FC' },
    ],
  },
  quarter: {
    headline: '$24,890.40',
    delta: '+14.2% this quarter',
    totalSpent: '$6,790.20',
    savingsRate: '52.2%',
    points: [
      { label: 'Oct W1', netWorth: 21790, income: '$4,500', expenses: '$2,280', saved: '+$2,220' },
      { label: 'Oct W3', netWorth: 22310, income: '$4,500', expenses: '$2,190', saved: '+$2,310' },
      { label: 'Nov W1', netWorth: 22890, income: '$4,870', expenses: '$2,320', saved: '+$2,550' },
      { label: 'Nov W3', netWorth: 23450, income: '$4,870', expenses: '$2,180', saved: '+$2,690' },
      { label: 'Dec W1', netWorth: 24020, income: '$4,850', expenses: '$2,050', saved: '+$2,800' },
      { label: 'Dec W3', netWorth: 24890, income: '$4,850', expenses: '$2,141', saved: '+$2,709' },
    ],
    categories: [
      { id: 'housing', name: 'Housing & Bills', amount: '$2,940.00', amountNum: 2940, pct: 43, color: 'var(--accent)' },
      { id: 'groceries', name: 'Groceries', amount: '$1,290.00', amountNum: 1290, pct: 19, color: '#D4A15E' },
      { id: 'dining', name: 'Dining & Coffee', amount: '$1,180.20', amountNum: 1180.2, pct: 17, color: '#5E9EFF' },
      { id: 'transport', name: 'Transport & Fuel', amount: '$890.00', amountNum: 890, pct: 13, color: '#8B8F96' },
      { id: 'subs', name: 'Subscriptions', amount: '$490.00', amountNum: 490, pct: 8, color: '#C084FC' },
    ],
  },
  year: {
    headline: '$24,890.40',
    delta: '+38.6% this year',
    totalSpent: '$26,410.00',
    savingsRate: '53.4%',
    points: [
      { label: 'Feb', netWorth: 17960, income: '$4,200', expenses: '$2,310', saved: '+$1,890' },
      { label: 'Apr', netWorth: 19240, income: '$4,400', expenses: '$2,180', saved: '+$2,220' },
      { label: 'Jun', netWorth: 20680, income: '$4,650', expenses: '$2,240', saved: '+$2,410' },
      { label: 'Aug', netWorth: 21950, income: '$4,700', expenses: '$2,390', saved: '+$2,310' },
      { label: 'Oct', netWorth: 23310, income: '$4,800', expenses: '$2,190', saved: '+$2,610' },
      { label: 'Dec', netWorth: 24890, income: '$4,850', expenses: '$2,141', saved: '+$2,709' },
    ],
    categories: [
      { id: 'housing', name: 'Housing & Bills', amount: '$11,760.00', amountNum: 11760, pct: 45, color: 'var(--accent)' },
      { id: 'groceries', name: 'Groceries', amount: '$4,980.00', amountNum: 4980, pct: 19, color: '#D4A15E' },
      { id: 'dining', name: 'Dining & Coffee', amount: '$4,420.00', amountNum: 4420, pct: 17, color: '#5E9EFF' },
      { id: 'transport', name: 'Transport & Fuel', amount: '$3,350.00', amountNum: 3350, pct: 12, color: '#8B8F96' },
      { id: 'subs', name: 'Subscriptions', amount: '$1,900.00', amountNum: 1900, pct: 7, color: '#C084FC' },
    ],
  },
};

const HEATMAP_DAYS: readonly { day: string; amount: string; level: 0 | 1 | 2 | 3 | 4; count: number }[] = [
  { day: 'Dec 1', amount: '$18.50', level: 1, count: 1 },
  { day: 'Dec 2', amount: '$0.00', level: 0, count: 0 },
  { day: 'Dec 3', amount: '$64.20', level: 2, count: 3 },
  { day: 'Dec 4', amount: '$12.00', level: 1, count: 1 },
  { day: 'Dec 5', amount: '$142.80', level: 4, count: 4 },
  { day: 'Dec 6', amount: '$89.00', level: 3, count: 2 },
  { day: 'Dec 7', amount: '$34.50', level: 2, count: 2 },
  { day: 'Dec 8', amount: '$0.00', level: 0, count: 0 },
  { day: 'Dec 9', amount: '$28.00', level: 1, count: 1 },
  { day: 'Dec 10', amount: '$52.40', level: 2, count: 2 },
  { day: 'Dec 11', amount: '$96.10', level: 3, count: 3 },
  { day: 'Dec 12', amount: '$19.00', level: 1, count: 1 },
  { day: 'Dec 13', amount: '$118.40', level: 4, count: 5 },
  { day: 'Dec 14', amount: '$44.00', level: 2, count: 2 },
  { day: 'Dec 15', amount: '$0.00', level: 0, count: 0 },
  { day: 'Dec 16', amount: '$31.20', level: 1, count: 2 },
  { day: 'Dec 17', amount: '$76.50', level: 3, count: 3 },
  { day: 'Dec 18', amount: '$24.00', level: 1, count: 1 },
  { day: 'Dec 19', amount: '$58.90', level: 2, count: 2 },
  { day: 'Dec 20', amount: '$164.00', level: 4, count: 4 },
  { day: 'Dec 21', amount: '$42.30', level: 2, count: 2 },
  { day: 'Dec 22', amount: '$0.00', level: 0, count: 0 },
  { day: 'Dec 23', amount: '$83.60', level: 3, count: 3 },
  { day: 'Dec 24', amount: '$129.00', level: 4, count: 4 },
  { day: 'Dec 25', amount: '$15.00', level: 1, count: 1 },
  { day: 'Dec 26', amount: '$49.50', level: 2, count: 2 },
  { day: 'Dec 27', amount: '$72.10', level: 3, count: 3 },
  { day: 'Dec 28', amount: '$25.00', level: 1, count: 1 },
];

const HEATMAP_OPACITY = [0.06, 0.22, 0.44, 0.7, 1] as const;

const SAVINGS_GOALS = [
  { name: 'Emergency Reserve', saved: '$8,400', target: '$10,000', pct: 84 },
  { name: 'Mediterranean Trip', saved: '€2,100', target: '€3,000', pct: 70 },
  { name: 'Studio Upgrade', saved: '$1,150', target: '$2,500', pct: 46 },
] as const;

function buildSmoothPath(coords: readonly { x: number; y: number }[]) {
  if (coords.length < 2) return '';
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export const InsightsLedgerSection: React.FC = () => {
  const [range, setRange] = useState<InsightRange>('month');
  const [scrubIdx, setScrubIdx] = useState<number | null>(null);
  const [activeCatId, setActiveCatId] = useState<string | null>(null);
  const [activeDayIdx, setActiveDayIdx] = useState<number>(19);
  const areaGradId = `nw-area-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const data = INSIGHT_SERIES[range];
  const points = data.points;
  const currentIdx = scrubIdx !== null ? Math.min(scrubIdx, points.length - 1) : points.length - 1;
  const activePoint = points[currentIdx] ?? points[points.length - 1];

  // Compute SVG coordinates for the ScrubLineChart (viewBox 600 x 150)
  const values = points.map((p) => p.netWorth);
  const minVal = Math.min(...values) * 0.985;
  const maxVal = Math.max(...values) * 1.01;
  const span = Math.max(1, maxVal - minVal);
  const coords = points.map((p, idx) => ({
    x: 16 + (idx / Math.max(1, points.length - 1)) * 568,
    y: 128 - ((p.netWorth - minVal) / span) * 104,
  }));
  const linePath = buildSmoothPath(coords);
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} 142 L ${coords[0].x.toFixed(1)} 142 Z`;
  const activeCoord = coords[currentIdx] ?? coords[coords.length - 1];

  // Compute SVG segments for the SpendingDonutChart
  const donutSize = 176;
  const strokeWidth = 18;
  const center = donutSize / 2;
  const radius = (donutSize - strokeWidth - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  const totalCat = data.categories.reduce((s, c) => s + c.amountNum, 0);
  let cumulative = 0;
  const donutSegments = data.categories.map((cat) => {
    const frac = cat.amountNum / totalCat;
    const dashLen = Math.max(4, frac * circumference - 4);
    const rot = cumulative * 360 - 90;
    cumulative += frac;
    return { cat, dashLen, rot };
  });
  const selectedCat = data.categories.find((c) => c.id === activeCatId) ?? null;
  const selectedDay = HEATMAP_DAYS[activeDayIdx] ?? HEATMAP_DAYS[0];

  const handleScrubMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    const idx = Math.round(relX * (points.length - 1));
    setScrubIdx(idx);
  };

  return (
    <section
      id="insights"
      aria-labelledby="insights-heading"
      className="relative z-20 w-full bg-[var(--bg-canvas)] border-t border-[var(--border-hairline)]"
    >
      <div className="max-w-[920px] mx-auto px-6 sm:px-10 py-20 sm:py-28">
        {/* Header + Range Switcher */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col md:flex-row md:items-end justify-between gap-6"
        >
          <div>
            <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums tracking-[0.04em] uppercase">
              03 · Insights, Cashflow &amp; Goals
            </span>
            <h2
              id="insights-heading"
              className="mt-2.5 text-[28px] sm:text-[38px] font-normal leading-[1.06] tracking-[-0.03em] text-[var(--text-primary)] [text-wrap:balance]"
            >
              Built for <span className="text-[var(--accent)]">effortless</span> clarity
            </h2>
          </div>

          <div
            role="group"
            aria-label="Analytics period"
            className="inline-flex self-start md:self-auto border border-[var(--border-strong)] rounded-[2px] bg-[var(--surface-control)]"
          >
            {(
              [
                { id: 'month', label: 'Month' },
                { id: 'quarter', label: 'Quarter' },
                { id: 'year', label: 'Year' },
              ] as const
            ).map((r) => {
              const active = range === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setRange(r.id);
                    setScrubIdx(null);
                    setActiveCatId(null);
                  }}
                  className={`px-3.5 py-1.5 text-[11px] font-medium cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                      : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
        </motion.div>

        {/* Card 1: Full-Width Interactive Net Worth ScrubLineChart */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.12 }}
          transition={{ duration: 0.55, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          className="mt-10 border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-6 sm:p-7"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted-one)]">
                <span>Net Worth Trajectory</span>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--text-primary)] font-medium tabular-nums">
                  {activePoint.label}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="text-[28px] sm:text-[34px] font-bold tracking-[-0.03em] text-[var(--text-primary)] tabular-nums leading-none">
                  ${activePoint.netWorth.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className="text-[12px] font-medium text-[var(--accent)] tabular-nums">
                  {data.delta}
                </span>
              </div>
            </div>

            {/* Live Scrubbed Metrics */}
            <div className="flex items-center gap-5 sm:gap-6 text-[11.5px] tabular-nums">
              <div>
                <div className="text-[10px] text-[var(--text-muted-one)]">Income</div>
                <div className="font-semibold text-[var(--text-primary)]">{activePoint.income}</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-muted-one)]">Expenses</div>
                <div className="font-semibold text-[var(--text-primary)]">{activePoint.expenses}</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-muted-one)]">Net Saved</div>
                <div className="font-semibold text-[var(--accent)]">{activePoint.saved}</div>
              </div>
            </div>
          </div>

          {/* Interactive SVG Area Chart */}
          <div className="mt-5">
            <svg
              viewBox="0 0 600 150"
              className="w-full h-[155px] sm:h-[180px] overflow-visible cursor-crosshair touch-none"
              onPointerMove={handleScrubMove}
              onPointerLeave={() => setScrubIdx(null)}
              role="img"
              aria-label="Interactive net worth trend chart. Hover or move pointer across the curve to inspect values."
            >
              <defs>
                <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.26} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                </linearGradient>
              </defs>

              {/* Subtle Horizontal Hairlines */}
              {[28, 66, 104, 142].map((y) => (
                <line
                  key={y}
                  x1="16"
                  y1={y}
                  x2="584"
                  y2={y}
                  stroke="var(--border-hairline)"
                  strokeDasharray="3 4"
                  strokeWidth="1"
                />
              ))}

              {/* Area Fill & Smooth Curve (re-animates cleanly on Month / Quarter / Year switch) */}
              <motion.path
                key={`area-${range}`}
                d={areaPath}
                fill={`url(#${areaGradId})`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.55, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
              />
              <motion.path
                key={`line-${range}`}
                d={linePath}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0, opacity: 0.35 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
              />

              {/* Scrub Vertical Guide & Active Dot */}
              <motion.g
                key={`cursor-${range}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3, delay: 0.45, ease: [0.22, 1, 0.36, 1] }}
              >
                <line
                  x1={activeCoord.x}
                  y1={16}
                  x2={activeCoord.x}
                  y2={142}
                  stroke="var(--border-strong)"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r="7"
                  fill="var(--accent)"
                  fillOpacity="0.22"
                />
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r="3.8"
                  fill="var(--accent)"
                  stroke="var(--surface-subtle)"
                  strokeWidth="1.8"
                />
              </motion.g>
            </svg>

            <div className="mt-1 flex items-center justify-between px-1 text-[10px] text-[var(--text-muted-one)] tabular-nums">
              {points.map((p, idx) => (
                <button
                  key={p.label}
                  type="button"
                  onMouseEnter={() => setScrubIdx(idx)}
                  onClick={() => setScrubIdx(idx)}
                  className={`cursor-pointer transition-colors ${
                    idx === currentIdx
                      ? 'text-[var(--text-primary)] font-semibold'
                      : 'hover:text-[var(--text-primary)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </motion.div>

        {/* Bottom Bento Row: Balanced 50/50 Grid — Spending Breakdown + Daily Pulse & Goals */}
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* Card 2: Organized Spending Breakdown Donut + Structured Breakdown Rows */}
          <div className="border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-6 flex flex-col justify-between gap-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[14px] font-semibold text-[var(--text-primary)] tracking-[-0.015em]">
                  Spending Breakdown
                </h3>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted-one)]">
                  Hover or tap any category to inspect
                </p>
              </div>
              <span className="text-[12px] font-semibold text-[var(--text-primary)] tabular-nums">
                {data.totalSpent}
              </span>
            </div>

            {/* Centered Donut Stage */}
            <div className="flex justify-center py-1">
              <div className="relative shrink-0" style={{ width: donutSize, height: donutSize }}>
                <svg
                  width={donutSize}
                  height={donutSize}
                  viewBox={`0 0 ${donutSize} ${donutSize}`}
                  role="img"
                  aria-label="Spending breakdown donut chart"
                >
                  <circle
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="none"
                    stroke="var(--border-hairline)"
                    strokeWidth={strokeWidth}
                  />
                  {donutSegments.map(({ cat, dashLen, rot }, idx) => {
                    const isSelected = activeCatId === cat.id;
                    const isDimmed = activeCatId !== null && !isSelected;
                    return (
                      <motion.circle
                        key={`${range}-${cat.id}`}
                        cx={center}
                        cy={center}
                        r={radius}
                        fill="none"
                        stroke={cat.color}
                        strokeWidth={isSelected ? strokeWidth + 3 : strokeWidth}
                        strokeLinecap="butt"
                        transform={`rotate(${rot} ${center} ${center})`}
                        initial={{ strokeDasharray: `0 ${circumference}`, opacity: 0.4 }}
                        animate={{
                          strokeDasharray: `${dashLen} ${circumference}`,
                          opacity: isDimmed ? 0.25 : 1,
                        }}
                        transition={{
                          strokeDasharray: {
                            duration: 0.62,
                            delay: idx * 0.055,
                            ease: [0.22, 1, 0.36, 1],
                          },
                          opacity: { duration: 0.2 },
                        }}
                        className="cursor-pointer"
                        onMouseEnter={() => setActiveCatId(cat.id)}
                        onMouseLeave={() => setActiveCatId(null)}
                        onClick={() => setActiveCatId(isSelected ? null : cat.id)}
                      />
                    );
                  })}
                </svg>

                {/* Center Readout */}
                <motion.div
                  key={`donut-readout-${range}`}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4"
                >
                  <span className="text-[10px] text-[var(--text-muted-one)] truncate max-w-[116px]">
                    {selectedCat ? selectedCat.name : 'Total Spent'}
                  </span>
                  <span className="mt-0.5 text-[18px] font-bold tracking-[-0.025em] text-[var(--text-primary)] tabular-nums leading-tight">
                    {selectedCat ? selectedCat.amount : data.totalSpent}
                  </span>
                  <span className="text-[10px] font-medium text-[var(--accent)] tabular-nums">
                    {selectedCat ? `${selectedCat.pct}% of spend` : `${data.savingsRate} saved`}
                  </span>
                </motion.div>
              </div>
            </div>

            {/* Clean Full-Width Category Rows with Proportional Bars */}
            <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
              {data.categories.map((cat, idx) => {
                const isSelected = activeCatId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onMouseEnter={() => setActiveCatId(cat.id)}
                    onMouseLeave={() => setActiveCatId(null)}
                    onClick={() => setActiveCatId(isSelected ? null : cat.id)}
                    className={`w-full py-2.5 px-2 grid grid-cols-12 items-center gap-2 text-[12px] cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-soft)]'
                        : 'hover:bg-[var(--surface-inset)]'
                    }`}
                  >
                    <span className="col-span-5 flex items-center gap-2 min-w-0 text-left">
                      <span
                        className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {cat.name}
                      </span>
                    </span>

                    <div className="col-span-3 h-[4px] bg-[var(--border-hairline)] rounded-[1px] overflow-hidden">
                      <motion.div
                        key={`bar-${range}-${cat.id}`}
                        className="h-full rounded-[1px]"
                        initial={{ width: '0%' }}
                        animate={{ width: `${cat.pct}%` }}
                        transition={{
                          duration: 0.52,
                          delay: idx * 0.045,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        style={{ backgroundColor: cat.color }}
                      />
                    </div>

                    <span className="col-span-4 text-right tabular-nums text-[11.5px]">
                      <span className="font-semibold text-[var(--text-primary)]">{cat.amount}</span>
                      <span className="ml-1.5 text-[var(--text-muted-one)]">{cat.pct}%</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card 3: Interactive Daily Spending Heatmap + Goals */}
          <div className="border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-6 flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-semibold text-[var(--text-primary)] tracking-[-0.01em]">
                  Daily Spending Pulse
                </h3>
                <span className="text-[11px] font-medium text-[var(--text-primary)] tabular-nums">
                  {selectedDay.day} · {selectedDay.amount}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[9.5px] text-[var(--text-muted-one)] mb-1.5">
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
                  <span key={i}>{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {HEATMAP_DAYS.map((d, idx) => {
                  const active = idx === activeDayIdx;
                  const targetOpacity = d.level === 0 ? 1 : HEATMAP_OPACITY[d.level];
                  return (
                    <motion.button
                      key={`${range}-${d.day}`}
                      type="button"
                      title={`${d.day}: ${d.amount}`}
                      aria-label={`${d.day}: ${d.amount}, ${d.count} transactions`}
                      onMouseEnter={() => setActiveDayIdx(idx)}
                      onClick={() => setActiveDayIdx(idx)}
                      initial={{ opacity: 0, scale: 0.74 }}
                      animate={{ opacity: targetOpacity, scale: 1 }}
                      transition={{
                        duration: 0.28,
                        delay: idx * 0.012,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className={`aspect-square rounded-[3px] cursor-pointer transition-transform hover:scale-110 ${
                        active ? 'ring-1.5 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg-canvas)]' : ''
                      }`}
                      style={{
                        backgroundColor:
                          d.level === 0 ? 'var(--border-hairline)' : 'var(--accent)',
                      }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Compact Savings Goals */}
            <div className="border-t border-[var(--border-hairline)] pt-4 space-y-2.5">
              <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                Active Goals
              </div>
              {SAVINGS_GOALS.map((goal, idx) => (
                <div key={goal.name} className="text-[11.5px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)] truncate">{goal.name}</span>
                    <span className="text-[var(--text-primary)] font-medium tabular-nums">
                      {goal.saved} <span className="text-[var(--text-muted-one)] font-normal">/ {goal.target}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-[4px] w-full bg-[var(--border-hairline)] rounded-[1px] overflow-hidden">
                    <motion.div
                      key={`goal-${range}-${goal.name}`}
                      className="h-full bg-[var(--accent)]"
                      initial={{ width: '0%' }}
                      animate={{ width: `${goal.pct}%` }}
                      transition={{
                        duration: 0.55,
                        delay: 0.08 + idx * 0.06,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
