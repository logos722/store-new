import type { Metadata } from 'next';
import { montserrat } from '../font';
import '../globals.scss';
import styles from '@/components/admin/Admin.module.scss';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Управление магазином | Гелион',
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

// Separate root layouts force document navigation and discard storefront trackers.
export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ru" className={montserrat.variable}>
      <body className={montserrat.className}>
        <main className={styles.shell}>
          <noscript>
            Для входа в панель управления включите JavaScript.
          </noscript>
          {children}
        </main>
      </body>
    </html>
  );
}
