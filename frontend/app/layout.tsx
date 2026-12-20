import './styles.css';
import type { ReactNode } from 'react';

export const metadata = { title: 'Pilgrim Visibility', description: 'GEO/AEO visibility analytics for Pilgrim' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
