'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { usePastoral } from './PastoralGate';

const NAV = [
  { href: '/', label: 'Home', icon: '⌂' },
  { href: '/people', label: 'People', icon: '◉' },
  { href: '/safeguarding', label: 'Safeguarding', icon: '◆' },
  { href: '/dates', label: 'Dates', icon: '◈' },
  { href: '/policies', label: 'Policies', icon: '§' },
];

// The subdomain is rewritten onto /pastoral-site, but locally the folder
// path may be visible; normalise so active-tab matching works either way.
const strip = (p: string) => p.replace(/^\/pastoral-site/, '') || '/';

export default function PastoralShell({ children }: { children: React.ReactNode }) {
  const { me, isAdmin, isDsl, canSafeguard, signOut } = usePastoral();
  const path = strip(usePathname());
  const primary = NAV.filter((i) => canSafeguard || i.href !== '/safeguarding');
  const items = [...primary, { href: '/search', label: 'Search', icon: '⌕' }, ...(isAdmin || isDsl ? [{ href: '/admin', label: 'Admin', icon: '✦' }] : []), { href: '/security', label: 'Security', icon: '⚿' }];
  const active = (href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));

  return (
    <div className="pf-shell">
      <aside className="pf-sidebar" aria-label="Pastoral navigation">
        <Link href="/" className="pf-brand"><b>Alignment</b><span>Pastoral</span></Link>
        <nav>
          {items.map((i) => (
            <Link key={i.href} href={i.href} className="pf-navitem" aria-current={active(i.href) ? 'page' : undefined}>
              <span className="pf-nav-icon" aria-hidden="true">{i.icon}</span>{i.label}
            </Link>
          ))}
        </nav>
        <div className="pf-sidebar-foot">
          <p className="pp-me">{me.display_name || me.email}<br /><span>{me.role === 'admin' ? 'Admin' : 'Pastoral team'}</span></p>
          <button onClick={signOut} className="pf-navitem" style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', font: 'inherit', textAlign: 'left' }}>
            <span className="pf-nav-icon" aria-hidden="true">→</span>Sign out
          </button>
        </div>
      </aside>

      <div className="pf-main">
        <header className="pf-topbar">
          <div className="pf-topbar-inner">
            <Link href="/" className="pf-brand" style={{ padding: 0 }}><b style={{ fontSize: '1.15rem' }}>Alignment</b><span style={{ fontSize: '1.15rem' }}>Pastoral</span></Link>
            <span className="pp-actions" style={{ flexWrap: 'nowrap' }}>
              <Link href="/search" className="pf-btn pf-btn--quiet pf-btn--sm" aria-label="Search">⌕</Link>
              <Link href="/security" className="pf-btn pf-btn--quiet pf-btn--sm" aria-label="Sign-in and security">⚿</Link>
              {(isAdmin || isDsl) && <Link href="/admin" className="pf-btn pf-btn--quiet pf-btn--sm">Admin</Link>}
              <button onClick={signOut} className="pf-btn pf-btn--quiet pf-btn--sm">Sign out</button>
            </span>
          </div>
        </header>
        <main className="pf-content">{children}</main>
      </div>

      <nav className="pf-bottomnav" aria-label="Primary">
        <div className="pf-bottomnav-inner">
          {primary.map((i) => (
            <Link key={i.href} href={i.href} className="pf-tab" aria-current={active(i.href) ? 'page' : undefined}>
              <span className="pf-tab-icon" aria-hidden="true">{i.icon}</span>{i.label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
