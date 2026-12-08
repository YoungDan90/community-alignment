'use client';

import { useEffect, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { fmtDate } from '@/lib/pastoral/format';

interface Passkey { id: string; friendly_name?: string | null; created_at: string; last_used_at?: string | null }

export default function SecurityPage() {
  const [keys, setKeys] = useState<Passkey[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const supported = typeof window !== 'undefined' && 'PublicKeyCredential' in window;

  const load = async () => {
    try {
      const { data } = await pastoral().auth.passkey.list();
      setKeys(((data as unknown) as Passkey[] | null) ?? []);
    } catch { setKeys([]); }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const add = async () => {
    setBusy(true); setMsg('');
    try {
      const { error } = await pastoral().auth.registerPasskey();
      if (error) setMsg('Couldn’t add the passkey. If it keeps failing, passkeys may not be switched on yet.');
      else { setMsg('Passkey added. Next time you can sign in with it.'); await load(); }
    } catch { setMsg('Adding a passkey was cancelled or isn’t available on this device.'); }
    setBusy(false);
  };

  const rename = async (k: Passkey) => {
    const name = window.prompt('Name this passkey', k.friendly_name ?? '');
    if (!name?.trim()) return;
    await pastoral().auth.passkey.update({ passkeyId: k.id, friendlyName: name.trim().slice(0, 120) });
    load();
  };
  const remove = async (k: Passkey) => {
    if (!window.confirm(`Remove “${k.friendly_name || 'this passkey'}”? You can still sign in with an email code.`)) return;
    await pastoral().auth.passkey.delete({ passkeyId: k.id });
    load();
  };

  return (
    <div className="pf-page">
      <p className="pf-eyebrow">Account</p>
      <h1 className="pf-title">Sign-in &amp; security</h1>
      <p className="pp-muted">A passkey lets you sign in with Face ID, Touch ID or your phone&rsquo;s screen lock instead of waiting for an email code. You&rsquo;ll still be asked for your authenticator code, which is what unlocks the records.</p>
      {msg && <p className="pf-banner" role="status">{msg}</p>}
      {!supported && <p className="pp-error">This browser doesn&rsquo;t support passkeys.</p>}
      {supported && <button className="pf-btn" style={{ margin: '8px 0 20px' }} onClick={add} disabled={busy}>{busy ? 'Waiting for your device…' : '+ Add a passkey on this device'}</button>}
      <p className="pf-card-label">Your passkeys</p>
      {loading ? <div className="pf-skel" style={{ height: 56, borderRadius: 6 }} /> : keys.length === 0 ? (
        <p className="pp-muted">None yet.</p>
      ) : (
        <div className="pp-stack">
          {keys.map((k) => (
            <div key={k.id} className="pp-note">
              <p className="pp-note-body" style={{ color: 'var(--pf-text-bright)' }}>{k.friendly_name || 'Passkey'}</p>
              <p className="pp-muted" style={{ margin: '4px 0 0' }}>Added {fmtDate(k.created_at.slice(0, 10))}{k.last_used_at ? ` · last used ${fmtDate(k.last_used_at.slice(0, 10))}` : ''}</p>
              <div className="pp-followup"><span />
                <span className="pp-actions">
                  <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => rename(k)}>Rename</button>
                  <button className="pf-btn pf-btn--quiet pf-btn--sm" style={{ color: 'var(--pf-danger)' }} onClick={() => remove(k)}>Remove</button>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
