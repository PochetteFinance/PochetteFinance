import type { Category, DateRange } from '@/types/domain';
import { CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import { endOfDayIso, getPeriodRange, startOfDayIso, toDateKey } from '@/utils/date';
import { parseAmountToMinor } from '@/utils/money';
import { Missing, VoiceError } from './types';

export function normalize(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[’']/g, '').replace(/([a-z])\-([a-z])/g, '$1 $2')
    .replace(/[?!;:"]/g, ' ').replace(/[.,](?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
}

const units = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'x x twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const powers: Record<string, number> = { thousand: 1000, million: 1000000, billion: 1000000000 };
const numberTokens = [...units, ...tens.slice(2), ...Object.keys(powers), 'hundred', 'point', 'and'].join('|');
const numbers = new RegExp('(?:\\b(?:' + numberTokens + ')\\b|\\d[\\d,]*(?:\\.\\d+)?[km]?(?=\\b|[^a-z0-9.])|\\.\\d+)', 'g');

function formatScaledDecimal(value: number) {
  if (!Number.isFinite(value) || value < 0) throw new VoiceError('Say one clear amount, for example “twenty five dollars”.');
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

function spoken(input: string[]) {
  // Colloquial two-part decimals like "twelve fifty" (12.50) or "four twenty five" (4.25)
  if (input.length === 2 || input.length === 3) {
    const firstUnit = units.indexOf(input[0]);
    const firstTen = tens.indexOf(input[0]);
    if (firstUnit >= 1 && firstUnit <= 19) {
      if (input.length === 2) {
        const secondTen = tens.indexOf(input[1]);
        const secondUnit = units.indexOf(input[1]);
        if (secondTen >= 2) return firstUnit + '.' + String(secondTen * 10);
        if (secondUnit >= 10 && secondUnit <= 19) return firstUnit + '.' + String(secondUnit);
      } else if (input.length === 3) {
        const secondTen = tens.indexOf(input[1]);
        const thirdUnit = units.indexOf(input[2]);
        if (secondTen >= 2 && thirdUnit >= 1 && thirdUnit <= 9) {
          return firstUnit + '.' + String(secondTen * 10 + thirdUnit);
        }
      }
    } else if (firstTen >= 2 && input.length === 2) {
      // e.g. "twenty fifty" -> 20.50
      const secondTen = tens.indexOf(input[1]);
      if (secondTen >= 2) return String(firstTen * 10) + '.' + String(secondTen * 10);
    }
  }
  let sum = 0;
  let part = 0;
  let previousPower = Infinity;
  let hundred = false;
  let previous = '';
  const invalid = () => { throw new VoiceError('Say one clear amount, for example “twenty five dollars”.'); };
  for (let i = 0; i < input.length; i++) {
    const word = input[i];
    if (word === 'and') {
      if (!previous || previous === 'and' || i === input.length - 1 || !hundred && !sum) invalid();
    } else if (word === 'point') {
      const decimals = input.slice(i + 1).map(digit => {
        const value = units.indexOf(digit);
        if (value >= 0 && value <= 9) return value;
        if (/^\d+$/.test(digit)) return digit;
        return invalid();
      });
      if (!decimals.length) invalid();
      return String(sum + part) + '.' + decimals.join('');
    } else if (word === 'hundred') {
      if (hundred || !part || part > 99) invalid();
      part *= 100;
      hundred = true;
    } else if (powers[word]) {
      if (!part || previousPower <= powers[word]) invalid();
      previousPower = powers[word];
      sum += part * previousPower;
      part = 0;
      hundred = false;
    } else {
      const afterNumber = previous && previous !== 'hundred' && previous !== 'and' && !powers[previous];
      const unit = units.indexOf(word);
      if (afterNumber && !(tens.includes(previous) && unit > 0 && unit < 10)) invalid();
      if (unit >= 0) part += unit;
      else if (tens.includes(word)) part += tens.indexOf(word) * 10;
      else if (/^\d+(?:\.\d+)?$/.test(word)) {
        // Allow decimal multiplier before a power word, e.g. "1.5 million" or "2.5 thousand"
        if (word.includes('.') && (!input[i + 1] || !powers[input[i + 1]])) invalid();
        part += Number(word);
      } else invalid();
    }
    previous = word;
  }
  return formatScaledDecimal(sum + part);
}

function preprocessSpokenAmount(raw: string): string {
  return raw
    .replace(/\bhalf (?:a )?(thousand|million|billion)\b/g, (_, unit: string) => {
      const scale = unit === 'thousand' ? 500 : unit === 'million' ? 500000 : 500000000;
      return String(scale);
    })
    .replace(/\ba (hundred|thousand|million|billion)\b/g, 'one $1')
    .replace(/\ba (dollar|buck|euro|pound|lira|riyal|dirham|dinar|franc)\b/g, 'one $1');
}

export function numberValue(rawValue: string): string | undefined {
  const value = preprocessSpokenAmount(rawValue);
  if (/[-−]\s*[$£€]?\s*\d|\b(minus|negative)\b/.test(value)) throw new VoiceError('Use a positive amount.');
  const matches = Array.from(value.matchAll(numbers)).filter(m => m[0] !== 'and' && m[0] !== 'point');
  if (!matches.length) return;
  const start = matches[0].index!;
  const last = matches[matches.length - 1];
  const number = value.slice(start, last.index! + last[0].length);
  const trailing = value[last.index! + last[0].length] ?? '';
  if ((/\d(?:,\d+)+/.test(number) && !/^\d{1,3}(,\d{3})+(?:\.\d+)?$/.test(number)) ||
      /\d[.,]$/.test(number) || /[a-z0-9.]/.test(trailing) ||
      /[a-z.]/.test(value[start - 1] ?? '')) throw new VoiceError('Please enter one amount with a decimal point if needed.');
  const suffixed = number.match(/^(\d[\d,]*(?:\.\d+)?)([km])$/);
  if (suffixed) {
    const base = Number(suffixed[1].replace(/,/g, ''));
    const mult = suffixed[2] === 'k' ? 1000 : 1000000;
    return formatScaledDecimal(base * mult);
  }
  if (/^(?:\d[\d,]*|\.\d+)(?:\.\d+)?$/.test(number)) return number.replace(/,/g, '');
  return spoken(number.split(' '));
}

const moneyWords: Record<string, string> = {
  'lebanese pounds': 'LBP', 'lebanese pound': 'LBP', 'lebanese lira': 'LBP', 'lebanese liras': 'LBP',
  'british pounds': 'GBP', 'british pound': 'GBP', 'us dollars': 'USD', 'us dollar': 'USD',
  'canadian dollars': 'CAD', 'canadian dollar': 'CAD', 'australian dollars': 'AUD', 'australian dollar': 'AUD',
  'kuwaiti dinars': 'KWD', 'kuwaiti dinar': 'KWD', 'jordanian dinars': 'JOD', 'jordanian dinar': 'JOD',
  'egyptian pounds': 'EGP', 'egyptian pound': 'EGP', 'turkish lira': 'TRY', 'turkish liras': 'TRY',
  'saudi riyals': 'SAR', 'saudi riyal': 'SAR', 'swiss francs': 'CHF', 'swiss franc': 'CHF',
  'uae dirhams': 'AED', 'uae dirham': 'AED', dirhams: 'AED', dirham: 'AED', riyals: 'SAR', riyal: 'SAR',
  dollars: 'USD', dollar: 'USD', buck: 'USD', bucks: 'USD',
  euros: 'EUR', euro: 'EUR', pounds: 'GBP', pound: 'GBP', yen: 'JPY', 'ca$': 'CAD', 'a$': 'AUD',
  '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY',
};
const currencyPattern = new RegExp('\\b(?:' + Object.keys(moneyWords).filter(k => !/[$€£¥]/.test(k)).join('|') +
  '|' + Object.keys(CURRENCIES).filter(c => c !== 'TRY').join('|') + ')\\b|\\b(?:ca|a)\\$|[$€£¥]', 'gi');

export function currency(text: string) {
  const codes = new Set((text.match(currencyPattern) ?? []).map(token => moneyWords[token.toLowerCase()] ?? token.toUpperCase()));
  if (codes.size > 1) throw new VoiceError('Please specify a single source currency.');
  if (/\b(?:rupees?|pesos?|yuan|inr|rub|cny|mxn|bitcoin|crypto|francs?|dinars?)\b/.test(text.replace(currencyPattern, ''))) {
    throw new VoiceError('Use a currency supported by Pochette.');
  }
  return Array.from(codes)[0];
}

export function currencyCodesInText(text: string): string[] {
  const found: string[] = [];
  for (const token of text.match(currencyPattern) ?? []) {
    const code = moneyWords[token.toLowerCase()] ?? token.toUpperCase();
    if (!found.includes(code)) found.push(code);
  }
  return found;
}

export function money(text: string, code: string): number {
  if (!Object.prototype.hasOwnProperty.call(CURRENCIES, code)) throw new VoiceError('Choose a supported currency.');
  const requested = currency(text);
  if (requested && requested !== code) throw new VoiceError('Choose an account or amount in ' + code + '.');
  const split = text.match(/^(.*?)\bcents?\b(.*)$/);
  let amount: string | undefined;
  if (split && getCurrencyInfo(code).minorUnitDigits === 2) {
    if (numberValue(split[2])) throw new VoiceError('Give one amount at a time.');
    const [major, minor] = split[1].trim().split(/\s+(?:dollars?|bucks?|euros?)\s+/);
    const cents = numberValue((minor ?? major).replace(/^and /, ''));
    if (!cents || !/^\d{1,2}$/.test(cents)) throw new VoiceError('Please state the amount as a decimal.');
    const whole = minor ? numberValue(major) : '0';
    if (!whole || !/^\d+$/.test(whole)) throw new VoiceError('Please state the amount as a decimal.');
    amount = whole + '.' + cents.padStart(2, '0');
  } else {
    if (/\bcents?\b/.test(text)) throw new VoiceError('Please state the amount as a decimal.');
    amount = numberValue(text);
  }
  if (amount === undefined) throw new Missing('amount', 'What amount should I use?');
  const value = parseAmountToMinor(amount, code);
  if (!value || !Number.isSafeInteger(value) || (amount.split('.')[1]?.length ?? 0) > getCurrencyInfo(code).minorUnitDigits) {
    throw new VoiceError('Use a positive amount with the right precision for ' + code + '.');
  }
  return value;
}

export function stripMoney(value: string) {
  return preprocessSpokenAmount(value).replace(currencyPattern, ' ').replace(numbers, ' ').replace(/\bcents?\b/g, ' ').replace(/\s+/g, ' ').trim();
}

const monthNames: Record<string, number> = {
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3, may: 4,
  june: 5, jun: 5, july: 6, jul: 6, august: 7, aug: 7, september: 8, sep: 8, sept: 8,
  october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11,
};
const monthPatternSource = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)';
const dayCountPattern = '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty)';

export const datePattern = new RegExp(
  '\\b(?:' +
    '(?:the )?day before yesterday|' +
    'today|yesterday(?:s)?|tomorrow|' +
    'a week ago|' +
    '(?:last|this|next) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|' +
    '\\d{4}-\\d\\d-\\d\\d|' +
    monthPatternSource + ' \\d{1,2}(?:st|nd|rd|th)?(?: \\d{4})?|' +
    '(?:the )?\\d{1,2}(?:st|nd|rd|th)? (?:of )?' + monthPatternSource + '(?: \\d{4})?|' +
    dayCountPattern + ' days? ago' +
  ')\\b',
);
export const periodPattern = /\b(?:(?:last|this|past|previous|current) (?:week|month|quarter|year|(?:\d{1,3}|seven|fourteen|thirty|ninety) days)|(?:the )?day before yesterday|today|yesterdays?|tomorrow|\d{4}-\d\d-\d\d)\b/;

function offsetDay(now: Date, days: number) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, now.getHours(), now.getMinutes(), now.getSeconds());
}
export function singleDay(text: string, now: Date, preferFuture = false) {
  const matches = text.match(new RegExp(datePattern, 'g'));
  if (!matches) return undefined;
  if (matches.length > 1) throw new VoiceError('Please specify one date.');
  const day = matches[0];
  if (/^\d{4}/.test(day)) {
    const parsed = new Date(day + 'T12:00:00');
    if (toDateKey(parsed) !== day) throw new VoiceError('That calendar date is invalid.');
    return parsed;
  }
  if (day === 'day before yesterday' || day === 'the day before yesterday') {
    return offsetDay(now, -2);
  }
  if (day === 'a week ago') {
    return offsetDay(now, -7);
  }
  const monthFirst = day.match(new RegExp('^(' + monthPatternSource + ') (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?$'));
  const dayFirst = !monthFirst
    ? day.match(new RegExp('^(?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(' + monthPatternSource + ')(?: (\\d{4}))?$'))
    : null;
  if (monthFirst || dayFirst) {
    const monthIdx = monthNames[monthFirst ? monthFirst[1] : dayFirst![2]];
    const dayNum = Number(monthFirst ? monthFirst[2] : dayFirst![1]);
    const explicitYear = monthFirst ? monthFirst[3] : dayFirst![3];
    let year = explicitYear ? Number(explicitYear) : now.getFullYear();
    const buildDate = (y: number) => new Date(y, monthIdx, dayNum, 12, 0, 0);
    let candidate = buildDate(year);
    if (candidate.getMonth() !== monthIdx || candidate.getDate() !== dayNum) {
      throw new VoiceError('That calendar date is invalid.');
    }
    if (!explicitYear) {
      const todayKey = toDateKey(now);
      const candKey = toDateKey(candidate);
      if (preferFuture && candKey < todayKey) {
        year += 1;
        candidate = buildDate(year);
      } else if (!preferFuture && candKey > todayKey) {
        year -= 1;
        candidate = buildDate(year);
      }
      if (candidate.getMonth() !== monthIdx || candidate.getDate() !== dayNum) {
        throw new VoiceError('That calendar date is invalid.');
      }
    }
    return candidate;
  }
  if (day.endsWith('ago')) {
    const offset = Number(numberValue(day));
    if (offset > 36500) throw new VoiceError('Use a recent date.');
    return offsetDay(now, -offset);
  }
  if (day.includes(' ')) {
    const [direction, name] = day.split(' ');
    const weekday = 'sunday monday tuesday wednesday thursday friday saturday'.split(' ').indexOf(name);
    const delta = weekday - now.getDay();
    return offsetDay(now, direction === 'next' && delta <= 0 ? delta + 7 : direction === 'last' && delta >= 0 ? delta - 7 : delta);
  }
  return offsetDay(now, day.startsWith('yesterday') ? -1 : day === 'tomorrow' ? 1 : 0);
}

export function dateRange(text: string, now: Date): DateRange {
  const day = singleDay(text, now);
  if (day) return { startIso: startOfDayIso(day), endIso: endOfDayIso(day), preset: 'custom', label: toDateKey(day) };
  const days = text.match(/\b(?:last|past) (\d{1,3}|seven|fourteen|thirty|ninety) days\b/);
  if (days) {
    const count = Number(numberValue(days[1]));
    if (!count) throw new VoiceError('Use a positive number of days.');
    return { startIso: startOfDayIso(offsetDay(now, 1 - count)), endIso: endOfDayIso(now), preset: 'custom', label: 'last ' + count + ' days' };
  }
  const preset = text.match(/\b(week|month|quarter|year)\b/)?.[0] as DateRange['preset'] | undefined;
  const prior = /\b(last|previous|past) (week|month|quarter|year)\b/.test(text);
  const range = getPeriodRange(preset ?? 'month', prior ? -1 : 0, undefined, undefined, now);
  return prior ? range : { ...range, endIso: endOfDayIso(now) };
}

export const contains = (text: string, name: string) => Boolean(name) && (' ' + text + ' ').includes(' ' + name + ' ');

function editDistance(left: string, right: string, maxEdits: number) {
  if (Math.abs(left.length - right.length) > maxEdits) return maxEdits + 1;
  const rows = left.length + 1;
  const cols = right.length + 1;
  const dp: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) dp[i][0] = i;
  for (let j = 0; j < cols; j++) dp[0][j] = j;
  for (let i = 1; i < rows; i++) {
    let rowMin = maxEdits + 1;
    for (let j = 1; j < cols; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      let best = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && left[i - 1] === right[j - 2] && left[i - 2] === right[j - 1]) {
        best = Math.min(best, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = best;
      if (best < rowMin) rowMin = best;
    }
    if (rowMin > maxEdits) return maxEdits + 1;
  }
  return dp[left.length][right.length];
}

function similar(left: string, right: string) {
  if (left.length < 4 || right.length < 4) return false;
  const limit = left.length >= 6 && right.length >= 6 ? 2 : 1;
  return editDistance(left, right, limit) <= limit;
}

function phoneticKey(value: string) {
  const cleaned = value.replace(/[^a-z0-9]/g, '');
  if (cleaned.length < 4) return '';
  const mapped = cleaned
    .replace(/ph/g, 'f')
    .replace(/wh/g, 'w')
    .replace(/ck|q|c(?=[aou]|$)/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/y/g, 'i')
    .replace(/([a-z])\1+/g, '$1');
  return mapped[0] + mapped.slice(1).replace(/[aeiouh]/g, '');
}

export function matchNamed<T extends { name: string }>(text: string, items: readonly T[], fuzzy = true): T | undefined {
  const normalized = normalize(text);
  const compactText = normalized.replace(/\s+/g, '');
  const named = items.map(item => ({ item, name: normalize(item.name) })).filter(entry => entry.name);
  const exact = named.filter(entry => {
    if (contains(normalized, entry.name)) return true;
    // Match spaced-out acronyms like "o m t" -> "omt" or "b l o m" -> "blom".
    const compactName = entry.name.replace(/\s+/g, '');
    return compactName.length >= 3 && compactName.length <= 5 &&
      !entry.name.includes(' ') &&
      compactText === compactName;
  });
  let candidates = exact.filter(entry => !exact.some(other => other.name !== entry.name && contains(other.name, entry.name)));
  if (!candidates.length && fuzzy) {
    const words = normalized.split(' ');
    candidates = named.filter(({ name }) => {
      const width = name.split(' ').length;
      for (let i = 0; i <= words.length - width; i++) {
        if (similar(words.slice(i, i + width).join(' '), name)) return true;
      }
      return false;
    });
    if (!candidates.length) {
      candidates = named.filter(({ name }) => {
        const targetKey = phoneticKey(name);
        if (targetKey.length < 3) return false;
        const width = name.split(' ').length;
        for (let i = 0; i <= words.length - width; i++) {
          const sliceKey = phoneticKey(words.slice(i, i + width).join(' '));
          if (sliceKey && sliceKey === targetKey) return true;
        }
        return false;
      });
    }
  }
  if (candidates.length > 1) throw new VoiceError('I found several matches. Give the full name of just one.');
  return candidates[0]?.item;
}

const aliases: Record<string, string[]> = {
  fuel: ['gas', 'petrol', 'gasoline', 'diesel'], groceries: ['grocery', 'supermarket', 'food'],
  'car maintenance': ['maintenance', 'oil change', 'tires', 'car repair', 'repair', 'car wash'],
  'restaurants & cafes': ['lunch', 'dinner', 'breakfast', 'coffee', 'restaurant', 'cafe', 'dining', 'brunch', 'takeout', 'takeaway', 'sandwich', 'pizza', 'latte', 'espresso'],
  transportation: ['transport', 'bus', 'taxi', 'uber', 'cab', 'metro', 'train fare'], subscriptions: ['netflix', 'spotify', 'subscription'],
  housing: ['rent'], salary: ['paycheck', 'pay cheque', 'wages'], health: ['doctor', 'pharmacy'],
  'bills & utilities': ['electricity', 'water bill', 'internet'], 'car insurance': ['insurance'],
};

export function isCategoryAlias(value: string, category: Category) {
  if (!value) return false;
  const name = normalize(category.name);
  return name === value || Boolean(aliases[name]?.includes(value));
}

// Fragments without a verb must name a whole category or alias. Fuzzy
// substrings are useful inside a purchase, but too broad to infer one.
export function isExpenseLabel(value: string, categories: readonly Category[]) {
  return !!value && categories.some(item => {
    if (item.deletedAt || item.isArchived || item.kind !== 'expense') return false;
    return isCategoryAlias(value, item);
  });
}

export function matchCategory(text: string, items: readonly Category[]): Category | undefined {
  const exact = matchNamed(text, items, false);
  if (exact) return exact;
  const named = items.filter(item => aliases[normalize(item.name)]?.some(alias => contains(normalize(text), alias)));
  if (named.length > 1) throw new VoiceError('Which category? Please name just one.');
  return named[0] ?? matchNamed(text, items);
}
