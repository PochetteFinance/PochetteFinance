// Evaluate the same TypeScript parser used by the app against SROIE annotations.
// node scripts/receipt-benchmark.cjs [local-json]
// Without a file, fetches the first 300 annotated receipts from each split of
// https://huggingface.co/datasets/jsdnrs/ICDAR2019-SROIE (CC BY 4.0).
// Only the parser runs locally; images and annotations are never added to the app.
// Local input: JSON array of { split, words, boxes, company, total, date }.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '../src');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localRequire = (name) => {
    if (name.startsWith('@/')) return load(path.join(root, `${name.slice(2)}.ts`));
    if (name.startsWith('.')) return load(path.resolve(path.dirname(file), `${name}.ts`));
    return require(name);
  };
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports;
}

const { parseReceipt, readPositionedReceiptLines } = load(path.join(root, 'receipt/parse.ts'));
const { normalizeReceiptName } = load(path.join(root, 'receipt/categories.ts'));
async function getInput() {
  if (process.argv[2]) return JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const input = [];
  for (const split of ['train', 'test']) {
    for (let offset = 0; offset < 300; offset += 100) {
      const url = new URL('https://datasets-server.huggingface.co/rows');
      url.search = new URLSearchParams({ dataset: 'jsdnrs/ICDAR2019-SROIE', config: 'default', split, offset: String(offset), length: '100' });
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`Dataset request failed: ${response.status}`);
      const page = await response.json();
      for (const { row } of page.rows) input.push({ split, key: row.key, words: row.words, boxes: row.bboxes, company: row.entities.company, total: row.entities.total, date: row.entities.date });
    }
  }
  return input;
}

async function main() {
  const input = await getInput();
  const results = {};
  for (const receipt of input) {
    const split = receipt.split ?? 'all';
    const stats = results[split] ??= {
      receipts: 0, merchantCorrect: 0, merchantWrong: 0, merchantBlank: 0,
      amountCorrect: 0, amountWrong: 0, amountBlank: 0, amountUnlabeled: 0,
      dateCorrect: 0, dateWrong: 0, dateBlank: 0, dateUnlabeled: 0,
      examples: { merchant: [], amount: [] },
    };
    const rows = readPositionedReceiptLines(receipt.words.map((text, index) => {
      const [left, top, right, bottom] = receipt.boxes[index];
      return { text, left, top, right, bottom };
    }));
    const draft = parseReceipt(rows, 'MYR');
    const expectedMerchant = normalizeReceiptName(receipt.company);
    const actualMerchant = normalizeReceiptName(draft.merchant ?? '');
    const amountText = receipt.total.replace(/[^\d.-]/g, '');
    const expectedAmount = amountText ? Number(amountText) : NaN;
    stats.receipts++;
    if (!actualMerchant) stats.merchantBlank++;
    else if (actualMerchant === expectedMerchant) stats.merchantCorrect++;
    else {
      stats.merchantWrong++;
      if (stats.examples.merchant.length < 12) stats.examples.merchant.push({ key: receipt.key, expected: receipt.company, actual: draft.merchant });
    }
    if (!Number.isFinite(expectedAmount)) stats.amountUnlabeled++;
    else if (!draft.amount) stats.amountBlank++;
    else if (Number(draft.amount) === expectedAmount) stats.amountCorrect++;
    else {
      stats.amountWrong++;
      if (stats.examples.amount.length < 12) stats.examples.amount.push({ key: receipt.key, expected: receipt.total, actual: draft.amount });
    }
    const expectedDate = parseReceipt([`Date: ${receipt.date}`], 'MYR').date;
    if (!expectedDate) stats.dateUnlabeled++;
    else if (!draft.date) stats.dateBlank++;
    else if (draft.date === expectedDate) stats.dateCorrect++;
    else stats.dateWrong++;
  }
  console.log(JSON.stringify(results, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
