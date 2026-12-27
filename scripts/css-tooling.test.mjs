import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);

test('Next optimizeCss CommonJS API preserves used CSS and responsive rules', async () => {
  // Next 15 post-process.js constructs require('critters') directly.
  const Optimizer = require('critters');
  const optimizer = new Optimizer({ logLevel: 'silent', pruneSource: false });
  const html = await optimizer.process(`<!doctype html><html><head><style>
    .used { color: red; }
    .unused { color: blue; }
    @media (min-width: 600px) { .used { display: block; } }
  </style></head><body><main class="used">Store fixture</main></body></html>`);
  assert.match(html, /\.used\s*\{[^}]*color:\s*red/);
  assert.match(html, /@media[^}]*\.used\s*\{[^}]*display:\s*block/);
  assert.ok(!html.includes('.unused'));
  assert.ok(html.includes('Store fixture'));
});
