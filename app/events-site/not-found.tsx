import Link from 'next/link';

export default function EventNotFound() {
  return (
    <main className="ev-main">
      <div className="ev-wrap">
        <div className="ev-empty">
          <h3>We couldn&rsquo;t find that event</h3>
          <p>It may have been removed, or the link might be mistyped.</p>
          <Link href="/" className="ev-btn ev-btn--navy">See upcoming events</Link>
        </div>
      </div>
    </main>
  );
}
