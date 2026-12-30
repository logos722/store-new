import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
// Transpile the actual TS/TSX modules without adding a test runtime dependency.
function load(relative, dependencies = {}) {
  const filename = new URL(relative, import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
    fileName: filename.pathname,
  });
  const exports = {};
  const resolve = name => dependencies[name] ?? require(name);
  new Function('require', 'exports', outputText)(resolve, exports);
  return exports;
}
const serializer = load('../src/shared/utils/serializeJsonLd.ts');
const availability = load('../src/shared/utils/productAvailability.ts');
const seo = load('../src/shared/utils/seo.ts', {
  './serializeJsonLd': serializer,
  './productAvailability': availability,
});
const productSchemas = load('../src/shared/utils/structuredDataUtils.ts', {
  './seo': seo,
  './productAvailability': availability,
});
const payload = {
  '@context': 'https://schema.org',
  '@type': 'Product',
  name: 'Труба < & > " \\ \u2028\u2029',
  description: '</ScRiPt><script>alert("fixture")</script><!-- <img src=x>',
  offers: { price: 12.5, priceCurrency: 'RUB' },
};

test('JSON-LD serialization preserves data without HTML opening delimiters', () => {
  const serialized = serializer.serializeJsonLd(payload);
  assert.ok(!serialized.includes('<'));
  assert.deepEqual(JSON.parse(serialized), payload);
});

for (const name of ['ServerStructuredData', 'StructuredData']) {
  const Component = load(`../src/shared/components/seo/${name}.tsx`, {
    '../../utils/serializeJsonLd': serializer,
    '../../utils/structuredDataUtils': productSchemas,
  }).default;
  test(`${name}: hostile strings stay in one script per schema`, () => {
    for (const data of [
      payload,
      [payload, { '@type': 'Organization', name: 'Гелион' }],
    ]) {
      const schemas = Array.isArray(data) ? data : [data];
      const html = renderToStaticMarkup(
        React.createElement(Component, { data }),
      );
      const scripts = [
        ...html.matchAll(
          /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
        ),
      ];
      assert.equal((html.match(/<script/gi) ?? []).length, schemas.length);
      assert.equal((html.match(/<\/script/gi) ?? []).length, schemas.length);
      assert.equal(scripts.length, schemas.length);
      assert.deepEqual(
        scripts.map(match => JSON.parse(match[1])),
        schemas,
      );
      assert.ok(scripts.every(match => !match[1].includes('<')));
    }
  });
}

test('legacy generateJSONLD entry point uses HTML-safe serialization', () => {
  const { generateJSONLD } = load('../src/shared/utils/seo.ts', {
    './serializeJsonLd': serializer,
    './productAvailability': availability,
  });
  assert.equal(generateJSONLD(payload), serializer.serializeJsonLd(payload));
});
