import express from 'express';
import rateLimit from 'express-rate-limit';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';

import { normalizeWhatsAppPhone } from './whatsapp.js';
import { notifySafely } from './email.js';

import { profileSchema, profileFailure } from './doctor-profiles.js';

const accountView = account => ({ doctorId: account.doctorId, loginEmail: account.loginEmail, loginEnabled: account.loginEnabled, mustChangePassword: account.mustChangePassword });
const fail = (status, message) => Object.assign(new Error(message), { status });
const temporaryPassword = () => `Gmc!${randomBytes(18).toString('base64url')}`;
const idSchema = z.uuid();

export function createDoctorAccountService({ accounts, auth, notifyEmail = null }) {
  function ready() { if (!accounts || !auth) throw fail(503, 'Doctor login setup is incomplete. Configure Firebase Admin credentials and apply database migrations.'); }
  async function requireAccount(id) { ready(); const account = await accounts.getByDoctor(id); if (!account) throw fail(404, 'Create a doctor login first.'); return account; }
  return {
    async list() { if (!accounts) return []; return (await accounts.list()).map(accountView); },
    async deleteFirebaseLogin(id, client) {
      if (!accounts) return;
      // Serialize against a new doctor-account link, which references this doctor.
      if (client) await client.query('SELECT id FROM gmc.doctors WHERE id = $1 FOR UPDATE', [id]);
      const account = await accounts.getByDoctor(id, client);
      if (!account) return;
      ready();
      try {
        await auth.deleteUser(account.firebaseUid);
      } catch (error) {
        if (error.code !== 'auth/user-not-found') {
          throw fail(503, 'Firebase could not delete the linked doctor login. Retry the deletion or check Firebase Admin permissions.');
        }
      }
    },
    async create(id, { phoneOnly = false } = {}) {
      ready();
      const doctor = await accounts.doctor(id);
      if (!doctor) throw fail(404, 'Doctor not found.');
      if (await accounts.getByDoctor(id)) throw fail(409, 'This doctor already has a login. Use Reset password.');
      let phoneNumber;
      try { if (doctor.phone) phoneNumber = `+${normalizeWhatsAppPhone(doctor.phone)}`; }
      catch { throw fail(400, 'Enter a valid registered mobile number with country code.'); }
      if (phoneOnly && !phoneNumber) throw fail(400, 'Register a mobile number first.');
      if (!phoneOnly && !doctor.email) throw fail(400, 'Register an email or create a mobile login.');
      const password = phoneOnly ? null : temporaryPassword();
      const user = await auth.createUser({
        uid: `gmc-doctor-${id}`, displayName: doctor.name, disabled: true,
        ...(phoneNumber ? { phoneNumber } : {}),
        ...(!phoneOnly ? { email: doctor.email, password } : {}),
      });
      try { await accounts.create({ doctorId: id, firebaseUid: user.uid, loginEmail: phoneOnly ? null : doctor.email.toLowerCase() }); }
      catch (error) { await auth.deleteUser(user.uid).catch(() => {}); throw error; }
      // Fail closed if either activation step fails; admin can reset/enable the linked account.
      await auth.updateUser(user.uid, { disabled: false });
      await accounts.setEnabled(id, true);
      if (phoneOnly) return { success: true };
      const emailNotification = await notifySafely(notifyEmail, { event: 'created', email: doctor.email, temporaryPassword: password });
      return { email: doctor.email, temporaryPassword: password, emailNotification };
    },
    async reset(id) {
      const account = await requireAccount(id);
      if (!account.loginEmail) throw fail(400, 'This account signs in by mobile verification.');
      const password = temporaryPassword();
      await accounts.requirePasswordChange(id);
      await auth.updateUser(account.firebaseUid, { password });
      await auth.revokeRefreshTokens(account.firebaseUid);
      const emailNotification = await notifySafely(notifyEmail, { event: 'reset', email: account.loginEmail, temporaryPassword: password });
      return { email: account.loginEmail, temporaryPassword: password, emailNotification };
    },
    async linkPhone(id) {
      const account = await requireAccount(id);
      const doctor = await accounts.doctor(id);
      let phoneNumber;
      try { phoneNumber = `+${normalizeWhatsAppPhone(doctor?.phone)}`; }
      catch { throw fail(400, 'Enter a valid registered doctor phone number with country code first.'); }
      await auth.updateUser(account.firebaseUid, { phoneNumber });
      await auth.revokeRefreshTokens(account.firebaseUid);
      return { success: true };
    },
    async setEnabled(id, enabled) {
      const account = await requireAccount(id);
      if (!enabled) await accounts.setEnabled(id, false);
      await auth.updateUser(account.firebaseUid, { disabled: !enabled });
      if (enabled) await accounts.setEnabled(id, true);
      else await auth.revokeRefreshTokens(account.firebaseUid);
      return { success: true };
    },
  };
}

function accountError(error, _req, res, _next) {
  const messages = { 'auth/email-already-exists': 'That email already has a Firebase account. Use a different doctor email or contact the administrator.', 'auth/uid-already-exists': 'A Firebase account already exists for this doctor. Contact the administrator to reconcile it.', 'auth/phone-number-already-exists': 'That phone number is already linked to another Firebase account. Use a unique doctor phone number.', 'auth/invalid-phone-number': 'Enter a valid doctor phone number with country code.', 'auth/insufficient-permission': 'Firebase service account needs permission to manage Authentication users.' };
  const message = error.status ? error.message : messages[error.code] || 'Doctor account operation failed. Please retry or check the server configuration.';
  res.status(error.status || (error.code === '23505' ? 409 : 503)).json({ error: message });
}

// Mount only after the admin authorization middleware.
export function doctorAccountAdminRouter(service) {
  const router = express.Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.get('/doctor-accounts', async (_req, res) => res.json({ accounts: await service.list() }));
  router.use('/doctors/:doctorId/account', (req, res, next) => { if (!idSchema.safeParse(req.params.doctorId).success) return res.status(400).json({ error: 'Invalid doctor ID.' }); next(); });
  router.post('/doctors/:id/account', async (req, res) => {
    const parsed = z.object({ phoneOnly: z.boolean().optional() }).strict().safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Check the login type.' });
    res.status(201).json(await service.create(req.params.id, parsed.data));
  });
  router.post('/doctors/:id/account/reset', async (req, res) => res.json(await service.reset(req.params.id)));
  router.post('/doctors/:id/account/phone', async (req, res) => res.json(await service.linkPhone(req.params.id)));
  router.patch('/doctors/:id/account', async (req, res) => {
    const parsed = z.object({ enabled: z.boolean() }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Provide an enabled value.' });
    res.json(await service.setEnabled(req.params.id, parsed.data.enabled));
  });
  router.use(accountError);
  return router;
}

export function createDoctorPortalRouter({ accounts, auth, profiles = null, notifyEmail = null, notifyAppointment = null, smsVerify = null }) {
  const router = express.Router();
  router.use(rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }));
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const phoneInput = z.string().trim().max(32).transform((value, ctx) => {
    try { return `+${normalizeWhatsAppPhone(value)}`; }
    catch { ctx.addIssue({ code: 'custom', message: 'Invalid phone number' }); return z.NEVER; }
  });
  const otpLimit = rateLimit({ windowMs: 60000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many attempts. Please try again later.' } });
  async function findPhoneAccount(phone) {
    let user;
    try { user = await auth.getUserByPhoneNumber(phone); }
    catch (error) { if (error.code === 'auth/user-not-found') return null; throw error; }
    if (user.disabled) return null;
    const account = await accounts.getByUid(user.uid);
    if (!account?.loginEnabled) return null;
    const doctor = await accounts.doctor(account.doctorId);
    return registeredPhone(doctor) === phone ? account : null;
  }
  function registeredPhone(doctor) {
    try { return `+${normalizeWhatsAppPhone(doctor?.phone)}`; }
    catch { return null; }
  }
  router.post('/phone/start', otpLimit, async (req, res) => {
    const parsed = z.object({ phone: phoneInput }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter a valid phone number with country code.' });
    if (!accounts || !auth || !smsVerify) return res.status(503).json({ error: 'SMS verification is unavailable. Contact your administrator.' });
    try {
      if (await findPhoneAccount(parsed.data.phone)) await smsVerify.send(parsed.data.phone);
      return res.status(202).json({ success: true });
    } catch (error) {
      if (error.status === 429) return res.status(429).json({ error: 'Too many SMS requests. Please try again later.' });
      return res.status(503).json({ error: 'SMS verification is unavailable. Please try again later.' });
    }
  });
  router.post('/phone/check', otpLimit, async (req, res) => {
    const parsed = z.object({ phone: phoneInput, code: z.string().regex(/^\d{4}$/) }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter a valid phone number and four-digit code.' });
    if (!accounts || !auth || !smsVerify) return res.status(503).json({ error: 'SMS verification is unavailable. Contact your administrator.' });
    const { phone, code } = parsed.data;
    const invalid = () => res.status(401).json({ error: 'The verification code is incorrect or expired.' });
    try {
      const account = await findPhoneAccount(phone);
      if (!account || !await smsVerify.check(phone, code)) return invalid();
      const current = await findPhoneAccount(phone);
      if (current?.firebaseUid !== account.firebaseUid || String(current.credentialsIssuedAt) !== String(account.credentialsIssuedAt)) return invalid();
      const token = await auth.createCustomToken(account.firebaseUid, {
        doctor_sms_phone: phone,
        doctor_sms_credentials_at: new Date(account.credentialsIssuedAt).getTime(),
      });
      return res.json({ token });
    } catch (error) {
      if (error.status === 429) return res.status(429).json({ error: 'Too many attempts. Please try again later.' });
      return res.status(503).json({ error: 'SMS verification is unavailable. Please try again later.' });
    }
  });
  router.use(async (req, res, next) => {
    if (!accounts || !auth) return res.status(503).json({ error: 'Doctor login is not configured on the server.' });
    const token = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.status(401).json({ error: 'Sign in with your admin-provided account.' });
    let identity;
    try { identity = await auth.verifyIdToken(token, true); }
    catch (error) {
      if (['auth/internal-error', 'app/network-error', 'app/network-timeout'].includes(error.code)) {
        return res.status(503).json({ error: 'Could not verify your doctor session. Please try again.' });
      }
      return res.status(401).json({ error: 'Your session expired or access was disabled. Sign in again.' });
    }
    const account = await accounts.getByUid(identity.uid);
    if (!account?.loginEnabled) return res.status(403).json({ error: 'No enabled doctor account is linked to this login. Contact your administrator.' });
    const provider = identity.firebase?.sign_in_provider;
    if (provider === 'phone' && smsVerify) return res.status(401).json({ error: 'Sign in again with SMS verification.' });
    if (provider === 'phone' || provider === 'custom') {
      const doctor = await accounts.doctor(account.doctorId);
      const phone = registeredPhone(doctor);
      const verifiedPhone = provider === 'custom' ? identity.doctor_sms_phone : identity.phone_number;
      if (!phone || phone !== verifiedPhone) return res.status(403).json({ error: 'Your phone login is not linked to your registered doctor number. Contact your administrator.' });
      if (provider === 'custom' && identity.doctor_sms_credentials_at !== new Date(account.credentialsIssuedAt).getTime()) return res.status(401).json({ error: 'Your credentials changed. Sign in again.' });
    }
    if (!identity.auth_time || (provider !== 'custom' && identity.auth_time * 1000 < new Date(account.credentialsIssuedAt).getTime())) return res.status(401).json({ error: 'Your credentials changed. Wait a moment and sign in again.' });
    req.doctorAccount = account;
    req.doctorPhoneSession = provider === 'phone' || provider === 'custom';
    req.verifiedDoctorPhone = identity.doctor_sms_phone ?? identity.phone_number;
    next();
  });
  router.get('/me', async (req, res) => {
    const doctor = profiles ? await profiles.get(req.doctorAccount.doctorId) : await accounts.doctor(req.doctorAccount.doctorId);
    const account = accountView(req.doctorAccount);
    res.json({ doctor, phoneSession: req.doctorPhoneSession, account: req.doctorPhoneSession ? { ...account, mustChangePassword: false } : account });
  });
  router.post('/password', async (req, res) => {
    if (req.doctorAccount.loginEmail === null) return res.status(400).json({ error: 'This account signs in by mobile verification.' });
    const parsed = z.object({ password: z.string().min(8).max(128) }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: typeof req.body?.password === 'string' && req.body.password.length < 8 ? 'Password must contain at least 8 characters.' : 'Use a password with 8-128 characters.' });
    await accounts.requirePasswordChange(req.doctorAccount.doctorId);
    await auth.updateUser(req.doctorAccount.firebaseUid, { password: parsed.data.password });
    await auth.revokeRefreshTokens(req.doctorAccount.firebaseUid);
    await accounts.passwordChanged(req.doctorAccount.doctorId);
    const emailNotification = await notifySafely(notifyEmail, { event: 'changed', email: req.doctorAccount.loginEmail });
    res.json({ success: true, signInAgain: true, emailNotification });
  });
  router.use((req, res, next) => {
    if (req.doctorAccount.mustChangePassword && !req.doctorPhoneSession) return res.status(403).json({ error: 'Change your temporary password before accessing patients.', code: 'PASSWORD_CHANGE_REQUIRED' });
    next();
  });
  router.put('/profile', async (req, res) => {
    if (!profiles) return res.status(503).json({ error: 'Doctor profile database is not configured.' });
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check your profile fields.', fields: parsed.error.flatten().fieldErrors });
    if (req.doctorPhoneSession && registeredPhone(parsed.data) !== req.verifiedDoctorPhone) {
      return res.status(400).json({ error: 'Ask your administrator to change your sign-in mobile number.', fields: { phone: ['Your mobile number is assigned by your administrator.'] } });
    }
    try {
      const doctor = await profiles.update(req.doctorAccount.doctorId, parsed.data);
      if (!doctor) return res.status(404).json({ error: 'Doctor not found.' });
      res.json({ doctor });
    } catch (error) { profileFailure(error, res); }
  });
  router.get('/appointments', async (req, res) => res.json({ appointments: await accounts.appointments(req.doctorAccount.doctorId) }));
  router.put('/appointments/:id/feedback', async (req, res) => {
    const parsed = z.object({ feedback: z.string().trim().min(1).max(1000) }).strict().safeParse(req.body);
    if (!idSchema.safeParse(req.params.id).success || !parsed.success) {
      return res.status(400).json({ error: 'Enter feedback of up to 1,000 characters.' });
    }
    const saved = await accounts.saveFeedback(req.doctorAccount.doctorId, req.params.id, parsed.data.feedback);
    if (!saved) return res.status(404).json({ error: 'Appointment not found.' });
    return res.json(saved);
  });
  router.patch('/appointments/:id', async (req, res) => {
    const outcomeChange = z.object({ outcome: z.enum(['Pending', 'Converted']) }).strict().safeParse(req.body);
    if (idSchema.safeParse(req.params.id).success && outcomeChange.success) {
      try {
        const appointment = await accounts.updateOutcome(req.doctorAccount.doctorId, req.params.id, outcomeChange.data.outcome);
        if (!appointment) return res.status(404).json({ error: 'Appointment not found.' });
        return res.json({ appointment });
      } catch (error) {
        if (error.code === '23514') return res.status(409).json({ error: 'Complete the appointment before recording conversion.' });
        throw error;
      }
    }
    const parsed = z.object({ status: z.enum(['Scheduled', 'Confirmed', 'Completed', 'Cancelled', 'No-show']), outcome: z.enum(['Pending', 'Converted', 'Not converted']) }).strict().safeParse(req.body);
    if (!idSchema.safeParse(req.params.id).success || !parsed.success || (parsed.data.outcome !== 'Pending' && parsed.data.status !== 'Completed')) return res.status(400).json({ error: 'Check appointment status and conversion.' });
    const previous = (await accounts.appointments(req.doctorAccount.doctorId)).find(row => row.id === req.params.id);
    const updated = await accounts.updateAppointment(req.doctorAccount.doctorId, req.params.id, parsed.data);
    if (!updated) return res.status(404).json({ error: 'Appointment not found.' });
    if (previous && previous.status !== updated.status) await notifySafely(notifyAppointment, { appointment: updated, event: 'status' });
    res.json(updated);
  });
  router.use(accountError);
  return router;
}
