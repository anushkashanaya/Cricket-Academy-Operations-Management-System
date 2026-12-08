import api from './api.js';

const FEES_STORAGE_KEY = 'academy_fee_records';
const today = new Date().toISOString().slice(0, 10);

export const DEFAULT_FEES = [
  {
    id: 'fee-1',
    playerName: 'Aarav Sharma',
    guardianName: 'Ramesh Sharma',
    phone: '+91 98201 11223',
    batch: 'Under 14 · Cricket',
    package: 'U-14 Annual Membership',
    billedAmount: 24000,
    paidAmount: 24000,
    dueAmount: 0,
    status: 'PAID',
    dueDate: today,
    lastPaymentDate: today,
    payments: [
      {
        id: 'pay-1',
        amount: 4500,
        method: 'UPI',
        reference: 'UPI/2026/09421',
        paidAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
        note: 'Final settlement',
      },
    ],
  },
  {
    id: 'fee-2',
    playerName: 'Mira Patel',
    guardianName: 'Dhiren Patel',
    phone: '+91 98202 22334',
    batch: 'Under 16 · Cricket',
    package: 'U-16 Quarterly Training',
    billedAmount: 12000,
    paidAmount: 6000,
    dueAmount: 6000,
    status: 'PENDING',
    dueDate: today,
    lastPaymentDate: new Date(Date.now() - 25 * 86400 * 1000).toISOString(),
    payments: [
      {
        id: 'pay-2',
        amount: 6000,
        method: 'BANK_TRANSFER',
        reference: 'NEFT/HDFC/88319',
        paidAt: new Date(Date.now() - 25 * 86400 * 1000).toISOString(),
        note: 'Initial installment',
      },
    ],
  },
  {
    id: 'fee-3',
    playerName: 'Dev Malhotra',
    guardianName: 'Sanjay Malhotra',
    phone: '+91 98203 33445',
    batch: 'Advanced · Cricket',
    package: 'Advanced Semi-Annual',
    billedAmount: 18000,
    paidAmount: 10000,
    dueAmount: 8000,
    status: 'PENDING',
    dueDate: '2026-11-28',
    lastPaymentDate: new Date(Date.now() - 35 * 86400 * 1000).toISOString(),
    payments: [
      {
        id: 'pay-3',
        amount: 10000,
        method: 'CARD',
        reference: 'POS-TXN-4921',
        paidAt: new Date(Date.now() - 35 * 86400 * 1000).toISOString(),
        note: 'Mid-term renewal',
      },
    ],
  },
  {
    id: 'fee-4',
    playerName: 'Ishaan Verma',
    guardianName: 'Neelam Verma',
    phone: '+91 98204 44556',
    batch: 'Under 14 · Cricket',
    package: 'U-14 Monthly Coaching',
    billedAmount: 4500,
    paidAmount: 0,
    dueAmount: 4500,
    status: 'OVERDUE',
    dueDate: '2026-11-15',
    lastPaymentDate: null,
    payments: [],
  },
  {
    id: 'fee-5',
    playerName: 'Rohan Nair',
    guardianName: 'Girish Nair',
    phone: '+91 98205 55667',
    batch: 'Under 16 · Cricket',
    package: 'U-16 Annual Membership',
    billedAmount: 24000,
    paidAmount: 24000,
    dueAmount: 0,
    status: 'PAID',
    dueDate: '2026-11-10',
    lastPaymentDate: '2026-11-10',
    payments: [
      {
        id: 'pay-4',
        amount: 24000,
        method: 'UPI',
        reference: 'UPI/2026/01182',
        paidAt: new Date(Date.now() - 12 * 86400 * 1000).toISOString(),
        note: 'Annual full payment',
      },
    ],
  },
];

export function getStoredFees() {
  try {
    const raw = sessionStorage.getItem(FEES_STORAGE_KEY);
    if (!raw) {
      sessionStorage.setItem(FEES_STORAGE_KEY, JSON.stringify(DEFAULT_FEES));
      return DEFAULT_FEES;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_FEES;
  } catch {
    return DEFAULT_FEES;
  }
}

export function cacheStoredFees(records) {
  try {
    sessionStorage.setItem(FEES_STORAGE_KEY, JSON.stringify(records));
  } catch (error) {
    console.error('Failed to cache fees', error);
  }
}

export function saveStoredFees(records) {
  cacheStoredFees(records);
  window.dispatchEvent(new CustomEvent('academy:fees-updated', { detail: records }));
}

export async function getFees(filters = {}, { signal } = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.status && filters.status !== 'ALL') params.set('status', filters.status);
    if (filters.search) params.set('search', filters.search);

    const response = await api.get(`/fees?${params.toString()}`, { signal });
    if (response?.data?.fees) {
      cacheStoredFees(response.data.fees);
      return response.data.fees;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
  }

  let list = getStoredFees();
  if (filters.status && filters.status !== 'ALL') {
    list = list.filter((f) => f.status.toUpperCase() === filters.status.toUpperCase());
  }
  if (filters.search) {
    const q = filters.search.toLowerCase().trim();
    list = list.filter(
      (f) =>
        f.playerName.toLowerCase().includes(q) ||
        f.guardianName.toLowerCase().includes(q) ||
        f.package.toLowerCase().includes(q)
    );
  }
  return list;
}

export async function getFeeSummary({ signal } = {}) {
  try {
    const response = await api.get('/fees/summary', { signal });
    if (response?.data?.summary) {
      return response.data.summary;
    }
  } catch (err) {
    if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') throw err;
  }

  const fees = getStoredFees();
  const totalCollectedThisMonth = fees.reduce((acc, f) => acc + f.paidAmount, 0);
  const totalOutstanding = fees.reduce((acc, f) => acc + f.dueAmount, 0);
  const pendingCount = fees.filter((f) => f.status === 'PENDING' || f.status === 'OVERDUE').length;

  const recentPayments = [];
  for (const f of fees) {
    for (const p of f.payments || []) {
      recentPayments.push({ ...p, playerName: f.playerName, package: f.package });
    }
  }
  recentPayments.sort((a, b) => b.paidAt.localeCompare(a.paidAt));

  return {
    totalCollectedThisMonth,
    totalOutstanding,
    pendingCount,
    recentPayments: recentPayments.slice(0, 5),
  };
}

export async function recordPayment(paymentData) {
  try {
    const response = await api.post('/fees/payments', paymentData);
    if (response?.data) {
      window.dispatchEvent(new CustomEvent('academy:fees-updated'));
      return response.data;
    }
  } catch (err) {
    if (err.response?.data?.error?.message) {
      throw new Error(err.response.data.error.message);
    }
  }

  // Local fallback
  const fees = getStoredFees();
  const target = fees.find((f) => f.id === paymentData.feeId);
  if (!target) throw new Error('Fee record not found.');

  const amount = Number(paymentData.amount);
  const payment = {
    id: `pay-${Date.now()}`,
    amount,
    method: paymentData.method,
    reference: paymentData.reference || `TXN-${Date.now().toString().slice(-5)}`,
    paidAt: new Date().toISOString(),
    note: paymentData.note || '',
  };

  target.payments.push(payment);
  target.paidAmount += amount;
  target.dueAmount = Math.max(0, target.billedAmount - target.paidAmount);
  target.lastPaymentDate = payment.paidAt;
  target.status = target.dueAmount === 0 ? 'PAID' : 'PENDING';

  saveStoredFees([...fees]);
  return { feeRecord: target, payment };
}
