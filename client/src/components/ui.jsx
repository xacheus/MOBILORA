/* MOVENTRA shared UI atoms. */
import React, { useEffect, useState } from 'react';
import { Star, ShieldCheck, X, Inbox, Loader2 } from 'lucide-react';
import { statusLabel, apiUrl, mediaUrl } from '../api.js';

export const Badge = ({ kind = 'muted', children }) => (
  <span className={`badge badge-${kind}`}>{children}</span>
);

export const VerifiedBadge = ({ on, label = 'Verified' }) =>
  on ? <Badge kind="verified"><ShieldCheck size={12} /> {label}</Badge> : null;

export const StatusPill = ({ status }) => (
  <span className={`status-pill st-${status}`}>{statusLabel(status)}</span>
);

export const Stars = ({ value, count }) => (
  <span className="stars" title={count ? `${count} reviews` : 'No reviews yet'}>
    <Star size={13} fill="currentColor" strokeWidth={0} />
    {value ? Number(value).toFixed(1) : 'New'}
    {count != null && count > 0 ? <span className="muted" style={{ fontWeight: 500 }}> ({count})</span> : null}
  </span>
);

export const Empty = ({ icon, title, hint, action }) => (
  <div className="empty">
    <div className="ic">{icon || <Inbox size={34} />}</div>
    <h3>{title}</h3>
    {hint && <p className="small">{hint}</p>}
    {action}
  </div>
);

export const Spinner = ({ label }) => (
  <div className="center" style={{ padding: 40, color: 'var(--n-400)' }}>
    <Loader2 size={26} className="spinner" aria-label={label || 'Loading'} />
  </div>
);

/* Skeletons: first loads use placeholders, never spinners (per design system). */
export const CardSkeleton = () => (
  <div className="list-card" aria-hidden="true">
    <div className="skeleton" style={{ aspectRatio: '4 / 3', borderRadius: 0 }} />
    <div className="body" style={{ gap: 8 }}>
      <div className="skeleton" style={{ height: 14, width: '82%' }} />
      <div className="skeleton" style={{ height: 11, width: '58%' }} />
      <div className="skeleton" style={{ height: 16, width: '40%', marginTop: 6 }} />
    </div>
  </div>
);

export const CardSkeletonGrid = ({ count = 6 }) => (
  <div className="grid cols-3">{Array.from({ length: count }, (_, i) => <CardSkeleton key={i} />)}</div>
);

export const RowSkeleton = ({ count = 4 }) => (
  <div className="col" style={{ gap: 10 }} aria-hidden="true">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="skeleton" style={{ height: 64, borderRadius: 'var(--r-lg)' }} />
    ))}
  </div>
);

export const Modal = ({ title, onClose, children, wide }) => {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={wide ? { width: 'min(760px, 100%)' } : undefined}>
        <div className="modal-head">
          <h3 style={{ margin: 0 }}>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={17} /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
};

export const Field = ({ label, hint, children }) => (
  <div className="field">
    {label && <label>{label}</label>}
    {children}
    {hint && <span className="hint">{hint}</span>}
  </div>
);

/* Photo uploader: pick files → POST multipart → returns updated photos array */
export const PhotoUploader = ({ url, photos, onChange, disabled }) => {
  const [busy, setBusy] = useState(false);
  const pick = async (files) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const fd = new FormData();
      for (const f of Array.from(files).slice(0, 10)) fd.append('files', f);
      const res = await fetch(apiUrl(url), { method: 'POST', credentials: 'include', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      onChange(data.photos);
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (idx) => {
    if (!confirm('Remove this photo?')) return;
    const res = await fetch(apiUrl(`${url}/${idx}`), { method: 'DELETE', credentials: 'include' });
    const data = await res.json();
    if (res.ok) onChange(data.photos);
    else alert(data.error || 'Failed');
  };
  return (
    <div>
      <div className="photo-strip">
        {photos.map((p, i) => (
          <div className="ph" key={p + i}>
            <img src={mediaUrl(p)} alt="" loading="lazy" />
            {!disabled && <button onClick={() => remove(i)} aria-label="Remove photo">×</button>}
          </div>
        ))}
        {!disabled && (
          <label className="upload-zone" style={{ width: 92, height: 68, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            {busy ? '…' : '+'}
            <input type="file" accept="image/*" multiple hidden onChange={(e) => pick(e.target.files)} />
          </label>
        )}
      </div>
      {!disabled && <p className="tiny muted mt-1">JPEG/PNG/WEBP up to 8 MB each. First photo is the cover.</p>}
    </div>
  );
};

/* Simple star rating input */
export const StarInput = ({ value, onChange }) => (
  <div className="row" style={{ gap: 4 }}>
    {[1, 2, 3, 4, 5].map((n) => (
      <button key={n} type="button" onClick={() => onChange(n)} aria-label={`${n} stars`}
        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: n <= value ? 'var(--accent-500)' : 'var(--n-300)' }}>
        <Star size={26} fill="currentColor" strokeWidth={0} />
      </button>
    ))}
  </div>
);