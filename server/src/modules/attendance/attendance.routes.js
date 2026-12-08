import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';

const checkInSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export function createAttendanceRouter(prisma) {
  const router = Router();
  router.use(requireAuth);

  // Coach views own attendance; Admin views all or filtered by coachId
  router.get('/', async (req, res, next) => {
    try {
      const where = {};
      if (req.auth.role === 'COACH') {
        const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
        if (!coach) return res.json({ records: [] });
        where.coachId = coach.id;
      } else if (req.query.coachId) {
        where.coachId = String(req.query.coachId);
      }

      const records = await prisma.coachAttendance.findMany({
        where,
        include: {
          coach: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { checkInAt: 'desc' },
        take: 100,
      });

      res.json({ records });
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

      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);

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
