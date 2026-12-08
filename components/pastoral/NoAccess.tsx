import Link from 'next/link';

export default function NoAccess({ what }: { what: string }) {
  return (
    <div className="pf-page">
      <div className="pf-empty">
        <span className="pf-empty-icon">◆</span>
        {what} isn&rsquo;t available with read-only access.<br />
        <Link href="/" style={{ color: 'var(--pf-gold)' }}>Back to home</Link>
      </div>
    </div>
  );
}
