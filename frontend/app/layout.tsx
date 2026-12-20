import './styles.css';
import type { ReactNode } from 'react';
import { AuthProvider } from './auth';
import { ThemeControl } from './theme';

export const metadata = { title: 'Pilgrim Visibility', description: 'GEO/AEO visibility analytics for Pilgrim' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning><body><AuthProvider><ThemeControl />{children}</AuthProvider></body></html>;
}
