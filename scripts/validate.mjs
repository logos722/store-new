import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const steps = [
  ['environment', 'scripts/check-environment.mjs', []],
  [
    'formatting (changed files, including SCSS)',
    'scripts/check-format.mjs',
    [],
  ],
  [
    'lint',
    'node_modules/eslint/bin/eslint.js',
    ['src', '--ext', '.js,.jsx,.ts,.tsx', '--max-warnings=0'],
  ],
  ['production build', require.resolve('next/dist/bin/next'), ['build']],
  [
    'types',
    require.resolve('typescript/bin/tsc'),
    ['--noEmit', '--incremental', 'false'],
  ],
  ['guard tests', null, ['--test', 'scripts/commit-guard.test.mjs']],
  ['order regression tests', null, ['--test', 'scripts/order.test.mjs']],
  [
    'saved product regression tests',
    null,
    ['--test', 'scripts/saved-products.test.mjs'],
  ],
  ['JSON-LD regression tests', null, ['--test', 'scripts/json-ld.test.mjs']],
  [
    'analytics configuration and collector tests',
    null,
    ['--test', 'scripts/analytics.test.mjs'],
  ],
  [
    'admin session regression tests',
    null,
    ['--test', 'scripts/admin-session.test.mjs'],
  ],
  [
    'product contract tests',
    null,
    ['--test', 'scripts/product-contract.test.mjs'],
  ],
  [
    'catalog freshness regression tests',
    null,
    ['--test', 'scripts/catalog-freshness.test.mjs'],
  ],
  ['catalog freshness smoke tests', 'scripts/smoke-catalog-freshness.mjs', []],
  ['product smoke tests', 'scripts/smoke-product.mjs', []],
  [
    'admin product contract tests',
    null,
    ['--test', 'scripts/admin-products.test.mjs'],
  ],
  [
    'admin references regression tests',
    null,
    ['--test', 'scripts/admin-references.test.mjs'],
  ],
  ['checkout/contact smoke tests', 'scripts/smoke-checkout.mjs', []],
  ['admin shell/session smoke tests', 'scripts/smoke-admin.mjs', []],
  [
    'admin import contract tests',
    null,
    ['--test', 'scripts/admin-imports.test.mjs'],
  ],
];
for (const [label, script, args] of steps) {
  console.log(`\n--- ${label} ---`);
  const result = spawnSync(
    process.execPath,
    script ? [script, ...args] : args,
    {
      stdio: 'inherit',
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
