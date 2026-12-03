/** MOVENTRA — in-app messaging & notifications. */
import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { notify } from '../lib/notify.js';

const router = Router();

/* GET /api/messages/conversations */
router.get('/conversations', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT c.*, 
      CASE WHEN c.participant_a = ? THEN c.participant_b ELSE c.participant_a END AS other_id,
      ou.name AS other_name, ou.phone AS other_phone,
      (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
      (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_at,
      (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.read_at IS NULL) AS unread
    FROM conversations c JOIN users ou ON ou.id = CASE WHEN c.participant_a = ? THEN c.participant_b ELSE c.participant_a END
    WHERE c.participant_a = ? OR c.participant_b = ?
    ORDER BY COALESCE((SELECT MAX(created_at) FROM messages m WHERE m.conversation_id = c.id), c.created_at) DESC
  `).all(req.user.id, req.user.id, req.user.id, req.user.id, req.user.id);
  // Attach subject context
  for (const c of rows) {
    if (c.subject_type === 'booking' && c.subject_id) {
      const b = db.prepare('SELECT ref, pickup, destination, trip_date, status FROM bookings WHERE id = ?').get(c.subject_id);
      c.subject = b ? { type: 'booking', ...b } : null;
    } else if (c.subject_type === 'property' && c.subject_id) {
      const p = db.prepare('SELECT id, title, rent, town FROM properties WHERE id = ?').get(c.subject_id);
      c.subject = p ? { type: 'property', ...p } : null;
    }
  }
  res.json({ conversations: rows });
});

/* POST /api/messages/conversations — start or reuse a thread */
router.post('/conversations', requireAuth, (req, res) => {
  const { other_id, subject_type = 'general', subject_id = null, body } = req.body || {};
  const other = db.prepare('SELECT id, name, suspended FROM users WHERE id = ?').get(Number(other_id));
  if (!other) return res.status(404).json({ error: 'User not found.' });
  if (other.id === req.user.id) return res.status(400).json({ error: 'You cannot message yourself.' });
  if (other.suspended) return res.status(403).json({ error: 'This account is suspended.' });

  const [a, b] = [req.user.id, other.id].sort((x, y) => x - y);
  let conv = db.prepare('SELECT * FROM conversations WHERE participant_a = ? AND participant_b = ? AND subject_type = ? AND (subject_id = ? OR (? IS NULL AND subject_id IS NULL))')
    .get(a, b, subject_type, subject_id, subject_id);
  if (!conv) {
    const info = db.prepare('INSERT INTO conversations (subject_type, subject_id, participant_a, participant_b) VALUES (?, ?, ?, ?)')
      .run(subject_type, subject_id, a, b);
    conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(info.lastInsertRowid);
  }
  if (body?.trim()) {
    db.prepare('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)')
      .run(conv.id, req.user.id, body.trim());
    notify(other.id, 'message', `New message from ${req.user.name}`, body.trim().slice(0, 120), `/messages/${conv.id}`);
  }
  res.status(201).json({ conversation: conv });
});

/* GET /api/messages/conversations/:id/messages */
router.get('/conversations/:id/messages', requireAuth, (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(Number(req.params.id));
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
  if (![conv.participant_a, conv.participant_b].includes(req.user.id))
    return res.status(403).json({ error: 'Not allowed.' });
  const msgs = db.prepare(`SELECT m.*, u.name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id
                           WHERE m.conversation_id = ? ORDER BY m.id ASC LIMIT 500`).all(conv.id);
  db.prepare(`UPDATE messages SET read_at = datetime('now') WHERE conversation_id = ? AND sender_id != ? AND read_at IS NULL`)
    .run(conv.id, req.user.id);
  const otherId = conv.participant_a === req.user.id ? conv.participant_b : conv.participant_a;
  const other = db.prepare('SELECT id, name, phone, suspended FROM users WHERE id = ?').get(otherId);
  res.json({ conversation: conv, other, messages: msgs });
});

/* POST /api/messages/conversations/:id/messages */
router.post('/conversations/:id/messages', requireAuth, (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(Number(req.params.id));
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
  if (![conv.participant_a, conv.participant_b].includes(req.user.id))
    return res.status(403).json({ error: 'Not allowed.' });
  const body = req.body?.body?.trim();
  if (!body) return res.status(400).json({ error: 'Message is empty.' });
  const info = db.prepare('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)')
    .run(conv.id, req.user.id, body);
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid);
  const otherId = conv.participant_a === req.user.id ? conv.participant_b : conv.participant_a;
  notify(otherId, 'message', `New message from ${req.user.name}`, body.slice(0, 120), `/messages/${conv.id}`);
  res.status(201).json({ message: msg });
});

/* ---- Notifications ---- */
const notifRouter = Router();

notifRouter.get('/', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(req.user.id);
  const unread = rows.filter((r) => !r.read_at).length;
  res.json({ notifications: rows, unread });
});

notifRouter.post('/:id/read', requireAuth, (req, res) => {
  db.prepare("UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ?")
    .run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

notifRouter.post('/read-all', requireAuth, (req, res) => {
  db.prepare("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL")
    .run(req.user.id);
  res.json({ ok: true });
});

/* ---- FCM web-push tokens ---- */
notifRouter.post('/push-token', requireAuth, (req, res) => {
  const token = String(req.body?.token || '').trim();
  if (token.length < 20) return res.status(400).json({ error: 'Invalid push token.' });
  db.prepare(`INSERT INTO push_tokens (user_id, token) VALUES (?, ?)
              ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id`)
    .run(req.user.id, token);
  res.json({ ok: true });
});

notifRouter.delete('/push-token', requireAuth, (req, res) => {
  const token = String(req.body?.token || '').trim();
  db.prepare('DELETE FROM push_tokens WHERE user_id = ? AND token = ?').run(req.user.id, token);
  res.json({ ok: true });
});

export { notifRouter };
export default router;