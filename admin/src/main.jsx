import { AppointmentsDashboard } from './appointments-dashboard.jsx';
import { apiFetch } from './api.js';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { AdminLiveSync } from './realtime.jsx';
import { DoctorProfileEditor } from './profile-editor.jsx';
import { DoctorRegistry } from './doctor-registry.jsx';
import { WhatsAppDashboard } from './whatsapp-dashboard.jsx';
import { LeadsDashboard } from './leads-dashboard.jsx';
import { LeadSheet } from './lead-sheet.jsx';
import { AdminSignIn } from './sign-in.jsx';
import { AdminAccount, AdminDashboard, AdminSidebar } from './dashboard.jsx';
import './admin-mobile.css';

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
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deliveries, setDeliveries] = useState([]);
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
    setDeliveries([]);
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
      const { patient, doctor, sms } = result.whatsapp;
      const createdAt = new Date().toISOString();
      const messages = [['WhatsApp', { patient, doctor }], ...(sms ? [['SMS', sms]] : [])]
        .flatMap(([channel, recipients]) => Object.entries(recipients).map(([recipient, delivery]) => ({
          id: crypto.randomUUID(),
          channel,
          recipient,
          recipientName: recipient === 'patient' ? leadName(result.leadId) : doctorName(result.doctorId),
          createdAt,
          messageId: delivery.messageId,
          status: delivery.deliveryStatus || delivery.status,
          errorCode: delivery.errorCode ?? delivery.reason,
        })));
      setDeliveries(previous => [...messages, ...previous].slice(0, 20));
      const smsNotice = sms ? ` SMS for patient ${label(sms.patient.status)} and doctor ${label(sms.doctor.status)}.` : '';
      setNotice(`Appointment saved. WhatsApp for patient ${label(patient.status)} and doctor ${label(doctor.status)}.${smsNotice}`);
    }
    return result;
  }
  async function load() { setData(await api()); }
  async function perform(action) { setBusy(true); setError(''); setNotice(''); try { await action(); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  async function save(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (Object.hasOwn(fields, 'scheduledAt')) fields.scheduledAt = fields.scheduledAt ? new Date(fields.scheduledAt).toISOString() : null;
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
    setForm(null);
    setError('');
  }

  function createAppointment() {
    if (page !== 'Appointments') navigate('Appointments');
    setEditingRecord(null);
    setForm('appointments');
  }

  const feedback = <>
        {error && <p role="alert" className="error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
  </>;
  const isOverview = page === 'Overview';
  const isLeads = page === 'Leads';
  const isDoctors = page === 'Doctors';
  const isAppointments = page === 'Appointments';
  const isLeadSheet = page === 'Lead Sheet';
  const liveSync = <AdminLiveSync token={token} onRows={setData}/>;
  return <div className={`shell dashboard-shell${isLeads ? ' leads-shell' : isDoctors ? ' doctor-registry-shell' : isAppointments ? ' appointments-shell' : isLeadSheet ? ' lead-sheet-shell' : ''}`}>
    {!isAppointments && liveSync}
    <AdminSidebar page={page} leadCount={completeLeads.length} onNavigate={navigate} onSignOut={signOut}/>
    <main>
      <section className="dashboard-content">
        {isOverview && feedback}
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
        /> : isLeads ? <LeadsDashboard
          leads={completeLeads}
          doctors={data.doctors}
          appointments={data.appointments}
          stages={statuses.leads}
          busy={busy}
          onRefresh={() => perform(load)}
          onAdd={() => { setEditingRecord(null); setForm('leads'); }}
          onEdit={row => { setEditingRecord(row); setForm('leads'); }}
          onDelete={remove}
          onStageChange={(id, status) => update(id, { status })}
        >{feedback}</LeadsDashboard> : isDoctors ? <DoctorRegistry
          leads={completeLeads}
          doctors={data.doctors}
          appointments={data.appointments}
          statuses={statuses.doctors}
          busy={busy}
          token={token}
          onRefresh={() => perform(load)}
          onRegister={() => { setEditingRecord(null); setForm('doctors'); }}
          onEdit={row => { setEditingRecord(row); setForm('doctors'); }}
          onProfile={setEditingDoctor}
          onStatusChange={(id, status) => update(id, { status })}
          onDelete={remove}
        >{feedback}</DoctorRegistry> : isLeadSheet ? <LeadSheet
          leads={data.leads}
          completeLeads={completeLeads}
          doctors={data.doctors}
          appointments={data.appointments}
          api={api}
          onRefresh={load}
        >{feedback}</LeadSheet> : page === 'WhatsApp' ? <WhatsAppDashboard api={api} deliveries={deliveries} setDeliveries={setDeliveries}
          onClearDeliveries={() => { setDeliveries([]); setNotice(''); }}/> : <AppointmentsDashboard
          leads={completeLeads}
          doctors={data.doctors}
          appointments={data.appointments}
          statuses={statuses.appointments}
          leadName={leadName}
          doctorName={doctorName}
          busy={busy}
          onRefresh={() => perform(load)}
          onCreate={createAppointment}
          onEditTime={row => { setEditingRecord(row); setForm('appointments'); }}
          onUpdate={update}
          onDelete={remove}
          liveStatus={liveSync}
        >{feedback}</AppointmentsDashboard>}</section></main><AdminAccount mobile onSignOut={signOut}/>{editingDoctor && <DoctorProfileEditor doctorId={editingDoctor} api={api} onClose={() => setEditingDoctor(null)} onSaved={load}/>}{form && <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="form-title"><div className="toolbar"><h2 id="form-title">{editingRecord ? (form === 'appointments' ? 'Edit appointment time' : form === 'doctors' ? 'Edit doctor' : 'Edit lead') : page === 'Doctors' ? 'Register doctor' : collection === 'leads' ? 'Add lead' : 'Create appointment'}</h2><button className="secondary" onClick={() => setForm(null)} aria-label="Close form">✕</button></div><form onSubmit={save}>{form === 'appointments' ? editingRecord ? <label>Appointment date and time (optional)<input name="scheduledAt" type="datetime-local" defaultValue={localDateTime(editingRecord.scheduledAt)}/></label> : <><label>Patient lead<select name="leadId" required><option value="">Select a lead</option>{completeLeads.map(r => <option value={r.id} key={r.id}>{r.name} · {r.phone}</option>)}</select></label><label>Doctor<select name="doctorId" required><option value="">Select an active doctor</option>{data.doctors.filter(r => r.status === 'Active').map(r => <option value={r.id} key={r.id}>{r.name} · {r.specialty}</option>)}</select></label>{field('scheduledAt', 'Appointment date and time (optional, your local timezone)', 'datetime-local', false)}{field('location', 'Appointment location (sent to patient by SMS)')}<label>Coordination notes<textarea name="notes" maxLength={1000} placeholder="Optional coordination details"/></label></> : <>{field('name', form === 'doctors' ? 'Doctor name' : 'Patient name')}{field('phone', 'Phone', 'tel')}{form === 'doctors' && field('email', 'Doctor email (optional)', 'email', false)}{field('specialty', form === 'leads' ? 'Treatment' : 'Specialty')}{field('city', 'City')}{form === 'doctors' ? field('registrationNumber', 'Medical registration number (enter NA if unknown)') : <>
  {field('source', 'Lead source')}
  <label>Patient details<textarea name="feedback" maxLength={1000} defaultValue={editingRecord?.feedback ?? ''}/></label>
  <label>Follow-up date and time (optional)<input name="followUpAt" type="datetime-local" defaultValue={localDateTime(editingRecord?.followUpAt)}/></label>
</>}<label>Status{form === 'doctors' && ' (Active doctors appear on the website)'}<select name="status" defaultValue={editingRecord?.status || statuses[form][0]}>{statuses[form].map(s => <option key={s}>{s}</option>)}</select></label></>}{error && <p className="error" role="alert">{error}</p>}<button disabled={busy}>{busy ? 'Saving…' : 'Save record'}</button></form></section></div>}</div>;
}
createRoot(document.getElementById('root')).render(<App/>);
