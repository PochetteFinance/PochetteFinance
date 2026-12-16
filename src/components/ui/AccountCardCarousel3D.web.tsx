import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Account } from '@/types/domain';
import {
  useTheme,
  RADII,
  WALLET_CARD_ASPECT_RATIO,
  isWalletIssuerPreset,
  parseWalletCardStyle,
} from '@/theme';
import { WalletCard, getWalletCard3DTokens } from './WalletCard';
import { AccountCardBack } from './AccountCardBack';

export interface AccountCardCarousel3DProps {
  accounts: Account[];
  masked?: boolean;
  onActiveIndexChange?: (index: number) => void;
  onCardPress: (account: Account, node: React.ComponentRef<typeof View> | null) => void;
  onCardLongPress?: (account: Account) => void;
  liftedAccountId?: string | null;
  /** Disables global wheel / keyboard capture while a modal or bottom sheet is open. */
  paused?: boolean;
}

const THICKNESS_LAYERS = [-1.47, -0.73, 0, 0.73, 1.47] as const;

function nowMs(): number {
  return performance.now();
}

function normalizeIndex(raw: number, count: number): number {
  if (count <= 0) return 0;
  return ((raw % count) + count) % count;
}

function clampProgress(value: number, count: number, isCircular: boolean): number {
  if (count <= 1) return 0;
  if (isCircular) return value;
  // Allow slight rubber-band overscroll past ends while dragging
  const min = -0.35;
  const max = count - 1 + 0.35;
  return Math.max(min, Math.min(max, value));
}

export function AccountCardCarousel3D({
  accounts,
  masked = false,
  onActiveIndexChange,
  onCardPress,
  onCardLongPress,
  liftedAccountId,
  paused = false,
}: AccountCardCarousel3DProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const cardCount = accounts.length;
  const isCircular = cardCount >= 5;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const cardsRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardViewRefs = useRef<Record<string, React.ComponentRef<typeof View> | null>>({});
  const slotViewRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const frameId = useRef<number>(0);

  const progress = useRef<number>(0);
  const targetProgress = useRef<number>(0);
  const lastScrollTime = useRef<number>(0);
  const isDragging = useRef<boolean>(false);
  const dragPointerId = useRef<number | null>(null);
  const dragStartY = useRef<number>(0);
  const dragLastY = useRef<number>(0);
  const dragMoved = useRef<boolean>(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggered = useRef<boolean>(false);
  const lastReportedIndex = useRef<number>(0);

  const mouse = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });
  const [activeIndex, setActiveIndex] = useState(0);
  const [metrics, setMetrics] = useState({ cardW: 380, cardH: Math.round(380 / WALLET_CARD_ASPECT_RATIO) });

  const onActiveIndexChangeRef = useRef(onActiveIndexChange);
  const pausedRef = useRef(paused);
  const cardCountRef = useRef(cardCount);
  const isCircularRef = useRef(isCircular);

  useEffect(() => {
    onActiveIndexChangeRef.current = onActiveIndexChange;
    pausedRef.current = paused;
    cardCountRef.current = cardCount;
    isCircularRef.current = isCircular;
  }, [onActiveIndexChange, paused, cardCount, isCircular]);

  // Reset / clamp progress cleanly if the filtered account list changes length
  useEffect(() => {
    if (cardCount === 0) {
      progress.current = 0;
      targetProgress.current = 0;
      lastReportedIndex.current = 0;
      return;
    }
    if (!isCircular) {
      const clamped = Math.max(0, Math.min(cardCount - 1, Math.round(targetProgress.current)));
      targetProgress.current = clamped;
      progress.current = Math.max(0, Math.min(cardCount - 1, progress.current));
    }
    const idx = normalizeIndex(Math.round(targetProgress.current), cardCount);
    lastReportedIndex.current = idx;
    onActiveIndexChangeRef.current?.(idx);
  }, [cardCount, isCircular]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const count = cardCountRef.current;
      if (count <= 1) return;
      if (isCircularRef.current) {
        let diff = index - progress.current;
        const half = count / 2;
        while (diff > half) diff -= count;
        while (diff < -half) diff += count;
        targetProgress.current = Math.round(progress.current + diff);
      } else {
        targetProgress.current = Math.max(0, Math.min(count - 1, index));
      }
      lastScrollTime.current = performance.now();
    },
    [],
  );

  // Measure container responsively
  useEffect(() => {
    const updateMetrics = () => {
      const el = containerRef.current;
      const w = el?.clientWidth || window.innerWidth;
      const h = el?.clientHeight || window.innerHeight;

      // Size the card at its true visual 1:1 width (center card sits at z=0, scale=1.0)
      // so the browser never upscales a rasterized bitmap texture and text stays razor-sharp.
      let cardW = Math.round((w * 0.16 + 130) * 1.42);
      const heightFactor = Math.min(1.0, Math.max(0.68, h / 820));
      cardW = Math.round(cardW * heightFactor);
      const maxFitW = Math.max(240, Math.floor(w - 56));
      cardW = Math.min(436, maxFitW, Math.max(240, cardW));
      const cardH = Math.round(cardW / WALLET_CARD_ASPECT_RATIO);

      setMetrics((prev) => (prev.cardW === cardW && prev.cardH === cardH ? prev : { cardW, cardH }));
    };

    updateMetrics();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateMetrics) : null;
    if (ro && containerRef.current) {
      ro.observe(containerRef.current);
    }
    window.addEventListener('resize', updateMetrics);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateMetrics);
    };
  }, []);

  // Mouse tilt, wheel scroll, and keyboard navigation
  useEffect(() => {
    if (paused) {
      mouse.current.targetX = 0;
      mouse.current.targetY = 0;
      return;
    }

    const containerEl = containerRef.current;

    const handleMouseMove = (e: MouseEvent) => {
      if (pausedRef.current || reducedMotion) return;
      const rx = (e.clientX - window.innerWidth / 2) / (window.innerWidth / 2);
      const ry = (e.clientY - window.innerHeight / 2) / (window.innerHeight / 2);
      mouse.current.targetX = Math.max(-1, Math.min(1, rx));
      mouse.current.targetY = Math.max(-1, Math.min(1, ry));
    };

    const handleMouseLeave = () => {
      mouse.current.targetX = 0;
      mouse.current.targetY = 0;
    };

    const handleWheel = (e: WheelEvent) => {
      if (pausedRef.current || cardCountRef.current <= 1) return;
      e.preventDefault();
      let delta = e.deltaY;
      if (e.deltaMode === 1) delta *= 32;
      else if (e.deltaMode === 2) delta *= window.innerHeight;
      if (Math.abs(delta) < 0.01 && Math.abs(e.deltaX) > 0.01) {
        delta = e.deltaX;
      }
      targetProgress.current = clampProgress(
        targetProgress.current + delta * 0.0018,
        cardCountRef.current,
        isCircularRef.current,
      );
      lastScrollTime.current = performance.now();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (pausedRef.current || cardCountRef.current <= 1) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        const next = isCircularRef.current
          ? Math.round(targetProgress.current) + 1
          : Math.min(cardCountRef.current - 1, Math.round(targetProgress.current) + 1);
        targetProgress.current = next;
        lastScrollTime.current = performance.now();
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        const next = isCircularRef.current
          ? Math.round(targetProgress.current) - 1
          : Math.max(0, Math.round(targetProgress.current) - 1);
        targetProgress.current = next;
        lastScrollTime.current = performance.now();
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseleave', handleMouseLeave);
    containerEl?.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
      containerEl?.removeEventListener('wheel', handleWheel);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [paused, reducedMotion]);

  // 60fps 3D perspective animation loop (identical curve to reference)
  useEffect(() => {
    const renderLoop = () => {
      const now = performance.now();
      const count = cardCountRef.current;
      const circular = isCircularRef.current;

      if (!isDragging.current && now - lastScrollTime.current > 180) {
        let nearestCard = Math.round(targetProgress.current);
        if (!circular && count > 0) {
          nearestCard = Math.max(0, Math.min(count - 1, nearestCard));
        }
        targetProgress.current += (nearestCard - targetProgress.current) * 0.08;
      }

      progress.current += (targetProgress.current - progress.current) * 0.1;
      mouse.current.x += (mouse.current.targetX - mouse.current.x) * 0.08;
      mouse.current.y += (mouse.current.targetY - mouse.current.y) * 0.08;

      if (count > 0) {
        const nearestIdx = normalizeIndex(
          circular ? Math.round(progress.current) : Math.max(0, Math.min(count - 1, Math.round(progress.current))),
          count,
        );
        if (nearestIdx !== lastReportedIndex.current) {
          lastReportedIndex.current = nearestIdx;
          setActiveIndex(nearestIdx);
          onActiveIndexChangeRef.current?.(nearestIdx);
        }
      }

      const cardEls = cardsRefs.current;
      const h = containerRef.current?.clientHeight || window.innerHeight;
      const { cardH } = metrics;
      const virtualActiveIndex = progress.current;

      for (let i = 0; i < count; i++) {
        const card = cardEls[i];
        if (!card) continue;

        let offset = i - virtualActiveIndex;
        if (circular) {
          const halfCount = count / 2;
          while (offset > halfCount) offset -= count;
          while (offset < -halfCount) offset += count;
        }

        const absOffset = Math.abs(offset);
        const sign = Math.sign(offset);

        if (absOffset > 3.0) {
          card.style.visibility = 'hidden';
          card.style.pointerEvents = 'none';
          continue;
        } else {
          card.style.visibility = 'visible';
          card.style.pointerEvents = absOffset < 1.75 ? 'auto' : 'none';
        }

        const gap = 48;
        const peekAmount = -55;
        const D = 1350;

        let y = 0;
        let z = 0;
        let rot = 0;

        // z ranges from 0 (1.0x crisp 1:1 active card) -> -255 (0.84x) -> -653 (0.67x) -> -923 (0.59x)
        if (absOffset <= 1) {
          const t = absOffset;
          const easedT = t * t * (3 - 2 * t);
          const targetY = cardH + gap;
          y = sign * (easedT * targetY);
          z = easedT * -255;
          rot = easedT * 132;
        } else if (absOffset <= 2) {
          const t = absOffset - 1;
          const easedT = t * t * (3 - 2 * t);
          const yStart = cardH + gap;
          const zStart = -255;
          const rotStart = 132;
          const zEnd = -653;
          const rotEnd = 175;
          const sEnd = D / (D - zEnd);
          const yEnd = (h / 2 - peekAmount) / sEnd - cardH / 2;
          const currentY = yStart + easedT * (yEnd - yStart);
          y = sign * currentY;
          z = zStart + easedT * (zEnd - zStart);
          rot = rotStart + easedT * (rotEnd - rotStart);
        } else {
          const t = Math.min(absOffset - 2, 1);
          const easedT = t * t * (3 - 2 * t);
          const zStart = -653;
          const rotStart = 175;
          const zEnd3 = -923;
          const rotEnd3 = 195;
          const sEnd2 = D / (D - zStart);
          const yEnd2 = (h / 2 - peekAmount) / sEnd2 - cardH / 2;
          const sEnd3 = D / (D - zEnd3);
          const yEnd3 = (h / 2 + 100) / sEnd3 + cardH / 2;
          const currentY = yEnd2 + easedT * (yEnd3 - yEnd2);
          y = sign * currentY;
          z = zStart + easedT * (zEnd3 - zStart);
          rot = rotStart + easedT * (rotEnd3 - rotStart);
        }

        const localCardRotation = sign * rot;
        const centerFactor = Math.max(0, 1 - absOffset);
        const maxTiltY = reducedMotion ? 0 : 15;
        const maxTiltX = reducedMotion ? 0 : 12;

        const activeTiltX = -mouse.current.y * maxTiltX * centerFactor;
        const activeTiltY = mouse.current.x * maxTiltY * centerFactor;

        const totalRotX = localCardRotation + activeTiltX;
        const totalRotY = activeTiltY;

        card.style.zIndex = Math.round(z + 1000).toString();
        card.style.transform = `translateY(${y.toFixed(2)}px) translateZ(${z.toFixed(2)}px) rotateX(${totalRotX.toFixed(2)}deg) rotateY(${totalRotY.toFixed(2)}deg)`;
      }
    };

    const tick = () => {
      renderLoop();
      frameId.current = requestAnimationFrame(tick);
    };

    frameId.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId.current);
  }, [metrics, cardCount, reducedMotion]);

  const clearLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (pausedRef.current) return;
    isDragging.current = true;
    dragPointerId.current = e.pointerId;
    dragStartY.current = e.clientY;
    dragLastY.current = e.clientY;
    dragMoved.current = false;
    longPressTriggered.current = false;
    lastScrollTime.current = nowMs();
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging.current || dragPointerId.current !== e.pointerId) return;
    const dy = e.clientY - dragLastY.current;
    dragLastY.current = e.clientY;
    if (!dragMoved.current && Math.abs(e.clientY - dragStartY.current) > 6) {
      dragMoved.current = true;
      clearLongPress();
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    if (cardCountRef.current > 1 && dragMoved.current) {
      targetProgress.current = clampProgress(
        targetProgress.current - dy * 0.0045,
        cardCountRef.current,
        isCircularRef.current,
      );
      lastScrollTime.current = nowMs();
    }
  }, []);

  const handlePointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerId.current !== e.pointerId) return;
    isDragging.current = false;
    dragPointerId.current = null;
    clearLongPress();
    lastScrollTime.current = nowMs();
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  const handleCardPointerDown = (account: Account, idx: number) => {
    clearLongPress();
    if (!onCardLongPress) return;
    let offset = idx - progress.current;
    if (isCircularRef.current) {
      const half = cardCountRef.current / 2;
      while (offset > half) offset -= cardCountRef.current;
      while (offset < -half) offset += cardCountRef.current;
    }
    if (Math.abs(offset) < 0.4) {
      longPressTimer.current = setTimeout(() => {
        if (!dragMoved.current) {
          longPressTriggered.current = true;
          onCardLongPress(account);
        }
      }, 480);
    }
  };

  const handleCardClick = (account: Account, idx: number) => {
    clearLongPress();
    if (dragMoved.current || longPressTriggered.current) return;

    let offset = idx - progress.current;
    if (isCircularRef.current) {
      const half = cardCountRef.current / 2;
      while (offset > half) offset -= cardCountRef.current;
      while (offset < -half) offset += cardCountRef.current;
    }

    if (Math.abs(offset) < 0.38) {
      // Snap tilt & resting slot before measuring so the return morph lands pixel-for-pixel
      const snappedProgress = Math.round(progress.current);
      progress.current = snappedProgress;
      targetProgress.current = snappedProgress;
      mouse.current.x = 0;
      mouse.current.y = 0;
      mouse.current.targetX = 0;
      mouse.current.targetY = 0;
      onCardPress(account, slotViewRef.current ?? cardViewRefs.current[account.id] ?? null);
    } else {
      scrollToIndex(idx);
    }
  };

  const safeActiveIndex = cardCount === 0 ? 0 : Math.min(activeIndex, cardCount - 1);

  return (
    <View style={styles.outer}>
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          touchAction: 'none',
          cursor: cardCount > 1 ? 'grab' : 'default',
          backgroundColor: isDark ? '#000000' : colors.background,
        }}
      >
        {/* Subtle ambient depth vignette */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: isDark
              ? 'radial-gradient(ellipse 68% 58% at 50% 50%, rgba(255,255,255,0.045) 0%, rgba(0,0,0,0) 72%)'
              : 'radial-gradient(ellipse 68% 58% at 50% 50%, rgba(15,23,42,0.045) 0%, rgba(0,0,0,0) 72%)',
          }}
        />

        {/* 3D Perspective Stage */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            perspective: '1350px',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              position: 'absolute',
              width: `${metrics.cardW}px`,
              height: `${metrics.cardH}px`,
              transformStyle: 'preserve-3d',
            }}
          >
            {/* Exact untransformed horizontal slot reference for pixel-aligned hero morph */}
            <View
              ref={slotViewRef}
              collapsable={false}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />
            {accounts.map((account, i) => {
              const selection = parseWalletCardStyle(account.cardStyle);
              const artworkIssuer = isWalletIssuerPreset(selection) ? selection.issuer : null;
              const surface3D = getWalletCard3DTokens(selection.palette, artworkIssuer, isDark);
              const isLifted = liftedAccountId === account.id;

              return (
                <div
                  key={account.id}
                  ref={(el) => {
                    cardsRefs.current[i] = el;
                  }}
                  onPointerDown={() => handleCardPointerDown(account, i)}
                  onClick={() => handleCardClick(account, i)}
                  role="button"
                  tabIndex={i === safeActiveIndex ? 0 : -1}
                  aria-label={`${account.name} account card`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleCardClick(account, i);
                    }
                  }}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: `${metrics.cardW}px`,
                    height: `${metrics.cardH}px`,
                    transformStyle: 'preserve-3d',
                    backfaceVisibility: 'visible',
                    cursor: 'pointer',
                    opacity: isLifted ? 0 : 1,
                    outline: 'none',
                    WebkitFontSmoothing: 'antialiased',
                  }}
                >
                  {THICKNESS_LAYERS.map((zOffset, layerIdx) => {
                    const isFrontFace = layerIdx === THICKNESS_LAYERS.length - 1;
                    const isBackFace = layerIdx === 0;

                    if (!isFrontFace && !isBackFace) {
                      return (
                        <div
                          key={layerIdx}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            borderRadius: `${RADII.lg}px`,
                            border: `1px solid ${surface3D.outerBorderSide}`,
                            backgroundColor: surface3D.chassisBg,
                            transform: `translateZ(${zOffset}px)`,
                            pointerEvents: 'none',
                            overflow: 'hidden',
                          }}
                        />
                      );
                    }

                    if (isFrontFace) {
                      return (
                        <div
                          key={layerIdx}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            borderRadius: `${RADII.lg}px`,
                            transform: `translateZ(${zOffset}px)`,
                            backfaceVisibility: 'hidden',
                            WebkitBackfaceVisibility: 'hidden',
                            overflow: 'hidden',
                            boxShadow: isDark
                              ? '0 24px 48px -12px rgba(0, 0, 0, 0.82), inset 0 1px 1px rgba(255,255,255,0.16)'
                              : '0 22px 42px -12px rgba(9, 10, 14, 0.34), inset 0 1px 1px rgba(255,255,255,0.22)',
                          }}
                        >
                          <View
                            ref={(el) => {
                              cardViewRefs.current[account.id] = el;
                            }}
                            collapsable={false}
                            style={styles.faceFill}
                            pointerEvents="none"
                          >
                            <WalletCard
                              account={account}
                              masked={masked}
                              fullWidth
                              hideCreditBar
                              style={styles.cardFill}
                            />
                          </View>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={layerIdx}
                        style={{
                          position: 'absolute',
                          inset: 0,
                          borderRadius: `${RADII.lg}px`,
                          transform: `translateZ(${zOffset}px) rotateX(180deg)`,
                          backfaceVisibility: 'hidden',
                          WebkitBackfaceVisibility: 'hidden',
                          overflow: 'hidden',
                          pointerEvents: 'none',
                          boxShadow: isDark
                            ? '0 18px 36px -10px rgba(0, 0, 0, 0.78)'
                            : '0 16px 32px -10px rgba(9, 10, 14, 0.28)',
                        }}
                      >
                        <View style={styles.faceFill}>
                          <AccountCardBack account={account} masked={masked} />
                        </View>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {/* Minimalist vertical rail indicator on the right */}
        {cardCount > 1 ? (
          <div
            style={{
              position: 'absolute',
              right: 16,
              top: '50%',
              transform: 'translateY(-50%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
              zIndex: 1000,
            }}
          >
            {accounts.map((acc, idx) => {
              const isActive = idx === safeActiveIndex;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    scrollToIndex(idx);
                  }}
                  aria-label={`Focus ${acc.name}`}
                  style={{
                    width: 6,
                    height: isActive ? 22 : 6,
                    borderRadius: 999,
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    backgroundColor: isActive
                      ? colors.accent
                      : isDark
                        ? 'rgba(255,255,255,0.24)'
                        : 'rgba(9,9,11,0.20)',
                    transition: 'height 220ms ease, background-color 220ms ease',
                  }}
                />
              );
            })}
          </div>
        ) : null}
      </div>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    width: '100%',
    minHeight: 380,
  },
  faceFill: {
    width: '100%',
    height: '100%',
  },
  cardFill: {
    width: '100%',
    height: '100%',
  },
});
