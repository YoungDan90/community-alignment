import type { Metadata } from 'next';
import Link from 'next/link';
import { EVENTS_SITE_URL } from '@/lib/events/data';
import './events.css';

const MAIN_SITE = 'https://www.alignmentchurch.uk';

export const metadata: Metadata = {
  metadataBase: new URL(EVENTS_SITE_URL),
  title: { default: 'Events · Alignment Church', template: '%s · Alignment Church Events' },
  description: 'Services, prayer nights, outreach and gatherings at Alignment Church, Southend-on-Sea. Reserve your free place.',
  // The root manifest belongs to the member app — don't offer it here.
  manifest: null,
  openGraph: { siteName: 'Alignment Church Events', type: 'website', locale: 'en_GB' },
};

export default function EventsSiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ev-site">
      <header className="ev-header">
        <div className="ev-wrap">
          <Link href="/" className="ev-logo" aria-label="Alignment Church Events — home">
            <span className="ev-logo-mark">AC</span>
            <span className="ev-logo-name">Alignment Church</span>
            <span className="ev-logo-tag">Events</span>
          </Link>
          <nav className="ev-header-nav" aria-label="Site">
            <Link href="/" className="ev-header-link ev-header-link--home">All events</Link>
            <a href={MAIN_SITE} className="ev-header-link">
              <span className="ev-header-link--wide">Visit&nbsp;</span>Our website
            </a>
          </nav>
        </div>
      </header>

      {children}

      <footer className="ev-footer">
        <div className="ev-wrap">
          <div>
            <p className="ev-footer-brand">Alignment Church</p>
            <p>The Cornerstone URC, Bournemouth Park Rd, Southend-on-Sea SS2 5JL</p>
            <p>Sundays at 2:00pm · <a href="mailto:info@alignmentchurch.uk" style={{ color: 'inherit' }}>info@alignmentchurch.uk</a></p>
          </div>
          <nav className="ev-footer-links" aria-label="Alignment Church">
            <a href={MAIN_SITE}>alignmentchurch.uk</a>
            <a href={`${MAIN_SITE}/#about`}>About us</a>
            <a href={`${MAIN_SITE}/join`}>Join the church</a>
            <a href={`${MAIN_SITE}/#give`}>Give</a>
            <a href={`${MAIN_SITE}/login`}>Member login</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
