import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';

const recordPaymentSchema = z.object({
  enrollmentId: z.string().trim().min(1),
  amount: z.coerce.number().positive('Amount must be greater than zero.'),
  method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'OTHER']).default('UPI'),
  reference: z.string().trim().max(150).optional(),
  idempotencyKey: z.string().trim().min(1).max(100).optional(),
});

export function createFeesRouter(prisma) {
  const router = Router();
  router.use(requireAuth, requireRole('ADMIN'));

  router.get('/', async (_req, res, next) => {
    try {
      const enrollments = await prisma.enrollment.findMany({
        include: {
          player: { select: { id: true, firstName: true, lastName: true, guardianName: true, phone: true } },
          package: { select: { id: true, name: true } },
          payments: { orderBy: { paidAt: 'desc' } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });

      const fees = enrollments.map((e) => {
        const billedAmount = Number(e.billedAmount);
        const paidAmount = e.payments.reduce((sum, p) => sum + Number(p.amount), 0);
        const dueAmount = Math.max(0, billedAmount - paidAmount);
        return {
          id: e.id,
          playerId: e.player.id,
          playerName: `${e.player.firstName} ${e.player.lastName}`.trim(),
          guardianName: e.player.guardianName,
          phone: e.player.phone,
          package: e.package.name,
          billedAmount,
          paidAmount,
          dueAmount,
          status: dueAmount === 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'PENDING',
          dueDate: e.expiresAt,
          payments: e.payments,
        };
      });

      res.json({ fees });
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

      const { enrollmentId, amount, method, reference } = parsed.data;
      const idempotencyKey = parsed.data.idempotencyKey || `pay-${enrollmentId}-${Date.now()}`;

      const payment = await prisma.$transaction(async (tx) => {
        const enrollment = await tx.enrollment.findUnique({ where: { id: enrollmentId } });
        if (!enrollment) {
          throw { status: 404, code: 'NOT_FOUND', message: 'Enrollment not found.' };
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
            details: { enrollmentId, amount, method },
          },
        });

        return created;
      });

      res.status(201).json({ payment });
    } catch (err) {
      if (err?.status) {
        return res.status(err.status).json({ error: { code: err.code, message: err.message } });
      }
      next(err);
    }
  });

  return router;
}
