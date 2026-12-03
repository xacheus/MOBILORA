/* Verification centre: requirements per account type, document uploads, review status. */
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Upload, CheckCircle2, XCircle, Clock, FileText } from 'lucide-react';
import { api, fmtDateTime } from '../api.js';
import { useAuth, useToast } from '../store.jsx';
import { Badge, Empty, Spinner, StatusPill } from '../components/ui.jsx';

const DOC_ICON = { nrc: FileText, drivers_licence: FileText, vehicle_logbook: FileText, certificate: FileText, police_clearance: FileText, business_reg: FileText, bank_statement: FileText, other: FileText };

export default function Verification() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [uploading, setUploading] = useState(null);   // profile id
  const fileRefs = useRef({});

  const load = () => api.get('/api/verification/mine').then(setData).catch(() => setData({ profiles: [] }));
  useEffect(() => { if (user) load(); }, [user]);

  if (!user) return <Empty title="Sign in to get verified" action={<Link className="btn btn-primary" to="/login">Sign in</Link>} />;
  if (!data) return <Spinner />;

  const upload = async (profileId, files) => {
    if (!files?.length) return;
    setUploading(profileId);
    try {
      const fd = new FormData();
      for (const f of files) fd.append('files', f);
      await api.upload(`/api/verification/${profileId}/documents`, fd);
      toast('Documents submitted for review.');
      load(); refresh?.();
    } catch (e) { toast(e.message, 'err'); }
    finally { setUploading(null); if (fileRefs.current[profileId]) fileRefs.current[profileId].value = ''; }
  };

  if (data.profiles.length === 0) {
    return (
      <div className="wrap" style={{ paddingTop: 22 }}>
        <Empty icon={<ShieldCheck size={34} />} title="No provider accounts yet"
          hint="Add a Driver, Vehicle owner, Landlord or Agent account type from your profile, then upload your documents here."
          action={<Link className="btn btn-primary" to="/profile">Go to profile</Link>} />
      </div>
    );
  }

  return (
    <div className="wrap" style={{ paddingTop: 22 }}>
      <h1 style={{ marginBottom: 2 }}><ShieldCheck size={22} style={{ verticalAlign: -3 }} /> Verification</h1>
      <p className="muted small" style={{ marginTop: 0 }}>
        Verified providers earn the trust badge and can be assigned jobs by MOVENTRA operations. Identity documents are reviewed by the platform team and kept private.
      </p>

      <div className="col" style={{ gap: 16, marginTop: 14 }}>
        {data.profiles.map((p) => {
          const req = p.requirements;
          const submittedTypes = new Set((p.document_review || []).filter((d) => d.status !== 'superseded').map((d) => d.doc_type));
          return (
            <div key={p.id} className="card card-pad">
              <div className="row between wrapx" style={{ gap: 8 }}>
                <div>
                  <div className="row" style={{ gap: 8 }}>
                    <strong>{req?.label || p.kind}</strong>
                    <StatusPill status={p.status} />
                  </div>
                  <div className="tiny muted">{p.business_name || p.kind} · added {fmtDateTime(p.created_at)}</div>
                </div>
                {p.status === 'verified' && <Badge kind="verified">✓ Verified provider</Badge>}
              </div>

              {p.review_note && (
                <div className="banner banner-warn" style={{ marginTop: 10 }}>
                  <XCircle size={15} /><span className="small">Reviewer note: {p.review_note}</span>
                </div>
              )}

              {req && (
                <>
                  <h4 style={{ margin: '14px 0 6px' }}>Required documents</h4>
                  <div className="col" style={{ gap: 6 }}>
                    {req.documents.map((d) => {
                      const done = (p.document_review || []).some((r) => r.doc_type === d.type && r.status === 'approved');
                      const rejected = (p.document_review || []).some((r) => r.doc_type === d.type && r.status === 'rejected');
                      const pending = (p.document_review || []).some((r) => r.doc_type === d.type && r.status === 'submitted');
                      return (
                        <div key={d.type} className="row between" style={{ gap: 8 }}>
                          <span className="small">
                            {d.label}{!d.required && <span className="tiny muted"> (optional)</span>}
                          </span>
                          <span className="row tiny" style={{ gap: 6 }}>
                            {done && <span className="row" style={{ gap: 4, color: 'var(--ok-700)' }}><CheckCircle2 size={13} /> approved</span>}
                            {pending && !done && <span className="row" style={{ gap: 4, color: 'var(--accent-700)' }}><Clock size={13} /> in review</span>}
                            {rejected && !done && <span className="row" style={{ gap: 4, color: 'var(--danger-700)' }}><XCircle size={13} /> rejected — re-upload</span>}
                            {!done && !pending && !rejected && <span className="muted">missing</span>}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {(p.document_review || []).length > 0 && (
                <>
                  <h4 style={{ margin: '14px 0 6px' }}>Your submissions</h4>
                  <div className="col" style={{ gap: 4 }}>
                    {p.document_review.map((d) => (
                      <div key={d.id} className="row between" style={{ gap: 8 }}>
                        <span className="small">
                          {d.label || d.doc_type}
                          {d.status === 'superseded' && <span className="tiny muted"> (replaced)</span>}
                          {d.review_note && <span className="tiny muted"> — {d.review_note}</span>}
                        </span>
                        <StatusPill status={d.status} />
                      </div>
                    ))}
                  </div>
                </>
              )}

              {p.status !== 'verified' && (
                <div style={{ marginTop: 14 }}>
                  <input type="file" accept="image/*,.pdf" multiple hidden ref={(el) => (fileRefs.current[p.id] = el)}
                    onChange={(e) => upload(p.id, e.target.files)} />
                  <button className="btn btn-primary" disabled={uploading === p.id}
                    onClick={() => fileRefs.current[p.id]?.click()}>
                    <Upload size={14} /> {uploading === p.id ? 'Uploading…' : p.status === 'pending' ? 'Upload more documents' : 'Upload documents'}
                  </button>
                  <span className="tiny muted" style={{ marginLeft: 10 }}>NRC, licence, logbook or certificate — images or PDF, max 6 files.</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}