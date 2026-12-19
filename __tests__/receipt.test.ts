import { describe, expect, it } from '@jest/globals';
import { matchReceiptCategory, resolveReceiptCategory } from '@/receipt/categories';
import { parseReceipt, readReceiptLines, readPositionedReceiptLines } from '@/receipt/parse';
import type { Category } from '@/types/domain';

describe('receipt text extraction', () => {
  it('uses the grand total over subtotal, discount, tax, tender and change', () => {
    expect(parseReceipt([
      'Corner Market', 'Date: Dec 18, 2026', 'Subtotal 30.00', 'Tax 2.15',
      'Discount 5.00', 'GRAND TOTAL USD 27.15', 'Cash 50.00', 'Change 22.85',
    ], 'LBP')).toEqual({
      merchant: 'Corner Market', currency: 'USD', amount: '27.15', date: '2026-12-18',
      amountNeedsCurrency: false,
    });
  });

  it.each([
    [['TOTAL', 'LBP 1,125,000'], 'LBP', '1125000'],
    [['AMOUNT DUE', '1 125 000 LL'], 'LBP', '1125000'],
    [['Total EUR 1.234,56'], 'EUR', '1234.56'],
    [['Grand Total CA$ 1,234.56'], 'CAD', '1234.56'],
    [['Currency: USD', 'Total $12.34'], 'USD', '12.34'],
    [['Total LBP 1, 012, 500'], 'LBP', '1012500'],
    [['Total EUR 8, 80'], 'EUR', '8.80'],
  ])('extracts %j as %s %s', (lines, currency, amount) => {
    expect(parseReceipt(lines, 'LBP')).toMatchObject({ currency, amount });
  });

  it('preserves the default for a compatible bare dollar symbol', () => {
    expect(parseReceipt(['Total $19.99'], 'CAD')).toMatchObject({
      amount: '19.99', currency: undefined, amountNeedsCurrency: false,
    });
  });

  it('requires explicit currency review for a dollar amount with an LBP default', () => {
    expect(parseReceipt(['Total $19.99'], 'LBP')).toMatchObject({
      amount: '19.99', currency: undefined, amountNeedsCurrency: true,
    });
  });

  it.each([
    ['Grand total USD 25.00', 'Grand total USD 52.00'],
    ['Grand total USD 25.00', 'Grand total EUR 25.00'],
    ['Tax total 8.00', 'Cash tendered 50.00', 'Subtotal 35.00'],
    ['Total -25'], ['Total 123.456'], ['Total 0'],
  ])('leaves uncertain or invalid totals blank (%j)', (...lines) => {
    expect(parseReceipt(lines, 'USD').amount).toBeUndefined();
  });

  it.each([
    ['Date: 18/12/26', '2026-12-18'],
    ['Date: 12/18/2026', '2026-12-18'],
    ['2026-12-18 16:28', '2026-12-18'],
    ['2026-12 -18', '2026-12-18'],
    ['Date: 03/04/2026', undefined],
    ['Date: 2026-02-30', undefined],
    ['Payment due 2026-12-18', undefined],
  ])('checks receipt date %s', (line, date) => {
    expect(parseReceipt([line], 'USD').date).toBe(date);
  });

  it('handles malformed OCR data and ignores empty lines', () => {
    expect(readReceiptLines(null)).toEqual([]);
    expect(readReceiptLines(['', null, { text: 'no' }, 64, '  Grand total USD 12  ']))
      .toEqual(['Grand total USD 12']);
  });
});

describe('difficult real receipt formats', () => {
  it('recovers the Lebanese item-count summary only when independent payment amounts reconcile', () => {
    const lines = ['ADILCO SUPERMARKET', 'SAFRA SEA RO0, 09/8$ 593', 'VAT=43)744-6)1',
      'Cashiar: H US$:15030.0.L', 'Man 20-Feb-23 3:49 PM', 'OESCRIPIION',
      'AL JOJDA EGYPTIAN RICE SKG dhi5450 555450', 'LINES 10 OTY 10 3795429 LL',
      '253.03 LIS', 'UNTAXABLE ITEMS 3265340 .L', 'TAXABLE ITEMS 477017 -', 'VAT 118 52472',
      'PAID 3223000 LL', 'PAID 572429 LL', 'WELCOME TO ADILC0'];
    const draft = parseReceipt(lines, 'USD');
    expect(draft).toEqual({ merchant: 'ADILCO SUPERMARKET', amount: '3795429', currency: 'LBP', date: '2023-02-20', amountNeedsCurrency: false });
    expect(parseReceipt(lines.map(line => line === 'PAID 572429 LL' ? 'PAID 572428 LL' : line), 'USD').amount).toBeUndefined();
  });
  it('reads the cropped produce receipt without inventing a merchant or dollar currency', () => {
    const lines = ['DATE 06/01/2016', 'WED', 'ZUCHINNI GREEN $4.66', '0.778kg NET $5.99/kg', 'BANANA CAVENDISH $1.32',
      'SPECIAL $0.99', 'POTATOES BRUSHED $3.97', 'BROCCOLI $4.84', 'GRAPES GREEN $7.03', 'TOMATOES GRAPE $2.99',
      'SUBTOTAL $39.20', 'LOYALTY -15.00', 'SUBTOTAL $24.20', 'TOTAL $24.20', 'CASH $50.00', 'CHANGE $25.80'];
    const draft = parseReceipt(lines, 'LBP');
    expect(draft).toEqual({ merchant: undefined, amount: '24.20', currency: undefined, date: undefined, amountNeedsCurrency: true });
    expect(matchReceiptCategory([category('groceries', 'Groceries')], 'expense', draft.merchant, lines, null)).toEqual({ categoryId: 'groceries', subcategoryId: null });
  });
  describe.each(['USD', 'LBP'])('produce receipt cash/total disambiguation with %s wallet', (walletCurrency) => {
    it.each([
      ['SUBTOTAL $24.20', 'TOTAL $50.00', 'CASH $50.00', 'CHANGE $25.80'],
      ['SUBTOTAL $39.20', 'LOYALTY -15.00', 'SUBTOTAL $24.20', 'TOTAL', 'CASH', 'CHANGE', '$24.20', '$50.00', '$25.80'],
      ['SUBTOTAL $24.20', 'T0TAL. $24.20', 'CASH $50.00', 'CHANGE $25.80'],
      ['SUBTOTAL $24.20', 'TOTAL', '$50.00', 'CASH', '$50.00', 'CHANGE', '$25.80'],
      ['SUBTOTAL $24.20', 'CASH $50.00', 'CHANGE $25.80'],
      ['TOTAL $50.00', 'CASH $50.00', 'CHANGE $25.80'],
    ])('never uses the $50 tender for %j', (...rows) => {
      const draft = parseReceipt(rows, walletCurrency);
      expect(draft.amount).toBe('24.20');
      expect(draft.amountNeedsCurrency).toBe(walletCurrency === 'LBP');
    });
    it('does not substitute the cash difference when there is another tender', () => {
      expect(parseReceipt(['TOTAL $50.00', 'CASH $50.00', 'CHANGE $25.80', 'CARD $25.80'], walletCurrency).amount).toBeUndefined();
    });
    it('leaves a contradictory, uncorroborated total blank', () => {
      expect(parseReceipt(['TOTAL $40.00', 'CASH $50.00', 'CHANGE $25.80'], walletCurrency).amount).toBeUndefined();
    });
  });
  it('uses rounded final totals on Malaysian receipts', () => {
    expect(parseReceipt(['Sample Hardware SDN BHD', 'TOTAL RM 33.92', 'ROUNDING ADJUSTMENT -RM 0.02', 'TOTAL ROUNDED RM 33.90', 'CASH RM 50.00', 'CHANGE RM 16.10'], 'USD'))
      .toMatchObject({ merchant: 'Sample Hardware SDN BHD', currency: 'MYR', amount: '33.90' });
  });
  it('reconciles a final cash total with exact cash change and rounding', () => {
    expect(parseReceipt(['Total AMT RM 60.31', 'ROUNDING ADJ -0.01', 'CASH RM 70.30', 'CHANGE RM 10.00'], 'USD').amount).toBe('60.30');
  });
  it('does not trust a printed total that conflicts with tender and change', () => {
    expect(parseReceipt(['Total USD 24.90', 'Cash USD 50.00', 'Change USD 20.00'], 'USD').amount).toBeUndefined();
  });
  it.each([
    ['Total Sales Inclusive GST O6% 132.50', '132.50'],
    ['Total (Eat In) RM11.90', '11.90'],
    ['Total Sales (lnclusive of GST): 20.00', '20.00'],
    ['Total Sales (Inclusive 6ST) RN 262,20', '262.20'],
    ['TOTAL AMT........ RM110.00', '110.00'],
  ])('recognizes realistic total label OCR noise: %s', (line, amount) => {
    expect(parseReceipt([line], 'MYR').amount).toBe(amount);
  });
  it('derives an exact cash-only payment when the printed total is absent', () => {
    expect(parseReceipt(['Cash invoice', 'Cash RM 50.00', 'Change RM 23.30'], 'MYR').amount).toBe('26.70');
    expect(parseReceipt(['Cash invoice', 'Cash RM 50.00', 'Change RM 23.30', 'Card payment RM 20.00'], 'MYR').amount).toBeUndefined();
  });
  it('does not convert a leading decimal into a whole-number total', () => {
    expect(parseReceipt(['Total USD .99'], 'USD').amount).toBeUndefined();
  });
  it('does not treat an adjustment note as a purchase when OCR loses the minus sign', () => {
    const draft = parseReceipt(['Gardenia Bakeries SDN BHD (139386 X)', 'Tax invoice / Adjustment note', 'Total Paydble: 5.09'], 'MYR');
    expect(draft.merchant).toBe('Gardenia Bakeries SDN BHD');
    expect(draft.amount).toBeUndefined();
    expect(parseReceipt(['Sample Hardware', 'Total USD 5.09', 'STRICTLY NO CASH REFUND'], 'USD').amount).toBe('5.09');
  });
  it.each([
    ['DINE IN', 'VISA', 'AUTH APPROVED'], ['Date 18/12/2026', 'BANANA $1.50', 'BROCCOLI $2.00'],
    ['Customer: Example Person', '45 Main Street', 'Receipt 123'], ['WELCOME', 'SHOP ONLINE WWW.EXAMPLE.COM'],
    ['SDN BHD', 'Total USD 12.30'], ['Order 247', 'TOTAL USD 12.30'], ['Receipt Details', 'PAYMENT ACCEPTED'],
    ['1200 DARK AVENUE', 'ANYTOWN, CA 94000', 'TEL: 12345678'], ['VISA CREDIT CARD', 'TRANSACTION APPROVED'],
    ['SPECIAL OFFER', 'GROCERY ITEMS $24.30'], ['ALEX SAMPLE', 'TOTAL USD 20.00'],
  ])('leaves uncertain payee empty (%j)', (...lines) => {
    expect(parseReceipt(lines, 'USD').merchant).toBeUndefined();
  });
  it('does not pick the customer name before a recognizable merchant', () => {
    expect(parseReceipt(['EXAMPLE PERSON', 'BOOK SHOP (TAMAN DAYA) SDN BHD', 'Company No: 123456', 'TOTAL RM 9.00'], 'USD').merchant).toBe('BOOK SHOP (TAMAN DAYA) SDN BHD');
  });
});

function category(id: string, name: string, changes: Partial<Category> = {}): Category {
  return {
    id, name, kind: 'expense', parentId: null, deletedAt: null, isArchived: false,
    icon: 'tag', color: '#000', isSystem: false, sortOrder: 0, createdAt: '', updatedAt: '',
    version: 1, ...changes,
  };
}

describe('receipt category suggestions', () => {
  const vehicle = category('vehicle', 'Vehicle');
  const fuel = category('fuel', 'Fuel', { parentId: 'vehicle' });
  const savings = category('savings', 'Savings', { kind: 'income' });

  it('matches a current custom category and supplies the parent of a matching subcategory', () => {
    expect(matchReceiptCategory([vehicle, fuel, savings], 'expense', 'Fuel Depot', ['Savings'], null))
      .toEqual({ categoryId: 'vehicle', subcategoryId: 'fuel' });
  });

  it('prefers feedback only when the category and its parent are currently usable', () => {
    expect(matchReceiptCategory([vehicle, fuel, savings], 'expense', 'Depot', [], 'fuel'))
      .toEqual({ categoryId: 'vehicle', subcategoryId: 'fuel' });
    expect(matchReceiptCategory([fuel, savings], 'expense', 'Depot', [], 'fuel')).toBeUndefined();
    expect(matchReceiptCategory([vehicle, fuel, savings], 'expense', 'Depot', [], 'savings')).toBeUndefined();
    expect(resolveReceiptCategory([{ ...vehicle, isArchived: true }, fuel], 'expense', 'fuel')).toBeUndefined();
    expect(resolveReceiptCategory([vehicle, { ...fuel, deletedAt: '2026-12-18' }], 'expense', 'fuel')).toBeUndefined();
  });

  it('does not guess when categories tie or partially overlap a receipt word', () => {
    const cafe = category('cafe', 'Café');
    const coffee = category('coffee', 'Coffee');
    expect(matchReceiptCategory([cafe, coffee], 'expense', 'Café Coffee', [], null)).toBeUndefined();
    expect(matchReceiptCategory([cafe], 'expense', 'Cafeteria', [], null)).toBeUndefined();
  });
});

// Actual output from ML Kit on the Galaxy A56, using the public McDonald's template.
const mcdonaldsOcr = [
  'DINE IN', '1', '1', '01/04/26 12:34:18 KS#3', '1', "MCDonald's #12847", '1200 DARK AVENJE',
  'VISA', 'AUTH', 'MONSTERVILLE, CA 94608', 'Order 1247', 'BIG MAC MEAL', 'MED FRIES', 'MED COKE',
  '10PC MCNUGGETS', 'MCFLURRY OREO', 'Subtotal', 'Tax', 'Total', '11.99', 'TELL US ABOUT YOUR VISIT',
  'MCDVOICE.COM', 'VALIDATION CODE: 12847-24718', "i'n lovin' it", '0.00', '0.00', '5.99', '4.89',
  '$22.87', '$2.03', '$24.90', '************4144', '847291',
];

describe('realistic receipt regressions', () => {
  it.each(['USD', 'LBP', 'CAD'])('reads actual McDonald’s OCR with %s default', (fallback) => {
    const draft = parseReceipt(mcdonaldsOcr, fallback);
    expect(draft).toEqual({ merchant: "MCDonald's", amount: '24.90', currency: 'USD', date: '2026-01-04', amountNeedsCurrency: false });
    expect(matchReceiptCategory([category('food', 'Restaurants & Cafés'), category('groceries', 'Groceries')], 'expense', draft.merchant, mcdonaldsOcr, null))
      .toEqual({ categoryId: 'food', subcategoryId: null });
  });
  it('rejects an unreconciled detached total rather than using an item price', () => {
    expect(parseReceipt(mcdonaldsOcr.map(line => line === '$24.90' ? '$27.90' : line), 'USD').amount).toBeUndefined();
  });
  it('reconstructs rows in visual order even when OCR reports columns separately', () => {
    const boxes = [
      { text: 'Subtotal', left: 10, top: 30, right: 90, bottom: 40 },
      { text: 'Tax', left: 10, top: 46, right: 90, bottom: 56 },
      { text: 'Total', left: 10, top: 62, right: 90, bottom: 76 },
      { text: '$22.87', left: 150, top: 31, right: 210, bottom: 41 },
      { text: '$2.03', left: 150, top: 47, right: 210, bottom: 57 },
      { text: '$24.90', left: 150, top: 63, right: 210, bottom: 77 },
      { text: '11.99', left: 150, top: 15, right: 210, bottom: 25 },
    ];
    const rows = readPositionedReceiptLines(boxes);
    expect(rows).toEqual(['11.99', 'Subtotal $22.87', 'Tax $2.03', 'Total $24.90']);
    expect(parseReceipt(rows, 'USD').amount).toBe('24.90');
  });
  it.each([
    ['KFC #12345', ['DINE IN', 'Fried chicken', 'Total USD 12.50'], 'Restaurants & Cafés', '12.50'],
    ['Carrefour', ['Grocery', 'Subtotal 7.00', 'Total EUR 7.50'], 'Groceries', '7.50'],
    ['Shell', ['Unleaded', 'Total USD 42.75'], 'Fuel', '42.75'],
    ['City Pharmacy', ['Prescription', 'Amount Paid USD 8.90'], 'Health', '8.90'],
    ['Uber', ['Trip fare', 'Total USD 15.25'], 'Transportation', '15.25'],
    ['Spotify', ['Monthly subscription', 'Total USD 11.99'], 'Subscriptions', '11.99'],
    ['City Parking', ['Parking fee', 'Total LBP 150000'], 'Parking', '150000'],
    ['Bistro Downtown', ['Dine in', 'Pizza', 'Total EUR 19,95'], 'Dining', '19.95'],
  ] as const)('extracts and categorizes %s', (merchant, details, categoryName, amount) => {
    const lines = [merchant, ...details];
    const draft = parseReceipt(lines, 'USD');
    expect(draft.amount).toBe(amount);
    expect(matchReceiptCategory([category('live', categoryName)], 'expense', draft.merchant, lines, null)).toEqual({ categoryId: 'live', subcategoryId: null });
  });
  it.each([
    ['Subtotal USD 10.00', 'Tax USD 2.00', 'Cash tendered USD 20.00'],
    ['Total items 3', 'Total tax USD 2.00'],
    ['Grand Total USD 24.90', 'Grand Total USD 25.90'],
    ['Total USD 24.90', 'Total EUR 24.90'],
    ['Total 0.00'], ['Total -12.90'], ['Total USD 999999999999999999999'],
  ])('does not populate unreliable amounts: %j', (...lines) => {
    expect(parseReceipt(lines, 'USD').amount).toBeUndefined();
  });
  it('does not invent a category if the matching category is deleted or absent', () => {
    expect(matchReceiptCategory([category('food', 'Dining', { deletedAt: '2026-12-19' }), category('misc', 'Other')], 'expense', "McDonald's", mcdonaldsOcr, 'food')).toBeUndefined();
  });
  it('recovers multi-line merchant headers with legal suffixes', () => {
    expect(parseReceipt(['POPULAR BOOK', 'CO. (M) SDN BHD', 'Total RM 12.00'], 'MYR').merchant)
      .toBe('POPULAR BOOK CO. (M) SDN BHD');
    expect(parseReceipt(['AIK HUAT HARDWARE', 'ENTERPRISE (SETIA', 'ALAM) SDN BHD', 'Total RM 15.00'], 'MYR').merchant)
      .toBe('AIK HUAT HARDWARE ENTERPRISE (SETIA ALAM) SDN BHD');
    expect(parseReceipt(['THE COFFEE BEAN', '& TEA LEAF (M) SDN. BHD.', 'Total RM 18.00'], 'MYR').merchant)
      .toBe('THE COFFEE BEAN & TEA LEAF (M) SDN. BHD.');
    expect(parseReceipt(['KEDAI UBAT & RUNCIT HONG', 'NING SDN. BHD.', 'Total RM 22.00'], 'MYR').merchant)
      .toBe('KEDAI UBAT & RUNCIT HONG NING SDN. BHD.');
  });
  it('recovers swapped preceding-amount cash summaries when arithmetic reconciles', () => {
    const draft = parseReceipt([
      'ASO ELECTRICAL TRADING SDN BHD',
      '99.00', 'TOTAL :', '100.00', 'CASH :', '1.00', 'CHANGE :',
    ], 'MYR');
    expect(draft.amount).toBe('99.00');
  });
  it('parses SROIE-style total variants and two-column merged rows', () => {
    expect(parseReceipt(['TOTAL AMT PAYABLE : RM 6.35', 'CASH 10.00', 'CHANGE 3.65'], 'MYR').amount).toBe('6.35');
    expect(parseReceipt(['TOTAL RM INCL. OF GST 140.65'], 'MYR').amount).toBe('140.65');
    expect(parseReceipt(['TOTAL SALES INCLUSLVE OF GST: 7.30'], 'MYR').amount).toBe('7.30');
    expect(parseReceipt(['TOTAL INCO. GST @6% RM 11.90'], 'MYR').amount).toBe('11.90');
    expect(parseReceipt(['TOTAL SAVING 0.00 TOTAL 133.70', 'CASH 140.00', 'CHANGE 6.30'], 'MYR').amount).toBe('133.70');
  });
  it('handles dual-currency Lebanese receipts (Le Charcutier) cleanly in both USD and LBP', () => {
    const leCharcutier = [
      'Le Charcutier',
      'JBEIL',
      '29-736141/2',
      'Reg #: 02 Date : 19/12/2026',
      'Sess #: 11865 Time : 12:52:24 PM',
      'Inv # : CJ0201913333 US $ : 89,700',
      'PUIDOR 1L 1.000 526,539 526,539',
      'Total LL : 526,539.00',
      'Total $ : 5.87',
      'Tax Included 526,539.00',
      'Total V.A.T 11% 52,179.54',
    ];
    expect(parseReceipt(leCharcutier, 'USD')).toEqual({
      merchant: 'Le Charcutier',
      amount: '5.87',
      currency: 'USD',
      date: '2026-12-19',
      amountNeedsCurrency: false,
    });
    expect(parseReceipt(leCharcutier, 'LBP')).toEqual({
      merchant: 'Le Charcutier',
      amount: '526539',
      currency: 'LBP',
      date: '2026-12-19',
      amountNeedsCurrency: false,
    });
  });
});
