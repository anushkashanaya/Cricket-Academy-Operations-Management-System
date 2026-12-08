import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import api from '../services/api.js';

export default function CoachBatchesPage() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const { data } = await api.get('/sessions');
        if (active) setSessions(data.sessions ?? []);
      } catch (err) {
        if (active) setError(err.response?.data?.error?.message ?? 'Could not load assigned batches.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  const batchesMap = new Map();
  for (const s of sessions) {
    if (s.batch && !batchesMap.has(s.batch.id)) {
      batchesMap.set(s.batch.id, {
        id: s.batch.id,
        name: s.batch.name,
        sport: s.batch.sport?.name ?? 'Cricket',
        sessionCount: 0,
      });
    }
    if (s.batch) {
      batchesMap.get(s.batch.id).sessionCount += 1;
    }
  }
  const batches = Array.from(batchesMap.values());

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon"><Users size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My batches</h1>
          <p>Training batches assigned to your coaching schedule.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}

      <section className="coach-panel" style={{ padding: 24 }}>
        {loading ? (
          <p style={{ color: '#6b8273' }}>Loading batches…</p>
        ) : batches.length === 0 ? (
          <div style={{ padding: '24px 0', color: '#6b8273' }}>No batches assigned yet.</div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {batches.map((b) => (
              <article key={b.id} style={{ border: '1px solid #e5ede7', borderRadius: 10, padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong style={{ fontSize: '1.0625rem' }}>{b.name}</strong>
                  <div style={{ color: '#5d7465', fontSize: '0.875rem', marginTop: 4 }}>{b.sport}</div>
                </div>
                <span className="session-tag done">{b.sessionCount} session(s)</span>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
