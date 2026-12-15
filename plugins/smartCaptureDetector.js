const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

const resourceName = 'pochette-smart-capture.js';

// These modules are independent of React Native and any ledger storage.
function buildDetector(root) {
  const modules = {
    '@/utils/currencies': 'src/utils/currencies.ts',
    '@/utils/money': 'src/utils/money.ts',
    './capture': 'src/capture/detect.ts',
  };
  const definitions = Object.entries(modules).map(([key, filename]) => {
    const source = readFileSync(join(root, filename), 'utf8');
    const compiled = ts.transpileModule(source, {
      fileName: filename,
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, moduleResolution: ts.ModuleResolutionKind.Node10 },
    }).outputText;
    return `${JSON.stringify(key)}: function(require, exports) {\n${compiled}\n}`;
  });
  return `'use strict';
(function () {
  const modules = {${definitions.join(',\n')}};
  const cache = Object.create(null);
  function load(id) {
    if (id === './currencies') id = '@/utils/currencies';
    if (!Object.prototype.hasOwnProperty.call(modules, id)) throw new Error('Unknown detector dependency');
    if (!cache[id]) {
      const exports = {};
      modules[id](load, exports);
      cache[id] = exports;
    }
    return cache[id];
  }
  globalThis.pochetteDetectApplePayment = load('./capture').detectApplePayment;
  globalThis.pochettePaymentReferenceKey = load('./capture').paymentReferenceKey;
})();
`;
}

module.exports = { resourceName, buildDetector };
