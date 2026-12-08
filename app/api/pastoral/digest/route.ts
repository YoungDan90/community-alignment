import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface Row {
  email: string; display_name: string | null; followups_due: number; followups_week: number;
  dates_week: number; checks_attention: number; sar_overdue: number;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Daily counts-only reminder. Never includes names or case details. */
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_PASTORAL_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_PASTORAL_SUPABASE_ANON_KEY;
  const secret = process.env.PASTORAL_DIGEST_SECRET;
  const resendKey = process.env.RESEND_API_KEY;
  if (!url || !anon || !secret) return NextResponse.json({ error: 'not configured' }, { status: 503 });
  if (!resendKey || resendKey === 'your-resend-api-key-here') return NextResponse.json({ skipped: 'no email key configured' });

  const res = await fetch(`${url}/rest/v1/rpc/digest_due`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_secret: secret }),
  });
  if (!res.ok) return NextResponse.json({ error: 'digest query failed' }, { status: 502 });
  const rows = (await res.json()) as Row[];

  let sent = 0;
  for (const r of rows) {
    const lines = [
      r.followups_due > 0 && `${plural(r.followups_due, 'follow-up is', 'follow-ups are')} due or overdue`,
      r.followups_week > 0 && `${plural(r.followups_week, 'follow-up', 'follow-ups')} coming up this week`,
      r.dates_week > 0 && `${plural(r.dates_week, 'significant date', 'significant dates')} this week`,
      r.checks_attention > 0 && `${plural(r.checks_attention, 'DBS/training record', 'DBS/training records')} expired or expiring soon`,
      r.sar_overdue > 0 && `${plural(r.sar_overdue, 'data request', 'data requests')} due within a week or overdue`,
    ].filter(Boolean) as string[];
    if (lines.length === 0) continue;
    const text = `Hello${r.display_name ? ` ${r.display_name.split(' ')[0]}` : ''},\n\n${lines.map((l) => `• ${l}`).join('\n')}\n\nSign in to see the details: https://pastoral.alignmentchurch.uk\n\nThis email only contains numbers — no names or case details.`;
    const out = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'Alignment Pastoral <noreply@alignmentchurch.uk>', to: r.email, subject: 'Pastoral reminders for today', text }),
    });
    if (out.ok) sent++;
  }
  return NextResponse.json({ checked: rows.length, sent });
}
