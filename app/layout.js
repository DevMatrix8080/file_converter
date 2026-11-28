import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const sans = Geist({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });

export const metadata = {
  title: 'Morpha: convertitore di file',
  description: 'Converti e comprimi immagini, lavora sui PDF, converti audio e video.',
};

export const viewport = { themeColor: '#161513', colorScheme: 'dark' };

export default function RootLayout({ children }) {
  return (
    <html lang="it" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
