import React, { useEffect, useRef, useState } from 'react';
import { DashboardIcon } from './dashboard.jsx';
import './whatsapp-dashboard.css';

const statusLabels = {
  accepted: 'Accepted by Twilio', sent: 'Sent to carrier', delivered: 'Delivered', read: 'Read',
  queued: 'Queued at Twilio', sending: 'Sending', campaign_pending: 'Awaiting campaign dispatch',
  dispatching: 'Dispatch started', failed: 'Failed', undelivered: 'Undelivered',
  not_configured: 'Sender or template unavailable', skipped: 'Skipped', unknown: 'Delivery unknown',
};
const requestBody = (method, value) => ({ method, body: JSON.stringify(value) });
const audienceName = type => type === 'doctor' ? 'Doctors' : 'Patients';
const formatDate = value => new Date(value).toLocaleString();

export function WhatsAppDashboard({ api, deliveries, setDeliveries, onClearDeliveries }) {
  const [history, setHistory] = useState({ messages: [], hasNext: false });
  const [page, setPage] = useState(1);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [deliveryBusy, setDeliveryBusy] = useState(false);
  const [deliveryError, setDeliveryError] = useState('');
  const [templates, setTemplates] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [audience, setAudience] = useState('doctor');
  const [contacts, setContacts] = useState([]);
  const [search, setSearch] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [variables, setVariables] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const active = useRef(false);
  const requestId = useRef(null);
  const selectedTemplate = templates?.find(template => template.sid === templateId);
  const optedIn = contacts.filter(contact => contact.optedIn).length;
  const query = search.trim().toLowerCase();
  const visible = contacts.filter(contact => contact.name.toLowerCase().includes(query) || contact.phone.includes(query));
  const pendingIds = deliveries.filter(row => row.messageId && ['accepted', 'queued', 'sending', 'sent', 'scheduled'].includes(row.status))
    .map(row => row.messageId);

  async function refreshDeliveries() {
    if (!pendingIds.length) return;
    setDeliveryBusy(true);
    setDeliveryError('');
    try {
      const statuses = await api('/whatsapp/delivery-status', requestBody('POST', pendingIds));
      setDeliveries(previous => previous.map(row => statuses[row.messageId] ? { ...row, ...statuses[row.messageId] } : row));
      if (pendingIds.some(id => !statuses[id])) setDeliveryError('Twilio could not refresh some results. The last known statuses are shown.');
    } catch (failure) { setDeliveryError(failure.message); }
    finally { setDeliveryBusy(false); }
  }

  async function loadHistory(nextPage, refresh = false) {
    setHistoryBusy(true);
    setHistoryError('');
    try {
      setHistory(await api(`/whatsapp/history?page=${nextPage}&refresh=${refresh ? 1 : 0}`));
      setPage(nextPage);
    } catch (failure) { setHistoryError(failure.message); }
    finally { setHistoryBusy(false); }
  }
  async function run(action) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function loadMarketing(type) {
    await Promise.all([
      api('/whatsapp/contacts/' + type).then(result => setContacts(result)),
      api('/whatsapp/campaigns').then(result => setCampaigns(result)),
      api('/whatsapp/templates').then(result => setTemplates(result)),
    ]);
  }
  useEffect(() => {
    active.current = true;
    loadHistory(1, true);
    run(() => loadMarketing('doctor'));
    return () => { active.current = false; };
  }, []);

  function changeAudience(type) {
    setAudience(type);
    setContacts([]);
    setSearch('');
    requestId.current = null;
    run(async () => setContacts(await api('/whatsapp/contacts/' + type)));
  }
  function setConsent(contact) {
    if (!contact.optedIn && !window.confirm(`Record that ${contact.name} explicitly opted in to WhatsApp marketing?`)) return;
    run(async () => {
      await api(`/whatsapp/contacts/${audience}/${contact.id}`, requestBody('PUT', { phone: contact.phone, optedIn: !contact.optedIn }));
      setContacts(previous => previous.map(row => row.id === contact.id ? { ...row, optedIn: !row.optedIn } : row));
    });
  }
  async function dispatch(id) {
    while (active.current) {
      const { pending } = await api(`/whatsapp/campaigns/${id}/send`, { method: 'POST' });
      if (!pending) break;
      await new Promise(resolve => setTimeout(resolve, 750));
    }
    if (!active.current) return;
    setCampaigns(await api('/whatsapp/campaigns'));
    await loadHistory(1, true);
    setNotice('Campaign dispatch finished. Check delivery history for each recipient’s status.');
  }
  function launch(event) {
    event.preventDefault();
    if (!selectedTemplate || !optedIn || busy || !window.confirm(`Send this campaign to ${optedIn} opted-in ${audienceName(audience).toLowerCase()}?`)) return;
    run(async () => {
      requestId.current ??= crypto.randomUUID();
      const { id } = await api('/whatsapp/campaigns', requestBody('POST', { id: requestId.current, audience, template: templateId, variables }));
      setCampaigns(await api('/whatsapp/campaigns'));
      await dispatch(id);
      requestId.current = null;
    });
  }

  return <div className="whatsapp-dashboard">
    <div className="dashboard-heading"><div>
      <h1>WhatsApp</h1>
      <p>Check appointment delivery and send campaigns to opted-in contacts.</p>
    </div></div>
    <section className="panel" aria-labelledby="appointment-delivery-title">
      <div className="whatsapp-heading">
        <h2 id="appointment-delivery-title">Appointment message delivery</h2>
        <div className="whatsapp-heading">
          <button className="secondary" disabled={deliveryBusy || !pendingIds.length} onClick={refreshDeliveries}><DashboardIcon name="refresh"/> Refresh delivery</button>
          <button className="secondary" disabled={deliveryBusy || !deliveries.length} onClick={() => { onClearDeliveries(); setDeliveryError(''); }}>Clear results</button>
        </div>
      </div>
      <p>Shows the last 20 appointment messages from this admin session. Results clear when you reload or sign out.</p>
      {deliveryError && <p className="error" role="alert">{deliveryError}</p>}
      {deliveries.length ? <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="appointment-delivery-title">
        <table><thead><tr>{['Recipient', 'Channel', 'Delivery', 'Time'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{deliveries.map(row => <tr key={row.id}>
            <td><strong>{row.recipientName}</strong><small>{row.recipient}</small></td>
            <td>{row.channel}</td>
            <td><span className="whatsapp-status" data-status={row.status}>{statusLabels[row.status] || row.status}</span>{row.errorCode && <small>{row.errorCode}</small>}</td>
            <td><time dateTime={row.createdAt}>{formatDate(row.createdAt)}</time></td>
          </tr>)}</tbody></table>
      </div> : <p role="status">No appointment messages in this session.</p>}
    </section>
    <section className="panel" aria-labelledby="delivery-title">
      <div className="whatsapp-heading">
        <h2 id="delivery-title">Campaign delivery history</h2>
        <button className="secondary" disabled={historyBusy} onClick={() => loadHistory(page, true)}><DashboardIcon name="refresh"/> Refresh delivery</button>
      </div>
      {historyError && <p className="error" role="alert">{historyError}</p>}
      {history.messages.length ? <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="delivery-title">
        <table><thead><tr>{['Recipient', 'Notification', 'Delivery', 'Created'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{history.messages.map(message => <tr key={message.id}>
            <td><strong>{message.recipient_name}</strong><small>{message.recipient_type}{message.phone && ` · +${message.phone}`}</small></td>
            <td>{message.event === 'marketing' ? 'Campaign' : message.event === 'status' ? 'Appointment status update' : 'Appointment booking'}<small>{message.appointment_id || message.campaign_id}</small></td>
            <td><span className="whatsapp-status" data-status={message.status}>{statusLabels[message.status] || message.status}</span>{message.error_code && <small>{message.error_code}</small>}</td>
            <td><time dateTime={message.created_at}>{formatDate(message.created_at)}</time></td>
          </tr>)}</tbody></table>
      </div> : !historyError && <p role="status">{historyBusy ? 'Loading delivery history…' : 'No WhatsApp notifications have been tracked yet.'}</p>}
      {(page > 1 || history.hasNext) && <div className="whatsapp-pagination">
        <button className="secondary" disabled={historyBusy || page <= 1} onClick={() => loadHistory(page - 1, true)}>Previous</button>
        <span>Page {page}</span>
        <button className="secondary" disabled={historyBusy || !history.hasNext} onClick={() => loadHistory(page + 1, true)}>Next</button>
      </div>}
    </section>
    <section className="panel" aria-labelledby="marketing-title">
      <div className="whatsapp-heading">
        <h2 id="marketing-title">Marketing campaigns</h2>
        <button className="secondary" disabled={busy} onClick={() => run(() => loadMarketing(audience))}><DashboardIcon name="refresh"/> Refresh campaign data</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <form onSubmit={launch} className="whatsapp-campaign-form">
        <label>Audience<select value={audience} disabled={busy} onChange={event => changeAudience(event.target.value)}>
          <option value="doctor">All opted-in doctors</option><option value="patient">All opted-in patients</option>
        </select></label>
        <label>Approved marketing template<select required value={templateId} disabled={busy || !templates?.length} onChange={event => {
          setTemplateId(event.target.value); setVariables({}); requestId.current = null;
        }}>
          <option value="">Choose a template</option>{templates?.map(template => <option value={template.sid} key={template.sid}>{template.name}</option>)}
        </select></label>
        {templates?.length === 0 && <p>No approved marketing templates are available in Twilio.</p>}
        {selectedTemplate?.body && <blockquote className="whatsapp-preview">{selectedTemplate.body}</blockquote>}
        {selectedTemplate?.variables.map(key => <label key={key}>Template variable {key}
          <input required maxLength={500} value={variables[key] || ''} disabled={busy} onChange={event => { setVariables(previous => ({ ...previous, [key]: event.target.value })); requestId.current = null; }}/>
        </label>)}
        <p>{optedIn} of {contacts.length} reachable contacts opted in.</p>
        <button disabled={busy || !selectedTemplate || !optedIn}>{busy ? 'Working…' : 'Launch campaign'}</button>
      </form>
      <details className="whatsapp-consent">
        <summary>Manage marketing consent</summary>
        <p>Record consent only after the contact agrees to receive WhatsApp marketing.</p>
        <input type="search" aria-label="Search campaign contacts" placeholder="Search by name or phone" value={search} onChange={event => setSearch(event.target.value)}/>
        <ul>{visible.map(contact => <li key={contact.id}>
          <div><strong>{contact.name}</strong><small>+{contact.phone}</small></div>
          <button className="secondary" disabled={busy} onClick={() => setConsent(contact)}>{contact.optedIn ? 'Record opt-out' : 'Record opt-in'}</button>
        </li>)}</ul>
        {!visible.length && <p>No matching contacts.</p>}
      </details>
      {campaigns.length > 0 && <div className="whatsapp-consent">
        <h3>Recent campaigns</h3>
        <ul>{campaigns.map(campaign => <li key={campaign.id}>
          <div><strong>{campaign.template_name}</strong><small>{audienceName(campaign.audience)} · {formatDate(campaign.created_at)} · {campaign.pending} awaiting dispatch</small></div>
          {campaign.pending > 0 && <button className="secondary" disabled={busy} onClick={() => run(() => dispatch(campaign.id))}>Resume dispatch</button>}
        </li>)}</ul>
      </div>}
    </section>
  </div>;
}
