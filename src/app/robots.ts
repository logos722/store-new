import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || 'https://gelionaqua.ru'
  ).replace(/\/+$/, '');
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        '/admin',
        '/preview',
        '/cart',
        '/favorites',
        '/checkout',
        '/profile',
        '/account/',
        '/search?',
        '/*?*sort=',
        '/*?*filter=',
        '/*?*page=',
        '/*?*utm_',
        '/*?*ref=',
        '/tmp/',
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
