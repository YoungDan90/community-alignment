import { NextRequest, NextResponse } from 'next/server';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { EVENTS_SITE_URL, mapsUrl } from '@/lib/events/data';
import { formatLongDate, formatTimeRange } from '@/lib/events/time';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid' }, { status: 400 });
  }

  // Honeypot: real visitors never see this field.
  if (typeof body.website === 'string' && body.website.trim()) {
    return NextResponse.json({ ok: true, emailed: false });
  }

  const eventId = String(body.eventId ?? '');
  const occurrenceStart = String(body.occurrenceStart ?? '');
  const name = String(body.name ?? '').trim();
  const email = String(body.email ?? '').trim();
  const phone = String(body.phone ?? '').trim();
  const tickets = Number(body.tickets);

  if (
    !/^[0-9a-f-]{36}$/i.test(eventId) ||
    Number.isNaN(Date.parse(occurrenceStart)) ||
    !name || name.length > 120 ||
    !EMAIL_RE.test(email) || email.length > 254 ||
    phone.length > 40 ||
    !Number.isInteger(tickets) || tickets < 1 || tickets > 10
  ) {
    return NextResponse.json({ ok: false, error: 'invalid' }, { status: 400 });
  }

  // Anon key is sufficient — register_for_event is a SECURITY DEFINER
  // function that only accepts public, open, upcoming events.
  const supabase = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  );

  const { data, error } = await supabase.rpc('register_for_event', {
    p_event_id: eventId,
    p_occurrence_start: new Date(occurrenceStart).toISOString(),
    p_full_name: name,
    p_email: email,
    p_phone: phone || null,
    p_tickets: tickets,
  });

  if (error) {
    console.error('[events/register] rpc error:', error.message);
    return NextResponse.json({ ok: false, error: 'server' }, { status: 500 });
  }

  const result = data as { ok: boolean; error?: string; places_left?: number };
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error, placesLeft: result.places_left }, { status: 409 });
  }

  let emailed = false;
  if (process.env.RESEND_API_KEY && process.env.RESEND_API_KEY !== 'your-resend-api-key-here') {
    try {
      const { data: ev } = await supabase
        .from('events')
        .select('title, location, start_at, end_at')
        .eq('id', eventId)
        .maybeSingle();

      if (ev) {
        const start = new Date(occurrenceStart);
        const end = ev.end_at ? new Date(start.getTime() + (Date.parse(ev.end_at) - Date.parse(ev.start_at))) : null;
        const eventUrl = `${EVENTS_SITE_URL}/${eventId}`;
        const icsUrl = `${EVENTS_SITE_URL}/api/events/${eventId}/ics?date=${encodeURIComponent(start.toISOString())}`;
        const title = escapeHtml(ev.title);
        const location = ev.location ? escapeHtml(ev.location) : null;

        await new Resend(process.env.RESEND_API_KEY).emails.send({
          from: 'Alignment Church Events <noreply@alignmentchurch.uk>',
          to: email,
          replyTo: process.env.CONTACT_EMAIL ?? 'info@alignmentchurch.uk',
          subject: `You're going: ${ev.title}`,
          html: `
            <div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; color: #0f1e2e;">
              <div style="background: #0f1e2e; padding: 28px 24px; text-align: center;">
                <p style="color: #c6a75e; font-size: 11px; letter-spacing: 0.25em; text-transform: uppercase; margin: 0 0 8px;">Alignment Church Events</p>
                <h1 style="color: #ffffff; font-size: 24px; font-weight: normal; margin: 0;">You're going!</h1>
              </div>
              <div style="padding: 28px 24px; border: 1px solid #e5e7eb; background: #ffffff;">
                <p style="margin: 0 0 18px; line-height: 1.6;">Hi ${escapeHtml(name.split(' ')[0])}, your ${tickets > 1 ? `${tickets} places are` : 'place is'} reserved. We can't wait to see you.</p>
                <div style="border-left: 3px solid #c6a75e; padding: 4px 0 4px 16px; margin: 0 0 22px;">
                  <p style="margin: 0 0 6px; font-size: 20px; font-family: Georgia, serif;">${title}</p>
                  <p style="margin: 0 0 4px; color: #55657a;">${formatLongDate(start)} · ${formatTimeRange(start, end)}</p>
                  ${location ? `<p style="margin: 0; color: #55657a;">${location} · <a href="${mapsUrl(ev.location!)}" style="color: #7a5f22;">Directions</a></p>` : ''}
                </div>
                <a href="${icsUrl}" style="display: inline-block; background: #c6a75e; color: #0f1e2e; padding: 12px 22px; text-decoration: none; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; font-weight: bold;">Add to calendar</a>
                <p style="margin: 22px 0 0; font-size: 13px; color: #55657a;"><a href="${eventUrl}" style="color: #7a5f22;">View event details</a> · Can't make it? Just reply to this email.</p>
              </div>
              <p style="text-align: center; font-size: 12px; color: #9ca3af; margin: 16px 0;">Alignment Church · The Cornerstone URC, Bournemouth Park Rd, Southend-on-Sea SS2 5JL</p>
            </div>
          `,
        });
        emailed = true;
      }
    } catch (emailErr) {
      // Registration is already saved; the email is a courtesy.
      console.error('[events/register] email error:', emailErr);
    }
  }

  return NextResponse.json({ ok: true, emailed });
}
