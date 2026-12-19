import type { Category, CategoryKind } from '@/types/domain';

export function normalizeReceiptName(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export interface ReceiptCategory {
  categoryId: string;
  subcategoryId: string | null;
}

export function resolveReceiptCategory(
  categories: readonly Category[], kind: CategoryKind, selectedId: string | null,
): ReceiptCategory | undefined {
  const isValid = (category: Category) =>
    category.kind === kind && !category.deletedAt && !category.isArchived;
  const selected = categories.find((category) => category.id === selectedId && isValid(category));
  if (!selected) return undefined;
  if (!selected.parentId) return { categoryId: selected.id, subcategoryId: null };
  const parent = categories.find((category) => category.id === selected.parentId && !category.parentId && isValid(category));
  if (parent) return { categoryId: parent.id, subcategoryId: selected.id };
  return undefined;
}

const genericNames = new Set(['other', 'misc', 'miscellaneous', 'general', 'personal', 'uncategorized']);

// Merchant and receipt vocabulary mapped to category concepts. The destination is
// always resolved against the user's live category names, including custom ones.
const expenseConcepts = [
  { category: /\b(?:restaurants?|cafes?|dining|fast food|takeout|eating out|food)\b/, merchant: /\b(?:mcdonald(?: s)?|mc donald(?: s)?|kfc|burger king|starbucks|pizza hut|subway|restaurant|cafe|coffee shop|pizzeria)\b/, receipt: /\b(?:dine in|takeout|drive thru|big mac|mcnuggets|burger|fries|espresso|cappuccino|pizza)\b/ },
  { category: /\b(?:groceries|grocery|supermarket)\b/, merchant: /\b(?:supermarket|grocery|grocer|carrefour|spinneys|walmart|aldi|lidl|costco|trader joe s)\b/, receipt: /\b(?:grocery|produce|supermarket|zucchini|zuchinni|banana|potatoes|broccoli|brussel sprouts|grapes|lettuce|tomatoes|carrots|cucumber|apples|onions|peas|rice|flour)\b/ },
  { category: /\b(?:fuel|gasoline|petrol|gas station)\b/, merchant: /\b(?:fuel|gas station|petrol|shell|totalenergies|chevron|exxon|mobil|medco|hypco)\b/, receipt: /\b(?:unleaded|diesel|fuel pump|price per liter|price per gallon|gasoline)\b/ },
  { category: /\b(?:health|healthcare|medical|pharmacy|medicine)\b/, merchant: /\b(?:pharmacy|drugstore|clinic|hospital|walgreens|cvs)\b/, receipt: /\b(?:prescription|pharmacy|medication)\b/ },
  { category: /\b(?:transportation|transport|taxi|rideshare)\b/, merchant: /\b(?:uber|bolt|careem|lyft|taxi)\b/, receipt: /\b(?:trip fare|ride fare|taxi fare)\b/ },
  { category: /\b(?:parking)\b/, merchant: /\b(?:parking|parkmobile)\b/, receipt: /\b(?:parking fee|parking ticket|parking duration)\b/ },
  { category: /\b(?:subscriptions|subscription)\b/, merchant: /\b(?:netflix|spotify|apple music|google one)\b/, receipt: /\b(?:monthly subscription|annual subscription|membership renewal)\b/ },
];

export function matchReceiptCategory(
  categories: readonly Category[],
  kind: CategoryKind,
  merchant: string | undefined,
  lines: readonly string[],
  rememberedId: string | null,
): ReceiptCategory | undefined {
  const remembered = resolveReceiptCategory(categories, kind, rememberedId);
  if (remembered) return remembered;
  const name = normalizeReceiptName(merchant ?? '');
  const textLines = lines.map((line) => ` ${normalizeReceiptName(line)} `);
  let highestScore = 0;
  let match: ReceiptCategory | undefined;
  for (const category of categories) {
    const value = normalizeReceiptName(category.name);
    if (value.length < 4 || genericNames.has(value)) continue;
    const candidate = resolveReceiptCategory(categories, kind, category.id);
    if (!candidate) continue;
    const phrase = ` ${value} `;
    const conceptScore = kind === 'expense' ? Math.max(0, ...expenseConcepts.map(concept => {
      if (!concept.category.test(value)) return 0;
      if (concept.merchant.test(name)) return 3;
      return textLines.filter(line => concept.receipt.test(line)).length >= 2 ? 2 : 0;
    })) : 0;
    const score = Math.max(conceptScore, name === value ? 5 :
      ` ${name} `.includes(phrase) ? 4 :
      textLines.filter((line) => line.includes(phrase)).length >= 2 ? 2 : 0);
    if (score > highestScore) {
      highestScore = score;
      match = candidate;
    } else if (score && score === highestScore) {
      match = undefined;
    }
  }
  return match;
}
