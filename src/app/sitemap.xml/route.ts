import buildSitemap from '@/shared/api/buildSitemap';
export const dynamic = 'force-dynamic';
const headers = {
  'Cache-Control': 'no-store',
  'Content-Type': 'application/xml; charset=utf-8',
};
const escapeXml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
export async function GET() {
  try {
    const entries = await buildSitemap();
    const body =
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      entries
        .map(entry => '<url><loc>' + escapeXml(entry.url) + '</loc></url>')
        .join('') +
      '</urlset>';
    return new Response(body, { headers });
  } catch {
    return new Response('Sitemap temporarily unavailable', {
      status: 500,
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'text/plain; charset=utf-8',
      },
    });
  }
}
