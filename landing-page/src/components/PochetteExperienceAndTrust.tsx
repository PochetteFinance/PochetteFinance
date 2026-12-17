import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Cloud,
  Download,
  Eye,
  EyeOff,
  FileBarChart2,
  Lock,
  MessageCircle,
  Mic,
  Moon,
  Play,
  Sun,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import { PochetteLockup, PochetteMark } from './PochetteAppComponents';

/* -------------------------------------------------------------------------- */
/*  04 · LIVE PRODUCT SANDBOX (#experience)                                   */
/* -------------------------------------------------------------------------- */
type PhoneTheme = 'dark' | 'light';
type PhoneAccentId = 'jade' | 'slate' | 'bronze' | 'graphite';

const APP_DEMO_BASE_URL = (
  import.meta.env.VITE_APP_WEB_URL || '/app'
).replace(/\/+$/, '');

const ACCENT_OPTIONS: readonly {
  id: PhoneAccentId;
  label: string;
  light: string;
  dark: string;
}[] = [
  { id: 'jade', label: 'Jade', light: '#087654', dark: '#34C796' },
  { id: 'slate', label: 'Slate', light: '#2E6BC6', dark: '#5E9EFF' },
  { id: 'bronze', label: 'Bronze', light: '#9E6E33', dark: '#D4A15E' },
  { id: 'graphite', label: 'Graphite', light: '#18181B', dark: '#E4E4E7' },
];

export const ExperienceSandboxSection: React.FC<{
  onOpenApp: () => void;
}> = ({ onOpenApp }) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [mountIframe, setMountIframe] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [phoneTheme, setPhoneTheme] = useState<PhoneTheme>('dark');
  const [accentId, setAccentId] = useState<PhoneAccentId>('jade');

  const isDark = phoneTheme === 'dark';
  const isNestedInIframe = typeof window !== 'undefined' && window.self !== window.top;
  // Keep src stable so toggling theme/accent updates the live app via postMessage instead of reloading the iframe.
  const iframeSrc = `${APP_DEMO_BASE_URL}/?demo=1&theme=dark&accent=jade`;

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setMountIframe(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMountIframe(true);
          io.disconnect();
        }
      },
      { rootMargin: '260px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        { type: 'pochette-demo-theme', theme: phoneTheme, accent: accentId },
        '*',
      );
    } catch {
      // Ignore cross-origin postMessage restriction
    }
  }, [phoneTheme, accentId, iframeLoaded]);

  return (
    <section
      ref={sectionRef}
      id="experience"
      aria-labelledby="experience-heading"
      className="relative z-20 w-full bg-[var(--bg-canvas)] border-t border-[var(--border-hairline)]"
    >
      <div className="max-w-[920px] mx-auto px-6 sm:px-10 py-20 sm:py-28">
        <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-12 md:gap-14">
          {/* Left: Editorial Controls */}
          <div className="md:col-span-5">
            <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums tracking-[0.04em] uppercase">
              04 · Live Product Sandbox
            </span>
            <h2
              id="experience-heading"
              className="mt-2.5 text-[28px] sm:text-[38px] font-normal leading-[1.06] tracking-[-0.03em] text-[var(--text-primary)] [text-wrap:balance]"
            >
              Try the <span className="text-[var(--accent)]">real app</span>
              <br />
              before you install
            </h2>
            <p className="mt-4 text-[13px] sm:text-[14px] text-[var(--text-secondary)] max-w-[360px] leading-relaxed">
              Interact directly with the live Pochette web application preloaded with demo data — switch appearance and accent presets in real time.
            </p>

            {/* Phone Appearance Controls */}
            <div className="mt-8 space-y-5">
              <div>
                <div className="text-[11px] text-[var(--text-muted-one)] mb-2">
                  Device appearance
                </div>
                <div
                  role="group"
                  aria-label="Phone appearance"
                  className="inline-flex border border-[var(--border-strong)] rounded-[2px] bg-[var(--surface-control)]"
                >
                  <button
                    type="button"
                    aria-pressed={isDark}
                    onClick={() => setPhoneTheme('dark')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-[var(--cta-bg)] text-[var(--cta-text)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Moon className="w-3 h-3" aria-hidden="true" />
                    Dark
                  </button>
                  <button
                    type="button"
                    aria-pressed={!isDark}
                    onClick={() => setPhoneTheme('light')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      !isDark
                        ? 'bg-[var(--cta-bg)] text-[var(--cta-text)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Sun className="w-3 h-3" aria-hidden="true" />
                    Light
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] text-[var(--text-muted-one)] mb-2">
                  Accent preset
                </div>
                <div
                  role="group"
                  aria-label="Phone accent preset"
                  className="inline-flex flex-wrap border border-[var(--border-strong)] rounded-[2px] bg-[var(--surface-control)]"
                >
                  {ACCENT_OPTIONS.map((opt) => {
                    const active = opt.id === accentId;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setAccentId(opt.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--cta-bg)] text-[var(--cta-text)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: opt.dark }}
                        />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={onOpenApp}
                  className="inline-flex items-center gap-2 px-4 h-9 bg-[var(--cta-bg)] text-[var(--cta-text)] text-[11px] font-medium rounded-[2px] border border-[var(--cta-bg)] cursor-pointer hover:opacity-90 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                >
                  <span>Open full app</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Right: Live Pochette App Iframe inside Samsung Galaxy A56 (19.5:9) Frame, fitted to viewport */}
          <div className="md:col-span-7 flex justify-center">
            <div
              className="rounded-[34px] p-[7px] shadow-2xl border border-black/25"
              style={{
                height: 'min(76vh, 640px)',
                aspectRatio: '9 / 19.5',
                maxWidth: '100%',
                background: 'linear-gradient(155deg, #2D2E33 0%, #111215 52%, #202126 100%)',
              }}
            >
              <div
                className="relative w-full h-full rounded-[28px] overflow-hidden"
                style={{ backgroundColor: isDark ? '#09090B' : '#F4F5F7' }}
              >
                {/* Loading Skeleton until iframe finishes */}
                {!iframeLoaded && (
                  <div
                    className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-6 text-center"
                    style={{
                      backgroundColor: isDark ? '#09090B' : '#F8F9FA',
                      color: isDark ? '#A1A1AA' : '#52525B',
                    }}
                  >
                    <PochetteMark className="w-7 h-7" color={isDark ? '#FAFAFA' : '#09090B'} />
                    <span className="text-[12px] font-medium">
                      Loading live Pochette demo…
                    </span>
                  </div>
                )}

                {mountIframe && !isNestedInIframe && (
                  <iframe
                    ref={iframeRef}
                    title="Live Pochette App Demo"
                    src={iframeSrc}
                    onLoad={() => setIframeLoaded(true)}
                    allow="clipboard-read; clipboard-write"
                    className="w-full h-full border-0 bg-transparent"
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/*  05 · LAUNCH FILM (#film)                                                  */
/* -------------------------------------------------------------------------- */
export const LaunchFilmSection: React.FC<{ onOpenModal: () => void }> = ({ onOpenModal }) => {
  const [playingInline, setPlayingInline] = useState(false);

  return (
    <section
      id="film"
      aria-labelledby="film-heading"
      className="relative z-20 w-full bg-[var(--bg-canvas)] border-t border-[var(--border-hairline)]"
    >
      <div className="max-w-[920px] mx-auto px-6 sm:px-10 py-20 sm:py-28">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums tracking-[0.04em] uppercase">
              05 · Launch Film
            </span>
            <h2
              id="film-heading"
              className="mt-2.5 text-[28px] sm:text-[38px] font-normal leading-[1.06] tracking-[-0.03em] text-[var(--text-primary)] [text-wrap:balance]"
            >
              See Pochette <span className="text-[var(--accent)]">in motion</span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onOpenModal}
            className="inline-flex self-start md:self-auto items-center gap-1.5 px-3.5 h-8 text-[11px] font-medium rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-control)] text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
          >
            <Play className="w-3 h-3" aria-hidden="true" />
            <span>Open cinema view</span>
          </button>
        </div>

        <div className="mt-10 relative w-full aspect-video rounded-[6px] overflow-hidden border border-[var(--border-hairline)] bg-[#0A0A0B]">
          {playingInline ? (
            <video
              src="/assets/pochette-film.mp4"
              poster="/assets/pochette-film-poster.webp"
              controls
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <>
              <img
                src="/assets/pochette-film-poster.webp"
                alt="Pochette launch film preview frame"
                className="w-full h-full object-cover opacity-90"
              />
              <div className="absolute inset-0 bg-black/30 flex flex-col items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setPlayingInline(true)}
                  aria-label="Play Pochette launch film"
                  className="inline-flex items-center gap-2 px-5 h-10 bg-[#080808]/90 hover:bg-[#080808] text-white text-[12px] font-medium rounded-[2px] border border-white/20 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>Play Launch Film</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/*  06 · MEMBERSHIP, 07 · PRIVACY & 08 · FAQ                                  */
/* -------------------------------------------------------------------------- */
const FAQ_ITEMS = [
  {
    q: 'Does Pochette connect to my bank account?',
    a: 'No. Pochette never asks for bank passwords or scrapes third-party accounts. You control every account, balance, and transaction directly on your device.',
  },
  {
    q: 'Can I start without creating an account?',
    a: 'Yes. Start immediately with local SQLite storage on your device. Optional cloud sync can be enabled whenever you want to mirror across devices.',
  },
  {
    q: 'How does multi-currency work for USD, LBP, and EUR?',
    a: 'Each account holds its native currency and locks the historical FX rate on every transaction, so your net worth and past monthly reports stay accurate even when rates move.',
  },
  {
    q: 'What is included in Pochette Free vs Plus and Pro?',
    a: 'Free includes unlimited local accounts, budgets, goals, and encrypted backups. Plus adds cross-device cloud sync. Pro unlocks Pochette Voice, Smart Capture, and AI Advisor.',
  },
  {
    q: 'Can I export or delete my financial data anytime?',
    a: 'Yes. Export to CSV or password-encrypted JSON backups anytime, and delete your local or cloud copy in one step from Settings.',
  },
] as const;

type MembershipPlanId = 'free' | 'plus' | 'pro';

const MEMBERSHIP_PLANS: readonly {
  id: MembershipPlanId;
  shortLabel: string;
  title: string;
  texture: string;
  tint?: string;
  face: string;
  edge: string;
  iconInk: string;
  accentInk: string;
  badgeBg: string;
  monthPrice: string;
  yearPrice: string;
  yearMonthly: string;
  savePct?: number;
  saveAmount?: string;
  benefits: readonly { title: string; Icon: typeof Wallet }[];
}[] = [
  {
    id: 'free',
    shortLabel: 'Free',
    title: 'Pochette Free',
    texture: '/assets/hero-cards/leather-espresso.jpg',
    face: '#E6D8C8',
    edge: '#FFF6EC',
    iconInk: '#F2E3D2',
    accentInk: '#E6D8C8',
    badgeBg: 'rgba(230, 216, 200, 0.16)',
    monthPrice: '$0',
    yearPrice: '$0',
    yearMonthly: '$0',
    benefits: [
      { title: 'Expense tracking and wallets', Icon: Wallet },
      { title: 'Budgets, goals, and recurring payments', Icon: Target },
      { title: 'Monthly reports and local backups', Icon: FileBarChart2 },
    ],
  },
  {
    id: 'plus',
    shortLabel: 'Plus',
    title: 'Pochette Plus',
    texture: '/assets/hero-cards/leather-black.jpg',
    tint: 'rgba(20, 42, 78, 0.44)',
    face: '#B9C1CE',
    edge: '#EDF1F7',
    iconInk: '#DCE4EF',
    accentInk: '#B9C1CE',
    badgeBg: 'rgba(213, 223, 237, 0.15)',
    monthPrice: '$2.99',
    yearPrice: '$29.99',
    yearMonthly: '$2.50',
    savePct: 16,
    saveAmount: '$5.89',
    benefits: [
      { title: 'Everything in Free', Icon: Wallet },
      { title: 'Cloud sync across devices', Icon: Cloud },
    ],
  },
  {
    id: 'pro',
    shortLabel: 'Pro',
    title: 'Pochette Pro',
    texture: '/assets/hero-cards/leather-black.jpg',
    face: '#D4A84E',
    edge: '#F8E3AA',
    iconInk: '#F0D095',
    accentInk: '#D4A84E',
    badgeBg: 'rgba(212, 168, 78, 0.16)',
    monthPrice: '$4.99',
    yearPrice: '$49.99',
    yearMonthly: '$4.17',
    savePct: 17,
    saveAmount: '$9.89',
    benefits: [
      { title: 'Everything in Plus', Icon: Cloud },
      { title: 'Pochette Voice and Smart Capture', Icon: Mic },
      { title: 'Cloud AI and AI Advisor (15/day)', Icon: MessageCircle },
    ],
  },
];

function EmbossedLeatherMark({
  planId,
  face,
  edge,
}: {
  planId: MembershipPlanId;
  face: string;
  edge: string;
}) {
  return (
    <div className="relative w-8 h-8 shrink-0" aria-hidden="true">
      <div className="absolute inset-0 translate-y-[1.5px] opacity-80">
        <PochetteMark className="w-8 h-8" color="#080809" />
      </div>
      <div className="absolute inset-0 -translate-y-[0.75px] opacity-90">
        <PochetteMark className="w-8 h-8" color={edge} />
      </div>
      <div className="absolute inset-0">
        <PochetteMark className="w-8 h-8" color={face} />
      </div>
      {planId === 'plus' && (
        <span
          className="absolute -right-1.5 -top-1 text-[13px] font-extrabold leading-none"
          style={{ color: edge }}
        >
          +
        </span>
      )}
    </div>
  );
}

export const MembershipPrivacyFaqSection: React.FC<{
  onOpenLegal: (doc: 'privacy' | 'terms') => void;
  onGetApp: () => void;
}> = ({ onOpenLegal, onGetApp }) => {
  const [selectedPlanId, setSelectedPlanId] = useState<MembershipPlanId>('pro');
  const [billing, setBilling] = useState<'month' | 'year'>('year');
  const [balancesHidden, setBalancesHidden] = useState(false);
  const [appLocked, setAppLocked] = useState(false);
  const [cloudSyncPreview, setCloudSyncPreview] = useState(false);
  const [backupFormat, setBackupFormat] = useState<'csv' | 'json'>('csv');
  const [exportToast, setExportToast] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number>(0);

  const handleSampleExport = (format: 'csv' | 'json') => {
    const content =
      format === 'csv'
        ? 'date,account,type,category,merchant,amount,currency\n2026-12-17,Everyday,expense,Transport,Fuel,-25.00,USD\n2026-12-16,Cash,expense,Dining,Artisan Bakery,-420000,LBP\n2026-12-15,Everyday,income,Salary,Monthly Payroll,2800.00,USD\n'
        : JSON.stringify(
            {
              app: 'Pochette',
              version: '1.0.0',
              encrypted: true,
              cipher: 'AES-256-GCM',
              exportedAt: '2026-12-17T21:00:00Z',
              accounts: 4,
              transactions: 142,
            },
            null,
            2,
          );
    const blob = new Blob([content], {
      type: format === 'csv' ? 'text/csv;charset=utf-8;' : 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = format === 'csv' ? 'pochette-sample-records.csv' : 'pochette-sample-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    setExportToast(format === 'csv' ? 'Downloaded sample CSV' : 'Downloaded sample JSON');
    window.setTimeout(() => setExportToast(null), 2400);
  };

  const selectedPlan =
    MEMBERSHIP_PLANS.find((p) => p.id === selectedPlanId) ?? MEMBERSHIP_PLANS[2];

  return (
    <>
      {/* 06 · Membership (Exact App Leather PlanCards + BillingPeriodPicker Design) */}
      <section
        id="membership"
        aria-labelledby="membership-heading"
        className="relative z-20 w-full bg-[var(--bg-canvas)] border-t border-[var(--border-hairline)]"
      >
        <div className="max-w-[920px] mx-auto px-6 sm:px-10 py-20 sm:py-28">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums tracking-[0.04em] uppercase">
                06 · Membership
              </span>
              <h2
                id="membership-heading"
                className="mt-2.5 text-[28px] sm:text-[38px] font-normal leading-[1.06] tracking-[-0.03em] text-[var(--text-primary)] [text-wrap:balance]"
              >
                Simple plans.
                <br />
                <span className="text-[var(--accent)]">No hidden fees.</span>
              </h2>
            </div>

            {/* Free / Plus / Pro Segmented Control (matching PlanCards.tsx) */}
            <div
              role="group"
              aria-label="Select membership plan"
              className="inline-flex self-start md:self-auto border border-[var(--border-strong)] rounded-[2px] bg-[var(--surface-control)]"
            >
              {MEMBERSHIP_PLANS.map((p) => {
                const active = p.id === selectedPlanId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedPlanId(p.id)}
                    className={`px-4 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {p.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3 Authentic Leather Plan Cards */}
          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-5">
            {MEMBERSHIP_PLANS.map((plan, idx) => {
              const isSelected = plan.id === selectedPlanId;
              const isFree = plan.id === 'free';
              const priceDisplay = isFree
                ? '$0'
                : billing === 'year'
                  ? plan.yearPrice
                  : plan.monthPrice;
              const periodDisplay = isFree ? 'forever' : billing === 'year' ? '/yr' : '/mo';

              return (
                <motion.button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlanId(plan.id)}
                  aria-pressed={isSelected}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: idx * 0.06 }}
                  className={`group relative w-full text-left rounded-[16px] overflow-hidden cursor-pointer transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--text-primary)] ${
                    isSelected
                      ? 'scale-[1.01] shadow-2xl'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                  style={{
                    boxShadow: isSelected
                      ? `0 22px 40px -14px rgba(0,0,0,0.45), 0 0 0 1.5px ${plan.face}`
                      : '0 14px 28px -14px rgba(0,0,0,0.32), 0 0 0 1px rgba(255,255,255,0.12)',
                  }}
                >
                  {/* Real Leather Texture Background */}
                  <img
                    src={plan.texture}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 w-full h-full object-cover"
                  />

                  {/* Optional Navy Tint for Plus */}
                  {plan.tint ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{ backgroundColor: plan.tint }}
                    />
                  ) : null}

                  {/* Studio Vignette & Specular Bevel */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(155deg, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0.16) 52%, rgba(0,0,0,0.52) 100%)',
                    }}
                  />

                  {/* Subtle Stitched Inner Frame */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-[7px] rounded-[11px] border border-dashed"
                    style={{ borderColor: `${plan.face}38` }}
                  />

                  {/* Card Content */}
                  <div className="relative z-10 p-6 min-h-[290px] flex flex-col justify-between gap-6 text-white">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <EmbossedLeatherMark
                          planId={plan.id}
                          face={plan.face}
                          edge={plan.edge}
                        />
                        {isSelected ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-[0.02em]"
                            style={{
                              backgroundColor: `${plan.face}28`,
                              color: plan.edge,
                              border: `1px solid ${plan.face}60`,
                            }}
                          >
                            Selected
                          </span>
                        ) : null}
                      </div>

                      <div
                        className="mt-4 text-[13px] font-semibold tracking-[0.01em]"
                        style={{ color: plan.edge }}
                      >
                        {plan.title}
                      </div>

                      <div className="mt-1.5 flex items-baseline gap-1">
                        <span className="text-[32px] font-bold tracking-[-0.03em] tabular-nums leading-none text-white">
                          {priceDisplay}
                        </span>
                        <span className="text-[12px] text-white/75">{periodDisplay}</span>
                      </div>

                      <div className="mt-1 text-[11px] text-white/75 tabular-nums">
                        {isFree
                          ? 'No subscription fee'
                          : billing === 'year'
                            ? `Just ${plan.yearMonthly}/mo · Save ${plan.savePct}%`
                            : 'Flexible monthly billing'}
                      </div>
                    </div>

                    {/* Real App Benefits with Icons */}
                    <ul className="space-y-2.5 border-t border-white/15 pt-4 text-[12px] text-white/90">
                      {plan.benefits.map(({ title, Icon }) => (
                        <li key={title} className="flex items-start gap-2.5">
                          <Icon
                            className="w-3.5 h-3.5 mt-0.5 shrink-0"
                            style={{ color: plan.iconInk }}
                            aria-hidden="true"
                          />
                          <span className="leading-snug">{title}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </motion.button>
              );
            })}
          </div>

          {/* BillingPeriodPicker & CTA (matching BillingPeriodPicker.tsx & membership.tsx) */}
          <div className="mt-8 max-w-[540px] mx-auto">
            {selectedPlan.id !== 'free' ? (
              <div className="space-y-4">
                <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Billing period · {selectedPlan.title}
                </div>

                <div
                  role="radiogroup"
                  aria-label="Billing period"
                  className="grid grid-cols-2 gap-3"
                >
                  {(['month', 'year'] as const).map((term) => {
                    const isYearly = term === 'year';
                    const active = billing === term;
                    const price = isYearly ? selectedPlan.yearPrice : selectedPlan.monthPrice;
                    return (
                      <button
                        key={term}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setBilling(term)}
                        className={`p-3.5 rounded-[12px] border text-left cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--surface-control)]'
                            : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                        }`}
                        style={active ? { borderColor: selectedPlan.accentInk } : undefined}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                              {isYearly ? 'Yearly' : 'Monthly'}
                            </span>
                            {isYearly && selectedPlan.savePct ? (
                              <span
                                className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums"
                                style={{
                                  backgroundColor: selectedPlan.badgeBg,
                                  color: selectedPlan.id === 'pro' ? '#9A6F1F' : 'var(--text-primary)',
                                }}
                              >
                                -{selectedPlan.savePct}%
                              </span>
                            ) : null}
                          </div>
                          {active && (
                            <Check
                              className="w-4 h-4 shrink-0"
                              style={{ color: selectedPlan.accentInk }}
                              strokeWidth={2.4}
                            />
                          )}
                        </div>
                        <div className="mt-1.5 text-[15px] font-semibold text-[var(--text-primary)] tabular-nums">
                          {price}
                          <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                            {isYearly ? '/yr' : '/mo'}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {isYearly ? `Just ${selectedPlan.yearMonthly}/mo` : 'Flexible monthly'}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedPlan.saveAmount ? (
                  <p className="text-center text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                    Save <strong className="text-[var(--text-primary)]">{selectedPlan.saveAmount}/year</strong> ({selectedPlan.savePct}% less) with annual billing
                  </p>
                ) : null}

                <button
                  type="button"
                  onClick={onGetApp}
                  className="w-full h-11 bg-[var(--cta-bg)] text-[var(--cta-text)] text-[12.5px] font-medium rounded-[2px] border border-[var(--cta-bg)] cursor-pointer hover:opacity-90 transition-opacity"
                >
                  {selectedPlan.id === 'pro' ? 'Start 7-day free trial in app' : 'Get Pochette Plus'}
                </button>

                <p className="text-center text-[11px] text-[var(--text-muted-one)] leading-relaxed">
                  {selectedPlan.id === 'pro'
                    ? `7 days free, then ${billing === 'year' ? selectedPlan.yearPrice : selectedPlan.monthPrice} per ${billing}. Pro includes up to 15 Cloud AI requests per day.`
                    : `${billing === 'year' ? selectedPlan.yearPrice : selectedPlan.monthPrice} per ${billing}. Billed through App Store or Google Play — cancel anytime.`}
                </p>
              </div>
            ) : (
              <div className="text-center space-y-3">
                <button
                  type="button"
                  onClick={() => setSelectedPlanId('pro')}
                  className="w-full h-11 bg-[var(--surface-control)] text-[var(--text-primary)] text-[12.5px] font-medium rounded-[2px] border border-[var(--border-strong)] cursor-pointer hover:bg-[var(--surface-subtle)] transition-colors"
                >
                  Try Pro — 7 days free
                </button>
                <p className="text-[11px] text-[var(--text-muted-one)]">
                  Pochette Free is $0 forever with unlimited local accounts, budgets, goals, and encrypted backups.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 07 · Privacy & Ownership — Interactive Privacy Architecture */}
      <section
        id="privacy"
        aria-labelledby="privacy-heading"
        className="relative z-20 w-full bg-[var(--bg-canvas)] border-t border-[var(--border-hairline)]"
      >
        <div className="max-w-[920px] mx-auto px-6 sm:px-10 py-20 sm:py-28">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums tracking-[0.04em] uppercase">
                07 · Privacy &amp; Ownership
              </span>
              <h2
                id="privacy-heading"
                className="mt-2.5 text-[28px] sm:text-[38px] font-normal leading-[1.06] tracking-[-0.03em] text-[var(--text-primary)] [text-wrap:balance]"
              >
                Your finances <span className="text-[var(--accent)]">stay yours.</span>
              </h2>
            </div>
            <p className="text-[13px] sm:text-[14px] text-[var(--text-secondary)] max-w-[330px] leading-relaxed">
              Built offline-first from day one. Test how Pochette protects balances, syncs only when you ask, and exports clean portable backups.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Module 1: On-device Lock & Mask */}
            <div className="border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[var(--text-primary)]">
                    <Lock className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                    <h3 className="text-[15px] font-semibold tracking-[-0.015em]">
                      On-device Lock &amp; Mask
                    </h3>
                  </div>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-[2px] border border-[var(--border-hairline)] text-[var(--text-muted-one)]">
                    SQLite
                  </span>
                </div>
                <p className="mt-2 text-[12px] text-[var(--text-secondary)] leading-relaxed">
                  Local SQLite storage with salted PIN, Face ID / biometrics, and one-tap balance masking.
                </p>

                {/* Interactive Balance & Lock Preview Box */}
                <div className="mt-4 relative rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface-inset)] p-3.5 overflow-hidden">
                  <div
                    className={`space-y-2 transition-all duration-200 ${
                      appLocked ? 'blur-[6px] opacity-40 select-none' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-muted-one)]">Net Worth</span>
                      <span className="font-bold text-[14px] tabular-nums text-[var(--text-primary)]">
                        {balancesHidden ? '••••••••' : '$6,493.83'}
                      </span>
                    </div>
                    <div className="border-t border-[var(--border-hairline)] pt-2 flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Everyday · USD</span>
                      <span className="font-medium tabular-nums text-[var(--text-primary)]">
                        {balancesHidden ? '••••••' : '$4,145.50'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Travel · EUR</span>
                      <span className="font-medium tabular-nums text-[var(--text-primary)]">
                        {balancesHidden ? '••••••' : '€2,100.00'}
                      </span>
                    </div>
                  </div>

                  {/* Interactive Face ID / PIN Lock Overlay */}
                  {appLocked && (
                    <div className="absolute inset-0 bg-[var(--bg-canvas)]/75 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 text-center p-3">
                      <Lock className="w-4 h-4 text-[var(--text-primary)]" aria-hidden="true" />
                      <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                        Locked with Face ID
                      </span>
                      <button
                        type="button"
                        onClick={() => setAppLocked(false)}
                        className="px-2.5 py-1 text-[10px] font-medium rounded-[2px] bg-[var(--cta-bg)] text-[var(--cta-text)] cursor-pointer"
                      >
                        Tap to unlock
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Controls */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  aria-pressed={balancesHidden}
                  onClick={() => setBalancesHidden((v) => !v)}
                  className={`inline-flex items-center justify-center gap-1.5 h-8 text-[11px] font-medium rounded-[2px] border cursor-pointer transition-colors ${
                    balancesHidden
                      ? 'bg-[var(--cta-bg)] text-[var(--cta-text)] border-[var(--cta-bg)]'
                      : 'bg-[var(--surface-control)] text-[var(--text-primary)] border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {balancesHidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  <span>{balancesHidden ? 'Show' : 'Hide'}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={appLocked}
                  onClick={() => setAppLocked((v) => !v)}
                  className={`inline-flex items-center justify-center gap-1.5 h-8 text-[11px] font-medium rounded-[2px] border cursor-pointer transition-colors ${
                    appLocked
                      ? 'bg-[var(--cta-bg)] text-[var(--cta-text)] border-[var(--cta-bg)]'
                      : 'bg-[var(--surface-control)] text-[var(--text-primary)] border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <Lock className="w-3 h-3" />
                  <span>{appLocked ? 'Unlock' : 'Lock App'}</span>
                </button>
              </div>
            </div>

            {/* Module 2: Optional Cloud Sync */}
            <div className="border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[var(--text-primary)]">
                    <Cloud className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                    <h3 className="text-[15px] font-semibold tracking-[-0.015em]">
                      Optional Cloud Sync
                    </h3>
                  </div>
                  <span
                    className={`text-[10px] font-medium px-2 py-0.5 rounded-[2px] border ${
                      cloudSyncPreview
                        ? 'border-[var(--accent)] text-[var(--accent)]'
                        : 'border-[var(--border-hairline)] text-[var(--text-muted-one)]'
                    }`}
                  >
                    {cloudSyncPreview ? 'Sync On' : 'Offline'}
                  </span>
                </div>
                <p className="mt-2 text-[12px] text-[var(--text-secondary)] leading-relaxed">
                  Start with zero account. Mirror across iOS, Android, and Web only if you turn sync on.
                </p>

                {/* Live Architecture State Box */}
                <div className="mt-4 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface-inset)] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[var(--text-primary)]">
                      {cloudSyncPreview ? 'iPhone ↔ Web ↔ Android' : 'This Device Only'}
                    </span>
                    <span className="text-[10px] text-[var(--accent)] font-semibold tabular-nums">
                      {cloudSyncPreview ? 'Encrypted' : '0 KB sent'}
                    </span>
                  </div>
                  <ul className="space-y-1.5 border-t border-[var(--border-hairline)] pt-2 text-[11px] text-[var(--text-secondary)]">
                    {(cloudSyncPreview
                      ? [
                          'Real-time encrypted sync across devices',
                          'Voice audio never leaves your device',
                          'Delete cloud copy anytime in 1 tap',
                        ]
                      : [
                          'No email or account required',
                          'Works 100% in airplane mode',
                          'Zero third-party bank credentials',
                        ]
                    ).map((point) => (
                      <li key={point} className="flex items-start gap-1.5">
                        <Check className="w-3 h-3 mt-0.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Local vs Sync Switcher */}
              <div
                role="group"
                aria-label="Storage mode preview"
                className="grid grid-cols-2 border border-[var(--border-strong)] rounded-[2px] bg-[var(--surface-control)]"
              >
                <button
                  type="button"
                  aria-pressed={!cloudSyncPreview}
                  onClick={() => setCloudSyncPreview(false)}
                  className={`h-8 text-[11px] font-medium cursor-pointer transition-colors ${
                    !cloudSyncPreview
                      ? 'bg-[var(--cta-bg)] text-[var(--cta-text)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Local Only
                </button>
                <button
                  type="button"
                  aria-pressed={cloudSyncPreview}
                  onClick={() => setCloudSyncPreview(true)}
                  className={`h-8 text-[11px] font-medium cursor-pointer transition-colors ${
                    cloudSyncPreview
                      ? 'bg-[var(--cta-bg)] text-[var(--cta-text)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Cloud Sync
                </button>
              </div>
            </div>

            {/* Module 3: Portable Backups */}
            <div className="border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[var(--text-primary)]">
                    <Download className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                    <h3 className="text-[15px] font-semibold tracking-[-0.015em]">
                      Portable Backups
                    </h3>
                  </div>
                  <div className="inline-flex border border-[var(--border-strong)] rounded-[2px] bg-[var(--surface-control)]">
                    {(['csv', 'json'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        aria-pressed={backupFormat === fmt}
                        onClick={() => setBackupFormat(fmt)}
                        className={`px-2 py-0.5 text-[10px] font-semibold uppercase cursor-pointer ${
                          backupFormat === fmt
                            ? 'bg-[var(--cta-bg)] text-[var(--cta-text)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mt-2 text-[12px] text-[var(--text-secondary)] leading-relaxed">
                  No lock-in. Export clean CSV spreadsheets or password-encrypted JSON snapshots anytime.
                </p>

                {/* Live Sample File Preview */}
                <div className="mt-4 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface-inset)] p-3 font-mono text-[10px] leading-relaxed text-[var(--text-secondary)] overflow-x-auto">
                  {backupFormat === 'csv' ? (
                    <pre className="m-0 whitespace-pre">
{`date,account,merchant,amount
12-17,Everyday,Fuel,-25.00
12-16,Cash,Bakery,-420000
12-15,Everyday,Payroll,+2800`}
                    </pre>
                  ) : (
                    <pre className="m-0 whitespace-pre">
{`{
  "app": "Pochette",
  "cipher": "AES-256-GCM",
  "accounts": 4
}`}
                    </pre>
                  )}
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => handleSampleExport(backupFormat)}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-8 text-[11px] font-medium rounded-[2px] bg-[var(--cta-bg)] text-[var(--cta-text)] border border-[var(--cta-bg)] cursor-pointer hover:opacity-90 transition-opacity"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {exportToast ?? `Download sample ${backupFormat.toUpperCase()}`}
                  </span>
                </button>
                <div className="flex items-center justify-center gap-2.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => onOpenLegal('privacy')}
                    className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                  <span className="text-[var(--text-muted-one)]" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('terms')}
                    className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
                  >
                    Terms &amp; Conditions
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 08 · Questions (FAQ Accordion) */}
      <section
        id="faq"
        aria-labelledby="faq-heading"
        className="relative z-20 w-full bg-[var(--bg-canvas)] border-t border-[var(--border-hairline)]"
      >
        <div className="max-w-[920px] mx-auto px-6 sm:px-10 py-20 sm:py-28">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
            <div className="md:col-span-4">
              <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums tracking-[0.04em] uppercase">
                08 · Questions
              </span>
              <h2
                id="faq-heading"
                className="mt-2.5 text-[28px] sm:text-[34px] font-normal leading-[1.08] tracking-[-0.03em] text-[var(--text-primary)]"
              >
                Common <span className="text-[var(--accent)]">questions</span>
              </h2>
            </div>

            <div className="md:col-span-8 divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                      className="w-full py-5 text-left flex items-center justify-between gap-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                    >
                      <span className="text-[15px] font-medium text-[var(--text-primary)] tracking-[-0.015em]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-[var(--text-muted-one)] transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen ? (
                      <p className="pb-5 text-[13px] text-[var(--text-secondary)] leading-relaxed max-w-[540px]">
                        {item.a}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </>
  );
};

/* -------------------------------------------------------------------------- */
/*  Finale CTA & Minimal Footer                                               */
/* -------------------------------------------------------------------------- */
export const FinaleAndFooter: React.FC<{
  onOpenApp: () => void;
  onGetApp: () => void;
  onOpenLegal: (doc: 'privacy' | 'terms') => void;
}> = ({ onOpenApp, onGetApp, onOpenLegal }) => {
  return (
    <section className="relative z-20 w-full bg-[var(--bg-canvas)] border-t border-[var(--border-hairline)]">
      <div className="max-w-[920px] mx-auto px-6 sm:px-10 py-20 sm:py-24 flex flex-col items-center text-center">
        <h2 className="text-[30px] sm:text-[42px] font-normal leading-[1.06] tracking-[-0.03em] text-[var(--text-primary)] max-w-[460px] [text-wrap:balance]">
          All your wallets, <span className="text-[var(--accent)]">one Pochette.</span>
        </h2>
        <p className="mt-4 text-[13px] sm:text-[14px] text-[var(--text-secondary)] max-w-[360px] leading-relaxed">
          Start locally in seconds with zero bank credentials required.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onOpenApp}
            className="inline-flex items-center gap-2 px-5 h-10 bg-[var(--cta-bg)] text-[var(--cta-text)] text-[12px] font-medium rounded-[2px] border border-[var(--cta-bg)] cursor-pointer hover:opacity-90 transition-opacity"
          >
            <span>Open App</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onGetApp}
            className="inline-flex items-center gap-1.5 px-4 h-10 bg-[var(--surface-control)] text-[var(--text-primary)] text-[12px] font-medium rounded-[2px] border border-[var(--border-strong)] cursor-pointer hover:bg-[var(--surface-subtle)] transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Get Mobile App</span>
          </button>
        </div>
      </div>

      <footer className="border-t border-[var(--border-hairline)] max-w-[920px] mx-auto px-6 sm:px-10 py-6 flex flex-wrap items-center justify-between gap-4 text-[11px] text-[var(--text-secondary)]">
        <PochetteLockup className="text-[14px]" color="var(--text-primary)" />
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            className="hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            className="hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            Terms &amp; Conditions
          </button>
          <span>© 2026 Pochette</span>
        </div>
      </footer>
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/*  Native <dialog> Modals (Launch Film + Legal Privacy/Terms)                */
/* -------------------------------------------------------------------------- */
export const FilmModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-label="Pochette Launch Film"
      className="fixed inset-0 m-auto w-[92vw] max-w-[840px] bg-[#0B0B0D] text-white p-0 rounded-[4px] border border-white/15 backdrop:bg-black/75 overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <span className="inline-flex items-center gap-2 text-[12px] font-medium">
          <PochetteMark className="w-3.5 h-3.5" color="#FFFFFF" />
          <span>Pochette Launch Film</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close film modal"
          className="p-1 text-white/70 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <video
        src="/assets/pochette-film.mp4"
        poster="/assets/pochette-film-poster.webp"
        controls
        autoPlay
        playsInline
        className="w-full aspect-video bg-black"
      />
    </dialog>
  );
};

const LEGAL_COPY: Record<
  'privacy' | 'terms',
  { title: string; effective: string; sections: readonly { title: string; body: string }[] }
> = {
  privacy: {
    title: 'Privacy Policy',
    effective: 'Effective December 2026',
    sections: [
      {
        title: 'Data on your device',
        body: 'Pochette saves your data on your device, or in your browser on the web. You can track your finances offline without creating an account or connecting a bank.',
      },
      {
        title: 'Advertising and tracking',
        body: 'Pochette does not use advertising or behavioral tracking. We do not sell your financial data or share it for marketing.',
      },
      {
        title: 'App Lock and display privacy',
        body: 'You can lock Pochette with a PIN and use biometrics (Face ID, Touch ID, or Fingerprint) on supported devices. You can also hide balances and omit amounts from notifications.',
      },
      {
        title: 'Smart Capture & Voice',
        body: 'Pochette Voice runs on-device and Smart Capture inspects payment notifications only from apps you explicitly approve, storing pending drafts locally on your device until you review or ignore them.',
      },
      {
        title: 'Optional Cloud Sync & Backups',
        body: 'Cloud Sync is optional. You can export CSV spreadsheets or password-protected backups anytime, or permanently delete your local and cloud records from App Settings.',
      },
    ],
  },
  terms: {
    title: 'Terms & Conditions',
    effective: 'Effective December 2026',
    sections: [
      {
        title: 'Optional paid memberships',
        body: 'Plus and Pro renew monthly or yearly based on the billing period and price shown by your store. Pochette Free has no subscription fee.',
      },
      {
        title: 'Personal Finance Tool — Not Financial Advice',
        body: 'Pochette is a personal bookkeeping, budgeting, and expense-tracking utility. Dashboards, net worth totals, monthly reports, budgets, forecasts, and AI outputs are strictly informational.',
      },
      {
        title: 'Wallets, Balances & Exchange Rates',
        body: 'Pochette does not connect directly to your bank accounts, hold funds, or execute money transfers. You are responsible for verifying your accounts, opening balances, and exchange rates.',
      },
      {
        title: 'Pochette Voice & Smart Capture',
        body: 'Pochette Voice and Smart Capture draft transactions locally for your review. Always confirm amounts, merchants, and wallets before saving to your records.',
      },
    ],
  },
};

const PLAY_STORE_URL =
  import.meta.env.VITE_PLAY_STORE_URL ||
  'https://play.google.com/store/apps/details?id=com.pochette.finance';
const APP_STORE_URL =
  import.meta.env.VITE_APP_STORE_URL ||
  'https://apps.apple.com/app/pochette';

export const GetAppModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [platform, setPlatform] = useState<'ios' | 'android' | 'desktop'>('desktop');

  useEffect(() => {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) {
      setPlatform('ios');
    } else if (/Android/i.test(ua)) {
      setPlatform('android');
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="get-app-title"
      className="fixed inset-0 m-auto w-[92vw] max-w-[440px] bg-[var(--bg-canvas)] text-[var(--text-primary)] p-0 rounded-[4px] border border-[var(--border-strong)] backdrop:bg-black/65 overflow-hidden"
    >
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-2">
          <PochetteMark className="w-4 h-4" color="var(--text-primary)" />
          <h2 id="get-app-title" className="text-[16px] font-medium tracking-[-0.02em]">
            Get Pochette
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close download dialog"
          className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-6 space-y-3">
        <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed mb-4">
          Choose your platform to download Pochette. Offline-first on iOS and Android with zero bank credentials required.
        </p>

        {/* Apple App Store */}
        <a
          href={APP_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`w-full px-4 py-3.5 rounded-[2px] border flex items-center justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] ${
            platform === 'ios'
              ? 'bg-[var(--cta-bg)] text-[var(--cta-text)] border-[var(--cta-bg)]'
              : 'bg-[var(--surface-control)] text-[var(--text-primary)] border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]'
          }`}
        >
          <div className="flex items-center gap-3">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="w-5 h-5 fill-current shrink-0">
              <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.32c.67-.81 1.12-1.94 1-3.07-.96.04-2.13.64-2.82 1.45-.61.71-1.15 1.86-1 2.96 1.07.08 2.16-.54 2.82-1.34Z" />
            </svg>
            <div className="text-left">
              <div className="text-[13px] font-medium leading-tight">App Store</div>
              <div className="text-[11px] opacity-70 mt-0.5">
                {platform === 'ios' ? 'Recommended for your iPhone / iPad' : 'iOS · iPhone & iPad'}
              </div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 shrink-0 opacity-75" aria-hidden="true" />
        </a>

        {/* Google Play Store */}
        <a
          href={PLAY_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`w-full px-4 py-3.5 rounded-[2px] border flex items-center justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] ${
            platform === 'android'
              ? 'bg-[var(--cta-bg)] text-[var(--cta-text)] border-[var(--cta-bg)]'
              : 'bg-[var(--surface-control)] text-[var(--text-primary)] border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]'
          }`}
        >
          <div className="flex items-center gap-3">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="w-5 h-5 fill-current shrink-0">
              <path d="M3.609 1.814 13.792 12 3.61 22.186a1.75 1.75 0 0 1-.61-1.334V3.148c0-.52.23-.99.609-1.334Zm11.24 11.24 2.79 2.79-11.21 6.38 8.42-9.17Zm3.82-2.18 2.41 1.37c.82.47.82 1.65 0 2.12l-2.41 1.37-3.04-2.43 3.04-2.43ZM6.429 1.776l11.21 6.38-2.79 2.79-8.42-9.17Z" />
            </svg>
            <div className="text-left">
              <div className="text-[13px] font-medium leading-tight">Google Play</div>
              <div className="text-[11px] opacity-70 mt-0.5">
                {platform === 'android' ? 'Recommended for your Android device' : 'Android · Phones & Tablets'}
              </div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 shrink-0 opacity-75" aria-hidden="true" />
        </a>

        {/* Web App */}
        <a
          href={APP_DEMO_BASE_URL}
          className="w-full px-4 py-3.5 rounded-[2px] border flex items-center justify-between gap-3 transition-colors bg-[var(--surface-control)] text-[var(--text-primary)] border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
        >
          <div className="flex items-center gap-3">
            <PochetteMark className="w-5 h-5 shrink-0" color="var(--text-primary)" />
            <div className="text-left">
              <div className="text-[13px] font-medium leading-tight">Web App</div>
              <div className="text-[11px] opacity-70 mt-0.5">
                Open Pochette directly in your browser
              </div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 shrink-0 opacity-75" aria-hidden="true" />
        </a>
      </div>
    </dialog>
  );
};

export const LegalModal: React.FC<{
  doc: 'privacy' | 'terms' | null;
  onClose: () => void;
}> = ({ doc, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (doc && !dialog.open) {
      dialog.showModal();
    } else if (!doc && dialog.open) {
      dialog.close();
    }
  }, [doc]);

  if (!doc) return null;
  const content = LEGAL_COPY[doc];

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="legal-modal-title"
      className="fixed inset-0 m-auto w-[92vw] max-w-[600px] max-h-[82vh] bg-[var(--bg-canvas)] text-[var(--text-primary)] p-0 rounded-[4px] border border-[var(--border-strong)] backdrop:bg-black/65 overflow-hidden"
    >
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
        <div>
          <h2 id="legal-modal-title" className="text-[16px] font-medium tracking-[-0.02em]">
            {content.title}
          </h2>
          <p className="text-[11px] text-[var(--text-muted-one)]">{content.effective}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close legal dialog"
          className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="px-6 py-5 overflow-y-auto max-h-[64vh] space-y-5">
        {content.sections.map((sec) => (
          <div key={sec.title}>
            <h3 className="text-[13px] font-medium text-[var(--text-primary)]">{sec.title}</h3>
            <p className="mt-1 text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
              {sec.body}
            </p>
          </div>
        ))}
      </div>
    </dialog>
  );
};
