import { apiFetch } from './api.js';
import React, { useCallback, useEffect, useState } from 'react';
import { createRealtimeClient } from '@neon/realtime/client';
import { RealtimeProvider, useLiveQuery } from '@neon/realtime-react';

const collections = ['leads', 'doctors', 'appointments'];
const refreshInterval = 5000;

async function fetchQuery(token, collection, signal) {
  const response = await apiFetch(`/api/admin/live/${collection}`, { signal, headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error('Live feed unavailable.');
  return response.json();
}
function LiveCollection({ token, collection, sealedQuery, onRows, onStatus }) {
  const refreshQuery = useCallback(async () => (await fetchQuery(token, collection)).sealedQuery, [token, collection]);
  const { data, status } = useLiveQuery(sealedQuery, { refreshQuery });
  useEffect(() => {
    if (data !== undefined) onRows(previous => ({ ...previous, [collection]: data.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]))) }));
  }, [data, collection, onRows]);
  useEffect(() => { onStatus(previous => ({ ...previous, [collection]: status })); }, [status, collection, onStatus]);
  return null;
}
export function AdminLiveSync({ token, onRows }) {
  const [connection, setConnection] = useState(null);
  const [states, setStates] = useState({});
  const [refreshStatus, setRefreshStatus] = useState('Starting automatic updates…');
  useEffect(() => {
    const controller = new AbortController();
    let client;
    Promise.all(collections.map(async collection => ({ collection, ...await fetchQuery(token, collection, controller.signal) })))
      .then(queries => {
        if (controller.signal.aborted) return;
        client = createRealtimeClient({ url: queries[0].url });
        setConnection({ client, queries });
      }).catch(() => {
        // The records endpoint supplies automatic updates when the live feed is unavailable.
      });
    return () => { controller.abort(); client?.close(); };
  }, [token]);
  const live = collections.every(collection => states[collection] === 'live');
  useEffect(() => {
    if (live) return;
    const controller = new AbortController();
    let timer;
    async function refreshRecords() {
      try {
        const response = await apiFetch('/api/admin/records', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (response.status === 401 || response.status === 403) {
          if (!controller.signal.aborted) setRefreshStatus('Session expired. Sign in again to resume updates.');
          return;
        }
        if (!response.ok) throw new Error('Records unavailable.');
        const rows = await response.json();
        if (!controller.signal.aborted) {
          onRows(rows);
          setRefreshStatus('● Automatic updates on');
        }
      } catch {
        if (!controller.signal.aborted) setRefreshStatus('Reconnecting automatic updates…');
      }
      if (!controller.signal.aborted) timer = setTimeout(refreshRecords, refreshInterval);
    }
    timer = setTimeout(refreshRecords, refreshInterval);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [live, token, onRows]);
  const status = live ? '● Live updates connected' : refreshStatus;
  return <div className="live-status" role="status">{status}{connection && <RealtimeProvider client={connection.client}>{connection.queries.map(({ collection, sealedQuery }) => <LiveCollection key={collection} token={token} collection={collection} sealedQuery={sealedQuery} onRows={onRows} onStatus={setStates}/>)}</RealtimeProvider>}</div>;
}
