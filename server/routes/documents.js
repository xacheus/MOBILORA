/**
 * MOVENTRA — gated document serving.
 * Verification documents (NRC, licences, certificates) are private:
 * only the owning user or an admin may read them.
 */
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { DOC_DIR } from '../middleware/upload.js';

const router = Router();

router.get('/:filename', requireAuth, (req, res) => {
  const filename = path.basename(String(req.params.filename)); // no traversal
  const filePath = path.join(DOC_DIR, filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Document not found.' });

  const owner = db.prepare('SELECT user_id FROM provider_profiles WHERE documents LIKE ?').get(`%${filename}%`);
  const isOwner = owner && owner.user_id === req.user.id;
  if (!isOwner && !req.user.is_admin)
    return res.status(403).json({ error: 'This document is private.' });

  res.setHeader('Content-Disposition', 'inline');
  res.sendFile(filePath);
});

export default router;