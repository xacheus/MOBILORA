/** MOBILORA — notification helper (in-app + hook for push providers). */
import { db } from '../db.js';

const insert = db.prepare(
  `INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?)`
);

export function notify(userId, type, title, body = null, link = null) {
  if (!userId) return;
  insert.run(userId, type, title, body, link);
  // Future: fan out to FCM / Web Push here when credentials are configured.
}

export function notifyMany(userIds, type, title, body, link) {
  for (const id of new Set(userIds.filter(Boolean))) notify(id, type, title, body, link);
}