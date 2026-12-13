import type { AccentPreset, MonthlyReport } from '@/types/domain';
import { formatMoney, formatPercentage } from '@/utils/money';
import { formatMonthYearLabel } from './monthlyReportEngine';

export interface MonthlyReportHtmlOptions {
  isDark?: boolean;
  accentPreset?: AccentPreset;
}

interface ReportThemePalette {
  bg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  hairline: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  accent: string;
  accentSoft: string;
  onAccent: string;
  income: string;
  incomeSoft: string;
  expense: string;
  expenseSoft: string;
  warning: string;
  warningSoft: string;
  transfer: string;
  transferSoft: string;
  chartSecondary: string;
  chartMuted: string;
}

const REPORT_ACCENTS: Record<
  AccentPreset,
  { light: string; dark: string; lightSoft: string; darkSoft: string; lightOn: string; darkOn: string }
> = {
  jade: {
    light: '#087654',
    dark: '#34C796',
    lightSoft: 'rgba(31, 138, 101, 0.10)',
    darkSoft: 'rgba(52, 199, 150, 0.14)',
    lightOn: '#FFFFFF',
    darkOn: '#041A12',
  },
  slate: {
    light: '#2E6BC6',
    dark: '#5E9EFF',
    lightSoft: 'rgba(46, 107, 198, 0.10)',
    darkSoft: 'rgba(94, 158, 255, 0.14)',
    lightOn: '#FFFFFF',
    darkOn: '#071426',
  },
  bronze: {
    light: '#9E6E33',
    dark: '#D4A15E',
    lightSoft: 'rgba(158, 110, 51, 0.11)',
    darkSoft: 'rgba(212, 161, 94, 0.14)',
    lightOn: '#FFFFFF',
    darkOn: '#1D1306',
  },
  graphite: {
    light: '#18181B',
    dark: '#F4F4F5',
    lightSoft: 'rgba(24, 24, 27, 0.08)',
    darkSoft: 'rgba(244, 244, 245, 0.12)',
    lightOn: '#FFFFFF',
    darkOn: '#09090B',
  },
};

function getReportPalette(isDark: boolean, preset: AccentPreset): ReportThemePalette {
  const a = REPORT_ACCENTS[preset] ?? REPORT_ACCENTS.jade;
  if (isDark) {
    return {
      bg: '#000000',
      surface: '#0E0E10',
      surfaceElevated: '#17171A',
      border: 'rgba(255, 255, 255, 0.08)',
      borderStrong: 'rgba(255, 255, 255, 0.15)',
      hairline: 'rgba(255, 255, 255, 0.06)',
      text: '#FAFAFA',
      textSecondary: '#A1A1AA',
      textTertiary: '#71717A',
      accent: a.dark,
      accentSoft: a.darkSoft,
      onAccent: a.darkOn,
      income: '#34C796',
      incomeSoft: 'rgba(52, 199, 150, 0.13)',
      expense: '#F06464',
      expenseSoft: 'rgba(240, 100, 100, 0.13)',
      warning: '#E8AD38',
      warningSoft: 'rgba(232, 173, 56, 0.14)',
      transfer: '#7D89E8',
      transferSoft: 'rgba(125, 137, 232, 0.14)',
      chartSecondary: '#D4D4D8',
      chartMuted: '#3F3F46',
    };
  }
  return {
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceElevated: '#FAFAFB',
    border: 'rgba(9, 9, 11, 0.07)',
    borderStrong: 'rgba(9, 9, 11, 0.14)',
    hairline: 'rgba(9, 9, 11, 0.055)',
    text: '#09090B',
    textSecondary: '#52525B',
    textTertiary: '#707078',
    accent: a.light,
    accentSoft: a.lightSoft,
    onAccent: a.lightOn,
    income: '#087654',
    incomeSoft: 'rgba(31, 138, 101, 0.10)',
    expense: '#CE3B3B',
    expenseSoft: 'rgba(206, 59, 59, 0.10)',
    warning: '#B97A10',
    warningSoft: 'rgba(185, 122, 16, 0.11)',
    transfer: '#4F5BD5',
    transferSoft: 'rgba(79, 91, 213, 0.10)',
    chartSecondary: '#27272A',
    chartMuted: '#D4D4D8',
  };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildMonthlyReportCsv(report: MonthlyReport): string {
  const monthLabel = formatMonthYearLabel(report.monthYear);
  const lines: string[] = [];

  lines.push(['Monthly Financial Report', monthLabel].map(escapeCsvCell).join(','));
  lines.push(['Base Currency', report.baseCurrency].map(escapeCsvCell).join(','));
  lines.push(['Total Income', formatMoney(report.totalIncomeMinor, report.baseCurrency)].map(escapeCsvCell).join(','));
  lines.push(['Total Expenses', formatMoney(report.totalExpensesMinor, report.baseCurrency)].map(escapeCsvCell).join(','));
  lines.push(['Net Cash Flow', formatMoney(report.netSavingsMinor, report.baseCurrency, { showSign: true })].map(escapeCsvCell).join(','));
  lines.push(['Daily Burn Rate', formatMoney(report.dailyBurnRateMinor, report.baseCurrency)].map(escapeCsvCell).join(','));
  lines.push([
    'Savings Rate',
    report.savingsRatePct != null ? formatPercentage(report.savingsRatePct, 1) : 'N/A',
  ].map(escapeCsvCell).join(','));
  lines.push(['Total Transfers', formatMoney(report.totalTransfersMinor, report.baseCurrency)].map(escapeCsvCell).join(','));
  lines.push('');

  lines.push(['Category Breakdown', 'Kind', 'Amount', 'Share %', 'Transactions', 'Budget Limit'].map(escapeCsvCell).join(','));
  for (const cat of [...report.categoryBreakdown, ...report.incomeCategoryBreakdown]) {
    lines.push(
      [
        cat.categoryName,
        cat.kind,
        formatMoney(cat.amountMinor, report.baseCurrency),
        `${cat.sharePct}%`,
        cat.transactionCount,
        cat.budgetLimitMinor != null ? formatMoney(cat.budgetLimitMinor, report.baseCurrency) : '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push(
    ['Date', 'Type', 'Merchant', 'Category', 'Account', 'To Account', 'Amount', 'Currency', 'Notes']
      .map(escapeCsvCell)
      .join(','),
  );
  for (const tx of report.transactionsSnapshot) {
    lines.push(
      [
        tx.occurredAt,
        tx.type,
        tx.merchant,
        tx.categoryName ?? '',
        tx.accountName,
        tx.toAccountName ?? '',
        formatMoney(tx.amountMinor, tx.currencyCode),
        tx.currencyCode,
        tx.notes ?? '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return lines.join('\r\n');
}

function themeVarsCss(c: ReportThemePalette): string {
  return [
    `--bg: ${c.bg}`,
    `--surface: ${c.surface}`,
    `--surface-elevated: ${c.surfaceElevated}`,
    `--border: ${c.border}`,
    `--border-strong: ${c.borderStrong}`,
    `--hairline: ${c.hairline}`,
    `--text: ${c.text}`,
    `--text-secondary: ${c.textSecondary}`,
    `--text-tertiary: ${c.textTertiary}`,
    `--accent: ${c.accent}`,
    `--accent-soft: ${c.accentSoft}`,
    `--on-accent: ${c.onAccent}`,
    `--income: ${c.income}`,
    `--income-soft: ${c.incomeSoft}`,
    `--expense: ${c.expense}`,
    `--expense-soft: ${c.expenseSoft}`,
    `--warning: ${c.warning}`,
    `--warning-soft: ${c.warningSoft}`,
    `--transfer: ${c.transfer}`,
    `--transfer-soft: ${c.transferSoft}`,
    `--chart-secondary: ${c.chartSecondary}`,
    `--chart-muted: ${c.chartMuted}`,
  ].join('; ');
}

export function buildMonthlyReportHtml(
  report: MonthlyReport,
  options: MonthlyReportHtmlOptions = {},
): string {
  const monthLabel = escapeHtml(formatMonthYearLabel(report.monthYear));
  const cur = report.baseCurrency;
  const fmt = (minor: number, showSign = false) =>
    escapeHtml(formatMoney(minor, cur, { showSign }));

  const preset: AccentPreset = options.accentPreset ?? 'jade';
  const lightTheme = getReportPalette(false, preset);
  const darkTheme = getReportPalette(true, preset);
  const initialTheme = options.isDark ? darkTheme : lightTheme;
  const autoDarkBlock =
    options.isDark === undefined
      ? `@media (prefers-color-scheme: dark) { :root { ${themeVarsCss(darkTheme)}; } }`
      : '';

  const categoryRows = report.categoryBreakdown
    .map((c) => {
      const barPct = Math.max(0, Math.min(100, c.sharePct));
      const dotColor = escapeHtml(c.color || initialTheme.accent);
      return `
      <tr>
        <td>
          <div class="cat-cell">
            <span class="cat-dot" style="background:${dotColor}"></span>
            <span class="cat-name">${escapeHtml(c.categoryName)}</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${barPct.toFixed(1)}%;background:${dotColor}"></div></div>
        </td>
        <td class="num strong">${fmt(c.amountMinor)}</td>
        <td class="num muted">${c.sharePct.toFixed(1)}%</td>
        <td class="num muted">${c.budgetLimitMinor != null ? fmt(c.budgetLimitMinor) : '—'}</td>
        <td class="num muted">${c.transactionCount}</td>
      </tr>`;
    })
    .join('');

  const txRows = report.transactionsSnapshot
    .map((tx) => {
      const typeClass =
        tx.type === 'income'
          ? 'pill-income'
          : tx.type === 'expense'
            ? 'pill-expense'
            : 'pill-transfer';
      const amtClass =
        tx.type === 'income' ? 'pos' : tx.type === 'expense' ? 'neg' : 'xfer';
      const sign = tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : '';
      return `
      <tr>
        <td class="mono muted">${escapeHtml(tx.occurredAt.slice(0, 10))}</td>
        <td><span class="pill ${typeClass}">${escapeHtml(tx.type)}</span></td>
        <td class="strong">${escapeHtml(tx.merchant || tx.categoryName || 'Transaction')}</td>
        <td class="muted">${escapeHtml(tx.categoryName ?? '—')}</td>
        <td class="muted">${escapeHtml(tx.toAccountName ? `${tx.accountName} → ${tx.toAccountName}` : tx.accountName)}</td>
        <td class="num strong ${amtClass}">${sign}${escapeHtml(formatMoney(tx.amountMinor, tx.currencyCode))}</td>
      </tr>`;
    })
    .join('');

  const fixedPct = Math.max(0, Math.min(100, report.fixedVsDiscretionary.fixedPct));
  const discPct = Math.max(0, Math.min(100, report.fixedVsDiscretionary.discretionaryPct));
  const netPos = report.netSavingsMinor >= 0;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Pochette — ${monthLabel} Monthly Report</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Montserrat:wght@700;800&display=swap" rel="stylesheet" />
<style>
  :root { ${themeVarsCss(initialTheme)}; }
  ${autoDarkBlock}
  @media print {
    :root { ${themeVarsCss(lightTheme)}; }
    body { padding: 12px; }
    .container { max-width: none; }
    .card, .hero-card { break-inside: avoid; }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 36px 24px 56px;
    background: var(--bg);
    color: var(--text);
    font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.45;
    -webkit-font-smoothing: antialiased;
  }
  .container { max-width: 920px; margin: 0 auto; }
  .topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 24px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0;
    font-family: 'Montserrat', 'DM Sans', sans-serif;
    font-weight: 800;
    font-size: 28px;
    letter-spacing: -0.045em;
    color: var(--text);
    line-height: 1;
  }
  .brand svg { width: 25px; height: 25px; margin-top: 2px; margin-right: 1px; fill: currentColor; }
  .meta-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.01em;
  }
  .page-header { margin-bottom: 22px; }
  h1 {
    margin: 0 0 6px;
    font-family: 'Montserrat', 'DM Sans', sans-serif;
    font-weight: 800;
    font-size: 28px;
    line-height: 1.18;
    letter-spacing: -0.03em;
  }
  .sub { color: var(--text-secondary); font-size: 13px; }
  .hero-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 22px;
    padding: 20px 22px;
    margin-bottom: 14px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .hero-label {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-tertiary);
  }
  .hero-val {
    font-size: 36px;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.035em;
    font-variant-numeric: tabular-nums;
    margin-top: 4px;
  }
  .hero-badge {
    padding: 6px 12px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 12px;
    margin-bottom: 26px;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 14px 16px;
  }
  .label {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-tertiary);
  }
  .val {
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.02em;
    margin-top: 6px;
    font-variant-numeric: tabular-nums;
  }
  .pos { color: var(--income); }
  .neg { color: var(--expense); }
  .xfer { color: var(--transfer); }
  .muted { color: var(--text-secondary); }
  .strong { font-weight: 600; }
  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin: 28px 0 12px;
  }
  h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 700;
    letter-spacing: -0.015em;
  }
  .section-sub { font-size: 12px; color: var(--text-tertiary); }
  .table-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
    overflow: hidden;
  }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 11px 14px; border-bottom: 1px solid var(--hairline); text-align: left; vertical-align: middle; }
  tr:last-child td { border-bottom: none; }
  th {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-tertiary);
    background: var(--surface-elevated);
    border-bottom: 1px solid var(--border);
  }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .mono { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .cat-cell { display: flex; align-items: center; gap: 8px; }
  .cat-dot { width: 9px; height: 9px; border-radius: 999px; flex: 0 0 auto; }
  .cat-name { font-weight: 500; }
  .bar-track {
    height: 4px;
    border-radius: 999px;
    background: var(--hairline);
    margin-top: 6px;
    overflow: hidden;
    max-width: 220px;
  }
  .bar-fill { height: 100%; border-radius: 999px; }
  .split-bar {
    display: flex;
    height: 10px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--hairline);
    margin: 12px 0;
    gap: 2px;
  }
  .split-fixed { background: var(--accent); height: 100%; }
  .split-disc { background: var(--chart-secondary); height: 100%; }
  .split-legend {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 12px;
    font-size: 13px;
  }
  .pill {
    display: inline-block;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    text-transform: capitalize;
  }
  .pill-income { background: var(--income-soft); color: var(--income); }
  .pill-expense { background: var(--expense-soft); color: var(--expense); }
  .pill-transfer { background: var(--transfer-soft); color: var(--transfer); }
  .footer {
    margin-top: 32px;
    padding-top: 16px;
    border-top: 1px solid var(--border);
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 12px;
    color: var(--text-tertiary);
  }
</style>
</head>
<body>
  <div class="container">
    <div class="topbar">
      <div class="brand" aria-label="Pochette">
        <svg viewBox="0 0 256 256" aria-hidden="true">
          <path d="M24 22c-6 0-10 4-10 10v28l114 48 114-48c0-26-24-38-58-38H24zm-10 54v148c0 6 4 10 10 10h62c6 0 10-4 10-10v-58h78c38 0 68-24 68-60 0-8-1-15-4-22l-110 46-114-54z"/>
        </svg>
        <span>ochette</span>
      </div>
      <div class="meta-pill">${monthLabel} · ${escapeHtml(cur)}</div>
    </div>

    <div class="page-header">
      <h1>Monthly Financial Report</h1>
      <div class="sub">${report.transactionCount} transactions recorded · Base currency ${escapeHtml(cur)}</div>
    </div>

    <div class="hero-card">
      <div>
        <div class="hero-label">Net Cash Flow</div>
        <div class="hero-val ${netPos ? 'pos' : 'neg'}">${fmt(report.netSavingsMinor, true)}</div>
      </div>
      <div class="hero-badge" style="background:${netPos ? 'var(--income-soft)' : 'var(--expense-soft)'};color:${netPos ? 'var(--income)' : 'var(--expense)'}">
        ${report.savingsRatePct != null ? `Savings Rate ${report.savingsRatePct.toFixed(1)}%` : `${report.transactionCount} Transactions`}
      </div>
    </div>

    <div class="grid">
      <div class="card"><div class="label">Total Income</div><div class="val pos">${fmt(report.totalIncomeMinor)}</div></div>
      <div class="card"><div class="label">Total Expenses</div><div class="val neg">${fmt(report.totalExpensesMinor)}</div></div>
      <div class="card"><div class="label">Daily Burn Rate</div><div class="val">${fmt(report.dailyBurnRateMinor)}</div></div>
      <div class="card"><div class="label">Transfers (${report.transferCount})</div><div class="val xfer">${fmt(report.totalTransfersMinor)}</div></div>
    </div>

    <div class="section-head">
      <h2>Category Spending Breakdown</h2>
      <span class="section-sub">${report.categoryBreakdown.length} categories</span>
    </div>
    <div class="table-card">
      <table>
        <thead><tr><th>Category</th><th class="num">Amount</th><th class="num">Share</th><th class="num">Budget</th><th class="num">Count</th></tr></thead>
        <tbody>${categoryRows || '<tr><td colspan="5" class="muted">No expenses recorded.</td></tr>'}</tbody>
      </table>
    </div>

    <div class="section-head">
      <h2>Fixed vs. Discretionary</h2>
    </div>
    <div class="card">
      <div class="split-bar">
        <div class="split-fixed" style="width:${fixedPct.toFixed(1)}%"></div>
        <div class="split-disc" style="width:${discPct.toFixed(1)}%"></div>
      </div>
      <div class="split-legend">
        <div><span class="cat-dot" style="display:inline-block;background:var(--accent);margin-right:6px"></span>Fixed: <strong class="mono">${fmt(report.fixedVsDiscretionary.fixedMinor)}</strong> <span class="muted">(${fixedPct.toFixed(1)}%)</span></div>
        <div><span class="cat-dot" style="display:inline-block;background:var(--chart-secondary);margin-right:6px"></span>Discretionary: <strong class="mono">${fmt(report.fixedVsDiscretionary.discretionaryMinor)}</strong> <span class="muted">(${discPct.toFixed(1)}%)</span></div>
      </div>
    </div>

    <div class="section-head">
      <h2>Month Ledger</h2>
      <span class="section-sub">${report.transactionsSnapshot.length} entries</span>
    </div>
    <div class="table-card">
      <table>
        <thead><tr><th>Date</th><th>Type</th><th>Merchant</th><th>Category</th><th>Account</th><th class="num">Amount</th></tr></thead>
        <tbody>${txRows || '<tr><td colspan="6" class="muted">No transactions logged in this month.</td></tr>'}</tbody>
      </table>
    </div>

    <div class="footer">
      <span>Pochette Finance · ${monthLabel}</span>
      <span>Exported ${new Date().toISOString().slice(0, 10)}</span>
    </div>
  </div>
</body>
</html>`;
}

async function shareOrDownloadFile(params: {
  content: string;
  filename: string;
  mimeType: string;
  dialogTitle: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { content, filename, mimeType, dialogTitle } = params;

  if (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    try {
      const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Download failed.' };
    }
  }

  try {
    const FileSystem = await import('expo-file-system');
    const Sharing = await import('expo-sharing');
    const file = new FileSystem.File(FileSystem.Paths.cache, filename);
    file.create({ overwrite: true });
    await file.write(content);
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, { mimeType, dialogTitle });
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Export failed.' };
  }
}

export async function exportMonthlyReportCsv(
  report: MonthlyReport,
): Promise<{ ok: boolean; error?: string }> {
  const content = buildMonthlyReportCsv(report);
  return shareOrDownloadFile({
    content,
    filename: `pochette-report-${report.monthYear}.csv`,
    mimeType: 'text/csv',
    dialogTitle: `Export ${formatMonthYearLabel(report.monthYear)} CSV`,
  });
}

export async function exportMonthlyReportPdf(
  report: MonthlyReport,
  options: MonthlyReportHtmlOptions = {},
): Promise<{ ok: boolean; error?: string }> {
  const html = buildMonthlyReportHtml(report, options);
  const dialogTitle = `Share ${formatMonthYearLabel(report.monthYear)} PDF`;

  // Print this report's HTML on web, rather than printing the app screen.
  // The browser's print dialog can save the rendered report as a PDF.
  if (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof window.open === 'function'
  ) {
    try {
      const printWindow = window.open('', '_blank', 'width=900,height=720');
      if (!printWindow) return { ok: false, error: 'Allow pop-ups to export this report as a PDF.' };
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => printWindow.print(), 250);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'PDF export failed.' };
    }
  }

  try {
    const Print = await import('expo-print');
    const { base64 } = await Print.printToFileAsync({ html, base64: true });
    const FileSystem = await import('expo-file-system');
    const Sharing = await import('expo-sharing');
    if (!base64) throw new Error('The PDF could not be prepared for sharing.');

    const shareFile = new FileSystem.File(
      FileSystem.Paths.cache,
      `pochette-report-${report.monthYear}.pdf`,
    );
    shareFile.create({ overwrite: true });
    await shareFile.write(base64, { encoding: 'base64' });

    if (await Sharing.isAvailableAsync()) {
      try {
        await Sharing.shareAsync(shareFile.uri, {
          mimeType: 'application/pdf',
          UTI: '.pdf',
          dialogTitle,
        });
        return { ok: true };
      } catch {
        // Open the generated file in the native print UI if the share provider
        // cannot grant another app access to the PDF URL.
        await Print.printAsync({ uri: shareFile.uri });
        return { ok: true };
      }
    } else {
      await Print.printAsync({ uri: shareFile.uri });
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'PDF export failed.' };
  }
}
