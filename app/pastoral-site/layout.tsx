import type { Metadata } from 'next';
import PastoralGate from '@/components/pastoral/PastoralGate';
import PastoralShell from '@/components/pastoral/PastoralShell';
import './pastoral.css';

export const metadata: Metadata = {
  title: { default: 'Pastoral · Alignment Church', template: '%s · Pastoral' },
  robots: { index: false, follow: false, nocache: true },
  manifest: null,
  appleWebApp: { capable: false },
};

export const dynamic = 'force-dynamic';

export default function PastoralLayout({ children }: { children: React.ReactNode }) {
  return (
    <PastoralGate>
      <PastoralShell>{children}</PastoralShell>
    </PastoralGate>
  );
}
