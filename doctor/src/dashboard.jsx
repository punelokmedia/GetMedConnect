import React, { useEffect, useRef, useState } from 'react';
import './dashboard.css';
import { ProfileForm } from './profile-form';

const paths = {
  calendar: 'M5 3v4m14-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2Z',
  clock: 'M12 8v5l4 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  check: 'm7 12 3 3 7-7M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM3 21v-2a9 9 0 0 1 18 0v2Z',
  home: 'm3 10 9-7 9 7v11h-7v-7h-4v7H3Z',
  pin: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0ZM14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  phone: 'm7 3 3 5-3 3a15 15 0 0 0 6 6l3-3 5 3c0 3-2 5-5 4C9 19 5 15 3 8 2 5 4 3 7 3Z',
  mail: 'M3 5h18v14H3Zm0 0 9 8 9-8',
  note: 'M5 3h10l4 4v14H5Zm9 0v5h5M8 12h8m-8 4h5',
  refresh: 'M20 8a9 9 0 0 0-15-3L2 8m0-5v5h5m-3 8a9 9 0 0 0 15 3l3-3m0 5v-5h-5',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v12H5Zm7 5v3',
  exit: 'M10 3H3v18h7m5-15 6 6-6 6m-7-6h13',
  grid: 'M3 3h7v7H3Zm11 0h7v7h-7ZM3 14h7v7H3Zm11 0h7v7h-7Z',
  people: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-6-8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  help: 'M12 17h.01M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4m10-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  clinic: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm6 5v4m-2-2h4m-2 9v4',
  chart: 'M5 21V12m7 9V7m7 14V3',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'm6 6 12 12M18 6 6 18',
  search: 'M21 21l-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  filter: 'M3 4h18v3l-7 7v5l-4 2v-7L3 7Z',
  chevron: 'm9 5 7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  userAdd: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m11-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm6 1v6m-3-3h6',
};
export function Icon({ name, ...props }) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={paths[name] || paths.user}/></svg>; }

const brand = '/login/brand.svg';
const clientUrl = (import.meta.env.VITE_CLIENT_URL || (import.meta.env.DEV ? 'http://127.0.0.1:5173' : '')).replace(/\/$/, '');
const nav = [
  ['Dashboard', 'grid'], ['Doctor Profile', 'user'],
  ['Assigned Patients', 'people'], ['Outcomes', 'chart'],
];
const quickActions = [
  ['Update Profile', 'user', 'Doctor Profile'],
  ['View Assigned Patients', 'people', 'Assigned Patients'],
];
const publicLinks = [
  ['Home', '/'], ['Find Healthcare', '/#specialties'], ['How It Works', '/#how-it-works'],
  ['For Clinics', '/#clinics'], ['About Us', '/#about'], ['FAQs', '/#faqs'],
];
const specialties = ['Fertility', 'Hair Care', 'Skin & Dermatology', "Women's Health", 'Dental Care', 'Diagnostics'];

function WorkspaceNavigation({ page, navigate, onHelp }) {
  return <>
    <p className="mint-eyebrow">Doctor workspace</p>
    <nav aria-label="Doctor workspace">
      {nav.map(([label, icon]) => <button key={label} className={page === label ? 'active' : ''} aria-current={page === label ? 'page' : undefined} onClick={() => navigate(label)}>
        {icon === 'chart' && page !== label ? <DashboardAsset name="outcomes"/> : <Icon name={icon}/>}
        {label}
      </button>)}
    </nav>
    <button className="mint-help" onClick={onHelp}><Icon name="help"/>Help &amp; Support</button>
  </>;
}

function DashboardAsset({ name, ...props }) {
  return <img src={`/dashboard/${name}.svg`} alt="" {...props}/>;
}

function FeedbackForm({ row, onSave }) {
  const pending = useRef(false);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 4000);
    return () => clearTimeout(timer);
  }, [saved]);

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const value = feedback.trim();
    setSaved(false);
    if (!value) {
      setError('Enter feedback before saving.');
      return;
    }
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      await onSave(row, value);
      setFeedback('');
      setSaved(true);
    } catch {
      setError('Could not save feedback. Please try again.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <form className="mint-feedback" onSubmit={submit}>
    <label>Feedback<textarea name="feedback" value={feedback} maxLength={1000} rows={3} disabled={saving} aria-invalid={Boolean(error)} onChange={event => { setFeedback(event.target.value); setError(''); setSaved(false); }}/></label>
    <button type="submit" className="mint-button" disabled={saving}>{saving ? 'Saving…' : 'Save feedback'}</button>
    {error && <span className="mint-control-error" role="alert">{error}</span>}
    {saved && <span role="status">Feedback saved successfully.</span>}
  </form>;
}

function OutcomeField({ row, onSave }) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const completed = row.status === 'Completed';

  async function save(changes, successMessage) {
    setSaving(true);
    setMessage(null);
    try {
      await onSave(row, changes);
      setMessage({ text: successMessage });
    } catch (error) {
      setMessage({ error: true, text: error.message || 'Could not save the appointment. Please try again.' });
    } finally {
      setSaving(false);
    }
  }

  return <div className="mint-outcome">
    <label>Consultation outcome<select aria-label={`Consultation outcome for ${row.patientName}`} value={row.outcome} disabled={saving || !completed} onChange={event => save({ outcome: event.target.value }, 'Outcome saved.')}>
      <option>Pending</option><option>Converted</option>
      {row.outcome === 'Not converted' && <option disabled>Not converted</option>}
    </select></label>
    {!completed && <button type="button" className="mint-button" disabled={saving} onClick={() => save({ status: 'Completed', outcome: 'Pending' }, 'Appointment completed.')}>Mark completed</button>}
    {saving && <span role="status">Saving…</span>}
    {message && <span className={message.error ? 'mint-control-error' : undefined} role={message.error ? 'alert' : 'status'}>{message.text}</span>}
  </div>;
}

const patientDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const patientTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

function patientStatus(row) {
  if (row.outcome === 'Not converted') return 'Not converted';
  if (['Scheduled', 'Confirmed'].includes(row.status)) return 'Upcoming';
  return row.status;
}

function AssignedPatients({ rows, onUpdate, onFeedbackSave, toolbar, selectedId }) {
  const selectedCard = useRef(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const term = query.trim().toLowerCase();
  const statuses = [...new Set(rows.map(patientStatus))].sort();
  const visible = rows.filter(row => (!status || patientStatus(row) === status)
    && [row.patientName, row.patientPhone, row.specialty].some(value => String(value ?? '').toLowerCase().includes(term)));

  useEffect(() => {
    const card = selectedCard.current;
    if (!card) return;
    card.open = true;
    card.querySelector('summary').focus();
  }, [selectedId]);

  return <section className="mint-assigned" aria-labelledby="assigned-patients-title">
    <header><div><h1 id="assigned-patients-title">Assigned Patients</h1><p>Only appointments assigned to you appear here. Updates refresh every 30 seconds.</p></div><div className="mint-toolbar">{toolbar}</div></header>
    <div className="mint-assigned-search">
      <label><Icon name="search"/><input type="search" aria-label="Search assigned patients" placeholder="Search by name, phone or specialty..." value={query} onChange={event => setQuery(event.target.value)}/></label>
      <details className="mint-assigned-filter"><summary aria-label="Filter by status" title="Filter by status"><Icon name="filter"/>{status && <span/>}</summary><label>Status<select value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{status && !statuses.includes(status) && <option>{status}</option>}{statuses.map(value => <option key={value}>{value}</option>)}</select></label></details>
    </div>
    <div className="mint-assigned-list">
      {visible.map(row => {
        const state = patientStatus(row);
        const tone = state === 'Completed' ? 'green' : state === 'Upcoming' ? 'blue' : state === 'In Progress' ? 'amber' : 'red';
        const date = new Date(row.scheduledAt);
        return <details className={`mint-assigned-card ${tone}`} key={row.id} ref={row.id === selectedId ? selectedCard : null}>
          <summary>
            <span className="mint-assigned-person"><span className="mint-assigned-avatar"><Icon name="user"/></span><span><strong>{row.patientName}</strong><small>{row.specialty}</small></span><span className="mint-assigned-status"><Icon name={state === 'Completed' ? 'check' : state === 'Not converted' ? 'close' : 'clock'}/>{state}</span></span>
            <span className="mint-assigned-meta"><span><Icon name="phone"/>{row.patientPhone}</span><span><Icon name="pin"/>{row.city}</span>{row.scheduledAt ? <time dateTime={row.scheduledAt} title="India Standard Time"><Icon name="calendar"/><span>{patientDate.format(date)}<small>{patientTime.format(date)}</small></span></time> : <span><Icon name="calendar"/>To be confirmed</span>}<Icon name="chevron"/></span>
          </summary>
          <div className="mint-assigned-detail"><a href={`tel:${row.patientPhone}`}>Call {row.patientName}</a><section className="mint-notes"><Icon name="note"/><div><h5>Coordination notes from admin</h5><p>{row.notes || 'No coordination notes added.'}</p></div></section><div className="mint-controls"><OutcomeField row={row} onSave={onUpdate}/><FeedbackForm row={row} onSave={onFeedbackSave}/></div></div>
        </details>;
      })}
      {!visible.length && <div className="mint-empty" role="status"><h3>{rows.length ? 'No matching patients' : 'No patients assigned yet'}</h3><p>{rows.length ? 'Try a different search or status.' : 'Your assigned patients will appear here.'}</p></div>}
    </div>
  </section>;
}

const notificationDay = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'Asia/Kolkata' });
const notificationFilters = ['All', 'New Leads', 'Appointments', 'Outcomes'];

function appointmentNotifications(appointments) {
  return appointments.flatMap(row => {
    const specialty = row.specialty ? ` for ${row.specialty}` : '';
    const events = [{ category: 'New Leads', title: 'New Patient Lead', description: `A patient lead${specialty} has been assigned to you.`, icon: 'userAdd', date: row.createdAt }];
    if (row.status === 'Completed') events.push({ category: 'Outcomes', title: 'Consultation Completed', description: 'A consultation has been marked as completed.', icon: 'check', date: row.updatedAt });
    if (['Scheduled', 'Confirmed', 'Cancelled', 'No-show'].includes(row.status)) {
      events.push({ category: 'Appointments', title: `Appointment ${row.status}`, description: `An appointment${specialty} is ${row.status.toLowerCase()}.`, icon: 'calendar', date: row.updatedAt || row.createdAt });
    }
    return events.map(event => ({ ...event, id: row.id, key: `${row.id}-${event.category}-${event.date || ''}`, timestamp: Date.parse(event.date) }));
  }).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

function NotificationsPage({ events, onClearAll, onBack, onSelect, toolbar }) {
  const [filter, setFilter] = useState('All');
  const today = notificationDay.format(Date.now());
  const yesterday = notificationDay.format(Date.now() - 86400000);
  const groups = new Map();
  for (const event of events) {
    if (filter !== 'All' && event.category !== filter) continue;
    const day = Number.isFinite(event.timestamp) ? notificationDay.format(event.timestamp) : '';
    const title = day === today ? 'Today' : day === yesterday ? 'Yesterday' : day ? patientDate.format(event.timestamp) : 'Recent updates';
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(event);
  }

  return <section className="mint-notifications" aria-labelledby="doctor-notifications-title">
    <header><button type="button" className="mint-notifications-back" onClick={onBack} aria-label="Go back"><Icon name="back"/></button><div><h1 id="doctor-notifications-title">Notifications</h1><p>Latest updates on patient leads, appointments and consultations.</p></div><div className="mint-toolbar">{toolbar}</div></header>
    <div className="mint-notification-filters" role="group" aria-label="Filter notifications">
      {notificationFilters.map(label => <button type="button" key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>{label}<span>{label === 'All' ? events.length : events.filter(event => event.category === label).length}</span></button>)}
    </div>
    {events.length > 0 && <div className="mint-notification-actions"><button type="button" className="mint-text-button" onClick={onClearAll}>Clear all</button></div>}
    {[...groups].map(([title, entries]) => <section key={title} className={`mint-notification-group${title === 'Yesterday' ? ' yesterday' : ''}`}>
      <h2>{title}</h2>
      {entries.map(event => <button type="button" key={event.key} className="mint-notification-card" onClick={() => onSelect(event)}>
        <span className={`mint-notification-icon${event.category === 'Appointments' ? ' appointment' : ''}`}><Icon name={event.icon}/></span><span className="mint-notification-copy"><strong>{event.title}</strong><span>{event.description}</span>{Number.isFinite(event.timestamp) && <time dateTime={event.date} title="India Standard Time"><Icon name="clock"/>{patientTime.format(event.timestamp)}</time>}</span><Icon name="chevron"/>
      </button>)}
    </section>)}
    {!groups.size && <div className="mint-empty" role="status"><h3>No notifications</h3><p>{filter === 'All' ? 'Patient and appointment updates will appear here.' : 'There are no updates in this category.'}</p></div>}
  </section>;
}

export function DoctorDashboard({ profile, appointments, busy, error, onRefresh, onPassword, onSignOut, onUpdate, onProfileSave, onFeedbackSave }) {
  const [page, setPage] = useState('Dashboard');
  const help = useRef(null);
  const notificationOrigin = useRef('Dashboard');
  const [selectedId, setSelectedId] = useState(null);
  const mobileMenu = useRef(null);
  const signOutDialog = useRef(null);
  const main = useRef(null);
  const doctor = profile.doctor;
  const notificationStorageKey = `gmc-doctor-notifications:${doctor.id}`;
  const [clearedNotifications, setClearedNotifications] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(notificationStorageKey));
      return new Set([...(saved?.cleared ?? []), ...(saved?.seen ?? [])]);
    } catch {
      return new Set();
    }
  });
  const completed = appointments.filter(row => row.status === 'Completed');
  const scheduled = appointments.filter(row => ['Scheduled', 'Confirmed'].includes(row.status));
  const isDashboard = page === 'Dashboard';
  const isConnections = page === 'Assigned Patients';
  const isOutcomes = page === 'Outcomes';
  const isNotifications = page === 'Notifications';
  const events = appointmentNotifications(appointments).filter(event => !clearedNotifications.has(event.key));
  const careDescription = 'Manage your patient appointments, schedules and consultations.';
  const rows = isOutcomes ? completed : appointments;
  const heading = 'Your Assigned Appointments';

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 700px)');
    const closeMenuOnDesktop = event => {
      if (!event.matches) mobileMenu.current?.close();
    };
    mobileViewport.addEventListener('change', closeMenuOnDesktop);
    return () => mobileViewport.removeEventListener('change', closeMenuOnDesktop);
  }, []);

  function navigate(nextPage, appointmentId = null) {
    setSelectedId(appointmentId);
    setPage(nextPage);
    main.current.focus();
    main.current.scrollIntoView({ block: 'start' });
  }

  function clearNotifications(keys) {
    const cleared = new Set([...clearedNotifications, ...keys]);
    setClearedNotifications(cleared);
    try {
      localStorage.setItem(notificationStorageKey, JSON.stringify({ cleared: [...cleared] }));
    } catch {
      // Keep the current session usable when browser storage is unavailable.
    }
  }

  const toolbar = <>
    <button className="mint-button mint-bell" aria-label="Notifications" aria-current={isNotifications ? 'page' : undefined} onClick={() => { if (!isNotifications) { notificationOrigin.current = page; navigate('Notifications'); } }}><Icon name="bell"/>{events.length > 0 && <span/>}</button>
    <button className="mint-button" onClick={onRefresh} disabled={busy}><Icon name="refresh"/>Refresh</button>
  </>;
  const accountActions = <>
    {profile.account.loginEmail && <button className="mint-button" onClick={onPassword}><Icon name="lock"/>Change Password</button>}
    <button className="mint-button solid" onClick={() => signOutDialog.current.showModal()}><Icon name="exit"/>Sign Out</button>
  </>;

  return <div className={`mint-workspace${isDashboard ? ' mint-overview' : ''}${isOutcomes ? ' mint-care-page mint-outcomes-page' : ''}${isConnections ? ' mint-connections-page' : ''}${isNotifications ? ' mint-notifications-page' : ''}`}>
    <header className="mint-mobile-bar">
      <button className="mint-button mint-menu-button" aria-label="Open navigation" aria-haspopup="dialog" onClick={() => mobileMenu.current.showModal()}><Icon name="menu"/></button>
      <img src={brand} alt="GetMedConnect"/>
      <div className="mint-toolbar">{toolbar}</div>
    </header>
    <div className="mint-shell">
      <aside className="mint-sidebar">
        <div className="mint-brand"><img src={brand} alt="GetMedConnect"/></div>
        <WorkspaceNavigation page={page} navigate={navigate} onHelp={() => help.current.showModal()}/>
      </aside>
      <main className="mint-main" ref={main} tabIndex={-1}>
        {page === 'Doctor Profile' ? <>
          <ProfileForm phoneLocked={profile.phoneSession} doctor={doctor} onSave={onProfileSave} onCancel={() => navigate('Dashboard')} Icon={Icon}/>
          <div className="mint-account">{accountActions}</div>
        </> : isConnections ? <>
          {error && <div className="notice notice-error" role="alert">{error}</div>}
          <AssignedPatients rows={appointments} onUpdate={onUpdate} onFeedbackSave={onFeedbackSave} toolbar={toolbar} selectedId={selectedId}/>
        </> : isNotifications ? <>
          {error && <div className="notice notice-error" role="alert">{error}</div>}
          <NotificationsPage events={events} onBack={() => navigate(notificationOrigin.current)} onSelect={event => {
            clearNotifications([event.key]);
            navigate('Assigned Patients', event.id);
          }} onClearAll={() => clearNotifications(events.map(event => event.key))} toolbar={toolbar}/>
        </> : <>
          {isOutcomes && <header className="mint-care-intro">
            <h1>Consultation Outcomes</h1>
            <p>{careDescription}</p>
          </header>}
          <header className="mint-header">
            {isOutcomes ? <div><div className="mint-title"><h1>Consultation Outcomes</h1></div><p>{careDescription}</p></div> : <div>
              <p className="mint-greeting">Welcome back,</p>
              <div className="mint-title"><h1>Welcome, {doctor.name}</h1>{doctor.specialty && <span className="mint-specialty">{doctor.specialty}</span>}</div>
              {doctor.city && <p><Icon name="pin"/>{doctor.city}</p>}
            </div>}
            <div className="mint-toolbar">{toolbar}</div>
          </header>
          {error && <div className="notice notice-error" role="alert">{error}</div>}
          <div className="mint-layout">
            <section className="mint-care" aria-label={heading}>
              <div className="mint-stats">
                {[['calendar', appointments.length, 'Assigned Appointments'], ['clock', scheduled.length, 'Scheduled / Confirmed'], ['check', completed.length, 'Completed Consultations']].map(([icon, count, label]) => <div className={`mint-stat ${icon}`} key={label}><Icon name={icon}/><div><strong>{count}</strong><span>{label}</span></div></div>)}
              </div>
              <section className="mint-panel mint-visit-panel">
                <header className="mint-section-heading">
                  <div><h2><Icon name="calendar"/>{heading}</h2>
                    {isDashboard && <button className="mint-text-button" onClick={() => navigate('Assigned Patients')}>View All <Icon name="arrow"/></button>}
                  </div>
                  <p>Only appointments assigned to you appear here. Updates refresh every 30 seconds while this page is visible.</p>
                </header>
                <div className="mint-appointments">{rows.map(row => <article className="mint-appointment" key={row.id}>
                  <div className="mint-patient-heading"><div><p className="mint-eyebrow">Assigned patient</p><h4><span className="mint-avatar small"><Icon name="user"/></span>{row.patientName}</h4></div><span className={`mint-status ${row.status.toLowerCase()}`}><Icon name={row.status === 'Completed' ? 'check' : 'clock'}/>{row.status}</span></div>
                  <div className="mint-appointment-body"><dl className="mint-details">{[['phone', 'Phone number', <a href={`tel:${row.patientPhone}`}>{row.patientPhone}</a>], ['user', 'Specialty', row.specialty], ['pin', 'City', row.city], ['calendar', 'Appointment date and time', row.scheduledAt ? <time dateTime={row.scheduledAt}>{new Date(row.scheduledAt).toLocaleString()}</time> : 'To be confirmed']].map(([icon, label, value]) => <div key={label}><Icon name={icon}/><div><dt>{label}</dt><dd>{value}</dd></div></div>)}</dl>
                    <div className="mint-controls">
                      <OutcomeField row={row} onSave={onUpdate}/>
                      <FeedbackForm row={row} onSave={onFeedbackSave}/>
                    </div>
                  </div>
                  <section className="mint-notes"><Icon name="note"/><div><h5>Coordination notes from admin</h5><p>{row.notes || 'No coordination notes added.'}</p></div></section>
                </article>)}</div>
                {!rows.length && <div className="mint-empty">
                  <DashboardAsset name="empty-calendar" width="74" height="79"/>
                  <h3>{isOutcomes && appointments.length > 0 ? 'No completed consultations yet' : 'No appointments assigned yet'}</h3>
                  <p>{isOutcomes && appointments.length > 0 ? 'Completed consultations will appear here.' : 'Your care team will assign consultations here.'}</p>
                </div>}
              </section>
              {isOutcomes && <p className="mint-outcomes-limit">Showing outcomes from up to 200 recent appointments assigned to you. Refreshes every 30 seconds.</p>}
              {isDashboard && <section className="mint-panel mint-quick">
                <h2><DashboardAsset name="quick-actions"/>Quick Actions</h2>
                <div>{quickActions.map(([label, icon, destination]) => <button key={label} onClick={() => navigate(destination)}>
                  <Icon name={icon}/>
                  <span>{label}</span><Icon name="arrow"/>
                </button>)}</div>
              </section>}
            </section>
            <aside className="mint-profile" aria-label="Doctor profile">
              <button className="mint-edit" onClick={() => navigate('Doctor Profile')} aria-label="Edit Profile"><DashboardAsset name="edit-profile" width="58" height="16"/></button>
              <header><DashboardAsset name="profile" width="36" height="36"/><div><h2>Doctor Profile</h2><p>Your professional details and account information.</p></div></header>
              <div className="mint-profile-person">
                <span className="mint-portrait">{doctor.photo ? <img src={doctor.photo} alt=""/> : <Icon name="clinic"/>}</span>
                <div><h3>{doctor.name}</h3>{doctor.specialty && <span className="mint-specialty">{doctor.specialty}</span>}
                  {doctor.city && <p><Icon name="pin"/>{doctor.city}</p>}
                  {doctor.email && <p><Icon name="mail"/><a href={`mailto:${doctor.email}`}>{doctor.email}</a></p>}
                </div>
              </div>
              <div className="mint-profile-info">
                <div><h3><DashboardAsset name="access"/>Portal Access</h3><strong>Enabled</strong><p>Your assigned patients and consultations.</p></div>
                <div><h3><DashboardAsset name="updates"/>Appointment Updates</h3><strong>Every 30 seconds</strong><p>While your dashboard is visible.</p></div>
              </div>
              {isOutcomes && <button type="button" className="mint-outcomes-support" onClick={() => help.current.showModal()}><Icon name="note"/><span>Need to update your profile or consultation timings? Contact your GetMedConnect administrator.</span></button>}
            </aside>
          </div>
          {isOutcomes && <div className="mint-account mint-care-account">{accountActions}</div>}
        </>}
      </main>
    </div>
    <footer className="mint-footer">
      <div className="mint-footer-inner">
        <div className="mint-footer-grid">
          <div><div className="mint-footer-logo"><img src={brand} alt="GetMedConnect" width="250" height="56"/></div><p>Connecting people with the right healthcare options, for a healthier tomorrow.</p></div>
          {clientUrl && <>
            <nav aria-label="Quick links"><h2>Quick Links</h2>{publicLinks.map(([label, path]) => <a key={path} href={clientUrl + path}>{label}</a>)}</nav>
            <nav aria-label="Healthcare specialties"><h2>Healthcare Specialties</h2>{specialties.map(label => <a key={label} href={`${clientUrl}/#specialties`}>{label}</a>)}</nav>
          </>}
          <div><h2>Support</h2><button className="mint-text-button" onClick={() => help.current.showModal()}><Icon name="mail"/>Contact Us</button></div>
        </div>
        <p className="mint-copyright">© GetMedConnect. All rights reserved.</p>
      </div>
    </footer>
    <dialog className="mint-mobile-menu" ref={mobileMenu} aria-label="Doctor workspace navigation" onClick={event => {
      if (event.target === event.currentTarget) event.currentTarget.close();
    }}>
      <div className="mint-sidebar">
        <div className="mint-brand">
          <img src={brand} alt="GetMedConnect"/>
          <form method="dialog"><button className="mint-button mint-menu-button" aria-label="Close navigation"><Icon name="close"/></button></form>
        </div>
        <WorkspaceNavigation page={page} navigate={nextPage => { mobileMenu.current.close(); navigate(nextPage); }}
          onHelp={() => { mobileMenu.current.close(); help.current.showModal(); }}/>
      </div>
    </dialog>
    <dialog className="mint-dialog" ref={help} aria-labelledby="mint-help-title">
      <h2 id="mint-help-title">Doctor account support</h2>
      <p>Contact the GetMedConnect administrator who set up your doctor account for help with access, profile details or appointments.</p>
      <form method="dialog"><button className="mint-button">Close</button></form>
    </dialog>
    <dialog className="mint-dialog" ref={signOutDialog} aria-labelledby="mint-sign-out-title">
      <h2 id="mint-sign-out-title">Sign out?</h2>
      <p>You’ll need to sign in again to access your doctor workspace.</p>
      <form method="dialog" className="mint-account">
        <button className="mint-button" autoFocus>Cancel</button>
        <button className="mint-button solid" type="button" onClick={() => { signOutDialog.current.close(); onSignOut(); }}>Sign Out</button>
      </form>
    </dialog>
  </div>;
}
