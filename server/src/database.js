import './env.js';
import pg from 'pg';
import { publicColumns } from './doctor-profiles.js';
import { attachDatabasePool } from '@vercel/functions';

export function createPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is required. Run neon deploy to pull your database environment.');
  const pool = new pg.Pool({ connectionString: connectionString.replace('sslmode=require', 'sslmode=verify-full'), max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 15000 });
  pool.on('error', () => console.error('An idle PostgreSQL connection failed. A new connection will be used.'));
  if (process.env.VERCEL) attachDatabasePool(pool);
  return pool;
}

export const columns = {
  leads: ['id', 'name', 'phone', 'specialty', 'city', 'source', 'status', 'feedback', 'followUpAt', 'sheetValues', 'createdAt', 'updatedAt'],
  doctors: ['id', 'name', 'email', 'phone', 'specialty', 'city', 'registrationNumber', 'status', 'createdAt', 'updatedAt'],
  appointments: ['id', 'leadId', 'doctorId', 'scheduledAt', 'status', 'outcome', 'notes', 'location', 'createdAt', 'updatedAt'],
};
const sqlName = name => name.replace(/[A-Z]/g, match => `_${match.toLowerCase()}`);
export function selectRecords(collection) {
  if (!Object.hasOwn(columns, collection)) throw new Error('Unknown collection.');
  const fields = columns[collection].map(key => `${sqlName(key)} AS "${key}"`);
  // Feedback is written by the doctor portal. Admin upserts must leave it alone.
  if (collection === 'appointments') fields.push('doctor_feedback AS "doctorFeedback"');
  return `SELECT ${fields.join(', ')} FROM gmc.${collection} ORDER BY created_at, id`;
}
function serialize(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]));
}
async function readRecords(client) {
  const data = {};
  for (const collection of Object.keys(columns)) data[collection] = (await client.query(selectRecords(collection))).rows.map(serialize);
  return data;
}

// Retains the existing validation callback while making writes atomic across API instances.
// Only changed rows are written. This starter serializes coordination changes with one advisory lock.
export function createPostgresStore(pool) {
  return {
    async readLeadSheetColumns() {
      const { rows } = await pool.query('SELECT id FROM gmc.lead_sheet_columns ORDER BY id');
      return rows.map(row => row.id);
    },
    async addLeadSheetColumns(count) {
      await pool.query(`
        INSERT INTO gmc.lead_sheet_columns (id) OVERRIDING SYSTEM VALUE
        SELECT nextval(pg_get_serial_sequence('gmc.lead_sheet_columns', 'id'))
        FROM generate_series(1, $1::integer)
      `, [count]);
    },
    async readLeadSheetColors() {
      const { rows } = await pool.query('SELECT target, color FROM gmc.lead_sheet_colors');
      return Object.fromEntries(rows.map(row => [row.target, row.color]));
    },
    async saveLeadSheetColors(colors) {
      await pool.query(`
        WITH changes AS (SELECT * FROM jsonb_each_text($1::jsonb)),
        cleared AS (
          DELETE FROM gmc.lead_sheet_colors WHERE target IN (SELECT key FROM changes WHERE value IS NULL)
        )
        INSERT INTO gmc.lead_sheet_colors (target, color)
        SELECT key, value FROM changes WHERE value IS NOT NULL
        ON CONFLICT (target) DO UPDATE SET color = EXCLUDED.color
      `, [JSON.stringify(colors)]);
    },
    async findPublicDoctors({ q, city, specialty, page }) {
      const literal = value => `%${value.replace(/[\\%_]/g, '\\$&')}%`;
      const result = await pool.query(`SELECT ${publicColumns} FROM gmc.doctors WHERE status = 'Active' AND (name ILIKE $1 OR specialty ILIKE $1 OR city ILIKE $1) AND city ILIKE $2 AND specialty ILIKE $3 ORDER BY name, id LIMIT 13 OFFSET $4`, [literal(q), literal(city), literal(specialty), (page - 1) * 12]);
      return result.rows;
    },
    async getPublicDoctor(id) {
      const result = await pool.query(`SELECT ${publicColumns} FROM gmc.doctors WHERE id = $1 AND status = 'Active'`,  [id]);
      return result.rows[0];
    },
    async read() {
      const client = await pool.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const data = await readRecords(client);
        await client.query('COMMIT');
        return data;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    },
    async update(change) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(724193651)');
        const data = await readRecords(client);
        const before = structuredClone(data);
        const value = await change(data, client);
        // Remove dependent rows first, within the same transaction as the record.
        for (const collection of ['appointments', 'doctors', 'leads']) {
          const retained = new Set(data[collection].map(row => row.id));
          for (const row of before[collection]) {
            if (retained.has(row.id)) continue;
            if (collection === 'doctors') await client.query('DELETE FROM gmc.doctor_accounts WHERE doctor_id = $1', [row.id]);
            await client.query(`DELETE FROM gmc.${collection} WHERE id = $1`, [row.id]);
          }
        }
        for (const [collection, keys] of Object.entries(columns)) {
          const previous = new Map(before[collection].map(row => [row.id, JSON.stringify(row)]));
          for (const row of data[collection]) {
            if (previous.get(row.id) === JSON.stringify(row)) continue;
            const names = keys.map(sqlName);
            await client.query(`INSERT INTO gmc.${collection} (${names.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) ON CONFLICT (id) DO UPDATE SET ${names.filter(name => name !== 'id').map(name => `${name} = EXCLUDED.${name}`).join(', ')}`, keys.map(key => key === 'sheetValues' ? row[key] ?? {} : row[key]));
          }
        }
        await client.query('COMMIT');
        return value;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    },
  };
}
