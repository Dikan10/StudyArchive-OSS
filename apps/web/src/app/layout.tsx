import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';
import { LogoDefs } from '@/components/Logo';
import { ToastProvider } from '@/components/Toast';
import './globals.css';

/*
 * Fonts are self-hosted (copied from the @fontsource packages by scripts/copy-font-files.mjs). next/font preloads the
 * two used at the top of every page, and gives each a stand-in system font sized to match, so the page does not jump
 * when the real font arrives. The other two are only needed further down, so they load when first used.
 */
const orbitron = localFont({
  src: './fonts/orbitron-latin-wght-normal.woff2',
  variable: '--font-orbitron',
  weight: '400 900',
  display: 'swap',
  adjustFontFallback: 'Arial',
});
const rubikDistressed = localFont({
  src: './fonts/rubik-distressed-latin-400-normal.woff2',
  variable: '--font-rubik',
  weight: '400',
  display: 'swap',
  adjustFontFallback: false, // its stand-in is "Display Fallback" in globals.css, sized for capitals
});
const anton = localFont({
  src: './fonts/anton-latin-400-normal.woff2',
  variable: '--font-anton',
  weight: '400',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Arial',
});
const chango = localFont({
  src: './fonts/chango-latin-400-normal.woff2',
  variable: '--font-chango',
  weight: '400',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Arial',
});

export const metadata: Metadata = {
  title: { default: 'StudyArchive', template: '%s | StudyArchive' },
  description:
    'Find, preview, download and share past questions, textbooks and lecture notes for Glorious Vision University courses. No account needed.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light dark',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${orbitron.variable} ${rubikDistressed.variable} ${anton.variable} ${chango.variable}`}>
      <body>
        <LogoDefs />
        <a href="#main" className="skip-link">Skip to content</a>
        <ToastProvider>
          <Header />
          <main id="main" tabIndex={-1} className="outline-none">{children}</main>
          <Footer />
        </ToastProvider>
      </body>
    </html>
  );
}
