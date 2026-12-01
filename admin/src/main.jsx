import { apiFetch } from './api.js';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { AdminLiveSync } from './realtime.jsx';
import { DoctorProfileEditor } from './profile-editor.jsx';
import { DoctorAccounts } from './doctor-accounts.jsx';
import { LeadSheet } from './lead-sheet.jsx';
import { AdminSignIn } from './sign-in.jsx';
import { AdminDashboard, AdminSidebar } from './dashboard.jsx';

const statuses = { leads: ['New', 'Contacted', 'Qualified', 'Closed'], doctors: ['Pending', 'Active', 'Inactive'], appointments: ['Scheduled', 'Confirmed', 'Completed', 'Cancelled', 'No-show'] };
const empty = { leads: [], doctors: [], appointments: [] };
const sessionKey = 'getmedconnect.admin.session';

function readSessionToken() {
  try { return sessionStorage.getItem(sessionKey) || ''; }
  catch { return ''; }
}

function writeSessionToken(token) {
  try {
    if (token) sessionStorage.setItem(sessionKey, token);
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // Sign-in can still work in memory when browser storage is disabled.
  }
}

async function adminRequest(token, path = '/records', options = {}) {
  const response = await apiFetch(`/api/admin${path}`, { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'Request failed.'), { status: response.status });
  return result;
}
function localDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function App() {
  const [savedToken] = useState(readSessionToken);
  const [restoring, setRestoring] = useState(Boolean(savedToken));
  const [token, setToken] = useState(savedToken);
  const [signedIn, setSignedIn] = useState(false);
  const [data, setData] = useState(empty);
  const [page, setPage] = useState('Overview');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null);
  const [editingRecord, setEditingRecord] = useState(null);
  const [editingDoctor, setEditingDoctor] = useState(null);
  const collection = page === 'Lead Sheet' ? 'leads' : page.toLowerCase();
  useEffect(() => {
    if (!savedToken) return;
    const controller = new AbortController();
    adminRequest(savedToken, '/records', { signal: controller.signal }).then(records => {
      if (controller.signal.aborted) return;
      setData(records);
      setSignedIn(true);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure.status === 401 || failure.status === 403) {
        writeSessionToken('');
        setToken('');
      }
      setError(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setRestoring(false);
    });
    return () => controller.abort();
  }, [savedToken]);

  function signOut() {
    writeSessionToken('');
    setToken('');
    setSignedIn(false);
    setData(empty);
    setError('');
    setNotice('');
    setForm(null);
    setEditingDoctor(null);
  }

  async function api(path = '/records', options = {}) {
    const result = await adminRequest(token, path, options);
    if (result.whatsapp) {
      const label = status => ({ accepted: 'queued for sending', not_configured: 'not configured', failed: 'could not be sent' }[status] || status);
      setNotice(`Appointment saved. WhatsApp — Customer: ${label(result.whatsapp.patient.status)}; Doctor: ${label(result.whatsapp.doctor.status)}.`);
    }
    return result;
  }
  async function load() { setData(await api()); }
  async function perform(action) { setBusy(true); setError(''); setNotice(''); try { await action(); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  async function save(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (fields.scheduledAt) fields.scheduledAt = new Date(fields.scheduledAt).toISOString();
    if (Object.hasOwn(fields, 'followUpAt')) {
      fields.followUpAt = fields.followUpAt ? new Date(fields.followUpAt).toISOString() : null;
    }
    await perform(async () => { await api(`/${collection}${editingRecord ? `/${editingRecord.id}` : ''}`, { method: editingRecord ? 'PATCH' : 'POST', body: JSON.stringify(fields) }); await load(); setForm(null); });
  }
  async function update(id, fields) { await perform(async () => { await api(`/${collection}/${id}`, { method: 'PATCH', body: JSON.stringify(fields) }); await load(); }); }
  async function remove(row) {
    if (!window.confirm('Delete ' + (row.name || 'this appointment') + '? This cannot be undone.' + (collection === 'doctors' ? ' The linked Firebase login will also be deleted.' : ''))) return;
    await perform(async () => { await api('/' + collection + '/' + row.id, { method: 'DELETE' }); await load(); });
  }
  const leadName = id => data.leads.find(row => row.id === id)?.name || 'Unknown lead';
  const doctorName = id => data.doctors.find(row => row.id === id)?.name || 'Unknown doctor';
  const completeLeads = data.leads.filter(row => row.name && row.phone && row.specialty && row.city);
  const rows = (collection === 'leads' ? completeLeads : data[collection] || []).filter(row => (filter === 'All' || row.status === filter) && `${Object.values(row).join(' ')} ${leadName(row.leadId)} ${doctorName(row.doctorId)}`.toLowerCase().includes(search.toLowerCase()));
  const field = (name, label, type = 'text', required = true) => <label>{label}<input name={name} type={type} required={required} maxLength={200} defaultValue={editingRecord?.[name] || ''}/></label>;
  if (restoring) return <main className="admin-sign-in"><p className="admin-sign-in-status" role="status">Opening admin workspace…</p></main>;
  if (!signedIn) return <AdminSignIn token={token} onTokenChange={setToken} busy={busy} error={error} onSubmit={event => {
    event.preventDefault();
    if (busy) return;
    perform(async () => {
      await load();
      writeSessionToken(token);
      setSignedIn(true);
    });
  }}/>;
  function navigate(nextPage) {
    setPage(nextPage);
    setFilter('All');
    setSearch('');
    setForm(null);
    setError('');
  }

  function createAppointment() {
    navigate('Appointments');
    setEditingRecord(null);
    setForm('appointments');
  }

  const isOverview = page === 'Overview';
  return <div className="shell dashboard-shell">
    <AdminLiveSync token={token} onRows={setData}/>
    <AdminSidebar page={page} leadCount={completeLeads.length} onNavigate={navigate} onSignOut={signOut}/>
    <main>
      {!isOverview && <header><span>Workspace / <strong>{page}</strong></span><span className="workspace-tag">GetMedConnect operations</span></header>}
      <section className={isOverview ? 'dashboard-content' : 'content'}>
        {!isOverview && <div className="title">
          <div><h1>{page === 'Doctors' ? 'Doctor registry' : page}</h1><p>Keep your team aligned with clear records and appointment outcomes.</p></div>
          <button disabled={busy} onClick={() => perform(load)}>? Refresh</button>
        </div>}
        {error && <p role="alert" className="error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {isOverview ? <AdminDashboard
          leads={completeLeads}
          doctors={data.doctors}
          appointments={data.appointments}
          leadStatuses={statuses.leads}
          leadName={leadName}
          doctorName={doctorName}
          busy={busy}
          onRefresh={() => perform(load)}
          onManageLeads={() => navigate('Leads')}
          onCreateAppointment={createAppointment}
        /> : page === 'Lead Sheet' ? <LeadSheet leads={data.leads} api={api} onRefresh={load}/> : <article className="panel"><div className="toolbar"><h2>{page === 'Doctors' ? 'Registered doctors' : `All ${collection}`}</h2><input aria-label="Search records" placeholder="Search records…" value={search} onChange={e => setSearch(e.target.value)}/><select aria-label="Filter by status" value={filter} onChange={e => setFilter(e.target.value)}>{['All', ...statuses[collection]].map(s => <option key={s}>{s}</option>)}</select><button disabled={busy} onClick={() => { setEditingRecord(null); setForm(collection); }}>+ {page === 'Doctors' ? 'Register doctor' : collection === 'leads' ? 'Add lead' : 'Create appointment'}</button></div><div className="table-wrap"><table><thead><tr>{(page === 'Leads' ? ['Patient', 'Contact', 'Treatment / city', 'Source', 'Stage', 'Patient details', 'Follow-up'] : page === 'Doctors' ? ['Doctor', 'Contact', 'Specialty / city', 'Registration', 'Status'] : ['Patient', 'Assigned doctor', 'Appointment time', 'Status', 'Conversion', 'Doctor feedback']).map(h => <th key={h}>{h}</th>)}<th className="record-actions">Actions</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}>{page === 'Appointments' ? <><td><strong>{leadName(row.leadId)}</strong>{row.notes && <small>{row.notes}</small>}</td><td>{doctorName(row.doctorId)}</td><td>{new Date(row.scheduledAt).toLocaleString()}</td></> : <><td><strong>{row.name}</strong>{page === "Doctors" && <button className="secondary" onClick={() => setEditingDoctor(row.id)}>View / edit profile</button>}<small>Added {new Date(row.createdAt).toLocaleDateString()}</small></td><td>{row.phone}<small>{row.email}</small></td><td>{row.specialty}<small>{row.city}</small></td><td>{row.source || row.registrationNumber}</td></>}<td><select aria-label={`Status for ${row.name || leadName(row.leadId)}`} value={row.status} disabled={busy} onChange={e => update(row.id, { status: e.target.value, ...(collection === 'appointments' && e.target.value !== 'Completed' ? { outcome: 'Pending' } : {}) })}>{statuses[collection].map(s => <option key={s}>{s}</option>)}</select></td>{page === 'Appointments' && <td><select aria-label={`Conversion for ${leadName(row.leadId)}`} value={row.outcome} disabled={busy || row.status !== 'Completed'} onChange={e => update(row.id, { outcome: e.target.value })}>{['Pending', 'Converted', 'Not converted'].map(s => <option key={s}>{s}</option>)}</select></td>}{page === 'Leads' && <><td className="doctor-feedback">{row.feedback || '—'}</td><td>{row.followUpAt ? new Date(row.followUpAt).toLocaleString() : '—'}</td></>}{page === 'Appointments' && <td className="doctor-feedback">{row.doctorFeedback || '—'}</td>}<td className="record-actions"><div className="account-actions">{collection !== 'appointments' && <button className="secondary" disabled={busy} onClick={() => { setEditingRecord(row); setForm(collection); }}>Edit</button>}<button className="danger" disabled={busy} onClick={() => remove(row)}>Delete</button></div></td></tr>)}</tbody></table></div>{!rows.length && <div className="empty"><h3>{search || filter !== 'All' ? 'No matching records' : `No ${collection} yet`}</h3><p>{search || filter !== 'All' ? 'Try another search or status.' : 'Add your first record to get started.'}</p></div>}</article>}{page === 'Doctors' && <DoctorAccounts token={token} doctors={data.doctors}/>}{!isOverview && <p className="footnote">Doctor logins are managed on the Doctors page. Landing-page enquiries still use Google Sheets.</p>}</section></main>{editingDoctor && <DoctorProfileEditor doctorId={editingDoctor} api={api} onClose={() => setEditingDoctor(null)} onSaved={load}/>}{form && <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="form-title"><div className="toolbar"><h2 id="form-title">{editingRecord ? (form === 'doctors' ? 'Edit doctor' : 'Edit lead') : page === 'Doctors' ? 'Register doctor' : collection === 'leads' ? 'Add lead' : 'Create appointment'}</h2><button className="secondary" onClick={() => setForm(null)} aria-label="Close form">✕</button></div><form onSubmit={save}>{form === 'appointments' ? <><label>Patient lead<select name="leadId" required><option value="">Select a lead</option>{completeLeads.map(r => <option value={r.id} key={r.id}>{r.name} · {r.phone}</option>)}</select></label><label>Doctor<select name="doctorId" required><option value="">Select an active doctor</option>{data.doctors.filter(r => r.status === 'Active').map(r => <option value={r.id} key={r.id}>{r.name} · {r.specialty}</option>)}</select></label>{field('scheduledAt', 'Appointment date and time (your local timezone)', 'datetime-local')}<label>Coordination notes<textarea name="notes" maxLength={1000} placeholder="Optional coordination details"/></label></> : <>{field('name', form === 'doctors' ? 'Doctor name' : 'Patient name')}{field('phone', 'Phone', 'tel')}{form === 'doctors' && field('email', 'Doctor email (optional)', 'email', false)}{field('specialty', form === 'leads' ? 'Treatment' : 'Specialty')}{field('city', 'City')}{form === 'doctors' ? field('registrationNumber', 'Medical registration number (enter NA if unknown)') : <>
  {field('source', 'Lead source')}
  <label>Patient details<textarea name="feedback" maxLength={1000} defaultValue={editingRecord?.feedback ?? ''}/></label>
  <label>Follow-up date and time (optional)<input name="followUpAt" type="datetime-local" defaultValue={localDateTime(editingRecord?.followUpAt)}/></label>
</>}<label>Status{form === 'doctors' && ' (Active doctors appear on the website)'}<select name="status" defaultValue={editingRecord?.status || statuses[form][0]}>{statuses[form].map(s => <option key={s}>{s}</option>)}</select></label></>}{error && <p className="error" role="alert">{error}</p>}<button disabled={busy}>{busy ? 'Saving…' : 'Save record'}</button></form></section></div>}</div>;
}
createRoot(document.getElementById('root')).render(<App/>);
