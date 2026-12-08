'use client';

import Link from 'next/link';
import { usePastoral } from '@/components/pastoral/PastoralGate';

export default function AdminHub() {
  const { isAdmin, isDsl } = usePastoral();
  const tiles = [
    { href: '/checks', title: 'DBS & training', body: 'Who is checked, trained and consented — and what’s about to expire.', show: true },
    { href: '/requests', title: 'Data requests', body: 'Subject access and other data-rights requests, with the one-month deadline.', show: isAdmin || isDsl },
    { href: '/reviews', title: 'Retention reviews', body: 'People who left or were archived and are due a review of what we keep.', show: isAdmin },
    { href: '/reports', title: 'Reports', body: 'Anonymous summary for trustees and the safeguarding register.', show: isAdmin || isDsl },
    { href: '/activity', title: 'Activity', body: 'Who viewed, changed or exported records, with unusual activity flagged.', show: isAdmin },
    { href: '/team', title: 'Team', body: 'Approve people, set roles and safeguarding leads.', show: isAdmin },
  ].filter((t) => t.show);
  return (
    <div className="pf-page">
      <p className="pf-eyebrow">Admin</p>
      <h1 className="pf-title">Compliance &amp; oversight</h1>
      <div className="pp-stack">
        {tiles.map((t) => (
          <Link key={t.href} href={t.href} className="pf-card" style={{ display: 'block', textDecoration: 'none' }}>
            <p className="pf-card-label">{t.title}</p>
            <p className="pp-muted" style={{ margin: 0 }}>{t.body}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
