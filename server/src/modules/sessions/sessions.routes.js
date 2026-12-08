import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';
import { createNotification } from '../notifications/notifications.service.js';

const createSessionSchema = z.object({
  batchId: z.string().trim().min(1).optional(),
  batchName: z.string().trim().min(1).optional(),
  coachId: z.string().trim().min(1).nullable().optional(),
  scheduledStart: z.string().min(1),
  scheduledEnd: z.string().min(1),
  recurrenceWeeks: z.coerce.number().int().min(1).max(12).optional().default(1),
});

const updateSessionSchema = z.object({
  coachId: z.string().trim().min(1).nullable().optional(),
  scheduledStart: z.string().min(1).optional(),
  scheduledEnd: z.string().min(1).optional(),
  status: z.enum(['SCHEDULED', 'COMPLETED', 'MISSED', 'RESCHEDULED', 'CANCELLED']).optional(),
  cancellationReason: z.string().trim().max(500).nullable().optional(),
});

async function detectCoachClash(prisma, { coachId, start, end, excludeSessionId = null }) {
  if (!coachId) return null;

  const leaveClash = await prisma.leaveRequest.findFirst({
    where: {
      coachId,
      status: 'APPROVED',
      startsAt: { lte: end },
      endsAt: { gte: start },
    },
    select: { id: true, startsAt: true, endsAt: true },
  });
  if (leaveClash) {
    return `Coach has approved leave from ${leaveClash.startsAt.toLocaleDateString()} to ${leaveClash.endsAt.toLocaleDateString()}.`;
  }

  const sessionClash = await prisma.session.findFirst({
    where: {
      coachId,
      ...(excludeSessionId ? { id: { not: excludeSessionId } } : {}),
      status: { in: ['SCHEDULED', 'RESCHEDULED', 'COMPLETED'] },
      scheduledStart: { lt: end },
      scheduledEnd: { gt: start },
    },
    include: { batch: { select: { name: true } } },
  });
  if (sessionClash) {
    return `Coach already has "${sessionClash.batch.name}" at ${sessionClash.scheduledStart.toLocaleString()}.`;
  }

  return null;
}

export function createSessionsRouter(prisma) {
  const router = Router();
  router.use(requireAuth);

  // List sessions (Coach sees own assigned/substitute sessions; Admin sees all)
  router.get('/', async (req, res, next) => {
    try {
      const where = {};
      if (req.auth.role === 'COACH') {
        const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
        if (!coach) return res.json({ sessions: [], coachId: null });
        where.coachId = coach.id;
      } else if (req.query.coachId) {
        where.coachId = String(req.query.coachId);
      }

      if (req.query.status) {
        where.status = String(req.query.status).toUpperCase();
      }

      const sessions = await prisma.session.findMany({
        where,
        include: {
          batch: { select: { id: true, name: true, sport: { select: { name: true } } } },
          coach: { select: { id: true, firstName: true, lastName: true } },
          originalCoach: { select: { id: true, firstName: true, lastName: true } },
          substituteCoach: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { scheduledStart: 'asc' },
        take: 250,
      });

      res.json({ sessions });
    } catch (err) {
      next(err);
    }
  });

  // List batches for session creation & batch management
  router.get('/batches', async (_req, res, next) => {
    try {
      const batches = await prisma.batch.findMany({
        where: { status: 'ACTIVE' },
        include: {
          sport: { select: { id: true, name: true } },
          assignments: { include: { coach: { select: { id: true, firstName: true, lastName: true } } } },
          _count: { select: { players: true, sessions: true } },
        },
        orderBy: { name: 'asc' },
      });
      res.json({ batches });
    } catch (err) {
      next(err);
    }
  });

  // Create batch (Admin only)
  router.post('/batches', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      if (!name) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Batch name is required.' } });
      }
      const sport = await prisma.sport.upsert({
        where: { name: 'Cricket' },
        update: {},
        create: { name: 'Cricket' },
      });
      const batch = await prisma.batch.upsert({
        where: { sportId_name: { sportId: sport.id, name } },
        update: { status: 'ACTIVE' },
        create: { name, sportId: sport.id, status: 'ACTIVE' },
      });
      res.status(201).json({ batch });
    } catch (err) {
      next(err);
    }
  });

  // Check coach clash before creating/updating session (Admin only)
  router.get('/check-clash', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const { coachId, start, end, excludeId } = req.query;
      if (!coachId || !start || !end) {
        return res.json({ clash: null });
      }
      const startDate = new Date(String(start));
      const endDate = new Date(String(end));
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
        return res.json({ clash: null });
      }
      const clash = await detectCoachClash(prisma, {
        coachId: String(coachId),
        start: startDate,
        end: endDate,
        excludeSessionId: excludeId ? String(excludeId) : null,
      });
      res.json({ clash });
    } catch (err) {
      next(err);
    }
  });

  // Create single or recurring weekly sessions (Admin only)
  router.post('/', requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = createSessionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Provide valid session details.' } });
      }

      const start = new Date(parsed.data.scheduledStart);
      const end = new Date(parsed.data.scheduledEnd);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
        return res.status(400).json({ error: { code: 'INVALID_DATES', message: 'End time must be after start time.' } });
      }

      const weeks = parsed.data.recurrenceWeeks ?? 1;
      const coachId = parsed.data.coachId ?? null;

      // Check clashes across all recurring occurrences
      for (let w = 0; w < weeks; w += 1) {
        const occStart = new Date(start.getTime() + w * 7 * 86400000);
        const occEnd = new Date(end.getTime() + w * 7 * 86400000);
        const clash = await detectCoachClash(prisma, { coachId, start: occStart, end: occEnd });
        if (clash) {
          return res.status(409).json({
            error: {
              code: 'COACH_CLASH',
              message: weeks > 1 ? `Week ${w + 1} conflict: ${clash}` : clash,
            },
          });
        }
      }

      let batchId = parsed.data.batchId;
      if (!batchId) {
        const sport = await prisma.sport.upsert({
          where: { name: 'Cricket' },
          update: {},
          create: { name: 'Cricket' },
        });
        const batch = await prisma.batch.upsert({
          where: { sportId_name: { sportId: sport.id, name: parsed.data.batchName || 'General · Cricket' } },
          update: {},
          create: { name: parsed.data.batchName || 'General · Cricket', sportId: sport.id, status: 'ACTIVE' },
        });
        batchId = batch.id;
      }

      const createdSessions = await prisma.$transaction(async (tx) => {
        const items = [];
        for (let w = 0; w < weeks; w += 1) {
          const occStart = new Date(start.getTime() + w * 7 * 86400000);
          const occEnd = new Date(end.getTime() + w * 7 * 86400000);
          const s = await tx.session.create({
            data: {
              batchId,
              coachId,
              scheduledStart: occStart,
              scheduledEnd: occEnd,
              status: 'SCHEDULED',
            },
            include: {
              batch: { select: { id: true, name: true } },
              coach: { select: { id: true, userId: true, firstName: true, lastName: true } },
            },
          });
          items.push(s);
        }
        return items;
      });

      const first = createdSessions[0];
      if (first?.coach?.userId) {
        await createNotification(prisma, {
          userId: first.coach.userId,
          title: weeks > 1 ? `${weeks} recurring sessions scheduled` : 'New session scheduled',
          body: `${first.batch.name} starting ${start.toLocaleString()}${weeks > 1 ? ` (${weeks} weekly sessions)` : ''}.`,
        });
      }

      res.status(201).json({ session: first, sessions: createdSessions });
    } catch (err) {
      next(err);
    }
  });

  // Update, reschedule, complete, or cancel session
  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updateSessionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Invalid session update.' } });
      }

      const existing = await prisma.session.findUnique({
        where: { id: req.params.id },
        include: {
          batch: { select: { name: true } },
          coach: { select: { id: true, userId: true } },
        },
      });
      if (!existing) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found.' } });
      }

      if (req.auth.role === 'COACH') {
        const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
        if (!coach || existing.coachId !== coach.id) {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only update your own assigned sessions.' } });
        }
        if (parsed.data.status !== 'COMPLETED') {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Coaches can only mark assigned sessions as completed.' } });
        }
      }

      const nextCoachId = req.auth.role === 'ADMIN' && parsed.data.coachId !== undefined
        ? parsed.data.coachId
        : existing.coachId;
      const nextStart = req.auth.role === 'ADMIN' && parsed.data.scheduledStart
        ? new Date(parsed.data.scheduledStart)
        : existing.scheduledStart;
      const nextEnd = req.auth.role === 'ADMIN' && parsed.data.scheduledEnd
        ? new Date(parsed.data.scheduledEnd)
        : existing.scheduledEnd;

      if (req.auth.role === 'ADMIN' && parsed.data.status !== 'CANCELLED') {
        const clash = await detectCoachClash(prisma, {
          coachId: nextCoachId,
          start: nextStart,
          end: nextEnd,
          excludeSessionId: existing.id,
        });
        if (clash) {
          return res.status(409).json({ error: { code: 'COACH_CLASH', message: clash } });
        }
      }

      const data = {};
      if (req.auth.role === 'ADMIN') {
        if (parsed.data.coachId !== undefined) data.coachId = parsed.data.coachId;
        if (parsed.data.scheduledStart) data.scheduledStart = nextStart;
        if (parsed.data.scheduledEnd) data.scheduledEnd = nextEnd;
        if (parsed.data.cancellationReason !== undefined) data.cancellationReason = parsed.data.cancellationReason;
      }
      if (parsed.data.status) {
        data.status = parsed.data.status;
        if (parsed.data.status === 'COMPLETED' && !existing.actualEnd) {
          data.actualStart = existing.actualStart ?? existing.scheduledStart;
          data.actualEnd = new Date();
        }
      }

      const session = await prisma.session.update({
        where: { id: existing.id },
        data,
        include: {
          batch: { select: { id: true, name: true } },
          coach: { select: { id: true, userId: true, firstName: true, lastName: true } },
          originalCoach: { select: { id: true, firstName: true, lastName: true } },
          substituteCoach: { select: { id: true, firstName: true, lastName: true } },
        },
      });

      if (['CANCELLED', 'RESCHEDULED'].includes(session.status) && session.coach?.userId) {
        await createNotification(prisma, {
          userId: session.coach.userId,
          title: `Session ${session.status.toLowerCase()}`,
          body: `${session.batch.name} (${session.scheduledStart.toLocaleString()}) was ${session.status.toLowerCase()}.`,
        });
      }

      res.json({ session });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
