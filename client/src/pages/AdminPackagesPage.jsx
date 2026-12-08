import { useEffect, useState } from 'react';
import { CalendarDays, Download, MessageCircle } from 'lucide-react';
import api from '../services/api.js';

function downloadReceipt(f) {
  const lines = [
    'RX CRICKET ACADEMY - FEE RECEIPT',
    `Player: ${f.playerName}`,
    `Guardian: ${f.guardianName || '-'}`,
    `Package: ${f.package}`,
    `Billed Amount: INR ${f.billedAmount}`,
    `Paid Amount: INR ${f.paidAmount}`,
    `Due Amount: INR ${f.dueAmount}`,
    `Status: ${f.status}`,
    `Expiry Date: ${new Date(f.dueDate).toLocaleDateString()}`,
  ].join('\n');
  const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `receipt-${f.playerName.replace(/\s+/g, '-').toLowerCase()}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminPackagesPage() {
  const [fees, setFees] = useState([]);
  const [windowDays, setWindowDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const { data } = await api.get('/fees');
        if (active) setFees(data.fees ?? []);
      } catch (err) {
        if (active) setError(err.response?.data?.error?.message ?? 'Could not load packages and renewals.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  const now = new Date();
  const cutoff = new Date(now.getTime() + windowDays * 86400000);
  const expiring = fees.filter((f) => {
    const due = new Date(f.dueDate);
    return !Number.isNaN(due.getTime()) && due <= cutoff;
  });

  function whatsappUrl(f) {
    const phone = String(f.phone ?? '').replace(/\D/g, '');
    const text = encodeURIComponent(
      `Hello ${f.guardianName || f.playerName}, this is a reminder from RX Cricket Academy regarding ${f.package} (Due: ₹${f.dueAmount}).`
    );
    return `https://wa.me/${phone}?text=${text}`;
  }

  return (
    <main className="section-content">
      <div className="section-heading">
        <span className="section-icon"><CalendarDays size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · ADMIN</span>
          <h1>Packages &amp; Renewals</h1>
          <p>Track 7-day and 30-day expiring memberships, dues, and WhatsApp reminders.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}

      <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
        {[7, 30].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setWindowDays(d)}
            className={windowDays === d ? 'admin-action' : ''}
            style={windowDays === d ? undefined : { height: 40, padding: '0 16px', border: '1px solid #d4ded6', borderRadius: 8, background: '#fff' }}
          >
            Expiring in {d} days
          </button>
        ))}
      </div>

      <section className="admin-panel" style={{ padding: 24, overflowX: 'auto' }}>
        {loading ? (
          <p style={{ color: '#6b8273' }}>Loading packages…</p>
        ) : expiring.length === 0 ? (
          <div style={{ padding: '24px 0', color: '#6b8273' }}>No memberships expiring within {windowDays} days.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e5ede7', color: '#5d7465', fontSize: '0.875rem' }}>
                <th style={{ padding: '12px 10px' }}>Player</th>
                <th style={{ padding: '12px 10px' }}>Package</th>
                <th style={{ padding: '12px 10px' }}>Expiry Date</th>
                <th style={{ padding: '12px 10px' }}>Due</th>
                <th style={{ padding: '12px 10px' }}>Reminder</th>
              </tr>
            </thead>
            <tbody>
              {expiring.map((f) => (
                <tr key={f.id} style={{ borderBottom: '1px solid #edf2ee' }}>
                  <td style={{ padding: '12px 10px', fontWeight: 600 }}>{f.playerName}</td>
                  <td style={{ padding: '12px 10px' }}>{f.package}</td>
                  <td style={{ padding: '12px 10px' }}>{new Date(f.dueDate).toLocaleDateString()}</td>
                  <td style={{ padding: '12px 10px', fontWeight: 700 }}>₹{f.dueAmount.toLocaleString('en-IN')}</td>
                  <td style={{ padding: '12px 10px' }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => downloadReceipt(f)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: '1px solid #d4ded6', background: '#fff', color: '#194a34', borderRadius: 6, padding: '4px 8px', fontSize: '0.8125rem', fontWeight: 600 }}
                      >
                        <Download size={14} /> Receipt
                      </button>
                      {f.phone ? (
                        <a
                          href={whatsappUrl(f)}
                          target="_blank"
                          rel="noreferrer"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#194a34', fontWeight: 600, textDecoration: 'none' }}
                        >
                          <MessageCircle size={15} /> WhatsApp
                        </a>
                      ) : (
                        'No phone'
                      )}
                    </div>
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
