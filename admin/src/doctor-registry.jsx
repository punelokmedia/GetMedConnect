import React, { useState } from 'react';
import { DashboardHeading, DashboardIcon, DashboardMetrics, dashboardDateRange } from './dashboard.jsx';
import { DoctorAccounts } from './doctor-accounts.jsx';
import './doctor-registry.css';

export function DoctorRegistry({
  leads, doctors, appointments, statuses, busy, token, onRefresh,
  onRegister, onEdit, onProfile, onStatusChange, onDelete, children,
}) {
  const [days, setDays] = useState('30');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const query = search.trim().toLowerCase();
  const rows = doctors.filter(doctor =>
    (status === 'All' || doctor.status === status) &&
    [doctor.name, doctor.phone, doctor.email, doctor.specialty, doctor.city, doctor.registrationNumber, doctor.status]
      .join(' ').toLowerCase().includes(query)
  );

  return <>
    <DashboardHeading title="Doctor registry" description="Keep your team aligned with clear records and appointment outcomes." days={days} onDaysChange={setDays} busy={busy} onRefresh={onRefresh}/>
    <DashboardMetrics leads={dashboardDateRange(leads, days)} doctors={doctors} appointments={dashboardDateRange(appointments, days)}/>
    {children}
    <article className="panel doctor-registry" aria-labelledby="doctor-registry-title">
      <div className="doctor-registry-toolbar">
        <h2 id="doctor-registry-title">Registered doctors</h2>
        <span className="mobile-record-count">{rows.length} total</span>
        <input aria-label="Search doctor records" placeholder="Search records…" value={search} onChange={event => setSearch(event.target.value)}/>
        <select aria-label="Filter doctors by status" value={status} onChange={event => setStatus(event.target.value)}>
          {['All', ...statuses].map(option => <option key={option}>{option}</option>)}
        </select>
        <button className="doctor-register" disabled={busy} onClick={onRegister}><DashboardIcon name="plus"/> Register doctor</button>
      </div>
      <div className="table-wrap">
        <table role="table" aria-labelledby="doctor-registry-title">
          <thead role="rowgroup"><tr role="row">{['Doctor', 'Contact', 'Specialty / city', 'Registration', 'Status', 'Actions'].map(label => <th role="columnheader" scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody role="rowgroup">{rows.map(doctor => <tr role="row" key={doctor.id}>
            <td role="cell">
              <div className="doctor-registry-name">
                <strong>{doctor.name}</strong>
                <button className="secondary" aria-label={`View or edit profile for ${doctor.name}`} onClick={() => onProfile(doctor.id)}>View / edit profile</button>
              </div>
              {doctor.createdAt && <small>Added <time dateTime={doctor.createdAt}>{new Date(doctor.createdAt).toLocaleDateString('en-GB')}</time></small>}
            </td>
            <td role="cell" data-label="Contact">{doctor.phone}{doctor.email && <small>{doctor.email}</small>}</td>
            <td role="cell" data-label="Specialty / city">{doctor.specialty}{doctor.city && <small>{doctor.city}</small>}</td>
            <td role="cell" data-label="Registration">{doctor.registrationNumber || '—'}</td>
            <td role="cell">
              <select aria-label={`Status for ${doctor.name}`} value={doctor.status} data-status={doctor.status} disabled={busy} onChange={event => onStatusChange(doctor.id, event.target.value)}>
                {statuses.map(option => <option key={option}>{option}</option>)}
              </select>
            </td>
            <td role="cell"><div className="record-row-actions">
              <button className="secondary" aria-label={`Edit ${doctor.name}`} disabled={busy} onClick={() => onEdit(doctor)}>Edit</button>
              <button className="danger" aria-label={`Delete ${doctor.name}`} disabled={busy} onClick={() => onDelete(doctor)}>Delete</button>
            </div></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!rows.length && <div className="empty">
        <h3>{query || status !== 'All' ? 'No matching doctors' : 'No doctors registered yet'}</h3>
        <p>{query || status !== 'All' ? 'Try another search or status.' : 'Register a doctor to get started.'}</p>
      </div>}
    </article>
    <DoctorAccounts token={token} doctors={doctors}/>
    <p className="footnote">Doctor logins are managed above. Landing-page enquiries still use Google Sheets.</p>
  </>;
}
