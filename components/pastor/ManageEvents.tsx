'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { EVENT_CATEGORIES, EVENTS_SITE_URL } from '@/lib/events/config';

interface EventRow {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  start_at: string;
  end_at: string | null;
  recurrence: 'none' | 'weekly';
  recurrence_until: string | null;
  is_public: boolean;
  image_url: string | null;
  category: string | null;
  capacity: number | null;
  registration_open: boolean;
}

interface Registration {
  id: string;
  event_id: string;
  occurrence_start: string;
  full_name: string;
  email: string;
  phone: string | null;
  tickets: number;
  created_at: string;
}

const COLUMNS = 'id, title, description, location, start_at, end_at, recurrence, recurrence_until, is_public, image_url, category, capacity, registration_open';

// <input type="datetime-local"> wants local wall-clock "YYYY-MM-DDTHH:mm".
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function ManageEvents() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [recurrence, setRecurrence] = useState<'none' | 'weekly'>('none');
  const [recurrenceUntil, setRecurrenceUntil] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [category, setCategory] = useState('');
  const [capacity, setCapacity] = useState('');
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [openAttendees, setOpenAttendees] = useState<string | null>(null);

  const loadEvents = async (supabase: ReturnType<typeof createClient>) => {
    const [{ data, error: listError }, { data: regs }] = await Promise.all([
      supabase.from('events').select(COLUMNS).order('start_at', { ascending: true }),
      supabase.from('event_registrations').select('id, event_id, occurrence_start, full_name, email, phone, tickets, created_at').order('occurrence_start'),
    ]);
    if (listError) {
      // Public-site columns don't exist until the events migration runs —
      // keep the existing calendar events manageable in the meantime.
      const { data: basic } = await supabase
        .from('events')
        .select('id, title, description, location, start_at, end_at, recurrence, recurrence_until')
        .order('start_at', { ascending: true });
      setEvents(((basic ?? []) as Omit<EventRow, 'is_public' | 'image_url' | 'category' | 'capacity' | 'registration_open'>[])
        .map((e) => ({ ...e, is_public: false, image_url: null, category: null, capacity: null, registration_open: true })));
    } else {
      setEvents((data as EventRow[]) ?? []);
    }
    setRegistrations((regs as Registration[]) ?? []);
  };

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      await loadEvents(supabase);
      setLoading(false);
    })();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setTitle(''); setDescription(''); setLocation('');
    setStartAt(''); setEndAt(''); setRecurrence('none'); setRecurrenceUntil('');
    setIsPublic(false); setCategory(''); setCapacity(''); setRegistrationOpen(true); setImageUrl(null);
    setError('');
  };

  const startEditing = (ev: EventRow) => {
    setEditingId(ev.id);
    setTitle(ev.title); setDescription(ev.description ?? ''); setLocation(ev.location ?? '');
    setStartAt(toLocalInput(ev.start_at)); setEndAt(toLocalInput(ev.end_at));
    setRecurrence(ev.recurrence); setRecurrenceUntil(ev.recurrence_until ?? '');
    setIsPublic(ev.is_public); setCategory(ev.category ?? ''); setCapacity(ev.capacity ? String(ev.capacity) : '');
    setRegistrationOpen(ev.registration_open); setImageUrl(ev.image_url);
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleImage = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Please choose an image file.'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Images must be under 5 MB.'); return; }
    setUploading(true);
    setError('');
    const supabase = createClient();
    const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('event-images').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
    if (upErr) setError('Image upload failed. Has the events migration been run in Supabase?');
    else setImageUrl(supabase.storage.from('event-images').getPublicUrl(path).data.publicUrl);
    setUploading(false);
  };

  const handleSave = async () => {
    if (!title.trim() || !startAt) { setError('Title and start date/time are required.'); return; }
    const cap = capacity.trim() ? Number(capacity) : null;
    if (cap !== null && (!Number.isInteger(cap) || cap < 1)) { setError('Capacity must be a whole number above 0, or left blank.'); return; }
    if (endAt && new Date(endAt) <= new Date(startAt)) { setError('The end time must be after the start time.'); return; }
    setSaving(true);
    setError('');
    try {
      const supabase = createClient();
      const fields = {
        title: title.trim(),
        description: description.trim() || null,
        location: location.trim() || null,
        start_at: new Date(startAt).toISOString(),
        end_at: endAt ? new Date(endAt).toISOString() : null,
        recurrence,
        recurrence_until: recurrence === 'weekly' && recurrenceUntil ? recurrenceUntil : null,
        is_public: isPublic,
        category: category || null,
        capacity: cap,
        registration_open: registrationOpen,
        image_url: imageUrl,
      };

      if (editingId) {
        const { error: updateError } = await supabase.from('events').update(fields).eq('id', editingId);
        if (updateError) throw updateError;
      } else {
        const { data: { user } } = await supabase.auth.getUser();
        const { data: profile } = await supabase.from('profiles').select('church_id').eq('id', user!.id).maybeSingle();
        const { error: insertError } = await supabase.from('events').insert({
          ...fields,
          church_id: profile?.church_id ?? null,
          created_by: user?.id ?? null,
        });
        if (insertError) throw insertError;
      }

      resetForm();
      await loadEvents(supabase);
    } catch {
      setError(`Failed to ${editingId ? 'update' : 'create'} event. If this is the first time using public events, run the events migration in Supabase first.`);
    }
    setSaving(false);
  };

  const handleDelete = async (ev: EventRow) => {
    const regCount = registrations.filter((r) => r.event_id === ev.id).length;
    const warning = regCount ? `\n\n${regCount} registration${regCount === 1 ? '' : 's'} will also be deleted.` : '';
    if (!window.confirm(`Delete "${ev.title}"?${warning}`)) return;
    const supabase = createClient();
    await supabase.from('events').delete().eq('id', ev.id);
    setEvents((prev) => prev.filter((e) => e.id !== ev.id));
    setRegistrations((prev) => prev.filter((r) => r.event_id !== ev.id));
    if (editingId === ev.id) resetForm();
  };

  const copyEmails = async (eventId: string) => {
    const emails = Array.from(new Set(registrations.filter((r) => r.event_id === eventId).map((r) => r.email)));
    await navigator.clipboard.writeText(emails.join(', '));
  };

  if (loading) return <p style={{ fontSize: 13, color: 'var(--pf-text-soft)', fontStyle: 'italic' }}>Loading…</p>;

  return (
    <div>
      <div className="pf-card pf-card--accent" style={{ marginBottom: 20 }}>
        <p className="pf-card-label">{editingId ? 'Edit Event' : 'New Event'}</p>
        <div style={{ display: 'grid', gap: 14 }}>
          <div>
            <label className="pf-label" htmlFor="event-title">Title</label>
            <input id="event-title" className="pf-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Prophetic Night" />
          </div>
          <div>
            <label className="pf-label" htmlFor="event-description">Description (optional)</label>
            <textarea id="event-description" className="pf-input" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
          </div>
          <div>
            <label className="pf-label" htmlFor="event-location">Location (optional)</label>
            <input id="event-location" className="pf-input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. The Cornerstone URC, Bournemouth Park Rd, Southend SS2 5JL" />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 10 }}>
            <div>
              <label className="pf-label" htmlFor="event-start">Starts</label>
              <input id="event-start" className="pf-input" type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} style={{ colorScheme: 'dark' }} />
            </div>
            <div>
              <label className="pf-label" htmlFor="event-end">Ends (optional)</label>
              <input id="event-end" className="pf-input" type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} style={{ colorScheme: 'dark' }} />
            </div>
          </div>
          <div>
            <label className="pf-label" htmlFor="event-recurrence">Repeats</label>
            <select id="event-recurrence" className="pf-input" value={recurrence} onChange={(e) => setRecurrence(e.target.value as 'none' | 'weekly')}>
              <option value="none">Doesn&apos;t repeat</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
          {recurrence === 'weekly' && (
            <div>
              <label className="pf-label" htmlFor="event-until">Repeat until (optional)</label>
              <input id="event-until" className="pf-input" type="date" value={recurrenceUntil} onChange={(e) => setRecurrenceUntil(e.target.value)} style={{ colorScheme: 'dark' }} />
            </div>
          )}

          {/* ── public events site ── */}
          <div style={{ borderTop: '1px solid var(--pf-border-soft)', paddingTop: 14 }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', minHeight: 44 }}>
              <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, accentColor: 'var(--pf-gold)' }} />
              <span>
                <span style={{ display: 'block', fontSize: 14, color: 'var(--pf-text-bright)' }}>Show on events.alignmentchurch.uk</span>
                <span className="pf-sub">Anyone can see it and reserve a free place. Leave off for members-only events.</span>
              </span>
            </label>
          </div>

          {isPublic && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 10 }}>
                <div>
                  <label className="pf-label" htmlFor="event-category">Category</label>
                  <select id="event-category" className="pf-input" value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="">None</option>
                    {EVENT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="pf-label" htmlFor="event-capacity">Capacity (blank = unlimited)</label>
                  <input id="event-capacity" className="pf-input" type="number" inputMode="numeric" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="e.g. 80" />
                </div>
              </div>

              <div>
                <span className="pf-label">Cover image (optional — wide images look best)</span>
                {imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageUrl} alt="" style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 'var(--pf-radius-sm)', marginBottom: 8, display: 'block' }} />
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <label className="pf-btn pf-btn--ghost pf-btn--sm" style={{ cursor: uploading ? 'wait' : 'pointer' }}>
                    {uploading ? 'Uploading…' : imageUrl ? 'Replace image' : 'Upload image'}
                    <input type="file" accept="image/*" hidden disabled={uploading} onChange={(e) => { handleImage(e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                  {imageUrl && <button type="button" className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => setImageUrl(null)}>Remove image</button>}
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', minHeight: 44 }}>
                <input type="checkbox" checked={registrationOpen} onChange={(e) => setRegistrationOpen(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--pf-gold)' }} />
                <span style={{ fontSize: 14 }}>Registration open</span>
              </label>
            </>
          )}
        </div>
        {error && <p role="alert" style={{ marginTop: 12, fontSize: 12, color: 'var(--pf-danger)' }}>{error}</p>}
        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          <button onClick={handleSave} disabled={saving || uploading} className="pf-btn">
            {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Create Event'}
          </button>
          {editingId && <button onClick={resetForm} className="pf-btn pf-btn--quiet">Cancel</button>}
        </div>
      </div>

      <p className="pf-card-label" style={{ margin: '0 0 10px' }}>Upcoming &amp; Recurring</p>
      {events.length === 0 && <p style={{ fontSize: 13, color: 'var(--pf-text-soft)', fontStyle: 'italic' }}>No events yet.</p>}
      {events.map((ev) => {
        const regs = registrations.filter((r) => r.event_id === ev.id);
        const people = regs.reduce((n, r) => n + r.tickets, 0);
        const showing = openAttendees === ev.id;
        return (
          <div key={ev.id} className="pf-card" style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--pf-text-bright)', fontFamily: 'var(--pf-serif)' }}>
                  {ev.title}
                  {ev.is_public && <span className="pf-chip" style={{ marginLeft: 8, verticalAlign: 'middle' }}>Public</span>}
                </p>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--pf-text-soft)' }}>
                  {fmtWhen(ev.start_at)}
                  {ev.recurrence === 'weekly' && ' · weekly'}
                  {ev.location && ` · ${ev.location}`}
                </p>
                {ev.is_public && (
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--pf-gold)' }}>
                    {people} registered{ev.capacity ? ` of ${ev.capacity}${ev.recurrence === 'weekly' ? ' per week' : ''}` : ''}
                    {!ev.registration_open && ' · registration closed'}
                  </p>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {ev.is_public && (
                  <a href={`${EVENTS_SITE_URL}/${ev.id}`} target="_blank" rel="noopener noreferrer" className="pf-btn pf-btn--quiet pf-btn--sm">View ↗</a>
                )}
                <button onClick={() => startEditing(ev)} className="pf-btn pf-btn--ghost pf-btn--sm">Edit</button>
                <button onClick={() => handleDelete(ev)} className="pf-btn pf-btn--quiet pf-btn--sm" style={{ color: 'var(--pf-danger)' }}>Delete</button>
              </div>
            </div>

            {regs.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <button
                  onClick={() => setOpenAttendees(showing ? null : ev.id)}
                  aria-expanded={showing}
                  style={{ background: 'none', border: 'none', padding: '10px 0', minHeight: 44, color: 'var(--pf-gold)', fontSize: 12, cursor: 'pointer', fontFamily: 'var(--pf-sans)' }}
                >
                  {showing ? 'Hide' : 'Show'} attendees ({regs.length}) {showing ? '▴' : '▾'}
                </button>
                {showing && (
                  <div>
                    {regs.map((r) => (
                      <div key={r.id} className="pf-row" style={{ alignItems: 'flex-start' }}>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: 13, color: 'var(--pf-text-bright)' }}>
                            {r.full_name}{r.tickets > 1 && <span style={{ color: 'var(--pf-gold)' }}> +{r.tickets - 1}</span>}
                          </p>
                          <p style={{ margin: 0, fontSize: 12, color: 'var(--pf-text-soft)', overflowWrap: 'anywhere' }}>
                            <a href={`mailto:${r.email}`} style={{ color: 'inherit' }}>{r.email}</a>
                            {r.phone && <> · <a href={`tel:${r.phone}`} style={{ color: 'inherit' }}>{r.phone}</a></>}
                          </p>
                        </div>
                        {ev.recurrence === 'weekly' && (
                          <span style={{ fontSize: 11, color: 'var(--pf-text-soft)', flexShrink: 0 }}>{fmtWhen(r.occurrence_start)}</span>
                        )}
                      </div>
                    ))}
                    <button onClick={() => copyEmails(ev.id)} className="pf-btn pf-btn--quiet pf-btn--sm" style={{ marginTop: 10 }}>Copy all emails</button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
