import React, { useEffect, useRef, useState } from 'react';
import './dashboard.css';

const icons = {
  home: 'm3 10 9-7 9 7 M5 9v12h14V9 M10 21v-7h4v7',
  people: 'M12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 20v-2c0-2 2-3 6-3s6 1 6 3v2Z M5 9a2 2 0 0 0 0 4m14-4a2 2 0 0 1 0 4 M4 16c-1 0-2 1-2 3v1m18-4c1 0 2 1 2 3v1',
  doctor: 'M9 3h6m-5 0v6L3 18a2 2 0 0 0 2 3h14a2 2 0 0 0 2-3l-7-9V3 M6 15h12',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-2v4m10-4v4M3 10h18',
  sheet: 'M4 4h16v16H4z M4 9h16 M4 14h16 M10 9v11',
  trend: 'm3 17 6-6 4 4 8-9 M14 6h7v7',
  funnel: 'M3 4h18v3l-7 7v4l-4 3v-7L3 7Z',
  bolt: 'm13 2-9 12h7l-1 8 10-12h-8Z',
  refresh: 'M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5 M4 13a8 8 0 0 0 14 5l3-3m0 5v-5h-5',
  plus: 'M12 5v14M5 12h14',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M18 6 6 18',
  message: 'M20 11.5a8 8 0 0 1-8 8 8 8 0 0 1-3.5-.8L4 20l1.3-4.5a8 8 0 1 1 14.7-4ZM8 11.5h8',
};

export function DashboardIcon({ name }) {
  return <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]}/></svg>;
}

const navigation = [
  ['Overview', 'home'],
  ['Leads', 'people'],
  ['Doctors', 'doctor'],
  ['Appointments', 'calendar'],
  ['Lead Sheet', 'sheet'],
  ['WhatsApp', 'message'],
];

export function AdminSidebar({ page, leadCount, onNavigate, onSignOut }) {
  const drawer = useRef(null);
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 650px)');
    const closeOnDesktop = event => { if (!event.matches) drawer.current?.close(); };
    mobile.addEventListener('change', closeOnDesktop);
    return () => mobile.removeEventListener('change', closeOnDesktop);
  }, []);
  const brand = <img src="/sign-in/brand.svg" width="266" height="60" alt="GetMedConnect"/>;
  const menu = mobile => <nav aria-label="Admin workspace">
      {navigation.map(([label, icon]) => <button key={label} className={page === label ? 'selected' : ''} aria-current={page === label ? 'page' : undefined} onClick={() => {
        if (mobile) drawer.current.close();
        onNavigate(label);
      }}>
        <DashboardIcon name={icon}/>{label}
        {label === 'Leads' && <span className="dashboard-lead-count">{leadCount}</span>}
      </button>)}
    </nav>;
  return <>
    <aside className="dashboard-sidebar">
      <div className="dashboard-brand">{brand}</div>
      <p>Admin workspace</p>
      {menu(false)}
      <AdminAccount onSignOut={onSignOut}/>
    </aside>
    <div className="admin-mobile-bar">
      {brand}
      <button aria-label="Open admin menu" aria-haspopup="dialog" onClick={() => drawer.current.showModal()}><DashboardIcon name="menu"/></button>
    </div>
    <dialog className="admin-mobile-drawer" aria-label="Admin workspace" ref={drawer} onClick={event => {
      if (event.target === event.currentTarget) {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) drawer.current.close();
      }
    }}>
      <div className="admin-mobile-bar">
        {brand}
        <button aria-label="Close admin menu" onClick={() => drawer.current.close()}><DashboardIcon name="close"/></button>
      </div>
      <p>Admin workspace</p>
      {menu(true)}
    </dialog>
  </>;
}

export function AdminAccount({ onSignOut, mobile = false }) {
  return <div className={`dashboard-account${mobile ? ' admin-mobile-account' : ''}`}>
    <span className="avatar" aria-hidden="true">AD</span>
    <div><strong>Administrator</strong><small>Local workspace</small></div>
    <button className="logout" onClick={onSignOut}>Sign out</button>
  </div>;
}

export function DashboardHeading({ title, description, days, onDaysChange, busy, onRefresh }) {
  return (
    <div className="dashboard-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="dashboard-controls">
        <div className="dashboard-range">
          <DashboardIcon name="calendar"/>
          <select aria-label="Date range for leads and appointment metrics" value={days} onChange={event => onDaysChange(event.target.value)}>
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
            <option value="all">All time</option>
          </select>
        </div>
        <button disabled={busy} onClick={onRefresh}><DashboardIcon name="refresh"/> Refresh</button>
      </div>
    </div>
  );
}

export function DashboardMetrics({ leads, doctors, appointments }) {
  const completed = appointments.filter(row => row.status === 'Completed');
  const converted = completed.filter(row => row.outcome === 'Converted').length;
  const metrics = [
    ['people', 'Total leads', leads.length, 'Enquiries in your pipeline'],
    ['doctor', 'Active doctors', doctors.filter(row => row.status === 'Active').length, 'Available for assignment'],
    ['calendar', 'Appointments', appointments.length, 'Across all stages'],
    ['trend', 'Conversion rate', completed.length ? `${Math.round(converted / completed.length * 100)}%` : '—', `${converted} converted / ${completed.length} completed`],
  ];

  return (
    <div className="dashboard-metrics">
      {metrics.map(([icon, label, value, note]) => <article key={label}>
        <h2><span><DashboardIcon name={icon}/></span>{label}</h2>
        <strong>{value}</strong>
        <small>{note}</small>
      </article>)}
    </div>
  );
}

export function dashboardDateRange(rows, days) {
  if (days === 'all') return rows;
  const now = Date.now();
  const cutoff = now - Number(days) * 86400000;
  return rows.filter(row => {
    const createdAt = Date.parse(row.createdAt);
    return createdAt >= cutoff && createdAt <= now;
  });
}

export function AdminDashboard({ leads, doctors, appointments, leadStatuses, leadName, doctorName, busy, onRefresh, onManageLeads, onCreateAppointment }) {
  const [days, setDays] = useState('30');
  const now = Date.now();
  const recentLeads = dashboardDateRange(leads, days);
  const recentAppointments = dashboardDateRange(appointments, days);
  const upcoming = appointments
    .filter(row => ['Scheduled', 'Confirmed'].includes(row.status) && Date.parse(row.scheduledAt) >= now)
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))
    .slice(0, 5);

  return <>
    <DashboardHeading title="Your care network at a glance" description="Follow every enquiry through to a completed appointment." days={days} onDaysChange={setDays} busy={busy} onRefresh={onRefresh}/>
    <DashboardMetrics leads={recentLeads} doctors={doctors} appointments={recentAppointments}/>
    <div className="dashboard-middle">
      <article className="dashboard-card">
        <h2><DashboardIcon name="funnel"/>Lead pipeline</h2>
        {leadStatuses.map(status => {
          const count = recentLeads.filter(row => row.status === status).length;
          return <div className="dashboard-pipeline" key={status}>
            <span>{status}</span>
            <meter aria-label={status + ' leads'} min="0" max={Math.max(recentLeads.length, 1)} value={count}/>
            <strong>{count}</strong>
          </div>;
        })}
      </article>
      <article className="dashboard-card dashboard-connection">
        <h2><DashboardIcon name="bolt"/>Start with your next connection</h2>
        <div className="dashboard-connection-body">
          <div>
            <p>Add a lead, register and activate a verified doctor, then assign an appointment. Record conversion after the appointment is completed.</p>
            <button onClick={onManageLeads}>Manage leads <span aria-hidden="true">→</span></button>
          </div>
          <div className="dashboard-contact-art" aria-hidden="true">
            <DashboardIcon name="people"/><i/><b><DashboardIcon name="plus"/></b>
          </div>
        </div>
      </article>
    </div>
    <article className="dashboard-card dashboard-upcoming">
      <h2><DashboardIcon name="calendar"/>Upcoming appointments</h2>
      {upcoming.length ? <ul className="dashboard-appointments">{upcoming.map(row => <li className="upcoming" key={row.id}>
        <strong>{leadName(row.leadId)}</strong>
        <span>{doctorName(row.doctorId)}</span>
        <time dateTime={row.scheduledAt}>{new Date(row.scheduledAt).toLocaleString()}</time>
        <span className="badge">{row.status}</span>
      </li>)}</ul> : <div className="dashboard-empty">
        <div className="dashboard-calendar-art" aria-hidden="true">
          <DashboardIcon name="calendar"/><b><DashboardIcon name="plus"/></b>
        </div>
        <strong>No upcoming appointments.</strong>
        <p>Create one in Appointments.</p>
        <button disabled={busy} onClick={onCreateAppointment}><DashboardIcon name="plus"/>Create appointment</button>
      </div>}
    </article>
  </>;
}
