import { NextRequest, NextResponse } from 'next/server';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';

// Copies community-app members into the separate pastoral database.
// The pastoral side is written AS the calling team member (their token),
// so the pastoral database's own RLS — approved + two-factor — still
// decides whether anything is allowed. This deployment never holds a
// pastoral service-role key.

const noStore = { 'Cache-Control': 'no-store' };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: noStore });

interface CommunityProfile {
  id: string;
  full_name: string | null;
  phone: string | null;
  address: string | null;
  birthday: string | null;
  member_status: string | null;
  join_date: string | null;
  status: string | null;
}

interface PastoralPerson {
  id: string;
  community_profile_id: string | null;
  email: string | null;
  first_name: string;
  last_name: string | null;
  phone: string | null;
  address: string | null;
  date_of_birth: string | null;
  membership_status: string | null;
  joined_on: string | null;
}

function splitName(full: string) {
  const parts = full.trim().split(/\s+/);
  return { first_name: parts[0], last_name: parts.length > 1 ? parts.slice(1).join(' ') : null };
}

export async function POST(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const url = process.env.NEXT_PUBLIC_PASTORAL_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_PASTORAL_SUPABASE_ANON_KEY;
  if (!url || !anon) return fail('Pastoral database not configured.', 503);
  if (!token) return fail('Not signed in.', 401);

  const pastoralDb = createSupabaseClient(url, anon, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: allowed } = await pastoralDb.rpc('am_i_team');
  if (allowed !== true) return fail('Only approved pastoral team members (with two-step sign-in) can import.', 403);

  // ── read the community side ──
  const community = createAdminClient();
  const { data: profiles, error: pErr } = await community
    .from('profiles')
    .select('id, full_name, phone, address, birthday, member_status, join_date, status');
  if (pErr) {
    console.error('[pastoral/import] community profiles:', pErr.message);
    return fail('Couldn’t read the community app’s members.', 502);
  }

  const emails = new Map<string, string>();
  for (let page = 1; page < 50; page++) {
    const { data, error } = await community.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) { console.error('[pastoral/import] list users:', error.message); break; }
    data.users.forEach((u) => u.email && emails.set(u.id, u.email.toLowerCase()));
    if (data.users.length < 1000) break;
  }

  // Declined sign-ups never joined the church; skip them.
  const source = ((profiles as CommunityProfile[]) ?? []).filter((p) => p.status !== 'declined' && p.full_name?.trim());

  // ── match against the pastoral side ──
  const { data: existingRows, error: eErr } = await pastoralDb
    .from('people')
    .select('id, community_profile_id, email, first_name, last_name, phone, address, date_of_birth, membership_status, joined_on');
  if (eErr) return fail('Couldn’t read the pastoral records.', 502);
  const existing = (existingRows as PastoralPerson[]) ?? [];
  const byProfile = new Map(existing.filter((p) => p.community_profile_id).map((p) => [p.community_profile_id!, p]));
  const byEmail = new Map(existing.filter((p) => p.email && !p.community_profile_id).map((p) => [p.email!.toLowerCase(), p]));

  const inserts: Record<string, unknown>[] = [];
  let updated = 0;

  for (const prof of source) {
    const email = emails.get(prof.id) ?? null;
    const fromCommunity = {
      ...splitName(prof.full_name!),
      email,
      phone: prof.phone,
      address: prof.address,
      date_of_birth: prof.birthday,
      membership_status: mapStatus(prof.member_status),
      joined_on: prof.join_date,
    };
    const match = byProfile.get(prof.id) ?? (email ? byEmail.get(email) : undefined);

    if (!match) {
      inserts.push({ ...fromCommunity, membership_status: mapStatus(prof.member_status), community_profile_id: prof.id });
      continue;
    }

    // Community is the source for contact details only; never blank out
    // something the pastoral team entered.
    const changes: Record<string, unknown> = {};
    if (!match.community_profile_id) changes.community_profile_id = prof.id;
    for (const [k, v] of Object.entries(fromCommunity)) {
      if (v != null && v !== '' && v !== match[k as keyof PastoralPerson]) changes[k] = v;
    }
    if (Object.keys(changes).length) {
      const { error } = await pastoralDb.from('people').update(changes).eq('id', match.id);
      if (!error) updated += 1;
      else console.error('[pastoral/import] update:', error.message);
    }
  }

  let created = 0;
  for (let i = 0; i < inserts.length; i += 200) {
    const batch = inserts.slice(i, i + 200);
    const { error } = await pastoralDb.from('people').insert(batch);
    if (error) {
      console.error('[pastoral/import] insert:', error.message);
      return fail(`Imported ${created} before an error — try again to finish.`, 500);
    }
    created += batch.length;
  }

  return NextResponse.json({ created, updated }, { headers: noStore });
}

/** Community statuses aren't all valid here; anything unrecognised becomes 'member'. */
function mapStatus(s: string | null): string {
  const ok = ['member', 'leader', 'attendee', 'visitor', 'external', 'left'];
  const v = (s ?? '').toLowerCase();
  return ok.includes(v) ? v : 'member';
}
