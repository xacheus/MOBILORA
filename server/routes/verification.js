/**
 * MOVENTRA — provider verification & onboarding.
 *
 *   GET  /api/verification/requirements          → what each kind must submit
 *   GET  /api/verification/mine                  → own profiles + document statuses
 *   POST /api/verification/:profileId/documents  → upload documents (multipart)
 *   GET  /api/verification/admin/queue           → submitted docs across providers (verification.read)
 *   POST /api/verification/admin/:docId/review   → approve/reject a document (verification.review)
 *
 * Rules: a profile is auto-'verified' once an identity-class document (NRC or
 * driver's licence) is approved; rejection without any approved identity doc
 * puts the profile back to 'rejected'.
 */
import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireAdmin, hasPermission } from '../middleware/auth.js';
import { rateLimit } from '../middleware/ratelimit.js';
import { uploadDocument } from '../middleware/upload.js';
import { recomputeProfileStatus, inferDocType } from '../lib/verification.js';
import { notify } from '../lib/notify.js';

const router = Router();

export const VERIFICATION_REQUIREMENTS = {
  driver: {
    label: 'Driver',
    documents: [
      { type: 'nrc', label: 'NRC (national registration card)', required: true },
      { type: 'drivers_licence', label: "Driver's licence", required: true },
      { type: 'police_clearance', label: 'Police clearance certificate', required: false },
    ],
  },
  vehicle_owner: {
    label: 'Vehicle owner',
    documents: [
      { type: 'nrc', label: 'NRC (national registration card)', required: true },
      { type: 'vehicle_logbook', label: 'Vehicle logbook / registration', required: true },
    ],
  },
  landlord: {
    label: 'Landlord',
    documents: [
      { type: 'nrc', label: 'NRC (national registration card)', required: true },
      { type: 'certificate', label: 'Title deed or council rateable receipt', required: false },
    ],
  },
  property_agent: {
    label: 'Property agent',
    documents: [
      { type: 'nrc', label: 'NRC (national registration card)', required: true },
      { type: 'business_reg', label: 'Business / PACRA registration', required: true },
    ],
  },
};

/* GET /api/verification/requirements */
router.get('/requirements', (_req, res) => res.json({ requirements: VERIFICATION_REQUIREMENTS }));

/* GET /api/verification/mine */
router.get('/mine', requireAuth, (req, res) => {
  const profiles = db
    .prepare('SELECT * FROM provider_profiles WHERE user_id = ? ORDER BY created_at')
    .all(req.user.id)
    .map((p) => ({
      ...p,
      documents: JSON.parse(p.documents || '[]'),
      requirements: VERIFICATION_REQUIREMENTS[p.kind] || null,
      document_review: db
        .prepare(`SELECT id, doc_type, label, status, review_note, created_at, reviewed_at
                  FROM provider_documents WHERE profile_id = ? ORDER BY created_at DESC`)
        .all(p.id),
    }));
  res.json({ profiles });
});

/* POST /api/verification/:profileId/documents — upload for review */
router.post(
  '/:profileId/documents',
  requireAuth,
  rateLimit({ windowMs: 10 * 60_000, max: 10, name: 'document uploads' }),
  uploadDocument.array('files', 6),
  (req, res) => {
    const profile = db
      .prepare('SELECT * FROM provider_profiles WHERE id = ? AND user_id = ?')
      .get(Number(req.params.profileId), req.user.id);
    if (!profile) return res.status(404).json({ error: 'Profile not found.' });
    if (profile.status === 'verified')
      return res.status(400).json({ error: 'This profile is already verified — no further documents needed.' });
    if (!req.files?.length) return res.status(400).json({ error: 'Attach at least one document.' });

    const docs = JSON.parse(profile.documents || '[]');
    const insertDoc = db.prepare(`INSERT INTO provider_documents
        (profile_id, user_id, doc_type, label, filename, mime, size) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const supersede = db.prepare(`UPDATE provider_documents SET status = 'superseded'
        WHERE profile_id = ? AND doc_type = ? AND status = 'submitted'`);

    const added = [];
    for (const f of req.files) {
      const docType = inferDocType(f.originalname);
      supersede.run(profile.id, docType);
      docs.push({ name: f.originalname, path: `/uploads/documents/${f.filename}`, uploadedAt: new Date().toISOString() });
      const info = insertDoc.run(profile.id, req.user.id, docType, f.originalname, f.filename, f.mimetype, f.size);
      added.push(info.lastInsertRowid);
    }
    db.prepare(`UPDATE provider_profiles SET documents = ?, status = 'pending', review_note = NULL,
                updated_at = datetime('now') WHERE id = ?`).run(JSON.stringify(docs), profile.id);

    const admins = db.prepare('SELECT id FROM users WHERE is_admin = 1').all();
    for (const a of admins) {
      notify(a.id, 'verification', 'Verification request',
        `${req.user.name} submitted documents for review (${profile.kind}).`, '/admin/verification');
    }
    logAudit(req.user.id, 'profile.documents_submitted', 'provider_profile', profile.id, { count: added.length });
    res.status(201).json({
      profile: db.prepare('SELECT * FROM provider_profiles WHERE id = ?').get(profile.id),
      document_ids: added,
    });
  }
);

/* ------------------------------------------------------------------ */
/* Admin review queue                                                  */
/* ------------------------------------------------------------------ */

/* GET /api/verification/admin/queue */
router.get('/admin/queue', requireAuth, requireAdmin, (req, res) => {
  if (!hasPermission(req.user, 'verification.read'))
    return res.status(403).json({ error: 'Verification access required.' });
  const status = req.query.status && req.query.status !== 'all' ? String(req.query.status) : null;
  let sql = `
    SELECT d.*, u.name AS provider_name, u.email AS provider_email, u.phone AS provider_phone,
           p.kind AS profile_kind, p.business_name
    FROM provider_documents d
    JOIN users u ON u.id = d.user_id
    JOIN provider_profiles p ON p.id = d.profile_id`;
  const params = [];
  if (status) { sql += ' WHERE d.status = ?'; params.push(status); }
  sql += " ORDER BY CASE d.status WHEN 'submitted' THEN 0 ELSE 1 END, d.created_at DESC LIMIT 300";
  res.json({ documents: db.prepare(sql).all(...params), requirements: VERIFICATION_REQUIREMENTS });
});

/* POST /api/verification/admin/:docId/review — { decision: 'approve'|'reject', note? } */
router.post('/admin/:docId/review', requireAuth, requireAdmin, (req, res) => {
  if (!hasPermission(req.user, 'verification.review'))
    return res.status(403).json({ error: 'Your admin role cannot review verification documents.' });
  const doc = db.prepare('SELECT * FROM provider_documents WHERE id = ?').get(Number(req.params.docId));
  if (!doc) return res.status(404).json({ error: 'Document not found.' });
  if (doc.status !== 'submitted') return res.status(409).json({ error: `This document is already ${doc.status}.` });
  const { decision, note } = req.body || {};
  if (!['approve', 'reject'].includes(decision))
    return res.status(400).json({ error: "Decision must be 'approve' or 'reject'." });

  db.prepare(`UPDATE provider_documents SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = datetime('now')
              WHERE id = ?`)
    .run(decision === 'approve' ? 'approved' : 'rejected', note || null, req.user.id, doc.id);

  const profile = recomputeProfileStatus(doc.profile_id);
  const profileRow = db.prepare('SELECT * FROM provider_profiles WHERE id = ?').get(doc.profile_id);

  notify(
    doc.user_id,
    'verification',
    decision === 'approve' ? 'Document approved ✅' : 'Document needs attention',
    decision === 'approve'
      ? `Your ${doc.doc_type.replace(/_/g, ' ')} document was approved.${profileRow?.status === 'verified' ? ' Your profile is now verified.' : ''}`
      : `Your ${doc.doc_type.replace(/_/g, ' ')} document was rejected.${note ? ` Note: ${note}` : ''}`,
    '/verification'
  );
  logAudit(req.user.id, `verification.${decision}`, 'provider_document', doc.id, {
    profile: doc.profile_id, type: doc.doc_type, profile_status: profileRow?.status,
  });
  res.json({ document: db.prepare('SELECT * FROM provider_documents WHERE id = ?').get(doc.id), profile: profileRow });
});

export default router;