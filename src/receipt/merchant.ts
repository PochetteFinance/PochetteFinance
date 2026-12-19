// Merchant names are optional. A receipt header needs business evidence before
// it is safe to use as a payee. In particular, a customer name can precede a logo.
const business = /\b(?:sdn\.?\s*bhd\.?|s\s*\/\s*b|s\.?\s*a\.?\s*l\.?|bhd|llc|ltd|limited|inc|corp(?:oration)?|company|enterprise|trading|perniagaan|resources|industries|group|co\.?|store|shop|mart|market|supermarket|charcutier|grocer(?:y|s)?|restaurant|restoran|bistro|caf[eé]|coffee|bakery|pizzeria|pizza|grill|kitchen|diner|depot|fuel|petrol|station|pharmacy|clinic|hospital|hardware|electrical|book(?:s|shop)?|stationery|motor|automotive|hotel|parking|salon|boutique|mcdonald(?:['’]s)?|starbucks|kfc|burger king|carrefour|spinneys|walmart|shell|netflix|spotify|uber|ikea|aldi|lidl|costco|target|adidas|nike)\b/i;
const legalName = /\b(?:sdn\.?\s*bhd\.?|s\s*\/\s*b|s\.?\s*a\.?\s*l\.?|bhd|llc|ltd|limited|inc|corp(?:oration)?|enterprise|trading|perniagaan|co\.?)\s*\.?$/i;
const legalSuffixOnly = /^(?:sdn\.?\s*bhd\.?|s\s*\/\s*b|bhd|llc|ltd|limited|inc|corp(?:oration)?|enterprise|trading|co\.?)\s*$/i;
const businessDescriptor = /^(?:bistro|caf[eé]|restaurant|restoran|shop|store|supermarket|market|grocery|grocer|groceries|bakery|coffee)(?:\s*(?:&|and|\/)?\s*(?:bistro|caf[eé]|restaurant|restoran|shop|store|supermarket|market|grocery|grocer|groceries|bakery|coffee))*$/i;
const address = /\b(?:street|st\.|road|rd\.|avenue|ave\.|boulevard|lane|drive|jalan|jln|taman|bandar|seksyen|postal|postcode|zip|suite|floor|level|building|block|lot|unit|branch)\b|^(?:no\.?\s*[:.#-]?\s*\d|\d{3,}\s+)|,\s*[A-Z]{2}\s+\d{5}\b/i;
const metadata = /\b(?:invoice|receipt|welcome|thank(?:s| you)|tel(?:ephone)?|phone|fax|cashier|operator|terminal|payment|transaction|currency|subtotal|total|discount|change|quantity|auth(?:orization)?|vat|gst|tax|www|customer|member(?:ship)?|registration|reg\.?\s*no|reference|order\s*(?:no|#|\d)|date|time|bill\s+to|ship\s+to|sold\s+to|served\s+by)\b|@|https?:\/\/|\.(?:com|net|org)\b/i;
const generic = /^(?:dine\s*in|take\s*out|eat\s*in|drive\s*thru|order|visa|mastercard|auth|debit|credit|cash|sale|customer|table|server|original|copy|duplicate|description|item|qty|amount|formerly known as|licensee of|posted)\b|^(?:restaurant|supermarket|shop|store|caf[eé])\s*$/i;

function cleanName(line: string) {
  const value = line.replace(/^(?:merchant|payee|sold\s+by|retailer)\s*:\s*/i, '')
    .replace(/\s+#\s*\d+\s*$/, '').trim();
  const registration = value.match(/^(.*)\s+\(\d{4,}[\s-]*[A-Z0-9]?\)$/i);
  return registration && legalName.test(registration[1]) ? registration[1] : value;
}

function plausibleName(value: string) {
  if (value.length < 3 || value.length > 90 || metadata.test(value) || address.test(value) && !legalName.test(value)) return false;
  if (generic.test(value)) return false;
  if (/\d{4,}|[\\*]|\d+[.,]\d{2}\b|^\d+\s*$|^\(?[A-Z]{0,4}\d+[-/]?[A-Z0-9]*\)?$/i.test(value)) return false;
  if (/^\d/.test(value) && !business.test(value)) return false;
  if (/[/]/.test(value) && !legalName.test(value)) return false;
  if (legalSuffixOnly.test(value) || businessDescriptor.test(value)) return false;
  const letters = value.match(/\p{L}/gu)?.length ?? 0;
  return letters >= 3 && letters >= value.length * 0.42;
}

export function findReceiptMerchant(lines: readonly string[]): string | undefined {
  const candidates: { value: string; score: number; index: number }[] = [];
  const header = lines.slice(0, 12);
  let enteredBody = false;
  for (const [index, line] of header.entries()) {
    // Once the receipt reaches priced products, their brand names are items,
    // not plausible payees (especially on a photo with its header cropped off).
    if (/\b\d[.,]\d{2}\b/.test(line) && /[$€£]|\b(?:USD|EUR|LBP|RM|MYR)\b/i.test(line) && !/\b(?:total|cash|change|tax|vat|gst|rate|exchange)\b/i.test(line)) break;
    if (/\b(?:item\s+description|description\s+qty|qty\s+|quantity\s+|unit\s+price|cashier\s*:|dine\s*in|order\s*[#\d]|invoice\s*(?:no|#|\d)|receipt\s*(?:no|#|\d)|subtotal)\b/i.test(line)) enteredBody = true;
    const value = cleanName(line);
    if (!plausibleName(value)) continue;
    const explicit = /^(?:merchant|payee|sold\s+by|retailer)\s*:/i.test(line);
    const company = legalName.test(value);
    const businessName = business.test(value);
    if (enteredBody && !explicit && !company && !(businessName && candidates.length === 0)) continue;
    const next = header[index + 1] ?? '';
    const later = header.slice(index + 1, index + 4);
    const immediatelyFollowedByAddress = address.test(next) || /\b(?:tel|fax|gst|vat|company\s*no)\b/i.test(next);
    const corroboratedHeader = index === 0 && immediatelyFollowedByAddress && later.slice(1).some(row => /\b(?:tel|fax|gst|vat|reg(?:istration)?\s*no|company\s*no)\b/i.test(row));
    const wrappedLegal = !company && legalSuffixOnly.test(next) && !enteredBody;
    let score = explicit ? 12 : company ? 9 : wrappedLegal ? 9 : businessName ? 6 :
      index === 0 && businessDescriptor.test(next) ? 5 : corroboratedHeader ? 4 : 0;
    if (!score) continue;
    // Wrapped company names often end in '&' or continue with a legal suffix.
    let name = value;
    if (wrappedLegal || plausibleName(next) && (/[&,(]$/.test(value) || (businessName && !company && /^(?:enterprise|trading|sdn\.?\s*bhd|ltd|inc|corp(?:oration)?)\b/i.test(next) && !enteredBody))) {
      name = `${value} ${next}`;
      score = Math.max(score, legalName.test(name) ? 10 : 7);
    }
    // Recover multi-line merchant headers when the legal suffix sits on line 2/3
    // (e.g. "POPULAR BOOK" / "CO. (M) SDN BHD", or "AIK HUAT HARDWARE" / "ENTERPRISE (SETIA" / "ALAM) SDN BHD").
    if (company && !enteredBody && !explicit) {
      let start = index;
      while (start > 0 && index - start < 2) {
        const prev = cleanName(header[start - 1] ?? '');
        const head = cleanName(header[start] ?? '');
        if (!plausibleName(prev)) break;
        const openParen = (head.match(/\)/g)?.length ?? 0) > (head.match(/\(/g)?.length ?? 0) && prev.includes('(');
        const continuation = /^(?:&|(?:co\.?|sdn\.?|bhd\.?|s\s*\/\s*b|llc|ltd\.?|inc\.?|corp\.?|enterprise|trading|stationery|restaurant|restoran|hardware|electrical|mart|supermarket|store|shop)\b)/i.test(head);
        const shortLegalTail = /^[A-Za-z0-9&.]+\s+(?:sdn\.?\s*bhd\.?|s\s*\/\s*b|bhd\.?|ltd\.?|inc\.?|llc)$/i.test(head) && !legalName.test(prev);
        const prevEndsOpen = /[&,(-]$/.test(prev);
        if (!openParen && !continuation && !shortLegalTail && !prevEndsOpen) break;
        // Stop before a separate business brand line that stands on its own.
        if (!openParen && !prevEndsOpen && !shortLegalTail && !/^(?:&|(?:co\.?|sdn\.?|bhd\.?|s\s*\/\s*b|llc|ltd\.?|inc\.?|corp\.?|enterprise|trading|stationery|restaurant|restoran)\b)/i.test(head) && business.test(prev)) break;
        name = `${prev} ${name}`;
        start--;
      }
      if (start < index) {
        score = Math.max(score, 10);
      }
    }
    candidates.push({ value: name, score: score - Math.min(index, 8) * 0.35, index });
  }
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  const best = candidates[0];
  if (!best || best.score < 3) return undefined;
  // Competing similarly credible businesses are safer to leave for the user.
  const challenger = candidates.find(candidate => candidate.value !== best.value && !best.value.includes(candidate.value) && !candidate.value.includes(best.value));
  if (challenger && best.score - challenger.score < 0.5) return undefined;
  return best.value;
}
