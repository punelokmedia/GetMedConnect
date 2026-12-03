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
const leadSchema = z.object({
  name: text, phone, specialty: text, city: text, source: text.optional(),
  status: z.enum(['New', 'Contacted', 'Qualified', 'Closed']).optional(),
  feedback: z.string().trim().max(1000).optional(),
  followUpAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export const doctorSchema = z.object({ name: text, email: z.union([z.email(), z.literal('')]).default(''), phone, specialty: text, city: text, registrationNumber: text, status: z.enum(['Pending', 'Active', 'Inactive']).default('Pending') });
const appointmentSchema = z.object({ location: z.string().trim().max(200), leadId: text, doctorId: text, scheduledAt: z.iso.datetime({ offset: true }).nullable(), status: z.enum(['Scheduled', 'Confirmed', 'Completed', 'Cancelled', 'No-show']), outcome: z.enum(['Pending', 'Converted', 'Not converted']), notes: z.string().trim().max(1000) });
const newAppointmentSchema = appointmentSchema.extend({
  location: appointmentSchema.shape.location.default(''),
  scheduledAt: appointmentSchema.shape.scheduledAt.default(null),
  status: appointmentSchema.shape.status.default('Scheduled'),
  outcome: appointmentSchema.shape.outcome.default('Pending'),
  notes: appointmentSchema.shape.notes.default(''),
});
const leadComplete = lead => Boolean(lead?.name && lead.phone && lead.specialty && lead.city);
const sheetValueKey = /^extra\d+$/;
const sheetChanges = leadSchema.extend({
  name: z.union([text, z.literal('')]),
  phone: z.union([phone, z.literal('')]),
  specialty: z.union([text, z.literal('')]),
  city: z.union([text, z.literal('')]),
  sheetValues: z.record(z.string().regex(sheetValueKey), z.string().trim().max(1000)),
}).partial().strict();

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

export function createAdminRouter({ store, token, live = null, accountService = null, profiles = null, notifyAppointment = null, whatsapp = null }) {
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
  if (whatsapp) router.use('/whatsapp', whatsapp);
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
  router.get('/lead-sheet/colors', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await store.readLeadSheetColors());
  });
  router.get('/lead-sheet/columns', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await store.readLeadSheetColumns());
  });
  router.post('/lead-sheet/columns', async (req, res) => {
    const parsed = z.object({ count: z.number().int().min(1).max(50) }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter between 1 and 50 columns.' });
    await store.addLeadSheetColumns(parsed.data.count);
    res.status(201).json(await store.readLeadSheetColumns());
  });
  router.post('/lead-sheet/rows', async (req, res) => {
    const parsed = z.object({ count: z.number().int().min(1).max(100) }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter between 1 and 100 rows.' });
    const now = new Date().toISOString();
    await store.update(data => {
      for (let index = 0; index < parsed.data.count; index++) data.leads.push({
        id: randomUUID(), name: '', phone: '', specialty: '', city: '', source: 'Admin', status: 'New',
        feedback: '', followUpAt: null, sheetValues: {}, createdAt: now, updatedAt: now,
      });
    });
    res.status(201).json({ success: true });
  });
  router.patch('/lead-sheet/colors', async (req, res) => {
    const column = '(name|phone|specialty|city|source|status|feedback|followUpAt|extra\\d+)';
    const id = '[0-9a-f-]{36}';
    const key = z.string().regex(new RegExp(`^(column:${column}|row:${id}|cell:${id}:${column})$`, 'i'));
    const schema = z.record(key, z.string().regex(/^#[0-9a-f]{6}$/i).nullable());
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length > 500) return res.status(400).json({ error: 'Select up to 500 cells at a time.' });
    await store.saveLeadSheetColors(parsed.data);
    res.json({ success: true });
  });
  router.patch('/lead-sheet/rows', async (req, res) => {
    const schema = z.array(z.object({ id: z.uuid(), changes: sheetChanges })).min(1).max(100);
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check pasted values and select up to 100 rows.' });
    const updated = await store.update(data => {
      const rows = new Map(data.leads.map(row => [row.id, row]));
      if (parsed.data.some(({ id }) => !rows.has(id))) return 404;
      const now = new Date().toISOString();
      const changesById = new Map();
      for (const { id, changes } of parsed.data) {
        const previous = changesById.get(id) ?? rows.get(id);
        const { sheetValues, ...fields } = changes;
        const next = { ...previous, ...fields, updatedAt: now };
        if (sheetValues) {
          next.sheetValues = { ...previous.sheetValues, ...sheetValues };
          for (const key of Object.keys(next.sheetValues)) if (!next.sheetValues[key]) delete next.sheetValues[key];
        }
        changesById.set(id, next);
      }
      const booked = new Set(data.appointments.map(row => row.leadId));
      for (const [id, row] of changesById) if (booked.has(id) && !leadComplete(row)) return 409;
      for (const [id, row] of changesById) Object.assign(rows.get(id), row);
      return 200;
    });
    if (updated === 404) return res.status(404).json({ error: 'One of the leads no longer exists.' });
    if (updated === 409) return res.status(409).json({ error: 'A lead with an appointment must keep its name, mobile number, treatment and city.' });
    res.json({ success: true });
  });
  router.delete('/lead-sheet/rows', async (req, res) => {
    const parsed = z.object({ ids: z.array(z.uuid()).min(1).max(500) }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Select between 1 and 500 rows to delete.' });
    const ids = new Set(parsed.data.ids);
    const result = await store.update(data => {
      if (data.appointments.some(row => ids.has(row.leadId))) return 409;
      const remaining = data.leads.filter(row => !ids.has(row.id));
      if (data.leads.length - remaining.length !== ids.size) return 404;
      data.leads = remaining;
      return 200;
    });
    if (result === 409) return res.status(409).json({ error: 'A selected lead has a linked appointment. Deselect that row or delete its appointments first.' });
    if (result === 404) return res.status(404).json({ error: 'A selected row no longer exists. Refresh the sheet and select again.' });
    res.json({ deleted: ids.size });
  });
  router.get('/live/:collection', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!live) return res.status(503).json({ error: 'Neon Realtime is not configured.' });
    const sealedQuery = await live.seal(req.params.collection);
    if (!sealedQuery) return res.status(404).json({ error: 'Unknown collection.' });
    res.json({ url: live.url, sealedQuery });
  });
  for (const [collection, schema] of Object.entries({ leads: leadSchema, doctors: doctorSchema, appointments: appointmentSchema })) {
    for (const method of ['post', 'patch']) router[method](`/${collection}${method === 'patch' ? '/:id' : ''}`, async (req, res) => {
      const inputSchema = method === 'patch' ? schema.partial() : collection === 'appointments' ? newAppointmentSchema : schema;
      const parsed = inputSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Check the record fields.', fields: parsed.error.flatten().fieldErrors });
      try {
        let notification;
        const record = await store.update(data => {
          const existing = method === 'patch' ? data[collection].find(row => row.id === req.params.id) : null;
          if (method === 'patch' && !existing) throw Object.assign(new Error('Record not found.'), { status: 404 });
          const record = { ...(existing || { id: randomUUID(), createdAt: new Date().toISOString() }), ...parsed.data, updatedAt: new Date().toISOString() };
          if (collection === 'leads') {
            record.source ??= 'Admin';
            record.status ??= 'New';
            record.feedback ??= '';
            record.followUpAt ??= null;
          }
          if (collection === 'doctors' && record.registrationNumber.toLowerCase() !== 'na' && data.doctors.some(row => row.id !== record.id && row.registrationNumber.toLowerCase() === record.registrationNumber.toLowerCase())) throw new Error('This registration number is already registered.');
          if (collection === 'appointments') {
            const doctor = data.doctors.find(row => row.id === record.doctorId);
            const patient = data.leads.find(row => row.id === record.leadId);
            if (!doctor || !leadComplete(patient)) throw new Error('Select a complete lead and an existing doctor.');
            if (['Scheduled', 'Confirmed'].includes(record.status) && doctor.status !== 'Active') throw new Error('Appointments require an active doctor.');
            if (record.outcome !== 'Pending' && record.status !== 'Completed') throw new Error('Complete the appointment before recording conversion.');
            if (record.scheduledAt && ['Scheduled', 'Confirmed'].includes(record.status) && data.appointments.some(row => row.id !== record.id && row.doctorId === record.doctorId && row.scheduledAt === record.scheduledAt && ['Scheduled', 'Confirmed'].includes(row.status))) throw new Error('The doctor already has an appointment at this time.');
            if (existing && existing.status !== record.status) {
              notification = { event: 'status', appointment: { ...record }, patient: { ...patient }, doctor: { ...doctor } };
            }
            if (['Scheduled', 'Confirmed'].includes(record.status) && (!existing || !['Scheduled', 'Confirmed'].includes(existing.status) || existing.scheduledAt !== record.scheduledAt || existing.doctorId !== record.doctorId || existing.leadId !== record.leadId)) {
              notification = { appointment: { ...record }, patient: { ...patient }, doctor: { ...doctor } };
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
