import { randomUUID } from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { normalizeWhatsAppPhone, templateSidPattern } from './whatsapp.js';

const audience = z.enum(['doctor', 'patient']);
const uuid = z.string().uuid();
const campaignInput = z.object({
  id: uuid,
  audience,
  template: z.string().regex(templateSidPattern),
  variables: z.record(z.string().regex(/^\w+$/), z.string().trim().min(1).max(500)),
}).strict();
const batchSize = 20;
const pendingStatuses = ['accepted', 'queued', 'sending', 'sent', 'scheduled'];

function phoneFor(value) {
  try { return normalizeWhatsAppPhone(value); }
  catch { return null; }
}

function delivery(result) {
  return [result.messageId || null, result.deliveryStatus || (result.reason === 'provider_unavailable' ? 'unknown' : result.status), result.errorCode ?? result.reason ?? null];
}

export function createWhatsAppAdmin({ pool, provider }) {
  const router = express.Router();
  async function record({ appointment, patient, doctor, event, patientResult, doctorResult }) {
    const values = [['patient', patient, patientResult], ['doctor', doctor, doctorResult]]
      .flatMap(([type, recipient, result]) => [randomUUID(), appointment.id, event || 'booking', type, recipient?.name || 'Unknown', phoneFor(recipient?.phone), ...delivery(result)]);
    await pool.query(`INSERT INTO gmc.whatsapp_messages
      (id, appointment_id, event, recipient_type, recipient_name, phone, message_sid, status, error_code)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9),($10,$11,$12,$13,$14,$15,$16,$17,$18)`, values);
  }

  async function contacts(type) {
    const table = type === 'doctor' ? 'doctors' : 'leads';
    const { rows } = await pool.query(`SELECT id, name, phone FROM gmc.${table} ORDER BY name, id`);
    const unique = new Map();
    for (const row of rows) {
      const phone = phoneFor(row.phone);
      if (phone && !unique.has(phone)) unique.set(phone, { id: row.id, phone, name: row.name || 'Unnamed contact' });
    }
    const { rows: consent } = await pool.query('SELECT phone, opted_in FROM gmc.whatsapp_consent WHERE phone = ANY($1::text[])', [[...unique.keys()]]);
    const optedIn = new Set(consent.filter(row => row.opted_in).map(row => row.phone));
    return [...unique.values()].map(contact => ({ ...contact, optedIn: optedIn.has(contact.phone) }));
  }

  router.get('/history', async (req, res) => {
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return res.status(400).json({ error: 'Invalid history page.' });
    const { rows } = await pool.query(`SELECT id, appointment_id, campaign_id, event, recipient_type, recipient_name,
        phone, message_sid, status, error_code, created_at
      FROM gmc.whatsapp_messages ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2`, [batchSize + 1, (page - 1) * batchSize]);
    const messages = rows.slice(0, batchSize);
    if (req.query.refresh === '1') {
      await Promise.all(messages.filter(row => row.message_sid && [...pendingStatuses, 'delivered'].includes(row.status)).map(async row => {
        const current = await provider.status(row.message_sid).catch(() => null);
        if (!current || current.status === row.status && current.errorCode == row.error_code) return;
        const update = await pool.query(`UPDATE gmc.whatsapp_messages SET status=$2, error_code=$3, updated_at=now()
          WHERE id=$1 AND status=$4`, [row.id, current.status, current.errorCode, row.status]);
        if (update.rowCount) Object.assign(row, { status: current.status, error_code: current.errorCode });
      }));
    }
    res.json({ messages, hasNext: rows.length > batchSize });
  });

  router.get('/templates', async (_req, res) => {
    try { res.json(await provider.marketingTemplates()); }
    catch (error) { res.status(error.status || 502).json({ error: 'Could not load approved WhatsApp marketing templates.' }); }
  });
  router.get('/contacts/:audience', async (req, res) => {
    const type = audience.safeParse(req.params.audience);
    if (!type.success) return res.status(400).json({ error: 'Invalid audience.' });
    res.json(await contacts(type.data));
  });
  router.put('/contacts/:audience/:id', async (req, res) => {
    const parsed = z.object({ optedIn: z.boolean(), phone: z.string().regex(/^\d{8,15}$/) }).strict().safeParse(req.body);
    const type = audience.safeParse(req.params.audience);
    if (!parsed.success || !type.success || !uuid.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid consent update.' });
    const contact = (await contacts(type.data)).find(row => row.id === req.params.id && row.phone === parsed.data.phone);
    if (!contact) return res.status(409).json({ error: 'The contact changed. Refresh the audience and try again.' });
    await pool.query(`INSERT INTO gmc.whatsapp_consent (phone,opted_in) VALUES ($1,$2)
      ON CONFLICT (phone) DO UPDATE SET opted_in=EXCLUDED.opted_in, updated_at=now()`, [contact.phone, parsed.data.optedIn]);
    res.json({ success: true });
  });

  router.get('/campaigns', async (_req, res) => {
    const { rows } = await pool.query(`SELECT c.id, c.audience, c.template_name, c.created_at,
      (SELECT count(*)::int FROM gmc.whatsapp_messages m WHERE m.campaign_id=c.id AND m.status='campaign_pending') AS pending
      FROM gmc.whatsapp_campaigns c ORDER BY created_at DESC LIMIT 25`);
    res.json(rows);
  });
  router.post('/campaigns', async (req, res) => {
    const parsed = campaignInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid campaign details.' });
    const { id, audience: type, template, variables } = parsed.data;
    const existing = await pool.query('SELECT id FROM gmc.whatsapp_campaigns WHERE id=$1', [id]);
    if (existing.rowCount) return res.json({ id });
    const templates = await provider.marketingTemplates().catch(() => null);
    if (!templates) return res.status(502).json({ error: 'Could not check the template approval.' });
    const approved = templates.find(row => row.sid === template);
    if (!approved || approved.variables.length !== Object.keys(variables).length || approved.variables.some(key => !Object.hasOwn(variables, key))) {
      return res.status(400).json({ error: 'Choose an approved marketing template and fill every template variable.' });
    }
    const recipients = (await contacts(type)).filter(row => row.optedIn);
    if (!recipients.length) return res.status(400).json({ error: 'This audience has no opted-in contacts.' });
    await pool.query(`WITH campaign AS (
        INSERT INTO gmc.whatsapp_campaigns (id, audience, template_sid, template_name, variables)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING RETURNING id
      )
      INSERT INTO gmc.whatsapp_messages (id,campaign_id,event,recipient_type,recipient_name,phone,status)
      SELECT recipient.id, campaign.id, 'marketing', $2, recipient.name, recipient.phone, 'campaign_pending'
      FROM campaign CROSS JOIN jsonb_to_recordset($6::jsonb) AS recipient(id uuid,name text,phone text)`,
    [id, type, template, approved.name, JSON.stringify(variables), JSON.stringify(recipients.map(row => ({ ...row, id: randomUUID() })))]);
    res.status(201).json({ id });
  });

  router.post('/campaigns/:id/send', async (req, res) => {
    const id = uuid.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: 'Invalid campaign.' });
    const { rows: [campaign] } = await pool.query('SELECT template_sid, variables FROM gmc.whatsapp_campaigns WHERE id=$1', [id.data]);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found.' });
    const { rows } = await pool.query(`WITH batch AS (
      SELECT id FROM gmc.whatsapp_messages WHERE campaign_id=$1 AND status='campaign_pending'
      ORDER BY id LIMIT 8 FOR UPDATE SKIP LOCKED
    )
    UPDATE gmc.whatsapp_messages m SET status='dispatching', updated_at=now()
    FROM batch WHERE m.id=batch.id RETURNING m.id, m.phone`, [id.data]);
    await Promise.all(rows.map(async row => {
      const consent = await pool.query('SELECT opted_in FROM gmc.whatsapp_consent WHERE phone=$1', [row.phone]);
      const result = consent.rows[0]?.opted_in
        ? await provider.send('+' + row.phone, campaign.template_sid, campaign.variables)
        : { status: 'skipped', reason: 'opted_out' };
      await pool.query('UPDATE gmc.whatsapp_messages SET message_sid=$2, status=$3, error_code=$4, updated_at=now() WHERE id=$1', [row.id, ...delivery(result)]);
    }));
    const { rows: [remaining] } = await pool.query("SELECT count(*)::int AS pending FROM gmc.whatsapp_messages WHERE campaign_id=$1 AND status='campaign_pending'", [id.data]);
    res.json(remaining);
  });
  return { router, record };
}
