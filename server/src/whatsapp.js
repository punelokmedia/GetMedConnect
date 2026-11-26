// Twilio Programmable Messaging; server-only credentials.
export function normalizeWhatsAppPhone(value) {
  let number = String(value || '').trim().replace(/^whatsapp:/, '').replace(/[ ()-]/g, '');
  if (/^[6-9]\d{9}$/.test(number)) number = `+91${number}`;
  if (!/^\+[1-9]\d{7,14}$/.test(number)) throw new Error('invalid_phone');
  return number.slice(1);
}

export function createWhatsAppNotifier({ env = process.env, fetchImpl = fetch } = {}) {
  const { TWILIO_ACCOUNT_SID: account, TWILIO_API_KEY_SID: key, TWILIO_API_KEY_SECRET: secret,
    TWILIO_AUTH_TOKEN: token, TWILIO_WHATSAPP_FROM: from } = env;
  const credentials = key && secret ? `${key}:${secret}` : token && `${account}:${token}`;
  const configured = /^AC[0-9a-f]{32}$/i.test(account || '') && credentials && /^whatsapp:\+[1-9]\d{7,14}$/.test(from || '');
  return async ({ appointment, patient, doctor, event }) => {
    const send = async (recipient, template) => {
      if (!configured || !/^HX[0-9a-f]{32}$/i.test(template || '')) return { status: 'not_configured' };
      let to;
      try { to = normalizeWhatsAppPhone(recipient?.phone); }
      catch { return { status: 'failed', reason: 'invalid_phone' }; }
      try {
        const when = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(appointment.scheduledAt));
        const clean = value => String(value).replace(/\s+/g, ' ').trim();
        const values = event === 'status' ? [`${when} IST`, appointment.id, appointment.status] : [`${when} IST`, appointment.id];
        const body = new URLSearchParams({
          From: from,
          To: `whatsapp:+${to}`,
          ContentSid: template,
          ContentVariables: JSON.stringify(Object.fromEntries(values.map((value, index) => [index + 1, clean(value)]))),
        });
        const response = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`, {
          method: 'POST',
          headers: { Authorization: `Basic ${Buffer.from(credentials).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body, signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) return { status: 'failed', reason: 'provider_rejected' };
        const result = await response.json();
        if (!result.sid || ['failed', 'undelivered', 'canceled'].includes(result.status)) return { status: 'failed', reason: 'provider_rejected' };
        return { status: 'accepted', messageId: result.sid };
      } catch { return { status: 'failed', reason: 'provider_unavailable' }; }
    };
    const [patientResult, doctorResult] = await Promise.all([
      send(patient, event === 'status' ? env.WHATSAPP_PATIENT_STATUS_TEMPLATE : env.WHATSAPP_PATIENT_TEMPLATE),
      send(doctor, event === 'status' ? env.WHATSAPP_DOCTOR_STATUS_TEMPLATE : env.WHATSAPP_DOCTOR_TEMPLATE),
    ]);
    return { patient: patientResult, doctor: doctorResult };
  };
}
