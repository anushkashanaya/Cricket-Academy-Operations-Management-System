import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';
import { getIstMonthBounds } from '../../utils/ist.js';
import { generateReceiptPdf } from '../../utils/pdf.js';

const recordPaymentSchema = z.object({
  enrollmentId: z.string().trim().min(1).optional(),
  feeId: z.string().trim().min(1).optional(),
  amount: z.coerce.number().positive('Amount must be greater than zero.'),
  method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'OTHER']).default('UPI'),
  reference: z.string().trim().max(150).optional(),
  note: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(1).max(100).optional(),
}).refine((data) => Boolean(data.enrollmentId || data.feeId), {
  message: 'Enrollment ID is required.',
});

function computeFeeRecord(e, now = new Date()) {
  const billedAmount = Number(e.billedAmount);
  const netPayments = e.payments.map((p) => {
    const reversed = (p.reversals ?? []).reduce((sum, r) => sum + Number(r.amount), 0);
    const effective = Math.max(0, Number(p.amount) - reversed);
    return {
      ...p,
      amount: Number(p.amount),
      effectiveAmount: effective,
      receiptNumber: `RXCA-RCPT-${p.id.slice(-8).toUpperCase()}`,
    };
  });
  const paidAmount = netPayments.reduce((sum, p) => sum + p.effectiveAmount, 0);
  const dueAmount = Math.max(0, billedAmount - paidAmount);
  const isOverdue = dueAmount > 0 && new Date(e.expiresAt) < now;
  const status = dueAmount === 0
    ? 'PAID'
    : isOverdue
      ? 'OVERDUE'
      : paidAmount > 0
        ? 'PARTIAL'
        : 'PENDING';

  const batchNames = (e.player?.batches ?? []).map((b) => b.batch?.name).filter(Boolean);

  return {
    id: e.id,
    playerId: e.player.id,
    playerName: `${e.player.firstName} ${e.player.lastName}`.trim(),
    guardianName: e.player.guardianName,
    phone: e.player.phone,
    batch: batchNames.join(', ') || 'General',
    package: e.package.name,
    billedAmount,
    paidAmount,
    dueAmount,
    status,
    dueDate: e.expiresAt,
    lastPaymentDate: netPayments[0]?.paidAt ?? null,
    payments: netPayments,
  };
}

export function createFeesRouter(prisma) {
  const router = Router();
  router.use(requireAuth, requireRole('ADMIN'));

  router.get('/', async (req, res, next) => {
    try {
      const enrollments = await prisma.enrollment.findMany({
        include: {
          player: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              guardianName: true,
              phone: true,
              batches: { include: { batch: { select: { name: true } } } },
            },
          },
          package: { select: { id: true, name: true } },
          payments: {
            include: { reversals: true },
            orderBy: { paidAt: 'desc' },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });

      const now = new Date();
      let fees = enrollments.map((e) => computeFeeRecord(e, now));

      const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : 'ALL';
      if (statusFilter !== 'ALL') {
        fees = fees.filter((f) => f.status === statusFilter);
      }

      const search = req.query.search ? String(req.query.search).toLowerCase().trim() : '';
      if (search) {
        fees = fees.filter(
          (f) =>
            f.playerName.toLowerCase().includes(search) ||
            (f.guardianName && f.guardianName.toLowerCase().includes(search)) ||
            f.package.toLowerCase().includes(search) ||
            (f.batch && f.batch.toLowerCase().includes(search))
        );
      }

      res.json({ fees });
    } catch (err) {
      next(err);
    }
  });

  router.get('/summary', async (_req, res, next) => {
    try {
      const { istStartUtc, istEndUtc } = getIstMonthBounds();
      const enrollments = await prisma.enrollment.findMany({
        include: {
          player: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              guardianName: true,
              phone: true,
              batches: { include: { batch: { select: { name: true } } } },
            },
          },
          package: { select: { id: true, name: true } },
          payments: {
            include: { reversals: true },
            orderBy: { paidAt: 'desc' },
          },
        },
      });

      const now = new Date();
      const fees = enrollments.map((e) => computeFeeRecord(e, now));

      let totalCollectedThisMonth = 0;
      const recentPayments = [];

      for (const f of fees) {
        for (const p of f.payments) {
          const paidAt = new Date(p.paidAt);
          if (paidAt >= istStartUtc && paidAt <= istEndUtc) {
            totalCollectedThisMonth += p.effectiveAmount;
          }
          recentPayments.push({
            id: p.id,
            receiptNumber: p.receiptNumber,
            amount: p.effectiveAmount,
            method: p.method,
            reference: p.reference,
            paidAt: p.paidAt,
            playerName: f.playerName,
            package: f.package,
            enrollmentId: f.id,
          });
        }
      }

      recentPayments.sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));

      const totalOutstanding = fees.reduce((sum, f) => sum + f.dueAmount, 0);
      const pendingCount = fees.filter((f) => ['PENDING', 'PARTIAL', 'OVERDUE'].includes(f.status)).length;

      res.json({
        summary: {
          totalCollectedThisMonth,
          totalOutstanding,
          pendingCount,
          recentPayments: recentPayments.slice(0, 8),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/payments', async (req, res, next) => {
    try {
      const parsed = recordPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid payment details.' } });
      }

      const enrollmentId = parsed.data.enrollmentId || parsed.data.feeId;
      const { amount, method, reference } = parsed.data;
      const idempotencyKey = parsed.data.idempotencyKey || `pay-${enrollmentId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const result = await prisma.$transaction(async (tx) => {
        const duplicate = await tx.playerPayment.findUnique({ where: { idempotencyKey } });
        if (duplicate) {
          throw { status: 409, code: 'DUPLICATE_PAYMENT', message: 'Duplicate payment request detected.' };
        }

        const enrollment = await tx.enrollment.findUnique({
          where: { id: enrollmentId },
          include: {
            player: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                guardianName: true,
                phone: true,
                batches: { include: { batch: { select: { name: true } } } },
              },
            },
            package: { select: { id: true, name: true } },
            payments: { include: { reversals: true }, orderBy: { paidAt: 'desc' } },
          },
        });
        if (!enrollment) {
          throw { status: 404, code: 'NOT_FOUND', message: 'Enrollment not found.' };
        }

        const currentFee = computeFeeRecord(enrollment);
        if (currentFee.dueAmount <= 0) {
          throw { status: 400, code: 'ALREADY_PAID', message: 'This enrollment is already fully paid.' };
        }
        if (amount > currentFee.dueAmount) {
          throw {
            status: 400,
            code: 'OVERPAYMENT',
            message: `Payment amount (₹${amount}) exceeds the remaining balance due (₹${currentFee.dueAmount}).`,
          };
        }

        const created = await tx.playerPayment.create({
          data: {
            enrollmentId,
            amount,
            method,
            reference: reference || null,
            idempotencyKey,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: req.auth.sub,
            action: 'PLAYER_PAYMENT_RECORDED',
            entityType: 'PlayerPayment',
            entityId: created.id,
            details: { enrollmentId, amount, method, reference: reference || null },
          },
        });

        const updatedEnrollment = await tx.enrollment.findUnique({
          where: { id: enrollmentId },
          include: {
            player: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                guardianName: true,
                phone: true,
                batches: { include: { batch: { select: { name: true } } } },
              },
            },
            package: { select: { id: true, name: true } },
            payments: { include: { reversals: true }, orderBy: { paidAt: 'desc' } },
          },
        });

        const feeRecord = computeFeeRecord(updatedEnrollment);
        return {
          payment: {
            ...created,
            amount: Number(created.amount),
            receiptNumber: `RXCA-RCPT-${created.id.slice(-8).toUpperCase()}`,
          },
          feeRecord,
        };
      });

      res.status(201).json(result);
    } catch (err) {
      if (err?.status) {
        return res.status(err.status).json({ error: { code: err.code, message: err.message } });
      }
      if (err?.code === 'P2002') {
        return res.status(409).json({ error: { code: 'DUPLICATE_PAYMENT', message: 'Duplicate payment entry rejected.' } });
      }
      next(err);
    }
  });

  // Download PDF receipt for a specific payment record
  router.get('/payments/:paymentId/receipt', async (req, res, next) => {
    try {
      const payment = await prisma.playerPayment.findUnique({
        where: { id: req.params.paymentId },
        include: {
          enrollment: {
            include: {
              player: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  guardianName: true,
                  phone: true,
                  batches: { include: { batch: { select: { name: true } } } },
                },
              },
              package: { select: { name: true } },
              payments: { include: { reversals: true } },
            },
          },
        },
      });

      if (!payment) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Payment record not found.' } });
      }

      const fee = computeFeeRecord(payment.enrollment);
      const receiptNumber = `RXCA-RCPT-${payment.id.slice(-8).toUpperCase()}`;
      const pdfBuffer = generateReceiptPdf({
        receiptNumber,
        playerName: fee.playerName,
        guardianName: fee.guardianName,
        phone: fee.phone,
        packageName: fee.package,
        amount: Number(payment.amount),
        billedAmount: fee.billedAmount,
        paidAmount: fee.paidAmount,
        dueAmount: fee.dueAmount,
        method: payment.method,
        reference: payment.reference,
        paidAt: payment.paidAt,
        status: fee.status,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${receiptNumber}.pdf"`);
      return res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  });

  // Download PDF receipt for an enrollment's latest payment (or statement if no payments yet)
  router.get('/:enrollmentId/receipt', async (req, res, next) => {
    try {
      const enrollment = await prisma.enrollment.findUnique({
        where: { id: req.params.enrollmentId },
        include: {
          player: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              guardianName: true,
              phone: true,
              batches: { include: { batch: { select: { name: true } } } },
            },
          },
          package: { select: { name: true } },
          payments: { include: { reversals: true }, orderBy: { paidAt: 'desc' } },
        },
      });

      if (!enrollment) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Enrollment record not found.' } });
      }

      const fee = computeFeeRecord(enrollment);
      const latestPayment = enrollment.payments[0] || null;
      const receiptNumber = latestPayment
        ? `RXCA-RCPT-${latestPayment.id.slice(-8).toUpperCase()}`
        : `RXCA-STMT-${enrollment.id.slice(-8).toUpperCase()}`;

      const pdfBuffer = generateReceiptPdf({
        receiptNumber,
        playerName: fee.playerName,
        guardianName: fee.guardianName,
        phone: fee.phone,
        packageName: fee.package,
        amount: latestPayment ? Number(latestPayment.amount) : fee.paidAmount,
        billedAmount: fee.billedAmount,
        paidAmount: fee.paidAmount,
        dueAmount: fee.dueAmount,
        method: latestPayment?.method ?? 'N/A',
        reference: latestPayment?.reference ?? null,
        paidAt: latestPayment?.paidAt ?? enrollment.createdAt,
        status: fee.status,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${receiptNumber}.pdf"`);
      return res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
