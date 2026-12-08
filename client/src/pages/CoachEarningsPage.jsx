import { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import api from '../services/api.js';

function currentMonthValue() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function CoachEarningsPage() {
  const [month, setMonth] = useState(currentMonthValue);
  const [currentStatement, setCurrentStatement] = useState(null);
  const [previousStatements, setPreviousStatements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const { data } = await api.get('/payroll/my', { params: { month } });
        if (!active) return;
        setCurrentStatement(data.currentStatement ?? null);
        setPreviousStatements(data.previousStatements ?? []);
      } catch (err) {
        if (active) setError(err.response?.data?.error?.message ?? 'Could not load your earnings.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [month]);

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon"><Wallet size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My earnings</h1>
          <p>View your completed sessions, substitute sessions, applicable rate, and payment history.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <label htmlFor="coach-earnings-month" style={{ fontWeight: 700 }}>Month:</label>
        <input
          id="coach-earnings-month"
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          style={{ height: 42, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
        />
      </div>

      {loading ? (
        <p style={{ color: '#6b8273' }}>Loading earnings…</p>
      ) : (
        <>
          {currentStatement && (
            <section className="coach-stat-grid" style={{ marginBottom: 24 }}>
              <article>
                <span className="coach-stat-icon players"><Wallet size={18} /></span>
                <span>
                  <small>Total payable ({month})</small>
                  <strong>₹{currentStatement.netAmount.toLocaleString('en-IN')}</strong>
                  <em>{currentStatement.status}</em>
                </span>
              </article>
              <article>
                <span className="coach-stat-icon sessions"><Wallet size={18} /></span>
                <span>
                  <small>Completed sessions</small>
                  <strong>{currentStatement.completedSessions}</strong>
                  <em>{currentStatement.substituteSessions} substitute</em>
                </span>
              </article>
              <article>
                <span className="coach-stat-icon presence"><Wallet size={18} /></span>
                <span>
                  <small>{currentStatement.type === 'MONTHLY_SALARY' ? 'Base salary' : 'Session rate'}</small>
                  <strong>₹{currentStatement.rateAmount.toLocaleString('en-IN')}</strong>
                  <em>Adj: ₹{currentStatement.adjustments.toLocaleString('en-IN')}</em>
                </span>
              </article>
            </section>
          )}

          <section className="coach-panel" style={{ padding: 24, overflowX: 'auto' }}>
            <div className="panel-title-row" style={{ padding: '0 0 16px' }}>
              <div>
                <h2>Previous statements</h2>
                <p>Historical payroll records for your account</p>
              </div>
            </div>

            {previousStatements.length === 0 ? (
              <div style={{ padding: '16px 0', color: '#6b8273' }}>No finalized payroll statements yet.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #e5ede7', color: '#5d7465', fontSize: '0.875rem' }}>
                    <th style={{ padding: '12px 10px' }}>Period</th>
                    <th style={{ padding: '12px 10px' }}>Sessions (Sub)</th>
                    <th style={{ padding: '12px 10px' }}>Rate</th>
                    <th style={{ padding: '12px 10px' }}>Adjustments</th>
                    <th style={{ padding: '12px 10px' }}>Total Payable</th>
                    <th style={{ padding: '12px 10px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {previousStatements.map((st) => (
                    <tr key={st.id} style={{ borderBottom: '1px solid #edf2ee' }}>
                      <td style={{ padding: '14px 10px' }}>
                        {new Date(st.periodStart).toLocaleDateString()} – {new Date(st.periodEnd).toLocaleDateString()}
                      </td>
                      <td style={{ padding: '14px 10px' }}>
                        {st.completedSessions} ({st.substituteSessions} sub)
                      </td>
                      <td style={{ padding: '14px 10px' }}>₹{st.rateAmount.toLocaleString('en-IN')}</td>
                      <td style={{ padding: '14px 10px' }}>₹{st.adjustments.toLocaleString('en-IN')}</td>
                      <td style={{ padding: '14px 10px', fontWeight: 700 }}>₹{st.netAmount.toLocaleString('en-IN')}</td>
                      <td style={{ padding: '14px 10px' }}>
                        <span className={`session-tag ${st.status === 'PAID' ? 'done' : 'live'}`}>
                          {st.status}
                        </span>
                        {st.paidAt && (
                          <div style={{ fontSize: '0.75rem', color: '#6b8273', marginTop: 4 }}>
                            Paid {new Date(st.paidAt).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </main>
  );
}
