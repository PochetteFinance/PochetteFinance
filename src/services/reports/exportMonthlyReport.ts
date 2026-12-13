import type { MonthlyReport } from '@/types/domain';
import { formatMoney, formatPercentage } from '@/utils/money';
import { formatMonthYearLabel } from './monthlyReportEngine';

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

export function buildMonthlyReportHtml(report: MonthlyReport): string {
  const monthLabel = escapeHtml(formatMonthYearLabel(report.monthYear));
  const cur = report.baseCurrency;
  const fmt = (minor: number, showSign = false) =>
    escapeHtml(formatMoney(minor, cur, { showSign }));

  const categoryRows = report.categoryBreakdown
    .map(
      (c) => `
      <tr>
        <td>${escapeHtml(c.categoryName)}</td>
        <td class="num">${fmt(c.amountMinor)}</td>
        <td class="num">${c.sharePct.toFixed(1)}%</td>
        <td class="num">${c.budgetLimitMinor != null ? fmt(c.budgetLimitMinor) : '—'}</td>
        <td class="num">${c.transactionCount}</td>
      </tr>`,
    )
    .join('');

  const txRows = report.transactionsSnapshot
    .map(
      (tx) => `
      <tr>
        <td>${escapeHtml(tx.occurredAt.slice(0, 10))}</td>
        <td style="text-transform:capitalize">${escapeHtml(tx.type)}</td>
        <td>${escapeHtml(tx.merchant || tx.categoryName || 'Transaction')}</td>
        <td>${escapeHtml(tx.categoryName ?? '—')}</td>
        <td>${escapeHtml(tx.toAccountName ? `${tx.accountName} → ${tx.toAccountName}` : tx.accountName)}</td>
        <td class="num">${escapeHtml(formatMoney(tx.amountMinor, tx.currencyCode))}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Monthly Report — ${monthLabel}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; margin: 32px; line-height: 1.45; }
  h1 { margin: 0 0 4px; font-size: 24px; }
  .sub { color: #6B7280; font-size: 13px; margin-bottom: 24px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 24px; }
  .card { border: 1px solid #E5E7EB; border-radius: 10px; padding: 12px 14px; }
  .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #6B7280; }
  .val { font-size: 18px; font-weight: 700; margin-top: 4px; }
  .pos { color: #15803D; }
  .neg { color: #B91C1C; }
  h2 { font-size: 16px; margin: 24px 0 10px; border-bottom: 1px solid #E5E7EB; padding-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 8px 6px; border-bottom: 1px solid #F3F4F6; text-align: left; }
  th { font-size: 11px; text-transform: uppercase; color: #6B7280; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  @media print { body { margin: 16px; } }
</style>
</head>
<body>
  <h1>${monthLabel} — Monthly Financial Report</h1>
  <div class="sub">Generated by Pochette Finance · Base currency: ${escapeHtml(cur)} · ${report.transactionCount} transactions</div>

  <div class="grid">
    <div class="card"><div class="label">Total Income</div><div class="val pos">${fmt(report.totalIncomeMinor)}</div></div>
    <div class="card"><div class="label">Total Expenses</div><div class="val neg">${fmt(report.totalExpensesMinor)}</div></div>
    <div class="card"><div class="label">Net Cash Flow</div><div class="val ${report.netSavingsMinor >= 0 ? 'pos' : 'neg'}">${fmt(report.netSavingsMinor, true)}</div></div>
    <div class="card"><div class="label">Daily Burn Rate</div><div class="val">${fmt(report.dailyBurnRateMinor)}</div></div>
    <div class="card"><div class="label">Savings Rate</div><div class="val">${report.savingsRatePct != null ? `${report.savingsRatePct.toFixed(1)}%` : '—'}</div></div>
    <div class="card"><div class="label">Transfers (${report.transferCount})</div><div class="val">${fmt(report.totalTransfersMinor)}</div></div>
  </div>

  <h2>Category Spending Breakdown</h2>
  <table>
    <thead><tr><th>Category</th><th class="num">Amount</th><th class="num">Share</th><th class="num">Budget</th><th class="num">Count</th></tr></thead>
    <tbody>${categoryRows || '<tr><td colspan="5">No expenses recorded.</td></tr>'}</tbody>
  </table>

  <h2>Fixed vs. Discretionary</h2>
  <p>Fixed: <strong>${fmt(report.fixedVsDiscretionary.fixedMinor)}</strong> (${report.fixedVsDiscretionary.fixedPct.toFixed(1)}%) · Discretionary: <strong>${fmt(report.fixedVsDiscretionary.discretionaryMinor)}</strong> (${report.fixedVsDiscretionary.discretionaryPct.toFixed(1)}%)</p>

  <h2>Month Ledger</h2>
  <table>
    <thead><tr><th>Date</th><th>Type</th><th>Merchant</th><th>Category</th><th>Account</th><th class="num">Amount</th></tr></thead>
    <tbody>${txRows || '<tr><td colspan="6">No transactions logged in this month.</td></tr>'}</tbody>
  </table>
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

export async function exportMonthlyReportPrintable(
  report: MonthlyReport,
): Promise<{ ok: boolean; error?: string }> {
  const html = buildMonthlyReportHtml(report);

  // On web, open a clean print dialog so the user can Save as PDF directly
  if (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof window.open === 'function'
  ) {
    try {
      const printWin = window.open('', '_blank', 'width=900,height=720');
      if (printWin) {
        printWin.document.open();
        printWin.document.write(html);
        printWin.document.close();
        printWin.focus();
        setTimeout(() => printWin.print(), 250);
        return { ok: true };
      }
    } catch {
      // Fall through to HTML download if popup is blocked
    }
  }

  return shareOrDownloadFile({
    content: html,
    filename: `pochette-report-${report.monthYear}.html`,
    mimeType: 'text/html',
    dialogTitle: `Share ${formatMonthYearLabel(report.monthYear)} Report`,
  });
}
