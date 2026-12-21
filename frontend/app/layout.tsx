import './styles.css';
import type { ReactNode } from 'react';
import { AuthProvider } from './auth';

export const metadata = { title: 'Pilgrim Visibility', description: 'GEO/AEO visibility analytics for Pilgrim' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning><body><AuthProvider>{children}</AuthProvider></body></html>;
}
