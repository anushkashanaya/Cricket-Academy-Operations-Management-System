import { useEffect, useState } from 'react';
import { Users, Plus } from 'lucide-react';
import api from '../services/api.js';

export default function AdminPlayersPage() {
  const [players, setPlayers] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function loadPlayers(q = query) {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/players', { params: q ? { q } : {} });
      setPlayers(data.players ?? []);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load players.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPlayers('');
  }, []);

  async function handleAddPlayer(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await api.post('/players', { firstName, lastName, guardianName, phone });
      setFirstName('');
      setLastName('');
      setGuardianName('');
      setPhone('');
      setNotice('Player added to MySQL.');
      await loadPlayers(query);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to add player.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="section-content">
      <div className="section-heading">
        <span className="section-icon"><Users size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · ADMIN</span>
          <h1>Players &amp; Guardians</h1>
          <p>Manage player profiles, guardian contacts, enrollments, and outstanding dues.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {notice && (
        <div className="preview-alert" role="status" style={{ marginBottom: 16 }}>
          <span className="preview-light" />
          <span>{notice}</span>
        </div>
      )}

      <section className="admin-panel" style={{ padding: 24, marginBottom: 24 }}>
        <div className="panel-title-row" style={{ padding: '0 0 16px' }}>
          <div>
            <h2>Add player</h2>
            <p>Register a new player with optional guardian details</p>
          </div>
        </div>
        <form onSubmit={handleAddPlayer} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>First name</label>
            <input value={firstName} onChange={(e) => setFirstName(e.target.value)} required style={{ width: '100%', height: 42, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Last name</label>
            <input value={lastName} onChange={(e) => setLastName(e.target.value)} required style={{ width: '100%', height: 42, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Guardian name</label>
            <input value={guardianName} onChange={(e) => setGuardianName(e.target.value)} style={{ width: '100%', height: 42, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Phone</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} style={{ width: '100%', height: 42, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }} />
          </div>
          <button type="submit" className="admin-action" disabled={submitting} style={{ height: 42, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Plus size={16} /> {submitting ? 'Saving…' : 'Add player'}
          </button>
        </form>
      </section>

      <section className="admin-panel" style={{ padding: 24, overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0 }}>Player directory</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="search"
              placeholder="Search name, guardian, phone…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ height: 40, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }}
            />
            <button type="button" className="admin-action" style={{ height: 40 }} onClick={() => loadPlayers(query)}>
              Search
            </button>
          </div>
        </div>

        {loading ? (
          <p style={{ color: '#6b8273' }}>Loading players…</p>
        ) : players.length === 0 ? (
          <div style={{ padding: '24px 0', color: '#6b8273' }}>No players found.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e5ede7', color: '#5d7465', fontSize: '0.875rem' }}>
                <th style={{ padding: '12px 10px' }}>Player</th>
                <th style={{ padding: '12px 10px' }}>Guardian</th>
                <th style={{ padding: '12px 10px' }}>Phone</th>
                <th style={{ padding: '12px 10px' }}>Enrollments</th>
                <th style={{ padding: '12px 10px' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => (
                <tr key={p.id} style={{ borderBottom: '1px solid #edf2ee' }}>
                  <td style={{ padding: '12px 10px', fontWeight: 600 }}>{p.firstName} {p.lastName}</td>
                  <td style={{ padding: '12px 10px' }}>{p.guardianName || '—'}</td>
                  <td style={{ padding: '12px 10px' }}>{p.phone || '—'}</td>
                  <td style={{ padding: '12px 10px' }}>
                    {p.enrollments.length === 0
                      ? 'None'
                      : p.enrollments.map((e) => `${e.package.name} (Due: ₹${e.dueAmount})`).join(', ')}
                  </td>
                  <td style={{ padding: '12px 10px' }}>
                    <span className="session-tag done">{p.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
