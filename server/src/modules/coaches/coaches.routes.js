import { Router } from 'express';
import { z } from 'zod';
import { store } from '../../data/store.js';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';

const updateStatusSchema = z.object({
  status: z.enum(['In Session', 'Free', 'Absent']),
});

const createCoachSchema = z.object({
  name: z.string().trim().min(2).max(100),
  role: z.string().trim().optional(),
  specialization: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  experience: z.string().trim().optional(),
  bio: z.string().trim().optional(),
  batches: z.array(z.string()).optional(),
});

export function createCoachesRouter(prisma) {
  const router = Router();

  // GET /api/coaches - List all active coaches from Prisma (with fallback if needed)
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
      const coaches = dbCoaches.map((c) => ({
        id: c.id,
        userId: c.userId,
        firstName: c.firstName,
        lastName: c.lastName,
        name: `${c.firstName} ${c.lastName}`.trim(),
        phone: c.phone,
        email: c.user?.email ?? null,
        status: c.status,
        rate: c.rates[0] ? { type: c.rates[0].type, amount: Number(c.rates[0].amount) } : null,
        batches: c.batchAssignments.map((b) => b.batch.name),
      }));
      return res.json({ coaches });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/coaches/workload/overview - Admin view of workload distribution
  router.get('/workload/overview', async (_req, res, next) => {
    try {
      const coaches = store.getCoaches();
      const workload = coaches.map((c) => ({
        id: c.id,
        name: c.name,
        role: c.role,
        specialization: c.specialization,
        sessionsToday: c.sessionsToday,
        totalSessions: c.totalSessions,
        coachingHours: c.coachingHours,
        status: c.status,
      }));
      return res.json({ workload });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/coaches/:id - Detailed profile for an individual coach
  router.get('/:id', async (req, res, next) => {
    try {
      const { id } = req.params;
      const coach = store.getCoachById(id);
      if (!coach) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coach not found.' } });
      }

      // Fetch attendance history for this coach
      const attendanceHistory = store.getAttendance({ coachId: id }).slice(0, 10);
      // Fetch assigned sessions for this coach
      const assignedSessions = store.getSessions({ coachId: id }).slice(0, 10);

      return res.json({
        coach: {
          ...coach,
          attendanceHistory,
          assignedSessions,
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

      const newCoach = store.addCoach(parsed.data, req.auth);
      return res.status(201).json({ coach: newCoach });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/coaches/:id/profile - Update coach profile details
  router.patch('/:id/profile', requireAuth, async (req, res, next) => {
    try {
      const { id } = req.params;
      // Coaches can only edit their own profile; Admin can edit any
      if (req.auth.role === 'COACH') {
        const myCoach = store.getCoachByUserId(req.auth.sub) || (req.auth.coachId ? store.getCoachById(req.auth.coachId) : null);
        if (!myCoach || (id !== 'me' && id !== myCoach.id)) {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Coaches can only update their own profile.' } });
        }
      }

      const targetId = id === 'me' ? (req.auth.coachId || store.getCoachByUserId(req.auth.sub)?.id) : id;
      const updated = store.updateCoachProfile(targetId, req.body, req.auth);
      if (!updated) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coach not found.' } });
      }

      return res.json({ coach: updated });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/coaches/my/status & /api/coaches/:id/status
  // CRITICAL REQUIREMENT (Phase 3):
  // 1. Admin must be VIEW ONLY - reject status update attempts by Admin with 403 Forbidden.
  // 2. Coaches can ONLY update their own status. Never trust an ID from client params.
  const handleStatusUpdate = async (req, res, next) => {
    try {
      // 1. Enforce View-Only for Admin
      if (req.auth.role === 'ADMIN') {
        return res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'Administrators have view-only access to coach availability statuses. Coaches manage their own status.',
          },
        });
      }

      // 2. Enforce authentication and resolve the logged-in coach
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

      // Resolve own coach record securely
      let myCoach = null;
      if (req.auth.coachId) {
        myCoach = store.getCoachById(req.auth.coachId);
      }
      if (!myCoach && req.auth.sub) {
        myCoach = store.getCoachByUserId(req.auth.sub);
      }
      if (!myCoach) {
        // Fallback: match by email
        myCoach = store.getCoaches().find((c) => c.email.toLowerCase() === req.auth.email.toLowerCase());
      }

      if (!myCoach) {
        return res.status(404).json({
          error: { code: 'COACH_NOT_FOUND', message: 'Could not associate authenticated account with a coach profile.' },
        });
      }

      // If a coach passes an ID in URL params, check that it matches their own ID
      const { id } = req.params;
      if (id && id !== 'my' && id !== 'me' && id !== myCoach.id) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'You cannot modify another coach’s availability status.' },
        });
      }

      const { status } = parsed.data;
      const updatedCoach = store.updateCoachStatus(myCoach.id, status, req.auth);

      return res.json({ ok: true, id: myCoach.id, status: updatedCoach.status, coach: updatedCoach });
    } catch (err) {
      if (err.message && (err.message.includes('Cannot set status') || err.message.includes('must check in'))) {
        return res.status(400).json({ error: { code: 'INVALID_TRANSITION', message: err.message } });
      }
      next(err);
    }
  };

  router.patch('/my/status', requireAuth, handleStatusUpdate);
  router.patch('/:id/status', requireAuth, handleStatusUpdate);

  return router;
}
