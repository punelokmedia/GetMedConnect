import React, { useState } from 'react';
import './sign-in.css';

const brand = '/sign-in/brand.svg';
const icons = {
  shield: 'M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Z M9 12l2 2 4-4',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  hidden: 'm3 3 18 18 M10 5a10 10 0 0 1 2 0c6 0 10 7 10 7a19 19 0 0 1-3 4 M6 6a19 19 0 0 0-4 6s4 7 10 7a9 9 0 0 0 4-1',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
};

function SignInIcon({ name }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={icons[name]}/>
  </svg>;
}

export function AdminSignIn({ token, onTokenChange, busy, error, onSubmit }) {
  const [visible, setVisible] = useState(false);

  return <main className="admin-sign-in">
    <div className="admin-sign-in-layout">
      <section className="admin-sign-in-intro" aria-labelledby="admin-workspace-title">
        <img className="admin-sign-in-brand" src={brand} alt="GetMedConnect" width="249" height="56"/>
        <p className="admin-sign-in-badge"><SignInIcon name="shield"/> Operations Workspace</p>
        <h2 id="admin-workspace-title">Healthcare<br/><em>Operations.</em></h2>
        <p>Manage your care network from one place.</p>
      </section>
      <form className="admin-sign-in-card" aria-labelledby="admin-sign-in-title" onSubmit={onSubmit}>
        <img className="admin-sign-in-brand" src={brand} alt="GetMedConnect" width="249" height="56"/>
        <p className="admin-sign-in-kicker">Admin Portal</p>
        <h1 id="admin-sign-in-title">Welcome back.</h1>
        <p className="admin-sign-in-description">Enter your admin access token to open the workspace.</p>
        <label htmlFor="admin-access-token">Admin access token</label>
        <div className="admin-sign-in-field">
          <SignInIcon name="lock"/>
          <input id="admin-access-token" type={visible ? 'text' : 'password'} value={token} onChange={event => onTokenChange(event.target.value)}
            placeholder="Enter your access token" aria-describedby="admin-token-hint" required autoComplete="off" spellCheck={false} autoCapitalize="none"/>
          <button type="button" onClick={() => setVisible(value => !value)} aria-label={visible ? 'Hide access token' : 'Show access token'}>
            <SignInIcon name={visible ? 'hidden' : 'eye'}/>
          </button>
        </div>
        <p id="admin-token-hint" className="admin-sign-in-hint">Use the access token configured on your API server.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="admin-sign-in-submit" type="submit" disabled={busy}>
          {busy ? 'Connecting…' : <>Open workspace <SignInIcon name="arrow"/></>}
        </button>
        <p className="admin-sign-in-caption">Authorized administrators only</p>
      </form>
    </div>
  </main>;
}
