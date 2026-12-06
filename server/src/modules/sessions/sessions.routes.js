import { Router } from 'express';
import { z } from 'zod';
import { store } from '../../data/store.js';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';

const sessionSchema = z.object({
  title: z.string().trim().min(3).max(150),
  trainingType: z.enum(['Batting', 'Bowling', 'Fielding', 'Fitness', 'General Practice']),
  coachId: z.string().min(1),
  batchName: z.string().trim().min(1),
  location: z.string().trim().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  startTime: z.string().min(1),
  endTime: z.string().min(1),
  status: z.enum(['Upcoming', 'Ongoing', 'Completed', 'Cancelled']).optional(),
  description: z.string().trim().optional(),
});

export function createSessionsRouter() {
  const router = Router();

  // GET /api/sessions - List all sessions with optional filtering
  router.get('/', async (req, res, next) => {
    try {
      const { status, coachId, date, search } = req.query;
      const sessions = store.getSessions({ status, coachId, date, search });
      return res.json({ sessions });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/sessions/my - Sessions assigned to the logged-in coach
  router.get('/my', requireAuth, requireRole('COACH'), async (req, res, next) => {
    try {
      let coachId = req.auth.coachId;
      if (!coachId && req.auth.sub) {
        coachId = store.getCoachByUserId(req.auth.sub)?.id;
      }
      if (!coachId) {
        coachId = store.getCoaches().find((c) => c.email.toLowerCase() === req.auth.email.toLowerCase())?.id;
      }

      if (!coachId) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coach profile not found.' } });
      }

      const sessions = store.getSessions({ coachId });
      return res.json({ sessions });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/sessions/:id - Get session details
  router.get('/:id', async (req, res, next) => {
    try {
      const session = store.getSessionById(req.params.id);
      if (!session) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found.' } });
      }
      return res.json({ session });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/sessions - Create session (Admin only)
  router.post('/', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = sessionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message || 'Invalid session details.' } });
      }

      const newSession = store.createSession(parsed.data, req.auth);
      return res.status(201).json({ session: newSession });
    } catch (err) {
      if (err.message && err.message.includes('Schedule conflict')) {
        return res.status(409).json({ error: { code: 'SCHEDULE_CONFLICT', message: err.message } });
      }
      next(err);
    }
  });

  // PATCH /api/sessions/:id - Edit / reschedule session (Admin only)
  router.patch('/:id', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const updated = store.updateSession(req.params.id, req.body, req.auth);
      return res.json({ session: updated });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/sessions/:id/cancel - Cancel session (Admin only)
  router.post('/:id/cancel', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const { reason } = req.body;
      const cancelled = store.cancelSession(req.params.id, reason, req.auth);
      return res.json({ session: cancelled });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/sessions/:id/start - Start session (Coach or Admin)
  router.post('/:id/start', requireAuth, async (req, res, next) => {
    try {
      const session = store.getSessionById(req.params.id);
      if (!session) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found.' } });
      }

      // If coach, verify assignment
      if (req.auth.role === 'COACH') {
        let coachId = req.auth.coachId || store.getCoachByUserId(req.auth.sub)?.id;
        if (!coachId) {
          coachId = store.getCoaches().find((c) => c.email.toLowerCase() === req.auth.email.toLowerCase())?.id;
        }
        if (session.coachId !== coachId) {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only start sessions assigned to you.' } });
        }
      }

      const started = store.startSession(req.params.id, req.auth);
      return res.json({ session: started });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/sessions/:id/complete - Complete session (Coach or Admin)
  router.post('/:id/complete', requireAuth, async (req, res, next) => {
    try {
      const session = store.getSessionById(req.params.id);
      if (!session) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Session not found.' } });
      }

      // If coach, verify assignment
      if (req.auth.role === 'COACH') {
        let coachId = req.auth.coachId || store.getCoachByUserId(req.auth.sub)?.id;
        if (!coachId) {
          coachId = store.getCoaches().find((c) => c.email.toLowerCase() === req.auth.email.toLowerCase())?.id;
        }
        if (session.coachId !== coachId) {
          return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only complete sessions assigned to you.' } });
        }
      }

      const completed = store.completeSession(req.params.id, req.auth);
      return res.json({ session: completed });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
