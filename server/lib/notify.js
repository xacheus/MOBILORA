/**
 * MOBILORA — notification helper.
 *
 * Every notification is always written in-app (notifications table).
 * When a Firebase service account is configured on the API host
 * (FCM_SERVICE_ACCOUNT / FCM_SERVICE_ACCOUNT_JSON / GOOGLE_APPLICATION_CREDENTIALS),
 * the same event is also fanned out as an FCM HTTP v1 web push to every
 * device token the user registered. Push is strictly best-effort: failures
 * are logged and never block or fail the request that triggered them.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import { db } from '../db.js';

const insert = db.prepare(
  `INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?)`
);

export function notify(userId, type, title, body = null, link = null) {
  if (!userId) return;
  insert.run(userId, type, title, body, link);
  sendPushToUser(userId, { title, body, link }).catch((e) =>
    console.error('[mobilora] push fan-out failed:', e.message)
  );
}

export function notifyMany(userIds, type, title, body, link) {
  for (const id of new Set(userIds.filter(Boolean))) notify(id, type, title, body, link);
}

/* ------------------------------------------------------------------ */
/* FCM HTTP v1 web push                                                */
/* ------------------------------------------------------------------ */
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
let cachedToken = null; // { value, exp }

function loadServiceAccount() {
  try {
    const inline = process.env.FCM_SERVICE_ACCOUNT_JSON;
    if (inline) return JSON.parse(inline);
    const file = process.env.FCM_SERVICE_ACCOUNT || process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.error('[mobilora] invalid FCM service account:', e.message);
  }
  return null;
}

const b64u = (buf) => Buffer.from(buf).toString('base64url');

/** RS256-signed assertion for the OAuth2 token endpoint (no external JWT lib needed). */
function serviceAccountAssertion(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64u(JSON.stringify({
    iss: sa.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    exp: now + 3600,
    iat: now
  }));
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(`${header}.${claims}`)
    .sign(sa.private_key.replace(/\\n/g, '\n'));
  return `${header}.${claims}.${b64u(signature)}`;
}

async function getAccessToken(sa) {
  if (cachedToken && cachedToken.exp > Date.now()) return cachedToken.value;
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: serviceAccountAssertion(sa)
    })
  });
  if (!res.ok) throw new Error(`OAuth token endpoint ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  cachedToken = { value: json.access_token, exp: Date.now() + (json.expires_in - 60) * 1000 };
  return cachedToken.value;
}

export async function sendPushToUser(userId, { title, body, link } = {}) {
  const sa = loadServiceAccount();
  if (!sa || !sa.project_id) return 0; // push not configured → in-app only
  const tokens = db.prepare('SELECT token FROM push_tokens WHERE user_id = ?').all(userId);
  if (!tokens.length) return 0;

  const accessToken = await getAccessToken(sa);
  const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  let sent = 0;
  for (const { token } of tokens) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: { title, body: body || '' },
            webpush: {
              notification: { title, body: body || '' },
              fcm_options: { link: link || '/' }
            }
          }
        })
      });
      if (res.ok) sent++;
      else {
        const text = (await res.text()).slice(0, 200);
        if (res.status === 404 || res.status === 400) {
          // Token no longer valid — drop it so we stop retrying dead devices.
          db.prepare('DELETE FROM push_tokens WHERE token = ?').run(token);
        }
        console.error(`[mobilora] FCM send ${res.status}: ${text}`);
      }
    } catch (e) {
      console.error('[mobilora] FCM send error:', e.message);
    }
  }
  return sent;
}