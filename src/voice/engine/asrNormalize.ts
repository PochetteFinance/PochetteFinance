import type { Account } from '@/types/domain';

const CURRENCY_UNIT = '(?:dollars?|usd|bucks?|euros?|eur|pounds?|gbp|lbp|lebanese pounds?|lebanese liras?|aed|sar|cad|aud|chf|jpy|egp|jod|kwd|cents?)';
const NUMBER_WORD_OR_DIGIT = '(?:\\d+(?:[.,]\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)';

/**
 * Repairs systematic speech-to-text artifacts in financial commands while
 * leaving arbitrary notes, dates, and confirmation phrases untouched.
 */
export function repairAsrTranscript(raw: string, accounts: readonly Account[] = []): string {
  let text = raw.trim();
  if (!text) return text;

  // Normalize spaced currency symbols and European decimal commas before currency units.
  text = text
    .replace(/([$€£¥])\s+(\d)/g, '$1$2')
    .replace(/(\d+(?:[.,]\d+)?)\s*([$€£¥])(?=\s|$)/g, '$2$1')
    .replace(new RegExp(`\\b(\\d+),(\\d{2})\\s+(${CURRENCY_UNIT})\\b`, 'gi'), '$1.$2 $3')
    .replace(/\bu\.?\s*s\.?\s+dollars?\b/gi, 'usd')
    .replace(/\bl\.?\s*b\.?\s*p\.?\b/gi, 'lbp')
    .replace(/\b(\d+(?:\.\d+)?)\s+(?:dolor|dolars|dollers|doller)\b/gi, '$1 dollars')
    .replace(new RegExp(`\\b(${NUMBER_WORD_OR_DIGIT})\\s+(?:box|backs)\\b`, 'gi'), '$1 bucks');

  // Repair high-frequency accented-English homophones in strict financial contexts only.
  text = text
    .replace(/\badd\s+(?:and|an|a)\s+(?:expanse|expence|expen(?:s|c)e|spend)\b/gi, 'add an expense')
    .replace(/\badd\s+and\s+expense\b/gi, 'add an expense')
    .replace(/\badd\s+and\s+income\b/gi, 'add an income')
    .replace(/\b(?:pay\s+check|pay\s+cheque)\b/gi, 'paycheck')
    .replace(/\bwon\s+(dollar|dollars|hundred|thousand|buck|bucks|euro|euros|pound|pounds)\b/gi, 'one $1')
    .replace(
      new RegExp(`\\b(spent|spend|paid|pay|add|record|log|transfer|received|earned|got)\\s+(?:an?\\s+)?(?:for|fore)\\s+(${CURRENCY_UNIT})\\b`, 'gi'),
      '$1 four $2',
    )
    .replace(
      new RegExp(`\\b(spent|spend|paid|pay|add|record|log|transfer|received|earned|got)\\s+(?:an?\\s+)?to\\s+(${CURRENCY_UNIT})\\b`, 'gi'),
      '$1 two $2',
    )
    .replace(
      new RegExp(`\\b(spent|spend|paid|pay|add|record|log|transfer|received|earned|got)\\s+(?:an?\\s+)?ate\\s+(${CURRENCY_UNIT})\\b`, 'gi'),
      '$1 eight $2',
    )
    // "I sent 15 dollars on lunch" -> "I spent 15 dollars on lunch" (keeps "sent 15 to John" untouched).
    .replace(
      new RegExp(`^(i\\s+)?(?:just\\s+)?(?:sent|send)\\s+((?:[$€£¥]?\\s*${NUMBER_WORD_OR_DIGIT}(?:\\s+${CURRENCY_UNIT})?))\\s+(on|for|at)\\s+(.+)$`, 'i'),
      '$1spent $2 $3 $4',
    )
    // Natural non-native phrasing for spending queries.
    .replace(/^how much i (?:spent|spend)\b/i, 'how much did i spend')
    .replace(/^what did i spent\b/i, 'how much did i spend');

  // Map "cache" -> "cash" after an account preposition only when an active Cash wallet exists.
  const activeAccounts = accounts.filter((a) => !a.deletedAt && !a.isArchived);
  const hasCashAccount = activeAccounts.some((a) => a.name.toLowerCase().includes('cash'));
  if (hasCashAccount) {
    text = text.replace(/\b(from|using|with|into|to|in|via|out of)\s+(my\s+|the\s+)?cache\b/gi, '$1 $2cash');
  }

  // Map bare "<amount> lira/liras/l.l." -> "<amount> lbp" when the ledger uses LBP (and not TRY).
  const hasLbp = activeAccounts.some((a) => a.currencyCode === 'LBP');
  const hasTry = activeAccounts.some((a) => a.currencyCode === 'TRY');
  if (hasLbp && !hasTry) {
    text = text.replace(
      new RegExp(`\\b(${NUMBER_WORD_OR_DIGIT}[km]?)\\s+(?:liras?|l\\.\\s*l\\.?)\\b`, 'gi'),
      '$1 lbp',
    );
  }

  return text.replace(/\s+/g, ' ').trim();
}
