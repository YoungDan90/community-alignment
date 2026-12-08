'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { pastoral, pastoralConfigured } from '@/lib/pastoral/client';
import type { TeamMember } from '@/lib/pastoral/types';

type Stage = 'loading' | 'unconfigured' | 'signed-out' | 'mfa-enroll' | 'mfa-challenge' | 'pending' | 'removed' | 'ready';

const IDLE_LIMIT_MS = 20 * 60 * 1000;

interface Ctx {
  me: TeamMember;
  isAdmin: boolean;
  /** Read-only: can see people and notes, cannot edit or see safeguarding. */
  isViewer: boolean;
  /** Can add and edit (everyone except read-only viewers). */
  canWrite: boolean;
  /** Can see safeguarding cases (subject to per-case restriction). */
  canSafeguard: boolean;
  isDsl: boolean;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
}
const PastoralContext = createContext<Ctx | null>(null);

export function usePastoral() {
  const ctx = useContext(PastoralContext);
  if (!ctx) throw new Error('usePastoral outside PastoralGate');
  return ctx;
}

export default function PastoralGate({ children }: { children: React.ReactNode }) {
  const [stage, setStage] = useState<Stage>('loading');
  const [me, setMe] = useState<TeamMember | null>(null);
  const [notice, setNotice] = useState('');
  const lastActivity = useRef(Date.now());

  const evaluate = useCallback(async () => {
    if (!pastoralConfigured()) { setStage('unconfigured'); return; }
    const sb = pastoral();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { setMe(null); setStage('signed-out'); return; }

    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== 'aal2') {
      setStage(aal?.nextLevel === 'aal2' ? 'mfa-challenge' : 'mfa-enroll');
      return;
    }

    const { data: row } = await sb.from('team_members').select('*').eq('user_id', session.user.id).maybeSingle();
    const member = row as TeamMember | null;
    setMe(member);
    if (!member || member.role === 'pending') setStage('pending');
    else if (member.role === 'removed') setStage('removed');
    else { lastActivity.current = Date.now(); setStage('ready'); }
  }, []);

  const signOut = useCallback(async () => {
    await pastoral().auth.signOut({ scope: 'local' });
    setMe(null);
    setStage('signed-out');
  }, []);

  useEffect(() => {
    evaluate();
    if (!pastoralConfigured()) return;
    const { data: sub } = pastoral().auth.onAuthStateChange((event) => {
      // Never await auth calls inside this callback (supabase-js deadlocks).
      if (event === 'SIGNED_OUT') { setMe(null); setStage('signed-out'); }
      if (event === 'SIGNED_IN' || event === 'MFA_CHALLENGE_VERIFIED') setTimeout(evaluate, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [evaluate]);

  // Auto sign-out after inactivity, including when a phone wakes after hours.
  useEffect(() => {
    if (stage !== 'ready') return;
    const bump = () => { lastActivity.current = Date.now(); };
    const check = () => {
      if (Date.now() - lastActivity.current > IDLE_LIMIT_MS) {
        setNotice('You were signed out after 20 minutes of inactivity.');
        signOut();
      }
    };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(check, 30_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [stage, signOut]);

  if (stage === 'ready' && me) {
    return (
      <PastoralContext.Provider value={{
        me, isAdmin: me.role === 'admin', isViewer: me.role === 'viewer', canWrite: me.role !== 'viewer', canSafeguard: me.role !== 'viewer',
        isDsl: !!me.is_dsl, signOut, refreshMe: evaluate,
      }}>
        {children}
      </PastoralContext.Provider>
    );
  }

  return (
    <div className="pf-shell pp-gate">
      <div className="pp-gate-card">
        <p className="pp-gate-brand"><b>Alignment</b> Pastoral</p>
        {stage === 'loading' && <p className="pf-sub">Checking your sign-in…</p>}
        {stage === 'unconfigured' && (
          <p className="pf-sub">The pastoral database isn&rsquo;t connected yet. Add its Supabase URL and anon key to the environment.</p>
        )}
        {stage === 'signed-out' && <LoginStep notice={notice} onDone={() => { setNotice(''); evaluate(); }} />}
        {stage === 'mfa-enroll' && <MfaEnroll onDone={evaluate} onCancel={signOut} />}
        {stage === 'mfa-challenge' && <MfaChallenge onDone={evaluate} onCancel={signOut} />}
        {stage === 'pending' && (
          <>
            <h1 className="pp-gate-title">Waiting for approval</h1>
            <p className="pf-sub" style={{ marginBottom: 20 }}>
              Your sign-in is set up{me?.email ? ` for ${me.email}` : ''}. An admin on the pastoral team needs to approve your access before you can see any records.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="pf-btn" onClick={evaluate}>Check again</button>
              <button className="pf-btn pf-btn--quiet" onClick={signOut}>Sign out</button>
            </div>
          </>
        )}
        {stage === 'removed' && (
          <>
            <h1 className="pp-gate-title">Access removed</h1>
            <p className="pf-sub" style={{ marginBottom: 20 }}>Your access to pastoral records has been removed. Speak to the senior pastor if this is a mistake.</p>
            <button className="pf-btn pf-btn--quiet" onClick={signOut}>Sign out</button>
          </>
        )}
      </div>
    </div>
  );
}

function LoginStep({ notice, onDone }: { notice: string; onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const canPasskey = typeof window !== 'undefined' && 'PublicKeyCredential' in window;

  // A passkey replaces the emailed code only; the authenticator step that
  // unlocks the data (aal2) still follows.
  const passkeySignIn = async () => {
    setBusy(true); setError('');
    try {
      const { error: err } = await pastoral().auth.signInWithPasskey();
      if (err) { setError('That passkey didn’t work. Use the email code instead, or try again.'); setBusy(false); return; }
      setBusy(false);
      onDone();
    } catch {
      setBusy(false);
      setError('Passkey sign-in was cancelled or isn’t available here. Use the email code instead.');
    }
  };

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    // Same response whether or not the email is on the team, so this form
    // can't be used to discover who has pastoral access.
    await pastoral().auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: false } });
    setStep('code');
    setBusy(false);
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const { error: err } = await pastoral().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (err) { setError('That code didn’t work. Check it and try again, or request a new one.'); return; }
    onDone();
  };

  if (step === 'code') {
    return (
      <form onSubmit={verify}>
        <h1 className="pp-gate-title">Check your email</h1>
        <p className="pf-sub" style={{ marginBottom: 18 }}>If {email} is on the pastoral team, we&rsquo;ve sent it a 6-digit code.</p>
        <div className="pf-field">
          <label className="pf-label" htmlFor="pp-code">Code from email</label>
          <input id="pp-code" className="pf-input pp-code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
        </div>
        {error && <p className="pp-error" role="alert">{error}</p>}
        <button className="pf-btn" style={{ width: '100%' }} disabled={busy || code.length < 6}>{busy ? 'Checking…' : 'Continue'}</button>
        <button type="button" className="pf-btn pf-btn--quiet" style={{ width: '100%', marginTop: 8 }} onClick={() => { setStep('email'); setCode(''); setError(''); }}>Use a different email</button>
      </form>
    );
  }

  return (
    <form onSubmit={sendCode}>
      <h1 className="pp-gate-title">Sign in</h1>
      <p className="pf-sub" style={{ marginBottom: 18 }}>Pastoral team only. Every visit is recorded.</p>
      {notice && <p className="pf-banner">{notice}</p>}
      <div className="pf-field">
        <label className="pf-label" htmlFor="pp-email">Email</label>
        <input id="pp-email" className="pf-input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <button className="pf-btn" style={{ width: '100%' }} disabled={busy}>{busy ? 'Sending…' : 'Email me a code'}</button>
      {canPasskey && (
        <>
          <p className="pp-muted" style={{ textAlign: 'center', margin: '14px 0 8px' }}>or</p>
          <button type="button" className="pf-btn pf-btn--ghost" style={{ width: '100%' }} disabled={busy} onClick={passkeySignIn}>Sign in with a passkey</button>
          <p className="pp-muted" style={{ margin: '8px 0 0', fontSize: 12 }}>You&rsquo;ll still be asked for your authenticator code next.</p>
        </>
      )}
    </form>
  );
}

function MfaEnroll({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const sb = pastoral();
      // Clear any half-finished set-up from an earlier attempt.
      const { data: factors } = await sb.auth.mfa.listFactors();
      for (const f of factors?.all ?? []) {
        if (f.status === 'unverified') await sb.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: err } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${new Date().toISOString().slice(0, 16)}` });
      if (err || !data) { setError('Couldn’t start set-up. Refresh the page to try again.'); return; }
      setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
  }, []);

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factor) return;
    setBusy(true); setError('');
    const { error: err } = await pastoral().auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
    setBusy(false);
    if (err) { setError('That code didn’t match. Codes change every 30 seconds — try the current one.'); return; }
    onDone();
  };

  return (
    <form onSubmit={verify}>
      <h1 className="pp-gate-title">Set up two-step sign-in</h1>
      <p className="pf-sub" style={{ marginBottom: 14 }}>
        Because these records are confidential, you&rsquo;ll also need a code from your phone each time. Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator or 1Password), then enter the 6-digit code it shows.
      </p>
      {factor ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={factor.qr} alt="QR code to scan with your authenticator app" className="pp-qr" />
          <p className="pp-secret">Can&rsquo;t scan? Enter this key: <code>{factor.secret}</code></p>
        </>
      ) : !error && <p className="pf-sub">Preparing…</p>}
      <div className="pf-field">
        <label className="pf-label" htmlFor="pp-totp">Code from your app</label>
        <input id="pp-totp" className="pf-input pp-code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      </div>
      {error && <p className="pp-error" role="alert">{error}</p>}
      <button className="pf-btn" style={{ width: '100%' }} disabled={busy || !factor || code.length !== 6}>{busy ? 'Checking…' : 'Turn on and continue'}</button>
      <button type="button" className="pf-btn pf-btn--quiet" style={{ width: '100%', marginTop: 8 }} onClick={onCancel}>Sign out</button>
    </form>
  );
}

function MfaChallenge({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const sb = pastoral();
    const { data } = await sb.auth.mfa.listFactors();
    const totp = data?.totp?.[0];
    if (!totp) { setBusy(false); setError('No authenticator found on your account.'); return; }
    const { error: err } = await sb.auth.mfa.challengeAndVerify({ factorId: totp.id, code: code.trim() });
    setBusy(false);
    if (err) { setError('That code didn’t match. Try the current code in your app.'); return; }
    onDone();
  };

  return (
    <form onSubmit={verify}>
      <h1 className="pp-gate-title">Enter your authenticator code</h1>
      <p className="pf-sub" style={{ marginBottom: 18 }}>Open your authenticator app and enter the 6-digit code for Alignment Pastoral.</p>
      <div className="pf-field">
        <label className="pf-label" htmlFor="pp-totp2">Code</label>
        <input id="pp-totp2" className="pf-input pp-code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
      </div>
      {error && <p className="pp-error" role="alert">{error}</p>}
      <button className="pf-btn" style={{ width: '100%' }} disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
      <button type="button" className="pf-btn pf-btn--quiet" style={{ width: '100%', marginTop: 8 }} onClick={onCancel}>Sign out</button>
    </form>
  );
}
