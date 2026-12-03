/**
 * MOVENTRA — SMS sending (phone verification OTPs, provider notifications).
 *
 * The integration is structured but CREDENTIAL-DRIVEN: nothing is sent unless an
 * operator configures a provider. When unconfigured, sendSms() throws
 * ConfigError and the calling route answers 503 with a precise message — the
 * platform never pretends a verification code was delivered.
 *
 * Supported providers (chosen by SMS_PROVIDER):
 *   • africastalking — SMS_USERNAME + SMS_API_KEY  (+ optional SMS_SENDER_ID)
 *   • twilio         — TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM
 *   • hubtel         — HUBTEL_USER_ID + HUBTEL_API_KEY (+ optional SMS_SENDER_ID)
 *
 * Configuration checklist entry: status = "Missing credentials" until the
 * operator adds these to the API host environment (never the frontend).
 */

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
    this.configRequired = true;
  }
}

const env = (k) => (process.env[k] || '').trim();

function providerConfig() {
  const provider = env('SMS_PROVIDER').toLowerCase();
  if (!provider || provider === 'none') return { provider: null };
  if (provider === 'africastalking') {
    const username = env('SMS_USERNAME');
    const apiKey = env('SMS_API_KEY');
    if (!username || !apiKey) {
      throw new ConfigError('SMS_PROVIDER=africastalking requires SMS_USERNAME and SMS_API_KEY.');
    }
    return { provider, username, apiKey, sender: env('SMS_SENDER_ID') || 'MOVENTRA' };
  }
  if (provider === 'twilio') {
    const sid = env('TWILIO_ACCOUNT_SID');
    const token = env('TWILIO_AUTH_TOKEN');
    const from = env('TWILIO_FROM');
    if (!sid || !token || !from) {
      throw new ConfigError('SMS_PROVIDER=twilio requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM.');
    }
    return { provider, sid, token, from };
  }
  if (provider === 'hubtel') {
    const userId = env('HUBTEL_USER_ID');
    const apiKey = env('HUBTEL_API_KEY');
    if (!userId || !apiKey) {
      throw new ConfigError('SMS_PROVIDER=hubtel requires HUBTEL_USER_ID and HUBTEL_API_KEY.');
    }
    return { provider, userId, apiKey, sender: env('SMS_SENDER_ID') || 'MOVENTRA' };
  }
  throw new ConfigError(`Unknown SMS_PROVIDER "${provider}". Use africastalking, twilio, hubtel or none.`);
}

/**
 * Send an SMS. Returns { ok: true, provider } on success.
 * @throws ConfigError when the provider is not (fully) configured.
 */
export async function sendSms(toE164, body) {
  const cfg = providerConfig();
  if (!cfg.provider) {
    throw new ConfigError(
      'No SMS provider is configured. Set SMS_PROVIDER and its credentials on the API host to enable phone verification.'
    );
  }

  if (cfg.provider === 'africastalking') {
    const res = await fetch('https://api.africastalking.com/version1/messaging', {
      method: 'POST',
      headers: {
        apiKey: cfg.apiKey,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({ username: cfg.username, to: toE164, message: body, from: cfg.sender }),
    });
    if (!res.ok) throw new Error(`Africa's Talking responded ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return { ok: true, provider: 'africastalking' };
  }

  if (cfg.provider === 'twilio') {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${cfg.sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${cfg.sid}:${cfg.token}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: toE164, From: cfg.from, Body: body }),
    });
    if (!res.ok) throw new Error(`Twilio responded ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return { ok: true, provider: 'twilio' };
  }

  // Hubtel
  const res = await fetch('https://smsc.hubtel.com/v1/messages/send', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${cfg.userId}:${cfg.apiKey}`).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ From: cfg.sender, To: toE164, Content: body }),
  });
  if (!res.ok) throw new Error(`Hubtel responded ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return { ok: true, provider: 'hubtel' };
}

/** True when an SMS provider is fully configured (used for health checks). */
export function smsConfigured() {
  try { return providerConfig().provider != null; } catch { return false; }
}