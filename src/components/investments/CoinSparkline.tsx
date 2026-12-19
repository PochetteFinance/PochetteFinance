import React, { useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';
import type { CoinMarketQuote } from '@/types/investments';

export interface CoinSparklineProps {
  asset: string;
  change24hPct: number | null;
  quote?: CoinMarketQuote | null;
  color: string;
  width?: number;
  height?: number;
}

/** Minimal TradingView-style inline SVG sparkline for coin rows */
export function CoinSparkline({
  asset,
  change24hPct,
  quote,
  color,
  width = 58,
  height = 24,
}: CoinSparklineProps) {
  const pathD = useMemo(() => {
    const pct = change24hPct ?? 0;
    const isStable = Math.abs(pct) < 0.06;
    const count = 14;
    let seed = 0;
    for (let i = 0; i < asset.length; i += 1) {
      seed = (seed * 31 + asset.charCodeAt(i)) % 997;
    }

    const raw: number[] = [];
    if (isStable) {
      for (let i = 0; i < count; i += 1) {
        const wave = Math.sin((i + seed) * 0.9) * 0.08;
        raw.push(0.5 + wave);
      }
    } else {
      const volatility =
        quote && quote.priceUsd > 0 && quote.high24hUsd > quote.low24hUsd
          ? Math.min(0.42, ((quote.high24hUsd - quote.low24hUsd) / quote.priceUsd) * 4)
          : 0.24;
      const start = pct >= 0 ? 0.22 : 0.78;
      const end = pct >= 0 ? 0.82 : 0.18;
      for (let i = 0; i < count; i += 1) {
        const t = i / (count - 1);
        const trend = start + (end - start) * t;
        const envelope = Math.sin(t * Math.PI);
        const wiggle =
          (Math.sin(t * 9.5 + seed) * 0.55 + Math.cos(t * 17 + seed * 1.7) * 0.45) *
          volatility *
          envelope;
        raw.push(trend + wiggle);
      }
    }

    const min = Math.min(...raw);
    const max = Math.max(...raw);
    const span = max - min || 1;
    const padY = 3;
    const usableH = height - padY * 2;

    return raw
      .map((val, i) => {
        const x = (i / (count - 1)) * width;
        const norm = isStable ? val : (val - min) / span;
        const y = padY + (1 - Math.max(0, Math.min(1, norm))) * usableH;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [asset, change24hPct, quote, width, height]);

  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Path
        d={pathD}
        fill="none"
        stroke={color}
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
