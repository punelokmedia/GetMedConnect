import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAdminRouter, createAdminStore } from '../src/admin.js';

test('admin access, doctor assignment, and completed appointment conversions', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gmc-admin-'));
  const store = createAdminStore(join(directory, 'records.json'));
  const app = express();
  const notifications = [];
  app.use(express.json());
  app.use('/api/admin', createAdminRouter({ store, token: 'test-token', notifyAppointment: async payload => {
    assert.ok((await store.read()).appointments.some(row => row.id === payload.appointment.id));
    notifications.push(payload);
    return { patient: { status: 'accepted' }, doctor: { status: 'failed' } };
  } }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;
  const request = async (path, body, method = 'POST') => {
    const response = await fetch(`${base}${path}`, { method, headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json() };
  };
  try {
    assert.equal((await fetch(`${base}/records`)).status, 401);
    const lead = await request('/leads', { name: 'Test Patient', phone: '9876543210', specialty: 'Dental', city: 'Pune' });
    assert.equal(lead.status, 201);
    const doctor = await request('/doctors', { name: 'Test Doctor', email: 'doctor@example.com', phone: '9876543211', specialty: 'Dental', city: 'Pune', registrationNumber: 'TEST-123' });
    assert.equal(doctor.status, 201);
    const duplicate = await request('/doctors', { ...doctor.data, email: 'different@example.com', phone: '9876543212' });
    assert.equal(duplicate.status, 400);
    for (const registrationNumber of ['NA', 'na', ' NA ']) {
      const unknown = await request('/doctors', { ...doctor.data, registrationNumber });
      assert.equal(unknown.status, 201);
      assert.equal((await request('/doctors/' + unknown.data.id, undefined, 'DELETE')).status, 200);
    }
    const booking = { leadId: lead.data.id, doctorId: doctor.data.id, scheduledAt: '2027-01-15T09:00:00.000Z' };
    assert.equal((await request('/appointments', booking)).status, 400);
    await request(`/doctors/${doctor.data.id}`, { status: 'Active' }, 'PATCH');
    const appointment = await request('/appointments', booking);
    assert.equal(appointment.status, 201);
    assert.equal(appointment.data.whatsapp.patient.status, 'accepted');
    assert.equal(appointment.data.whatsapp.doctor.status, 'failed');
    assert.equal(notifications[0].patient.phone, '9876543210');
    assert.equal(notifications[0].doctor.phone, '9876543211');
    assert.equal((await request('/appointments', booking)).status, 400);
    assert.equal((await request(`/appointments/${appointment.data.id}`, { outcome: 'Converted' }, 'PATCH')).status, 400);
    assert.equal((await request(`/appointments/${appointment.data.id}`, { status: 'Completed', outcome: 'Converted' }, 'PATCH')).status, 200);
    assert.equal(notifications.length, 2);
    assert.equal(notifications[1].event, 'status');
    assert.equal(notifications[1].appointment.status, 'Completed');
    const pending = await request('/appointments', { leadId: lead.data.id, doctorId: doctor.data.id, location: 'Sunrise Clinic' });
    assert.equal(pending.status, 201);
    assert.equal(pending.data.scheduledAt, null);
    const anotherPending = await request('/appointments', { leadId: lead.data.id, doctorId: doctor.data.id, scheduledAt: null });
    assert.equal(anotherPending.status, 201);
    const scheduled = await request('/appointments/' + pending.data.id, { scheduledAt: booking.scheduledAt }, 'PATCH');
    assert.equal(scheduled.status, 200);
    assert.equal(scheduled.data.location, 'Sunrise Clinic');
    assert.equal(notifications.at(-1).appointment.scheduledAt, booking.scheduledAt);
    assert.equal((await request('/appointments/' + pending.data.id, undefined, 'DELETE')).status, 200);
    assert.equal((await request('/appointments/' + anotherPending.data.id, undefined, 'DELETE')).status, 200);
    const editedLead = await request('/leads/' + lead.data.id, { name: 'Updated Patient', source: 'Referral' }, 'PATCH');
    const followUpAt = '2027-01-20T09:00:00.000Z';
    assert.equal((await request('/lead-sheet/rows', [{ id: lead.data.id, changes: { feedback: 'Call in the morning', followUpAt } }], 'PATCH')).status, 200);
    const sheetLead = (await request('/records', undefined, 'GET')).data.leads.find(row => row.id === lead.data.id);
    assert.equal(sheetLead.source, 'Referral');
    assert.equal(sheetLead.feedback, 'Call in the morning');
    assert.equal(sheetLead.followUpAt, followUpAt);
    assert.equal((await request('/lead-sheet/rows', [
      { id: lead.data.id, changes: { source: 'Bulk edit' } },
      { id: '00000000-0000-4000-8000-000000000000', changes: { source: 'Missing row' } },
    ], 'PATCH')).status, 404);
    assert.equal((await request('/records', undefined, 'GET')).data.leads.find(row => row.id === lead.data.id).source, 'Referral');
    assert.equal(editedLead.data.name, 'Updated Patient');
    assert.equal(editedLead.data.phone, '9876543210');
    const editedDoctor = await request('/doctors/' + doctor.data.id, { city: 'Mumbai', email: 'updated@example.com' }, 'PATCH');
    assert.equal(editedDoctor.data.city, 'Mumbai');
    assert.equal(editedDoctor.data.registrationNumber, 'TEST-123');
    assert.equal((await request('/leads/' + lead.data.id, { phone: 'invalid' }, 'PATCH')).status, 400);
    assert.equal((await request('/doctors/' + doctor.data.id, undefined, 'DELETE')).status, 409);
    assert.equal((await request('/leads/' + lead.data.id, undefined, 'DELETE')).status, 409);
    assert.equal((await fetch(base + '/doctors/' + doctor.data.id, { method: 'DELETE' })).status, 401);
    const restored = await createAdminStore(join(directory, 'records.json')).read();
    assert.equal(restored.appointments[0].outcome, 'Converted');
    assert.equal((await request('/lead-sheet/rows', { count: 1 })).status, 201);
    const unbooked = (await store.read()).leads.find(row => row.name === '');
    assert.equal((await request('/lead-sheet/rows', { ids: [lead.data.id, unbooked.id] }, 'DELETE')).status, 409);
    assert.ok((await store.read()).leads.some(row => row.id === unbooked.id));
    assert.equal((await request('/lead-sheet/rows', { ids: [unbooked.id] }, 'DELETE')).status, 200);
    assert.equal((await request('/records', undefined, 'GET')).data.doctors.length, 1);
    assert.equal((await request('/appointments/' + appointment.data.id, undefined, 'DELETE')).status, 200);
    assert.equal((await request('/leads/' + lead.data.id, undefined, 'DELETE')).status, 200);
    assert.equal((await request('/leads/' + lead.data.id, undefined, 'DELETE')).status, 404);
    assert.equal((await request('/lead-sheet/rows', { count: 2 })).status, 201);
    const blanks = (await request('/records', undefined, 'GET')).data.leads;
    assert.equal(blanks.length, 2);
    assert.ok(blanks.every(row => row.name === '' && row.phone === ''));
    assert.equal((await request('/appointments', { ...booking, leadId: blanks[0].id })).status, 400);
    assert.equal((await request('/doctors/' + doctor.data.id, undefined, 'DELETE')).status, 200);
    assert.equal((await request('/lead-sheet/rows', [{ id: blanks[0].id, changes: { name: 'Draft lead', sheetValues: { extra1: 'Call back' } } }], 'PATCH')).status, 200);
    assert.deepEqual((await store.read()).leads[0].sheetValues, { extra1: 'Call back' });
    const bulkDelete = await request('/lead-sheet/rows', { ids: blanks.map(row => row.id) }, 'DELETE');
    assert.equal(bulkDelete.status, 200);
    assert.equal(bulkDelete.data.deleted, 2);
    assert.deepEqual(await createAdminStore(join(directory, 'records.json')).read(), { leads: [], doctors: [], appointments: [] });
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
