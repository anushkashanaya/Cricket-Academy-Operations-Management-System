import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';
import { createNotification } from '../notifications/notifications.service.js';
import { getIstMonthBounds } from '../../utils/ist.js';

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

export async function calculateCoachPayrollData(prisma, coach, bounds) {
  const { istStartUtc, istEndUtc } = bounds;

  // Prefer coach.payRate if configured; otherwise fall back to CompensationRate
  let type = coach.compensationType ?? 'PER_SESSION';
  let rateAmount = coach.payRate !== null && coach.payRate !== undefined ? Number(coach.payRate) : null;
  let rateConfigured = rateAmount !== null && !Number.isNaN(rateAmount);

  if (!rateConfigured) {
    const rate = await prisma.compensationRate.findFirst({
      where: {
        coachId: coach.id,
        effectiveFrom: { lte: istEndUtc },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: istStartUtc } }],
      },
      orderBy: { effectiveFrom: 'desc' },
    });
    if (rate) {
      type = rate.type;
      rateAmount = Number(rate.amount);
      rateConfigured = true;
    } else {
      rateAmount = 0;
    }
  }

  // Completed sessions conducted by this coach (including as substitute)
  const completedSessionsList = await prisma.session.findMany({
    where: {
      coachId: coach.id,
      status: 'COMPLETED',
      scheduledStart: { gte: istStartUtc, lte: istEndUtc },
    },
    select: { id: true, substituteCoachId: true, scheduledStart: true },
  });

  // Deduplicate by session id to prevent duplicate payroll credits
  const uniqueSessions = Array.from(new Map(completedSessionsList.map((s) => [s.id, s])).values());
  const completedSessions = uniqueSessions.length;
  const substituteSessions = uniqueSessions.filter((s) => s.substituteCoachId === coach.id).length;
  const regularSessions = completedSessions - substituteSessions;

  const baseSalary = !rateConfigured || type !== 'MONTHLY_SALARY' ? 0 : rateAmount;
  const regularEarnings = !rateConfigured || type === 'MONTHLY_SALARY' ? 0 : regularSessions * rateAmount;
  const substituteEarnings = !rateConfigured || type === 'MONTHLY_SALARY' ? 0 : substituteSessions * rateAmount;
  const grossAmount = !rateConfigured
    ? 0
    : type === 'MONTHLY_SALARY'
      ? rateAmount
      : regularEarnings + substituteEarnings;

  return {
    type,
    rateAmount,
    rateConfigured,
    completedSessions,
    regularSessions,
    substituteSessions,
    baseSalary,
    regularEarnings,
    substituteEarnings,
    grossAmount,
  };
}

async function buildCoachStatementPreview(prisma, coach, bounds) {
  const { periodStart, periodEndDate } = bounds;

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
    const isDemo = Boolean(snap.note && String(snap.note).includes('[DEMO]'));

    // Locked PAID statements are returned verbatim without recalculation
    if (existing.status === 'PAID') {
      const rateAmount = Number(snap.rateAmount ?? 0);
      const completedSessions = Number(snap.completedSessions ?? 0);
      const regularSessions = Number(snap.regularSessions ?? Math.max(0, completedSessions - Number(snap.substituteSessions ?? 0)));
      const substituteSessions = Number(snap.substituteSessions ?? 0);
      const adjustments = Number(existing.adjustments);
      const grossAmount = Number(existing.grossAmount);
      const baseSalary = existing.type === 'MONTHLY_SALARY' ? grossAmount : 0;
      const regularEarnings = Number(snap.regularEarnings ?? (existing.type === 'PER_SESSION' ? regularSessions * rateAmount : 0));
      const substituteEarnings = Number(snap.substituteEarnings ?? (existing.type === 'PER_SESSION' ? substituteSessions * rateAmount : 0));

      return {
        id: existing.id,
        coachId: coach.id,
        coachName: `${coach.firstName} ${coach.lastName}`,
        email: coach.user?.email ?? null,
        type: existing.type,
        rateAmount,
        rateConfigured: snap.rateConfigured ?? (rateAmount > 0),
        completedSessions,
        regularSessions,
        substituteSessions,
        baseSalary,
        regularEarnings,
        substituteEarnings,
        additionalEarnings: Math.max(0, adjustments),
        deductions: Math.max(0, -adjustments),
        grossAmount,
        adjustments,
        netAmount: Number(existing.netAmount),
        status: existing.status,
        paidAt: existing.paidAt,
        paidById: existing.paidById,
        payments: existing.payments,
        isSaved: true,
        isDemo,
      };
    }

    // For non-PAID statements (DRAFT, UNDER_REVIEW, APPROVED), compute live breakdown
    const calc = await calculateCoachPayrollData(prisma, coach, bounds);
    const adjustments = Number(existing.adjustments);
    const netAmount = Math.max(0, calc.grossAmount + adjustments);
    return {
      id: existing.id,
      coachId: coach.id,
      coachName: `${coach.firstName} ${coach.lastName}`,
      email: coach.user?.email ?? null,
      type: calc.type,
      rateAmount: calc.rateAmount,
      rateConfigured: calc.rateConfigured,
      completedSessions: calc.completedSessions,
      regularSessions: calc.regularSessions,
      substituteSessions: calc.substituteSessions,
      baseSalary: calc.baseSalary,
      regularEarnings: calc.regularEarnings,
      substituteEarnings: calc.substituteEarnings,
      additionalEarnings: Math.max(0, adjustments),
      deductions: Math.max(0, -adjustments),
      grossAmount: calc.grossAmount,
      adjustments,
      netAmount,
      status: existing.status,
      paidAt: existing.paidAt,
      paidById: existing.paidById,
      payments: existing.payments,
      isSaved: true,
      isDemo,
    };
  }

  const calc = await calculateCoachPayrollData(prisma, coach, bounds);

  return {
    id: null,
    coachId: coach.id,
    coachName: `${coach.firstName} ${coach.lastName}`,
    email: coach.user?.email ?? null,
    type: calc.type,
    rateAmount: calc.rateAmount,
    rateConfigured: calc.rateConfigured,
    completedSessions: calc.completedSessions,
    regularSessions: calc.regularSessions,
    substituteSessions: calc.substituteSessions,
    baseSalary: calc.baseSalary,
    regularEarnings: calc.regularEarnings,
    substituteEarnings: calc.substituteEarnings,
    additionalEarnings: 0,
    deductions: 0,
    grossAmount: calc.grossAmount,
    adjustments: 0,
    netAmount: calc.grossAmount,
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

      const bounds = getIstMonthBounds(req.query.month ? String(req.query.month) : undefined);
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
          const rateAmount = Number(snap.rateAmount ?? 0);
          const completedSessions = Number(snap.completedSessions ?? 0);
          const substituteSessions = Number(snap.substituteSessions ?? 0);
          const regularSessions = Number(snap.regularSessions ?? Math.max(0, completedSessions - substituteSessions));
          const adjustments = Number(p.adjustments);
          const grossAmount = Number(p.grossAmount);
          return {
            id: p.id,
            periodStart: p.periodStart,
            periodEnd: p.periodEnd,
            type: p.type,
            rateAmount,
            completedSessions,
            regularSessions,
            substituteSessions,
            baseSalary: p.type === 'MONTHLY_SALARY' ? grossAmount : 0,
            regularEarnings: Number(snap.regularEarnings ?? (p.type === 'PER_SESSION' ? regularSessions * rateAmount : 0)),
            substituteEarnings: Number(snap.substituteEarnings ?? (p.type === 'PER_SESSION' ? substituteSessions * rateAmount : 0)),
            additionalEarnings: Math.max(0, adjustments),
            deductions: Math.max(0, -adjustments),
            grossAmount,
            adjustments,
            netAmount: Number(p.netAmount),
            status: p.status,
            paidAt: p.paidAt,
            isDemo: Boolean(snap.note && String(snap.note).includes('[DEMO]')),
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
      const bounds = getIstMonthBounds(req.query.month ? String(req.query.month) : undefined);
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
      const bounds = getIstMonthBounds(month);

      const coach = await prisma.coach.findUnique({
        where: { id: coachId },
        include: { user: { select: { email: true } } },
      });
      if (!coach) {
        return res.status(404).json({ error: { code: 'COACH_NOT_FOUND', message: 'Coach not found.' } });
      }

      const existing = await prisma.payroll.findFirst({
        where: {
          coachId: coach.id,
          periodStart: bounds.periodStart,
          periodEnd: bounds.periodEndDate,
          status: { not: 'VOID' },
        },
      });
      if (existing && existing.status === 'PAID') {
        return res.status(409).json({ error: { code: 'ALREADY_PAID', message: 'This payroll statement is already paid and locked.' } });
      }

      // Always recalculate live grossAmount before approval
      const calc = await calculateCoachPayrollData(prisma, coach, bounds);
      const netAmount = Math.max(0, calc.grossAmount + adjustments);

      const payroll = await prisma.$transaction(async (tx) => {
        if (existing) {
          return tx.payroll.update({
            where: { id: existing.id },
            data: {
              type: calc.type,
              grossAmount: calc.grossAmount,
              adjustments,
              netAmount,
              status: 'APPROVED',
              approvedById: req.auth.sub,
              approvedAt: new Date(),
              snapshot: {
                rateAmount: calc.rateAmount,
                rateConfigured: calc.rateConfigured,
                completedSessions: calc.completedSessions,
                regularSessions: calc.regularSessions,
                substituteSessions: calc.substituteSessions,
                baseSalary: calc.baseSalary,
                regularEarnings: calc.regularEarnings,
                substituteEarnings: calc.substituteEarnings,
                note: note || null,
              },
            },
          });
        }

        return tx.payroll.create({
          data: {
            coachId: coach.id,
            type: calc.type,
            periodStart: bounds.periodStart,
            periodEnd: bounds.periodEndDate,
            grossAmount: calc.grossAmount,
            adjustments,
            netAmount,
            status: 'APPROVED',
            approvedById: req.auth.sub,
            approvedAt: new Date(),
            snapshot: {
              rateAmount: calc.rateAmount,
              rateConfigured: calc.rateConfigured,
              completedSessions: calc.completedSessions,
              regularSessions: calc.regularSessions,
              substituteSessions: calc.substituteSessions,
              baseSalary: calc.baseSalary,
              regularEarnings: calc.regularEarnings,
              substituteEarnings: calc.substituteEarnings,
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
          include: { coach: true },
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

        let grossAmount = Number(payroll.grossAmount);
        let netAmount = Number(payroll.netAmount);
        let nextType = payroll.type;
        let nextSnapshot = payroll.snapshot;

        if (typeof tx.session?.findMany === 'function' && payroll.coach) {
          const monthKey = new Date(payroll.periodStart).toISOString().slice(0, 7);
          const bounds = getIstMonthBounds(monthKey);
          const calc = await calculateCoachPayrollData(tx, payroll.coach, bounds);
          const adjustments = Number(payroll.adjustments ?? 0);
          grossAmount = calc.grossAmount;
          netAmount = Math.max(0, grossAmount + adjustments);
          nextType = calc.type;
          const prevSnap = typeof payroll.snapshot === 'object' && payroll.snapshot !== null ? payroll.snapshot : {};
          nextSnapshot = {
            ...prevSnap,
            rateAmount: calc.rateAmount,
            rateConfigured: calc.rateConfigured,
            completedSessions: calc.completedSessions,
            regularSessions: calc.regularSessions,
            substituteSessions: calc.substituteSessions,
            baseSalary: calc.baseSalary,
            regularEarnings: calc.regularEarnings,
            substituteEarnings: calc.substituteEarnings,
          };
        }

        const now = new Date();
        const updated = await tx.payroll.update({
          where: { id: payroll.id },
          data: {
            type: nextType,
            grossAmount,
            netAmount,
            snapshot: nextSnapshot,
            status: 'PAID',
            paidAt: now,
            paidById: req.auth.sub,
          },
        });

        const payment = await tx.coachPayment.create({
          data: {
            payrollId: payroll.id,
            amount: netAmount,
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
            details: { amount: netAmount, method: parsed.data.method },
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
