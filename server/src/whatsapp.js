// Twilio Programmable Messaging; server-only credentials.
export function normalizeWhatsAppPhone(value) {
  let number = String(value || '').trim().replace(/^whatsapp:/, '').replace(/[ ()-]/g, '');
  if (/^[6-9]\d{9}$/.test(number)) number = `+91${number}`;
  if (!/^\+[1-9]\d{7,14}$/.test(number)) throw new Error('invalid_phone');
  return number.slice(1);
}

export const templateSidPattern = /^HX[0-9a-f]{32}$/i;
const finalFailures = ['failed', 'undelivered', 'canceled'];

export function createWhatsAppProvider({ env = process.env, fetchImpl = fetch } = {}) {
  const { TWILIO_ACCOUNT_SID: account, TWILIO_API_KEY_SID: key, TWILIO_API_KEY_SECRET: secret,
    TWILIO_AUTH_TOKEN: token, TWILIO_WHATSAPP_FROM: from } = env;
  const credentials = key && secret ? `${key}:${secret}` : token && `${account}:${token}`;
  const authorization = value => ({ Authorization: `Basic ${Buffer.from(value).toString('base64')}` });
  const configured = /^AC[0-9a-f]{32}$/i.test(account || '') && credentials && /^whatsapp:\+[1-9]\d{7,14}$/.test(from || '');
  const smsService = env.TWILIO_SMS_MESSAGING_SERVICE_SID;
  const smsConfigured = /^AC[0-9a-f]{32}$/i.test(account || '') && credentials && /^MG[0-9a-f]{32}$/i.test(smsService || '');
  const messages = `https://api.twilio.com/2010-04-01/Accounts/${account}/Messages`;
  const content = 'https://content.twilio.com';
  async function contentRequest(url) {
    if (!configured) throw Object.assign(new Error('WhatsApp is not configured.'), { status: 503 });
    const headers = authorization(token ? `${account}:${token}` : credentials);
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw Object.assign(new Error('Could not read Twilio templates.'), { status: 502 });
    return response.json();
  }
  async function sendTemplate(phone, template, variables, sender, whatsapp) {
    if (!templateSidPattern.test(template || '')) return { status: 'not_configured' };
    let to;
    try { to = normalizeWhatsAppPhone(phone); }
    catch { return { status: 'failed', reason: 'invalid_phone' }; }
    try {
      const body = new URLSearchParams({ ...sender, To: `${whatsapp ? 'whatsapp:' : ''}+${to}`, ContentSid: template });
      if (Object.keys(variables).length) body.set('ContentVariables', JSON.stringify(variables));
      const response = await fetchImpl(messages + '.json', {
        method: 'POST',
        headers: { ...authorization(credentials), 'Content-Type': 'application/x-www-form-urlencoded' },
        body, signal: AbortSignal.timeout(10000),
      });
      const result = await response.json().catch(() => ({}));
      const delivery = { messageId: result.sid, deliveryStatus: result.status, errorCode: result.error_code ?? result.code };
      if (!response.ok || !result.sid || finalFailures.includes(result.status)) return { status: 'failed', reason: 'provider_rejected', ...delivery };
      return { status: 'accepted', ...delivery };
    } catch { return { status: 'failed', reason: 'provider_unavailable' }; }
  }
  return {
    async send(phone, template, variables) {
      if (!configured) return { status: 'not_configured' };
      return sendTemplate(phone, template, variables, { From: from }, true);
    },
    sendSms: smsConfigured ? (phone, template, variables) => sendTemplate(phone, template, variables, { MessagingServiceSid: smsService }, false) : null,
    async status(sid) {
      if ((!configured && !smsConfigured) || !/^(SM|MM)[0-9a-f]{32}$/i.test(sid)) return null;
      const response = await fetchImpl(`${messages}/${sid}.json`, { headers: authorization(credentials), signal: AbortSignal.timeout(8000) });
      if (!response.ok) return null;
      const data = await response.json();
      return data.status ? { status: data.status, errorCode: data.error_code } : null;
    },
    async marketingTemplates() {
      const templates = [];
      let url = content + '/v1/ContentAndApprovals?PageSize=100';
      while (url) {
        const page = await contentRequest(url);
        for (const template of page.contents) {
          const whatsapp = template.approval_requests;
          if (whatsapp?.status?.toLowerCase() === 'approved' && whatsapp.category?.toUpperCase() === 'MARKETING') {
            const body = Object.values(template.types || {}).find(type => type.body)?.body || '';
            const variables = new Set(Object.keys(template.variables || {}));
            for (const match of JSON.stringify(template.types || {}).matchAll(/\{\{\s*(\w+)\s*\}\}/g)) variables.add(match[1]);
            templates.push({ sid: template.sid, name: template.friendly_name, variables: [...variables], body });
          }
        }
        const next = page.meta?.next_page_url;
        url = next && new URL(next, content).origin === content ? new URL(next, content).href : null;
      }
      return templates;
    },
  };
}

export function createWhatsAppNotifier({ env = process.env, fetchImpl = fetch, provider = createWhatsAppProvider({ env, fetchImpl }) } = {}) {
  return async ({ appointment, patient, doctor, event }) => {
    const when = appointment.scheduledAt ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(appointment.scheduledAt)) + ' IST' : 'a date and time to be confirmed';
    const clean = value => String(value).replace(/\s+/g, ' ').trim();
    const values = event === 'status' ? [when, appointment.id, appointment.status] : [when, appointment.id];
    const variables = Object.fromEntries(values.map((value, index) => [index + 1, clean(value)]));
    const patientBookingTemplate = env.WHATSAPP_PATIENT_BOOKING_NO_REFERENCE_TEMPLATE;
    const patientTemplate = event === 'status' ? env.WHATSAPP_PATIENT_STATUS_TEMPLATE : patientBookingTemplate || env.WHATSAPP_PATIENT_TEMPLATE;
    const patientVariables = event !== 'status' && patientBookingTemplate ? { 1: variables[1] } : variables;
    const sends = [
      provider.send(patient?.phone, patientTemplate, patientVariables),
      provider.send(doctor?.phone, event === 'status' ? env.WHATSAPP_DOCTOR_STATUS_TEMPLATE : env.WHATSAPP_DOCTOR_TEMPLATE, variables),
    ];
    const booking = event !== 'status';
    if (booking) {
      const location = clean(appointment.location ?? '');
      const addressTemplate = env.SMS_PATIENT_BOOKING_LOCATION_TEMPLATE;
      const doctorTemplate = env.SMS_DOCTOR_BOOKING_TEMPLATE;
      const sms = (phone, template, contentVariables) => provider.sendSms?.(phone, template, contentVariables) ?? { status: 'not_configured' };
      sends.push(
        location
          ? sms(patient?.phone, addressTemplate, {
            1: variables[1],
            2: location,
            3: clean(patient?.name ?? ''),
            4: clean(doctor?.name ?? ''),
          })
          : sms(patient?.phone, env.SMS_PATIENT_BOOKING_TEMPLATE || patientBookingTemplate, { 1: variables[1] }),
        doctorTemplate || location
          ? sms(doctor?.phone, doctorTemplate, { 1: variables[1], 2: clean(patient?.name ?? '') })
          : sms(doctor?.phone, env.WHATSAPP_DOCTOR_TEMPLATE, variables),
      );
    }
    const [patientResult, doctorResult, patientSms, doctorSms] = await Promise.all(sends);
    return { patient: patientResult, doctor: doctorResult, ...(booking && { sms: { patient: patientSms, doctor: doctorSms } }) };
  };
}
