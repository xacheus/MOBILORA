/**
 * MOVENTRA — provider verification helpers.
 *
 * Document review pipeline rules:
 *   • Uploads land in provider_documents (status 'submitted') and are mirrored
 *     into provider_profiles.documents (legacy JSON) for the existing UI.
 *   • A profile becomes 'verified' only when an admin approves it AND at least
 *     one identity-class document (NRC or drivers licence) is approved.
 *   • Rejections record a review note; the provider can re-upload (old rows
 *     become 'superseded' when a same-type document replaces them).
 */

import { db } from '../db.js';

const IDENTITY_TYPES = ['nrc', 'drivers_licence'];

/** Best-effort doc-type inference from the original filename. */
export function inferDocType(filename = '') {
  const s = String(filename).toLowerCase();
  if (/\bnrc\b|national.?id|identity/.test(s)) return 'nrc';
  if (/licen[sc]e|driv/.test(s)) return 'drivers_licence';
  if (/logbook|vehicle.*reg|reg.*book/.test(s)) return 'vehicle_logbook';
  if (/police|clearance/.test(s)) return 'police_clearance';
  if (/certificat|diploma|college/.test(s)) return 'certificate';
  if (/business|pacra|registration|cert.*inc/.test(s)) return 'business_reg';
  if (/bank|statement/.test(s)) return 'bank_statement';
  return 'other';
}

/** Re-derive provider_profiles.status from document outcomes + admin intent. */
export function recomputeProfileStatus(profileId) {
  const profile = db.prepare('SELECT * FROM provider_profiles WHERE id = ?').get(profileId);
  if (!profile) return null;

  const approvedIdDocs = db
    .prepare(`SELECT COUNT(*) c FROM provider_documents
              WHERE profile_id = ? AND status = 'approved' AND doc_type IN (${IDENTITY_TYPES.map(() => '?').join(',')})`)
    .get(profileId, ...IDENTITY_TYPES).c;
  const anyRejected = db
    .prepare(`SELECT COUNT(*) c FROM provider_documents WHERE profile_id = ? AND status = 'rejected'`)
    .get(profileId).c;

  let status = profile.status;
  if (profile.status === 'pending') {
    if (anyRejected > 0 && approvedIdDocs === 0) status = 'rejected';
    else if (approvedIdDocs > 0) status = 'verified';
  }
  if (status !== profile.status) {
    const verifiedAt = status === 'verified' ? new Date().toISOString() : profile.verified_at;
    db.prepare(`UPDATE provider_profiles SET status = ?, verified_at = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(status, verifiedAt, profileId);
    return db.prepare('SELECT * FROM provider_profiles WHERE id = ?').get(profileId);
  }
  return profile;
}

/** Whether a profile counts as fully verified (badge-worthy). */
export function isVerifiedProfile(profile) {
  return profile?.status === 'verified';
}