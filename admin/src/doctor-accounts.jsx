import { apiFetch } from './api.js';
import React, { useCallback, useEffect, useState } from 'react';

export function DoctorAccounts({ token, doctors }) {
  const [accounts, setAccounts] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [credentials, setCredentials] = useState(null);
  async function request(path, options = {}) {
    const response = await apiFetch(`/api/admin${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Account operation failed.');
    return result;
  }
  const load = useCallback(async () => {
    const response = await apiFetch('/api/admin/doctor-accounts', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load doctor login accounts.');
    setAccounts(result.accounts);
  }, [token]);
  useEffect(() => { let current = true; load().catch(error => { if (current) setError(error.message); }); return () => { current = false; }; }, [load, doctors]);
  async function action(doctor, operation, enabled) {
    setBusy(true); setError(''); setCredentials(null);
    try {
      const path = `/doctors/${doctor.id}/account${operation === 'reset' ? '/reset' : operation === 'phone' ? '/phone' : ''}`;
      const result = await request(path, { method: operation === 'toggle' ? 'PATCH' : 'POST', body: JSON.stringify(operation === 'toggle' ? { enabled } : operation === 'create' ? { phoneOnly: true } : {}) });
      if (result.temporaryPassword) setCredentials({ ...result, name: doctor.name });
      await load();
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  return <article className="panel doctor-login-access"><h2>Doctor login access</h2><p>Register the doctor’s mobile number, then enable mobile login here. Doctors can add their email after signing in. Website visibility is managed separately with the doctor’s registry status.</p>{error && <p role="alert" className="error">{error}</p>}<div className="table-wrap"><table role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Doctor</th><th role="columnheader" scope="col">Login email</th><th role="columnheader" scope="col">Access</th><th role="columnheader" scope="col">Actions</th></tr></thead><tbody role="rowgroup">{doctors.map(doctor => {
    const account = accounts.find(row => row.doctorId === doctor.id);
    return <tr role="row" key={doctor.id}><td role="cell"><strong>{doctor.name}</strong></td><td role="cell" data-label="Login email">{account?.loginEmail || 'Mobile verification'}</td><td role="cell" data-enabled={Boolean(account?.loginEnabled)}><span>{account ? account.loginEnabled ? 'Enabled' : 'Disabled' : 'Not created'}</span>{account?.mustChangePassword && <small>Password change required</small>}</td><td role="cell"><div className="account-actions">{!account ? <button className="enable-mobile-login" disabled={busy} onClick={() => action(doctor, 'create')}>Enable mobile login</button> : <>{account.loginEmail && <button disabled={busy} onClick={() => action(doctor, 'reset')}>Reset password</button>}<button className="secondary" disabled={busy} onClick={() => action(doctor, 'phone')}>Link registered phone</button><button className="secondary" disabled={busy} onClick={() => action(doctor, 'toggle', !account.loginEnabled)}>{account.loginEnabled ? 'Disable access' : 'Enable access'}</button></>}</div></td></tr>;
  })}</tbody></table></div>{!doctors.length && <p>Add a doctor to create their login.</p>}{credentials && <section className="credentials-box" role="status"><h3>Login created for {credentials.name}</h3><p>{credentials.emailNotification?.status === 'accepted' ? 'Email accepted for delivery to the registered login address.' : 'Email was not sent. Share these credentials privately or configure email delivery and reset the password.'}</p><p>Copy these credentials now. The temporary password will not be shown again. The doctor must change it before accessing patient details.</p><label>Login email<input readOnly value={credentials.email}/></label><label>Temporary password<input readOnly autoComplete="off" value={credentials.temporaryPassword}/></label><button className="secondary" onClick={() => setCredentials(null)}>I’ve saved the credentials — dismiss</button></section>}</article>;
}
