import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';
import { createNotification, notifyAdmins } from '../notifications/notifications.service.js';

const submitLeaveSchema = z.object({
  startsAt: z.string().min(1),
  endsAt: z.string().min(1),
  reason: z.string().trim().min(3, 'Please provide a reason (at least 3 characters).').max(1000),
});

const reviewLeaveSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().max(500).optional(),
});

const assignSubstituteSchema = z.object({
  substituteCoachId: z.string().trim().min(1, 'Select a substitute coach.'),
});

function parseDateRange(startsAtStr, endsAtStr) {
  const start = new Date(startsAtStr);
  const end = new Date(endsAtStr);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { error: 'Invalid start or end date.' };
  }
  // Normalize end to end of day if date-only string (YYYY-MM-DD)
  if (/^\d{4}-\d{2}-\d{2}$/.test(endsAtStr)) {
    end.setHours(23, 59, 59, 999);
  }
  if (start > end) {
    return { error: 'Start date must be on or before end date.' };
  }
  return { start, end };
}

export function createLeaveRouter(prisma) {
  const router = Router();
  router.use(requireAuth);

  // =========================================================
  // COACH ENDPOINTS
  // =========================================================

  router.get('/my', requireRole('COACH'), async (req, res, next) => {
    try {
      const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub } });
      if (!coach) {
        return res.status(404).json({ error: { code: 'COACH_NOT_FOUND', message: 'Coach profile not found.' } });
      }
      const requests = await prisma.leaveRequest.findMany({
        where: { coachId: coach.id },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ requests });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireRole('COACH'), async (req, res, next) => {
    try {
      const parsed = submitLeaveSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid leave request.' } });
      }

      const { start, end, error } = parseDateRange(parsed.data.startsAt, parsed.data.endsAt);
      if (error) {
        return res.status(400).json({ error: { code: 'INVALID_DATES', message: error } });
      }

      const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub } });
      if (!coach || coach.status !== 'ACTIVE') {
        return res.status(403).json({ error: { code: 'COACH_INACTIVE', message: 'Active coach profile required.' } });
      }

      // Prevent duplicate overlapping PENDING or APPROVED leave requests
      const overlapping = await prisma.leaveRequest.findFirst({
        where: {
          coachId: coach.id,
          status: { in: ['PENDING', 'APPROVED'] },
          startsAt: { lte: end },
          endsAt: { gte: start },
        },
      });
      if (overlapping) {
        return res.status(409).json({
          error: { code: 'OVERLAPPING_LEAVE', message: 'You already have a pending or approved leave request covering these dates.' },
        });
      }

      const leave = await prisma.leaveRequest.create({
        data: {
          coachId: coach.id,
          startsAt: start,
          endsAt: end,
          reason: parsed.data.reason,
          status: 'PENDING',
        },
      });

      await notifyAdmins(prisma, {
        title: 'New coach leave request',
        body: `${coach.firstName} ${coach.lastName} requested leave from ${start.toLocaleDateString()} to ${end.toLocaleDateString()}.`,
      });

      res.status(201).json({ leave });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/cancel', requireRole('COACH'), async (req, res, next) => {
    try {
      const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub } });
      if (!coach) {
        return res.status(404).json({ error: { code: 'COACH_NOT_FOUND', message: 'Coach profile not found.' } });
      }

      const existing = await prisma.leaveRequest.findFirst({
        where: { id: req.params.id, coachId: coach.id },
      });
      if (!existing) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Leave request not found.' } });
      }
      if (existing.status !== 'PENDING') {
        return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Only pending leave requests can be cancelled.' } });
      }

      const leave = await prisma.leaveRequest.update({
        where: { id: existing.id },
        data: { status: 'CANCELLED' },
      });
      res.json({ leave });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================
  // ADMIN ENDPOINTS
  // =========================================================

  router.get('/', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : undefined;
      const where = statusFilter && ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].includes(statusFilter)
        ? { status: statusFilter }
        : {};

      const requests = await prisma.leaveRequest.findMany({
        where,
        include: {
          coach: { select: { id: true, firstName: true, lastName: true, phone: true, user: { select: { email: true } } } },
        },
        orderBy: [{ status: 'asc' }, { startsAt: 'asc' }],
      });

      // Attach affected sessions for each leave request
      const enriched = await Promise.all(
        requests.map(async (lr) => {
          const affectedSessions = await prisma.session.findMany({
            where: {
              OR: [{ coachId: lr.coachId }, { originalCoachId: lr.coachId }],
              scheduledStart: { gte: lr.startsAt, lte: lr.endsAt },
              status: { in: ['SCHEDULED', 'RESCHEDULED'] },
            },
            include: {
              batch: { select: { id: true, name: true } },
              coach: { select: { id: true, firstName: true, lastName: true } },
              substituteCoach: { select: { id: true, firstName: true, lastName: true } },
            },
            orderBy: { scheduledStart: 'asc' },
          });
          const awaitingSubstituteCount = affectedSessions.filter(
            (s) => s.coachId === lr.coachId && !s.substituteCoachId
          ).length;

          return {
            ...lr,
            affectedSessions,
            awaitingSubstituteCount,
          };
        })
      );

      res.json({ requests: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/review', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = reviewLeaveSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Provide a valid review decision.' } });
      }

      const existing = await prisma.leaveRequest.findUnique({
        where: { id: req.params.id },
        include: { coach: { select: { id: true, userId: true, firstName: true, lastName: true } } },
      });
      if (!existing) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Leave request not found.' } });
      }
      if (existing.status !== 'PENDING') {
        return res.status(400).json({ error: { code: 'ALREADY_REVIEWED', message: 'This leave request has already been reviewed.' } });
      }

      const leave = await prisma.$transaction(async (tx) => {
        const updated = await tx.leaveRequest.update({
          where: { id: existing.id },
          data: {
            status: parsed.data.status,
            reviewNote: parsed.data.reviewNote || null,
            reviewedById: req.auth.sub,
            reviewedAt: new Date(),
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: req.auth.sub,
            action: `LEAVE_${parsed.data.status}`,
            entityType: 'LeaveRequest',
            entityId: existing.id,
            details: { reviewNote: parsed.data.reviewNote ?? null },
          },
        });

        return updated;
      });

      if (existing.coach?.userId) {
        await createNotification(prisma, {
          userId: existing.coach.userId,
          title: `Leave request ${parsed.data.status.toLowerCase()}`,
          body: `Your leave request (${existing.startsAt.toLocaleDateString()} – ${existing.endsAt.toLocaleDateString()}) was ${parsed.data.status.toLowerCase()}.${parsed.data.reviewNote ? ` Remark: ${parsed.data.reviewNote}` : ''}`,
        });
      }

      res.json({ leave });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================
  // SMART SUBSTITUTE FINDER & ASSIGNMENT
  // =========================================================

  router.get('/:id/affected-sessions', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const leave = await prisma.leaveRequest.findUnique({
        where: { id: req.params.id },
        include: { coach: { select: { id: true, firstName: true, lastName: true } } },
      });
      if (!leave) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Leave request not found.' } });
      }

      const sessions = await prisma.session.findMany({
        where: {
          OR: [{ coachId: leave.coachId }, { originalCoachId: leave.coachId }],
          scheduledStart: { gte: leave.startsAt, lte: leave.endsAt },
          status: { in: ['SCHEDULED', 'RESCHEDULED'] },
        },
        include: {
          batch: { select: { id: true, name: true, sport: { select: { name: true } } } },
          coach: { select: { id: true, firstName: true, lastName: true } },
          originalCoach: { select: { id: true, firstName: true, lastName: true } },
          substituteCoach: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { scheduledStart: 'asc' },
      });

      const activeCoaches = await prisma.coach.findMany({
        where: { status: 'ACTIVE', id: { not: leave.coachId } },
        select: { id: true, firstName: true, lastName: true },
      });

      const sessionsWithSuggestions = await Promise.all(
        sessions.map(async (session) => {
          const dayStart = new Date(session.scheduledStart);
          dayStart.setHours(0, 0, 0, 0);
          const dayEnd = new Date(session.scheduledStart);
          dayEnd.setHours(23, 59, 59, 999);

          const weekStart = new Date(dayStart);
          weekStart.setDate(weekStart.getDate() - 3);
          const weekEnd = new Date(dayEnd);
          weekEnd.setDate(weekEnd.getDate() + 3);

          const eligible = [];

          for (const candidate of activeCoaches) {
            // 1. Check approved leave covering session date
            const onLeave = await prisma.leaveRequest.findFirst({
              where: {
                coachId: candidate.id,
                status: 'APPROVED',
                startsAt: { lte: session.scheduledEnd },
                endsAt: { gte: session.scheduledStart },
              },
              select: { id: true },
            });
            if (onLeave) continue;

            // 2. Check overlapping session at the same time
            const overlap = await prisma.session.findFirst({
              where: {
                coachId: candidate.id,
                id: { not: session.id },
                status: { in: ['SCHEDULED', 'RESCHEDULED', 'COMPLETED'] },
                scheduledStart: { lt: session.scheduledEnd },
                scheduledEnd: { gt: session.scheduledStart },
              },
              select: { id: true },
            });
            if (overlap) continue;

            // 3. Calculate workload (day + week) for ranking least busy first
            const [daySessions, weekSessions] = await Promise.all([
              prisma.session.count({
                where: {
                  coachId: candidate.id,
                  status: { in: ['SCHEDULED', 'RESCHEDULED', 'COMPLETED'] },
                  scheduledStart: { gte: dayStart, lte: dayEnd },
                },
              }),
              prisma.session.count({
                where: {
                  coachId: candidate.id,
                  status: { in: ['SCHEDULED', 'RESCHEDULED', 'COMPLETED'] },
                  scheduledStart: { gte: weekStart, lte: weekEnd },
                },
              }),
            ]);

            eligible.push({
              coachId: candidate.id,
              name: `${candidate.firstName} ${candidate.lastName}`,
              daySessions,
              weekSessions,
            });
          }

          eligible.sort((a, b) => a.daySessions - b.daySessions || a.weekSessions - b.weekSessions || a.name.localeCompare(b.name));

          return {
            ...session,
            needsSubstitute: session.coachId === leave.coachId && !session.substituteCoachId,
            suggestions: eligible,
          };
        })
      );

      res.json({ leave, sessions: sessionsWithSuggestions });
    } catch (err) {
      next(err);
    }
  });

  router.post('/sessions/:sessionId/assign-substitute', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = assignSubstituteSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid substitute.' } });
      }

      const { substituteCoachId } = parsed.data;

      const result = await prisma.$transaction(async (tx) => {
        const session = await tx.session.findUnique({
          where: { id: req.params.sessionId },
          include: { batch: { select: { name: true } } },
        });
        if (!session) {
          throw { status: 404, code: 'SESSION_NOT_FOUND', message: 'Session not found.' };
        }
        if (!['SCHEDULED', 'RESCHEDULED'].includes(session.status)) {
          throw { status: 400, code: 'INVALID_SESSION_STATUS', message: 'Only scheduled or rescheduled sessions can be assigned a substitute.' };
        }

        const subCoach = await tx.coach.findUnique({
          where: { id: substituteCoachId },
          select: { id: true, firstName: true, lastName: true, status: true, userId: true },
        });
        if (!subCoach || subCoach.status !== 'ACTIVE') {
          throw { status: 400, code: 'COACH_UNAVAILABLE', message: 'Selected substitute coach is not active.' };
        }

        // Recheck approved leave
        const onLeave = await tx.leaveRequest.findFirst({
          where: {
            coachId: substituteCoachId,
            status: 'APPROVED',
            startsAt: { lte: session.scheduledEnd },
            endsAt: { gte: session.scheduledStart },
          },
        });
        if (onLeave) {
          throw { status: 409, code: 'COACH_ON_LEAVE', message: 'Selected coach has approved leave during this session.' };
        }

        // Recheck overlapping session (prevent double-booking)
        const overlap = await tx.session.findFirst({
          where: {
            coachId: substituteCoachId,
            id: { not: session.id },
            status: { in: ['SCHEDULED', 'RESCHEDULED', 'COMPLETED'] },
            scheduledStart: { lt: session.scheduledEnd },
            scheduledEnd: { gt: session.scheduledStart },
          },
        });
        if (overlap) {
          throw { status: 409, code: 'DOUBLE_BOOKING', message: 'Selected coach already has another session at this time.' };
        }

        const updatedSession = await tx.session.update({
          where: { id: session.id },
          data: {
            originalCoachId: session.originalCoachId ?? session.coachId,
            coachId: substituteCoachId,
            substituteCoachId,
            substituteAssignedAt: new Date(),
            substituteAssignedById: req.auth.sub,
          },
          include: {
            batch: { select: { name: true } },
            coach: { select: { id: true, firstName: true, lastName: true } },
            originalCoach: { select: { id: true, firstName: true, lastName: true } },
            substituteCoach: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: req.auth.sub,
            action: 'ASSIGN_SUBSTITUTE',
            entityType: 'Session',
            entityId: session.id,
            details: {
              originalCoachId: updatedSession.originalCoachId,
              substituteCoachId,
            },
          },
        });

        return { updatedSession, subCoach };
      });

      if (result.subCoach.userId) {
        await createNotification(prisma, {
          userId: result.subCoach.userId,
          title: 'Substitute session assigned',
          body: `You have been assigned as substitute for ${result.updatedSession.batch.name} on ${result.updatedSession.scheduledStart.toLocaleString()}.`,
        });
      }

      res.json({ session: result.updatedSession });
    } catch (err) {
      if (err?.status) {
        return res.status(err.status).json({ error: { code: err.code, message: err.message } });
      }
      next(err);
    }
  });

  return router;
}
