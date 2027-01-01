import { NextRequest, NextResponse } from 'next/server';
import { WEB_VITALS_CONFIG } from '@/constants/webVitals';

const names = ['CLS', 'FCP', 'FID', 'LCP', 'TTFB', 'INP'];
const ratings = ['good', 'needs-improvement', 'poor'];
const maxBytes = 8192;

async function readMetric(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) return { error: 400 } as const;
  let bytes = 0;
  let text = '';
  const decoder = new TextDecoder();
  let chunk = await reader.read();
  while (!chunk.done) {
    const value = chunk.value;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      return { error: 413 } as const;
    }
    text += decoder.decode(value, { stream: true });
    chunk = await reader.read();
  }
  text += decoder.decode();
  try {
    return { data: JSON.parse(text) as unknown };
  } catch {
    return { error: 400 } as const;
  }
}

export async function POST(request: NextRequest) {
  // Disabled and unconfigured collectors never contact a third party.
  if (!WEB_VITALS_CONFIG.enabled)
    return new NextResponse(null, { status: 204 });
  const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
  const apiSecret = process.env.GA_API_SECRET;
  if (!measurementId || !apiSecret)
    return new NextResponse(null, { status: 204 });
  if (!/^G-[A-Z0-9]{4,32}$/.test(measurementId))
    return NextResponse.json({ success: false }, { status: 503 });
  try {
    const input = await readMetric(request);
    if ('error' in input)
      return NextResponse.json({ success: false }, { status: input.error });
    const metric = input.data;
    if (
      !metric ||
      typeof metric !== 'object' ||
      Array.isArray(metric) ||
      !('name' in metric) ||
      typeof metric.name !== 'string' ||
      !names.includes(metric.name) ||
      !('value' in metric) ||
      typeof metric.value !== 'number' ||
      !Number.isFinite(metric.value) ||
      metric.value < 0 ||
      !('rating' in metric) ||
      typeof metric.rating !== 'string' ||
      !ratings.includes(metric.rating) ||
      !('sessionId' in metric) ||
      typeof metric.sessionId !== 'string' ||
      !/^[A-Za-z0-9._-]{1,128}$/.test(metric.sessionId)
    ) {
      return NextResponse.json(
        { success: false, error: 'Invalid metric data' },
        { status: 400 },
      );
    }
    const response = await fetch(
      'https://www.google-analytics.com/mp/collect?measurement_id=' +
        encodeURIComponent(measurementId) +
        '&api_secret=' +
        encodeURIComponent(apiSecret),
      {
        method: 'POST',
        signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: metric.sessionId,
          events: [
            {
              name: 'web_vitals',
              params: {
                metric_name: metric.name,
                metric_value: metric.value,
                metric_rating: metric.rating,
              },
            },
          ],
        }),
      },
    );
    if (!response.ok)
      return NextResponse.json(
        { success: false, error: 'Collector unavailable' },
        { status: 502 },
      );
    return NextResponse.json({ success: true });
  } catch {
    // Fetch errors can include the server-only secret in the collector URL.
    return NextResponse.json(
      { success: false, error: 'Collector unavailable' },
      { status: 502 },
    );
  }
}

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    enabled: WEB_VITALS_CONFIG.enabled,
  });
}
