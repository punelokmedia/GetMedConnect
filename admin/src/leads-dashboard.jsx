import React, { useState } from 'react';
import { DashboardHeading, DashboardIcon, DashboardMetrics, dashboardDateRange } from './dashboard.jsx';
import './leads-dashboard.css';

export function LeadsDashboard({ leads, doctors, appointments, stages, busy, onRefresh, onAdd, onEdit, onDelete, onStageChange, children }) {
  const [days, setDays] = useState('30');
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('');
  const recentLeads = dashboardDateRange(leads, days);
  const query = search.trim().toLowerCase();
  const rows = leads.filter(row => (!stage || row.status === stage) &&
    [row.name, row.phone, row.email, row.specialty, row.city, row.source, row.status, row.feedback]
      .some(value => value?.toLowerCase().includes(query)));

  return <>
    <DashboardHeading title="Leads" description="Keep your team aligned with clear records and appointment outcomes." days={days} onDaysChange={setDays} busy={busy} onRefresh={onRefresh}/>
    <DashboardMetrics leads={recentLeads} doctors={doctors} appointments={dashboardDateRange(appointments, days)}/>
    {children}
    <article className="leads-panel" aria-labelledby="all-leads">
      <div className="leads-toolbar">
        <h2 id="all-leads">All leads</h2>
        <input type="search" aria-label="Search leads" placeholder="Search records…" value={search} onChange={event => setSearch(event.target.value)}/>
        <select aria-label="Filter leads by stage" value={stage} onChange={event => setStage(event.target.value)}>
          <option value="">All</option>
          {stages.map(value => <option key={value}>{value}</option>)}
        </select>
        <button className="leads-add" disabled={busy} onClick={onAdd}><DashboardIcon name="plus"/>Add lead</button>
      </div>
      <div className="table-wrap" role="region" tabIndex={0} aria-labelledby="all-leads">
        <table role="table">
          <thead role="rowgroup"><tr role="row">
            {['Patient', 'Contact', 'Treatment / city', 'Source', 'Stage', 'Patient details', 'Follow-up', 'Actions'].map(label => <th role="columnheader" scope="col" key={label}>{label}</th>)}
          </tr></thead>
          <tbody role="rowgroup">{rows.map(row => <tr role="row" key={row.id}>
            <td role="cell"><strong>{row.name}</strong><small>Added <time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleDateString()}</time></small></td>
            <td role="cell" data-label="Contact">{row.phone}<small>{row.email}</small></td>
            <td role="cell" data-label="Treatment / city"><strong>{row.specialty}</strong><small>{row.city}</small></td>
            <td role="cell" data-label="Source">{row.source}</td>
            <td role="cell"><select aria-label={`Stage for ${row.name}`} value={row.status} disabled={busy} onChange={event => onStageChange(row.id, event.target.value)}>
              {stages.map(value => <option key={value}>{value}</option>)}
            </select></td>
            <td role="cell" className="leads-details" data-label="Patient details">{row.feedback || '—'}</td>
            <td role="cell" data-label="Follow-up">{row.followUpAt ? <time dateTime={row.followUpAt}>{new Date(row.followUpAt).toLocaleString()}</time> : '—'}</td>
            <td role="cell"><div className="record-row-actions">
              <button className="secondary" aria-label={`Edit ${row.name}`} disabled={busy} onClick={() => onEdit(row)}>Edit</button>
              <button className="danger" aria-label={`Delete ${row.name}`} disabled={busy} onClick={() => onDelete(row)}>Delete</button>
            </div></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!rows.length && <div className="empty">
        <h3>{query || stage ? 'No matching leads' : 'No leads yet'}</h3>
        <p>{query || stage ? 'Try another search or stage.' : 'Add your first lead to get started.'}</p>
      </div>}
    </article>
  </>;
}
