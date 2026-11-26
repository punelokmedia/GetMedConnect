export function createTwilioVerify({ env = process.env, fetchImpl = fetch } = {}) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = env;
  if (!/^AC[0-9a-f]{32}$/i.test(TWILIO_ACCOUNT_SID || '') || !TWILIO_AUTH_TOKEN ||
      !/^VA[0-9a-f]{32}$/i.test(TWILIO_VERIFY_SERVICE_SID || '')) return null;

  const baseUrl = `https://verify.twilio.com/v2/Services/${TWILIO_VERIFY_SERVICE_SID}`;
  const authorization = `Basic ${Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64')}`;
  async function request(path, fields) {
    const response = await fetchImpl(baseUrl + path, {
      method: fields ? 'POST' : 'GET',
      headers: { Authorization: authorization },
      body: fields ? new URLSearchParams(fields) : undefined,
      signal: AbortSignal.timeout(8000),
    });
    if (path === '/VerificationCheck' && response.status === 404) return {};
    if (!response.ok) {
      throw Object.assign(new Error('Twilio Verify request failed.'), { status: response.status === 429 ? 429 : 503 });
    }
    return response.json();
  }

  return {
    async send(phone) {
      const service = await request('');
      if (service.code_length !== 4 || service.custom_code_enabled) throw new Error('Configure Twilio Verify to generate four-digit codes.');
      await request('/Verifications', { To: phone, Channel: 'sms' });
    },
    async check(phone, code) {
      const result = await request('/VerificationCheck', { To: phone, Code: code });
      return result.status === 'approved' && result.to === phone && result.channel === 'sms';
    },
  };
}
