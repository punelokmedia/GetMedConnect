import React, { useState } from 'react';
import { DashboardHeading, DashboardIcon, DashboardMetrics, dashboardDateRange } from './dashboard.jsx';
import './appointments-dashboard.css';

const outcomes = ['Pending', 'Converted', 'Not converted'];
const columns = ['Patient', 'Assigned doctor', 'Appointment time', 'Status', 'Conversion', 'Doctor feedback', 'Actions'];

export function AppointmentsDashboard({
  leads, doctors, appointments, statuses, leadName, doctorName, busy,
  onRefresh, onCreate, onEditTime, onUpdate, onDelete, liveStatus, children,
}) {
  const [days, setDays] = useState('30');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const query = search.trim().toLowerCase();
  const rows = appointments.map(appointment => ({
    appointment,
    patient: leadName(appointment.leadId),
    doctor: doctorName(appointment.doctorId),
    scheduled: appointment.scheduledAt ? new Date(appointment.scheduledAt).toLocaleString() : 'To be confirmed',
  })).filter(({ appointment, patient, doctor, scheduled }) =>
    (!status || appointment.status === status) &&
    [patient, doctor, scheduled, ...Object.values(appointment)].join(' ').toLowerCase().includes(query)
  );

  return <>
    <DashboardHeading title="Appointments" description="Keep your team aligned with clear records and appointment outcomes." days={days} onDaysChange={setDays} busy={busy} onRefresh={onRefresh}/>
    <DashboardMetrics leads={dashboardDateRange(leads, days)} doctors={doctors} appointments={dashboardDateRange(appointments, days)}/>
    {children}
    <article className="appointments-panel" aria-labelledby="appointments-title">
      <div className="appointments-toolbar">
        <h2 id="appointments-title">All appointments</h2>
        <span className="mobile-record-count">{rows.length} total</span>
        <input type="search" aria-label="Search appointments" placeholder="Search records…" value={search} onChange={event => setSearch(event.target.value)}/>
        <select aria-label="Filter appointments by status" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All</option>
          {statuses.map(value => <option key={value}>{value}</option>)}
        </select>
        <button disabled={busy} onClick={onCreate}><DashboardIcon name="plus"/> Create appointment</button>
      </div>
      <div className="table-wrap" role="region" tabIndex={0} aria-labelledby="appointments-title">
        <table role="table">
          <thead role="rowgroup"><tr role="row">{columns.map(label => <th role="columnheader" scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody role="rowgroup">{rows.map(({ appointment, patient, doctor, scheduled }) => <tr role="row" key={appointment.id}>
            <td role="cell" data-label="Patient"><strong>{patient}</strong>{appointment.notes && <small>{appointment.notes}</small>}</td>
            <td role="cell" data-label="Doctor">{doctor}</td>
            <td role="cell" data-label="Appointment time">{appointment.scheduledAt ? <time dateTime={appointment.scheduledAt}>{scheduled}</time> : scheduled}{appointment.location && <small>{appointment.location}</small>}</td>
            <td role="cell" data-label="Status"><select aria-label={`Status for ${patient}`} value={appointment.status} disabled={busy} onChange={event => {
              const status = event.target.value;
              onUpdate(appointment.id, status === 'Completed' ? { status } : { status, outcome: 'Pending' });
            }}>{statuses.map(value => <option key={value}>{value}</option>)}</select></td>
            <td role="cell" data-label="Conversion"><select className="appointment-outcome" aria-label={`Conversion for ${patient}`} value={appointment.outcome} disabled={busy || appointment.status !== 'Completed'} onChange={event => onUpdate(appointment.id, { outcome: event.target.value })}>
              {outcomes.map(value => <option key={value}>{value}</option>)}
            </select></td>
            <td role="cell" className="appointment-feedback" data-label="Doctor feedback">{appointment.doctorFeedback || '—'}</td>
            <td role="cell"><button className="secondary" disabled={busy} onClick={() => onEditTime(appointment)}>Edit time</button> <button className="danger" aria-label={`Delete appointment for ${patient}`} disabled={busy} onClick={() => onDelete(appointment)}>Delete</button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!rows.length && <div className="empty">
        <h3>{query || status ? 'No matching appointments' : 'No appointments yet'}</h3>
        <p>{query || status ? 'Try another search or status.' : 'Create an appointment to get started.'}</p>
      </div>}
    </article>
    <div className="appointments-footer">
      <p className="footnote">Doctor logins are managed on the Doctors page. Landing-page enquiries still use Google Sheets.</p>
      {liveStatus}
    </div>
  </>;
}
