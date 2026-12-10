import api from './api.js';

export async function getFees(filters = {}, { signal } = {}) {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'ALL') params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);

  const response = await api.get(`/fees?${params.toString()}`, { signal });
  return response?.data?.fees ?? [];
}

export async function getFeeSummary({ signal } = {}) {
  const response = await api.get('/fees/summary', { signal });
  return response?.data?.summary ?? {
    totalCollectedThisMonth: 0,
    totalOutstanding: 0,
    pendingCount: 0,
    recentPayments: [],
  };
}

export async function recordPayment(paymentData) {
  try {
    const response = await api.post('/fees/payments', {
      enrollmentId: paymentData.enrollmentId || paymentData.feeId,
      amount: Number(paymentData.amount),
      method: paymentData.method,
      reference: paymentData.reference || undefined,
      note: paymentData.note || undefined,
      idempotencyKey: paymentData.idempotencyKey || undefined,
    });
    window.dispatchEvent(new CustomEvent('academy:fees-updated'));
    return response.data;
  } catch (err) {
    throw new Error(err.response?.data?.error?.message || 'Failed to record payment.');
  }
}

export async function downloadReceiptPdf({ paymentId, enrollmentId, filenameHint }) {
  const endpoint = paymentId
    ? `/fees/payments/${paymentId}/receipt`
    : `/fees/${enrollmentId}/receipt`;
  const response = await api.get(endpoint, { responseType: 'blob' });
  const blob = new Blob([response.data], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = (filenameHint || paymentId || enrollmentId || 'receipt')
    .replace(/\s+/g, '-')
    .toLowerCase();
  a.download = `rxca-receipt-${safeName}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
