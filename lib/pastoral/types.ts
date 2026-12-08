export type TeamRole = 'pending' | 'member' | 'admin' | 'viewer' | 'removed';

export interface TeamMember {
  user_id: string;
  email: string;
  display_name: string | null;
  role: TeamRole;
  is_dsl: boolean;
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
  left_on: string | null;
  left_reason: string | null;
  background: string | null;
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
  assigned_to: string | null;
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
  restricted: boolean;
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

export type MembershipStatus = 'member' | 'leader' | 'attendee' | 'visitor' | 'external' | 'left';

export const MEMBERSHIP: { id: MembershipStatus; label: string; group: 'member' | 'not_member' | 'left'; hint: string }[] = [
  { id: 'member', label: 'Member', group: 'member', hint: 'A member of Alignment Church' },
  { id: 'leader', label: 'Member & leader', group: 'member', hint: 'A member who serves in leadership' },
  { id: 'attendee', label: 'Regular attender', group: 'not_member', hint: 'Comes regularly, not (yet) a member' },
  { id: 'visitor', label: 'Visitor', group: 'not_member', hint: 'Has visited, e.g. a Sunday guest or event' },
  { id: 'external', label: 'Not connected to the church', group: 'not_member', hint: 'Recorded only for safeguarding or pastoral reasons' },
  { id: 'left', label: 'Left the church', group: 'left', hint: 'No longer part of the church' },
];

export const LEFT_REASONS = ['Moved away', 'Joined another church', 'Stopped attending', 'Asked to leave', 'Passed away', 'Other'];

export const membershipLabel = (s: string | null) => MEMBERSHIP.find((m) => m.id === s)?.label ?? 'Not set';
export const membershipGroup = (s: string | null) => MEMBERSHIP.find((m) => m.id === s)?.group ?? 'not_member';

export interface MembershipChange {
  id: string;
  person_id: string;
  from_status: string | null;
  to_status: string | null;
  effective_on: string;
  note: string | null;
  changed_by_name: string | null;
  created_at: string;
}

export interface ConcernLink {
  id: string;
  concern_id: string;
  related_concern_id: string;
  note: string | null;
  added_by: string;
  added_by_name: string;
  created_at: string;
}

export const PERSON_COLUMNS =
  'id, community_profile_id, first_name, last_name, preferred_name, date_of_birth, email, phone, address, household_id, household_role, membership_status, joined_on, emergency_contact_name, emergency_contact_phone, care_lead_id, tags, archived, left_on, left_reason, background, created_at, updated_at';

// ── files ──
export type FileCategory = 'care_plan' | 'safeguarding_plan' | 'consent' | 'court' | 'screenshot' | 'correspondence' | 'photo' | 'other';

export const FILE_CATEGORIES: { id: FileCategory; label: string }[] = [
  { id: 'care_plan', label: 'Care / support plan' },
  { id: 'safeguarding_plan', label: 'Safeguarding plan' },
  { id: 'consent', label: 'Consent form' },
  { id: 'court', label: 'Court / legal document' },
  { id: 'screenshot', label: 'Screenshot' },
  { id: 'correspondence', label: 'Letter / correspondence' },
  { id: 'photo', label: 'Photo' },
  { id: 'other', label: 'Other' },
];

export interface CaseFile {
  id: string;
  person_id: string;
  concern_id: string | null;
  category: FileCategory;
  title: string;
  description: string | null;
  storage_path: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  uploaded_by: string;
  uploaded_by_name: string;
  created_at: string;
}

export const FILE_BUCKET = 'pastoral-files';
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const FILE_ACCEPT = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv';

// ── significant dates ──
export type DateKind = 'court' | 'hospital' | 'bereavement' | 'funeral' | 'anniversary' | 'appointment' | 'release' | 'other';

export const DATE_KINDS: { id: DateKind; label: string }[] = [
  { id: 'court', label: 'Court / legal' },
  { id: 'hospital', label: 'Hospital / medical' },
  { id: 'bereavement', label: 'Bereavement' },
  { id: 'funeral', label: 'Funeral' },
  { id: 'anniversary', label: 'Anniversary' },
  { id: 'appointment', label: 'Appointment' },
  { id: 'release', label: 'Release / return' },
  { id: 'other', label: 'Other' },
];

export interface SignificantDate {
  id: string;
  person_id: string;
  kind: DateKind;
  title: string;
  event_date: string;
  event_time: string | null;
  repeats_yearly: boolean;
  notes: string | null;
  created_by: string;
  created_by_name: string;
  created_at: string;
}

// ── leaders linked to a case ──
export type LeaderRole = 'lead' | 'involved' | 'informed' | 'reporter';

export const LEADER_ROLES: { id: LeaderRole; label: string; hint: string }[] = [
  { id: 'lead', label: 'Case lead', hint: 'Responsible for driving the case' },
  { id: 'involved', label: 'Involved', hint: 'Actively working on it' },
  { id: 'informed', label: 'Kept informed', hint: 'Needs updates, not actions' },
  { id: 'reporter', label: 'Raised the concern', hint: 'Noticed or was told' },
];

export interface ConcernLeader {
  id: string;
  concern_id: string;
  team_user_id: string | null;
  name: string;
  role: LeaderRole;
  contact: string | null;
  note: string | null;
  added_by: string;
  added_by_name: string;
  created_at: string;
}

// ── policies ──
export interface Policy {
  id: string;
  slug: string;
  title: string;
  body: string;
  version: number;
  effective_on: string | null;
  review_due: string | null;
  updated_by_name: string | null;
  updated_at: string;
  created_at: string;
}

export interface PolicyAck {
  id: string;
  policy_id: string;
  version: number;
  user_id: string;
  user_name: string;
  acknowledged_at: string;
}

// ── checks, training & consents ──
export type CheckKind = 'dbs' | 'training' | 'consent' | 'reference' | 'other';
export const CHECK_KINDS: { id: CheckKind; label: string; example: string }[] = [
  { id: 'dbs', label: 'DBS check', example: 'Enhanced DBS with barred list' },
  { id: 'training', label: 'Safeguarding training', example: 'Level 2 safeguarding' },
  { id: 'consent', label: 'Consent', example: 'Consent to hold and share contact details' },
  { id: 'reference', label: 'Reference', example: 'Reference from previous church' },
  { id: 'other', label: 'Other', example: '' },
];
export interface PersonCheck {
  id: string; person_id: string; kind: CheckKind; title: string; reference: string | null;
  issued_on: string | null; expires_on: string | null; notes: string | null;
  created_by_name: string; created_at: string;
}

export type SarKind = 'access' | 'correction' | 'erasure' | 'objection' | 'other';
export type SarStatus = 'open' | 'in_progress' | 'completed' | 'refused';
export const SAR_KINDS: { id: SarKind; label: string }[] = [
  { id: 'access', label: 'Access to their data' }, { id: 'correction', label: 'Correct their data' },
  { id: 'erasure', label: 'Erase their data' }, { id: 'objection', label: 'Object to use of data' }, { id: 'other', label: 'Other' },
];
export interface SubjectRequest {
  id: string; person_id: string | null; requester: string; kind: SarKind; received_on: string;
  due_on: string; status: SarStatus; completed_on: string | null; notes: string | null;
}
