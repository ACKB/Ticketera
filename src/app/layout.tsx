import type { Metadata, Viewport } from 'next';
import './globals.css';
import { PwaRegister } from '@/components/PwaRegister';

export const metadata: Metadata = {
  title: 'Ticketera — Soporte SAP & Multi-Empresa',
  description:
    'Plataforma white-label de tickets con control de horas, multi-moneda, búsqueda en español y coordinador /reunion multi-país.',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#4f46e5',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body className="antialiased overflow-hidden overscroll-none bg-[var(--bg)] text-[var(--text)]">
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
