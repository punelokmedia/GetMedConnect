import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWhatsAppNotifier, createWhatsAppProvider, normalizeWhatsAppPhone } from '../src/whatsapp.js';

const env = { TWILIO_ACCOUNT_SID: 'AC' + 'a'.repeat(32), TWILIO_AUTH_TOKEN: 'secret', TWILIO_WHATSAPP_FROM: 'whatsapp:+15558810348', WHATSAPP_PATIENT_TEMPLATE: 'HX' + 'b'.repeat(32), WHATSAPP_DOCTOR_TEMPLATE: 'HX' + 'c'.repeat(32) };
const payload = { appointment: { id: 'booking', scheduledAt: '2027-01-15T09:00:00Z' }, patient: { name: 'Patient', phone: '9876543210' }, doctor: { name: 'Doctor', phone: '+919876543211' } };

test('phone normalization requires international numbers outside India', () => {
  assert.equal(normalizeWhatsAppPhone('98765 43210'), '919876543210');
  assert.equal(normalizeWhatsAppPhone('+1 (415) 523-8886'), '14155238886');
  assert.throws(() => normalizeWhatsAppPhone('1234567890'));
});

test('sends separate templates and isolates provider failures', async () => {
  const calls = [];
  const notify = createWhatsAppNotifier({ env, fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return options.body.get('ContentSid') === env.WHATSAPP_PATIENT_TEMPLATE ? { ok: true, json: async () => ({ sid: 'SMpatient', status: 'queued' }) } : { ok: false };
  } });
  const result = await notify(payload);
  assert.equal(result.patient.status, 'accepted');
  assert.equal(result.doctor.status, 'failed');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://api.twilio.com/2010-04-01/Accounts/' + env.TWILIO_ACCOUNT_SID + '/Messages.json');
  assert.equal(calls[0].options.headers.Authorization, 'Basic ' + Buffer.from(env.TWILIO_ACCOUNT_SID + ':secret').toString('base64'));
  assert.equal(calls[0].options.body.get('To'), 'whatsapp:+919876543210');
  assert.equal(calls[0].options.body.get('From'), env.TWILIO_WHATSAPP_FROM);
  const variables = JSON.parse(calls[0].options.body.get('ContentVariables'));
  assert.match(variables[1], /2:30 pm IST/i);
  assert.equal(variables[2], 'booking');
});

test('missing config does not call provider; invalid patient does not block doctor', async () => {
  const disabled = createWhatsAppNotifier({ env: {}, fetchImpl: () => assert.fail('unexpected request') });
  assert.equal((await disabled(payload)).patient.status, 'not_configured');
  let count = 0;
  const notify = createWhatsAppNotifier({ env, fetchImpl: async () => { count++; return { ok: true, json: async () => ({ sid: 'SMdoctor', status: 'queued' }) }; } });
  const result = await notify({ ...payload, patient: { ...payload.patient, phone: 'bad' } });
  assert.equal(result.patient.reason, 'invalid_phone');
  assert.equal(result.doctor.status, 'accepted');
  assert.equal(count, 1);
});

test('reference-free patient booking sends only the date to the replacement template', async () => {
  const template = 'HX' + 'd'.repeat(32);
  const calls = [];
  const provider = { send: async (...args) => { calls.push(args); return { status: 'accepted' }; } };
  const notify = createWhatsAppNotifier({ env: { ...env, WHATSAPP_PATIENT_BOOKING_NO_REFERENCE_TEMPLATE: template }, provider });
  await notify(payload);
  assert.equal(calls[0][1], template);
  assert.deepEqual(Object.keys(calls[0][2]), ['1']);
  assert.equal(calls[1][2][2], payload.appointment.id);
});

test('booking SMS reuses the text templates with SMS addresses and per-recipient results', async () => {
  const patientTemplate = 'HX' + 'd'.repeat(32);
  const service = 'MG' + 'a'.repeat(32);
  const sms = [];
  const notify = createWhatsAppNotifier({
    env: { ...env, TWILIO_SMS_MESSAGING_SERVICE_SID: service, SMS_PATIENT_BOOKING_TEMPLATE: patientTemplate },
    fetchImpl: async (_url, { body }) => {
      if (body.has('MessagingServiceSid')) sms.push(body);
      return { ok: true, json: async () => ({ sid: 'SMmessage', status: 'queued' }) };
    },
  });
  const result = await notify(payload);
  assert.deepEqual(sms.map(body => body.get('To')), ['+919876543210', '+919876543211']);
  assert.deepEqual(sms.map(body => body.get('ContentSid')), [patientTemplate, env.WHATSAPP_DOCTOR_TEMPLATE]);
  assert.ok(sms.every(body => body.get('MessagingServiceSid') === service && !body.has('From')));
  assert.deepEqual(Object.keys(JSON.parse(sms[0].get('ContentVariables'))), ['1']);
  assert.equal(JSON.parse(sms[1].get('ContentVariables'))[2], payload.appointment.id);
  assert.equal(result.sms.patient.status, 'accepted');
  assert.equal(result.sms.doctor.status, 'accepted');
  await notify({ ...payload, event: 'status' });
  assert.equal(sms.length, 2);
});

test('booking SMS sends the location to the patient and the patient name to the doctor', async () => {
  const calls = [];
  const patientTemplate = 'HX' + 'd'.repeat(32);
  const doctorTemplate = 'HX' + 'e'.repeat(32);
  const provider = {
    send: async () => ({ status: 'accepted' }),
    sendSms: async (...args) => { calls.push(args); return { status: 'accepted' }; },
  };
  const notify = createWhatsAppNotifier({
    env: { ...env, SMS_PATIENT_BOOKING_LOCATION_TEMPLATE: patientTemplate, SMS_DOCTOR_BOOKING_TEMPLATE: doctorTemplate },
    provider,
  });
  const result = await notify({ ...payload, appointment: { ...payload.appointment, location: 'Clinic A\nSecond floor', notes: 'Internal note' } });
  assert.equal(result.sms.patient.status, 'accepted');
  assert.equal(result.sms.doctor.status, 'accepted');
  const when = calls[0][2][1];
  assert.match(when, /2:30 pm IST/i);
  assert.deepEqual(calls, [
    [payload.patient.phone, patientTemplate, { 1: when, 2: 'Clinic A Second floor', 3: 'Patient', 4: 'Doctor' }],
    [payload.doctor.phone, doctorTemplate, { 1: when, 2: 'Patient' }],
  ]);
  calls.length = 0;
  await notify({ ...payload, appointment: { ...payload.appointment, scheduledAt: null, location: 'Clinic A' } });
  assert.equal(calls[0][2][1], 'a date and time to be confirmed');
  assert.equal(calls[1][2][1], 'a date and time to be confirmed');
});

test('SMS delivery can be checked with an SMS-only sender configuration', async () => {
  const sid = 'SM' + 'e'.repeat(32);
  const provider = createWhatsAppProvider({
    env: { ...env, TWILIO_WHATSAPP_FROM: '', TWILIO_SMS_MESSAGING_SERVICE_SID: 'MG' + 'a'.repeat(32) },
    fetchImpl: async url => {
      assert.ok(url.endsWith(`/Messages/${sid}.json`));
      return { ok: true, json: async () => ({ status: 'undelivered', error_code: 30007 }) };
    },
  });
  assert.deepEqual(await provider.status(sid), { status: 'undelivered', errorCode: 30007 });
});

test('campaign picker only accepts approved marketing templates from Twilio', async () => {
  const makeTemplate = (category, status) => ({
    sid: 'HX' + 'a'.repeat(32), friendly_name: category, approval_requests: { category, status },
    variables: {}, types: { 'twilio/text': { body: 'Hello {{1}}' } },
  });
  const provider = createWhatsAppProvider({ env, fetchImpl: async () => ({
    ok: true,
    json: async () => ({ contents: [makeTemplate('UTILITY', 'approved'), makeTemplate('MARKETING', 'pending'), makeTemplate('MARKETING', 'approved')] }),
  }) });
  assert.deepEqual(await provider.marketingTemplates(), [
    { sid: 'HX' + 'a'.repeat(32), name: 'MARKETING', body: 'Hello {{1}}', variables: ['1'] },
  ]);
});
