import localFont from 'next/font/local';

// Bundled Montserrat keeps production builds independent of Google Fonts.
export const montserrat = localFont({
  src: './fonts/Montserrat-Variable.ttf',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: true,
  adjustFontFallback: 'Arial',
  fallback: [
    'system-ui',
    '-apple-system',
    'BlinkMacSystemFont',
    'Arial',
    'sans-serif',
  ],
  variable: '--font-montserrat',
});
