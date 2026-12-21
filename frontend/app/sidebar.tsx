'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Activity, BarChart3, CircleHelp, Download, FileText, LayoutDashboard, CalendarClock, Lightbulb, Menu, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from './auth';

const groups: Array<{ label: string; items: Array<{ href: string; label: string; icon: LucideIcon }> }> = [
  { label: 'Workspace', items: [{ href: '/', label: 'Dashboard', icon: LayoutDashboard }, { href: '/signals', label: 'Signals', icon: Activity }, { href: '/questions', label: 'Questions', icon: CircleHelp }, { href: '/opportunities', label: 'Opportunities', icon: Lightbulb }, { href: '/content', label: 'Drafts', icon: FileText }, { href: '/visibility', label: 'Share of Voice', icon: BarChart3 }, { href: '/reports', label: 'Reports & CSV', icon: Download }, { href: '/schedules', label: 'Schedules', icon: CalendarClock }] },
];

export function AppSidebar() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const initials = (user?.name ?? user?.email ?? 'P').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  useEffect(() => { setMobileOpen(false); }, [pathname]);
  return <aside className={`sidebar${mobileOpen ? ' mobile-open' : ''}`}>
    <div className="sidebar-head">
      <Link className="sidebar-brand" href="/" aria-label="Pilgrim Visibility home">
        <span className="brand-mark"><Activity size={20} strokeWidth={2.4} /></span>
        <span className="brand-copy"><strong>pilgrim</strong><small>VISIBILITY PLATFORM</small></span>
        <span className="brand-spark">✳</span>
      </Link>
      <button className="sidebar-toggle" type="button" aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileOpen} onClick={() => setMobileOpen((open) => !open)}>
        {mobileOpen ? <X size={18} /> : <Menu size={18} />}
      </button>
    </div>
    <div className="workspace-chip"><span className="workspace-dot" /><span><small>ACTIVE WORKSPACE</small><strong>GEO Intelligence</strong></span><span className="workspace-caret">⌄</span></div>
    <nav className="side-nav" aria-label="Main navigation">
      {groups.map((group) => <div className="nav-group" key={group.label}>
        <p className="nav-heading">{group.label}</p>
        {group.items.map(({ href, label, icon: Icon }) => <Link className={`nav-link${pathname === href || (href !== '/' && pathname.startsWith(`${href}/`)) ? ' active' : ''}`} href={href} key={href} aria-current={pathname === href ? 'page' : undefined} onClick={() => setMobileOpen(false)}>
          <Icon className="nav-icon" size={17} strokeWidth={1.9} /><span>{label}</span>{pathname === href && <span className="nav-active-dot" />}
        </Link>)}
      </div>)}
    </nav>
    <div className="sidebar-bottom">
      <div className="signal-card"><span className="signal-icon"><Activity size={15} /></span><div><strong>Visibility pulse</strong><small>Workspace insights</small></div><span className="signal-arrow">↗</span></div>
      <div className="sidebar-user"><span className="user-avatar">{initials || 'P'}</span><span className="user-meta"><strong>{user?.name ?? 'Your workspace'}</strong><small>{user?.role?.replaceAll('_', ' ') ?? 'Member'}</small></span><span className="user-menu-dots">•••</span></div>
    </div>
  </aside>;
}
