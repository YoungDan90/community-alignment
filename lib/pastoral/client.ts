import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

// The SEPARATE pastoral database (alignment-pastoral project) — never the
// community one. Anon key only: every table requires an approved team
// member with two-factor sign-in, enforced by RLS in the database.
let client: SupabaseClient | null = null;

export function pastoralConfigured() {
  return !!(process.env.NEXT_PUBLIC_PASTORAL_SUPABASE_URL && process.env.NEXT_PUBLIC_PASTORAL_SUPABASE_ANON_KEY);
}

export function pastoral(): SupabaseClient {
  if (!client) {
    client = createBrowserClient(
      process.env.NEXT_PUBLIC_PASTORAL_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_PASTORAL_SUPABASE_ANON_KEY!,
    );
  }
  return client;
}
