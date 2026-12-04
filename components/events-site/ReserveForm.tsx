'use client';

import { useState } from 'react';
import Link from 'next/link';
import { IconCheck } from './EventBits';

interface Props {
  eventId: string;
  occurrenceStart: string;
  placesLeft: number | null;
  registrationOpen: boolean;
  title: string;
  whenLabel: string;
  icsHref: string;
}

const ERRORS: Record<string, string> = {
  full: 'Sorry — there aren’t enough places left for that many tickets.',
  closed: 'Registration for this event has closed.',
  ended: 'This event has already taken place.',
  already_registered: 'You’ve already reserved a place for this date with that email.',
  not_found: 'This event is no longer available.',
  bad_date: 'That date isn’t available — please pick another.',
  invalid: 'Please check your name and email.',
};

export default function ReserveForm({ eventId, occurrenceStart, placesLeft, registrationOpen, title, whenLabel, icsHref }: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [tickets, setTickets] = useState(1);
  const [website, setWebsite] = useState(''); // honeypot
  const [status, setStatus] = useState<'idle' | 'sending' | 'done'>('idle');
  const [emailed, setEmailed] = useState(false);
  const [error, setError] = useState('');
  const [shared, setShared] = useState(false);

  const maxTickets = Math.min(10, placesLeft ?? 10);
  const soldOut = placesLeft === 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('sending');
    setError('');
    try {
      const res = await fetch('/api/events/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId, occurrenceStart, name, email, phone, tickets, website }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok) {
        setEmailed(!!json.emailed);
        setStatus('done');
        return;
      }
      setError(ERRORS[json.error] ?? 'Something went wrong — please try again, or email info@alignmentchurch.uk.');
    } catch {
      setError('Couldn’t connect — check your internet connection and try again.');
    }
    setStatus('idle');
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title, text: `${title} — ${whenLabel}`, url });
      else { await navigator.clipboard.writeText(url); setShared(true); }
    } catch { /* share sheet dismissed */ }
  };

  if (status === 'done') {
    return (
      <div className="ev-success" role="status">
        <div className="ev-success-icon"><IconCheck /></div>
        <h2>You&rsquo;re going!</h2>
        <p>
          {tickets > 1 ? `${tickets} places are` : 'Your place is'} reserved for <strong>{title}</strong>, {whenLabel}.
          {emailed ? ` We’ve emailed your confirmation to ${email}.` : ''}
        </p>
        <div className="ev-success-actions">
          <a href={icsHref} className="ev-btn ev-btn--block">Add to calendar</a>
          <button type="button" className="ev-btn ev-btn--outline ev-btn--block" onClick={share}>
            {shared ? 'Link copied' : 'Invite a friend'}
          </button>
          <Link href="/" className="ev-btn ev-btn--outline ev-btn--block">Browse more events</Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <p className="ev-ticket-price">Free</p>
      <p className="ev-ticket-sub">
        {whenLabel}
        {placesLeft !== null && !soldOut && <><br />{placesLeft} {placesLeft === 1 ? 'place' : 'places'} left</>}
      </p>

      {!registrationOpen ? (
        <p className="ev-error" style={{ marginBottom: 0 }}>Registration for this event has closed.</p>
      ) : soldOut ? (
        <p className="ev-error" style={{ marginBottom: 0 }}>This date is fully booked.</p>
      ) : (
        <form onSubmit={submit}>
          <div className="ev-field">
            <label htmlFor="ev-tickets">Places</label>
            <select id="ev-tickets" className="ev-input" value={tickets} onChange={(e) => setTickets(Number(e.target.value))}>
              {Array.from({ length: maxTickets }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{n} {n === 1 ? 'person' : 'people'}</option>
              ))}
            </select>
          </div>
          <div className="ev-field">
            <label htmlFor="ev-name">Full name</label>
            <input id="ev-name" className="ev-input" required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="ev-field">
            <label htmlFor="ev-email">Email</label>
            <input id="ev-email" className="ev-input" type="email" required maxLength={254} autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="ev-field">
            <label htmlFor="ev-phone">Phone <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>(optional)</span></label>
            <input id="ev-phone" className="ev-input" type="tel" maxLength={40} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}>
            <label htmlFor="ev-website">Website</label>
            <input id="ev-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>

          {error && <p className="ev-error" role="alert">{error}</p>}
          <button type="submit" className="ev-btn ev-btn--block" disabled={status === 'sending'}>
            {status === 'sending' ? 'Reserving…' : 'Reserve my place'}
          </button>
          <p className="ev-note">We&rsquo;ll only use your details to organise this event and contact you about it.</p>
        </form>
      )}
    </>
  );
}
