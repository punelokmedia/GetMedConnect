import express from 'express';
import rateLimit from 'express-rate-limit';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { doctorAccountAdminRouter } from './doctor-accounts.js';

import { profileSchema, profileFailure } from './doctor-profiles.js';

const text = z.string().trim().min(1).max(200);
const phone = z.string().trim().regex(/^\+?[\d ()-]{7,20}$/);
const leadSchema = z.object({ name: text, phone, specialty: text, city: text, source: text.default('Admin'), status: z.enum(['New', 'Contacted', 'Qualified', 'Closed']).default('New'), feedback: z.string().trim().max(1000).optional() });
export const doctorSchema = z.object({ name: text, email: z.union([z.email(), z.literal('')]).default(''), phone, specialty: text, city: text, registrationNumber: text, status: z.enum(['Pending', 'Active', 'Inactive']).default('Pending') });
const appointmentSchema = z.object({ leadId: text, doctorId: text, scheduledAt: z.iso.datetime({ offset: true }), status: z.enum(['Scheduled', 'Confirmed', 'Completed', 'Cancelled', 'No-show']).default('Scheduled'), outcome: z.enum(['Pending', 'Converted', 'Not converted']).default('Pending'), notes: z.string().trim().max(1000).default('') });

export function createAdminStore(path) {
  let queue = Promise.resolve();
  async function read() {
    try { return JSON.parse(await readFile(path, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return { leads: [], doctors: [], appointments: [] }; throw error; }
  }
  return {
    read,
    update(change) {
      const result = queue.then(async () => {
        const data = await read();
        const value = await change(data);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(`${path}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
        await rename(`${path}.tmp`, path);
        return value;
      });
      queue = result.catch(() => {});
      return result;
    },
  };
}

export function createAdminRouter({ store, token, live = null, accountService = null, profiles = null, notifyAppointment = null }) {
  const router = express.Router();
  router.use(rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }));
  router.use((req, res, next) => {
    if (!token) return res.status(503).json({ error: 'Set ADMIN_API_TOKEN on the server to enable admin access.' });
    const actual = Buffer.from(req.get('authorization') || '');
    const expected = Buffer.from(`Bearer ${token}`);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return res.status(401).json({ error: 'Invalid admin access token.' });
    next();
  });
  if (accountService) router.use(doctorAccountAdminRouter(accountService));
  router.get('/doctors/:id/profile', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!profiles) return res.status(503).json({ error: 'Doctor profile database is not configured.' });
    if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid doctor ID.' });
    const doctor = await profiles.get(req.params.id);
    if (!doctor) return res.status(404).json({ error: 'Doctor not found.' });
    res.json({ doctor });
  });
  router.put('/doctors/:id/profile', async (req, res) => {
    if (!profiles) return res.status(503).json({ error: 'Doctor profile database is not configured.' });
    const parsed = profileSchema.safeParse(req.body);
    if (!z.uuid().safeParse(req.params.id).success || !parsed.success) return res.status(400).json({ error: 'Check your profile fields.' });
    try {
      const doctor = await profiles.update(req.params.id, parsed.data);
      if (!doctor) return res.status(404).json({ error: 'Doctor not found.' });
      res.json({ doctor });
    } catch (error) { profileFailure(error, res); }
  });
  router.get('/records', async (_req, res) => { res.set('Cache-Control', 'no-store'); res.json(await store.read()); });
  router.get('/live/:collection', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!live) return res.status(503).json({ error: 'Neon Realtime is not configured.' });
    const sealedQuery = await live.seal(req.params.collection);
    if (!sealedQuery) return res.status(404).json({ error: 'Unknown collection.' });
    res.json({ url: live.url, sealedQuery });
  });
  for (const [collection, schema] of Object.entries({ leads: leadSchema, doctors: doctorSchema, appointments: appointmentSchema })) {
    for (const method of ['post', 'patch']) router[method](`/${collection}${method === 'patch' ? '/:id' : ''}`, async (req, res) => {
      const parsed = (method === 'patch' ? schema.partial() : schema).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Check the record fields.', fields: parsed.error.flatten().fieldErrors });
      try {
        let notification;
        const record = await store.update(data => {
          const existing = method === 'patch' ? data[collection].find(row => row.id === req.params.id) : null;
          if (method === 'patch' && !existing) throw Object.assign(new Error('Record not found.'), { status: 404 });
          const record = { ...(existing || { id: randomUUID(), createdAt: new Date().toISOString() }), ...parsed.data, updatedAt: new Date().toISOString() };
          if (collection === 'leads') record.feedback ??= '';
          if (collection === 'doctors' && record.registrationNumber.toLowerCase() !== 'na' && data.doctors.some(row => row.id !== record.id && row.registrationNumber.toLowerCase() === record.registrationNumber.toLowerCase())) throw new Error('This registration number is already registered.');
          if (collection === 'appointments') {
            const doctor = data.doctors.find(row => row.id === record.doctorId);
            if (!doctor || !data.leads.some(row => row.id === record.leadId)) throw new Error('Select an existing lead and doctor.');
            if (['Scheduled', 'Confirmed'].includes(record.status) && doctor.status !== 'Active') throw new Error('Appointments require an active doctor.');
            if (record.outcome !== 'Pending' && record.status !== 'Completed') throw new Error('Complete the appointment before recording conversion.');
            if (['Scheduled', 'Confirmed'].includes(record.status) && data.appointments.some(row => row.id !== record.id && row.doctorId === record.doctorId && row.scheduledAt === record.scheduledAt && ['Scheduled', 'Confirmed'].includes(row.status))) throw new Error('The doctor already has an appointment at this time.');
            if (existing && existing.status !== record.status) {
              notification = { event: 'status', appointment: { ...record }, patient: { ...data.leads.find(row => row.id === record.leadId) }, doctor: { ...doctor } };
            }
            if (['Scheduled', 'Confirmed'].includes(record.status) && (!existing || !['Scheduled', 'Confirmed'].includes(existing.status) || existing.scheduledAt !== record.scheduledAt || existing.doctorId !== record.doctorId || existing.leadId !== record.leadId)) {
              notification = { appointment: { ...record }, patient: { ...data.leads.find(row => row.id === record.leadId) }, doctor: { ...doctor } };
            }
          }
          if (existing) Object.assign(existing, record); else data[collection].push(record);
          return record;
        });
        let whatsapp;
        if (notification && notifyAppointment) {
          try { whatsapp = await notifyAppointment(notification); }
          catch { whatsapp = { patient: { status: 'failed' }, doctor: { status: 'failed' } }; }
        }
        res.status(method === 'post' ? 201 : 200).json({ ...record, ...(whatsapp ? { whatsapp } : {}) });
      } catch (error) { if (error.code) throw error; res.status(error.status || 400).json({ error: error.message }); }
    });
  }
  for (const collection of ['leads', 'doctors', 'appointments']) {
    router.delete('/' + collection + '/:id', async (req, res) => {
      try {
        await store.update(async (data, client) => {
          const index = data[collection].findIndex(row => row.id === req.params.id);
          if (index < 0) throw Object.assign(new Error('Record not found.'), { status: 404 });
          const reference = collection === 'doctors' ? 'doctorId' : 'leadId';
          if (collection !== 'appointments' && data.appointments.some(row => row[reference] === req.params.id)) {
            throw Object.assign(new Error('Delete linked appointments before deleting this record.'), { status: 409 });
          }
          if (collection === 'doctors' && accountService) {
            await accountService.deleteFirebaseLogin(req.params.id, client);
          }
          data[collection].splice(index, 1);
        });
        res.json({ deleted: true });
      } catch (error) {
        if (error.code) throw error;
        res.status(error.status || 400).json({ error: error.message });
      }
    });
  }
  router.use((error, req, res, _next) => {
    const code = error.code ?? error.cause?.code;
    console.error('Admin storage request failed', {
      method: req.method,
      route: req.route?.path,
      code: typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code) ? code : 'UNKNOWN',
    });
    res.status(500).json({ error: 'Admin storage is unavailable.' });
  });
  return router;
}
