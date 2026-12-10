import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight, CircleDollarSign, Clock3, Download,
  FileText, Printer, Search, ShieldCheck, Users, Wallet, X,
} from 'lucide-react';
import { downloadReceiptPdf, getFees, getFeeSummary, recordPayment } from '../services/feeService.js';
import { formatIstDate } from '../utils/ist.js';
import PaginationControls from './PaginationControls.jsx';

const PAGE_SIZE = 15;

export default function AdminFees() {
  const [fees, setFees] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success');
  const abortRef = useRef(null);

  // Modals
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedFee, setSelectedFee] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    method: 'UPI',
    reference: '',
    note: '',
    idempotencyKey: '',
  });
  const [submittingPayment, setSubmittingPayment] = useState(false);

  const loadData = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const [feeList, summaryData] = await Promise.all([
        getFees({}, { signal: controller.signal }),
        getFeeSummary({ signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      setFees(Array.isArray(feeList) ? feeList : []);
      setSummary(summaryData || null);
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      console.error('Failed to load fee management records', err);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData();
    const handleUpdate = () => loadData();
    window.addEventListener('academy:fees-updated', handleUpdate);
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      window.removeEventListener('academy:fees-updated', handleUpdate);
    };
  }, [loadData]);

  const filteredFees = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return fees.filter((item) => {
      const matchesSearch =
        q === '' ||
        item.playerName.toLowerCase().includes(q) ||
        item.guardianName?.toLowerCase().includes(q) ||
        item.package?.toLowerCase().includes(q);

      const matchesStatus = statusFilter === 'ALL' || item.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [fees, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredFees.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedFees = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredFees.slice(start, start + PAGE_SIZE);
  }, [filteredFees, safePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const openPaymentModal = (feeRecord) => {
    setSelectedFee(feeRecord);
    setPaymentForm({
      amount: feeRecord.dueAmount > 0 ? String(feeRecord.dueAmount) : '',
      method: 'UPI',
      reference: '',
      note: '',
      idempotencyKey: `pay-${feeRecord.id}-${Date.now()}`,
    });
    setShowPaymentModal(true);
  };

  const openReceiptModal = (feeRecord, payment) => {
    setSelectedFee(feeRecord);
    setSelectedReceipt(payment || (feeRecord.payments && feeRecord.payments[0]) || null);
    setShowReceiptModal(true);
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFee || submittingPayment) return;

    setSubmittingPayment(true);
    try {
      const result = await recordPayment({
        enrollmentId: selectedFee.id,
        amount: Number(paymentForm.amount),
        method: paymentForm.method,
        reference: paymentForm.reference,
        note: paymentForm.note,
        idempotencyKey: paymentForm.idempotencyKey,
      });

      setNoticeType('success');
      setNotice(`Payment of ₹${Number(paymentForm.amount).toLocaleString('en-IN')} recorded for ${selectedFee.playerName}.`);
      setShowPaymentModal(false);
      await loadData();
      if (result?.payment) {
        openReceiptModal(result.feeRecord || selectedFee, result.payment);
      }
    } catch (err) {
      setNoticeType('error');
      setNotice(err.message || 'Failed to record payment.');
    } finally {
      setSubmittingPayment(false);
    }
  };

  return (
    <main className="section-content admin-fees-content">
      {/* Page Heading */}
      <div className="section-heading">
        <span className="section-icon">
          <CircleDollarSign size={24} />
        </span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · FINANCE</span>
          <h1>Fee Management</h1>
          <p>Membership billing, outstanding balances, manual payments, and receipt generation.</p>
        </div>
      </div>

      {/* PHASE 7: FINANCIAL SUMMARIES */}
      <section className="coaches-overview-grid" aria-label="Financial Summary Cards">
        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon green">
              <Wallet size={19} />
            </span>
            <span className="summary-card-tag green-tag">COLLECTED</span>
          </div>
          <span className="admin-metric-label">Collected This Month</span>
          <strong className="admin-metric-value">
            ₹{(summary?.totalCollectedThisMonth || 64000).toLocaleString()}
          </strong>
          <span className="admin-metric-meta up">
            <ArrowUpRight size={13} />
            <span>On track with monthly target</span>
          </span>
        </article>

        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon rose">
              <CircleDollarSign size={19} />
            </span>
            <span className="summary-card-tag rose-tag">DUE BALANCE</span>
          </div>
          <span className="admin-metric-label">Outstanding Fees</span>
          <strong className="admin-metric-value">
            ₹{(summary?.totalOutstanding || 18500).toLocaleString()}
          </strong>
          <span className="admin-metric-meta down">
            <Clock3 size={13} />
            <span>Across pending enrollments</span>
          </span>
        </article>

        <article className="admin-metric">
          <div className="admin-metric-head">
            <span className="admin-metric-icon gold">
              <Users size={19} />
            </span>
            <span className="summary-card-tag gold-tag">PENDING</span>
          </div>
          <span className="admin-metric-label">Pending Payments</span>
          <strong className="admin-metric-value">{summary?.pendingCount ?? 3}</strong>
          <span className="admin-metric-meta flat">
            <span>Requires parent follow-up</span>
          </span>
        </article>
      </section>

      {/* Main Fee Records Panel */}
      <section className="admin-panel fee-records-panel">
        <div className="panel-title-row coaches-panel-header">
          <div>
            <h2>Player Fee Records</h2>
            <p>Enrollment billing status and collection logs</p>
          </div>
          <div className="coaches-toolbar">
            {/* Search */}
            <div className="coaches-search-input">
              <Search size={14} aria-hidden="true" />
              <input
                type="text"
                placeholder="Search player, guardian, package..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Status Filter */}
            <div className="coaches-filter-pills" role="tablist">
              {['ALL', 'PAID', 'PENDING', 'OVERDUE'].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`filter-pill ${statusFilter === st ? 'active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Table */}
        {filteredFees.length === 0 ? (
          <div className="coaches-empty-state">
            <span className="empty-state-icon">
              <CircleDollarSign size={32} />
            </span>
            <h3>No fee records match</h3>
            <p>Try adjusting your search criteria or filter status.</p>
          </div>
        ) : (
          <div className="coaches-table-wrap">
            <table className="coaches-table fee-table">
              <thead>
                <tr>
                  <th>Player &amp; Guardian</th>
                  <th>Training Package</th>
                  <th>Billed Amount</th>
                  <th>Paid Amount</th>
                  <th>Outstanding Due</th>
                  <th>Due Date</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedFees.map((item) => (
                  <tr key={item.id} className="coaches-table-row">
                    <td>
                      <div className="fee-player-cell">
                        <strong>{item.playerName}</strong>
                        <small>Guardian: {item.guardianName} ({item.phone})</small>
                      </div>
                    </td>

                    <td>
                      <span className="fee-package-chip">{item.package}</span>
                    </td>

                    <td>₹{item.billedAmount.toLocaleString()}</td>

                    <td>
                      <strong className="text-green">₹{item.paidAmount.toLocaleString()}</strong>
                    </td>

                    <td>
                      <strong className={item.dueAmount > 0 ? 'text-rose' : 'text-muted'}>
                        ₹{item.dueAmount.toLocaleString()}
                      </strong>
                    </td>

                    <td>
                      <span className="fee-due-date">{formatIstDate(item.dueDate)}</span>
                    </td>

                    <td>
                      <span
                        className={`status-chip ${
                          item.status === 'PAID'
                            ? 'paid-chip'
                            : item.status === 'OVERDUE'
                            ? 'overdue-chip'
                            : 'pending-chip'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      <div className="fee-actions-cell">
                        {item.dueAmount > 0 && (
                          <button
                            type="button"
                            className="admin-action-btn-sm"
                            onClick={() => openPaymentModal(item)}
                          >
                            Record Payment
                          </button>
                        )}
                        {item.paidAmount > 0 && (
                          <button
                            type="button"
                            className="admin-action-receipt-btn"
                            title="View / Print Receipt"
                            onClick={() => openReceiptModal(item)}
                          >
                            <FileText size={14} /> Receipt
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="coaches-panel-footer">
          <div className="footer-summary">
            Showing <strong>{paginatedFees.length}</strong> of <strong>{filteredFees.length}</strong> player fee enrollments
          </div>
          <PaginationControls
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={filteredFees.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="records"
          />
        </div>
      </section>

      {/* RECORD MANUAL PAYMENT MODAL */}
      {showPaymentModal && selectedFee && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="pay-modal-title">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <span className="page-eyebrow">FEE COLLECTION</span>
                <h2 id="pay-modal-title">Record Payment</h2>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowPaymentModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handlePaymentSubmit} className="modal-form">
              <div className="fee-modal-player-box">
                <div>
                  <strong>{selectedFee.playerName}</strong>
                  <span>{selectedFee.package}</span>
                </div>
                <div className="fee-modal-due">
                  <small>Outstanding Balance</small>
                  <strong>₹{selectedFee.dueAmount.toLocaleString()}</strong>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="pay-amt">Payment Amount (₹) *</label>
                <input
                  id="pay-amt"
                  type="number"
                  min="1"
                  max={selectedFee.dueAmount || 50000}
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                  required
                />
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="pay-method">Payment Method *</label>
                  <select
                    id="pay-method"
                    value={paymentForm.method}
                    onChange={(e) => setPaymentForm({ ...paymentForm, method: e.target.value })}
                  >
                    <option value="UPI">UPI (Google Pay, PhonePe, Paytm)</option>
                    <option value="CASH">Cash in Hand</option>
                    <option value="BANK_TRANSFER">Bank Transfer (NEFT / IMPS)</option>
                    <option value="CARD">Debit / Credit Card</option>
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="pay-ref">Reference / Transaction ID</label>
                  <input
                    id="pay-ref"
                    type="text"
                    value={paymentForm.reference}
                    onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="pay-note">Payment Note</label>
                <input
                  id="pay-note"
                  type="text"
                  placeholder="e.g. Received by academy front desk"
                  value={paymentForm.note}
                  onChange={(e) => setPaymentForm({ ...paymentForm, note: e.target.value })}
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="admin-action-secondary"
                  onClick={() => setShowPaymentModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-action"
                  disabled={submittingPayment || !paymentForm.amount || Number(paymentForm.amount) <= 0}
                >
                  {submittingPayment ? 'Recording…' : 'Record Payment & Issue Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RECEIPT MODAL */}
      {showReceiptModal && selectedFee && selectedReceipt && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="receipt-title">
          <div className="modal-card receipt-modal-card">
            <div className="modal-header">
              <div>
                <span className="page-eyebrow">OFFICIAL RECEIPT</span>
                <h2 id="receipt-title">Payment Confirmation</h2>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowReceiptModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="receipt-paper" id="printable-receipt">
              <div className="receipt-head">
                <div className="receipt-brand">
                  <strong>RX Cricket Academy</strong>
                  <small>Academy Operations &amp; Coaching Center</small>
                </div>
                <div className="receipt-meta">
                  <span>Receipt #: {selectedReceipt.receiptNumber || `RXCA-RCPT-${String(selectedReceipt.id || selectedFee.id).slice(-8).toUpperCase()}`}</span>
                  <span>Date: {formatIstDate(selectedReceipt.paidAt || Date.now())}</span>
                </div>
              </div>

              <div className="receipt-divider" />

              <div className="receipt-body">
                <div className="receipt-row">
                  <span>Received From:</span>
                  <strong>{selectedFee.playerName}</strong>
                </div>
                <div className="receipt-row">
                  <span>Guardian Name:</span>
                  <span>{selectedFee.guardianName || '—'}</span>
                </div>
                <div className="receipt-row">
                  <span>Enrolled Package:</span>
                  <span>{selectedFee.package}</span>
                </div>
                <div className="receipt-row">
                  <span>Payment Mode:</span>
                  <span>{selectedReceipt.method}</span>
                </div>
                <div className="receipt-row">
                  <span>Transaction Ref:</span>
                  <span>{selectedReceipt.reference || 'N/A'}</span>
                </div>
              </div>

              <div className="receipt-divider" />

              <div className="receipt-total-row">
                <span>Total Amount Received:</span>
                <strong>₹{Number(selectedReceipt.amount || selectedFee.paidAmount).toLocaleString('en-IN')}</strong>
              </div>

              <div className="receipt-foot">
                <ShieldCheck size={16} />
                <span>Verified by RX Cricket Academy Finance Desk</span>
              </div>
            </div>

            <div className="modal-actions receipt-modal-actions">
              <button
                type="button"
                className="admin-action-secondary"
                onClick={() => setShowReceiptModal(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="admin-action-secondary"
                onClick={() => downloadReceiptPdf({
                  paymentId: selectedReceipt.id,
                  enrollmentId: selectedFee.id,
                  filenameHint: selectedFee.playerName,
                })}
              >
                <Download size={15} /> Download PDF
              </button>
              <button
                type="button"
                className="admin-action"
                onClick={() => window.print()}
              >
                <Printer size={15} /> Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className={`portal-toast ${noticeType === 'error' ? 'toast-error' : ''}`} role="status">
          {notice}
          <button type="button" onClick={() => setNotice('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </main>
  );
}
