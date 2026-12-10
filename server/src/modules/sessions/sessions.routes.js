import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';
import { createNotification } from '../notifications/notifications.service.js';
import { getIstDayBounds } from '../../utils/ist.js';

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
      let currentCoachId = null;
      if (req.auth.role === 'COACH') {
        const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
        if (!coach) return res.json({ sessions: [], coachId: null });
        currentCoachId = coach.id;
        where.OR = [{ coachId: coach.id }, { substituteCoachId: coach.id }];
      } else if (req.query.coachId) {
        where.coachId = String(req.query.coachId);
      }

      if (req.query.upcoming === 'true') {
        where.status = { in: ['SCHEDULED', 'RESCHEDULED'] };
        where.scheduledEnd = { gt: new Date() };
      } else if (req.query.status) {
        where.status = String(req.query.status).toUpperCase();
      }

      const include = {
        batch: {
          select: {
            id: true,
            name: true,
            sport: { select: { name: true } },
            _count: { select: { players: true } },
          },
        },
        coach: { select: { id: true, firstName: true, lastName: true } },
        originalCoach: { select: { id: true, firstName: true, lastName: true } },
        substituteCoach: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { attendance: true } },
      };

      if (prisma.sessionNote) {
        include.notes = {
          ...(currentCoachId ? { where: { coachId: currentCoachId } } : {}),
          select: {
            id: true,
            coachId: true,
            content: true,
            updatedAt: true,
            coach: { select: { firstName: true, lastName: true } },
          },
        };
      }

      const rawSessions = await prisma.session.findMany({
        where,
        include,
        orderBy: { scheduledStart: 'asc' },
        take: 250,
      });

      const sessions = rawSessions.map((s) => ({
        ...s,
        myNote: currentCoachId
          ? (s.notes?.find((n) => n.coachId === currentCoachId) ?? null)
          : (s.notes?.[0] ?? null),
      }));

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
        const isAssignedOrSubstitute = coach && (existing.coachId === coach.id || existing.substituteCoachId === coach.id);
        if (!isAssignedOrSubstitute) {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only update your own assigned sessions.' } });
        }
        if (parsed.data.status !== 'COMPLETED') {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Coaches can only mark assigned sessions as completed.' } });
        }
      }

      if (parsed.data.status === 'COMPLETED') {
        if (existing.status === 'COMPLETED') {
          return res.status(409).json({ error: { code: 'ALREADY_COMPLETED', message: 'Session is already marked as completed.' } });
        }
        if (existing.status === 'CANCELLED') {
          return res.status(400).json({ error: { code: 'SESSION_CANCELLED', message: 'Cannot complete a cancelled session.' } });
        }
        if (!['SCHEDULED', 'RESCHEDULED'].includes(existing.status)) {
          return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Only scheduled or rescheduled sessions can be marked as completed.' } });
        }
        if (new Date(existing.scheduledStart) > new Date()) {
          return res.status(400).json({ error: { code: 'FUTURE_SESSION', message: 'Cannot complete a session before its scheduled start time.' } });
        }
        const { startUtc, endUtc } = getIstDayBounds(new Date(existing.scheduledStart));
        const checkIn = existing.coachId
          ? await prisma.coachAttendance.findFirst({
              where: {
                coachId: existing.coachId,
                checkInAt: { gte: startUtc, lte: endUtc },
              },
              select: { id: true },
            })
          : null;
        if (!checkIn) {
          return res.status(400).json({ error: { code: 'CHECKIN_REQUIRED', message: 'Coach must check in before completing this session.' } });
        }
        if (prisma.batchPlayer && prisma.sessionAttendance) {
          const batchPlayerCount = await prisma.batchPlayer.count({ where: { batchId: existing.batchId } });
          if (batchPlayerCount > 0) {
            const recordedCount = await prisma.sessionAttendance.count({ where: { sessionId: existing.id } });
            if (recordedCount < batchPlayerCount) {
              return res.status(400).json({
                error: {
                  code: 'PLAYER_ATTENDANCE_REQUIRED',
                  message: 'Please record and submit player attendance for all batch players before completing this session.',
                },
              });
            }
          }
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
      const coachChanged = req.auth.role === 'ADMIN' && parsed.data.coachId !== undefined && parsed.data.coachId !== existing.coachId;
      if (req.auth.role === 'ADMIN') {
        if (parsed.data.coachId !== undefined) {
          data.coachId = parsed.data.coachId;
          if (coachChanged && (existing.substituteCoachId || existing.originalCoachId)) {
            data.originalCoachId = null;
            data.substituteCoachId = null;
            data.substituteAssignedAt = null;
            data.substituteAssignedById = null;
          }
        }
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

      if (coachChanged && existing.substituteCoachId && existing.coach?.userId) {
        await createNotification(prisma, {
          userId: existing.coach.userId,
          title: 'Substitute assignment updated',
          body: `Your substitute assignment for ${session.batch.name} (${session.scheduledStart.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST) was reassigned by admin.`,
        });
      }

      if (['CANCELLED', 'RESCHEDULED'].includes(session.status) && session.coach?.userId) {
        await createNotification(prisma, {
          userId: session.coach.userId,
          title: `Session ${session.status.toLowerCase()}`,
          body: `${session.batch.name} (${session.scheduledStart.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST) was ${session.status.toLowerCase()}.`,
        });
      }

      res.json({ session });
    } catch (err) {
      next(err);
    }
  });

  // Get enrolled batch players and existing attendance for a session
  router.get('/:id/attendance', async (req, res, next) => {
    try {
      const session = await prisma.session.findUnique({
        where: { id: req.params.id },
        include: { batch: { select: { id: true, name: true } } },
      });
      if (!session) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found.' } });
      }
      if (req.auth.role === 'COACH') {
        const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
        const allowed = coach && (session.coachId === coach.id || session.substituteCoachId === coach.id);
        if (!allowed) {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only view attendance for your assigned sessions.' } });
        }
      }

      const { startUtc, endUtc } = getIstDayBounds(new Date(session.scheduledStart));
      const [batchPlayers, existingAttendance, coachCheckIn] = await Promise.all([
        prisma.batchPlayer.findMany({
          where: { batchId: session.batchId },
          include: { player: { select: { id: true, firstName: true, lastName: true, status: true } } },
          orderBy: { player: { firstName: 'asc' } },
        }),
        prisma.sessionAttendance.findMany({
          where: { sessionId: session.id },
        }),
        session.coachId
          ? prisma.coachAttendance.findFirst({
              where: { coachId: session.coachId, checkInAt: { gte: startUtc, lte: endUtc } },
              select: { id: true, checkInAt: true },
            })
          : Promise.resolve(null),
      ]);

      const attMap = new Map(existingAttendance.map((a) => [a.playerId, a]));
      const players = batchPlayers
        .filter((bp) => bp.player.status === 'ACTIVE')
        .map((bp) => {
          const rec = attMap.get(bp.playerId);
          return {
            playerId: bp.playerId,
            firstName: bp.player.firstName,
            lastName: bp.player.lastName,
            status: rec?.status ?? 'PRESENT',
            note: rec?.note ?? '',
            recorded: Boolean(rec),
          };
        });

      const attendanceSubmitted = players.length === 0 || existingAttendance.length >= players.length;
      const hasStarted = new Date(session.scheduledStart) <= new Date();

      res.json({
        sessionId: session.id,
        batchName: session.batch.name,
        attendanceSubmitted,
        coachCheckedIn: Boolean(coachCheckIn),
        hasStarted,
        sessionStatus: session.status,
        players,
      });
    } catch (err) {
      next(err);
    }
  });

  // Submit or update player attendance for a session (prevents duplicates via composite PK upsert)
  const submitAttendanceHandler = async (req, res, next) => {
    try {
      const schema = z.object({
        records: z.array(
          z.object({
            playerId: z.string().trim().min(1),
            status: z.enum(['PRESENT', 'ABSENT', 'EXCUSED', 'LATE']),
            note: z.string().trim().max(500).optional(),
          })
        ),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Provide valid player attendance records.' } });
      }

      const session = await prisma.session.findUnique({
        where: { id: req.params.id },
        select: { id: true, batchId: true, coachId: true, substituteCoachId: true, status: true },
      });
      if (!session) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found.' } });
      }
      if (req.auth.role === 'COACH') {
        const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
        const allowed = coach && (session.coachId === coach.id || session.substituteCoachId === coach.id);
        if (!allowed) {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only mark attendance for your assigned sessions.' } });
        }
      }
      if (session.status === 'CANCELLED') {
        return res.status(400).json({ error: { code: 'SESSION_CANCELLED', message: 'Cannot record attendance for a cancelled session.' } });
      }

      const batchPlayers = await prisma.batchPlayer.findMany({
        where: { batchId: session.batchId },
        select: { playerId: true },
      });
      const validPlayerIds = new Set(batchPlayers.map((bp) => bp.playerId));

      // Deduplicate by playerId
      const uniqueMap = new Map();
      for (const r of parsed.data.records) {
        if (validPlayerIds.size === 0 || validPlayerIds.has(r.playerId)) {
          uniqueMap.set(r.playerId, r);
        }
      }
      const deduped = Array.from(uniqueMap.values());

      await prisma.$transaction(async (tx) => {
        for (const r of deduped) {
          await tx.sessionAttendance.upsert({
            where: { sessionId_playerId: { sessionId: session.id, playerId: r.playerId } },
            update: { status: r.status, note: r.note || null },
            create: { sessionId: session.id, playerId: r.playerId, status: r.status, note: r.note || null },
          });
        }
      });

      const summary = {
        total: deduped.length,
        present: deduped.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length,
        absent: deduped.filter((r) => r.status === 'ABSENT').length,
        excused: deduped.filter((r) => r.status === 'EXCUSED').length,
      };

      res.json({ ok: true, summary });
    } catch (err) {
      next(err);
    }
  };

  router.put('/:id/attendance', submitAttendanceHandler);
  router.post('/:id/attendance', submitAttendanceHandler);

  // Get coach notes for a session
  router.get('/:id/notes', async (req, res, next) => {
    try {
      const session = await prisma.session.findUnique({
        where: { id: req.params.id },
        select: { id: true, coachId: true, substituteCoachId: true },
      });
      if (!session) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found.' } });
      }

      if (req.auth.role === 'COACH') {
        const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
        const allowed = coach && (session.coachId === coach.id || session.substituteCoachId === coach.id);
        if (!allowed) {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only view notes for your assigned sessions.' } });
        }
        const note = await prisma.sessionNote.findUnique({
          where: { sessionId_coachId: { sessionId: session.id, coachId: coach.id } },
        });
        return res.json({ sessionId: session.id, note: note ?? null });
      }

      const notes = await prisma.sessionNote.findMany({
        where: { sessionId: session.id },
        include: { coach: { select: { id: true, firstName: true, lastName: true } } },
        orderBy: { updatedAt: 'desc' },
      });
      return res.json({ sessionId: session.id, notes, note: notes[0] ?? null });
    } catch (err) {
      next(err);
    }
  });

  // Save or update logged-in coach's notes for a session
  router.put('/:id/notes', requireRole('COACH'), async (req, res, next) => {
    try {
      const notesSchema = z.object({
        content: z
          .string({ required_error: 'Session notes cannot be empty.' })
          .trim()
          .min(1, 'Session notes cannot be empty.')
          .max(2000, 'Session notes must be 2000 characters or fewer.'),
      });
      const parsed = notesSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid session notes.' },
        });
      }

      const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
      if (!coach) {
        return res.status(404).json({ error: { code: 'COACH_NOT_FOUND', message: 'Coach profile not found.' } });
      }

      const session = await prisma.session.findUnique({
        where: { id: req.params.id },
        select: { id: true, coachId: true, substituteCoachId: true, status: true },
      });
      if (!session) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found.' } });
      }
      const isOwner = session.coachId === coach.id || session.substituteCoachId === coach.id;
      if (!isOwner) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'You can only add or edit notes for your own assigned sessions.' },
        });
      }
      if (session.status === 'CANCELLED') {
        return res.status(400).json({
          error: { code: 'SESSION_CANCELLED', message: 'Cannot save notes for a cancelled session.' },
        });
      }

      const note = await prisma.sessionNote.upsert({
        where: { sessionId_coachId: { sessionId: session.id, coachId: coach.id } },
        update: { content: parsed.data.content },
        create: { sessionId: session.id, coachId: coach.id, content: parsed.data.content },
      });

      return res.json({ ok: true, note });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
