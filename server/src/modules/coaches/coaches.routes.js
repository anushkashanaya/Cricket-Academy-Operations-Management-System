import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';
import { getIstDayBounds } from '../../utils/ist.js';

const updateStatusSchema = z.object({
  status: z.enum(['In Session', 'Free', 'Absent']),
});

const createCoachSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  compensationType: z.enum(['MONTHLY_SALARY', 'PER_SESSION']).optional(),
  payRate: z.coerce.number().min(0).finite().optional().nullable(),
});

const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  compensationType: z.enum(['MONTHLY_SALARY', 'PER_SESSION']).optional(),
  payRate: z.coerce.number().min(0).finite().optional().nullable(),
});

const updatePayRateSchema = z.object({
  compensationType: z.enum(['MONTHLY_SALARY', 'PER_SESSION']),
  payRate: z.coerce.number().min(0).finite(),
});

function formatCoach(c) {
  const payRate = c.payRate !== null && c.payRate !== undefined ? Number(c.payRate) : null;
  const fallbackRate = c.rates?.[0] ? Number(c.rates[0].amount) : null;
  const effectiveRate = payRate !== null ? payRate : fallbackRate;
  const effectiveType = payRate !== null ? c.compensationType : (c.rates?.[0]?.type ?? c.compensationType ?? 'PER_SESSION');

  return {
    id: c.id,
    userId: c.userId,
    firstName: c.firstName,
    lastName: c.lastName,
    name: `${c.firstName} ${c.lastName}`.trim(),
    phone: c.phone,
    email: c.user?.email ?? null,
    status: c.status,
    compensationType: effectiveType,
    payRate: effectiveRate,
    rateConfigured: effectiveRate !== null,
    rate: effectiveRate !== null ? { type: effectiveType, amount: effectiveRate } : null,
    batches: c.batchAssignments ? c.batchAssignments.map((b) => b.batch.name) : [],
  };
}

export function createCoachesRouter(prisma) {
  const router = Router();

  // GET /api/coaches - List all active coaches from Prisma
  router.get('/', requireAuth, async (_req, res, next) => {
    try {
      const dbCoaches = await prisma.coach.findMany({
        where: { status: 'ACTIVE' },
        include: {
          user: { select: { email: true } },
          rates: { orderBy: { effectiveFrom: 'desc' }, take: 1 },
          batchAssignments: { include: { batch: { select: { id: true, name: true } } } },
        },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      });
      return res.json({ coaches: dbCoaches.map(formatCoach) });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/coaches/workload/overview - Admin view of workload distribution
  router.get('/workload/overview', requireAuth, requireRole('ADMIN'), async (_req, res, next) => {
    try {
      const { startUtc, endUtc } = getIstDayBounds();
      const coaches = await prisma.coach.findMany({
        where: { status: 'ACTIVE' },
        include: {
          sessions: {
            select: { id: true, status: true, scheduledStart: true, scheduledEnd: true },
          },
        },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      });

      const workload = coaches.map((c) => {
        const sessionsToday = c.sessions.filter(
          (s) => s.scheduledStart >= startUtc && s.scheduledStart <= endUtc && s.status !== 'CANCELLED'
        ).length;
        const completedSessions = c.sessions.filter((s) => s.status === 'COMPLETED');
        const coachingHours = completedSessions.reduce((sum, s) => {
          const hrs = Math.max(0, (new Date(s.scheduledEnd) - new Date(s.scheduledStart)) / (1000 * 60 * 60));
          return sum + hrs;
        }, 0);

        return {
          id: c.id,
          name: `${c.firstName} ${c.lastName}`.trim(),
          sessionsToday,
          totalSessions: completedSessions.length,
          coachingHours: Math.round(coachingHours * 10) / 10,
          status: c.status,
        };
      });

      return res.json({ workload });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/coaches/:id - Detailed profile for an individual coach
  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = req.params;
      const where = id === 'me' ? { userId: req.auth.sub } : { id };
      const coach = await prisma.coach.findUnique({
        where,
        include: {
          user: { select: { email: true, displayName: true } },
          rates: { orderBy: { effectiveFrom: 'desc' }, take: 1 },
          batchAssignments: { include: { batch: { select: { id: true, name: true } } } },
          attendance: { orderBy: { checkInAt: 'desc' }, take: 10 },
          sessions: {
            orderBy: { scheduledStart: 'desc' },
            take: 10,
            include: { batch: { select: { name: true } } },
          },
        },
      });

      if (!coach) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coach not found.' } });
      }

      if (req.auth.role === 'COACH' && coach.userId !== req.auth.sub) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Coaches can only view their own profile.' } });
      }

      return res.json({
        coach: {
          ...formatCoach(coach),
          attendanceHistory: coach.attendance,
          assignedSessions: coach.sessions,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/coaches - Register new coach (Admin only)
  router.post('/', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = createCoachSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Please provide valid coach details.' } });
      }

      let firstName = parsed.data.firstName;
      let lastName = parsed.data.lastName;
      if ((!firstName || !lastName) && parsed.data.name) {
        const parts = parsed.data.name.trim().split(/\s+/);
        firstName = firstName || parts[0] || 'Coach';
        lastName = lastName || parts.slice(1).join(' ') || '-';
      }
      if (!firstName) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Coach name is required.' } });
      }

      const newCoach = await prisma.coach.create({
        data: {
          firstName,
          lastName: lastName || '-',
          phone: parsed.data.phone ?? null,
          compensationType: parsed.data.compensationType ?? 'PER_SESSION',
          payRate: parsed.data.payRate ?? null,
        },
        include: {
          user: { select: { email: true } },
          rates: { orderBy: { effectiveFrom: 'desc' }, take: 1 },
          batchAssignments: { include: { batch: { select: { id: true, name: true } } } },
        },
      });

      return res.status(201).json({ coach: formatCoach(newCoach) });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/coaches/:id/pay-rate - Admin-only pay rate update
  router.patch('/:id/pay-rate', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = updatePayRateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Provide a valid compensationType and non-negative payRate.' } });
      }

      const existing = await prisma.coach.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coach not found.' } });
      }

      const updated = await prisma.coach.update({
        where: { id: existing.id },
        data: {
          compensationType: parsed.data.compensationType,
          payRate: parsed.data.payRate,
        },
        include: {
          user: { select: { email: true } },
          rates: { orderBy: { effectiveFrom: 'desc' }, take: 1 },
          batchAssignments: { include: { batch: { select: { id: true, name: true } } } },
        },
      });

      await prisma.auditLog.create({
        data: {
          actorId: req.auth.sub,
          action: 'COACH_PAY_RATE_UPDATED',
          entityType: 'Coach',
          entityId: updated.id,
          details: { compensationType: parsed.data.compensationType, payRate: parsed.data.payRate },
        },
      });

      return res.json({ coach: formatCoach(updated) });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/coaches/:id/profile - Update coach profile details
  router.patch('/:id/profile', requireAuth, async (req, res, next) => {
    try {
      const { id } = req.params;
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Invalid profile update payload.' } });
      }

      const targetWhere = id === 'me' ? { userId: req.auth.sub } : { id };
      const targetCoach = await prisma.coach.findUnique({ where: targetWhere });
      if (!targetCoach) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coach not found.' } });
      }

      if (req.auth.role === 'COACH') {
        if (targetCoach.userId !== req.auth.sub) {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Coaches can only update their own profile.' } });
        }
        if (parsed.data.payRate !== undefined || parsed.data.compensationType !== undefined) {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Coaches cannot modify their own pay rate or compensation type.' } });
        }
      }

      const updateData = {};
      if (parsed.data.firstName !== undefined) updateData.firstName = parsed.data.firstName;
      if (parsed.data.lastName !== undefined) updateData.lastName = parsed.data.lastName;
      if (parsed.data.name !== undefined && !parsed.data.firstName) {
        const parts = parsed.data.name.trim().split(/\s+/);
        updateData.firstName = parts[0] || targetCoach.firstName;
        updateData.lastName = parts.slice(1).join(' ') || targetCoach.lastName;
      }
      if (parsed.data.phone !== undefined) updateData.phone = parsed.data.phone;

      if (req.auth.role === 'ADMIN') {
        if (parsed.data.compensationType !== undefined) updateData.compensationType = parsed.data.compensationType;
        if (parsed.data.payRate !== undefined) updateData.payRate = parsed.data.payRate;
      }

      const updated = await prisma.coach.update({
        where: { id: targetCoach.id },
        data: updateData,
        include: {
          user: { select: { email: true } },
          rates: { orderBy: { effectiveFrom: 'desc' }, take: 1 },
          batchAssignments: { include: { batch: { select: { id: true, name: true } } } },
        },
      });

      return res.json({ coach: formatCoach(updated) });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/coaches/my/status & /api/coaches/:id/status
  const handleStatusUpdate = async (req, res, next) => {
    try {
      if (req.auth.role === 'ADMIN') {
        return res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'Administrators have view-only access to coach availability statuses. Coaches manage their own status.',
          },
        });
      }

      if (req.auth.role !== 'COACH') {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Only coaches can update their availability status.' },
        });
      }

      const parsed = updateStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: { code: 'INVALID_INPUT', message: 'Status must be "In Session", "Free", or "Absent".' },
        });
      }

      const myCoach = await prisma.coach.findUnique({ where: { userId: req.auth.sub } });
      if (!myCoach) {
        return res.status(404).json({
          error: { code: 'COACH_NOT_FOUND', message: 'Could not associate authenticated account with a coach profile.' },
        });
      }

      const { id } = req.params;
      if (id && id !== 'my' && id !== 'me' && id !== myCoach.id) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'You cannot modify another coach’s availability status.' },
        });
      }

      return res.json({
        ok: true,
        id: myCoach.id,
        status: parsed.data.status,
        coach: { ...formatCoach(myCoach), availabilityStatus: parsed.data.status },
      });
    } catch (err) {
      next(err);
    }
  };

  router.patch('/my/status', requireAuth, handleStatusUpdate);
  router.patch('/:id/status', requireAuth, handleStatusUpdate);

  return router;
}
