import { pastoral } from './client';
import {
  PERSON_COLUMNS,
  type CaseFile, type Concern, type ConcernEntry, type ConcernLeader, type Household,
  type PastoralNote, type Person, type SignificantDate, type TeamMember,
} from './types';

export interface ReportConcern { concern: Concern; entries: ConcernEntry[]; leaders: ConcernLeader[]; files: CaseFile[] }
export interface ReportPerson {
  person: Person;
  household: Household | null;
  careLead: string | null;
  notes: PastoralNote[];
  dates: SignificantDate[];
  concerns: ReportConcern[];
  files: CaseFile[];
}

export interface ReportOptions {
  profile: boolean;
  notes: boolean;
  concerns: boolean;
  dates: boolean;
  files: boolean;
  images: boolean;
}

/** Everything about the chosen people (or just one case) in one round of queries. */
export async function loadReport(personIds: string[], concernId?: string): Promise<ReportPerson[]> {
  const sb = pastoral();
  const concernQuery = concernId
    ? sb.from('safeguarding_concerns').select('*').eq('id', concernId)
    : sb.from('safeguarding_concerns').select('*').in('person_id', personIds).order('reported_on');

  const [people, households, team, notes, dates, files, concerns] = await Promise.all([
    sb.from('people').select(PERSON_COLUMNS).in('id', personIds),
    sb.from('households').select('id, name, address'),
    sb.from('team_members').select('*'),
    sb.from('pastoral_notes').select('*').in('person_id', personIds).order('created_at'),
    sb.from('significant_dates').select('*').in('person_id', personIds).order('event_date'),
    sb.from('case_files').select('*').in('person_id', personIds).order('created_at'),
    concernQuery,
  ]);

  const concernRows = (concerns.data as Concern[]) ?? [];
  const concernIds = concernRows.map((c) => c.id);
  const [entries, leaders] = concernIds.length
    ? await Promise.all([
        sb.from('safeguarding_entries').select('*').in('concern_id', concernIds).order('occurred_on').order('created_at'),
        sb.from('concern_leaders').select('*').in('concern_id', concernIds).order('created_at'),
      ])
    : [{ data: [] }, { data: [] }];

  const allFiles = (files.data as CaseFile[]) ?? [];
  const teamRows = (team.data as TeamMember[]) ?? [];
  const householdRows = (households.data as Household[]) ?? [];

  return ((people.data as Person[]) ?? [])
    .sort((a, b) => personIds.indexOf(a.id) - personIds.indexOf(b.id))
    .map((person) => ({
      person,
      household: householdRows.find((h) => h.id === person.household_id) ?? null,
      careLead: teamRows.find((t) => t.user_id === person.care_lead_id)?.display_name ?? teamRows.find((t) => t.user_id === person.care_lead_id)?.email ?? null,
      notes: ((notes.data as PastoralNote[]) ?? []).filter((n) => n.person_id === person.id),
      dates: ((dates.data as SignificantDate[]) ?? []).filter((d) => d.person_id === person.id),
      // In single-case mode only that case's own files are relevant.
      files: concernId ? [] : allFiles.filter((f) => f.person_id === person.id && !f.concern_id),
      concerns: concernRows.filter((c) => c.person_id === person.id).map((concern) => ({
        concern,
        entries: ((entries.data as ConcernEntry[]) ?? []).filter((e) => e.concern_id === concern.id),
        leaders: ((leaders.data as ConcernLeader[]) ?? []).filter((l) => l.concern_id === concern.id),
        files: allFiles.filter((f) => f.concern_id === concern.id),
      })),
    }));
}
