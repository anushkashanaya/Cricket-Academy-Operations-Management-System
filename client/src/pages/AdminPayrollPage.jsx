import { useEffect, useState } from 'react';
import { Check, Download, Wallet } from 'lucide-react';
import api from '../services/api.js';
import { formatIstDate, getIstMonthKey } from '../utils/ist.js';

function downloadPayslip(st, month) {
  const lines = [
    'RX CRICKET ACADEMY - COACH PAYSLIP',
    `Month: ${month}`,
    `Coach: ${st.coachName}`,
    `Compensation Type: ${st.type}`,
    `Base / Session Rate: INR ${st.rateAmount}`,
    `Regular Sessions: ${st.regularSessions ?? st.completedSessions} (INR ${st.regularEarnings ?? 0})`,
    `Substitute Sessions: ${st.substituteSessions ?? 0} (INR ${st.substituteEarnings ?? 0})`,
    `Gross Earnings: INR ${st.grossAmount}`,
    `Additional Earnings / Adjustments: INR ${st.adjustments}`,
    `Net Payable: INR ${st.netAmount}`,
    `Status: ${st.status}`,
    st.paidAt ? `Paid At: ${formatIstDate(st.paidAt)}` : '',
  ].filter(Boolean).join('\n');
  const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `payslip-${st.coachName.replace(/\s+/g, '-').toLowerCase()}-${month}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminPayrollPage() {
  const [month, setMonth] = useState(() => getIstMonthKey());
  const [statements, setStatements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adjustments, setAdjustments] = useState({});
  const [busyCoachId, setBusyCoachId] = useState('');

  async function loadPayroll(selectedMonth = month) {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/payroll', { params: { month: selectedMonth } });
      setStatements(data.statements ?? []);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Could not load payroll statements.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPayroll(month);
  }, [month]);

  async function handleGenerate(coachId) {
    setBusyCoachId(coachId);
    setError('');
    setNotice('');
    try {
      const adj = Number(adjustments[coachId] ?? 0);
      await api.post('/payroll/generate', { coachId, month, adjustments: adj });
      setNotice('Payroll statement approved and locked.');
      await loadPayroll(month);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to approve payroll statement.');
    } finally {
      setBusyCoachId('');
    }
  }

  async function handleMarkPaid(payrollId, coachId) {
    setBusyCoachId(coachId);
    setError('');
    setNotice('');
    try {
      await api.patch(`/payroll/${payrollId}/pay`, { method: 'BANK_TRANSFER' });
      setNotice('Payroll marked as Paid and coach notified.');
      await loadPayroll(month);
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to mark payroll as paid.');
    } finally {
      setBusyCoachId('');
    }
  }

  return (
    <main className="section-content">
      <div className="section-heading">
        <span className="section-icon"><Wallet size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · ADMIN</span>
          <h1>Coach Payroll</h1>
          <p>Review monthly per-session and salaried earnings, approve statements, and record payments.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {notice && (
        <div className="preview-alert" role="status" style={{ marginBottom: 16 }}>
          <span className="preview-light" />
          <span>{notice}</span>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <label htmlFor="payroll-month" style={{ fontWeight: 700 }}>Select month:</label>
        <input
          id="payroll-month"
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          style={{ height: 42, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
        />
      </div>

      <section className="admin-panel" style={{ padding: 24, overflowX: 'auto' }}>
        {loading ? (
          <p style={{ color: '#6b8273' }}>Calculating payroll statements…</p>
        ) : statements.length === 0 ? (
          <div style={{ padding: '24px 0', color: '#6b8273' }}>No active coaches found.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e5ede7', color: '#5d7465', fontSize: '0.875rem' }}>
                <th style={{ padding: '12px 10px' }}>Coach</th>
                <th style={{ padding: '12px 10px' }}>Pay Model &amp; Rate</th>
                <th style={{ padding: '12px 10px' }}>Regular / Sub Sessions</th>
                <th style={{ padding: '12px 10px' }}>Gross Earnings</th>
                <th style={{ padding: '12px 10px' }}>Addl / Deductions</th>
                <th style={{ padding: '12px 10px' }}>Net Payable</th>
                <th style={{ padding: '12px 10px' }}>Status</th>
                <th style={{ padding: '12px 10px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {statements.map((st) => {
                const isPaid = st.status === 'PAID';
                const adjVal = isPaid ? st.adjustments : (adjustments[st.coachId] ?? st.adjustments ?? 0);
                const payable = isPaid ? st.netAmount : Math.max(0, st.grossAmount + Number(adjVal || 0));
                return (
                  <tr key={st.coachId} style={{ borderBottom: '1px solid #edf2ee' }}>
                    <td style={{ padding: '14px 10px' }}>
                      <strong>{st.coachName}</strong>
                      {st.isDemo && <span className="session-tag next" style={{ marginLeft: 6, fontSize: '0.68rem' }}>DEMO</span>}
                      {st.email && <div style={{ fontSize: '0.8125rem', color: '#6b8273' }}>{st.email}</div>}
                    </td>
                    <td style={{ padding: '14px 10px' }}>
                      <div>{st.type === 'MONTHLY_SALARY' ? 'Monthly salary' : 'Per session'}</div>
                      <div style={{ fontSize: '0.8125rem', color: st.rateConfigured === false ? '#b45309' : '#5d7465' }}>
                        {st.rateConfigured === false ? 'Rate not configured' : `₹${st.rateAmount.toLocaleString('en-IN')}`}
                      </div>
                    </td>
                    <td style={{ padding: '14px 10px' }}>
                      <div>{st.regularSessions ?? st.completedSessions} regular · {st.substituteSessions ?? 0} sub</div>
                      {st.type === 'PER_SESSION' && (
                        <div style={{ fontSize: '0.75rem', color: '#6b8273' }}>
                          Reg: ₹{(st.regularEarnings ?? 0).toLocaleString('en-IN')} · Sub: ₹{(st.substituteEarnings ?? 0).toLocaleString('en-IN')}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '14px 10px', fontWeight: 600 }}>₹{st.grossAmount.toLocaleString('en-IN')}</td>
                    <td style={{ padding: '14px 10px' }}>
                      {isPaid ? (
                        `₹${st.adjustments.toLocaleString('en-IN')}`
                      ) : (
                        <input
                          type="number"
                          value={adjustments[st.coachId] ?? st.adjustments}
                          onChange={(e) => setAdjustments((prev) => ({ ...prev, [st.coachId]: e.target.value }))}
                          style={{ width: 95, height: 36, padding: '0 8px', border: '1px solid #d4ded6', borderRadius: 6 }}
                          title="Positive for bonus/additional earnings, negative for deduction"
                        />
                      )}
                    </td>
                    <td style={{ padding: '14px 10px', fontWeight: 700 }}>₹{payable.toLocaleString('en-IN')}</td>
                    <td style={{ padding: '14px 10px' }}>
                      <span className={`session-tag ${isPaid ? 'done' : st.status === 'APPROVED' ? 'live' : 'next'}`}>
                        {st.status}
                      </span>
                      {st.paidAt && (
                        <div style={{ fontSize: '0.75rem', color: '#6b8273', marginTop: 4 }}>
                          {formatIstDate(st.paidAt)}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '14px 10px' }}>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {!isPaid && (
                          <>
                            <button
                              type="button"
                              disabled={busyCoachId === st.coachId}
                              onClick={() => handleGenerate(st.coachId)}
                              style={{
                                height: 36,
                                padding: '0 12px',
                                border: '1px solid #cce0d2',
                                background: '#f7faf8',
                                color: '#194a34',
                                borderRadius: 6,
                                fontWeight: 600,
                              }}
                            >
                              {st.isSaved ? 'Update' : 'Approve'}
                            </button>
                            {st.id && (
                              <button
                                type="button"
                                className="admin-action"
                                style={{ height: 36, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                                disabled={busyCoachId === st.coachId}
                                onClick={() => handleMarkPaid(st.id, st.coachId)}
                              >
                                <Check size={14} /> Mark Paid
                              </button>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => downloadPayslip(st, month)}
                          style={{
                            height: 36,
                            padding: '0 10px',
                            border: '1px solid #d4ded6',
                            background: '#fff',
                            color: '#194a34',
                            borderRadius: 6,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Download size={14} /> Payslip
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
