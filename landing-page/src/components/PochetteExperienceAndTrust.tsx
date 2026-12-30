import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Cloud,
  Columns2,
  Download,
  Eye,
  EyeOff,
  FileBarChart2,
  Lock,
  MessageCircle,
  Mic,
  Minus,
  Moon,
  Play,
  Sun,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import { PochetteLockup, PochetteMark } from './PochetteAppComponents';
import { contactHref, POCHETTE_EMAIL } from '../../../src/constants/contact';

/* -------------------------------------------------------------------------- */
/*  04 · LIVE PRODUCT SANDBOX (#experience)                                   */
/* -------------------------------------------------------------------------- */
type PhoneTheme = 'dark' | 'light';
type PhoneAccentId = 'jade' | 'slate' | 'bronze' | 'graphite';

const APP_DEMO_BASE_URL = (
  import.meta.env.VITE_APP_WEB_URL || '/app/'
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
  const [appReady, setAppReady] = useState(false);
  const [splashRevealed, setSplashRevealed] = useState(false);
  const [phoneTheme, setPhoneTheme] = useState<PhoneTheme>('dark');
  const [accentId, setAccentId] = useState<PhoneAccentId>('jade');

  const isDark = phoneTheme === 'dark';
  const isNestedInIframe = typeof window !== 'undefined' && window.self !== window.top;
  // Keep src stable so toggling theme/accent updates the live app via postMessage instead of reloading the iframe.
  const iframeSrc = `${APP_DEMO_BASE_URL}/?demo=1&theme=dark&accent=jade`;

  useEffect(() => {
    const t = window.setTimeout(() => setSplashRevealed(true), 220);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!iframeLoaded || appReady) return;
    // Fallback in case pochette-demo-ready message is delayed or blocked
    const fallback = window.setTimeout(() => setAppReady(true), 2200);
    return () => window.clearTimeout(fallback);
  }, [iframeLoaded, appReady]);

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
    const pushTheme = () => {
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
    };
    pushTheme();
    const onMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === 'pochette-demo-ready') {
        pushTheme();
        window.setTimeout(() => setAppReady(true), 240);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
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
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="md:col-span-5"
          >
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
          </motion.div>

          {/* Right: Slim Smartphone Frame Running Full 390px Native App Viewport Scaled Cleanly */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.14 }}
            transition={{ duration: 0.58, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="md:col-span-7 flex justify-center"
          >
            <div
              className="rounded-[40px] p-[8px] shadow-2xl border border-black/25 shrink-0"
              style={{
                width: '312px',
                height: '648px',
                maxWidth: '100%',
                background: 'linear-gradient(155deg, #2D2E33 0%, #111215 52%, #202126 100%)',
              }}
            >
              <div
                className="relative w-full h-full rounded-[32px] overflow-hidden"
                style={{ backgroundColor: isDark ? '#09090B' : '#F4F5F7' }}
              >
                {/* Authentic Pochette App Splash Screen until the live app finishes booting */}
                <AnimatePresence>
                  {!appReady ? (
                    <motion.div
                      key="phone-splash"
                      initial={{ opacity: 1 }}
                      exit={{ opacity: 0, scale: 1.02 }}
                      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 z-10 flex items-center justify-center px-6 select-none"
                      style={{
                        backgroundColor: isDark ? '#09090B' : '#F8F9FA',
                        color: isDark ? '#FAFAFA' : '#09090B',
                      }}
                    >
                      <motion.div
                        initial={{ opacity: 0, scale: 0.96 }}
                        animate={{ opacity: [1, 0.78, 1], scale: 1 }}
                        transition={{
                          scale: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
                          opacity: {
                            delay: 0.75,
                            duration: 1.5,
                            repeat: Infinity,
                            ease: 'easeInOut',
                          },
                        }}
                      >
                        <PochetteLockup
                          className="text-[28px]"
                          color={isDark ? '#FAFAFA' : '#09090B'}
                          compact={!splashRevealed}
                        />
                      </motion.div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                {mountIframe && !isNestedInIframe && (
                  <iframe
                    ref={iframeRef}
                    title="Live Pochette App Demo"
                    src={iframeSrc}
                    onLoad={() => setIframeLoaded(true)}
                    allow="clipboard-read; clipboard-write"
                    className="border-0 bg-transparent block"
                    style={{
                      width: '390px',
                      height: '833px',
                      transform: 'scale(0.75897)',
                      transformOrigin: 'top left',
                    }}
                  />
                )}
              </div>
            </div>
          </motion.div>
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
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col md:flex-row md:items-end justify-between gap-6"
        >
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
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.14 }}
          transition={{ duration: 0.58, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="mt-10 relative w-full aspect-video rounded-[6px] overflow-hidden border border-[var(--border-hairline)] bg-[#0A0A0B]"
        >
          {playingInline ? (
            <video
              src="/assets/pochette-film.mp4?v=5dd1eb5"
              poster="/assets/pochette-film-poster.webp?v=5dd1eb5"
              controls
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <>
              <img
                src="/assets/pochette-film-poster.webp?v=5dd1eb5"
                alt="Pochette launch film preview frame"
                width={1920}
                height={1080}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover opacity-55 scale-[1.02]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse 75% 75% at 50% 48%, rgba(8,9,11,0.28) 0%, rgba(5,6,8,0.82) 100%)',
                }}
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
                <PochetteLockup
                  className="text-[32px] sm:text-[46px] drop-shadow-[0_6px_24px_rgba(0,0,0,0.65)]"
                  color="#FAFAFA"
                />
                <p className="text-[12px] sm:text-[13px] text-white/70 tracking-[0.02em]">
                  All your wallets, one Pochette · Official Launch Film
                </p>
                <button
                  type="button"
                  onClick={() => setPlayingInline(true)}
                  aria-label="Play Pochette launch film"
                  className="mt-1 inline-flex items-center gap-2 px-5 h-10 bg-white/12 hover:bg-white/20 backdrop-blur-md text-white text-[12px] font-medium rounded-full border border-white/25 cursor-pointer transition-all hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>Play Launch Film</span>
                </button>
              </div>
            </>
          )}
        </motion.div>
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
    texture: '/assets/hero-cards/leather-espresso.webp',
    face: '#E6D8C8',
    edge: '#FFF6EC',
    iconInk: '#F2E3D2',
    accentInk: '#E6D8C8',
    badgeBg: 'rgba(230, 216, 200, 0.16)',
    monthPrice: '$0',
    yearPrice: '$0',
    yearMonthly: '$0',
    benefits: [
      { title: 'Up to 3 active accounts & wallets', Icon: Wallet },
      { title: 'Budgets, goals, and recurring payments', Icon: Target },
      { title: 'Multi-currency and local JSON backups', Icon: FileBarChart2 },
    ],
  },
  {
    id: 'plus',
    shortLabel: 'Plus',
    title: 'Pochette Plus',
    texture: '/assets/hero-cards/leather-black.webp',
    tint: 'rgba(20, 42, 78, 0.44)',
    face: '#B9C1CE',
    edge: '#EDF1F7',
    iconInk: '#DCE4EF',
    accentInk: '#B9C1CE',
    badgeBg: 'rgba(213, 223, 237, 0.15)',
    monthPrice: '$2.99',
    yearPrice: '$19.99',
    yearMonthly: '$1.67',
    savePct: 44,
    saveAmount: '$15.89',
    benefits: [
      { title: 'Unlimited accounts & wallets', Icon: Wallet },
      { title: 'Cloud sync across devices', Icon: Cloud },
      { title: 'Receipt scanning, reports & CSV export', Icon: FileBarChart2 },
    ],
  },
  {
    id: 'pro',
    shortLabel: 'Pro',
    title: 'Pochette Pro',
    texture: '/assets/hero-cards/leather-black.webp',
    face: '#D4A84E',
    edge: '#F8E3AA',
    iconInk: '#F0D095',
    accentInk: '#D4A84E',
    badgeBg: 'rgba(212, 168, 78, 0.16)',
    monthPrice: '$4.99',
    yearPrice: '$39.99',
    yearMonthly: '$3.33',
    savePct: 33,
    saveAmount: '$19.89',
    benefits: [
      { title: 'Everything in Plus', Icon: Cloud },
      { title: 'Online AI chat & Advisor (15/day)', Icon: MessageCircle },
      { title: 'Smart Capture, Voice & live investment sync', Icon: Mic },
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
  const [plusLifetime, setPlusLifetime] = useState(false);
  const [viewMode, setViewMode] = useState<'cards' | 'compare'>('cards');
  const [comparePair, setComparePair] = useState<'plus_pro' | 'free_plus'>('plus_pro');
  const [compareFocus, setCompareFocus] = useState<0 | 1>(1);
  const [balancesHidden, setBalancesHidden] = useState(false);
  const [appLocked, setAppLocked] = useState(false);
  const [cloudSyncPreview, setCloudSyncPreview] = useState(false);
  const [backupFormat, setBackupFormat] = useState<'csv' | 'json'>('csv');
  const [exportToast, setExportToast] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number>(0);

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<MembershipPlanId, HTMLButtonElement | null>>({
    free: null,
    plus: null,
    pro: null,
  });
  const programmaticScrollRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const scrollEndTimerRef = useRef<number | null>(null);

  const syncClosestPlan = useCallback(() => {
    const container = carouselRef.current;
    if (!container || window.innerWidth >= 768) return;
    const centerX = container.scrollLeft + container.clientWidth / 2;
    let closestId: MembershipPlanId = 'pro';
    let closestDist = Infinity;
    for (const plan of MEMBERSHIP_PLANS) {
      const card = cardRefs.current[plan.id];
      if (!card) continue;
      const cardCenter = card.offsetLeft + card.clientWidth / 2;
      const dist = Math.abs(cardCenter - centerX);
      if (dist < closestDist) {
        closestDist = dist;
        closestId = plan.id;
      }
    }
    setSelectedPlanId((prev) => (prev === closestId ? prev : closestId));
  }, []);

  const scrollToPlan = useCallback((planId: MembershipPlanId, behavior: ScrollBehavior = 'smooth') => {
    const container = carouselRef.current;
    const card = cardRefs.current[planId];
    if (!container || !card) return;
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;

    if (programmaticScrollRef.current !== null) {
      window.clearTimeout(programmaticScrollRef.current);
    }
    programmaticScrollRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = null;
    }, behavior === 'smooth' ? 450 : 60);

    const targetLeft = card.offsetLeft - (container.clientWidth - card.clientWidth) / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior });
  }, []);

  const handleSelectPlan = useCallback(
    (planId: MembershipPlanId) => {
      setSelectedPlanId(planId);
      scrollToPlan(planId, 'smooth');
    },
    [scrollToPlan],
  );

  // Align mobile carousel to the initially selected plan on mount
  useEffect(() => {
    const id = window.requestAnimationFrame(() => scrollToPlan('pro', 'auto'));
    return () => {
      window.cancelAnimationFrame(id);
      if (programmaticScrollRef.current !== null) {
        window.clearTimeout(programmaticScrollRef.current);
      }
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
      if (scrollEndTimerRef.current !== null) {
        window.clearTimeout(scrollEndTimerRef.current);
      }
    };
  }, [scrollToPlan]);

  const handleCarouselScroll = useCallback(() => {
    if (programmaticScrollRef.current !== null) return;
    if (scrollRafRef.current === null) {
      scrollRafRef.current = window.requestAnimationFrame(() => {
        scrollRafRef.current = null;
        syncClosestPlan();
      });
    }
    if (scrollEndTimerRef.current !== null) {
      window.clearTimeout(scrollEndTimerRef.current);
    }
    scrollEndTimerRef.current = window.setTimeout(() => {
      scrollEndTimerRef.current = null;
      syncClosestPlan();
    }, 120);
  }, [syncClosestPlan]);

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
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col md:flex-row md:items-end justify-between gap-6"
          >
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

            {/* Clean Editorial Billing Switcher (Monthly / Yearly) + Compare Toggle */}
            <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
              <div
                role="radiogroup"
                aria-label="Billing period"
                className="inline-flex border border-[var(--border-strong)] rounded-[2px] bg-[var(--surface-control)]"
              >
                {(
                  [
                    { id: 'month', label: 'Monthly' },
                    { id: 'year', label: 'Yearly', badge: 'Save up to 44%' },
                  ] as const
                ).map((opt) => {
                  const active = billing === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setBilling(opt.id);
                        setPlusLifetime(false);
                      }}
                      className="relative px-4 py-1.5 text-[11.5px] font-medium cursor-pointer transition-colors flex items-center gap-1.5"
                      style={{
                        color: active ? 'var(--on-accent)' : 'var(--text-secondary)',
                      }}
                    >
                      {active ? (
                        <motion.span
                          layoutId="landing-billing-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          className="absolute inset-0 bg-[var(--accent)]"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="relative z-10">{opt.label}</span>
                      {'badge' in opt && opt.badge ? (
                        <span
                          className="relative z-10 hidden sm:inline px-1.5 py-0.5 text-[9.5px] font-semibold tabular-nums leading-none rounded-[2px]"
                          style={{
                            backgroundColor: active
                              ? 'rgba(0,0,0,0.22)'
                              : 'color-mix(in srgb, var(--accent) 12%, transparent)',
                            color: active ? 'var(--on-accent)' : 'var(--accent)',
                          }}
                        >
                          {opt.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-pressed={viewMode === 'compare'}
                onClick={() =>
                  setViewMode((prev) => (prev === 'compare' ? 'cards' : 'compare'))
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11.5px] font-medium rounded-[2px] border cursor-pointer transition-colors"
                style={{
                  borderColor: viewMode === 'compare' ? 'var(--accent)' : 'var(--border-strong)',
                  backgroundColor:
                    viewMode === 'compare'
                      ? 'color-mix(in srgb, var(--accent) 12%, transparent)'
                      : 'var(--surface-control)',
                  color: viewMode === 'compare' ? 'var(--accent)' : 'var(--text-primary)',
                }}
              >
                <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{viewMode === 'compare' ? 'View plans' : 'Compare'}</span>
              </button>
            </div>
          </motion.div>

          <AnimatePresence mode="wait">
          {viewMode === 'cards' ? (
          <motion.div
            key="cards-view"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
          {/* 3 Authentic Leather Plan Cards — Horizontal Snap Carousel on Mobile, 3-Col Grid on Desktop */}
          <div
            ref={carouselRef}
            onScroll={handleCarouselScroll}
            className="mt-10 flex md:grid md:grid-cols-3 md:items-stretch gap-3 md:gap-5 overflow-x-auto md:overflow-visible snap-x snap-mandatory overscroll-x-contain -mx-6 px-[8vw] py-3 md:mx-0 md:px-0 md:py-0"
            style={{
              WebkitOverflowScrolling: 'touch',
              scrollSnapType: 'x mandatory',
            }}
          >
            {MEMBERSHIP_PLANS.map((plan, idx) => {
              const isSelected = plan.id === selectedPlanId;
              const isFree = plan.id === 'free';
              const isPlusLifetime = plan.id === 'plus' && plusLifetime;
              const isPlusMonthlyIntro = plan.id === 'plus' && !plusLifetime && billing === 'month';
              const isProAnnualLaunch = plan.id === 'pro' && billing === 'year';
              const isPlusAnnual = plan.id === 'plus' && !plusLifetime && billing === 'year';

              const priceDisplay = isFree
                ? '$0'
                : isPlusLifetime
                  ? '$29.99'
                  : isPlusMonthlyIntro
                    ? '$2.49'
                    : isProAnnualLaunch
                      ? '$29.99'
                      : billing === 'year'
                        ? plan.yearPrice
                        : plan.monthPrice;
              const compareAtDisplay = isPlusLifetime
                ? '$39.99'
                : isPlusMonthlyIntro
                  ? '$2.99'
                  : isProAnnualLaunch
                    ? '$39.99'
                    : isPlusAnnual
                      ? '$35.88'
                      : null;
              const discountPill = isPlusLifetime
                ? '-25%'
                : isPlusMonthlyIntro
                  ? '-17%'
                  : isProAnnualLaunch
                    ? '-25%'
                    : isPlusAnnual
                      ? `-${plan.savePct}%`
                      : null;
              const periodDisplay = isFree
                ? 'forever'
                : isPlusLifetime
                  ? 'once'
                  : isPlusMonthlyIntro
                    ? '/1st mo'
                    : isProAnnualLaunch
                      ? '/1st yr'
                      : billing === 'year'
                        ? '/yr'
                        : '/mo';
              const subline = isFree
                ? 'No subscription fee'
                : isPlusLifetime
                  ? 'Permanent Plus access (first 1,000)'
                  : isPlusMonthlyIntro
                    ? '$2.49 for the first month, then $2.99/month'
                    : isProAnnualLaunch
                      ? 'Then $39.99/yr (first 1,000 subscribers)'
                      : billing === 'year'
                        ? `Just ${plan.yearMonthly}/mo — save ${plan.saveAmount}/yr`
                        : 'Flexible monthly billing';

              return (
                <motion.button
                  key={plan.id}
                  ref={(el) => {
                    cardRefs.current[plan.id] = el;
                  }}
                  type="button"
                  onClick={() => handleSelectPlan(plan.id)}
                  aria-pressed={isSelected}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: idx * 0.06 }}
                  className={`membership-plan-card group relative flex flex-col w-[84vw] max-w-[324px] shrink-0 snap-center snap-always md:w-full md:max-w-none md:h-full text-left rounded-[16px] overflow-hidden cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--text-primary)] ${
                    isSelected
                      ? 'scale-100 md:scale-[1.01] opacity-100 shadow-2xl'
                      : 'scale-[0.94] md:scale-100 opacity-55 md:opacity-85 hover:opacity-100'
                  }`}
                  style={
                    {
                      '--plan-face': plan.face,
                      '--plan-shadow': isSelected
                        ? `0 22px 40px -14px rgba(0,0,0,0.45), 0 0 0 1.5px ${plan.face}`
                        : '0 14px 28px -14px rgba(0,0,0,0.32), 0 0 0 1px rgba(255,255,255,0.12)',
                    } as React.CSSProperties
                  }
                >
                  {/* Real Leather Texture Background */}
                  <img
                    src={plan.texture}
                    alt=""
                    aria-hidden="true"
                    width={720}
                    height={480}
                    loading="lazy"
                    decoding="async"
                    className="membership-plan-texture pointer-events-none absolute inset-0 w-full h-full object-cover"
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

                  {/* Soft Top-Edge Specular Glow on Hover */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                    style={{
                      background: `radial-gradient(120% 70% at 18% 0%, ${plan.face}26 0%, transparent 62%)`,
                    }}
                  />

                  {/* Diagonal Specular Leather Sheen Sweep on Hover */}
                  <div
                    aria-hidden="true"
                    className="membership-plan-sheen pointer-events-none absolute inset-y-0 left-0 w-2/3"
                    style={{
                      background:
                        'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.14) 48%, rgba(255,255,255,0.03) 70%, transparent 100%)',
                    }}
                  />

                  {/* Subtle Stitched Inner Frame */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-[7px] rounded-[11px] border border-dashed opacity-75 transition-opacity duration-300 group-hover:opacity-100"
                    style={{ borderColor: `${plan.face}48` }}
                  />

                  {/* Card Content */}
                  <div className="relative z-10 px-5 py-6 min-h-[296px] flex-1 h-full flex flex-col text-white">
                    <div className="flex flex-col">
                      <div className="flex items-center justify-between gap-3 h-8">
                        <div className="membership-plan-mark">
                          <EmbossedLeatherMark
                            planId={plan.id}
                            face={plan.face}
                            edge={plan.edge}
                          />
                        </div>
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
                        className="mt-3.5 text-[13px] font-semibold tracking-[0.01em]"
                        style={{ color: plan.edge }}
                      >
                        {isPlusLifetime ? 'Pochette Plus Lifetime' : plan.title}
                      </div>

                      <div className="mt-1.5 h-[78px] flex flex-col justify-start">
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.div
                            key={`${priceDisplay}-${periodDisplay}-${subline}`}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                            className="flex flex-col justify-start"
                          >
                            <div className="flex items-center flex-nowrap gap-1 min-h-[36px] min-w-0">
                              {compareAtDisplay ? (
                                <span className="text-[13.5px] font-medium line-through text-white/55 tabular-nums leading-none whitespace-nowrap">
                                  {compareAtDisplay}
                                </span>
                              ) : null}
                              <div className="flex items-baseline gap-0.5 whitespace-nowrap">
                                <span className="text-[29px] font-bold tracking-[-0.03em] tabular-nums leading-none text-white">
                                  {priceDisplay}
                                </span>
                                <span className="text-[11px] text-white/75">{periodDisplay}</span>
                              </div>
                              {discountPill ? (
                                <span
                                  className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums whitespace-nowrap shrink-0"
                                  style={{
                                    backgroundColor: 'rgba(0, 0, 0, 0.34)',
                                    color: plan.edge,
                                    border: '1px solid rgba(255, 255, 255, 0.28)',
                                  }}
                                >
                                  {discountPill}
                                </span>
                              ) : null}
                            </div>

                            <div className="mt-1.5 text-[11px] leading-[1.4] text-white/75 tabular-nums">
                              {subline}
                            </div>
                          </motion.div>
                        </AnimatePresence>
                      </div>
                    </div>

                    {/* Real App Benefits with Icons */}
                    <ul className="mt-3 flex-1 space-y-2 border-t border-white/15 pt-3.5 text-[12px] text-white/90">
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

          {/* Mobile Carousel Pagination Dots & Swipe Hint */}
          <div className="mt-3 flex md:hidden flex-col items-center gap-2">
            <div className="flex items-center gap-2" role="tablist" aria-label="Membership tiers">
              {MEMBERSHIP_PLANS.map((p) => {
                const active = p.id === selectedPlanId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`View ${p.title}`}
                    onClick={() => handleSelectPlan(p.id)}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                      active ? 'w-6 bg-[var(--accent)]' : 'w-1.5 bg-[var(--border-strong)]'
                    }`}
                  />
                );
              })}
            </div>
            <span className="text-[10.5px] text-[var(--text-muted-one)]">
              Swipe left or right to compare plans
            </span>
          </div>

          {/* Clean Editorial Billing Strip & CTA below the 3 Leather Cards */}
          <div className="mt-9 max-w-[560px] mx-auto space-y-4">
            {selectedPlan.id === 'plus' ? (
              <div
                role="radiogroup"
                aria-label="Plus billing options"
                className="grid grid-cols-3 gap-2.5"
              >
                {(
                  [
                    {
                      id: 'month',
                      label: 'Monthly',
                      old: '$2.99',
                      price: '$2.49',
                      suffix: '/1st mo',
                      badge: '-17%',
                      sub: 'Then $2.99/mo',
                    },
                    {
                      id: 'year',
                      label: 'Yearly',
                      old: '$35.88',
                      price: '$19.99',
                      suffix: '/yr',
                      badge: '-44%',
                      sub: 'Just $1.67/mo',
                    },
                    {
                      id: 'lifetime',
                      label: 'Lifetime',
                      old: '$39.99',
                      price: '$29.99',
                      suffix: '',
                      badge: '-25%',
                      sub: 'First 1,000',
                    },
                  ] as const
                ).map((opt) => {
                  const active =
                    opt.id === 'lifetime'
                      ? plusLifetime
                      : !plusLifetime && billing === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        if (opt.id === 'lifetime') {
                          setPlusLifetime(true);
                        } else {
                          setPlusLifetime(false);
                          setBilling(opt.id);
                        }
                      }}
                      className={`p-3 rounded-[4px] border text-left cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--surface-control)] border-[var(--accent)]'
                          : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                          {opt.label}
                        </span>
                        <span
                          className="px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums rounded-[2px]"
                          style={{
                            backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                            color: 'var(--accent)',
                          }}
                        >
                          {opt.badge}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-baseline gap-1 flex-wrap tabular-nums">
                        <span className="text-[10.5px] line-through text-[var(--text-muted-one)]">
                          {opt.old}
                        </span>
                        <span className="text-[14px] font-bold text-[var(--text-primary)]">
                          {opt.price}
                          <span className="text-[10px] font-normal text-[var(--text-secondary)]">
                            {opt.suffix}
                          </span>
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-[var(--text-secondary)] truncate">
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : selectedPlan.id === 'pro' ? (
              <div
                role="radiogroup"
                aria-label="Pro billing options"
                className="grid grid-cols-2 gap-2.5"
              >
                {(
                  [
                    {
                      id: 'month',
                      label: 'Monthly',
                      old: null,
                      price: '$4.99',
                      suffix: '/mo',
                      badge: null,
                      sub: 'Flexible monthly',
                    },
                    {
                      id: 'year',
                      label: 'Yearly',
                      old: '$39.99',
                      price: '$29.99',
                      suffix: '/1st yr',
                      badge: '-25%',
                      sub: 'Then $39.99/yr (first 1,000)',
                    },
                  ] as const
                ).map((opt) => {
                  const active = billing === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setBilling(opt.id)}
                      className={`p-3 rounded-[4px] border text-left cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--surface-control)] border-[var(--accent)]'
                          : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                          {opt.label}
                        </span>
                        {opt.badge ? (
                          <span
                            className="px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums rounded-[2px]"
                            style={{
                              backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                              color: 'var(--accent)',
                            }}
                          >
                            {opt.badge}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                        {opt.old ? (
                          <span className="text-[11px] line-through text-[var(--text-muted-one)]">
                            {opt.old}
                          </span>
                        ) : null}
                        <span className="text-[15px] font-bold text-[var(--text-primary)]">
                          {opt.price}
                          <span className="text-[10.5px] font-normal text-[var(--text-secondary)]">
                            {opt.suffix}
                          </span>
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-[var(--text-secondary)]">
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onGetApp}
                className="w-full sm:w-auto sm:flex-1 h-11 shrink-0 px-5 inline-flex items-center justify-center bg-[var(--cta-bg)] text-[var(--cta-text)] text-[12.5px] font-medium rounded-[2px] border border-[var(--cta-bg)] cursor-pointer hover:opacity-90 transition-opacity"
              >
                {selectedPlan.id === 'free'
                  ? 'Start with Pochette Free'
                  : selectedPlan.id === 'plus' && plusLifetime
                    ? 'Plus Lifetime — Coming soon'
                    : `Get ${selectedPlan.title}`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setComparePair(selectedPlan.id === 'free' ? 'free_plus' : 'plus_pro');
                  setCompareFocus(selectedPlan.id === 'plus' ? 0 : 1);
                  setViewMode('compare');
                }}
                className="sm:w-auto px-5 h-11 bg-[var(--surface-control)] text-[var(--text-primary)] text-[12.5px] font-medium rounded-[2px] border border-[var(--border-strong)] cursor-pointer hover:border-[var(--accent)] transition-colors inline-flex items-center justify-center gap-2"
              >
                <Columns2 className="w-4 h-4" aria-hidden="true" />
                <span>Compare plans</span>
              </button>
            </div>

            <p className="text-center text-[11px] text-[var(--text-muted-one)] leading-relaxed">
              {selectedPlan.id === 'free'
                ? 'Pochette Free is $0 forever with up to 3 active wallets, budgets, savings goals, multi-currency, and local encrypted backups.'
                : selectedPlan.id === 'plus' && plusLifetime
                  ? 'One-time permanent Plus access (Pro features billed separately). USD reference pricing; purchases coming soon.'
                  : selectedPlan.id === 'plus' && billing === 'month'
                    ? '$2.49 for the first month, then $2.99/month for eligible new monthly subscribers (USD reference). Auto-renews; purchases coming soon.'
                    : selectedPlan.id === 'pro'
                      ? 'Pro includes 15 Cloud AI requests/day (USD reference). Localized store checkout opens when billing launches.'
                      : '$19.99/year (USD reference). Cancel anytime once App Store or Google Play billing launches.'}
            </p>
          </div>

          {/* Editorial Referral Band */}
          <div className="mt-12 pt-9 border-t border-[var(--border-hairline)] flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-[460px] space-y-2">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--accent)]">
                Referrals
              </span>
              <h3 className="text-[20px] sm:text-[22px] font-normal tracking-[-0.025em] leading-[1.2] text-[var(--text-primary)]">
                You both unlock <span className="text-[var(--accent)]">14 days of Plus</span> free.
              </h3>
              <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                Share your personal link. When a friend sets up their first wallet, you both unlock 14 days of Plus with no card required — plus 1 free month when they upgrade.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6 sm:gap-8">
              <div className="flex items-center gap-6 tabular-nums">
                <div>
                  <div className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] leading-none">
                    14 days
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--text-muted-one)]">
                    Plus for both
                  </div>
                </div>
                <div className="h-7 w-px bg-[var(--border-hairline)]" aria-hidden="true" />
                <div>
                  <div className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] leading-none">
                    Up to 6 mo
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--text-muted-one)]">
                    Yearly upgrade bonus
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onGetApp}
                className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-[2px] bg-[var(--cta-bg)] text-[var(--cta-text)] border border-[var(--cta-bg)] text-[12px] font-medium hover:opacity-90 cursor-pointer transition-opacity whitespace-nowrap"
              >
                <span>Invite now</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
          </motion.div>
          ) : (
          /* Animated Side-by-Side Plan Comparison View */
          <motion.div
            key="compare-view"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="mt-10 max-w-[760px] mx-auto"
          >
            <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
              <div
                role="tablist"
                aria-label="Compare plan pair"
                className="inline-flex border border-[var(--border-strong)] rounded-[2px] bg-[var(--surface-control)]"
              >
                {(
                  [
                    { id: 'plus_pro', label: 'Plus vs Pro' },
                    { id: 'free_plus', label: 'Free vs Plus' },
                  ] as const
                ).map((tab) => {
                  const active = comparePair === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setComparePair(tab.id);
                        setCompareFocus(1);
                      }}
                      className="relative px-4 py-1.5 text-[11.5px] font-medium cursor-pointer transition-colors"
                      style={{ color: active ? 'var(--on-accent)' : 'var(--text-secondary)' }}
                    >
                      {active ? (
                        <motion.span
                          layoutId="compare-pair-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          className="absolute inset-0 bg-[var(--accent)]"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <span className="text-[11px] text-[var(--text-muted-one)]">
                Select a column to highlight features
              </span>
            </div>

            {(() => {
              const leftId: MembershipPlanId = comparePair === 'free_plus' ? 'free' : 'plus';
              const rightId: MembershipPlanId = comparePair === 'free_plus' ? 'plus' : 'pro';
              const focusedPlanId = compareFocus === 0 ? leftId : rightId;
              const compareMeta = (id: MembershipPlanId) => {
                if (id === 'free') {
                  return { title: 'Free', cta: 'Start with Free', price: '$0', suffix: 'forever', old: null, badge: null };
                }
                if (id === 'plus') {
                  if (plusLifetime) {
                    return { title: 'Plus Lifetime', cta: 'Plus Lifetime — Coming soon', price: '$29.99', suffix: 'one-time', old: '$39.99', badge: '-25%' };
                  }
                  if (billing === 'month') {
                    return { title: 'Plus', cta: 'Get Pochette Plus', price: '$2.49', suffix: '/1st mo', old: '$2.99', badge: '-17%' };
                  }
                  return { title: 'Plus', cta: 'Get Pochette Plus', price: '$19.99', suffix: '/yr', old: '$35.88', badge: '-44%' };
                }
                if (billing === 'month') {
                  return { title: 'Pro', cta: 'Get Pochette Pro', price: '$4.99', suffix: '/mo', old: null, badge: null };
                }
                return { title: 'Pro', cta: 'Get Pochette Pro', price: '$29.99', suffix: '/1st yr', old: '$39.99', badge: '-25%' };
              };
              const left = compareMeta(leftId);
              const right = compareMeta(rightId);
              const focusedMeta = compareFocus === 0 ? left : right;
              const groups: {
                group: string;
                rows: { label: string; values: Record<MembershipPlanId, string | boolean> }[];
              }[] = [
                {
                  group: 'Core',
                  rows: [
                    { label: 'Active wallets', values: { free: 'Up to 3', plus: 'Unlimited', pro: 'Unlimited' } },
                    { label: 'Manual tracking, budgets & goals', values: { free: true, plus: true, pro: true } },
                    { label: 'Multi-currency & local backups', values: { free: true, plus: true, pro: true } },
                  ],
                },
                {
                  group: 'Sync & Export',
                  rows: [
                    { label: 'Cloud sync across devices', values: { free: false, plus: true, pro: true } },
                    { label: 'Receipt scanning', values: { free: false, plus: true, pro: true } },
                    { label: 'Monthly reports & CSV export', values: { free: false, plus: true, pro: true } },
                  ],
                },
                {
                  group: 'AI & Automation',
                  rows: [
                    { label: 'Online AI chat & Advisor (15/day)', values: { free: false, plus: false, pro: true } },
                    { label: 'Smart Capture & Pochette Voice', values: { free: false, plus: false, pro: true } },
                    { label: 'Live investment sync', values: { free: false, plus: false, pro: true } },
                  ],
                },
              ];

              return (
                <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--surface-control)] overflow-hidden">
                  {/* Header Grid with Animated Sliding Spotlight — Static Title, Animated Column Headers */}
                  <div className="grid grid-cols-[1.35fr_1fr_1fr] gap-2 sm:gap-4 items-stretch p-4 sm:p-5 pb-3 border-b border-[var(--border-hairline)]">
                    <div className="flex items-end pb-1">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--text-muted-one)]">
                        Included
                      </span>
                    </div>

                    {[
                      { meta: left, idx: 0 as const, id: leftId },
                      { meta: right, idx: 1 as const, id: rightId },
                    ].map(({ meta, idx, id }) => {
                      const focused = compareFocus === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setCompareFocus(idx);
                            setSelectedPlanId(id);
                          }}
                          className="relative rounded-[4px] px-2 py-2.5 text-center cursor-pointer transition-colors"
                        >
                          {focused ? (
                            <motion.span
                              layoutId="compare-spotlight"
                              transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                              className="absolute inset-0 rounded-[4px] border"
                              style={{
                                borderColor: 'var(--accent)',
                                backgroundColor: 'color-mix(in srgb, var(--accent) 10%, transparent)',
                              }}
                              aria-hidden="true"
                            />
                          ) : null}
                          <AnimatePresence mode="wait" initial={false}>
                            <motion.div
                              key={`${id}-${billing}-${id === 'plus' ? plusLifetime : false}`}
                              initial={{ opacity: 0, y: 5 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -5 }}
                              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                              className="relative z-10 flex flex-col items-center gap-0.5"
                            >
                              <span
                                className="text-[13px] font-semibold"
                                style={{
                                  color: focused ? 'var(--accent)' : 'var(--text-primary)',
                                }}
                              >
                                {meta.title}
                              </span>
                              <div className="flex items-baseline justify-center gap-1 tabular-nums whitespace-nowrap">
                                <span className="text-[19px] font-bold text-[var(--text-primary)] leading-tight">
                                  {meta.price}
                                </span>
                                <span className="text-[10.5px] text-[var(--text-secondary)]">
                                  {meta.suffix}
                                </span>
                              </div>
                              <div className="flex items-center justify-center gap-1.5 min-h-[16px]">
                                {meta.old ? (
                                  <span className="text-[10.5px] line-through text-[var(--text-muted-one)] tabular-nums">
                                    {meta.old}
                                  </span>
                                ) : null}
                                {meta.badge ? (
                                  <span
                                    className="px-1.5 py-0.5 rounded-[2px] text-[9.5px] font-bold tabular-nums leading-none"
                                    style={{
                                      backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                                      color: 'var(--accent)',
                                    }}
                                  >
                                    {meta.badge}
                                  </span>
                                ) : null}
                              </div>
                            </motion.div>
                          </AnimatePresence>
                        </button>
                      );
                    })}
                  </div>

                  {/* Grouped Feature Rows — Titles stay static; only changing values animate */}
                  <div className="px-4 sm:px-5 pb-2">
                    {groups.map((section, gIdx) => (
                      <div key={section.group} className={gIdx > 0 ? 'pt-3' : 'pt-2'}>
                        <div className="grid grid-cols-[1.35fr_1fr_1fr] gap-2 sm:gap-4 pb-1">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted-one)]">
                            {section.group}
                          </span>
                          <span />
                          <span />
                        </div>
                        <div className="divide-y divide-[var(--border-hairline)]">
                          {section.rows.map((row) => (
                            <div
                              key={row.label}
                              className="grid grid-cols-[1.35fr_1fr_1fr] gap-2 sm:gap-4 items-center py-2.5"
                            >
                              <span className="text-[12.5px] text-[var(--text-secondary)]">
                                {row.label}
                              </span>
                              {[leftId, rightId].map((colId, idx) => {
                                const val = row.values[colId];
                                const focused = compareFocus === idx;
                                return (
                                  <div
                                    key={idx}
                                    onClick={() => {
                                      setCompareFocus(idx as 0 | 1);
                                      setSelectedPlanId(colId);
                                    }}
                                    className="flex items-center justify-center py-1 min-h-[28px] rounded-[3px] cursor-pointer transition-colors"
                                    style={{
                                      backgroundColor: focused
                                        ? 'color-mix(in srgb, var(--accent) 7%, transparent)'
                                        : 'transparent',
                                    }}
                                  >
                                    <AnimatePresence mode="wait" initial={false}>
                                      <motion.div
                                        key={String(val)}
                                        initial={{ opacity: 0, scale: 0.84, y: 3 }}
                                        animate={{ opacity: 1, scale: 1, y: 0 }}
                                        exit={{ opacity: 0, scale: 0.84, y: -3 }}
                                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                                        className="flex items-center justify-center"
                                      >
                                        {typeof val === 'string' ? (
                                          <span
                                            className="text-[12px] font-semibold tabular-nums"
                                            style={{
                                              color: focused ? 'var(--accent)' : 'var(--text-primary)',
                                            }}
                                          >
                                            {val}
                                          </span>
                                        ) : val ? (
                                          <span
                                            className="inline-flex items-center justify-center w-5 h-5 rounded-full"
                                            style={{
                                              backgroundColor: focused
                                                ? 'color-mix(in srgb, var(--accent) 16%, transparent)'
                                                : 'var(--surface-subtle)',
                                              color: focused ? 'var(--accent)' : 'var(--text-primary)',
                                            }}
                                          >
                                            <Check className="w-3 h-3" strokeWidth={2.6} />
                                          </span>
                                        ) : (
                                          <Minus className="w-3.5 h-3.5 text-[var(--text-muted-one)]" />
                                        )}
                                      </motion.div>
                                    </AnimatePresence>
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="px-4 sm:px-5 py-4 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex flex-col sm:flex-row items-center justify-between gap-3">
                    <span className="text-[11px] text-[var(--text-muted-one)]">
                      {focusedPlanId === 'free'
                        ? 'No credit card required. Upgrade anytime.'
                        : 'USD reference pricing. Store checkout opens once billing launches.'}
                    </span>
                    <button
                      type="button"
                      onClick={onGetApp}
                      className="w-full sm:w-auto px-5 h-10 bg-[var(--cta-bg)] text-[var(--cta-text)] text-[12px] font-medium rounded-[2px] cursor-pointer hover:opacity-90 transition-opacity whitespace-nowrap"
                    >
                      {focusedMeta.cta}
                    </button>
                  </div>
                </div>
              );
            })()}
          </motion.div>
          )}
          </AnimatePresence>
        </div>
      </section>

      {/* 07 · Privacy & Ownership — Interactive Privacy Architecture */}
      <section
        id="privacy"
        aria-labelledby="privacy-heading"
        className="relative z-20 w-full bg-[var(--bg-canvas)] border-t border-[var(--border-hairline)]"
      >
        <div className="max-w-[920px] mx-auto px-6 sm:px-10 py-20 sm:py-28">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col md:flex-row md:items-end justify-between gap-6"
          >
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
          </motion.div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Module 1: On-device Lock & Mask */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.46, delay: 0, ease: [0.22, 1, 0.36, 1] }}
              className="border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-6 flex flex-col justify-between gap-5"
            >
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
                  <AnimatePresence>
                    {appLocked ? (
                      <motion.div
                        key="privacy-lock-overlay"
                        initial={{ opacity: 0, scale: 0.94 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0 bg-[var(--bg-canvas)]/78 backdrop-blur-[4px] flex flex-col items-center justify-center gap-2 text-center p-3"
                      >
                        <motion.span
                          initial={{ scale: 0.75, rotate: -10 }}
                          animate={{ scale: 1, rotate: 0 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                          className="inline-flex"
                        >
                          <Lock className="w-4 h-4 text-[var(--text-primary)]" aria-hidden="true" />
                        </motion.span>
                        <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                          Locked with Face ID
                        </span>
                        <button
                          type="button"
                          onClick={() => setAppLocked(false)}
                          className="px-2.5 py-1 text-[10px] font-medium rounded-[2px] bg-[var(--cta-bg)] text-[var(--cta-text)] cursor-pointer hover:opacity-90 transition-opacity"
                        >
                          Tap to unlock
                        </button>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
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
            </motion.div>

            {/* Module 2: Optional Cloud Sync */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.46, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-6 flex flex-col justify-between gap-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[var(--text-primary)]">
                    <Cloud className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                    <h3 className="text-[15px] font-semibold tracking-[-0.015em]">
                      Optional Cloud Sync
                    </h3>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[10px] font-medium px-2 py-0.5 rounded-[2px] border transition-colors ${
                      cloudSyncPreview
                        ? 'border-[var(--accent)] text-[var(--accent)]'
                        : 'border-[var(--border-hairline)] text-[var(--text-muted-one)]'
                    }`}
                  >
                    {cloudSyncPreview ? (
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" aria-hidden="true" />
                    ) : null}
                    {cloudSyncPreview ? 'Sync On' : 'Offline'}
                  </span>
                </div>
                <p className="mt-2 text-[12px] text-[var(--text-secondary)] leading-relaxed">
                  Start with zero account. Mirror across iOS, Android, and Web only if you turn sync on.
                </p>

                {/* Live Architecture State Box */}
                <div className="mt-4 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--surface-inset)] p-3.5 overflow-hidden">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={cloudSyncPreview ? 'sync' : 'local'}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-2.5"
                    >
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
                    </motion.div>
                  </AnimatePresence>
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
            </motion.div>

            {/* Module 3: Portable Backups */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.46, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-6 flex flex-col justify-between gap-5"
            >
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
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.pre
                      key={backupFormat}
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -5 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="m-0 whitespace-pre"
                    >
                      {backupFormat === 'csv'
                        ? `date,account,merchant,amount\n12-17,Everyday,Fuel,-25.00\n12-16,Cash,Bakery,-420000\n12-15,Everyday,Payroll,+2800`
                        : `{\n  "app": "Pochette",\n  "cipher": "AES-256-GCM",\n  "accounts": 4\n}`}
                    </motion.pre>
                  </AnimatePresence>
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
            </motion.div>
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
                    <AnimatePresence initial={false}>
                      {isOpen ? (
                        <motion.div
                          key="faq-body"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          <p className="pb-5 text-[13px] text-[var(--text-secondary)] leading-relaxed max-w-[540px]">
                            {item.a}
                          </p>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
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
          Start tracking <span className="text-[var(--accent)]">today.</span>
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

      <footer className="border-t border-[var(--border-hairline)] max-w-[920px] mx-auto px-6 sm:px-10 py-8 sm:py-6 flex flex-col sm:flex-row items-center justify-center sm:justify-between text-center sm:text-left gap-3.5 sm:gap-4 text-[11px] text-[var(--text-secondary)]">
        <PochetteLockup className="text-[15px] sm:text-[14px]" color="var(--text-primary)" />
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <a href={contactHref('support', 'Pochette support')} className="hover:text-[var(--text-primary)] transition-colors">Support</a>
          <a href={contactHref('hello', 'Pochette general inquiry')} className="hover:text-[var(--text-primary)] transition-colors">Contact</a>
          <a href={contactHref('security', 'Pochette security report')} className="hover:text-[var(--text-primary)] transition-colors">Report a security issue</a>
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            className="hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            Privacy Policy
          </button>
          <span className="sm:hidden opacity-40" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            className="hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            Terms &amp; Conditions
          </button>
          <span className="sm:hidden opacity-40" aria-hidden="true">·</span>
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
        src="/assets/pochette-film.mp4?v=5dd1eb5"
        poster="/assets/pochette-film-poster.webp?v=5dd1eb5"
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
  const address = doc === 'privacy' ? 'privacy' : 'support';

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
        <div>
          <h3 className="text-[13px] font-medium text-[var(--text-primary)]">
            {doc === 'privacy' ? 'Privacy and data requests' : 'Questions about these terms'}
          </h3>
          <p className="mt-1 text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
            {doc === 'privacy' && 'For privacy questions, data access, or account deletion, email '}
            <a className="underline underline-offset-2" href={contactHref(address, doc === 'privacy' ? 'Pochette privacy and data request' : 'Pochette terms question')}>
              {POCHETTE_EMAIL[address]}
            </a>
          </p>
        </div>
      </div>
    </dialog>
  );
};
