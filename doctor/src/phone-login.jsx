import React, { useState } from 'react';
import { setPersistence, browserSessionPersistence, signInWithCustomToken } from 'firebase/auth';
import { apiFetch } from './api.js';
import { auth } from './firebase';

export function PhoneLogin({ configured }) {
  const [phone, setPhone] = useState('');
  const [codeRequested, setCodeRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (!configured || busy) return;
    setError('');
    setBusy(true);
    try {
      const fields = new FormData(event.currentTarget);
      const body = codeRequested ? { phone, code: fields.get('code') } : { phone };
      const response = await apiFetch(`/api/doctor/phone/${codeRequested ? 'check' : 'start'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'SMS verification failed. Please try again.');
      if (codeRequested) {
        await setPersistence(auth, browserSessionPersistence);
        await signInWithCustomToken(auth, result.token);
      } else {
        setCodeRequested(true);
      }
    } catch (failure) {
      setError(failure.code ? 'Could not sign in. Request a new verification code.' : failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <h3>Sign in with phone</h3>
    <p>Use the phone number linked to your doctor login by your administrator.</p>
    {error && <p role="alert" className="notice notice-error">{error}</p>}
    <form className="login-form" onSubmit={submit}>
      {codeRequested ? <>
        <p role="status">If this number is linked to an enabled doctor login, you’ll receive a four-digit code by SMS.</p>
        <label className="field">
          <span>SMS verification code</span>
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4}" maxLength={4} required/>
        </label>
      </> : <>
        <label className="field">
          <span>Registered phone number</span>
          <input name="phone" type="tel" autoComplete="tel" placeholder="+91 9876543210" value={phone} onChange={event => setPhone(event.target.value)} disabled={busy} required/>
        </label>
        <p>By requesting a code, you agree to receive a verification SMS. SMS charges may apply.</p>
      </>}
      <button className="primary-button" disabled={busy || !configured}>
        {busy ? 'Please wait…' : codeRequested ? 'Verify and sign in' : 'Send verification code'}
      </button>
      {codeRequested && <button className="text-button" type="button" disabled={busy} onClick={() => { setCodeRequested(false); setError(''); }}>
        Use another number or request a new code
      </button>}
    </form>
  </section>;
}
