import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';
import { createNotification, notifyAdmins } from '../notifications/notifications.service.js';
import { getIstDayBounds } from '../../utils/ist.js';

const submitLeaveSchema = z.object({
  type: z.enum(['WORK', 'PERSONAL', 'SICK']).default('PERSONAL'),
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
  expectedSubstituteCoachId: z.string().trim().nullable().optional(),
});

function parseDateRange(startsAtStr, endsAtStr) {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(startsAtStr)
    ? new Date(`${startsAtStr}T00:00:00+05:30`)
    : new Date(startsAtStr);
  const end = /^\d{4}-\d{2}-\d{2}$/.test(endsAtStr)
    ? new Date(`${endsAtStr}T23:59:59.999+05:30`)
    : new Date(endsAtStr);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { error: 'Invalid start or end date.' };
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
      const enriched = await Promise.all(
        requests.map(async (lr) => {
          const affectedSessions = await prisma.session.findMany({
            where: {
              OR: [{ coachId: lr.coachId }, { originalCoachId: lr.coachId }],
              scheduledStart: { lte: lr.endsAt },
              scheduledEnd: { gte: lr.startsAt },
              status: { in: ['SCHEDULED', 'RESCHEDULED'] },
            },
            include: {
              batch: { select: { id: true, name: true } },
              substituteCoach: { select: { id: true, firstName: true, lastName: true } },
            },
            orderBy: { scheduledStart: 'asc' },
          });
          return { ...lr, affectedSessions };
        })
      );
      res.json({ requests: enriched });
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
          type: parsed.data.type,
          startsAt: start,
          endsAt: end,
          reason: parsed.data.reason,
          status: 'PENDING',
        },
      });

      const affectedSessions = await prisma.session.findMany({
        where: {
          coachId: coach.id,
          scheduledStart: { lte: end },
          scheduledEnd: { gte: start },
          status: { in: ['SCHEDULED', 'RESCHEDULED'] },
        },
        include: {
          batch: { select: { id: true, name: true } },
        },
        orderBy: { scheduledStart: 'asc' },
      });

      await notifyAdmins(prisma, {
        title: `New ${parsed.data.type.toLowerCase()} leave request`,
        body: `${coach.firstName} ${coach.lastName} requested ${parsed.data.type.toLowerCase()} leave (${affectedSessions.length} session(s) affected).`,
      });

      res.status(201).json({ leave, affectedSessions });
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
              scheduledStart: { lte: lr.endsAt },
              scheduledEnd: { gte: lr.startsAt },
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
            (s) => s.coachId === lr.coachId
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
          body: `Your leave request (${existing.startsAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} – ${existing.endsAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}) was ${parsed.data.status.toLowerCase()}.${parsed.data.reviewNote ? ` Remark: ${parsed.data.reviewNote}` : ''}`,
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

      if (leave.status !== 'APPROVED') {
        return res.json({ leave, sessions: [], requiresApproval: true });
      }

      const sessions = await prisma.session.findMany({
        where: {
          OR: [{ coachId: leave.coachId }, { originalCoachId: leave.coachId }],
          scheduledStart: { lte: leave.endsAt },
          scheduledEnd: { gte: leave.startsAt },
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
        select: {
          id: true,
          firstName: true,
          lastName: true,
          specialization: true,
          batchAssignments: { select: { batchId: true } },
        },
      });

      const sessionsWithSuggestions = await Promise.all(
        sessions.map(async (session) => {
          const { startUtc: dayStart, endUtc: dayEnd } = getIstDayBounds(new Date(session.scheduledStart));
          const weekStart = new Date(dayStart.getTime() - 3 * 86400000);
          const weekEnd = new Date(dayEnd.getTime() + 3 * 86400000);

          const eligible = [];
          const excludedSummary = { onLeave: 0, timeClash: 0, totalCandidates: 0 };

          // Check if an assigned substitute is themselves on approved leave
          let substituteOnLeave = false;
          if (session.substituteCoachId && session.coachId && session.coachId !== leave.coachId) {
            const subLeave = await prisma.leaveRequest.findFirst({
              where: {
                coachId: session.coachId,
                status: 'APPROVED',
                startsAt: { lte: session.scheduledEnd },
                endsAt: { gte: session.scheduledStart },
              },
              select: { id: true },
            });
            substituteOnLeave = Boolean(subLeave);
          }

          for (const candidate of activeCoaches) {
            if (
              candidate.id === session.coachId ||
              (session.originalCoachId && candidate.id === session.originalCoachId) ||
              (session.substituteCoachId && candidate.id === session.substituteCoachId)
            ) {
              continue;
            }
            excludedSummary.totalCandidates += 1;

            // 1. Check approved leave covering session window
            const onLeave = await prisma.leaveRequest.findFirst({
              where: {
                coachId: candidate.id,
                status: 'APPROVED',
                startsAt: { lte: session.scheduledEnd },
                endsAt: { gte: session.scheduledStart },
              },
              select: { id: true },
            });
            if (onLeave) {
              excludedSummary.onLeave += 1;
              continue;
            }

            // 2. Check overlapping session at the same time
            const overlap = await prisma.session.findFirst({
              where: {
                OR: [{ coachId: candidate.id }, { substituteCoachId: candidate.id }],
                id: { not: session.id },
                status: { in: ['SCHEDULED', 'RESCHEDULED', 'COMPLETED'] },
                scheduledStart: { lt: session.scheduledEnd },
                scheduledEnd: { gt: session.scheduledStart },
              },
              select: { id: true },
            });
            if (overlap) {
              excludedSummary.timeClash += 1;
              continue;
            }

            // 3. Calculate workload (day + week) and batch familiarity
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

            const batchAssigned = candidate.batchAssignments.some((b) => b.batchId === session.batchId);
            const workloadLevel = daySessions === 0 && weekSessions <= 2
              ? 'Low'
              : daySessions <= 1 && weekSessions <= 4
                ? 'Moderate'
                : 'High';
            const batchNote = batchAssigned
              ? `Assigned to ${session.batch?.name || 'batch'}`
              : 'Available for cross-batch cover';
            const specNote = candidate.specialization ? ` · ${candidate.specialization}` : '';
            const eligibilityReason = `Available (no leave or time clash) · ${batchNote}${specNote}`;

            eligible.push({
              coachId: candidate.id,
              name: `${candidate.firstName} ${candidate.lastName}`,
              specialization: candidate.specialization || null,
              batchAssigned,
              daySessions,
              weekSessions,
              workloadLevel,
              eligibilityReason,
            });
          }

          // Rank by least workload (daySessions, weekSessions), breaking ties with batch familiarity
          eligible.sort((a, b) =>
            a.daySessions - b.daySessions ||
            a.weekSessions - b.weekSessions ||
            Number(b.batchAssigned) - Number(a.batchAssigned) ||
            a.name.localeCompare(b.name)
          );

          return {
            ...session,
            substituteOnLeave,
            needsSubstitute: session.coachId === leave.coachId || substituteOnLeave,
            suggestions: eligible,
            excludedSummary,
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

      const { substituteCoachId, expectedSubstituteCoachId } = parsed.data;

      const result = await prisma.$transaction(async (tx) => {
        // Acquire row locks in consistent order (Session -> Coach) when backed by MySQL
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM Session WHERE id = ${req.params.sessionId} FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM Coach WHERE id = ${substituteCoachId} FOR UPDATE`;
        }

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
        if (!session.coachId && !session.originalCoachId) {
          throw { status: 400, code: 'NO_ORIGINAL_COACH', message: 'Cannot assign a substitute to an unassigned session.' };
        }
        if (expectedSubstituteCoachId !== undefined && (session.substituteCoachId ?? null) !== expectedSubstituteCoachId) {
          throw {
            status: 409,
            code: 'STALE_ASSIGNMENT',
            message: 'This session’s substitute assignment was updated by another administrator. Recommendations have been refreshed.',
          };
        }

        const originalCoachId = session.originalCoachId ?? session.coachId;
        if (session.substituteCoachId === substituteCoachId) {
          throw { status: 409, code: 'ALREADY_ASSIGNED', message: 'This substitute coach is already assigned to this session.' };
        }
        if (substituteCoachId === originalCoachId || substituteCoachId === session.coachId) {
          throw { status: 400, code: 'INVALID_SUBSTITUTE', message: 'Substitute coach must be different from the original coach.' };
        }

        const leaveCoachIds = Array.from(new Set([session.coachId, originalCoachId].filter(Boolean)));
        const approvedLeave = await tx.leaveRequest.findFirst({
          where: {
            coachId: leaveCoachIds.length === 1 ? leaveCoachIds[0] : { in: leaveCoachIds },
            status: 'APPROVED',
            startsAt: { lte: session.scheduledEnd },
            endsAt: { gte: session.scheduledStart },
          },
        });
        if (!approvedLeave) {
          throw { status: 400, code: 'LEAVE_NOT_APPROVED', message: 'Cannot assign a substitute unless the coach has an approved leave request covering this session.' };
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
            OR: [{ coachId: substituteCoachId }, { substituteCoachId }],
            id: { not: session.id },
            status: { in: ['SCHEDULED', 'RESCHEDULED', 'COMPLETED'] },
            scheduledStart: { lt: session.scheduledEnd },
            scheduledEnd: { gt: session.scheduledStart },
          },
        });
        if (overlap) {
          throw { status: 409, code: 'DOUBLE_BOOKING', message: 'Selected coach already has another session at this time.' };
        }

        const previousSubstituteCoachId = session.substituteCoachId;
        const updatedSession = await tx.session.update({
          where: { id: session.id },
          data: {
            originalCoachId,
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
              previousSubstituteCoachId: previousSubstituteCoachId ?? null,
            },
          },
        });

        return { updatedSession, subCoach, previousSubstituteCoachId };
      }, { isolationLevel: 'ReadCommitted' });

      if (result.subCoach.userId) {
        await createNotification(prisma, {
          userId: result.subCoach.userId,
          title: 'Substitute session assigned',
          body: `You have been assigned as substitute for ${result.updatedSession.batch.name} on ${result.updatedSession.scheduledStart.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`,
        });
      }

      if (result.previousSubstituteCoachId && result.previousSubstituteCoachId !== substituteCoachId) {
        const prevSub = await prisma.coach.findUnique({
          where: { id: result.previousSubstituteCoachId },
          select: { userId: true },
        });
        if (prevSub?.userId) {
          await createNotification(prisma, {
            userId: prevSub.userId,
            title: 'Substitute assignment changed',
            body: `You are no longer assigned as substitute for ${result.updatedSession.batch.name} on ${result.updatedSession.scheduledStart.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`,
          });
        }
      }

      if (result.updatedSession.originalCoachId) {
        const origCoach = await prisma.coach.findUnique({
          where: { id: result.updatedSession.originalCoachId },
          select: { userId: true },
        });
        if (origCoach?.userId) {
          await createNotification(prisma, {
            userId: origCoach.userId,
            title: 'Substitute assigned for your session',
            body: `${result.subCoach.firstName} ${result.subCoach.lastName} will cover ${result.updatedSession.batch.name} while you are on leave.`,
          });
        }
      }

      res.json({ session: result.updatedSession });
    } catch (err) {
      if (err?.status) {
        return res.status(err.status).json({ error: { code: err.code, message: err.message } });
      }
      next(err);
    }
  });

  router.delete('/sessions/:sessionId/assign-substitute', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const result = await prisma.$transaction(async (tx) => {
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM Session WHERE id = ${req.params.sessionId} FOR UPDATE`;
        }

        const session = await tx.session.findUnique({
          where: { id: req.params.sessionId },
          include: { batch: { select: { name: true } } },
        });
        if (!session) {
          throw { status: 404, code: 'SESSION_NOT_FOUND', message: 'Session not found.' };
        }
        if (!['SCHEDULED', 'RESCHEDULED'].includes(session.status)) {
          throw { status: 400, code: 'INVALID_SESSION_STATUS', message: 'Cannot remove substitute from a completed or cancelled session.' };
        }
        if (!session.substituteCoachId || !session.originalCoachId) {
          throw { status: 400, code: 'NO_SUBSTITUTE_ASSIGNED', message: 'No substitute coach is currently assigned to this session.' };
        }

        const removedSubstituteCoachId = session.substituteCoachId;
        const restoredCoachId = session.originalCoachId;

        const updatedSession = await tx.session.update({
          where: { id: session.id },
          data: {
            coachId: restoredCoachId,
            originalCoachId: null,
            substituteCoachId: null,
            substituteAssignedAt: null,
            substituteAssignedById: null,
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
            action: 'UNASSIGN_SUBSTITUTE',
            entityType: 'Session',
            entityId: session.id,
            details: {
              restoredCoachId,
              removedSubstituteCoachId,
            },
          },
        });

        return { updatedSession, removedSubstituteCoachId };
      }, { isolationLevel: 'ReadCommitted' });

      const removedSub = await prisma.coach.findUnique({
        where: { id: result.removedSubstituteCoachId },
        select: { userId: true },
      });
      if (removedSub?.userId) {
        await createNotification(prisma, {
          userId: removedSub.userId,
          title: 'Substitute assignment cancelled',
          body: `Your substitute assignment for ${result.updatedSession.batch.name} on ${result.updatedSession.scheduledStart.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST was cancelled.`,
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
