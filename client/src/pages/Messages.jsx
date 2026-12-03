/* In-app messaging: conversation list + thread. */
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MessageSquare, Send, ArrowLeft, Phone } from 'lucide-react';
import { api, timeAgo } from '../api.js';
import { useAuth } from '../store.jsx';
import { Empty, Spinner } from '../components/ui.jsx';

export function ConversationList() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (!user) return;
    api.get('/api/messages/conversations').then((d) => setRows(d.conversations)).catch(() => setRows([]));
  }, [user]);
  if (!user) return <Empty title="Sign in to see your messages" action={<Link className="btn btn-primary" to="/login">Sign in</Link>} />;
  return (
    <div className="wrap" style={{ paddingTop: 22, maxWidth: 720 }}>
      <h1>Messages</h1>
      {rows === null ? <Spinner /> : rows.length === 0 ? (
        <Empty icon={<MessageSquare size={34} />} title="No conversations yet"
          hint="Message a driver or landlord from any listing to start a chat." />
      ) : (
        <div className="col" style={{ gap: 8 }}>
          {rows.map((c) => (
            <Link key={c.id} to={`/messages/${c.id}`} className="card card-pad row between" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="row grow" style={{ gap: 12, minWidth: 0 }}>
                <span className="avatar">{(c.other_name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row between">
                    <strong className="small">{c.other_name}</strong>
                    <span className="tiny muted">{timeAgo(c.last_at || c.created_at)}</span>
                  </div>
                  {c.subject?.type === 'booking' && <div className="tiny" style={{ color: 'var(--blue-700)' }}>Booking {c.subject.ref} · {c.subject.pickup} → {c.subject.destination}</div>}
                  {c.subject?.type === 'property' && <div className="tiny" style={{ color: 'var(--violet-700)' }}>Property: {c.subject.title}</div>}
                  <div className="small muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {c.last_message || 'No messages yet'}
                  </div>
                </div>
              </div>
              {c.unread > 0 && <span className="badge badge-danger">{c.unread}</span>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function Thread() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  const load = () => api.get(`/api/messages/conversations/${id}/messages`).then(setData).catch((e) => nav('/messages'));
  useEffect(() => { load(); }, [id]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'instant', block: 'end' }); }, [data]);

  if (!data) return <Spinner />;
  const { other, messages, conversation } = data;

  const send = async (e) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.post(`/api/messages/conversations/${id}/messages`, { body });
      setBody('');
      load();
    } finally { setBusy(false); }
  };

  return (
    <div className="wrap" style={{ paddingTop: 18, maxWidth: 720 }}>
      <Link to="/messages" className="btn btn-ghost btn-sm mb-1"><ArrowLeft size={14} /> Messages</Link>
      <div className="card" style={{ overflow: 'hidden' }}>
        <div className="row between card-pad" style={{ borderBottom: '1px solid var(--line-soft)', padding: '12px 16px' }}>
          <div className="row" style={{ gap: 10 }}>
            <span className="avatar">{(other?.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
            <div>
              <strong className="small">{other?.name}</strong>
              {conversation.subject_type === 'booking' && <div className="tiny muted">About a booking</div>}
              {conversation.subject_type === 'property' && <div className="tiny muted">About a property</div>}
            </div>
          </div>
          {other?.phone && <a className="btn btn-outline btn-sm" href={`tel:${other.phone}`}><Phone size={14} /> Call</a>}
        </div>
        <div className="chat">
          <div className="chat-list">
            {messages.length === 0 && <p className="small muted center">Say hello — introduce yourself and your need.</p>}
            {messages.map((m) => (
              <div key={m.id} className={`bubble ${m.sender_id === user.id ? 'mine' : ''}`}>
                {m.body}
                <span className="when">{timeAgo(m.created_at)}</span>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <form className="chat-input" onSubmit={send}>
            <input className="input grow" placeholder={`Message ${other?.name?.split(' ')[0] || ''}…`} value={body} onChange={(e) => setBody(e.target.value)} />
            <button className="btn btn-primary" disabled={busy || !body.trim()} aria-label="Send"><Send size={16} /></button>
          </form>
        </div>
      </div>
    </div>
  );
}