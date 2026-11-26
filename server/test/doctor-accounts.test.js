import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { createAdminRouter } from '../src/admin.js';
import { createDoctorAccountService, createDoctorPortalRouter } from '../src/doctor-accounts.js';
import { createTwilioVerify } from '../src/twilio-verify.js';

test('admin provisions doctor logins, requires password replacement, enforces ownership, and revokes disabled access', async () => {
  const doctorA = { id: randomUUID(), name: 'Doctor A', email: 'a@example.invalid', phone: '9876543210' };
  const doctorB = { id: randomUUID(), name: 'Doctor B', email: '', phone: '9876543212' };
  const rows = [];
  const appointments = [{ id: randomUUID(), doctorId: doctorA.id, status: 'Scheduled', outcome: 'Pending' }, { id: randomUUID(), doctorId: doctorB.id, status: 'Scheduled', outcome: 'Pending' }];
  const users = new Map();
  let revocations = 0;
  let phoneIdentity = null;
  const accounts = {
    list: async () => rows,
    doctor: async id => [doctorA, doctorB].find(row => row.id === id),
    getByDoctor: async id => rows.find(row => row.doctorId === id),
    getByUid: async uid => rows.find(row => row.firebaseUid === uid),
    create: async data => rows.push({ ...data, loginEnabled: false, mustChangePassword: true, credentialsIssuedAt: new Date(0) }),
    setEnabled: async (id, enabled) => { rows.find(row => row.doctorId === id).loginEnabled = enabled; },
    requirePasswordChange: async id => { rows.find(row => row.doctorId === id).mustChangePassword = true; },
    passwordChanged: async id => { rows.find(row => row.doctorId === id).mustChangePassword = false; },
    appointments: async id => appointments.filter(row => row.doctorId === id),
    updateAppointment: async (doctorId, id, change) => { const row = appointments.find(row => row.doctorId === doctorId && row.id === id); if (row) Object.assign(row, change); return row; },
    updateOutcome: async (doctorId, id, outcome) => {
      const row = appointments.find(row => row.doctorId === doctorId && row.id === id);
      if (!row) return;
      if (outcome !== 'Pending' && row.status !== 'Completed') throw Object.assign(new Error(), { code: '23514' });
      row.outcome = outcome;
      return row;
    },
    saveFeedback: async (doctorId, id, feedback) => {
      const row = appointments.find(row => row.doctorId === doctorId && row.id === id);
      if (!row) return;
      row.feedback = feedback;
      return { feedback };
    },
  };
  const auth = {
    getUserByPhoneNumber: async phone => {
      const user = [...users.values()].find(row => row.phoneNumber === phone);
      if (!user) throw Object.assign(new Error(), { code: 'auth/user-not-found' });
      return user;
    },
    createCustomToken: async (uid, claims) => {
      phoneIdentity = { firebase: { sign_in_provider: 'custom' }, ...claims };
      return uid;
    },
    createUser: async data => { users.set(data.uid, { ...data }); return { uid: data.uid }; },
    updateUser: async (uid, change) => Object.assign(users.get(uid), change),
    deleteUser: async uid => users.delete(uid),
    revokeRefreshTokens: async () => { revocations++; },
    verifyIdToken: async (token, checkRevoked) => {
      assert.equal(checkRevoked, true);
      if (!users.has(token) || users.get(token).disabled) throw new Error('Unauthorized');
      return { ...(phoneIdentity || {}), uid: token, auth_time: Math.floor(Date.now() / 1000) };
    },
  };
  const emails = [];
  const notifyEmail = async payload => { emails.push(payload); if (payload.event === 'reset') throw new Error('provider failure'); return { status: 'accepted' }; };
  const app = express();
  app.use(express.json());
  const records = { doctors: [doctorA, doctorB], appointments };
  const store = { read: async () => records, update: async change => change(records) };
  app.use('/api/admin', createAdminRouter({ store, token: 'admin-test', accountService: createDoctorAccountService({ accounts, auth, notifyEmail }) }));
  app.use('/api/doctor', createDoctorPortalRouter({ accounts, auth, notifyEmail }));
  const twilioCalls = [];
  const smsVerify = createTwilioVerify({
    env: {
      TWILIO_ACCOUNT_SID: 'AC' + '1'.repeat(32),
      TWILIO_AUTH_TOKEN: 'test-token',
      TWILIO_VERIFY_SERVICE_SID: 'VA' + '2'.repeat(32),
    },
    fetchImpl: async (url, { body }) => {
      const path = new URL(url).pathname.split('/').at(-1);
      twilioCalls.push({ path, body: Object.fromEntries(body || []) });
      if (path === 'VerificationCheck') {
        return Response.json({ status: body.get('Code') === '0123' ? 'approved' : 'pending', channel: 'sms', to: body.get('To') });
      }
      return Response.json({ code_length: 4 });
    },
  });
  app.use('/api/doctor-sms', createDoctorPortalRouter({ accounts, auth, smsVerify }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, token, body, method = 'GET') {
    const response = await fetch(`${base}${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json() };
  }
  try {
    const route = `/api/admin/doctors/${doctorA.id}/account`;
    assert.equal((await request(route, 'wrong', {}, 'POST')).status, 401);
    assert.equal((await request('/api/admin/doctors/bad-id/account', 'admin-test', {}, 'POST')).status, 400);
    const created = await request(route, 'admin-test', {}, 'POST');
    assert.equal(created.status, 201);
    assert.equal(created.data.email, doctorA.email);
    assert.equal(emails[0].email, doctorA.email);
    assert.equal(emails[0].temporaryPassword, created.data.temporaryPassword);
    assert.equal(created.data.emailNotification.status, 'accepted');
    assert.ok(created.data.temporaryPassword.length > 20);
    assert.equal((await request(route, 'admin-test', {}, 'POST')).status, 409);
    assert.equal(JSON.stringify(rows).includes(created.data.temporaryPassword), false);
    const uid = `gmc-doctor-${doctorA.id}`;
    assert.equal(users.get(uid).phoneNumber, '+919876543210');
    assert.equal((await request(`${route}/phone`, 'wrong', {}, 'POST')).status, 401);
    assert.equal((await request(`${route}/phone`, 'admin-test', {}, 'POST')).status, 200);
    phoneIdentity = { firebase: { sign_in_provider: 'phone' }, phone_number: '+919876543211' };
    assert.equal((await request('/api/doctor/me', uid)).status, 403);
    phoneIdentity.phone_number = '+919876543210';
    assert.equal((await request('/api/doctor/me', uid)).status, 200);
    assert.equal((await request('/api/doctor-sms/me', uid)).status, 401);
    const phone = doctorA.phone;
    assert.equal((await request('/api/doctor-sms/phone/start', '', { phone: '9876543211' }, 'POST')).status, 202);
    assert.equal(twilioCalls.length, 0);
    assert.equal((await request('/api/doctor-sms/phone/start', '', { phone }, 'POST')).status, 202);
    assert.deepEqual(twilioCalls.at(-1), { path: 'Verifications', body: { To: '+919876543210', Channel: 'sms' } });
    assert.equal((await request('/api/doctor-sms/phone/check', '', { phone, code: '123456' }, 'POST')).status, 400);
    assert.equal((await request('/api/doctor-sms/phone/check', '', { phone, code: '1234' }, 'POST')).status, 401);
    const smsLogin = await request('/api/doctor-sms/phone/check', '', { phone, code: '0123' }, 'POST');
    assert.equal(smsLogin.data.token, uid);
    assert.equal((await request('/api/doctor-sms/me', smsLogin.data.token)).status, 200);
    doctorA.phone = '9876543211';
    assert.equal((await request('/api/doctor-sms/me', smsLogin.data.token)).status, 403);
    const providerCalls = twilioCalls.length;
    assert.equal((await request('/api/doctor-sms/phone/start', '', { phone }, 'POST')).status, 202);
    assert.equal(twilioCalls.length, providerCalls);
    doctorA.phone = phone;
    phoneIdentity = null;
    assert.equal((await request('/api/doctor/me', 'unregistered-user')).status, 401);
    users.set('self-created-account', {});
    assert.equal((await request('/api/doctor/me', 'self-created-account')).status, 403);
    assert.equal((await request('/api/doctor/me', uid)).data.account.mustChangePassword, true);
    assert.equal((await request('/api/doctor/appointments', uid)).data.code, 'PASSWORD_CHANGE_REQUIRED');
    const short = await request('/api/doctor/password', uid, { password: 'short' }, 'POST');
    assert.equal(short.status, 400);
    assert.equal(short.data.error, 'Password must contain at least 8 characters.');
    assert.equal((await request('/api/doctor/password', uid, { password: '12345678' }, 'POST')).status, 200);
    assert.equal((await request('/api/doctor/password', uid, { password: 'Replacement-password-123!' }, 'POST')).status, 200);
    const own = await request(`/api/doctor/appointments?doctorId=${doctorB.id}`, uid);
    assert.equal(own.data.appointments.length, 1);
    assert.equal(own.data.appointments[0].id, appointments[0].id);
    assert.equal((await request(`/api/doctor/appointments/${appointments[1].id}`, uid, { status: 'Completed', outcome: 'Converted' }, 'PATCH')).status, 404);
    const appointmentRoute = `/api/doctor/appointments/${appointments[0].id}`;
    assert.equal((await request(appointmentRoute, uid, { outcome: 'Converted' }, 'PATCH')).status, 409);
    assert.equal((await request(`/api/doctor/appointments/${appointments[0].id}`, uid, { status: 'Completed', outcome: 'Converted' }, 'PATCH')).status, 200);
    assert.equal((await request(appointmentRoute, uid, { outcome: 'Pending' }, 'PATCH')).data.appointment.outcome, 'Pending');
    assert.equal((await request(appointmentRoute, uid, { outcome: 'Converted' }, 'PATCH')).data.appointment.status, 'Completed');
    assert.equal((await request(`${appointmentRoute}/feedback`, uid, { feedback: ' Follow-up arranged. ' }, 'PUT')).data.feedback, 'Follow-up arranged.');
    assert.equal((await request(`${appointmentRoute}/feedback`, uid, { feedback: '   ' }, 'PUT')).status, 400);
    assert.equal((await request(`/api/doctor/appointments/${appointments[1].id}/feedback`, uid, { feedback: 'Test' }, 'PUT')).status, 404);
    const refreshed = (await request('/api/doctor/appointments', uid)).data.appointments[0];
    assert.equal(refreshed.outcome, 'Converted');
    assert.equal(refreshed.feedback, 'Follow-up arranged.');
    const reset = await request(`${route}/reset`, 'admin-test', {}, 'POST');
    assert.equal(reset.status, 200);
    assert.equal(reset.data.emailNotification.status, 'failed');
    assert.equal(emails.at(-1).email, doctorA.email);
    assert.equal((await request('/api/doctor/appointments', uid)).status, 403);
    assert.equal((await request(route, 'admin-test', { enabled: false }, 'PATCH')).status, 200);
    assert.equal((await request('/api/doctor/me', uid)).status, 401);
    assert.equal((await request('/api/doctor-sms/phone/start', '', { phone }, 'POST')).status, 202);
    assert.equal(twilioCalls.length, providerCalls);
    assert.equal((await request(route, 'admin-test', { enabled: true }, 'PATCH')).status, 200);
    const summary = await request('/api/admin/doctor-accounts', 'admin-test');
    assert.equal(summary.data.accounts[0].firebaseUid, undefined);
    assert.equal(summary.data.accounts[0].loginEnabled, true);
    assert.ok(revocations >= 3);
    rows[0].credentialsIssuedAt = new Date(Date.now() + 10000);
    assert.equal((await request('/api/doctor/me', uid)).status, 401);
    const doctorRoute = `/api/admin/doctors/${doctorA.id}`;
    assert.equal((await request(doctorRoute, 'admin-test', undefined, 'DELETE')).status, 409);
    assert.equal(users.has(uid), true);
    appointments.shift();
    const deleteUser = auth.deleteUser;
    auth.deleteUser = async () => { throw new Error('Firebase unavailable'); };
    assert.equal((await request(doctorRoute, 'admin-test', undefined, 'DELETE')).status, 503);
    assert.equal(records.doctors.includes(doctorA), true);
    assert.equal(users.has(uid), true);
    auth.deleteUser = deleteUser;
    assert.equal((await request(doctorRoute, 'admin-test', undefined, 'DELETE')).status, 200);
    assert.equal(records.doctors.includes(doctorA), false);
    assert.equal(users.has(uid), false);
    assert.equal(users.has('self-created-account'), true);
    const mobileRoute = `/api/admin/doctors/${doctorB.id}/account`;
    const mobileAccount = await request(mobileRoute, 'admin-test', { phoneOnly: true }, 'POST');
    assert.equal(mobileAccount.status, 201);
    assert.deepEqual(mobileAccount.data, { success: true });
    const mobileUser = users.get(`gmc-doctor-${doctorB.id}`);
    assert.equal(mobileUser.email, undefined);
    assert.equal(mobileUser.password, undefined);
    await request('/api/doctor-sms/phone/start', '', { phone: doctorB.phone }, 'POST');
    const mobileLogin = await request('/api/doctor-sms/phone/check', '', { phone: doctorB.phone, code: '0123' }, 'POST');
    assert.equal(mobileLogin.status, 200);
    const mobileProfile = await request('/api/doctor-sms/me', mobileLogin.data.token);
    assert.equal(mobileProfile.data.account.loginEmail, null);
    assert.equal(mobileProfile.data.account.mustChangePassword, false);
    const mobileAppointments = await request('/api/doctor-sms/appointments', mobileLogin.data.token);
    assert.equal(mobileAppointments.status, 200);
    assert.equal(mobileAppointments.data.appointments[0].doctorId, doctorB.id);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
