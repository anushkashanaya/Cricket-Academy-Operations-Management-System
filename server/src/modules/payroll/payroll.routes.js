import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';
import { createNotification } from '../notifications/notifications.service.js';

const generatePayrollSchema = z.object({
  coachId: z.string().trim().min(1),
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Month must be in YYYY-MM format.'),
  adjustments: z.coerce.number().finite().default(0),
  note: z.string().trim().max(500).optional(),
});

const payPayrollSchema = z.object({
  method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'OTHER']).default('BANK_TRANSFER'),
  reference: z.string().trim().max(150).optional(),
});

function getMonthBounds(monthStr) {
  const now = new Date();
  const target = monthStr && /^\d{4}-\d{2}$/.test(monthStr)
    ? monthStr
    : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [year, month] = target.split('-').map(Number);
  const periodStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const periodEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  const periodEndDate = new Date(Date.UTC(year, month, 0, 0, 0, 0, 0));
  return { month: target, periodStart, periodEnd, periodEndDate };
}

async function buildCoachStatementPreview(prisma, coach, bounds) {
  const { periodStart, periodEnd, periodEndDate } = bounds;

  // Check if a historical payroll statement already exists for this period
  const existing = await prisma.payroll.findFirst({
    where: {
      coachId: coach.id,
      periodStart,
      periodEnd: periodEndDate,
      status: { not: 'VOID' },
    },
    include: {
      payments: true,
    },
  });

  if (existing) {
    const snap = typeof existing.snapshot === 'object' && existing.snapshot !== null ? existing.snapshot : {};
    return {
      id: existing.id,
      coachId: coach.id,
      coachName: `${coach.firstName} ${coach.lastName}`,
      email: coach.user?.email ?? null,
      type: existing.type,
      rateAmount: Number(snap.rateAmount ?? 0),
      completedSessions: Number(snap.completedSessions ?? 0),
      regularSessions: Number(snap.regularSessions ?? 0),
      substituteSessions: Number(snap.substituteSessions ?? 0),
      baseSalary: existing.type === 'MONTHLY_SALARY' ? Number(existing.grossAmount) : 0,
      grossAmount: Number(existing.grossAmount),
      adjustments: Number(existing.adjustments),
      netAmount: Number(existing.netAmount),
      status: existing.status,
      paidAt: existing.paidAt,
      paidById: existing.paidById,
      payments: existing.payments,
      isSaved: true,
    };
  }

  // Find applicable compensation rate for the period
  const rate = await prisma.compensationRate.findFirst({
    where: {
      coachId: coach.id,
      effectiveFrom: { lte: periodEnd },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: periodStart } }],
    },
    orderBy: { effectiveFrom: 'desc' },
  });

  // Completed sessions conducted by this coach (including as substitute)
  const completedSessionsList = await prisma.session.findMany({
    where: {
      coachId: coach.id,
      status: 'COMPLETED',
      scheduledStart: { gte: periodStart, lte: periodEnd },
    },
    select: { id: true, substituteCoachId: true, scheduledStart: true },
  });

  const completedSessions = completedSessionsList.length;
  const substituteSessions = completedSessionsList.filter((s) => s.substituteCoachId === coach.id).length;
  const regularSessions = completedSessions - substituteSessions;

  const type = rate?.type ?? 'PER_SESSION';
  const rateAmount = Number(rate?.amount ?? 0);
  const grossAmount = type === 'MONTHLY_SALARY' ? rateAmount : completedSessions * rateAmount;

  return {
    id: null,
    coachId: coach.id,
    coachName: `${coach.firstName} ${coach.lastName}`,
    email: coach.user?.email ?? null,
    type,
    rateAmount,
    completedSessions,
    regularSessions,
    substituteSessions,
    baseSalary: type === 'MONTHLY_SALARY' ? rateAmount : 0,
    grossAmount,
    adjustments: 0,
    netAmount: grossAmount,
    status: 'PREVIEW',
    paidAt: null,
    paidById: null,
    payments: [],
    isSaved: false,
  };
}

export function createPayrollRouter(prisma) {
  const router = Router();
  router.use(requireAuth);

  // =========================================================
  // COACH ENDPOINT
  // =========================================================

  router.get('/my', requireRole('COACH'), async (req, res, next) => {
    try {
      const coach = await prisma.coach.findUnique({
        where: { userId: req.auth.sub },
        include: { user: { select: { email: true } } },
      });
      if (!coach) {
        return res.status(404).json({ error: { code: 'COACH_NOT_FOUND', message: 'Coach profile not found.' } });
      }

      const bounds = getMonthBounds(req.query.month ? String(req.query.month) : undefined);
      const currentStatement = await buildCoachStatementPreview(prisma, coach, bounds);

      const previousStatements = await prisma.payroll.findMany({
        where: {
          coachId: coach.id,
          status: { not: 'VOID' },
        },
        include: { payments: true },
        orderBy: { periodStart: 'desc' },
        take: 12,
      });

      res.json({
        month: bounds.month,
        currentStatement,
        previousStatements: previousStatements.map((p) => {
          const snap = typeof p.snapshot === 'object' && p.snapshot !== null ? p.snapshot : {};
          return {
            id: p.id,
            periodStart: p.periodStart,
            periodEnd: p.periodEnd,
            type: p.type,
            rateAmount: Number(snap.rateAmount ?? 0),
            completedSessions: Number(snap.completedSessions ?? 0),
            substituteSessions: Number(snap.substituteSessions ?? 0),
            grossAmount: Number(p.grossAmount),
            adjustments: Number(p.adjustments),
            netAmount: Number(p.netAmount),
            status: p.status,
            paidAt: p.paidAt,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================
  // ADMIN ENDPOINTS
  // =========================================================

  router.get('/', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const bounds = getMonthBounds(req.query.month ? String(req.query.month) : undefined);
      const coaches = await prisma.coach.findMany({
        where: { status: 'ACTIVE' },
        include: { user: { select: { email: true } } },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      });

      const statements = await Promise.all(
        coaches.map((coach) => buildCoachStatementPreview(prisma, coach, bounds))
      );

      res.json({ month: bounds.month, statements });
    } catch (err) {
      next(err);
    }
  });

  router.post('/generate', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = generatePayrollSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid payroll input.' } });
      }

      const { coachId, month, adjustments, note } = parsed.data;
      const bounds = getMonthBounds(month);

      const coach = await prisma.coach.findUnique({
        where: { id: coachId },
        include: { user: { select: { email: true } } },
      });
      if (!coach) {
        return res.status(404).json({ error: { code: 'COACH_NOT_FOUND', message: 'Coach not found.' } });
      }

      const preview = await buildCoachStatementPreview(prisma, coach, bounds);
      if (preview.isSaved && preview.status === 'PAID') {
        return res.status(409).json({ error: { code: 'ALREADY_PAID', message: 'This payroll statement is already paid and locked.' } });
      }

      const netAmount = Math.max(0, preview.grossAmount + adjustments);

      const payroll = await prisma.$transaction(async (tx) => {
        if (preview.isSaved && preview.id) {
          return tx.payroll.update({
            where: { id: preview.id },
            data: {
              adjustments,
              netAmount,
              status: 'APPROVED',
              approvedById: req.auth.sub,
              approvedAt: new Date(),
              snapshot: {
                rateAmount: preview.rateAmount,
                completedSessions: preview.completedSessions,
                regularSessions: preview.regularSessions,
                substituteSessions: preview.substituteSessions,
                note: note || null,
              },
            },
          });
        }

        return tx.payroll.create({
          data: {
            coachId: coach.id,
            type: preview.type,
            periodStart: bounds.periodStart,
            periodEnd: bounds.periodEndDate,
            grossAmount: preview.grossAmount,
            adjustments,
            netAmount,
            status: 'APPROVED',
            approvedById: req.auth.sub,
            approvedAt: new Date(),
            snapshot: {
              rateAmount: preview.rateAmount,
              completedSessions: preview.completedSessions,
              regularSessions: preview.regularSessions,
              substituteSessions: preview.substituteSessions,
              note: note || null,
            },
          },
        });
      });

      res.status(201).json({ payroll });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/pay', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = payPayrollSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Invalid payment details.' } });
      }

      const result = await prisma.$transaction(async (tx) => {
        const payroll = await tx.payroll.findUnique({
          where: { id: req.params.id },
          include: { coach: { select: { id: true, userId: true, firstName: true, lastName: true } } },
        });
        if (!payroll) {
          throw { status: 404, code: 'NOT_FOUND', message: 'Payroll statement not found.' };
        }
        if (payroll.status === 'PAID') {
          throw { status: 409, code: 'ALREADY_PAID', message: 'This payroll statement has already been marked as paid.' };
        }
        if (payroll.status === 'VOID') {
          throw { status: 400, code: 'VOID_PAYROLL', message: 'Cannot pay a voided payroll statement.' };
        }

        const now = new Date();
        const updated = await tx.payroll.update({
          where: { id: payroll.id },
          data: {
            status: 'PAID',
            paidAt: now,
            paidById: req.auth.sub,
          },
        });

        const payment = await tx.coachPayment.create({
          data: {
            payrollId: payroll.id,
            amount: payroll.netAmount,
            method: parsed.data.method,
            reference: parsed.data.reference || null,
            paidAt: now,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: req.auth.sub,
            action: 'PAYROLL_PAID',
            entityType: 'Payroll',
            entityId: payroll.id,
            details: { amount: Number(payroll.netAmount), method: parsed.data.method },
          },
        });

        return { updated, payment, coach: payroll.coach };
      });

      if (result.coach?.userId) {
        await createNotification(prisma, {
          userId: result.coach.userId,
          title: 'Payroll payment recorded',
          body: `Your payroll statement of ₹${Number(result.updated.netAmount).toLocaleString('en-IN')} has been marked as Paid.`,
        });
      }

      res.json({ payroll: result.updated, payment: result.payment });
    } catch (err) {
      if (err?.status) {
        return res.status(err.status).json({ error: { code: err.code, message: err.message } });
      }
      next(err);
    }
  });

  return router;
}
