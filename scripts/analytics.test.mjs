import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

function load(
  file,
  env = {},
  dependencies = {},
  fetchMock = () => {
    throw Error('Unexpected collector request');
  },
) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
    },
  });
  const exports = {};
  new Function('exports', 'require', 'process', 'fetch', outputText)(
    exports,
    name => dependencies[name],
    { env },
    fetchMock,
  );
  return exports;
}
const consent = load('src/shared/utils/analyticsConsent.ts');
const configured = {
  NODE_ENV: 'production',
  NEXT_PUBLIC_ANALYTICS_ENABLED: 'true',
  NEXT_PUBLIC_YANDEX_METRIKA_ID: '99999999',
  NEXT_PUBLIC_GA_MEASUREMENT_ID: 'G-TEST12345',
};

test('analytics is off by default, counters require valid IDs and explicit enabled flag', () => {
  const config = env =>
    load('src/constants/analytics.ts', env).ANALYTICS_CONFIG;
  assert.equal(config({ NODE_ENV: 'production' }).yandexMetrika, undefined);
  assert.equal(
    config({ ...configured, NEXT_PUBLIC_ANALYTICS_ENABLED: 'false' })
      .googleAnalytics,
    undefined,
  );
  assert.equal(config(configured).yandexMetrika.id, '99999999');
  assert.equal(config(configured).googleAnalytics.measurementId, 'G-TEST12345');
  assert.equal(config(configured).requireConsent, true);
  for (const policy of ['false', 'invalid']) {
    assert.throws(() =>
      config({ ...configured, NEXT_PUBLIC_ANALYTICS_REQUIRE_CONSENT: policy }),
    );
  }
  for (const id of ['0', '123;alert(1)', '999999999999999999'])
    assert.throws(() =>
      config({ ...configured, NEXT_PUBLIC_YANDEX_METRIKA_ID: id }),
    );
  for (const id of ['G-', 'not-an-id', "G-12345';alert(1)"])
    assert.throws(() =>
      config({ ...configured, NEXT_PUBLIC_GA_MEASUREMENT_ID: id }),
    );
});

test('only an explicit versioned grant permits consent-required tracking; old notice is not consent', () => {
  for (const saved of [
    null,
    '',
    'invalid',
    'null',
    '[]',
    JSON.stringify({ version: 1, acknowledged: true }),
    JSON.stringify({ version: 2, choice: 'granted' }),
    JSON.stringify({ version: 1, choice: true }),
  ]) {
    assert.equal(consent.parseAnalyticsChoice(saved), null);
  }
  assert.equal(
    consent.parseAnalyticsChoice(
      JSON.stringify({ version: 1, choice: 'granted' }),
    ),
    'granted',
  );
  assert.equal(
    consent.parseAnalyticsChoice(
      JSON.stringify({ version: 1, choice: 'denied' }),
    ),
    'denied',
  );
  for (const choice of [null, 'denied'])
    assert.equal(consent.analyticsAllowed(true, true, choice), false);
  assert.equal(consent.analyticsAllowed(true, true, 'granted'), true);
  assert.equal(consent.analyticsAllowed(false, true, 'granted'), false);
  assert.equal(consent.analyticsAllowed(true, false, 'granted'), false);
});

test('Web Vitals false and absent flags disable production collection', () => {
  const config = env =>
    load('src/constants/webVitals.ts', env).WEB_VITALS_CONFIG;
  assert.equal(config({ NODE_ENV: 'production' }).enabled, false);
  assert.equal(
    config({ NODE_ENV: 'production', NEXT_PUBLIC_WEB_VITALS_ENABLED: 'false' })
      .enabled,
    false,
  );
  assert.equal(
    config({ NODE_ENV: 'production', NEXT_PUBLIC_WEB_VITALS_ENABLED: 'true' })
      .enabled,
    true,
  );
});

class NextResponse extends Response {
  static json(value, options) {
    return Response.json(value, options);
  }
}
const env = {
  NEXT_PUBLIC_GA_MEASUREMENT_ID: 'G-TEST12345',
  GA_API_SECRET: 'fixture-private-secret',
};
const route = (enabled, vars = env, fetchMock) =>
  load(
    'src/app/api/web-vitals/route.ts',
    vars,
    {
      'next/server': { NextResponse },
      '@/constants/webVitals': { WEB_VITALS_CONFIG: { enabled } },
    },
    fetchMock,
  );
const request = body =>
  new Request('http://fixture.test/api/web-vitals', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const metric = {
  name: 'CLS',
  value: 0,
  rating: 'good',
  sessionId: 'fixture-session-1',
  url: 'PRIVATE_URL',
  userAgent: 'PRIVATE_USER_AGENT',
};

test('disabled or unconfigured collector makes no external request', async () => {
  assert.equal((await route(false).POST(request(metric))).status, 204);
  assert.equal((await route(true, {}).POST(request(metric))).status, 204);
  assert.equal(
    (
      await route(true, { GA_API_SECRET: env.GA_API_SECRET }).POST(
        request(metric),
      )
    ).status,
    204,
  );
});

test('collector accepts value zero, sends only the bounded projection and uses a timeout', async () => {
  let calls = 0;
  const response = await route(true, env, async (url, options) => {
    calls++;
    assert.equal(
      new URL(url).searchParams.get('api_secret'),
      env.GA_API_SECRET,
    );
    assert.ok(options.signal instanceof AbortSignal);
    const body = JSON.parse(options.body);
    assert.deepEqual(body, {
      client_id: 'fixture-session-1',
      events: [
        {
          name: 'web_vitals',
          params: {
            metric_name: 'CLS',
            metric_value: 0,
            metric_rating: 'good',
          },
        },
      ],
    });
    assert.doesNotMatch(options.body, /PRIVATE_URL|PRIVATE_USER_AGENT/);
    return new Response(null, { status: 204 });
  }).POST(request(metric));
  assert.equal(response.status, 200);
  assert.equal(calls, 1);
});

test('collector rejects invalid JSON, metrics and oversized payloads before fetch', async () => {
  const handler = route(true);
  for (const body of [
    '{',
    'null',
    '[]',
    {},
    { ...metric, value: -1 },
    { ...metric, value: '0' },
    { ...metric, name: 'unknown' },
    { ...metric, rating: 'invalid' },
    { ...metric, sessionId: 'email@example.invalid' },
  ]) {
    assert.equal((await handler.POST(request(body))).status, 400);
  }
  assert.equal((await handler.POST(request('x'.repeat(8193)))).status, 413);
});

test('collector rejects upstream errors without leaking the server secret', async () => {
  for (const fetchMock of [
    async () => new Response(null, { status: 503 }),
    async () => {
      throw Error('URL contains ' + env.GA_API_SECRET);
    },
  ]) {
    const response = await route(true, env, fetchMock).POST(request(metric));
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), new RegExp(env.GA_API_SECRET));
  }
});

test('unavailable browser storage does not crash storefront auth initialization or call buyer API', () => {
  const effects = [],
    updates = [];
  let stateIndex = 0;
  const react = {
    createContext: () => ({ Provider: () => null }),
    useState: initial => {
      const index = stateIndex++;
      return [initial, value => updates.push({ index, value })];
    },
    useEffect: effect => effects.push(effect),
    useContext: () => null,
    createElement: () => null,
  };
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => {
        throw new Error('Storage disabled');
      },
    },
  });
  try {
    const auth = load(
      'src/context/auth/auth.tsx',
      {},
      {
        react: { ...react, default: react },
        '@/api/auth': {
          fetchMe: () => {
            throw Error('Buyer API must not be called');
          },
        },
      },
    );
    auth.AuthProvider({ children: null });
    assert.doesNotThrow(() => effects[0]());
    assert.deepEqual(updates, [{ index: 2, value: false }]);
  } finally {
    if (prior) Object.defineProperty(globalThis, 'localStorage', prior);
    else delete globalThis.localStorage;
  }
});
