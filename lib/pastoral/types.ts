export type TeamRole = 'pending' | 'member' | 'admin' | 'removed';

export interface TeamMember {
  user_id: string;
  email: string;
  display_name: string | null;
  role: TeamRole;
  created_at: string;
}

export interface Household {
  id: string;
  name: string;
  address: string | null;
}

export interface Person {
  id: string;
  community_profile_id: string | null;
  first_name: string;
  last_name: string | null;
  preferred_name: string | null;
  date_of_birth: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  household_id: string | null;
  household_role: string | null;
  membership_status: string | null;
  joined_on: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  care_lead_id: string | null;
  tags: string[];
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export type NoteKind = 'note' | 'visit' | 'call' | 'message' | 'meeting' | 'prayer';

export interface PastoralNote {
  id: string;
  person_id: string;
  kind: NoteKind;
  body: string;
  follow_up_on: string | null;
  follow_up_done: boolean;
  author_id: string;
  author_name: string;
  created_at: string;
  updated_at: string;
}

export type ConcernStatus = 'open' | 'monitoring' | 'referred' | 'closed';

export interface Concern {
  id: string;
  person_id: string;
  title: string;
  category: string | null;
  status: ConcernStatus;
  reported_by: string | null;
  reported_on: string;
  description: string;
  created_by: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

export type EntryKind = 'update' | 'action' | 'referral' | 'decision' | 'status';

export interface ConcernEntry {
  id: string;
  concern_id: string;
  kind: EntryKind;
  body: string;
  agency: string | null;
  occurred_on: string;
  author_id: string;
  author_name: string;
  created_at: string;
}

export interface AuditRow {
  id: number;
  at: string;
  user_name: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  changes: Record<string, unknown> | null;
}

export const NOTE_KINDS: { id: NoteKind; label: string }[] = [
  { id: 'note', label: 'Note' },
  { id: 'visit', label: 'Visit' },
  { id: 'call', label: 'Call' },
  { id: 'message', label: 'Message' },
  { id: 'meeting', label: 'Meeting' },
  { id: 'prayer', label: 'Prayer' },
];

export const CONCERN_CATEGORIES = [
  'Neglect', 'Physical abuse', 'Emotional abuse', 'Sexual abuse', 'Domestic abuse',
  'Self-harm / suicide risk', 'Financial abuse', 'Online safety', 'Spiritual abuse', 'Other',
];

export const CONCERN_STATUSES: { id: ConcernStatus; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'monitoring', label: 'Monitoring' },
  { id: 'referred', label: 'Referred' },
  { id: 'closed', label: 'Closed' },
];

export const ENTRY_KINDS: { id: Exclude<EntryKind, 'status'>; label: string }[] = [
  { id: 'update', label: 'Update' },
  { id: 'action', label: 'Action taken' },
  { id: 'referral', label: 'Referral' },
  { id: 'decision', label: 'Decision' },
];

export const AGENCIES = [
  "Children's Services (MASH)", 'LADO', 'Adult Social Care', 'Police', 'GP / health', 'Thirtyone:eight', 'School', 'Other',
];

export const MEMBERSHIP_STATUSES = ['visitor', 'attendee', 'member', 'leader'];

export const PERSON_COLUMNS =
  'id, community_profile_id, first_name, last_name, preferred_name, date_of_birth, email, phone, address, household_id, household_role, membership_status, joined_on, emergency_contact_name, emergency_contact_phone, care_lead_id, tags, archived, created_at, updated_at';
