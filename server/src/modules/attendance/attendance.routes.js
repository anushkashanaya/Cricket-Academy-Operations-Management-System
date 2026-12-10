import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';
import { getIstDayBounds } from '../../utils/ist.js';

const checkInSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export function createAttendanceRouter(prisma) {
  const router = Router();
  router.use(requireAuth);

  // Coach views own attendance (+ approved leaves & completed sessions); Admin views all or filtered by coachId
  router.get('/', async (req, res, next) => {
    try {
      const where = {};
      let targetCoachId = null;
      if (req.auth.role === 'COACH') {
        const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
        if (!coach) return res.json({ records: [], leaves: [], completedSessions: [] });
        where.coachId = coach.id;
        targetCoachId = coach.id;
      } else if (req.query.coachId) {
        where.coachId = String(req.query.coachId);
        targetCoachId = String(req.query.coachId);
      }

      const records = await prisma.coachAttendance.findMany({
        where,
        include: {
          coach: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { checkInAt: 'desc' },
        take: 150,
      });

      let leaves = [];
      let completedSessions = [];
      if (targetCoachId && prisma.leaveRequest && prisma.session) {
        [leaves, completedSessions] = await Promise.all([
          prisma.leaveRequest.findMany({
            where: { coachId: targetCoachId, status: 'APPROVED' },
            select: { id: true, type: true, startsAt: true, endsAt: true, reason: true },
            orderBy: { startsAt: 'desc' },
          }),
          prisma.session.findMany({
            where: { coachId: targetCoachId, status: 'COMPLETED' },
            select: { id: true, scheduledStart: true, scheduledEnd: true },
            orderBy: { scheduledStart: 'desc' },
          }),
        ]);
      }

      res.json({ records, leaves, completedSessions });
    } catch (err) {
      next(err);
    }
  });

  // Coach check-in
  router.post('/check-in', requireRole('COACH'), async (req, res, next) => {
    try {
      const parsed = checkInSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Invalid check-in note.' } });
      }

      const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
      if (!coach) {
        return res.status(404).json({ error: { code: 'COACH_NOT_FOUND', message: 'Coach profile not found.' } });
      }

      const { startUtc: todayStart, endUtc: todayEnd } = getIstDayBounds();

      const existing = await prisma.coachAttendance.findFirst({
        where: {
          coachId: coach.id,
          checkInAt: { gte: todayStart, lte: todayEnd },
        },
      });
      if (existing) {
        return res.status(409).json({ error: { code: 'ALREADY_CHECKED_IN', message: 'You have already checked in today.' } });
      }

      const record = await prisma.coachAttendance.create({
        data: {
          coachId: coach.id,
          checkInAt: new Date(),
          note: parsed.data.note || null,
        },
      });

      res.status(201).json({ record });
    } catch (err) {
      next(err);
    }
  });

  // Coach check-out
  router.post('/check-out', requireRole('COACH'), async (req, res, next) => {
    try {
      const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
      if (!coach) {
        return res.status(404).json({ error: { code: 'COACH_NOT_FOUND', message: 'Coach profile not found.' } });
      }

      const openRecord = await prisma.coachAttendance.findFirst({
        where: { coachId: coach.id, checkOutAt: null },
        orderBy: { checkInAt: 'desc' },
      });
      if (!openRecord) {
        return res.status(400).json({ error: { code: 'NOT_CHECKED_IN', message: 'No active check-in found.' } });
      }

      const record = await prisma.coachAttendance.update({
        where: { id: openRecord.id },
        data: { checkOutAt: new Date() },
      });

      res.json({ record });
    } catch (err) {
      next(err);
    }
  });

  // Admin: correct or update a coach attendance record with audit log
  router.patch('/:id', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const { checkInAt, checkOutAt, note } = req.body ?? {};
      const existing = await prisma.coachAttendance.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Attendance record not found.' } });
      }

      const record = await prisma.$transaction(async (tx) => {
        const updated = await tx.coachAttendance.update({
          where: { id: existing.id },
          data: {
            checkInAt: checkInAt ? new Date(checkInAt) : existing.checkInAt,
            checkOutAt: checkOutAt !== undefined ? (checkOutAt ? new Date(checkOutAt) : null) : existing.checkOutAt,
            note: note !== undefined ? note : existing.note,
          },
          include: { coach: { select: { id: true, firstName: true, lastName: true } } },
        });

        await tx.auditLog.create({
          data: {
            actorId: req.auth.sub,
            action: 'ATTENDANCE_CORRECTED',
            entityType: 'CoachAttendance',
            entityId: existing.id,
            details: { checkInAt, checkOutAt, note },
          },
        });

        return updated;
      });

      res.json({ record });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
