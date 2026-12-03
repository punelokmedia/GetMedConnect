export function createDoctorAccountStore(pool) {
  const accountColumns = `doctor_id AS "doctorId", firebase_uid AS "firebaseUid", login_email AS "loginEmail", login_enabled AS "loginEnabled", must_change_password AS "mustChangePassword", credentials_issued_at AS "credentialsIssuedAt"`;
  return {
    async list() { return (await pool.query(`SELECT ${accountColumns} FROM gmc.doctor_accounts ORDER BY created_at`)).rows; },
    async getByDoctor(id, executor = pool) { return (await executor.query(`SELECT ${accountColumns} FROM gmc.doctor_accounts WHERE doctor_id = $1`, [id])).rows[0]; },
    async getByUid(uid) { return (await pool.query(`SELECT ${accountColumns} FROM gmc.doctor_accounts WHERE firebase_uid = $1`, [uid])).rows[0]; },
    async doctor(id) { return (await pool.query('SELECT id, name, email, phone, specialty, city FROM gmc.doctors WHERE id = $1', [id])).rows[0]; },
    async create({ doctorId, firebaseUid, loginEmail }) {
      await pool.query(
        'INSERT INTO gmc.doctor_accounts (doctor_id, firebase_uid, login_email, must_change_password) VALUES ($1,$2,$3,$4)',
        [doctorId, firebaseUid, loginEmail, loginEmail != null],
      );
    },
    async setEnabled(id, enabled) { await pool.query('UPDATE gmc.doctor_accounts SET login_enabled = $2, updated_at = now() WHERE doctor_id = $1', [id, enabled]); },
    async requirePasswordChange(id) { await pool.query('UPDATE gmc.doctor_accounts SET must_change_password = true, credentials_issued_at = now(), updated_at = now() WHERE doctor_id = $1', [id]); },
    async passwordChanged(id) { await pool.query('UPDATE gmc.doctor_accounts SET must_change_password = false, credentials_issued_at = now(), updated_at = now() WHERE doctor_id = $1', [id]); },
    async appointments(doctorId) {
      return (await pool.query(`SELECT a.id, a.scheduled_at AS "scheduledAt", a.created_at AS "createdAt", a.updated_at AS "updatedAt", a.status, a.outcome, a.notes, a.doctor_feedback AS feedback, l.name AS "patientName", l.phone AS "patientPhone", l.specialty, l.city FROM gmc.appointments a JOIN gmc.leads l ON l.id = a.lead_id WHERE a.doctor_id = $1 ORDER BY a.scheduled_at DESC NULLS LAST, a.created_at DESC LIMIT 200`, [doctorId])).rows;
    },
    async saveFeedback(doctorId, id, feedback) {
      return (await pool.query('UPDATE gmc.appointments SET doctor_feedback = $3, updated_at = now() WHERE doctor_id = $1 AND id = $2 RETURNING doctor_feedback AS feedback', [doctorId, id, feedback])).rows[0];
    },
    async updateAppointment(doctorId, id, { status, outcome }) {
      return (await pool.query(`UPDATE gmc.appointments SET status = $3, outcome = $4, updated_at = now() WHERE doctor_id = $1 AND id = $2 RETURNING id, status, outcome`, [doctorId, id, status, outcome])).rows[0];
    },
    async updateOutcome(doctorId, id, outcome) {
      return (await pool.query(`UPDATE gmc.appointments SET outcome = $3, updated_at = now() WHERE doctor_id = $1 AND id = $2 RETURNING id, status, outcome`, [doctorId, id, outcome])).rows[0];
    },
  };
}
