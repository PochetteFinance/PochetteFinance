import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Cloud,
  Download,
  Eye,
  EyeOff,
  Lock,
  Moon,
  Play,
  Plus,
  Sun,
  X,
} from './Icons.web';
import { LEGAL_EFFECTIVE_DATE, PRIVACY_SECTIONS, TERMS_SECTIONS } from '@/constants/legal';
import { PochetteLockup } from './PochetteAssets.web';

/* ==========================================================================
   LIVE INTERACTIVE APP STAGE — PHONE-SCOPED THEME & ACCENT (#experience)
   ========================================================================== */

const ACCENT_OPTIONS: readonly {
  id: 'jade' | 'slate' | 'bronze' | 'graphite';
  label: string;
  color: string;
}[] = [
  { id: 'jade', label: 'Jade', color: '#34c796' },
  { id: 'slate', label: 'Slate', color: '#5e9eff' },
  { id: 'bronze', label: 'Bronze', color: '#d4a15e' },
  { id: 'graphite', label: 'Graphite', color: '#a1a1aa' },
];

export function ExperienceSection({ onOpenApp }: { onOpenApp: () => void }) {
  const sectionRef = useRef<HTMLElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [mountIframe, setMountIframe] = useState(false);
  const [phoneTheme, setPhoneTheme] = useState<'dark' | 'light'>('dark');
  const [phoneAccent, setPhoneAccent] = useState<'jade' | 'slate' | 'bronze' | 'graphite'>('jade');
  const [iframeSrc] = useState(() => `/?demo=1&theme=dark&accent=jade`);

  const isPhoneDark = phoneTheme === 'dark';

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setMountIframe(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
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
    win.postMessage(
      { type: 'pochette-demo-theme', theme: phoneTheme, accent: phoneAccent },
      window.location.origin,
    );
  }, [phoneTheme, phoneAccent, mountIframe]);

  return (
    <section
      ref={sectionRef}
      id="experience"
      className="fx-section fx-section--border-top"
      aria-labelledby="pl-experience-heading"
    >
      <div className="pl-container">
        <div className="fx-exp-grid">
          {/* Left: Editorial Controls (strictly scoped to the phone preview) */}
          <div className="fx-exp-copy">
            <span className="fx-kicker">04 · Live Product Sandbox</span>
            <h2 id="pl-experience-heading" className="fx-h2">
              Your pocket,
              <br />
              in full motion.
            </h2>
            <p className="fx-section-lead">
              This is the real Pochette application running in an isolated local sandbox. Tap tabs,
              scrub charts, and switch themes — nothing touches your personal data.
            </p>

            {/* Phone-only Theme & Accent Studio Controls */}
            <div className="fx-exp-controls">
              <div className="fx-control-block">
                <span className="fx-control-label">Device Appearance</span>
                <div className="fx-seg-control" role="group" aria-label="Phone theme">
                  <button
                    type="button"
                    className={`fx-seg-btn ${isPhoneDark ? 'fx-seg-btn--active' : ''}`}
                    aria-pressed={isPhoneDark}
                    onClick={() => setPhoneTheme('dark')}
                  >
                    <Moon size={14} />
                    <span>Obsidian Dark</span>
                  </button>
                  <button
                    type="button"
                    className={`fx-seg-btn ${!isPhoneDark ? 'fx-seg-btn--active' : ''}`}
                    aria-pressed={!isPhoneDark}
                    onClick={() => setPhoneTheme('light')}
                  >
                    <Sun size={14} />
                    <span>Porcelain Light</span>
                  </button>
                </div>
              </div>

              <div className="fx-control-block">
                <span className="fx-control-label">Signature Accent</span>
                <div className="fx-accent-row" role="group" aria-label="Phone accent color">
                  {ACCENT_OPTIONS.map((opt) => {
                    const active = phoneAccent === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`fx-accent-chip ${active ? 'fx-accent-chip--active' : ''}`}
                        aria-pressed={active}
                        onClick={() => setPhoneAccent(opt.id)}
                      >
                        <span
                          className="fx-accent-dot"
                          style={{ background: opt.color }}
                          aria-hidden="true"
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="fx-exp-cta">
              <button type="button" className="pl-btn-primary" onClick={onOpenApp}>
                <span>Launch full web app</span>
                <ArrowRight size={16} />
              </button>
              <span className="fx-exp-note">iOS · Android · Web</span>
            </div>
          </div>

          {/* Right: 400px Titanium iPhone Running Live Pochette App */}
          <div className="fx-exp-stage">
            <div className="fx-phone-frame">
              <div className="fx-phone-notch" aria-hidden="true" />
              <div className="fx-phone-screen">
                {mountIframe ? (
                  <iframe
                    ref={iframeRef}
                    src={iframeSrc}
                    title="Interactive Pochette application preview"
                    className="fx-phone-iframe"
                    onLoad={() => {
                      iframeRef.current?.contentWindow?.postMessage(
                        { type: 'pochette-demo-theme', theme: phoneTheme, accent: phoneAccent },
                        window.location.origin,
                      );
                    }}
                  />
                ) : (
                  <div className="fx-phone-placeholder">
                    <PochetteLockup size={24} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ==========================================================================
   OFFICIAL LAUNCH FILM — CINEMATIC WIDESCREEN CHAPTER
   ========================================================================== */

export function LaunchFilmSection() {
  const [playing, setPlaying] = useState(false);

  return (
    <section id="film" className="fx-film-band" aria-labelledby="pl-film-heading">
      <div className="pl-container">
        <div className="fx-film-grid">
          <div className="fx-film-copy">
            <span className="fx-kicker">05 · Launch Film</span>
            <h2 id="pl-film-heading" className="fx-h2">
              Meet Pochette.
            </h2>
            <p className="fx-section-lead">
              Forty-five seconds of stitched black leather, brushed titanium cards, and calm
              personal finance — scored in studio sound without clutter.
            </p>
            {!playing ? (
              <button
                type="button"
                className="pl-btn-primary"
                onClick={() => setPlaying(true)}
              >
                <Play size={14} fill="currentColor" />
                <span>Play launch film</span>
              </button>
            ) : null}
          </div>

          <div className="fx-film-player-wrap">
            {playing ? (
              <video
                className="fx-film-video"
                src="/landing/pochette-film.mp4"
                poster="/landing/pochette-film-poster.webp"
                controls
                autoPlay
                playsInline
                preload="metadata"
              />
            ) : (
              <button
                type="button"
                className="fx-film-poster-btn"
                aria-label="Play Pochette official launch film"
                onClick={() => setPlaying(true)}
              >
                <img
                  src="/landing/pochette-film-poster.webp"
                  alt="Pochette launch film poster"
                  loading="lazy"
                  className="fx-film-poster-img"
                />
                <span className="fx-film-play-ring" aria-hidden="true">
                  <Play size={22} fill="currentColor" />
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ==========================================================================
   MEMBERSHIP, PRIVACY ARCHITECTURE & FAQ (#privacy, #faq)
   ========================================================================== */

const FAQ_ITEMS = [
  {
    q: 'Does Pochette connect to my bank account?',
    a: 'No. Pochette never asks for bank passwords or scrapes third-party accounts. You control every account, balance, and transaction directly on your device.',
  },
  {
    q: 'Can I start without creating an account?',
    a: 'Yes. Tap “Start locally” to use Pochette immediately with local storage. Optional cloud sync can be enabled whenever you want to mirror across devices.',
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

export function TrustAndFaqSection({
  onOpenLegal,
}: {
  onOpenLegal: (doc: 'privacy' | 'terms') => void;
}) {
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [balancesHidden, setBalancesHidden] = useState<boolean>(false);
  const [cloudSyncPreview, setCloudSyncPreview] = useState<boolean>(false);
  const [billing, setBilling] = useState<'month' | 'year'>('month');

  const membershipPlans = [
    {
      id: 'free',
      title: 'Pochette Free',
      texture: '/landing/leather-espresso.webp',
      tint: 'rgba(28, 16, 10, 0.24)',
      stampColor: '#E6D8C8',
      accentText: '#F2E3D2',
      price: '$0',
      period: 'forever',
      sub: 'No subscription fee',
      benefits: [
        'Expense tracking & unlimited wallets',
        'Budgets, goals, and recurring items',
        'Monthly reports & encrypted backups',
      ],
    },
    {
      id: 'plus',
      title: 'Pochette Plus',
      texture: '/landing/leather-stitched.webp',
      tint: 'rgba(20, 42, 78, 0.44)',
      stampColor: '#D6DEE8',
      accentText: '#DCE4EF',
      price: billing === 'year' ? '$29.99' : '$2.99',
      period: billing === 'year' ? '/yr' : '/mo',
      sub: billing === 'year' ? 'Just $2.50/mo · Save 16%' : 'Flexible monthly',
      benefits: ['Everything in Free', 'Cloud sync across iOS, Android & Web'],
    },
    {
      id: 'pro',
      title: 'Pochette Pro',
      texture: '/landing/leather-stitched.webp',
      tint: 'rgba(10, 10, 12, 0.26)',
      stampColor: '#E8C980',
      accentText: '#F0D095',
      price: billing === 'year' ? '$49.99' : '$4.99',
      period: billing === 'year' ? '/yr' : '/mo',
      sub: billing === 'year' ? 'Just $4.17/mo · Save 17%' : 'Flexible monthly',
      benefits: [
        'Everything in Plus',
        'Pochette Voice & Smart Capture',
        'Cloud AI & AI Advisor (15/day)',
      ],
    },
  ] as const;

  return (
    <>
      {/* Leather Membership Cards */}
      <section
        id="membership"
        className="fx-section fx-section--border-top"
        aria-labelledby="pl-membership-heading"
      >
        <div className="pl-container">
          <div className="fx-section-header fx-section-header--split">
            <div>
              <span className="fx-kicker">06 · Membership</span>
              <h2 id="pl-membership-heading" className="fx-h2">
                Simple plans.
                <br />
                No hidden fees.
              </h2>
            </div>

            <div className="fx-billing-wrap">
              <div className="fx-seg-control" role="group" aria-label="Billing period">
                <button
                  type="button"
                  className={`fx-seg-btn ${billing === 'month' ? 'fx-seg-btn--active' : ''}`}
                  aria-pressed={billing === 'month'}
                  onClick={() => setBilling('month')}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  className={`fx-seg-btn ${billing === 'year' ? 'fx-seg-btn--active' : ''}`}
                  aria-pressed={billing === 'year'}
                  onClick={() => setBilling('year')}
                >
                  Yearly · Save 17%
                </button>
              </div>
            </div>
          </div>

          <div className="fx-plans-grid">
            {membershipPlans.map((plan) => (
              <div key={plan.id} className="fx-plan-card">
                <div className="fx-plan-leather-top">
                  <img
                    src={plan.texture}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    className="fx-plan-leather-img"
                  />
                  <div
                    className="fx-plan-leather-tint"
                    style={{ background: plan.tint }}
                    aria-hidden="true"
                  />
                  <div className="fx-plan-leather-stitch" aria-hidden="true" />

                  <div className="fx-plan-leather-content">
                    <span className="fx-plan-stamp" style={{ color: plan.stampColor }}>
                      {plan.title}
                    </span>
                    <div className="fx-plan-price-row" style={{ color: plan.accentText }}>
                      <span className="fx-plan-price pl-tabular">{plan.price}</span>
                      <span className="fx-plan-period">{plan.period}</span>
                    </div>
                    <span className="fx-plan-sub" style={{ color: plan.stampColor }}>
                      {plan.sub}
                    </span>
                  </div>
                </div>

                <ul className="fx-plan-benefits">
                  {plan.benefits.map((b) => (
                    <li key={b}>
                      <Check size={14} />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Privacy Architecture — Clean Architectural Hairline Strip */}
      <section
        id="privacy"
        className="fx-section fx-section--border-top"
        aria-labelledby="pl-privacy-heading"
      >
        <div className="pl-container">
          <div className="fx-section-header fx-section-header--split">
            <div>
              <span className="fx-kicker">07 · Privacy & Ownership</span>
              <h2 id="pl-privacy-heading" className="fx-h2">
                Your ledger stays yours.
              </h2>
            </div>
            <p className="fx-section-lead">
              Built offline-first from day one. No ad trackers, no credential sharing, and full
              data portability.
            </p>
          </div>

          <div className="fx-privacy-grid">
            <div className="fx-privacy-col">
              <div className="fx-privacy-head">
                <Lock size={18} />
                <h3>On-device Lock & Mask</h3>
              </div>
              <p>SQLite storage on mobile, salted PIN & Face ID, plus instant balance hiding.</p>
              <div className="fx-privacy-demo">
                <span className="fx-privacy-val pl-tabular">
                  {balancesHidden ? '••••••••' : '$6,493.83'}
                </span>
                <button
                  type="button"
                  className="fx-mini-btn"
                  aria-pressed={balancesHidden}
                  onClick={() => setBalancesHidden((prev) => !prev)}
                >
                  {balancesHidden ? <Eye size={13} /> : <EyeOff size={13} />}
                  <span>{balancesHidden ? 'Show' : 'Hide'}</span>
                </button>
              </div>
            </div>

            <div className="fx-privacy-col">
              <div className="fx-privacy-head">
                <Cloud size={18} />
                <h3>Optional Cloud Sync</h3>
              </div>
              <p>Start with zero account. Enable or delete your cloud copy whenever you choose.</p>
              <div className="fx-privacy-demo">
                <span className="fx-privacy-state">
                  {cloudSyncPreview ? 'Cloud sync enabled' : 'Local device only'}
                </span>
                <button
                  type="button"
                  className="fx-mini-btn"
                  aria-pressed={cloudSyncPreview}
                  onClick={() => setCloudSyncPreview((v) => !v)}
                >
                  {cloudSyncPreview ? 'Switch to local' : 'Preview sync'}
                </button>
              </div>
            </div>

            <div className="fx-privacy-col">
              <div className="fx-privacy-head">
                <Download size={18} />
                <h3>Portable Backups</h3>
              </div>
              <p>Export CSV spreadsheets or password-encrypted JSON snapshots with one tap.</p>
              <div className="fx-privacy-links">
                <button type="button" onClick={() => onOpenLegal('privacy')}>
                  Privacy Policy
                </button>
                <span aria-hidden="true">·</span>
                <button type="button" onClick={() => onOpenLegal('terms')}>
                  Terms & Conditions
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Minimalist 2-Column Editorial FAQ */}
      <section
        id="faq"
        className="fx-section fx-section--border-top"
        aria-labelledby="pl-faq-heading"
      >
        <div className="pl-container">
          <div className="fx-faq-grid">
            <div className="fx-faq-left">
              <span className="fx-kicker">08 · Questions</span>
              <h2 id="pl-faq-heading" className="fx-h2">
                Straight answers.
              </h2>
              <p className="fx-section-lead">
                Everything you need to know about how Pochette stores, protects, and syncs your
                finances.
              </p>
            </div>

            <div className="fx-faq-list">
              {FAQ_ITEMS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q} className="fx-faq-item">
                    <button
                      type="button"
                      className="fx-faq-trigger"
                      aria-expanded={open}
                      aria-controls={`pl-faq-panel-${idx}`}
                      onClick={() => setOpenFaq(open ? -1 : idx)}
                    >
                      <span>{item.q}</span>
                      <span
                        className={`fx-faq-plus ${open ? 'fx-faq-plus--open' : ''}`}
                        aria-hidden="true"
                      >
                        <Plus size={16} />
                      </span>
                    </button>
                    {open ? (
                      <div id={`pl-faq-panel-${idx}`} role="region" className="fx-faq-body">
                        {item.a}
                      </div>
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
}

/* ==========================================================================
   FINAL LEATHER VAULT CTA & FOOTER (PRESERVED VERBATIM)
   ========================================================================== */

export function FinaleAndFooter({
  onOpenApp,
  onSignIn,
  onStartLocal,
  onJump,
  onOpenLegal,
}: {
  onOpenApp: () => void;
  onSignIn: () => void;
  onStartLocal: () => void;
  onJump: (id: string) => void;
  onOpenLegal: (doc: 'privacy' | 'terms') => void;
}) {
  return (
    <footer className="pl-finale" role="contentinfo">
      <div className="pl-finale-leather" aria-hidden="true" />
      <div className="pl-finale-vignette" aria-hidden="true" />
      <div className="pl-finale-stitch" aria-hidden="true" />

      <div className="pl-container">
        <div className="pl-finale-inner" data-anim="reveal">
          <PochetteLockup size={38} />

          <h2 className="pl-h1" style={{ fontSize: 'clamp(2.2rem, 4.6vw, 3.8rem)', color: '#fafafa' }}>
            All your accounts in one Pochette.
          </h2>

          <p className="pl-lead" style={{ color: 'rgba(250, 250, 250, 0.78)' }}>
            Start locally in seconds, or sign in to sync across devices.
          </p>

          <div className="pl-hero-ctas" style={{ justifyContent: 'center' }}>
            <button type="button" className="pl-btn-primary pl-btn-primary--light" onClick={onOpenApp}>
              Open Pochette
            </button>
            <button type="button" className="pl-btn-glass pl-btn-glass--on-leather" onClick={onSignIn}>
              Sign in
            </button>
          </div>

          <button
            type="button"
            className="pl-link-subtle"
            style={{ color: 'rgba(250, 250, 250, 0.76)' }}
            onClick={onStartLocal}
          >
            Or continue locally without an account
          </button>
        </div>

        <div className="pl-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <PochetteLockup size={18} />
            <span style={{ fontSize: '13px', color: 'rgba(250, 250, 250, 0.72)' }}>
              Personal finance craftsmanship
            </span>
          </div>

          <div className="pl-footer-links">
            <a
              href="#overview"
              onClick={(e) => {
                e.preventDefault();
                onJump('overview');
              }}
            >
              Overview
            </a>
            <a
              href="#accounts"
              onClick={(e) => {
                e.preventDefault();
                onJump('accounts');
              }}
            >
              Accounts
            </a>
            <a
              href="#voice"
              onClick={(e) => {
                e.preventDefault();
                onJump('voice');
              }}
            >
              Voice
            </a>
            <a
              href="#insights"
              onClick={(e) => {
                e.preventDefault();
                onJump('insights');
              }}
            >
              Insights
            </a>
            <button type="button" onClick={onSignIn}>
              Sign in
            </button>
            <button type="button" onClick={() => onOpenLegal('privacy')}>
              Privacy
            </button>
            <button type="button" onClick={() => onOpenLegal('terms')}>
              Terms
            </button>
            <a href="mailto:pochette.finance@gmail.com">Support</a>
          </div>
        </div>
      </div>
    </footer>
  );
}

/* ==========================================================================
   MODALS: LEGAL DOCUMENTS & HERO LAUNCH FILM LIGHTBOX (PRESERVED VERBATIM)
   ========================================================================== */

export function LegalModal({ doc, onClose }: { doc: 'privacy' | 'terms' | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!doc) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, onClose]);

  if (!doc) return null;

  const sections = doc === 'privacy' ? PRIVACY_SECTIONS : TERMS_SECTIONS;
  const title = doc === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions';

  return (
    <div
      className="pl-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pl-legal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pl-modal-panel">
        <div className="pl-modal-header">
          <div>
            <h2 id="pl-legal-title" className="pl-h3" style={{ color: '#fafafa' }}>
              {title}
            </h2>
            <div style={{ fontSize: '12.5px', color: '#9898a6', marginTop: '2px' }}>
              Effective {LEGAL_EFFECTIVE_DATE}
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="pl-modal-close"
            aria-label={`Close ${title}`}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="pl-modal-body">
          {sections.map((section) => (
            <div key={section.title}>
              <h3
                style={{
                  margin: '0 0 6px',
                  fontFamily: 'var(--pl-font-semibold)',
                  fontSize: '15px',
                  color: '#fafafa',
                }}
              >
                {section.title}
              </h3>
              <p style={{ margin: 0, fontSize: '14.5px', color: '#b4b4be', lineHeight: 1.6 }}>
                {section.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function FilmModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="pl-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Pochette official launch film"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pl-modal-panel" style={{ maxWidth: '420px', background: '#050507' }}>
        <div className="pl-modal-header">
          <span style={{ fontFamily: 'var(--pl-font-semibold)', fontSize: '15px' }}>
            Pochette Launch Film
          </span>
          <button
            ref={closeRef}
            type="button"
            className="pl-modal-close"
            aria-label="Close launch film"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <div style={{ aspectRatio: '9 / 16', width: '100%', maxHeight: '74vh', background: '#000' }}>
          <video
            className="pl-film-video"
            src="/landing/pochette-film.mp4"
            poster="/landing/pochette-film-poster.webp"
            controls
            autoPlay
            playsInline
            preload="metadata"
          />
        </div>
      </div>
    </div>
  );
}
